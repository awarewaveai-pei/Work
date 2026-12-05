-- 0190: content campaigns (agency-os/handoffs/2026-12-05-soulful-content-program/DESIGN.md §5 D5).
--   content_campaigns  one row = a site's month / quarter / year of content: start month, period, theme, topics per month.
--                      Topics are still proposed one month at a time from that month's trends (lib/content/topics/plan-due.ts);
--                      a month inside an active campaign takes its count and theme, and its topics carry campaign_id.
--   content_topics.campaign_id  nullable; null = proposed outside any campaign. A deleted campaign leaves its topics.
--                      Both the campaign's site and a topic's campaign are held to the same organization by composite FKs.
-- 0121's month table is unchanged (unique organization_id, month, keyword). RLS: service_role only, like 0121.
-- Down: packages/db/migrations/0190_content_campaigns.down.sql (refuses once a campaign exists).
begin;
set local lock_timeout = '5s';

create table if not exists public.content_campaigns (
  id               uuid        primary key default gen_random_uuid(),
  organization_id  uuid        not null references public.organizations(id) on delete cascade,
  site_id          uuid        not null,
  start_month      date        not null check (extract(day from start_month) = 1),
  period           text        not null check (period in ('month', 'quarter', 'year')),
  theme            text        check (theme is null or length(theme) between 1 and 500),
  topics_per_month integer     not null default 28 check (topics_per_month between 1 and 60),
  status           text        not null default 'active' check (status in ('active', 'paused', 'done')),
  research         jsonb       check (research is null or jsonb_typeof(research) = 'object'),   -- C2's market snapshot
  created_by       text        not null check (length(created_by) between 1 and 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- the site belongs to the campaign's organization (as 0122 holds it for topics); deleting the site ends its campaigns
  foreign key (site_id, organization_id) references public.wp_sites (id, organization_id) on delete cascade,
  unique (id, organization_id)                       -- a topic's campaign is of the topic's own organization (below)
);
create index if not exists content_campaigns_site on public.content_campaigns (site_id, start_month);
create index if not exists content_campaigns_org on public.content_campaigns (organization_id);

alter table public.content_topics add column if not exists campaign_id uuid;
-- MATCH SIMPLE: a topic without a campaign is not checked. SET NULL (campaign_id): organization_id is NOT NULL and stays.
alter table public.content_topics add constraint content_topics_campaign_organization_fkey
  foreign key (campaign_id, organization_id) references public.content_campaigns (id, organization_id) on delete set null (campaign_id);
create index if not exists content_topics_campaign on public.content_topics (campaign_id) where campaign_id is not null;

alter table public.content_campaigns enable row level security;
drop policy if exists "service_role only" on public.content_campaigns;
create policy "service_role only" on public.content_campaigns to service_role using (true) with check (true);
revoke all on public.content_campaigns from public, anon, authenticated;
grant all on public.content_campaigns to service_role;

notify pgrst, 'reload schema';
commit;
