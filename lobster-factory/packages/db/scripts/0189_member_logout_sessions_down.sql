-- Revert the application first (the member webhook calls this function). Rollback only drops the function; no data.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.schema_migrations') is not null then
    delete from public.schema_migrations where filename = '0189_member_logout_sessions.sql';
  end if;
end $$;

drop function public.revoke_member_sessions(uuid, timestamptz);

notify pgrst, 'reload schema';
commit;
