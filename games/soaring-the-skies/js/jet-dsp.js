// The live part of the engine sound, computed sample by sample next to the recordings. Four channels out:
// 0, 1  what hot gas does behind the nozzle, one ear each: a chest-deep rumble, and crackle, the steep little shocks that make a burner sound like tearing canvas
// 2     the compressor's whine, tied to its real speed
// 3     drops on the canopy
class JetDSP {
  constructor(sr) {
    this.sr = sr; this.T = { s: 0, ab: 0, note: 1, rain: 0, whine: 1 }; this.s = this.ab = this.rain = 0; this.note = 1; this.wh = 1; this.ph = new Float64Array(4); this.jit = new Float64Array(4); this.g = 0; this.gt = 0; this.gn = 0; this.w1 = 0; this.w2 = 0;
    this.ear = [0, 1].map(() => ({ l1: 0, l2: 0, l3: 0, h: 0, b1: 0, b2: 0, i1: 0, x1: 0, x2: 0, y1: 0, y2: 0, hp: 0, r1: 0, r2: 0, rl: 0, rb: 0 })); this.dr = []; for (let i = 0; i < 10; i++) this.dr.push({ a: 0, p: 0, f: 0, k: 0 }); this.dl = 0; this.seed = 22222;
    const e = t => 1 - Math.exp(-1 / (sr * t)); this.k = { slow: e(.06), fast: e(.012), g: e(.022), att: e(.00016), d1: Math.exp(-1 / (sr * .0011)), d2: Math.exp(-1 / (sr * .0042)), hp: e(1 / (6.283 * 130)), sub: e(1 / (6.283 * 62)), sub2: e(1 / (6.283 * 20)) };
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) | 0; return this.seed / 2147483648; } // -1..1
  set(o) { Object.assign(this.T, o); }
  process(A, B, W, D, n) {
    const { sr, k, T, ph, jit } = this, tau = 6.283185307;
    for (let i = 0; i < n; i++) {
      this.s += (T.s - this.s) * k.slow * .6; this.ab += (T.ab - this.ab) * k.fast; this.rain += (T.rain - this.rain) * k.slow; this.note += (T.note - this.note) * k.slow; this.wh += (T.whine - this.wh) * k.slow; const s = this.s, ab = this.ab, hot = .16 * s * s * s + .84 * ab;
      // shocks come in clusters: the envelope they share wanders a few times a second
      if (--this.gn <= 0) { this.gn = sr * (.018 + .05 * (this.rnd() * .5 + .5)) | 0; const r = this.rnd() * .5 + .5; this.gt = .25 + 1.25 * r * r; } this.g += (this.gt - this.g) * k.g; const G = this.g, both = hot > .004 && (this.rnd() * .5 + .5) < (26 + 90 * hot) * G / sr ? .45 - Math.log(this.rnd() * .4999 + .5001) * .75 : 0;
      this.w1 += (this.rnd() - this.w1) * .00012; const wob = 1 + 9 * this.w1;
      for (let c = 0; c < 2; c++) {
        const e = this.ear[c], w = this.rnd(); // rumble: noise around 30 to 60 Hz, resonant enough to feel like pressure
        e.l1 += (w - e.l1) * k.sub; e.l2 += (e.l1 - e.l2) * k.sub; e.l3 += (e.l2 - e.l3) * k.sub2; const lo = e.l2 - e.l3, f = tau * (37 + 9 * c + 14 * ab) * wob / sr; e.b1 += f * (lo - e.b2 - .75 * e.b1); e.b2 += f * e.b1; const sub = (lo * 1.5 + e.b1 * 4.2) * (.05 + .42 * s * s + .85 * ab);
        // crackle: a steep rise, a softer fall, never a bare click
        let q = 0; if (hot > .004) { if ((this.rnd() * .5 + .5) < (34 + 130 * hot) * G / sr) q = .3 - Math.log(this.rnd() * .4999 + .5001) * .6; if (both) q += both * (c ? .9 : 1); } e.x1 = e.x1 * k.d1 + q * .62; e.y1 = e.y1 * k.d2 + q * .40; const x = e.x1 + e.y1; e.x2 += (x - e.x2) * k.att; e.hp += (e.x2 - e.hp) * k.hp;
        // and the torn air between the shocks
        e.r1 += .16 * (w - e.r2 - .9 * e.r1); e.r2 += .16 * e.r1; const cr = (e.x2 - e.hp) * hot * .95 + e.r1 * hot * G * .10; (c ? B : A)[i] = sub * .55 + cr * .62;
      }
      // whine: three blade rows, never quite steady, loudest at part throttle
      let v = 0; const f0 = (560 + 2450 * s) * this.note; for (let j = 0; j < 3; j++) { jit[j] += (this.rnd() - jit[j]) * .0016; ph[j] += f0 * (j === 0 ? 1 : j === 1 ? 1.4983 : 2.633) * (1 + jit[j] * .055) / sr; if (ph[j] > 1) ph[j] -= 1; const y = Math.sin(tau * ph[j]); v += (y + .22 * y * y) * (j === 0 ? .52 : j === 1 ? .30 : .20) * (1 + jit[j] * 6); } W[i] = v * this.wh * .055 * (.35 + 1.9 * s) * (1 - .72 * s);
      // drops: short, dull, each with its own pitch, thick enough to become a patter
      let d = 0; if (this.rain > .003) { if ((this.rnd() * .5 + .5) < this.rain * 210 / sr) { const o = this.dr[this.dl = (this.dl + 1) % 10], r = this.rnd() * .5 + .5; o.a = .10 + .9 * r * r * r * r; o.p = 0; o.f = (620 + 1900 * (this.rnd() * .5 + .5)) * (1.35 - .6 * o.a); o.k = Math.exp(-1 / (sr * (.0035 + .010 * o.a))); o.t = 0; } for (const o of this.dr) if (o.a > .0005) { o.t++; o.p += o.f / sr; const u = Math.min(1, o.t / (sr * .0011)); d += Math.sin(tau * o.p) * o.a * u * (.7 + .5 * this.rnd()); o.a *= o.k; } } this.w2 += (d - this.w2) * .34; D[i] = this.w2 * .34;
    }
  }
}
if (typeof registerProcessor === 'function') registerProcessor('jet', class extends AudioWorkletProcessor { constructor() { super(); this.e = new JetDSP(sampleRate); this.on = true; this.port.onmessage = m => { if (m.data === 0) this.on = false; else this.e.set(m.data); }; } process(_, o) { const c = o[0]; this.e.process(c[0], c[1], c[2], c[3], c[0].length); return this.on; } });
export { JetDSP };
