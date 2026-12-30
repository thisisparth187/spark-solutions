# SPARK — Smart Parking Allocator

**Park by departure time, not by luck.**

In narrow parking lanes, one car parks in front of another. If the front car
leaves late, the rear car is trapped. SPARK assigns slots based on departure
time, not just on which slot is empty.

A driver enters their earliest and latest departure time. SPARK gives a front
bay only to a driver who will definitely leave before the car behind them
needs to exit. When many front bays are safe, SPARK picks the tightest safe
fit, so roomier lanes stay free. If no front bay is safe, SPARK opens an
empty lane and assigns the rear bay first. SPARK never assigns a slot that
traps another car.

Full product requirements: [docs/PRD.md](docs/PRD.md)

## Features

- Landing page with live available / booked / held counts
- Demo login for driver and gate volunteers (Gate A / Gate B)
- Slot booking with vehicle number, gate, floor preference and departure window
- Full-screen explorable parking map like Google Maps: drag to pan, scroll or
  pinch to zoom, floating search bar, floor picker, legend and bottom sheet
- BookMyShow-style slot layout: 192 slots per floor, Zones A-F around a central
  cross aisle, wall between the middle rows of each zone, entry/exit bars.
  Parking patterns vary by zone: vertical, angled and horizontal bays.
  Each floor has its own design: Ground = Festival Ground (wall divider),
  Floor 1 = Office Deck (planter divider, accessible bays), Floor 2 =
  Rooftop Deck (solar canopy divider, EV bays)
- Monochrome Uber-style design. Booked bays show a top-view car, allocated bay
  is highlighted green, held bay has a dashed outline. Slot details open in a
  minimal card beside the car, not a bottom sheet
- Allocation popup, e.g. "Slot A11 allocated", with reason and directions
- Temporary hold with expiry. An expired hold cannot be confirmed
- Departure-time revision flags blocked pairs and suggests a replacement bay.
  A volunteer confirms the move; nothing moves automatically
- One shared state for both gates, so the same slot is never given twice
- Request log from both gates and one-click demo reset

## How the algorithm works

For a front car F and rear car R, with a 15-minute exit allowance:

`F.latestDeparture + 15 min <= R.earliestDeparture`

Safety margin = `R.earliestDeparture - (F.latestDeparture + 15 min)`

1. Expire old holds first.
2. Check every empty front bay whose rear bay is occupied and compatible.
   Pick the smallest safety margin (tightest safe fit). Tie: lower lane first.
3. If no front bay is safe, open an empty lane and assign the rear bay first.
4. If nothing is safe, waitlist the driver. Never trap a car.

Slot naming: `A23` = Zone A, Row 2, Column 3. Rows 1–2 form one pair above
the wall (Row 1 front, Row 2 rear) and Rows 3–4 form the pair below it
(Row 4 front, Row 3 rear).

Demo: book with latest departure **14:30** on the Ground floor. SPARK picks
the tightest safe front bay and shows the safety margin in the popup.

## Tech stack

- Frontend: Vite + React (`client/`)
- Backend: Node.js + Express (`server/`)
- Database: Supabase Postgres (`supabase/schema.sql`), optional for demo.
  Without Supabase env vars the server runs on in-memory seed data so the
  demo works offline. With env vars set, bookings and the request log persist
  to Supabase.

## Run locally

Terminal 1, backend:

```bash
cd server
npm install
npm run dev
```

Terminal 2, frontend:

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to the Node
server on port 4000.

## Supabase setup (optional)

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor. If you already
   created the earlier "Way Out" tables, run
   `supabase/migration-from-way-out.sql` instead; it adds SPARK slot
   columns (slot_id/floor/zone/row/col) and keeps config, alerts,
   audit_log, idempotency and RLS.
3. Copy `.env.example` to `server/.env` and fill `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY`. The service role key stays on the server only;
   never put it in client code.

## Tests

```bash
npm test
```

Allocator tests cover tightest-fit selection, unsafe front bay rejection, and
blocked-pair detection after a time revision.

## Team

Parth Mangire (leader), Yash Thokne, Pallav Kulkarni, Ayush Barne

## AI disclosure

AI tools were used during the event for planning, design references, and code
assistance, as allowed by the organisers. The team reviewed and integrated
all code and can explain the allocation logic.
