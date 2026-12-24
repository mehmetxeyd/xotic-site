// Everything that stands in the snow: spruce, birch, dead snags, brush, boulders, log cabins and rime
// crystals underfoot. Also the solid world that bullets, bodies and sight lines are tested against.
import { THREE, U, G, patch, clamp, lerp, smooth, rng, makeNoise, V3, canvasTex, WORLD, HALF } from './core.js';
import { T, flatten, rimeAt } from './terrain.js';

export const W = { trees: [], rocks: [], cabins: [], grid: new Map(), group: null, ice: [] };
const GC = 16, key = (x, z) => Math.floor((x + 1024) / GC) * 256 + Math.floor((z + 1024) / GC);

// ---------- painted foliage atlas ----------
function paintAtlas() {
  const r = rng(31), N = 1024, h = N / 2;
  const twig = (g, x, y, a, len, w, nl, dens, col, up = 0) => { // a stem with needles
    const dx = Math.cos(a), dy = Math.sin(a); g.lineCap = 'round'; g.strokeStyle = '#2a2119'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * len, y + dy * len); g.stroke();
    for (let t = 0; t < len; t += 1 / dens) for (const s of [-1, 1]) { const na = a + s * r.range(.45, 1.05), l = nl * r.range(.6, 1.1) * (1 - .35 * t / len); g.strokeStyle = col(r); g.lineWidth = r.range(1.1, 2.1); g.beginPath(); const X = x + dx * t, Y = y + dy * t; g.moveTo(X, Y); g.lineTo(X + Math.cos(na) * l, Y + Math.sin(na) * l); g.stroke(); }
  };
  const green = q => { const v = q(); return `rgb(${22 + v * 30 | 0},${34 + v * 34 | 0},${27 + v * 18 | 0})`; };
  const snowBlob = (g, x, y, R, k = 1) => { for (let i = 0; i < 9 * k; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * R, s = r.range(.25, .6) * R, v = r.range(205, 246) | 0; g.fillStyle = `rgba(${v - 8},${v - 2},${Math.min(255, v + 7)},${r.range(.75, 1)})`; g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * .7, s, s * .72, a, 0, 7); g.fill(); } };
  const branch = (g, ox, oy, snow) => { // seen from above, root at left
    g.save(); g.beginPath(); g.rect(ox, oy, h, h); g.clip(); const cy = oy + h / 2;
    for (let i = 0; i < 34; i++) { const t = i / 34, x = ox + 6 + t * (h - 60), L = (h * .47) * Math.pow(1 - t, .72) * (t < .1 ? .55 + t * 4.5 : 1) * r.range(.8, 1.06) + 12, a = r.range(.62, .95); for (const s of [-1, 1]) { const A = s * a; twig(g, x, cy, A, L, 2.4, 19, .5, green); for (let k = .35; k < .95; k += .22) twig(g, x + Math.cos(A) * L * k, cy + Math.sin(A) * L * k, A - s * .7, L * .30 * (1.2 - k), 1.5, 15, .5, green); } }
    twig(g, ox + 2, cy, 0, h - 22, 6, 20, .6, green);
    for (let i = 0; i < 120 * snow; i++) { const t = Math.pow(r(), .85), w = h * .43 * Math.pow(1 - t, .75) + 6; snowBlob(g, ox + 14 + t * (h - 46), cy + (r() + r() - 1) * w * .92, r.range(7, 23) * (1.1 - t * .55)); }
    // a dusting so needles read through in clumps
    for (let i = 0; i < 900; i++) { const t = r(), w = h * .43 * Math.pow(1 - t, .72); g.fillStyle = `rgba(226,234,243,${r.range(.3, .8)})`; g.beginPath(); g.arc(ox + 10 + t * (h - 30), cy + (r() * 2 - 1) * w, r.range(.8, 2.6), 0, 7); g.fill(); } g.restore();
  };
  const tex = canvasTex(N, N, g => {
    g.clearRect(0, 0, N, N); branch(g, 0, 0, 1.75); branch(g, h, 0, .95);
    // birch: fine drooping twigs, rooted at bottom centre
    g.save(); g.beginPath(); g.rect(0, h, h, h); g.clip();
    const grow = (x, y, a, l, w, d) => { if (d < 0 || l < 5) return; let X = x, Y = y, A = a; g.strokeStyle = d > 3 ? '#6e6761' : d > 1 ? '#3d3230' : '#2c211f'; const n = 5; for (let i = 0; i < n; i++) { g.lineWidth = Math.max(.9, w * (1 - i / n * .5)); g.beginPath(); g.moveTo(X, Y); A += r.range(-.16, .16); X += Math.cos(A) * l / n; Y += Math.sin(A) * l / n; g.lineTo(X, Y); g.stroke(); if (r() < .75) grow(X, Y, A + r.pick([-1, 1]) * r.range(.3, .75), l * r.range(.5, .75), w * .55, d - 1); if (d > 1 && r() < .3) snowBlob(g, X, Y - 2, r.range(2, 4), .5); } };
    for (let i = 0; i < 6; i++) grow(h / 2 + r.range(-16, 16), N - 2, -Math.PI / 2 + r.range(-.55, .55), 230, 6, 4); g.restore();
    // brush
    g.save(); g.beginPath(); g.rect(h, h, h, h / 2); g.clip(); for (let i = 0; i < 26; i++) { const x = h + r.range(130, h - 130); let a = -Math.PI / 2 + (x - h * 1.5) / h * 1.6 + r.range(-.25, .25); const go = (x, y, a, l, w, d) => { if (d < 0) return; const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.strokeStyle = r() < .3 ? '#5b4a38' : '#2e241d'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + X) / 2 + r.range(-9, 9), (y + Y) / 2, X, Y); g.stroke(); if (r() < .4) snowBlob(g, X, Y, r.range(2, 7), .6); for (let k = 0; k < 3; k++) go(X, Y, a + r.range(-.7, .7), l * r.range(.5, .75), w * .62, d - 1); }; go(x, h + h / 2 - 2, a, r.range(60, 100), 3.6, 2); } g.restore();
    // bark: spruce, then birch
    for (const [ox, birch] of [[h, 0], [h * 1.5, 1]]) { g.fillStyle = birch ? '#cfcac2' : '#4a3d33'; g.fillRect(ox, h * 1.5, h / 2, h / 2); for (let i = 0; i < 1500; i++) { const x = ox + r() * h / 2, y = h * 1.5 + r() * h / 2, v = r(); if (birch) { g.fillStyle = v < .06 ? 'rgba(28,22,20,.9)' : `rgba(${150 + v * 90},${145 + v * 88},${136 + v * 84},.35)`; g.fillRect(x, y, v < .06 ? r.range(10, 46) : r.range(8, 50), v < .06 ? r.range(2, 7) : 1.5); } else { g.fillStyle = `rgba(${40 + v * 60},${32 + v * 48},${26 + v * 40},.55)`; g.fillRect(x, y, r.range(3, 9), r.range(8, 30)); } } }
  });
  // coverage-preserving mips: keep distant trees as dense as near ones
  const c = tex.image, src = c.getContext('2d').getImageData(0, 0, N, N); const mips = []; let cur = { data: new Float32Array(src.data), w: N };
  // bleed colour into transparent texels to avoid dark halos
  { const d = cur.data; for (let pass = 0; pass < 6; pass++) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = (y * N + x) * 4; if (d[i + 3] > 8 || d[i] + d[i + 1] + d[i + 2] > 0) continue; for (const o of [-4, 4, -N * 4, N * 4]) if (d[i + o] + d[i + o + 1] + d[i + o + 2] > 0) { d[i] = d[i + o]; d[i + 1] = d[i + o + 1]; d[i + 2] = d[i + o + 2]; break; } } }
  const cov = (d, k) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > 110) n++; return n / (d.length / 4); }; const want = cov(cur.data, 1);
  while (true) {
    let k = 1; if (cur.w < N) { let a = .5, b = 6; for (let i = 0; i < 12; i++) { k = (a + b) / 2; if (cov(cur.data, k) < want) a = k; else b = k; } }
    const o = new Uint8Array(cur.w * cur.w * 4); for (let i = 0; i < o.length; i++) o[i] = i % 4 === 3 ? Math.min(255, cur.data[i] * k) : cur.data[i]; mips.push({ data: o, width: cur.w, height: cur.w }); if (cur.w === 1) break;
    const w = cur.w >> 1, d = new Float32Array(w * w * 4); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let aw = 0; const s = [0, 0, 0]; for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y * 2 + q) * cur.w + x * 2 + p) * 4, a = cur.data[i + 3] + 1; aw += a; s[0] += cur.data[i] * a; s[1] += cur.data[i + 1] * a; s[2] += cur.data[i + 2] * a; } const i = (y * w + x) * 4; d[i] = s[0] / aw; d[i + 1] = s[1] / aw; d[i + 2] = s[2] / aw; d[i + 3] = aw / 4 - 1; } cur = { data: d, w };
  }
  const t = new THREE.DataTexture(mips[0].data, N, N); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = false; t.needsUpdate = true; tex.dispose(); return t;
}

// ---------- geometry building ----------
class Geo { // position, normal, uv, colour (r = occlusion, g = flutter weight)
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, u, v, ao = 1, fl = 0) { this.p.push(...p); this.n.push(...n); this.u.push(u, v); this.c.push(ao, fl, 0); return this.p.length / 3 - 1; }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
function trunk(g, h, r0, r1, sides, segs, uv, bendx = 0, bendz = 0) {
  let prev = null; for (let j = 0; j <= segs; j++) { const t = j / segs, r = lerp(r0, r1, t) * (j === 0 ? 1.35 : 1), row = []; for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); row.push(g.v([c * r + bendx * t * t, t * h, s * r + bendz * t * t], [c, .1, s], uv[0] + (uv[2]) * i / sides, uv[1] + uv[3] * ((t * segs) % 1 || (j % 2)), .9, 0)); } if (prev) for (let i = 0; i < sides; i++) g.q(prev[i], prev[i + 1], row[i + 1], row[i]); prev = row; }
}
// one snow-laden bough: a drooping strip folded along its spine like a little roof
function bough(g, y, a, len, wid, droop, lift, segs, uv, ao, r) {
  const ca = Math.cos(a), sa = Math.sin(a), rows = [], fold = .42; const tw = r.range(-.25, .25);
  for (let j = 0; j <= segs; j++) { const t = j / segs, d = len * t, yy = y + lift * d - droop * d * t * t, dy = lift - 3 * droop * t * t * 1; const row = [];
    for (let k = -1; k <= 1; k++) { const w = k * wid * .5, hh = yy - Math.abs(k) * wid * .5 * fold + k * tw * wid * .3; const x = ca * d - sa * w, z = sa * d + ca * w; const nx = ca * (.5 - dy * .4) - sa * k * .55, nz = sa * (.5 - dy * .4) + ca * k * .55, ny = .85, l = Math.hypot(nx, ny, nz); row.push(g.v([x, hh, z], [nx / l, ny / l, nz / l], uv[0] + uv[2] * lerp(.0, 1, t), uv[1] + uv[3] * (k * .5 + .5), ao * lerp(.35, 1, Math.min(1, t * 1.4)), t)); } rows.push(row); }
  for (let j = 0; j < segs; j++) for (let k = 0; k < 2; k++) g.q(rows[j][k], rows[j + 1][k], rows[j + 1][k + 1], rows[j][k + 1]);
}
function spruce(seed, lod, wide) {
  const r = rng(seed), g = new Geo(); trunk(g, 1, .013, .002, lod ? 4 : 7, lod ? 2 : 5, [.5, .75, .25, .25]);
  const N = lod === 0 ? 22 : lod === 1 ? 19 : 6;
  for (let i = 0; i < N; i++) { const t = (i + .3) / N, y = .055 + .93 * Math.pow(t, .92), R = (wide * Math.pow(1 - t, .70) + .014) * r.range(.82, 1.12), nb = lod === 0 ? (t > .85 ? 4 : 6) : lod === 1 ? (t > .7 ? 4 : 5) : 4, o = r() * 6.28;
    for (let k = 0; k < nb; k++) { const v = r() < .55 ? 0 : 1, L = R * r.range(.78, 1.15), W = L * (lod === 0 ? .86 : lod === 1 ? .98 : 1.6); bough(g, y + r.range(-.012, .012), o + k / nb * 6.283 + r.range(-.25, .25), L, W, 1.5 * lerp(1.5, .7, t) * L * (lod ? .8 : 1) / Math.max(L, .02) * L, lerp(-.12, .5, t), lod === 0 ? 3 : lod === 1 && t < .4 ? 2 : 1, [v * .5 + .004, .004, .492, .492], lerp(.55, 1, t), r); } }
  // leader tip
  for (let k = 0; k < 3; k++) bough(g, .955, k * 2.1, .035, .04, 2, 1.6, 1, [0, 0, .5, .5], 1, r);
  return g.build();
}
function card(g, a, x0, w, y0, h, uv, lean = 0, ao = 1) { const c = Math.cos(a), s = Math.sin(a), n = [-s * .6, .75, c * .6], hw = w / 2, X = x0; const A = g.v([X * c - hw * c, y0, X * s - hw * s], n, uv[0], uv[1] + uv[3], ao * .7, 0), B = g.v([X * c + hw * c, y0, X * s + hw * s], n, uv[0] + uv[2], uv[1] + uv[3], ao * .7, 0), C = g.v([X * c + hw * c + lean * s, y0 + h, X * s + hw * s - lean * c], n, uv[0] + uv[2], uv[1], ao, 1), D = g.v([X * c - hw * c + lean * s, y0 + h, X * s - hw * s - lean * c], n, uv[0], uv[1], ao, 1); g.q(A, B, C, D); }
function birch(seed, lod) {
  const r = rng(seed), g = new Geo(), bx = r.range(-.05, .05), bz = r.range(-.05, .05); trunk(g, .93, .0125, .003, lod ? 4 : 7, lod ? 2 : 5, [.75, .75, .25, .25], bx, bz);
  const uv = [.004, .504, .492, .492]; if (lod) { for (let k = 0; k < 3; k++) card(g, k * 1.05 + .3, 0, .62, .30, .72, uv, 0); }
  else for (let i = 0; i < 13; i++) { const t = .26 + .62 * i / 13, a = i * 2.4 + r() * .6, L = lerp(.42, .20, (t - .26) / .62) * r.range(.8, 1.15); card(g, a, L * .18, L * .95, t, L * 1.12, uv, L * .35); }
  return g.build();
}
function snag(seed, lod) { const r = rng(seed), g = new Geo(); trunk(g, .8, .014, .005, lod ? 4 : 6, 3, [.5, .75, .25, .25], .03, .02); if (!lod) for (let i = 0; i < 14; i++) { const y = r.range(.2, .76), a = r() * 6.28, L = r.range(.04, .13), c = Math.cos(a), s = Math.sin(a), w = .003; const A = g.v([0, y, 0], [c, .4, s], .52, .8, .8), B = g.v([0, y + w * 2, 0], [c, .4, s], .53, .8, .8), C = g.v([c * L, y + L * r.range(-.4, .2), s * L], [c, .4, s], .53, .82, .8), D = g.v([c * L * .9, y - .002, s * L * .9], [c, .4, s], .52, .82, .8); g.q(A, B, C, D); g.q(D, C, B, A); } return g.build(); }
function shrub(seed) { const r = rng(seed), g = new Geo(); for (let k = 0; k < 4; k++) card(g, k * .785 + r() * .4, r.range(-.1, .1), 1.7, -.05, .85, [.504, .504, .492, .242], r.range(-.15, .15)); return g.build(); }
function cone() { // what a far spruce looks like to a light overhead: three ragged skirts
  const g = new Geo(); [[.07, .55, 1], [.32, .80, .68], [.58, 1, .40]].forEach(([y0, y1, R], k) => { const top = g.v([0, y1, 0], [0, 1, 0], 0, 0), row = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + k * .7, r = R * (i % 2 ? .62 : 1.05); row.push(g.v([Math.cos(a) * r, y0, Math.sin(a) * r], [0, 1, 0], 0, 0)); } for (let i = 0; i < 8; i++) g.i.push(top, row[i], row[(i + 1) % 8]); }); return g.build();
}
function rock(seed, det) {
  const g = new THREE.IcosahedronGeometry(1, det), n = makeNoise(seed), p = g.attributes.position, v = V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = n.fbm(v.x * 1.3 + 5, v.y * 1.3 + v.z * 1.7, 3) * .5 + n.fbm(v.z * 1.2 + 9, v.x * 1.4 - v.y, 3) * .5, b = Math.round((a * 5)) / 5; v.multiplyScalar(1 + .55 * lerp(a, b, .5) + .05 * n(v.x * 7, v.y * 7 + v.z * 5)); v.y *= .72; p.setXYZ(i, v.x, v.y, v.z); }
  g.deleteAttribute('uv'); const m = mergeVerts(g); m.computeVertexNormals(); return m;
}
export function mergeVerts(g) { const p = g.attributes.position, map = new Map(), pos = [], idx = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(j); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); return o; }

// ---------- instancing, one set of buffers per view ----------
const INST_V = `attribute vec4 aP; attribute vec4 aS; varying float vTint;
vec3 rotI(vec3 p){ float c=cos(aP.w), s=sin(aP.w); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }`;
const instMain = (stiff, flutter) => `vec3 transformed=rotI(position*vec3(aS.x,aS.y,aS.x)); { float w=position.y; transformed+=aP.xyz; float ph=aS.w; transformed+=windSway(aP.xyz,w,${stiff}*aS.y,ph);
  float fl=color.g*${flutter}; float gg=uWind.z*(.4+.9*uWind.w); transformed.y+=fl*sin(uTime*(3.1+ph*2.)+position.x*23.+position.z*19.)*gg*.004*aS.y; transformed.xz+=fl*uWind.xy*gg*.0035*aS.y*(1.+.7*sin(uTime*2.3+position.y*17.+ph*9.)); } vTint=aS.z;`;
const VIEWS = ['main', 'scope', 'shadow'];
class Inst {
  constructor(geo, mat, max, view, depthMat) {
    const g = this.g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    this.max = max; const b = this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aS', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = 0;
    const m = this.m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; if (view === 'shadow') { m.castShadow = true; m.visible = false; m.customDepthMaterial = depthMat; } else { m.layers.set(view === 'main' ? 1 : 2); m.receiveShadow = true; } this.n = 0;
  }
  begin() { this.n = 0; }
  add(t, wide = 1, code = 0) { if (this.n >= this.max) return; const i = this.n++ * 8, a = this.b.array; a[i] = t.x; a[i + 1] = t.y; a[i + 2] = t.z; a[i + 3] = t.rot; a[i + 4] = t.sx * wide; a[i + 5] = t.sy; a[i + 6] = t.tint; a[i + 7] = code + t.ph * .999; }
  end() { this.g.instanceCount = this.n; if (this.n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * 8); this.b.needsUpdate = true; } this.m.visible = this.view === 'shadow' ? false : this.n > 0; }
}

let atlas, geos, mats, depthMat, rockMat, rockDepth, coverMat, cardMat, coneDepth;
function assets() {
  if (atlas) return; atlas = paintAtlas();
  const mk = (stiff, flutter, key) => { const m = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: .43, side: THREE.DoubleSide, vertexColors: true }); m.alphaToCoverage = true; m.defines = { SUNVIS: 1 };
    return patch(m, { key, soft: false, lift: .012, vpars: INST_V, fpars: 'varying float vTint;', v: [['#include <begin_vertex>', instMain(stiff, flutter)], ['#include <beginnormal_vertex>', 'vec3 objectNormal=rotI(normal);']],
      f: [['#include <color_fragment>', 'float tAO=vColor.r;'], ['#include <map_fragment>', `vec4 tx=texture2D(map,vMapUv); diffuseColor*=tx; float isS=smoothstep(.30,.60,tx.b); diffuseColor.rgb*=mix(mix(vec3(.75,.85,.8),vec3(1.25,1.1,.9),vTint),vec3(1.),isS);`],
        ['#include <normal_fragment_begin>', `float faceDirection=gl_FrontFacing?1.:-1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;`],
        ['#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse*=tAO; reflectedLight.directDiffuse*=mix(.55,1.,tAO);`]] }); };
  mats = { tree: mk('.055', '1.', 'tree'), birch: mk('.075', '1.2', 'birch'), shrub: mk('.10', '1.', 'shrub') };
  const dm = (stiff, flutter) => new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: atlas } }, side: THREE.DoubleSide,
    vertexShader: `${'#define USE_COLOR\n'}attribute vec3 color; uniform float uTime; uniform vec4 uWind; uniform sampler2D uNoise; ${WIND_ONLY} ${INST_V} varying vec2 vU; void main(){ vU=uv; ${instMain(stiff, flutter)} gl_Position=projectionMatrix*viewMatrix*vec4(transformed,1.); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vU; void main(){ if(texture2D(map,vU).a<.43) discard; gl_FragColor=vec4(1.); }` });
  depthMat = { tree: dm('.055', '1.'), birch: dm('.075', '1.2'), shrub: dm('.10', '1.') };
  rockMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'rock', vpars: INST_V + 'varying vec3 vL;', fpars: 'varying vec3 vL; varying float vTint;', v: [['#include <begin_vertex>', 'vec3 transformed=rotI(position*vec3(aS.x,aS.y,aS.x))+aP.xyz; vTint=aS.z; vL=position;'], ['#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(rotI(normal/vec3(aS.x,aS.y,aS.x)));']],
    f: [['#include <normal_fragment_maps>', `vec3 wN=normalize((vec4(normal,0.)*viewMatrix).xyz); float n1=texture2D(uNoise,vW.xz*.31+vW.y*.17).x, n2=texture2D(uNoise,vec2(vW.x+vW.z,vW.y*1.7)*.9).y; float sn=smoothstep(.42,.68,wN.y+(n1-.5)*.9+(n2-.5)*.35); vec3 rk=mix(vec3(.060,.057,.060),vec3(.15,.14,.135),n2)*(.7+.6*n1); rk=mix(rk,vec3(.10,.115,.075),smoothstep(.62,.75,n1)*.5); diffuseColor.rgb=mix(rk,vec3(.84,.87,.91),sn); normal=normalize(normal+(n2-.5)*.5*(1.-sn));`]] });
  rockDepth = new THREE.ShaderMaterial({ vertexShader: `${INST_V} void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(rotI(position*vec3(aS.x,aS.y,aS.x))+aP.xyz,1.); }`, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
  coneDepth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: rockDepth.vertexShader, fragmentShader: rockDepth.fragmentShader });
  // LOD chains: [near, mid, far]
  geos = { spruceA: [spruce(1, 0, .165), spruce(1, 1, .165), spruce(1, 2, .165)], spruceB: [spruce(2, 0, .215), spruce(2, 1, .215), spruce(2, 2, .215)], spruceC: [spruce(3, 0, .125), spruce(3, 1, .125), spruce(3, 2, .125)], birch: [birch(4, 0), birch(4, 1)], snag: [snag(5, 0), snag(5, 1)], shrub: [shrub(6)], rock: [rock(8, 5), rock(8, 2), rock(8, 1)], cone: [cone()] };
  // rime feathers: clusters of curled ice leaves that stand off the ground on exposed crests
  const feather = (leaves, nj, ni) => { const f = new Geo(), r = rng(66); for (let k = 0; k < leaves; k++) { const a = r.range(-.75, .75), L = r.range(.55, 1), w = L * r.range(.26, .38), ox = r.range(-.35, .1), oz = r.range(-.5, .5), ca = Math.cos(a), sa = Math.sin(a), rows = []; for (let j = 0; j <= nj; j++) { const t = j / nj, row = []; for (let i = -ni; i <= ni; i++) { const s = i / ni, W_ = w * Math.pow(t + .04, .6) * (j === nj ? .55 : 1) * (1 + .12 * Math.sin(t * 9 + k)), x = ox + ca * L * t - sa * s * W_, z = oz + sa * L * t + ca * s * W_, y = .06 + L * .55 * Math.pow(t, 1.25) - Math.abs(s) ** 1.6 * w * .55 + (r() - .5) * .04; row.push(f.v([x, y - (j === 0 ? .15 : 0), z], [-ca * .55 - sa * s * .5, .75, -sa * .55 + ca * s * .5], 0, 0, lerp(.45, 1, t))); } rows.push(row); } for (let j = 0; j < nj; j++) for (let i = 0; i < ni * 2; i++) f.q(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]); } return f.build(); };
  geos.feather = [feather(6, 4, 2), feather(5, 2, 1)];
  coverMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, vertexColors: true }), { key: 'feather', soft: false, lift: .004, vpars: INST_V, v: [['#include <begin_vertex>', 'vec3 transformed=rotI(position*vec3(aS.x,aS.y,aS.x))+aP.xyz;'], ['#include <beginnormal_vertex>', 'vec3 objectNormal=rotI(normal);']], f: [['#include <color_fragment>', 'diffuseColor.rgb=vec3(.88,.90,.935); float tAO=vColor.r;'], ['#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse*=tAO; reflectedLight.directDiffuse*=mix(.5,1.,tAO);']] });
}
import { WIND_GLSL } from './core.js'; const WIND_ONLY = WIND_GLSL;

// ---------- distant trees ----------
// Beyond a stone's throw a tree is one flat card. Each kind is photographed once from eight sides, colour and
// surface direction, so the cards take the light of the sun and the flare exactly as the real trees do. The whole far
// forest is then a single object to the graphics chip.
const CARDS = ['spruceA', 'spruceB', 'spruceC', 'birch', 'snag'], SIDES = 8, CW = 160, CH = 256, HW = .34, Y0 = -.03, YH = 1.06;
export function bakeCards(renderer) {
  assets(); if (cardMat) return; const W_ = SIDES * CW, H_ = CARDS.length * CH, mk = () => { const t = new THREE.WebGLRenderTarget(W_, H_, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); t.scissorTest = true; return t; }, tc = mk(), tn = mk();
  const u = { map: { value: atlas }, dir: { value: new THREE.Vector2() }, mode: { value: 0 } }, m = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `attribute vec3 color; uniform vec2 dir; varying vec2 vU; varying vec3 vN; varying float vA; void main(){ vec3 d=vec3(dir.x,0.,dir.y), r=vec3(dir.y,0.,-dir.x); vU=uv; vA=color.r; vN=vec3(dot(normal,r),normal.y,dot(normal,d)); gl_Position=vec4(dot(position,r)/${HW},(position.y-(${Y0}))/${YH}*2.-1.,-dot(position,d)*.8,1.); }`,
    fragmentShader: `uniform sampler2D map; uniform float mode; varying vec2 vU; varying vec3 vN; varying float vA; void main(){ vec4 t=texture2D(map,vU); if(t.a<.43) discard; gl_FragColor=mode<.5?vec4(sqrt(t.rgb),1.):vec4(normalize(vN)*.5+.5,vA); }` });
  const sc = new THREE.Scene(), o = new THREE.Mesh(geos.spruceA[0], m), cam = new THREE.Camera(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear; o.frustumCulled = false; sc.add(o); renderer.setClearColor(0, 0); renderer.autoClear = true; const sm = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
  for (const [t, mode] of [[tc, 0], [tn, 1]]) { u.mode.value = mode; t.texture.generateMipmaps = false; CARDS.forEach((k, j) => { o.geometry = geos[k][0]; for (let i = 0; i < SIDES; i++) { const a = i / SIDES * 2 * Math.PI; u.dir.value.set(Math.cos(a), Math.sin(a)); t.viewport.set(i * CW, j * CH, CW, CH); t.scissor.copy(t.viewport); if (j === CARDS.length - 1 && i === SIDES - 1) t.texture.generateMipmaps = true; renderer.setRenderTarget(t); renderer.render(sc, cam); } }); }
  renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.needsUpdate = sm; m.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, .5, 0, -1, .5, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(18).fill(0).map((_, i) => i % 3 === 2 ? 1 : 0), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]); geos.card = [g];
  const mat = new THREE.MeshLambertMaterial({ alphaTest: .43 }); mat.alphaToCoverage = true;
  cardMat = patch(mat, { key: 'card', soft: false, lift: .012, uniforms: { tC: { value: tc.texture }, tN: { value: tn.texture }, uSamples: U.uSamples }, vpars: 'attribute vec4 aP; attribute vec4 aS; varying vec2 vU; varying float vTint; flat varying vec3 vD;', fpars: 'uniform sampler2D tC,tN; varying vec2 vU; varying float vTint; flat varying vec3 vD; float cov,mipA; uniform float uSamples;',
    v: [['#include <beginnormal_vertex>', 'vec2 cd=normalize(cameraPosition.xz-aP.xz+1e-4); vD=vec3(cd.x,0.,cd.y); vec3 cr=vec3(cd.y,0.,-cd.x), objectNormal=vD;'],
      ['#include <begin_vertex>', `float kind=floor(aS.w), ph=fract(aS.w), cs=cos(aP.w), sn=sin(aP.w), side=mod(floor(atan(sn*cd.x+cs*cd.y,cs*cd.x-sn*cd.y)*${(SIDES / 2 / Math.PI).toFixed(6)}+.5)+${SIDES}.,${SIDES}.), yy=${Y0}+${YH}*position.y;
        vU=vec2((side+.5+position.x*.5)/${SIDES}.,(kind+position.y)/${CARDS.length}.); vTint=aS.z; vec3 transformed=aP.xyz+cr*(position.x*${HW}*aS.x)+vec3(0.,yy*aS.y,0.)+windSway(aP.xyz,max(yy,0.),(kind>2.5&&kind<3.5?.075:.055)*aS.y,ph);`],
      // a card has no depth of its own: ask for the flare's shadow at the side of the crown that faces it
      ['#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n#if NUM_SPOT_LIGHT_COORDS > 0\n vSpotLightCoord[0]+=spotLightMatrix[0]*vec4(normalize(uFlareP-aP.xyz)*aS.x*.2,0.);\n#endif']],
    f: [['#include <color_fragment>', 'vec4 cn=texture2D(tN,vU)/max(cov,.02); float tAO=cn.a;'],
      ['#include <map_fragment>', `vec4 tx=texture2D(tC,vU); cov=tx.a; vec2 q=vU*vec2(${W_}.,${H_}.); float mip=mipA=max(0.,.5*log2(max(dot(dFdx(q),dFdx(q)),dot(dFdy(q),dFdy(q)))));
        diffuseColor.a=cov; vec3 al=tx.rgb/max(cov,.02); al*=al; float isS=smoothstep(.30,.60,al.b); diffuseColor.rgb*=al*mix(mix(vec3(.75,.85,.8),vec3(1.25,1.1,.9),vTint),vec3(1.),isS);`],
      // crisp outline up close; far away as solid as the crown really is, so a thin spruce stays a thin spruce
      ['#include <alphatest_fragment>', `{ float a=cov, sh=clamp((a-.43)/max(fwidth(a),1e-4)+.5,0.,1.); diffuseColor.a=uSamples>1.?mix(sh,min(1.,a*1.12),smoothstep(.2,1.8,mipA)):step(.45,a); if(diffuseColor.a<.1) discard; }`],
      ['#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 ln=cn.xyz*2.-1.; vec3 normal=normalize((viewMatrix*vec4(vec3(vD.z,0.,-vD.x)*ln.x+vec3(0.,1.,0.)*ln.y+vD*ln.z,0.)).xyz); vec3 nonPerturbedNormal=normal;'],
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse*=tAO; reflectedLight.directDiffuse*=mix(.55,1.,tAO);`]] });
}

// ---------- placement ----------
const add = (o, list) => { list.push(o); const k = key(o.x, o.z); let c = W.grid.get(k); if (!c) W.grid.set(k, c = { t: [], r: [] }); (list === W.trees ? c.t : c.r).push(o); return o; };
export function place(seed, q) {
  assets(); W.trees = []; W.rocks = []; W.cabins = []; W.grid = new Map(); const r = rng(seed ^ 0x7ee5), n = makeNoise(seed ^ 0xf02);
  // cabins: one by the road, one part-way up a hill
  const want = r() < .35 ? 1 : 2;
  for (let c = 0; c < want; c++) for (let k = 0; k < 400; k++) { const [x, z] = T.fromValley(c ? r.pick([-1, 1]) * r.range(80, 170) : r.pick([-1, 1]) * r.range(15, 32), r.range(-260, 260)); if (Math.hypot(x, z) > 330 || T.slope(x, z) > (c ? .24 : .13) || Math.abs(T.roadD(x, z)) < 11 || W.cabins.some(o => Math.hypot(o.x - x, o.z - z) < 130)) continue; const y = flatten(x, z, 6.5, 13); W.cabins.push({ x, y, z, rot: r() * 6.28, w: r.range(5.2, 6.6), d: r.range(4.2, 5.2), h: 2.35, lamp: c === 0 && r() < .6, seed: r() * 1e6 | 0 }); break; }
  const nearCab = (x, z, R) => W.cabins.some(c => Math.hypot(c.x - x, c.z - z) < R);
  const step = 6.4, L = 640; let id = 0;
  for (let gz = -L; gz < L; gz += step) for (let gx = -L; gx < L; gx += step) {
    const x = gx + r() * step, z = gz + r() * step, rad = Math.hypot(x, z); if (rad > L) continue;
    const inW = Math.max(Math.abs(x), Math.abs(z)) < HALF - 3, y = inW ? T.h(x, z) : T.height(x, z), [d] = T.toValley(x, z), alt = clamp((y - T.minY) / 105), sl = inW ? T.slope(x, z) : .3;
    const grove = n.fbm(x * .0105, z * .0105, 3), fine = n.fbm(x * .05 + 9, z * .05, 2);
    let p = smooth(-.10, .34, grove + fine * .28) * .74 + .035; p *= smooth(.92, .45, alt + n(x * .01 + 4, z * .01) * .22); p *= smooth(1.1, .7, sl); if (Math.abs(T.roadD(x, z)) < 5.5 || nearCab(x, z, 7.5)) p = 0; p *= lerp(.35, 1, smooth(8, 34, Math.abs(d)));
    const u = r(); if (u < p * q.trees) {
      const k = r(), birchy = alt < .6 && n(x * .017 + 60, z * .017) > .24; const type = birchy && k < .7 ? 'birch' : k > .975 ? 'snag' : r.pick(['spruceA', 'spruceA', 'spruceB', 'spruceC']);
      const young = r() < .30, H = (type === 'birch' ? r.range(5, 9) : type === 'snag' ? r.range(4, 9) : young ? r.range(1.6, 4) : r.range(5.5, 13.5) * lerp(1.05, .6, alt)), fat = r.range(.85, 1.25);
      add({ id: id++, x, y: y - .1, z, rot: r() * 6.28, sx: H * fat, sy: H, tint: r(), ph: r(), type, h: H, tr: H * (type === 'snag' ? .014 : .0125) * fat, cr: H * fat * (type === 'spruceB' ? .2 : type === 'spruceC' ? .115 : type === 'birch' ? .2 : type === 'snag' ? .02 : .155) }, W.trees);
    } else if (u < p * q.trees + .012 + (sl > .62 ? .10 : 0) && !nearCab(x, z, 6) && Math.abs(T.roadD(x, z)) > 5) { const s = Math.pow(r(), 2.2) * 2.1 + .35; add({ id: id++, x, y: y - s * .22, z, rot: r() * 6.28, sx: s, sy: s * r.range(.7, 1.15), tint: r(), ph: r(), type: 'rock', R: s * .95, h: s * .62 }, W.rocks); }
    else if (rad < 470 && u < .5 * q.shrubs + p && smooth(-.35, .2, n.fbm(x * .02 + 30, z * .02, 2)) > r() && Math.abs(T.roadD(x, z)) > 4.5 && !nearCab(x, z, 5)) { const s = r.range(.55, 1.5); add({ id: id++, x, y: y - .08, z, rot: r() * 6.28, sx: s * r.range(.8, 1.3), sy: s, tint: r(), ph: r(), type: 'shrub', tr: 0, h: s * .8, cr: s * .7 }, W.trees); }
  }
  // cells for culling
  const C = 40, m = new Map(); for (const t of [...W.trees, ...W.rocks]) { const k = Math.floor(t.x / C) + ',' + Math.floor(t.z / C); let c = m.get(k); if (!c) m.set(k, c = { items: [], x: 0, y: 0, z: 0, lo: 1e9, hi: -1e9 }); c.items.push(t); c.lo = Math.min(c.lo, t.y); c.hi = Math.max(c.hi, t.y + (t.h || 1)); }
  W.cells = [...m.entries()].map(([k, c]) => { const [i, j] = k.split(',').map(Number); c.x = (i + .5) * C; c.z = (j + .5) * C; c.y = (c.lo + c.hi) / 2; c.r = Math.hypot(C * .75, (c.hi - c.lo) / 2 + 2); return c; });
  W.shrubMul = 1;
}

let sets; const WIDE = { spruceA: .165, spruceB: .215, spruceC: .125 };
export function build(scene, q) {
  assets(); if (W.group) { scene.remove(W.group); W.group.traverse(o => o.geometry?.dispose()); } const g = W.group = new THREE.Group(); scene.add(g); W.ice = []; sets = { main: {}, scope: {}, shadow: {} };
  const cap = { spruceA: 1500, spruceB: 900, spruceC: 900, birch: 900, snag: 200, shrub: 2600, rock: 900 };
  for (const v of VIEWS) for (const t in cap) { const gl = v !== 'shadow' && t in WIDE || t === 'birch' || t === 'snag' ? geos[t].slice(0, 2) : geos[t], fam = t === 'birch' ? 'birch' : t === 'shrub' ? 'shrub' : 'tree'; const mat = t === 'rock' ? rockMat : mats[fam], dm = t === 'rock' ? rockDepth : depthMat[fam];
    sets[v][t] = (v === 'shadow' ? [gl[gl.length - 1]] : gl).map((geo, l) => { const s = new Inst(geo, mat, l === 0 && gl.length > 1 && v !== 'shadow' ? 300 : cap[t], v, dm); s.view = v; s.m.renderOrder = v === 'shadow' ? 0 : t === 'rock' ? 3 + l * .1 : t === 'shrub' ? 3.5 : 1 + l; g.add(s.m); return s; }); }
  for (const v of ['main', 'scope']) { const s = sets[v].card = [new Inst(geos.card[0], cardMat, 4200, v)]; s[0].view = v; s[0].m.renderOrder = 4; g.add(s[0].m); }
  { const s = sets.shadow.cone = [new Inst(geos.cone[0], coneDepth, 3200, 'shadow', coneDepth)]; s[0].view = 'shadow'; g.add(s[0].m); }
  sets.feather = geos.feather.map((f, l) => { const s = new Inst(f, coverMat, l ? 2600 : 400, 'main'); s.view = 'main'; s.m.renderOrder = 4.5; g.add(s.m); return s; });
  for (const c of W.cabins) g.add(cabinMesh(c)); W.cx = 1e9;
}
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(V3(), 1);
const seen = [];
export function cull(view, cam, q, z) { // choose instances and detail for one camera, nearest first so the trees in front hide the work behind them
  fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const S = sets[view], P = cam.position, L0 = 26 * q.lod, L1 = 48 * q.lod, LS = 105 * q.lod;
  for (const t in S) for (const s of S[t]) s.begin(); seen.length = 0;
  for (const c of W.cells) { sph.center.set(c.x, c.y, c.z); sph.radius = c.r; if (!fr.intersectsSphere(sph)) continue; c.o = Math.hypot(c.x - P.x, c.z - P.z); seen.push(c); } seen.sort((a, b) => a.o - b.o);
  for (const c of seen) { const cd = (c.o - c.r) * z; for (const t of c.items) { const s = S[t.type], d = Math.hypot(t.x - P.x, t.z - P.z) * z;
    if (t.type === 'shrub') { if (cd < LS && d < LS) s[0].add(t); continue; } if (t.type === 'rock') { if (cd < 420 || t.sx > 1) s[d < 13 * q.lod * t.sx ? 0 : d < 45 * q.lod * t.sx ? 1 : 2].add(t); continue; }
    if (d > L1 * (.88 + .24 * t.ph)) { S.card[0].add(t, 1, t.kind ??= CARDS.indexOf(t.type)); continue; } s[d < L0 && s[0].n < s[0].max ? 0 : 1].add(t); } }
  for (const t in S) for (const s of S[t]) s.end();
  if (view !== 'main') return; const [f0, f1] = sets.feather, e = cam.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10], cone = Math.cos(Math.min(1.5, Math.atan(Math.hypot(1, cam.aspect) * Math.tan(cam.fov * Math.PI / 360)))) ; f0.begin(); f1.begin();
  if (!q.plain) for (const t of W.ice || []) { const dx = t.x - P.x, dy = t.y - P.y, dz = t.z - P.z, d = Math.hypot(dx, dy, dz); if (d > 1.2 && dx * fx + dy * fy + dz * fz < (d - .4) * cone - .4) continue; (d < 4.5 * Math.min(1, q.lod) ? f0 : f1).add(t); } f0.end(); f1.end();
}
export function cullShadow(center, R, eye) { // casters around a light: real branches near the viewer, simple shapes further out
  const S = sets.shadow; for (const t in S) S[t][0].begin(); const near = R < 110;
  for (const c of W.cells) { if (Math.hypot(c.x - center.x, c.z - center.z) - c.r > R) continue; const close = near || Math.hypot(c.x - eye.x, c.z - eye.z) < 55; for (const t of c.items) { if (t.type === 'shrub') { if (near) S.shrub[0].add(t); } else if (!close && WIDE[t.type]) S.cone[0].add(t, WIDE[t.type]); else S[t.type][0].add(t); } } for (const t in S) S[t][0].end();
}
export function shadowVisible(v) { for (const t in sets.shadow) { const s = sets.shadow[t][0]; s.m.visible = v && s.n > 0; } }
export function cover(p, q) { // where rime crystals stand around the viewer; cull() picks the ones in view
  if (Math.hypot(p.x - W.cx, p.z - W.cz) < 2.5) return; W.cx = p.x; W.cz = p.z; const L = W.ice = [], st = .42 / Math.sqrt(q.cover), R = 13, wa = Math.atan2(U.uWind.value.y, U.uWind.value.x);
  for (let i = Math.floor((p.x - R) / st); i < (p.x + R) / st; i++) for (let j = Math.floor((p.z - R) / st); j < (p.z + R) / st; j++) { const h = hash(i, j), h2 = hash(j + 311, i - 97), x = (i + h) * st, z = (j + h2) * st, d = Math.hypot(x - p.x, z - p.z); if (d > R) continue; const rm = rimeAt(x, z); if (rm < .32 + h * .55 || Math.abs(T.roadD(x, z)) < 4) continue; const e = smooth(R, R * .75, d), sc = (.09 + .15 * h2 * h2) * (.6 + rm * .7) * e; L.push({ x, y: T.h(x, z) + .012, z, rot: -wa + (h - .5) * 1.3 + Math.PI, sx: sc, sy: sc * (.6 + h * .5), tint: 0, ph: 0 }); }
}
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------- log cabin ----------
let logMat, plankMat, slabMat, glassMat, lampMat;
function cabinMesh(c) {
  logMat ||= patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'log', lift: .006, vpars: 'varying vec3 vO,vNO;', fpars: 'varying vec3 vO,vNO;', v: [['#include <begin_vertex>', '#include <begin_vertex>\n vO=position; vNO=normal;']], f: [['#include <normal_fragment_maps>', `float ln=texture2D(uNoise,vec2(vO.x+vO.z,vO.y*9.)*vec2(.22,.5)).x, l2=texture2D(uNoise,vec2(vO.x+vO.z,vO.y*5.)*vec2(1.1,3.)).y; diffuseColor.rgb*=.45+.95*ln*l2*1.7; vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); float sn=smoothstep(.72,.9,wn.y+(l2-.5)*.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.9),sn*.9); normal=normalize(normal+(l2-.5)*.35);`]] });
  slabMat ||= patch(new THREE.MeshLambertMaterial({ color: 0xe0e6ee }), { key: 'slab', lift: .008, f: [['#include <normal_fragment_maps>', 'float k1=texture2D(uNoise,vW.xz*.4).x, k2=texture2D(uNoise,vW.zx*1.3+vW.y).y; normal=normalize(normal+vec3(k1-.5,k2-.5,k1-k2)*.35);']] });
  glassMat ||= patch(new THREE.MeshLambertMaterial({ color: 0x0b0f14, transparent: true, opacity: .62 }), { key: 'glass' }); lampMat ||= patch(new THREE.MeshLambertMaterial({ color: 0x120a04, emissive: 0xff8a2e, emissiveIntensity: .55 }), { key: 'lamp' });
  const g = new THREE.Group(); g.position.set(c.x, c.y, c.z); g.rotation.y = c.rot; const r = rng(c.seed), { w, d, h } = c, D = .23, rows = Math.round(h / (D * .92)); c.boxes = []; const P = [], col = [], nn = [], id = [];
  const push = (geo, m, tint) => { geo.applyMatrix4(m); const o = P.length / 3; P.push(...geo.attributes.position.array); nn.push(...geo.attributes.normal.array); for (let i = 0; i < geo.attributes.position.count; i++) col.push(...tint); for (const i of geo.index.array) id.push(i + o); };
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(1, 1, 1));
  const tint = () => { const v = r.range(.8, 1.15); return [.20 * v, .145 * v, .105 * v]; }, log = (x0, x1, y, z, axis) => { const L = x1 - x0; if (L < .05) return; const geo = new THREE.CylinderGeometry(D / 2 * r.range(.94, 1.06), D / 2 * r.range(.94, 1.06), L, 9, 1); push(geo, axis === 'x' ? M((x0 + x1) / 2, y, z, 0, 0, Math.PI / 2) : M(z, y, (x0 + x1) / 2, Math.PI / 2, 0, 0), tint()); };
  // openings: door in the front wall, windows front/back/side
  const door = { a: w * .12, b: w * .12 + .95, lo: 0, hi: 1.95 }, wf = { a: -w * .33, b: -w * .33 + .9, lo: 1.0, hi: 1.7 }, wb = { a: -.5, b: .5, lo: 1.0, hi: 1.65 }, ws = { a: -.45, b: .45, lo: 1.0, hi: 1.65 };
  const wall = (len, holes, zz, axis) => { const e = len / 2 + .22; for (let i = 0; i < rows; i++) { const y = D * .5 + i * D * .92 + (axis === 'z' ? D * .46 : 0); let s = [[-e, e]]; for (const o of holes) if (y > o.lo - .02 && y < o.hi) s = s.flatMap(([a, b]) => [[a, Math.min(b, o.a)], [Math.max(a, o.b), b]]).filter(([a, b]) => b - a > .05); for (const [a, b] of s) log(a, b, y, zz, axis); }
    let xs = [-len / 2, len / 2]; for (const o of holes) xs.push(o.a, o.b); xs = [...new Set(xs)].sort((a, b) => a - b); for (let i = 0; i < xs.length - 1; i++) { const m = (xs[i] + xs[i + 1]) / 2, o = holes.find(o => m > o.a && m < o.b), seg = o ? [[0, o.lo], [o.hi, h]] : [[0, h]]; for (const [lo, hi] of seg) if (hi - lo > .05) c.boxes.push(axis === 'x' ? [xs[i], lo, zz - D / 2, xs[i + 1], hi, zz + D / 2] : [zz - D / 2, lo, xs[i], zz + D / 2, hi, xs[i + 1]]); } };
  wall(w, [door, wf], d / 2, 'x'); wall(w, [wb], -d / 2, 'x'); wall(d, [ws], w / 2, 'z'); wall(d, [], -w / 2, 'z');
  const box = (x, y, z, sx, sy, sz, t, rx = 0, ry = 0, rz = 0) => push(new THREE.BoxGeometry(sx, sy, sz), M(x, y, z, rx, ry, rz), t || tint());
  // floor, gables, rafters, door ajar, frames, bench, stove, chimney, woodpile
  box(0, .02, 0, w, .08, d, [.12, .09, .07]); const rise = d * .36, pitch = Math.atan2(rise, d / 2), sl = Math.hypot(rise, d / 2) + .55;
  for (const s of [-1, 1]) for (let i = 0; i < Math.round(rise / .2); i++) { const y = h + .1 + i * .2, hw = (1 - (i + .4) / (rise / .2)) * d / 2; box(s * w / 2, y, 0, .06, .21, hw * 2); }
  c.roof = { h: h + .05, rise, d, w: w + .9, pitch };
  for (const s of [-1, 1]) { box(0, h + rise / 2 - .08, s * (d / 4 + .10), w + .9, .07, sl, [.11, .08, .06], s * pitch); for (let i = 0; i < 5; i++) box(-w / 2 + i * w / 4, h + rise / 2 - .16, s * (d / 4 + .1), .1, .12, sl - .1, null, s * pitch); }
  box(door.b + .38, .98, d / 2 + .36, .9, 1.9, .05, [.17, .12, .08], 0, -1.15);
  for (const o of [wf]) for (const [x, y, sx, sy] of [[(o.a + o.b) / 2, o.lo - .04, 1.06, .08], [(o.a + o.b) / 2, o.hi + .04, 1.06, .08], [o.a, (o.lo + o.hi) / 2, .07, .7], [o.b, (o.lo + o.hi) / 2, .07, .7], [(o.a + o.b) / 2, (o.lo + o.hi) / 2, .04, .7]]) box(x, y, d / 2 + .1, sx, sy, .08, [.24, .18, .13]);
  box(-w * .28, .45, -d / 2 + .5, 1.7, .06, .6, [.2, .15, .1]); box(w / 2 - .6, .45, -d / 2 + .55, .55, .85, .5, [.03, .03, .032]); push(new THREE.CylinderGeometry(.08, .08, h + rise + .5, 8), M(w / 2 - .6, (h + rise + .5) / 2 + .6, -d / 2 + .55), [.03, .03, .032]);
  for (let i = 0; i < 26; i++) push(new THREE.CylinderGeometry(.07, .07, .42, 6), M(-w / 2 - .35 - (i % 2) * .05, .08 + Math.floor(i / 7) * .14, -d / 2 + .3 + (i % 7) * .16, 0, 0, Math.PI / 2), [.26, .19, .13]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(id); const m = new THREE.Mesh(geo, logMat); m.castShadow = m.receiveShadow = true; g.add(m);
  // roof snow: a thick soft slab with sagging, overhanging edges
  for (const s of [-1, 1]) { const nx = 34, nz = 14, pg = new THREE.PlaneGeometry(1, 1, nx, nz), p = pg.attributes.position, nz2 = makeNoise(c.seed + s + 5); for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i) + .5, ex = Math.min(u, 1 - u) * (w + 1.0), ez = (1 - v) * sl; const th = .36 * Math.min(1, Math.sqrt(Math.max(0, ex) / .22)) * Math.min(1, Math.sqrt(Math.max(0, ez) / .3)) + .05 * nz2(u * 5, v * 3 + s * 7); const x = (u - .5) * (w + 1.02), t = v * (sl + .06), y0 = h + rise + .06 - Math.sin(pitch) * t, z0 = s * Math.cos(pitch) * t; p.setXYZ(i, x + .05 * nz2(v * 6, u), y0 + th + (ex < .01 ? -.1 : 0) - (ez < .01 ? .12 : 0), z0 + s * th * .25); } if (s > 0) { const a = pg.index.array; for (let i = 0; i < a.length; i += 3)[a[i], a[i + 1]] = [a[i + 1], a[i]]; } pg.computeVertexNormals(); const na = pg.attributes.normal; if (na.getY(20) < 0) for (let i = 0; i < na.count; i++) na.setXYZ(i, -na.getX(i), -na.getY(i), -na.getZ(i)); const sm = new THREE.Mesh(pg, slabMat); sm.material.side = THREE.DoubleSide; sm.castShadow = sm.receiveShadow = true; g.add(sm); }
  for (const [o, z, ax] of [[wf, d / 2, 0], [wb, -d / 2, 0], [ws, w / 2, 1]]) { const pm = new THREE.Mesh(new THREE.PlaneGeometry(.9, .68), glassMat); if (ax) { pm.position.set(z, 1.33, 0); pm.rotation.y = Math.PI / 2; } else pm.position.set((o.a + o.b) / 2, 1.33, z); pm.material.side = THREE.DoubleSide; if (o !== wb) g.add(pm); }
  if (c.lamp) { const l = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), lampMat); l.position.set(-w * .2, 1.5, 0); g.add(l); }
  g.updateMatrixWorld(true); c.cos = Math.cos(c.rot); c.sin = Math.sin(c.rot); return g;
}
export const toCabin = (c, x, z) => { const X = x - c.x, Z = z - c.z; return [X * c.cos - Z * c.sin, X * c.sin + Z * c.cos]; };
export const fromCabin = (c, x, z) => [c.x + x * c.cos + z * c.sin, c.z - x * c.sin + z * c.cos];

// ---------- queries ----------
function* cellsAlong(ax, az, bx, bz) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 10) + 1, seen = new Set(); if (!(n < 400)) return; for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const k = key(x + p * 5, z + q * 5); if (seen.has(k)) continue; seen.add(k); const c = W.grid.get(k); if (c) yield c; } } }
// All solid intervals on a segment a→b (arrays). Returns sorted [{t, len, mat, n, o}] with t in 0..1 along the segment.
export function solids(a, b, out = []) {
  out.length = 0; const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), A = dx * dx + dz * dz;
  for (const c of cellsAlong(a[0], a[2], b[0], b[2])) {
    for (const t of c.t) { if (!t.tr) continue; const ox = a[0] - t.x, oz = a[2] - t.z, B = ox * dx + oz * dz, C = ox * ox + oz * oz, test = (R) => { const D = B * B - A * (C - R * R); if (D < 0 || A < 1e-12) return null; const s = Math.sqrt(D); return [(-B - s) / A, (-B + s) / A]; };
      let h = test(t.tr * 1.05); if (h && h[1] > 0 && h[0] < 1) { const y = a[1] + dy * Math.max(0, h[0]) - t.y, f = 1 - y / t.h; if (y > -.3 && f > .02) { const R = t.tr * Math.max(.2, f); h = test(R); if (h && h[1] > 0 && h[0] >= 0 && h[0] < 1) out.push({ t: h[0], len: (h[1] - h[0]) * L, mat: 'wood', n: norm2(ox + dx * h[0], oz + dz * h[0]), o: t }); } }
      h = test(t.cr); if (h && h[0] >= 0 && h[0] < 1) { const y = a[1] + dy * h[0] - t.y; if (y > t.h * .06 && y < t.h) { const rr = t.cr * (1 - y / t.h); const k = test(rr); if (k && k[0] >= 0 && k[0] < 1) out.push({ t: k[0], len: Math.min(.12, (k[1] - k[0]) * L * .03), mat: 'branch', n: [0, 1, 0], o: t }); } } }
    for (const t of c.r) { const ox = a[0] - t.x, oy = (a[1] - t.y) / .72, oz = a[2] - t.z, ey = dy / .72, AA = A + ey * ey, B = ox * dx + oy * ey + oz * dz, C = ox * ox + oy * oy + oz * oz - t.R * t.R * .92, D = B * B - AA * C; if (D < 0) continue; const s = Math.sqrt(D), u = (-B - s) / AA; if (u >= 0 && u < 1) { const n = [ox + dx * u, (oy + ey * u) / .72, oz + dz * u], l = Math.hypot(...n); out.push({ t: u, len: 2 * s / AA * L, mat: 'rock', n: n.map(v => v / l), o: t }); } }
  }
  for (const c of W.cabins) { const [ax, az] = toCabin(c, a[0], a[2]), [bx, bz] = toCabin(c, b[0], b[2]); if (Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) > L + 8) continue; const p = [ax, a[1] - c.y, az], d = [bx - ax, dy, bz - az];
    for (const q of c.boxes) { let t0 = -1e9, t1 = 1e9, ax_ = 0; for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-9) { if (p[i] < q[i] || p[i] > q[i + 3]) { t0 = 1; t1 = 0; break; } continue; } let u = (q[i] - p[i]) / d[i], v = (q[i + 3] - p[i]) / d[i]; if (u > v) [u, v] = [v, u]; if (u > t0) { t0 = u; ax_ = i; } t1 = Math.min(t1, v); } if (t0 < t1 && t0 >= 0 && t0 < 1) { const n = [0, 0, 0]; n[ax_] = -Math.sign(d[ax_]); out.push({ t: t0, len: (t1 - t0) * L, mat: 'wood', n: [n[0] * c.cos + n[2] * c.sin, n[1], -n[0] * c.sin + n[2] * c.cos], o: c }); } }
    const R = c.roof, f = t => { const z = p[2] + d[2] * t, y = p[1] + d[1] * t; return y - (R.h + R.rise * (1 - Math.abs(z) / (R.d / 2))); }; const f0 = f(0), f1 = f(1); if (f0 * f1 < 0) { let u = 0, v = 1; for (let i = 0; i < 14; i++) { const m = (u + v) / 2; if (f(m) * f0 < 0) v = m; else u = m; } const x = p[0] + d[0] * v, z = p[2] + d[2] * v; if (Math.abs(x) < R.w / 2 && Math.abs(z) < R.d / 2 + .5) out.push({ t: v, len: .3, mat: 'wood', n: [0, 1, 0], o: c, roof: 1 }); } }
  return out.sort((x, y) => x.t - y.t);
}
const norm2 = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, 0, z / l]; };
// How much of a sight line survives branches, brush and trunks (1 = clear).
export function clarity(a, b) {
  let v = 1; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, A = dx * dx + dz * dz, L = Math.sqrt(A) || 1;
  for (const c of cellsAlong(a.x, a.z, b.x, b.z)) { for (const t of c.t) { const u = clamp(((t.x - a.x) * dx + (t.z - a.z) * dz) / A), px = a.x + dx * u - t.x, pz = a.z + dz * u - t.z, y = a.y + dy * u - t.y, dd = Math.hypot(px, pz); if (y < 0 || y > t.h || u * L < 1.6) continue; if (t.type === 'shrub') { if (dd < t.cr) v *= .62; } else { if (dd < t.tr * 1.2) return 0; if (y > t.h * .07) { const R = t.cr * (1 - y / t.h); if (dd < R) v *= t.type === 'birch' ? .72 : lerp(.05, .6, dd / R); } } if (v < .03) return 0; }
    for (const t of c.r) { const u = clamp(((t.x - a.x) * dx + (t.z - a.z) * dz) / A), px = a.x + dx * u - t.x, pz = a.z + dz * u - t.z, y = (a.y + dy * u - t.y) / .72; if (px * px + pz * pz + y * y < t.R * t.R * .85) return 0; } }
  for (const c of W.cabins) if (Math.hypot(c.x - (a.x + b.x) / 2, c.z - (a.z + b.z) / 2) < L / 2 + 6) { const h = solids([a.x, a.y, a.z], [b.x, b.y, b.z]); if (h.some(s => s.o === c)) return 0; }
  return v;
}
// Push a standing body out of trunks, boulders and walls. Returns floor height inside cabins.
export function collide(p, R) {
  for (const c of cellsAlong(p.x, p.z, p.x, p.z)) { for (const t of c.t) if (t.tr) { const d = Math.hypot(p.x - t.x, p.z - t.z), m = R + t.tr; if (d < m && d > 1e-5) { p.x = t.x + (p.x - t.x) / d * m; p.z = t.z + (p.z - t.z) / d * m; } } for (const t of c.r) if (t.h > .45) { const d = Math.hypot(p.x - t.x, p.z - t.z), m = R + t.R * .82; if (d < m && d > 1e-5) { p.x = t.x + (p.x - t.x) / d * m; p.z = t.z + (p.z - t.z) / d * m; } } }
  let floor = -1e9; for (const c of W.cabins) { let [x, z] = toCabin(c, p.x, p.z); if (Math.abs(x) > c.w || Math.abs(z) > c.d) continue; for (const b of c.boxes) { if (b[1] > 1.2 || b[4] < .5) continue; const nx = clamp(x, b[0], b[3]), nz = clamp(z, b[2], b[5]), dx = x - nx, dz = z - nz, d = Math.hypot(dx, dz); if (d < R) { if (d < 1e-5) { z += R; } else { x = nx + dx / d * R; z = nz + dz / d * R; } } } if (Math.abs(x) < c.w / 2 && Math.abs(z) < c.d / 2) floor = c.y + .06; [p.x, p.z] = fromCabin(c, x, z); }
  return floor;
}
export const insideCabin = (x, z) => W.cabins.find(c => { const [a, b] = toCabin(c, x, z); return Math.abs(a) < c.w / 2 && Math.abs(b) < c.d / 2; });
