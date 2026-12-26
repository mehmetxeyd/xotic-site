// Wolf country. At first the whole valley is quiet. Then the pack takes it in four rounds, each time leaving
// a smaller circle, so nobody can lie in one spot all match. The circles follow from the seed, the length and
// the match clock alone: every player works out the same ones and nothing about them is sent.
import { G, clamp, lerp, rng, V3 } from './core.js';
import { T } from './terrain.js'; import * as Forest from './forest.js'; import { BOUND } from './actor.js'; import * as Audio from './audio.js';

export const MINUTES = [10, 12, 15];
// as parts of the match: when the next circle is shown, when the wolves set off, when they arrive.
// r: how wide the circle is, off: how far it may lie from the middle of the last one, stay: how many seconds someone lasts outside.
// Whoever sets off when a circle is shown can reach it on foot, from anywhere and through deep snow
const ROUNDS = [{ show: .07, go: .16, there: .31, r: 240, off: 110, stay: 26 }, { show: .35, go: .43, there: .54, r: 135, off: 70, stay: 22 }, { show: .58, go: .65, there: .74, r: 70, off: 45, stay: 18 }, { show: .77, go: .83, there: .90, r: 30, off: 40, stay: 14 }];
const REST = 14; // seconds back inside until the wolves have lost you
const p0 = V3();

export class Zone {
  constructor(seed, minutes) {
    this.len = minutes * 60; const r = rng(seed ^ 0x2f0b); let c = { x: 0, z: 0, r: BOUND, stay: ROUNDS[0].stay }; this.rings = [c];
    for (const R of ROUNDS) { // the next circle always lies inside the last one, on ground people can use
      const room = Math.min(c.r - R.r, R.off); let best = null; for (let i = 0; i < 24; i++) { const a = r() * 6.2832, d = Math.sqrt(r()) * room, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, s = r() * .5 - Math.max(0, T.slope(x, z) - .35) * 3 + (R.r < 100 ? Math.min(14, near(x, z, R.r)) * .04 : 0); if (!best || s > best.s) best = { x, z, s }; }
      c = { x: best.x, z: best.z, r: R.r, stay: R.stay, show: R.show * this.len, go: R.go * this.len, there: R.there * this.len }; this.rings.push(c);
    }
    this.sang = -99; this.at(0);
  }
  // where things stand t seconds after the match began: the quiet circle now, the next one once it is known
  at(t) {
    const L = this.rings; let i = 1; while (i < L.length && t >= L[i].there) i++; const a = L[i - 1], b = L[i], k = b ? clamp((t - b.go) / (b.there - b.go)) : 0;
    this.t = t; this.x = b ? lerp(a.x, b.x, k) : a.x; this.z = b ? lerp(a.z, b.z, k) : a.z; this.r = b ? lerp(a.r, b.r, k) : a.r; this.stay = k > 0 ? b.stay : a.stay; this.round = i; this.next = b && t >= b.show ? b : null; this.moving = k > 0; this.until = b ? (k > 0 ? b.there : b.go) - t : 0; return this;
  }
  past(p) { return Math.hypot(p.x - this.x, p.z - this.z) - this.r; } // metres into wolf country, negative while safe
  // somewhere that stays quiet: for the PC snipers
  safe(x, z, m = 0) { const n = this.next || this; return Math.hypot(x - n.x, z - n.z) < n.r - m; }
  spot(r) { const n = this.next || this; let o = n; for (let i = 0; i < 12; i++) { const a = r() * 6.2832, d = Math.sqrt(r()) * n.r * .8, x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d; if (T.slope(x, z) < .6 && !Forest.insideCabin(x, z)) { o = { x, z }; break; } } return { x: o.x, z: o.z }; }

  // One step for everyone on this machine. Returns those who have just passed out.
  update(dt, me, mine) {
    const gone = []; for (const a of G.actors) {
      if (!a.alive) continue; const out = this.past(a.p) > 0; a.outT = out ? (a.outT || 0) + dt : 0;
      if (mine(a)) { a.wolf = clamp((a.wolf || 0) + (out ? dt / this.stay : -dt / REST)); if (a.wolf >= 1) gone.push(a); }
      if (a !== me && a.outT > 5 && this.t - this.sang > 16) { this.sang = this.t; Audio.howl(this.ring(a.p, 30, 3)); } // others in the red can be heard, or rather what follows them
    }
    if (me?.alive) this.chase(dt, me); return gone;
  }
  ring(p, d, n) { const a0 = Math.atan2(p.z - this.z, p.x - this.x); return Array.from({ length: n }, (_, i) => { const a = a0 + (i - (n - 1) / 2) * .7, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; return V3(x, T.h(x, z) + .6, z); }); }
  // what you hear: a howl behind you, then paws and growls that come closer from more and more sides
  chase(dt, me) {
    const w = me.wolf || 0; if (me.outT > 0) { if (!this.in) { this.in = true; this.g = 2.6; this.sang = this.t; Audio.howl(this.ring(me.p, 55, 4)); } this.g -= dt; if (this.g < 0) { this.g = lerp(3.4, .75, w) * (.7 + Math.random() * .6); const a = Math.atan2(me.p.z - this.z, me.p.x - this.x) + (Math.random() - .5) * lerp(1.4, 6.2, w), d = lerp(24, 3.5, w); p0.set(me.p.x + Math.cos(a) * d, me.p.y + .5, me.p.z + Math.sin(a) * d); Audio.growl(p0, w > .55 && Math.random() < .4); if (Math.random() < .7) Audio.paws(p0, 4 + 5 * w); } } else this.in = false;
  }
}
function near(x, z, R) { let n = 0; for (const t of Forest.W.trees) if (t.type !== 'shrub' && Math.hypot(t.x - x, t.z - z) < R) n++; return n; }
