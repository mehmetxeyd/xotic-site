// The others in your sky. Between two messages each aircraft flies on by its last speed, pull and turn, so that you can hold formation with it.
import { THREE, U, V3, WORLD, clamp, lerp, damp, smooth, mod, vnoise, DEG } from './core.js';
import { Jet, JETS, loadModel } from './jet.js';
import { CATS } from './ship.js';
import { Plume, Vapour, Trail } from './fx.js';

export const INK = ['#9fd0ff', '#ffc46b', '#93e6a2', '#ff9d8a', '#dcb0ff', '#f3e27c', '#7fe6d8', '#ffb3d6'];
const B = { AWAY: 1, DEAD: 2, CAT: 4, GO: 8, CAT2: 16, BRAKE: 32 }, r = (v, k) => Math.round(v * k) / k, fin = Number.isFinite, dq = new THREE.Quaternion(), ax = V3(), im = new THREE.Matrix4();
const near = (a, b) => Math.round((b - a) / WORLD) * WORLD; // the world repeats: which copy of it is closest

// what this aircraft tells the others: time, place, attitude, speed, turn, engine, wheels, g and a few flags
export function tell(G, now) {
  const f = G.fl, c = G.cat, away = G.state === 'menu' || G.paused, dead = G.state === 'dead', p = dead ? G.dead.P : f.p, k = (away ? B.AWAY : 0) | (dead ? B.DEAD : 0) | (c ? B.CAT | (c.go ? B.GO : 0) | (c.i ? B.CAT2 : 0) : 0) | (f.brk > .3 ? B.BRAKE : 0);
  return [Math.round(now * 1000), r(mod(p.x, WORLD), 100), r(p.y, 100), r(mod(p.z, WORLD), 100), r(f.q.x, 1e4), r(f.q.y, 1e4), r(f.q.z, 1e4), r(f.q.w, 1e4), r(f.v.x, 100), r(f.v.y, 100), r(f.v.z, 100), r(f.w.x, 1000), r(f.w.y, 1000), r(f.w.z, 1000), r(f.spool, 100), r(f.ab, 100), r(f.gear, 100), r(f.nz, 10), k];
}

export class Mate {
  constructor(G, id, name, jet, ink) { this.G = G; this.id = id; this.n = name; this.ink = ink; this.p = V3(); this.v = V3(); this.q = new THREE.Quaternion(); this.w = V3(); this.away = true; this.d = 1e9; this.seed = parseInt(id.slice(0, 4), 16) % 97 || 1; this.spool = .4; this.ab = 0; this.gear = 0; this.nz = 1; this.at = V3(); this.body(jet); }
  async body(name) {
    if (!JETS[name]) name = 'kestrel'; if (name === this.name) return; this.name = name; const m = await loadModel(name); if (this.gone || this.name !== name) return; this.strip(); const G = this.G, j = this.j = new Jet(G.R.r, name, m); this.pos = { value: V3() }; j.plume = new Plume(m.m); j.vap = new Vapour(m.m, this.pos); j.group.visible = false; j.group.add(j.plume.group, j.vap.mesh); j.u.uCab.value = 0;
    this.tips = [new Trail(90), new Trail(90)]; this.cons = [new Trail(140), new Trail(140)]; G.R.scene.add(j.group, ...[...this.tips, ...this.cons].map(t => t.mesh));
  }
  strip() { const j = this.j; if (!j) return; const S = this.G.R.scene; S.remove(j.group); j.group.traverse(o => { o.material?.dispose?.(); }); for (const k of ['solid', 'glass', 'hud']) j.geo[k]?.dispose?.(); for (const t of [...this.tips, ...this.cons]) { S.remove(t.mesh); t.g.dispose(); t.mesh.material.dispose(); } this.j = null; }
  drop() { this.gone = true; this.strip(); }

  hear(p) {
    if (!Array.isArray(p) || p.length < 19 || !p.every(fin)) return; const t = p[0] / 1000, o = this.k; if (o && t < o.t && o.t - t < 5) return; const k = { t, p: V3(clamp(p[1], -1e6, 1e6), clamp(p[2], -200, 40000), clamp(p[3], -1e6, 1e6)), q: new THREE.Quaternion(p[4], p[5], p[6], p[7]), v: V3(p[8], p[9], p[10]).clampLength(0, 900), w: V3(p[11], p[12], p[13]).clampLength(0, 9), a: V3(), f: p[18] | 0 }; if (k.q.lengthSq() < .5) return; k.q.normalize();
    if (o && t > o.t && t - o.t < 1.5) k.a.subVectors(k.v, o.v).divideScalar(Math.max(t - o.t, .05)).clampLength(0, 110).lerp(o.a, .35); this.k = k; this.e = { spool: clamp(p[14]), ab: clamp(p[15]), gear: clamp(p[16]), nz: clamp(p[17], -6, 14) };
    const away = !!(k.f & B.AWAY), dead = !!(k.f & B.DEAD), me = this.G.fl.p; k.p.x += near(k.p.x, me.x); k.p.z += near(k.p.z, me.z); if (this.away && !away || this.dead && !dead || !o) this.snap(); if (dead && !this.dead && !this.away) this.fall = true; this.away = away; this.dead = dead; this.cat = k.f & B.CAT && !(k.f & B.GO) ? (k.f & B.CAT2 ? 1 : 0) : -1; this.brk = !!(k.f & B.BRAKE); this.deck = !!(k.f & B.CAT);
  }
  snap() { const k = this.k; this.p.copy(k.p); this.q.copy(k.q); this.v.copy(k.v); if (this.tips) for (const t of [...this.tips, ...this.cons]) t.clear(); }
  get up() { return !!this.k && !this.away && !this.dead; }

  // now: the room's clock
  step(dt, now) {
    const k = this.k, G = this.G; if (!k) return; if (now - k.t > 14 && !this.away) this.away = true; if (this.away || this.dead) return; const age = clamp(now - k.t, 0, 1.4), aa = Math.min(age, .45), me = G.fl.p, sx = near(k.p.x, me.x), sz = near(k.p.z, me.z); if (sx || sz) { k.p.x += sx; k.p.z += sz; this.snap(); }
    this.v.copy(k.v).addScaledVector(k.a, aa); const P = ax.copy(k.p).addScaledVector(k.v, age).addScaledVector(k.a, aa * aa * .5 + aa * (age - aa)); this.p.addScaledVector(this.v, dt); const er = P.distanceTo(this.p); if (er > 260) this.p.copy(P); else this.p.lerp(P, 1 - Math.exp(-dt * 6)); if (this.p.y < 1400) this.p.y = Math.max(this.p.y, G.R.land.at(this.p.x, this.p.z) + 1);
    const w = k.w, a = w.length() * Math.min(age, .35); dq.copy(k.q); if (a > 1e-4) dq.multiply(Q1.setFromAxisAngle(A1.copy(w).normalize(), a)); this.q.slerp(dq, 1 - Math.exp(-dt * 11)); this.w.lerp(w, 1 - Math.exp(-dt * 8)); const E = this.e; for (const n of ['spool', 'ab', 'gear', 'nz']) this[n] = damp(this[n], E[n], n === 'ab' ? 7 : 5, dt); this.speed = this.v.length(); this.mach = this.speed / 335; this.d = this.p.distanceTo(me);
  }

  // positions relative to the drawing origin; the ship has been placed by now
  place(dt, ox, oz, pxA, exp) {
    const j = this.j, G = this.G, S = G.ship; if (!j) return; const g = j.group, cd = this.p.distanceTo(G.cp), vis = this.up && cd < 45000 && (cd > 7 || G.view !== 'cockpit'); g.visible = vis; const m = j.meta;
    if (vis && this.cat >= 0) { S.world(CATS[this.cat].x, -m.ground - .1, CATS[this.cat].z0, this.p, ox, oz); this.q.copy(S.group.quaternion); }
    if (vis) {
      const a = j.c, T = G.time; a.ail = damp(a.ail, clamp(-this.w.z * .32, -1, 1), 12, dt); a.ele = damp(a.ele, -clamp((this.nz - 1) / 9, -.5, 1), 12, dt); a.flap = damp(a.flap, this.gear > .5 ? .9 : 0, 2, dt); a.le = damp(a.le, smooth(2, 7, this.nz), 4, dt); a.gear = smooth(0, 1, this.gear); a.open = damp(a.open, this.ab > .02 ? .45 + .55 * this.ab : lerp(.75, 0, smooth(.35, .95, this.spool)), 5, dt); a.brake = this.brk ? 1 : 0; const L = V3().subVectors(G.cp, this.p).applyQuaternion(dq.copy(this.q).invert()).normalize(), look = cd < 220 && L.z < .3; a.look.set(damp(a.look.x, look ? clamp(L.y, -.4, .6) * .8 : -.1, 2.5, dt), damp(a.look.y, look ? clamp(-Math.atan2(L.x, -L.z), -1.2, 1.2) : Math.sin(T * .3 + this.seed) * .2, 2.5, dt), 0); j.pose(); // the pilot looks over at you
      const u = j.u, st = mod(T + this.seed * .13, 1.25); u.uHot.value = damp(u.uHot.value, smooth(.55, 1, this.spool) * .45 + this.ab * .55, 3, dt); u.uAB.value = this.ab; u.uStrobe.value = st < .06 || (st > .16 && st < .20) ? 1 : 0; u.uCab.value = lerp(.25, 1, U.uNight.value) * Math.min(1, 13 / Math.max(exp, 1));
      g.position.set(this.p.x - ox, this.p.y, this.p.z - oz); g.quaternion.copy(this.q); g.updateMatrixWorld(true); this.pos.value.copy(g.position); im.copy(g.matrixWorld).invert(); j.plume.u.uIM.value.copy(im); j.vap.u.uIM.value.copy(im);
    }
    j.plume.set(vis ? this.ab * (.93 + .07 * vnoise(G.time * 31, 9 + this.seed)) : 0, exp); const hum = smooth(3800, 600, this.p.y) * (.75 + .5 * (G.rainK || 0)); if (vis && this.mach > 1 && !(this.lm > 1) && this.lm) j.vap.boom(); this.lm = this.mach; j.vap.set(vis ? smooth(4.6, 8.8, this.nz) * hum : 0, vis ? smooth(.93, .975, this.mach) * smooth(1.065, 1.015, this.mach) * (.35 + .65 * hum) : 0, this.mach, dt); if (!vis) j.vap.mesh.visible = false; else j.vap.mesh.visible = true;
    const w = this.at, tk = vis ? smooth(3.2, 7.5, this.nz) * hum * .8 : 0, t = m.tips; for (let i = 0; i < 2; i++) { w.set(i ? t[0] : -t[0], t[1], t[2]).applyQuaternion(this.q).add(this.p); this.tips[i].add(w.x, w.y, w.z, tk, Math.max(4, this.speed * .03)); this.tips[i].update(dt, ox, oz, .05, .20, 2.6, pxA); const cx = m.noz[0] || .28; w.set(i ? cx : -cx, m.noz[1], m.exit + 14).applyQuaternion(this.q).add(this.p); this.cons[i].add(w.x, w.y, w.z, vis ? smooth(4200, 5600, this.p.y) * .85 : 0, Math.max(14, this.speed * .16)); this.cons[i].update(dt, ox, oz, .35, 1.05, 22, pxA); }
    // spray torn up when they skim the sea
    this.wash = 0; if (vis && cd < 2600 && this.p.y < 40 && this.cat < 0 && !this.deck) { const gr = G.R.land.at(this.p.x, this.p.z); if (gr < -1) { const agl = this.p.y, K = this.wash = smooth(26, 4, agl - 1.5) * smooth(45, 150, this.speed); if (K > .06) { const h = Math.hypot(this.v.x, this.v.z) || 1, fx = this.v.x / h, fz = this.v.z / h, V = this.speed, n = Math.min((this.dA = (this.dA || 0) + dt * K * (G.R.tier < 1 ? 80 : 240)) | 0, 14); this.dA -= n; const W = 3.5 + agl * .22; for (let i = 0; i < n; i++) { const b = 6 + Math.random() * V * .11, s = (Math.random() < .5 ? -1 : 1) * W * (.55 + Math.random() * .7); G.drops.emit(this.p.x - fx * b - fz * s, .15, this.p.z - fz * b + fx * s, fx * V * .1 - fz * Math.sign(s) * (3 + Math.random() * 7), (4 + Math.random() * 11) * (.5 + K * .6), fz * V * .1 + fx * Math.sign(s) * (3 + Math.random() * 7), .018 + Math.random() ** 3 * .1, Math.random() * dt); } } } }
  }
  // what the ear needs: how far, which side, from ahead or behind, coming or going
  sound(G) { const n = ax.subVectors(G.cp, this.p), d = n.length(); n.divideScalar(Math.max(d, 1)); const back = -n.dot(A1.set(0, 0, -1).applyQuaternion(this.q)), vr = A1.subVectors(G.vCam || G.fl.v, this.v).dot(n), pan = -n.dot(A1.set(1, 0, 0).applyQuaternion(G.cq)); return { id: this.id, jet: this.name, d, back, vr, pan: clamp(pan, -1, 1), s: clamp((this.spool - .18) / .82), ab: this.ab, mach: this.mach }; }
}
const Q1 = new THREE.Quaternion(), A1 = V3();
