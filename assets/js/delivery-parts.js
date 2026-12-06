// Catalog IDs and hardware names follow the delivery STEP exports and inspection report.
export const catalog = {
  '01A': ['Upper frame deck', 'The scalloped FR4 deck carries the top-mounted battery and supports the folding GPS mast.'],
  '01B': ['Power distribution deck', 'The lower deck distributes battery power to the four ESCs. The parcel assembly mounts below this deck.'],
  '01C': ['Frame arms', 'Four arms place the motors on a 450 mm diagonal. The red arms point forward.'],
  '02A': ['Motor mounts', 'Cross brackets connect the four outrunners to the arm tips.'],
  '02B': ['A2212/13T outrunners', 'Four nominal 1000 KV motors. Loaded thrust with the selected propeller and battery is pending measurement.'],
  '02C': ['Propeller adapters', 'Collets and spinners secure the propellers to the motor shafts.'],
  '03': ['SimonK ESCs', 'One 30 A controller per arm. The designation is a hardware rating, separate from measured current draw.'],
  '04': ['1045 propellers', '10 in diameter, 4.5 in nominal pitch. Viewed from above: M1 front-right and M2 rear-left rotate CCW, M3 front-left and M4 rear-right rotate CW.', 'https://ardupilot.org/copter/docs/connect-escs-and-motors.html'],
  '05': ['BotWing F405', 'The documented ArduPilot target is BOTWINGF405. The board has a DPS310 barometer and six UARTs. The parcel servo output still needs assignment and bench verification.', 'https://ardupilot.org/copter/docs/common-botwingf405.html'],
  '06': ['MicoAir M10G-5883', 'The manufacturer specifies a u-blox M10050 receiver, a QMC5883L compass and a 5 Hz navigation update rate.', 'https://micoair.com/en/docs/gps-rtk/gps'],
  '07': ['FlySky FS-iA6B receiver', 'Airborne receiver for the FS-i6 manual RC link. The transmitter stays with the operator.'],
  '08': ['Neurofly LiPo and strap', '3S / 3300 mAh / 35C per project catalog. The pack is centred on the upper deck. Loaded endurance remains unmeasured.'],
  '09': ['Balance-lead voltage checker', 'Onboard voltage display and buzzer. The charger stays on the ground.'],
  '10': ['ESP-01 and adapter', 'Proposed local Wi-Fi link for status at the handoff point. App connectivity and the serial interface need testing.', 'https://ardupilot.org/copter/docs/common-esp8266-telemetry.html'],
  '11': ['XT60 power connection', 'Keyed connector and harness between the battery and the power distribution deck.'],
  '12': ['Folding GPS mast', 'Elevates the GNSS and compass module above the deck.'],
  '13': ['ReadytoSky SiK air radio', 'The modeled 433 MHz module pairs with a ground-station radio for flight telemetry. Range has yet to be measured.', 'https://ardupilot.org/copter/docs/common-sik-telemetry-radio.html'],
  '14': ['Tall skid gear', 'Two runners and four legs give the lower deck 150 mm of nominal ground clearance on level ground.'],
  '15': ['Fixed parcel box', 'The body is 150 × 100 × 80 mm externally. The front door pivots at a vertical hinge. The box floor is 62 mm above the skid plane in the CAD.'],
  '16': ['MG90S door servo', 'The servo operates the door cam. TowerPro lists a 13.4 g servo and a 22.8 × 12.2 × 28.5 mm body. The cradle and horn add size and mass.', 'https://towerpro.com.tw/product/mg90s-3/'],
  '17': ['Door latch and transit pin', 'A cam and keeper secure the door. The hand-removable transit pin is an independent mechanical restraint. Handoff is planned after landing and disarming.'],
};

export const catalogByLegacyId = {
  top: '01A', bottom: '01B', arms: '01C', gear: '14', motors: '02B', props: '04',
  escs: '03', fc: '05', dampers: '05', gps: '06', sik: '13', rx: '07', battery: '08', pm: '11',
};
