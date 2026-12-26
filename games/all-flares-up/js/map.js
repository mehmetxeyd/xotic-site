// The round map in the corner. Hills, woods, the road and cabins are drawn once per match; the only thing
// marked on it is wolf country, solid red where the pack is and striped where it goes next.
import { clamp, damp, smooth, HALF, WORLD, NV, CELL } from './core.js';
import { T } from './terrain.js'; import * as Forest from './forest.js'; import { BOUND } from './actor.js';

const N = NV - 1; let base = null, made = null, stripes = null;
function chart() { // one pixel per ground cell, light from the north-west, a line every 10 m of height
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), d = im.data, H = T.H, at = (i, j) => H[clamp(j, 0, N) * NV + clamp(i, 0, N)];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * NV + i, h = H[k], x = (at(i + 3, j) - at(i - 3, j)) / 6 / CELL, z = (at(i, j + 3) - at(i, j - 3)) / 6 / CELL, lit = clamp(.45 + (x + z) * .9), line = Math.floor(h / 10) !== Math.floor(H[k + 1] / 10) || Math.floor(h / 10) !== Math.floor(H[k + NV] / 10), o = (j * N + i) * 4, rim = 1 - smooth(BOUND, HALF - 6, Math.hypot(i * CELL - HALF, j * CELL - HALF)); d[o] = 200 + 30 * lit; d[o + 1] = 214 + 22 * lit; d[o + 2] = 232 + 12 * lit; d[o + 3] = 255 * rim * (.08 + .5 * lit * lit + (line ? .14 : 0)); }
  g.putImageData(im, 0, 0); g.translate(HALF / CELL, HALF / CELL); g.scale(1 / CELL, 1 / CELL);
  g.fillStyle = 'rgba(14,20,26,.5)'; for (const t of Forest.W.trees) if (t.type !== 'shrub') { g.beginPath(); g.arc(t.x, t.z, 2.6, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(236,239,243,.5)'; g.lineWidth = 3; g.setLineDash([12, 8]); g.beginPath(); for (let w = -HALF; w <= HALF; w += 8) { let u = 0; for (let n = 0; n < 4; n++) { const [x, z] = T.fromValley(u, w); u -= T.roadD(x, z); } const [x, z] = T.fromValley(u, w); w > -HALF ? g.lineTo(x, z) : g.moveTo(x, z); } g.stroke(); g.setLineDash([]);
  g.fillStyle = '#eceff3'; for (const b of Forest.W.cabins) { g.save(); g.translate(b.x, b.z); g.rotate(Math.atan2(-b.sin, b.cos)); g.fillRect(-b.w * .8, -b.d * .8, b.w * 1.6, b.d * 1.6); g.restore(); } return c;
}
function hatch(g) { const c = document.createElement('canvas'); c.width = c.height = 10; const q = c.getContext('2d'); q.strokeStyle = 'rgba(255,84,56,.75)'; q.lineWidth = 2; q.beginPath(); for (const o of [-10, 0, 10]) { q.moveTo(o - 1, 11); q.lineTo(o + 11, -1); } q.stroke(); return g.createPattern(c, 'repeat'); }

export const survey = () => { base = chart(); made = T.H; }; // while loading, so nothing stutters later
export class Chart {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.R = 300; }
  // turns with you, you are in the middle; wide enough to show the way to the next circle
  draw(me, yaw, zone, dt, dead) {
    if (made !== T.H) survey(); const g = this.g, S = this.c.width, h = S / 2, n = zone.next || zone, want = clamp(Math.hypot(n.x - me.x, n.z - me.z) + n.r * .55, 70, 380); this.R = damp(this.R, want, 1.6, dt); const k = (h - 3) / this.R;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(h, h, h - 2, 0, 7); g.clip(); g.fillStyle = 'rgba(18,7,9,.5)'; g.fillRect(0, 0, S, S);
    g.translate(h, h); g.rotate(yaw); g.scale(k, k); g.translate(-me.x, -me.z); g.imageSmoothingEnabled = true; g.drawImage(base, -HALF, -HALF, WORLD, WORLD);
    const all = (x, z, r) => { g.beginPath(); g.rect(-2000, -2000, 4000, 4000); g.moveTo(x + r, z); g.arc(x, z, r, 0, 6.2832); };
    if (zone.next) { g.save(); g.beginPath(); g.arc(zone.x, zone.z, zone.r, 0, 7); g.clip(); all(n.x, n.z, n.r); stripes ||= hatch(g); stripes.setTransform?.(new DOMMatrix().scale(.5 * S / 168 / k)); g.fillStyle = stripes; g.globalAlpha = .8; g.fill('evenodd'); g.globalAlpha = 1; g.restore(); g.lineWidth = 1.6 / k; g.strokeStyle = 'rgba(255,120,92,.9)'; g.beginPath(); g.arc(n.x, n.z, n.r, 0, 7); g.stroke(); }
    all(zone.x, zone.z, zone.r); g.fillStyle = 'rgba(214,30,18,.52)'; g.fill('evenodd'); if (zone.r < BOUND) { g.lineWidth = 3 / k; g.strokeStyle = '#ff5a36'; g.beginPath(); g.arc(zone.x, zone.z, zone.r, 0, 7); g.stroke(); }
    g.restore(); const u = S / 168; if (!dead) { g.fillStyle = '#eceff3'; g.strokeStyle = 'rgba(18,7,9,.8)'; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(h, h - 8 * u); g.lineTo(h + 5.5 * u, h + 6 * u); g.lineTo(h, h + 3 * u); g.lineTo(h - 5.5 * u, h + 6 * u); g.closePath(); g.stroke(); g.fill(); }
    g.lineWidth = 1.5 * u; g.strokeStyle = 'rgba(236,239,243,.45)'; g.beginPath(); g.arc(h, h, h - 2, 0, 7); g.stroke();
    const a = yaw - Math.PI / 2, r = h - 11 * u; g.font = `700 ${12 * u}px "Familjen Grotesk",system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3 * u; g.strokeStyle = 'rgba(18,7,9,.7)'; g.strokeText('N', h + Math.cos(a) * r, h + Math.sin(a) * r); g.fillStyle = '#eceff3'; g.fillText('N', h + Math.cos(a) * r, h + Math.sin(a) * r);
  }
}
