import { createClient } from "@supabase/supabase-js";

// Supabase is optional for the demo: without env vars the server runs on
// in-memory seed data so the hackathon demo never depends on network setup.
// With SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set (server only, never in
// the client), bookings and the request log are persisted to Supabase.
// Run supabase/schema.sql in the Supabase SQL editor first.
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase = url && key ? createClient(url, key) : null;

export async function loadBookingsFromSupabase() {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data.map(fromRow);
}

export async function saveBookingToSupabase(booking) {
  if (!supabase) return;
  const { error } = await supabase.from("bookings").upsert(toRow(booking));
  if (error) console.error("Supabase booking save failed:", error.message);
}

export async function saveLogToSupabase(entry) {
  if (!supabase) return;
  const { error } = await supabase.from("request_log").insert({
    id: entry.id,
    gate: entry.gate,
    message: entry.message,
    created_at: entry.at,
  });
  if (error) console.error("Supabase log save failed:", error.message);
}

export async function clearSupabase() {
  if (!supabase) return;
  await supabase.from("bookings").delete().neq("id", "");
  await supabase.from("request_log").delete().neq("id", "");
}

function toRow(booking) {
  return {
    id: booking.id,
    vehicle: booking.vehicle,
    gate: booking.gate,
    slot_id: booking.slotId,
    earliest: booking.earliest,
    latest: booking.latest,
    status: booking.status,
    hold_expires_at: booking.holdExpiresAt,
    margin: booking.margin,
    reason: booking.reason,
    created_at: booking.createdAt,
  };
}

function fromRow(row) {
  return {
    id: row.id,
    vehicle: row.vehicle,
    gate: row.gate,
    slotId: row.slot_id,
    earliest: row.earliest,
    latest: row.latest,
    status: row.status,
    holdExpiresAt: row.hold_expires_at,
    margin: row.margin,
    reason: row.reason,
    createdAt: row.created_at,
  };
}
