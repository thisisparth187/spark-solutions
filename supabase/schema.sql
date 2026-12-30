-- SPARK — Smart Parking Allocator (Supabase / PostgreSQL)
-- Fresh setup: paste into Supabase Dashboard -> SQL Editor -> Run.
-- If you already created the "Way Out" tables, run
-- migration-from-way-out.sql instead. Safe to run again.

create table if not exists public.config (
  id integer primary key check (id = 1),
  lane_count integer not null default 8 check (lane_count > 0),
  exit_allowance_minutes integer not null default 15 check (exit_allowance_minutes >= 0),
  hold_duration_minutes integer not null default 5 check (hold_duration_minutes > 0),
  gates text[] not null default array['Gate A', 'Gate B'],
  floors text[] not null default array['G', 'F1', 'F2'],
  zones text[] not null default array['A', 'B', 'C', 'D', 'E', 'F']
);
insert into public.config (id, lane_count, exit_allowance_minutes, hold_duration_minutes, gates)
values (1, 8, 15, 5, array['Gate A', 'Gate B'])
on conflict (id) do nothing;

create table if not exists public.bookings (
  booking_id bigint generated always as identity primary key,
  driver_name text not null,
  vehicle_id text not null,
  contact text,
  gate text not null,
  arrival_time time,
  checkin_token text,
  checked_in_at timestamptz,
  earliest_departure time not null,
  latest_departure time not null,
  request_type text not null check (request_type in ('hold', 'confirmed')),
  status text not null check (status in ('hold', 'confirmed', 'waitlisted', 'expired', 'cancelled', 'departed')),
  lane_id integer,
  slot_id text,
  floor text check (floor in ('G', 'F1', 'F2')),
  zone text check (zone in ('A', 'B', 'C', 'D', 'E', 'F')),
  row_no integer check (row_no between 1 and 4),
  col_no integer check (col_no between 1 and 8),
  position text check (position in ('front', 'rear')),
  margin_minutes integer,
  reason text,
  hold_expires_at timestamptz,
  request_key text not null unique,
  created_at timestamptz not null default now(),
  check (earliest_departure <= latest_departure),
  check (status <> 'hold' or hold_expires_at is not null)
);
create unique index if not exists one_active_booking_per_slot
  on public.bookings (slot_id)
  where status in ('hold', 'confirmed') and slot_id is not null;
create unique index if not exists one_active_booking_per_vehicle
  on public.bookings (vehicle_id)
  where status in ('hold', 'confirmed', 'waitlisted');
create index if not exists bookings_status_idx on public.bookings (status);
create index if not exists bookings_slot_idx on public.bookings (floor, zone, slot_id);

create table if not exists public.alerts (
  alert_id bigint generated always as identity primary key,
  lane_id integer,
  slot_id text,
  front_booking_id bigint not null references public.bookings (booking_id),
  rear_booking_id bigint not null references public.bookings (booking_id),
  deficit_minutes integer not null check (deficit_minutes > 0),
  suggested_lane_id integer,
  suggested_slot_id text,
  suggested_position text check (suggested_position in ('front', 'rear')),
  suggested_margin integer,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.audit_log (
  log_id bigint generated always as identity primary key,
  gate text,
  booking_id bigint references public.bookings (booking_id),
  event_type text not null,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.config enable row level security;
alter table public.bookings enable row level security;
alter table public.alerts enable row level security;
alter table public.audit_log enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.config to service_role;
grant all privileges on table public.bookings to service_role;
grant all privileges on table public.alerts to service_role;
grant all privileges on table public.audit_log to service_role;
grant all privileges on all sequences in schema public to service_role;
