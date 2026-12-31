// What you read: the screen on the steering wheel and the few numbers over the picture.
import { THREE, clamp } from './core.js';
import { setDash } from './car.js';
export const clock = t => { if (!(t > 0)) return '–:––.–––'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(3).padStart(6, '0'); };
export class Dash {
  constructor() { const c = this.c = document.createElement('canvas'); c.width = 512; c.height = 288; this.g = c.getContext('2d', { alpha: false }); const t = this.t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setDash(t); this.n = 0; }
  draw(d) {
    const g = this.g, F = (w, s) => { g.font = `700 ${s}px "B612 Mono", monospace`; g.fillStyle = w; }; g.fillStyle = '#020304'; g.fillRect(0, 0, 512, 288); const N = 15, k = clamp((d.rev - .55) / .42), on = Math.round(k * N), fl = k >= .99 && (this.n++ & 1); for (let i = 0; i < N; i++) { g.fillStyle = i < on && !fl ? i < 5 ? '#19e05a' : i < 10 ? '#ff2a1c' : '#3a7dff' : '#14171a'; g.beginPath(); g.roundRect(14 + i * 32.6, 12, 26, 20, 5); g.fill(); }
    g.textAlign = 'center'; F('#fff', 168); g.fillText(d.gear, 256, 196); g.fillStyle = '#20262b'; g.fillRect(158, 50, 2, 190); g.fillRect(352, 50, 2, 190); g.textAlign = 'left'; F('#8c979f', 20); g.fillText(d.unit, 18, 72); g.fillText(d.l3, 18, 170); g.fillText(d.l1, 368, 72); g.fillText(d.l2, 368, 170); F('#fff', 58); g.fillText(d.v1, 366, 126); g.fillText(d.speed, 14, 126); F('#ffd23a', 40); g.fillText(d.v2, 366, 218); F('#5ce0ff', 40); g.fillText(d.v3, 14, 218);
    g.fillStyle = '#101417'; g.fillRect(14, 252, 484, 22); g.fillStyle = '#19c06a'; g.fillRect(14, 252, 240 * d.thr, 22); g.fillStyle = '#e0301c'; g.fillRect(498 - 240 * d.brk, 252, 240 * d.brk, 22); this.t.needsUpdate = true;
  }
}
// the shape of the lap, with everyone on it
export class Map2 {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); }
  set(T) { this.T = T; const n = T.X.length; let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (let i = 0; i < n; i += 4) { a = Math.min(a, T.X[i]); b = Math.max(b, T.X[i]); d = Math.min(d, T.Z[i]); e = Math.max(e, T.Z[i]); } const W = this.c.width = 340, H = this.c.height = 340, k = this.k = Math.min((W - 30) / (b - a), (H - 30) / (e - d)); this.p = (x, z) => [W / 2 - (x - (a + b) / 2) * k, H / 2 - (z - (d + e) / 2) * k]; const o = this.o = new Path2D(); for (let i = 0; i <= n; i += 3) { const j = i % n, q = this.p(T.X[j], T.Z[j]); i ? o.lineTo(...q) : o.moveTo(...q); } o.closePath(); }
  draw(me, L) { const g = this.g; g.clearRect(0, 0, 340, 340); g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 11; g.stroke(this.o); g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 4; g.stroke(this.o); for (const c of L) { const [x, y] = this.p(c.x, c.z); g.fillStyle = '#' + c.team.c[c.team.c[0] < 0x202020 ? 1 : 0].toString(16).padStart(6, '0'); g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); } const [x, y] = this.p(me.x, me.z); g.fillStyle = '#ffb02e'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.stroke(); }
}
