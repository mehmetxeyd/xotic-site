// The endless road: a curving, climbing centre line generated ahead of the car, plus the districts along it.
import * as T from './vendor/three.module.min.js';

export const DS = 2, N = 1024, WRAP = 4800; // sample spacing, samples on the GPU, pattern period
const RING = 8192;
export const rng = seed => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// lamp colour * strength, wetness, fog, city lights, sky mood
export const ZONES = {
  city:   { name: 'Harbour Freeway', lamp: [1.0, .60, .27], li: 1.0, wet: .72, fog: .55, city: 1,  bridge: 0, hill: 0, neon: 0, palm: .2, sky: 'ember' },
  palms:  { name: 'Palm Boulevard',  lamp: [1.0, .90, .78], li: 1.05, wet: .45, fog: .30, city: .45, bridge: 0, hill: 0, neon: .55, palm: 1, sky: 'midnight' },
  bridge: { name: 'Ocean Bridge',    lamp: [.62, .85, 1.0], li: .55, wet: .62, fog: .35, city: 0,  bridge: 1, hill: 0, neon: .3, palm: 0, sky: 'moonlit' },
  neon:   { name: 'Neon District',   lamp: [.88, .72, 1.0], li: .75, wet: 1.0, fog: .85, city: .7, bridge: 0, hill: 0, neon: 1, palm: 0, sky: 'violet', rain: 1 },
  pass:   { name: 'North Pass',      lamp: [.75, .85, 1.0], li: .0,  wet: .55, fog: .40, city: 0,  bridge: 0, hill: 1, neon: 0, palm: 0, sky: 'aurora' },
  tunnel: { name: 'Redline Tunnel',  lamp: [1.0, .60, .26], li: 1.55, wet: 0, fog: .30, city: 0,  bridge: 0, hill: 0, neon: 0, palm: 0, sky: 'under', tunnel: 1 },
  aqua:   { name: 'Aqua Tunnel',     lamp: [.35, .85, 1.0], li: .55, wet: 0, fog: .35, city: 0,  bridge: 0, hill: 0, neon: 0, palm: 0, sky: 'undersea', tunnel: 1, caustic: 1 },
};

export class Path {
  constructor(seed = 7) {
    this.seed = seed;
    this.X = new Float64Array(RING); this.Y = new Float64Array(RING); this.Z = new Float64Array(RING); this.H = new Float64Array(RING); this.C = new Float32Array(RING); this.G = new Float32Array(RING);
    this.data = new Float32Array(N * 2 * 4); this.tex = new T.DataTexture(this.data, N, 2, T.RGBAFormat, T.FloatType); this.tex.minFilter = this.tex.magFilter = T.NearestFilter;
    this.zd = new Uint16Array(512 * 4 * 4); this.zf = new Float32Array(512 * 4 * 4); this.ztex = new T.DataTexture(this.zd, 512, 4, T.RGBAFormat, T.HalfFloatType); this.ztex.minFilter = this.ztex.magFilter = T.LinearFilter; this.zk = null;
    this.restart(); this.grow(1400);
  }
  restart() { // two separate random streams, so districts and curves never depend on how far ahead anyone looked
    this.R = rng(this.seed); this.Rz = rng(this.seed + 101); this.k = -400; this.st = { x: 0, y: 0, z: 800, h: 0, c: 0, ct: 0, g: 0, gt: 0, next: 420, nextG: 500 }; this.zones = []; this.bag = []; this.zoneEnd = -400; this.zk = null;
  }
  seek(S) { const k = Math.floor(S / DS); if (k < this.k - RING + 200 || S < this.zones[0].s0 + 200) this.restart(); this.grow(k + N + 100); }
  zoneAt(s) { this.growZones(s + 100); for (let i = this.zones.length - 1; i >= 0; i--) if (this.zones[i].s0 <= s) return this.zones[i]; return this.zones[0]; }
  wetAt(s) { // [film of water, wet tyre tracks]. Outside a tunnel the district decides. Rain blows a little way into the mouth, tyres drag it further in, and from there on the road is dry to the far end
    let i = this.zones.indexOf(this.zoneAt(s)); const Z = this.zones, z = Z[i], sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
    if (!z.tunnel) { const b = Z[i + 1], c = Z[i - 1], w = b && !b.tunnel && z.s1 - s < 60 ? .5 - .5 * (z.s1 - s) / 60 : 0, v = c && !c.tunnel && s - z.s0 < 60 ? .5 - .5 * (s - z.s0) / 60 : 0; return [z.wet * (1 - w - v) + (w && b.wet * w) + (v && c.wet * v), 0]; }
    while (i > 0 && Z[i - 1].tunnel) i--; const t = s - Z[i].s0, w = Math.max(.7, Z[i - 1]?.wet || 0); return [w * (1 - sm(4, 38, t)), 1 - sm(50, 170, t)];
  }
  growZones(s) {
    while (this.zoneEnd < s) {
      if (!this.bag.length) { this.bag = ['palms', 'neon', 'bridge', 'tunnel', 'pass', 'aqua', 'city']; if (this.zones.length > 1) for (let i = 6; i > 0; i--) { const j = Math.floor(this.Rz() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } }
      const t = this.zones.length ? this.bag.shift() : 'city', z = ZONES[t]; if (this.zones.length && this.zones[this.zones.length - 1].type === t) continue;
      const len = !this.zones.length ? 2000 : z.tunnel ? 720 + Math.round(this.Rz() * 12) * 40 : 1280 + Math.round(this.Rz() * 20) * 40;
      this.zones.push({ type: t, s0: this.zoneEnd, s1: this.zoneEnd + len, id: this.zones.length, ...z }); this.zoneEnd += len;
      if (this.zones.length > 40) this.zones.splice(0, 20);
    }
  }
  grow(kMax) {
    const q = this.st, R = this.R;
    while (this.k <= kMax) {
      const s = this.k * DS, i = (this.k + RING) & (RING - 1);
      this.X[i] = q.x; this.Y[i] = q.y; this.Z[i] = q.z; this.H[i] = q.h; this.C[i] = q.c; this.G[i] = q.g;
      if (s > q.next) { const z = this.zoneAt(s), m = z.hill ? 1 / 420 : z.bridge ? 1 / 1500 : z.tunnel ? 1 / 800 : 1 / 640; const u = R(); q.ct = u < .3 ? 0 : (R() < .5 ? -1 : 1) * m * (.45 + .55 * R()); q.next = s + 140 + R() * 380; }
      if (s > q.nextG) { const z = this.zoneAt(s); q.gt = (R() * 2 - 1) * (z.hill ? .055 : .024) - clamp(q.y / 900, -.03, .03); q.nextG = s + 160 + R() * 320; }
      q.c += (q.ct - q.c) * .022; q.g += (q.gt - q.g) * .014;
      q.h += q.c * DS; q.x += Math.sin(q.h) * DS; q.z -= Math.cos(q.h) * DS; q.y += q.g * DS; this.k++;
    }
  }
  at(s, o = {}) { // absolute position on the centre line
    const f = s / DS, k = Math.floor(f), t = f - k, i = (k + RING) & (RING - 1), j = (k + 1 + RING) & (RING - 1), L = (a) => a[i] + (a[j] - a[i]) * t;
    o.x = L(this.X); o.y = L(this.Y); o.z = L(this.Z); o.h = L(this.H); o.c = L(this.C); o.g = L(this.G); o.b = bank(o.c); return o;
  }
  // road space (x, y, metres ahead of S) -> world, relative to the path point at S
  world(S, x, y, s, out) { const a = this.at(S + s, this._a ||= {}), b = this._o; return out.set(a.x - b.x + Math.cos(a.h) * x, a.y - b.y + a.b * x + y, a.z - b.z + Math.sin(a.h) * x); }
  update(S) {
    const k0 = Math.floor(S / DS) - 60; this.grow(k0 + N + 40); this._o = this.at(S, this._o || {}); const o = this._o, d = this.data;
    for (let n = 0; n < N; n++) { const i = (k0 + n + RING) & (RING - 1), p = n * 4, q = p + N * 4; d[p] = this.X[i] - o.x; d[p + 1] = this.Y[i] - o.y; d[p + 2] = this.Z[i] - o.z; d[p + 3] = this.H[i]; d[q] = bank(this.C[i]); d[q + 1] = this.G[i]; }
    this.tex.needsUpdate = true; this.S0 = k0 * DS - S;
    const zk = Math.floor(S / 4) - 40; this.zoneS = zk * 4 - S;
    if (zk !== this.zk) { this.zk = zk; this.growZones(S + 2200); const f = this.zf, h = T.DataUtils.toHalfFloat;
      for (let n = 0; n < 512; n++) { const s = (zk + n) * 4, a = this.zoneAt(s), b = this.zoneAt(s + 60), c = this.zoneAt(s - 60), w = b !== a ? .5 - .5 * (a.s1 - s) / 60 : 0, v = c !== a ? .5 - .5 * (s - a.s0) / 60 : 0, m = g => g(a) * (1 - w - v) + g(b) * w + g(c) * v, p = n * 4, r = (row, i, val) => { this.zd[(row * 512 + n) * 4 + i] = h(val); };
        for (let i = 0; i < 3; i++) r(0, i, m(z => z.lamp[i] * z.li)); r(0, 3, a.tunnel ? 1 : 0);
        const wt = this.wetAt(s); r(1, 0, 1 - (1 - wt[0]) ** 1.9); r(3, 0, wt[1]); r(1, 1, a.caustic ? 1 : 0); r(1, 2, m(z => z.fog)); r(1, 3, m(z => z.city));
        r(2, 0, a.bridge); r(2, 1, m(z => z.hill)); r(2, 2, m(z => z.neon)); r(2, 3, m(z => z.palm)); }
      this.ztex.needsUpdate = true; }
  }
  tunnels(S) { // the stretches of tunnel around S as [start, end], nearest first. Neighbouring tunnels count as one, or the second would have no walls
    const o = []; for (const z of this.zones) { if (!z.tunnel || z.s1 < S - 200 || z.s0 > S + 1500) continue; const l = o[o.length - 1]; if (l && z.s0 - l[1] < 1) l[1] = z.s1; else o.push([z.s0, z.s1]); } return o;
  }
}
const bank = c => clamp(c * 26, -.06, .06) * -1;
const F1 = 2 * Math.PI * 8 / WRAP, F2 = 2 * Math.PI * 21 / WRAP;
export function hillY(x, S, hill) { const a = Math.abs(x), sm = (e, f, v) => { v = clamp((v - e) / (f - e), 0, 1); return v * v * (3 - 2 * v); }; const o = x < 0 ? 34 : 13; return hill * sm(o, o + 58, a) * (9 + 7 * Math.sin(S * F1 + x * .02) + 5 * Math.sin(S * F2 + 1.3) + 22 * sm(o + 50, o + 190, a)); }
export const HILL = `float hillY(float x,float S,float hill){float a=abs(x),q=x<0.?34.:13.;return hill*smoothstep(q,q+58.,a)*(9.+7.*sin(S*${F1.toFixed(8)}+x*.02)+5.*sin(S*${F2.toFixed(8)}+1.3)+22.*smoothstep(q+50.,q+190.,a));}\n`;
