begin;
set local lock_timeout = '5s';
create table public.buyout_installs (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  product_key text not null check (length(btrim(product_key)) > 0),
  domain text not null check (domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'),
  installed_on date not null,
  updates_until date null,
  retired_at timestamptz null,
  created_at timestamptz not null default now(),
  created_by text not null check (length(btrim(created_by)) > 0),
  updated_by text not null check (length(btrim(updated_by)) > 0),
  primary key (organization_id, product_key)
);
alter table public.buyout_installs enable row level security;
revoke all on table public.buyout_installs from public, anon, authenticated;
grant all on table public.buyout_installs to service_role;
create policy buyout_installs_service_role on public.buyout_installs for all to service_role using (true) with check (true);
create function public.buyout_installs_account_check() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.organizations where id = new.organization_id
                 and parent_organization_id is null and kind in ('customer','test')) then
    raise exception 'buyout:not_a_customer_account';
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
revoke all on function public.buyout_installs_account_check() from public, anon, authenticated;
grant execute on function public.buyout_installs_account_check() to service_role;
create trigger buyout_installs_account_check before insert or update on public.buyout_installs
  for each row execute function public.buyout_installs_account_check();
notify pgrst, 'reload schema';
commit;
