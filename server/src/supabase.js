import { createClient } from "@supabase/supabase-js";

// Supabase is optional for the demo: without env vars the server runs on
// in-memory seed data. With SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set
// (server only, never in the client), bookings, alerts and the audit log
// persist to Supabase using the Way Out + SPARK schema:
// supabase/schema.sql (fresh) or supabase/migration-from-way-out.sql.
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase = url && key ? createClient(url, key) : null;

export function minutesToDbTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

export function dbTimeToMinutes(value) {
  const [h, m] = String(value).split(":").map(Number);
  return h * 60 + m;
}

export function parseSlotId(slotId) {
  const match = /^([A-Z0-9]+)-([A-F])(\d)(\d)$/.exec(slotId || "");
  if (!match) return {};
  const row = Number(match[3]);
  const col = Number(match[4]);
  return {
    floor: match[1],
    zone: match[2],
    row_no: row,
    col_no: col,
    position: row === 1 || row === 4 ? "front" : "rear",
    // Legacy Way Out check: lane_id and position must be set together.
    lane_id: ((match[2].charCodeAt(0) - 65) * 8 + col - 1) % 8 + 1,
  };
}

export function toRow(booking) {
  return {
    driver_name: booking.driverName || booking.vehicle,
    vehicle_id: booking.vehicle,
    contact: booking.contact || null,
    gate: booking.gate.startsWith("Gate") ? booking.gate : `Gate ${booking.gate}`,
    ...(booking.bookingDate ? { booking_date: booking.bookingDate } : {}),
    ...(booking.arrival != null
      ? { arrival_time: minutesToDbTime(booking.arrival) }
      : {}),
    earliest_departure: minutesToDbTime(booking.earliest),
    latest_departure: minutesToDbTime(booking.latest),
    request_type: booking.status === "held" ? "hold" : "confirmed",
    status: booking.status === "held" ? "hold" : booking.status,
    slot_id: booking.slotId,
    ...parseSlotId(booking.slotId),
    margin_minutes: booking.margin,
    reason: booking.reason,
    hold_expires_at: booking.holdExpiresAt,
    request_key: booking.id,
    created_at: booking.createdAt,
  };
}

export function fromRow(row) {
  return {
    id: row.request_key,
    dbId: row.booking_id,
    driverName: row.driver_name,
    vehicle: row.vehicle_id,
    contact: row.contact,
    gate: String(row.gate).replace("Gate ", ""),
    slotId: row.slot_id,
    bookingDate: row.booking_date || null,
    arrival: row.arrival_time ? dbTimeToMinutes(row.arrival_time) : null,
    earliest: dbTimeToMinutes(row.earliest_departure),
    latest: dbTimeToMinutes(row.latest_departure),
    status: row.status === "hold" ? "held" : row.status,
    holdExpiresAt: row.hold_expires_at,
    margin: row.margin_minutes,
    reason: row.reason,
    checkinToken: row.checkin_token || null,
    checkedInAt: row.checked_in_at || null,
    createdAt: row.created_at,
  };
}

export async function loadBookingsFromSupabase() {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .not("slot_id", "is", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data.map(fromRow);
}

export async function saveBookingToSupabase(booking) {
  if (!supabase) return;
  let row = toRow(booking);
  let { data, error } = await supabase
    .from("bookings")
    .upsert(row, { onConflict: "request_key" })
    .select("booking_id")
    .single();
  if (
    error &&
    (error.message.includes("arrival_time") ||
      error.message.includes("checkin_token") ||
      error.message.includes("checked_in_at") ||
      error.message.includes("booking_date"))
  ) {
    console.error(
      "Supabase column missing. Run the latest migration SQL (arrival_time, checkin_token, checked_in_at).",
    );
    delete row.arrival_time;
    delete row.checkin_token;
    delete row.checked_in_at;
    delete row.booking_date;
    ({ data, error } = await supabase
      .from("bookings")
      .upsert(row, { onConflict: "request_key" })
      .select("booking_id")
      .single());
  }
  if (error) {
    console.error("Supabase booking save failed:", error.message);
    return false;
  }
  booking.dbId = data.booking_id;
  return true;
}

export async function saveLogToSupabase(entry) {
  if (!supabase) return;
  const { error } = await supabase.from("audit_log").insert({
    gate: entry.gate?.startsWith("Gate") ? entry.gate : `Gate ${entry.gate}`,
    event_type: entry.eventType || "update",
    message: entry.message,
    created_at: entry.at,
  });
  if (error) console.error("Supabase audit log save failed:", error.message);
}

export async function saveAlertToSupabase(alert) {
  if (!supabase) return;
  if (!alert.frontBooking.dbId || !alert.rearBooking.dbId) return;
  const { error } = await supabase.from("alerts").insert({
    slot_id: alert.frontBooking.slotId,
    front_booking_id: alert.frontBooking.dbId,
    rear_booking_id: alert.rearBooking.dbId,
    deficit_minutes: Math.abs(alert.margin),
    suggested_slot_id: alert.suggestion?.toSlot?.id || null,
    suggested_position: alert.suggestion?.toSlot?.position || null,
    suggested_margin: alert.suggestion?.margin ?? null,
    status: "open",
  });
  if (error) console.error("Supabase alert save failed:", error.message);
}

export async function clearSupabase() {
  if (!supabase) return;
  await supabase.from("alerts").delete().neq("alert_id", 0);
  await supabase.from("audit_log").delete().neq("log_id", 0);
  await supabase.from("bookings").delete().neq("booking_id", 0);
}

export async function loadUsersFromSupabase() {
  if (!supabase) return [];
  const { data, error } = await supabase.from("users").select("*");
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    vehicle: row.vehicle,
    role: row.role,
    salt: row.password_salt,
    hash: row.password_hash,
  }));
}

export async function saveUserToSupabase(user) {
  if (!supabase) return false;
  const { error } = await supabase.from("users").upsert(
    {
      id: user.id,
      name: user.name,
      phone: user.phone,
      vehicle: user.vehicle,
      role: user.role,
      password_salt: user.salt,
      password_hash: user.hash,
    },
    { onConflict: "phone" },
  );
  if (error) {
    console.error("Supabase user save failed:", error.message);
    return false;
  }
  return true;
}
