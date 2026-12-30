import assert from "node:assert/strict";
import test from "node:test";
import { allocate, checkPair } from "../src/allocator.js";
import { buildSlots } from "../src/layout.js";
import { seedBookings } from "../src/seed.js";

const slots = buildSlots();

test("map has 192 slots per floor across Zones A-F", () => {
  assert.equal(slots.length, 576);
  assert.equal(slots.filter((slot) => slot.floor === "G").length, 192);
});

test("tightest safe front bay wins for a 14:30 departure", () => {
  const result = allocate({
    slots,
    bookings: seedBookings(),
    earliest: 810,
    latest: 870,
    floor: "G",
  });
  assert.equal(result.slot.code, "A11");
  assert.equal(result.margin, 15);
});

test("unsafe front bay is never assigned", () => {
  const bookings = seedBookings().map((booking) =>
    booking.slotId === "G-A21" ? { ...booking, earliest: 880 } : booking,
  );
  const result = allocate({ slots, bookings, earliest: 810, latest: 870, floor: "G" });
  assert.notEqual(result.slot.code, "A11");
});

test("revision can create a blocked pair", () => {
  const bookings = seedBookings();
  const front = bookings.find((booking) => booking.slotId === "G-A12");
  front.latest = 950; // rear A22 earliest 960, allowance 15 -> blocked
  const pair = checkPair({ slots, bookings, slotId: "G-A12" });
  assert.equal(pair.blocked, true);
});
