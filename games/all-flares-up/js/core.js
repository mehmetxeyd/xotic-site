// Shared foundations: seeded randomness, noise, global shader uniforms and the material patcher
// that gives every surface the same wind, fog, sun-horizon shadowing and flare glow.
import * as THREE from '../lib/three.module.min.js';
export { THREE };

export const G = { settings: {}, actors: [], time: 0 };          // game registry
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f(); f.int = (a, b) => Math.floor(f.range(a, b + 1)); f.pick = a => a[Math.floor(f() * a.length)];
  return f;
}
export const hash1 = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// Gradient noise with an optional period so textures can tile.
export function makeNoise(seed) {
  const r = rng(seed), P = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const n = (x, y, per = 256) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const m = v => ((v % per) + per) % per & 255;
    const x0 = m(xi), x1 = m(xi + 1), y0 = m(yi), y1 = m(yi + 1);
    const g = (ix, iy, dx, dy) => { const h = P[P[ix] + iy]; return gx[h] * dx + gy[h] * dy; };
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = g(x0, y0, xf, yf), b = g(x1, y0, xf - 1, yf), c = g(x0, y1, xf, yf - 1), d = g(x1, y1, xf - 1, yf - 1);
    return 1.5 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
  };
  n.fbm = (x, y, o = 4, per = 256, g = .5) => { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n(x, y, per); t += a; a *= g; x *= 2; y *= 2; per *= 2; } return s / t; };
  n.ridge = (x, y, o = 4) => { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { const v = 1 - Math.abs(n(x, y)); s += a * v * v; t += a; a *= .5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; } return s / t; };
  return n;
}

// ---- global uniforms (one object shared by every material) ----
export const U = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector4(1, 0, 4, .5) },
  uSunDir: { value: V3(0, .03, -1) }, uSunSin: { value: .03 },
  uFogSun: { value: V3(.5, .1, .05) }, uFogAway: { value: V3(.1, .06, .1) }, uFogDen: { value: .0005 },
  uFlareP: { value: V3(0, -999, 0) }, uFlareC: { value: V3() },
  uNoise: { value: null }, uTerr: { value: null }, uTerrB: { value: null }, uHeight: { value: null }, uDetail: { value: null },
  uTrail: { value: null }, uTrailRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uWorldTrail: { value: null },
  uPatch: { value: new THREE.Vector4(0, 0, 0, 0) }, uZoom: { value: 1 }, uSamples: { value: 4 },
  uShSun: { value: null }, uShFlare: { value: null },
};

export const WORLD = 1024, CELL = 2, NV = WORLD / CELL + 1, HALF = WORLD / 2;

export const GLSL = /* glsl */`
uniform float uTime, uSunSin, uFogDen; uniform vec4 uWind, uTrailRect, uPatch;
uniform vec3 uSunDir, uFogSun, uFogAway, uFlareP, uFlareC;
uniform sampler2D uNoise, uTerr, uTerrB, uDetail, uTrail, uWorldTrail;
vec2 terrUV(vec2 p){ return (p/${CELL.toFixed(1)}+${((NV - 1) / 2).toFixed(1)}+.5)/${NV.toFixed(1)}; }
float sunVisAt(vec3 P, float lift){ float h=texture2D(uTerr,terrUV(clamp(P.xz,-${HALF}.,${HALF}.))).z; float o=smoothstep(${HALF}.,${HALF + 160}.,max(abs(P.x),abs(P.z))); return mix(smoothstep(h-.014,h+.014,uSunSin+lift),smoothstep(-.01,.03,uSunSin),o); }
vec3 applyFog(vec3 c, vec3 P){
  vec3 v=P-cameraPosition; float d=length(v); v/=max(d,1e-4);
  float hh=max(0.,.5*(P.y+cameraPosition.y)-10.);
  float f=1.-exp(-d*uFogDen*exp(-hh*.0045));
  float s=max(dot(normalize(v.xz+1e-5),normalize(uSunDir.xz)),0.); s=s*s*s;
  c=mix(c,mix(uFogAway,uFogSun,s),f);
  if(uFlareC.x>0.){ vec3 q=cameraPosition-uFlareP; float b=dot(v,q), k=1./sqrt(max(dot(q,q)-b*b,.6)); c+=uFlareC*(k*(atan((d+b)*k)-atan(b*k))); }
  return c;
}
`;

// Tree/shrub/cloth sway. pos: world position, base: world root, w: 0 at the root .. 1 at the tip.
export const WIND_GLSL = /* glsl */`
vec3 windSway(vec3 base, float w, float stiff, float phase){
  vec2 d=uWind.xy; float s=uWind.z*.1;
  float front=texture2D(uNoise,(base.xz-d*uTime*uWind.z*1.4)/260.).x;       // gust fronts roll across the forest
  float g=s*(.35+1.7*front*front);
  float o=sin(uTime*(1.1+.5*fract(phase*7.3))+phase*6.28)*.35+sin(uTime*2.7+phase*17.)*.12;
  return vec3(d.x,0.,d.y)*(g*(1.+o))*stiff*w*w + vec3(-d.y,0.,d.x)*(g*o*.6)*stiff*w*w;
}`;

// Shadows come from depth textures the chip compares and blends by itself: four lookups give the same soft
// edge that used to take nine and some arithmetic, and foliage gets by with one.
const SHADOW_GLSL = /* glsl */`
uniform highp sampler2DShadow uShSun, uShFlare;
float shadowOf(highp sampler2DShadow map, vec2 size, float bias, vec4 c){
  vec3 p=c.xyz/c.w; p.z+=bias; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.) return 1.;
#ifdef SH1
  return textureLod(map,p,0.);
#else
  vec2 st=p.xy*size-.5, f=fract(st), b=floor(st)+.5, w0=2.-f, w1=f, a0=(b-1.+1./w0)/size, a1=(b+1.)/size;
  return (w0.y*(w0.x*textureLod(map,vec3(a0,p.z),0.)+w1.x*textureLod(map,vec3(a1.x,a0.y,p.z),0.))+w1.y*(w0.x*textureLod(map,vec3(a0.x,a1.y,p.z),0.)+w1.x*textureLod(map,vec3(a1,p.z),0.)))*.25;
#endif
}`;

let uid = 0;
// opts: sunvis 0|1, sun (own expression for the hill shadow), soft false for one-lookup shadows, v/f: [[find, replace]...], uniforms, defs, lift
export function patch(mat, o = {}) {
  const key = 'k' + (o.key || uid++);
  mat.customProgramCacheKey = () => key; mat.defines = { ...(mat.defines || {}), ...(o.defs || {}), SUNVIS: 1 }; if (o.soft === false) mat.defines.SH1 = 1;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    let v = s.vertexShader, f = s.fragmentShader;
    v = v.replace('#include <common>', `#include <common>\n${GLSL}${WIND_GLSL}\nvarying vec3 vW;\n${o.vpars || ''}`);
    f = f.replace('#include <common>', `#include <common>\n${GLSL}${SHADOW_GLSL}\nvarying vec3 vW;\nfloat sunVis=1.;\n${o.fpars || ''}`);
    for (const [a, b] of o.v || []) { if (!v.includes(a)) console.warn('patch miss v', a); v = v.replace(a, b); }
    for (const [a, b] of o.f || []) { if (!f.includes(a)) console.warn('patch miss f', a); f = f.replace(a, b); }
    // capture the final world position from view space: exact for skinned, instanced and displaced meshes alike
    v = v.replace('#include <fog_vertex>', `vW=(mvPosition.xyz-viewMatrix[3].xyz)*mat3(viewMatrix);`);
    f = f.replace('#include <lights_fragment_begin>', `sunVis=${o.sunvis === false ? '1.' : o.sun ? o.sun : `sunVisAt(vW,${(o.lift ?? .0).toFixed(4)})`};\n#include <lights_fragment_begin>`);
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vW);');
    f = f.replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
    s.vertexShader = v; s.fragmentShader = f;
  };
  return mat;
}

// One-time surgery on three's lighting chunks: terrain-horizon shadow for the sun, omnidirectional
// flare (a spot light's shadow map without its cone) and a soft border where that map ends.
export function patchChunks() {
  const C = THREE.ShaderChunk;
  const rep = (n, a, b) => { if (!C[n].includes(a)) throw new Error('chunk ' + n + ' changed'); C[n] = C[n].replace(a, b); };
  rep('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\n#ifdef SUNVIS\n directLight.color *= sunVis;\n#endif\n#endif\n`);
  rep('lights_pars_begin', 'float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );', 'float spotAttenuation = smoothstep(-1.15,-.1,angleCos);');
  // Shadow lookups: none at all where a light is off or already behind the hills.
  const own = (re, to, what) => { if (!re.test(C.lights_fragment_begin)) throw new Error(what + ' shadow chunk changed'); C.lights_fragment_begin = C.lights_fragment_begin.replace(re, to); };
  own(/getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/, 'shadowOf( uShSun, directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, vDirectionalShadowCoord[ i ] )', 'sun');
  own(/getShadow\( spotShadowMap\[ i \][^;]*?vSpotLightCoord\[ i \] \)/, 'shadowOf( uShFlare, spotLightShadow.shadowMapSize, spotLightShadow.shadowBias, vSpotLightCoord[ i ] )', 'flare');
  own(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? shadowOf\( uShSun/, m => 'if(directLight.color.x+directLight.color.y+directLight.color.z>1e-5) ' + m, 'sun');
  const sp = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? shadowOf\( uShFlare[^:]*: 1\.0;/;
  if (!sp.test(C.lights_fragment_begin)) throw new Error('spot shadow chunk changed');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(sp, m => `{ vec3 sc_=vSpotLightCoord[ i ].xyz/vSpotLightCoord[ i ].w; float e_=vSpotLightCoord[ i ].w<=0.?1.:smoothstep(.40,.5,max(abs(sc_.x-.5),abs(sc_.y-.5)));
    vec3 keep_=directLight.color; if(keep_.x+keep_.y+keep_.z>1e-5) ${m} directLight.color=mix(directLight.color,keep_,e_); }`);
}

// ---- procedural textures ----
export function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), a = makeNoise(11), b = makeNoise(12), r = rng(5);
  const pts = []; for (let i = 0; i < 90; i++) pts.push([r() * N, r() * N]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, u = x / N, v = y / N;
    d[i] = 255 * clamp(.5 + .62 * a.fbm(u * 6, v * 6, 5, 6));
    d[i + 1] = 255 * clamp(.5 + .62 * b.fbm(u * 14, v * 14, 4, 14));
    d[i + 2] = r() * 256;
    let m = 1e9; for (const p of pts) { let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); if (dx > N / 2) dx = N - dx; if (dy > N / 2) dy = N - dy; m = Math.min(m, dx * dx + dy * dy); }
    d[i + 3] = 255 * clamp(Math.sqrt(m) / 22);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

// Wind-grown rime: overlapping feather-shaped crystals on sastrugi. rg = slope, b = height, a = cavity.
export function rimeTexture(N = 512) {
  const h = new Float32Array(N * N), n = makeNoise(77), r = rng(99), T = 2.4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = .010 * n.fbm(x / N * 5, y / N * 9, 5, 5 * 9) + .004 * n(x / N * 45, y / N * 45, 45);
  const px = N / T;
  for (let k = 0; k < 1500; k++) {
    const cx = r() * N, cy = r() * N, cl = n.fbm(cx / N * 4, cy / N * 4, 3, 4);
    if (cl < -.12 + r() * .25) continue;
    const L = r.range(.05, .15) * px, W = L * r.range(.42, .72), a = r.range(-.6, .6), ca = Math.cos(a), sa = Math.sin(a), H = r.range(.02, .058) * (.65 + cl), ph = r() * 6;
    for (let j = -Math.ceil(L); j <= L; j++) for (let i = -Math.ceil(L); i <= L; i++) {
      const u = (i * ca + j * sa) / L * .5 + .5, v = (-i * sa + j * ca) / W; if (u < 0 || u > 1) continue;
      const w = Math.pow(u, .6) * Math.sqrt(Math.max(0, 1 - Math.pow(u, 7))) * (1 + .16 * Math.sin(u * 19 + ph) + .1 * Math.sin(u * 37 + ph * 2)); // scalloped leaf outline
      const e = 1 - Math.abs(v) / Math.max(.05, w); if (e <= 0) continue;
      const rib = .90 + .10 * Math.cos(v * 11 + u * 6), hh = H * Math.pow(u, .9) * Math.sqrt(1 - (1 - e) * (1 - e)) * rib;
      const X = ((cx + i | 0) % N + N) % N, Y = ((cy + j | 0) % N + N) % N, q = Y * N + X; if (hh > h[q]) h[q] = h[q] * .3 + hh * .7;
    }
  }
  const blur = new Float32Array(N * N), W = 9;
  { const t = new Float32Array(N * N); for (const [src, dst, sx, sy] of [[h, t, 1, 0], [t, blur, 0, 1]]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -W; k <= W; k++) s += src[((y + k * sy + N) % N) * N + (x + k * sx + N) % N]; dst[y * N + x] = s / (2 * W + 1); } }
  const d = new Uint8Array(N * N * 4), m = T / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) / (2 * m), dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) / (2 * m);
    d[i * 4] = 255 * clamp(.5 + dx * .25); d[i * 4 + 1] = 255 * clamp(.5 + dy * .25);
    d[i * 4 + 2] = 255 * clamp((h[i] + .015) / .085); d[i * 4 + 3] = 255 * clamp(.5 + (h[i] - blur[i]) * 22);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
