import { buildSlots, EXIT_ALLOWANCE_MINUTES } from "./layout.js";
import { seedBookings } from "./seed.js";
import {
  clearSupabase,
  loadBookingsFromSupabase,
  saveBookingToSupabase,
  saveLogToSupabase,
  supabase,
} from "./supabase.js";

export const slots = buildSlots();
export let bookings = seedBookings();
export let requestLog = [];

export async function initStore() {
  if (!supabase) {
    console.log("Supabase env not set: running on in-memory seed data.");
    return;
  }
  try {
    const rows = (await loadBookingsFromSupabase()) || [];
    const existingIds = new Set(rows.map((row) => row.id));
    const missingSeed = seedBookings().filter((booking) => !existingIds.has(booking.id));
    let seeded = 0;
    for (const booking of missingSeed) {
      if (await saveBookingToSupabase(booking)) seeded += 1;
    }
    bookings = [...rows, ...missingSeed];
    console.log(
      `Loaded ${rows.length} bookings from Supabase; seeded ${seeded}/${missingSeed.length} demo cars into the database.`,
    );
  } catch (error) {
    console.error("Supabase load failed, using seed data:", error.message);
  }
}

export function expireHolds(now = Date.now()) {
  let changed = false;
  for (const booking of bookings) {
    if (
      booking.status === "held" &&
      booking.holdExpiresAt &&
      new Date(booking.holdExpiresAt).getTime() <= now
    ) {
      booking.status = "expired";
      changed = true;
      addLog(booking.gate, `Hold expired for ${booking.vehicle} at ${booking.slotId}; slot released.`);
      saveBookingToSupabase(booking);
    }
  }
  return changed;
}

export function addBooking(booking) {
  bookings.push(booking);
  saveBookingToSupabase(booking);
  return booking;
}

export function updateBooking(booking) {
  saveBookingToSupabase(booking);
  return booking;
}

export function addLog(gate, message) {
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    gate,
    message,
    at: new Date().toISOString(),
  };
  requestLog = [entry, ...requestLog].slice(0, 50);
  saveLogToSupabase(entry);
  return entry;
}

export async function resetStore() {
  bookings = seedBookings();
  requestLog = [];
  await clearSupabase();
  for (const booking of bookings) await saveBookingToSupabase(booking);
  addLog("A", "Demo data reset.");
}

export function expireNoShows(now = new Date()) {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let changed = false;
  for (const booking of bookings) {
    if (
      booking.status === "confirmed" &&
      !booking.checkedInAt &&
      Number.isFinite(booking.latest) &&
      nowMinutes > booking.latest &&
      booking.arrival != null
    ) {
      booking.status = "cancelled";
      changed = true;
      addLog(
        booking.gate,
        `No-show auto-release: ${booking.vehicle} never checked in for ${booking.slotId}; bay freed for the waitlist.`,
      );
      saveBookingToSupabase(booking);
    }
  }
  return changed;
}

function publicBooking(booking) {
  if (!booking) return null;
  const { checkinToken, ...safe } = booking;
  return safe;
}

export function publicState() {
  expireHolds();
  // No-show auto-release removed: it cancelled confirmed bookings as soon
  // as latest departure time passed, freeing the bay while the driver
  // was still viewing it. Bookings now stay until released or removed.
  const bySlot = new Map(
    bookings
      .filter((b) => b.status === "confirmed" || b.status === "held")
      .map((b) => [b.slotId, b]),
  );
  const slotViews = slots.map((slot) => {
    const booking = bySlot.get(slot.id) || null;
    return {
      ...slot,
      status: booking ? booking.status : "available",
      booking: publicBooking(booking),
    };
  });
  const counts = {
    total: slotViews.length,
    available: slotViews.filter((s) => s.status === "available").length,
    booked: slotViews.filter((s) => s.status === "confirmed").length,
    held: slotViews.filter((s) => s.status === "held").length,
  };
  return {
    allowanceMinutes: EXIT_ALLOWANCE_MINUTES,
    storage: supabase ? "supabase" : "memory",
    counts,
    slots: slotViews,
    bookings: bookings
      .filter((b) => b.status === "confirmed" || b.status === "held")
      .map(publicBooking),
    log: requestLog,
  };
}
