'use strict';
// The engine, in two layers that share one crankshaft.
// 1. Reel: real motorcycles. Every engine cycle of a recording has been found and sorted by speed (js/reels.js, sounds/*.mp3); here
//    the right ones are strung together, one after the other in crank time, so the sound is always at exactly the speed on the dial.
// 2. EngineDSP: worked out sample by sample. Each cylinder fills, squeezes, burns and blows down through its valves, and the pulses
//    run along pipes of real length. It adds what a microphone behind the bike does not get: the intake under the tank, the moving
//    parts, the shaking that comes up through the seat, bangs on a shut throttle. Until the recording has arrived it plays alone.
// Runs in an AudioWorklet; the same file is loaded as a plain script for browsers that refuse one.
{
const GAM = 1.33, TAU = Math.PI * 2, LEN = 4096, MASK = LEN - 1;
class Reel {
  // m: { f: cycles per second of each step, sr, on: [[start, samples per cycle, cycles], ...], off, dt }, d: samples, r: rate of d / m.sr, o: offset
  constructor(m, d, r, o) {
    const mk = a => ({ s: a[0] * r + o, L: a[1] * r, n: a[2], c: 0, q: -1, w: 0, t: 0, on: 0 }); this.m = m; this.d = d; this.on = m.on.map(mk); this.off = [this.on[0], ...m.off.map(mk)]; this.all = [...this.on, ...this.off.slice(1)]; this.N = m.f.length; this.lf = m.f.map(Math.log); this.last = 0; this.g = 0; this.age = 0; }
  // one block: ph = crank position 0..1 for every sample, hz = cycles per second, load 0..1, level = overall gain. Adds to out.
  play(ph, i0, N, hz, load, level, out, rnd) {
    const F = this.lf, x = Math.log(Math.max(hz, .5)); let k = 0; while (k < this.N - 2 && x > F[k + 1]) k++; let u = (x - F[k]) / (F[k + 1] - F[k]); u = u < 0 ? 0 : u > 1 ? 1 : u; u = (u - .18) / .64; u = u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
    let a = (load - .03) / .42; a = a < 0 ? 0 : a > 1 ? 1 : Math.pow(a, .7); for (const l of this.all) l.t = 0; const add = (l, w) => { l.t = Math.min(1, Math.sqrt(l.t * l.t + w * w)); }, c = Math.sqrt; add(this.on[k], c((1 - u) * a)); add(this.on[k + 1], c(u * a)); add(this.off[k], c((1 - u) * (1 - a))); add(this.off[k + 1], c(u * (1 - a)));
    const g0 = this.g, dg = (level - g0) / N, d = this.d, last = this.last, run = Math.max(6, hz * .4);
    for (const l of this.all) { if (!l.w && !l.t) { l.on = 0; continue; } if (!l.on) { l.on = 1; l.c = Math.abs(rnd()) * l.n | 0; if (l.c >= l.n) l.c = 0; l.q = -1; } let w = l.w, dw = (l.t - w) / N, p0 = last, G = g0; const L = l.L;
      for (let i = i0; i < i0 + N; i++) { const p = ph[i]; if (p < p0) { // next cycle: usually the one that really followed, now and then one from elsewhere, faded in
          let n = l.c + 1; l.q = -1; if (n >= l.n || l.n > 8 && Math.abs(rnd()) < 1 / run) { l.q = n; do n = Math.abs(rnd()) * l.n | 0; while (n >= l.n || l.n > 4 && Math.abs(n - l.q) < 2); } l.c = n; } p0 = p;
        let x = l.s + (l.c + p) * L, j = x | 0, f = x - j, A = d[j - 1], B = d[j], C = d[j + 1], D = d[j + 2], y = B + .5 * f * (C - A + f * (2 * A - 5 * B + 4 * C - D + f * (3 * (B - C) + D - A)));
        if (l.q >= 0) { if (p >= .7) l.q = -1; else { x = l.s + (l.q + p) * L; j = x | 0; f = x - j; const z = d[j] + (d[j + 1] - d[j]) * f, m = p / .7, v = m * m * (3 - 2 * m); y = y * Math.sqrt(v) + z * Math.sqrt(1 - v); } }
        w += dw; G += dg; out[i] += y * w * G; } l.w = l.t < 1e-4 ? 0 : l.t; }
    this.last = ph[i0 + N - 1]; this.g = level; const z = this.on[0]; return z.w > .3 && this.m.dt ? 1 + (1000 / this.m.dt[z.c] - 1) * z.w : 1; } // idle: how fast this very cycle ran
}
class EngineDSP {
  constructor(sr, B, lite) {
    this.lite = lite; this.reel = null; this.mixR = 0; this.ph = new Float32Array(1024); this.dm = 1; this.gR = 0; this.sr = sr; this.os = lite ? 1 : 2; this.fs = sr * this.os; this.dt = 1 / this.fs; this.out = [0, 0, 0]; this.sd = 12345; this.rpm = 1000; this.rpmT = 1000; this.thr = 0; this.thrT = 0; this.run = 0; this.runT = 0; this.cut = 0; this.phase = 0; this.dw = 0; this.heat = .3; this.level = 0;
    this.set(B); }
  rnd() { this.sd = (Math.imul(this.sd, 1664525) + 1013904223) | 0; return this.sd / 2147483648; } // -1..1
  gauss() { return (this.rnd() + this.rnd() + this.rnd()) * .8165; }
  set(B) {
    const e = this.e = { two: 0, av: 6.4, cr: 12, evo: 130, evc: 388, ivo: 334, ivc: 592, vx: .55, vi: .75, prim: .5, spread: .02, wide: 1.7, coll: .5, can: .35, pack: .5, soak: .82, tail: .10, rad: .5, bright: 1, pack2: 1, noise: 1, steep: .10, jit: .035, idleJit: .10, box: 165, boxQ: 1.6, run: .22, pops: 1, whine: 24, mech: 1, body: 1, ex: 1, in: 1, lope: 1, fire: [0, 180, 360, 540], grp: null, flow: 1, reel: 1, under: .12, ind: .45, frame: .35, ...B.dsp };
    const n = this.n = e.fire.length, cyc = this.cyc = e.two ? 360 : 720; this.phase %= cyc; this.dw = 0; this.B = B; this.idle = B.idle; this.limit = B.limit; const grp = this.grp = e.grp || e.fire.map(() => 0); this.ng = Math.max(...grp) + 1;
    // geometry over one cycle, one entry per degree: volume, its slope, valve areas, heat release
    const T = this.T = { V: new Float32Array(cyc + 2), dV: new Float32Array(cyc + 2), ex: new Float32Array(cyc + 2), in: new Float32Array(cyc + 2), q: new Float32Array(cyc + 2) }; const Vc = 1 / (e.cr - 1), rr = 3.6, vol = d => { const a = d * TAU / 360; return Vc + .5 * (1 - Math.cos(a) + rr - Math.sqrt(rr * rr - Math.sin(a) ** 2)); };
    const lift = (d, a, b, k) => d <= a || d >= b ? 0 : Math.pow(Math.sin((d - a) / (b - a) * Math.PI), k); let sum = 0; const burn = d => { const x = ((d + cyc / 2) % cyc) - cyc / 2; const y = (x + (e.two ? 14 : 18)) / (e.two ? 46 : 62); return y <= 0 || y >= 1.6 ? 0 : 3 * y * y * Math.exp(-5 * y * y * y); };
    for (let d = 0; d < cyc + 2; d++) { T.V[d] = vol(d); T.dV[d] = (vol(d + .5) - vol(d - .5)) * 360 / TAU; T.ex[d] = lift(d % cyc, e.evo, e.evc, e.two ? .8 : 1.5); T.in[d] = lift(d % cyc, e.ivo, e.ivc, e.two ? .8 : 1.5); T.q[d] = burn(d % cyc); if (d < cyc) sum += T.q[d]; } for (let d = 0; d < cyc + 2; d++) T.q[d] *= 360 / TAU / sum; // integrates to 1 over radians
    const F = m => Array.from({ length: m }, () => new Float32Array(LEN)), Z = m => new Float64Array(m);
    this.P = Z(n).fill(1); this.Q = Z(n); this.trap = Z(n).fill(.5); this.gain = e.fire.map((_, i) => 1 + .05 * Math.sin(i * 2.4 + 1)); this.last = Z(n); this.off = e.fire.map(f => cyc - f % cyc);
    this.F1 = F(n); this.B1 = F(n); this.f1 = Z(n); this.b1 = Z(n); this.fo = Z(n); this.bo = Z(n); this.L1 = e.fire.map((_, i) => e.prim + e.spread * [0, .9, 1.6, .5][i % 4]); this.pp = Z(n); this.IF = F(n); this.IB = F(n); this.io = Z(n); this.ii = Z(n); this.pi = Z(n); this.burst = Z(n);
    const g = this.ng; this.F2 = F(g); this.B2 = F(g); this.F3 = F(g); this.B3 = F(g); this.F4 = F(g); this.B4 = F(g); this.s2 = Z(g * 12); this.uo = Z(g); this.lpA = Z(g * 4); this.w = 0; this.nz = Z(8); this.bx = Z(8); this.bd = Z(8); this.dec = new Float64Array(3 * 8); this.wh = 0; this.dcs = Z(6); this.k = null; this.rate = 0; }
  coef() { // things that change slowly: once per 32 output samples
    const e = this.e, fs = this.fs, hot = this.heat, c = 440 + 190 * hot, k = this.k ||= {}; const lp = f => 1 - Math.exp(-TAU * Math.min(f, fs * .45) / fs); k.c = c; k.D1 = this.L1.map(L => L / c * fs); k.D2 = e.coll / (c * .94) * fs; k.D3 = e.can / (c * .86) * fs; k.D4 = Math.max(e.tail / (c * .84) * fs, 2); k.DI = e.run / 345 * fs; k.l1 = lp(5200 * e.bright); k.l2 = lp(4800 * e.bright); k.lb = lp(1900 * e.bright); k.l3 = lp(lerpN(5200, 1300, e.pack) * e.bright); k.l4 = lp(c / (TAU * .024) * .9); k.rf = 260 + 1500 * e.bright * (.12 + .88 * Math.pow(this.thr, 1.5) * Math.min(1, .25 + this.rpm / this.limit * 1.3)); k.rd = lp(k.rf); k.rg = 2.2 * k.rf / 900; k.rn = lp(1500); k.lv = .45 + .55 * Math.max(Math.min(1, this.thr * 2.2), this.lowr); k.nl = lp(2600 * e.bright); k.nh = lp(260); k.bw = TAU * e.box / fs; k.bdL = lp(150); k.bdH = lp(18); k.dc = lp(24); k.mL = lp(5200); k.mH = lp(1500); k.uL = lp(3800); }
  setReel(r) { this.reel = r && r.d.length ? new Reel(r.m, r.d, r.r, r.o) : null; this.mixR = 0; }
  process(o0, o1, o2, N) {
    for (let a = 0; a < N; a += 128) { const n = Math.min(128, N - a); const A = N === n ? o0 : o0.subarray(a, a + n), B = N === n ? o1 : o1.subarray(a, a + n), C = N === n ? o2 : o2.subarray(a, a + n); this.block(A, B, C, n);
      const z = A[n - 1] + B[n - 1] + C[n - 1]; if (z - z !== 0) { A.fill(0); B.fill(0); C.fill(0); this.phase = 0; this.rpm = this.idle; this.thr = this.run = 0; this.heat = .3; this.hotp = 0; this.dm = 1; if (this.reel) this.reel.last = 0; this.set(this.B); this.bad = (this.bad | 0) + 1; } } } // one broken number would silence every filter after it for good: start the engine afresh instead
  block(o0, o1, o2, N) {
    const R = this.reel, e = this.e; if (!R) { this.sim(o0, o1, o2, N); return; }
    this.mixR = Math.min(1, this.mixR + N / this.sr * 5); const m = this.mixR, still = this.lite && m === 1; if (still) this.idleRun(o0, o1, o2, N); else { this.sim(o0, o1, o2, N); const a = 1 - m * (1 - e.under); for (let i = 0; i < N; i++) { o0[i] *= a; o1[i] *= 1 - m * (1 - e.ind); o2[i] *= 1 - m * (1 - e.frame); } }
    // how loud: idle murmurs, a loaded engine near the top is about four times that; a shut throttle drops back; a cut spark drops it at once
    const nn = Math.min(1.05, this.rpm / this.limit), t = Math.min(1, this.thr * 1.6), up = Math.pow(Math.max(0, (this.rpm - this.idle) / (this.limit - this.idle)), .55), dB = -11.5 + t * 4.5 + up * (3.2 + 3.8 * t), lv = Math.pow(10, dB / 20) * (this.cut ? .22 : 1); this.gR += (lv - this.gR) * (1 - Math.exp(-N / this.sr / (lv < this.gR ? .010 : .022)));
    this.dm = R.play(this.ph, 0, N, this.rpm * 6 / this.cyc, this.cut ? 0 : this.thr, this.gR * m * this.run * e.reel, o0, () => this.rnd()); }
  // phones and other riders: no simulation, just the crank going round and a little valve gear
  idleRun(o0, o1, o2, N) {
    const dt = N / this.sr, e = this.e, a = 1 - Math.exp(-dt / .014), r0 = this.rpm; this.rpm += (this.rpmT - this.rpm) * a; this.thr += (this.thrT - this.thr) * (1 - Math.exp(-dt / .016)); this.run += (this.runT - this.run) * (1 - Math.exp(-dt / .05)); const nz = this.nz, nn = this.rpm / this.limit, sr = this.sr; let p = this.phase;
    for (let i = 0; i < N; i++) { p += (r0 + (this.rpm - r0) * i / N) * 6 * this.dm / sr; if (p >= this.cyc) p -= this.cyc; this.ph[i] = p / this.cyc; nz[2] += (this.rnd() - nz[2]) * .45; nz[3] += (nz[2] - nz[3]) * .16; o0[i] = 0; o2[i] = 0; o1[i] = (nz[2] - nz[3]) * (.010 + .060 * nn) * .22 * e.mech * this.run; } this.phase = p; }
  sim(o0, o1, o2, N) {
    const e = this.e, T = this.T, n = this.n, cyc = this.cyc, os = this.os, fs = this.fs, two = e.two, grp = this.grp, g = this.ng, s = this.s2, Y = e.wide, P = this.P, dg = cyc; let w = this.w;
    for (let i = 0; i < N; i++) {
      if (this.rate-- <= 0) { this.rate = 31; const dt = 32 / this.sr, a = 1 - Math.exp(-dt / .014), b = 1 - Math.exp(-dt / .016); this.rpm += (this.rpmT - this.rpm) * a; this.thr += (this.thrT - this.thr) * b; this.run += (this.runT - this.run) * (1 - Math.exp(-dt / .05)); this.heat += ((.25 + .75 * this.thr * Math.min(1, this.rpm / this.limit * 1.5)) - this.heat) * (1 - Math.exp(-dt / .7)); const nn = this.rpm / this.limit; this.lowr = Math.max(0, 1 - (this.rpm - this.idle) / (this.idle * 1.6)); this.coef(); this.nn = nn; this.at = .0225 / e.av * Math.pow(this.rpm / 820, .9) + 1.2 * Math.pow(this.thr, 1.5); this.hotp = this.thr > .55 ? Math.min(1, (this.hotp || 0) + dt * 2) : Math.max(0, (this.hotp || 0) - dt * .7); if ((this.pt = (this.pt || 0) - dt) < 0) { this.pt = .08 + .5 * Math.abs(this.rnd()); this.pk = Math.abs(this.rnd()) < .45 ? 3 : .3; } this.pop = this.thr < .08 ? this.hotp * e.pops * this.pk * 5 / (this.rpm / 60 * n * (two ? 1 : .5)) : 0; /* unburnt fuel lighting up in the pipe: a few bangs a second, in clusters, dying away */ this.fuel = this.cut ? 0 : this.thr > .035 || nn < .24 ? 1 : 0; }
      const k = this.k, nn = this.nn; let ox = 0, on = 0, ob = 0;
      for (let q = 0; q < os; q++) {
        const om = this.rpm / 60 * TAU * (1 + this.dw) * this.dm, dA = om * this.dt, at = this.at, deg = this.phase; this.phase += dA * 360 / TAU; if (this.phase >= dg) this.phase -= dg; let tq = 0, inn = 0; w = (w + 1) & MASK; const rn = this.rnd();
        const nz = this.nz; nz[0] += (rn - nz[0]) * k.nl; nz[1] += (nz[0] - nz[1]) * k.nh; const tb = nz[0] - nz[1]; // turbulence: band-limited noise
        for (let j = 0; j < n; j++) { let d = deg + this.off[j]; if (d >= dg) d -= dg; const i0 = d | 0, f = d - i0, V = T.V[i0] + (T.V[i0 + 1] - T.V[i0]) * f, dV = T.dV[i0] + (T.dV[i0 + 1] - T.dV[i0]) * f, ax = (T.ex[i0] + (T.ex[i0 + 1] - T.ex[i0]) * f) * e.vx, ai0 = (T.in[i0] + (T.in[i0 + 1] - T.in[i0]) * f) * e.vi;
          if (d < this.last[j]) { // new cycle: how well it burns this time
            const jt = e.jit + e.idleJit * this.lowr * this.lowr; let b = this.gain[j] * (1 + jt * this.gauss()); if (this.lowr > .4 && this.rnd() > 1 - .10 * e.idleJit * 4) b *= .45; this.Q[j] = this.fuel * this.run * Math.max(b, 0) * (this.trap[j] - .16 > 0 ? this.trap[j] - .10 : 0) * 23;
            if (!this.fuel && this.pop > 0 && nn > .30 && this.run > .5 && Math.abs(this.rnd()) < this.pop || this.cut && Math.abs(this.rnd()) < .35 * e.pops) this.burst[j] = .5 + 1.4 * Math.abs(this.rnd()) ** 2 * (.5 + nn); }
          this.last[j] = d; let p = P[j]; const dl = this.D(); // pressure after the volume change and the heat
          p += (-GAM * p * dV + (GAM - 1) * this.Q[j] * (T.q[i0] + (T.q[i0 + 1] - T.q[i0]) * f)) / V * dA; p -= (p - 1) * .9 * dA * .02;
          // exhaust valve: flow between the cylinder and whatever wave is standing in the port
          const F1 = this.F1[j], B1 = this.B1[j], rd1 = w - k.D1[j] + 2 * LEN, r0 = rd1 | 0, rf = rd1 - r0; let back = B1[r0 & MASK] + (B1[(r0 + 1) & MASK] - B1[r0 & MASK]) * rf; this.b1[j] += (back - this.b1[j]) * k.lb; back = this.b1[j]; let fw = back * .90;
          if (ax > 1e-4) { const pp = Math.max(1 + this.pp[j], .15); const up = p > pp ? p : pp, x = (p > pp ? p - pp : pp - p) / up, y = x > .47 ? 1 : x / .47, ph = .58 * Math.sqrt(y * (2 - y) + 1e-6) * (p > pp ? 1 : -1) * (x < .004 ? x * 250 : 1), mf = ax * ph * up; fw = back + GAM * mf * e.flow + mf * mf * tb * .10 * e.noise; const lim = (p - pp) * .45 * V; let dm = mf * dl; if (dm > 0 ? dm * GAM > lim && lim > 0 : dm * GAM < lim && lim < 0) dm = lim / GAM; p -= GAM * dm / V; }
          if (this.burst[j] > .02 && d > (two ? 100 : 150)) { const u = this.burst[j]; fw += u * (1 + 1.6 * tb); this.burst[j] = u * (1 - .9e3 * this.dt); }
          if (fw > 2.6) fw = 2.6; else if (fw < -.75) fw = -.75; this.pp[j] = fw + back; F1[w] = fw;
          // intake valve and throttle plate in a row, fed by the runner
          const IB = this.IB[j], IF = this.IF[j], id = (w - k.DI + 2 * LEN) | 0, ib = IF[id & MASK]; let ia = ib * .9; if (ai0 > 1e-4) { const a2 = two ? ai0 : 1 / Math.sqrt(1 / (ai0 * ai0) + 1 / (at * at)), pu = Math.max((two ? 1.32 - .25 * (1 - this.thr) : 1) + this.pi[j], .1), up = p > pu ? p : pu, x = Math.abs(p - pu) / up, y = x > .47 ? 1 : x / .47, mf = a2 * .58 * Math.sqrt(y * (2 - y) + 1e-6) * (pu > p ? 1 : -1) * (x < .004 ? x * 250 : 1) * up; const lim = (pu - p) * .45 * V; let dm = mf * dl * .62; if (dm > 0 ? dm * GAM > lim && lim > 0 : dm * GAM < lim && lim < 0) dm = lim / GAM; p += GAM * dm / V; ia = ib - mf * .8 + mf * mf * tb * .25 * e.noise; }
          if (d > (two ? 262 : e.ivc) && d < (two ? 268 : e.ivc + 6)) this.trap[j] = Math.min(p * V, 1.25); if (ia > .8) ia = .8; else if (ia < -.8) ia = -.8; this.pi[j] = ia + ib; IB[w] = ia; const io = IB[id & MASK]; this.io[j] += (io - this.io[j]) * k.l1; IF[w] = -.82 * this.io[j]; inn += this.io[j] * (.10 + .90 * this.thr);
          if (p < .08) p = .08; else if (p > 130) p = 130; P[j] = p; tq += (p - 1) * dV; }
        // --- pipes: primaries meet, collector, silencer, open end
        for (let h = 0; h < g; h++) { const o = h * 12, F2 = this.F2[h], B2 = this.B2[h], F3 = this.F3[h], B3 = this.B3[h], F4 = this.F4[h], B4 = this.B4[h]; const b2 = B2[(w - k.D2 + 2 * LEN | 0) & MASK]; s[o] += (b2 - s[o]) * k.l2; let num = Y * s[o] * .975, den = Y;
          for (let j = 0; j < n; j++) if (grp[j] === h) { const F1 = this.F1[j], sh = Math.max(-.3, Math.min(this.fo[j], 1.5)); let rp = w - k.D1[j] * (1 - e.steep * sh * (.3 + .7 * this.thr)) + 2 * LEN; const r0 = rp | 0, rf = rp - r0, v = F1[r0 & MASK] + (F1[(r0 + 1) & MASK] - F1[r0 & MASK]) * rf; this.fo[j] = v; this.f1[j] += (v - this.f1[j]) * k.l1; num += this.f1[j] * .985; den += 1; }
          const pj = 2 * num / den; for (let j = 0; j < n; j++) if (grp[j] === h) this.B1[j][w] = pj - this.f1[j] * .985; const u2 = pj - s[o] * .975; F2[w] = u2 + u2 * Math.abs(u2) * tb * .5 * e.noise;
          // silencer: wider (partial reflections at both ends) and packed (soaks up treble)
          const sv = s[o + 7]; const rp = w - k.D2 * (1 - e.steep * .8 * Math.max(-.3, Math.min(sv, 1)) * (.3 + .7 * this.thr)) + 2 * LEN, r0 = rp | 0, a2 = F2[r0 & MASK] + (F2[(r0 + 1) & MASK] - F2[r0 & MASK]) * (rp - r0); s[o + 7] = a2; s[o + 1] += (a2 - s[o + 1]) * k.l2; const fi = s[o + 1] * .98, bi = B3[(w - k.D3 + 2 * LEN | 0) & MASK]; s[o + 2] += (bi - s[o + 2]) * k.l3; const R = e.pack2 * .33, b3 = s[o + 2] * e.soak; B2[w] = -R * fi + (1 + R) * b3; F3[w] = (1 - R) * fi + R * b3;
          const a3 = F3[(w - k.D3 + 2 * LEN | 0) & MASK]; s[o + 3] += (a3 - s[o + 3]) * k.l3; const b4 = B4[(w - k.D4 + 2 * LEN | 0) & MASK], f3 = s[o + 3] * e.soak; F4[w] = (1 + R) * f3 - R * b4; B3[w] = R * f3 + (1 - R) * b4;
          const a4 = F4[(w - k.D4 + 2 * LEN | 0) & MASK]; s[o + 4] += (a4 - s[o + 4]) * k.l4; const rf4 = -.96 * s[o + 4]; B4[w] = rf4; const u = a4 - rf4; // flow out of the end
          s[o + 5] += (u - s[o + 5]) * k.rd; const dv = u - s[o + 5]; const au = Math.abs(u); s[o + 6] += (rn - s[o + 6]) * k.uL; ox += (e.rad * u + k.rg * dv + (.7 * tb + .5 * (rn - s[o + 6]) * .35) * u * au * 1.3 * e.noise) * (h ? .92 : 1); }
        // --- intake: runner mouths into a box with one deep resonance, and the hiss at the plates
        const bx = this.bx; inn *= .5; bx[0] += k.bw * bx[1]; const hp = inn - bx[0] - bx[1] / e.boxQ; bx[1] += k.bw * hp; bx[2] += (inn - bx[2]) * k.rn; on += bx[1] * 1.5 + (inn - bx[2]) * 1.6 + inn * Math.abs(inn) * tb * 2.4 * e.noise;
        // --- crank: gas torque shakes the frame, and at low revs the crank itself speeds up and slows down with it
        const bd = this.bd; bd[0] += (tq - bd[0]) * k.bdH; const ac = (tq - bd[0]) / n; bd[1] += (ac - bd[1]) * k.bdL; bd[2] += (bd[1] - bd[2]) * k.bdL; ob += bd[2]; this.dw += (ac * e.lope * .55 * (820 / Math.max(this.rpm, 400)) ** 2 - this.dw * 9) * this.dt; if (this.dw > .22) this.dw = .22; else if (this.dw < -.22) this.dw = -.22; }
      // moving parts: chain, gears and valve gear, a rush that follows the crank with a faint geared tone in it
      const m = this.rnd(), nz = this.nz; nz[2] += (m - nz[2]) * k.mL; nz[3] += (nz[2] - nz[3]) * k.mH; this.wh += this.rpm / 60 * e.whine / this.sr; if (this.wh > 1) this.wh -= 1; const tk = 1 + .8 * Math.sin(this.phase * TAU / cyc * n * 2); const mec = ((nz[2] - nz[3]) * (.010 + .060 * nn) * tk + Math.sin(this.wh * TAU) * .006 * nn * (.4 + this.thr)) * e.mech * this.run;
      this.ph[i] = this.phase / cyc; this.w = w; const dec = this.dec; let a = this.ds(ox / os, 0), b = this.ds(on / os, 8), c = ob / os; const dcs = this.dcs; dcs[0] += (a - dcs[0]) * k.dc; dcs[1] += (b - dcs[1]) * k.dc; a -= dcs[0]; b -= dcs[1];
      o0[i] = a * .30 * e.ex * k.lv; o1[i] = b * .55 * e.in + mec * .22; o2[i] = c * .040 * e.body; } }
  D() { return this.k.c * this.dt * this.e.av; } // valve area is given relative to pipe area: this turns it into cylinder volumes per sample
  ds(x, o) { // two pole-pairs before every second sample is dropped
    const d = this.dec, a = .62; d[o] += (x - d[o]) * a; d[o + 1] += (d[o] - d[o + 1]) * .78; return d[o + 1]; }
}
const lerpN = (a, b, t) => a + (b - a) * t;
globalThis.EngineDSP = EngineDSP; globalThis.EngineReel = Reel;
if (typeof registerProcessor === 'function') registerProcessor('engine', class extends AudioWorkletProcessor {
  constructor(o) { super(); const p = o.processorOptions; this.e = new EngineDSP(sampleRate, p.bike, p.lite); this.port.onmessage = m => { const d = m.data; if (d.bike) { this.e.setReel(null); this.e.set(d.bike); this.e.rpm = d.bike.idle; } if ('reel' in d) this.e.setReel(d.reel); if (d.end) this.dead = true; if (d.s) { this.e.rpmT = d.s[0]; this.e.thrT = d.s[1]; this.e.runT = d.s[2]; this.e.cut = d.s[3]; } }; }
  process(_, out) { const o = out[0]; if (!this.e.runT && this.e.run < .001 && this.e.rpmT < 1) return !this.dead; this.e.process(o[0], o[1], o[2], o[0].length); return !this.dead; }
});
}
