-- Inclusive gender, sexuality and global identity document types (2026-12-18).
--
-- 1. Gender is no longer binary: female, male, nonbinary and other are valid.
-- 2. Members can share their sexuality and use it as a discovery filter/ranking
--    factor. Stored in profiles.sexuality and profiles.match_preferences->>'sexuality'.
-- 3. Identity verification accepts globally applicable document types instead of
--    Nigeria's NIN-only label. Existing NIN rows are migrated to NationalID while
--    NIN stays accepted as a legacy alias for already-shipped clients.
-- 4. Small authenticated RPCs keep these fields working while the hosted Edge
--    API revision is still the previous deploy. The Edge API source is updated
--    in the same change for the next deploy.

-- ---- Profiles: inclusive gender + sexuality --------------------------------

alter table public.profiles add column if not exists sexuality text;

alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles
  add constraint profiles_gender_check
  check (gender is null or gender in ('female', 'male', 'nonbinary', 'other'));

alter table public.profiles drop constraint if exists profiles_sexuality_check;
alter table public.profiles
  add constraint profiles_sexuality_check
  check (
    sexuality is null or sexuality in (
      'straight', 'gay', 'lesbian', 'bisexual', 'pansexual', 'queer',
      'asexual', 'demisexual', 'questioning', 'other', 'prefer_not_to_say'
    )
  );

create index if not exists idx_profiles_sexuality
  on public.profiles (sexuality)
  where sexuality is not null;

-- ---- Verification: global document types -----------------------------------

update public.profiles
  set document_type = 'NationalID'
  where document_type = 'NIN';

alter table public.verification_submissions drop constraint if exists verification_submissions_document_type_check;

update public.verification_submissions
  set document_type = 'NationalID'
  where document_type = 'NIN';

alter table public.verification_submissions
  add constraint verification_submissions_document_type_check
  check (document_type in (
    'NationalID', 'Passport', 'DriversLicense', 'ResidencePermit',
    'ServiceID', 'OtherGovernmentID',
    -- Legacy alias accepted only so older shipped clients do not break before
    -- the next Edge API deploy; new submissions are normalized to NationalID.
    'NIN'
  ));

-- ---- Discovery: gender + sexuality filter/ranking --------------------------
-- Signature stays the same (9 args) for the currently deployed API revision.
-- Location parameters remain accepted/ignored; age fallback ordering is kept.

create or replace function public.wassaa_discovery(
  p_viewer uuid,
  p_limit integer default 15,
  p_profession text default null,
  p_service text default null,
  p_city text default null,
  p_gender text default null,
  p_min_age integer default null,
  p_max_age integer default null,
  p_max_distance_km integer default null
) returns setof public.profiles
language sql stable security definer set search_path = '' as $$
  with viewer as (
    select v.id, v.gender, v.sexuality, v.birth_date, v.profession_category, v.service,
           v.interests, v.dating_goal,
           coalesce(p_min_age, (v.match_preferences->>'minAge')::int, 18) as min_age,
           coalesce(p_max_age, (v.match_preferences->>'maxAge')::int, 99) as max_age,
           case lower(coalesce(p_gender, ''))
             when 'men' then 'male' when 'women' then 'female'
             when 'male' then 'male' when 'female' then 'female'
             when 'nonbinary' then 'nonbinary'
             when 'other' then 'other'
             else null end as wanted_gender,
           case
             when lower(coalesce(p_gender, '')) in ('men','women','male','female','nonbinary','other') then null
             when lower(coalesce(p_gender, '')) in ('everyone','all') then 'everyone'
             else v.match_preferences->>'gender' end as pref_gender,
           nullif(v.match_preferences->>'sexuality', '') as pref_sexuality
    from public.profiles v where v.id = p_viewer
  ), eligible as (
    select c.*, c as full_row,
      extract(year from age(c.birth_date))::int as candidate_age,
      v.id as viewer_id, v.gender as viewer_gender, v.sexuality as viewer_sexuality,
      v.birth_date as viewer_birth_date,
      v.profession_category as viewer_profession, v.service as viewer_service,
      v.interests as viewer_interests, v.dating_goal as viewer_goal,
      v.min_age as viewer_min_age, v.max_age as viewer_max_age,
      v.wanted_gender, v.pref_gender, v.pref_sexuality
    from public.profiles c cross join viewer v
    where c.id <> v.id
      and c.deleted_at is null and c.blocked_us = false
      and coalesce(c.account_status, 'active') <> 'banned'
      and (c.is_npc = false or (
        c.npc_active = true
        and coalesce(c.npc_photo_review, 'ok') <> 'quarantine'
        and coalesce(c.npc->>'photoState', 'ready') <> 'awaiting_upload'
      ))
      and char_length(btrim(coalesce(c.name, ''))) >= 2 and c.name <> 'New member'
      and c.gender in ('female', 'male', 'nonbinary', 'other')
      and cardinality(c.photos) >= 2
      and char_length(btrim(coalesce(c.profession_title, ''))) >= 2
      and char_length(btrim(coalesce(c.city, ''))) >= 2
      and char_length(btrim(coalesce(c.state, ''))) >= 2
      and char_length(btrim(coalesce(c.bio, ''))) >= 10
      and cardinality(c.interests) >= 3
      and c.dating_goal is not null
      and c.birth_date is not null
      and not exists (select 1 from public.swipes s where s.from_user_id = v.id and s.to_user_id = c.id)
      and not exists (select 1 from public.blocks b where (b.blocker_id = v.id and b.blocked_id = c.id) or (b.blocker_id = c.id and b.blocked_id = v.id))
      -- Location is intentionally absent: no city filter, bounding box or radius.
      and (p_profession is null or p_profession = 'All' or c.profession_category = p_profession)
      and (p_service is null or p_service = 'All' or c.service = p_service)
      and (v.wanted_gender is null or c.gender = v.wanted_gender)
      and (v.pref_gender is null or v.pref_gender = 'everyone'
        or (v.pref_gender = 'men' and c.gender = 'male')
        or (v.pref_gender = 'women' and c.gender = 'female')
        or (v.pref_gender in ('nonbinary', 'other') and c.gender in ('nonbinary', 'other')))
      -- Explicit sexuality preference is a filter. 'same' only applies when
      -- the viewer has shared a non-private sexuality; otherwise it is open.
      and (
        v.pref_sexuality is null
        or v.pref_sexuality in ('any', 'everyone')
        or (
          v.pref_sexuality = 'same'
          and (
            v.sexuality is null
            or v.sexuality = ''
            or v.sexuality = 'prefer_not_to_say'
            or c.sexuality = v.sexuality
          )
        )
        or (
          v.pref_sexuality not in ('any', 'everyone', 'same')
          and c.sexuality = v.pref_sexuality
        )
      )
  ), base as (
    select e.*,
      (case
        when e.dating_goal = e.viewer_goal then 24
        when e.dating_goal in ('marriage','long_term','intentional') and e.viewer_goal in ('marriage','long_term','intentional') then 17
        when e.dating_goal is null or e.viewer_goal is null then 8
        else 4 end)
      + case when cardinality(e.viewer_interests) > 0 and cardinality(e.interests) > 0 then
          20.0 * (select count(*) from unnest(e.interests) ci where ci = any(e.viewer_interests))
          / greatest(least(cardinality(e.interests), cardinality(e.viewer_interests)), 1)
        else 0 end
      + case when e.profession_category = e.viewer_profession then 7 else 0 end
      + case when e.service is not null and e.service = e.viewer_service then 5 else 0 end
      + case
          when e.viewer_sexuality is not null and e.sexuality is not null
            and e.viewer_sexuality not in ('', 'prefer_not_to_say')
            and e.sexuality not in ('', 'prefer_not_to_say') then
            case
              when e.sexuality = e.viewer_sexuality then 12
              when e.sexuality in ('gay','lesbian','bisexual','pansexual','queer','asexual','demisexual','other')
               and e.viewer_sexuality in ('gay','lesbian','bisexual','pansexual','queer','asexual','demisexual','other') then 6
              else 0
            end
          else 0
        end
      + least(cardinality(e.photos), 5) * 2
      + least(char_length(e.bio), 300) / 60.0
      + greatest(0, 8 - extract(day from now() - e.created_at)::int * 0.2)
      + case when e.boosted_until is not null and e.boosted_until > now() then 15 else 0 end
      as compatibility_score
    from eligible e
  ), in_range as (
    select b.* from base b
    where b.candidate_age between b.viewer_min_age and b.viewer_max_age
  ), pool as (
    -- Normal path: everyone inside the selected age range.
    select i.*, false as age_fallback, 0 as age_gap from in_range i
    union all
    -- Empty-range path: closest ages to the selected range, with the oldest
    -- available profiles first when the member asks for an older range.
    select b.*, true as age_fallback,
      greatest(b.viewer_min_age - b.candidate_age, b.candidate_age - b.viewer_max_age, 0) as age_gap
    from base b
    where not exists (select 1 from in_range)
  ), comp as (
    select f.*,
      row_number() over (partition by f.is_npc
        order by f.age_fallback asc, f.age_gap asc, f.compatibility_score desc, f.birth_date asc, f.created_at desc) as rn,
      count(*) filter (where f.is_npc) over () as n_npc,
      count(*) filter (where not f.is_npc) over () as n_real,
      least(greatest(coalesce(p_limit, 15), 1), 30) as take
    from pool f
  ), plan as (
    -- Real candidates claim their slots first; NPCs pad the remainder, but a
    -- 25% floor guarantees NPCs never disappear entirely as real density grows.
    select c.*,
      least(c.n_npc,
        greatest(c.take - c.n_real, round(c.take * 0.25)::int)) as npc_take
    from comp c
  )
  select (p.full_row).* from plan p
  where (not p.is_npc and p.rn <= p.take - p.npc_take)
     or (p.is_npc and p.rn <= p.npc_take)
  order by p.age_fallback asc, p.age_gap asc, p.is_npc asc, p.compatibility_score desc, p.created_at desc
  limit least(greatest(coalesce(p_limit, 15), 1), 30)
$$;
revoke all on function public.wassaa_discovery(uuid, integer, text, text, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.wassaa_discovery(uuid, integer, text, text, text, text, integer, integer, integer) to service_role;

-- ---- Authenticated bridge RPCs ---------------------------------------------

-- Public identity fields for a set of profiles (used to hydrate profiles returned
-- by the currently deployed Edge API revision, which predates profiles.sexuality).
create or replace function public.wassaa_profile_identity(p_ids uuid[])
returns table(id uuid, gender text, sexuality text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.gender, p.sexuality
  from public.profiles p
  where auth.uid() is not null
    and p.id = any(coalesce(p_ids, '{}'::uuid[]))
    and p.deleted_at is null
    and (
      p.auth_user_id = auth.uid()
      or p.id = auth.uid()
      or (
        coalesce(p.account_status, 'active') <> 'banned'
        and coalesce(p.blocked_us, false) = false
        and (
          p.is_npc is not true
          or (
            p.npc_active = true
            and coalesce(p.npc_photo_review, 'ok') <> 'quarantine'
            and coalesce(p.npc->>'photoState', 'ready') <> 'awaiting_upload'
          )
        )
      )
    )
$$;
revoke all on function public.wassaa_profile_identity(uuid[]) from public, anon, authenticated;
grant execute on function public.wassaa_profile_identity(uuid[]) to authenticated, service_role;

create or replace function public.wassaa_update_my_identity(
  p_gender text default null,
  p_sexuality text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  target uuid;
  next_gender text;
  next_sexuality text;
begin
  if uid is null then
    raise exception 'Sign in to update your profile.' using errcode = '28000';
  end if;

  select p.id, p.gender, p.sexuality
    into target, next_gender, next_sexuality
  from public.profiles p
  where (p.auth_user_id = uid or p.id = uid) and p.deleted_at is null
  order by (p.auth_user_id = uid) desc
  limit 1
  for update;

  if target is null then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  if p_gender is not null then
    if p_gender not in ('female', 'male', 'nonbinary', 'other') then
      raise exception 'Choose a valid gender.' using errcode = '22023';
    end if;
    next_gender := p_gender;
  end if;

  if p_sexuality is not null then
    if p_sexuality not in (
      'straight', 'gay', 'lesbian', 'bisexual', 'pansexual', 'queer',
      'asexual', 'demisexual', 'questioning', 'other', 'prefer_not_to_say'
    ) then
      raise exception 'Choose a valid sexuality.' using errcode = '22023';
    end if;
    next_sexuality := p_sexuality;
  end if;

  update public.profiles
    set gender = next_gender,
        sexuality = next_sexuality,
        updated_at = now()
    where id = target;

  return jsonb_build_object('gender', next_gender, 'sexuality', next_sexuality);
end $$;
revoke all on function public.wassaa_update_my_identity(text, text) from public, anon, authenticated;
grant execute on function public.wassaa_update_my_identity(text, text) to authenticated, service_role;

create or replace function public.wassaa_update_my_preferences(p_preferences jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  target uuid;
  existing jsonb;
  next_gender text;
  next_sexuality text;
  next_min integer;
  next_max integer;
  next_prefs jsonb;
begin
  if uid is null then
    raise exception 'Sign in to update your preferences.' using errcode = '28000';
  end if;

  select p.id, coalesce(p.match_preferences, '{}'::jsonb)
    into target, existing
  from public.profiles p
  where (p.auth_user_id = uid or p.id = uid) and p.deleted_at is null
  order by (p.auth_user_id = uid) desc
  limit 1
  for update;

  if target is null then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  if p_preferences is null or jsonb_typeof(p_preferences) <> 'object' then
    raise exception 'Choose valid discovery preferences.' using errcode = '22023';
  end if;

  next_gender := coalesce(p_preferences->>'gender', existing->>'gender', 'everyone');
  if next_gender not in ('men', 'women', 'nonbinary', 'everyone') then
    raise exception 'Choose a valid discovery preference.' using errcode = '22023';
  end if;

  next_sexuality := coalesce(p_preferences->>'sexuality', existing->>'sexuality', 'any');
  if next_sexuality not in (
    'any', 'same', 'straight', 'gay', 'lesbian', 'bisexual', 'pansexual', 'queer',
    'asexual', 'demisexual', 'questioning', 'other', 'prefer_not_to_say'
  ) then
    raise exception 'Choose a valid sexuality preference.' using errcode = '22023';
  end if;

  begin
    next_min := coalesce((p_preferences->>'minAge')::int, (existing->>'minAge')::int, 18);
    next_max := coalesce((p_preferences->>'maxAge')::int, (existing->>'maxAge')::int, 60);
  exception when others then
    raise exception 'Choose a valid age range.' using errcode = '22023';
  end;

  next_min := least(99, greatest(18, next_min));
  next_max := least(99, greatest(18, next_max));
  if next_min > next_max then
    raise exception 'Minimum age cannot be above maximum age.' using errcode = '22023';
  end if;

  next_prefs := jsonb_build_object(
    'gender', next_gender,
    'minAge', next_min,
    'maxAge', next_max,
    'sexuality', next_sexuality
  );

  update public.profiles
    set match_preferences = next_prefs,
        updated_at = now()
    where id = target;

  return jsonb_build_object('success', true, 'preferences', next_prefs);
end $$;
revoke all on function public.wassaa_update_my_preferences(jsonb) from public, anon, authenticated;
grant execute on function public.wassaa_update_my_preferences(jsonb) to authenticated, service_role;

create or replace function public.wassaa_submit_my_verification(
  p_document_type text,
  p_id_doc_url text,
  p_selfie_url text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  target uuid;
  doc_type text;
  recent integer;
  outcome_result text;
  outcome_id uuid;
begin
  if uid is null then
    raise exception 'Sign in to submit verification.' using errcode = '28000';
  end if;

  select p.id into target
  from public.profiles p
  where (p.auth_user_id = uid or p.id = uid) and p.deleted_at is null
  order by (p.auth_user_id = uid) desc
  limit 1;

  if target is null then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  doc_type := case when p_document_type = 'NIN' then 'NationalID' else p_document_type end;
  if doc_type is null or doc_type not in (
    'NationalID', 'Passport', 'DriversLicense', 'ResidencePermit',
    'ServiceID', 'OtherGovernmentID'
  ) then
    raise exception 'Choose a valid document type.' using errcode = '22023';
  end if;

  if p_id_doc_url is null or p_selfie_url is null
     or char_length(p_id_doc_url) > 300 or char_length(p_selfie_url) > 300
     or p_id_doc_url not like ('verification/' || target::text || '/%')
     or p_selfie_url not like ('verification/' || target::text || '/%')
     or position('..' in p_id_doc_url) > 0
     or position('..' in p_selfie_url) > 0 then
    raise exception 'Upload the ID and selfie through secure storage first.' using errcode = '22023';
  end if;

  select count(*) into recent
  from public.verification_submissions
  where user_id = target and submitted_at > now() - interval '24 hours';
  if recent >= 5 then
    raise exception 'Verification submission limit reached. Contact support if your documents keep being rejected.' using errcode = 'P0001';
  end if;

  select r.result, r.submission_id
    into outcome_result, outcome_id
  from public.wassaa_submit_verification(target, doc_type, '', p_id_doc_url, p_selfie_url) r;

  if outcome_result = 'verified' then
    raise exception 'This account is already verified.' using errcode = 'P0001';
  end if;
  if outcome_result = 'pending' then
    raise exception 'You already have a verification under review.' using errcode = 'P0001';
  end if;
  if outcome_result is distinct from 'created' then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'success', true,
    'status', 'pending',
    'submissionId', outcome_id,
    'message', 'Verification submitted.'
  );
end $$;
revoke all on function public.wassaa_submit_my_verification(text, text, text) from public, anon, authenticated;
grant execute on function public.wassaa_submit_my_verification(text, text, text) to authenticated, service_role;
