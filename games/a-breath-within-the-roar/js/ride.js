'use strict';
// How the bike rides: engine and gears, brakes, lean and steering, suspension over a road that has the same bumps every
// time you pass, and the rider's head on top of it all.
{
const DEG = Math.PI / 180, GR = 9.81;
// seams and patches across the road: one repeat length per route and where in it they lie (metres). The road shader draws
// a tar line at the same places, so what you see, feel and hear is one event.
G.JOINTS = [{ per: 25, at: [0], k: 1 }, { per: 50, at: [20, 23], k: 1.15 }, { per: 125, at: [15, 62, 88], k: 1.3 }];
const ROUGH = [.75, 1, 1.35];
const road = (s, x, id) => ROUGH[id] * (vnoise(s / 14, 3 + x * .12) * .0085 + vnoise(s / 5.2, 9 + x * .3) * .0040); // height in metres
const HALF = .72; // half the wheelbase

G.Ride = {
  shiftTo(n) {
    const b = this.b, K = this.bk; if (n < 1 || n > K.top || b.shift > 0) return; const up = n > b.gear;
    if (!up && b.v * 3.6 * K.gear[n] > K.limit * 1.018) return;
    b.gear = n; b.shift = up ? .085 : .14; b.cut = up ? .060 : 0; b.blip = up ? 0 : .17; b.nodV += up ? (.45 + .5 * b.thr) * (b.thr > .5 ? 1 : .4) : -.18; this.audio?.shift(up, b.thr);
  },

  driveline(dt) {
    const b = this.b, K = this.bk, GEAR = K.gear, kk = K.k, kmh = b.v * 3.6; let rt = Math.max(kmh * GEAR[b.gear], K.idle);
    const slip = b.gear === 1 ? smooth(17, 7, b.v) : 0; rt = lerp(rt, Math.max(rt, K.idle + b.thr * 8200 * kk), slip); // clutch slipping away from a stop
    if (b.whIn && b.thr > .3 && b.wh < .12 && b.v < 45) rt += 1300 * kk;
    if (b.blip > 0) { if (b.blip < .15) rt += 750 * kk; b.blip -= dt; }
    if (b.rpm > K.limit) b.limT = .05; b.limT = Math.max(0, (b.limT || 0) - dt);
    b.rpm = damp(b.rpm, Math.min(rt, K.limit * 1.0075), b.shift > 0 ? 30 : 45, dt); b.shift = Math.max(0, b.shift - dt); b.cut = Math.max(0, b.cut - dt);
    if (this.opt.manual && this.state === 'ride') return;
    const sp = K.kind === 'sport'; // a sports four is kept on the boil: up at two thirds of its revs even when cruising, down again well before it goes flat
    // it goes by how you have held the throttle for the last moment, so tapping it to keep a speed does not send it hunting between two gears
    b.thrA = damp(b.thrA ?? b.thr, b.thr, b.thr > (b.thrA ?? 0) ? 4.5 : 2.5, dt); const full = b.thr > .85 && b.thrA > .85, th = Math.max(b.thr, b.thrA);
    const up = full ? K.up[b.gear] : (sp ? 9500 + 5300 * th : 7600 + 7000 * th) * kk, dn = (full ? 10300 : b.brk > .15 ? (sp ? 9200 : 8600) : sp ? 6700 + 2400 * b.thrA : 5200 + 2500 * b.thrA) * kk;
    if (b.shift <= 0 && b.wh < .04) {
      if (b.gear < K.top && b.rpm > up && b.thr > .12) this.shiftTo(b.gear + 1);
      else if (b.gear > 1 && b.rpm < dn && (b.gear > 2 || !sp || b.v < 11 || full) && kmh * GEAR[b.gear - 1] < (full ? 14300 : sp ? 13000 : 12600) * kk) this.shiftTo(b.gear - 1);
    }
  },

  physics(dt) {
    const b = this.b, T = this.world.track, q = T.at(b.s), id = this.route.id, K = this.bk, GEAR = K.gear, MASS = K.mass, kk = K.k, R = this.route, riding = this.state === 'ride';
    this.driveline(dt);
    // --- along the road ---
    const P = interp(K.PX, K.PY, b.rpm) * 1000, drive = b.cut > 0 || b.limT > 0 ? 0 : b.thr; const F = drive * Math.min(P / Math.max(b.v, 4), K.fmax);
    const eb = (1 - b.thr) * (90 + 620 * Math.pow(b.rpm / (15000 * kk), 1.4)) * GEAR[b.gear] / GEAR[Math.min(3, K.top)] * K.eb * MASS / 272 * smooth(1, 6, b.v);
    const drag = .6 * lerp(K.cda[1], K.cda[0], b.tuck) * b.v * b.v + 60 * smooth(0, 1, b.v), mu = lerp(1.02, .74, this.wetK);
    const bf = b.brk * Math.min(9.2 * mu, 9.6) * MASS * (b.wh > .05 ? .28 : 1) * (K.brake || 1), slope = q.sl * GR * MASS;
    let a = (F - eb - drag - bf - slope) / (MASS * 1.05);
    if (b.v < .5 && b.thr < .06) a = Math.min(a, -1.4); // no gas and nearly stopped: a foot goes down and the bike stands still, on a slope too
    b.v = Math.max(0, b.v + a * dt); b.axS = damp(b.axS, a, 9, dt); b.tcs = this.wetK > .4 && F / MASS > 7;

    // --- wheelie: clutch-up impulse, then torque against gravity about the rear axle ---
    const cap = smooth(66, 34, b.v / Math.max(K.wheel, .7)) * smooth(3, 8, b.v) * Math.min(1, K.wheel);
    if (b.whIn && !b.whOn && b.wh < .03 && cap > .1) b.whV += 1.15 * cap; b.whOn = b.whIn;
    let wa; if (b.whIn && cap > .05) { b.hold = (b.hold || 0) + dt; const tgt = this.opt.assist ? (27 + 15 * b.thr) * DEG * cap : (30 + 30 * b.hold) * DEG * cap; wa = (tgt * (1 - b.brk) - b.wh) * 15 - b.whV * 5.4; }
    else { b.hold = 0; const lift = Math.max(0, a - 9.6) * 1.1 * (b.gear < 3 ? 1 : .4); wa = -6.4 * Math.cos(b.wh + .75) * 1.5 + lift - b.brk * 9 - b.whV * .5; }
    b.whV += wa * dt; b.wh += b.whV * dt;
    if (b.wh <= 0) { if (b.whV < -.55) { const k = clamp(-b.whV / 2.4); this.audio?.land(k); b.shake += .9 * k; b.diveV -= 1.6 * k; b.nodV -= 1.0 * k; b.zfV -= .5 * k; } b.wh = 0; b.whV = Math.max(0, b.whV); }
    if (b.wh > 64 * DEG) this.crash('Looped it');

    // --- lean and steering ---
    // The rider asks for a direction; the only way there is to roll the bike over and let it turn. Turn rate comes from the
    // lean and nothing else, so the bike always goes exactly where the wheels point: no sideways drift, ever.
    const vv = Math.max(b.v, 3), kap = q.k, heavy = Math.sqrt(MASS / 272), fast = clamp(vv / 72);
    const drift = Math.min(vv * .27, 5.2) * (b.wh > .08 ? .35 : 1), want = Math.asin(clamp(b.st * drift / vv, -.5, .5));
    const most = GR / vv * (id === 2 ? .66 : .50), yaw = clamp((want - b.psi) * lerp(2.5, 2.0, fast) * lerp(1.2, 1, Math.abs(b.st)) / Math.sqrt(heavy), -most, most) + kap * b.v * (id === 2 ? lerp(.84, 1, 1 - Math.abs(b.st)) : 1);
    const grip = lerp(id === 2 ? 1.18 : 1.05, .70, this.wetK), ml = Math.atan(grip * (K.lean || 1));
    this.gust = damp(this.gust || 0, vnoise(this.time * .9, 41) + .6 * vnoise(this.time * 2.7, 7), 6, dt); // one gust pushes the bike, the rider's head and the wind noise
    const wob = (1 - smooth(2, 9, b.v)) * .020 * vnoise(this.time * 1.6, 5) + this.gust * .010 * smooth(18, 62, b.v);
    let lt = b.v < .4 ? -.045 : clamp(Math.atan(yaw * vv / GR), -ml, ml) + wob;
    // Unassisted: the bars tip the bike and that is all. Hold a side and it goes down further, let go and it slowly stands up again by itself, still
    // heading wherever it now points. Nothing follows the bend or straightens the line for you; at speed it is heavier to turn in, as wheels that spin fast are.
    if (riding && this.opt.steer === 'free') { const full = Math.min(ml, lerp(52, 36, fast) * DEG) * (b.wh > .08 ? .35 : 1) * smooth(.4, 6, b.v), on = Math.abs(b.st) > .06; b.tip = damp(b.tip ?? b.lean, b.st * full, on ? lerp(2.5, 1.6, fast) / heavy : lerp(2.2, 1.7, fast), dt); if (b.v >= .4) lt = b.tip + wob * 1.5; } else b.tip = b.lean;
    const w = lerp(8.6, 5.9, fast) / heavy, rm = lerp(2.5, 1.35, fast) / heavy;
    b.leanV = clamp(b.leanV + ((lt - b.lean) * w * w - 2 * w * .96 * b.leanV) * dt, -rm, rm); b.lean += b.leanV * dt;
    const yr = b.v < .4 ? 0 : Math.tan(b.lean) * GR / vv; b.psi = clamp(b.psi + (yr - kap * b.v * Math.cos(b.psi)) * dt, -.9, .9);
    const s0 = b.s, ds = b.v * Math.cos(b.psi) / Math.max(.3, 1 - kap * b.x) * dt; b.s += ds; b.km += ds / 1000; b.x += b.v * Math.sin(b.psi) * dt; b.latG = Math.tan(b.lean);

    // --- barriers ---
    b.scrape = damp(b.scrape, 0, 7, dt);
    for (const [lim, s] of [[R.xMax, 1], [R.xMin, -1]]) if ((b.x - lim) * s > 0) { const vl = b.v * Math.sin(b.psi) * s; b.x = lim; if (vl > (id === 2 ? 4.3 : 5.6)) this.crash('Into the barrier'); else if (vl > 0) { b.psi *= -.25; b.leanV *= .2; b.lean *= .6; b.v *= 1 - .010 * vl; b.scrape = Math.min(1, b.scrape + .5 + vl * .15); b.shake += .10 + vl * .10; } }
    // --- traffic contact and near misses ---
    for (const c of this.world.cars) { const d = c.s - b.s, L = G.CARS[c.type].len; if (Math.abs(d) < L + .95 && Math.abs(c.x - b.x) < G.CARS[c.type].hw + .33 && riding && !(this.safeT > 0) && !(d < 0 && c.dir > 0 && b.v < (c.cv || c.v))) { this.crash(c.dir < 0 ? 'Head-on' : 'Hit traffic'); break; }
      const side = Math.sign(d); if (c.sd !== undefined && c.sd !== side && Math.abs(d) < 12) { const rel = Math.abs(b.v - (c.cv || c.v) * c.dir), gap = Math.abs(c.x - b.x); if (gap < 9 && rel > 7 && this.time - (c.passT ?? -9) > 1) { c.passT = this.time; const k = clamp(rel / 45) * clamp(1.25 - gap / 9); this.audio?.pass(clamp((c.x - b.x) / 4, -1, 1), k, c.type === 2); b.shake += .35 * k * (gap < 2.6 ? 1 : .3); if (this.wetK > .5 && gap < 6) this.R.visor.burst(this.R.asp, k * (c.type === 2 ? .9 : .4) * clamp(1.3 - gap / 6), Math.sign(c.x - b.x)); b.leanV += (c.x > b.x ? -1 : 1) * .10 * k * (c.type === 2 ? 1.8 : 1) * clamp(1 - gap / 6); } } c.sd = side; }

    // --- suspension: each wheel follows the tarmac, the chassis floats above on its springs ---
    const hf = b.wh > .02 ? b.zf : road(b.s + HALF, b.x, id), hr = road(b.s - HALF, b.x, id), wn = 13.5, wr = 11.5;
    b.zfV += ((hf - b.zf) * wn * wn - b.zfV * 2 * .34 * wn) * dt; b.zf += b.zfV * dt; b.zrV += ((hr - b.zr) * wr * wr - b.zrV * 2 * .38 * wr) * dt; b.zr += b.zrV * dt; b.hf = hf; b.hr = hr;
    const J = G.JOINTS[id]; for (const at of J.at) for (const [o, rear] of [[HALF, 0], [-HALF, 1]]) if (Math.floor((s0 + o - at) / J.per) !== Math.floor((b.s + o - at) / J.per) && (rear || b.wh < .02)) {
      const k = J.k * (.55 + .45 * hash(Math.floor((b.s + o - at) / J.per), at)) * smooth(2, 26, b.v); if (rear) b.zrV += .16 * k; else b.zfV += .20 * k; b.nodV += (rear ? .10 : -.05) * k; b.bump = Math.max(b.bump, .55 * k); this.audio?.joint(rear, k); }
    const pt = clamp(-b.axS * .0062, -.040, .070); b.diveV += ((pt - b.dive) * 150 - b.diveV * 15) * dt; b.dive += b.diveV * dt;
    b.nodV += (-b.nod * 170 - b.nodV * 15) * dt; b.nod += b.nodV * dt; b.bump = damp(b.bump, 0, 16, dt); b.shake = damp(Math.min(b.shake, 1.6), 0, 5, dt);

    // rider folds behind the screen on the gas at speed, sits up when the throttle shuts
    const nk = this.bike.naked, tk = smooth(nk ? 14 : 24, nk ? 32 : 44, b.v) * smooth(.25, .85, b.thr) * (1 - b.brk) * (b.wh > .08 ? 0 : 1); b.tuck = damp(b.tuck, tk, tk > b.tuck ? 2.1 : 2.9, dt);
    if (K.boost) { if (b.thr > .7) b.bst = 1; else if (b.thr < .25 && b.bst) { b.bst = 0; if (b.rpm > K.limit * .45) this.audio?.chirp(); } }
    let un = 0; for (const f of this.world.feat) if (id === 0 && f.idx > 0 && f.idx % 17 === 12) un = Math.max(un, smooth(16, 4, Math.abs(f.idx * 100 + 50 - b.s))); b.under = un;
  },

  // everything wet that depends on how you ride: the falling rain, the wind on the visor, puddles under the wheels and the spray of the others
  water(dt) {
    const b = this.b, R = this.R, U = G.U, C = R.cam, vis = R.visor, id = this.route.id, t = this.time, q = this.world.track.at(b.s), h = q.h + b.psi, sh = Math.sin(h), ch = Math.cos(h), W = this.wetK, asp = R.asp || 1.78;
    // rain in the air, counted in boxes travelled (right, down, forward); the wind across the road swings about
    const ru = R.rainM.uniforms, o = ru.uOff.value, bx = ru.uBox.value, side = 1.3 * Math.sin(t * .3) + 1.5 * Math.sin(t * .47 + 1) * Math.sin(t * .19) + .9 * (this.gust || 0), on = b.v + .8; ru.uVel.value.set(ch * side - sh * on, -8.6, sh * side + ch * on);
    o.set(mod(o.x - side * dt / bx.x, 4096), mod(o.y + 8.6 * dt / bx.y, 4096), mod(o.z + on * dt / bx.z, 4096)); ru.uCen.value.set(sh * 4.4, 1.6, -ch * 4.4); ru.uFw.value.set(sh, -ch); ru.uPxW.value = .62 * R.ty / R.IH * 2;
    // where the air comes from as the rider sees it, and which way a drop weighs: straight down, plus outwards in a bend
    C.updateMatrixWorld(); const D = this.fwd ||= V3(), F = vis.F, k = Math.hypot(asp, 1), e = 1 - Math.exp(-dt * 7); D.set(sh, q.sl, -ch).multiplyScalar(60).add(C.position); const p = R.K ? R.project(D) : { x: 0, y: .25 }; F.x += (clamp(p.x * k, -.7 * asp, .7 * asp) - F.x) * e; F.y += (clamp(p.y * k, -.3, .9) - F.y) * e;
    D.set(-ch * (b.latG || 0), -1, -sh * (b.latG || 0)).transformDirection(C.matrixWorldInverse); F.gx = D.x; F.gy = D.y;
    U.uSpl.value *= Math.exp(-dt * 3.4); vis.spray = 0; if (W < .4 || !(this.state === 'ride')) return;
    // your own wheel in a deep puddle (the shallow ones only hiss): the deeper and longer it is, the more there is to throw
    const wet = (x, s) => G.puddle(x, s, id), s1 = b.s + HALF, now = b.wh < .05 ? wet(b.x, s1) : 0; if (now > .72 && !(this.pud > .72) && b.v > 5 && t - (this.pudT ?? -9) > 2) { const big = smooth(.70, .84, (Math.max(now, wet(b.x, s1 + 1.2)) + wet(b.x, s1 + 2.6)) / 2), z = W * smooth(3, 40, b.v) * (.42 + .58 * big); this.pudT = t; this.audio?.splash(z, .1 * Math.sin(t * 7)); U.uSpl.value = Math.max(U.uSpl.value, z); b.shake += .10 * z; vis.burst(asp, .55 * z); } this.pud = now;
    // the others: their wheels find the same puddles, and close behind them you ride in their spray
    for (const c of this.world.cars) { const ds = c.s - b.s, dx = c.x - b.x, cv = c.cv || c.v, ad = Math.abs(ds); if (ad > 45) { c.pud = 1; continue; } const big = c.type === 2, w = Math.max(wet(c.x - .75, c.s), wet(c.x + .75, c.s)), d = Math.hypot(ds, dx);
      if (w > .72 && !(c.pud > .72) && t - (c.pudT ?? -9) > 2.4) { const z = W * smooth(4, 28, cv) * (big ? 1.25 : .85) * Math.pow(3 / Math.max(d, 3), .9); c.pudT = t; if (z > .05) this.audio?.splash(z, clamp(dx / (ad * .5 + 2.2), -1, 1) * .9, 0); if (d < 7) vis.burst(asp, .5 * z, Math.sign(dx)); } c.pud = w;
      if (ds > 2) vis.spray += (c.dir > 0 ? 1 : .5) * (big ? 1.7 : 1) * smooth(6, 28, cv) * Math.exp(-ad / 13) * Math.exp(-dx * dx / 5); }
  },

  camera(dt) {
    const b = this.b, V = this.bike, naked = V.naked, R = this.R, id = this.route.id, T = this.world.track, q = T.at(b.s, b.x); b.pos.set(q.x, q.y, q.z);
    const slope = Math.atan(q.sl), t = this.time, hd = q.h + b.psi, n = (f, s) => vnoise(t * f, s), K = this.bk, rf = b.rpm / K.limit, run = b.crash ? 0 : 1;
    // engine shake: big twins move the whole bike at idle, fours only buzz
    const buzz = (K.shake || .3) * run * (.0011 * smooth(.42, .12, rf) + .00035 * (.4 + b.thr)), ph = b.eph = (b.eph || 0) + dt * Math.min(b.rpm / 60, 21) * 6.283, ex = Math.sin(ph) * buzz, ey = Math.cos(ph * .5 + .7) * buzz;
    // bike: pivots about the contact patches, rides up and down on its springs
    const heave = (b.zf + b.zr) * .5, rp = clamp((b.zf - b.zr) / (2 * HALF), -.06, .06), r = V.root, pitch = slope * Math.cos(b.psi) + b.wh - b.dive + rp, piv = V3(0, 0, 1.0);
    r.rotation.set(pitch + ey * .8, -hd, -b.lean, 'YXZ'); const off = piv.clone().applyEuler(new THREE.Euler(b.wh, 0, 0)); r.position.copy(piv.clone().sub(off).add(V3(ex, heave + ey, 0)).applyEuler(new THREE.Euler(slope, -hd, -b.lean, 'YXZ')));
    const crash = b.crash > 0 ? clamp(b.crash / .8) : 0; if (crash) { r.rotation.z += this.crashY * crash * 1.35; r.rotation.y += this.crashY * crash * .8; }
    // bars: pushed the other way first to start a lean, then turned into the corner; front wheel follows the road under it
    const sa = clamp(-b.lean * 1.5 / Math.max(b.v * .35, 2) + b.leanV * .05 * smooth(5, 16, b.v), -.35, .35) + (Math.random() - .5) * .0016 * clamp(b.v / 60) + (1 - smooth(1, 6, b.v)) * smooth(.1, 1.2, b.v) * .05 * n(1.4, 21);
    V.steer.quaternion.setFromAxisAngle(V3(0, .915, .403), sa); if (V.front) { V.front.quaternion.copy(V.steer.quaternion); V.front.position.y = V.front.userData.y + clamp((b.hf || 0) - b.zf - b.dive * .55 + (b.wh > .02 ? -.05 : 0), -.07, .07); }
    V.throttle.rotation.x = b.thr * .42; V.levers.R.rotation.y = -b.brk * .16; V.handR.userData.fingers(clamp(b.brk * 1.1 + (b.thr < .1 && b.v > 8 ? .75 : .0) * (1 - b.brk)));
    const cl = b.whIn && b.wh < .1 ? 1 : (b.shift > .05 && b.blip > 0 ? .8 : b.v < 1 && b.thr < .05 ? 1 : 0); b.cl = damp(b.cl || 0, cl, 16, dt); V.levers.L.rotation.y = -b.cl * .16; V.handL.userData.fingers(b.cl);
    // eye point, relative to the dash. The rider's body soaks up what the springs let through, a little late.
    const tu = b.tuck, eS = V.view.S, eT = V.view.T, buf = Math.pow(b.v / 74, 2) * (naked ? 1.25 : 1), sh = b.shake, gu = this.gust || 0; b.hy = damp(b.hy || 0, heave, 9, dt);
    const e = V3(n(1.3, 3) * lerp(.0015, .005, smooth(0, 5, b.v)) + n(7, 4) * .004 * buf + gu * .012 * buf + b.lean * .05, lerp(eS[1], eT[1], tu) + n(9, 5) * .0035 * buf + b.hy * .8 - b.nod * .06 - b.dive * .16, lerp(eS[2], eT[2], tu) + clamp(b.axS * .0050, -.055, .030) - b.nod * .10);
    const pos = e.clone(); pos.z -= 1.0; pos.applyEuler(new THREE.Euler(b.wh * .84, 0, 0)); pos.z += 1.0; pos.applyEuler(new THREE.Euler(slope, -hd, -b.lean * .82, 'YXZ'));
    // the head points where the bike is going, so the road always runs straight under the front wheel, plus a glance into the bend
    const look = clamp(T.at(b.s + 22 + b.v * .5).h - q.h, -.5, .5); this.lookK = damp(this.lookK || 0, this.state === 'ride' && this.keys.KeyF ? 1 : 0, 5, dt); const vib = .00045 * clamp(b.rpm / (9000 * K.k)) * (.4 + b.thr) * run;
    const cp = (lerp(V.view.pS, V.view.pT, tu) + 27 * this.lookK) * DEG + slope + b.wh * .60 - b.dive * .35 + rp * .3 + b.nod * .20 + n(5.2, 9) * .0022 * buf + n(13, 10) * .003 * buf + (Math.random() - .5) * vib * 2 + n(17, 1) * .035 * sh;
    const cy = -hd - look * (id === 2 ? .50 : .22) + gu * .004 * buf + n(4.1, 11) * .0020 * buf + (Math.random() - .5) * vib + n(15, 2) * .025 * sh, cr = -b.lean * (id === 2 ? .52 : .46) + gu * .006 * buf + n(3.3, 12) * .0035 * buf + n(14, 7) * .02 * sh;
    const C = R.cam; C.position.copy(pos); C.rotation.set(cp, cy, cr, 'YXZ'); if (crash) { C.position.y = lerp(C.position.y, .34, crash * crash); C.rotation.z += this.crashY * crash * 1.2 + (1 - Math.exp(-b.crash * 1.5)) * this.crashY * .5; C.rotation.x += crash * .30; }
    // lens opens up with speed and thrust, tightens when hard on the brakes
    const th = lerp(60.5, 67.5, smooth(8, 72, b.v)) + clamp(b.axS * .35, -2.6, 1.8) + b.wh * 3; this.theta = damp(this.theta || th, th, 5, dt);
    r.updateMatrixWorld(true); // forearms: aim from wrist to elbow
    for (const { fa, hand, H } of V.arms) { const w = H.worldToLocal(hand.localToWorld(V3(0, .021, .150))); const el = (naked ? V3(...V.view.el) : V3(lerp(.47, .43, tu), lerp(1.06, .94, tu), .80)).sub(V.steer.position); fa.position.copy(w); fa.quaternion.setFromUnitVectors(V3(0, 0, 1), el.sub(w).normalize()); }
    // lights that ride with the bike
    const U = G.U, hp = V3(0, .86, -.66); r.localToWorld(hp); U.uHeadPos.value.copy(hp); const hm = new THREE.Matrix4().extractRotation(r.matrixWorld).transpose(); U.uHeadM.value.setFromMatrix4(hm); const L = this.opt.lamp, day = this.day ? 0 : 1, ln = b.lean / DEG; this.lampK = damp(this.lampK ?? 1, L === 'off' ? 0 : 1, 22, dt); this.highK = damp(this.highK || 0, L === 'high' ? 1 : 0, 22, dt); if (this.lampK < .004) this.lampK = 0; U.uHeadI.value = day * this.route.head * this.lampK; U.uBeamI.value = day * this.route.beam * this.lampK; U.uHigh.value = this.highK; U.uCorn.value = Math.sign(ln) * smooth(5, 24, Math.abs(ln)); const dp = V3(0, 0, .02); V.dash.localToWorld(dp); U.uDashP.value.copy(dp); U.uDashN.value.set(0, 0, 1).transformDirection(V.dash.matrixWorld); if (V.glass) { V.glass.uniforms.uCamO.value.copy(C.position); r.worldToLocal(V.glass.uniforms.uCamO.value); } this.dashW = dp;
  },
};
}
