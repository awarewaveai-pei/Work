-- 0189 — a member's WordPress logout ends their app logins (single logout, platform-membership W8).
-- Invariant: a member's login on the product doors never outlives their aware-wave.com login.
--   aware-wave-store sends member_logged_out {wp_user_id, occurred_at} on wp_logout; the member webhook finds the linked
--   app user (customer_identities) and calls this. Every GoTrue session of that user created at or before the logout ends:
--   all doors, all devices. GoTrue (v2.186) answers a JWT whose session row is gone with 403 session_not_found, so the
--   middleware's getUser() refuses it on the next uncached request; refresh tokens and MFA claims go with the session
--   (on delete cascade). A session made after the logout (logged in again, or a late retry of the event) is kept.
-- Security definer: auth.sessions is owned by supabase_auth_admin and not visible to postgres/service_role; the owner is
-- supabase_admin (apply-db-migration.mjs), empty search_path so no unqualified name resolves through a writable schema.
--
-- APPLY WITH (High, additive, auth): node scripts/apply-db-migration.mjs 0189 -- before the next-admin deploy that calls it
-- (sg-deploy step 1.86 refuses while it is unapplied).
-- DOWN: 0189_member_logout_sessions.down.sql

begin;
set local lock_timeout = '5s';

create or replace function public.revoke_member_sessions(p_user_id uuid, p_before timestamptz)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with gone as (
    delete from auth.sessions s
    where s.user_id = p_user_id and s.created_at <= p_before
    returning 1
  )
  select count(*)::integer from gone
$$;

comment on function public.revoke_member_sessions(uuid, timestamptz) is
  'Single logout (0189): ends every GoTrue session of p_user_id created at or before p_before. Called only by the member webhook (service_role) for a signed member_logged_out.';

revoke all on function public.revoke_member_sessions(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.revoke_member_sessions(uuid, timestamptz) to service_role;

notify pgrst, 'reload schema';
commit;
