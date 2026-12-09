begin;

create table if not exists public.dubai_together_state (
  id integer primary key check (id = 1),
  version integer not null default 0,
  payload jsonb
);

insert into public.dubai_together_state (id) values (1) on conflict (id) do nothing;

create table if not exists public.dubai_together_files (
  id uuid primary key,
  name text not null,
  mime text not null,
  contents text not null check (length(contents) between 4 and 2796204)
);

create table if not exists public.dubai_together_limits (
  key text primary key,
  hits integer not null,
  expires_at timestamptz not null
);

create or replace function public.dubai_together_take_limit(limit_key text, max_hits integer, window_seconds integer)
returns boolean
language sql
set search_path = ''
as $$
  insert into public.dubai_together_limits as limits (key, hits, expires_at)
  values (limit_key, 1, now() + make_interval(secs => window_seconds))
  on conflict (key) do update
  set hits = case when limits.expires_at <= now() then 1 else least(limits.hits + 1, max_hits + 1) end,
      expires_at = case when limits.expires_at <= now() then excluded.expires_at else limits.expires_at end
  returning hits <= max_hits;
$$;

alter table public.dubai_together_state enable row level security;
alter table public.dubai_together_files enable row level security;
alter table public.dubai_together_limits enable row level security;
revoke all on public.dubai_together_state, public.dubai_together_files, public.dubai_together_limits
  from public, anon, authenticated;
grant select, update on public.dubai_together_state to service_role;
grant select, insert on public.dubai_together_files to service_role;
grant select, insert, update, delete on public.dubai_together_limits to service_role;
revoke all on function public.dubai_together_take_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.dubai_together_take_limit(text, integer, integer) to service_role;

commit;
