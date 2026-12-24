// The winter soldier: sculpted body, camouflage, ghillie strands, a posing system for every stance,
// planted footsteps, hit zones for the bullets and a ragdoll for the end.
import { THREE, U, G, patch, clamp, lerp, smooth, damp, V3, rng, makeNoise } from './core.js';
import { cone, ell, box, field, mesh, merge, aim, ik2, basis, lighter, lodMask } from './mesher.js';
import { T } from './terrain.js'; import * as Rifle from './rifle.js';

export const CAMOS = ['Lumi', 'Whiteout', 'Birch', 'Granite'], GHILLIES = ['Snow suit', 'Light strips', 'Full ghillie'], HEADS = ['Hood', 'Knit cap', 'Covered helmet'];
export const SNIPERS = {
  sissi: { name: 'Sissi', line: 'Forest ranger', about: 'Steady lungs. Holds a breath two seconds longer before the shakes.', head: 1, camo: 0, ghillie: 1, pack: 2, hold: 12, speed: 1, noise: 1, clot: 1 },
  aave: { name: 'Aave', line: 'The ghost', about: 'Hard to see, slower on foot.', head: 0, camo: 1, ghillie: 2, pack: 0, hold: 10, speed: .92, noise: .8, clot: 1, hide: .8 },
  hukka: { name: 'Hukka', line: 'Fell runner', about: 'Moves fast and gets their breath back sooner.', head: 1, camo: 3, ghillie: 0, pack: 1, hold: 10, speed: 1.12, noise: 1.1, clot: 1, recover: 1.5 },
  karhu: { name: 'Otso', line: 'Old bear', about: 'Bleeds slowly and shrugs off recoil. Leaves deep tracks.', head: 2, camo: 2, ghillie: 1, pack: 1, hold: 10, speed: .95, noise: 1.15, clot: .6, brace: .7 },
};
const J = { pelvis: [0, .96, 0], spine: [0, 1.08, 0], chest: [0, 1.25, 0], neck: [0, 1.50, -.005], head: [0, 1.58, -.01], shR: [.175, 1.435, 0], elR: [.3765, 1.2335, 0], wrR: [.560, 1.0495, 0], hipR: [.095, .92, 0], knR: [.105, .50, -.005], anR: [.11, .085, .015] };
const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, uaL: 5, faL: 6, uaR: 7, faR: 8, thL: 9, shL: 10, ftL: 11, thR: 12, shR: 13, ftR: 14, hL: 15, hR: 16 }, NB = 17;
const L1 = .285, L2 = .26, T1 = .42, T2 = .415, EYE = V3(0, .075, -.075);
const mir = a => [-a[0], a[1], a[2]];

let bodyGeo = {}, headGeo = [], handGeo, mats = {};
function sculpt() {
  if (handGeo) return; const n = makeNoise(21);
  const folds = (x, y, z, m) => m > .03 || m < -.03 ? 0 : y < .16 ? 0 : (.0065 * n.fbm(x * 8 + z * 6, y * 13 + z * 4, 3) + .004 * n(x * 19 - z * 13, y * 34 + x * 9)) * smooth(.16, .3, y);
  const body = pack => { const P = [], both = f => { f(1, 'R'); f(-1, 'L'); }, m = (a, s) => s > 0 ? a : mir(a);
    P.push(cone([-.065, .95, .01], [.065, .95, .01], .128, .128, { bone: 0, k: .05 }), cone([0, .99, 0], [0, .80, .005], .155, .178, { bone: 0, k: .05 }), cone([0, 1.03, 0], [0, 1.2, 0], .150, .152, { bone: 1, k: .06 }), cone([-.075, 1.33, .005], [.075, 1.33, .005], .148, .148, { bone: 2, k: .06 }), cone([-.150, 1.45, .008], [.150, 1.45, .008], .070, .070, { bone: 2, k: .05 }), cone([0, 1.47, .012], [0, 1.545, .0], .080, .072, { bone: 3, k: .03 }), cone([-.055, 1.475, .065], [.055, 1.475, .065], .060, .060, { bone: 2, k: .04 }));
    both((s, S) => { const ua = B['ua' + S], fa = B['fa' + S], th = B['th' + S], sh = B['sh' + S], ft = B['ft' + S];
      P.push(cone(m(J.shR, s), m(J.elR, s), .076, .064, { bone: ua, k: .035 }), cone(m(J.elR, s), m([.535, 1.0745, 0], s), .063, .054, { bone: fa, k: .02 }), cone(m([.515, 1.0945, 0], s), m([.548, 1.0615, 0], s), .057, .058, { bone: fa, k: .008 }),
        cone(m(J.hipR, s), m(J.knR, s), .098, .080, { bone: th, k: .03 }), cone(m(J.knR, s), m([.108, .20, .008], s), .078, .080, { bone: sh, k: .02 }), cone(m([.108, .22, .008], s), m([.11, .155, .010], s), .082, .078, { bone: sh, k: .008 }),
        cone(m([.11, .19, .012], s), m([.11, .085, .014], s), .052, .054, { bone: ft, mat: 1, k: .012 }), cone(m([.11, .062, .040], s), m([.116, .055, -.115], s), .046, .043, { bone: ft, mat: 1, k: .03 }), box(m([.113, .018, -.040], s), [.030, .007, .118], .012, { bone: ft, mat: 7, k: .004 }), ell(m([.115, .050, -.130], s), [.046, .038, .042], { bone: ft, mat: 1, k: .02 }));
      for (let i = 0; i < 4; i++) P.push(cone(m([.088, .118 - i * .010, -.030 - i * .024], s), m([.138, .118 - i * .010, -.030 - i * .024], s), .0055, .0055, { bone: ft, mat: 8, k: .003 }));
      P.push(cone(m([.105, 1.515, -.01], s), m([.112, 1.36, -.142], s), .017, .017, { bone: 2, mat: 4, k: .006 }), cone(m([.112, 1.36, -.142], s), m([.145, 1.18, -.08], s), .016, .015, { bone: 2, mat: 4, k: .006 }), box(m([.095, 1.03, -.150], s), [.034, .042, .018], .012, { bone: 1, mat: 4, k: .006 })); });
    P.push(box([0, 1.03, 0], [.118, .018, .100], .055, { bone: 1, mat: 4, k: .006 }), box([.0, 1.03, -.158], [.022, .016, .004], .006, { bone: 1, mat: 7, k: .003 }));
    if (pack === 1) P.push(box([0, 1.29, .215], [.105, .165, .045], .045, { bone: 2, mat: 6, k: .012 }), cone([-.07, 1.47, .20], [.07, 1.47, .20], .05, .05, { bone: 2, mat: 6, k: .02 }));
    if (pack === 2) P.push(box([0, 1.28, .270], [.135, .215, .085], .062, { bone: 2, mat: 6, k: .012 }), cone([-.12, 1.56, .262], [.12, 1.56, .262], .074, .074, { bone: 2, mat: 6, k: .03 }), box([.19, 1.22, .26], [.02, .09, .05], .03, { bone: 2, mat: 6, k: .01 }), box([-.19, 1.22, .26], [.02, .09, .05], .03, { bone: 2, mat: 6, k: .01 }));
    return mesh(field(P, folds), [-.72, -.02, -.24], [.72, 1.76, .46], .0135, { soft: .028 }); };
  for (const p of [0, 1, 2]) Object.defineProperty(bodyGeo, p, { configurable: true, get() { const g = body(p); Object.defineProperty(bodyGeo, p, { value: g }); return g; } });
  const o = { bone: B.head }, face = () => [ell([0, 1.672, -.006], [.073, .100, .092], { ...o, mat: 2 }), cone([0, 1.612, -.030], [0, 1.597, -.054], .052, .036, { ...o, mat: 5 }), cone([0, 1.655, -.090], [0, 1.633, -.106], .009, .0125, { ...o, mat: 5, k: .012 }), cone([-.030, 1.676, -.080], [.030, 1.676, -.080], .0135, .0135, { ...o, mat: 2, k: .012 }), ell([-.031, 1.656, -.099], [.015, .010, .013], { ...o, sub: 1, k: .008 }), ell([.031, 1.656, -.099], [.015, .010, .013], { ...o, sub: 1, k: .008 }), cone([-.031, 1.657, -.080], [.031, 1.657, -.080], .010, .010, { ...o, mat: 9, k: .002 }), cone([0, 1.56, .0], [0, 1.51, .0], .062, .070, { bone: B.neck, mat: 5, k: .02 })];
  const hf = (x, y, z, m) => abs_(m) > .02 ? 0 : .004 * n.fbm(x * 16 + z * 9, y * 18, 3);
  const heads = [
    [...face(), ell([0, 1.668, .018], [.112, .142, .125], { ...o, mat: 0, k: .006 }), cone([-.055, 1.545, .055], [.055, 1.545, .055], .065, .065, { bone: B.neck, mat: 0, k: .05 }), ell([0, 1.645, -.112], [.070, .092, .085], { ...o, sub: 1, k: .02 })],
    [...face(), ell([0, 1.704, .003], [.081, .080, .096], { ...o, mat: 10, k: .004 }), cone([-.050, 1.703, -.050], [.050, 1.703, -.050], .036, .036, { ...o, mat: 10, k: .02 }), cone([-.050, 1.700, .050], [.050, 1.700, .050], .041, .041, { ...o, mat: 10, k: .03 }), cone([-.05, 1.545, .058], [.05, 1.545, .058], .062, .062, { bone: B.neck, mat: 0, k: .05 })],
    [...face(), ell([0, 1.700, .014], [.118, .112, .134], { ...o, mat: 0, k: .006 }), box([0, 1.745, -.115], [.018, .014, .006], .006, { ...o, mat: 4, k: .006 }), cone([-.05, 1.545, .058], [.05, 1.545, .058], .062, .062, { bone: B.neck, mat: 0, k: .05 }), box([0, 1.55, -.09], [.16, .098, .12], .01, { ...o, sub: 1, k: .01 })]];
  for (let i = 0; i < 3; i++) Object.defineProperty(headGeo, i, { configurable: true, get() { const P = heads[i]; if (i === 2) { const f = field(face(), hf), h = field(P.slice(face().length), hf); const g = merge([mesh(f, [-.16, 1.47, -.16], [.16, 1.86, .19], .0068, { soft: .015 }), mesh(h, [-.18, 1.45, -.2], [.18, 1.86, .19], .0085, { soft: .015 })]); Object.defineProperty(headGeo, i, { value: g }); return g; } const g = mesh(field(P, hf), [-.17, 1.45, -.16], [.17, 1.86, .19], .0066, { soft: .015 }); Object.defineProperty(headGeo, i, { value: g }); return g; } });
  // gloved hands, modelled already closed on the grip and fore-end
  const fing = (pts, r, bone) => pts.slice(1).map((p, i) => cone(pts[i], p, r, r * .95, { bone, mat: 3, k: .006 }));
  const R = [box([.013, .004, .034], [.020, .030, .006], .014, { bone: B.hR, mat: 3 }), cone([.015, -.012, .046], [.018, -.050, .110], .031, .036, { bone: B.hR, mat: 3, k: .03 }), cone([.018, -.045, .100], [.019, -.056, .122], .040, .041, { bone: B.hR, mat: 3, k: .008 })];
  [[.017, .0125], [-.008, .0122], [-.031, .0112]].forEach(([y, r]) => R.push(...fing([[.036, y, .020], [.036, y, -.016], [.006, y - .002, -.033], [-.022, y - .003, -.021]], r, B.hR))); R.push(...fing([[.036, .038, .014], [.032, .049, -.026], [.013, .047, -.052]], .0118, B.hR), ...fing([[.016, .034, .036], [-.018, .043, .022], [-.031, .033, -.006]], .0135, B.hR));
  const L = [box([-.003, -.043, .0], [.027, .004, .032], .013, { bone: B.hL, mat: 3 }), cone([-.010, -.046, .028], [-.045, -.075, .100], .031, .036, { bone: B.hL, mat: 3, k: .03 }), cone([-.041, -.072, .090], [-.051, -.081, .113], .040, .041, { bone: B.hL, mat: 3, k: .008 })];
  [-.036, -.012, .011, .033].forEach((z, i) => L.push(...fing([[.026, -.038, z], [.043, -.014, z - .003], [.035, .012, z - .006]], [.0118, .0125, .0125, .0113][i], B.hL))); L.push(...fing([[-.028, -.036, .020], [-.043, -.010, .002], [-.036, .013, -.012]], .0133, B.hL));
  const gf = (x, y, z, m) => abs_(m) > .02 ? 0 : .0016 * n(x * 70, y * 70 + z * 60); handGeo = merge([mesh(field(R, gf), [-.07, -.12, -.09], [.09, .09, .18], .0044, { soft: .01 }), mesh(field(L, gf), [-.12, -.14, -.07], [.08, .05, .18], .0044, { soft: .01 })]);
}
const abs_ = Math.abs;

const CAMO = /* glsl */`
uniform float uCamo,uPaint,uWet; varying vec3 vB; flat varying float vMat;
float tri(vec3 p,float s){ return texture2D(uNoise,p.xy*s).x+texture2D(uNoise,p.yz*s+.31).x+texture2D(uNoise,p.zx*s+.67).x; }
vec3 suit(vec3 p){ vec3 q=floor(p*120.)/120.+(p-floor(p*120.)/120.)*.35; float n=tri(q,1.55)/3., m=tri(q+3.7,3.1)/3.; vec3 w=vec3(.74,.77,.82);
  if(uCamo<.5){ float d=smoothstep(.548,.556,n*.62+m*.38+(tri(q,11.)/3.-.5)*.16); return mix(w,vec3(.105,.118,.122),d); }
  if(uCamo<1.5) return w*(.94+.1*(n-.5));
  if(uCamo<2.5){ float d=smoothstep(.55,.56,tri(vec3(q.x*2.6,q.y*.55,q.z*2.6),2.3)/3.); return mix(w,vec3(.16,.14,.13),d*.95); }
  float d=smoothstep(.50,.51,n), e=smoothstep(.555,.565,m); return mix(mix(w,vec3(.40,.42,.45),d),vec3(.13,.14,.155),e); }
`;
function clothMat() {
  return patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'cloth', lift: .012, uniforms: {}, vpars: 'attribute float aMat; varying vec3 vB; flat varying float vMat;', fpars: CAMO.replace('uniform float uCamo,uPaint,uWet;', 'uniform vec4 uKit;').replace(/uCamo/g, 'uKit.x'),
    v: [['#include <begin_vertex>', '#include <begin_vertex>\n vB=position; vMat=aMat;']],
    f: [['#include <clipping_planes_fragment>', 'if(uKit.w>.5&&vB.y>.93&&abs(vB.x)<.27) discard;'], ['#include <normal_fragment_maps>', `{ float m=floor(vMat+.5); vec3 c; float bump=0.; float wv=tri(vB,38.)/3.-.5;
      if(m<.5||abs(m-6.)<.5){ c=suit(m>1.?vB*.8+2.:vB); bump=(tri(vB*vec3(1.,1.9,1.),2.6)/3.)*.022+(tri(vB*vec3(1.,.55,1.),7.)/3.)*.007; c*=.90+.35*wv; float seam=0.; }
      else if(m<1.5||abs(m-7.)<.5){ c=m>5.?vec3(.012):mix(vec3(.022,.020,.021),vec3(.05,.045,.043),tri(vB,9.)/3.); bump=tri(vB,14.)/3.*.004; float sn=smoothstep(.55,.75,tri(vB,5.)/3.+.25*smoothstep(.10,.0,vB.y)); c=mix(c,vec3(.75,.79,.85),sn*.55); }
      else if(m<2.5||abs(m-9.)<.5){ float pt=smoothstep(.47,.53,texture2D(uNoise,vB.yx*vec2(3.1,1.4)+.2).x); c=mix(vec3(.46,.27,.205),mix(vec3(.62,.64,.66),vec3(.07,.075,.075),pt),uKit.y); if(m>5.) { c=vec3(.55,.5,.47); float d=length(vec2(abs(vB.x)-.031,vB.y-1.657)); c=mix(vec3(.02,.03,.04),c,smoothstep(.0045,.0055,d)); } }
      else if(m<3.5){ c=vec3(.030,.031,.034)*(.8+1.2*tri(vB,16.)/3.); bump=tri(vB,30.)/3.*.0016; }
      else if(m<4.5){ c=mix(vec3(.072,.078,.058),vec3(.30,.31,.31),smoothstep(.45,.55,tri(vB,4.)/3.))*(.7+.8*tri(vB,20.)/3.); bump=wv*.002; }
      else if(m<5.5){ c=vec3(.14,.145,.155)*(.8+.6*wv); bump=wv*.0008; }
      else if(m<8.5){ c=vec3(.33,.045,.03); }
      else { float kn=tri(vB*vec3(1.,.35,1.),60.)/3.; c=mix(vec3(.55,.57,.60),vec3(.05,.052,.055),smoothstep(.48,.52,tri(floor(vB*150.)/150.,3.4)/3.))*(.62+.6*kn); bump=kn*.0012; }
      diffuseColor.rgb=c*(1.-.25*smoothstep(.02,.0,vB.y));
      // screen-space bump from the procedural height
      vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition); float hx=dFdx(bump), hy=dFdy(bump); vec3 r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1); vec3 gr=sign(det)*(hx*r1+hy*r2); normal=normalize(abs(det)*normal-gr);
      float up=(vec4(normal,0.)*viewMatrix).y; float fr=smoothstep(.55,.95,up)*smoothstep(.45,.62,tri(vB,3.3)/3.); if(m!=2.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.84,.90),fr*uKit.z); }`]] });
}
// strands: camouflaged jute and cotton hung from the suit
function strands(geos, count, seed) {
  const r = rng(seed), pos = [], nor = [], si = [], sw = [], st = [], co = [], idx = []; const tris = []; let tot = 0;
  for (const g of geos) { const p = g.attributes.position, ix = g.index.array, m = g.attributes.aMat; for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], c = ix[i + 2]; if (![0, 6, 10].includes(m.getX(a))) continue; const A = V3().fromBufferAttribute(p, a), Bv = V3().fromBufferAttribute(p, b), C = V3().fromBufferAttribute(p, c), y = A.y, back = A.z > -.03 ? 1 : .35; let w = y > 1.6 ? (A.z < -.05 ? .5 : 1.7) : y > 1.3 ? 1.35 * back : y > 1.0 ? .8 * back : y > .55 ? .5 * back : .22; if (Math.abs(A.x) > .24 && y > 1) w = .75; if (m.getX(a) === 6) w = 1.1; const ar = Bv.sub(A).cross(C.sub(A)).length() * w; tot += ar; tris.push([tot, g, a, b, c]); } }
  const pick = () => { const v = r() * tot; let lo = 0, hi = tris.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (tris[m][0] < v) lo = m + 1; else hi = m; } return tris[lo]; };
  const pal = [[.80, .83, .88], [.80, .83, .88], [.70, .73, .77], [.42, .41, .38], [.24, .22, .19], [.55, .50, .41]];
  for (let k = 0; k < count; k++) { const [, g, a] = pick(), p = g.attributes.position, n = g.attributes.normal, S = g.attributes.skinIndex, W = g.attributes.skinWeight, c = pal[r() * pal.length | 0], v = r.range(.75, 1.1), len = r.range(.07, .20), wd = r.range(.0035, .010), o = pos.length / 3, rr = r(); const seg = 3;
    for (let j = 0; j <= seg; j++) for (const s of [-1, 1]) { pos.push(p.getX(a), p.getY(a), p.getZ(a)); nor.push(n.getX(a), n.getY(a), n.getZ(a)); for (let q = 0; q < 4; q++) { si.push(S.getComponent(a, q)); sw.push(W.getComponent(a, q)); } st.push(j / seg, s * wd * (1 - .6 * j / seg), len, rr); co.push(c[0] * v, c[1] * v, c[2] * v); }
    for (let j = 0; j < seg; j++) { const q = o + j * 2; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setAttribute('st', new THREE.Float32BufferAttribute(st, 4)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(idx); return g;
}
const strandMat = () => patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }), { key: 'strand', lift: .012, vpars: 'attribute vec4 st; uniform float uZoom; varying float vCut;', fpars: 'varying float vCut;',
  v: [['#include <skinning_vertex>', `#include <skinning_vertex>
    { float t=st.x, L=st.z, h=st.w; vec3 n0=normalize(objectNormal); vec3 j=vec3(sin(h*91.),cos(h*57.),sin(h*37.+2.)); vec3 d=normalize(n0+j*.55); float g=uWind.z*(.35+uWind.w);
      vec3 wv=vec3(uWind.x,.12,uWind.y)*g*.075*(1.+.8*sin(uTime*(5.+4.*h)+h*40.+transformed.x*3.)); vec3 o=d*(t-.35*t*t)*.62+vec3(0.,-1.,0.)*t*t*.78+wv*t*t; vec3 tn=normalize(d*(1.-.7*t)*.62-vec3(0.,1.56*t,0.)+wv*2.*t+1e-4); vec3 vd=normalize(cameraPosition-transformed); vec3 sd=normalize(cross(tn,vd)); float far=clamp(length(cameraPosition-transformed)*uZoom*.225,1.,5.); /* about a pixel wide at any distance, through the scope too */ vCut=position.y>1.0&&abs(position.x)<.30?1.:0.; transformed+=o*L+sd*st.y*far; }`], ['#include <defaultnormal_vertex>', 'objectNormal=normalize(objectNormal*.8+vec3(0.,.5,0.)); \n#include <defaultnormal_vertex>']], uniforms: { uZoom: U.uZoom }, f: [['#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;']] });

const v0 = V3(), v1 = V3(), v2 = V3(), v3 = V3(), v4 = V3(), v5 = V3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), q2 = new THREE.Quaternion(), XA = V3(1, 0, 0), eu = new THREE.Euler(), ONE = V3(1, 1, 1), UP = V3(0, 1, 0), DOWN = V3(0, -1, 0);

export const eyeHeight = a => lerp(lerp(1.655, 1.02, a.kc), .31, a.kp);
export function eyeOf(a, o) { // camera / head position for a stance
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), f = lerp(lerp(.07, .15, a.kc), .42, a.kp), l = (a.lean || 0) * .34 * (1 - a.kp * .6), x = a.p.x - sy * f + cy * l, z = a.p.z - cy * f - sy * l; const g = Math.max(a.p.y, lerp(-1e9, T.h(x, z), a.kp > .5 ? 1 : 0)); return o.set(x, lerp(a.p.y, g, smooth(.3, 1, a.kp)) + eyeHeight(a) - Math.abs(a.lean || 0) * .06 + (a.bobY || 0), z);
}

const thinned = (geo, k) => { const g = new THREE.BufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index); const n = geo.index ? geo.index.count : geo.attributes.position.count; g.setDrawRange(0, Math.floor(n * k / 3) * 3); return g; };
export class Soldier {
  constructor(scene, kit = {}) {
    sculpt(); this.scene = scene; this.kit = { sniper: 'sissi', camo: 0, ghillie: 1, head: 1, pack: 0, paint: 1, rifle: 'fell', scope: 'long', muzzle: 'brake', wrap: true, reticle: 0, ...kit }; const k = this.kit, sn = SNIPERS[k.sniper];
    this.group = new THREE.Group(); scene.add(this.group); this.bones = []; for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; this.bones.push(b); }
    const bind = [J.pelvis, J.spine, J.chest, J.neck, J.head, mir(J.shR), mir(J.elR), J.shR, J.elR, mir(J.hipR), mir(J.knR), mir(J.anR), J.hipR, J.knR, J.anR, [0, 0, 0], [0, 0, 0]]; this.skel = new THREE.Skeleton(this.bones, bind.map(b => new THREE.Matrix4().makeTranslation(-b[0], -b[1], -b[2])));
    const cm = clothMat(), kitU = this.kitU = { value: new THREE.Vector4(k.camo, k.paint ? 1 : 0, .8, 0) }, prev = cm.onBeforeCompile; cm.onBeforeCompile = s => { prev(s); s.uniforms.uKit = kitU; };
    this.ball = new THREE.Sphere(V3(), 2.1); this.pairs = []; const one = (geo, mat) => { const m = new THREE.SkinnedMesh(geo, mat); m.bindMode = 'detached'; m.bind(this.skel, new THREE.Matrix4()); m.boundingSphere = this.ball; m.matrixAutoUpdate = false; m.receiveShadow = true; return m; };
    const mk = (geo, mat, thin) => { const m = one(geo, mat), g = geo.userData.low ||= thin ? [thinned(geo, .34), thinned(geo, .10)] : [lighter(geo, .020), lighter(geo, .052)], l = g.map(x => one(x, mat)); if (!thin) l[1].castShadow = true; m.add(...l); this.group.add(m); this.pairs.push([m, ...l]); return m; };
    this.body = mk(bodyGeo[k.pack], cm); this.head = mk(headGeo[k.head], cm); this.hands = mk(handGeo, cm);
    if (k.ghillie) { const key = [k.ghillie, k.pack, k.head].join(); const c = Soldier.sc ||= {}; const N = k.ghillie === 1 ? 1100 : 3400; c[key] ||= [strands([bodyGeo[k.pack]], N * .82 | 0, 5), strands([headGeo[k.head]], N * .18 | 0, 9)]; Soldier.sm ||= strandMat(); this.strB = mk(c[key][0], Soldier.sm, 1); this.strH = mk(c[key][1], Soldier.sm, 1); }
    this.rifle = Rifle.buildRifle(k.rifle, k); this.rifle.group.matrixAutoUpdate = false; this.rifle.group.matrixWorldAutoUpdate = true; this.group.add(this.rifle.group);
    const P = n => Array.from({ length: n }, () => V3()); this.j = { P: V3(), C: V3(), N: V3(), H: V3(), S: P(2), E: P(2), W: P(2), Hp: P(2), K: P(2), A: P(2), headQ: new THREE.Quaternion(), chestF: V3(), footF: P(2), footU: P(2) };
    this.feet = [0, 1].map(() => ({ p: V3(), from: V3(), to: V3(), sw: -1, dur: .4, yaw: 0, lift: 0, init: false })); this.ph = 0; this.rm = new THREE.Matrix4(); this.cq = Array.from({ length: 3 }, () => new THREE.Quaternion()); this.rag = null; this.eye = V3(); this.sprintK = 0;
  }
  dispose() { this.scene.remove(this.group); this.skel.dispose(); this.rifle.group.traverse(o => o.geometry?.dispose()); }
  lod(a, b) { const vis = this.only ? 1 << this.only : 6, k = a * 9 + b * 3 + vis * 99; this.ball.center.copy(this.j.C); if (k === this.lk) return; this.lk = k; for (const l of this.pairs) lodMask(l, a, b, vis); lodMask([{ layers: this.rl ||= new THREE.Layers() }, this.rifle.far], a, b, vis); for (const m of this.rifle.near) m.layers.mask = this.rl.mask; }
  // first person: drop the head and the chest under the camera, keep arms, legs and boots
  setFirstPerson(on) { this.fp = on; this.head.visible = !on; this.kitU.value.w = on ? 1 : 0; if (this.strH) { this.strH.visible = !on; this.strB.visible = !on; } }
  setLayers(n) { this.only = n; this.lk = -1; }
  // rifle transform in the eye's frame, blending carry → aim → sprint
  hold(a, act, dt) {
    const p = Rifle.pose(this.rifle, act); this.sprintK = damp(this.sprintK, a.sprinting && !act ? 1 : 0, 8, dt); const s = this.sprintK, e = a.ads * (1 - s), ez = e * e * (3 - 2 * e);
    const hip = [.130 - .03 * a.kp, -.165 + .03 * a.kp, -.39], ads = [0, -Rifle.SIGHT, -(this.rifle.ocularZ + .062)], run = [.06, -.30, -.30]; const pos = v0.set(...hip).lerp(v1.set(...ads), ez).lerp(v1.set(...run), s); const sw = a.handSway || { x: 0, y: 0 };
    const rx = lerp(.02, 0, ez) + s * .38 + (a.kickR || 0) * .055 * (1 - ez * .6) + p.tilt[0] * (1 - ez * .55) + sw.y * (1 - ez), ry = lerp(.055, 0, ez) + s * .95 + p.tilt[1] * (1 - ez * .55) + sw.x * (1 - ez), rz = lerp(.02, 0, ez) + s * .3 + p.tilt[2] * (1 - ez * .75);
    pos.x += p.off[0]; pos.y += p.off[1] * (1 - ez * .8) + (a.bobR || 0) * (1 - ez * .9); pos.z += p.off[2] * (1 - ez * .6) + (a.kickR || 0) * .055; m0.compose(pos, q0.setFromEuler(eu.set(rx, ry, rz)), ONE); this.handPose = p; return m0;
  }
  update(a, dt) { // a: actor state
    if (this.rag) { this.ragStep(dt); return; } const j = this.j, eye = eyeOf(a, this.eye), yaw = a.yaw, pitch = a.pitch, sy = Math.sin(yaw), cy = Math.cos(yaw), f = v4.set(-sy, 0, -cy), r = v5.set(cy, 0, -sy), kc = a.kc, kp = a.kp;
    // rifle follows the line of sight (including sway and recoil already in a.aimQ)
    const hold = this.hold(a, a.act, dt), soft = (1 - a.ads) * (pitch < -.35 ? (pitch + .35) * .8 : 0); if (soft) q2.setFromAxisAngle(XA, -soft).premultiply(a.aimQ); else q2.copy(a.aimQ); this.rm.compose(eye, q2, ONE).multiply(hold); this.rifle.group.matrix.copy(this.rm); Rifle.apply(this.rifle, this.handPose, smooth(.6, 1, kp));
    // head and neck
    const hp = clamp(pitch, -1.0, .8) * (1 - .1 * kp); j.headQ.setFromEuler(eu.set(hp, yaw + .10 * a.ads, .10 * a.ads - (a.lean || 0) * .22, 'YXZ')); j.H.copy(eye).sub(v0.copy(EYE).applyQuaternion(j.headQ)); q0.setFromEuler(eu.set(hp * .5 - .55 * kp * 0, yaw, 0, 'YXZ')); j.N.copy(j.H).sub(v0.set(0, .08, -.035).applyQuaternion(q0)); j.N.addScaledVector(r, .035 * a.ads);
    const back = this.fp ? .24 * smooth(-.45, -1.0, pitch) * (1 - kp) * (1 - a.ads) : 0; if (back) j.N.addScaledVector(f, -back);
    // pelvis
    const g = a.p.y, bx = -.02 - .05 * kc - back, stand = v0.copy(a.p).addScaledVector(f, bx); stand.y = g + lerp(.945, .44, kc) + (a.bobY || 0) * .8; const pr = v1.copy(a.p).addScaledVector(f, -.20); pr.y = lerp(g, T.h(pr.x, pr.z), 1) + .135; j.P.copy(stand).lerp(pr, smooth(0, 1, kp)); if (kp > .02 && kp < .98) j.P.y += Math.sin(kp * Math.PI) * .10;
    // chest faces right of the target for a right-handed hold
    const blade = lerp(lerp(-.5, -.35, a.kp) * (1 - this.sprintK), 0, 0), cf = j.chestF.set(-Math.sin(yaw + blade), clamp(pitch, -.6, .5) * .5, -Math.cos(yaw + blade)); cf.lerp(DOWN, kp * .97).normalize(); const up = v2.subVectors(j.N, j.P).normalize(); if (kp < .5) up.lerp(UP, .25 * (1 - kc * .5)).normalize(); j.C.copy(j.N).addScaledVector(up, -.25); if (kp > .3) j.C.y = Math.max(j.C.y, T.h(j.C.x, j.C.z) + .16);
    // feet
    this.walk(a, dt, f, r); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, F = this.feet[i]; aim(UPv, FWDb, UP, f, q1); j.Hp[i].copy(j.P).add(v0.set(s * .095, -.04 * (1 - kp), 0).applyQuaternion(q1.setFromAxisAngle(UP, yaw + blade * .4))); const an = j.A[i].copy(F.p); an.y += .085 + F.lift; const pole = v0.copy(f).multiplyScalar(1 - kp).addScaledVector(r, s * (.16 + kc * .3)).addScaledVector(DOWN, kp); ik2(j.Hp[i], v1.copy(an), T1, T2, pole, j.K[i], an);
      const c = Math.cos(F.yaw), sn = Math.sin(F.yaw), tilt = (F.sw >= 0 ? .55 * Math.sin(F.sw * Math.PI) - .25 * F.sw : 0) + (i === 1 ? kc * .9 * (1 - kp) : 0); j.footF[i].set(-sn, -tilt, -c).lerp(v1.copy(f).multiplyScalar(-.35).addScaledVector(r, s * .8).addScaledVector(DOWN, .35), kp).normalize(); j.footU[i].set(0, 1, 0).lerp(v1.copy(f).multiplyScalar(-1), kp).normalize(); }
    // shoulders, then arms to wherever the hands need to be
    aim(UPv, FWDb, up, cf, this.cq[0]); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; j.S[i].set(s * .175, .185, 0).applyQuaternion(this.cq[0]).add(j.C); }
    if (a.slung) { this.rm.compose(j.C, this.cq[0], ONE).multiply(m0.compose(v0.set(.10, -.30, .19 + .16 * (this.kit.pack > 0)), q0.setFromEuler(eu.set(1.42, 0, .34)), ONE)); this.rifle.group.matrix.copy(this.rm); const sw = Math.sin(this.ph * 6.283) * Math.min(1, Math.hypot(a.v.x, a.v.z));
      for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, w = v0.copy(j.S[i]).addScaledVector(r, s * .075).addScaledVector(f, .05 + s * sw * .11); w.y -= .515 - Math.abs(sw) * .025; ik2(j.S[i], w, L1, L2, v2.copy(f).multiplyScalar(-1).addScaledVector(r, s * .5), j.E[i], j.W[i]); v1.subVectors(j.W[i], j.E[i]).normalize(); aim(FWDb, UPv, v1, v2.copy(f), q0); v3.copy(i ? HWR : HWL).applyQuaternion(q0); this.bones[i ? B.hR : B.hL].matrixWorld.compose(v1.copy(j.W[i]).sub(v3), q0, ONE); }
      this.pose(up, cf, r); a.mouth && a.mouth.set(0, .035, -.105).applyQuaternion(j.headQ).add(j.H); return; }
    const P = this.handPose, hands = [[P.lp, P.lr, v0.set(-.045, -.075, .100), B.hL], [P.rp, P.rr, v0.clone().set(.018, -.050, .110), B.hR]];
    for (let i = 0; i < 2; i++) { const [p, e, w, b] = hands[i], M = this.bones[b].matrixWorld; m0.compose(v1.set(...p), q0.setFromEuler(eu.set(...e)), ONE); M.multiplyMatrices(this.rm, m0); w.applyMatrix4(M); const s = i ? 1 : -1, pole = v2.set(0, -1, 0).addScaledVector(r, s * (i ? .75 : .35)).addScaledVector(f, i ? -.35 : -.1); if (kp > .5) pole.addScaledVector(r, s * .5); ik2(j.S[i], w, L1, L2, pole, j.E[i], j.W[i]); const miss = v3.copy(w).sub(j.W[i]); if (miss.lengthSq() > 1e-5) { j.S[i].addScaledVector(miss, .5); j.E[i].addScaledVector(miss, .8); j.W[i].copy(w); } }
    this.pose(up, cf, r); a.muzzle && a.muzzle.set(0, 0, this.rifle.muzzle).applyMatrix4(this.rm); a.scopeFront && a.scopeFront.copy(this.rifle.objective).applyMatrix4(this.rm); a.mouth && a.mouth.set(0, .035, -.105).applyQuaternion(j.headQ).add(j.H);
  }
  setB(i, p, q) { this.bones[i].matrixWorld.compose(p, q, ONE); }
  pose(up, cf, r) { // joints → bone matrices
    const j = this.j; this.setB(B.chest, j.C, this.cq[0]); v0.subVectors(j.C, j.P).normalize(); aim(UPv, FWDb, v0, cf, q0); this.setB(B.spine, v1.copy(j.C).lerp(j.P, .586), q0); q0.slerp(q1.setFromRotationMatrix(basis(v0, cf, m0)), 0); this.setB(B.pelvis, j.P, q0);
    this.setB(B.head, j.H, j.headQ); q0.copy(this.cq[0]).slerp(j.headQ, .5); this.setB(B.neck, j.N, q0);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, ua = i ? B.uaR : B.uaL, fa = i ? B.faR : B.faL, th = i ? B.thR : B.thL, sh = i ? B.shR : B.shL, ft = i ? B.ftR : B.ftL; const bd = v1.set(s * .7071, -.7071, 0); v2.copy(j.S[i]).add(j.W[i]).multiplyScalar(.5); const po = v3.subVectors(j.E[i], v2); if (po.lengthSq() < 1e-4) po.set(0, -.2, 0).addScaledVector(cf, -.5); this.setB(ua, j.S[i], aim(bd, BACK, v0.subVectors(j.E[i], j.S[i]), po, q0)); this.setB(fa, j.E[i], aim(bd, BACK, v0.subVectors(j.W[i], j.E[i]), po, q0));
      v2.copy(j.Hp[i]).add(j.A[i]).multiplyScalar(.5); const kn = v3.subVectors(j.K[i], v2); if (kn.lengthSq() < 4e-4) kn.addScaledVector(cf, .1); this.setB(th, j.Hp[i], aim(v1.set(s * .01, -.42, -.005), FWDb, v0.subVectors(j.K[i], j.Hp[i]), kn, q0)); this.setB(sh, j.K[i], aim(v1.set(s * .005, -.415, .02), FWDb, v0.subVectors(j.A[i], j.K[i]), kn, q0)); this.setB(ft, j.A[i], aim(FWDb, UPv, j.footF[i], j.footU[i], q0)); }
  }
  walk(a, dt, f, r) { // feet stay planted in the snow until it is their turn to move
    const sp = Math.hypot(a.v.x, a.v.z), kc = a.kc, kp = a.kp, off = [[lerp(-.13, -.14, kc), lerp(.10, .30, kc)], [lerp(.14, .13, kc), lerp(-.13, -.36, kc)]]; const moving = sp > .12;
    if (moving) { const len = 1.0 + .30 * sp - .3 * kc; this.ph = (this.ph + dt * sp / len) % 1; }
    for (let i = 0; i < 2; i++) { const F = this.feet[i], o = off[i], hx = lerp(o[0], i ? .22 : -.22, kp), hf = lerp(moving ? o[1] * .15 : o[1], -1.02, kp), home = v0.copy(a.p).addScaledVector(r, hx).addScaledVector(f, hf);
      if (!F.init || F.p.distanceToSquared(home) > 9) { F.p.copy(home); F.p.y = T.h(home.x, home.z) - .06; F.init = true; F.yaw = a.yaw; F.sw = -1; }
      if (kp > .45) { const cr = moving ? Math.sin((this.ph + i * .5) * 6.283) * .16 : 0; home.addScaledVector(f, cr); F.p.lerp(home, 1 - Math.exp(-9 * dt)); F.p.y = T.h(F.p.x, F.p.z) - .02; F.sw = -1; F.lift = .02; continue; }
      const other = this.feet[1 - i]; if (F.sw < 0) { F.lift = 0; if (a.floor > F.p.y) F.p.y = a.floor; const due = moving ? ((this.ph + i * .5) % 1) > .58 && ((this.ph + i * .5) % 1) < .8 : other.sw < 0 && Math.hypot(F.p.x - home.x, F.p.z - home.z) > .24; if (due) { F.sw = 0; F.from.copy(F.p); F.dur = moving ? clamp(.42 * (1.0 + .30 * sp) / sp, .20, .62) : .36; } }
      if (F.sw >= 0) { F.sw += dt / F.dur; const u = clamp(F.sw), lead = moving ? F.dur * (1 - u) + .30 * (1 + .3 * sp) / Math.max(sp, .5) : 0; F.to.copy(home).addScaledVector(a.v, Math.min(lead, .75)); const gy = Math.max(a.floor ?? -1e9, T.h(F.to.x, F.to.z) - .06); F.to.y = gy; const e = u * u * (3 - 2 * u); F.p.lerpVectors(F.from, F.to, e); F.lift = Math.sin(u * Math.PI) * (.13 + .035 * sp); F.yaw = a.yaw + (i ? -.12 : .12); if (u >= 1) { F.sw = -1; F.lift = 0; F.p.copy(F.to); if (gy < T.h(F.to.x, F.to.z)) a.onStep?.(F.p.x - Math.sin(F.yaw) * .04, F.p.z - Math.cos(F.yaw) * .04, F.yaw, sp, i); else a.onStep?.(null, null, 0, sp, i); } } }
  }
  // ---- hit zones ----
  hit(a, b) { // segment a→b (arrays): {t, zone} or null
    const j = this.j; if (!this.rag && !this.eye.y) return null; let best = null; const chk = (p, q, r, zone) => { const t = segCaps(a, b, p, q, r); if (t !== null && (!best || t < best.t)) best = { t, zone }; };
    const hc = v0.set(0, .092, -.004).applyQuaternion(j.headQ).add(j.H); chk(hc, hc, .108, 'head'); chk(j.N, j.H, .068, 'neck'); chk(v1.copy(j.C).lerp(j.N, .1), v2.copy(j.C).lerp(j.N, .78), .165, 'lung'); chk(j.P, v1.copy(j.C).lerp(j.P, .1), .150, 'gut'); for (let i = 0; i < 2; i++) { chk(j.S[i], j.E[i], .062, 'arm'); chk(j.E[i], j.W[i], .054, 'arm'); chk(j.Hp[i], j.K[i], .086, 'leg'); chk(j.K[i], j.A[i], .068, 'leg'); }
    if (!best) return null; const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), e = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * best.t), x = [0, 1, 2].map(i => e[i] + (b[i] - a[i]) / L * .42); best.p = e;
    if (best.zone !== 'head' && best.zone !== 'leg') { if (segCaps(e, x, j.N, j.H, .055) !== null) best.zone = 'neck'; else { const h = v1.set(-.022, .115, -.035).applyQuaternion(this.cq[0]).add(j.C); if (segCaps(e, x, h, h, .062) !== null) best.zone = 'heart'; else { const s0 = v1.set(0, .02, .085).applyQuaternion(this.cq[0]).add(j.C), s1 = v2.set(0, .24, .055).applyQuaternion(this.cq[0]).add(j.C); if (segCaps(e, x, s0, s1, .022) !== null) best.zone = 'spine'; } } } return best;
  }
  // ---- ragdoll ----
  kill(imp = V3(), at = null) {
    const j = this.j, pt = p => ({ p: p.clone(), q: p.clone(), r: .06 }), R = this.rag = { t: 0, pts: {}, con: [] }, P = R.pts; P.P = pt(j.P); P.C = pt(j.C); P.N = pt(j.N); P.H = pt(v0.set(0, .10, 0).applyQuaternion(j.headQ).add(j.H)); for (let i = 0; i < 2; i++) { P['S' + i] = pt(j.S[i]); P['E' + i] = pt(j.E[i]); P['W' + i] = pt(j.W[i]); P['Hp' + i] = pt(j.Hp[i]); P['K' + i] = pt(j.K[i]); P['A' + i] = pt(j.A[i]); } for (const k of ['P', 'C']) P[k].r = .13; P.H.r = .10; P.N.r = .08;
    const L = (a, b, l, s = 1) => R.con.push([P[a], P[b], l ?? P[a].p.distanceTo(P[b].p), s]); L('P', 'C', .29); L('C', 'N', .25); L('N', 'H', .19); L('P', 'N', .53, .6); L('S0', 'S1', .35); L('Hp0', 'Hp1', .19); L('C', 'H', .40, .15); for (let i = 0; i < 2; i++) { L('S' + i, 'N', .19); L('S' + i, 'C', .26); L('S' + i, 'E' + i, L1); L('E' + i, 'W' + i, L2); L('Hp' + i, 'P', .10); L('Hp' + i, 'C', .33, .8); L('Hp' + i, 'K' + i, T1); L('K' + i, 'A' + i, T2); L('S' + i, 'Hp' + i, null, .3); L('S' + i, 'Hp' + (1 - i), null, .3); }
    for (const k in P) { const o = P[k], w = at ? Math.exp(-o.p.distanceTo(at) * 3.2) : .4; o.q.copy(o.p).addScaledVector(imp, -.017 * (.25 + 1.6 * w)); } R.rm = this.rm.clone(); R.rv = V3(imp.x * .15, .6, imp.z * .15); R.ry = 0;
  }
  ragStep(dt) {
    const R = this.rag, P = R.pts, j = this.j; R.t += dt; if (R.t < 7) { const n = Math.min(4, Math.ceil(dt / .009)), h = dt / n, dmp = Math.pow(.985, 1); for (let s = 0; s < n; s++) { for (const k in P) { const o = P[k], vx = (o.p.x - o.q.x) * dmp, vy = (o.p.y - o.q.y) * dmp, vz = (o.p.z - o.q.z) * dmp; o.q.copy(o.p); o.p.x += vx; o.p.y += vy - 9.8 * h * h; o.p.z += vz; } for (let it = 0; it < 7; it++) { for (const [a, b, l, w] of R.con) { v0.subVectors(b.p, a.p); const d = v0.length() || 1e-6, c = (d - l) / d * .5 * w; a.p.addScaledVector(v0, c); b.p.addScaledVector(v0, -c); } for (const k in P) { const o = P[k], g = T.h(o.p.x, o.p.z) + o.r - .05; if (o.p.y < g) { o.p.y = g; o.q.x = lerp(o.q.x, o.p.x, .45); o.q.z = lerp(o.q.z, o.p.z, .45); } } } } }
    j.P.copy(P.P.p); j.C.copy(P.C.p); j.N.copy(P.N.p); for (let i = 0; i < 2; i++) { j.S[i].copy(P['S' + i].p); j.E[i].copy(P['E' + i].p); j.W[i].copy(P['W' + i].p); j.Hp[i].copy(P['Hp' + i].p); j.K[i].copy(P['K' + i].p); j.A[i].copy(P['A' + i].p); }
    const up = v4.subVectors(j.N, j.C).normalize(), rt = v5.subVectors(j.S[1], j.S[0]).normalize(), cf = j.chestF.crossVectors(up, rt).normalize(); aim(UPv, FWDb, up, cf, this.cq[0]); v0.subVectors(P.H.p, j.N).normalize(); aim(UPv, FWDb, v0, cf, j.headQ); j.H.copy(j.N).addScaledVector(v0, .08); for (let i = 0; i < 2; i++) { v0.subVectors(j.A[i], j.K[i]).normalize(); j.footF[i].copy(cf).addScaledVector(v0, .25).normalize(); j.footU[i].copy(v0).multiplyScalar(-1); } this.pose(up, cf, rt);
    for (let i = 0; i < 2; i++) { const b = i ? B.hR : B.hL; v0.subVectors(j.W[i], j.E[i]).normalize(); q0.setFromUnitVectors(BACK, v1.copy(v0).negate()); const w = i ? v2.set(.018, -.050, .110) : v2.set(-.045, -.075, .100); this.bones[b].matrixWorld.compose(v3.copy(j.W[i]).sub(w.applyQuaternion(q0)), q0, ONE); }
    // rifle drops beside the body
    const e = R.rm.elements, gy = T.h(e[12], e[14]) + .05; if (e[13] > gy) { R.rv.y -= 9.8 * dt; e[12] += R.rv.x * dt; e[13] = Math.max(gy, e[13] + R.rv.y * dt); e[14] += R.rv.z * dt; } if (R.ry < 1) { R.ry = Math.min(1, R.ry + dt * 1.8); R.q0 ||= q0.clone().setFromRotationMatrix(R.rm); eu.setFromQuaternion(R.q0, 'YXZ'); q1.setFromEuler(eu.set(.02, eu.y, 1.45, 'YXZ')); q0.copy(R.q0).slerp(q1, smooth(0, 1, R.ry)); v0.set(e[12], e[13], e[14]); R.rm.compose(v0, q0, ONE); } this.rifle.group.matrix.copy(R.rm);
  }
}
const HWL = V3(-.045, -.075, .100), HWR = V3(.018, -.050, .110), UPv = V3(0, 1, 0), FWDb = V3(0, 0, -1), BACK = V3(0, 0, 1);
function segCaps(a, b, p, q, r) { // first entry of segment ab into a capsule, or null
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z, wx = a[0] - p.x, wy = a[1] - p.y, wz = a[2] - p.z, A = dx * dx + dy * dy + dz * dz, C = ux * ux + uy * uy + uz * uz, Bv = dx * ux + dy * uy + dz * uz, D = dx * wx + dy * wy + dz * wz, E = ux * wx + uy * wy + uz * wz; let s, t; const den = A * C - Bv * Bv;
  if (C < 1e-9) { t = 0; s = clamp(-D / A); } else { s = den > 1e-9 ? clamp((Bv * E - C * D) / den) : 0; t = (Bv * s + E) / C; if (t < 0) { t = 0; s = clamp(-D / A); } else if (t > 1) { t = 1; s = clamp((Bv - D) / A); } }
  const cx = wx + dx * s - ux * t, cy = wy + dy * s - uy * t, cz = wz + dz * s - uz * t, d2 = cx * cx + cy * cy + cz * cz; if (d2 > r * r) return null; return Math.max(0, s - Math.sqrt(r * r - d2) / Math.sqrt(A));
}
