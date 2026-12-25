// V12 straight-pipe exhaust, synthesised cylinder by cylinder.
// Every combustion event is a pressure pulse fed into its bank's pipe; pitch therefore *is* the rev counter:
// firing frequency = rpm / 10. Levels and resonances were fitted against a measured launch recording.
// Runs in an AudioWorklet, or on the main thread as a fallback (see audio.js).

const TAU = Math.PI * 2;

class BiQuad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; }
  bp(f, q, sr) { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0; return this; }
  peak(f, q, db, sr) { const A = Math.pow(10, db / 40), w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al / A; this.b0 = (1 + al * A) / a0; this.b1 = this.a1 = -2 * Math.cos(w) / a0; this.b2 = (1 - al * A) / a0; this.a2 = (1 - al / A) / a0; return this; }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

const FORMANTS = [[330, 1.2], [560, 1.5], [1150, 2.6], [1700, 3.2], [2230, 3.0], [3200, 2.2], [5200, 1.4]];
//                330   560   1150  1700  2230  3200  5200
const G_IDLE =  [0.25, 0.10, 0.75, 0.60, 1.30, 0.70, 0.45];
const G_LOAD =  [0.35, 0.95, 1.65, 0.90, 1.25, 0.75, 0.55];
// final voicing, dB per band, at idle and at full load
export const EQ_F = [50, 80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000, 8000];
export const EQ = { idle: [12.6, 0.7, -1.0, -3.5, -13.6, -3.5, -15.0, -3.8, 1.5, 3.2, 3.2, 11.0],
                    load: [2.2, -6.9, -3.5, 3.6, -1.0, -3.3, 0.3, -6.4, -2.9, -7.4, -11.3, -2.3] };

export const LV = [4.4, 9, .72, .42]; // output level: closed throttle (base, +rpm), open throttle (base, +rpm)

export class V12 {
  constructor(sr, seed = 1) {
    this.sr = sr; this.s = seed * 7919 + 1;
    this.rpm = this.rpmT = 900; this.load = this.loadT = 0; this.cut = 0; this.roar = this.roarT = 0; this.gain = this.gainT = 1;
    this.phase = 0; this.cyl = 0; this.rev = 0;
    this.va = Array.from({ length: 12 }, () => this.rnd() * 2 - 1); this.vt = Array.from({ length: 12 }, () => this.rnd() * 2 - 1);
    this.p = [0, 0, 0, 0]; this.env = [0, 0];
    this.N = 2048; this.dl = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 0; this.fb = [0, 0];
    this.fL = FORMANTS.map(([f, q]) => new BiQuad().bp(f, q, sr)); this.fR = FORMANTS.map(([f, q]) => new BiQuad().bp(f * 1.035, q, sr));
    this.eqL = EQ_F.map(() => new BiQuad()); this.eqR = EQ_F.map(() => new BiQuad()); this.eqLoad = -1;
    this.nz = new BiQuad().bp(2600, .5, sr); this.nz2 = new BiQuad().bp(420, .6, sr);
    this.dcL = this.dcR = this.dxL = this.dxR = 0;
    this.bangs = []; this.ck = new BiQuad().bp(2400, .7, sr); this.bd = new BiQuad().bp(520, .9, sr);
    this.lpL = this.lpR = 0; this.wob = 0;
  }
  rnd() { this.s = (this.s * 1103515245 + 12345) & 0x7fffffff; return this.s / 0x7fffffff; }
  set(o) { if (o.rpm !== undefined) this.rpmT = o.rpm; if (o.load !== undefined) this.loadT = o.load; if (o.cut !== undefined) this.cut = o.cut; if (o.roar !== undefined) this.roarT = o.roar; if (o.gain !== undefined) this.gainT = o.gain; if (o.bang) this.bangs.push({ t: -(o.delay || 0) * this.sr, a: o.bang, ph: 0, k: .7 + .6 * this.rnd(), side: this.rnd() }); }
  voice(load) {
    if (Math.abs(load - this.eqLoad) < .02) return; this.eqLoad = load;
    for (let i = 0; i < EQ_F.length; i++) { const g = EQ.idle[i] + (EQ.load[i] - EQ.idle[i]) * load; this.eqL[i].peak(EQ_F[i], 1.6, g, this.sr); this.eqR[i].peak(EQ_F[i], 1.6, g, this.sr); }
  }
  render(L, R) {
    const sr = this.sr, n = L.length, kr = 1 - Math.exp(-1 / (sr * .012)), kl = 1 - Math.exp(-1 / (sr * .018)), N = this.N, g = [0, 0, 0, 0, 0, 0, 0];
    this.voice(this.load); for (let i = 0; i < 7; i++) g[i] = G_IDLE[i] + (G_LOAD[i] - G_IDLE[i]) * this.load;
    for (let i = 0; i < n; i++) {
      this.rpm += (this.rpmT - this.rpm) * kr; this.load += (this.loadT - this.load) * kl; this.roar += (this.roarT - this.roar) * kl; this.gain += (this.gainT - this.gain) * kl;
      const ld = this.load, rp = this.rpm, hi = Math.min(1, rp / 8500);
      const white = this.rnd() * 2 - 1; this.wob += (white - this.wob) * .0006;
      const inc = rp / 10 / sr * (1 + this.wob * (.5 - .35 * hi)); this.phase += inc; this.rev += rp / 60 / sr; if (this.rev >= 2) this.rev -= 2;
      let x0 = 0, x1 = 0;
      if (this.phase >= 1) { // a cylinder fires
        this.phase -= 1; const c = this.cyl; this.cyl = (c + 1) % 12;
        const rough = .10 + .30 * ld * (1 - .45 * hi); let a = (.42 + .58 * ld) * (1 + this.va[c] * rough + (this.rnd() - .5) * (.16 + .34 * ld));
        if (this.cut) a *= this.rnd() < .5 ? .1 : .5;
        const fr = Math.min(1, this.phase / inc) ; if (c & 1) x1 = a * (1 - fr * .5); else x0 = a * (1 - fr * .5);
      }
      const tau = (.00095 - .00062 * ld) * (1.15 - .45 * hi), k = Math.exp(-1 / (tau * sr)), k1 = 1 - k, P = this.p, scale = 46 * Math.pow(tau / .0005, .55);
      P[0] = P[0] * k + x0 * k1; P[1] = P[1] * k + P[0] * k1; P[2] = P[2] * k + x1 * k1; P[3] = P[3] * k + P[2] * k1;
      let b0 = P[1] * scale, b1 = P[3] * scale;
      this.env[0] += (b0 - this.env[0]) * .06; this.env[1] += (b1 - this.env[1]) * .06;
      const tn = this.nz.run(white), turb = tn * (.10 + 1.5 * ld * ld) * (.25 + .75 * hi); b0 += turb * this.env[0]; b1 += turb * this.env[1];
      // pipes: each bank is a delay line with an inverted, softened reflection; the X-pipe leaks into the other bank
      const w = this.w, d0 = .00345 * sr, d1 = .00362 * sr, rd = (b, d) => { const q = w - d + N, j = Math.floor(q), f = q - j, dl = this.dl[b]; return dl[j % N] * (1 - f) + dl[(j + 1) % N] * f; };
      const r0 = rd(0, d0), r1 = rd(1, d1); this.fb[0] += (r0 - this.fb[0]) * .35; this.fb[1] += (r1 - this.fb[1]) * .35;
      const xl = rd(1, .0009 * sr) * .30, xr = rd(0, .0009 * sr) * .30;
      const o0 = b0 - this.fb[0] * .46 + xl, o1 = b1 - this.fb[1] * .46 + xr; this.dl[0][w] = o0; this.dl[1][w] = o1; this.w = (w + 1) % N;
      // outside the car both tips blend; keep some width
      let l = o0 * .62 + o1 * .46, r = o1 * .62 + o0 * .46;
      // body thump: once-per-rev and firing-order weight you feel rather than hear
      const th = Math.sin(TAU * this.rev) * (.05 + .55 * ld) * (1 - .35 * hi) + Math.sin(TAU * this.rev * .5) * .16 * ld; l += th; r += th;
      let fl = l * .30, frr = r * .30; for (let j = 0; j < 7; j++) { fl += this.fL[j].run(l) * g[j]; frr += this.fR[j].run(r) * g[j]; }
      // flame roar
      if (this.roar > .002) { const q = this.nz2.run(this.rnd() * 2 - 1) * this.roar * 2.6; fl += q; frr += q * .9; }
      // bangs: ignition in the pipe, clipped by the same saturator as the engine
      for (let j = this.bangs.length - 1; j >= 0; j--) {
        const b = this.bangs[j]; b.t++; if (b.t < 0) continue; const t = b.t / sr, nn = this.rnd() * 2 - 1;
        b.ph += TAU * (46 + 150 * Math.exp(-t * 38) * b.k) / sr;
        const cr = this.ck.run(nn) * Math.exp(-t * 105) * 5.2 + this.bd.run(nn) * Math.exp(-t * 26 / b.k) * 5.0, tb = Math.sin(b.ph) * Math.exp(-t * 17) * 1.9, y = (cr + tb) * b.a;
        fl += y * (1.1 - .3 * b.side); frr += y * (.8 + .3 * b.side); if (t > .5) this.bangs.splice(j, 1);
      }
      const dr = .75 + 1.9 * ld; fl = Math.tanh(fl * dr + .22 * ld) - .216 * ld; frr = Math.tanh(frr * dr + .22 * ld) - .216 * ld;
      this.dcL = fl - this.dxL + .9965 * this.dcL; this.dxL = fl; this.dcR = frr - this.dxR + .9965 * this.dcR; this.dxR = frr;
      let yl = this.dcL, yr = this.dcR; for (let j = 0; j < EQ_F.length; j++) { yl = this.eqL[j].run(yl); yr = this.eqR[j].run(yr); }
      const lq = Math.min(1, ld * 1.9), lv = ((LV[0] + LV[1] * hi) * (1 - lq) * (1 - lq) + (LV[2] + LV[3] * hi) * lq + 12 * lq * (1 - lq) * (1 - hi) ** 3) * this.gain; L[i] = Math.tanh(yl * lv); R[i] = Math.tanh(yr * lv);
    }
  }
}

if (typeof registerProcessor !== 'undefined') registerProcessor('v12', class extends AudioWorkletProcessor {
  constructor(o) { super(); this.v = new V12(sampleRate, o.processorOptions?.seed || 1); this.port.onmessage = e => this.v.set(e.data); }
  process(_, out) { const o = out[0]; this.v.render(o[0], o[1] || o[0]); return true; }
});
