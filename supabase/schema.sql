begin;

create table if not exists public.inquiries (
  id uuid primary key,
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  phone text not null,
  company text not null default '',
  profile text not null default '',
  service text not null,
  description text not null,
  currency text not null check (currency in ('TND','EUR','USD')),
  budget text not null check (budget in ('0','1','2','3','4','5')),
  timeline text not null,
  timezone text not null,
  campaign jsonb not null default '{}'::jsonb,
  lead_status text not null default 'new' check (lead_status in ('new','contacted','qualified','won','closed')),
  booking_state text not null check (booking_state in ('inquiry','pending','confirmed','unavailable')),
  starts_at timestamptz,
  google_event_id text,
  meet_url text,
  emailed_at timestamptz,
  processing_until timestamptz,
  constraint valid_start check ((starts_at is null) = (booking_state = 'inquiry')),
  constraint valid_confirmation check (booking_state <> 'confirmed' or (meet_url is not null and google_event_id is not null))
);
alter table public.inquiries add column if not exists processing_until timestamptz;
create unique index if not exists one_appointment_per_slot on public.inquiries(starts_at)
  where booking_state in ('pending','confirmed');

create table if not exists public.office_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  start_minute smallint not null check (start_minute between 0 and 1410 and start_minute % 30 = 0),
  end_minute smallint not null check (end_minute between 30 and 1440 and end_minute % 30 = 0),
  check (start_minute < end_minute)
);
create table if not exists public.blocked_dates (day date primary key);
create table if not exists public.rate_limits (
  rate_key text not null,
  bucket bigint not null,
  created_at timestamptz not null default now(),
  hits int not null default 1,
  primary key (rate_key,bucket)
);
create index if not exists rate_expires on public.rate_limits(created_at);

alter table public.inquiries enable row level security;
alter table public.office_hours enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.rate_limits enable row level security;

revoke all on public.inquiries,public.office_hours,public.blocked_dates,public.rate_limits from anon, authenticated;
grant all on public.inquiries,public.office_hours,public.blocked_dates,public.rate_limits to service_role;

create or replace function public.hit_rate_limit(rate_key text, period integer, allowed integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  window_id bigint := floor(extract(epoch from now()) / period);
  current_hits integer;
begin
  insert into public.rate_limits (rate_key,bucket) values ($1,window_id)
  on conflict on constraint rate_limits_pkey do update set hits = public.rate_limits.hits + 1
  returning hits into current_hits;
  return current_hits <= allowed;
end;
$$;
revoke all on function public.hit_rate_limit(text,integer,integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text,integer,integer) to service_role;

-- First-time setup only. Edit or remove these hours in /admin after setup.
insert into public.office_hours values (1,600,1020),(2,600,1020),(3,600,1020),(4,600,1020),(5,600,1020)
on conflict (weekday) do nothing;
commit;

