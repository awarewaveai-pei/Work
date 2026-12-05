-- Back to 0189. Refused once a campaign exists: campaigns are operator plans and their topics point at them, so after
-- that the fix is forward. Revert the app first, then this.
begin;
set local lock_timeout = '5s';
-- held to commit: no campaign can arrive between the check and the drop
lock table public.content_campaigns in access exclusive mode;
do $$
begin
  if exists (select 1 from public.content_campaigns) then
    raise exception 'content_campaigns has rows: 0190 is rolled forward, not down';
  end if;
  if to_regclass('public.schema_migrations') is not null then
    delete from public.schema_migrations where filename = '0190_content_campaigns.sql';
  end if;
end $$;
drop index if exists public.content_topics_campaign;
alter table public.content_topics drop constraint if exists content_topics_campaign_organization_fkey;
alter table public.content_topics drop column if exists campaign_id;
drop table if exists public.content_campaigns;
notify pgrst, 'reload schema';
commit;
