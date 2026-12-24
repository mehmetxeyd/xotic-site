// Rifles: procedural models with working bolts and magazines, hand choreography, optics data.
// Rifle space: bore axis on z (muzzle toward -z), origin at the trigger, y up. Scope axis at y = SIGHT.
import { THREE, U, patch, clamp, lerp, smooth, V3, rng } from './core.js';
import { AMMO } from './ballistics.js';

export const SIGHT = .055;
export const RIFLES = {
  ridge: { name: 'Ridge 85', cal: '762R', ammo: AMMO['762R'], mag: 5, spare: 25, feed: 'single', bolt: 1.25, barrel: .60, moa: .5, kick: 1.0, weight: 1.0, stock: 'wood', about: 'Walnut bolt gun fed one round at a time. Quiet to carry, forgiving in the wind.' },
  fell: { name: 'Fell 65', cal: '65CM', ammo: AMMO['65CM'], mag: 10, spare: 30, feed: 'mag', bolt: 1.05, barrel: .62, moa: .42, kick: .72, weight: 1.05, stock: 'chassis', about: 'Flattest trajectory and least drift. Wounds a little less than the big bores.' },
  karhu: { name: 'Karhu 42', cal: '338', ammo: AMMO['338'], mag: 5, spare: 15, feed: 'mag', bolt: 1.5, barrel: .69, moa: .55, kick: 1.7, weight: 1.35, stock: 'heavy', about: '.338 Magnum. Goes through cabin logs and tree trunks. Heavy, loud, slow to cycle.' },
  taiga: { name: 'Taiga SA', cal: '762S', ammo: AMMO['762S'], mag: 10, spare: 30, feed: 'mag', bolt: 0, semi: .42, barrel: .56, moa: 1.05, kick: .9, weight: 1.15, stock: 'dmr', about: 'Semi-automatic. Fast second shot, wider group at distance.' },
};
export const SCOPES = {
  mid: { name: '3–12×50', min: 3, max: 12, def: 8, len: .33, bell: .029, about: 'Wide view, quick to find a target. Best under 350 m.' },
  long: { name: '5–25×56', min: 5, max: 25, def: 12, len: .39, bell: .032, about: 'Precision glass. 10–15× suits most shots on this map.' },
  fixed: { name: '6×42', min: 6, max: 6, def: 6, len: .29, bell: .025, about: 'Old fixed glass. Small objective, so it glints half as far.' },
};
export const RETICLES = ['Tree', 'German post', 'Mil-dot'];

const mats = {};
function materials() {
  if (mats.metal) return mats; const grit = `float g1=texture2D(uNoise,vO.xz*vec2(9.,2.3)+vO.y*7.).y, g2=texture2D(uNoise,vO.zy*vec2(3.,21.)).x;`, P = { vpars: 'varying vec3 vO;', fpars: 'varying vec3 vO;', v: [['#include <begin_vertex>', '#include <begin_vertex>\n vO=position;']] };
  const std = (key, o, frag) => patch(new THREE.MeshStandardMaterial(o), { ...P, key, lift: .02, f: [['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n ${grit} ${frag}`]] });
  mats.metal = std('rmetal', { color: 0x24272b, metalness: .55, roughness: .6 }, 'roughnessFactor=clamp(.48+.35*g1,.3,.95); diffuseColor.rgb*=.75+.6*g2;');
  mats.steel = std('rsteel', { color: 0x8d9096, metalness: 1, roughness: .28 }, 'roughnessFactor=.2+.3*g1;');
  mats.wood = std('rwood', { color: 0x5a3520, metalness: 0, roughness: .6 }, 'float gr=texture2D(uNoise,vec2(vO.z*1.6,vO.y*14.+vO.x*9.)).x; diffuseColor.rgb*=.55+.95*gr; roughnessFactor=.5+.3*g1;');
  mats.poly = std('rpoly', { color: 0x9da39f, metalness: 0, roughness: .75 }, 'float cb=smoothstep(.50,.54,texture2D(uNoise,vO.zy*vec2(2.2,3.6)+vO.x).x); diffuseColor.rgb=mix(vec3(.60,.62,.63),vec3(.10,.115,.105),cb)*(.8+.3*g1);');
  mats.rubber = std('rrub', { color: 0x0d0e10, metalness: 0, roughness: .9 }, '');
  mats.cloth = std('rcloth', { color: 0xd9dde2, metalness: 0, roughness: 1 }, 'diffuseColor.rgb*=.68+.45*texture2D(uNoise,vO.zy*vec2(24.,40.)+vO.x*31.).y; float st=smoothstep(.62,.66,texture2D(uNoise,vO.zy*vec2(3.,5.)).y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.21,.20),st*.8);');
  mats.brass = std('rbrass', { color: 0xc3923f, metalness: 1, roughness: .25 }, ''); mats.copper = std('rcop', { color: 0xa85c38, metalness: 1, roughness: .3 }, '');
  mats.lens = patch(new THREE.MeshStandardMaterial({ color: 0x0a0d14, metalness: 1, roughness: .03, emissive: 0x05080c }), { key: 'rlens', f: [['#include <opaque_fragment>', 'float fr=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.); outgoingLight+=outgoingLight*vec3(.25,.7,.5)*2.*fr; \n#include <opaque_fragment>']] });
  return mats;
}
const cyl = (r0, r1, z0, z1, x = 0, y = 0, n = 18) => { const g = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), n); g.rotateX(-Math.PI / 2); g.translate(x, y, (z0 + z1) / 2); return g; };
const lathe = (pts, y = 0, n = 26) => { if (pts[0][0] > pts[pts.length - 1][0] || (pts.length > 4 && pts[1][0] > pts[pts.length - 1][0])) pts = [...pts].reverse(); const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(1e-4, p[1]), p[0])), n); g.rotateX(Math.PI / 2); g.translate(0, y, 0); return g; }; // pts [z, r]
const bx = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const side = (pts, w, bev = .009) => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 8 }); g.translate(0, 0, -(w - 2 * bev) / 2); g.rotateY(-Math.PI / 2); g.scale(-1, 1, 1); const i = g.index; if (!i) { const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv.array; for (let k = 0; k < p.length; k += 9) for (let q = 0; q < 3; q++) { let t = p[k + 3 + q]; p[k + 3 + q] = p[k + 6 + q]; p[k + 6 + q] = t; t = n[k + 3 + q]; n[k + 3 + q] = n[k + 6 + q]; n[k + 6 + q] = t; } } return g; };
const smoothPts = (p, k = 2) => { for (let i = 0; i < k; i++) { const o = []; p.forEach((a, j) => { const b = p[(j + 1) % p.length]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); }); p = o; } return p; };

function collapse(group, keep) { // one mesh per material instead of dozens of small parts
  const by = new Map(); for (const o of [...group.children]) if (o.isMesh && o !== keep) { if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); }
  for (const [mat, list] of by) { if (list.length < 2) continue; const pos = [], nor = [], uv = [], idx = []; for (const o of list) { const g = o.geometry, a = g.attributes, b = pos.length / 3; for (let i = 0; i < a.position.count; i++) { pos.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); uv.push(a.uv ? a.uv.getX(i) : 0, a.uv ? a.uv.getY(i) : 0); } if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(b + g.index.getX(i)); else for (let i = 0; i < a.position.count; i++) idx.push(b + i); group.remove(o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m); }
}
export function buildRifle(id, cfg = {}) {
  const R = RIFLES[id], sc = SCOPES[cfg.scope || 'long'], M = materials(), g = new THREE.Group(), add = (geo, m, p = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
  const mz = -.19 - R.barrel, stockM = R.stock === 'wood' ? M.wood : M.poly, r0 = id === 'karhu' ? .0165 : .0145, r1 = id === 'karhu' ? .0115 : .0095;
  // receiver and barrel
  add(lathe([[.075, .001], [.074, .0135], [.02, .0175], [-.12, .0178], [-.185, .0178], [-.19, r0], [-.25, r0 * .97], [-.34, lerp(r0, r1, .5)], [mz, r1], [mz - .001, .004]]), M.metal); add(bx(0, .012, -.05, .024, .016, .2), M.metal);
  add(bx(.012, .004, -.055, .014, .013, .082), M.rubber); // ejection port shadow
  // stock
  const wood = [[.335, -.010], [.17, -.004], [.085, -.030], [.03, -.016], [-.02, -.010], [-.22, -.011], [-.42, -.013], [-.435, -.026], [-.40, -.044], [-.20, -.056], [-.03, -.054], [.008, -.062], [.030, -.120], [.068, -.120], [.076, -.078], [.17, -.088], [.335, -.140]];
  const chas = [[.33, .012], [.17, .012], [.165, -.012], [.09, -.022], [.04, -.012], [-.02, -.010], [-.24, -.012], [-.47, -.014], [-.475, -.045], [-.26, -.050], [-.20, -.058], [-.04, -.056], [.006, -.062], [.026, -.135], [.062, -.140], [.074, -.075], [.12, -.062], [.20, -.070], [.23, -.115], [.33, -.128]];
  add(side(smoothPts(R.stock === 'wood' ? wood : chas), R.stock === 'heavy' ? .052 : .046), stockM); add(bx(0, -.068, .345, .038, .13, .022), M.rubber); if (R.stock !== 'wood') { add(side(smoothPts([[.285, .004], [.285, .030], [.262, .040], [.165, .036], [.150, .022], [.150, .004]]), .034, .011), M.rubber); for (let i = 0; i < 6; i++) add(bx(0, -.030, -.27 - i * .032, .051, .010, .018), M.rubber); }
  // trigger and guard
  { const t = new THREE.TorusGeometry(.021, .0024, 6, 16, Math.PI); t.rotateY(Math.PI / 2); t.rotateX(Math.PI); t.scale(1, .95, 1.35); t.translate(0, -.050, -.012); add(t, M.metal); const u = new THREE.TorusGeometry(.016, .0022, 5, 8, 1.3); u.rotateY(Math.PI / 2); u.translate(0, -.044, -.024); add(u, M.steel); }
  // bolt (animated)
  const bolt = new THREE.Group(); g.add(bolt); if (!R.semi) { add(cyl(.0088, .0088, .085, -.09), M.steel, bolt); add(cyl(.012, .010, .118, .07), M.metal, bolt); const a = -.62, h = new THREE.CylinderGeometry(.0042, .0052, .052, 8); h.rotateZ(Math.PI / 2); h.translate(.038, 0, 0); h.rotateZ(a); h.translate(0, 0, .035); add(h, M.steel, bolt); const k = new THREE.SphereGeometry(.0105, 12, 10); k.translate(.069 * Math.cos(a), .069 * Math.sin(a), .035); add(k, M.metal, bolt); } else add(bx(.02, .006, -.03, .018, .008, .016), M.metal, bolt);
  // magazine (animated)
  const mag = new THREE.Group(); g.add(mag); if (R.feed === 'mag') { const h = id === 'karhu' ? .075 : R.mag > 5 ? .085 : .06; add(side(smoothPts([[-.055, -.045], [-.150, -.045], [-.153, -.05 - h], [-.062, -.056 - h]], 1), .026, .004), M.metal, mag); add(bx(0, -.056 - h, -.107, .030, .008, .1), M.rubber, mag); } else add(bx(0, -.058, -.10, .026, .006, .10), M.metal);
  // muzzle device
  let muzzle = mz; if (cfg.muzzle === 'suppressor') { add(lathe([[mz + .03, .001], [mz + .03, .017], [mz + .02, .0205], [mz - .175, .0205], [mz - .182, .018], [mz - .182, .005]]), M.metal); muzzle = mz - .182; } else if (cfg.muzzle === 'brake') { add(lathe([[mz + .01, .001], [mz + .01, .0125], [mz - .055, .0135], [mz - .058, .005]]), M.metal); for (let i = 0; i < 3; i++) add(bx(0, 0, mz - .008 - i * .015, .0285, .012, .006), M.rubber); muzzle = mz - .058; } else add(cyl(r1 * 1.18, r1 * 1.18, mz + .014, mz), M.metal);
  // scope: ocular at z = +.05
  const S = new THREE.Group(); S.position.y = SIGHT; g.add(S); const oz = .05, L = sc.len, b = sc.bell; add(lathe([[oz, .0208], [oz + .004, .0225], [oz, .0238], [oz - .045, .0232], [oz - .052, .0205], [oz - .085, .0165], [oz - .10, .0155], [oz - L + .115, .0155], [oz - L + .055, b * .96], [oz - L, b], [oz - L - .003, b * .97], [oz - L, b * .90], [oz - L + .02, b * .88]]), M.metal, S);
  add(cyl(.0255, .0255, oz - .006, oz - .036, 0, 0, 30), M.rubber, S); const tz = oz - .155; add(cyl(.019, .019, tz + .02, tz - .02), M.metal, S); for (const [x, y, rz] of [[0, .028, 0], [.028, 0, -Math.PI / 2], [-.026, 0, Math.PI / 2]]) { const c = new THREE.CylinderGeometry(.0115, .0122, .022, 22); c.rotateZ(rz); c.translate(x, y, tz); add(c, M.metal, S); const k = new THREE.CylinderGeometry(.0124, .0124, .008, 16, 1); k.rotateZ(rz); k.translate(x * 1.15, y * 1.15, tz); add(k, M.rubber, S); }
  for (const z of [oz - .115, oz - L + .135]) { add(lathe([[z + .009, .0155], [z + .009, .0205], [z - .009, .0205], [z - .009, .0155]]), M.metal, S); add(bx(0, -.026, z, .026, .024, .016), M.metal, S); }
  const front = new THREE.CircleGeometry(b * .9, 28); front.rotateY(Math.PI); front.translate(0, 0, oz - L + .012); add(front, M.lens, S); const back = new THREE.CircleGeometry(.0208, 28); back.translate(0, 0, oz - .002); const ocular = add(back, M.lens, S);
  // bipod
  const bip = new THREE.Group(); bip.position.set(0, -.045, -.40); g.add(bip); add(bx(0, 0, 0, .05, .014, .03), M.metal, bip); const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * .022, -.004, 0); bip.add(l); const c = new THREE.CylinderGeometry(.0048, .0042, .23, 8); c.translate(0, -.115, 0); add(c, M.metal, l); const f = new THREE.SphereGeometry(.009, 8, 6); f.translate(0, -.232, 0); add(f, M.rubber, l); return l; });
  // sling, and winter cloth wound round barrel and scope
  { const c = new THREE.CatmullRomCurve3([V3(-.012, -.10, .29), V3(-.035, -.19, .08), V3(-.03, -.19, -.16), V3(-.012, -.055, -.36)]), sg = new THREE.TubeGeometry(c, 22, .011, 4); sg.scale(1, 1, 1); add(sg, M.rubber); }
  if (cfg.wrap) { const r = rng(id.length * 7 + 3), wrap = (z0, z1, ra, rb, y, p, step) => { for (let z = z0; z > z1; z -= step * r.range(.8, 1.15)) { const w = step * r.range(1.0, 1.4), rad = lerp(ra, rb, (z0 - z) / (z0 - z1)), q = rad * r.range(1.08, 1.2), c = lathe([[z, rad * .8], [z - w * .08, q], [z - w * .5, q * 1.06], [z - w * .92, q], [z - w, rad * .8]], 0, 14); c.translate(0, y, 0); add(c, M.cloth, p); } }; wrap(-.44, mz + .10, lerp(r0, r1, .75), r1, 0, g, .034); wrap(oz - L + .052, oz - L + .012, b * .98, b, 0, S, .022); wrap(oz - .012, oz - .040, .0245, .0245, 0, S, .016); for (let i = 0; i < 26; i++) { const z = -.45 - r() * (R.barrel * .5), l = r.range(.03, .085), t = bx(r.range(-.008, .008), -.010 - l / 2, z, .007, l, .0015, r.range(-.25, .25), r.range(-1, 1), r.range(-.3, .3)); add(t, M.cloth); } }
  // a loose round for hand loading
  const round = new THREE.Group(); const cz = lathe([[.027, .001], [.027, .0062], [.024, .0052], [.022, .0062], [-.016, .0060], [-.022, .0044], [-.028, .0044]], 0, 14); add(cz, M.brass, round); add(lathe([[-.026, .0042], [-.036, .0040], [-.048, .0022], [-.053, .0002]], 0, 12), M.copper, round); round.visible = false; g.add(round);
  for (const q of [g, bolt, mag, S, bip, ...legs, round]) collapse(q, ocular);
  return { group: g, bolt, mag, legs, round, ocular, scopeGroup: S, muzzle, R, sc, cfg, ejectAt: V3(.03, .01, -.05), objective: V3(0, SIGHT, oz - L), ocularZ: oz };
}

// ---- hand choreography. Everything is expressed in rifle space ----
export const GRIP_R = V3(0, -.080, .034), GRIP_L = V3(0, -.034, -.27);
const kf = (t, ...k) => { for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) { const u = clamp((t - k[i][0]) / Math.max(1e-6, k[i + 1][0] - k[i][0])), e = u * u * (3 - 2 * u), a = k[i][1], b = k[i + 1][1]; return Array.isArray(a) ? a.map((v, j) => lerp(v, b[j], e)) : lerp(a, b, e); } return k[k.length - 1][1]; };
const KNOB = (lift, slide) => { const a = -.62 + lift * 1.13; return [.069 * Math.cos(a) + .012, .069 * Math.sin(a) + .004, .035 + slide]; };
const out = { rp: [0, 0, 0], rr: [0, 0, 0], lp: [0, 0, 0], lr: [0, 0, 0], tilt: [0, 0, 0], off: [0, 0, 0], bolt: [0, 0], mag: [0, 0, 0, 1], round: null };
// act: {type, t (0..1), n}. Returns offsets for hands, bolt, magazine and the whole rifle.
export function pose(rf, act) {
  const o = out, G0 = [GRIP_R.x, GRIP_R.y, GRIP_R.z], L0 = [GRIP_L.x, GRIP_L.y, GRIP_L.z]; o.rp = G0; o.rr = [0, 0, 0]; o.lp = L0; o.lr = [0, 0, 0]; o.tilt = [0, 0, 0]; o.off = [0, 0, 0]; o.bolt = [0, 0]; o.mag = [0, 0, 0, 1]; o.round = null; if (!act) return o; const t = act.t, H = [.25, .55, -.75];
  const cyc = (a, b, c, d, e, f) => { o.bolt = [kf(t, [a, 0], [b, 1], [e, 1], [f, 0]), kf(t, [b, 0], [c, .098], [d, .098], [e, 0])]; };
  if (act.type === 'bolt') { cyc(.16, .28, .46, .52, .72, .84); const k = KNOB(o.bolt[0], o.bolt[1]); const w = kf(t, [0, 0], [.16, 1], [.84, 1], [1, 0]); o.rp = G0.map((v, i) => lerp(v, k[i] + [.030, .012, .022][i], w)); o.rr = H.map(v => v * w); o.tilt = [kf(t, [0, 0], [.4, .035], [.7, -.02], [1, 0]), kf(t, [0, 0], [.45, -.03], [1, 0]), kf(t, [0, 0], [.3, .10], [.75, .08], [1, 0])]; const e = kf(t, [0, 0], [.18, 1], [.84, 1], [1, 0]); o.off = [-.075 * e, .035 * e + kf(t, [0, 0], [.4, -.012], [1, 0]), -.17 * e + kf(t, [.28, 0], [.48, .014], [.72, -.008], [1, 0])]; }
  else if (act.type === 'open') { o.bolt = [kf(t, [.3, 0], [.55, 1]), kf(t, [.55, 0], [.95, .098])]; const k = KNOB(o.bolt[0], o.bolt[1]), w = kf(t, [0, 0], [.3, 1]); o.rp = G0.map((v, i) => lerp(v, k[i] + [.030, .012, .022][i], w)); o.rr = H.map(v => v * w); o.tilt = [0, 0, kf(t, [0, 0], [1, .42])]; o.off = [0, kf(t, [0, 0], [1, -.05]), 0]; }
  else if (act.type === 'load1') { o.bolt = [1, .098]; o.tilt = [kf(t, [.5, 0], [.72, .04], [1, 0]), 0, .42]; o.off = [0, -.05, 0]; const k = KNOB(1, .098), st = act.n ? [.07, .03, .01] : [k[0] + .03, k[1] + .012, k[2] + .022]; const pocket = [.16, -.34, .22], port = [.046, .052, -.030]; o.rp = kf(t, [0, st], [.32, pocket], [.40, pocket], [.70, port], [.84, [.040, .036, -.034]], [1, [.07, .03, .01]]); o.rr = kf(t, [0, H], [.35, [.9, 0, -.3]], [.7, [.5, .9, -1.2]], [1, H]); if (t > .36 && t < .86) o.round = [o.rp[0] - .040, o.rp[1] - .010, o.rp[2] - .032, t < .7 ? .5 * (1 - t) : 0]; }
  else if (act.type === 'close') { o.bolt = [kf(t, [.55, 1], [.75, 0]), kf(t, [.18, .098], [.5, 0])]; const k = KNOB(o.bolt[0], o.bolt[1]), w = kf(t, [0, .9], [.18, 1], [.76, 1], [1, 0]); o.rp = G0.map((v, i) => lerp(v, k[i] + [.030, .012, .022][i], w)); o.rr = H.map(v => v * w); o.tilt = [0, 0, kf(t, [0, .42], [1, 0])]; o.off = [0, kf(t, [0, -.05], [1, 0]), 0]; }
  else if (act.type === 'mag') { const m = kf(t, [.18, [0, 0, 0]], [.26, [0, -.03, .005]], [.42, [-.06, -.34, .16]], [.52, [-.08, -.40, .20]], [.70, [-.01, -.07, .02]], [.76, [0, -.035, .004]], [.80, [0, 0, 0]]); o.mag = [...m, t > .42 && t < .52 ? 0 : 1]; const at = [m[0] - .008, m[1] - .10, m[2] - .105], w = kf(t, [0, 0], [.16, 1], [.84, 1], [1, 0]); o.lp = L0.map((v, i) => lerp(v, at[i], w)); o.lr = [0, 0, 0].map((v, i) => [.0, .35, .15][i] * w); const jolt = t > .79 && t < .86 ? Math.sin((t - .79) / .07 * 3.14) * .016 : 0; o.tilt = [kf(t, [0, 0], [.2, .10], [.8, .13], [1, 0]) + jolt * 2, 0, kf(t, [0, 0], [.2, -.34], [.82, -.30], [1, 0])]; o.off = [kf(t, [0, 0], [.25, -.02], [.8, -.02], [1, 0]), kf(t, [0, 0], [.25, .015], [.8, .02], [1, 0]) + jolt, 0]; }
  else if (act.type === 'semi') { o.bolt = [0, kf(t, [0, 0], [.35, .06], [1, 0])]; }
  else if (act.type === 'bandage') { const w = kf(t, [0, 0], [.12, 1], [.9, 1], [1, 0]), s = Math.sin(t * 40) * .03; o.off = [.02 * w, -.36 * w, .05 * w]; o.tilt = [-.7 * w, .25 * w, 0]; o.rp = G0.map((v, i) => lerp(v, [-.20 + s, .30 + s * .6, .02][i], w)); o.rr = [0, 0, .4 * w]; o.lp = L0.map((v, i) => lerp(v, [-.17, .24, -.10][i], w)); }
  else if (act.type === 'radio') { const w = kf(t, [0, 0], [.2, 1], [.8, 1], [1, 0]); o.off = [.02 * w, -.10 * w, 0]; o.tilt = [-.25 * w, 0, .1 * w]; o.lp = L0.map((v, i) => lerp(v, [-.14, .20, .06][i], w)); o.lr = [1.2 * w, 0, -.6 * w]; }
  if (act.type === 'mag' || act.type === 'load1' || act.type === 'open' || act.type === 'close') { const e = act.type === 'open' ? smooth(0, .6, t) : act.type === 'close' ? smooth(1, .5, t) : act.type === 'mag' ? kf(t, [0, 0], [.15, 1], [.88, 1], [1, 0]) : 1; o.off[0] -= .05 * e; o.off[1] += .055 * e; o.off[2] -= .10 * e; }
  return o;
}
export function apply(rf, p, prone) { rf.bolt.rotation.z = p.bolt[0] * 1.13; rf.bolt.position.z = p.bolt[1]; rf.mag.position.set(p.mag[0], p.mag[1], p.mag[2]); rf.mag.visible = p.mag[3] > 0; rf.round.visible = !!p.round; if (p.round) { rf.round.position.set(p.round[0], p.round[1], p.round[2]); rf.round.rotation.set(p.round[3], 0, 0); } rf.legs.forEach((l, i) => { const s = i ? 1 : -1; l.rotation.set(lerp(1.5, 0, prone), 0, s * lerp(.03, .36, prone)); }); }
