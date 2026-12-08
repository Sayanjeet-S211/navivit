#!/usr/bin/env python3
"""NAVI ground-station bridge to an ArduPilot Copter over MAVLink.

The NAVI ground station decides *what* the aircraft should do (take off, fly to a point, hold,
return); this bridge turns that into MAVLink for ArduPilot on the SpeedyBee F405 and reports
the aircraft's real state back. ArduPilot does the flying; nothing here is flight-control code.

Connections (pymavlink connection strings):
  ArduPilot SITL on this machine   tcp:127.0.0.1:5760   (or udp:127.0.0.1:14550 with --out)
  SiK 433 MHz telemetry radio      /dev/ttyUSB0 --baud 57600   (COM5 on Windows)

Modes:
  status   connect and print live telemetry
  demo     NAVI Drop test flight: take off, fly to --to, land, open the latch, return home
  serve    JSON-lines API on stdin/stdout for the NAVI ground station (see README.md)

SAFETY: this program can arm motors and fly a real aircraft. It refuses to arm unless started
with --allow-arm. Test against SITL first. Always fly with the safety operator holding the
FS-i6X transmitter, which overrides this bridge at any time. Every target is checked against the
campus geofence, a maximum distance from home and a maximum altitude before it is sent.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import threading
import time
from dataclasses import dataclass, field, asdict

os.environ.setdefault('MAVLINK20', '1')
from pymavlink import mavutil  # noqa: E402

mavlink = mavutil.mavlink

# ArduPilot Copter flight modes (custom_mode numbers).
COPTER_MODES = {'STABILIZE': 0, 'ALT_HOLD': 2, 'AUTO': 3, 'GUIDED': 4, 'LOITER': 5, 'RTL': 6, 'LAND': 9, 'BRAKE': 17}
MODE_NAMES = {v: k for k, v in COPTER_MODES.items()}

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_CAMPUS = os.path.join(HERE, '..', 'data', 'campus.v1.json')


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, file=sys.stderr, flush=True)


class BridgeError(Exception):
    """A command was refused, failed or could not be confirmed."""


# --------------------------------------------------------------------------- geometry
R_EARTH = 6371000.0


def haversine(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R_EARTH * math.asin(math.sqrt(h))


class LocalFrame:
    """Equirectangular metres around an origin; accurate to centimetres over a campus."""

    def __init__(self, origin):
        self.lat0, self.lon0 = origin
        self.kx = math.cos(math.radians(self.lat0)) * math.pi / 180 * R_EARTH
        self.ky = math.pi / 180 * R_EARTH

    def xy(self, ll):
        return ((ll[1] - self.lon0) * self.kx, (ll[0] - self.lat0) * self.ky)


def _point_in_poly(p, poly):
    x, y, inside = p[0], p[1], False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % len(poly)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _dist_to_edges(p, poly):
    best = float('inf')
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % len(poly)]
        dx, dy = x2 - x1, y2 - y1
        t = max(0.0, min(1.0, ((p[0] - x1) * dx + (p[1] - y1) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(p[0] - x1 - t * dx, p[1] - y1 - t * dy))
    return best


@dataclass
class SafetyLimits:
    """Checked before any target is sent. Values match the app's planning limits."""
    boundary: list | None = None   # [[lat, lon], ...] campus polygon
    fence_buffer_m: float = 40.0    # application buffer around the hand-traced boundary
    max_range_m: float = 500.0      # line of sight / RC range from home (launch point)
    max_alt_m: float = 30.0
    min_battery_pct: float = 30.0   # refuse take-off below this
    min_sats: int = 8

    def __post_init__(self):
        self._frame = LocalFrame(self.boundary[0]) if self.boundary else None
        self._poly = [self._frame.xy(p) for p in self.boundary] if self.boundary else None

    def outside_m(self, ll):
        if not self._poly:
            return 0.0
        p = self._frame.xy(ll)
        return 0.0 if _point_in_poly(p, self._poly) else _dist_to_edges(p, self._poly)

    def check_target(self, lat, lon, alt, home):
        if not (-90 <= lat <= 90 and -180 <= lon <= 180) or not math.isfinite(alt):
            raise BridgeError('invalid_target')
        if alt <= 0 or alt > self.max_alt_m:
            raise BridgeError(f'altitude_out_of_limits ({alt:.1f} m, max {self.max_alt_m:.0f} m)')
        out = self.outside_m((lat, lon))
        if out > self.fence_buffer_m:
            raise BridgeError(f'target_outside_geofence ({out:.0f} m outside the campus boundary)')
        if home and haversine(home, (lat, lon)) > self.max_range_m:
            raise BridgeError(f'target_beyond_range ({haversine(home, (lat, lon)):.0f} m from home, max {self.max_range_m:.0f} m)')


def load_limits(path, **kw):
    boundary = None
    if path and os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            boundary = json.load(f).get('boundary')
    return SafetyLimits(boundary=boundary, **kw)


# --------------------------------------------------------------------------- telemetry
@dataclass
class Telemetry:
    lat: float | None = None
    lon: float | None = None
    alt_rel_m: float | None = None      # relative to home (launch point), not AGL
    heading_deg: float | None = None
    groundspeed_mps: float | None = None
    armed: bool = False
    mode: str | None = None
    battery_v: float | None = None
    battery_pct: int | None = None
    gps_fix: int = 0                    # 3 = 3D fix
    sats: int = 0
    hdop: float | None = None
    ekf_ok: bool | None = None
    home: tuple | None = None
    last_heartbeat: float = 0.0
    last_position: float = 0.0
    messages: list = field(default_factory=list)  # recent STATUSTEXT

    def public(self):
        d = asdict(self)
        now = time.time()
        d['heartbeat_age_s'] = round(now - self.last_heartbeat, 2) if self.last_heartbeat else None
        d['position_age_s'] = round(now - self.last_position, 2) if self.last_position else None
        d['alt_ref'] = 'relative to home (launch point)'
        d['messages'] = self.messages[-5:]
        del d['last_heartbeat'], d['last_position']
        return d


# --------------------------------------------------------------------------- bridge
class Bridge:
    def __init__(self, connect, baud=57600, limits: SafetyLimits | None = None, allow_arm=False,
                 source_system=255, on_event=None):
        self.connect_str, self.baud = connect, baud
        self.limits = limits or SafetyLimits()
        self.allow_arm = allow_arm
        self.source_system = source_system
        self.on_event = on_event or (lambda ev: None)
        self.tel = Telemetry()
        self.master = None
        self._acks = {}                    # command id -> (Event, [ack])
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._link_ok = False

    # ----- connection
    def connect(self, timeout=30):
        log(f'connecting to {self.connect_str}')
        self.master = mavutil.mavlink_connection(self.connect_str, baud=self.baud, source_system=self.source_system, autoreconnect=True)
        hb = self.master.wait_heartbeat(timeout=timeout)
        if hb is None:
            raise BridgeError('no_heartbeat: is the autopilot (or SITL) running and the radio connected?')
        if hb.autopilot != mavlink.MAV_AUTOPILOT_ARDUPILOTMEGA:
            log('warning: autopilot is not ArduPilot; mode numbers may differ')
        log(f'heartbeat from system {self.master.target_system} component {self.master.target_component}')
        self._on_heartbeat(hb)
        threading.Thread(target=self._reader, daemon=True).start()
        threading.Thread(target=self._gcs_heartbeat, daemon=True).start()
        threading.Thread(target=self._watchdog, daemon=True).start()
        for msg_id, hz in ((mavlink.MAVLINK_MSG_ID_GLOBAL_POSITION_INT, 5), (mavlink.MAVLINK_MSG_ID_SYS_STATUS, 1),
                           (mavlink.MAVLINK_MSG_ID_GPS_RAW_INT, 1), (mavlink.MAVLINK_MSG_ID_EKF_STATUS_REPORT, 1),
                           (mavlink.MAVLINK_MSG_ID_VFR_HUD, 2), (mavlink.MAVLINK_MSG_ID_HOME_POSITION, 0.2)):
            try:
                self.command(mavlink.MAV_CMD_SET_MESSAGE_INTERVAL, msg_id, int(1e6 / hz), timeout=2)
            except BridgeError as e:
                log(f'message interval for {msg_id} not confirmed: {e}')
        try:
            self.command(mavlink.MAV_CMD_REQUEST_MESSAGE, mavlink.MAVLINK_MSG_ID_HOME_POSITION, timeout=2)
        except BridgeError:
            pass
        self._link_ok = True
        return self

    def close(self):
        self._stop.set()
        if self.master:
            self.master.close()

    def _gcs_heartbeat(self):
        # ArduPilot's GCS failsafe watches for these; stop sending and the aircraft acts on its own.
        while not self._stop.is_set():
            try:
                if self._stop.is_set():
                    break
                self.master.mav.heartbeat_send(mavlink.MAV_TYPE_GCS, mavlink.MAV_AUTOPILOT_INVALID, 0, 0, 0)
            except Exception as e:  # noqa: BLE001
                log(f'heartbeat send failed: {e}')
            self._stop.wait(1.0)

    def _watchdog(self):
        while not self._stop.is_set():
            age = time.time() - self.tel.last_heartbeat
            if self._link_ok and age > 3:
                self._link_ok = False
                self.on_event({'type': 'link', 'state': 'lost', 'heartbeat_age_s': round(age, 1)})
            elif not self._link_ok and age < 1.5 and self.tel.last_heartbeat:
                self._link_ok = True
                self.on_event({'type': 'link', 'state': 'ok'})
            self._stop.wait(0.5)

    def _reader(self):
        while not self._stop.is_set():
            try:
                m = self.master.recv_match(blocking=True, timeout=0.5)
            except Exception as e:  # noqa: BLE001
                if self._stop.is_set():
                    break
                log(f'read error: {e}')
                time.sleep(0.5)
                continue
            if m is None:
                continue
            t = m.get_type()
            if t == 'HEARTBEAT' and m.get_srcSystem() == self.master.target_system and m.type != mavlink.MAV_TYPE_GCS:
                self._on_heartbeat(m)
            elif t == 'GLOBAL_POSITION_INT':
                self.tel.lat, self.tel.lon = m.lat / 1e7, m.lon / 1e7
                self.tel.alt_rel_m = m.relative_alt / 1000.0
                self.tel.heading_deg = None if m.hdg == 65535 else m.hdg / 100.0
                self.tel.groundspeed_mps = math.hypot(m.vx, m.vy) / 100.0
                self.tel.last_position = time.time()
            elif t == 'SYS_STATUS':
                self.tel.battery_v = m.voltage_battery / 1000.0 if m.voltage_battery != 65535 else None
                self.tel.battery_pct = m.battery_remaining if m.battery_remaining >= 0 else None
            elif t == 'GPS_RAW_INT':
                self.tel.gps_fix, self.tel.sats = m.fix_type, m.satellites_visible
                self.tel.hdop = m.eph / 100.0 if m.eph != 65535 else None
            elif t == 'EKF_STATUS_REPORT':
                need = mavlink.EKF_ATTITUDE | mavlink.EKF_VELOCITY_HORIZ | mavlink.EKF_POS_HORIZ_ABS
                self.tel.ekf_ok = (m.flags & need) == need
            elif t == 'HOME_POSITION':
                self.tel.home = (m.latitude / 1e7, m.longitude / 1e7)
            elif t == 'STATUSTEXT':
                text = m.text if isinstance(m.text, str) else m.text.decode(errors='replace')
                self.tel.messages.append(text.strip('\x00'))
                self.tel.messages = self.tel.messages[-20:]
                self.on_event({'type': 'statustext', 'severity': m.severity, 'text': text.strip('\x00')})
            elif t == 'COMMAND_ACK':
                with self._lock:
                    w = self._acks.get(m.command)
                if w:
                    w[1].append(m)
                    w[0].set()

    def _on_heartbeat(self, hb):
        self.tel.last_heartbeat = time.time()
        self.tel.armed = bool(hb.base_mode & mavlink.MAV_MODE_FLAG_SAFETY_ARMED)
        self.tel.mode = MODE_NAMES.get(hb.custom_mode, f'MODE_{hb.custom_mode}')

    # ----- commands
    def command(self, cmd, *params, timeout=3.0):
        """COMMAND_LONG and wait for COMMAND_ACK. Raises unless ArduPilot accepted it."""
        p = list(params) + [0] * (7 - len(params))
        ev, box = threading.Event(), []
        with self._lock:
            self._acks[cmd] = (ev, box)
        try:
            for attempt in range(2):  # one retry: the radio can drop a packet
                self.master.mav.command_long_send(self.master.target_system, self.master.target_component, cmd, attempt, *p)
                if ev.wait(timeout):
                    break
            if not box:
                raise BridgeError(f'no_ack for command {cmd}: could not confirm the request')
            res = box[-1].result
            if res not in (mavlink.MAV_RESULT_ACCEPTED, mavlink.MAV_RESULT_IN_PROGRESS):
                name = {1: 'temporarily_rejected', 2: 'denied', 3: 'unsupported', 4: 'failed'}.get(res, str(res))
                raise BridgeError(f'command {cmd} {name}')
            return res
        finally:
            with self._lock:
                self._acks.pop(cmd, None)

    def wait_for(self, pred, timeout, what):
        end = time.time() + timeout
        while time.time() < end:
            if pred():
                return True
            time.sleep(0.1)
        raise BridgeError(f'timeout waiting for {what}')

    def set_mode(self, name, timeout=5):
        if name not in COPTER_MODES:
            raise BridgeError(f'unknown mode {name}')
        self.command(mavlink.MAV_CMD_DO_SET_MODE, mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, COPTER_MODES[name])
        self.wait_for(lambda: self.tel.mode == name, timeout, f'mode {name}')
        return name

    def preflight(self):
        """Problems that block take-off. An empty list means ready."""
        t, L, problems = self.tel, self.limits, []
        if time.time() - t.last_heartbeat > 3:
            problems.append('no recent heartbeat')
        if t.gps_fix < 3:
            problems.append('no 3D GPS fix')
        if t.sats < L.min_sats:
            problems.append(f'only {t.sats} satellites (need {L.min_sats})')
        if t.ekf_ok is False:
            problems.append('EKF not healthy')
        if t.battery_pct is not None and t.battery_pct < L.min_battery_pct:
            problems.append(f'battery {t.battery_pct}% (need {L.min_battery_pct:.0f}%)')
        if t.lat is not None and L.outside_m((t.lat, t.lon)) > L.fence_buffer_m:
            problems.append('aircraft is outside the campus geofence')
        return problems

    def arm_and_takeoff(self, alt=15.0, timeout=60):
        if not self.allow_arm:
            raise BridgeError('arming disabled: start the bridge with --allow-arm (SITL or a supervised flight only)')
        if not 0 < alt <= self.limits.max_alt_m:
            raise BridgeError('altitude_out_of_limits')
        problems = self.preflight()
        if problems:
            raise BridgeError('preflight failed: ' + '; '.join(problems))
        self.set_mode('GUIDED')
        self.command(mavlink.MAV_CMD_COMPONENT_ARM_DISARM, 1)
        self.wait_for(lambda: self.tel.armed, 10, 'arming')
        if self.tel.home is None and self.tel.lat is not None:
            self.tel.home = (self.tel.lat, self.tel.lon)
        self.command(mavlink.MAV_CMD_NAV_TAKEOFF, 0, 0, 0, 0, 0, 0, alt)
        self.wait_for(lambda: (self.tel.alt_rel_m or 0) >= alt * 0.9, timeout, f'climb to {alt} m')
        return {'alt_rel_m': self.tel.alt_rel_m}

    def set_speed(self, mps):
        if not 0.5 <= mps <= 15:
            raise BridgeError('speed_out_of_limits (0.5–15 m/s)')
        self.command(mavlink.MAV_CMD_DO_CHANGE_SPEED, 1, mps, -1)  # 1 = ground speed
        return {'speed_mps': mps}

    def goto(self, lat, lon, alt=15.0):
        """Send a guided position target (returns at once; progress shows in telemetry)."""
        self.limits.check_target(lat, lon, alt, self.tel.home)
        if not self.tel.armed:
            raise BridgeError('not_armed')
        if self.tel.mode != 'GUIDED':
            self.set_mode('GUIDED')
        mask = 0b0000111111111000  # use position only
        self.master.mav.set_position_target_global_int_send(
            0, self.master.target_system, self.master.target_component,
            mavlink.MAV_FRAME_GLOBAL_RELATIVE_ALT_INT, mask,
            int(lat * 1e7), int(lon * 1e7), alt, 0, 0, 0, 0, 0, 0, 0, 0)
        return {'target': [lat, lon, alt]}

    def fly_to(self, lat, lon, alt=15.0, arrive_m=2.0, timeout=180):
        """goto() and wait until within arrive_m of the target."""
        self.goto(lat, lon, alt)
        self.wait_for(lambda: self.tel.lat is not None and haversine((self.tel.lat, self.tel.lon), (lat, lon)) <= arrive_m,
                      timeout, 'arrival at target')
        return {'arrived': True, 'position': [self.tel.lat, self.tel.lon]}

    def hold(self):
        """Stop and hover in place (pause, 'wait for me', any doubt)."""
        return {'mode': self.set_mode('LOITER')}

    def resume(self):
        """Back to GUIDED; the ground station then sends the next target."""
        return {'mode': self.set_mode('GUIDED')}

    def rtl(self):
        return {'mode': self.set_mode('RTL')}

    def land(self):
        return {'mode': self.set_mode('LAND')}

    def abort(self):
        """Emergency stop of guidance: return home, or land where it is if GPS/EKF is unusable."""
        if self.tel.ekf_ok is False or self.tel.gps_fix < 3:
            return {'mode': self.set_mode('LAND'), 'why': 'GPS/EKF not healthy: landing in place'}
        return {'mode': self.set_mode('RTL')}

    def wait_landed(self, timeout=180):
        self.wait_for(lambda: not self.tel.armed, timeout, 'landing and disarm')
        return {'landed': True}

    def latch(self, open_=True, channel=9, pwm_open=1900, pwm_closed=1100):
        """NAVI Drop box latch on a spare servo output (SERVO9 by default). Only on the ground."""
        if open_ and (self.tel.alt_rel_m or 0) > 0.5:
            raise BridgeError('refusing to open the latch in the air')
        self.command(mavlink.MAV_CMD_DO_SET_SERVO, channel, pwm_open if open_ else pwm_closed)
        return {'latch': 'open' if open_ else 'closed'}


# --------------------------------------------------------------------------- serve (JSON lines)
def serve(bridge: Bridge):
    """One JSON object per line on stdin: {"id": 1, "cmd": "goto", "lat": .., "lon": .., "alt": 15}.
    Replies {"id": 1, "ok": true, "result": {...}} or {"id": 1, "ok": false, "error": "..."}.
    Events (no id): telemetry at 2 Hz, link lost/ok, statustext."""
    out_lock = threading.Lock()

    def emit(obj):
        with out_lock:
            sys.stdout.write(json.dumps(obj) + '\n')
            sys.stdout.flush()

    bridge.on_event = emit

    def telemetry_loop():
        while not bridge._stop.is_set():
            emit({'type': 'telemetry', **bridge.tel.public()})
            bridge._stop.wait(0.5)

    threading.Thread(target=telemetry_loop, daemon=True).start()
    cmds = {
        'status': lambda a: bridge.tel.public(),
        'preflight': lambda a: {'problems': bridge.preflight()},
        'takeoff': lambda a: bridge.arm_and_takeoff(float(a.get('alt', 15))),
        'speed': lambda a: bridge.set_speed(float(a['mps'])),
        'goto': lambda a: bridge.goto(float(a['lat']), float(a['lon']), float(a.get('alt', 15))),
        'hold': lambda a: bridge.hold(),
        'resume': lambda a: bridge.resume(),
        'rtl': lambda a: bridge.rtl(),
        'land': lambda a: bridge.land(),
        'abort': lambda a: bridge.abort(),
        'latch': lambda a: bridge.latch(bool(a.get('open', True))),
    }

    def run(req):
        rid = req.get('id')
        fn = cmds.get(req.get('cmd'))
        if not fn:
            return emit({'id': rid, 'ok': False, 'error': 'unknown_command'})
        try:
            emit({'id': rid, 'ok': True, 'result': fn(req)})
        except (BridgeError, KeyError, ValueError, TypeError) as e:
            emit({'id': rid, 'ok': False, 'error': str(e)})

    emit({'type': 'ready', 'allow_arm': bridge.allow_arm})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            emit({'ok': False, 'error': 'invalid_json'})
            continue
        # Long commands (take-off) run in their own thread so 'abort' is never queued behind them.
        threading.Thread(target=run, args=(req,), daemon=True).start()


# --------------------------------------------------------------------------- CLI
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--connect', default='tcp:127.0.0.1:5760', help='pymavlink connection string (default: SITL tcp:127.0.0.1:5760)')
    ap.add_argument('--baud', type=int, default=57600, help='serial baud for the SiK radio')
    ap.add_argument('--allow-arm', action='store_true', help='permit arming (SITL or a supervised flight only)')
    ap.add_argument('--campus', default=DEFAULT_CAMPUS, help='campus JSON with the boundary polygon')
    ap.add_argument('--max-range', type=float, default=500.0)
    ap.add_argument('--max-alt', type=float, default=30.0)
    sub = ap.add_subparsers(dest='mode', required=True)
    sub.add_parser('status', help='print live telemetry')
    d = sub.add_parser('demo', help='NAVI Drop test: take off, fly to --to, land, open latch, return')
    d.add_argument('--to', required=True, help='LAT,LON of the drop point')
    d.add_argument('--alt', type=float, default=15.0)
    d.add_argument('--speed', type=float, default=10.0)
    sub.add_parser('serve', help='JSON-lines API on stdin/stdout for the ground station')
    a = ap.parse_args(argv)

    limits = load_limits(a.campus, max_range_m=a.max_range, max_alt_m=a.max_alt)
    b = Bridge(a.connect, a.baud, limits, allow_arm=a.allow_arm)
    try:
        b.connect()
        if a.mode == 'status':
            while True:
                t = b.tel.public()
                log(f"{t['mode']} armed={t['armed']} pos={t['lat']},{t['lon']} alt={t['alt_rel_m']} gps={t['gps_fix']}/{t['sats']} "
                    f"batt={t['battery_v']}V {t['battery_pct']}% ekf={t['ekf_ok']} hb_age={t['heartbeat_age_s']}")
                time.sleep(1)
        elif a.mode == 'demo':
            lat, lon = (float(x) for x in a.to.split(','))
            log('preflight:', b.preflight() or 'ok')
            log('take-off:', b.arm_and_takeoff(a.alt))
            log('speed:', b.set_speed(a.speed))
            log('flying to drop point...')
            log('arrived:', b.fly_to(lat, lon, a.alt))
            log('landing:', b.land())
            b.wait_landed()
            log('latch:', b.latch(True))
            time.sleep(2)
            log('latch:', b.latch(False))
            log('take-off for return:', b.arm_and_takeoff(a.alt))
            log('return:', b.rtl())
            b.wait_landed()
            log('back home and disarmed')
        else:
            serve(b)
    except BridgeError as e:
        log(f'ERROR: {e}')
        try:
            if b.tel.armed:
                log('aborting:', b.abort())
        except BridgeError as e2:
            log(f'abort could not be confirmed: {e2}. Stay clear of the aircraft and use the RC transmitter.')
        return 1
    except KeyboardInterrupt:
        log('interrupted')
        if b.tel.armed:
            try:
                log('holding position:', b.hold())
            except BridgeError as e:
                log(f'hold not confirmed: {e}. Use the RC transmitter.')
    finally:
        b.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
