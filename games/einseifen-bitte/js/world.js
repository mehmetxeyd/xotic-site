// Aiming and walking: exact rays against every washable cell, boxes for everything else, and the floor you can stand on.
import { V, min, max, abs, floor, sqrt, clamp, rayBox } from './util.js';
import { U } from './glsl.js';
import { DOORS, DH, IZ0, IZ1, YB, OX, LW } from './car.js';
import { GANG, END, KIOSK } from './station.js';

export class World {
  constructor(A, S, car, station) {
    this.A = A; this.S = S; this.car = car; this.station = station; this.all = [...car, ...station]; const p = A.geo.attributes.position.array, n = A.n, q = this.q = new Float32Array(n * 9); this.m2 = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const o = i * 12; for (let k = 0; k < 3; k++) { q[i * 9 + k] = p[o + k]; q[i * 9 + 3 + k] = p[o + 3 + k] - p[o + k]; q[i * 9 + 6 + k] = p[o + 9 + k] - p[o + k]; } this.m2[i * 2] = q[i * 9 + 3] ** 2 + q[i * 9 + 4] ** 2 + q[i * 9 + 5] ** 2; this.m2[i * 2 + 1] = q[i * 9 + 6] ** 2 + q[i * 9 + 7] ** 2 + q[i * 9 + 8] ** 2; }
    // inside the car: seats and screens in the way; outside: whatever stands on the platform
    this.gang = 0;   // footbridges: 0 down, 1 up or moving
    this.block = [...car.filter(b => b.tag === 'seat' || (b.tag === 'metal' && b.x1 - b.x0 > .5 && b.z1 - b.z0 < .1)), ...station.filter(b => b.walk)]; this.gone = false;
    // where feet can go; the first two are the footbridges
    this.free = [[-1.9, 1.9, GANG[0] + .16, GANG[1] - .24], [-1.9, 1.9, -GANG[1] + .24, -GANG[0] - .16], [1.68, 6.02, -20, 20], [-6.02, -1.68, -20, 20], [1.68, 2.15, -END + .3, END - .3], [-2.15, -1.68, -END + .3, END - .3], [4.85, 6.02, -END + .3, END - .3], [-6.02, -4.85, -END + .3, END - .3]]; this.inside = [-.99, .99, IZ0 + .24, IZ1 - .24];
  }
  // nearest thing along a ray: { t, p, n, sheet?, u, v, cell, tag }
  hit(o, d, far = 12, plat = true) {
    const { C, sheets } = this.A, D = U.uDoor.value, q = this.q, m = this.m2; let best = far, bi = -1, ba = 0, bb = 0;
    if (!this.gone || plat) for (let i = 0; i < this.A.n; i++) { const s = sheets[C.sheet[i]]; if (this.gone && s.group !== 'plat') continue; const nx = C.nx[i], ny = C.ny[i], nz = C.nz[i], dn = nx * d.x + ny * d.y + nz * d.z; if (dn > -.02) continue; const k = i * 9, ox = q[k] - o.x, oy = q[k + 1] - o.y, oz = q[k + 2] + D[C.leaf[i]] - o.z, t = (ox * nx + oy * ny + oz * nz) / dn; if (t < .01 || t >= best) continue; const x = d.x * t - ox, y = d.y * t - oy, z = d.z * t - oz, a = (x * q[k + 3] + y * q[k + 4] + z * q[k + 5]) / m[i * 2], b = (x * q[k + 6] + y * q[k + 7] + z * q[k + 8]) / m[i * 2 + 1]; if (a < -.01 || b < -.01 || a > 1.01 || b > 1.01) continue; best = t; bi = i; ba = a; bb = b; }
    let box = null, ax = 0; for (const b of this.gone ? this.station : this.all) { if (b.gang && (b.gang === 2) !== (this.gang > 0)) continue; if (b.tag === 'seat' || b.bent || b.leaf || b.win) continue; if (!b.plat || !plat) { const t = rayBox(b, o.x, o.y, o.z, d.x, d.y, d.z, best - .02); if (t > 0) { best = t; box = b; ax = b._ax; } } else { const t = rayBox(b, o.x, o.y, o.z, d.x, d.y, d.z, best - .02); if (t > 0 && !(b._ax === 1 && abs(o.z + d.z * t) < 11.5)) { best = t; box = b; ax = b._ax; } } }
    const p = [o.x + d.x * best, o.y + d.y * best, o.z + d.z * best];
    if (box) return { t: best, p, n: [ax === 0 ? -Math.sign(d.x) : 0, ax === 1 ? -Math.sign(d.y) : 0, ax === 2 ? -Math.sign(d.z) : 0], tag: box.tag, sheet: null };
    if (bi < 0) return null; const s = sheets[C.sheet[bi]], w = s.w, us = this.cellU(bi), u = us[0] + (us[2] - us[0]) * clamp(ba), v = us[1] + (us[3] - us[1]) * clamp(bb); void w; return { t: best, p, n: [C.nx[bi], C.ny[bi], C.nz[bi]], sheet: s, u, v, cell: bi, tag: s.name === 'bench' ? 'seat' : s.group === 'plat' || s.name === 'floor' ? 'floor' : this.glass(s, u, v) ? 'glass' : 'metal' };
  }
  cellU(i) { const s = this.A.sheets[this.A.C.sheet[i]], a = this.A.geo.attributes.aAt.array, r = s.rect, o = i * 8; return [(a[o] * this.A.W - r.x) / s.d, (a[o + 1] * this.A.H - r.y) / s.d, (a[o + 4] * this.A.W - r.x) / s.d, (a[o + 5] * this.A.H - r.y) / s.d]; }
  glass(s, u, v) { if (!s.uz) return false; const y = s.group === 'out' ? v + YB : v, z = s.uz(u); if (y < .95 || y > 1.92) return false; const a = abs(((z + 4.75 / 2) % 4.75 + 4.75) % 4.75 - 4.75 / 2); return a > 1.36 || (a > .15 && a < .49) || (z > 6.7 && s.group === 'out') || z < -6.1; }
  // where a falling drop ends up. Fast: boxes only, then the matching sheet.
  land(o, d, far) { let best = far, box = null, ax = 0; for (const b of this.gone ? this.station : this.all) { if (b.gang && (b.gang === 2) !== (this.gang > 0)) continue; if (b.leaf && abs(U.uDoor.value[b.leaf]) > .02) continue; const t = rayBox(b, o.x, o.y, o.z, d.x, d.y, d.z, best); if (t > 0) { best = t; box = b; ax = b._ax; } } if (!box) return null; const x = o.x + d.x * best, y = o.y + d.y * best, z = o.z + d.z * best, S = this.S; let s = null, u = 0, v = 0;
    if (ax === 1 && d.y < 0 && y > -.05 && y < .02) { if (abs(x) > 1.42) { s = x > 0 ? S.platR : S.platL; u = z + 11.5; v = abs(x) - 1.42; } else if (abs(x) < 1.22 && z > IZ0 && z < IZ1) { s = S.floor; u = z - IZ0; v = x + 1.22; } } else if (ax === 0 && box.tag === 'metal' && abs(x) > 1.1 && abs(x) < 1.4 && y < 2.2) { const o_ = abs(x) > 1.27, k = x > 0 ? 'R' : 'L'; s = S[(o_ ? 'out' : 'in') + k]; u = s.zu(z); v = o_ ? y - YB : y; }
    return { t: best, p: [x, y, z], sheet: s, u, v, ax, tag: box.tag }; }
  ok(x, z, r = .20) {
    const I = this.inside; let good = false; for (let i = this.gang > 0 ? 2 : 0; i < this.free.length; i++) { const f = this.free[i]; if (x > f[0] && x < f[1] && z > f[2] && z < f[3]) { good = true; break; } }
    if (!this.gone) { if (!good && x > I[0] && x < I[1] && z > I[2] && z < I[3]) good = true; if (!good && abs(x) > .9 && abs(x) < 1.8) for (let i = 0; i < 3; i++) if (abs(z - DOORS[i]) < DH - .17 && this.open(x > 0 ? 1 : -1, i)) { good = true; break; } }
    if (!good) return false; for (const b of this.block) { if (b.gang && (b.gang === 2) !== (this.gang > 0)) continue; if (this.gone && abs(b.x0) < 1.3 && abs(b.x1) < 1.3) continue; if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false; } return true;
  }
  open(side, i) { return abs(U.uDoor.value[(side > 0 ? 0 : 6) + i * 2 + 1]) > .5; }
  isIn(x, z) { return !this.gone && abs(x) < 1.28 && z > IZ0 && z < IZ1; }
  onBridge(x, z) { return abs(x) < 1.9 && abs(z) > GANG[0] - .1 && abs(z) < GANG[1] + .1; }
  // which door is being looked at or stood next to
  door(o, d) { let best = null, bd = 2.3; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const t = (s * OX - o.x) / (d.x || 1e-6); if (t < 0 || t > bd) continue; const z = o.z + d.z * t, y = o.y + d.y * t; if (abs(z - DOORS[i]) < LW + .1 && y > -.2 && y < 2.2) { bd = t; best = { side: s, i }; } } return best; }
  kiosk(o, d) { const t = (KIOSK.x0 - .1 - o.x) / (d.x || 1e-6); if (t < 0 || t > 3) return false; const z = o.z + d.z * t, y = o.y + d.y * t; return z > KIOSK.z0 - .1 && z < KIOSK.z1 + .1 && y > .2 && y < 3.1 && o.x < KIOSK.x0; }
}
// Walking, crouching and looking around.
export class Player {
  constructor(world) { this.w = world; this.x = 3.4; this.z = 9.6; this.yaw = 0; this.pitch = 0; this.vx = this.vz = 0; this.h = 1.66; this.crouch = false; this.LOW = .70; this.bend = null; this.aim = null; this.speed = 0; this.step = 0; this.look = [0, 0]; this.dx = this.dy = 0; }
  put(x, z, tx, ty, tz) { this.x = x; this.z = z; this.vx = this.vz = 0; this.yaw = Math.atan2(-(tx - x), -(tz - z)); this.pitch = Math.atan2(ty - this.h, Math.hypot(tx - x, tz - z)); }
  turn(dx, dy) { this.yaw -= dx; this.pitch = clamp(this.pitch - dy, -1.5, 1.5); this.dx += dx * 400; this.dy += dy * 400; }
  update(dt, k) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), l = max(1, sqrt(k.x * k.x + k.y * k.y)), v = (this.crouch ? 1.35 : this.h < 1.3 ? 1.6 : k.run ? 3.7 : 2.25) / l, tx = (k.x * c - k.y * s) * v, tz = (-k.x * s - k.y * c) * v, a = 1 - Math.exp(-dt * 11); this.vx += (tx - this.vx) * a; this.vz += (tz - this.vz) * a;
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt, w = this.w; if (!w.ok(this.x, this.z)) this.rescue(); if (w.ok(nx, nz)) { this.x = nx; this.z = nz; } else if (w.ok(nx, this.z)) { this.x = nx; this.vz *= .5; } else if (w.ok(this.x, nz)) { this.z = nz; this.vx *= .5; } else { this.vx = this.vz = 0; }
    this.speed = sqrt(this.vx * this.vx + this.vz * this.vz); this.step += this.speed * dt; const h0 = this.h, to = this.crouch ? this.LOW : this.bend ?? 1.66; this.h += clamp((to - h0) * (1 - Math.exp(-dt * 8)), -2.4 * dt, 2.4 * dt); if (this.aim && (this.crouch || this.bend !== null) && abs(this.h - h0) > 1e-5) { const d = max(.25, Math.hypot(this.aim[0] - this.x, this.aim[2] - this.z)); this.pitch = clamp(this.pitch + Math.atan2(this.aim[1] - this.h, d) - Math.atan2(this.aim[1] - h0, d), -1.5, 1.5); } this.look = [this.dx, this.dy]; this.dx = this.dy = 0;
  }
  rescue() { for (let r = .05; r < 6; r += .1) for (let i = 0; i < 16; i++) { const x = this.x + Math.cos(i * .3927) * r, z = this.z + Math.sin(i * .3927) * r; if (this.w.ok(x, z)) { this.x = x; this.z = z; return; } } }
  apply(cam) { const b = Math.sin(this.step * 5.2 * .5) * .012 * min(1, this.speed); cam.position.set(this.x, this.h + b, this.z); cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); cam.updateMatrixWorld(true); }
}
void floor;
