-- Privacy hardening for the identity hydration RPC (2026-12-18).
--
-- Sexuality is sensitive. A member who chooses "Prefer not to say" must not
-- receive it back from the API for other people's profiles; only the owner sees
-- their stored value. The client already hides it, but the server enforces it.

create or replace function public.wassaa_profile_identity(p_ids uuid[])
returns table(id uuid, gender text, sexuality text)
language sql stable security definer set search_path = '' as $$
  select
    p.id,
    p.gender,
    case
      when p.auth_user_id = auth.uid() or p.id = auth.uid() then p.sexuality
      when p.sexuality = 'prefer_not_to_say' then null
      else p.sexuality
    end as sexuality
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
