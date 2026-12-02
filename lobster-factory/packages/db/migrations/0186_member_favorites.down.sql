-- Revert the application first. Rollback deletes saved stars.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.schema_migrations') is not null then
    delete from public.schema_migrations where filename = '0186_member_favorites.sql';
  end if;
end $$;

drop table public.member_favorites;

notify pgrst, 'reload schema';
commit;
