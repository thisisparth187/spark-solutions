import "dotenv/config";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import cors from "cors";
import express from "express";
import { allocate, checkPair, suggestReplacement } from "./allocator.js";
import { HOLD_MINUTES } from "./layout.js";
import {
  addBooking,
  addLog,
  bookings,
  expireHolds,
  initStore,
  publicState,
  resetStore,
  slots,
  updateBooking,
} from "./store.js";
import {
  loadUsersFromSupabase,
  saveAlertToSupabase,
  saveUserToSupabase,
  supabase,
} from "./supabase.js";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4000;

function parseWindow(body) {
  const earliest = Number(body.earliest);
  const latest = Number(body.latest);
  if (!Number.isFinite(earliest) || !Number.isFinite(latest)) {
    return { error: "Earliest and latest departure are required." };
  }
  if (earliest < 0 || latest > 24 * 60 || earliest > latest) {
    return { error: "Departure window is invalid. Earliest must be before latest." };
  }
  return { earliest, latest };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "spark-server" });
});

app.get("/api/state", (_req, res) => {
  res.json(publicState());
});

const VEHICLE_PATTERN = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/;
const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]{2,}$/;
const PHONE_PATTERN = /^(\+91)?[6-9][0-9]{9}$/;

function validateBooking(body) {
  const errors = {};
  const vehicle = normalizeVehicle(body.vehicle);
  if (!vehicle) errors.vehicle = "Vehicle number is required.";
  else if (!VEHICLE_PATTERN.test(vehicle))
    errors.vehicle = "Enter a valid vehicle number like MH12-AB-1234.";
  const driverName = String(body.driverName || "").trim();
  if (!driverName) errors.driverName = "Driver name is required.";
  else if (!NAME_PATTERN.test(driverName))
    errors.driverName = "Enter a valid driver name (letters only).";
  const contact = String(body.contact || "").replace(/[\s-]/g, "");
  if (contact && !PHONE_PATTERN.test(contact))
    errors.contact = "Enter a valid 10-digit phone number.";
  if (!["A", "B"].includes(body.gate || "A")) errors.gate = "Select Gate A or Gate B.";
  if (!["any", "G", "F1", "F2"].includes(body.floor || "any"))
    errors.floor = "Select a valid floor.";
  if (!body.bookingDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.bookingDate))
    errors.bookingDate = "Select a booking date.";
  else if (body.bookingDate < new Date().toISOString().slice(0, 10))
    errors.bookingDate = "Booking date cannot be in the past.";
  const arrival = Number(body.arrival);
  const earliest = Number(body.earliest);
  const latest = Number(body.latest);
  if (!Number.isFinite(arrival)) errors.arrival = "Arrival time is required.";
  if (Number.isFinite(arrival) && Number.isFinite(earliest) && arrival >= earliest)
    errors.arrival = "Arrival must be before earliest departure.";
  return errors;
}


const users = new Map();
const sessions = new Map();

// Seeded admin only. Admin accounts can never be created from signup.
const ADMIN_PHONE = process.env.ADMIN_PHONE || "9000000001";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(password, salt, 64).toString("hex") };
}
{
  const { salt, hash } = hashPassword(ADMIN_PASSWORD);
  users.set(ADMIN_PHONE, {
    id: "admin-1",
    name: "Admin",
    phone: ADMIN_PHONE,
    vehicle: null,
    role: "admin",
    salt,
    hash,
  });
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    vehicle: user.vehicle,
    role: user.role,
  };
}
function issueSession(user) {
  const token = randomBytes(32).toString("hex");
  sessions.set(token, user.id);
  return token;
}

app.post("/api/auth/register", (req, res) => {
  const { name, phone, vehicle, password } = req.body || {};
  const role = "driver"; // signup always creates a driver, never admin
  const cleanPhone = String(phone || "").replace(/[\s-]/g, "");
  if (!NAME_PATTERN.test(String(name || "").trim()))
    return res.status(400).json({ error: "Enter a valid name." });
  if (!PHONE_PATTERN.test(cleanPhone))
    return res.status(400).json({ error: "Enter a valid 10-digit phone number." });
  if (!password || String(password).length < 6)
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  if (role === "driver" && vehicle && !VEHICLE_PATTERN.test(normalizeVehicle(vehicle)))
    return res.status(400).json({ error: "Enter a valid vehicle number like MH12-AB-1234." });
  if (users.has(cleanPhone))
    return res.status(409).json({ error: "Account already exists. Please login." });
  const { salt, hash } = hashPassword(String(password));
  const user = {
    id: `user-${Date.now()}-${randomBytes(4).toString("hex")}`,
    name: String(name).trim(),
    phone: cleanPhone,
    vehicle: vehicle ? String(vehicle).trim().toUpperCase() : null,
    role,
    salt,
    hash,
  };
  users.set(cleanPhone, user);
  saveUserToSupabase(user);
  return res.status(201).json({ user: publicUser(user), token: issueSession(user) });
});

app.post("/api/auth/login", (req, res) => {
  const cleanPhone = String(req.body?.phone || "").replace(/[\s-]/g, "");
  const user = users.get(cleanPhone);
  if (!user) return res.status(401).json({ error: "Account not found. Please sign up first." });
  const { hash } = hashPassword(String(req.body?.password || ""), user.salt);
  const given = Buffer.from(hash);
  const expected = Buffer.from(user.hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return res.status(401).json({ error: "Wrong password." });
  return res.json({ user: publicUser(user), token: issueSession(user) });
});

app.get("/api/auth/me", (req, res) => {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const userId = sessions.get(token);
  const user = [...users.values()].find((candidate) => candidate.id === userId);
  if (!user) return res.status(401).json({ error: "Session expired. Please login again." });
  return res.json({ user: publicUser(user) });
});

app.post("/api/auth/logout", (req, res) => {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  sessions.delete(token);
  return res.json({ ok: true });
});

function ticketFor(booking) {
  return {
    bookingId: booking.id,
    token: booking.checkinToken,
    payload: JSON.stringify({
      type: "spark-ticket",
      bookingId: booking.id,
      token: booking.checkinToken,
    }),
  };
}

app.post("/api/bookings", (req, res) => {
  expireHolds();
  const authToken = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const authUserId = sessions.get(authToken);
  const authUser = [...users.values()].find((candidate) => candidate.id === authUserId);
  if (!authUser) {
    return res.status(401).json({ error: "Please login to book a slot." });
  }
  if (authUser.role !== "driver") {
    return res.status(403).json({ error: "Only drivers can book slots. Admins manage the live map." });
  }
  const { vehicle, driverName, contact, gate = "A", mode = "confirm", floor = "any", arrival, bookingDate } = req.body || {};
  const fieldErrors = validateBooking(req.body || {});
  if (Object.keys(fieldErrors).length > 0) {
    return res.status(400).json({
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    });
  }
  const window = parseWindow(req.body || {});
  if (window.error) return res.status(400).json({ error: window.error });

  const result = allocate({
    slots,
    bookings,
    earliest: window.earliest,
    latest: window.latest,
    floor,
  });
  if (!result) {
    addLog(gate, `No safe slot for ${vehicle}; waitlisted.`);
    return res.status(409).json({
      error: "No safe slot available. Driver waitlisted; no car was trapped.",
    });
  }

  const booking = {
    id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    vehicle: String(vehicle).trim().toUpperCase(),
    driverName: driverName ? String(driverName).trim() : null,
    contact: contact ? String(contact).trim() : null,
    gate,
    slotId: result.slot.id,
    bookingDate: bookingDate || null,
    arrival: Number.isFinite(Number(arrival)) ? Number(arrival) : null,
    earliest: window.earliest,
    latest: window.latest,
    status: mode === "hold" ? "held" : "confirmed",
    holdExpiresAt:
      mode === "hold"
        ? new Date(Date.now() + HOLD_MINUTES * 60 * 1000).toISOString()
        : null,
    margin: result.margin,
    checkinToken: randomBytes(24).toString("hex"),
    checkedInAt: null,
    reason: result.reason,
    createdAt: new Date().toISOString(),
  };
  addBooking(booking);
  addLog(
    gate,
    `${booking.status === "held" ? "Held" : "Booked"} ${result.slot.floorLabel} ${result.slot.code} for ${booking.vehicle} from Gate ${gate}.`,
  );
  return res.status(201).json({ booking, ticket: ticketFor(booking), slot: result.slot, state: publicState() });
});

function normalizeVehicle(value) {
  return String(value || "").trim().toUpperCase().replace(/[\s-]/g, "");
}

function requireOwner(req, res, booking) {
  const vehicle = normalizeVehicle(req.body?.vehicle);
  if (!vehicle || vehicle !== normalizeVehicle(booking.vehicle)) {
    res.status(403).json({
      error: "Only the driver who booked this slot can change it. Vehicle number does not match this booking.",
    });
    return false;
  }
  return true;
}

function findBooking(req, res) {
  expireHolds();
  const booking = bookings.find((candidate) => candidate.id === req.params.id);
  if (!booking) {
    res.status(404).json({ error: "Booking not found." });
    return null;
  }
  return booking;
}

app.post("/api/bookings/:id/confirm", (req, res) => {
  const booking = findBooking(req, res);
  if (!booking) return;
  if (!requireOwner(req, res, booking)) return;
  if (booking.status === "expired") {
    return res.status(410).json({
      error: "This hold has expired and cannot be confirmed. Please book again.",
      state: publicState(),
    });
  }
  if (booking.status !== "held") {
    return res.status(409).json({ error: "Only a held booking can be confirmed." });
  }
  booking.status = "confirmed";
  booking.holdExpiresAt = null;
  updateBooking(booking);
  addLog(booking.gate, `Confirmed ${booking.slotId} for ${booking.vehicle}.`);
  return res.json({ booking, state: publicState() });
});

app.post("/api/bookings/:id/release", (req, res) => {
  const booking = findBooking(req, res);
  if (!booking) return;
  if (!requireOwner(req, res, booking)) return;
  booking.status = "cancelled";
  booking.holdExpiresAt = null;
  updateBooking(booking);
  addLog(booking.gate, `Released ${booking.slotId} (${booking.vehicle}).`);
  return res.json({ booking, state: publicState() });
});

function handleRevise(req, res, booking) {
  const window = parseWindow(req.body || {});
  if (window.error) return res.status(400).json({ error: window.error });
  booking.earliest = window.earliest;
  booking.latest = window.latest;
  updateBooking(booking);

  const pair = checkPair({ slots, bookings, slotId: booking.slotId });
  let suggestion = null;
  if (pair.blocked && pair.frontBooking) {
    const replacement = suggestReplacement({
      slots,
      bookings,
      frontBooking: pair.frontBooking,
    });
    if (replacement) {
      suggestion = {
        bookingId: pair.frontBooking.id,
        fromSlotId: pair.frontBooking.slotId,
        toSlot: replacement.slot,
        margin: replacement.margin,
        reason: replacement.reason,
      };
    }
    addLog(
      booking.gate,
      suggestion
        ? `Blocked pair flagged at ${pair.front.code}/${pair.rear.code} by ${Math.abs(pair.margin)} min after revision by ${booking.vehicle}; replacement suggested, awaiting operator approval.`
        : `Blocked pair flagged at ${pair.front.code}/${pair.rear.code} by ${Math.abs(pair.margin)} min after revision by ${booking.vehicle}; no replacement bay, marked for manual handling.`,
    );
    saveAlertToSupabase({
      frontBooking: pair.frontBooking,
      rearBooking: pair.rearBooking,
      margin: pair.margin,
      suggestion,
    });
  } else {
    addLog(
      booking.gate,
      `Departure time revised for ${booking.vehicle} at ${booking.slotId}; lane safe, margin ${pair.margin ?? "n/a"} min. Any open alert for this lane is resolved.`,
    );
  }
  return res.json({
    booking,
    blocked: pair.blocked,
    margin: pair.margin ?? null,
    manualHandling: Boolean(pair.blocked && !suggestion),
    suggestion,
    state: publicState(),
  });
}

app.patch("/api/bookings/by-vehicle/revise", (req, res) => {
  expireHolds();
  const vehicle = normalizeVehicle(req.body?.vehicle);
  const booking = bookings.find(
    (candidate) =>
      normalizeVehicle(candidate.vehicle) === vehicle &&
      (candidate.status === "confirmed" || candidate.status === "held"),
  );
  if (!booking) return res.status(404).json({ error: "No active booking found for this vehicle." });
  return handleRevise(req, res, booking);
});

app.patch("/api/bookings/:id/revise", (req, res) => {
  const booking = findBooking(req, res);
  if (!booking) return;
  if (!requireOwner(req, res, booking)) return;
  return handleRevise(req, res, booking);
});

app.post("/api/bookings/:id/move", (req, res) => {
  const booking = findBooking(req, res);
  if (!booking) return;
  const { slotId } = req.body || {};
  const target = slots.find((slot) => slot.id === slotId);
  if (!target) return res.status(404).json({ error: "Target slot not found." });
  const occupied = bookings.some(
    (candidate) =>
      candidate.id !== booking.id &&
      candidate.slotId === slotId &&
      (candidate.status === "confirmed" || candidate.status === "held"),
  );
  if (occupied) {
    const replacement = suggestReplacement({ slots, bookings, frontBooking: booking });
    return res.status(409).json({
      error: "Suggested bay was taken. Review the fresh suggestion before approving a move.",
      suggestion: replacement
        ? { bookingId: booking.id, fromSlotId: booking.slotId, toSlot: replacement.slot, margin: replacement.margin, reason: replacement.reason }
        : null,
      manualHandling: !replacement,
    });
  }
  const from = booking.slotId;
  booking.slotId = slotId;
  updateBooking(booking);
  addLog(booking.gate, `Volunteer moved ${booking.vehicle} from ${from} to ${slotId}.`);
  return res.json({ booking, state: publicState() });
});


function slotView(slotId) {
  const slot = slots.find((candidate) => candidate.id === slotId);
  if (!slot) return null;
  return {
    id: slot.id,
    code: slot.code,
    floorLabel: slot.floorLabel,
    zone: slot.zone,
    position: slot.position,
    lane: `Zone ${slot.zone} lane ${slot.col}`,
  };
}

function checkinResult(res, httpStatus, outcome, message, booking, gate) {
  return res.status(httpStatus).json({
    outcome,
    message,
    gate,
    booking: booking
      ? {
          id: booking.id,
          driverName: booking.driverName,
          vehicle: booking.vehicle,
          gate: booking.gate,
          status: booking.status,
          earliest: booking.earliest,
          latest: booking.latest,
          checkedInAt: booking.checkedInAt,
          slot: slotView(booking.slotId),
        }
      : null,
    state: publicState(),
  });
}

function performCheckin(req, res, booking, gate) {
  expireHolds();
  if (!booking) {
    return checkinResult(res, 404, "invalid", "Invalid QR. Do not allow entry.", null, gate);
  }
  if (booking.status === "waitlisted") {
    return checkinResult(res, 409, "waitlisted", "Waitlisted driver. Direct them to the waiting area.", booking, gate);
  }
  if (booking.status === "cancelled") {
    return checkinResult(res, 409, "cancelled", "Cancelled booking. Do not allow entry.", booking, gate);
  }
  if (booking.status === "expired") {
    return checkinResult(res, 410, "expired", "Hold expired, please book again.", booking, gate);
  }
  if (booking.checkedInAt) {
    addLog(gate, `Duplicate check-in attempt for ${booking.vehicle} at Gate ${gate}; already checked in.`);
    return checkinResult(res, 409, "already", "Already checked in. Possible duplicate entry.", booking, gate);
  }
  const wasHold = booking.status === "held";
  if (wasHold) {
    booking.status = "confirmed";
    booking.holdExpiresAt = null;
  }
  booking.checkedInAt = new Date().toISOString();
  booking.checkedInGate = gate;
  updateBooking(booking);
  const wrongGate = booking.gate !== gate;
  addLog(
    gate,
    `${wasHold ? "Hold confirmed and checked in" : "Checked in"} ${booking.vehicle} at Gate ${gate} for ${booking.slotId}${wrongGate ? ` (booked at Gate ${booking.gate}, entered at Gate ${gate})` : ""}.`,
  );
  return checkinResult(
    res,
    200,
    "valid",
    wasHold
      ? "Hold confirmed. Checked in. Direct the driver to their bay."
      : wrongGate
        ? `Valid booking. Entered at Gate ${gate} instead of Gate ${booking.gate}; recorded. Direct the driver to their bay.`
        : "Valid booking. Checked in. Direct the driver to their bay.",
    booking,
    gate,
  );
}

app.post("/api/checkin", (req, res) => {
  const gate = ["A", "B"].includes(req.body?.gate) ? req.body.gate : "A";
  let payload = req.body?.payload || req.body?.code || "";
  let bookingId = req.body?.bookingId;
  let token = req.body?.token;
  if (payload && typeof payload === "string") {
    try {
      const parsed = JSON.parse(payload);
      bookingId = parsed.bookingId;
      token = parsed.token;
    } catch {
      return checkinResult(res, 400, "invalid", "Invalid QR. Do not allow entry.", null, gate);
    }
  }
  const booking = bookings.find((candidate) => candidate.id === bookingId);
  if (!booking || !token || !booking.checkinToken) {
    return checkinResult(res, 404, "invalid", "Invalid QR. Do not allow entry.", null, gate);
  }
  const given = Buffer.from(String(token));
  const expected = Buffer.from(String(booking.checkinToken));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return checkinResult(res, 403, "invalid", "Invalid QR. Do not allow entry.", null, gate);
  }
  return performCheckin(req, res, booking, gate);
});

app.post("/api/checkin/manual", (req, res) => {
  const gate = ["A", "B"].includes(req.body?.gate) ? req.body.gate : "A";
  const vehicle = normalizeVehicle(req.body?.vehicle);
  if (!vehicle) {
    return checkinResult(res, 400, "invalid", "Enter a vehicle number.", null, gate);
  }
  expireHolds();
  const booking = [...bookings]
    .reverse()
    .find((candidate) => normalizeVehicle(candidate.vehicle) === vehicle);
  return performCheckin(req, res, booking, gate);
});

app.delete("/api/admin/bookings/:id", (req, res) => {
  const booking = bookings.find((candidate) => candidate.id === req.params.id);
  if (!booking) return res.status(404).json({ error: "Booking not found." });
  booking.status = "cancelled";
  booking.holdExpiresAt = null;
  updateBooking(booking);
  addLog(booking.gate, `Admin removed booking ${booking.vehicle} from ${booking.slotId}.`);
  return res.json({ ok: true, state: publicState() });
});

app.post("/api/reset", async (_req, res) => {
  await resetStore();
  res.json({ ok: true, state: publicState() });
});

await initStore();
if (supabase) {
  try {
    const savedUsers = await loadUsersFromSupabase();
    for (const user of savedUsers) users.set(user.phone, user);
    console.log(`Loaded ${savedUsers.length} user accounts from Supabase.`);
    const admin = users.get(ADMIN_PHONE);
    if (admin) await saveUserToSupabase(admin);
  } catch (error) {
    console.error(
      "Supabase users load failed. Run the users table SQL from the migration:",
      error.message,
    );
  }
}
app.listen(PORT, () => {
  console.log(`SPARK server running at http://localhost:${PORT}`);
});
