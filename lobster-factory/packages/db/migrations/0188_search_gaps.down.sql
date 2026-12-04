-- Revert the application first. Rollback deletes submitted search gaps.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.schema_migrations') is not null then
    delete from public.schema_migrations where filename = '0188_search_gaps.sql';
  end if;
end $$;

drop table public.search_gaps;
drop function public.search_gaps_request_limit();

notify pgrst, 'reload schema';
commit;
