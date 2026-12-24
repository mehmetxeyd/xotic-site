// Sculpting with signed distance fields: smooth-blended primitives → surface-nets mesh with exact
// normals, bone weights and material ids. Every person and animal in the game is made this way.
import { THREE } from './core.js';
const { max, min, abs, sqrt, exp } = Math;

export const cone = (a, b, ra, rb, o = {}) => ({ k: .025, bone: 0, mat: 0, ...o, f: roundCone(a, b, ra, rb), c: a.map((v, i) => (v + b[i]) / 2), R: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2 + max(ra, rb) });
export const ell = (c, r, o = {}) => { const R = max(...r); const q = o.rot ? inv(o.rot) : null; return { k: .025, bone: 0, mat: 0, ...o, c, R, f: (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; if (q) [x, y, z] = q(x, y, z); const a = x / r[0], b = y / r[1], d = z / r[2], k0 = sqrt(a * a + b * b + d * d), k1 = sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2); return k1 < 1e-9 ? -min(...r) : k0 * (k0 - 1) / k1; } }; };
export const box = (c, h, rd, o = {}) => { const q = o.rot ? inv(o.rot) : null; return { k: .02, bone: 0, mat: 0, ...o, c, R: Math.hypot(...h) + rd, f: (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; if (q) [x, y, z] = q(x, y, z); x = abs(x) - h[0]; y = abs(y) - h[1]; z = abs(z) - h[2]; return sqrt(max(x, 0) ** 2 + max(y, 0) ** 2 + max(z, 0) ** 2) + min(max(x, max(y, z)), 0) - rd; } }; };
function inv(e) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...e)).transpose().elements; return (x, y, z) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]; }
function roundCone(a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], Y = px * bx + py * by + pz * bz, Z = Y - l2, qx = px * l2 - bx * Y, qy = py * l2 - by * Y, qz = pz * l2 - bz * Y, x2 = qx * qx + qy * qy + qz * qz, y2 = Y * Y * l2, z2 = Z * Z * l2, k = Math.sign(rr) * rr * rr * x2; if (Math.sign(Z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2; if (Math.sign(Y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1; return (sqrt(x2 * a2 * il2) + Y * rr) * il2 - r1; };
}
export function field(prims, disp) {
  const add = prims.filter(p => !p.sub), sub = prims.filter(p => p.sub);
  const d = (x, y, z) => { let m = 1e9; for (const p of add) { const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], lb = sqrt(dx * dx + dy * dy + dz * dz) - p.R; if (lb > m + p.k) continue; const e = p.f(x, y, z), k = p.k, h = max(k - abs(m - e), 0) / k; m = min(m, e) - h * h * k * .25; } for (const p of sub) { const e = -p.f(x, y, z), k = p.k, h = max(k - abs(m - e), 0) / k; m = max(m, e) + h * h * k * .25; } return disp ? m - disp(x, y, z, m) : m; };
  d.prims = add; return d;
}
export function mesh(d, lo, hi, s, { soft = .03, weights = true } = {}) {
  const nx = Math.ceil((hi[0] - lo[0]) / s) + 1, ny = Math.ceil((hi[1] - lo[1]) / s) + 1, nz = Math.ceil((hi[2] - lo[2]) / s) + 1, g = new Float32Array(nx * ny * nz).fill(1), B = 4, dg = s * B * .87 + .035, id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = d(lo[0] + (i + (B - 1) / 2) * s, lo[1] + (j + (B - 1) / 2) * s, lo[2] + (k + (B - 1) / 2) * s); const far = abs(c) > dg + s;
    for (let r = k; r < min(nz, k + B); r++) for (let q = j; q < min(ny, j + B); q++) for (let p = i; p < min(nx, i + B); p++) g[id(p, q, r)] = far ? c : d(lo[0] + p * s, lo[1] + q * s, lo[2] + r * s);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0; const v = []; for (let c = 0; c < 8; c++) { const w = g[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; v.push(w); if (w < 0) mask |= 1 << c; } if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, n = 0; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b) continue; const e = a | b; if ((mask >> a & 1) === (mask >> e & 1)) continue; const t = v[a] / (v[a] - v[e]); x += (a & 1) + (b === 1 ? t : 0); y += (a >> 1 & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); n++; }
    vi[id(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / n) * s, lo[1] + (j + y / n) * s, lo[2] + (k + z / n) * s);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const a = g[id(i, j, k)] < 0; for (const [ax, o1, o2] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) { const b = g[id(i + ax[0], j + ax[1], k + ax[2])] < 0; if (a === b) continue; const q = (u, w) => vi[id(i - o1[0] * u - o2[0] * w, j - o1[1] * u - o2[1] * w, k - o1[2] * u - o2[2] * w)]; const A = q(0, 0), Bq = q(1, 0), C = q(1, 1), D = q(0, 1); if (min(A, Bq, C, D) < 0) continue; if (a) I.push(A, Bq, C, A, C, D); else I.push(A, C, Bq, A, D, C); } }
  const N = P.length / 3, nn = new Float32Array(N * 3), e = s * .5, si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), mt = new Float32Array(N);
  for (let i = 0; i < N; i++) { let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let gx, gy, gz, l; for (let it = 0; it < 2; it++) { gx = d(x + e, y, z) - d(x - e, y, z); gy = d(x, y + e, z) - d(x, y - e, z); gz = d(x, y, z + e) - d(x, y, z - e); l = Math.hypot(gx, gy, gz) || 1; if (!it) { const v = d(x, y, z) * .8; x -= gx / l * v; y -= gy / l * v; z -= gz / l * v; } } P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; nn[i * 3] = gx / l; nn[i * 3 + 1] = gy / l; nn[i * 3 + 2] = gz / l;
    if (weights) { let dm = 1e9, mm = 0; const w = {}; const ds = d.prims.map(p => p.f(x, y, z)); ds.forEach((v, q) => { if (v < dm) { dm = v; mm = d.prims[q].mat; } }); ds.forEach((v, q) => { const b = d.prims[q].bone, u = exp(-(v - dm) / soft); w[b] = max(w[b] || 0, u); }); const t = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4); let S = 0; for (const u of t) S += u[1]; t.forEach((u, q) => { si[i * 4 + q] = +u[0]; sw[i * 4 + q] = u[1] / S; }); mt[i] = mm; } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); if (weights) { o.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); o.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); o.setAttribute('aMat', new THREE.BufferAttribute(mt, 1)); } o.setIndex(I); return o;
}
export function merge(list) { const out = {}, idx = []; let off = 0; for (const g of list) { for (const k in g.attributes) (out[k] ||= []).push(g.attributes[k]); for (const i of g.index.array) idx.push(i + off); off += g.attributes.position.count; } const o = new THREE.BufferGeometry(); for (const k in out) { const a = out[k][0], T = a.array.constructor, n = out[k].reduce((s, x) => s + x.array.length, 0), d = new T(n); let p = 0; for (const x of out[k]) { d.set(x.array, p); p += x.array.length; } o.setAttribute(k, new THREE.BufferAttribute(d, a.itemSize)); } o.setIndex(idx); return o; }

// Orientation taking a bind direction + bind pole to a target direction + pole.
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
export function basis(dir, pole, m) { Y.copy(dir).normalize(); X.crossVectors(Y, pole); if (X.lengthSq() < 1e-8) X.crossVectors(Y, Z.set(.3, .5, .8)); X.normalize(); Z.crossVectors(X, Y); return m.makeBasis(X, Y, Z); }
export function aim(bindDir, bindPole, dir, pole, q) { basis(bindDir, bindPole, M1).transpose(); basis(dir, pole, M2).multiply(M1); return q.setFromRotationMatrix(M2); }
// Two-bone IK. Returns the middle joint; clamps the reach.
const D = new THREE.Vector3(), Pp = new THREE.Vector3();
export function ik2(a, t, l1, l2, pole, mid, end) { D.subVectors(t, a); let d = D.length(); const m = (l1 + l2) * .999; if (d > m) { D.multiplyScalar(m / d); d = m; } if (d < abs(l1 - l2) + .02) { D.setLength(abs(l1 - l2) + .02); d = D.length(); } end.copy(a).add(D); D.divideScalar(d); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = sqrt(max(0, l1 * l1 - x * x)); Pp.copy(pole).addScaledVector(D, -pole.dot(D)); if (Pp.lengthSq() < 1e-8) Pp.set(0, 0, 1); Pp.normalize(); return mid.copy(a).addScaledVector(D, x).addScaledVector(Pp, h); }

// A lighter version of a mesh that shares its vertices: collapse everything inside one cell to a single vertex.
export function lighter(geo, cell) {
  const P = geo.attributes.position, tag = geo.attributes.mat || geo.attributes.aMat, src = geo.index ? geo.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), key = new Map(), rep = new Uint32Array(P.count), best = [];
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) / cell, y = P.getY(i) / cell, z = P.getZ(i) / cell, a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), d = (x - a - .5) ** 2 + (y - b - .5) ** 2 + (z - c - .5) ** 2, k = ((a + 512) * 1024 + b + 512) * 1024 + c + 512 + (tag ? Math.round(tag.getX(i)) * 2 ** 31 : 0); let g = key.get(k); if (g === undefined) { key.set(k, g = best.length); best.push([d, i]); } else if (d < best[g][0]) best[g] = [d, i]; rep[i] = g; }
  const out = []; for (let i = 0; i < src.length; i += 3) { const a = rep[src[i]], b = rep[src[i + 1]], c = rep[src[i + 2]]; if (a !== b && b !== c && a !== c) out.push(best[a][1], best[b][1], best[c][1]); }
  const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(P.count > 65535 ? new THREE.Uint32BufferAttribute(out, 1) : new THREE.Uint16BufferAttribute(out, 1)); return g;
}
// Which detail level each camera sees: layer 1 is the naked eye, layer 2 the scope. The last level always casts the shadow.
export const lodMask = (levels, a, b, vis = 6) => levels.forEach((m, i) => { m.layers.mask = ((i === Math.min(a, levels.length - 1) ? 2 : 0) | (i === Math.min(b, levels.length - 1) ? 4 : 0)) & vis; });
export const level = (d, q) => d < 9 * q ? 0 : d < 32 * q ? 1 : 2;
