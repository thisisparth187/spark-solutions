<div align="center">

# Spark

### Smart Parking Allocator

<p align="center">
  <strong>Park by departure time, not by luck.</strong>
</p>

<p align="center">
  <i>Spark assigns parking slots by departure time, so no car ever gets trapped behind another car in narrow front-and-rear parking lanes.</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React Vite">
  <img src="https://img.shields.io/badge/Node.js-Express-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js Express">
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase Postgres">
  <img src="https://img.shields.io/badge/Tests-4%2F4%20passing-12805C?style=for-the-badge" alt="Tests passing">
</p>

<p align="center">
  <a href="https://github.com/thisisparth187/spark-solutions/stargazers">
    <img src="https://img.shields.io/badge/⭐%20Give%20a%20Star-Support%20the%20project-111111?style=for-the-badge" alt="Give a Star">
  </a>
</p>

<p align="center"><strong>Parking that thinks ahead</strong></p>

| 576 | 3 | 15 min | 0 |
|:---:|:---:|:---:|:---:|
| total slots | floors | exit allowance | trapped cars |

</div>

<hr>

## The problem

In festival and campus parking, cars park nose-to-tail in narrow lanes. One car parks in **front** of another. If the front car leaves late, the rear car is **trapped** — even though its driver is ready to go.

Most parking systems only check whether a slot is empty. Spark checks **when each car will leave**.

## How Spark solves it

A driver enters arrival time and an earliest–latest departure window. Spark gives a front bay only to a driver who will definitely leave before the car behind them needs to exit.

For a front car `F` and rear car `R`, with a 15-minute exit allowance:

```text
F.latestDeparture + 15 min <= R.earliestDeparture

Safety margin = R.earliestDeparture - (F.latestDeparture + 15 min)
```

1. Check every empty front bay whose rear bay is occupied and compatible.
2. Pick the **tightest safe fit** — the smallest safety margin — so roomier lanes stay free.
3. If no front bay is safe, open an empty lane and assign the **rear bay first**.
4. If nothing is safe, waitlist the driver. **Spark never assigns a slot that traps another car.**

Every allocation comes with a human-readable reason, for example:

> Tightest safe fit: you leave by 14:30, rear car in A21 needs exit from 15:00, margin 15 min after the 15 min allowance.

## Features

- **Role-based access** — guests cannot book; drivers book slots; the seeded admin manages the live map. Admin accounts cannot be created from signup.
- **Booking with date** — booking date, arrival time, earliest and latest departure, gate, floor preference, with full frontend and backend validation.
- **Ticket QR** — every booking gets a unique QR ticket to save or screenshot and show at the gate.
- **Live explorable map** — full-screen Google Maps-style map: drag to pan, scroll or pinch to zoom, floor picker, legend, slot card beside the car.
- **All your bookings glow green** — every bay belonging to your account is highlighted, with revise time and release slot controls.
- **View your bookings** — all active bookings in one place, each opening directly on the live map.
- **Departure revision** — changing departure time rechecks the front/rear pair, flags blocked pairs, and suggests a replacement bay for approval. Nothing moves automatically.
- **Admin on the live map** — admin login lands only on the live map and can remove any booking from the slot popup.
- **One shared state for both gates** — Gate A and Gate B can never give the same slot twice.
- **Monochrome design** — Uber-style clean UI, Spark logo and favicon, green only for your allocated slot.

## The map

| Floor | Name | Design |
|---|---|---|
| Ground | Festival Ground | Grey asphalt, wall divider |
| Floor 1 | Office Deck | Warm deck, planter divider, accessible bays |
| Floor 2 | Rooftop Deck | Light open-sky deck, solar canopy, EV bays |

192 slots per floor, Zones A–F around a central cross aisle, wall between the middle rows of each zone. Slot naming: `A23` = Zone A, Row 2, Column 3. Rows 1–2 pair above the wall, Rows 3–4 pair below it.

## Getting started

### Run locally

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

Open http://localhost:5173

### Demo accounts

| Role | Phone | Password |
|---|---|---|
| Driver | Sign up, or use **Autofill demo account** | `spark123` |
| Admin | `9000000001` | `admin123` |

Change the admin credentials in production with `ADMIN_PHONE` and `ADMIN_PASSWORD` in `server/.env`.

### Try the algorithm

Book with latest departure **14:30** on the Ground floor. Spark picks the tightest safe front bay, **A11**, with a **15-minute safety margin**, and explains why in the slot card.

## Supabase setup

Supabase is optional for the demo. Without env vars, the server runs on in-memory seed data so the demo works offline. With Supabase connected, bookings, users, alerts and the audit log persist to Postgres.

1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) for a fresh database, or [`supabase/migration-from-way-out.sql`](supabase/migration-from-way-out.sql) for an existing one.
3. Put the secret key in `server/.env` only — never in chat, GitHub, or the frontend:

```bash
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-secret-key
ADMIN_PHONE=9000000001
ADMIN_PASSWORD=change-this
```

Passwords are never stored in plain text. Only a salted scrypt hash (`password_salt` + `password_hash`) is saved in the `users` table.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vite + React |
| Backend | Node.js + Express |
| Database | Supabase Postgres, optional for demo |
| QR tickets | `qrcode` |
| Tests | Node test runner, allocator tests |

## Project structure

```text
client/     Vite React app: landing, login, booking, ticket QR, live map
server/     Express API: allocator, auth, bookings, admin, audit log
supabase/   Postgres schema and migration
docs/       Product requirements and launch video composition
```

## Tests

```bash
npm test
npm run build
```

Allocator tests cover slot count, tightest safe fit, unsafe bay rejection, and blocked-pair revision.

## Documentation

Full product requirements: [docs/PRD.md](docs/PRD.md)

Launch video composition: [docs/launch-video.html](docs/launch-video.html)

## Team

**Team KataChamach** — CODEATHON, TECH FIESTA 2026, P.V.G's College, Pune.

Parth Mangire · Yash Thokne · Pallav Kulkarni · Ayush Barne

## AI disclosure

AI tools were used during the Codeathon for implementation assistance, as allowed with disclosure. The problem selection, algorithm rules, design direction and final decisions were made by the team.

---

<div align="center">

**Spark — Park by departure time, not by luck.**

</div>
