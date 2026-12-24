// The other U5 trains: they roll in on the outer tracks, stop, open up and leave again.
import { THREE, PI, min, max, abs, clamp, smooth } from './util.js';
import { U } from './glsl.js';
import { surf, pane } from './render.js';
import { OT } from './station.js';

const CARS = 3, GAP = 16.55, FAR = 82;
export class Trains {
  constructor(scene, geo) {
    this.t = [1, -1].map(s => { const g = new THREE.Group(), mats = [0, 1].map(() => [surf(['TRAIN']), pane(['TRAIN'])]); for (let i = 0; i < CARS; i++) { const c = new THREE.Group(), [mat, gl] = mats[i ? 0 : 1]; for (const k of ['op', 'roof', 'glass']) { const m = new THREE.Mesh(geo[k], k === 'glass' ? gl : mat); m.frustumCulled = false; m.renderOrder = k === 'glass' ? 4 : 0; c.add(m); } c.position.z = (i - (CARS - 1) / 2) * GAP; if (i === 0) c.rotation.y = PI; g.add(c); } g.position.set(s * OT, 0, 0); g.rotation.y = s > 0 ? 0 : PI; g.visible = false; scene.add(g); return { s, g, mats, z: FAR, v: 0, on: false, phase: 'away', wait: s > 0 ? 9 : 34, time: 0, open: 0, dir: s > 0 ? 1 : -1 }; }); this.auto = true; this.every = [46, 84];
  }
  call(i) { const t = this.t[i]; if (t.phase === 'away') t.wait = min(t.wait, 3); }
  // ev(name, train): 'soon', 'in', 'brake', 'stop', 'open', 'board', 'back', 'close', 'go', 'gone'
  update(dt, ev) {
    for (const t of this.t) { t.time += dt; const A = 1.15, len = CARS * GAP;
      if (t.phase === 'away') { if (this.auto || t.wait < 4) t.wait -= dt; if (t.wait < 3.2 && !t.said) { t.said = 1; ev('soon', t); } if (t.wait <= 0) { t.phase = 'in'; t.z = -t.dir * (FAR + len / 2); t.v = Math.sqrt(2 * A * abs(t.z)); t.v = min(t.v, 15.5); t.g.visible = true; t.said = 0; ev('in', t); } }
      else if (t.phase === 'in') { const left = abs(t.z), vmax = Math.sqrt(2 * A * max(left - .02, 0)); t.v = min(t.v, vmax); if (left < 46 && !t.br) { t.br = 1; ev('brake', t); } t.z += t.dir * max(t.v, .12) * dt; if (left < .03 || t.z * t.dir > 0) { t.z = 0; t.v = 0; t.phase = 'halt'; t.time = 0; t.br = 0; ev('stop', t); } }
      else if (t.phase === 'halt') { const q = t.time; if (q > .9 && !t.e1) { t.e1 = 1; ev('open', t); } if (q > 2.3 && !t.e2) { t.e2 = 1; ev('board', t); } if (q > 10.5 && !t.e3) { t.e3 = 1; ev('back', t); } if (q > 12.6 && !t.e4) { t.e4 = 1; ev('close', t); } t.open = smooth(.9, 2.1, q) * (1 - smooth(13.4, 14.8, q)); if (q > 16) { t.phase = 'out'; t.e1 = t.e2 = t.e3 = t.e4 = 0; ev('go', t); } }
      else if (t.phase === 'out') { t.v = min(t.v + A * .95 * dt, 16); t.z += t.dir * t.v * dt; if (abs(t.z) > FAR + len / 2) { t.phase = 'away'; t.g.visible = false; t.v = 0; t.wait = this.every[0] + Math.random() * (this.every[1] - this.every[0]); ev('gone', t); } }
      t.g.position.z = t.z; const plat = t.s > 0 ? -1 : 1, turned = t.s > 0 ? 0 : 1; t.mats.forEach((m, i) => { const loc = (turned ^ i) ? -plat : plat; for (const q of m) q.uniforms.uOpen.value.set(loc > 0 ? t.open : 0, loc < 0 ? t.open : 0); });   // doors open towards the platform
      const u = U.uTrains.value, on = t.g.visible; if (t.s > 0) { u.z = t.z; u.w = on ? len : 0; } else { u.x = t.z; u.y = on ? len : 0; } }
  }
  // how loud: a moving train heard from z
  near(t, z) { const e = max(0, abs(t.z - z) - CARS * GAP / 2); return t.g.visible ? 1 / (1 + (e / 13) ** 2) : 0; }
  stop() { for (const t of this.t) { t.phase = 'away'; t.g.visible = false; t.wait = 12 + Math.random() * 20; t.said = 0; t.br = 0; t.v = 0; t.e1 = t.e2 = t.e3 = t.e4 = 0; t.open = 0; } U.uTrains.value.set(0, 0, 0, 0); }
}
void clamp;
