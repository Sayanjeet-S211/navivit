# NAVI ground-station bridge (MAVLink ↔ ArduPilot)

`navi_bridge.py` connects the NAVI ground station to the real aircraft. The ground station decides **what** the drone should do; the bridge tells **ArduPilot** on the SpeedyBee F405, over MAVLink, and reports the drone's real state back. ArduPilot does all the flying (stabilising, GPS navigation, failsafes), so there is no flight-control code here.

| The app wants | Bridge command | What ArduPilot is told |
| --- | --- | --- |
| Take off | `takeoff` | Preflight checks, GUIDED mode, arm, take off to 15 m (waits until it gets there) |
| Fly to a drop point / lead the visitor | `goto` | A guided position target; send a new one as the route advances |
| Flight speed (Standard / Express) | `speed` | `DO_CHANGE_SPEED` (0.5–15 m/s) |
| Pause, wait for me | `hold` / `resume` | LOITER, then back to GUIDED |
| Recall / end guidance | `rtl` | RTL: return to launch and land |
| Emergency stop guidance | `abort` | RTL, or LAND in place if GPS/EKF is unhealthy |
| Land here | `land` | LAND (auto-disarms on the ground) |
| NAVI Drop: open the box | `latch` | `DO_SET_SERVO` on SERVO9 (only allowed on the ground) |
| Show position, height, battery | (telemetry, 2 Hz) | Read from HEARTBEAT, GLOBAL_POSITION_INT, SYS_STATUS, GPS_RAW_INT, EKF_STATUS_REPORT |

Every command is **confirmed**: the bridge waits for ArduPilot's `COMMAND_ACK` and for the mode or arm state to change. If it can't confirm, it reports an error instead of pretending it worked.

## Safety built in

- **No arming unless started with `--allow-arm`.** Use it only with SITL or a supervised flight.
- **Every target is checked before it is sent:**
  - inside the campus boundary plus the 40 m buffer (from `data/campus.v1.json`)
  - at most 500 m from home (line of sight / RC range)
  - at most 30 m altitude
- **Take-off is refused unless** there is a 3D GPS fix with ≥ 8 satellites, a healthy EKF, battery ≥ 30% and the drone is inside the fence.
- **The latch refuses to open in the air.**
- **The bridge sends a GCS heartbeat every second**, so ArduPilot's own GCS failsafe takes over if the bridge or radio stops. A lost link is reported to the app (`link: lost`).
- **The FS-i6X transmitter always overrides the bridge.** The safety operator flies with it in hand.

Also set ArduPilot's own failsafes in Mission Planner, because they work even if the laptop dies:
- `FS_GCS_ENABLE` (RTL on lost ground station)
- `FS_THR_ENABLE` (RC loss)
- `BATT_FS_*`
- `FENCE_ENABLE`, `FENCE_RADIUS`, `FENCE_ALT_MAX`
- `WPNAV_SPEED` (1000 = 10 m/s; 1500 for Express after testing)

## Install

```
pip install pymavlink
```

## Run

**1. Without any hardware (fake ArduPilot, for development):**
```
python3 fake_ardupilot.py --out udpout:127.0.0.1:14550 &
python3 navi_bridge.py --connect udpin:127.0.0.1:14550 status
```

**2. Against ArduPilot SITL (the real flight code, simulated; do this before any flight).** Install SITL: https://ardupilot.org/dev/docs/SITL-setup-landingpage.html.

1. Add the campus as a start location in `Tools/autotest/locations.txt`:
   ```
   VIT=12.8430861,80.1544099,30,0
   ```
2. Start SITL:
   ```
   sim_vehicle.py -v ArduCopter -L VIT --console --map
   ```
3. In another terminal, run a NAVI Drop test flight (take off, fly to A Block Hostel, land, open and close the latch, fly back):
   ```
   python3 navi_bridge.py --connect tcp:127.0.0.1:5760 --allow-arm demo --to 12.8444137,80.1524796
   ```

**3. Real aircraft over the SiK 433 MHz radio:**
```
python3 navi_bridge.py --connect /dev/ttyUSB0 --baud 57600 status          # Linux/macOS (COM5 on Windows)
```
Arm only with the safety operator ready on the FS-i6X, at an approved pad, in fair weather.

## Use from the ground station (JSON lines)

`python3 navi_bridge.py --connect ... serve` reads one JSON command per line on stdin and writes replies and events on stdout:

```
→ {"id": 1, "cmd": "takeoff", "alt": 15}
← {"id": 1, "ok": true, "result": {"alt_rel_m": 14.8}}
→ {"id": 2, "cmd": "goto", "lat": 12.8444137, "lon": 80.1524796, "alt": 15}
← {"id": 2, "ok": false, "error": "target_beyond_range (612 m from home, max 500 m)"}
← {"type": "telemetry", "lat": ..., "lon": ..., "alt_rel_m": 15.0, "groundspeed_mps": 9.9, "mode": "GUIDED", "armed": true, "battery_pct": 84, ...}
← {"type": "link", "state": "lost", "heartbeat_age_s": 3.2}
```

Commands: `status`, `preflight`, `takeoff`, `speed`, `goto`, `hold`, `resume`, `rtl`, `land`, `abort`, `latch`. Each command runs on its own thread, so an `abort` is never stuck behind a running take-off.

`server/bridge-client.mjs` wraps this for Node, so the ground station can drive the bridge:

```js
import { BridgeClient } from './bridge-client.mjs';
const drone = await BridgeClient.start({ connect: '/dev/ttyUSB0', baud: 57600, allowArm: true });
drone.on('telemetry', t => /* update the app's aircraft marker */ 0);
await drone.call('takeoff', { alt: 15 });
await drone.call('goto', { lat, lon, alt: 15 });
```

## Connecting it to the app (next integration step)

In `js/sim/groundstation.js` the aircraft is simulated inside `Mission.tick()`. For live flights, replace that simulation with this bridge:

| Mission phase | Bridge |
| --- | --- |
| PREFLIGHT, TAKEOFF | `preflight`, then `takeoff` |
| LEADING | `goto` a point about 15 m ahead of the visitor along the route, every 1 s |
| Delivery cruise | `speed`, then `goto` the drop point |
| WAITING, PAUSED | `hold`; `resume` when pacing allows |
| RETURNING / recall / end | `rtl` |
| Emergency stop | `abort` |
| Drop landed, box opened | `land`, then `latch` |

The app's aircraft marker, battery and mode then come from the bridge's telemetry instead of the simulation.

## Tests

```
python3 -m unittest test_bridge.py
```

9 tests against `fake_ardupilot.py` over real MAVLink on localhost: telemetry and home, arming refused without `--allow-arm`, preflight blocking a bad GPS fix, geofence/range/altitude checks, a full NAVI Drop flight with the latch, hold and resume, abort (RTL, or LAND with a bad EKF), lost-link reporting, and the JSON API.

`fake_ardupilot.py` only imitates the messages and modes the bridge uses. It is **not** a flight simulator, so test with ArduPilot SITL and then a supervised flight before trusting any of this in the air. The bridge has not yet been run against SITL or the real F405.
