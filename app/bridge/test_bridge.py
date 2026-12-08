#!/usr/bin/env python3
"""Tests for navi_bridge.py against fake_ardupilot.py (real MAVLink over UDP on localhost).
Run: python3 -m unittest app/bridge/test_bridge.py   (needs: pip install pymavlink)"""
import json
import os
import random
import subprocess
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fake_ardupilot import FakeCopter, haversine  # noqa: E402
from navi_bridge import Bridge, BridgeError, load_limits, DEFAULT_CAMPUS  # noqa: E402

CENTRAL_PAD = (12.8430861, 80.1544099)
A_BLOCK = (12.8444137, 80.1524796)      # A Block Hostel entrance, ~250 m from the Central Pad
OFF_CAMPUS = (12.8600, 80.1700)


class BridgeTest(unittest.TestCase):
    def setUp(self):
        port = random.randint(20000, 40000)
        self.fc = FakeCopter(f'udpout:127.0.0.1:{port}', home=CENTRAL_PAD, speedup=8).start()
        self.events = []
        self.b = Bridge(f'udpin:127.0.0.1:{port}', limits=load_limits(DEFAULT_CAMPUS), allow_arm=True, on_event=self.events.append).connect(timeout=10)
        self.b.wait_for(lambda: self.b.tel.lat is not None and self.b.tel.gps_fix == 3, 5, 'telemetry')

    def tearDown(self):
        self.b.close()
        self.fc.stop.set()

    def test_telemetry_and_home(self):
        t = self.b.tel.public()
        self.assertEqual(t['mode'], 'STABILIZE')
        self.assertFalse(t['armed'])
        self.assertEqual(t['sats'], 14)
        self.assertTrue(t['ekf_ok'])
        self.b.wait_for(lambda: self.b.tel.home is not None, 5, 'home')
        self.assertLess(haversine(self.b.tel.home, CENTRAL_PAD), 1)
        self.assertEqual(t['alt_ref'], 'relative to home (launch point)')
        self.assertEqual(self.b.preflight(), [])

    def test_arming_needs_explicit_permission(self):
        self.b.allow_arm = False
        with self.assertRaisesRegex(BridgeError, 'allow-arm'):
            self.b.arm_and_takeoff(15)
        self.assertFalse(self.fc.armed)

    def test_preflight_blocks_bad_gps(self):
        self.fc.gps_ok = False
        self.b.wait_for(lambda: self.b.tel.gps_fix < 3, 5, 'gps loss')
        with self.assertRaisesRegex(BridgeError, 'preflight failed'):
            self.b.arm_and_takeoff(15)

    def test_targets_are_checked_before_sending(self):
        self.b.arm_and_takeoff(15)
        with self.assertRaisesRegex(BridgeError, 'geofence'):
            self.b.goto(*OFF_CAMPUS, 15)
        with self.assertRaisesRegex(BridgeError, 'altitude'):
            self.b.goto(*A_BLOCK, 80)
        self.b.limits.max_range_m = 100
        with self.assertRaisesRegex(BridgeError, 'beyond_range'):
            self.b.goto(*A_BLOCK, 15)
        self.assertIsNone(self.fc.target, 'nothing unsafe reached the aircraft')

    def test_drop_delivery_flow(self):
        r = self.b.arm_and_takeoff(15)
        self.assertGreaterEqual(r['alt_rel_m'], 13.5)
        self.assertEqual(self.b.tel.mode, 'GUIDED')
        self.b.set_speed(10)
        self.assertEqual(self.fc.speed, 10)
        with self.assertRaisesRegex(BridgeError, 'in the air'):
            self.b.latch(True)
        self.b.fly_to(*A_BLOCK, 15, arrive_m=2, timeout=60)
        self.assertLess(haversine((self.b.tel.lat, self.b.tel.lon), A_BLOCK), 2.5)
        self.b.land()
        self.b.wait_landed(timeout=40)
        self.b.wait_for(lambda: (self.b.tel.alt_rel_m or 0) < 0.3, 5, 'telemetry on ground')
        self.b.latch(True)
        self.assertEqual(self.fc.servos.get(9), 1900)
        self.b.latch(False)
        self.assertEqual(self.fc.servos.get(9), 1100)

    def test_hold_stops_and_resume(self):
        self.b.arm_and_takeoff(15)
        self.b.goto(*A_BLOCK, 15)
        time.sleep(1.0)
        self.b.hold()
        self.assertEqual(self.b.tel.mode, 'LOITER')
        p1 = (self.fc.lat, self.fc.lon); time.sleep(1.0); p2 = (self.fc.lat, self.fc.lon)
        self.assertLess(haversine(p1, p2), 0.5, 'holding position')
        self.assertEqual(self.b.resume()['mode'], 'GUIDED')

    def test_abort_returns_home_or_lands_in_place(self):
        self.b.arm_and_takeoff(15)
        self.b.goto(*A_BLOCK, 15)
        time.sleep(2.0)
        self.assertEqual(self.b.abort()['mode'], 'RTL')
        self.b.wait_landed(timeout=60)
        self.assertLess(haversine((self.fc.lat, self.fc.lon), CENTRAL_PAD), 1.5)
        # With a degraded EKF the safer choice is to land where it is.
        self.b.arm_and_takeoff(15)
        self.fc.ekf_ok = False
        self.b.wait_for(lambda: self.b.tel.ekf_ok is False, 5, 'ekf flag')
        self.assertEqual(self.b.abort()['mode'], 'LAND')

    def test_lost_link_is_reported_and_commands_are_not_faked(self):
        self.fc.silent = True
        self.b.wait_for(lambda: any(e.get('type') == 'link' and e.get('state') == 'lost' for e in self.events), 8, 'link lost event')
        with self.assertRaisesRegex(BridgeError, 'no_ack'):
            self.b.command(176, 1, 4, timeout=0.5)   # set mode: unconfirmed, so it must fail
        self.fc.silent = False
        self.b.wait_for(lambda: any(e.get('type') == 'link' and e.get('state') == 'ok' for e in self.events), 8, 'link ok event')


class ServeTest(unittest.TestCase):
    def test_json_lines_api(self):
        port = random.randint(40001, 50000)
        fc = FakeCopter(f'udpout:127.0.0.1:{port}', home=CENTRAL_PAD).start()
        p = subprocess.Popen([sys.executable, os.path.join(os.path.dirname(__file__), 'navi_bridge.py'), '--connect', f'udpin:127.0.0.1:{port}', 'serve'],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        try:
            def read_until(pred, timeout=15):
                end = time.time() + timeout
                while time.time() < end:
                    line = p.stdout.readline()
                    if line:
                        obj = json.loads(line)
                        if pred(obj):
                            return obj
                raise AssertionError('timeout')
            ready = read_until(lambda o: o.get('type') == 'ready')
            self.assertFalse(ready['allow_arm'])
            tel = read_until(lambda o: o.get('type') == 'telemetry' and o.get('lat'))
            self.assertAlmostEqual(tel['lat'], CENTRAL_PAD[0], places=4)
            for req in ({'id': 1, 'cmd': 'preflight'}, {'id': 2, 'cmd': 'takeoff', 'alt': 15}, {'id': 3, 'cmd': 'fly'}, {'id': 4, 'cmd': 'goto', 'lat': OFF_CAMPUS[0], 'lon': OFF_CAMPUS[1]}):
                p.stdin.write(json.dumps(req) + '\n'); p.stdin.flush()
            replies = {}
            while len(replies) < 4:
                o = read_until(lambda o: 'id' in o)
                replies[o['id']] = o
            self.assertEqual(replies[1]['result']['problems'], [])
            self.assertIn('allow-arm', replies[2]['error'])
            self.assertEqual(replies[3]['error'], 'unknown_command')
            self.assertFalse(replies[4]['ok'])
        finally:
            p.kill(); p.wait(); p.stdout.close(); p.stdin.close(); fc.stop.set()


if __name__ == '__main__':
    unittest.main()
