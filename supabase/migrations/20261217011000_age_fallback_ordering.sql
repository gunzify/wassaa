-- Discovery fallback ordering (2026-12-17).
--
-- Follow-up to 20261217010000: in the empty-range fallback path, the oldest
-- (closest-age) profiles must lead the deck even when a real member is also in
-- the fallback pool. Normal in-range discovery still puts real members first.
--
-- The member chooses who to see (men, women or everyone) and an age range.
-- Location is no longer part of discovery: no radius, no same-city ranking, no
-- reciprocal hidden filter that can empty the deck. When the selected age range
-- has no candidates, the deck falls back to the closest ages, oldest first, so
-- "show me 30-55" still shows the oldest profiles in a system whose oldest
-- members are 40-45.
--
-- The 9-argument signature is kept so already-deployed API revisions continue
-- to work. p_city and p_max_distance_km are accepted for compatibility and
-- ignored.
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
    select v.id, v.gender, v.birth_date, v.profession_category, v.service,
           v.interests, v.dating_goal,
           coalesce(p_min_age, (v.match_preferences->>'minAge')::int, 18) as min_age,
           coalesce(p_max_age, (v.match_preferences->>'maxAge')::int, 99) as max_age,
           case lower(coalesce(p_gender, ''))
             when 'men' then 'male' when 'women' then 'female'
             when 'male' then 'male' when 'female' then 'female'
             else null end as wanted_gender,
           case when lower(coalesce(p_gender, '')) in ('men','women','male','female') then null
                else v.match_preferences->>'gender' end as pref_gender
    from public.profiles v where v.id = p_viewer
  ), eligible as (
    select c.*, c as full_row,
      extract(year from age(c.birth_date))::int as candidate_age,
      v.id as viewer_id, v.gender as viewer_gender, v.birth_date as viewer_birth_date,
      v.profession_category as viewer_profession, v.service as viewer_service,
      v.interests as viewer_interests, v.dating_goal as viewer_goal,
      v.min_age as viewer_min_age, v.max_age as viewer_max_age,
      v.wanted_gender, v.pref_gender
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
      and c.gender in ('female', 'male')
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
        or (v.pref_gender = 'women' and c.gender = 'female'))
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
  -- LIMIT may only contain function parameters, never column references (42P10);
  -- this expression equals `take`, and the row_number filters already cap it.
  limit least(greatest(coalesce(p_limit, 15), 1), 30)
$$;
revoke all on function public.wassaa_discovery(uuid, integer, text, text, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.wassaa_discovery(uuid, integer, text, text, text, text, integer, integer, integer) to service_role;
