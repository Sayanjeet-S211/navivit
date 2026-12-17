#!/usr/bin/env python3
"""A tiny stand-in for ArduPilot Copter, for testing navi_bridge.py without SITL or hardware.

It speaks real MAVLink (heartbeats, COMMAND_ACK, GLOBAL_POSITION_INT, SYS_STATUS, GPS_RAW_INT,
EKF_STATUS_REPORT, STATUSTEXT) and imitates the behaviour the bridge relies on: modes, arming
checks, take-off, guided position targets, LOITER, RTL, LAND (auto-disarm) and servo commands.
It is NOT a flight simulator: use ArduPilot SITL to test flight behaviour before any real flight.

  python3 fake_ardupilot.py --out udpout:127.0.0.1:14550     (then: navi_bridge.py --connect udpin:127.0.0.1:14550 ...)
"""
from __future__ import annotations

import argparse
import math
import os
import threading
import time

os.environ.setdefault('MAVLINK20', '1')
from pymavlink import mavutil  # noqa: E402

m = mavutil.mavlink
GUIDED, LOITER, RTL, LAND, STABILIZE = 4, 5, 6, 9, 0
R = 6371000.0


class FakeCopter:
    def __init__(self, out, home=(12.8430861, 80.1544099), rate=10.0, speedup=1.0):
        self.conn = mavutil.mavlink_connection(out, source_system=1, source_component=1)
        self.home = home
        self.lat, self.lon, self.alt = home[0], home[1], 0.0
        self.mode, self.armed = STABILIZE, False
        self.target = None              # (lat, lon, alt)
        self.takeoff_alt = None
        self.speed = 10.0               # m/s horizontal (WPNAV_SPEED)
        self.vx = self.vy = 0.0
        self.battery = 100.0
        self.servos = {}
        self.gps_ok, self.ekf_ok = True, True
        self.dt, self.speedup = 1.0 / rate, speedup
        self.stop = threading.Event()
        self.silent = False             # simulate a lost link
        self.log = []

    # ----- I/O
    def send_status(self):
        c = self.conn.mav
        base = m.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED | (m.MAV_MODE_FLAG_SAFETY_ARMED if self.armed else 0)
        c.heartbeat_send(m.MAV_TYPE_QUADROTOR, m.MAV_AUTOPILOT_ARDUPILOTMEGA, base, self.mode, m.MAV_STATE_ACTIVE if self.armed else m.MAV_STATE_STANDBY)
        c.global_position_int_send(int(time.time() * 1000) & 0xFFFFFFFF, int(self.lat * 1e7), int(self.lon * 1e7), int(self.alt * 1000), int(self.alt * 1000),
                                   int(self.vy * 100), int(self.vx * 100), 0, 65535)
        c.sys_status_send(0, 0, 0, 500, int((10.5 + 2.1 * self.battery / 100) * 1000), -1, int(self.battery), 0, 0, 0, 0, 0, 0)
        c.gps_raw_int_send(0, 3 if self.gps_ok else 1, int(self.lat * 1e7), int(self.lon * 1e7), 0, 80 if self.gps_ok else 990, 65535, 0, 65535, 14 if self.gps_ok else 4)
        flags = (m.EKF_ATTITUDE | m.EKF_VELOCITY_HORIZ | m.EKF_POS_HORIZ_ABS) if self.ekf_ok else m.EKF_ATTITUDE
        c.ekf_status_report_send(flags, 0, 0, 0, 0, 0)

    def text(self, s):
        self.log.append(s)
        self.conn.mav.statustext_send(m.MAV_SEVERITY_INFO, s.encode()[:50])

    def ack(self, cmd, result):
        self.conn.mav.command_ack_send(cmd, result)

    # ----- behaviour
    def handle(self, msg):
        t = msg.get_type()
        if t == 'COMMAND_LONG':
            c, p = msg.command, [msg.param1, msg.param2, msg.param3, msg.param4, msg.param5, msg.param6, msg.param7]
            if c == m.MAV_CMD_DO_SET_MODE:
                self.mode = int(p[1]); self.ack(c, m.MAV_RESULT_ACCEPTED); self.text(f'Mode {self.mode}')
                if self.mode == LOITER:
                    self.target = None
            elif c == m.MAV_CMD_COMPONENT_ARM_DISARM:
                if p[0] == 1:
                    if self.mode not in (GUIDED, LOITER) or not self.gps_ok or not self.ekf_ok:
                        self.ack(c, m.MAV_RESULT_FAILED); self.text('PreArm: need GUIDED/LOITER and 3D fix')
                    else:
                        self.armed = True; self.ack(c, m.MAV_RESULT_ACCEPTED); self.text('Arming motors')
                else:
                    self.armed = False; self.ack(c, m.MAV_RESULT_ACCEPTED)
            elif c == m.MAV_CMD_NAV_TAKEOFF:
                if not self.armed or self.mode != GUIDED:
                    self.ack(c, m.MAV_RESULT_FAILED)
                else:
                    self.takeoff_alt = p[6]; self.ack(c, m.MAV_RESULT_ACCEPTED)
            elif c == m.MAV_CMD_DO_CHANGE_SPEED:
                self.speed = p[1]; self.ack(c, m.MAV_RESULT_ACCEPTED)
            elif c == m.MAV_CMD_DO_SET_SERVO:
                self.servos[int(p[0])] = int(p[1]); self.ack(c, m.MAV_RESULT_ACCEPTED); self.text(f'Servo {int(p[0])} = {int(p[1])}')
            elif c == m.MAV_CMD_REQUEST_MESSAGE and int(p[0]) == m.MAVLINK_MSG_ID_HOME_POSITION:
                self.ack(c, m.MAV_RESULT_ACCEPTED)
                self.conn.mav.home_position_send(int(self.home[0] * 1e7), int(self.home[1] * 1e7), 0, 0, 0, 0, [1, 0, 0, 0], 0, 0, 0)
            elif c in (m.MAV_CMD_SET_MESSAGE_INTERVAL,):
                self.ack(c, m.MAV_RESULT_ACCEPTED)
            else:
                self.ack(c, m.MAV_RESULT_UNSUPPORTED)
        elif t == 'SET_POSITION_TARGET_GLOBAL_INT':
            if self.mode == GUIDED and self.armed:
                self.target = (msg.lat_int / 1e7, msg.lon_int / 1e7, msg.alt)

    def step(self, dt):
        if not self.armed:
            self.vx = self.vy = 0.0
            return
        self.battery = max(0.0, self.battery - 0.12 * dt)
        kx = math.cos(math.radians(self.lat)) * math.pi / 180 * R
        ky = math.pi / 180 * R

        def move_to(lat, lon, v):
            dx, dy = (lon - self.lon) * kx, (lat - self.lat) * ky
            d = math.hypot(dx, dy)
            if d < 0.05:
                self.vx = self.vy = 0.0
                return True
            s = min(d, v * dt)
            self.lon += dx / d * s / kx; self.lat += dy / d * s / ky
            self.vx, self.vy = dx / d * v, dy / d * v
            return False

        if self.mode == GUIDED:
            if self.takeoff_alt is not None:
                self.alt = min(self.takeoff_alt, self.alt + 2.5 * dt)
                if self.alt >= self.takeoff_alt - 0.01:
                    self.takeoff_alt = None
            elif self.target:
                lat, lon, alt = self.target
                self.alt += max(-1.5 * dt, min(2.5 * dt, alt - self.alt))
                move_to(lat, lon, self.speed)
            else:
                self.vx = self.vy = 0.0
        elif self.mode == LOITER:
            self.vx = self.vy = 0.0
        elif self.mode == RTL:
            if self.alt < 15 - 0.01 and haversine((self.lat, self.lon), self.home) > 1:
                self.alt = min(15, self.alt + 2.5 * dt)
            elif move_to(self.home[0], self.home[1], self.speed):
                self.mode = LAND
        if self.mode == LAND:
            self.vx = self.vy = 0.0
            self.alt = max(0.0, self.alt - 1.5 * dt)
            if self.alt <= 0.0:
                self.armed = False; self.text('Disarming motors')

    def run(self):
        last_hb = 0.0
        while not self.stop.is_set():
            while True:
                msg = self.conn.recv_match(blocking=False)
                if msg is None:
                    break
                if not self.silent:
                    self.handle(msg)
            self.step(self.dt * self.speedup)
            if not self.silent and time.time() - last_hb >= 0.2:
                last_hb = time.time()
                self.send_status()
            time.sleep(self.dt)

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()
        return self


def haversine(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='udpout:127.0.0.1:14550')
    ap.add_argument('--speedup', type=float, default=1.0)
    a = ap.parse_args()
    fc = FakeCopter(a.out, speedup=a.speedup).start()
    print('fake ArduPilot Copter running at the Central Pad; Ctrl+C to stop')
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        fc.stop.set()
