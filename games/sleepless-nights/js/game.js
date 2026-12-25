// Driving model, traffic, rivals and scoring. Positions are road space: S metres along the road, x metres right of centre.
import { rng } from './path.js';

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const REDLINE = 8700, IDLE = 860, LAUNCH = 5270, TOP = [27, 40, 54, 68, 82, 97, 116]; // m/s at the shift point in each gear
const LANES = [-7.2, -3.6, 0, 3.6, 7.2], FLOW = [33.5, 31, 28.5, 26.5, 25], NAMES = ['KITE', 'SABLE', 'NOVA', 'VESPER', 'HALO', 'ONYX', 'RAZE', 'MIRA', 'COBALT', 'WRAITH'];
export const RAIL = 10.9; // where the right-hand barrier stands
const EDGE = [-9.7, RAIL - 1.33]; // how far out the middle of the car can get
const laneX = (l, u) => LANES[l] + (l === 4 ? -.15 + u : l === 0 ? .15 - u : (u - .5) * .5); // nobody drives dead centre, and in the outer lanes many keep close to the rail
const hash = (n, l, i) => { let h = Math.imul(n | 0, 374761393) ^ Math.imul(l * 7 + i + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

export class Engine { // rev counter, gearbox, combustion events. The same rpm value drives needle, sound and flames.
  constructor(seed) { this.R = rng(seed); const R0 = seed % 7; this.rpm = IDLE; this.gear = 1; this.load = 0; this.shiftT = 0; this.cut = false; this.pops = 0; this.popT = 0; this.events = []; this.manual = false; this.q = []; this.blip = 0; this.up = false; this.brk = 0; this.snd = 0; this.hold = 0; this.v8 = false; this.sv = false; this.lim = 0; this.pull = 1; this.t = R0 * 9; this.hit = 0; this.hitT = 9; this.hitK = 0; this.stage = 0; this.armed = true; this.dip = 0; this.scream = 0; this.gap = 0; this.shut = 0; this.back = false; } // v8 follows the engine picked in the menu. It shifts like the real one: a cut and a bark going up, one clean blip going down, a soft burble off the throttle
  fire(a) { this.events.push(a); }
  volley(a, t = 0) { // one bark, then the leftover fuel puffs out, slower and slower
    const R = this.R; if (R() < .5) this.q.push([t - .03, a * (.3 + .2 * R())]); this.q.push([t, a * (.70 + .32 * R())]); let g = .05 + .03 * R(), at = t; for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) { at += g; g *= 1.25 + .5 * R(); this.q.push([at, a * (.26 + .30 * R())]); }
  }
  // Standing starts, timed after a real V12. gas and foot are the pedals themselves, before any smoothing.
  // Gas against the brake, or on the grid: the revs sweep up and launch control holds them, growling once per turn (stage). Brake off: the clutch bites, a breath of near silence (dip) while
  // the revs flare, and then it screams (hit). Gas from a standstill goes straight up into the scream. shut: the exhaust flaps are still closed at the bottom of the sweep
  start(dt, v, thr, mode) {
    const gas = this.gas ?? thr, foot = this.foot ?? this.brk, still = v < 4 && this.gear === 1, free = mode === 'free', back = still && gas > .3 && (free || foot > .3), sm = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }; this.hitT += dt; this.back = back;
    if (still && !free && gas > .35 && foot <= .3 && this.armed) { this.gap = this.rpm > 3200 ? .12 : 0; this.hitK = clamp(gas * 1.15, .5, 1); this.hitT = 0; this.armed = false; this.q.push([this.gap + .02, .45 * this.hitK]); }
    else if (still && (gas < .12 || back)) this.armed = true; else if (!still) this.armed = false;
    this.stage = damp(this.stage, back ? sm((this.rpm - 3700) / 1200) : 0, back ? 26 : 60, dt); if (this.stage < .001) this.stage = 0; if (gas < .12) this.hitK = damp(this.hitK, 0, 16, dt);
    const u = this.hitT - this.gap, up = this.gap ? 1 : sm((this.rpm - 1700) / 2200); this.dip = this.hitK > .01 && u < 0 ? 1 : 0; this.hit = this.hitK > .01 && u >= 0 && u < 4 ? this.hitK * up * (u < .30 ? 1 : Math.exp(-(u - .30) / .60)) : 0; if (this.hit < .004) this.hit = 0; this.scream = this.hitK > .01 && u >= 0 && u < 6 ? this.hitK * up * (u < 1.1 ? 1 : Math.exp(-(u - 1.1) / .8)) : 0; if (this.scream < .004) this.scream = 0;
    this.shut = still && gas > .3 && (back || this.hitT < .5) ? 1 - sm((this.rpm - 1500) / 2400) : 0;
  }
  shift(d, v) { const g = clamp(this.gear + d, 1, 7); if (g === this.gear) return; if (d < 0 && v / TOP[g - 1] > 1.04) return; this.gear = g; this.up = d > 0; const R = this.R;
    if (this.v8) { this.shiftT = d > 0 ? .09 : .115 + .045 * R(); if (d > 0 && this.load > .55) { this.hold = this.load; this.q.push([.080, .95 + .2 * R()]); if (R() < .4) this.q.push([.15 + .06 * R(), .3 + .2 * R()]); } else if (d < 0 && this.rpm > 2200) { this.blip = .84 + .16 * R(); this.q.push([.06, .42 + .25 * R()]); if (R() < .45) this.q.push([this.shiftT + .06 + .08 * R(), .18 + .2 * R()]); this.pops = 0; } return; }
    if (this.sv) { this.shiftT = d > 0 ? .13 : .16; if (d > 0 && this.load > .55) this.q.push([.012, .95 + .20 * R()]); else if (d < 0 && this.rpm > 2400) { this.blip = .95; this.q.push([.02, .78 + .24 * R()]); if (R() < .5) this.q.push([.16 + .06 * R(), .22 + .2 * R()]); this.pops = Math.max(this.pops, .35); this.popT = .26; } return; } // the gold V12: notes out, one deep breath, notes in
    this.shiftT = d > 0 ? .06 : .19; if (d > 0 && this.load > .55) { this.q.push([.004, 1.05 + .25 * this.R()], [.024 + .012 * this.R(), .7 + .3 * this.R()]); if (this.R() < .5) this.q.push([.055 + .03 * this.R(), .35 + .3 * this.R()]); } else if (d < 0 && this.rpm > 2600) { this.blip = 1; this.volley(clamp(v / TOP[g - 1] * 1.25, .55, 1.12), .15); this.pops = Math.max(this.pops, .55); this.popT = .30; } }
  update(dt, v, thr, mode) { // mode: 'free' (clutch in), 'drive'
    this.events.length = 0; this.cut = false; this.t += dt; const drive = v / TOP[this.gear - 1] * 8350, t = this.t, idle = this.v8 ? 900 : IDLE + 9 * Math.sin(t * 2.3) + 7 * Math.sin(t * 5.1 + 1); let tgt; // the V8 idles dead even
    // the limiter: the engine leans against the line and trembles there, pulling all the time. No jumps, no cuts: that would be a stutter, not a roar
    const line = mode === 'free' && this.twoStep ? LAUNCH : REDLINE, held = q => { const on = thr > .3 && q > line - 60 && this.rpm > line - 420; this.lim = damp(this.lim, on ? 1 : 0, on ? 16 : 10, dt); return Math.min(q, line - 70 + this.lim * (38 * Math.sin(t * 71) + 22 * Math.sin(t * 113 + 2) + 20 * Math.sin(t * 9.7))); };
    this.start(dt, v, thr, mode); const sweep = (k, to) => { this.rpm = Math.min(to, this.rpm + k * Math.max(140, this.rpm - 620) * clamp(1.12 - this.rpm / to, .04, 1) * dt); }; // an engine without a load gathers speed the faster it turns
    if (mode === 'free') { tgt = thr > .05 ? idle + thr * 8600 : idle; const q = this.twoStep ? Math.min(tgt, LAUNCH - 57 + 24 * Math.sin(t * 47) + 16 * Math.sin(t * 29 + 1)) : held(tgt), near = Math.abs(q - this.rpm) < 900; if (this.twoStep) this.lim = damp(this.lim, 0, 10, dt); if (this.twoStep && thr > .05 && this.rpm < q - 260) sweep(14, q + 200); else this.rpm = damp(this.rpm, q, thr > .05 ? (near ? 22 : 5.2) : 2.4, dt); this.pull = 1; }
    else {
      let slip = this.gear === 1 ? idle + thr * 4300 : idle; const u = this.hitT - this.gap, go = this.hitK > .01 && u < 2.2 && this.gear === 1; if (this.back) slip = Math.min(slip, LAUNCH - 57 + 24 * Math.sin(t * 47) + 16 * Math.sin(t * 29 + 1)); else if (go) slip = u < 0 ? slip + 1150 * this.hitK : slip + (120 + clamp(u / .35, 0, 1) * (210 + 330 * Math.sin(u * 9.4 - 1.2) + 190 * Math.sin(u * 17 + .6) + 90 * Math.sin(u * 41))) * this.hitK * clamp((2.2 - u) / .8, 0, 1); /* the tyres let go and catch again */ tgt = Math.max(drive, slip); const clutch = tgt > drive + 1; tgt = held(tgt); this.pull = clamp((REDLINE + 40 - drive) / 170, 0, 1); // out of revs, out of pull: the speed settles instead of bouncing
      if (this.shiftT > 0) { this.shiftT -= dt; this.rpm = damp(this.rpm, this.up ? tgt : Math.min(tgt * (this.v8 ? 1.12 : 1.085), REDLINE - 40), this.up ? 34 : this.v8 ? 30 : 24, dt); } else if ((this.back || go) && this.rpm < tgt - 260) { if (this.gap && go) this.rpm = damp(this.rpm, tgt, 22, dt); else sweep(go ? 25 : 14, tgt + 200); } else this.rpm = damp(this.rpm, tgt, go && u < .15 && thr > .3 ? 30 : this.v8 || !clutch ? 26 : tgt > this.rpm ? 11 : 6, dt); // the clutch slips: revs glide
      if (!this.manual) { if (drive > 8380 && this.gear < 7) this.shift(1, v); else if (this.gear > 1 && this.shiftT <= 0) { const lower = v / TOP[this.gear - 2] * 8350; if (lower < (thr > .9 ? 7200 : this.brk > .4 ? 7000 : thr > .2 ? 5200 : 4600)) this.shift(-1, v); } }
      this.wheelspin = this.gear === 1 && thr > .8 && v < 16;
    }
    if (this.lim > .5 && (this.licks = (this.licks ?? .2) - dt) <= 0) { this.licks = this.v8 ? .30 + .55 * this.R() : .20 + .38 * this.R(); this.fire(this.v8 ? .20 + .16 * this.R() : .28 + .24 * this.R()); } // a lick of flame now and then
    const ld = this.shiftT > 0 ? 0 : thr; if (this.load - ld > .25 && this.rpm > 4200 && this.shiftT <= 0) { if (this.v8 && thr < .4 && this.pops <= 0) this.fire(.5); this.pops = Math.max(this.pops, .9 + 1.1 * this.R()); this.popT = this.v8 ? Math.max(this.popT, .16) : Math.min(this.popT, .03); } this.load = damp(this.load, ld, ld > this.load ? (this.up ? 45 : 24) : 30, dt);
    if (this.pops > 0) { this.pops -= dt; this.popT -= dt; if (this.popT <= 0) { const h = clamp(this.rpm / 6500, .4, 1.1), n = 1 + Math.floor(this.R() * (this.v8 ? 1.6 : this.sv ? 2.2 : 3.2)); let t = 0; for (let i = 0; i < n; i++) { this.q.push([t, (this.v8 ? .12 + .22 * this.R() ** 1.5 : this.sv ? this.R() < .08 ? .55 + .15 * this.R() : .15 + .30 * this.R() ** 1.4 : this.R() < .1 ? .75 + .2 * this.R() : .20 + .40 * this.R() ** 1.4) * h]); t += .038 + .070 * this.R(); } this.popT = t + .05 + .30 * this.R() ** 1.4; } if (thr > .4) this.pops = 0; }
    for (let i = this.q.length - 1; i >= 0; i--) if ((this.q[i][0] -= dt) <= 0) { this.fire(this.q[i][1]); this.q.splice(i, 1); }
    this.blip = this.shiftT > 0 && !this.up ? this.blip : damp(this.blip, 0, this.v8 ? 18 : this.sv ? 5 : 13, dt); this.snd = Math.max(this.load * (1 - .10 * this.stage), this.blip, Math.min(1, this.hit * 1.6), this.v8 ? this.shiftT > 0 && this.up ? this.hold : damp(this.snd, 0, 14, dt) : 0); // what the exhaust sounds like: a blip is loud although it drives nothing
  }
}

export class Game {
  constructor(path) { this.path = path; this.R = rng(4242); this.events = []; this.shared = null; this.peers = []; this.contact = false; this.reset(1000); this.best = { dist: 0, speed: 0, wins: 0, score: 0 }; try { Object.assign(this.best, JSON.parse(localStorage.getItem('sn-best') || '{}')); } catch {} }
  reset(S) {
    this.path.seek(S);
    this.p = { S, x: 3.6, v: 0, yaw: 0, slip: 0, steer: 0, vx: 0, boost: false, brake: 0, thr: 0, heat: .35, invuln: 0, shake: 0, roll: 0, pitch: 0, spin: 0, hand: false }; this.eng = new Engine(11); this.start = S; this.dist = 0; this.score = 0; this.mult = 1; this.multT = 0; this.wins = 0; this.time = 0; this.crashes = 0; this.top = 0;
    this.traffic = []; this.onc = []; this.fillTraffic(S + 170); for (let i = 0; i < 34; i++) this.onc.push(this.mkOnc(S - 60 + i * 38)); this.rival = null; this.nextRival = S + 900; this.race = null;
  }
  fillTraffic(S) { this.traffic = []; if (this.shared === null) for (let i = 0; i < 26; i++) this.spawn(this.traffic, S + i * 40); }
  jump(S, x, v) { const p = this.p; this.path.seek(S); this.start += S - p.S; Object.assign(p, { S, x, v, yaw: 0, slip: 0, vx: 0, steer: 0, acc: 0, invuln: 2.5, brake: 0, boost: false }); const e = this.eng; e.gear = 1; while (e.gear < 7 && v > TOP[e.gear - 1] * .92) e.gear++; e.rpm = clamp(v / TOP[e.gear - 1] * 8350, 900, 8300); this.fillTraffic(S + 170); }
  // Shared traffic: every lane is an endless conveyor whose cars are a pure function of (lane, number, time), so all drivers dodge the same ones.
  syncTraffic(T) {
    const p = this.p, gap = 215, r = this.race?.T0 !== undefined ? this.race : null, keep = new Set();
    for (let l = 0; l < 5; l++) { const f = FLOW[l] * T, n0 = Math.ceil((p.S - 125 - f) / gap) - 1, n1 = Math.floor((p.S + 1100 - f) / gap);
      for (let n = n0; n <= n1; n++) { if (hash(n, l, 0) < .16) continue; const o = n * gap + hash(n, l, 1) * gap * .82, S = o + f; if (S < p.S - 125 || S > p.S + 1100) continue; if (r && o + FLOW[l] * (r.T0 - 6.6) < r.s0 + 40) continue; // nobody drives through a starting grid: only cars already past it when the race is called stay
        const id = l + ':' + n; keep.add(id); let c = this.traffic.find(q => q.id === id); if (!c) { const k = hash(n, l, 2); const x = laneX(l, hash(n, l, 4)); c = { id, S, lane: l, x, tx: x, v: FLOW[l], v0: FLOW[l], kind: k < .58 ? 'sedan' : k < .87 || l < 2 ? 'suv' : 'truck', c: this.tint(hash(n, l, 3)), br: 0, yaw: 0, spin: 0, seen: S < p.S, chg: 1e9 }; this.traffic.push(c); }
        c.v0 = FLOW[l] + clamp((S - c.S) * .6, -10, 10); if (Math.abs(S - c.S) > 90) { c.S = S; c.v = FLOW[l]; } } }
    this.traffic = this.traffic.filter(c => keep.has(c.id));
  }
  knock(id, side, a) { const c = this.traffic.find(q => q.id === id); if (c && !c.spin) c.spin = side * (1.2 + 3 * a) * (c.kind === 'truck' ? .12 : 1); }
  tint(r = this.R()) { return r < .3 ? [.02, .021, .024] : r < .5 ? [.30, .31, .32] : r < .68 ? [.12, .125, .13] : r < .8 ? [.16, .012, .014] : r < .9 ? [.012, .03, .09] : [.42, .42, .40]; }
  spawn(L, S) { const l = Math.floor(this.R() * 5), k = this.R(), x = laneX(l, this.R()); L.push({ S, lane: l, x, tx: x, v: 0, v0: 34 - l * 2.4 + this.R() * 4, kind: k < .58 ? 'sedan' : k < .87 || l < 2 ? 'suv' : 'truck', c: this.tint(), br: 0, yaw: 0, spin: 0, seen: false, chg: 3 + this.R() * 9 }); L[L.length - 1].v = L[L.length - 1].v0; }
  mkOnc(S) { const l = Math.floor(this.R() * 5), k = this.R(); return { S, x: LANES[l] - 22, v: 27 + this.R() * 9, kind: k < .6 ? 'sedan' : k < .88 ? 'suv' : 'truck', c: this.tint() }; }
  emit(t, d) { this.events.push({ t, ...d }); }
  startRace(grid) { const n = this.wins; this.rival = { S: grid ? this.p.S + .4 : this.p.S + 150, x: grid ? 0 : LANES[1 + Math.floor(this.R() * 3)], v: grid ? 0 : 58, yaw: 0, steer: 0, eng: new Engine(77 + n), name: NAMES[n % NAMES.length], skill: .90 + Math.min(.14, n * .014), thr: 0, spin: 0, tx: 0, boost: 0 }; this.race = { state: grid ? 'grid' : 'hunt', len: 2600 + Math.min(1800, n * 300), end: 0 }; if (!grid) this.emit('msg', { a: `${this.rival.name} is up ahead`, b: 'Catch them to start the race' }); }
  go() { this.race.state = 'race'; this.race.t = 0; if (!this.race.mp) this.race.end = this.p.S + this.race.len; }
  addMult(d) { this.mult = Math.min(12, this.mult + d); this.multT = 7; }

  update(dt, inp, live) {
    const p = this.p, e = this.eng, path = this.path; this.time += dt; const o = path.at(p.S, this._o ||= {}), z = this.zone = path.zoneAt(p.S);
    // ---- longitudinal
    p.thr = damp(p.thr, inp.thr, 14, dt); p.brake = damp(p.brake, inp.brk, 14, dt); p.hand = inp.hand;
    e.manual = inp.manual; const free = !live; e.twoStep = free; if (inp.up) e.shift(1, p.v); if (inp.dn) e.shift(-1, p.v);
    p.boost = live && inp.boost && p.heat > .01 && p.thr > .3 && p.v > 8; if (p.boost) p.heat = Math.max(0, p.heat - dt * .17);
    e.brk = p.brake; e.gas = inp.thr; e.foot = inp.brk; e.update(dt, p.v, p.thr, free ? 'free' : 'drive');
    if (live) {
      const wetGrip = 1 - .10 * z.wet, tq = clamp(.55 + .6 * Math.sin(clamp(e.rpm / 8700, 0, 1) * 2.5), .5, 1.1), pw = (p.boost ? 640 : 395) * tq * e.load * e.pull; let a = Math.min(12.2 * wetGrip * (p.boost ? 1.2 : 1), pw / Math.max(p.v, 6)) - .000385 * p.v * p.v - .25 - (1 - e.load) * (1.1 + e.rpm / 8700 * 2.6 * (p.v > 8 ? 1 : .2)); a -= p.brake * 14.5 * wetGrip + (p.hand ? 6.5 : 0) + Math.abs(p.slip) * 5; a -= o.g * 9.8; p.acc = a; p.v = clamp(p.v + a * dt, 0, 120);
    } else { p.v = 0; p.acc = 0; }
    // ---- lateral: steer asks for lateral g, the tyres give what they have, the road curves underneath
    p.steer = damp(p.steer, inp.steer, inp.steer ? 7.5 : 10, dt); const grip = (p.hand ? 9 : 19) * (1 - .12 * z.wet), sp = Math.max(p.v, .1), want = p.steer * Math.min(grip, sp * sp / 11), rate = clamp(want / sp, -1.15, 1.15) * (p.hand ? 1.5 : 1);
    p.yaw += (rate - o.c * p.v * .55) * dt; p.yaw -= p.yaw * (inp.steer ? 1.1 : 3.6) * Math.min(1, p.v / 12) * dt; p.yaw = clamp(p.yaw, -.62, .62);
    const slipT = clamp(p.steer * (p.hand ? .52 : p.v > 20 ? .055 : .02) * Math.min(1, p.v / 18) + (e.wheelspin ? p.steer * .12 : 0), -.6, .6); p.slip = damp(p.slip, slipT, p.hand ? 4.5 : 6, dt);
    p.vx = p.v * Math.sin(p.yaw) + o.c * p.v * p.v * -.010; p.x += p.vx * dt; p.S += p.v * Math.cos(p.yaw) * dt / (1 - o.c * p.x * 0); p.spin += p.v * dt * (e.wheelspin ? 2.2 : 1);
    p.roll = damp(p.roll, clamp(p.steer * p.v * .0011 + o.c * p.v * p.v * .0022, -.045, .045), 6, dt); p.pitch = damp(p.pitch, clamp(-(p.acc || 0) * .0022, -.028, .034), 7, dt); p.invuln -= dt; p.shake = Math.max(0, p.shake - dt * 2.2);
    p.skid = clamp((Math.abs(p.slip) - .10) * 3 + (e.wheelspin ? .9 : 0) + (p.brake > .9 && p.v > 15 ? .25 : 0), 0, 1) * (p.v > 2 || e.wheelspin ? 1 : 0);
    let rub = 0; for (const s of [-1, 1]) { const lim = EDGE[s < 0 ? 0 : 1]; if (s * p.x > s * lim) { rub = s; p.x = lim; const hit = Math.abs(p.vx); if (hit > .4) { this.emit('scrape', { side: s, a: clamp(hit / 9, .15, 1) }); p.v *= 1 - clamp(hit * .018, .002, .12); p.shake = Math.max(p.shake, clamp(hit / 8, .15, .8)); if (hit > 6) { this.mult = 1; } } p.yaw = -s * Math.abs(p.yaw) * .35 - s * .006; p.vx = 0; } }
    if (rub) p.rubT = .12; else p.rubT = Math.max(0, (p.rubT || 0) - dt); p.rub = p.rubT > 0 && p.v > 12 ? (p.rub || 0) + dt : 0; // leaning on the rail grinds speed and the multiplier away
    if (p.rub > .35) { p.v -= (4 + p.v * .22) * dt; this.mult = Math.max(1, this.mult - dt * 2); if ((p.rubE = (p.rubE || 0) - dt) <= 0) { p.rubE = .13; this.emit('scrape', { side: Math.sign(p.x), a: .3 }); } }
    if (live) { this.dist = p.S - this.start; this.top = Math.max(this.top, p.v); this.score += p.v * dt * .1 * this.mult; this.multT -= dt; if (this.multT < 0 && this.mult > 1) { this.mult = Math.max(1, this.mult - dt * 1.5); } p.heat = Math.min(1, p.heat + dt * (p.v > 55 ? .020 : .004) + (Math.abs(p.slip) > .2 && p.v > 18 ? dt * .16 : 0)); if (Math.abs(p.slip) > .2 && p.v > 18) this.score += dt * 60 * this.mult; }
    this.moveTraffic(dt, live); if (this.rival) this.moveRival(dt, live); this.movePeers(dt, live);
    if (live && !this.rival && !this.peers.length && !this.race && p.S > this.nextRival) this.startRace(false);
    const r = this.race; if (r?.mp && live) { r.t += dt; if (r.state === 'race' && p.S >= r.end) { r.state = 'done'; r.fin = r.t; r.t = 0; this.emit('finish'); } else if (r.state === 'done' && r.t > 14) this.race = null; }
    if (live) this.save();
  }
  movePeers(dt, live) { // other people: ghosts by default, solid only when both drivers have switched contact on
    const p = this.p; if (!live || !this.contact) return; for (const q of this.peers) { if (!q.contact) continue; const gap = q.S - p.S, dx = q.x - p.x; if (Math.abs(gap) > 4.5 || Math.abs(dx) > 1.98) continue;
      if (Math.abs(dx) > 1.25 || Math.abs(gap) < 2.4) { const s = Math.sign(-dx) || 1; p.x += s * dt * 5; p.yaw += s * dt * .25; } else if (gap > 0 && p.v > q.v) p.v = Math.max(q.v * .96, p.v - (p.v - q.v) * Math.min(1, dt * 14)); else if (gap < 0 && q.v > p.v) p.v += (q.v - p.v) * Math.min(1, dt * 6);
      if (p.invuln <= 0) { p.invuln = .35; const a = clamp(Math.abs(p.v - q.v) / 24, .25, .8); p.shake = Math.max(p.shake, a); this.emit('crash', { a: a * .6, x: (p.x + q.x) / 2, S: p.S + gap * .5 }); } }
  }
  moveTraffic(dt, live) {
    if (this.shared !== null) this.syncTraffic(this.shared);
    const p = this.p; for (const c of this.traffic) {
      let lead = 1e9, lv = 0; for (const q of this.traffic) if (q !== c && Math.abs(q.x - c.x) < 2 && q.S > c.S && q.S - c.S < lead) { lead = q.S - c.S; lv = q.v; } if (Math.abs(p.x - c.x) < 1.9 && p.S > c.S && p.S - c.S < lead) { lead = p.S - c.S; lv = p.v; }
      const tv = lead < 34 ? Math.min(c.v0, lv - (lead < 14 ? 5 : 0)) : c.v0; c.br = tv < c.v - 2 ? .9 : Math.max(0, c.br - dt * 2); c.v = Math.max(0, damp(c.v, tv, 1.4, dt)); if (c.spin) { c.yaw += c.spin * dt; c.spin *= 1 - 1.6 * dt; c.v *= 1 - .7 * dt; if (Math.abs(c.spin) < .05) { c.spin = 0; } } else c.yaw = damp(c.yaw, clamp((c.tx - c.x) * .06, -.09, .09), 3, dt);
      c.chg -= dt; if (c.chg < 0 && c.kind !== 'truck' && !c.id) { c.chg = 5 + this.R() * 12; const l = clamp(c.lane + (this.R() < .5 ? -1 : 1), 0, 4); if (!this.traffic.some(q => q !== c && Math.abs(q.x - LANES[l]) < 2 && Math.abs(q.S - c.S) < 16) && !(Math.abs(p.x - LANES[l]) < 2.4 && Math.abs(p.S - c.S) < 60)) { c.lane = l; c.tx = laneX(l, this.R()); } }
      c.x += clamp(c.tx - c.x, -1, 1) * 1.1 * dt; c.S += c.v * dt; const HL = c.kind === 'truck' ? 5.3 : 2.35, HW = c.kind === 'truck' ? 1.25 : .93, dS = c.S - p.S, dx = c.x - p.x, zc = c.kind === 'truck' ? -.4 : 0;
      if (live && p.invuln <= 0 && Math.abs(dS + zc) < HL + 2.25 && Math.abs(dx) < HW + .97) { const rel = p.v - c.v, side = Math.abs(dx) > HW + .97 - .42 && Math.abs(dS) < HL + 1.6; if (side) { p.x -= Math.sign(dx) * .16; p.yaw = -Math.sign(dx) * .05; p.v *= .97; c.x += Math.sign(dx) * .2; p.shake = .5; this.emit('crash', { a: .4, x: p.x + Math.sign(dx) * .95, S: p.S + dS * .4 }); p.invuln = .25; this.mult = Math.max(1, this.mult - 1); }
        else { const a = clamp(Math.abs(rel) / 34, .25, 1.2); if (rel > 0) { p.v = Math.max(c.v * .72, p.v - rel * .85); c.v += rel * .5; } else c.v *= .5; c.spin = (dx > 0 ? 1 : -1) * (1.2 + 3 * a) * (c.kind === 'truck' ? .12 : 1); p.shake = 1.4 * a; p.yaw += (dx > 0 ? -1 : 1) * .10 * a; this.mult = 1; this.crashes++; if (c.id) this.emit('knock', { id: c.id, side: Math.sign(c.spin), a }); this.emit('crash', { a, hard: a > .3, x: lerp(p.x, c.x, .5), S: p.S + Math.sign(dS) * 2.2 }); p.invuln = 1.4; } }
      if (!c.seen && dS < -HL - 1 && dS > -40) { c.seen = true; const gap = Math.abs(dx) - HW - .97; if (live && gap < 1.35 && p.v - c.v > 11) { const pts = Math.round((160 + 260 * clamp(1.35 - gap, 0, 1.35)) * (p.v > 75 ? 1.6 : 1)); this.score += pts * this.mult; p.heat = Math.min(1, p.heat + .13 + .10 * clamp(1 - gap, 0, 1)); this.addMult(.5); this.emit('near', { pts: Math.round(pts * this.mult), side: Math.sign(dx), gap }); } }
      if (!c.id && (c.S < p.S - 130 || c.S > p.S + 1150)) { c.S = p.S + (c.S < p.S ? 620 + this.R() * 420 : 300 + this.R() * 500); if (this.traffic.some(q => q !== c && Math.abs(q.S - c.S) < 18)) c.S += 40; const l = Math.floor(this.R() * 5); c.lane = l; c.x = c.tx = laneX(l, this.R()); c.v0 = 34 - l * 2.4 + this.R() * 4; c.v = c.v0; c.seen = false; c.spin = 0; c.yaw = 0; c.c = this.tint(); c.br = 0; if (c.kind === 'truck' && l < 2) c.kind = 'suv'; }
    }
    for (const c of this.onc) { c.S -= c.v * dt; if (c.S < p.S - 120) { c.S = p.S + 900 + this.R() * 350; c.x = LANES[Math.floor(this.R() * 5)] - 22; c.c = this.tint(); } }
  }
  moveRival(dt, live) {
    const r = this.rival, p = this.p, st = this.race.state, gap = r.S - p.S, o = this.path.at(r.S, this._ro ||= {});
    if (st === 'grid') { r.thr = live ? 1 : (Math.sin(this.time * 3.1) > .1 ? 1 : 0); r.eng.twoStep = true; r.eng.update(dt, 0, r.thr, 'free'); return; }
    let vt = st === 'hunt' ? 56 : (74 + 24 * (r.skill - .9) / .14 + 6) * r.skill; if (st === 'race') vt += clamp(-gap * .20, -17, 26); if (st === 'done') vt = 95; const a = clamp((vt - r.v) * 1.2, -11, Math.min(11.4 * r.skill, 420 * r.skill / Math.max(r.v, 6))); r.v = Math.max(0, r.v + a * dt); r.thr = a > .3 ? 1 : a > -1 ? .45 : 0; r.eng.update(dt, r.v, r.thr, 'drive'); r.boost = Math.max(0, r.boost - dt); if (st === 'race' && gap < -4 && r.boost <= 0 && this.R() < dt * .35) r.boost = 1.6;
    r.pick = (r.pick || 0) - dt; if (r.pick <= 0) { r.pick = .28; let best = r.tx, bs = -1e9; for (const x of LANES) { let clear = 190; for (const c of this.traffic) { const d = c.S - r.S; if (Math.abs(c.x - x) < 2.3 && d > -7 && d < clear) clear = d; } if (Math.abs(p.x - x) < 2.2 && Math.abs(gap) < 9) clear = Math.min(clear, 12); const sc = clear - Math.abs(x - r.x) * 7; if (sc > bs) { bs = sc; best = x; } } r.tx = best; }
    const lat = clamp((r.tx - r.x) * 2.4, -9.5, 9.5) * Math.min(1, r.v / 20); r.vx = damp(r.vx || 0, lat, 6, dt); r.x = clamp(r.x + r.vx * dt, -9.4, 9.4); r.yaw = Math.atan2(r.vx, Math.max(r.v, 8)); r.steer = r.yaw * .6; r.S += r.v * dt; r.spin += r.v * dt;
    for (const c of this.traffic) if (Math.abs(c.S - r.S) < 4.6 && Math.abs(c.x - r.x) < 1.9 && c.S > r.S) { r.v = Math.min(r.v, c.v + 2); r.S = c.S - 4.6; }
    if (live && Math.abs(gap) < 4.4 && Math.abs(r.x - p.x) < 1.95) { const s = Math.sign(p.x - r.x) || 1; p.x += s * dt * 3; r.x -= s * dt * 3; if (p.invuln <= 0) { p.invuln = .3; p.shake = Math.max(p.shake, .35); this.emit('crash', { a: .25, x: (p.x + r.x) / 2, S: p.S }); } }
    if (!live) return;
    if (st === 'hunt') { if (gap < 26) { this.go(); this.emit('msg', { a: `Race ${r.name}`, b: `First past ${(this.race.len / 1000).toFixed(1)} km` }); this.emit('go'); } else if (gap > 700) r.S = p.S + 500; }
    else if (st === 'race') { if (p.S >= this.race.end || r.S >= this.race.end) { const win = p.S >= r.S; this.race.state = 'done'; this.race.t = 0; if (win) { this.wins++; const pts = 2500 * this.wins; this.score += pts * this.mult; this.addMult(1); p.heat = 1; this.emit('msg', { a: `You beat ${r.name}`, b: `+${Math.round(pts * this.mult).toLocaleString('en')} · heat full` }); this.emit('win'); } else { this.emit('msg', { a: `${r.name} got away`, b: 'Another one is waiting down the road' }); } this.nextRival = p.S + 1900; } }
    else if (st === 'done') { this.race.t += dt; if (this.race.t > 9 || gap > 600 || gap < -200) { this.rival = null; this.race = null; } }
  }
  save() { const b = this.best; b.dist = Math.max(b.dist, this.dist); b.speed = Math.max(b.speed, this.top); b.wins = Math.max(b.wins, this.wins); b.score = Math.max(b.score, this.score); if ((this._sv = (this._sv || 0) + 1) % 300 === 0) try { localStorage.setItem('sn-best', JSON.stringify(b)); } catch {} }
}
