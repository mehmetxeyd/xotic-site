// One combatant: body, lungs, heart, wounds and weapon. The player, the PC snipers and remote
// players are all Actors, so everyone obeys the same physics.
import { THREE, U, G, clamp, lerp, smooth, damp, V3, rng } from './core.js';
import { T } from './terrain.js'; import * as Forest from './forest.js'; import { Soldier, SNIPERS, eyeOf } from './soldier.js';
import { RIFLES, SCOPES, SIGHT } from './rifle.js'; import { Bullet, zeroAngle, wound, COLD } from './ballistics.js';

export const SPEED = { stand: 2.15, sprint: 4.5, crouch: 1.25, prone: .55 }, BOUND = 425;
const eu = new THREE.Euler(), q0 = new THREE.Quaternion(), t0 = V3(), t1 = V3();
const gauss = r => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / .707; };

export class Actor {
  constructor(scene, id, name, kit, o = {}) {
    this.id = id; this.name = name; this.soldier = new Soldier(scene, kit); this.kit = this.soldier.kit; this.sn = SNIPERS[this.kit.sniper]; this.rifle = RIFLES[this.kit.rifle]; this.scope = SCOPES[this.kit.scope];
    this.p = V3(); this.v = V3(); this.yaw = 0; this.pitch = 0; this.stance = 'stand'; this.kc = 0; this.kp = 0; this.lean = 0; this.leanW = 0; this.ads = 0; this.adsWant = false; this.sprinting = false; this.aimQ = new THREE.Quaternion(); this.muzzle = V3(); this.scopeFront = V3(); this.mouth = V3(); this.eye = V3(); this.floor = -1e9;
    this.act = null; this.queue = []; this.rounds = this.rifle.mag; this.chamber = true; this.spare = this.rifle.spare; this.zoom = this.scope.def; this.elev = 0; this.windage = 0; this.zero = 100; this.zAng = zeroAngle(this.rifle.ammo, 100, SIGHT);
    this.hp = 100; this.bleed = 0; this.legs = 0; this.arms = 0; this.bandages = 3; this.alive = true; this.ex = 0; this.breath = Math.random() * 6; this.holding = false; this.hold = 0; this.holdMax = this.sn.hold; this.debt = 0; this.tremor = 0; this.sway = { x: 0, y: 0 }; this.handSway = { x: 0, y: 0 }; this.eyeOff = { x: 0, y: 0 }; this.t = Math.random() * 100; this.rc = 0; this.rv = 0; this.rcx = 0; this.rvx = 0; this.kickR = 0; this.kv = 0; this.bobY = 0; this.bobR = 0; this.supp = 0;
    this.flareUsed = false; this.scopeT = 0; this.glint = 0; this.lastShot = -99; this.kills = 0; this.local = false; this.remote = false; this.r = rng((o.seed || 1) * 7919 + 13); this.shots = 0;
  }
  dispose() { this.soldier.dispose(); }
  spawn(x, z, yaw) { this.p.set(x, T.h(x, z), z); this.yaw = yaw; this.pitch = 0; this.v.set(0, 0, 0); for (const f of this.soldier.feet) f.init = false; eyeOf(this, this.eye); }
  get heart() { return 62 + 112 * this.ex + (100 - this.hp) * .25; }
  get stanceSteady() { const mv = Math.min(1, Math.hypot(this.v.x, this.v.z) / 1.5); return lerp(lerp(1.5, .72, this.kc), .20, this.kp) * (1 + 5 * mv); }
  canFire() { return this.alive && !this.act && this.chamber && this.soldier.sprintK < .3 && !(this.kp > .02 && this.kp < .93); }

  // ---- body ----
  move(ix, iz, dt, wantSprint) { // ix right, iz forward, in -1..1
    const L = Math.hypot(ix, iz); if (L > 1) { ix /= L; iz /= L; } const sp = wantSprint && iz > .5 && this.stance === 'stand' && this.ex < .985 && !this.act && this.ads < .3 && this.legs < .6; this.sprinting = sp && L > .2;
    let s = this.sprinting ? SPEED.sprint : lerp(lerp(SPEED.stand, SPEED.crouch, this.kc), SPEED.prone, this.kp); s *= this.sn.speed / Math.sqrt(this.rifle.weight) * (1 - .45 * clamp(this.legs)) * (iz < 0 ? .75 : 1) * (this.ads > .5 ? .55 : 1) * (this.act && this.act.type === 'bandage' ? .35 : 1); if (this.kp > .03 && this.kp < .97) s *= .15;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); let vx = (cy * ix - sy * iz) * s, vz = (-sy * ix - cy * iz) * s; // uphill is slow work in deep snow
    if (vx || vz) { const g = (T.h(this.p.x + vx * .3, this.p.z + vz * .3) - T.h(this.p.x, this.p.z)) / (.3 * Math.hypot(vx, vz)); const k = g > 0 ? 1 / (1 + 1.5 * g + 2.2 * g * g) : 1; vx *= k; vz *= k; this.ex += dt * Math.max(0, g) * .10 * L; }
    const a = 1 - Math.exp(-(L ? 7 : 10) * dt); this.v.x += (vx - this.v.x) * a; this.v.z += (vz - this.v.z) * a; const spd = Math.hypot(this.v.x, this.v.z); if (spd < .02 && !L) this.v.set(0, 0, 0);
    this.p.x += this.v.x * dt; this.p.z += this.v.z * dt; this.floor = Forest.collide(this.p, .30 + .12 * this.kp); const rad = Math.hypot(this.p.x, this.p.z); if (rad > BOUND) { this.p.x *= BOUND / rad; this.p.z *= BOUND / rad; }
    const gy = Math.max(this.floor, T.h(this.p.x, this.p.z)); this.p.y = this.p.y < gy ? lerp(this.p.y, gy, 1 - Math.exp(-18 * dt)) : Math.max(gy, this.p.y - 6 * dt - (this.p.y - gy) * 8 * dt); if (Math.abs(this.p.y - gy) > 1) this.p.y = gy;
    if (this.kp > .6 && spd > .1) { this.furrow = (this.furrow || 0) + spd * dt; if (this.furrow > .24) { this.furrow = 0; const px = this.p.x + sy * .4, pz = this.p.z + cy * .4; G.mem?.stamp(px, pz, this.yaw, .26, .30, 2, .75); } } else if (this.kp > .97 && !this.lay) { this.lay = true; for (let i = -1; i < 4; i++) G.mem?.stamp(this.p.x + sy * i * .30, this.p.z + cy * i * .30, this.yaw, .27, .30, 2, .65); } if (this.kp < .3) this.lay = false;
  }
  setStance(s) { if (!this.alive || s === this.stance) return; if (this.kp > .03 && this.kp < .97) return; this.stance = s; }

  step(dt) { // lungs, heart, hands, bandages, weapon timing
    this.t += dt; const sn = this.sn; const c = this.stance === 'crouch' ? 1 : this.stance === 'prone' ? .6 : 0, p = this.stance === 'prone' ? 1 : 0; this.kc = damp(this.kc, c, 7, dt); const dp = Math.sign(p - this.kp) * dt / 1.05; this.kp = Math.abs(p - this.kp) <= Math.abs(dp) ? p : this.kp + dp; this.lean = damp(this.lean, this.leanW, 9, dt);
    if (!this.alive) return; const spd = Math.hypot(this.v.x, this.v.z);
    this.ex += this.sprinting ? dt * .115 : spd > .3 ? dt * .010 : -dt * (.062 + .02 * this.kc + .04 * this.kp) * (sn.recover || 1); this.ex = clamp(this.ex, .015 + (100 - this.hp) * .002, 1);
    // breath
    const canHold = this.ads > .6 && !this.sprinting && this.ex < .75; if (this.wantHold && canHold && !this.gasp) { this.holding = true; this.hold += dt; this.ex = clamp(this.ex + dt * .006); if (this.hold > this.holdMax) this.ex = clamp(this.ex + dt * .045); if (this.hold > this.holdMax + 7) { this.gasp = 2.2; this.ex = Math.max(this.ex, .6); this.onGasp?.(); } } else { if (this.holding) { if (this.hold > 4) this.onExhale?.(); this.breath = 1.5; } this.holding = false; this.hold = Math.max(0, this.hold - dt * 1.6 * (sn.recover || 1)); } if (this.gasp) this.gasp = Math.max(0, this.gasp - dt);
    const rate = .23 + .62 * this.ex; if (!this.holding) { const b = this.breath; this.breath += dt * rate * 6.2832; if (Math.floor((b + 1.2) / 6.2832) !== Math.floor((this.breath + 1.2) / 6.2832)) this.onBreath?.(this.ex); }
    this.hb = (this.hb || 0) + dt * this.heart / 60; if (this.hb > 1) { this.hb -= 1; this.hbP = 1; this.onHeart?.(this.ex); } this.hbP = damp(this.hbP || 0, 0, 9, dt);
    // hands: slow wander + breathing + pulse + cold tremor, all in milliradians
    const S = this.stanceSteady, late = Math.max(0, this.hold - this.holdMax); this.tremor = damp(this.tremor, this.holding ? late * .55 : this.gasp ? 2.2 : this.ex > .45 ? (this.ex - .45) * 3.2 : 0, 3, dt); this.supp = damp(this.supp, 0, .9, dt); this.holdK = damp(this.holdK || 0, this.holding && late <= 0 ? 1 : 0, 5, dt);
    const t = this.t, w = (.42 + 3.2 * this.ex + 1.8 * this.arms + 1.4 * this.supp) * (1 - .72 * this.holdK), br = (.55 + 5.2 * this.ex) * (1 - this.holdK) * (this.holding ? 0 : 1); this.brK = damp(this.brK ?? br, br, 4, dt);
    const nx = Math.sin(t * .83 + 1) * .55 + Math.sin(t * 1.71 + 2.2) * .3 + Math.sin(t * 3.3) * .12, ny = Math.sin(t * .71) * .5 + Math.sin(t * 1.93 + .7) * .3 + Math.sin(t * 2.9 + 4) * .12, tr = this.tremor * (.7 + .3 * Math.sin(t * 2)); const L = 1 / Math.sqrt(this.rifle.weight), M = .001 * S;
    this.sway.x = M * (nx * w * 1.5 * L + tr * .55 * Math.sin(t * 57) + tr * .4 * Math.sin(t * 43 + 1)); this.sway.y = M * (ny * w * 1.5 * L + Math.sin(this.breath) * this.brK + this.hbP * (.12 + .7 * this.ex) + tr * .6 * Math.sin(t * 61 + 2) + tr * .4 * Math.sin(t * 47)); this.handSway.x = nx * .012 * (1 + this.ex); this.handSway.y = ny * .010 + Math.sin(this.breath) * .008 * (1 + 2 * this.ex);
    const st = this.soldier.ph * 12.566, bk = clamp(spd / 4) * (1 - this.kp); this.bobY = damp(this.bobY, Math.sin(st) * .035 * bk, 14, dt); this.bobR = Math.sin(st + 1) * .012 * bk;
    // recoil: a damped spring for the muzzle, another for the stock
    const k = 95, d = 13; this.rv += (-k * this.rc - d * this.rv) * dt; this.rc += this.rv * dt; this.rvx += (-k * this.rcx - d * this.rvx) * dt; this.rcx += this.rvx * dt; this.kv += (-260 * this.kickR - 24 * this.kv) * dt; this.kickR = Math.max(-.2, this.kickR + this.kv * dt);
    const ex = clamp(-this.sway.x * 38 + this.rcx * 9 + (this.v.x + this.v.z) * .02, -1.4, 1.4), ey = clamp(-this.sway.y * 38 - this.rc * 11 + this.bobR * 6, -1.6, 1.6); this.eyeOff.x = damp(this.eyeOff.x, ex, 9, dt); this.eyeOff.y = damp(this.eyeOff.y, ey, 9, dt);
    // blood loss leaves a trail that follows you
    if (this.bleed > 0) { this.hp -= this.bleed * dt; this.bleed = Math.max(.25, this.bleed - dt * .012 * (2 - sn.clot)); this.dripT = (this.dripT || 0) - dt * (1 + spd * .25); if (this.dripT < 0) { this.dripT = .62 / Math.pow(Math.max(.3, this.bleed), .7) * (.5 + Math.random()); for (let n = 1 + (Math.random() * Math.min(3, this.bleed) | 0); n > 0; n--) { const x = this.p.x + (Math.random() - .5) * .34, z = this.p.z + (Math.random() - .5) * .34, r = (.010 + Math.random() ** 2 * .030) * Math.min(1.5, .7 + this.bleed * .35); G.mem?.stamp(x, z, this.yaw, r, r * (1 + spd * .35), 1, .75 + Math.random() * .25); } if (spd < .3) G.mem?.stamp(this.p.x, this.p.z, 0, .05 + Math.random() * .05, .05 + Math.random() * .05, 1, .6); } if (this.hp <= 0 && !this.remote) this.onBledOut?.(); }
    // actions
    this.ads = damp(this.ads, this.adsWant && !this.sprinting && (!this.act || this.act.type === 'bolt' || this.act.type === 'semi') ? 1 : 0, this.adsWant ? 7.5 : 11, dt); if (this.ads > .995 && this.adsWant) this.ads = 1; if (this.ads < .004) this.ads = 0;
    if (this.act) { const a = this.act; const pt = a.t; a.t += dt / a.dur; if (a.type === 'bolt' && pt < .46 && a.t >= .46) this.onEject?.(); for (const e of ACT_SFX[a.type] || []) if (pt < e[0] && a.t >= e[0]) this.onAct?.(e[1]); if (a.t >= 1) { this.act = null; this.finish(a); } } else if (this.queue.length) this.begin(this.queue.shift());
    // scope glint: more than ten seconds on the glass while a flare burns
    const fl = G.flares?.k || 0; if (fl > .15) { if (this.ads > .7) this.scopeT += dt; } else this.scopeT = Math.max(0, this.scopeT - dt * 5); const lim = this.kit.scope === 'fixed' ? 12 : 10; this.glint = damp(this.glint, this.scopeT > lim && this.ads > .7 && fl > .15 ? 1 : 0, 3, dt);
  }
  updateAim() { this.aimQ.setFromEuler(eu.set(clamp(this.pitch + this.sway.y + this.rc, -1.5, 1.45), this.yaw + this.sway.x + this.rcx, -this.lean * .14, 'YXZ')); eyeOf(this, this.eye); }
  animate(dt) { this.soldier.update(this, dt); }

  // ---- weapon ----
  begin(a) { this.act = { ...a, t: 0 }; if (a.type === 'load1') this.act.n = a.n; }
  finish(a) {
    if (a.type === 'bolt') { if (this.rounds > 0) { this.rounds--; this.chamber = true; } } else if (a.type === 'semi') { if (this.rounds > 0) { this.rounds--; this.chamber = true; } }
    else if (a.type === 'mag') { const keep = this.rounds, need = Math.min(this.rifle.mag - keep, this.spare); this.rounds += need; this.spare -= need; if (!this.chamber) this.queue.unshift(this.rifle.bolt ? { type: 'bolt', dur: this.rifle.bolt * .8, dry: 1 } : { type: 'semi', dur: .3 }); }
    else if (a.type === 'open') { if (this.chamber) { this.chamber = false; this.rounds++; } } else if (a.type === 'load1') { this.rounds++; this.spare--; } else if (a.type === 'close') { if (this.rounds > 0) { this.rounds--; this.chamber = true; } }
    else if (a.type === 'bandage') { this.bleed = 0; this.bandages--; this.arms *= .5; this.legs *= .6; this.hp = Math.min(100, this.hp + 8); }
  }
  reload() {
    if (!this.alive || this.act || this.queue.length || this.spare <= 0) return false; const cap = this.rifle.mag; if (this.rounds >= cap) return false; if (this.rifle.feed === 'mag') { this.begin({ type: 'mag', dur: this.kit.rifle === 'karhu' ? 3.7 : 3.1 }); return true; }
    const n = Math.min(cap - this.rounds, this.spare); this.begin({ type: 'open', dur: .62 }); for (let i = 0; i < n; i++) this.queue.push({ type: 'load1', dur: .84, n: i }); this.queue.push({ type: 'close', dur: .62 }); return true;
  }
  stopLoading() { const i = this.queue.findIndex(q => q.type === 'close'); if (i > 0) this.queue.splice(0, i); }
  bandage() { if (!this.alive || this.act || this.bandages <= 0 || (this.bleed <= 0 && this.arms + this.legs < .2)) return false; this.begin({ type: 'bandage', dur: 4.2 }); return true; }
  // Fires if possible; returns the launched Bullet description (shared verbatim with other players).
  fire(aimPoint) {
    if (this.queue.length) { this.stopLoading(); return null; } if (!this.canFire()) { if (!this.act && !this.chamber && this.alive) { this.onAct?.('dry'); if (this.rounds > 0 && this.rifle.bolt) this.begin({ type: 'bolt', dur: this.rifle.bolt, dry: 1 }); } return null; }
    const am = this.rifle.ammo, r = this.r, scoped = this.ads > .85; const q = q0.copy(this.aimQ); let el, wi, o = t0; const f = t1;
    if (scoped) { el = this.zAng + this.elev * .001; wi = -this.windage * .001; f.set(0, 0, -1).applyQuaternion(q); o.set(0, -SIGHT, 0).applyQuaternion(q).add(this.eye).addScaledVector(f, this.soldier.rifle.ocularZ + .062 - this.soldier.rifle.muzzle); }
    else { o.copy(this.muzzle); if (aimPoint) { f.subVectors(aimPoint, o).normalize(); q.setFromUnitVectors(FW, f); } el = 0; wi = 0; }
    const moa = this.rifle.moa * .000291 * .42 + (scoped ? 0 : .012 * (1 - this.kp * .6)); q.multiply(new THREE.Quaternion().setFromEuler(eu.set(el + gauss(r) * moa, wi + gauss(r) * moa, 0, 'YXZ'))); f.set(0, 0, -1).applyQuaternion(q); const mv = am.mv + gauss(r) * am.sd * .5 + (this.kit.muzzle === 'suppressor' ? 4 : 0);
    this.chamber = false; this.shots++; this.lastShot = G.time; const br = this.kit.muzzle === 'brake' ? .58 : this.kit.muzzle === 'suppressor' ? .75 : 1, kk = this.rifle.kick * br * (this.sn.brace || 1) * lerp(lerp(1.1, .85, this.kc), .62, this.kp); this.rv += .62 * kk; this.rvx += (r() - .35) * -.22 * kk; this.kv += 16 * kk; this.pitch += .0022 * kk; this.yaw -= (r() - .4) * .002 * kk; this.hbP = 0;
    if (this.rifle.bolt) { if (this.rounds > 0) this.queue.push({ type: 'bolt', dur: this.rifle.bolt }); else this.queue.push({ type: 'bolt', dur: this.rifle.bolt, last: 1 }); this.act = { type: 'wait', t: 0, dur: .20 }; } else { this.begin({ type: 'semi', dur: this.rifle.semi }); this.onEject?.(); }
    return { id: this.id + ':' + this.shots, o: [o.x, o.y, o.z], d: [f.x, f.y, f.z], mv, cal: this.rifle.cal, m: this.kit.muzzle, by: this.id, low: this.kp > .7 };
  }
  hurt(w, zone, imp, at) { if (!this.alive) return false; this.hp -= w.dmg; this.bleed = Math.min(4.5, this.bleed + w.bleed); if (zone === 'leg') this.legs = Math.min(1, this.legs + .6); if (zone === 'arm') this.arms = Math.min(1.2, this.arms + .7); if (this.holding) { this.holding = false; this.hold = 0; } this.rv += .35; this.rvx += (Math.random() - .5) * .8; this.supp = 1; if (this.act && this.act.type === 'bandage') this.act = null; return this.hp <= 0; }
  die(imp, at, calm) { if (!this.alive) return; this.alive = false; this.hp = 0; this.ads = 0; this.act = null; this.queue.length = 0; this.glint = 0; this.soldier.setFirstPerson(false); this.soldier.kill(imp, at); if (calm) return; const p = this.p; for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * .55; G.mem?.stamp(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, a, .10 + Math.random() * .14, .10 + Math.random() * .16, 1, .9); } }
}
const FW = V3(0, 0, -1);
const ACT_SFX = { bolt: [[.18, 'boltUp'], [.40, 'boltBack'], [.62, 'boltFwd'], [.80, 'boltDown']], open: [[.4, 'boltUp'], [.85, 'boltBack']], close: [[.4, 'boltFwd'], [.72, 'boltDown']], load1: [[.70, 'round']], mag: [[.22, 'magOut'], [.78, 'magIn']], bandage: [[.15, 'cloth'], [.45, 'cloth'], [.75, 'cloth']], radio: [[.2, 'radio']], semi: [[.3, 'boltFwd']] };
