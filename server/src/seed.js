// Seed bookings from the team's layout sketch (Ground floor) plus a few
// on upper floors. Times are minutes since midnight.
// Demo: a driver leaving by 14:30 (870) gets the tightest safe front bay.
const seed = [
  // Ground, Zone A
  ["G-A12", "MH12-AB-1201", "A", 840, 900],
  ["G-A21", "MH12-CD-2102", "A", 900, 960],
  ["G-A22", "MH12-EF-2203", "B", 960, 1020],
  ["G-A33", "MH12-GH-3304", "A", 1020, 1080],
  ["G-A34", "MH12-JK-3405", "B", 900, 960],
  ["G-A43", "MH12-LM-4306", "A", 900, 960],
  // Ground, Zone B
  ["G-B13", "MH12-NP-1307", "B", 840, 900],
  ["G-B14", "MH12-QR-1408", "A", 870, 930],
  ["G-B23", "MH12-ST-2309", "B", 930, 990],
  ["G-B24", "MH12-UV-2410", "A", 990, 1050],
  ["G-B25", "MH12-WX-2511", "B", 1050, 1110],
  ["G-B26", "MH12-YZ-2612", "A", 1110, 1170],
  // Floor 1
  ["F1-A11", "MH14-AA-1113", "A", 780, 840],
  ["F1-A18", "MH14-BB-1814", "B", 900, 960],
  ["F1-A24", "MH14-CC-2415", "A", 1020, 1080],
  ["F1-B21", "MH14-DD-2116", "B", 960, 1020],
  ["F1-B32", "MH14-EE-3217", "A", 1080, 1140],
  ["F1-B47", "MH14-FF-4718", "B", 900, 960],
  // Floor 2
  ["F2-A31", "MH12-GG-3119", "A", 990, 1050],
  ["F2-B12", "MH12-HH-1220", "B", 840, 900],
  ["F2-B28", "MH12-JJ-2821", "A", 1140, 1200],
  ["F2-B44", "MH12-KK-4422", "B", 930, 990],
];

export function seedBookings() {
  return seed.map(([slotId, vehicle, gate, earliest, latest], index) => ({
    id: `seed-${index + 1}`,
    vehicle,
    gate,
    slotId,
    earliest,
    latest,
    status: "confirmed",
    holdExpiresAt: null,
    margin: null,
    reason: "Seed booking from demo data.",
    createdAt: new Date().toISOString(),
  }));
}
