// Air-dropped illumination: the aircraft run, the parachute flare, its light, smoke and sparks.
// Everything derives from the call time and place, so every player sees the same flare without syncing it.
import { THREE, U, G, patch, clamp, lerp, smooth, V3, hash1 } from './core.js';
import { T } from './terrain.js'; import * as Sky from './sky.js'; import { amb } from './fx.js';

export const BURN = 36, INBOUND = 8.5; // seconds alight; seconds from the radio call to ignition
const COL = [1, .64, .25];
export class Flares {
  constructor(scene, fx) {
    this.fx = fx; this.list = []; this.cur = null; this.k = 0;
    // transport aircraft, mostly a silhouette with navigation lights
    const m = patch(new THREE.MeshLambertMaterial({ color: 0x23262b }), { key: 'plane', sunvis: false }), g = this.plane = new THREE.Group(), add = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
    const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(2.1 * Math.pow(Math.sin(Math.min(1, t * 3.2 + .02) * Math.PI / 2), .7) * (t > .62 ? 1 - Math.pow((t - .62) / .38, 1.5) * .88 : 1), t * 29 - 14)); } add(new THREE.LatheGeometry(pts, 14), 0, 0, 0, Math.PI / 2, 0, 0);
    add(new THREE.BoxGeometry(40, .45, 4), 0, 2, -1.5); add(new THREE.BoxGeometry(14, .3, 2.6), 0, 1.4, 12.6); add(new THREE.BoxGeometry(.4, 7, 3.6), 0, 4.6, 12, -.25); this.props = []; for (const x of [-11, -5.4, 5.4, 11]) { add(new THREE.CylinderGeometry(.62, .5, 4.6, 8), x, 1.6, -3.4, Math.PI / 2); this.props.push(add(new THREE.BoxGeometry(4, .25, .06), x, 1.6, -5.9)); }
    const li = (c, x, y, z, s) => { const o = new THREE.Mesh(new THREE.SphereGeometry(s, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), fog: false })); o.position.set(x, y, z); g.add(o); return o; }; this.nav = [li([9, .2, .1], -20, 2, -1.5, .28), li([.2, 9, 1.5], 20, 2, -1.5, .28), li([14, 14, 14], 0, 8.4, 12.6, .3)]; g.visible = false; scene.add(g);
    // canister and canopy
    const c = this.chute = new THREE.Group(); const cm = patch(new THREE.MeshLambertMaterial({ color: 0xcfc6b8, side: THREE.DoubleSide, emissive: 0x3a2411, emissiveIntensity: .8 }), { key: 'chute', sunvis: false }); const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 6, 0, 6.29, 0, 1.25), cm); canopy.position.y = 3.6; canopy.scale.y = .8; c.add(canopy); const lp = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; lp.push(0, .25, 0, Math.cos(a) * 1.18, 3.95, Math.sin(a) * 1.18); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); c.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x20160c }))); c.visible = false; scene.add(c);
    // star-burst seen by eye and lens
    this.star = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: U.uTime, w: { value: .1 } }, vertexShader: `uniform float w; varying vec2 u; void main(){ u=position.xy; vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=u*(-mv.z*w+2.); mv.z+=1.5; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float k,t; varying vec2 u; void main(){ float r=length(u), a=atan(u.y,u.x); float ray=pow(abs(sin(a*4.+.4)),28.)*.8+pow(abs(sin(a*7.+1.7+t*.05)),40.)*.45+pow(abs(sin(a*11.+.9)),30.)*.2; vec3 c=vec3(1.,.86,.62)*exp(-r*r*900.)*60.+vec3(1.,.55,.17)*(exp(-r*r*42.)*1.5+exp(-r*5.5)*.42)+vec3(1.,.62,.28)*ray*exp(-r*4.2)*.75*smoothstep(.02,.10,r); gl_FragColor=vec4(c*k*smoothstep(1.,.55,r),1.); }` })); this.star.frustumCulled = false; this.star.visible = false; this.star.renderOrder = 25; scene.add(this.star); for (const o of [g, c, this.star]) o.traverse(n => { n.layers.enable(1); n.layers.enable(2); });
    this.pos = V3(); this.lp = V3();
  }
  reset() { this.list.length = 0; this.cur = null; this.apply(0); this.plane.visible = this.chute.visible = this.star.visible = false; }
  // Queue a drop; a flare already burning (or inbound) pushes this one back so none is wasted.
  call(x, z, now, by) { const last = this.list[this.list.length - 1]; const t0 = Math.max(now + INBOUND, last ? last.t0 + BURN + 3 : 0); const h = hash1(x * .13 + z * .71) * 6.283; const f = { x, z, t0, by, h, y0: Math.max(T.h(x, z) + 128, T.h(clamp(x + 60, -500, 500), z) + 100) }; this.list.push(f); return f; }
  posAt(f, t, o) { const s = t - f.t0, W = G.baseWind || { x: 0, z: 0 }; return o.set(f.x + W.x * s * .55 + Math.sin(s * 1.05 + f.h) * 2.1, f.y0 - s * 2.35 - 6 * (1 - Math.exp(-s)), f.z + W.z * s * .55 + Math.cos(s * .85 + f.h) * 2.1); }
  active(t) { return this.list.find(f => t >= f.t0 && t < f.t0 + BURN); }
  level(t) { const f = this.active(t); if (!f) return 0; const s = t - f.t0; return smooth(0, .5, s) * (1 + .5 * Math.exp(-s * 3)) * smooth(BURN, BURN - 2.6, s) * (.93 + .07 * Math.sin(s * 31) * Math.sin(s * 17.3)) * (s > BURN - 4 ? .8 + .2 * Math.sin(s * 40) : 1); }
  apply(k) { const L = Sky.flareLight, e = 17500 * k; if (!L) return; L.color.setRGB(...COL); L.intensity = e; U.uFlareC.value.set(COL[0], COL[1] * .92, COL[2] * .8).multiplyScalar(k * .5); amb.uFlareL.value.set(...COL).multiplyScalar(e); }
  update(t, dt, cam) {
    const f = this.active(t), k = this.k = this.level(t); this.cur = f || null;
    if (f) { const p = this.posAt(f, t, this.pos), L = Sky.flareLight, gy = T.h(clamp(p.x, -500, 500), clamp(p.z, -500, 500)); U.uFlareP.value.copy(p); L.position.copy(p); L.target.position.set(p.x + .01, gy, p.z); L.target.updateMatrixWorld(); L.updateMatrixWorld(); this.chute.position.copy(p); this.chute.rotation.set(Math.cos(t * .85) * .1, t * .2, Math.sin(t * 1.05) * .1); this.star.position.copy(p); this.star.material.uniforms.k.value = k; this.star.material.uniforms.w.value = .16;
      this.puffT = (this.puffT || 0) + dt; while (this.puffT > .1) { this.puffT -= .1; this.fx.puff({ x: p.x, y: p.y + 1.2, z: p.z, vx: (Math.random() - .5), vy: 1.4, vz: (Math.random() - .5), s0: .7, s1: 5 + Math.random() * 3, a: .16, life: 7, drag: .7, wind: .7, r: .85, g: .8, b: .74 }); if (Math.random() < .5) this.sparks = (this.sparks || []).concat({ p: p.clone(), v: V3((Math.random() - .5) * 3, -3, (Math.random() - .5) * 3), t: 0 }).slice(-12); } }
    this.apply(k); this.chute.visible = this.star.visible = !!f; if (!f) U.uFlareP.value.y = -900;
    // aircraft pass for the next drop
    const n = this.list.find(f => t > f.t0 - INBOUND && t < f.t0 + 14); this.plane.visible = !!n; if (n) { const s = t - n.t0 + 1.6, v = 118, dx = Math.cos(n.h), dz = Math.sin(n.h); this.plane.position.set(n.x + dx * v * s, n.y0 + 95, n.z + dz * v * s); this.plane.rotation.set(0, Math.atan2(-dx, -dz), 0); this.props.forEach((p, i) => p.rotation.z = t * 41 + i); this.nav[2].visible = (t * 1.2 % 1) < .09; this.planeDist = this.plane.position.distanceTo(cam.position); } else this.planeDist = 1e9;
    // canister falls dark from the aircraft until it ignites
    return k;
  }
}
