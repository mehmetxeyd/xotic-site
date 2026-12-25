// Mix: V12 synth(s) + road, wind, rain, traffic, crashes -> echo of the place you are in -> limiter. Music and signals join after the echo.
// It is meant to feel violently loud; the limiter at the end keeps the actual output bounded whatever happens upstream.
import { V12 } from './engine-worklet.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Audio {
  constructor() { this.ok = false; this.vol = 1; this.kind = 'v12'; this.music = true; this.on = true; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); C.resume();
    const G = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, F = (t, f, q, to) => { const b = C.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
    this.out = G(this.vol, C.destination); this.an = C.createAnalyser(); this.an.fftSize = 1024;
    try { await C.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url)); this._wl = true; const D = this.desk = new AudioWorkletNode(C, 'desk', { numberOfInputs: 3, outputChannelCount: [2] }); D.connect(this.out); D.connect(this.an); this.bus = G(1); this.bus.connect(D, 0, 0); this.dry = G(1); this.dry.connect(D, 0, 1); } catch { this.plain(G); }
    // engines
    this.eng = await this.voice(1); this.riv = await this.voice(5);
    this.duck = G(1, this.bus); this.engG = G(.95, this.duck); this.engPan = C.createStereoPanner(); this.engLP = F('lowpass', 20000, .3, this.engPan); this.eng.node.connect(this.engLP); this.engPan.connect(this.engG); if (this.desk) this.eng.node.connect(G(.95)).connect(this.desk, 0, 2);
    this.rivPan = C.createStereoPanner(); this.rivG = G(0, this.rivPan); this.rivLP = F('lowpass', 9000, .3, this.rivG); this.riv.node.connect(this.rivLP); this.rivPan.connect(this.bus);
    // noise beds
    const nb = C.createBuffer(2, C.sampleRate * 3, C.sampleRate); for (let c = 0; c < 2; c++) { const d = nb.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } this.nb = nb;
    this.amb = G(1, this.bus); // road, wind and rain
    const bed = (chain) => { const s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = .9 + Math.random() * .2; const g = G(0, this.amb); let to = g; for (const [t, f, q] of chain.reverse()) to = F(t, f, q, to); s.connect(to); s.start(); return { g: g.gain, f: to.frequency }; };
    this.wind = bed([['bandpass', 500, .5], ['lowpass', 2600, .3]]); this.road = bed([['lowpass', 190, .5]]); this.wet = bed([['highpass', 2300, .4], ['lowpass', 8500, .3]]); this.rain = bed([['highpass', 1500, .3], ['lowpass', 7000, .3]]); this.skid = bed([['bandpass', 1050, 5]]); this.grind = bed([['bandpass', 2700, 1.1]]); this.score();
    this.ok = true; this.setEngine(this.kind); this.load();
  }
  async load() { // the crashes: real metal, wood and doors, layered beforehand into four big hits and four side swipes
    const get = async n => { try { const r = await fetch(new URL(`../snd/${n}.mp3`, import.meta.url)); if (!r.ok) return null; const b = await this.ctx.decodeAudioData(await r.arrayBuffer()), d = b.getChannelData(0); let i = 0; while (i < d.length - 1 && Math.abs(d[i]) < .02) i++; return { b, at: Math.max(0, i / b.sampleRate - .001) }; } catch { return null; } }; // mp3 starts with a little silence: skip it, or the hit lands late
    const all = await Promise.all(['hit', 'swipe'].map(k => Promise.all([1, 2, 3, 4].map(i => get(k + i))))); this.hits = all.map(l => l.filter(Boolean)); this.last = [-1, -1];
  }
  sleep() { const C = this.ctx; if (!C) return; this.out.gain.setTargetAtTime(0, C.currentTime, .025); clearTimeout(this.zz); this.zz = setTimeout(() => C.suspend(), 160); } // fade out first: a sound that is cut off clicks
  wake() { const C = this.ctx; if (!C) return; clearTimeout(this.zz); C.resume(); this.out.gain.cancelScheduledValues(C.currentTime); this.out.gain.setTargetAtTime(this.vol, C.currentTime, .06); }
  plain(G) { // no AudioWorklet here: a simple limiter, no echo
    const C = this.ctx, lim = C.createDynamicsCompressor(); Object.entries({ threshold: -6, knee: 3, ratio: 20, attack: .002, release: .12 }).forEach(([k, v]) => lim[k].value = v); lim.connect(this.out); lim.connect(this.an); this.bus = this.dry = G(.8, lim);
  }
  async voice(seed) {
    const C = this.ctx;
    try { if (!this._wl) throw 0; const n = new AudioWorkletNode(C, 'v12', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2], processorOptions: { seed } }); return { node: n, set: o => n.port.postMessage(o) }; }
    catch (e) { const v = new V12(C.sampleRate, seed), n = C.createScriptProcessor(1024, 1, 2); n.onaudioprocess = q => v.render(q.outputBuffer.getChannelData(0), q.outputBuffer.getChannelData(1)); return { node: n, set: o => v.set(o) }; }
  }
  score() { // slow minor pad and sub, played by the clock; ducks under the engine
    const C = this.ctx, g = this.mus = C.createGain(); g.gain.value = 0; const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = .8; lp.connect(g); g.connect(this.dry); this.musLP = lp;
    this.pad = [0, 1, 2, 3].map(i => [-6, 5].map(d => { const o = C.createOscillator(); o.type = 'sawtooth'; o.detune.value = d + i; const v = C.createGain(); v.gain.value = .045; o.connect(v); v.connect(lp); o.start(); return o; })); this.sub = C.createOscillator(); this.sub.type = 'sine'; const sg = C.createGain(); sg.gain.value = .30; this.sub.connect(sg); sg.connect(g); this.sub.start(); this.bar = -1;
  }
  tick(level) { if (!this.ok) return; const t = this.ctx.currentTime, b = Math.floor(t / 4.6); if (b !== this.bar) { this.bar = b; const P = [[45, 52, 60, 64], [41, 53, 57, 64], [48, 55, 59, 64], [43, 50, 59, 62], [45, 57, 60, 67], [38, 53, 57, 60]][b % 6], hz = m => 440 * 2 ** ((m - 69) / 12); this.pad.forEach((o, i) => o.forEach(x => x.frequency.setTargetAtTime(hz(P[i]), t, .35))); this.sub.frequency.setTargetAtTime(hz(P[0] - 12), t, .06); } this.mus.gain.setTargetAtTime(this.music ? level : 0, t, .4); this.musLP.frequency.setTargetAtTime(420 + 300 * Math.sin(t * .21), t, .3); }
  setEngine(k) { this.kind = k; if (this.ok) { this.eng.set({ engine: k }); this.desk?.port.postMessage({ drive: { v8: 1.85, sv: 3.0 }[k] ?? 2.2 }); this.amb.gain.setTargetAtTime({ v8: .35, sv: .6 }[k] ?? 1, this.ctx.currentTime, .06); /* the V8 falls nearly silent between two blips, hiss would fill that */ } }
  setVol(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, .02); }
  shot(f0, f1, dur, vol, pan = 0, q = .8, type = 'bandpass') { if (!this.ok) return; const C = this.ctx, t = C.currentTime, s = C.createBufferSource(); s.buffer = this.nb; const b = C.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .25); g.gain.exponentialRampToValueAtTime(.001, t + dur); const p = C.createStereoPanner(); p.pan.value = pan; s.connect(b); b.connect(g); g.connect(p); p.connect(this.bus); s.start(t, Math.random() * 2); s.stop(t + dur + .05); }
  tone(f0, f1, dur, vol, type = 'sine', to = this.bus) { if (!this.ok) return; const C = this.ctx, t = C.currentTime, o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = C.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(to); o.start(t); o.stop(t + dur + .02); }
  whoosh(pan) { this.shot(1500, 380, .42, .55, pan, .7); }
  crash(a, hard = a > .45, pan = 0) {
    if (!this.ok) return; const C = this.ctx, t = C.currentTime, k = hard ? 0 : 1, B = this.hits?.[k] || [], g = hard ? 1 + .8 * Math.min(1, a) : .28 + .60 * a; let i = 0;
    if (B.length) { do i = Math.floor(Math.random() * B.length); while (B.length > 1 && i === this.last[k]); this.last[k] = i; const s = C.createBufferSource(), v = C.createGain(), p = C.createStereoPanner(); s.buffer = B[i].b; s.playbackRate.value = .95 + .10 * Math.random(); v.gain.value = g; p.pan.value = clamp(pan, -.5, .5); s.connect(v); v.connect(p); p.connect(this.bus); s.start(t, B[i].at); }
    else { this.shot(1800, 160, .55, 1.3 * a, 0, .5); this.tone(120, 32, .5, 1.1 * a); } // the files have not arrived yet
    const d = this.duck.gain; d.cancelScheduledValues(t); d.setTargetAtTime(hard ? .07 : .55, t, hard ? .006 : .014); d.setTargetAtTime(1, t + (hard ? .28 : .08), hard ? .32 : .16); // the engine steps back for the hit and swells up again behind it
  }
  scrape(a = .3) { if (!this.ok) return; const t = this.ctx.currentTime, g = this.grind.g; g.cancelScheduledValues(t); g.setTargetAtTime(.30 + .35 * a, t, .012); g.setTargetAtTime(0, t + .15, .07); } // one long grind for as long as the metal touches
  boom() { this.tone(92, 27, 2.6, 1.15); this.shot(260, 60, 1.6, .7, 0, .6, 'lowpass'); }
  beep(hi) { this.tone(hi ? 1320 : 660, hi ? 1318 : 659, hi ? .5 : .16, .22, 'triangle', this.dry); }
  bang(a, near = 1, rival = false) {
    if (!this.ok) return; (rival ? this.riv : this.eng).set({ bang: a });
  }
  frame(e) { // e: per-frame state from the game
    if (!this.ok) return; const t = this.ctx.currentTime, S = (p, v, k = .05) => p.setTargetAtTime(v, t, k);
    // a standing start. stage: launch control holds the revs. dip: the clutch bites. hit: the scream off the line. shut: the flaps in the exhaust have not opened yet
    const hit = e.hit || 0, stage = e.stage || 0, dip = e.dip || 0, shut = e.shut || 0; this.eng.set({ rpm: e.rpm * e.dop, load: e.load, cut: e.cut ? 1 : 0, roar: e.roar + .35 * hit, lim: Math.max(e.lim || 0, .35 * hit), hit, stage, scream: e.scream || 0, spd: e.v, gain: 1 }); S(this.engG.gain, .95 * e.gain * (1 - .30 * stage) * (1 + .6 * hit) * (1 - .72 * dip) * (1 - .40 * shut), hit > .5 || dip ? .010 : .03);
    const op = Math.round(hit * 20) / 20; if (this.desk && op !== (this._op || 0)) this.desk.port.postMessage({ open: this._op = op });
    S(this.engPan.pan, clamp(e.pan, -.8, .8), .03); S(this.engLP.frequency, clamp(20000 * e.gain * (1 - .80 * dip) * (1 - .88 * shut), 900, 20000), hit > .5 || dip ? .012 : .04);
    const r = e.rival; if (r) { this.riv.set({ rpm: r.rpm * r.dop, load: r.load, cut: 0, roar: r.roar, gain: 1 }); const d = r.dist; S(this.rivG.gain, 1.0 / (1 + (d / 7) ** 1.5)); S(this.rivPan.pan, r.pan); S(this.rivLP.frequency, clamp(14000 / (1 + d / 18), 500, 14000)); } else { S(this.rivG.gain, 0, .3); this.riv.set({ rpm: 900, load: 0, roar: 0 }); }
    const v = e.v / 90; S(this.wind.g, .30 * v * v * (e.tunnel ? .5 : 1)); S(this.wind.f, 260 + 900 * v); S(this.road.g, .34 * Math.min(1, v * 1.4)); S(this.wet.g, .16 * e.wet * Math.min(1.2, v * 1.5)); S(this.rain.g, .10 * e.rain * (e.tunnel ? 0 : 1)); S(this.skid.g, .40 * e.skid); const tun = e.tunnel ? 1 : 0, city = Math.round(e.city * 10) / 10; if (this.desk && (tun !== this._tun || city !== this._city)) this.desk.port.postMessage({ tun: this._tun = tun, city: this._city = city });
  }
}
