// The film view: the flight cut together like an edit. Every few seconds another camera takes over, and never the kind that was just on.
// Some ride on the aircraft, some fly along, some stand still and let it pass.
import { THREE, U, V3, clamp, lerp, damp, smooth, vnoise, DEG } from './core.js';
import { CAT } from './ship.js';

const Y = V3(0, 1, 0), M = new THREE.Matrix4(), R0 = Math.random, pick = (a, b) => a + R0() * (b - a), side = () => (R0() < .5 ? -1 : 1);
// on(c): how much this shot wants to be next, 0 when it makes no sense now. go(c, s): set it up. at(c, s): where the camera is, what it looks at, how long the lens is
// c.F, c.R, c.Q: the aircraft's nose, right wing and whole orientation; c.f, c.r: the same two laid flat. c.m: model measurements
const body = (c, x, y, z) => V3(x, y, z).applyQuaternion(c.Q).add(c.p), flat = (c, r, u, f) => V3().copy(c.p).addScaledVector(c.r, r).addScaledVector(Y, u).addScaledVector(c.f, f);
const SHOTS = {
  // a wingman's window: the aircraft from the side, dark against the bright part of the sky
  wing: { t: [2.4, 4.2], on: c => c.cat ? 0 : 1.3, go: (c, s) => { s.s = c.glow || side(); s.a = pick(-9, -3); s.b = s.a + pick(7, 13) * side(); s.h = pick(-2.5, 3.5); s.d = pick(23, 31); }, at: (c, s, k) => ({ p: flat(c, -s.s * s.d * lerp(1.05, .96, k), s.h, lerp(s.a, s.b, k)), to: flat(c, 0, .4, lerp(s.a, s.b, k) * .22), fov: 38, hand: 1 }) },
  // from the back of a tanker: ahead and above, looking down over the nose
  tanker: { t: [2.2, 3.8], on: c => c.cat ? 0 : 1, go: (c, s) => { s.s = side() * pick(2, 9); s.h = pick(7, 13); s.d = pick(22, 29); }, at: (c, s, k) => ({ p: flat(c, s.s * lerp(1.2, .5, k), s.h, s.d * lerp(1.12, .9, k)), to: flat(c, 0, 0, 1), fov: 36, hand: .8 }) },
  // straight down, the world sliding by underneath
  top: { t: [2, 3.4], on: c => c.cat ? 0 : .9, go: (c, s) => { s.a = side() * pick(.15, .5); s.h = pick(38, 62); }, at: (c, s, k) => ({ p: flat(c, 0, s.h * lerp(1, .82, k), -3), to: flat(c, 0, 0, -1.5), up: V3().copy(c.f).applyAxisAngle(Y, s.a * (k - .5) * 2 + s.a), fov: 38 }) },
  // a very long lens far behind: the burner fills the picture and everything ahead stacks up
  tail: { t: [1.8, 3.2], on: c => c.cat ? 0 : c.ab > .3 ? 1.5 : .4, go: (c, s) => { s.s = pick(-9, 9); s.h = pick(1, 11); s.d = pick(100, 135); }, at: (c, s, k) => ({ p: V3().copy(c.p).addScaledVector(c.F, -s.d).addScaledVector(c.R, s.s).addScaledVector(Y, s.h), to: body(c, 0, .2, 2), fov: lerp(12.5, 9.5, k), hand: .25 }) },
  // right beside the flame
  nozzle: { t: [1.2, 2.2], on: c => c.ab > .45 ? 1.4 : 0, go: (c, s) => { s.s = side(); s.y = pick(.5, 1.5); }, at: (c, s, k) => ({ p: body(c, s.s * 5.2, s.y, c.m.exit + lerp(6.4, 3.6, k)), to: body(c, 0, 0, c.m.exit + lerp(3.6, .6, k)), up: c.U, fov: 54 }) },
  // fixed outside the wingtip, looking back at the pilot
  tip: { t: [1.8, 3], on: () => 1, go: (c, s) => { s.s = side(); }, at: (c, s, k) => ({ p: body(c, s.s * (c.m.tips[0] + 1.1), c.m.tips[1] + .85, c.m.tips[2] + lerp(1.8, .9, k)), to: body(c, 0, .7, c.m.eye[2] + 1.6), up: c.U, fov: 58 }) },
  // over the tail, along the spine
  fin: { t: [1.8, 3.2], on: () => .9, go: (c, s) => { s.x = pick(-.8, .8); }, at: (c, s, k) => ({ p: body(c, s.x, 4.0, c.m.exit + lerp(3.4, 2.5, k)), to: body(c, 0, .6, -11), up: c.U, fov: 64 }) },
  // under the belly, the ground racing past
  belly: { t: [1.5, 2.6], on: c => c.cat ? 0 : c.agl < 900 ? 1.1 : .4, go: (c, s) => { s.s = side(); }, at: (c, s, k) => ({ p: body(c, s.s * 2.6, -2.7, c.m.exit - lerp(1.2, 2.4, k)), to: body(c, 0, -.5, c.m.eye[2] - 5), up: c.U, fov: 68 }) },
  // on the nose, looking back at the visor
  visor: { t: [1.8, 3], on: () => 1, go: (c, s) => { s.s = side(); }, at: (c, s, k) => ({ p: body(c, s.s * lerp(2.3, 1.7, k), 1.75, c.m.eye[2] - lerp(4.6, 4.0, k)), to: body(c, 0, c.m.eye[1] - .1, c.m.eye[2] + .6), up: c.U, fov: 44 }) },
  // just above the canopy, looking straight down on the pilot
  canopy: { t: [1.4, 2.4], on: c => c.cat ? 0 : .7, go: (c, s) => { s.s = side(); }, at: (c, s, k) => ({ p: body(c, s.s * .5, 9.5, c.m.eye[2] - lerp(.5, 2.5, k)), to: body(c, 0, 0, c.m.eye[2] + lerp(.6, 2, k)), up: V3().copy(c.F).applyAxisAngle(c.U, s.s * .35), fov: 46 }) },
  // from below, a dark shape against the sky
  under: { t: [1.8, 3], on: c => c.cat || c.agl < 40 ? 0 : .8, go: (c, s) => { s.s = side() * pick(5, 11); s.f = pick(4, 12); s.h = Math.min(pick(15, 22), c.agl - 6); }, at: (c, s, k) => ({ p: flat(c, s.s, -s.h, lerp(s.f, -s.f * .5, k)), to: flat(c, 0, 0, 0), fov: 48, hand: .6 }) },
  // a boat's height over the water, alongside
  skim: { t: [2, 3.6], on: c => !c.cat && c.sea && c.agl < 70 ? 2.6 : 0, go: (c, s) => { s.s = c.glow ? -c.glow : side(); s.f = pick(7, 15); }, at: (c, s, k) => ({ p: flat(c, s.s * lerp(19, 14, k), 1.6 - c.p.y, lerp(s.f, -4, k)), to: flat(c, 0, 0, -1), fov: 52, hand: 1.2 }) },
  // a slow swing around the front
  arc: { t: [2.6, 4], on: c => c.cat ? 0 : .9, go: (c, s) => { s.a = pick(.3, 1) * side(); s.b = s.a + side() * pick(1.1, 1.7); s.h = pick(-3, 5); }, at: (c, s, k) => { const a = lerp(s.a, s.b, k * k * (3 - 2 * k)); return { p: flat(c, Math.sin(a) * 23, s.h, Math.cos(a) * 23), to: flat(c, 0, .2, 0), fov: 42 }; } },
  // alongside, and then it lights the burner and is gone
  leave: { t: [3, 4], on: c => !c.cat && c.V > 160 ? c.ab > .3 ? 1.3 : .5 : 0, go: (c, s) => { s.s = c.glow || side(); s.p = flat(c, -s.s * 19, 1.5, 4); s.v = V3().copy(c.v); s.w = 0; }, at: (c, s, k, dt) => { s.w = Math.min(s.w + dt * 34, 95); s.v.copy(c.v).addScaledVector(c.F, -s.w); s.p.addScaledVector(s.v, dt); const d = s.p.distanceTo(c.p); return { p: s.p, to: flat(c, 0, .3, 0), v: s.v, fov: clamp(2 * Math.atan(12.5 / d) / DEG, 15, 40), hand: 1.2 }; } },
  // someone on a hill or a boat with a long lens
  spot: { t: [2.6, 4.6], on: c => c.V > 70 && !c.cat ? 1.5 : 0, go: (c, s) => { s.p = V3().copy(c.p).addScaledVector(c.v, 1.25).addScaledVector(c.r, side() * pick(16, 44)).addScaledVector(Y, pick(-9, 7)); s.still = 1; }, at: (c, s) => ({ p: s.p, to: c.p, v: null, fov: clamp(2 * Math.atan(17 / Math.max(c.p.distanceTo(s.p), 1)) / DEG, 11, 66), hand: 1.4 }), end: (c, s) => V3().subVectors(c.p, s.p).dot(c.F) > 210 },
  // it comes straight at you and goes over your head
  head: { t: [2, 3.4], on: c => c.V > 90 && !c.cat && Math.abs(c.e.bank) < .9 ? 1 : 0, go: (c, s) => { s.p = V3().copy(c.p).addScaledVector(c.v, 1.7).addScaledVector(c.r, side() * pick(3, 7)).addScaledVector(Y, -pick(5, 9)); s.still = 1; }, at: (c, s) => ({ p: s.p, to: c.p, v: null, fov: clamp(2 * Math.atan(13 / Math.max(c.p.distanceTo(s.p), 1)) / DEG, 7, 74), hand: .9 }), end: (c, s) => V3().subVectors(c.p, s.p).dot(c.F) > 90 },
  // on the ship
  deck: { t: [2.6, 4], on: c => c.cat ? 1.3 : 0, go: (c, s) => { s.s = side(); }, at: (c, s, k) => ({ p: body(c, s.s * lerp(9, 7.5, k), -1.2, -lerp(9, 6.5, k)), to: body(c, 0, -.1, -.5), fov: 50, hand: .7 }) },
  bow: { t: [2.4, 4], on: c => c.cat ? 1.2 : 0, go: (c, s) => { s.x = side() * pick(3, 7); }, at: (c, s, k) => ({ p: c.ship(CAT.x + s.x, 1.5, CAT.z1 + 12), to: c.p, fov: lerp(17, 13, k), hand: .5 }) },
  tower: { t: [2.6, 4], on: c => c.cat ? .9 : 0, go: () => {}, at: (c, s, k) => ({ p: c.ship(25, lerp(19, 17, k), CAT.z0 + 22), to: body(c, 0, 0, -4), fov: 40, hand: .4 }) },
};
export const KINDS = Object.keys(SHOTS);
const near = { wing: 'leave', leave: 'wing', tail: 'nozzle', visor: 'canopy', canopy: 'visor', spot: 'head', head: 'spot' }; // these look alike, so they do not follow each other either

export class Film {
  constructor() { this.last = {}; this.n = 0; this.log = []; this.still = false; this.q = new THREE.Quaternion(); this.c = {}; }
  reset() { this.s = null; }
  cut() { this.want = true; } // something happened: the burner lit, the deck fell away, the shock went by
  sight(G, p) { const L = G.R.land, a = G.fl.p, w = Math.max(L.at(p.x, p.z), 0) + 1.4; if (p.y < w) p.y = w; const d = p.distanceTo(a); if (d < 12) return true; for (let i = 1; i < 7; i++) { const k = i / 7; if (lerp(p.y, a.y, k) < L.at(lerp(p.x, a.x, k), lerp(p.z, a.z, k)) + .5) return false; } return true; }
  choose(c, G, dt) {
    const was = this.s?.n; this.n++; const L = KINDS.map(n => { let w = n === was || (was && (near[was] === n || near[n] === was)) ? 0 : SHOTS[n].on(c); const ago = this.n - (this.last[n] ?? -99); if (ago < 7) w *= .02 + .10 * ago; return [n, w]; }).filter(x => x[1] > 0);
    for (let tries = 0; tries < 9 && L.length; tries++) { let r = R0() * L.reduce((a, x) => a + x[1], 0), i = 0; while (i < L.length - 1 && (r -= L[i][1]) > 0) i++; const n = L[i][0], S = SHOTS[n], s = { n, t: 0, len: pick(...S.t) * (c.busy > .5 ? .8 : 1), seed: R0() * 99 }; S.go(c, s); const o = S.at(c, s, 0, 0); if (this.sight(G, o.p)) { this.s = s; this.last[n] = this.n; this.log.push(n); if (this.log.length > 60) this.log.shift(); this.want = false; return; } L.splice(i, 1); }
    this.s ||= { n: 'fin', t: 0, len: 2, seed: 1 }; if (was === this.s.n) this.s.len = this.s.t + .5;
  }
  step(G, dt0, dt, sh, pt) {
    const c = this.c, f = G.fl, e = G.e, S = G.ship; c.p = f.p; c.v = f.v; c.V = G.speed; c.Q = f.q; c.e = e; c.ab = f.ab; c.agl = G.agl; c.sea = G.overSea; c.cat = !!G.cat; c.m = G.j.meta; c.F = (c.F || V3()).set(0, 0, -1).applyQuaternion(f.q); c.R = (c.R || V3()).set(1, 0, 0).applyQuaternion(f.q); c.U = (c.U || V3()).set(0, 1, 0).applyQuaternion(f.q); c.f = (c.f || V3()).copy(c.V > 30 ? f.v : c.F).setY(0); if (c.f.lengthSq() < 1e-3) c.f.set(Math.sin(e.head), 0, -Math.cos(e.head)); c.f.normalize(); c.r = (c.r || V3()).set(-c.f.z, 0, c.f.x); c.busy = Math.max(smooth(4, 7, f.nz), f.ab * .6, smooth(80, 15, c.agl)); c.ship = (x, y, z) => S.world(x, y, z, V3(), G.sox, G.soz);
    const el = G.tod.el, g = U.uSunD.value.x * c.r.x + U.uSunD.value.z * c.r.z; c.glow = el < 16 && el > -9 && Math.abs(g) > .25 ? Math.sign(g) : 0; // which side the low sun is on
    if (f.ab > .15 && !(this.ab > .15) && this.s && this.s.t > .9) this.cut(); this.ab = f.ab; let s = this.s, D = s && SHOTS[s.n];
    if (!s || s.t > s.len || (this.want && s.t > .5) || D.end?.(c, s) || c.cat !== this.cat || (s.t > .8 && (s.bad > 2 || !D.on(c)))) { const had = s; this.cat = c.cat; this.choose(c, G, dt); s = this.s; D = SHOTS[s.n]; if (s !== had) { G.R.first = true; } }
    s.t += dt0; const k = clamp(s.t / s.len), o = D.at(c, s, k, dt), P = o.p; if ((this.chk = (this.chk | 0) + 1) % 8 === 0 && !this.sight(G, P)) s.bad = (s.bad || 0) + 1; const w = Math.max(P.y < 1600 ? G.R.land.at(P.x, P.z) : -99, 0) + 1.3; if (P.y < w) P.y = w;
    G.cp.copy(P); this.q.setFromRotationMatrix(M.lookAt(P, o.to, o.up || Y)); const T = G.time, h = (o.hand || 0) * (o.fov / 40) * .010 * (G.calm ? .3 : 1), d = s.seed; E.set((vnoise(T * 1.5 + d, 5) - .5) * h + sh.x * (o.up ? .5 : .12), (vnoise(T * 1.2 + d, 6) - .5) * h + sh.y * (o.up ? .5 : .12), (vnoise(T * .9 + d, 7) - .5) * h * .7); G.cq.copy(this.q).multiply(EQ.setFromEuler(E));
    // each cut lands with a short, small push of the lens
    G.fov = o.fov * pt * (1 + .07 * Math.exp(-s.t * 9)); G.vCam = o.v === null ? ZERO : o.v || f.v; this.still = !!s.still;
  }
}
const E = new THREE.Euler(), EQ = new THREE.Quaternion(), ZERO = V3();
