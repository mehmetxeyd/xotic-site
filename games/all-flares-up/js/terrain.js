// The battlefield: a seeded height field (two hills, one winding valley), its snow shader, a fine
// displaced patch around the camera, distant ridgelines, and the maps that remember footprints and blood.
import { THREE, U, G, GLSL, patch, clamp, lerp, smooth, rng, makeNoise, V3, WORLD, CELL, NV, HALF } from './core.js';

export const T = { H: null, h, normal, slope, ray, los };

function h(x, z) {
  const fx = clamp((x + HALF) / CELL, 0, NV - 1.001), fz = clamp((z + HALF) / CELL, 0, NV - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, H = T.H, k = j * NV + i;
  return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + NV] * (1 - u) + H[k + NV + 1] * u) * v;
}
function normal(x, z, o = V3()) { const e = 1; return o.set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize(); }
function slope(x, z) { const e = 1.5; return Math.hypot(h(x + e, z) - h(x - e, z), h(x, z + e) - h(x, z - e)) / (2 * e); }
// March a segment; returns the distance to the snow surface or Infinity.
function ray(ox, oy, oz, dx, dy, dz, max) {
  let t = 0, py = oy - h(ox, oz); if (py < 0) return 0;
  while (t < max) {
    const st = Math.max(.6, Math.min(6, py * .45)), t2 = Math.min(max, t + st), y = oy + dy * t2 - h(ox + dx * t2, oz + dz * t2);
    if (y < 0) { let a = t, b = t2; for (let i = 0; i < 10; i++) { const m = (a + b) / 2; if (oy + dy * m - h(ox + dx * m, oz + dz * m) < 0) b = m; else a = m; } return b; }
    t = t2; py = y; if (t >= max) break;
  }
  return Infinity;
}
function los(a, b) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); return ray(a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - .3; }

export function generate(seed) {
  const r = rng(seed), n = makeNoise(seed ^ 0x51ab), rot = r() * Math.PI * 2, c = Math.cos(rot), s = Math.sin(rot);
  const p1 = r() * 9, p2 = r() * 9, A = [r.range(78, 112), r.range(78, 112)], W = [r.range(230, 300), r.range(230, 300)], vw = r.range(26, 40), bend = r.range(34, 62);
  const o1 = r() * 90, o2 = r() * 90;
  // valley frame: w runs along the valley, d is the signed distance from its winding centre line
  const curve = w => bend * Math.sin(w * .0058 + p1) + 24 * Math.sin(w * .0141 + p2);
  T.axis = { x: s, z: c }; // sunset lies down the valley
  T.toValley = (x, z) => { const u = x * c - z * s, w = x * s + z * c; return [u - curve(w), w]; };
  T.fromValley = (d, w) => { const u = d + curve(w); return [u * c + w * s, -u * s + w * c]; };
  const height = (x, z) => {
    const [d, w] = T.toValley(x, z), rad = Math.hypot(x, z), k = d < 0 ? 0 : 1;
    const e = Math.max(0, Math.abs(d) - vw - 10 * n(w * .012, 3.3 + k * 7)), up = 1 - Math.exp(-Math.pow(e / W[k] * 1.55, 1.45));
    let y = A[k] * up * (1 + .28 * n(w * .0042 + o1, k * 5 + 1.7));
    y += up * (30 * (n.ridge(x * .0042 + o1, z * .0042 + o2, 4) - .45) + 7 * n.fbm(x * .019 + o2, z * .019, 3));
    y += (1.6 + 2.6 * up) * n.fbm(x * .033, z * .033 + o1, 3) + .55 * n(x * .11, z * .11) + .16 * n(x * .31, z * .31);
    const kn = Math.max(0, n(x * .021 + 40, z * .021) - .28); y += kn * 15 * (1 - up);            // knolls on the valley floor
    if (rad > 480) { // far country: ranges that open up toward the sunset so the sun can sit on the horizon
      const f = smooth(480, 2600, rad), sun = clamp(-(x * T.axis.x + z * T.axis.z) / rad), low = 1 - .8 * smooth(.45, .95, sun);
      y = lerp(y, 40 + 60 * (n.ridge(x * .0013 + 3, z * .0013, 3) - .3), smooth(480, 1100, rad) * .85);
      y += f * low * 520 * Math.pow(n.ridge(x * .00042 + o2, z * .00042 + o1, 3), 2.1) - f * 70 * (1 - low);
    }
    return y;
  };
  T.height = height; T.seed = seed;
  const H = T.H = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) H[j * NV + i] = height(i * CELL - HALF, j * CELL - HALF);
  // road: hugs the valley floor
  const ro = r.range(-9, 9); T.roadD = (x, z) => { const [d, w] = T.toValley(x, z); return d - ro - 7 * Math.sin(w * .02 + p2); };
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const x = i * CELL - HALF, z = j * CELL - HALF, d = Math.abs(T.roadD(x, z)); if (d < 9) { const k = smooth(9, 2.6, d); const [, w] = T.toValley(x, z), [cx, cz] = T.fromValley(ro + 7 * Math.sin(w * .02 + p2), w); H[j * NV + i] = lerp(H[j * NV + i], height(cx, cz) - .12, k * .85); } }
  T.rng = r; T.noise = n; T.minY = Math.min(...sample(H)); T.sunAz = Math.atan2(T.axis.x, T.axis.z);
  return T;
}
const sample = H => { const o = []; for (let i = 0; i < H.length; i += 97) o.push(H[i]); return o; };

// Level a pad for a cabin, blending into the hillside.
export function flatten(x, z, rIn, rOut) {
  const y = h(x, z), H = T.H;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - z); if (d < rOut) H[j * NV + i] = lerp(y, H[j * NV + i], smooth(rIn, rOut, d)); }
  return y;
}

// Bake normals, the horizon angle toward the sunset (so hills shade each other from the low sun) and masks.
export function bake() {
  const F = THREE.DataUtils.toHalfFloat, H = T.H, a = new Uint16Array(NV * NV * 4), b = new Uint16Array(NV * NV * 4), n = T.noise;
  const sx = -T.axis.x, sz = -T.axis.z;
  const hz = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j += 2) for (let i = 0; i < NV; i += 2) {
    const x = i * CELL - HALF, z = j * CELL - HALF, y = H[j * NV + i] + .25; let m = -.05;
    for (let d = 6; d < 760; d *= 1.17) { const X = x + sx * d, Z = z + sz * d, yy = Math.abs(X) < HALF && Math.abs(Z) < HALF ? h(X, Z) : T.height(X, Z); m = Math.max(m, (yy - y) / d); }
    for (let q = 0; q < 2 && j + q < NV; q++) for (let p = 0; p < 2 && i + p < NV; p++) hz[(j + q) * NV + i + p] = m;
  }
  T.rime = new Float32Array(NV * NV);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
    const k = j * NV + i, i0 = Math.max(0, i - 1), i1 = Math.min(NV - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NV - 1, j + 1);
    const dx = (H[j * NV + i1] - H[j * NV + i0]) / ((i1 - i0) * CELL), dz = (H[j1 * NV + i] - H[j0 * NV + i]) / ((j1 - j0) * CELL), l = 1 / Math.hypot(dx, 1, dz);
    let hs = 0, c = 0; for (const [p, q] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const I = i + p, J = j + q; if (I >= 0 && J >= 0 && I < NV && J < NV) { hs += hz[J * NV + I]; c++; } }
    const x = i * CELL - HALF, z = j * CELL - HALF, sl = Math.hypot(dx, dz);
    const alt = clamp((H[k] - T.minY) / 95), conv = (H[k] * 4 - H[j * NV + i1] - H[j * NV + i0] - H[j1 * NV + i] - H[j0 * NV + i]) * .5;
    const rime = clamp(alt * 1.15 - .25 + conv * .5 + .5 * n.fbm(x * .02, z * .02, 3));
    const rock = clamp((sl - .72) * 3 + .9 * n.fbm(x * .06, z * .06, 3) - .25);
    T.rime[k] = rime;
    a[k * 4] = F(-dx * l); a[k * 4 + 1] = F(-dz * l); a[k * 4 + 2] = F(hs / c); a[k * 4 + 3] = F(rime);
    b[k * 4] = F(clamp(T.roadD(x, z), -20, 20)); b[k * 4 + 1] = F(rock); b[k * 4 + 2] = F(clamp(.5 + .8 * n.fbm(x * .013 + 9, z * .013, 3))); b[k * 4 + 3] = F(0);
  }
  const mk = (d, fmt, ty) => { const t = new THREE.DataTexture(d, NV, NV, fmt, ty); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  U.uTerr.value?.dispose(); U.uTerrB.value?.dispose(); U.uHeight.value?.dispose();
  U.uTerr.value = mk(a, THREE.RGBAFormat, THREE.HalfFloatType); U.uTerrB.value = mk(b, THREE.RGBAFormat, THREE.HalfFloatType);
  const t = new THREE.DataTexture(H, NV, NV, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; U.uHeight.value = t;
}
export const rimeAt = (x, z) => T.rime[clamp(Math.round((z + HALF) / CELL), 0, NV - 1) * NV + clamp(Math.round((x + HALF) / CELL), 0, NV - 1)];

// ---- snow shading, shared by the coarse mesh, the near patch and the far ridges ----
// SNOW 2: underfoot and nearby, with prints, rime and sparkle. SNOW 1: further off, where those are smaller than
// a pixel. SNOW 0: the country outside the map. Each strength only looks up what can still be seen.
const SNOW_PARS = /* glsl */`
uniform float uZoom; vec3 snowN; float snowSpark, bloodA, trackA, rimeA, cavA, snowHz;
vec2 rotv(vec2 p,vec2 r){ return vec2(r.x*p.x-r.y*p.y,r.y*p.x+r.x*p.y); } // r = (cos, sin)
`;
const snowNormal = /* glsl */`
{
  vec2 P=vW.xz; float dist=length(vW-cameraPosition), dz=dist*uZoom; trackA=bloodA=0.; float rut=0.;
#if SNOW>0
  const float inW=1.; vec4 ta=texture2D(uTerr,terrUV(P)), tb=texture2D(uTerrB,terrUV(P)); snowHz=ta.z;
  vec3 N=normalize(vec3(ta.x,sqrt(max(.01,1.-ta.x*ta.x-ta.y*ta.y)),ta.y)); rimeA=ta.w;
#else
  float inW=step(max(abs(P.x),abs(P.y)),${HALF}.); vec4 tb=vec4(20.,0.,0.,0.); vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); if(N.y<0.)N=-N; rimeA=.6;
#endif
  vec2 wi=vec2(uWind.x,-uWind.y), w2=rotv(wi,vec2(.939373,.342898)), w3=rotv(wi,vec2(.980067,-.198669));
  float rA=mix(.22,1.,smoothstep(.15,.75,rimeA)), road=smoothstep(3.4,2.2,abs(tb.x)); rA*=1.-road*.75;
  vec4 d3=texture2D(uDetail,rotv(P,w3)/41.); vec2 g=rotv((d3.xy-.5)*4.,vec2(w3.x,-w3.y))*.28; cavA=1.;
#if SNOW>0
  { vec4 d2=texture2D(uDetail,rotv(P,w2)/9.7+.37); g+=rotv((d2.xy-.5)*4.,vec2(w2.x,-w2.y))*(.30+.35*rA); }
  vec4 wt=texture2D(uWorldTrail,P/${WORLD}.+.5); trackA=wt.r*.85; bloodA=wt.g; // tracks seen across the valley
#endif
#if SNOW>1
  { float k=smoothstep(64.,40.,dz); vec4 d1=texture2D(uDetail,rotv(P,wi)/2.4); g+=rotv((d1.xy-.5)*4.,vec2(wi.x,-wi.y))*rA*.95*k; cavA=mix(1.,.62+.76*d1.w,rA*k); }
  if(road>0.) rut=smoothstep(.24,.1,abs(abs(tb.x)-.82)); // tyre ruts along the valley road
  vec2 tu=(P-uTrailRect.xy)/uTrailRect.z; // footprints: a fine map near the camera, read only where the coarse one has something
  if(tu.x>0.&&tu.y>0.&&tu.x<1.&&tu.y<1.){ float edge=smoothstep(.5,.46,max(abs(tu.x-.5),abs(tu.y-.5)));
    if(wt.r+wt.g>.002){ float e=uTrailRect.w; vec4 t0=textureLod(uTrail,tu,0.);
      vec2 tg=vec2(textureLod(uTrail,tu+vec2(e,0.),0.).r-textureLod(uTrail,tu-vec2(e,0.),0.).r,textureLod(uTrail,tu+vec2(0.,e),0.).r-textureLod(uTrail,tu-vec2(0.,e),0.).r);
      g=mix(g,g*.35,t0.r*edge); g-=tg*edge*.17/(2.*e*uTrailRect.z)*.9; trackA=mix(trackA,t0.r*.55,edge); bloodA=mix(bloodA,t0.g,edge); }
    else { trackA*=1.-edge; bloodA*=1.-edge; } }
#endif
  trackA=max(trackA,rut*.5);
  g*=mix(1.,.55,smoothstep(40.,500.,dist));
  snowN=normalize(vec3(N.x-g.x*N.y,N.y,N.z-g.y*N.y));
  // colour: bright, faintly blue in the hollows, rock and heather showing where the wind has scoured
  float n1=texture2D(uNoise,P/37.).x, n2=texture2D(uNoise,P/5.3).y;
  vec3 sn=vec3(.86,.885,.92)*(.90+.12*n1); sn*=mix(vec3(.80,.86,.95),vec3(1.),clamp(cavA,0.,1.));
  sn=mix(sn,vec3(.60,.66,.76),trackA*.55);
  float bare=smoothstep(.50,.72,tb.y+.35*(n2-.5))*inW; sn=mix(sn,vec3(.055,.05,.048)*(.6+n2),bare*.92);
  float scrub=smoothstep(.60,.72,n2+.25*(n1-.5))*smoothstep(130.,420.,dist)*.55; // unresolvable brush on far slopes
#if SNOW==0
  if(inW<.5){ float sl=1.-N.y; float w=texture2D(uNoise,P/900.).x+.5*texture2D(uNoise,P/160.).y; scrub=smoothstep(.34,.72,w*.62+sl*.6+.12-vW.y*.0011)*.97; }
#endif
  sn=mix(sn,vec3(.035,.030,.034),scrub*(1.-road)*(inW<.5?1.:.8));
  vec3 bl=mix(vec3(.42,.012,.010),vec3(.10,.004,.004),smoothstep(.45,1.,bloodA)); sn=mix(sn,bl,smoothstep(.04,.35,bloodA));
  diffuseColor.rgb=sn; normal=normalize((viewMatrix*vec4(snowN,0.)).xyz);
  // sparkle: sparse mirror facets that flash as the eye moves
  float sp=0.;
#if SNOW>1
  if(dist<34.){ vec2 q=P*(dist<9.?95.:42.); vec2 c=floor(q); vec4 r=textureLod(uNoise,(c+.5)/256.,0.);
    vec4 r2=textureLod(uNoise,(c.yx+37.5)/256.,0.); vec3 fn=normalize(vec3(r.z-.5,.55,r2.z-.5));
    float on=step(.972,fract(r.z*7.13+r2.z*3.7)); vec3 L=normalize(uFlareC.x>0.001?uFlareP-vW:uSunDir+vec3(0.,.1,0.));
    vec3 Hh=normalize(L+normalize(cameraPosition-vW)); sp=on*pow(max(dot(fn,Hh),0.),70.)*smoothstep(.75,.25,length(fract(q)-.5))*smoothstep(34.,12.,dist); }
#endif
  snowSpark=sp*(1.-bare);
}`;
function snowMaterial(o = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const n = o.snow ?? 2;
  patch(m, {
    key: 'snow' + (o.key || ''), defs: { SNOW: n }, sun: n ? 'smoothstep(snowHz-.014,snowHz+.014,uSunSin)' : null, uniforms: { uHeight: U.uHeight }, vpars: o.vpars, fpars: SNOW_PARS,
    v: o.v, f: [
      ['#include <normal_fragment_maps>', snowNormal],
      // light scatters through snow: wrap the diffuse term and let shadows glow a little
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse*=mix(.86,1.08,clamp(cavA,0.,1.)); reflectedLight.indirectDiffuse*=clamp(cavA,.55,1.12)*(1.-trackA*.18);
        reflectedLight.directDiffuse+=snowSpark*reflectedLight.directDiffuse*(uSunSin>1.&&uFlareC.x<.001?9.:26.);`]],
  });
  return m;
}

let group, patchMesh, tiles = []; const near = { x: 1e9, z: 1e9 };
// keep the fine patch around the viewer, moving in whole ground cells
export function centre(x, z) { if (Math.abs(x - near.x) > 1.2 || Math.abs(z - near.z) > 1.2) { near.x = U.uPatch.value.x = Math.round(x / CELL) * CELL; near.z = U.uPatch.value.y = Math.round(z / CELL) * CELL; } }
// tile index at a coarser step; edges keep every vertex so neighbours of any detail meet without cracks
function stitched(S, st) { const id = [], at = (i, j) => j * (S + 1) + i; for (let j = 0; j < S; j += st) for (let i = 0; i < S; i += st) { const P = [], run = (x, y, dx, dy, edge) => { for (let k = 0; k < st; k += edge ? 1 : st) P.push(at(x + dx * k, y + dy * k)); }; run(i, j, 0, 1, i === 0); run(i, j + st, 1, 0, j + st === S); run(i + st, j + st, 0, -1, i + st === S); run(i + st, j, -1, 0, j === 0); if (P.length === 4) id.push(P[0], P[1], P[3], P[3], P[1], P[2]); else { const c = at(i + st / 2, j + st / 2); P.forEach((p, k) => id.push(c, p, P[(k + 1) % P.length])); } } return new THREE.BufferAttribute(new Uint16Array(id), 1); }
const TS = 64, TR = TS * CELL / 2; // one tile: 64 cells, 128 m
let ox = 1e9, oz = 1e9, ring = [];
export const view = (name, zoom, plain) => { patchMesh.visible = !plain; U.uPatch.value.z = name === 'main' && !plain ? T.half : 0; U.uZoom.value = zoom; };
const wrap = a => ((a % 6.28319) + 9.42478) % 6.28319 - 3.14159;
// Ground detail for both views. views: per camera its heading and half of what it sees sideways, or null.
export function lod(p, k1, k2, q, views) {
  if (Math.hypot(p.x - ox, p.z - oz) > 6) { ox = p.x; oz = p.z; for (const t of tiles) t.o = Math.hypot(t.x - ox, t.z - oz); [...tiles].sort((a, b) => a.o - b.o).forEach((t, i) => { t.m[0].renderOrder = t.m[1].renderOrder = 6 + i * .1; }); } // nearest ground first: hidden slopes are never shaded
  const lv = d => d < 26 * q ? 0 : d < 62 * q ? 1 : d < 150 * q ? 2 : d < 330 * q ? 3 : 4;
  for (const t of tiles) { const d = Math.hypot(Math.max(0, Math.abs(t.x - p.x) - TR), Math.max(0, Math.abs(t.z - p.z) - TR)); for (let v = 0; v < 2; v++) { const k = v ? k2 : k1, m = t.m[v]; if (k > 50) { m.visible = false; continue; } const l = lv(d * k); m.visible = true; if (m.lv !== l) { m.lv = l; m.geometry = t.g[l]; m.material = l < 2 ? build.tile : build.wide; } } }
  for (const s of ring) { // which slices of the far country lie ahead, seen from here
    const at = i => Math.atan2(p.x - s.pts[i][0], p.z - s.pts[i][1]), mid = at(0); let lo = 0, hi = 0; for (let i = 1; i < s.pts.length; i++) { const d = wrap(at(i) - mid); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    s.m.layers.mask = views.reduce((m, v, i) => { if (!v) return m; const d = wrap(mid - v.yaw), h = v.half + .06; return d + lo < h && d + hi > -h ? m | 2 << i : m; }, 0);
  }
}
export function build(scene, q) {
  if (group) { scene.remove(group); group.traverse(o => o.geometry?.dispose()); for (const t of tiles) for (const g of t.g) g.dispose(); }
  group = new THREE.Group(); group.matrixWorldAutoUpdate = false; scene.add(group); const still = m => { m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; group.add(m); return m; };
  const mat = build.mat ||= snowMaterial({ snow: 0 }), sink = [['#include <begin_vertex>', `vec3 transformed=position; { vec2 e=abs(position.xz-uPatch.xy); if(max(e.x,e.y)<uPatch.z-.5) transformed.y-=2.5; }`]];
  build.tile ||= snowMaterial({ key: 'tile', snow: 2, v: sink }); build.wide ||= snowMaterial({ key: 'wide', snow: 1, v: sink });
  // the playable square in frustum-culled tiles; every detail level shares one set of points
  const idx = [1, 2, 4, 8].map(st => stitched(TS, st)), S = TS; tiles = [];
  for (let tj = 0; tj < (NV - 1) / S; tj++) for (let ti = 0; ti < (NV - 1) / S; ti++) {
    const p = new Float32Array((S + 1) ** 2 * 3), nn = new Float32Array((S + 1) ** 2 * 3); let k = 0;
    for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++, k += 3) { const I = ti * S + i, J = tj * S + j; p[k] = I * CELL - HALF; p[k + 1] = T.H[J * NV + I]; p[k + 2] = J * CELL - HALF; nn[k + 1] = 1; }
    const pa = new THREE.BufferAttribute(p, 3), na = new THREE.BufferAttribute(nn, 3); let ball; const g = [0, 1, 1, 2, 3].map(l => { const h = new THREE.BufferGeometry(); h.setAttribute('position', pa); h.setAttribute('normal', na); h.setIndex(idx[l]); if (!ball) { h.computeBoundingSphere(); ball = h.boundingSphere; } h.boundingSphere = ball; return h; });
    tiles.push({ g, x: (ti + .5) * S * CELL - HALF, z: (tj + .5) * S * CELL - HALF, m: [1, 2].map(l => { const m = still(new THREE.Mesh(g[4], build.wide)); m.receiveShadow = true; m.layers.set(l); m.lv = 4; return m; }) });
  }
  // far country: a stretched ring around the playable square, in eight slices so only those ahead are drawn
  { const R = q.lod < .6 ? 120 : q.lod < 1.2 ? 176 : 240, pos = [], id = Array.from({ length: 8 }, () => []), w = t => { const a = Math.abs(t); return Math.sign(t) * (a < .4 ? a / .4 * (HALF - 3) : HALF - 3 + Math.pow((a - .4) / .6, 2.1) * 7600); };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) { const x = w(i / R * 2 - 1), z = w(j / R * 2 - 1), ins = Math.max(Math.abs(x), Math.abs(z)) < HALF; pos.push(x, T.height(x, z) - (ins ? .7 : .1), z); }
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const x = w((i + .5) / R * 2 - 1), z = w((j + .5) / R * 2 - 1); if (Math.max(Math.abs(x), Math.abs(z)) < HALF - 14) continue; const a = j * (R + 1) + i, b = a + 1, c = a + R + 1, d = c + 1; id[Math.floor((Math.atan2(-x, -z) / 6.28319 + 1) * 8 + .5) % 8].push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(id.flat()); g.computeVertexNormals();
    ring = id.map((ix, i) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', g.attributes.position); h.setAttribute('normal', g.attributes.normal); h.setIndex(ix); const m = still(new THREE.Mesh(h, mat)); m.frustumCulled = false; m.renderOrder = 80; m.layers.mask = 6;
      const pts = []; for (const e of [0, -.393, -.2, .2, .393]) { const a = i / 8 * 6.28319 + e, x = -Math.sin(a), z = -Math.cos(a), k = (HALF - 14) / Math.max(Math.abs(x), Math.abs(z)); pts.push([x * k, z * k], [x * 9000, z * 9000]); } return { m, pts }; }); }
  // near patch: real displacement for rime and footprints
  // Three nested squares, each twice as coarse as the one inside it. All points sit on the same grid as the
  // steps in which the patch follows the camera, so the ground never swims.
  { const f = q.fine, half = q.near[2], p = [], id = [], at = new Map(), v = (x, z) => { const k = Math.round(x / f) * 4096 + Math.round(z / f); let i = at.get(k); if (i === undefined) { at.set(k, i = p.length / 3); p.push(x, 0, z); } return i; };
    q.near.forEach((r, l) => { const c = f * 2 ** l, inner = l ? q.near[l - 1] : 0, n = Math.round(r / c), snap = (a, b) => l < 2 && Math.abs(a) === n && b % 2 ? b - Math.sign(b) : b; // the outer edge uses only the points its coarser neighbour has
      for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { if (Math.max(Math.abs((i + .5) * c), Math.abs((j + .5) * c)) < inner) continue; const P = (a, b) => v(snap(b, a) * c, snap(a, b) * c), a = P(i, j), b = P(i + 1, j), d = P(i, j + 1), e = P(i + 1, j + 1); if (a !== d && d !== b && a !== b) id.push(a, d, b); if (b !== d && d !== e && b !== e) id.push(b, d, e); } });
    const g = new THREE.BufferGeometry(), nn = new Float32Array(p.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setIndex(id);
    build.near ||= snowMaterial({
      key: 'near', vpars: `uniform highp sampler2D uHeight;
      float hTex(vec2 p){ vec2 f=clamp(p/${CELL}.+${(NV - 1) / 2}.,0.,${NV - 1}.-.001); ivec2 i=ivec2(f); vec2 u=f-vec2(i);
        return mix(mix(texelFetch(uHeight,i,0).r,texelFetch(uHeight,i+ivec2(1,0),0).r,u.x),mix(texelFetch(uHeight,i+ivec2(0,1),0).r,texelFetch(uHeight,i+ivec2(1,1),0).r,u.x),u.y); }`,
      v: [['#include <begin_vertex>', `vec3 transformed; { vec2 P=uPatch.xy+position.xz; float e=smoothstep(1.,.80,max(abs(position.x),abs(position.z))/uPatch.z);
        vec2 q=vec2(uWind.x*P.x+uWind.y*P.y,uWind.x*P.y-uWind.y*P.x)/2.4; float tb=abs(texture2D(uTerrB,terrUV(P)).x);
        float rA=mix(.22,1.,smoothstep(.15,.75,texture2D(uTerr,terrUV(P)).w)); float road=smoothstep(3.4,2.2,tb); rA*=1.-road*.75;
        float hh=(texture2D(uDetail,q).z-.2)*.085*rA; vec2 tu=(P-uTrailRect.xy)/uTrailRect.z; vec4 t=texture2D(uTrail,tu);
        hh=mix(hh,0.,t.r)-t.r*.17+t.b*.035*(1.-t.r);
        if(road>0.) hh-=smoothstep(.24,.1,abs(tb-.82))*.07;
        transformed=vec3(P.x,hTex(P)+hh*e-(1.-e)*.004,P.y); }`]]
    });
    patchMesh = new THREE.Mesh(g, build.near); patchMesh.frustumCulled = false; patchMesh.renderOrder = 5; patchMesh.receiveShadow = true; patchMesh.layers.set(1); /* the scope sees plain tiles instead, see view() */ T.half = half; ox = 1e9; still(patchMesh); near.x = 1e9; }
  T.group = group;
}

// ---- snow memory: every print and drop of blood is a stamp, kept for the whole match ----
export class SnowMemory {
  constructor(renderer, size) {
    this.r = renderer; this.size = size; // near map width in metres
    const o = { type: THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
    this.nearN = 1024; this.near = new THREE.WebGLRenderTarget(this.nearN, this.nearN, o); this.world = new THREE.WebGLRenderTarget(2048, 2048, o);
    this.cells = new Map(); this.queue = []; this.cx = this.cz = 1e9; this.count = 0;
    const N = this.max = 1024, g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
    g.setAttribute('a', this.a); g.setAttribute('b', this.b);
    this.m = new THREE.ShaderMaterial({
      uniforms: { rect: { value: new THREE.Vector4() }, far: { value: 0 }, uNoise: U.uNoise }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 a,b; uniform vec4 rect; uniform float far; varying vec2 u; varying vec4 vb; varying vec2 sd;
        void main(){ u=position.xy*1.35; vb=b; sd=a.xy; vec2 s=max(b.xy*1.35,vec2(far)); if(far>0.) u=position.xy; float c=cos(a.z),n=sin(a.z); vec2 p=position.xy*s; p=vec2(c*p.x+n*p.y,-n*p.x+c*p.y)+a.xy;
        gl_Position=vec4((p-rect.xy)/rect.z*2.-1.,0.,1.); }`,
      // b.z = kind: 0 boot, 1 blood, 2 drag/prone furrow, 3 hoof, 4 crater; b.w = strength
      fragmentShader: `uniform sampler2D uNoise; uniform float far; varying vec2 u; varying vec4 vb; varying vec2 sd;
        void main(){ float k=vb.z, w=vb.w, n=texture2D(uNoise,u*.21+sd*.37).y-.5; vec4 o=vec4(0.);
          if(far>0.){ float d=smoothstep(1.,.2,length(u)); o=k==1.?vec4(0.,d*w*.22,0.,0.):vec4(d*w*(k==3.?.45:.75),0.,0.,0.); }
          else if(k==1.){ float r=length(u)*(1.+n*1.5); o.g=smoothstep(1.,.45,r)*w; o.r=smoothstep(.7,.2,r)*.12*w; }
          else if(k==0.){ vec2 p=u; float wd=mix(.72,1.,smoothstep(-.3,.45,-p.y))*(1.-.18*smoothstep(.2,-.2,abs(p.y+.12)));
            float d=max(abs(p.x)/wd,abs(p.y)); d=max(d,length(vec2(p.x/wd,max(0.,abs(p.y)-.45)/.55))); d+=n*.16;
            float tread=.88+.12*step(.5,fract(p.y*4.5)); o.r=smoothstep(1.02,.80,d)*w*tread; o.b=smoothstep(1.35,1.02,d)*smoothstep(.7,1.,d)*w; }
          else if(k==3.){ float r=length(vec2(u.x,u.y)*vec2(1.,.8))+n*.2; o.r=smoothstep(1.,.6,r)*w; }
          else { float r=length(u)+n*.45; o.r=smoothstep(1.,.35,r)*w; o.b=smoothstep(1.35,.95,r)*smoothstep(.6,.95,r)*w; }
          gl_FragColor=o; }`
    });
    this.scene = new THREE.Scene(); const mesh = new THREE.Mesh(g, this.m); mesh.frustumCulled = false; this.scene.add(mesh); this.cam = new THREE.Camera();
    U.uTrail.value = this.near.texture; U.uWorldTrail.value = this.world.texture; U.uTrailRect.value.set(0, 0, size, 1 / this.nearN); this.clear(this.near); this.clear(this.world);
  }
  clear(rt) { const r = this.r, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(null); r.setClearColor(c, a); }
  reset() { this.cells.clear(); this.queue.length = 0; this.clear(this.near); this.clear(this.world); this.cx = 1e9; }
  // kind: see shader. half extents in metres, yaw in radians.
  stamp(x, z, yaw, hw, hl, kind, w = 1) {
    const s = [x, z, yaw, 0, hw, hl, kind, w], k = Math.floor(x / 8) * 4096 + Math.floor(z / 8); let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); if (c.length < 700) c.push(s); this.queue.push(s); this.count++;
  }
  draw(list, rt, far) {
    const u = this.m.uniforms; u.far.value = far; if (far) u.rect.value.set(-HALF, -HALF, WORLD, 0); else u.rect.value.set(this.cx - this.size / 2, this.cz - this.size / 2, this.size, 0);
    const ac = this.r.autoClear; this.r.autoClear = false; this.r.setRenderTarget(rt);
    for (let o = 0; o < list.length; o += this.max) { const n = Math.min(this.max, list.length - o); for (let i = 0; i < n; i++) { const s = list[o + i]; for (let k = 0; k < 4; k++) { this.a.array[i * 4 + k] = s[k]; this.b.array[i * 4 + k] = s[k + 4]; } } this.a.needsUpdate = this.b.needsUpdate = true; this.g.instanceCount = n; this.r.render(this.scene, this.cam); }
    this.r.setRenderTarget(null); this.r.autoClear = ac;
  }
  update(px, pz) {
    const st = CELL, x = Math.round(px / st) * st, z = Math.round(pz / st) * st;
    if (Math.abs(px - this.cx) > 4 || Math.abs(pz - this.cz) > 4) {
      this.cx = x; this.cz = z; U.uTrailRect.value.x = x - this.size / 2; U.uTrailRect.value.y = z - this.size / 2;
      this.clear(this.near); const l = [], R = this.size / 2 + 8;
      for (let i = Math.floor((x - R) / 8); i <= Math.floor((x + R) / 8); i++) for (let j = Math.floor((z - R) / 8); j <= Math.floor((z + R) / 8); j++) { const c = this.cells.get(i * 4096 + j); if (c) l.push(...c); }
      if (l.length) this.draw(l, this.near, 0); if (this.queue.length) this.draw(this.queue, this.world, .55); this.queue.length = 0; this.moved = true;
    } else if (this.queue.length) { this.draw(this.queue, this.near, 0); this.draw(this.queue, this.world, .55); this.queue.length = 0; }
  }
}
