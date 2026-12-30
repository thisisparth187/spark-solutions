import { EXIT_ALLOWANCE_MINUTES, FLOORS, partnerSlot } from "./layout.js";

const floorOrder = new Map(FLOORS.map((floor, index) => [floor.id, index]));

function activeBookingBySlot(bookings) {
  const map = new Map();
  for (const booking of bookings) {
    if (booking.status === "confirmed" || booking.status === "held") {
      map.set(booking.slotId, booking);
    }
  }
  return map;
}

function compareSlot(a, b) {
  return (
    floorOrder.get(a.floor) - floorOrder.get(b.floor) ||
    a.zone.localeCompare(b.zone) ||
    a.col - b.col ||
    a.row - b.row
  );
}

/**
 * Allocate one slot for a departure window.
 * Rule order from the problem statement:
 * 1. Compatible front bay with the smallest safety margin.
 * 2. Otherwise open an empty lane and take its rear bay.
 * 3. Otherwise no safe bay (waitlist). Never trap a rear car.
 */
export function allocate({ slots, bookings, earliest, latest, floor = "any", excludeSlotId = null }) {
  const bySlot = activeBookingBySlot(bookings);
  const inScope = (slot) =>
    (floor === "any" || slot.floor === floor) && slot.id !== excludeSlotId;

  const frontCandidates = [];
  for (const slot of slots) {
    if (!inScope(slot) || slot.position !== "front" || bySlot.has(slot.id)) continue;
    const rear = partnerSlot(slots, slot);
    const rearBooking = rear ? bySlot.get(rear.id) : null;
    if (!rearBooking) continue;
    const margin = rearBooking.earliest - (latest + EXIT_ALLOWANCE_MINUTES);
    if (margin >= 0) frontCandidates.push({ slot, margin, rear, rearBooking });
  }

  if (frontCandidates.length > 0) {
    frontCandidates.sort(
      (a, b) => a.margin - b.margin || compareSlot(a.slot, b.slot),
    );
    const best = frontCandidates[0];
    return {
      slot: best.slot,
      margin: best.margin,
      reason: `Tightest safe fit: you leave by ${formatTime(latest)}, rear car in ${best.rear.code} needs exit from ${formatTime(best.rearBooking.earliest)}, margin ${best.margin} min after the ${EXIT_ALLOWANCE_MINUTES} min allowance.`,
    };
  }

  const emptyLaneRear = slots
    .filter((slot) => {
      if (!inScope(slot) || slot.position !== "rear" || bySlot.has(slot.id)) return false;
      const front = partnerSlot(slots, slot);
      return front && !bySlot.has(front.id);
    })
    .sort(compareSlot)[0];

  if (emptyLaneRear) {
    return {
      slot: emptyLaneRear,
      margin: null,
      reason: "No safe front bay, so SPARK opened an empty lane and assigned the rear bay first.",
    };
  }

  return null;
}

/** Check one lane pair after a departure-time revision. */
export function checkPair({ slots, bookings, slotId }) {
  const bySlot = activeBookingBySlot(bookings);
  const slot = slots.find((candidate) => candidate.id === slotId);
  if (!slot) return { blocked: false };
  const partner = partnerSlot(slots, slot);
  const front = slot.position === "front" ? slot : partner;
  const rear = slot.position === "rear" ? slot : partner;
  const frontBooking = front ? bySlot.get(front.id) : null;
  const rearBooking = rear ? bySlot.get(rear.id) : null;
  if (!frontBooking || !rearBooking) return { blocked: false, front, rear };
  const margin = rearBooking.earliest - (frontBooking.latest + EXIT_ALLOWANCE_MINUTES);
  return {
    blocked: margin < 0,
    margin,
    front,
    rear,
    frontBooking,
    rearBooking,
  };
}

/** Suggest a replacement bay for the front car of a blocked pair. */
export function suggestReplacement({ slots, bookings, frontBooking }) {
  return allocate({
    slots,
    bookings,
    earliest: frontBooking.earliest,
    latest: frontBooking.latest,
    floor: "any",
    excludeSlotId: frontBooking.slotId,
  });
}

export function formatTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
