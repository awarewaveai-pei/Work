-- Personal product/feature stars; registry validation and owner scoping live in the API.
begin;
set local lock_timeout = '5s';

create table public.member_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  item_key text not null check (item_key ~ '^[a-z0-9][a-z0-9_.-]{0,99}$'),
  created_at timestamptz not null default now(),
  constraint member_favorites_once primary key (user_id, item_key)
);
create index member_favorites_org_idx on public.member_favorites(organization_id);
alter table public.member_favorites enable row level security;
revoke all on table public.member_favorites from public, anon, authenticated;
revoke all on table public.member_favorites from service_role;
grant select, insert, delete on table public.member_favorites to service_role;

notify pgrst, 'reload schema';
commit;
