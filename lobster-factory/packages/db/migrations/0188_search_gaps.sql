-- Search gaps from product doors; the API validates and scopes every writer.
begin;
set local lock_timeout = '5s';

create table public.search_gaps (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('no_result', 'request')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_key text null,
  query text not null check (length(query) between 1 and 60),
  message text null check (message is null or length(message) between 1 and 500),
  day date not null default current_date,
  created_at timestamptz not null default now(),
  constraint search_gaps_request_message check ((kind = 'request') = (message is not null))
);
create unique index search_gaps_no_result_once on public.search_gaps(user_id, query, day) where kind = 'no_result';
create index search_gaps_day_idx on public.search_gaps(day);
create function public.search_gaps_request_limit() returns trigger language plpgsql as $$
begin
  if new.kind = 'request' then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || new.day::text, 0));
    if (select count(*) from public.search_gaps where user_id = new.user_id and day = new.day and kind = 'request') >= 5 then
      raise exception 'too_many' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger search_gaps_request_limit before insert on public.search_gaps
  for each row execute function public.search_gaps_request_limit();
alter table public.search_gaps enable row level security;
revoke all on table public.search_gaps from public, anon, authenticated;
revoke all on table public.search_gaps from service_role;
grant select, insert on table public.search_gaps to service_role;

notify pgrst, 'reload schema';
commit;
