// Bullets in flight: millisecond integration through a live wind field, then collision with snow,
// timber, rock, people and animals along every few centimetres of the path.
import { THREE, U, G, clamp, lerp, V3 } from './core.js';
import { T } from './terrain.js'; import * as Forest from './forest.js'; import { Bullet, AMMO, penetrate, wound, COLD } from './ballistics.js';

const S = [], n0 = V3();
// Deterministic wind: same on every machine for a given match clock, so shots land the same for everyone.
export function gustAt(t) { const a = Math.sin(t * .21 + 1.3) * .5 + Math.sin(t * .083 + .4) * .6 + Math.sin(t * .47 + 2.1) * .25; return clamp(.5 + a * .42); }
export function windNow(t) { const g = gustAt(t), b = G.baseWind, a = Math.sin(t * .11 + .7) * .22 + Math.sin(t * .29) * .08, k = .62 + .95 * g, c = Math.cos(a), s = Math.sin(a); return { x: (b.x * c - b.z * s) * k, z: (b.x * s + b.z * c) * k, g }; }
export function windAt(x, y, z, out) { // stronger with height above the snow, funnelled and slowed by the valley and the trees
  const w = G.windNow, h = Math.max(.3, y - T.h(clamp(x, -500, 500), clamp(z, -500, 500))), k = Math.min(1.5, Math.pow(h / 2, .16)) * (1 + .22 * Math.sin(x * .017 + G.time * .35) * Math.cos(z * .013 - G.time * .27)); out[0] = w.x * k; out[1] = 0; out[2] = w.z * k; return out;
}
export class Bullets {
  constructor(fx) { this.fx = fx; this.list = []; }
  launch(s, own) { const b = new Bullet(AMMO[s.cal], ...s.o, ...s.d, s.mv, COLD); b.shot = s; b.own = own; b.acc = 0; b.trace = 0; b.near = 1e9; this.list.push(b); return b; }
  clear() { this.list.length = 0; }
  update(dt) {
    for (let i = 0; i < this.list.length; i++) { const b = this.list[i]; b.acc += dt; const DT = .001, N = 3; while (b.alive && b.acc >= DT * N) { const a = [b.p[0], b.p[1], b.p[2]]; for (let k = 0; k < N; k++) b.step(DT, windAt); b.acc -= DT * N; this.sweep(b, a, b.p); if (b.t > 5 || b.speed < 60 || Math.abs(b.p[0]) > 1500 || Math.abs(b.p[2]) > 1500) b.alive = false; } if (!b.alive) { this.list.splice(i--, 1); this.onEnd?.(b); } }
  }
  sweep(b, a, e) {
    const dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-6) return; const u = [dx / L, dy / L, dz / L], ev = [];
    if (Math.abs(e[0]) < 511 && Math.abs(e[2]) < 511) { const hg = Math.min(a[1] - T.h(a[0], a[2]), e[1] - T.h(e[0], e[2])); if (hg < 3.5) { const t = T.ray(a[0], a[1], a[2], ...u, L); if (t <= L) ev.push({ t: t / L, k: 'ground' }); } if (hg < 22) for (const s of Forest.solids(a, e, S)) ev.push({ t: s.t, k: 'solid', s }); }
    else if (e[1] < T.height(e[0], e[2])) { b.alive = false; return; }
    for (const c of G.actors) { if (!c.alive || c.id === b.shot.by && b.t < .05) continue; const p = c.p; const q = clamp(((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (L * L)); if (Math.hypot(a[0] + dx * q - p.x, a[1] + dy * q - p.y - .8, a[2] + dz * q - p.z) > 2.6) continue; const h = c.soldier.hit(a, e); if (h) ev.push({ t: h.t, k: 'actor', c, h }); }
    if (G.animals) for (const an of G.animals.list) { const h = an.hit(a, e); if (h) ev.push({ t: h.t, k: 'animal', an, h }); }
    // the snap of a passing round
    for (const c of G.actors) if (c.alive && c.id !== b.shot.by) { const p = c.eye, q = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy + (p.z - a[2]) * dz) / (L * L)); const d = Math.hypot(a[0] + dx * q - p.x, a[1] + dy * q - p.y, a[2] + dz * q - p.z); const nk = 'n' + c.id; if (d < 9 && (b[nk] === undefined || d < b[nk])) b[nk] = d; else if (b[nk] !== undefined && d > b[nk] + .5 && !b['f' + nk]) { b['f' + nk] = 1; this.onNear?.(b, c, b[nk]); } }
    if (b.own) { b.trace += L; while (b.trace > 9) { b.trace -= 9; this.fx.puff({ x: e[0] - u[0] * b.trace, y: e[1] - u[1] * b.trace, z: e[2] - u[2] * b.trace, s0: .035, s1: .13, a: .075, life: .30, wind: 0, drag: 0, r: 1.3, g: 1.3, b: 1.35 }); } }
    if (!ev.length) return; ev.sort((x, y) => x.t - y.t);
    for (const v of ev) { const p = { x: a[0] + dx * v.t, y: a[1] + dy * v.t, z: a[2] + dz * v.t };
      if (v.k === 'ground') { const n = T.normal(p.x, p.z, n0), g = -(u[0] * n.x + u[1] * n.y + u[2] * n.z); this.fx.impact(p, n, 'snow', b.energy); G.mem?.stamp(p.x, p.z, Math.atan2(u[0], u[2]), .05 + b.energy * .00002, .10 + (1 - g) * .22, 4, .8); this.onImpact?.(b, p, 'snow'); if (g < .10 && b.energy > 900 && Math.random() < .3) { const d = 2 * g; for (let i = 0; i < 3; i++) b.v[i] = (b.v[i] + [n.x, n.y, n.z][i] * d * b.speed) * .55; b.p = [p.x, p.y + .05, p.z]; b.rico = 1; return; } b.alive = false; b.end = p; return; }
      if (v.k === 'solid') { const s = v.s, E = b.energy, n = { x: s.n[0], y: s.n[1], z: s.n[2] }; if (s.mat === 'rock') { const g = -(u[0] * n.x + u[1] * n.y + u[2] * n.z); this.fx.impact(p, n, 'rock', E); this.onImpact?.(b, p, 'rock'); if (g < .35 && g > 0) { for (let i = 0; i < 3; i++) b.v[i] = (b.v[i] + s.n[i] * 2 * g * b.speed) * .5 + (Math.random() - .5) * 60; b.p = [p.x + n.x * .05, p.y + n.y * .05, p.z + n.z * .05]; b.rico = 1; return; } b.alive = false; b.end = p; return; }
        if (s.mat === 'branch') { if (Math.random() < .5) { this.fx.impact(p, n, 'branch', E); this.onImpact?.(b, p, 'branch'); } penetrate(b, 'branch', s.len); continue; } this.fx.impact(p, n, 'wood', E); this.onImpact?.(b, p, 'wood'); if (!penetrate(b, 'wood', s.len)) { b.end = p; return; } b.pen = (b.pen || 0) + 1; this.fx.impact({ x: p.x + u[0] * s.len, y: p.y + u[1] * s.len, z: p.z + u[2] * s.len }, { x: u[0], y: u[1], z: u[2] }, 'wood', E * .6); const rest = 1 - v.t; b.p = [p.x + u[0] * (s.len + .02), p.y + u[1] * (s.len + .02), p.z + u[2] * (s.len + .02)]; return; }
      if (v.k === 'actor') { const E = b.energy; this.fx.blood(p, { x: u[0], y: u[1], z: u[2] }, 1); this.onHit?.(b, v.c, v.h.zone, E, p, u); if (!penetrate(b, 'flesh', .28)) { b.end = p; return; } b.p = [p.x + u[0] * .5, p.y + u[1] * .5, p.z + u[2] * .5]; return; }
      if (v.k === 'animal') { this.fx.blood(p, { x: u[0], y: u[1], z: u[2] }, .8); v.an.shot(p, u, b.energy, b.shot.by); this.onImpact?.(b, p, 'flesh'); if (!penetrate(b, 'flesh', .35)) { b.end = p; return; } b.p = [p.x + u[0] * .5, p.y + u[1] * .5, p.z + u[2] * .5]; return; }
    }
  }
}
