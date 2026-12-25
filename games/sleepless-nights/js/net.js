// Live multiplayer. Everyone who is online right now can share one road.
// Each driver publishes only their own car; everybody else predicts it forward between updates.
// Nothing here has authority over anyone: a peer's data is clamped, drawn, and never trusted further than that.
import { clamp } from './game.js';

const CALLS = ['Kite', 'Sable', 'Nova', 'Vesper', 'Halo', 'Onyx', 'Mira', 'Cobalt', 'Wraith', 'Lumen', 'Ember', 'Dusk'];
export const HUES = [[1, .16, .22], [.16, .72, 1], [1, .60, .10], [.62, .34, 1], [.20, 1, .62], [1, .30, .72], [.95, .95, 1], [.80, 1, .18]];
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), rd = (v, k) => Math.round(v * k) / k;
const LAG = 50; // ms: the part of the delay that clocks alone cannot show
const MAX_CARS = 6;
export const cleanName = s => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12);

export class Net {
  constructor(app) {
    this.app = app; this.on = false; this.status = 'wait'; this.all = new Map(); this.id = null; this.corr = 0; this.sendT = 0; this.bang = [0, 0]; this.knock = [0, '', 0, 0]; this.pool = []; this.allocT = 0; this.raceSeen = new Set();
    this.name = `${CALLS[Math.floor(Math.random() * CALLS.length)]} ${10 + Math.floor(Math.random() * 90)}`; try { this.name = cleanName(localStorage.getItem('sn-name')) || this.name; } catch {}
  }
  setName(s) { this.name = cleanName(s) || this.name; try { localStorage.setItem('sn-name', this.name); } catch {} this.sendT = 0; }

  // ---- transport: a relay named by the page (worker/nights.js on xotic.dev), the live room of a claude.ai page, or other tabs of this browser
  async init() {
    const meta = document.querySelector('meta[name=relay]')?.content; if (meta && !window.claude?.use) { this.relay(meta); this.app.ui.net(); return; }
    let room = null; try { room = window.claude?.use ? await window.claude.use('room') : null; } catch {}
    if (room) {
      this.push = s => { room.presence({ car: s }).catch(() => {}); };
      const me = () => { this.id ??= room.peers().find(p => p.sameTab)?.peer ?? null; };
      room.onPeers(c => { me(); for (const p of [...c.joined, ...c.updated]) if (!p.sameTab && p.kind !== 'agent') this.recv(p.peer, p.presence?.car); for (const p of c.left) this.drop(p.peer); this.app.ui.net(); }, () => { this.status = 'off'; this.all.clear(); this.app.ui.net(); });
      room.onConnection(c => { this.status = c ? 'live' : 'wait'; this.app.ui.net(); }, () => {});
    } else {
      let ch; try { ch = new BroadcastChannel('sleepless-nights'); } catch { this.status = 'off'; this.push = () => {}; this.app.ui.net(); return; }
      const id = this.id = Math.random().toString(36).slice(2, 12); this.status = 'local';
      this.push = s => ch.postMessage({ id, s }); ch.onmessage = e => { const m = e.data; if (m && typeof m.id === 'string' && m.id !== id) { if (m.s) this.recv(m.id.slice(0, 24), m.s); else this.drop(m.id); } }; addEventListener('pagehide', () => this.push(null));
    }
    this.app.ui.net();
  }

  // The relay only passes messages on. It says who shares the road ({ here }, { in }, { left }); nobody sends anything while they are alone.
  relay(path) {
    this.status = 'idle'; this.here = new Set(); this.retry = 2000; const net = () => this.app.ui.net();
    this.push = s => { const w = this.ws; if (w?.readyState !== 1) return; if (s) { if (this.here.size) w.send(JSON.stringify(s)); } else this.shut(); };
    this.shut = () => { const w = this.ws; this.ws = null; this.status = 'idle'; this.here.clear(); for (const id of [...this.all.keys()]) this.drop(id); if (w) { w.onclose = w.onmessage = null; w.close(1000); } net(); };
    this.open = () => new Promise(done => {
      if (this.ws) return done(); this.status = 'wait'; net(); const w = this.ws = new WebSocket(new URL(path, location.href.replace(/^http/, 'ws'))), heard = new Set(); setTimeout(done, 5000);
      w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.you) { this.id = m.you; this.status = 'live'; this.retry = 2000; for (const id of m.here) this.here.add(id); if (this.here.size) setTimeout(done, 1500); else done(); net(); }
        else if (m.in) { this.here.add(m.in); this.sendT = 0; if (document.hidden || this.app.state === 'pause') this.send(true); } else if (m.left) { this.here.delete(m.left); this.drop(m.left); net(); }
        else if (m.id) { const fresh = !this.all.has(m.id); this.here.add(m.id); this.recv(m.id, m.p); heard.add(m.id); if (fresh) net(); if (heard.size >= this.here.size) done(); } };
      w.onclose = () => { this.shut(); if (this.on) { this.status = 'lost'; net(); setTimeout(() => { if (this.on && !this.ws) this.open(); }, this.retry = Math.min(30000, this.retry * 1.7)); } done(); };
    });
    let hid = 0; setInterval(() => { if (!this.ws) return; hid = document.hidden ? hid + 1 : 0; if (hid > 5) this.shut(); else if (this.ws.readyState === 1) this.ws.send('{"hb":1}'); }, 30000); // a tab left in the background gives its place back
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.on && !this.ws) this.open(); });
  }
  // How long until the next message: quick near others, slow when they are far away. Everyone fills the gaps by prediction.
  gap(L, p) { if (!this.here) return .05; if (!this.here.size) return .5; return L.some(q => Math.abs(q.S - p.S) < 900) || this.app.game.race?.mp ? .1 : .4; }

  recv(id, d) {
    if (!d || typeof d !== 'object') { this.drop(id); return; } const now = Date.now(), fresh = !this.all.has(id), q = fresh ? { id, eng: { rpm: 900, load: 0, gear: 1, events: [] }, spin: 0, car: null, fl: null, b: null, k: null, hue: HUES[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length] } : this.all.get(id);
    const t = num(d.t, 0, 9e15, now), off = now - t; q.off = q.off === undefined || Math.abs(off - q.off) > 4000 ? off : Math.min(q.off + .25, off); q.at = now;
    q.d = { t, S: num(d.S, -500, 1e8), x: num(d.x, -11, 12), w: num(d.w, -1.2, 1.2), v: num(d.v, 0, 130), a: num(d.a, -30, 15), f: num(d.f, 0, 1.3) }; q.steer = num(d.s, -.6, .6); q.eng.rpm = num(d.r, 700, 9200, 900); q.eng.load = num(d.l, 0, 1); q.eng.gear = num(d.g, 1, 7, 1); q.flame = q.d.f; q.thr = q.eng.load; q.brk = num(d.b, 0, 1); q.contact = d.c === 1; q.idle = d.z === 1; q.name = cleanName(d.N) || 'Driver'; q.boost = q.flame > .5 ? 1 : 0;
    const n = Array.isArray(d.n) ? d.n : [0, 0], bn = num(n[0], 0, 1e9); if (q.b !== null && bn !== q.b) q.eng.events.push(num(n[1], 0, 1.3)); q.b = bn;
    const k = Array.isArray(d.k) ? d.k : [0], kn = num(k[0], 0, 1e9); if (q.k !== null && kn !== q.k && this.on) this.app.game.knock(String(k[1]).slice(0, 24), num(k[2], -1, 1), num(k[3], 0, 1.2)); q.k = kn;
    const R = Array.isArray(d.R) ? d.R : null; q.race = R ? { id: String(R[0]).slice(0, 12), s0: num(R[1], 0, 1e8), len: num(R[2], 500, 9000, 3000), left: num(R[3], -900, 12), fin: num(R[4], 0, 900) } : null;
    if (fresh) { q.S = q.d.S; q.x = q.d.x; q.yaw = q.d.w; q.v = q.d.v; this.all.set(id, q); if (this.on && !q.idle) this.app.ui.note(`${q.name} joined`, 'Cars pass through each other unless both turn contact on'); }
    if (this.on && !q.idle && q.race && q.race.left > .8 && !this.raceSeen.has(q.race.id)) { this.raceSeen.add(q.race.id); if (!['race', 'grid'].includes(this.app.game.race?.state) || !this.app.game.race.mp) this.app.joinRace({ ...q.race, left: q.race.left - this.age(q), by: q.name }); }
  }
  drop(id) { const q = this.all.get(id); if (!q) return; this.release(q); this.all.delete(id); if (this.on && !q.idle) this.app.ui.note(`${q.name} left`, ''); }
  age(q) { return clamp((Date.now() - q.off - q.d.t + LAG) / 1000, 0, .7); }
  live() { const now = Date.now(), o = []; for (const q of this.all.values()) if (!q.idle && now - q.at < 5000) o.push(q); return o; }
  drivers() { return this.on ? this.live() : []; }

  join() { this.on = true; this.sendT = 0; this.corr = 0; this.app.game.shared = this.clock(); this.app.game.traffic = []; this.app.ui.net(); }
  leave() { if (!this.on) return; this.on = false; for (const q of this.all.values()) this.release(q); this.app.game.shared = null; this.app.game.peers = []; this.push?.(null); this.app.ui.net(); }
  clock() { return ((Date.now() + this.corr) / 1000) % 86400; } // seconds everyone agrees on: it drives the shared traffic

  release(q) { if (!q.car) return; q.car.root.visible = false; q.fl.mesh.visible = false; q.fl.sus = 0; this.pool.push({ car: q.car, fl: q.fl }); q.car = q.fl = null; }
  alloc(p) { // the nearest few drivers get a full car and flames
    const L = this.drivers().sort((a, b) => Math.abs(a.S - p.S) - Math.abs(b.S - p.S)); L.forEach((q, i) => { if (i >= MAX_CARS || Math.abs(q.S - p.S) > 900) this.release(q); }); for (const q of this.all.values()) if (!L.includes(q)) this.release(q);
    L.slice(0, MAX_CARS).forEach(q => { if (q.car || Math.abs(q.S - p.S) > 900) return; const e = this.pool.pop() || this.app.makeCar(); q.car = e.car; q.fl = e.fl; q.car.u.uAccent.value.setRGB(...q.hue); q.car.root.visible = true; });
  }
  update(dt) {
    const app = this.app, g = app.game, p = g.p, L = this.drivers();
    // agree on a clock: follow the driver with the lowest label
    let ref = null; for (const q of L) if (q.id < (this.id ?? '~') && (!ref || q.id < ref.id)) ref = q; const want = ref ? LAG - ref.off : 0; this.corr = Math.abs(want - this.corr) > 1500 ? want : this.corr + (want - this.corr) * (1 - Math.exp(-dt * .8)); g.shared = this.clock();
    for (const q of L) { const d = q.d, a = this.age(q), S = d.S + d.v * Math.cos(d.w) * a + .5 * d.a * a * a, x = clamp(d.x + d.v * Math.sin(d.w) * Math.min(a, .25), -9.9, 10.5), k = 1 - Math.exp(-dt * 9); q.v = d.v; if (Math.abs(S - q.S) > 45) { q.S = S; q.x = x; } else { q.S += d.v * dt; q.S += (S - q.S) * k; } q.x += (x - q.x) * k; q.yaw += (d.w - q.yaw) * k; q.spin += d.v * dt; }
    g.peers = L; if ((this.allocT -= dt) <= 0) { this.allocT = .4; this.alloc(p); }
    if ((this.sendT -= dt) <= 0) { this.sendT = this.gap(L, p); this.send(); }
  }
  send(idle = false) {
    if (!this.push) return; const app = this.app, g = app.game, p = g.p, e = g.eng, r = g.race?.mp ? g.race : null;
    this.push({ t: Date.now(), S: rd(p.S, 100), x: rd(p.x, 100), w: rd(p.yaw + p.slip, 1000), v: rd(p.v, 100), a: rd(p.acc || 0, 10), s: rd(app.car.steer, 100), r: Math.round(e.rpm), g: e.gear, l: rd(e.load, 100), f: rd(app.fl.sus, 100), b: rd(app.brkL || 0, 10), n: this.bang, k: this.knock, c: g.contact ? 1 : 0, z: idle ? 1 : 0, N: this.name, R: r ? [r.id, r.s0, r.len, rd(app.state === 'grid' ? app.cd : -1, 1000), rd(r.fin || 0, 100)] : null });
  }
}
