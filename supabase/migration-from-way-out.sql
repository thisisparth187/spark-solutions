-- SPARK migration for the "Way Out" schema already created in Supabase.
-- Paste into Supabase Dashboard -> SQL Editor -> Run. Safe to run again.
--
-- Why: the Way Out schema models 8 lanes x front/rear = 16 bays.
-- SPARK's map is 3 floors x Zones A-F x 32 slots = 576 slots, so bookings
-- need slot_id/floor/zone/row/col. The good parts are kept: config table,
-- idempotency request_key, one active booking per bay/vehicle, alerts,
-- audit_log, RLS locked to the service-role backend.

-- 1. Config: SPARK uses a 15-minute exit allowance.
alter table public.config
  add column if not exists floors text[] not null default array['G', 'F1', 'F2'],
  add column if not exists zones text[] not null default array['A', 'B', 'C', 'D', 'E', 'F'];

update public.config
set exit_allowance_minutes = 15,
    hold_duration_minutes = 5,
    gates = array['Gate A', 'Gate B']
where id = 1;

-- 2. Bookings: add SPARK slot columns.
alter table public.bookings
  add column if not exists slot_id text,
  add column if not exists floor text check (floor in ('G', 'F1', 'F2')),
  add column if not exists zone text check (zone in ('A', 'B', 'C', 'D', 'E', 'F')),
  add column if not exists row_no integer check (row_no between 1 and 4),
  add column if not exists col_no integer check (col_no between 1 and 8),
  add column if not exists reason text;

-- Old lane-based uniqueness no longer applies.
drop index if exists public.one_active_booking_per_bay;

create unique index if not exists one_active_booking_per_slot
  on public.bookings (slot_id)
  where status in ('hold', 'confirmed') and slot_id is not null;

create index if not exists bookings_slot_idx
  on public.bookings (floor, zone, slot_id);

-- 3. Alerts: point at slots instead of lanes.
alter table public.alerts
  add column if not exists slot_id text,
  add column if not exists suggested_slot_id text;

alter table public.alerts
  alter column lane_id drop not null;

-- 4. RLS stays on with no public policies: only the Node backend
--    (service-role key in server/.env) can read/write.
alter table public.config    enable row level security;
alter table public.bookings  enable row level security;
alter table public.alerts    enable row level security;
alter table public.audit_log enable row level security;

-- 5. Table privileges for the backend role. RLS bypass alone is not
--    enough: without grants, PostgREST returns
--    "permission denied for table bookings".
grant usage on schema public to service_role;
grant all privileges on table public.config to service_role;
grant all privileges on table public.bookings to service_role;
grant all privileges on table public.alerts to service_role;
grant all privileges on table public.audit_log to service_role;
grant all privileges on all sequences in schema public to service_role;

-- 6. Drop the old Way Out lane checks. SPARK rows have slot_id + position
--    but lane_id is null, which violated bookings_check1
--    ("lane_id and position must be null together or set together").
do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname, conrelid::regclass::text as table_name
    from pg_constraint
    where conrelid in ('public.bookings'::regclass, 'public.alerts'::regclass)
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%lane_id%'
  loop
    execute format('alter table %s drop constraint %I',
      constraint_row.table_name, constraint_row.conname);
  end loop;
end $$;

-- 7. Arrival time from the booking form.
alter table public.bookings add column if not exists arrival_time time;

-- 8. Booking ticket QR check-in.
alter table public.bookings add column if not exists checkin_token text;
alter table public.bookings add column if not exists checked_in_at timestamptz;
notify pgrst, 'reload schema';

-- 9. User accounts for login (password stored only as salted hash).
create table if not exists public.users (
  id text primary key,
  name text not null,
  phone text not null unique,
  vehicle text,
  role text not null default 'driver',
  password_salt text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.users enable row level security;
grant all privileges on table public.users to service_role;
notify pgrst, 'reload schema';

-- 10. Booking date (single-tenant parking lot).
alter table public.bookings add column if not exists booking_date date;
notify pgrst, 'reload schema';
