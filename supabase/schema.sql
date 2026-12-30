-- SPARK Supabase schema. Run this in the Supabase SQL editor.
-- The Node server uses the service role key, so RLS policies are not
-- required for the demo. Do not expose the service role key in the client.

create table if not exists public.bookings (
  id text primary key,
  vehicle text not null,
  gate text not null default 'A',
  slot_id text not null,
  earliest integer not null,
  latest integer not null,
  status text not null check (status in ('confirmed', 'held', 'expired', 'cancelled')),
  hold_expires_at timestamptz,
  margin integer,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists bookings_slot_status_idx
  on public.bookings (slot_id, status);

create table if not exists public.request_log (
  id text primary key,
  gate text not null default 'A',
  message text not null,
  created_at timestamptz not null default now()
);
