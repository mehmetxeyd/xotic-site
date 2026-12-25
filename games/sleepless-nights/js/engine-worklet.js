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
// fires: cylinders per crank turn
// orders: engine order, weight, phase
// voice: bass is the engine orders you feel, boom the deep part of an explosion, crack its sharp edge
const ENGINES = {
  v12: { voice: { bass: 1.15, boom: 1.4, crack: 1.6, engine: .95 }, cyl: 12, fires: 6, gain: G_LOAD, pipe: [.00345, .00362], orders: [[.5, .85, .9], [1, 1.25, 0], [1.5, .55, 2.1], [2, .30, .7], [3, .80, 1.3], [4.5, .30, 0], [6, .70, .4]] },
  v8: { voice: { boom: 1, engine: 1 }, notes: true },
  sv: { voice: { boom: .85, engine: 1.60 }, notes: true, howl: true },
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
    let m = 0; const gl = 1 + .32 * Math.exp(-t / .016); this.rg += (n2 - this.rg) * .016; const rough = this.rg * 9; for (let i = 0; i < 5; i++) { this.ph[i] += TAU * this.f[i] * gl * this.dt; m += this.g[i] * Math.sin(this.ph[i]) * Math.exp(-t / this.tau[i]) * (i < 2 ? 1 : .25 + rough); } // above the bass the pipe must not ring a clear note: that is what a dropped spanner sounds like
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

// The V8 is built the other way round: not from explosions but from its notes. A flat-plane V8 is nearly pure tone, so 48 half orders of the crank
// (0.5, 1, 1.5 ... 24) are summed, each as loud as measured on a real one, flat out (on) and off the throttle (off), then coloured by the car's body.
// Levels in dB; body: 26 points evenly spread over the octaves from 40 to 3600 Hz (the lowest six lifted by 3 to 5 dB: a camera microphone loses them).
const NOTES = {
  on: [-23.5, -29.0, -34.7, -18.4, -33.1, -31.9, -39.9, -19.5, -34.6, -37.1, -42.0, -35.4, -43.1, -43.6, -44.1, -29.9, -42.7, -47.7, -49.2, -40.4, -49.5, -51.7, -52.5, -39.8, -52.8, -57.2, -56.3, -50.9, -57.2, -58.5, -55.8, -48.2, -59.0, -60.4, -61.4, -56.2, -62.8, -62.5, -61.1, -55.5, -62.7, -66.3, -66.1, -65.8, -69.2, -68.8, -65.0, -63.5],
  off: [-23.9, -31.6, -36.9, -17.9, -35.6, -42.4, -38.2, -27.0, -38.2, -47.3, -49.9, -44.2, -50.0, -49.1, -51.7, -36.7, -52.9, -56.4, -56.1, -53.2, -62.2, -57.0, -54.1, -51.6, -61.7, -65.3, -68.1, -61.1, -64.9, -63.7, -63.8, -62.0, -67.6, -69.6, -72.2, -67.6, -72.7, -70.9, -69.9, -64.5, -72.6, -72.4, -77.3, -72.8, -75.1, -77.3, -78.3, -74.5],
  body: [-6, -7.5, -9.4, -11.5, -12, -11.3, -9.1, -6.5, -5.1, 0.5, 3.1, -1, -1.9, -0.4, 1.3, 1.1, 1.5, 6.9, 5.6, 6, 9.2, 10, 16.4, 13.6, 16, 18.4],
  // the four firing notes (orders 2, 4, 8, 12) at 3000, 4000 ... 8000, 8600 rpm: what the lines above miss
  fixOn: [[3, 3, 3, -1, 0.7, -0, 0.5], [0.7, 0.7, 0.7, 3.3, -1.7, 0.8, -3.1], [4.4, 4.4, 4.4, 3, 3.9, -6.4, -2.1], [3.1, 3.1, 3.1, 1.5, 4, -2.7, 0.9]],
  fixOff: [[4.5, 5.8, -0.1, -0.1, -0.1, -0.1, -0.1], [8.6, 4.4, -0.8, -0.8, -0.8, -0.8, -0.8], [-3.8, -2.5, 0.3, 0.3, 0.3, 0.3, 0.3], [4.5, -0.3, 2, 2, 2, 2, 2]],
  phase: [0.68, 1.49, 2.12, 1.74, 1.17, 2.79, 3.06, 1.03, 4.78, 0.63, 3.06, 3.21, 2.7, 3.74, 6.19, 1.48, 5.21, 1.58, 5.04, 0.24, 6.16, 6.03, 2.36, 2.38, 1.34, 5.3, 5.66, 4.39, 2.71, 5.23, 0.52, 0.98, 3.88, 0.67, 3.91, 2.19, 0.99, 3.66, 4.53, 1.08, 5.47, 4.54, 3.33, 5.17, 1.15, 4.06, 4.58, 1.45], // chosen so that the peaks stay low: loud without being squashed
};
// Standing still, the V12 (the V8 has its own idle in its notes): a big engine turning over slowly under the seat. Only its deepest notes, all in step with the crank, breathing a little, and soft exhaust air. Nothing sharp in it
class Rumble {
  constructor(sr) { this.sr = sr; this.s = 77; this.ph = 0; this.a = this.b = this.c = 0; this.n = [0, 0, 0, 0]; this.k = 1 - Math.exp(-TAU * 210 / sr); this.w = [.5, 1, 1.5, 2, 3, 4, 6, 8].map(() => [0, 0]); this.f = [[0, 0, 0], [0, 0, 0]]; }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x3fffffff - 1; } // its own dice, so the driving sound stays exactly as it was
  // q: how much the engine idles, 1 standing still, 0 on the road. Turns L and R into idle by that share
  mix(L, R, SL, SR, rpm, q0, q1) {
    if (q0 <= 0 && q1 <= 0) return; const sr = this.sr, n = L.length, O = [[1.5, .20, 0], [3, .72, .5], [4.5, .16, 1.9], [6, 1, 1.2], [9, .16, .4], [12, .34, 2.2]], W = this.w, st = rpm / 60 / sr, A = .100;
    const sl = 1 - Math.exp(-n / sr / .16); for (const w of W) { w[0] += (this.rnd() - w[0]) * sl; } const fc = 1 - Math.exp(-TAU * (260 + 5200 * (1 - q1) ** 2) / sr);
    for (let i = 0; i < n; i++) {
      const q = q0 + (q1 - q0) * (i + 1) / n; this.ph += st; if (this.ph >= 2) this.ph -= 2; const an = TAU * this.ph; let x = 0;
      for (let j = 0; j < O.length; j++) { const w = W[j]; w[1] += (w[0] - w[1]) * .0004; x += O[j][1] * (1 + 1.5 * w[1]) * Math.sin(an * O[j][0] + O[j][2] + w[1] * .8); }
      x *= 1 + .10 * Math.sin(an * .5) + .06 * Math.sin(an + 1); const beat = .62 + .38 * Math.cos(an * 3); // the lope of a big cam, and the pulse of the exhaust
      const N = this.n, r0 = this.rnd(), r1 = this.rnd(); N[0] += (r0 - N[0]) * this.k; N[1] += (N[0] - N[1]) * this.k; N[2] += (r1 - N[2]) * this.k; N[3] += (N[2] - N[3]) * this.k; const X = Math.tanh(x * 1.1) * A;
      const F = this.f, lp = (b, y) => { b[0] += (y - b[0]) * fc; b[1] += (b[0] - b[1]) * fc; b[2] += (b[1] - b[2]) * fc; return b[2]; }, dry = 1 - q, y0 = lp(F[0], L[i]) * .10 + X + N[1] * beat * .50, y1 = lp(F[1], R[i]) * .10 + X * .97 + N[3] * beat * .50; // what is left of the driving sound is far off and muffled
      L[i] = L[i] * dry + y0 * q; R[i] = R[i] * dry + y1 * q; if (SL) { SL[i] *= 1 - .5 * q; SR[i] *= 1 - .5 * q; }
    }
  }
}
// On the limiter: the full load of the engine with the flames tearing at the pipes. One broad, steady roar that trembles, laid over the notes
class Roar {
  constructor(sr) { this.sr = sr; this.s = 991; this.t = 0; this.v = 0; this.b = [0, 1].map(() => [new BiQuad().bp(88, .8, sr), new BiQuad().bp(300, .7, sr), new BiQuad().bp(850, .8, sr), new BiQuad().lp(2600, sr)]); this.sat = [new Sat(), new Sat()]; this.w = 0; this.x = 0; this.lo = [0, 1].map(() => new BiQuad().bp(58, .9, sr)); this.p = 0; this.h = this.y = 0; }
  chest(L, R, rpm, to, g) { // off the line: a short swell from deep in the block, half a turn of the crank at a time. Felt more than heard
    if (to === 0 && this.h < .001) { this.h = 0; return; } const sr = this.sr, k = 1 - Math.exp(-1 / (sr * (to > this.h ? .022 : .09)));
    for (let i = 0; i < L.length; i++) { this.h += (to - this.h) * k; this.y += clamp(rpm, 3000, 7400) / 120 / sr; if (this.y >= 1) this.y -= 1; const a = TAU * this.y, s = (Math.sin(a) + .55 * Math.sin(2 * a + .7) + .25 * Math.sin(3 * a + 2)) * this.h * g; L[i] += s; R[i] += s; }
  }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x3fffffff - 1; }
  mix(L, R, rpm, to, v8, g) {
    if (to < .002 && this.v < .002) { this.v = 0; return; } const sr = this.sr, n = L.length, k = 1 - Math.exp(-1 / (sr * .045)), ks = 1 - Math.exp(-TAU * 7 / sr), f = rpm / 60 * (v8 ? 2 : 3);
    for (let i = 0; i < n; i++) {
      this.v += (to - this.v) * k; this.t += 1 / sr; if (this.t > 64) this.t -= 64; const v = this.v; this.w += (this.rnd() - this.w) * ks; this.x += f / sr; if (this.x >= 1) this.x -= 1;
      const s = Math.sin(TAU * this.x), am = .66 + .34 * s, tr = 1 + v * (.10 * Math.sin(TAU * 11.3 * this.t) + .07 * Math.sin(TAU * 17.9 * this.t + 1) + 9 * this.w); // it trembles, it does not stutter
      let gn = 1 - .16 * v, gr = 1; if (!v8) { this.p += (13.4 + 160 * this.w) / sr; if (this.p >= 1) this.p -= 1; const b = .5 + .5 * Math.sin(TAU * this.p); gn = 1 - v * (.18 + .30 * b); gr = .92 + .84 * b; } // the V12 is all roar already on the road: here its notes duck and the flames take over, back and forth, a rolling growl
      for (let c = 0; c < 2; c++) { const B = this.b[c], z = this.rnd() * am, y = B[3].run(this.sat[c].run(B[0].run(z) * 17 + B[1].run(z) * 4.6 + B[2].run(z) * 1.6)) * g + (v8 ? 0 : this.lo[c].run(z) * 3.2 * g), O = c ? R : L; O[i] = O[i] * gn * tr + y * gr * v * tr; }
    }
  }
}
class Bark { // a V8 shift or lift: rough breath chopped by the firing, with one deep push under it. No crack, no ring
  constructor(sr, a, delay, R) {
    this.a = a; this.t = -delay; this.dt = 1 / sr; this.side = R(); this.hold = .018 + .040 * a * (.7 + .6 * R()); this.dn = .020 + .022 * a; this.life = Math.max(this.hold + this.dn * 7, .16); this.fc = 900 + 3300 * a * (.8 + .4 * R());
    this.l1 = this.l2 = this.h = 0; this.th = .27 * Math.min(1.2, a) ** 2; this.f = 44 + 10 * R(); this.p = 0;
  }
  run(n, am) {
    const t = this.t; this.t += this.dt; if (t < 0) return 0; const e = t < .007 ? t / .007 : t < this.hold ? 1 : Math.exp(-(t - this.hold) / this.dn), g = 1 - Math.exp(-TAU * this.fc * (.45 + .55 * e) * this.dt);
    this.l1 += (n - this.l1) * g; this.l2 += (this.l1 - this.l2) * g; this.h += (this.l2 - this.h) * .022; this.p += TAU * this.f * (1 - 1.6 * t) * this.dt; const u = t / .13;
    return this.a * (this.l2 - this.h) * e * am * .34 + (u < 1 ? this.th * Math.sin(this.p) * Math.sin(Math.PI * Math.sqrt(u)) : 0);
  }
}
class Woomp { // a gear change of the howling V12: the notes fall away for a moment and the pipes fill the gap with one deep breath
  constructor(sr, a, delay, R) {
    this.a = a; this.t = -delay; this.dt = 1 / sr; this.side = R(); const k = .88 + .24 * R(); this.f = [41 * k, 66 * k, 104 * k]; this.p = [0, 1.1, 2.3]; this.up = .016; this.hold = .035 + .040 * a; this.dn = .030 + .026 * a; this.life = this.hold + 1; this.l1 = this.l2 = this.h = this.w = 0;
  }
  run(n, am) {
    const t = this.t; this.t += this.dt; if (t < 0) return 0; const e = t < this.up ? t / this.up : t < this.hold ? 1 : .74 * Math.exp(-(t - this.hold) / this.dn) + .26 * Math.exp(-(t - this.hold) / .19), T = TAU * this.dt; this.w += (n - this.w) * .006; const wb = 1 + 7 * this.w; let m = 0;
    for (let i = 0; i < 3; i++) { this.p[i] += T * this.f[i] * (1 + .25 * Math.exp(-t / .03)); m += Math.sin(this.p[i]) * [.62, .50, .30][i]; }
    this.l1 += (n - this.l1) * T * 420; this.l2 += (this.l1 - this.l2) * T * 420; this.h += (this.l2 - this.h) * T * 150; return this.a * e * (m * wb * .36 + (this.l2 - this.h) * (.55 + .45 * am) * 2.1);
  }
}
const HOWL = { // a big V12 with straight pipes: one pure note, six to the turn, stands far above the rest and is loudest around 800 Hz. maj: which half orders have their own curve over the revs in grid
  on: [-37.5, -33.4, -33.1, -34.1, -36.6, -33.3, -49, -52.9, -47.8, -50.4, -45.3, -26, -42.9, -41.9, -41, -50.1, -47.7, -41.9, -50.6, -50.6, -41.6, -49.2, -48.2, -32.6, -48.4, -47.3, -48, -47.4, -47.2, -45.1, -51.3, -50.2, -46.3, -50, -50.7, -43.6, -48.2, -48.1, -47.9, -47.6, -44.6, -40.1, -42.3, -46.9, -47, -46.9, -47.2, -45.6],
  off: [-35.6, -37.9, -41.4, -37.5, -38.5, -27.3, -42, -40.3, -42.3, -44.8, -44.4, -29.6, -45.6, -44.7, -47.3, -47.8, -47.2, -40.6, -49.9, -47.6, -48.7, -50.4, -50.1, -38, -49.7, -49.9, -50.5, -52.4, -51.4, -49.6, -52.2, -52.2, -52.1, -53.5, -52.3, -50.7, -51.8, -53.2, -51.7, -54, -53, -52.5, -52.3, -52.9, -50.7, -51.1, -52.5, -52.3],
  body: [-11.8, -8.7, -5.6, -2.6, 0.3, 2.8, 4.5, 4.2, 3.4, 1.5, -0.5, -1.2, -0.1, 1, 1.7, 2.7, 3.9, 3.6, 2.7, 2.2, 1.2, 0.2, 0.6, -0.8, -2.1, -3.1],
  maj: [1, 2, 5, 11, 13, 23],
  grid: [3000, 4000, 5000, 6200, 6800, 7200, 7600, 8000, 8400, 8700],
  fixOn: [[-0, -0, -0, -0.1, -0.3, 0.9, 2.3, 0.8, -2.4, -1.5], [0.1, 0.2, 0.5, 1.1, 2.7, 1.2, -3, -3.1, 0.2, 0.3], [0, 0, 0.1, 0.2, 0.4, -0.5, -1.1, -2, 0.5, 0.4], [-0.1, -0.2, -0.4, -1, -2.5, -3.7, 2.3, 4, 1.2, 0.6], [0, 0.1, 0.1, 0.3, 0.6, 0.7, -1.3, -1.5, 0.2, 0.1], [0.1, 0.1, 0.3, 0.6, 1.4, 2.7, 2.2, -4.1, -1.8, -1.1]],
  fixOff: [[0.2, 0.3, -0.5, -1, -0.1, 0.6, 0.6, 0.3, 0.1, 0.1], [0.8, 1.6, 0.3, -1, -0.9, -0.6, -0.3, -0.1, -0.1, -0], [3.8, 3.7, -0.5, -2.3, -1.3, -0.7, -0.2, -0.1, -0, -0], [1.6, 2.2, 0.6, -0.6, -1.1, -1, -0.6, -0.3, -0.1, -0.1], [0.3, 1.2, 1.5, 1.3, -0.4, -1.4, -1, -0.4, -0.2, -0.1], [1.7, 1.5, 0.2, -1.3, -1.1, -0.5, -0.1, -0, -0, -0]],
  phase: [4.16, 2.3, 3.67, 2.47, 5.74, 2.61, 5.7, 5.42, 2.81, 4.97, 3.49, 2.79, 5.97, 0.78, 3.56, 2.52, 4.56, 4.86, 4.98, 4.52, 6.1, 0.18, 2.72, 0.41, 0.77, 4.78, 5.53, 4.54, 3, 4.38, 2.05, 4.24, 4.01, 4.23, 0.77, 1.2, 4.46, 0.71, 3.37, 3.22, 6.21, 1.57, 4.1, 2.4, 1.1, 1.74, 5.49, 3.53],
};
class Scream {
  constructor(sr, R, N = NOTES, fo = 4) {
    this.N = N; this.fo = fo; this.air = this.low = 1; // N: table of notes, fo: firings per crank turn, air and low: how much breath, sharp and dull
    const A = () => new Float64Array(48); this.sr = sr; this.R = R; this.rpm = this.rpm1 = 900; this.load = this.load1 = 0; this.cut = 0; this.gain = 1; this.roar = 0; this.ph = 0; this.be = 0; this.ring = 0; this.dc = 0;
    this.w = [A(), A(), A(), A()]; this.c = [A(), A(), A(), A()]; this.to = [A(), A(), A(), A()]; this.f1 = A().map((_, k) => Math.min(1, k / 20) * 1.1 * Math.sin(k * 3.7 + 1)); // how far the right ear is off
    this.wob = A().map((_, k) => k === 3 ? .11 : k === 7 ? .20 : (k + 1) % 4 ? .42 : .28); if (fo === 6) this.wob = this.wob.map((_, k) => k === 11 ? .09 : k === 5 || k === 23 ? .16 : k === 1 ? .24 : (k + 1) % 6 ? .42 : .28); // the firing notes stand still, the ones between them flicker
    this.n = [0, 1].map(() => ({ a: 0, b: 0, h: 0, m: 0, o: 0, k: 0 })); this.nz2 = new BiQuad().bp(420, .6, sr); this.rb = new BiQuad().bp(78, .75, sr); this.sX = new Sat(); this.sY = new Sat();
  }
  level(k, rpm, ld, cut) { // of one half order, in dB
    const f = (k + 1) * rpm / 120, p = clamp(Math.log(f / 40) / Math.log(90), 0, 1) * 25, j = Math.min(24, Math.floor(p)), b = NOTES.body[j] + (NOTES.body[j + 1] - NOTES.body[j]) * (p - j), m = k === 3 ? 0 : k === 7 ? 1 : k === 15 ? 2 : k === 23 ? 3 : -1; let on = NOTES.on[k], off = NOTES.off[k] - 3 - clamp(rpm / 1000 - 5.5, 0, 3) * (1.3 + 2.6 * clamp((f - 300) / 500, 0, 1)); // nobody coasts at 8000 on the reference: stay as calm as at 5500
    if (m >= 0) { const q = clamp((rpm - 3000) / 1000, 0, 5.6), i = Math.min(5, Math.floor(q)), w = Math.min(1, i === 5 ? (q - 5) / .6 : q - i), A = NOTES.fixOn[m], B = NOTES.fixOff[m]; on += A[i] + (A[i + 1] - A[i]) * w; off += B[i] + (B[i + 1] - B[i]) * w; }
    const o = Math.log2(f / 64); // the rumble: whatever falls around 64 Hz is lifted well above what a camera hears, that part is felt more than heard
    return off + (on - off) * ld + (10 + 3 * ld) * Math.exp(-1.5 * o * o) + b + (1 - clamp((rpm - 900) / 2200, 0, 1)) * (1 + 14 * clamp(Math.log2(f / 70) / 3, 0, 1)) - (f < 58 ? 22 * Math.log2(58 / f) : 0) - cut * 22 * clamp((f - 300) / 500, 0, 1) - (f > 3600 ? 12 * Math.log2(f / 3600) : 0);
  }
  render(v, L, R, SL, SR) {
    const sr = this.sr, n = L.length, G = 1.75 * v.V.engine, rnd = this.R, ks = 1 - Math.exp(-1 / (sr * .009)), kl = 1 - Math.exp(-1 / (sr * .012)), ld = Math.pow(clamp(this.load, 0, 1), .8), rp = this.rpm, [w0, w1, w2, w3] = this.w, [a, b, c, d] = this.c, [ta, tb, tc, td] = this.to; let K = 48;
    for (let k = 0; k < 48; k++) {
      if ((k + 1) * rp / 120 > 7000) { K = Math.min(K, k); ta[k] = tb[k] = tc[k] = td[k] = 0; continue; }
      w0[k] += (rnd() * 2 - 1 - w0[k]) * .10; w1[k] += (rnd() * 2 - 1 - w1[k]) * .10; w2[k] += (rnd() * 2 - 1 - w2[k]) * .10; w3[k] += (rnd() * 2 - 1 - w3[k]) * .10;
      const A = G * Math.pow(10, this.level(k, rp, ld, this.cut) / 20), q = this.wob[k] * (1.35 - .35 * ld) * 7.4, x = 1 + q * w0[k], y = q * w1[k], x2 = x + q * .5 * w2[k], y2 = y + q * .5 * w3[k], f = this.N.phase[k], g = f + this.f1[k], cf = Math.cos(f), sf = Math.sin(f), cg = Math.cos(g), sg = Math.sin(g);
      ta[k] = A * (x * cf - y * sf); tb[k] = A * (x * sf + y * cf); tc[k] = A * (x2 * cg - y2 * sg); td[k] = A * (x2 * sg + y2 * cg);
    }
    const kr = rp / 1000, nOn = -32 + 3.6 * (kr - 8), nT = G * this.air * Math.pow(10, (Math.min(nOn - 13, Math.max(-52, -46 + 6 * (kr - 5.3))) * (1 - ld) + nOn * ld - 18 * this.cut) / 20) * 6.6, fa = 1 - Math.exp(-TAU * (1500 + 1300 * ld + 230 * kr) / sr), nM = G * this.low * Math.pow(10, (-39 + 5 * (1 - clamp((rp - 900) / 2200, 0, 1)) + 7 * ld - 12 * this.cut) / 20) * 9, gM = 1 - Math.exp(-TAU * (500 + 1100 * ld) / sr);
    for (let i = 0; i < n; i++) {
      this.rpm1 += (v.rpmT - this.rpm1) * ks; this.rpm += (this.rpm1 - this.rpm) * ks; this.load1 += (v.loadT - this.load1) * kl; this.load += (this.load1 - this.load) * kl; this.cut += (v.cutT - this.cut) * kl * 2; this.roar += (v.roarT - this.roar) * kl; this.gain += (v.gainT - this.gain) * kl;
      this.ph += this.rpm / 120 / sr; if (this.ph >= 1) this.ph -= 1; const th = TAU * this.ph, zr = Math.cos(th), zi = Math.sin(th), m = (i + 1) / n; let pr = 1, pi = 0, l = 0, r = 0;
      for (let k = 0; k < K; k++) { const q = pr * zr - pi * zi; pi = pr * zi + pi * zr; pr = q; l += pr * (a[k] + (ta[k] - a[k]) * m) - pi * (b[k] + (tb[k] - b[k]) * m); r += pr * (c[k] + (tc[k] - c[k]) * m) - pi * (d[k] + (td[k] - d[k]) * m); }
      const s4 = Math.cos(th * this.fo), am = .30 + 1.4 * s4 * s4, x0 = rnd() * 2 - 1, x1 = rnd() * 2 - 1;
      for (let s = 0; s < 2; s++) { const N = this.n[s], x = s ? x1 : x0; N.a += (x - N.a) * fa; N.b += (N.a - N.b) * fa; N.h += (N.b - N.h) * .20; N.m += (x - N.m) * gM; N.o += (N.m - N.o) * gM; N.k += (N.o - N.k) * .016; const q = ((N.b - N.h) * nT + (N.o - N.k) * nM) * am; if (s) r += q; else l += q; }
      if (this.roar > .002) { const q = this.nz2.run(x1) * this.roar * .62 + this.rb.run(x0) * this.roar * .5; l += q; r += q * .92; }
      let e0 = 0, e1 = 0; const B = v.bangs; for (let j = B.length - 1; j >= 0; j--) { const o = B[j], y = o.run(rnd() * 2 - 1, am) * G; if (o.t > 0 && o.t < .004) this.ring = Math.max(this.ring, Math.min(1, o.a)); e0 += y * (1.08 - .16 * o.side); e1 += y * (.92 + .16 * o.side); if (o.t > o.life) B.splice(j, 1); }
      this.ring *= 1 - 1 / (sr * .16); const q = this.ring * .55; e0 = this.sX.run(e0) * v.V.boom; e1 = this.sY.run(e1) * v.V.boom; L[i] = (l + e0) * this.gain; R[i] = (r + e1) * this.gain; if (SL) { SL[i] = (l * q + e0) * this.gain; SR[i] = (r * q + e1) * this.gain; } // the notes around a shift go into the echo with it: that is what comes back from the walls
    }
    a.set(ta); b.set(tb); c.set(tc); d.set(td);
  }
}
class Howl extends Scream { // the gold V12
  constructor(sr, R) { super(sr, R, HOWL, 6); this.cd = 14; this.gp = 0; this.gv = 0; this.ga = 0; this.s = 1931; this.j1 = this.j2 = this.jo = 0; this.sw = new Float64Array(48); this.wob = this.wob.map((_, k) => k === 11 ? .20 : k === 5 ? .26 : k === 23 ? .36 : k === 1 ? .30 : (k + 1) % 6 ? .48 : .40); } // no note of a real engine stands still, not even the loudest
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x3fffffff - 1; }
  level(k, rpm, ld, cut) {
    const N = this.N, f = (k + 1) * rpm / 120, p = clamp(Math.log(f / 40) / Math.log(90), 0, 1) * 25, j = Math.min(24, Math.floor(p)), b = N.body[j] + (N.body[j + 1] - N.body[j]) * (p - j), m = N.maj.indexOf(k); let on = N.on[k], off = N.off[k] - clamp(rpm / 1000 - 6, 0, 3) * .4;
    if (m >= 0) { const g = N.grid, r = clamp(rpm, g[0], g[g.length - 1]); let i = 0; while (i < g.length - 2 && r > g[i + 1]) i++; const w = (r - g[i]) / (g[i + 1] - g[i]), A = N.fixOn[m], B = N.fixOff[m]; on += A[i] + (A[i + 1] - A[i]) * w; off += B[i] + (B[i + 1] - B[i]) * w; }
    const o = Math.log2(f / 62); return off + (on - off) * ld + this.sw[k] + 1.5 * Math.exp(-1.5 * o * o) + b - (f < 50 ? 18 * Math.log2(50 / f) : 0) - cut * this.cd * clamp((f - 250) / 400, 0, 1) - (f > 5200 ? 10 * Math.log2(f / 5200) : 0);
  }
  render(v, L, R, SL, SR) { // and the gears: straight cut, they sing with the speed of the car, not of the engine
    const dt = L.length / this.sr, a = 1 - Math.exp(-dt * TAU * 1.6), b = 1 - Math.exp(-dt * TAU * 9), c = 1 - Math.exp(-dt * TAU * .9), ld = clamp(this.load, 0, 1), hold = v.rpmT; this.j1 += (this.rnd() - this.j1) * a; this.j2 += (this.rnd() - this.j2) * b; for (let k = 0; k < 48; k++) this.sw[k] += (this.rnd() * (k === 11 ? 34 : 44) - this.sw[k]) * c; // the revs waver by a few in a thousand, and every note swells and fades on its own
    v.rpmT = hold * (1 + clamp((this.rpm - 1500) / 3000, 0, 1) * (.043 * this.j1 + .021 * this.j2)); this.air = 2.7 + (9 + 5 * clamp((this.rpm - 5500) / 2500, 0, 1)) * (1 - ld); this.low = .62 + .16 * ld; super.render(v, L, R, SL, SR); v.rpmT = hold; const sr = this.sr, G = 1.75 * v.V.engine, spd = v.spd || 0, k = 1 - Math.exp(-1 / (sr * .05)), to = Math.pow(10, -31 / 20) * G * clamp((spd - 14) / 45, 0, 1) * (.55 + .45 * this.load);
    for (let i = 0; i < L.length; i++) { this.gv += (spd - this.gv) * k; this.ga += (to - this.ga) * k; this.gp += 12.1 * this.gv / sr; if (this.gp >= 1) this.gp -= 1; const a = TAU * this.gp, y = (Math.sin(a) + .30 * Math.sin(2 * a + 1) + .22 * Math.sin(3 * a + 2)) * this.ga * this.gain; L[i] += y; R[i] += y * .9; }
  }
}

// The black V12 off the line. Under launch control and in the first metres of a full start one pure note stands above everything, six to the turn, with its octave close behind.
// Half orders of the crank in dB below that note, as measured on a real one at 5200 rpm: held on the brake (hold) and let go (go)
const START = { hold: [-57, -24, -29, -13, -35, -20, -37, -21, -20, -20, -22, 0, -16, -29, -14, -15, -23, -14, -27, -18, -17, -18, -18, -8, -15, -17, -22, -26, -27, -22, -27, -30, -28, -28, -23, -23, -22, -25, -26, -27], go: [-57, -42, -29, -42, -35, -35, -37, -27, -20, -20, -22, 0, -16, -29, -14, -22, -23, -19, -27, -24, -17, -18, -18, -3, -15, -25, -22, -26, -27, -22, -27, -30, -28, -28, -23, -15, -22, -25, -26, -27], phase: [1.8, 1.4, 5.6, 0.5, 2.1, 5.3, 2.4, 3.7, 0.2, 1, 5.1, 3.9, 3.7, 5.3, 3.5, 4.4, 0.9, 0.4, 3.6, 5.3, 1.8, 4.2, 0.3, 4.9, 5.6, 0.6, 1.9, 4, 2.7, 5.6, 2.3, 2.7, 0, 5.4, 3.4, 2.8, 2.6, 1.9, 0.3, 2.1] };
class Launch {
  constructor(sr) { this.sr = sr; this.s = 4711; this.ph = 0; const A = () => new Float64Array(40); this.a = A(); this.b = A(); this.w = A(); this.v = A(); this.h = this.g = this.p = this.z1 = this.z2 = 0; }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x3fffffff - 1; }
  mix(L, R, rpm, hold, go) { // the engine's own sound makes room for the notes
    if (hold + go < .002 && this.h + this.g < .002) { this.h = this.g = 0; return; } const sr = this.sr, n = L.length, kh = 1 - Math.exp(-n / sr / .020), h = this.h += (hold - this.h) * kh, g = this.g += (go - this.g) * (1 - Math.exp(-n / sr / (go > this.g ? .010 : .05))), p0 = this.p, p1 = this.p = Math.max(h, g), hi = clamp((rpm - 4600) / 3400, 0, 1); let K = 40; const ta = [], tb = [];
    for (let k = 0; k < 40; k++) { const f = (k + 1) * rpm / 120; if (f > 7000) { K = Math.min(K, k); ta[k] = tb[k] = 0; continue; } this.w[k] += (this.rnd() - this.w[k]) * .09; this.v[k] += (this.rnd() - this.v[k]) * .09; const q = k === 11 ? .5 : k === 23 ? .8 : 2.2, A = .205 * (h * Math.pow(10, START.hold[k] / 20) + g * 1.25 * Math.pow(10, START.go[k] / 20)) / Math.max(1, h + g) * (k > 11 ? 1 + .25 * g * hi : 1), x = A * (1 + q * this.w[k]), y = A * q * this.v[k], c = Math.cos(START.phase[k]), s = Math.sin(START.phase[k]); ta[k] = x * c - y * s; tb[k] = x * s + y * c; }
    for (let i = 0; i < n; i++) { const m = (i + 1) / n, own = 1 - .52 * (p0 + (p1 - p0) * m); this.ph += rpm / 120 / sr; if (this.ph >= 1) this.ph -= 1; const th = TAU * this.ph, zr = Math.cos(th), zi = Math.sin(th); let pr = 1, pi = 0, l = 0, r = 0; for (let k = 0; k < K; k++) { const q = pr * zr - pi * zi; pi = pr * zi + pi * zr; pr = q; const y = pr * (this.a[k] + (ta[k] - this.a[k]) * m) - pi * (this.b[k] + (tb[k] - this.b[k]) * m); l += y; r += k % 3 ? y : y * .8 + pi * .2 * this.a[k]; } const z = this.rnd(); this.z1 += (z - this.z1) * .34; this.z2 += (this.z1 - this.z2) * .12; const air = (this.z1 - this.z2) * .15 * (p0 + (p1 - p0) * m) * (.45 + .55 * g); L[i] = L[i] * own + l + air; R[i] = R[i] * own + r + air * .8; }
    for (let k = 0; k < 40; k++) { this.a[k] = ta[k]; this.b[k] = tb[k]; }
  }
}
export class V12 {
  constructor(sr, seed = 1) {
    this.sr = sr; this.s = seed * 7919 + 1; this.R = () => this.rnd(); this.E = ENGINES.v12; this.V = { ...this.E.voice };
    this.rpm = this.rpm1 = this.rpmT = 900; this.load = this.load1 = this.loadT = 0; this.cut = this.cutT = 0; this.roar = this.roarT = 0; this.gain = this.gainT = 1;
    this.phase = 0; this.cyl = 0; this.rev = 0; this.idle = new Rumble(sr); this.rage = new Roar(sr); this.limT = 0; this.q = 1; this.fx = 1; this.next = null; this.run = false;
    this.va = Array.from({ length: 12 }, () => this.rnd() * 2 - 1);
    this.p = [0, 0, 0, 0]; this.env = [0, 0]; this.N = 2048; this.dl = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 0; this.fb = [0, 0];
    this.fL = FORMANTS.map(([f, q]) => new BiQuad().bp(f, q, sr)); this.fR = FORMANTS.map(([f, q]) => new BiQuad().bp(f * 1.035, q, sr));
    this.hL = new BiQuad().hp(135, sr); this.hR = new BiQuad().hp(135, sr); this.sL = new Sat(); this.sR = new Sat(); this.sB = new Sat(); this.sX = new Sat(); this.sY = new Sat();
    this.nz = new BiQuad().bp(1500, .5, sr); this.nz2 = new BiQuad().bp(420, .6, sr); this.rb = new BiQuad().bp(78, .75, sr); this.rb2 = new BiQuad().lp(190, sr);
    this.oj = this.E.orders.map(() => 0); this.op = this.E.orders.map(() => 0); this.om = this.E.orders.map(() => 0); this.od = this.E.orders.map(() => 0); this.ow = this.E.orders.map(() => 0); this.x0 = this.x1 = 0; this.bd = [new BiQuad().bp(240, .55, sr), new BiQuad().bp(255, .55, sr)]; this.bangs = []; this.gn = 0; this.gg = 1; this.wob = 0; this.be = 0;
  }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x7fffffff; }
  swap(k) { this.E = ENGINES[k]; this.V = { ...this.E.voice }; this.cyl = 0; this.bangs.length = 0; }
  set(o) { if (ENGINES[o.engine]) { if (this.run && ENGINES[o.engine] !== this.E) this.next = o.engine; else { this.next = null; if (!this.run) this.swap(o.engine); } } if (o.lim !== undefined) this.limT = o.lim; if (o.hit !== undefined) this.hitT = o.hit; if (o.spd !== undefined) this.spd = o.spd; if (o.stage !== undefined) this.stT = o.stage; if (o.scream !== undefined) this.scT = o.scream; if (o.voice) Object.assign(this.V, o.voice); if (o.rpm !== undefined) this.rpmT = o.rpm; if (o.load !== undefined) this.loadT = o.load; if (o.cut !== undefined) this.cutT = o.cut; if (o.roar !== undefined) this.roarT = o.roar; if (o.gain !== undefined) this.gainT = o.gain; if (o.bang && this.bangs.length < 14) this.bangs.push(new (this.E.howl ? o.bang < .5 ? Puff : Woomp : this.E.notes ? Bark : o.bang < .66 ? Puff : Blast)(this.sr, o.bang, o.delay || 0, this.R, this.V)); }
  render(L, R, SL, SR) {
    const n = L.length, f0 = this.fx; this.run = true; this.synth(L, R, SL, SR); const v8 = this.E.notes, howl = this.E.howl, S = howl ? this.sv : v8 ? this.v8 : this, rp = S.rpm, ld = S.load, g = S.gain, sm = x => x * x * (3 - 2 * x);
    if (!v8 && (this.stT > 0 || this.scT > 0 || this.go)) { (this.go ||= new Launch(this.sr)).mix(L, R, rp, (this.stT || 0) * g, (this.scT || 0) * g); }
    if (this.stT > 0 || this.st > 0) this.growl(L, R, rp);
    const q0 = this.q, q1 = this.q = v8 && !howl ? 0 : (1 - sm(clamp((rp - 1050) / 1500, 0, 1))) * (1 - .7 * clamp(ld * 1.4, 0, 1)); this.idle.mix(L, R, SL, SR, rp, q0 * g, q1 * g); this.rage.mix(L, R, rp, this.limT, v8, (v8 ? .52 : .60) * g); this.rage.chest(L, R, rp, this.hitT || 0, (v8 && !howl ? .20 : .11) * g);
    if (this.next) this.fx = Math.max(0, f0 - n / this.sr / .05); else this.fx = Math.min(1, f0 + n / this.sr / .12); // changing the engine: fade out, swap, fade in
    if (f0 < 1 || this.fx < 1) for (let i = 0; i < n; i++) { const m = f0 + (this.fx - f0) * (i + 1) / n; L[i] *= m; R[i] *= m; if (SL) { SL[i] *= m; SR[i] *= m; } }
    if (this.next && this.fx === 0) { this.swap(this.next); this.next = null; }
  }
  growl(L, R, rpm) { // launch control: it kills the spark for a part of every turn. One bark per turn of the crank, a hard one and a softer one, as measured; the hiss above it goes on
    const sr = this.sr, n = L.length, k = 1 - Math.exp(-TAU * 2200 / sr), ks = 1 - Math.exp(-1 / (sr * .012)), st = rpm / 60 / sr, w = this.gw ||= [0, 0, 0]; this.st = this.st || 0;
    for (let i = 0; i < n; i++) { this.st += (this.stT - this.st) * ks; w[2] += st; if (w[2] >= 2) w[2] -= 2; const a = Math.PI * w[2], m = this.st * Math.max(-.86, .62 * Math.cos(2 * a - .67) + .20 * Math.cos(a + 1.22) + .17 * Math.cos(4 * a + .86) + .14 * Math.cos(6 * a - .08)); w[0] += (L[i] - w[0]) * k; w[1] += (R[i] - w[1]) * k; L[i] += w[0] * m; R[i] += w[1] * m; }
    if (this.stT === 0 && this.st < .001) this.st = 0;
  }
  synth(L, R, SL, SR) { // SL, SR: the explosions once more on their own, for the echo
    if (this.E.howl) return (this.sv ||= new Howl(this.sr, this.R)).render(this, L, R, SL, SR);
    if (this.E.notes) return (this.v8 ||= new Scream(this.sr, this.R)).render(this, L, R, SL, SR);
    const E = this.E, O = E.orders, sr = this.sr, n = L.length, ks = 1 - Math.exp(-1 / (sr * .009)), kl = 1 - Math.exp(-1 / (sr * .016)), N = this.N, g = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 7; i++) g[i] = G_IDLE[i] + (E.gain[i] - G_IDLE[i]) * Math.max(this.load, .72 * clamp((this.rpm - 1700) / 2300, 0, 1));
    // bass: whichever engine orders fall between 40 and 130 Hz right now carry the weight, so it never thins out as the revs climb
    const hz = this.rpm / 60; for (let j = 0; j < O.length; j++) { const f = O[j][0] * hz, o = Math.log2(Math.max(f, 1) / 70); const last = this.om[j]; this.oj[j] += (this.rnd() * 2 - 1 - this.oj[j]) * .20; this.op[j] += (this.rnd() * 2 - 1 - this.op[j]) * .12; this.ow[j] = O[j][1] * Math.exp(-o * o * 1.15); const m = this.ow[j] * (.70 + 2.5 * this.oj[j]); this.om[j] = m; this.od[j] = (m - last) / n; } // no two combustions are alike: the deep notes churn instead of humming like an organ
    for (let i = 0; i < n; i++) {
      this.rpm1 += (this.rpmT - this.rpm1) * ks; this.rpm += (this.rpm1 - this.rpm) * ks; this.load1 += (this.loadT - this.load1) * kl; this.load += (this.load1 - this.load) * kl; this.cut += (this.cutT - this.cut) * kl; this.roar += (this.roarT - this.roar) * kl; this.gain += (this.gainT - this.gain) * kl; // two poles: 60 updates a second must not be heard as steps
      const ld = this.load, rp = this.rpm, ov = (1 - ld) * clamp((rp - 1700) / 2300, 0, 1), lx = Math.max(ld, .60 * ov), // off the throttle at high revs the engine still howls, it is only pulled along
         hi = Math.min(1, rp / 8500), white = this.rnd() * 2 - 1; this.wob += (white - this.wob) * .0006;
      const inc = rp / 60 * E.fires / sr * (1 + this.wob * (.5 - .35 * hi)); this.phase += inc; this.rev += rp / 60 / sr; if (this.rev >= 2) this.rev -= 2;
      let x0 = 0, x1 = 0;
      if (this.phase >= 1) { // a cylinder fires
        this.phase -= 1; const c = this.cyl; this.cyl = (c + 1) % E.cyl;
        if (ov > 0 && this.gn-- <= 0) { this.gn = 1 + Math.floor(this.rnd() * 5); this.gg = this.rnd() < .45 ? 1 + .7 * this.rnd() : .45 + .4 * this.rnd(); } // off the throttle whole groups of cylinders light late or not at all: the gurgle
        const rough = .10 + .30 * ld * (1 - .45 * hi), a = (.42 + .58 * ld) * (1 + ov * (this.gg - 1)) * (1 + this.va[c] * rough + (this.rnd() - .5) * (.16 + .30 * ld)) * (1 - .78 * this.cut);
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
    const sr = this.sr, n = L.length; this.tun += (this.tunT - this.tun) * Math.min(1, n / sr / .20); this.city += (this.cityT - this.city) * Math.min(1, n / sr / .4); const T = this.tun, c = this.city, rt = 1.7 + 2.7 * T, g = this.D.map(d => Math.pow(10, -3 * d / sr / rt)), dmp = 1 - Math.exp(-TAU * (2300 + 2100 * T) / sr), wet = .04 + .07 * c + .60 * T, wB = .34 + .22 * c + .95 * T, sf = .34 + .26 * T, sw = .03 + .07 * c + .37 * T, sB = .24 + .14 * c + .42 * T, v = this.v, at = 1 - Math.exp(-1 / (.0008 * sr)), rl = Math.exp(-1 / (.055 * sr));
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
    this.sr = sr; const N = this.n = Math.round(.0035 * sr); this.d = [new Float32Array(N), new Float32Array(N)]; this.g = new Float32Array(N).fill(1); this.i = 0; this.sum = N; this.gr = 1; this.c = 0; this.drive = 1.55; this.open = this.openT = 0;
    this.qv = new Float64Array(N + 2); this.qk = new Float64Array(N + 2); this.qh = this.qt = this.k = 0; const two = f => [f(), f()]; this.h = two(() => new BiQuad().hp(150, sr)); this.dc = two(() => new BiQuad().hp(22, sr)); this.sh = two(() => new BiQuad().shelf(95, 0, sr));
  }
  set(o) { if (o.open !== undefined) this.openT = o.open; if (o.drive !== undefined) this.drive = o.drive; if (o.bass !== undefined) this.sh.forEach(s => s.shelf(95, o.bass, this.sr)); }
  run(L, R) {
    const sr = this.sr, at = 1 - Math.exp(-1 / (sr * .012)), re = 1 - Math.exp(-1 / (sr * .20)), rl = 1 - Math.exp(-1 / (sr * .10)), N = this.n, M = N + 2, V = this.qv, K = this.qk;
    this.open += (this.openT - this.open) * Math.min(1, L.length / sr / .02); if (this.openT === 0 && this.open < .001) this.open = 0; const pw = -.40 * (1 - .8 * this.open); // open: a launch may be as loud as it wants
    for (let i = 0; i < L.length; i++) {
      let l = this.sh[0].run(this.dc[0].run(L[i])) * this.drive, r = this.sh[1].run(this.dc[1].run(R[i])) * this.drive; const s = Math.max(Math.abs(this.h[0].run(l)), Math.abs(this.h[1].run(r))); this.c += (s - this.c) * (s > this.c ? at : re); const cg = this.c > .20 ? Math.pow(this.c / .20, pw) : 1; l *= cg; r *= cg;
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
