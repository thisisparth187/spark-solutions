# SPARK — Smart Parking Allocator

## Product Requirements Document

| Field | Detail |
|---|---|
| Event | CODEATHON, TECH FIESTA 2026, P.V.G's College, Pune |
| Date | 30 December 2026 |
| Problem statement | Theme 2: Smart City, Smart Campus — PS1 Smart Parking Allocator |
| Team | KataChamach: Parth Mangire (leader), Yash Thokne, Pallav Kulkarni, Ayush Barne |
| Repository | https://github.com/thisisparth187/spark-solutions |
| Tagline | Park by departure time, not by luck. |

---

## 1. Problem

Festival parking grounds have narrow lanes where one car parks in front of
another. The rear car cannot leave until the front car moves. Today,
volunteers assign slots by eye, so a driver who leaves late often blocks a
driver who needs to leave early. The result is trapped cars, arguments at
the gate, and volunteers running around finding owners.

The core insight: **a slot is not just empty or full. Whether it is safe
depends on when both drivers leave.**

## 2. Solution

SPARK assigns parking slots based on departure time, not just availability.

1. The driver enters vehicle number, gate, and earliest/latest departure time.
2. SPARK checks every lane. A front bay is given only to a driver who will
   definitely leave before the rear car needs to exit.
3. When many front bays are safe, SPARK picks the **tightest safe fit**, so
   roomier lanes stay free for later drivers.
4. If no front bay is safe, SPARK opens an empty lane and assigns the
   **rear bay first**.
5. If nothing is safe, the driver is waitlisted. SPARK never traps a car.
6. The driver sees the allocated slot on a full-screen explorable parking
   map, with a minimal detail card beside the car.

## 3. Users

| User | Need |
|---|---|
| Driver | Get a slot fast, know exactly where to park, leave on time without being blocked. |
| Gate volunteer (Gate A / Gate B) | Assign slots without thinking about every lane, handle holds, time changes and blocked pairs. |
| Organiser | One shared live view of the ground, no double-booking between gates, a request log. |

## 4. User flow

```text
Landing page (live counts)
  -> Login (Driver / Gate A volunteer / Gate B volunteer)
  -> Slot booking (vehicle, gate, floor, departure window)
  -> Booking confirmed toast
  -> Full-screen map opens directly, allocated bay highlighted
  -> Click any car: minimal slot card beside it
  -> Revise time / confirm hold / release / volunteer move if blocked
```

Pages: landing, login, slot booking, full-screen map. Booking never ends in
a popup; it opens the map directly.

## 5. Functional requirements

Priority: P0 = must work in demo, P1 = should work, P2 = if time permits.

| ID | Requirement | Priority | Acceptance check |
|---|---|---|---|
| FR-1 | Driver books with vehicle, gate, floor preference, earliest and latest departure. | P0 | Booking with latest departure 14:30 on Ground allocates the tightest safe front bay and shows safety margin. |
| FR-2 | Allocator never assigns a front bay that traps the rear car. | P0 | Unit test: unsafe front bay is rejected. |
| FR-3 | Tightest safe fit wins when multiple front bays are safe. | P0 | Unit test + demo booking shows smallest margin. |
| FR-4 | No safe front bay: open an empty lane, assign rear bay first. | P0 | Allocator returns rear bay of an empty lane. |
| FR-5 | Nothing safe: waitlist message, no assignment. | P0 | API returns 409 with waitlist message. |
| FR-6 | Full-screen explorable map: drag to pan, scroll/pinch to zoom, recenter. | P0 | Verified in browser; map fits and centres on load. |
| FR-7 | Map shows Zones A-F, central cross aisle, wall between middle rows, Gate A/B entry and exit bars. | P0 | 192 bays per floor render; zone labels visible. |
| FR-8 | Parking patterns vary by zone and floor. Ground = Festival Ground
   (A/B vertical, C/D angled, E/F horizontal, wall divider). Floor 1 =
   Office Deck (angled/vertical mix, planter divider, accessible bays).
   Floor 2 = Rooftop Deck (mostly horizontal, solar canopy divider, EV bays). | P1 | Patterns visible on map. |
| FR-9 | Booked bay shows top-view car; allocated bay green highlight + label; held bay dashed. No slot numbers on bays. | P0 | Screenshot verification. |
| FR-10 | Slot details in a minimal card beside the car, not a bottom sheet. | P0 | Clicking a car opens card with status, slot, duration, margin. |
| FR-11 | Temporary hold with 5-minute expiry; expired hold cannot be confirmed. | P0 | Confirm after expiry returns 410 and slot is released. |
| FR-12 | Departure-time revision rechecks the pair; blocked pair is flagged. | P0 | Unit test + revise flow flags blocked pair. |
| FR-13 | Blocked pair suggests a replacement bay; volunteer confirms the move. Nothing moves automatically. | P0 | Suggestion appears; move only after volunteer clicks. |
| FR-14 | Both gates share one state; same slot is never given twice. | P0 | Booking from Gate A is visible and unavailable at Gate B. |
| FR-15 | Floor picker with available counts; Ground, Floor 1, Floor 2. | P0 | Counts update after booking. |
| FR-16 | Gate request log and demo reset. | P1 | Log entries appear for book/hold/revise/release; reset restores seed. |
| FR-17 | Animations: booking-confirmed toast, allocated pulse, page fade-up, card pop. | P1 | Visible in demo; respects reduced-motion. |
| FR-18 | Supabase persistence when env vars are set; in-memory seed fallback otherwise. | P1 | Server logs storage mode; demo works with no env vars. |

## 6. Allocation algorithm

For a front car F and rear car R in one lane, with a 15-minute exit allowance:

```text
Safe if:  F.latestDeparture + 15 min <= R.earliestDeparture
Margin  = R.earliestDeparture - (F.latestDeparture + 15 min)
```

Order of decisions for every request:

1. Expire old holds first and release their bays.
2. Collect empty front bays whose rear bay is occupied and compatible
   (margin >= 0). Pick the smallest margin. Tie-break: floor order, zone,
   column, row.
3. Else pick the rear bay of an empty lane (both bays empty), lowest first.
4. Else return no allocation; driver is waitlisted.

Every allocation returns a human-readable reason, for example:
"Tightest safe fit: you leave by 14:30, rear car in A21 needs exit from
15:00, margin 15 min after the 15 min allowance."

Slot naming: `A23` = Zone A, Row 2, Column 3. Rows 1-2 form a pair above
the wall (Row 1 front, Row 2 rear). Rows 3-4 form the pair below it
(Row 4 front, Row 3 rear). Layout: 6 zones x 32 slots = 192 slots per
floor, 3 floors, 576 total.

## 7. Design requirements

- Minimal monochrome, Uber-style: white background, black text, grey
  surfaces, black pill buttons, one font (Inter), generous whitespace.
- Map is a grey asphalt panel inside the monochrome page: white bay lines,
  top-view monochrome cars, hatched wall bar, dashed aisle lines.
- Green is the only accent: allocated bay, booking-confirmed check, margin
  chip. No neon, no gradients, no rainbow status colours.
- Status by pattern: empty bay = available, car shown = booked, dashed
  outline = held, green highlight = allocated to you.
- Floating UI on the map like Google Maps: search bar, floor picker, zoom
  controls, legend, hint pill. Slot card floats beside the car.
- Animations everywhere but restrained: toast pop, allocated pulse, car
  fade-in, page fade-up. `prefers-reduced-motion` disables animation.

## 8. Technical architecture

| Layer | Technology | Job |
|---|---|---|
| Frontend | Vite + React (`client/`) | Landing, login, booking, explorable map, slot card, animations. |
| Backend | Node.js + Express (`server/`) | Allocation algorithm, holds, revision checks, shared gate state, request log. |
| Database | Supabase Postgres (`supabase/schema.sql`) | Persist bookings and request log when configured. |
| Fallback | In-memory seed data | Demo works offline with zero setup; server logs which mode is active. |

Deliberately not used: payment, GPS, number-plate recognition, 3D view,
real authentication. Demo login is a role selector; adding real auth would
cost build time and add nothing to the judging demo.

### API contract

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Server check. |
| GET | `/api/state` | Slots with status, counts, bookings, request log, storage mode. |
| POST | `/api/bookings` | Allocate or hold a bay. Body: vehicle, gate, floor, earliest, latest, mode. |
| POST | `/api/bookings/:id/confirm` | Confirm a hold before expiry. |
| POST | `/api/bookings/:id/release` | Release a slot. |
| PATCH | `/api/bookings/:id/revise` | Revise departure window; returns blocked flag and replacement suggestion. |
| POST | `/api/bookings/:id/move` | Volunteer-confirmed move to the suggested slot. |
| POST | `/api/reset` | Reset demo seed data. |

Times are minutes since midnight. Errors return `{ error: string }` with a
matching HTTP status (400 validation, 404 missing, 409 conflict/waitlist,
410 expired hold).

### Data model (Supabase)

`bookings`: id, vehicle, gate, slot_id, earliest, latest, status
(confirmed/held/expired/cancelled), hold_expires_at, margin, reason,
created_at. Index on (slot_id, status).

`request_log`: id, gate, message, created_at.

The service role key stays on the server in `server/.env` and is never in
client code or the repository. Without env vars the server uses seed data
and says so in its log.

## 9. Demo script (2 minutes)

1. Landing page: live counts, problem in one line. (15 sec)
2. Book a slot: vehicle, Gate A, Ground, departure 13:30-14:30. (20 sec)
3. Map opens directly. Toast: "Booking confirmed". Allocated bay pulses
   green. Slot card beside the car shows duration and 15-minute margin.
   Explain tightest safe fit. (35 sec)
4. Drag and zoom the map. Show zones, patterns, wall, floors. (25 sec)
5. Revise the front car's latest departure so the pair blocks. System flags
   it and suggests a replacement. Volunteer confirms the move. (25 sec)

Seed data is the team's own demo data, labelled as such. No organiser
dataset was issued for this statement.

## 10. Compliance mapping

| Rule / expectation | How SPARK meets it | Evidence |
|---|---|---|
| Write application code during the Codeathon | Code built and pushed during the event window. | GitHub commit history, 30 Dec 2026. |
| AI tools allowed with disclosure | AI use disclosed in README; team can explain the allocator. | `README.md` AI disclosure section. |
| Use issued data / own data | Team seed data, openly labelled demo data. | `server/src/seed.js`, README. |
| Working prototype | Full booking-to-map flow runs locally. | Run steps in README; browser-verified. |

Open question for organisers: the team registered under Theme 1 and built
Theme 2 PS1. Theme-switch permission is unconfirmed and should be checked
with organisers before submission.

## 11. Team split

| Member | Owns |
|---|---|
| Parth (leader) | Allocator, API, integration, demo |
| Yash | Landing, login, design system |
| Pallav | Booking flow, hold/confirm, revise, request log |
| Ayush | Map, seed data, tests, README |

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Supabase not configured at demo time | In-memory fallback; demo never depends on network setup. |
| Map runtime crash | Browser verification before every push: landing, map, booking, toast, slot card, zero console errors. |
| Theme switch not allowed | Confirm with organisers early; keep Theme 1 fallback explanation ready. |
| Judges ask how allocation works | One formula, one margin example, unit tests in `server/test/`. |

## 13. Out of scope

Payments, real authentication, GPS tracking, ANPR cameras, multi-ground
support, native mobile app. Each can be added later; none is needed to
prove the allocation idea.

## 14. Submission checklist

- [ ] Fresh clone runs: `server` then `client`, open localhost:5173
- [ ] Demo booking 13:30-14:30 allocates tightest fit with margin shown
- [ ] Map pans, zooms, floors switch, slot card opens beside car
- [ ] Hold expiry and blocked-pair revision shown or ready to show
- [ ] README, AI disclosure and this PRD in repository
- [ ] Theme-switch permission confirmed with organisers
- [ ] Presenter and laptop driver decided; demo reset before judging
