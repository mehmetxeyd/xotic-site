// Mix: V12 synth(s) + road, wind, rain, traffic, crashes, a sparse night score -> saturation -> compressor -> hard limiter.
// It is meant to feel violently loud; the limiter keeps the actual output bounded whatever happens upstream.
import { V12 } from './engine-worklet.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Audio {
  constructor() { this.ok = false; this.vol = .8; this.music = true; this.on = true; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); C.resume();
    const G = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, F = (t, f, q, to) => { const b = C.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
    this.out = G(this.vol, C.destination); this.an = C.createAnalyser(); this.an.fftSize = 1024;
    const lim = C.createDynamicsCompressor(); Object.entries({ threshold: -4, knee: 0, ratio: 20, attack: .001, release: .06 }).forEach(([k, v]) => lim[k].value = v); const trim = G(.82, this.out); lim.connect(trim); trim.connect(this.an);
    const cmp = C.createDynamicsCompressor(); Object.entries({ threshold: -20, knee: 10, ratio: 3.6, attack: .004, release: .14 }).forEach(([k, v]) => cmp[k].value = v); cmp.connect(lim);
    const sat = C.createWaveShaper(); const cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.6; cv[i] = Math.tanh(x * 1.15 + .06 * x * x); } sat.curve = cv; sat.oversample = '2x'; sat.connect(cmp);
    this.ear = F('lowpass', 20000, .4, sat); this.bus = G(1, this.ear);
    // rooms
    const ir = (len, dec, dens, lp) => { const n = len * C.sampleRate | 0, b = C.createBuffer(2, n, C.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / C.sampleRate, x = (Math.random() * 2 - 1) * Math.exp(-t * dec) * (Math.random() < dens + t * 3 ? 1 : 0); y += (x - y) * lp; d[i] = y; } } return b; };
    const rev = (b, v) => { const c = C.createConvolver(); c.buffer = b; const g = G(v, this.bus); c.connect(g); return [c, g.gain]; };
    [this.tun, this.tunG] = rev(ir(2.4, 2.3, .05, .42), 0); [this.city, this.cityG] = rev(ir(.75, 7.5, .012, .5), .22);
    // engines
    this.eng = await this.voice(1); this.riv = await this.voice(5);
    this.engG = G(.95, this.bus); this.engPan = C.createStereoPanner(); this.engLP = F('lowpass', 20000, .3, this.engPan); this.eng.node.connect(this.engLP); this.engPan.connect(this.engG); this.engPan.connect(this.tun); this.engPan.connect(this.city);
    this.rivPan = C.createStereoPanner(); this.rivG = G(0, this.rivPan); this.rivLP = F('lowpass', 9000, .3, this.rivG); this.riv.node.connect(this.rivLP); this.rivPan.connect(this.bus); this.rivPan.connect(this.tun); this.rivPan.connect(this.city);
    // noise beds
    const nb = C.createBuffer(2, C.sampleRate * 3, C.sampleRate); for (let c = 0; c < 2; c++) { const d = nb.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } this.nb = nb;
    const bed = (chain) => { const s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = .9 + Math.random() * .2; const g = G(0, this.bus); let to = g; for (const [t, f, q] of chain.reverse()) to = F(t, f, q, to); s.connect(to); s.start(); return { g: g.gain, f: to.frequency }; };
    this.wind = bed([['bandpass', 500, .5], ['lowpass', 2600, .3]]); this.road = bed([['lowpass', 190, .5]]); this.wet = bed([['highpass', 2300, .4], ['lowpass', 8500, .3]]); this.rain = bed([['highpass', 1500, .3], ['lowpass', 7000, .3]]); this.skid = bed([['bandpass', 1050, 5]]); this.score();
    this.ok = true;
  }
  async voice(seed) {
    const C = this.ctx;
    try { if (!this._wl) { await C.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url)); this._wl = true; } const n = new AudioWorkletNode(C, 'v12', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { seed } }); return { node: n, set: o => n.port.postMessage(o) }; }
    catch (e) { const v = new V12(C.sampleRate, seed), n = C.createScriptProcessor(1024, 1, 2); n.onaudioprocess = q => v.render(q.outputBuffer.getChannelData(0), q.outputBuffer.getChannelData(1)); return { node: n, set: o => v.set(o) }; }
  }
  score() { // slow minor pad and sub, played by the clock; ducks under the engine
    const C = this.ctx, g = this.mus = C.createGain(); g.gain.value = 0; const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = .8; lp.connect(g); g.connect(this.bus); g.connect(this.city); this.musLP = lp;
    this.pad = [0, 1, 2, 3].map(i => [-6, 5].map(d => { const o = C.createOscillator(); o.type = 'sawtooth'; o.detune.value = d + i; const v = C.createGain(); v.gain.value = .045; o.connect(v); v.connect(lp); o.start(); return o; })); this.sub = C.createOscillator(); this.sub.type = 'sine'; const sg = C.createGain(); sg.gain.value = .30; this.sub.connect(sg); sg.connect(g); this.sub.start(); this.bar = -1;
  }
  tick(level) { if (!this.ok) return; const t = this.ctx.currentTime, b = Math.floor(t / 4.6); if (b !== this.bar) { this.bar = b; const P = [[45, 52, 60, 64], [41, 53, 57, 64], [48, 55, 59, 64], [43, 50, 59, 62], [45, 57, 60, 67], [38, 53, 57, 60]][b % 6], hz = m => 440 * 2 ** ((m - 69) / 12); this.pad.forEach((o, i) => o.forEach(x => x.frequency.setTargetAtTime(hz(P[i]), t, .35))); this.sub.frequency.setTargetAtTime(hz(P[0] - 12), t, .06); } this.mus.gain.setTargetAtTime(this.music ? level : 0, t, .4); this.musLP.frequency.setTargetAtTime(420 + 300 * Math.sin(t * .21), t, .3); }
  setVol(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, .02); }
  shot(f0, f1, dur, vol, pan = 0, q = .8, type = 'bandpass') { if (!this.ok) return; const C = this.ctx, t = C.currentTime, s = C.createBufferSource(); s.buffer = this.nb; const b = C.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .25); g.gain.exponentialRampToValueAtTime(.001, t + dur); const p = C.createStereoPanner(); p.pan.value = pan; s.connect(b); b.connect(g); g.connect(p); p.connect(this.bus); s.start(t, Math.random() * 2); s.stop(t + dur + .05); }
  tone(f0, f1, dur, vol, type = 'sine') { if (!this.ok) return; const C = this.ctx, t = C.currentTime, o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = C.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + .02); }
  whoosh(pan) { this.shot(1500, 380, .42, .55, pan, .7); }
  crash(a) { this.shot(1800, 160, .55, 1.3 * a, 0, .5); this.tone(120, 32, .5, 1.1 * a); this.shot(5200, 2500, .7, .5 * a, .2, 2); }
  scrape() { this.shot(3200, 2400, .16, .35, 0, 1.5); }
  boom() { this.tone(92, 27, 2.6, 1.15); this.shot(260, 60, 1.6, .7, 0, .6, 'lowpass'); }
  beep(hi) { this.tone(hi ? 1320 : 660, hi ? 1318 : 659, hi ? .5 : .16, .22, 'triangle'); }
  bang(a, near = 1, rival = false) {
    if (!this.ok) return; (rival ? this.riv : this.eng).set({ bang: a });
    if (!rival && a * near > .75) { const t = this.ctx.currentTime, f = this.ear.frequency; f.cancelScheduledValues(t); f.setTargetAtTime(3800, t + .012, .012); f.setTargetAtTime(20000, t + .10, .22); // the world goes dull for a moment, like your ears did
      if (!this._ring || t - this._ring > 1.2) { this._ring = t; this.tone(5400, 5380, .9, .010); } }
  }
  frame(e) { // e: per-frame state from the game
    if (!this.ok) return; const t = this.ctx.currentTime, S = (p, v, k = .05) => p.setTargetAtTime(v, t, k);
    this.eng.set({ rpm: e.rpm * e.dop, load: e.load, cut: e.cut ? 1 : 0, roar: e.roar, gain: 1 }); S(this.engG.gain, .95 * e.gain, .03); S(this.engPan.pan, clamp(e.pan, -.8, .8), .03); S(this.engLP.frequency, clamp(20000 * e.gain, 900, 20000), .05);
    const r = e.rival; if (r) { this.riv.set({ rpm: r.rpm * r.dop, load: r.load, cut: 0, roar: r.roar, gain: 1 }); const d = r.dist; S(this.rivG.gain, 1.0 / (1 + (d / 7) ** 1.5)); S(this.rivPan.pan, r.pan); S(this.rivLP.frequency, clamp(14000 / (1 + d / 18), 500, 14000)); } else { S(this.rivG.gain, 0, .3); this.riv.set({ rpm: 900, load: 0, roar: 0 }); }
    const v = e.v / 90; S(this.wind.g, .30 * v * v * (e.tunnel ? .5 : 1)); S(this.wind.f, 260 + 900 * v); S(this.road.g, .55 * Math.min(1, v * 1.4)); S(this.wet.g, .16 * e.wet * Math.min(1.2, v * 1.5)); S(this.rain.g, .10 * e.rain * (e.tunnel ? 0 : 1)); S(this.skid.g, .40 * e.skid); S(this.tunG, e.tunnel ? .55 : 0, .12); S(this.cityG, e.tunnel ? .1 : .10 + .22 * e.city, .3);
  }
}
