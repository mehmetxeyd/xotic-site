// Small shared helpers and the textures every surface uses, all computed at load.
import * as THREE from '../lib/three.module.min.js';
export { THREE };
export const { PI, sin, cos, abs, min, max, floor, ceil, sqrt, hypot, exp, atan2, round, pow } = Math;
export const TAU = PI * 2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function rng(seed) { let a = seed >>> 0; const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.pick = l => l[floor(f() * l.length)]; return f; }
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
export const Q = new URLSearchParams(location.search);

function data(a, n, mips = true) { const t = new THREE.DataTexture(a, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = 4; t.needsUpdate = true; return t; }

// Tileable value noise. R: soft clouds, G: fine grain, B: white noise, A: smears stretched along v.
export function noiseTex(n = 256) {
  const r = rng(7), out = new Uint8Array(n * n * 4);
  const layer = (px, py) => { const g = new Float32Array(px * py); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { x *= px / n; y *= py / n; const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), G = (p, q) => g[(q % py) * px + p % px]; return lerp(lerp(G(i, j), G(i + 1, j), a), lerp(G(i, j + 1), G(i + 1, j + 1), a), b); }; };
  const A = [4, 8, 16, 32, 64].map(p => layer(p, p)), B = [32, 64, 128].map(p => layer(p, p)), C = [[32, 2], [64, 4], [128, 8]].map(p => layer(...p));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0, w = .5; for (const f of A) { a += f(x, y) * w; w *= .55; } a /= 1.06; let b = B[0](x, y) * .4 + B[1](x, y) * .35 + B[2](x, y) * .25, c = C[0](x, y) * .5 + C[1](x, y) * .3 + C[2](x, y) * .2; const o = (y * n + x) * 4;
    out[o] = clamp((a - .5) * 1.75 + .5) * 255; out[o + 1] = clamp((b - .5) * 1.8 + .5) * 255; out[o + 2] = r() * 255; out[o + 3] = clamp((c - .5) * 1.8 + .5) * 255;
  } return data(out, n);
}
// Domes packed on a tile: used for water beads (sparse) and soap bubbles (dense). RG: normal, B: how early this one appears, A: height.
export function domeTex(n, count, r0, r1, seed, flat) {
  const r = rng(seed), h = new Float32Array(n * n), nx = new Float32Array(n * n), ny = new Float32Array(n * n), th = new Float32Array(n * n);
  for (let k = 0; k < count; k++) { const R = r0 + (r1 - r0) * pow(r(), 3), cx = r() * n, cy = r() * n, t = clamp(.12 + .8 * (R - r0) / (r1 - r0) + (r() - .5) * .35), sq = 1 + (r() - .5) * .35;
    for (let y = floor(cy - R - 1); y <= cy + R + 1; y++) for (let x = floor(cx - R - 1); x <= cx + R + 1; x++) { const dx = (x - cx) / R * sq, dy = (y - cy) / R / sq, d = dx * dx + dy * dy; if (d >= 1) continue; const i = ((y % n + n) % n) * n + (x % n + n) % n, z = sqrt(1 - d) * R / r1; if (z > h[i]) { h[i] = z; nx[i] = dx; ny[i] = dy; th[i] = t; } } }
  const o = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { o[i * 4] = (nx[i] * flat * .5 + .5) * 255; o[i * 4 + 1] = (ny[i] * flat * .5 + .5) * 255; o[i * 4 + 2] = th[i] * 255; o[i * 4 + 3] = clamp(h[i]) * 255; } return data(o, n);
}
export async function fonts() {
  const F = [['Fira Sans', 'fira-sans-latin-400-normal', 400], ['Fira Sans', 'fira-sans-latin-600-normal', 600], ['Fira Sans', 'fira-sans-latin-800-normal', 800], ['Fira Sans Condensed', 'fira-sans-condensed-latin-600-normal', 600], ['Fira Sans Condensed', 'fira-sans-condensed-latin-800-normal', 800], ['Marker', 'permanent-marker-latin-400-normal', 400], ['Sedgwick', 'sedgwick-ave-display-latin-400-normal', 400]];
  await Promise.all(F.map(async ([n, f, w]) => { try { const x = new FontFace(n, `url(fonts/${f}.woff2)`, { weight: String(w) }); await x.load(); document.fonts.add(x); } catch { } }));
}
// World-space ray against axis-aligned boxes. Returns distance, normal and the box.
export function rayBox(b, ox, oy, oz, dx, dy, dz, best) {
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9); let a = (b.x0 - ox) * ix, c = (b.x1 - ox) * ix, t0 = min(a, c), t1 = max(a, c), ax = 0; a = (b.y0 - oy) * iy; c = (b.y1 - oy) * iy; let m = min(a, c); if (m > t0) { t0 = m; ax = 1; } t1 = min(t1, max(a, c)); a = (b.z0 - oz) * iz; c = (b.z1 - oz) * iz; m = min(a, c); if (m > t0) { t0 = m; ax = 2; } t1 = min(t1, max(a, c));
  if (t1 < max(t0, 0) || t0 <= 1e-4 || t0 >= best) return -1; b._ax = ax; return t0;
}
