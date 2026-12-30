import "dotenv/config";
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
import { saveAlertToSupabase } from "./supabase.js";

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

app.post("/api/bookings", (req, res) => {
  expireHolds();
  const { vehicle, driverName, contact, gate = "A", mode = "confirm", floor = "any" } = req.body || {};
  if (!vehicle || !String(vehicle).trim()) {
    return res.status(400).json({ error: "Vehicle number is required." });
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
    earliest: window.earliest,
    latest: window.latest,
    status: mode === "hold" ? "held" : "confirmed",
    holdExpiresAt:
      mode === "hold"
        ? new Date(Date.now() + HOLD_MINUTES * 60 * 1000).toISOString()
        : null,
    margin: result.margin,
    reason: result.reason,
    createdAt: new Date().toISOString(),
  };
  addBooking(booking);
  addLog(
    gate,
    `${booking.status === "held" ? "Held" : "Booked"} ${result.slot.floorLabel} ${result.slot.code} for ${booking.vehicle} from Gate ${gate}.`,
  );
  return res.status(201).json({ booking, slot: result.slot, state: publicState() });
});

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
  booking.status = "cancelled";
  booking.holdExpiresAt = null;
  updateBooking(booking);
  addLog(booking.gate, `Released ${booking.slotId} (${booking.vehicle}).`);
  return res.json({ booking, state: publicState() });
});

app.patch("/api/bookings/:id/revise", (req, res) => {
  const booking = findBooking(req, res);
  if (!booking) return;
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
      `Blocked pair flagged at ${pair.front.code}/${pair.rear.code} after time revision.`,
    );
    saveAlertToSupabase({
      frontBooking: pair.frontBooking,
      rearBooking: pair.rearBooking,
      margin: pair.margin,
      suggestion,
    });
  } else {
    addLog(booking.gate, `Departure time revised for ${booking.vehicle} at ${booking.slotId}.`);
  }
  return res.json({
    booking,
    blocked: pair.blocked,
    margin: pair.margin ?? null,
    suggestion,
    state: publicState(),
  });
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
  if (occupied) return res.status(409).json({ error: "Target slot is no longer available." });
  const from = booking.slotId;
  booking.slotId = slotId;
  updateBooking(booking);
  addLog(booking.gate, `Volunteer moved ${booking.vehicle} from ${from} to ${slotId}.`);
  return res.json({ booking, state: publicState() });
});

app.post("/api/reset", async (_req, res) => {
  await resetStore();
  res.json({ ok: true, state: publicState() });
});

await initStore();
app.listen(PORT, () => {
  console.log(`SPARK server running at http://localhost:${PORT}`);
});
