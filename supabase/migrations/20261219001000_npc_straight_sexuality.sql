-- NPC identity defaults (2026-12-19).
--
-- 1. Every active persona is straight so members who filter by sexuality see
--    the full seeded deck.
-- 2. Inactive personas with no sexuality are also backfilled, so reactivating
--    them later keeps the same default.
-- 3. Future seeds default to straight; a valid explicit value can still be
--    supplied for a later manually curated release, and admins can edit the
--    field afterwards.

update public.profiles
   set sexuality = 'straight',
       updated_at = now()
 where is_npc = true
   and deleted_at is null
   and (npc_active = true or sexuality is null);

-- Keep future global/persona seeds consistent with the curated deck.
create or replace function public.wassaa_seed_npcs(p_profiles jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare item jsonb; n integer := 0;
begin
  if jsonb_typeof(p_profiles) <> 'array' then
    raise exception 'expected a jsonb array of NPC profiles';
  end if;
  for item in select value from jsonb_array_elements(p_profiles) loop
    insert into public.profiles (
      name, birth_date, gender, sexuality, pronouns,
      profession_category, profession_title, company_or_org, service, org_role, skill, duty_station,
      education_level, alma_mater,
      city, state, country_code, bio, photos, interests, dating_goal, match_preferences,
      prompts, lifestyle, values_family,
      location_lat, location_lng,
      class_of_service, is_npc, npc, npc_active, privacy,
      verification_status, verified_at, credits, account_status, created_at
    ) values (
      left(item->>'name', 60),
      (item->>'birthDate')::date,
      item->>'gender',
      coalesce(nullif(left(coalesce(item->>'sexuality', ''), 32), ''), 'straight'),
      nullif(left(coalesce(item->>'pronouns', ''), 40), ''),
      left(item->>'professionCategory', 60),
      left(item->>'professionTitle', 80),
      nullif(left(coalesce(item->>'companyOrOrg', ''), 120), ''),
      nullif(left(coalesce(item->>'service', ''), 80), ''),
      nullif(left(coalesce(item->>'orgRole', ''), 20), ''),
      nullif(left(coalesce(item->>'skill', ''), 60), ''),
      nullif(left(coalesce(item->>'dutyStation', ''), 120), ''),
      nullif(left(coalesce(item->>'educationLevel', ''), 80), ''),
      nullif(left(coalesce(item->>'almaMater', ''), 120), ''),
      left(item->>'city', 100),
      left(item->>'state', 100),
      coalesce(nullif(upper(left(item->>'countryCode', 2)), ''), 'NG'),
      left(item->>'bio', 1000),
      array(select jsonb_array_elements_text(coalesce(item->'photos', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(item->'interests', '[]'::jsonb))),
      item->>'datingGoal',
      (item->'matchPreferences')::jsonb,
      case when jsonb_typeof(item->'prompts') = 'array' then item->'prompts' else '[]'::jsonb end,
      nullif((item->'lifestyle')::jsonb, 'null'::jsonb),
      nullif((item->'values')::jsonb, 'null'::jsonb),
      (item->>'lat')::double precision,
      (item->>'lng')::double precision,
      item->>'classOfService',
      true,
      (item->'persona')::jsonb,
      coalesce((item->>'active')::boolean, true),
      '{"serviceVisibility":"public","rankVisibility":"private","verificationDisplay":"badge","chatNotifications":true,"twoFactorAuth":false,"privateIntroductionOptIn":true}'::jsonb,
      case when item->>'verificationStatus' = 'not_started' then 'not_started' else 'verified' end,
      case when item->>'verificationStatus' = 'not_started' then null else current_date end,
      0, 'active',
      now() - make_interval(days => coalesce((item->>'ageDays')::int, 0))
    );
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.wassaa_seed_npcs(jsonb) from public, anon, authenticated;
grant execute on function public.wassaa_seed_npcs(jsonb) to service_role;
