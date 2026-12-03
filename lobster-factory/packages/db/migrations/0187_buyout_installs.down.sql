-- Revert the application first. Existing staff records are lost when this table is dropped.
begin;
set local lock_timeout = '5s';
do $$ begin
  if to_regclass('public.schema_migrations') is not null then
    delete from public.schema_migrations where filename = '0187_buyout_installs.sql';
  end if;
end $$;
drop table if exists public.buyout_installs;
drop function if exists public.buyout_installs_account_check();
notify pgrst, 'reload schema';
commit;
