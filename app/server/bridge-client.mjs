// Node client for bridge/navi_bridge.py (JSON lines over stdin/stdout). The ground station uses
// it in place of the simulated aircraft: send commands, get confirmed results, receive telemetry.
//   const drone = await BridgeClient.start({ connect: '/dev/ttyUSB0', baud: 57600, allowArm: true });
//   await drone.call('takeoff', { alt: 15 }); await drone.call('goto', { lat, lon, alt: 15 });
//   drone.on('telemetry', t => ...); drone.on('link', l => ...);
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BRIDGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bridge', 'navi_bridge.py');

export class BridgeClient extends EventEmitter {
  static start({ connect = 'tcp:127.0.0.1:5760', baud = 57600, allowArm = false, python = 'python3', extra = [] } = {}) {
    const c = new BridgeClient();
    const args = [BRIDGE, '--connect', connect, '--baud', String(baud), ...(allowArm ? ['--allow-arm'] : []), ...extra, 'serve'];
    c.proc = spawn(python, args, { stdio: ['pipe', 'pipe', 'inherit'] });
    c.pending = new Map(); c.nextId = 1; c.telemetry = null;
    createInterface({ input: c.proc.stdout }).on('line', line => {
      let o; try { o = JSON.parse(line); } catch { return; }
      if (o.id != null && c.pending.has(o.id)) { const p = c.pending.get(o.id); c.pending.delete(o.id); clearTimeout(p.t); o.ok ? p.resolve(o.result) : p.reject(new Error(o.error)); }
      else if (o.type === 'telemetry') { c.telemetry = o; c.emit('telemetry', o); }
      else if (o.type) c.emit(o.type, o);
    });
    c.proc.on('exit', code => { for (const p of c.pending.values()) p.reject(new Error('bridge_exited')); c.pending.clear(); c.emit('exit', code); });
    return new Promise((resolve, reject) => {
      c.once('ready', () => resolve(c));
      c.proc.once('exit', code => reject(new Error(`bridge exited (${code}) before it was ready: check the connection`)));
    });
  }
  /** Send a command; resolves with ArduPilot's confirmed result, rejects with the reason. */
  call(cmd, args = {}, timeoutMs = 90000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('bridge_timeout: could not confirm the request')); }, timeoutMs);
      this.pending.set(id, { resolve, reject, t });
      this.proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n');
    });
  }
  stop() { this.proc.kill(); }
}
