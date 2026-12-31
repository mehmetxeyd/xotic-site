// Where the road goes. One kind of track is made up as you drive and never ends; the other is a real circuit, read from a survey.
import { THREE, U, LINE_N, LINE_DS, LAMP_DS, clamp, lerp, mod, wrapA, smooth, rng, hash2 } from './core.js';

const D = LINE_DS;
// what a kind of car can do: sideways grip standing and per speed squared, the same for braking
export const CLASS = { halo: [16.1, .0057, 14.3, .0024], v10: [16.4, .0056, 14, .0024], gt: [13.6, .0017, 12, .0011] };
export class Track {
  constructor() { this.X = []; this.Y = []; this.Z = []; this.H = []; this.K = []; this.W = []; this.L = []; this.V = []; this.KL = []; this.B = []; this.loop = false; this.len = Infinity; this.lines = new Float32Array(LINE_N * 5 * 4); const t = this.tex = new THREE.DataTexture(this.lines, LINE_N, 5, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; this.o = {}; }
  // the road at s metres: place, heading, curvature, half width, racing line, how fast one can be there
  at(s, o = {}) {
    if (this.loop) s = mod(s, this.len); else s = clamp(s, 0, (this.X.length - 2) * D); const f = s / this.ds, i = Math.floor(f), t = f - i, n = this.X.length, j = this.loop ? (i + 1) % n : i + 1; o.s = s; o.x = lerp(this.X[i], this.X[j], t); o.y = lerp(this.Y[i], this.Y[j], t); o.z = lerp(this.Z[i], this.Z[j], t); o.h = this.H[i] + wrapA(this.H[j] - this.H[i]) * t; o.k = lerp(this.K[i], this.K[j], t); o.hw = lerp(this.W[i], this.W[j], t); o.ln = lerp(this.L[i], this.L[j], t); o.v = lerp(this.V[i] ?? 60, this.V[j] ?? 60, t); o.kl = lerp(this.KL[i] ?? 0, this.KL[j] ?? 0, t); const a = this.loop ? mod(i - 1, n) : Math.max(i - 1, 0), b = this.loop ? (j + 1) % n : Math.min(j + 1, n - 1), Y = this.Y, B = this.B, q = .5 / this.ds; o.g = lerp(Y[j] - Y[a], Y[b] - Y[i], t) * q; o.b = lerp(B[i] ?? 0, B[j] ?? 0, t); o.db = lerp((B[j] ?? 0) - (B[a] ?? 0), (B[b] ?? 0) - (B[i] ?? 0), t) * q; o.E = o.hw + 2.6; o.lx = Math.cos(o.h); o.lz = -Math.sin(o.h); return o;
  }
  // how high the road is n metres to the left of its middle
  up(o, n) { return o.y + o.b * clamp(n, -o.E, o.E); }
  // nearest point of the road to a place, looking around where it was last
  project(x, z, s, o = {}, reach = 12) {
    const n = this.X.length; let best = 1e18, bi = 0; const i0 = Math.round(s / this.ds); for (let q = -reach; q <= reach; q++) { let i = i0 + q; if (this.loop) i = mod(i, n); else if (i < 0 || i >= n) continue; const dx = x - this.X[i], dz = z - this.Z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    const h = this.H[bi], a = (x - this.X[bi]) * Math.sin(h) + (z - this.Z[bi]) * Math.cos(h); this.at(bi * this.ds + a / Math.max(.2, 1 - this.K[bi] * ((x - this.X[bi]) * Math.cos(h) - (z - this.Z[bi]) * Math.sin(h))), o); o.n = (x - o.x) * o.lx + (z - o.z) * o.lz; o.d2 = best; return o;
  }
  // signed way from a to b along the road
  gap(a, b) { let d = b - a; if (this.loop) { d = mod(d, this.len); if (d > this.len / 2) d -= this.len; } return d; }
  // the line a driver takes: a springy band pulled as straight as the road's edges let it
  band(i0, i1, fixA, margin = 1.5) {
    const n = this.X.length, loop = this.loop; const P = [], S = Math.round(8 / this.ds); for (let i = i0; i < i1; i += S) P.push(loop ? mod(i, n) : i); const m = P.length; if (m < 8) return; const l = P.map(i => clamp(this.L[i] ?? 0, -9, 9)), cx = P.map(i => this.X[i]), cz = P.map(i => this.Z[i]), lx = P.map(i => Math.cos(this.H[i])), lz = P.map(i => -Math.sin(this.H[i])), w = P.map(i => Math.max(.3, this.W[i] - margin)); const ix = j => loop ? mod(j, m) : clamp(j, 0, m - 1);
    for (const [st, it] of [[6, 160], [3, 160], [2, 120], [1, 90]]) { for (let q = 0; q < it; q++) for (let j = fixA; j < m; j++) { const a = ix(j - 2 * st), b = ix(j - st), c = ix(j + st), d = ix(j + 2 * st); if (!loop && (j < 2 * st || j + 2 * st >= m)) continue; const px = k => cx[k] + lx[k] * l[k], pz = k => cz[k] + lz[k] * l[k]; const tx = (-px(a) + 4 * px(b) + 4 * px(c) - px(d)) / 6, tz = (-pz(a) + 4 * pz(b) + 4 * pz(c) - pz(d)) / 6; l[j] = clamp(l[j] + .8 * ((tx - px(j)) * lx[j] + (tz - pz(j)) * lz[j]), -w[j], w[j]); } }
    for (let j = 0; j < m; j++) { const a = P[j], b = l[j], c = l[loop ? (j + 1) % m : Math.min(j + 1, m - 1)]; for (let q = 0; q < S && (loop || a + q < i1); q++) if (a + q < n) this.L[a + q] = lerp(b, c, q / S); }
  }
  // how fast the line can be driven: grip in the corners, brakes before them
  speeds(i0, i1, C = CLASS[this.cls || 'halo']) {
    const n = this.X.length, lp = this.loop, id = i => lp ? mod(i, n) : clamp(i, 0, n - 1), q = 7, px = i => this.X[i] + Math.cos(this.H[i]) * (this.L[i] ?? 0), pz = i => this.Z[i] - Math.sin(this.H[i]) * (this.L[i] ?? 0);
    for (let i = i0; i < i1; i++) { const a = id(i - q), b = id(i), c = id(i + q); const ux = px(b) - px(a), uz = pz(b) - pz(a), vx = px(c) - px(b), vz = pz(c) - pz(b); const cr = uz * vx - ux * vz, l = Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(ux + vx, uz + vz) || 1; const k = this.KL[b] = 2 * cr / l; const ak = Math.max(Math.abs(k), 1e-5); // downforce: the faster, the more grip
      const A = C[0], B = C[1]; const t = -(this.B[b] ?? 0) * Math.sign(k), co = 1 / Math.hypot(1, t), si = t * co, e = ak * Math.max(.05, co - A / 9.81 * si) - B; // a road that leans in carries part of the bend by itself
      this.V[b] = Math.min(96, e <= 0 ? 96 : Math.sqrt(Math.max(9, A * co + 9.81 * si) / e), t > .02 ? Math.sqrt(62 / ak) : 96); }
    for (let r = 0; r < (lp ? 2 : 1); r++) for (let i = i1 - 2; i >= i0; i--) { const b = id(i), c = id(i + 1), v = this.V[c]; this.V[b] = Math.min(this.V[b], Math.sqrt(v * v + 2 * (C[2] + v * v * C[3]) * this.ds)); }
  }
  // tell the shaders where the road, its lamps and its light are, relative to the current origin
  write(ox, oz, i0 = 0, i1 = this.loop ? LINE_N : this.X.length) {
    const T = this.lines, n = this.X.length, N = LINE_N; const put = (row, i, a, b, c, d) => { const q = (row * N + mod(i, N)) * 4; T[q] = a; T[q + 1] = b; T[q + 2] = c; T[q + 3] = d; };
    const wrap = (k, m) => k < (N + m) / 2 ? k % m : k - N + m; // past the end comes the next lap, before the start the last
    for (let i = i0; i < i1; i++) { const j = this.loop ? mod(wrap(i, n), n) : i; if (j < n) { put(0, i, this.X[j] - ox, this.Y[j], this.Z[j] - oz, this.W[j]); put(4, i, Math.cos(this.H[j]), -Math.sin(this.H[j]), this.B[j] ?? 0, this.W[j] + 2.6); } }
    const k0 = Math.floor(i0 * D / LAMP_DS), k1 = this.loop ? N : Math.ceil(i1 * D / LAMP_DS), m = Math.max(1, Math.ceil(this.len / LAMP_DS)); for (let k = k0; k < k1; k++) { const j = this.loop ? mod(wrap(k, m), m) : k, l = this.lamp(j), f = this.fill(j); if (l) { put(1, k, l[0] - ox, l[1], l[2] - oz, l[3]); put(2, k, l[4], l[5], l[6], l[7] || 0); } else { put(1, k, 0, 0, 0, 0); put(2, k, 0, 0, 0, 0); } put(3, k, ...f); }
    this.tex.needsUpdate = true; U.tLine.value = this.tex;
  }
  lamp() { return null; }
  fill() { return [0, 0, 0, 1]; }
}
Track.prototype.ds = D;

// ---- the road without end ----
export const ZONES = ['ribbons', 'baths', 'frames', 'tube', 'blocks'];
export const CH = 128;
export class EndlessTrack extends Track {
  constructor(seed = 7, first = 'ribbons', only = null) { super(); this.seed = seed; this.R = rng(seed * 7919 + 13); this.st = { x: 0, z: 0, h: 0, k: 0 }; this.seg = [[260, 0]]; this.lean = []; this.done = 0; this.zones = []; this.first = first; this.only = only; this.hw = 8; this.grow(2600); }
  // [length, curvature it eases to]. Most bends lean, the long ones like the wall of a bowl; only between pools does the road stay level
  plan() {
    const R = this.R, first = !this.plans; this.plans = (this.plans || 0) + 1; let s = this.X.length * D, h = this.st.h; const p0 = s, len = first ? 90 : R() < .22 ? R.in(200, 380) : R.in(70, 170); this.seg.push([len, 0]); s += len; let sg = Math.abs(h) > .55 ? -Math.sign(h) : R() < .5 ? 1 : -1; const lim = 1.12, room = g => g > 0 ? lim - h : lim + h;
    const calm = (a, b) => { for (let c = Math.max(0, Math.floor((a - 150) / CH)); c <= Math.floor((b + 150) / CH); c++) if (this.zone(c).type === 'baths') return true; return false; };
    const turn = (g, a, rad, e, t) => { const hold = Math.max(4, rad * a - e), s1 = s + 2 * e + hold; this.seg.push([e, g / rad], [hold, g / rad], [e, 0]); if (t && !calm(s, s1)) { const l = Math.min(150, s - p0); this.lean.push({ t: -g * t, y: [s - l, s + e * .6, s1 - e * .6, s1 + 150], b: [s - Math.min(50, l), s + e + 12, s1 - e - 12, s1 + 50] }); } h += g * (hold + e) / rad; s = s1; };
    if (first || R() < .5) { if (room(sg) < .8) sg = -sg; const a = Math.min(room(sg), R.in(1.2, 2.1)); turn(sg, a, R.in(105, 185), R.in(56, 72), R.in(.36, .50)); if (R() < .4 && room(-sg) > .5) { this.seg.push([R.in(10, 60), 0]); s += this.seg.at(-1)[0]; turn(-sg, Math.min(room(-sg), R.in(.6, 1.5)), R.in(85, 160), R.in(46, 60), R.in(.26, .44)); } return; }
    const n = R() < .45 ? 2 : 1; for (let i = 0; i < n; i++) { if (room(sg) < .2) { sg = -sg; continue; } const a = Math.min(room(sg), R() < .3 ? R.in(.9, 1.7) : R.in(.22, .95)), rad = a > .9 ? R.in(50, 95) : R() < .45 ? R.in(50, 90) : R.in(90, 210); turn(sg, a, rad, clamp(rad * .36, 28, 60), R() < .2 ? 0 : rad < 90 ? R.in(.14, .32) : R.in(.20, .38)); sg = -sg; if (i + 1 < n) { this.seg.push([R.in(4, 40), 0]); s += this.seg.at(-1)[0]; } }
  }
  // the road rises first and leans afterwards, so its lower edge never dips under the water
  level(s) { let y = 0, b = 0; const q = (a, c) => { const t = clamp((s - a) / (c - a)); return t * t * t * (t * (t * 6 - 15) + 10); }; for (let i = this.lean.length - 1; i >= 0; i--) { const e = this.lean[i]; if (e.y[3] < s) { this.lean.splice(i, 1); continue; } y += Math.abs(e.t) * q(e.y[0], e.y[1]) * (1 - q(e.y[2], e.y[3])); b += e.t * q(e.b[0], e.b[1]) * (1 - q(e.b[2], e.b[3])); } this.Y.push(y * (this.hw + 2.6)); this.B.push(b); }
  grow(to) {
    const st = this.st, i0 = this.X.length; if (i0 * D >= to) return false; to = Math.max(to, i0 * D + 256); while (this.X.length * D < to) { if (!this.seg.length) this.plan(); const [len, k1] = this.seg.shift(), k0 = st.k, n = Math.max(1, Math.round(len / D)); for (let i = 1; i <= n; i++) { const t = i / n, u = t * t * (3 - 2 * t); this.X.push(st.x); this.level(this.X.length * D - D); this.Z.push(st.z); this.H.push(st.h); this.K.push(st.k); this.W.push(this.hw); const k = lerp(k0, k1, u), hm = st.h + (st.k + k) * .25 * D; st.x += Math.sin(hm) * D; st.z += Math.cos(hm) * D; st.h += (st.k + k) * .5 * D; st.k = k; } }
    const a = Math.max(0, this.done - 200); this.band(a, this.X.length, this.done ? 14 : 0); this.speeds(Math.max(0, this.done - 100), this.X.length); this.done = this.X.length - 170; this.from = Math.min(this.from ?? 1e9, Math.max(0, i0 - 220)); return true;
  }
  // which place stands at chunk c
  zone(c) { const Z = this.zones; while (!Z.length || Z.at(-1).b <= c) { const i = Z.length, r = rng(hash2(this.seed, i * 17 + 3)), prev = Z.at(-1)?.type, a = Z.at(-1)?.b ?? 0; let t = this.only || (i ? r.pick(ZONES.filter(z => z !== prev && z !== Z.at(-2)?.type)) : this.first); if (!this.only && i && i % 2 === 0 && prev !== 'ribbons') t = 'ribbons'; const n = { ribbons: r.in(9, 14), baths: r.in(6, 9), frames: r.in(6, 9), tube: r.in(4, 6), blocks: r.in(7, 11) }[t] | 0; Z.push({ i, a, b: a + n, type: t, hue: r(), mood: r(), k: { ribbons: r.in(.55, 1), baths: r.in(-.5, .7), frames: r.in(.6, 1.1), tube: r.in(-1, 1), blocks: r.in(.35, 1) }[t] / 1000, tw: r.in(-1, 1) * { ribbons: .00055, baths: .00045, frames: .0011, tube: .0012, blocks: .0005 }[t] }); } for (let i = Z.length - 1; i >= 0; i--) if (Z[i].a <= c) return Z[i]; return Z[0]; }
  // how the world is bent here
  warp(s, o) { const c = s / CH, a = this.zone(Math.floor(c)), b = this.zone(Math.floor(c) + 2), t = b === a ? 0 : smooth(-2, .4, c - b.a); const w = 1 + .35 * Math.sin(s * .0021 + this.seed); o.k = lerp(a.k, b.k, t) * w; o.t = lerp(a.tw, b.tw, t) * (.4 + .6 * Math.cos(s * .0016)); return o; }
  lamp(k) {
    const s = (k + .5) * LAMP_DS; if (s > (this.X.length - 4) * D) return null; const z = this.zone(Math.floor(s / CH)), p = this.at(s, this.o), N = U.uNight.value; const L = (n, y, r, col, q, dn) => [p.x + p.lx * n, y + this.up(p, n), p.z + p.lz * n, r, col[0] * q, col[1] * q, col[2] * q, dn]; const sd = k & 1 ? 1 : -1, W = this.hw;
    if (z.type === 'tube') { const c = z.hue < .4 ? [1, .52, .16] : z.hue < .75 ? [.78, .92, 1] : [1, .16, .08]; const a = Math.atan(p.b), q = L(-7 * Math.sin(a), 0, 40, c, 95, 1); q[1] = p.y + 7 * Math.cos(a); return q; }
    if (z.type === 'baths') return N || z.mood > .6 ? L(sd * (W + 8), 5.2, 38, [.25, .85, .80], N ? 62 : 80, 0) : null;
    if (N <= 0) return null; if (z.type === 'ribbons') return L(sd * (W + 1.9), 9, 46, z.hue < .6 ? [1, .55, .20] : [.80, .90, 1], 190 * N, 1); if (z.type === 'blocks') return L(sd * (W + 1.9), 8.6, 44, k % 9 === 4 ? [.75, .9, 1] : [1, .52, .17], 170 * N, 1); if (z.type === 'frames') return k % 2 ? null : L(0, 10.5, 44, z.hue < .5 ? [1, .20, .12] : [.35, .62, 1], 120 * N, 1); return null;
  }
  fill(k) {
    const one = z => { const N = U.uNight.value; if (z.type === 'ribbons') return N > .8 ? [.014, .010, .007, .45] : [.215, .185, .150, .46]; if (z.type === 'baths') return N > .8 ? [.030, .085, .080, .25] : [.16, .27, .25, .42]; if (z.type === 'tube') { const c = z.hue < .4 ? [1, .52, .16] : z.hue < .75 ? [.7, .85, 1] : [1, .16, .08], q = N > .8 ? .11 : .5; return [c[0] * q, c[1] * q, c[2] * q, .02]; } if (z.type === 'blocks') return N > .8 ? [.022, .015, .008, .6] : [0.03, .03, .03, .62]; return [0, 0, 0, 1]; };
    const c = (k + .5) * LAMP_DS / CH, a = this.zone(Math.floor(c)), b = this.zone(Math.max(0, Math.floor(c - .5) + (c % 1 > .5 ? 1 : 0))), A = one(a); if (a === b || b.type === a.type) return A; const B = one(b), t = .5 - Math.abs(c - Math.round(c)); return A.map((v, i) => lerp(v, B[i], t)); }
}

// ---- a real circuit ----
export class CircuitTrack extends Track {
  constructor(d) {
    super(); this.loop = true; this.d = d; this.name = d.name; const m = d.x.length, px = [], pz = [], py = [], pw = []; for (let i = 0; i < m; i++) { const a = (i + m - 1) % m, b = (i + 1) % m; let tx = d.x[b] - d.x[a], tz = d.z[b] - d.z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const c = (d.left[i] - d.right[i]) / 2; px.push(d.x[i] + tz * c); pz.push(d.z[i] - tx * c); py.push(d.y[i]); pw.push((d.left[i] + d.right[i]) / 2); }
    const sm = (a, s, n = 2) => { for (let q = 0; q < n; q++) { const r = Math.round(s); a = a.map((_, i) => { let v = 0, w = 0; for (let j = -r; j <= r; j++) { const g = 1 - Math.abs(j) / (r + 1); v += a[mod(i + j, a.length)] * g; w += g; } return v / w; }); } return a; };
    const X0 = sm(px, 1, 1), Z0 = sm(pz, 1, 1), Y0 = sm(py, 5, 2), W0 = sm(pw, 6, 2); // arc length, then points every two metres (a whole number of them)
    const fine = []; for (let i = 0; i < m; i++) for (let q = 0; q < 8; q++) { const t = q / 8, g = (a) => { const p0 = a[(i + m - 1) % m], p1 = a[i], p2 = a[(i + 1) % m], p3 = a[(i + 2) % m]; return .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); }; fine.push([g(X0), g(Y0), g(Z0), g(W0)]); }
    const S = [0]; for (let i = 1; i <= fine.length; i++) { const a = fine[i - 1], b = fine[i % fine.length]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2])); } const L = S.at(-1), n = Math.round(L / D); this.len = n * D; this.ds = D; let j = 0; for (let i = 0; i < n; i++) { const s = i * L / n; while (S[j + 1] < s) j++; const t = (s - S[j]) / (S[j + 1] - S[j] || 1), a = fine[j], b = fine[(j + 1) % fine.length]; this.X.push(lerp(a[0], b[0], t)); this.Y.push(lerp(a[1], b[1], t)); this.Z.push(lerp(a[2], b[2], t)); this.W.push(clamp(lerp(a[3], b[3], t), 4.6, 9)); }
    const Hs = []; for (let i = 0; i < n; i++) { const a = mod(i - 2, n), b = (i + 2) % n; Hs.push(Math.atan2(this.X[b] - this.X[a], this.Z[b] - this.Z[a])); } this.H = Hs; let K = Hs.map((h, i) => wrapA(Hs[(i + 1) % n] - Hs[mod(i - 1, n)]) / (2 * D)); this.K = sm(K, 4, 2); this.L = new Array(n).fill(0); this.band(0, n, 0, 1.3); this.speeds(0, n); this.lampFn = null;
  }
}
