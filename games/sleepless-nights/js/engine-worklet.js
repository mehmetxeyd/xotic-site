// The whole sound of the car, synthesised: V12 with straight pipes, exhaust explosions, the space around it, and the last limiter.
// V12:    every combustion is a pressure pulse fed into its bank's pipe, so pitch *is* the rev counter. Also plays a flat-plane V8 (set engine: 'v8').
// Blast:  unburnt fuel going off in the exhaust. A real shock wave (fast rise, short push, longer pull) plus the pipe ringing after it.
// Space:  a network of echoes: a few off the rails on an open road, a long roar inside a tunnel.
// Master: keeps it dense and loud but bounded. It never squares off a peak, that is what makes booms sound like a broken speaker.
// Runs in AudioWorklets; V12 can also run on the main thread as a fallback (see audio.js).

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

class BiQuad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; }
  bp(f, q, sr) { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0; return this; }
  peak(f, q, db, sr) { const A = Math.pow(10, db / 40), w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al / A; this.b0 = (1 + al * A) / a0; this.b1 = this.a1 = -2 * Math.cos(w) / a0; this.b2 = (1 - al * A) / a0; this.a2 = (1 - al / A) / a0; return this; }
  hp(f, sr) { const w = TAU * f / sr, al = Math.sin(w) / 1.4142, c = Math.cos(w), a0 = 1 + al; this.b0 = (1 + c) / 2 / a0; this.b1 = -(1 + c) / a0; this.b2 = this.b0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0; return this; }
  lp(f, sr) { const w = TAU * f / sr, al = Math.sin(w) / 1.4142, c = Math.cos(w), a0 = 1 + al; this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0; return this; }
  shelf(f, db, sr) { const A = Math.pow(10, db / 40), w = TAU * f / sr, c = Math.cos(w), al = Math.sin(w) / 2 * Math.SQRT2, r = 2 * Math.sqrt(A) * al, a0 = (A + 1) + (A - 1) * c + r; this.b0 = A * ((A + 1) - (A - 1) * c + r) / a0; this.b1 = 2 * A * ((A - 1) - (A + 1) * c) / a0; this.b2 = A * ((A + 1) - (A - 1) * c - r) / a0; this.a1 = -2 * ((A - 1) + (A + 1) * c) / a0; this.a2 = ((A + 1) + (A - 1) * c - r) / a0; return this; }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
// tanh without the digital grit: the average of the curve between two samples instead of its value at one (antiderivative anti-aliasing)
const lcosh = x => { const a = Math.abs(x); return a + Math.log1p(Math.exp(-2 * a)); };
class Sat { constructor() { this.x = 0; this.l = lcosh(0); } run(x) { const l = lcosh(x), d = x - this.x, y = Math.abs(d) < 1e-5 ? Math.tanh(.5 * (x + this.x)) : (l - this.l) / d; this.x = x; this.l = l; return y; } }

const FORMANTS = [[330, 1.2], [560, 1.5], [1150, 2.6], [1700, 3.2], [2230, 3.0], [3200, 2.2], [5200, 1.4]];
//                330   560   1150  1700  2230  3200  5200
const G_IDLE =  [0.25, 0.10, 0.75, 0.60, 1.30, 0.70, 0.45];
const G_LOAD =  [1.05, 1.30, 1.40, 0.75, 0.80, 0.40, 0.22];
// Two engines. fires: cylinders per crank turn. bank: how much weaker one bank is, which gives a flat-plane V8 its rasp an octave under the scream.
// orders: engine order, weight, phase
// voice: bass is the engine orders you feel, boom the deep part of an explosion, crack its sharp edge. soft: small pops are puffs of gas and the engine howls on off the throttle; without it they are hard cracks with quiet in between
const ENGINES = {
  v12: { voice: { bass: 1.15, boom: 1.4, crack: 1.6, engine: .95, soft: 1 }, cyl: 12, fires: 6, bank: 1, pulse: 1, gain: G_LOAD, pipe: [.00345, .00362], orders: [[.5, .85, .9], [1, 1.25, 0], [1.5, .55, 2.1], [2, .30, .7], [3, .80, 1.3], [4.5, .30, 0], [6, .70, .4]] },
  v8: { voice: { bass: 1, boom: 1, crack: 1, engine: .84, soft: 0 }, cyl: 8, fires: 4, bank: .74, pulse: 1.3, gain: [0.55, 0.95, 2.10, 1.75, 1.55, 0.80, 0.40], pipe: [.00268, .00291], orders: [[.5, .60, .9], [1, 1.10, 0], [1.5, .35, 2.1], [2, 1.05, .7], [3, .30, 1.3], [4, .80, 0], [6, .40, .4]] },
};

class Blast {
  constructor(sr, a, delay, R, V) {
    this.V = V; this.sr = sr; this.a = a; this.t = -delay; const big = this.big = clamp((a - .22) / .7, 0, 1), k = .86 + .28 * R(), dt = 1 / sr; this.dt = dt;
    this.T0 = (.0010 + .0040 * big) * k; this.rise = 1 - Math.exp(-dt / (.00016 + .00022 * big)); this.p = 0; // shock front
    this.f = [42, 75, 135, 228, 395].map(f => f * (.92 + .16 * R()) * (1.35 - .35 * big)); this.tau = [.050, .042, .030, .021, .014].map(q => q * (.6 + .55 * big) * k); this.g = [1.08 * big, .95 * (.25 + .75 * big), .72, .60, .44]; this.ph = [0, 0, 0, 0, 0];
    this.l1 = this.l2 = this.rg = 0; this.fc0 = 2300 + 2000 * R(); this.nt = .0045 + .009 * big * k; this.fl = 0; this.side = R(); this.life = .10 + .40 * big;
  }
  run(n, n2) { // n, n2: white noise
    const t = this.t; this.t += this.dt; if (t < 0) return 0; const u = t / this.T0, big = this.big;
    this.p += ((u < 9 ? (1 - u) * Math.exp(-.95 * u) : 0) - this.p) * this.rise; // Friedlander wave
    let m = 0; const gl = 1 + .32 * Math.exp(-t / .016); this.rg += (n2 - this.rg) * .016; const rough = this.rg * 9; for (let i = 0; i < 5; i++) { this.ph[i] += TAU * this.f[i] * gl * this.dt; m += this.g[i] * Math.sin(this.ph[i]) * Math.exp(-t / this.tau[i]) * (i < 2 || !this.V.soft ? 1 : .25 + rough); } // above the bass the pipe must not ring a clear note: that is what a dropped spanner sounds like
    this.fl += (n2 - this.fl) * .02; m *= 1 + 3.2 * this.fl; // the ringing gas flutters, or it would be a drum
    const fc = 520 + this.fc0 * Math.exp(-t / (.006 + .012 * big)), g = 1 - Math.exp(-TAU * fc * this.dt); this.l1 += (n - this.l1) * g; this.l2 += (this.l1 - this.l2) * g;
    const ns = this.l2 * (Math.exp(-t / this.nt) * 3.4 + Math.exp(-t / (.020 + .030 * big)) * (1.1 + 2.5 * big) + .16 * big * Math.exp(-t / .16));
    return this.a * ((this.p * 1.0 + m * 1.35) * this.V.boom + ns * 1.7 * this.V.crack);
  }
}

class Puff { // the small ones after you lift: not an explosion but a gulp of burning gas pushed out of the pipe. Soft start, all breath, no ringing note
  constructor(sr, a, delay, R, V) {
    this.V = V; this.sr = sr; this.a = a; this.t = -delay; this.dt = 1 / sr; this.side = R(); this.up = .0022 + .0050 * R(); this.dn = (.020 + .040 * R()) * (.7 + .8 * a); this.life = .05 + this.dn * 7;
    this.f0 = 1500 + 2100 * R(); this.f1 = 330 + 260 * R(); this.l1 = this.l2 = this.h = this.fl = this.fl2 = 0; this.th = (.008 + .007 * R());
  }
  run(n, n2) {
    const t = this.t; this.t += this.dt; if (t < 0) return 0; const e = (t < this.up ? .5 - .5 * Math.cos(Math.PI * t / this.up) : Math.exp(-(t - this.up) / this.dn));
    this.fl += (n2 - this.fl) * .012; this.fl2 += (this.fl - this.fl2) * .012; const flap = clamp(1 + 11 * this.fl2, .15, 2); // the jet flutters: pf-f-ft
    const g = 1 - Math.exp(-TAU * (this.f1 + this.f0 * Math.exp(-t / (this.dn * .8))) * this.dt); this.l1 += (n - this.l1) * g; this.l2 += (this.l1 - this.l2) * g; this.h += (this.l2 - this.h) * .017;
    const air = (this.l2 - this.h) * e * flap * 4.6, hiss = (n - this.l1) * e * e * .20, u = t / this.th, thump = u < 4 ? Math.sin(Math.PI * Math.min(u, 2)) * Math.exp(-u * 1.1) * .75 : 0;
    return this.a * (air + hiss + thump * this.V.boom);
  }
}

export class V12 {
  constructor(sr, seed = 1) {
    this.sr = sr; this.s = seed * 7919 + 1; this.R = () => this.rnd(); this.E = ENGINES.v12; this.V = { ...this.E.voice };
    this.rpm = this.rpm1 = this.rpmT = 900; this.load = this.load1 = this.loadT = 0; this.cut = this.cutT = 0; this.roar = this.roarT = 0; this.gain = this.gainT = 1;
    this.phase = 0; this.cyl = 0; this.rev = 0;
    this.va = Array.from({ length: 12 }, () => this.rnd() * 2 - 1);
    this.p = [0, 0, 0, 0]; this.env = [0, 0]; this.N = 2048; this.dl = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 0; this.fb = [0, 0];
    this.fL = FORMANTS.map(([f, q]) => new BiQuad().bp(f, q, sr)); this.fR = FORMANTS.map(([f, q]) => new BiQuad().bp(f * 1.035, q, sr));
    this.hL = new BiQuad().hp(135, sr); this.hR = new BiQuad().hp(135, sr); this.sL = new Sat(); this.sR = new Sat(); this.sB = new Sat(); this.sX = new Sat(); this.sY = new Sat();
    this.nz = new BiQuad().bp(1500, .5, sr); this.nz2 = new BiQuad().bp(420, .6, sr); this.rb = new BiQuad().bp(78, .75, sr); this.rb2 = new BiQuad().lp(190, sr);
    this.oj = this.E.orders.map(() => 0); this.op = this.E.orders.map(() => 0); this.om = this.E.orders.map(() => 0); this.od = this.E.orders.map(() => 0); this.ow = this.E.orders.map(() => 0); this.x0 = this.x1 = 0; this.bd = [new BiQuad().bp(240, .55, sr), new BiQuad().bp(255, .55, sr)]; this.bangs = []; this.gn = 0; this.gg = 1; this.wob = 0; this.be = 0;
  }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x7fffffff; }
  set(o) { if (ENGINES[o.engine]) { this.E = ENGINES[o.engine]; this.V = { ...this.E.voice }; this.cyl = 0; } if (o.voice) Object.assign(this.V, o.voice); if (o.rpm !== undefined) this.rpmT = o.rpm; if (o.load !== undefined) this.loadT = o.load; if (o.cut !== undefined) this.cutT = o.cut; if (o.roar !== undefined) this.roarT = o.roar; if (o.gain !== undefined) this.gainT = o.gain; if (o.bang && this.bangs.length < 14) this.bangs.push(new (this.V.soft && o.bang < .66 ? Puff : Blast)(this.sr, o.bang, o.delay || 0, this.R, this.V)); }
  render(L, R, SL, SR) { // SL, SR: the explosions once more on their own, for the echo
    const E = this.E, O = E.orders, sr = this.sr, n = L.length, ks = 1 - Math.exp(-1 / (sr * .009)), kl = 1 - Math.exp(-1 / (sr * .016)), N = this.N, g = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 7; i++) g[i] = G_IDLE[i] + (E.gain[i] - G_IDLE[i]) * Math.max(this.load, .72 * this.V.soft * clamp((this.rpm - 1700) / 2300, 0, 1));
    // bass: whichever engine orders fall between 40 and 130 Hz right now carry the weight, so it never thins out as the revs climb
    const hz = this.rpm / 60; for (let j = 0; j < O.length; j++) { const f = O[j][0] * hz, o = Math.log2(Math.max(f, 1) / 70); const last = this.om[j]; this.oj[j] += (this.rnd() * 2 - 1 - this.oj[j]) * .20; this.op[j] += (this.rnd() * 2 - 1 - this.op[j]) * .12; this.ow[j] = O[j][1] * Math.exp(-o * o * 1.15); const m = this.ow[j] * (.70 + 2.5 * this.oj[j]); this.om[j] = m; this.od[j] = (m - last) / n; } // no two combustions are alike: the deep notes churn instead of humming like an organ
    for (let i = 0; i < n; i++) {
      this.rpm1 += (this.rpmT - this.rpm1) * ks; this.rpm += (this.rpm1 - this.rpm) * ks; this.load1 += (this.loadT - this.load1) * kl; this.load += (this.load1 - this.load) * kl; this.cut += (this.cutT - this.cut) * kl; this.roar += (this.roarT - this.roar) * kl; this.gain += (this.gainT - this.gain) * kl; // two poles: 60 updates a second must not be heard as steps
      const ld = this.load, rp = this.rpm, ov = this.V.soft * (1 - ld) * clamp((rp - 1700) / 2300, 0, 1), lx = Math.max(ld, .60 * ov), // off the throttle at high revs the engine still howls, it is only pulled along
         hi = Math.min(1, rp / 8500), white = this.rnd() * 2 - 1; this.wob += (white - this.wob) * .0006;
      const inc = rp / 60 * E.fires / sr * (1 + this.wob * (.5 - .35 * hi)); this.phase += inc; this.rev += rp / 60 / sr; if (this.rev >= 2) this.rev -= 2;
      let x0 = 0, x1 = 0;
      if (this.phase >= 1) { // a cylinder fires
        this.phase -= 1; const c = this.cyl; this.cyl = (c + 1) % E.cyl;
        if (ov > 0 && this.gn-- <= 0) { this.gn = 1 + Math.floor(this.rnd() * 5); this.gg = this.rnd() < .45 ? 1 + .7 * this.rnd() : .45 + .4 * this.rnd(); } // off the throttle whole groups of cylinders light late or not at all: the gurgle
        const rough = .10 + .30 * ld * (1 - .45 * hi), a = (.42 + .58 * ld) * (1 + ov * (this.gg - 1)) * (1 + this.va[c] * rough + (this.rnd() - .5) * (.16 + .30 * ld)) * (1 - .78 * this.cut) * E.pulse * (c & 1 ? E.bank : 1);
        const fr = Math.min(1, this.phase / inc); if (c & 1) { x1 = a * fr; this.x1 = a * (1 - fr); } else { x0 = a * fr; this.x0 = a * (1 - fr); } // between two samples, or the pitch would buzz
      } else { x0 = this.x0; x1 = this.x1; this.x0 = this.x1 = 0; }
      const tau = (.00095 - .00062 * lx) * (1.15 - .45 * hi), k = Math.exp(-1 / (tau * sr)), k1 = 1 - k, P = this.p, scale = 46 * Math.pow(tau / .0005, .55);
      P[0] = P[0] * k + x0 * k1; P[1] = P[1] * k + P[0] * k1; P[2] = P[2] * k + x1 * k1; P[3] = P[3] * k + P[2] * k1;
      let b0 = P[1] * scale, b1 = P[3] * scale; this.env[0] += (b0 - this.env[0]) * .06; this.env[1] += (b1 - this.env[1]) * .06;
      const turb = this.nz.run(white) * (.10 + 1.1 * ld * ld) * (.25 + .75 * hi); b0 += turb * this.env[0]; b1 += turb * this.env[1];
      // pipes: each bank is a delay line with an inverted, softened reflection; the X-pipe leaks into the other bank
      const w = this.w, d0 = E.pipe[0] * sr, d1 = E.pipe[1] * sr, rd = (b, d) => { const q = w - d + N, j = Math.floor(q), f = q - j, dl = this.dl[b]; return dl[j % N] * (1 - f) + dl[(j + 1) % N] * f; };
      const r0 = rd(0, d0), r1 = rd(1, d1); this.fb[0] += (r0 - this.fb[0]) * .35; this.fb[1] += (r1 - this.fb[1]) * .35;
      const xl = rd(1, .0009 * sr) * .30, xr = rd(0, .0009 * sr) * .30, o0 = b0 - this.fb[0] * .46 + xl, o1 = b1 - this.fb[1] * .46 + xr; this.dl[0][w] = o0; this.dl[1][w] = o1; this.w = (w + 1) % N;
      const l = o0 * .62 + o1 * .46, r = o1 * .62 + o0 * .46; let fl = l * .30, frr = r * .30; for (let j = 0; j < 7; j++) { fl += this.fL[j].run(l) * g[j]; frr += this.fR[j].run(r) * g[j]; }
      const dr = .75 + 1.35 * lx; let yl = this.hL.run(this.sL.run(fl * dr + .2 * ld)), yr = this.hR.run(this.sR.run(frr * dr + .2 * ld)); 
      const lv = (.13 + .21 * hi + (.31 - .11 * hi) * ld + .30 * ov) * this.V.engine; yl *= lv; yr *= lv;
      // the part you feel: crank and half orders, and the low blow of the exhaust gas
      let b = 0; const an = TAU * this.rev; for (let j = 0; j < O.length; j++) if (this.ow[j] > .01) b += (this.om[j] - this.od[j] * (n - i)) * Math.sin(an * O[j][0] + O[j][2] + this.op[j] * 2.2);
      const n2 = this.rnd() * 2 - 1, blow = this.rb.run(n2) * (.5 + .5 * Math.sin(an)) * 3.6 + this.rb2.run(white) * 1.1; b = this.sB.run((b * (.09 + 1.02 * ld + .42 * ov) + blow * (.05 + .90 * ld + .45 * ov)) * (1 - .6 * this.cut) * 1.15) * .40 * this.V.bass * Math.min(1, .55 + rp / 4000);
      const bo = (this.env[0] + this.env[1]) * (.10 + .9 * ld) * this.V.engine * 1.7; let ol = yl + b + this.bd[0].run(white) * bo, or = yr + b + this.bd[1].run(n2) * bo; if (this.roar > .002) { const q = this.nz2.run(n2) * this.roar * .62 + this.rb.run(white) * this.roar * .5; ol += q; or += q * .92; }
      // explosions, on top of an engine that steps back for them
      let e0 = 0, e1 = 0; for (let j = this.bangs.length - 1; j >= 0; j--) { const B = this.bangs[j], y = B.run(this.rnd() * 2 - 1, white); e0 += y * (1.08 - .26 * B.side); e1 += y * (.82 + .26 * B.side); if (B.t > B.life) this.bangs.splice(j, 1); }
      const ae = Math.abs(e0 + e1) * .5; this.be += (ae - this.be) * (ae > this.be ? .02 : 1 / (sr * .07)); const dk = 1 / (1 + 1.5 * this.be);
      const x0b = this.sX.run(e0 * 1.5) * .80 * this.gain, x1b = this.sY.run(e1 * 1.5) * .80 * this.gain; L[i] = ol * dk * this.gain + x0b; R[i] = or * dk * this.gain + x1b; if (SL) { SL[i] = x0b; SR[i] = x1b; }
    }
  }
}

export class Space { // feedback delay network with a slap echo. tun: 0 open road, 1 inside a tunnel. city: walls near an open road
  constructor(sr) {
    this.sr = sr; this.D = [.0231, .0297, .0361, .0419, .0473, .0569, .0677, .0793].map(d => Math.round(d * sr)); this.b = this.D.map(d => new Float32Array(d)); this.i = this.D.map(() => 0); this.lp = this.D.map(() => 0); this.hp = this.D.map(() => 0);
    this.sl = [new Float32Array(Math.round(.187 * sr)), new Float32Array(Math.round(.241 * sr))]; this.si = [0, 0]; this.slp = [0, 0]; this.ap = [.0047, .0113].map(d => new Float32Array(Math.round(d * sr))); this.ai = [0, 0]; this.tun = this.tunT = 0; this.city = this.cityT = 0; this.v = new Float32Array(8); this.dk = 0;
  }
  set(o) { if (o.tun !== undefined) this.tunT = o.tun; if (o.city !== undefined) this.cityT = o.city; }
  add(L, R, SL, SR) { // adds the echo to L and R. SL, SR: explosions, which light up a place far more than the engine does
    const sr = this.sr, n = L.length; this.tun += (this.tunT - this.tun) * Math.min(1, n / sr / .12); this.city += (this.cityT - this.city) * Math.min(1, n / sr / .4); const T = this.tun, c = this.city, rt = 1.7 + 2.7 * T, g = this.D.map(d => Math.pow(10, -3 * d / sr / rt)), dmp = 1 - Math.exp(-TAU * (2300 + 2100 * T) / sr), wet = .04 + .07 * c + .60 * T, wB = .34 + .22 * c + .95 * T, sf = .34 + .26 * T, sw = .03 + .07 * c + .37 * T, sB = .24 + .14 * c + .42 * T, v = this.v, at = 1 - Math.exp(-1 / (.0008 * sr)), rl = Math.exp(-1 / (.055 * sr));
    for (let i = 0; i < n; i++) {
      const bl = SL ? SL[i] : 0, br = SR ? SR[i] : 0; let x = (L[i] + R[i]) * .5 * wet + (bl + br) * .5 * wB; for (let a = 0; a < 2; a++) { const B = this.ap[a], q = B[this.ai[a]], y = q - .6 * x; B[this.ai[a]] = x + .6 * y; this.ai[a] = (this.ai[a] + 1) % B.length; x = y; }
      let s = 0; for (let j = 0; j < 8; j++) { const q = this.b[j][this.i[j]]; this.lp[j] += (q - this.lp[j]) * dmp; this.hp[j] += (this.lp[j] - this.hp[j]) * .016; v[j] = (this.lp[j] - this.hp[j] * (.55 * T + .25)) * g[j]; s += v[j]; } s *= .25;
      for (let j = 0; j < 8; j++) { this.b[j][this.i[j]] = v[j] - s + x * (j & 1 ? -.5 : .5); this.i[j] = (this.i[j] + 1) % this.D[j]; }
      const wl = v[0] + v[2] + v[4] + v[6], wr = v[1] + v[3] + v[5] + v[7], S = this.sl, e0 = S[0][this.si[0]], e1 = S[1][this.si[1]]; this.slp[0] += (e0 - this.slp[0]) * .36; this.slp[1] += (e1 - this.slp[1]) * .36;
      S[0][this.si[0]] = L[i] * sw + bl * sB + this.slp[1] * sf; S[1][this.si[1]] = R[i] * sw + br * sB + this.slp[0] * sf; this.si[0] = (this.si[0] + 1) % S[0].length; this.si[1] = (this.si[1] + 1) % S[1].length;
      const hit = Math.abs(bl) + Math.abs(br); this.dk = hit > this.dk ? this.dk + (hit - this.dk) * at : this.dk * rl; const q = 1 / (1 + 2.6 * this.dk); // the echo steps back while a bang hits and swells up behind it, so the next one still punches
      L[i] += (wl + this.slp[0]) * q; R[i] += (wr + this.slp[1]) * q;
    }
  }
}

export class Master { // gentle glue that ignores the bass, then a limiter that sees peaks coming
  constructor(sr) {
    this.sr = sr; const N = this.n = Math.round(.0035 * sr); this.d = [new Float32Array(N), new Float32Array(N)]; this.g = new Float32Array(N).fill(1); this.i = 0; this.sum = N; this.gr = 1; this.c = 0; this.drive = 1.55;
    this.qv = new Float64Array(N + 2); this.qk = new Float64Array(N + 2); this.qh = this.qt = this.k = 0; const two = f => [f(), f()]; this.h = two(() => new BiQuad().hp(150, sr)); this.dc = two(() => new BiQuad().hp(22, sr)); this.sh = two(() => new BiQuad().shelf(95, 0, sr));
  }
  set(o) { if (o.drive !== undefined) this.drive = o.drive; if (o.bass !== undefined) this.sh.forEach(s => s.shelf(95, o.bass, this.sr)); }
  run(L, R) {
    const sr = this.sr, at = 1 - Math.exp(-1 / (sr * .012)), re = 1 - Math.exp(-1 / (sr * .20)), rl = 1 - Math.exp(-1 / (sr * .10)), N = this.n, M = N + 2, V = this.qv, K = this.qk;
    for (let i = 0; i < L.length; i++) {
      let l = this.sh[0].run(this.dc[0].run(L[i])) * this.drive, r = this.sh[1].run(this.dc[1].run(R[i])) * this.drive; const s = Math.max(Math.abs(this.h[0].run(l)), Math.abs(this.h[1].run(r))); this.c += (s - this.c) * (s > this.c ? at : re); const cg = this.c > .20 ? Math.pow(this.c / .20, -.40) : 1; l *= cg; r *= cg;
      const pk = Math.max(Math.abs(l), Math.abs(r)), want = pk > .94 ? .94 / pk : 1; // the smallest gain needed by anything still inside the delay
      while (this.qt > this.qh && V[(this.qt - 1) % M] >= want) this.qt--; V[this.qt % M] = want; K[this.qt % M] = ++this.k; this.qt++; while (K[this.qh % M] <= this.k - N) this.qh++; const m = V[this.qh % M]; this.gr = m < this.gr ? m : this.gr + (m - this.gr) * rl;
      const j = this.i; this.sum += this.gr - this.g[j]; this.g[j] = this.gr; const a = this.sum / N; L[i] = clamp(this.d[0][j] * a, -.985, .985); R[i] = clamp(this.d[1][j] * a, -.985, .985); this.d[0][j] = l; this.d[1][j] = r; this.i = (j + 1) % N;
    }
  }
}

if (typeof registerProcessor !== 'undefined') {
  registerProcessor('v12', class extends AudioWorkletProcessor {
    constructor(o) { super(); this.v = new V12(sampleRate, o.processorOptions?.seed || 1); this.port.onmessage = e => this.v.set(e.data); }
    process(_, out) { const o = out[0], b = out[1]; this.v.render(o[0], o[1] || o[0], b?.[0], b?.[1] || b?.[0]); return true; }
  });
  registerProcessor('desk', class extends AudioWorkletProcessor { // input 0: the world, gets the echo. input 1: music and signals, stays dry. input 2: explosions, for the echo only
    constructor() { super(); this.s = new Space(sampleRate); this.m = new Master(sampleRate); this.port.onmessage = e => { this.s.set(e.data); this.m.set(e.data); }; }
    process(inp, out) { const [l, r] = out[0], w = inp[0], d = inp[1], b = inp[2]; if (w?.[0]) { l.set(w[0]); r.set(w[1] || w[0]); } this.s.add(l, r, b?.[0], b?.[1] || b?.[0]); if (d?.[0]) for (let i = 0; i < l.length; i++) { l[i] += d[0][i]; r[i] += (d[1] || d[0])[i]; } this.m.run(l, r); return true; }
  });
}
