// External ballistics: point-mass trajectory with the G7 drag function, air density from
// temperature/altitude, a height- and terrain-dependent wind field, spin drift, Coriolis,
// and simple terminal ballistics (penetration, ricochet). Pure maths: no rendering here, so
// the same code drives the player, the PC snipers, network ghosts and the unit tests.

export const G = 9.80665;

// Standard G7 drag table (Mach, Cd).
const G7 = [
  0, .1198, .05, .1197, .1, .1196, .15, .1194, .2, .1193, .25, .1194, .3, .1194, .35, .1194, .4, .1193, .45, .1193,
  .5, .1194, .55, .1193, .6, .1194, .65, .1197, .7, .1202, .725, .1207, .75, .1215, .775, .1226, .8, .1242, .825, .1266,
  .85, .1306, .875, .1368, .9, .1464, .925, .166, .95, .2054, .975, .2993, 1, .3803, 1.025, .4015, 1.05, .4043, 1.075, .4034,
  1.1, .4014, 1.125, .3987, 1.15, .3955, 1.2, .3884, 1.25, .381, 1.3, .3732, 1.35, .3657, 1.4, .358, 1.5, .344, 1.55, .3376,
  1.6, .3315, 1.65, .326, 1.7, .3209, 1.75, .316, 1.8, .3117, 1.85, .3078, 1.9, .3042, 1.95, .301, 2, .298, 2.05, .2951,
  2.1, .2922, 2.15, .2892, 2.2, .2864, 2.25, .2835, 2.3, .2807, 2.35, .2779, 2.4, .2752, 2.45, .2725, 2.5, .2697, 2.55, .267,
  2.6, .2643, 2.65, .2615, 2.7, .2588, 2.75, .2561, 2.8, .2533, 2.85, .2506, 2.9, .2479, 2.95, .2451, 3, .2424, 3.1, .2368,
  3.2, .2313, 3.3, .2258, 3.4, .2205, 3.5, .2154, 3.6, .2106, 3.7, .206, 3.8, .2017, 3.9, .1975, 4, .1935, 4.2, .1861,
  4.4, .1793, 4.6, .173, 4.8, .1672, 5, .1618];
// Resample to a uniform grid so a lookup costs one multiply.
const DM = 0.01, CD = new Float32Array(501);
for (let i = 0, k = 0; i <= 500; i++) {
  const m = i * DM;
  while (k < G7.length - 4 && G7[k + 2] < m) k += 2;
  const t = Math.min(1, Math.max(0, (m - G7[k]) / (G7[k + 2] - G7[k])));
  CD[i] = G7[k + 1] + (G7[k + 3] - G7[k + 1]) * t;
}
export function cdG7(m) {
  const x = Math.min(499.999, Math.max(0, m / DM)), i = x | 0;
  return CD[i] + (CD[i + 1] - CD[i]) * (x - i);
}

export function atmosphere(tempC = -14, altitude = 420, pressure0 = 1013.25) {
  const T = tempC + 273.15;
  const p = pressure0 * 100 * Math.pow(1 - 2.25577e-5 * altitude, 5.25588); // Pa at station
  return { rho: p / (287.05 * T), c: 331.3 * Math.sqrt(T / 273.15), tempC };
}
export const COLD = atmosphere();

// BC is quoted in lb/in^2; 703.0696 converts it to kg/m^2 sectional density over form factor.
export const retardation = (bc, rho) => (Math.PI / 8) * rho / (bc * 703.0696);

export const AMMO = {
  '762R': { name: '7.62×53R', bullet: '185 gr', mass: .01199, dia: .00785, bc: .247, mv: 760, sd: 3.2, sg: 1.7, twist: 1 },
  '65CM': { name: '6.5 Creedmoor', bullet: '140 gr', mass: .00907, dia: .00671, bc: .315, mv: 820, sd: 2.2, sg: 1.6, twist: 1 },
  '338': { name: '.338 Lapua Magnum', bullet: '300 gr', mass: .01944, dia: .00859, bc: .381, mv: 828, sd: 2.6, sg: 1.5, twist: 1 },
  '762S': { name: '7.62×51', bullet: '175 gr', mass: .01134, dia: .00782, bc: .243, mv: 780, sd: 4, sg: 1.8, twist: 1 },
};

const EARTH = 7.2921e-5;

// One in-flight bullet. dir is a unit vector. `air` = {rho,c}. `wind(x,y,z,out)` writes metres/second.
export class Bullet {
  constructor(ammo, px, py, pz, dx, dy, dz, mv = ammo.mv, air = COLD, lat = 68) {
    this.ammo = ammo;
    this.p = [px, py, pz]; this.q = [px, py, pz]; // current and previous position
    this.v = [dx * mv, dy * mv, dz * mv];
    this.k = retardation(ammo.bc, air.rho); this.air = air;
    this.t = 0; this.dist = 0; this.alive = true; this.mv = mv; this.w = [0, 0, 0];
    const h = Math.hypot(dx, dz) || 1;
    this.right = [-dz / h, 0, dx / h];
    const L = lat * Math.PI / 180; // world: -z is north, +x is east
    this.om = [0, EARTH * Math.sin(L), -EARTH * Math.cos(L)];
  }
  accel(v, w, out) {
    const rx = v[0] - w[0], ry = v[1] - w[1], rz = v[2] - w[2];
    const s = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const d = this.k * cdG7(s / this.air.c) * s, o = this.om;
    out[0] = -d * rx - 2 * (o[1] * v[2] - o[2] * v[1]);
    out[1] = -d * ry - 2 * (o[2] * v[0] - o[0] * v[2]) - G;
    out[2] = -d * rz - 2 * (o[0] * v[1] - o[1] * v[0]);
  }
  // Midpoint (RK2) step; at 1–2 ms the error is far below a millimetre at 1 km.
  step(dt, wind) {
    const { p, q, v, w } = this;
    q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
    if (wind) wind(p[0], p[1], p[2], w);
    this.accel(v, w, A); M[0] = v[0] + A[0] * dt / 2; M[1] = v[1] + A[1] * dt / 2; M[2] = v[2] + A[2] * dt / 2;
    this.accel(M, w, A);
    p[0] += M[0] * dt; p[1] += M[1] * dt; p[2] += M[2] * dt;
    v[0] += A[0] * dt; v[1] += A[1] * dt; v[2] += A[2] * dt;
    // Litz spin-drift fit: 1.25 (Sg + 1.2) t^1.83 inches, applied incrementally.
    const c = 1.25 * (this.ammo.sg + 1.2) * .0254 * this.ammo.twist;
    const sd = c * (Math.pow(this.t + dt, 1.83) - Math.pow(this.t, 1.83));
    p[0] += this.right[0] * sd; p[2] += this.right[2] * sd;
    this.t += dt; this.dist += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }
  get speed() { return Math.hypot(this.v[0], this.v[1], this.v[2]); }
  get energy() { const s = this.speed; return .5 * this.ammo.mass * s * s; }
}
const A = [0, 0, 0], M = [0, 0, 0];

// Flat-fire solution: drop below the bore line, time and speed at range R (no wind).
export function drop(ammo, R, { air = COLD, mv = ammo.mv, dt = .001 } = {}) {
  const b = new Bullet(ammo, 0, 0, 0, 0, 0, -1, mv, air);
  while (-b.p[2] < R && b.t < 6) b.step(dt, null);
  const f = (-b.p[2] - R) / Math.max(1e-6, -(b.p[2] - b.q[2]));
  return { y: b.p[1] - (b.p[1] - b.q[1]) * f, t: b.t - dt * f, v: b.speed, x: b.p[0] };
}
// Bore elevation (radians above the line of sight) that zeroes the rifle at `zero` metres with the
// scope mounted `sight` metres over the bore.
export function zeroAngle(ammo, zero = 100, sight = .055, opt) {
  return Math.atan((sight - drop(ammo, zero, opt).y) / zero);
}
// Come-up table in mils for a rifle zeroed at `zero`.
export function dope(ammo, zero, sight, ranges, opt) {
  const th = zeroAngle(ammo, zero, sight, opt);
  return ranges.map(R => {
    const d = drop(ammo, R, opt), y = d.y - sight + Math.tan(th) * R;
    // 10 mph-class crosswind rule: Didion lag time, given per 1 m/s so shooters can scale it.
    const lag = d.t - R / (opt?.mv || ammo.mv);
    return { R, mil: -y / R * 1000, wind: lag / R * 1000, t: d.t, v: d.v, y };
  });
}

// ---- terminal ballistics ----
// Resistance expressed as metres of the material a reference 3500 J bullet will cross.
export const MATERIAL = {
  wood: { depth: .55, scatter: .012 }, branch: { depth: 3, scatter: .0025 }, snow: { depth: 1.1, scatter: .05 },
  rock: { depth: .02, scatter: .2 }, flesh: { depth: .75, scatter: .02 }, glass: { depth: .2, scatter: .004 },
};
// Passes a bullet through `len` metres. Returns false when it stops inside.
export function penetrate(b, mat, len, rnd = Math.random) {
  const m = MATERIAL[mat], e = b.energy, loss = 3500 * len / m.depth * (.75 + .25 * Math.min(1, e / 3500));
  if (loss >= e * .97) { b.alive = false; return false; }
  const k = Math.sqrt((e - loss) / e), s = m.scatter * Math.min(1, len * 6) * (2 - k), sp = b.speed * k;
  for (let i = 0; i < 3; i++) b.v[i] = b.v[i] * k + (rnd() - .5) * 2 * s * sp;
  return true;
}

// Zone multipliers: instant kills, lung hits, then limb wounds. bleed is hp per second.
export const ZONES = {
  head: { dmg: 999, bleed: 0, label: 'Headshot' }, neck: { dmg: 999, bleed: 0, label: 'Neck' },
  heart: { dmg: 999, bleed: 0, label: 'Heart' }, spine: { dmg: 999, bleed: 0, label: 'Spine' },
  lung: { dmg: 74, bleed: 2.6, label: 'Lung' }, gut: { dmg: 52, bleed: 2.0, label: 'Gut' },
  arm: { dmg: 27, bleed: 1.0, label: 'Arm' }, leg: { dmg: 32, bleed: 1.3, label: 'Leg' },
};
export function wound(zone, energy) {
  const z = ZONES[zone]; if (z.dmg > 500) return { dmg: energy > 120 ? 999 : 40, bleed: 2 };
  const s = Math.min(1.35, Math.max(.35, Math.sqrt(energy / 2400)));
  return { dmg: z.dmg * s, bleed: z.bleed * s };
}
