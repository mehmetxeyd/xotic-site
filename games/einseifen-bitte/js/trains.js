// The other U5 trains: they roll in on the outer tracks, stop, open up and leave again.
import { THREE, PI, min, max, abs, clamp, smooth } from './util.js';
import { U } from './glsl.js';
import { surf, pane } from './render.js';
import { OT } from './station.js';

const CARS = 3, GAP = 16.55, FAR = 46, N = CARS * 2, box = new THREE.Box3(), fr = new THREE.Frustum(), vp = new THREE.Matrix4();
export class Trains {
  constructor(scene, geo) {
    this.m = ['op', 'roof', 'glass'].map(k => { const g = new THREE.BufferGeometry(); for (const a in geo[k].attributes) g.setAttribute(a, geo[k].attributes[a]); g.setIndex(geo[k].index); const o = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); o.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aOpen', o); const m = new THREE.InstancedMesh(g, k === 'glass' ? pane('TRAIN') : this.mat ||= surf('TRAIN'), N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = k === 'glass' ? 4 : 2; m.count = 0; m.visible = false; scene.add(m); return m; });
    this.t = [1, -1].map(s => ({ s, x: s * OT, z: FAR, v: 0, on: false, phase: 'away', wait: s > 0 ? 9 : 34, time: 0, open: 0, dir: s > 0 ? 1 : -1 })); this.auto = true; this.every = [46, 84]; this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ';
  }
  // Lists the carriages that can be seen right now. The cut ignores height, so the same list serves the mirrored floor.
  show(cam, all) {
    let n = 0; const o = this.o; vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(vp);
    for (const t of this.t) { if (!t.on && !all) continue; const turned = t.s < 0, plat = t.s > 0 ? -1 : 1; for (let i = 0; i < CARS; i++) { const lz = (i - (CARS - 1) / 2) * GAP, z = t.z + (turned ? -lz : lz); if (!all) { if (abs(z) > 64) continue; box.min.set(t.x - 1.5, -5, z - 8.4); box.max.set(t.x + 1.5, 5, z + 8.4); if (!fr.intersectsBox(box)) continue; }
      const back = turned !== (i === 0), a = back ? -plat : plat; o.position.set(t.x, 0, z); o.rotation.y = back ? PI : 0; o.updateMatrix(); for (const m of this.m) { m.setMatrixAt(n, o.matrix); m.geometry.attributes.aOpen.setXY(n, a > 0 ? t.open : 0, a < 0 ? t.open : 0); } n++; } }   // doors open towards the platform
    for (const m of this.m) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aOpen.needsUpdate = true; } } this.drawn = n;
  }
  call(i) { const t = this.t[i]; if (t.phase === 'away') t.wait = min(t.wait, 3); }
  // ev(name, train): 'soon', 'in', 'brake', 'stop', 'open', 'board', 'back', 'close', 'go', 'gone'
  update(dt, ev) {
    for (const t of this.t) { t.time += dt; const A = 1.15, len = CARS * GAP;
      if (t.phase === 'away') { if (this.auto || t.wait < 4) t.wait -= dt; if (t.wait < 3.2 && !t.said) { t.said = 1; ev('soon', t); } if (t.wait <= 0) { t.phase = 'in'; t.z = -t.dir * (FAR + len / 2); t.v = Math.sqrt(2 * A * abs(t.z)); t.v = min(t.v, 13.5); t.on = true; t.said = 0; ev('in', t); } }
      else if (t.phase === 'in') { const left = abs(t.z), vmax = Math.sqrt(2 * A * max(left - .02, 0)); t.v = min(t.v, vmax); if (left < 46 && !t.br) { t.br = 1; ev('brake', t); } t.z += t.dir * max(t.v, .12) * dt; if (left < .03 || t.z * t.dir > 0) { t.z = 0; t.v = 0; t.phase = 'halt'; t.time = 0; t.br = 0; ev('stop', t); } }
      else if (t.phase === 'halt') { const q = t.time; if (q > .9 && !t.e1) { t.e1 = 1; ev('open', t); } if (q > 2.3 && !t.e2) { t.e2 = 1; ev('board', t); } if (q > 10.5 && !t.e3) { t.e3 = 1; ev('back', t); } if (q > 12.6 && !t.e4) { t.e4 = 1; ev('close', t); } t.open = smooth(.9, 2.1, q) * (1 - smooth(13.4, 14.8, q)); if (q > 16) { t.phase = 'out'; t.e1 = t.e2 = t.e3 = t.e4 = 0; ev('go', t); } }
      else if (t.phase === 'out') { t.v = min(t.v + A * .95 * dt, 16); t.z += t.dir * t.v * dt; if (abs(t.z) > FAR + 14 + len / 2) { t.phase = 'away'; t.on = false; t.v = 0; t.wait = this.every[0] + Math.random() * (this.every[1] - this.every[0]); ev('gone', t); } }
      const u = U.uTrains.value, on = t.on; if (t.s > 0) { u.z = t.z; u.w = on ? len : 0; } else { u.x = t.z; u.y = on ? len : 0; } }
  }
  // how loud: a moving train heard from z
  near(t, z) { const e = max(0, abs(t.z - z) - CARS * GAP / 2); return t.on ? 1 / (1 + (e / 13) ** 2) : 0; }
  stop() { for (const t of this.t) { t.phase = 'away'; t.on = false; t.wait = 12 + Math.random() * 20; t.said = 0; t.br = 0; t.v = 0; t.e1 = t.e2 = t.e3 = t.e4 = 0; t.open = 0; } U.uTrains.value.set(0, 0, 0, 0); for (const m of this.m) { m.count = 0; m.visible = false; } this.drawn = 0; }
}
void clamp;
