# Spark — Smart Parking Allocator

## Product Requirements Document

**Park by departure time, not by luck.**

Team KataChamach · CODEATHON, TECH FIESTA 2026, P.V.G's College, Pune
Parth Mangire · Yash Thokne · Pallav Kulkarni · Ayush Barne
Repository: github.com/thisisparth187/spark-solutions

---

## 1. Problem

In festival and campus parking, cars park nose-to-tail in narrow tandem lanes. One car parks in front of another. If the front car leaves late, the rear car is trapped, even though its driver is ready to go.

Most parking systems only check whether a slot is empty. They do not check when each car will leave, so blocked cars, arguments and gate chaos follow.

## 2. Solution

Spark assigns parking slots by departure time. A driver enters arrival time and an earliest–latest departure window. Spark gives a front bay only to a driver who will definitely leave before the car behind them needs to exit.

Spark never assigns a slot that traps another car.

## 3. Users and roles

| Role | Access |
|---|---|
| Guest | Landing page and live map view. Cannot book. |
| Driver | Sign up and login, book slots, ticket QR, view bookings, revise departure, release slot. |
| Admin | One seeded admin account only. Login lands on live map, can remove any booking. Admin signup is not allowed. |

Seeded admin: phone 9000000001, password admin123 for demo. Change with ADMIN_PHONE and ADMIN_PASSWORD in server/.env for production.

## 4. Core algorithm: tightest safe fit

For a front car F and rear car R, with a 15-minute exit allowance:

```text
F.latestDeparture + 15 min <= R.earliestDeparture
Safety margin = R.earliestDeparture - (F.latestDeparture + 15 min)
```

1. Check every empty front bay whose rear bay is occupied and compatible.
2. Pick the tightest safe fit: smallest safety margin, so roomier lanes stay free.
3. If no front bay is safe, open an empty lane and assign the rear bay first.
4. If nothing is safe, waitlist the driver. Never trap a car.

Every allocation returns a human-readable reason with slot, rear car and margin. Demo: latest departure 14:30 on Ground allocates A11 with 15-minute margin.

## 5. User flow

1. Driver opens landing page and logs in or signs up.
2. Driver opens Book a slot and enters name, phone, vehicle, gate, floor preference, booking date, arrival, earliest and latest departure.
3. Spark validates the form and assigns the tightest safe bay.
4. Floating booking-confirmed rectangle shows bay, vehicle, gate, date, departure window and unique ticket QR. Driver saves QR or closes popup.
5. Driver taps Live map. Assigned bay is centred and green, slot card shows margin, revise and release controls.
6. Driver can view all bookings, open any booking on live map, revise departure time, or release slot.
7. Admin logs in, lands only on live map, clicks any car and can remove booking.

## 6. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR1 | Guest cannot book; login required before booking, enforced in UI and backend. | Must |
| FR2 | Signup creates Driver only. Admin cannot be created from signup. | Must |
| FR3 | Booking form: date, arrival, earliest/latest departure, gate, floor, vehicle. | Must |
| FR4 | Validation: real name, valid Indian phone if entered, vehicle format MH12-AB-1234, arrival before departure, latest after earliest, no past booking date. | Must |
| FR5 | Tightest safe fit allocation with 15-minute exit allowance and reason. | Must |
| FR6 | Booking confirmation floating rectangle with close button, no scrollbar, ticket QR and Save ticket QR. | Must |
| FR7 | Full-screen explorable live map: drag pan, scroll/pinch zoom, floor picker, legend, zoom and current-location controls. | Must |
| FR8 | All own bookings highlighted green on every floor. | Must |
| FR9 | Owner-only revise and release. Other drivers see read-only slot details. Backend checks vehicle ownership. | Must |
| FR10 | Departure revision rechecks pair, flags blocked pair, suggests replacement bay, moves only after approval. | Must |
| FR11 | View your bookings page with release and live-map actions. | Must |
| FR12 | Admin live-map only, remove booking from slot popup, logout top right. | Must |
| FR13 | Both gates share one state; same slot never given twice. | Must |
| FR14 | Booking stays confirmed until driver releases or admin removes. No auto-cancel. | Must |
| FR15 | Spark logo across website, favicon, logo click goes to top of home page. | Should |
| FR16 | Tandem parking image section on landing with matched navy/blue colours. | Should |
| FR17 | Autofill demo account and demo booking data for fast judging demo. | Should |

## 7. Map and layout

- 3 floors, Zones A–F, 192 slots per floor, 576 total.
- Ground: Festival Ground, grey asphalt, wall divider.
- Floor 1: Office Deck, warm deck, planter divider, accessible bays.
- Floor 2: Rooftop Deck, light deck, solar canopy divider, EV bays.
- Slot naming A23 = Zone A, Row 2, Column 3. Rows 1–2 pair above wall, Rows 3–4 pair below wall.
- Gate A entry and exit, Gate B entry and exit, central cross aisle.
- Status by pattern: empty bay available, car booked, green allocated to you.

## 8. Design requirements

- Minimal monochrome Uber-style UI: white background, black text, grey surfaces, black pill buttons.
- Green only for allocated slot, confirmation and margin.
- Landing: Festival Parking Made Easy hero, real car visual, dynamic island navbar, rolling stats, how it works, tandem parking section, floors, FAQ, final CTA.
- Booking form: clean driver-information card, required asterisks, inline errors, 15-minute allowance info icon.
- Animations restrained: confirmation check, toast fade, allocated pulse, page fade, button press.
- Mobile layout verified; map controls and slot card must not overlap.

## 9. Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vite + React |
| Backend | Node.js + Express |
| Database | Supabase Postgres, optional for demo |
| QR | qrcode package |
| Tests | Node test runner |

Without Supabase env vars, server runs on in-memory seed data for offline demo. With Supabase, bookings, users, alerts and audit log persist.

## 10. Data model

- users: id, name, phone unique, vehicle, role, password_salt, password_hash, created_at. Plain password never stored.
- bookings: driver, vehicle, contact, gate, floor, zone, slot, position, booking date, arrival, earliest/latest departure, status, margin, reason, ticket token, checked-in time.
- alerts: blocked front/rear pair, deficit, suggested slot, open/resolved.
- audit_log: booking events, revisions, moves, admin removals, check-ins.
- config: floors, zones, exit allowance 15 minutes, hold duration, gates.

## 11. API

- GET /api/health, GET /api/state
- POST /api/auth/register, POST /api/auth/login, GET /api/auth/me, POST /api/auth/logout
- POST /api/bookings, driver session required
- POST /api/bookings/:id/confirm, release; PATCH revise; PATCH /api/bookings/by-vehicle/revise; POST move
- DELETE /api/admin/bookings/:id
- POST /api/checkin, POST /api/checkin/manual, backend only; check-in UI removed
- POST /api/reset

## 12. Removed and out of scope

Removed by team decision: gate entrance QR boards, gate check-in page, admin move car, separate admin panel, admin signup, hold button in booking form, parking-ground field, exit-allowance form field, no-show auto-release.

Out of scope: payment, GPS navigation, number-plate recognition, 3D map, native mobile app, multi-tenant lots.

## 13. Testing and verification

- Allocator tests 4/4: slot count, tightest fit, unsafe rejection, blocked pair.
- Frontend production build passes.
- UI verified in real browser before push: landing, login, booking, confirmation, map, popup reopen, own bookings green, admin remove, logo scroll top, mobile map, zero console errors.
- Demo videos: screen recording, launch video with voiceover/captions, team recording with voiceover.

## 14. Demo script

1. Landing: Festival Parking Made Easy, tandem parking problem.
2. Guest tries booking, login required.
3. Driver login, autofill demo data, allocate bay.
4. Booking confirmed rectangle, ticket QR, A11 margin 15 min.
5. Live map green slot, explore floors, revise/release, view bookings.
6. Admin login, live map only, remove booking.
7. Close: Park by departure time, not by luck.

## 15. Risks and open items

- Team registered Theme 1 and built Theme 2 PS1; organiser theme-switch permission to confirm.
- Live Supabase seed/user persistence to verify on team laptop after running latest migration.
- Admin remove endpoint needs backend role authorization before production.
- Landing copy still mentions gate scanning in places; update if team wants removal reflected everywhere.

## 16. AI disclosure

AI tools were used during the Codeathon for implementation assistance, as allowed with disclosure. Problem selection, algorithm rules, design direction and final decisions were made by the team.
