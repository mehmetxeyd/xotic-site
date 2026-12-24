// Every washable surface is a "sheet": a flat piece of paper bent into place. All sheets share one big texture
// (the atlas), so paint, dirt and water follow the same rules on the outside, the inside, the seats and the floor.
import { THREE, floor, ceil, max, min, abs, hypot } from './util.js';

export class Sheet {
  // ev(u, v, out): out = [x, y, z, nx, ny, nz] at u, v metres
  constructor(name, w, h, dens, ev, o = {}) { Object.assign(this, { name, w, h, dens, ev, ub: [], vb: [], leaf: null, cell: .28, group: 'out', ...o }); }
  at(u, v) { const r = this.rect; return [(r.x + u * this.d) / this.A.W, (r.y + v * this.d) / this.A.H]; }
  pos(u, v, off = 0) { const o = [0, 0, 0, 0, 0, 0]; this.ev(u, v, o); return [o[0] + o[3] * off, o[1] + o[4] * off, o[2] + o[5] * off, o[3], o[4], o[5]]; }
}
export class Atlas {
  constructor(W, H) { this.W = W; this.H = H; this.sheets = []; this.parts = [{ id: 0, name: '', group: '' }]; this.areas = []; }
  add(s) { s.A = this; s.i = this.sheets.length; this.sheets.push(s); return s; }
  // Pieces of a job. rects: what has to be clean. also: spots nobody can see or get at. They belong to the piece and come clean with it, but never hold it up.
  part(name, group, rects, also = []) { const p = { id: this.parts.length, name, group }; this.parts.push(p); for (const r of also) this.areas.push([...r, p.id, 0]); for (const r of rects) this.areas.push([...r, p.id, 1]); return p.id; }
  hide(s, u0, v0, u1, v1) { this.areas.push([s, u0, v0, u1, v1, -1, 0]); }
  pack() {
    const P = 4; let k = 1;
    for (let tries = 0; tries < 60; tries++, k *= .975) {
      const list = this.sheets.map(s => ({ s, w: ceil(s.w * s.dens * k * this.W / 4096) + P * 2, h: ceil(s.h * s.dens * k * this.W / 4096) + P * 2 })).sort((a, b) => b.h * 4 + b.w - a.h * 4 - a.w);
      const free = [{ x: 0, y: 0, w: this.W, h: this.H }]; let ok = true;
      for (const r of list) {
        let best = null, bs = 1e9; for (const f of free) if (f.w >= r.w && f.h >= r.h) { const s = min(f.w - r.w, f.h - r.h) + f.y * .02; if (s < bs) { bs = s; best = f; } } if (!best) { ok = false; break; }
        r.x = best.x; r.y = best.y; const cut = [];
        for (let i = free.length - 1; i >= 0; i--) { const f = free[i]; if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) continue; free.splice(i, 1);
          if (r.x > f.x) cut.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h }); if (r.x + r.w < f.x + f.w) cut.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h }); if (r.y > f.y) cut.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y }); if (r.y + r.h < f.y + f.h) cut.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h }); }
        free.push(...cut); for (let i = free.length - 1; i >= 0; i--) for (let j = 0; j < free.length; j++) if (i !== j && free[i].x >= free[j].x && free[i].y >= free[j].y && free[i].x + free[i].w <= free[j].x + free[j].w && free[i].y + free[i].h <= free[j].y + free[j].h) { free.splice(i, 1); break; }
      }
      if (!ok) continue; for (const r of list) { r.s.rect = { x: r.x + P, y: r.y + P, w: r.w - 2 * P, h: r.h - 2 * P }; r.s.d = r.s.dens * k * this.W / 4096; } this.k = k; return k;
    } throw new Error('atlas full');
  }
  // Cuts the sheets into small cells. The simulation draws and updates only the cells that are being touched or are still wet.
  cells() {
    const pos = [], nrm = [], at = [], g = [], rect = [], inf = [], C = this.C = { x: [], y: [], z: [], nx: [], ny: [], nz: [], r: [], leaf: [], sheet: [], below: [], up: [], u: [], v: [] };
    const steps = (len, br, c) => { const b = [...new Set([0, len, ...br.filter(x => x > .001 && x < len - .001)])].sort((a, b) => a - b), o = [0]; for (let i = 1; i < b.length; i++) { const n = max(1, Math.round((b[i] - b[i - 1]) / c)); for (let k = 1; k <= n; k++) o.push(b[i - 1] + (b[i] - b[i - 1]) * k / n); } return o; };
    const a = [0, 0, 0, 0, 0, 0], b = [...a], e = .004;
    for (const s of this.sheets) {
      const us = steps(s.w, s.ub, s.cell), vs = steps(s.h, s.vb, s.cell), base = C.x.length, nu = us.length - 1; s.base = base; s.nu = nu; s.nv = vs.length - 1; const R = s.rect, r4 = [(R.x + .5) / this.W, (R.y + .5) / this.H, (R.x + R.w - .5) / this.W, (R.y + R.h - .5) / this.H];
      for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < nu; i++) {
        const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1], um = (u0 + u1) / 2, vm = (v0 + v1) / 2, lf = s.leaf ? s.leaf(um, vm) : 0;
        s.ev(um, vm, a); C.x.push(a[0]); C.y.push(a[1]); C.z.push(a[2]); C.nx.push(a[3]); C.ny.push(a[4]); C.nz.push(a[5]); C.leaf.push(lf); C.sheet.push(s.i); C.u.push(um); C.v.push(vm); C.r.push(hypot(u1 - u0, v1 - v0) / 2); C.up.push(a[4]);
        s.ev(um + e, vm, b); const gu = -(b[1] - a[1]) / e; s.ev(um, vm + e, b); const gv = -(b[1] - a[1]) / e; C.below.push(gv < -.3 ? (j > 0 ? base + (j - 1) * nu + i : -1) : gv > .3 && j < vs.length - 2 ? base + (j + 1) * nu + i : -1);
        for (const [u, v] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { s.ev(u + (um - u) * .001, v + (vm - v) * .001, b); pos.push(b[0], b[1], b[2]); nrm.push(b[3], b[4], b[5]); const q = s.at(u, v); at.push(q[0], q[1]); g.push(gu, gv, a[4]); rect.push(...r4); inf.push(lf, s.d, s.group === 'out' ? 0 : s.group === 'in' ? 1 : 2); }
      }
    }
    const n = this.n = C.x.length; for (const k in C) C[k] = k === 'below' || k === 'sheet' || k === 'leaf' ? Int32Array.from(C[k]) : Float32Array.from(C[k]);
    const geo = new THREE.BufferGeometry(), A = (k, d, s) => geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(d), s)); A('position', pos, 3); A('aN', nrm, 3); A('aAt', at, 2); A('aG', g, 3); A('aR', rect, 4); A('aI', inf, 3);
    this.full = new Uint32Array(n * 6); for (let i = 0; i < n; i++) this.full.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); geo.setIndex(new THREE.BufferAttribute(this.full.slice(), 1)); this.geo = geo; return this;
  }
  // Which part each block of 8 x 8 texels belongs to (pm), and which blocks have to be clean (pc).
  map() {
    const w = this.mw = this.W >> 3, h = this.mh = this.H >> 3, m = this.pm = new Uint8Array(w * h), k = this.pc = new Uint8Array(w * h);
    for (const [s, u0, v0, u1, v1, id, must] of this.areas) { const [a, b] = s.at(u0, v0), [c, d] = s.at(u1, v1), q = must || id < 0 ? .5 : 0, e = must || id < 0 ? .5 : .999; for (let y = floor(b * h + q); y < floor(d * h + e); y++) for (let x = floor(a * w + q); x < floor(c * w + e); x++) { const i = y * w + x; if (id >= 0) m[i] = id; k[i] = must ? id : 0; } }
    this.count = new Uint32Array(this.parts.length); for (const p of k) this.count[p]++; return this;
  }
}

// Triangle soup with the vertex data every surface shader needs.
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.i = []; this.c = []; this.b = []; this.x = []; this.mat = 0; this.leaf = 0; this.ins = 0; this.col = [1, 1, 1]; }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0, au = -1, av = -1, bu = -1, bv = -1) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.a.push(au, av); this.b.push(bu, bv); this.i.push(this.mat, this.leaf, this.ins); this.c.push(...this.col); return this.p.length / 3 - 1; }
  tri(a, b, c) { const p = this.p, n = this.n; a *= 3; b *= 3; c *= 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; const d = (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]); if (d >= 0) this.x.push(a / 3, b / 3, c / 3); else this.x.push(a / 3, c / 3, b / 3); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // a grid over (i, j) with f(s, t) -> vertex arguments
  grid(nu, nv, f, closeU) { const id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) id.push(this.vert(...f(i / nu, j / nv))); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; this.quad(id[a], id[a + 1], id[a + nu + 2], id[a + nu + 1]); } }
  box(x0, y0, z0, x1, y1, z1, o = {}) {
    const f = o.faces || 'xXyYzZ', B = o.bev || 0, q = (k, nx, ny, nz, P, uv) => { if (!f.includes(k)) return; const v = P.map((p, i) => this.vert(p[0], p[1], p[2], nx, ny, nz, ...uv[i])); this.quad(...v); };
    q('X', 1, 0, 0, [[x1, y0 + B, z0 + B], [x1, y0 + B, z1 - B], [x1, y1 - B, z1 - B], [x1, y1 - B, z0 + B]], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]); q('x', -1, 0, 0, [[x0, y0 + B, z0 + B], [x0, y0 + B, z1 - B], [x0, y1 - B, z1 - B], [x0, y1 - B, z0 + B]], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
    q('Y', 0, 1, 0, [[x0 + B, y1, z0 + B], [x1 - B, y1, z0 + B], [x1 - B, y1, z1 - B], [x0 + B, y1, z1 - B]], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]); q('y', 0, -1, 0, [[x0 + B, y0, z0 + B], [x1 - B, y0, z0 + B], [x1 - B, y0, z1 - B], [x0 + B, y0, z1 - B]], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    q('Z', 0, 0, 1, [[x0 + B, y0 + B, z1], [x1 - B, y0 + B, z1], [x1 - B, y1 - B, z1], [x0 + B, y1 - B, z1]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); q('z', 0, 0, -1, [[x0 + B, y0 + B, z0], [x1 - B, y0 + B, z0], [x1 - B, y1 - B, z0], [x0 + B, y1 - B, z0]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    if (B) { const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], s = [-1, 1], k = Math.SQRT1_2; for (const a of [0, 1]) for (const b of [0, 1]) {
      const e = (n, P) => { const v = P.map(p => this.vert(...p, ...n, p[0] + p[2], p[1])); this.quad(...v); };
      e([s[a] * k, s[b] * k, 0], [[X[a], Y[b] - s[b] * B, z0 + B], [X[a], Y[b] - s[b] * B, z1 - B], [X[a] - s[a] * B, Y[b], z1 - B], [X[a] - s[a] * B, Y[b], z0 + B]]); e([s[a] * k, 0, s[b] * k], [[X[a], y0 + B, Z[b] - s[b] * B], [X[a], y1 - B, Z[b] - s[b] * B], [X[a] - s[a] * B, y1 - B, Z[b]], [X[a] - s[a] * B, y0 + B, Z[b]]]); e([0, s[a] * k, s[b] * k], [[x0 + B, Y[a], Z[b] - s[b] * B], [x1 - B, Y[a], Z[b] - s[b] * B], [x1 - B, Y[a] - s[a] * B, Z[b]], [x0 + B, Y[a] - s[a] * B, Z[b]]]);
    } }
  }
  // round bar between two points; r1 lets it taper
  bar(a, b, r, seg = 10, o = {}) { const r1 = o.r1 ?? r, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d); d.forEach((x, i) => d[i] = x / l); const h = abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0], p = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]], pl = hypot(...p); p.forEach((x, i) => p[i] = x / pl); const q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]];
    const ring = (c, R, n) => Array.from({ length: seg + 1 }, (_, i) => { const t = i / seg * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), m = [0, 1, 2].map(k => p[k] * x + q[k] * y); return this.vert(c[0] + m[0] * R, c[1] + m[1] * R, c[2] + m[2] * R, ...(n || m), i / seg * R * 6, c[0] + c[1] + c[2]); }); const A = ring(a, r), B = ring(b, r1); for (let i = 0; i < seg; i++) this.quad(A[i], A[i + 1], B[i + 1], B[i]);
    if (o.cap !== 0) for (const [c, R, s] of [[a, r, -1], [b, r1, 1]]) { const n = d.map(x => x * s), e = ring(c, R, n), m = this.vert(...c, ...n); for (let i = 0; i < seg; i++) this.tri(m, e[i], e[i + 1]); } }
  // turned shape around the y axis; pts = [[radius, y], ...] bottom to top
  lathe(cx, cy, cz, pts, seg = 20, M) { const rows = pts.map((p, k) => { const a = pts[max(0, k - 1)], b = pts[min(pts.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = hypot(tx, ty) || 1, nr = ty / l, ny = -tx / l; return Array.from({ length: seg + 1 }, (_, i) => { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); let P = [c * p[0], p[1], s * p[0]], N = [c * nr, ny, s * nr]; if (M) { P = M(P); N = M(N, true); } return this.vert(cx + P[0], cy + P[1], cz + P[2], ...N, i / seg, k / (pts.length - 1)); }); }); for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < seg; i++) this.quad(rows[k][i], rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i]); }
  // piece of a sheet, lifted by off, with rounded corners r
  patch(s, u0, v0, u1, v1, o = {}) {
    const r = o.r || 0, off = o.off || 0, nu = o.nu || 1, rows = r ? [0, .1, .3, .6, 1].map(k => v0 + r * k).concat([1, .6, .3, .1, 0].map(k => v1 - r * k)) : Array.from({ length: (o.nv || 1) + 1 }, (_, i) => v0 + (v1 - v0) * i / (o.nv || 1)); let prev = null;
    if (r && o.nv > 1) { const a = v0 + r, b = v1 - r, ex = []; for (let i = 1; i < o.nv; i++) ex.push(a + (b - a) * i / o.nv); rows.splice(5, 0, ...ex); }
    for (const v of rows) { const dv = min(v - v0, v1 - v), ins = r && dv < r ? r - Math.sqrt(max(0, r * r - (r - dv) ** 2)) : 0, row = []; for (let i = 0; i <= nu; i++) { const u = u0 + ins + (u1 - u0 - 2 * ins) * i / nu, q = s.pos(u, v, off), t = s.at(u, v), uv = o.uv ? [o.uv[0] + (o.uv[2] - o.uv[0]) * (u - u0) / (u1 - u0), o.uv[1] + (o.uv[3] - o.uv[1]) * (v - v0) / (v1 - v0)] : [u, v], t2 = o.s2 ? o.s2(u, v) : [-1, -1]; row.push(this.vert(...q, ...uv, ...(o.noAt ? [-1, -1] : t), ...t2)); } if (prev) for (let i = 0; i < nu; i++) this.quad(prev[i], prev[i + 1], row[i + 1], row[i]); prev = row; }
  }
  // moulded frame (rubber seal, seam) along a rounded rectangle on a sheet
  ring(s, u0, v0, u1, v1, r, w, h, o = {}) {
    const path = roundRect(u0, v0, u1, v1, r, o.seg || 5, o.sub || 1), off = o.off || 0, prof = o.flat ? [[.5, 0, .3, 1], [-.5, 0, -.3, 1]] : [[.5, -.2, 1, .1], [.42, .75, .75, .7], [0, 1, 0, 1], [-.42, .75, -.75, .7], [-.5, -.6, -1, .1]]; let first = null, prev = null;
    for (const [u, v, nu, nv] of path) { const row = prof.map(([a, b, na, nb]) => { const uu = u + nu * a * w, vv = v + nv * a * w, q = s.pos(uu, vv, off + b * h), e = 1e-3, qx = s.pos(uu + e, vv, off), qy = s.pos(uu, vv + e, off), q0 = s.pos(uu, vv, off), N = [0, 1, 2].map(k => ((qx[k] - q0[k]) * nu + (qy[k] - q0[k]) * nv) / e * na + q[3 + k] * nb), l = hypot(...N) || 1; return this.vert(q[0], q[1], q[2], N[0] / l, N[1] / l, N[2] / l, uu, vv, ...s.at(uu, vv)); }); if (prev) for (let i = 0; i < prof.length - 1; i++) this.quad(prev[i], prev[i + 1], row[i + 1], row[i]); else first = row; prev = row; }
    for (let i = 0; i < prof.length - 1; i++) this.quad(prev[i], prev[i + 1], first[i + 1], first[i]);
  }
  build() { const g = new THREE.BufferGeometry(), A = (k, d, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(d), s)); A('position', this.p, 3); A('normal', this.n, 3); A('aUv', this.u, 2); A('aAt', this.a, 2); A('aInfo', this.i, 3); A('aCol', this.c, 3); if (this.b.some(x => x >= 0)) A('aAt2', this.b, 2); g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.x, 1) : new THREE.Uint16BufferAttribute(this.x, 1)); g.computeBoundingSphere(); return g; }
}
// points around a rounded rectangle, anticlockwise, with outward normals
export function roundRect(u0, v0, u1, v1, r, seg = 5, sub = 1) { const o = [], c = [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 1], [u0 + r, v0 + r, 2], [u1 - r, v0 + r, 3]]; for (const [x, y, q] of c) { if (o.length && sub > 1) { const p = o[o.length - 1], n = [x + Math.cos(q * Math.PI / 2) * r, y + Math.sin(q * Math.PI / 2) * r]; for (let k = 1; k < sub; k++) o.push([p[0] + (n[0] - p[0]) * k / sub, p[1] + (n[1] - p[1]) * k / sub, p[2], p[3]]); } for (let i = 0; i <= seg; i++) { const t = (q + i / seg) * Math.PI / 2, a = Math.cos(t), b = Math.sin(t); o.push([x + a * r, y + b * r, a, b]); } } if (sub > 1) { const p = o[o.length - 1], n = o[0]; for (let k = 1; k < sub; k++) o.push([p[0] + (n[0] - p[0]) * k / sub, p[1] + (n[1] - p[1]) * k / sub, p[2], p[3]]); } return o; }
