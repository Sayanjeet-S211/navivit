// Shared simulation settings for the showcase and visitor app.
export const DROP = Object.freeze({
  baseNode: 50,          // the single pickup and launch spot: Central Pad
  baseName: 'Central Pad',
  rangeM: 500,           // one-way demo cutoff on the campus graph
  rangeExtM: 900,        // battery-limited; needs long-range telemetry and a spotter
  // Delivery flight profile (planning estimates). No visitor walks under a delivery, so the drone
  // flies at cruise speed instead of walking pace.
  climbMps: 2.5, descentMps: 1.5, spoolS: 5, settleS: 4, heightM: 15,
  // Delivery speeds. Standard = ArduPilot's default waypoint speed (WPNAV_SPEED 1000 cm/s).
  // Express = about the realistic top speed of this F450 (A2212 1000KV, 1045 props, 3S) carrying the
  // box; it needs WPNAV_SPEED raised to 1500 and test flights. Both are estimates until measured.
  speeds: {
    standard: { label: 'Standard', cruiseMps: 10, accelMps2: 2, drainPctS: 0.12, stopM: 20 },
    express: { label: 'Express', cruiseMps: 15, accelMps2: 3, drainPctS: 0.16, stopM: 40 }
  },
  hoverDrainPctS: 0.115, // about 14 A from 3300 mAh
  boxG: 80, maxG: 300,
  snapMaxM: 150          // a drop point must be within this of you; the drone never lands on a raw phone fix
});

export const ITEMS = [
  { id: 'para', name: 'Paracetamol strip', note: '10 tablets, OTC', g: 20, ic: 'pill' },
  { id: 'ors', name: 'ORS sachets ×2', note: 'Oral rehydration', g: 45, ic: 'drop' },
  { id: 'aid', name: 'Plasters & antiseptic', note: 'Small wound kit', g: 60, ic: 'band' },
  { id: 'kit', name: 'First-aid pouch', note: 'Gauze, tape, wipes', g: 150, ic: 'plus' },
  { id: 'noodle', name: 'Cup noodles (sealed, dry)', note: 'Add hot water yourself', g: 75, ic: 'cup' },
  { id: 'docs', name: 'Document envelope', note: 'A4, up to 10 sheets', g: 50, ic: 'doc' }
];
