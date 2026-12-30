// Parking layout: 3 floors, Zones A-F, 8 columns, 4 rows per zone.
// 192 slots per floor, 576 total. Zones A-C above the central cross aisle,
// Zones D-F below it. Zone patterns: A/B vertical, C/D angled, E/F horizontal.
// Rows 1-2 form a pair above the wall (row 1 = front, row 2 = rear).
// Rows 3-4 form a pair below the wall (row 4 = front, row 3 = rear).
export const FLOORS = [
  { id: "G", label: "Ground" },
  { id: "F1", label: "Floor 1" },
  { id: "F2", label: "Floor 2" },
];
export const ZONES = ["A", "B", "C", "D", "E", "F"];
export const EXIT_ALLOWANCE_MINUTES = 15;
export const HOLD_MINUTES = 5;

export function positionForRow(row) {
  return row === 1 || row === 4 ? "front" : "rear";
}

export function pairIndexForRow(row) {
  return row <= 2 ? 0 : 1;
}

export function buildSlots() {
  const slots = [];
  for (const floor of FLOORS) {
    for (const zone of ZONES) {
      for (let row = 1; row <= 4; row += 1) {
        for (let col = 1; col <= 8; col += 1) {
          const code = `${zone}${row}${col}`;
          slots.push({
            id: `${floor.id}-${code}`,
            code,
            floor: floor.id,
            floorLabel: floor.label,
            zone,
            row,
            col,
            position: positionForRow(row),
            pairKey: `${floor.id}-${zone}-${col}-${pairIndexForRow(row)}`,
          });
        }
      }
    }
  }
  return slots;
}

export function partnerSlot(slots, slot) {
  return slots.find(
    (candidate) =>
      candidate.pairKey === slot.pairKey && candidate.id !== slot.id,
  );
}
