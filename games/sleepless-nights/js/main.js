import * as T from './vendor/three.module.min.js';
import { Path, ZONES, WRAP } from './path.js';
import { makeTextures } from './textures.js';
import { makeGround } from './ground.js';
import { makeSky, MOODS } from './sky.js';
import { Car, PAINT, Traffic } from './car.js';
import { Props } from './props.js';
import { Flame, Water, makeRain, Sprites, Sparks, Shadows } from './fx.js';
import { Post } from './post.js';
import { Audio } from './audio.js';
import { Game, clamp, lerp, damp, REDLINE, RAIL } from './game.js';
import { Film } from './film.js';
import { UI } from './ui.js';
import { Net } from './net.js';

const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), V4 = (x = 0, y = 0, z = 0, w = 0) => new T.Vector4(x, y, z, w), val = v => ({ value: v });
const U = { uVP: val(new T.Matrix4()), uMir: val(1), uMirF: val(0), uPath: val(null), uPathS: val(0), uZone: val(null), uZoneS: val(0), uS0: val(0), uT: val(0), uFrame: val(0), uCamR: val(V3()), uCX: val(V3()), uCY: val(V3()), uCZ: val(V3()), uRes: val(new T.Vector2(1, 1)),
  uSkyTop: val(V3()), uSkyMid: val(V3()), uSkyHor: val(V3()), uMoonW: val(V3(-.46, .40, -.79).normalize()), uMoonC: val(V3()), uAurC: val(V3(1, 1, 1)), uSkyP: val(V4()), uCity: val(1), uTunnelIn: val(0), uNoise: val(null), uVol: val(null),
  uPL: val(Array.from({ length: 8 }, () => V4(0, -50, 0, 1))), uPLC: val(Array.from({ length: 8 }, () => V3())), uHead: val(V4()), uHeadC: val(V3()), uMoonR: val(V3(0, 1, 0)), uAmb: val(V3()), uAmbG: val(V3()), uHeading: val(0),
  uShadow: val(null), uShadowC: val(null), uShut: val(0), uDepth: val(null), uShM: val([0, 1, 2].map(() => new T.Matrix4())), uShS: val(V4()), uShK: val(V4(-1, -1, 0, 0)), uAsph: val(null), uConc: val(null), uRefl: val(null), uSim: val(null), uSimO: val(V4()), uRain: val(0), uCA: val(Array.from({ length: 4 }, () => V4(0, -999, 0, 1))), uTun: val(V4(-9, -9, -9, -9)), uDrops: val(null), uSigns: val(null), uWet: val(1), uQ: val(26) };

const QUAL = { low: { dpr: .75, msaa: 0, refl: .34, vol: 4, steps: 8, fl: 16 }, medium: { dpr: 1, msaa: 2, refl: .45, vol: 3.2, steps: 12, fl: 22 }, high: { dpr: 1.25, msaa: 2, refl: .5, vol: 3, steps: 14, fl: 28 }, ultra: { dpr: 2, msaa: 4, refl: .66, vol: 2.4, steps: 20, fl: 36 } }, TIERS = ['low', 'medium', 'high', 'ultra'];

export class App {
  constructor() {
    this.canvas = document.getElementById('view'); this.ui = new UI(this); this.state = 'load'; this.keys = {}; this.inp = { thr: 0, brk: 0, steer: 0, boost: false, hand: false, up: false, dn: false, manual: false }; this.camMode = 0; this.orbit = { x: 0, y: 0, t: 0 }; this.scale = 1; this.tier = matchMedia('(pointer:coarse)').matches ? 'low' : 'high'; this.autoQ = true; this.ft = 16; this.slow = 0; this.fast = 0; this.exp = 1; this.flash = 0; this.mood = null; this.sprayT = 0; this.prevVP = new T.Matrix4(); this.rainFall = V3(); this.time = 0; this.cam = { p: V3(1.5, 1, -6), t: V3(0, .8, 4), fov: 60, roll: 0 }; this.lag = { x: 0, h: 0 }; this.others = []; this.net = new Net(this);
    try { const s = JSON.parse(localStorage.getItem('sn-set') || '{}'); if (s.tier) { this.autoQ = s.autoQ !== false; if (!this.autoQ || s.v > 2) this.tier = s.tier; } this.set0 = s; } catch { this.set0 = {}; }
  }
  async boot() {
    const step = async (f, l) => { this.ui.progress(f, l); await new Promise(r => setTimeout(r, 16)); };
    try { this.r = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch (e) { this.ui.fail('This game needs WebGL 2, and this browser would not start it. Try Chrome, Edge or Firefox on a computer.'); return; }
    const r = this.r; r.autoClear = true; r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.NoToneMapping; r.setClearColor(0, 1); r.debug.checkShaderErrors = !!window.SN_DEBUG;
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ui.fail('The graphics driver dropped the game. Reload the page to carry on.'); });
    await step(.08, 'Loading type'); await Promise.race([Promise.all([document.fonts.load('600 40px "Saira Extra Condensed"'), document.fonts.load('italic 700 40px "Saira Extra Condensed"')]).catch(() => {}), new Promise(q => setTimeout(q, 1500))]);
    await step(.18, 'Pouring asphalt'); const tx = makeTextures(r); U.uNoise.value = tx.noise; U.uAsph.value = tx.asphalt; U.uConc.value = tx.concrete; U.uDrops.value = tx.drops; U.uVol.value = tx.vol; U.uSigns.value = tx.signs;
    await step(.36, 'Laying out the road'); this.path = new Path(7); U.uPath.value = this.path.tex; U.uZone.value = this.path.ztex; this.game = new Game(this.path);
    const sc = this.scene = new T.Scene(), late = this.late = new T.Scene(); sc.matrixWorldAutoUpdate = true; this.dummy = new T.Camera(); this.ground = makeGround(U, sc); this.sky = makeSky(U, sc);
    await step(.52, 'Rolling the cars out'); this.car = new Car(U, sc, { plate: 12 }); this.rcar = new Car(U, sc, { plate: 13, accent: [.45, .01, .015], paint: [.0052, .0046, .0060] }); this.rcar.root.visible = false;
    this.fleet = { sedan: new Traffic(U, sc, 'sedan', 40), suv: new Traffic(U, sc, 'suv', 40), truck: new Traffic(U, sc, 'truck', 24) };
    await step(.66, 'Lighting the city'); this.props = new Props(U, sc, this.path); this.fl = new Flame(U, sc); this.rfl = new Flame(U, sc); this.halo = new Sprites(U, sc, 520, false); this.decal = new Sprites(U, sc, 300, true); this.sparks = new Sparks(U, late); this.rain = makeRain(U, late); this.water = new Water(r, U); this.shadows = new Shadows(r, U); this.post = new Post(r, U); this.audio = new Audio(); this.film = null;
    if (this.set0.vol !== undefined) this.audio.vol = this.set0.vol === .8 && !this.set0.v ? 1 : this.set0.vol; /* .8 was the old untouched default */ if (this.set0.eng !== 'v12' && Object.hasOwn(PAINT, this.set0.eng ?? '')) this.setCar(this.set0.eng); if (this.set0.music === false) this.audio.music = false; if (this.set0.manual) this.inp.manual = true;
    this.input(); this.net.init(); this.resize(true); addEventListener('resize', () => this.resize()); await step(.82, 'Compiling the night'); await Promise.race([Promise.all([sc, late].map(s => r.compileAsync(s, this.dummy))).catch(() => {}), new Promise(q => setTimeout(q, 25000))]);
    this.state = 'poster'; this.path.update(this.game.p.S); this.ui.show('poster'); this.tick(1 / 60); this.warm(); this.render(); await step(1, 'Ready'); this.ui.ready();
    this.last = performance.now(); if (!window.SN_MANUAL) requestAnimationFrame(t => this.loop(t));
  }
  makeCar() { const car = new Car(U, this.scene, { plate: 13 + Math.floor(Math.random() * 3) }), fl = new Flame(U, this.scene); fl.mesh.visible = false; return { car, fl }; }
  warm() { // draw every material once while the loading bar is up, so no district makes the first drive stutter
    this.r.setRenderTarget(this.shadows.rt); this.r.clear(); const was = new Map(), all = o => { was.set(o, o.visible); o.visible = o !== this.ground.road; }; this.scene.traverse(all); this.late.traverse(all); this.r.setRenderTarget(this.post.rtR); this.r.clear(); this.r.render(this.scene, this.dummy); this.ground.road.visible = true; this.r.setRenderTarget(this.post.rt); this.r.clear(); this.r.render(this.scene, this.dummy); this.r.setRenderTarget(this.post.rtB); this.r.render(this.late, this.dummy); was.forEach((v, o) => { o.visible = v; });
  }
  setCar(k) { this.audio.setEngine(k); this.car.paint(PAINT[k]); }
  saveSet() { try { localStorage.setItem('sn-set', JSON.stringify({ v: 3, tier: this.tier, autoQ: this.autoQ, vol: this.audio.vol, eng: this.audio.kind, music: this.audio.music, manual: this.inp.manual })); } catch {} }
  setTier(t) { this.autoQ = t === 'auto'; this.fails = 0; if (t !== 'auto') { this.tier = t; this.scale = 1; } this.resize(true); this.saveSet(); }
  resize(force) {
    const q = QUAL[this.tier], d = Math.min(devicePixelRatio || 1, q.dpr) * this.scale, w = Math.max(320, Math.round(innerWidth * d)) & ~1, h = Math.max(180, Math.round(innerHeight * d)) & ~1; if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setPixelRatio(1); this.r.setSize(w, h, false); U.uRes.value.set(w, h); U.uQ.value = q.fl; this.post.size(w, h, q);
    this.reflRes = new T.Vector2(this.post.rtR.width, this.post.rtR.height); this.ui.resize?.();
  }
  adapt(ms) { // keep it smooth: watch the frame time, give up resolution first, then effects, and take them back when there is room
    this.ft += (ms - this.ft) * .05; if (!this.autoQ || document.hidden || this.state === 'pause') return; this.since = (this.since || 0) + ms;
    if (this.ft > 19.5) this.slow += ms; else this.slow = Math.max(0, this.slow - ms * 2);
    if (this.ft < 17.6) this.fast += ms; else this.fast = Math.max(0, this.fast - ms * 3); // a screen that ticks 60 times a second never shows more than "in time", so the only way to know whether there is room is to try
    const i = TIERS.indexOf(this.tier), step = () => { this.ft = 16; this.slow = this.fast = this.since = 0; this.resize(true); };
    if (this.slow > 900) {
      const c = this.climbed; this.climbed = null; if (c && this.since < 15000) { this.fails = (this.fails || 0) + 1; [this.tier, this.scale] = c; step(); return; } // that step up was too much: go back to what ran well, wait much longer before the next try, and after three leave it
      if (this.scale > .72) this.scale -= .14; else if (i > 0) { this.tier = TIERS[i - 1]; this.scale = 1; } else if (this.scale > .5) this.scale -= .1; else { this.slow = 0; return; } step();
    } else if (this.fast > 5000 * 5 ** (this.fails || 0) && (this.fails || 0) < 3 && (this.scale < .99 || i < TIERS.indexOf('high'))) { this.climbed = [this.tier, this.scale]; if (this.scale < .99) this.scale = Math.min(1, this.scale + .14); else { this.tier = TIERS[i + 1]; this.scale = .86; } step(); }
  }
  input() {
    const K = this.keys; addEventListener('keydown', e => { if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; } if (e.target.matches?.('input,select')) return; K[e.code] = 1; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.key(e.code); });
    addEventListener('keyup', e => { K[e.code] = 0; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; if (this.state === 'drive' && !this.net.on) this.pause(true); }); document.addEventListener('visibilitychange', () => { if (this.net.on) this.net.send(document.hidden); });
    const c = this.canvas; c.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { this.drag = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); } }); c.addEventListener('pointermove', e => { if (!this.drag) return; this.orbit.x += (e.clientX - this.drag[0]) * .005; this.orbit.y = clamp(this.orbit.y + (e.clientY - this.drag[1]) * .003, -.25, .9); this.orbit.t = 1.6; this.drag = [e.clientX, e.clientY]; }); c.addEventListener('pointerup', () => { this.drag = null; });
  }
  key(k) {
    if (this.state === 'film' && k !== 'KeyM') { this.toGrid(); return; } if (this.state === 'poster' && (k === 'Enter' || k === 'Space')) { this.ui.start(); return; }
    if (k === 'Escape' || k === 'KeyP') { if (this.state === 'pause') this.pause(false); else if (this.state === 'drive' || this.state === 'grid') this.pause(true); } if (k === 'KeyC') this.camMode = (this.camMode + 1) % 5; if (this.net.on && this.state === 'drive') { if (k === 'KeyX') this.toggleContact(); if (k === 'KeyR') this.newRace(); if (k === 'KeyJ') this.catchUp(); } if (k === 'KeyM') { this.audio.music = !this.audio.music; this.ui.sync(); } if (k === 'KeyH') this.ui.toggleHud(); if (k === 'KeyE') this.inp.up = true; if (k === 'KeyQ') this.inp.dn = true; if (k === 'KeyT') { this.inp.manual = !this.inp.manual; this.ui.note(this.inp.manual ? 'Manual gearbox' : 'Automatic gearbox', 'Q down, E up'); this.ui.sync(); }
  }
  read() {
    const K = this.keys, i = this.inp, t = this.ui.touch; let thr = K.KeyW || K.ArrowUp ? 1 : 0, brk = K.KeyS || K.ArrowDown ? 1 : 0, st = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), bo = !!(K.ShiftLeft || K.ShiftRight || K.KeyF), ha = !!K.Space;
    if (t.on) { thr = t.brk ? 0 : 1; brk = t.brk ? 1 : 0; st = t.steer || st; bo = bo || t.boost; }
    const g = navigator.getGamepads?.()?.[0]; if (g) { const ax = Math.abs(g.axes[0]) > .12 ? g.axes[0] : 0; if (ax) st = ax; const B = n => g.buttons[n]?.value || 0; thr = Math.max(thr, B(7)); brk = Math.max(brk, B(6)); bo = bo || B(0) > .5; ha = ha || B(1) > .5; if (B(5) > .5 && !this._gu) i.up = true; this._gu = B(5) > .5; if (B(4) > .5 && !this._gd) i.dn = true; this._gd = B(4) > .5; if (B(3) > .5 && !this._gc) this.key('KeyC'); this._gc = B(3) > .5; }
    i.thr = thr; i.brk = brk; i.steer = st; i.boost = bo; i.hand = ha; return i;
  }
  pause(on) { if (on) { this.resume = this.state; this.state = 'pause'; this.ui.show('pause'); this.audio.sleep(); if (this.net.on) this.net.send(true); } else { this.state = this.resume; this.ui.show(this.state); this.audio.wake(); this.last = performance.now(); } }
  // ---- multiplayer
  land() { this.camInit = true; this._oo = null; this._mbOff = true; this.water.os = null; this.lag.x = this.game.p.x; this.lag.y = 0; this._pd = this._rd = undefined; }
  async goOnline() {
    if (this.joining || this.net.on) return; if (this.net.open) { this.joining = true; await this.net.open(); this.joining = false; }
    this.film = null; const g = this.game; this.net.join(); const L = this.net.drivers(); g.rival = g.race = null; this.fadeIn = 0; this.flash = 0;
    if (L.length) { g.reset(1000); g.shared = this.net.clock(); g.traffic = []; g.peers = L; const q = L.sort((a, b) => b.S - a.S)[0]; g.jump(Math.max(1000, q.S - 45), this.freeLane(q), Math.max(20, q.v)); g.start = g.p.S; g.dist = 0; this.land(); this.state = 'drive'; this.ui.show('drive'); this.ui.note(`${L.length === 1 ? L[0].name + ' is' : L.length + ' drivers are'} on this road`, 'You are right behind them'); }
    else { this.toGrid(); this.ui.note('You are first out', 'Anyone who joins appears on your road'); }
  }
  goOffline() { if (!this.net.on) return; this.net.leave(); this.game.race = null; this.game.fillTraffic(this.game.p.S + 170); this.game.nextRival = this.game.p.S + 600; }
  freeLane(q) { return [0, 3.6, -3.6, 7.2, -7.2].find(x => Math.abs(x - q.x) > 2.6 && !this.net.drivers().some(o => o !== q && Math.abs(o.x - x) < 2.4 && Math.abs(o.S - q.S) < 60)) ?? 0; }
  toggleContact() { const g = this.game; g.contact = !g.contact; this.net.sendT = 0; this.ui.net(); this.ui.note(g.contact ? 'Contact on' : 'Contact off', g.contact ? 'You can hit drivers who have it on too' : 'Everyone passes straight through you'); }
  catchUp() { const p = this.game.p, L = this.net.drivers().filter(q => q.S > p.S + 25).sort((a, b) => a.S - b.S); if (this.game.race?.mp) return; if (!L.length) { this.ui.note('Nobody ahead of you', ''); return; } const q = L[0]; this.game.jump(q.S - 32, this.freeLane(q), Math.max(20, q.v)); this.land(); this.fadeIn = .2; this.ui.note(`Behind ${q.name}`, ''); }
  newRace() { const g = this.game; if (g.race?.mp && g.race.state !== 'done') return; const id = Math.random().toString(36).slice(2, 9); this.net.raceSeen.add(id); this.joinRace({ id, s0: Math.ceil(g.p.S / 20) * 20 + 40, len: 3000, left: 6.5, by: null }); }
  joinRace(r) { // everybody lines up by label, so all screens agree on the grid
    const g = this.game, L = this.net.drivers(), ids = [...L.map(q => q.id), this.net.id ?? '~'].sort(), i = Math.max(0, ids.indexOf(this.net.id ?? '~')); g.rival = null; this.film = null; const s0 = Math.max(0, r.s0);
    g.race = { state: 'grid', mp: true, id: r.id, s0, len: r.len, end: s0 + r.len, T0: g.shared + r.left, fin: 0, t: 0 }; g.jump(s0 - 9 * Math.floor(i / 4), [3.6, 0, -3.6, 7.2][i % 4], 0); g.traffic = []; g.eng.gear = 1; this.cd = r.left; this.lastBeep = 9; this.state = 'grid'; this.land(); this.fadeIn = 0; this.ui.show('grid'); this.net.sendT = 0; this.ui.note(r.by ? `${r.by} called a race` : 'Race called', `${(r.len / 1000).toFixed(0)} km from the green light`);
  }
  standing() { // place in the current online race: finishers by time, everyone else by distance
    const g = this.game, r = g.race; if (!r?.mp) return null; const all = this.net.drivers().filter(q => q.race?.id === r.id).map(q => ({ q, name: q.name, S: q.S, fin: q.race.fin })); all.push({ me: true, name: this.net.name, S: g.p.S, fin: r.fin }); all.sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.S - a.S)); return { all, pos: all.findIndex(a => a.me) + 1, n: all.length };
  }

  startFilm() { this.goOffline(); this.film = new Film(); this.state = 'film'; const g = this.game; g.reset(-150); g.p.v = 74; for (let i = 0; i < 8; i++) g.spawn(g.traffic, 0); g.traffic.forEach((c, i) => { c.S = -60 + i * 44; }); g.p.x = -3.6; for (const c of g.traffic) { c.lane = c.lane & 1 ? 0 : 4; c.x = c.tx = c.lane ? 7.2 : -7.2; c.chg = 99; if (c.kind === 'truck') c.kind = 'sedan'; } g.rival = g.race = null; this.camInit = true; this.ui.show('film'); }
  toGrid() { this.film = null; this.state = 'grid'; this.cd = 5.2; this.lastBeep = 9; const g = this.game; g.shared = this.net.on ? this.net.clock() : null; g.race = null; g.reset(1000); g.startRace(true); this.land(); if (this.net.on) { g.traffic = []; g.race.s0 = g.p.S; g.race.T0 = g.shared + this.cd; } this.camInit = true; this.flash = 0; this.ui.show('grid'); this.fadeIn = 0; }
  loop(now) { requestAnimationFrame(t => this.loop(t)); const ms = now - this.last; this.last = now; if (this.state === 'pause') return; this.adapt(Math.min(ms, 100));
    // reported frame times wobble by a millisecond or two although the screen ticks evenly. The world moves by the evened-out time, and what that leaves over is worked in bit by bit
    const m = Math.min(ms, 50); this.sm = this.sm === undefined || Math.abs(m - this.sm) > 6 ? m : this.sm + (m - this.sm) * .08; this.owe = clamp((this.owe || 0) + m, 0, 60); const d = clamp(this.sm + (this.owe - this.sm) * .10, 1, 50); this.owe -= d; this.tick(d / 1000); this.render(); }

  tick(dt) {
    const g = this.game, p = g.p, e = g.eng, P = this.path, inp = this.read(); this.time += dt; U.uT.value += dt; U.uFrame.value = (U.uFrame.value + 1) % 64; let F = null, drive = this.state === 'drive', burn = 0;
    if (this.state === 'film') {
      F = this.film.update(dt); if (F.black && !this._blk) { this._blk = true; this.audio.boom(); this.ui.title(); } if (!F.black) this._blk = false; if (F.done) { this.toGrid(); F = null; }
      else { p.v = 74; p.S += p.v * dt; p.spin += p.v * dt; p.x = -3.6 + Math.sin(this.film.t * .5) * .25; p.yaw = Math.cos(this.film.t * .5) * .002; e.rpm = F.rpm; e.load = F.black ? 0 : F.load; g.zone = P.zoneAt(p.S); g.moveTraffic(dt, false); for (const v of F.ev) this.bang(v); burn = F.burn; if (F.cut && F.shot > 0) this.audio.tone(70, 38, .5, .30); }
    }
    if (this.state === 'poster') { inp.thr = 0; g.update(dt, { thr: 0, brk: 0, steer: 0 }, false); }
    if (this.net.on) this.net.update(dt);
    if (this.state === 'grid') { this.cd -= dt; g.update(dt, inp, false); const n = Math.ceil(this.cd); if (n < this.lastBeep && n <= 3 && n >= 1) this.audio.beep(false); this.lastBeep = n; this.ui.lights(this.cd); if (this.cd <= 0) { this.audio.beep(true); this.state = 'drive'; this.ui.show('drive'); if (!g.race?.mp) g.start = p.S; g.go(); drive = true; } }
    if (drive) { g.update(dt, inp, true); if (p.boost) burn = Math.max(burn, 1.05); }
    inp.up = inp.dn = false; const z = g.zone || P.zoneAt(p.S);
    if (!F) for (const a of e.events) this.bang(a);
    for (const v of g.events) this.event(v); g.events.length = 0;
    P.update(p.S); const Sm = ((p.S % WRAP) + WRAP) % WRAP; U.uS0.value = Sm; U.uPathS.value = P.S0; U.uZoneS.value = P.zoneS; const o = P.at(p.S, this._o ||= {}); U.uHeading.value = o.h;
    // ---- cars
    const c = this.car; c.x = p.x; c.yaw = p.yaw + p.slip; c.roll = p.roll - o.b * 0; c.pitch = p.pitch; c.steer = clamp(p.steer * .30 / (1 + p.v * .02) - p.slip * .8, -.5, .5); c.spin = p.spin; c.heave = Math.sin(this.time * 31) * .0016 * Math.min(1, p.v / 40) + (e.rpm > 900 ? Math.sin(this.time * 90) * .0008 * e.load : 0); c.place(0);
    const brk = (p.brake > .1 || this.state === 'grid' || this.state === 'poster' || (F && F.load < .12)) ? 1 : 0; this.brkL = damp(this.brkL || 0, brk, 30, dt); c.u.uLamp.value.set(1, this.brkL, 1, 1); this.heat = damp(this.heat || 0, clamp(e.load * e.rpm / 8000 + this.fl.level * .6, 0, 1.1), 1.2, dt); this.disc = damp(this.disc || 0, p.brake > .5 && p.v > 40 ? 1 : 0, .8, dt); c.u.uHot.value.set(this.heat, this.disc, this.fl.level, 0);
    const L = this.others = []; if (g.rival) L.push({ r: g.rival, car: this.rcar, fl: this.rfl }); if (this.net.on) for (const q of g.peers) if (q.car) L.push({ r: q, car: q.car, fl: q.fl }); this.rcar.root.visible = !!g.rival; if (!g.rival) this.rfl.sus = 0; this.N = null; let nd = 1e9; for (const E of L) { const d = Math.abs(E.r.S - p.S); if (d < nd) { nd = d; this.N = E; } }
    for (const E of L) { const r = E.r, fl = E.fl, q = E.car; q.x = r.x; q.yaw = r.yaw; q.steer = r.steer; q.spin = r.spin; const rel = r.S - p.S; q.place(rel); q.lod(Math.abs(rel) > 34); q.u.uLamp.value.set(1, r.brk ?? (r.v < 1 || r.thr === 0 ? 1 : 0), 1, 1); q.u.uHot.value.set(.6, 0, fl.level, 0); fl.sus = damp(fl.sus, r.flame ?? (r.boost > 0 ? .95 : 0), 14, dt); for (const a of r.eng.events) { fl.bang(a); if (E === this.N) this.audio.bang(a, 0, true); } if (r.id) r.eng.events.length = 0; }
    const r = this.N?.r;
    this.fl.sus = damp(this.fl.sus, burn, 26, dt); this.spin(dt, p, r);
    this.camera(dt, F, o, z); this.lights(dt, z, o, F); this.fill(dt, z); this.sound(dt, z, F, r); this.ui.frame(this, dt);
    this.fl.update(dt, c, 0, this.cam.p, p.v); for (const E of L) E.fl.update(dt, E.car, 0, this.cam.p, E.r.v); if (!g.rival) this.rfl.mesh.visible = false; this.fl.len.value = F ? 1 : .66; this.sparks.vs = p.v; this.sparks.update(dt, p.S); this.props.update(p.S);
  }
  spin() {}
  bang(a) { this.net.bang = [this.net.bang[0] + 1, Math.round(a * 100) / 100]; this.fl.bang(a); this.audio.bang(a, this.near || 1); if (a > .6 && this.state !== 'film') this.game.p.shake = Math.max(this.game.p.shake, a * .10); }
  event(v) { const p = this.game.p, A = this.audio; if (v.t === 'near') { A.whoosh(v.side * .7); this.ui.near(v); } if (v.t === 'crash') { A.crash(v.a, v.hard, (v.x - p.x) * .3); this.sparks.emit(20 + v.a * 60 | 0, v.x, .5, v.S, 0, p.v * .8, 7); this.ui.crash(v.a); } if (v.t === 'scrape') { A.scrape(v.a); this.sparks.emit(8 + v.a * 26 | 0, p.x + v.side * 1.02, .4, p.S - .5, -v.side * 2, p.v * .85, 3); } if (v.t === 'msg') this.ui.note(v.a, v.b); if (v.t === 'go') A.beep(true); if (v.t === 'knock') this.net.knock = [this.net.knock[0] + 1, v.id, v.side, Math.round(v.a * 100) / 100]; if (v.t === 'finish') { const s = this.standing(); A.boom(); this.fl.bang(1.3); this.audio.bang(1.2); this.ui.note(s.pos === 1 ? 'You won' : `You came ${['', '1st', '2nd', '3rd'][s.pos] || s.pos + 'th'}`, `${this.game.race.fin.toFixed(1)} s, field of ${s.n}`); } if (v.t === 'win') { A.boom(); this.fl.bang(1.3); this.audio.bang(1.2); } }

  camera(dt, F, o, z) {
    const p = this.game.p, e = this.game.eng, C = this.cam, sp = p.v / 100, W = this.path, t = this.time; let c, tg, fov, roll = 0, hh = .4, k = 1;
    if (F) { c = [p.x + F.c[0], F.c[1], F.c[2]]; tg = [p.x + F.tg[0], F.tg[1], F.tg[2]]; fov = F.fov; roll = F.roll; hh = F.h; k = 0; }
    else if (this.state === 'poster') { const a = 2.52 + Math.sin(t * .10) * .34, R = innerWidth < innerHeight ? 8.6 : 6.3; const off = innerWidth < innerHeight ? 0 : -1.35; c = [p.x + Math.sin(a) * R, .92 + .12 * Math.sin(t * .13), -Math.cos(a) * R]; tg = [p.x - Math.cos(a) * off * -1, innerWidth < innerHeight ? .1 : .62, Math.sin(a) * off]; fov = innerWidth < innerHeight ? 62 : 42; hh = .1; k = 0; }
    else {
      this.lag.x = damp(this.lag.x, p.x, 7.5, dt); this.lag.y = damp(this.lag.y || 0, p.yaw + p.slip * .55, 5, dt); const y = this.lag.y, pull = clamp((p.acc || 0) * .045, -.35, .5), b = p.boost ? .35 : 0, m = this.camMode; this.bz = damp(this.bz || 0, pull + b, 3, dt); let d, h, look, ty;
      const portrait = innerWidth < innerHeight ? 1.35 : 1;
      if (m === 0) { d = 5.7 + this.bz + sp * .5; h = 1.62; ty = .92; fov = 54 + 20 * sp + 5 * b; } else if (m === 1) { d = 4.9 + this.bz; h = .62; ty = .74; fov = 62 + 20 * sp; } else if (m === 2) { d = -.9; h = 1.04; ty = .98; fov = 66 + 16 * sp; } else if (m === 3) { d = 0; h = .9; ty = .6; fov = 46; } else { d = 3.35; h = .82; ty = .72; fov = 58; }
      const fx = Math.sin(y * .8), fz = Math.cos(y * .8); if (m === 3) { c = [p.x + (p.x > 1 ? -7.2 : 7.2), h, -.6 + 1.2 * Math.sin(t * .3)]; tg = [p.x, .6, .2]; } else if (m === 4) { c = [p.x + 1.35, h, -3.5]; tg = [p.x - .2, .72, .6]; } else { c = [lerp(this.lag.x, p.x, m === 2 ? 1 : .35) - fx * d * portrait, h, -fz * d * portrait]; tg = [p.x + fx * 9 + p.steer * .5 * sp, ty, 9 * fz]; }
      this.orbit.t -= dt; if (!this.drag && this.orbit.t < 0) { this.orbit.x = damp(this.orbit.x, 0, 3, dt); this.orbit.y = damp(this.orbit.y, 0, 3, dt); } if (Math.abs(this.orbit.x) + Math.abs(this.orbit.y) > .002 && m !== 2) { const a = this.orbit.x, ox = c[0] - p.x, oz = c[2], R = Math.hypot(ox, oz), A = Math.atan2(ox, -oz) - a, w = clamp(Math.abs(a) + Math.abs(this.orbit.y), 0, 1); c = [p.x + Math.sin(A) * R, clamp(c[1] + this.orbit.y * 3.2, .22, 5), -Math.cos(A) * R]; tg = [lerp(tg[0], p.x, w), lerp(tg[1], .65, w), lerp(tg[2], 0, w)]; }
      roll = -p.steer * .012 * sp - o.c * p.v * .28;
    }
    C.fov = this.camInit ? fov : damp(C.fov, fov, k ? 5 : 60, dt); this.camInit = false; C.roll = roll; const near = 1 / (1 + Math.hypot(c[0] - p.x, c[2] + 2.3) / 9), rmb = e.load * (e.rpm / 8700) ** 2;
    const sk = hh * (.004 + .010 * sp) + (this.state === 'poster' ? 0 : (.0035 * rmb + .020 * this.fl.level) * near) + p.shake * .055, n = q => Math.sin(t * 37.1 * q + q * 9) * .5 + Math.sin(t * 61.7 * q + q * 4) * .32 + Math.sin(t * 11.3 * q) * .5;
    C.p.set(c[0] + n(1.03) * sk, Math.max(.16, c[1] + n(1.37) * sk), c[2] + n(.71) * sk); C.t.set(tg[0] + n(.9) * sk * 1.6, tg[1] + n(1.21) * sk * 1.6, tg[2]); this.near = near;
    if (!F && this.state !== 'poster') C.p.x = clamp(C.p.x, -10.4, RAIL - .62); // never inside a wall
    // into world space, relative to the car's point on the path
    const cw = this._cw ||= V3(), tw = this._tw ||= V3(); W.world(p.S, C.p.x, C.p.y, C.p.z, cw); W.world(p.S, C.t.x, C.t.y, C.t.z, tw); const f = tw.clone().sub(cw).normalize(), up = V3(0, 1, 0), rt = f.clone().cross(up).normalize(), u2 = rt.clone().cross(f), cr = Math.cos(C.roll), sr = Math.sin(C.roll), R = rt.clone().multiplyScalar(cr).addScaledVector(u2, sr), Q = u2.clone().multiplyScalar(cr).addScaledVector(rt, -sr);
    const asp = innerWidth / innerHeight, tn = Math.tan(C.fov * Math.PI / 360) * (asp < 1 ? 1.12 : 1), N = .1, Fr = 2400; this.vpPrev ||= new T.Matrix4(); this.vpPrev.copy(this.vp || new T.Matrix4());
    const view = new T.Matrix4().set(R.x, R.y, R.z, -R.dot(cw), Q.x, Q.y, Q.z, -Q.dot(cw), -f.x, -f.y, -f.z, f.dot(cw), 0, 0, 0, 1), proj = new T.Matrix4().set(1 / (tn * asp), 0, 0, 0, 0, 1 / tn, 0, 0, 0, 0, -(Fr + N) / (Fr - N), -2 * Fr * N / (Fr - N), 0, 0, -1, 0); this.vp = proj.multiply(view); 
    // look through a different part of every pixel each frame; post.js blends the frames, which smooths what a single one cannot
    const hal = (i, b) => { let q = 0, f = 1; while (i) { f /= b; q += f * (i % b); i = Math.floor(i / b); } return q - .5; }, ji = this._ji = ((this._ji || 0) + 1) % 16, on = this.steady !== false, jx = on ? hal(ji + 1, 2) * 2 / this.w : 0, jy = on ? hal(ji + 1, 3) * 2 / this.h : 0, E = U.uVP.value.copy(this.vp).elements; for (let i = 0; i < 4; i++) { E[i * 4] += jx * E[i * 4 + 3]; E[i * 4 + 1] += jy * E[i * 4 + 3]; } this.post.u.uJit.value.set(jx / 2, jy / 2);
    U.uCX.value.copy(R).multiplyScalar(tn * asp); U.uCY.value.copy(Q).multiplyScalar(tn); U.uCZ.value.copy(f).addScaledVector(U.uCX.value, -jx).addScaledVector(U.uCY.value, -jy); U.uCamR.value.copy(C.p); this.camW = cw;
    // reprojection for motion blur: last frame's camera, last frame's origin; positions are camera-relative
    const oo = this._oo || { x: o.x, y: o.y, z: o.z }, D = new T.Matrix4().makeTranslation(o.x - oo.x + cw.x, o.y - oo.y + cw.y, o.z - oo.z + cw.z); this.post.u.uReproj.value.copy(this.vpPrev).multiply(D);
    // the same for things that ride along with our car: where was this point of the car one frame ago?
    const cr2 = this.car.root; cr2.updateMatrix(); const cm = new T.Matrix4().set(Math.cos(o.h), 0, Math.sin(o.h), 0, o.b, 1, o.g, 0, Math.sin(o.h), 0, -Math.cos(o.h), 0, 0, 0, 0, 1).multiply(cr2.matrix); this.post.u.uReprojC.value.copy(this.vpPrev).multiply(this._cm || cm).multiply(cm.clone().invert()).multiply(new T.Matrix4().makeTranslation(cw.x, cw.y, cw.z)); this._cm = cm; if (F?.cut || this._mbOff || !on) this.post.fresh = true; U.uShut.value = clamp(p.v / 60, 0, 2) * .32; this._oo = { x: o.x, y: o.y, z: o.z }; this.post.u.uNF.value.set(N, Fr); const sb = this.speedBlur = clamp((p.v - 50) / 38, 0, 1) ** 1.2; this.post.u.uMB.value = (F?.cut || this._mbOff) ? 0 : clamp((.55 + 3.9 * sb) / 60 / Math.max(dt, 1 / 240), .2, 6); this.post.u.uMBL.value = .055 + .22 * sb; this._mbOff = !this.vp;
  }
  project(x, y, s) { const w = this.path.world(this.game.p.S, x, y, s, this._pw ||= V3()), v = this._pv ||= V4(); v.set(w.x, w.y, w.z, 1).applyMatrix4(this.vp); return v.w < .5 ? null : [(v.x / v.w * .5 + .5) * innerWidth, (.5 - v.y / v.w * .5) * innerHeight]; }
  toRoad(car, x, y, z, rel) { const c = Math.cos(car.yaw), s = Math.sin(car.yaw); return [car.x + c * x + s * z, y, rel - s * x + c * z]; }

  lights(dt, z, o, F) {
    const g = this.game, p = g.p, L = U.uPL.value, C = U.uPLC.value, N = this.N, r = N?.r, M = MOODS[z.sky]; const m = this.mood ||= JSON.parse(JSON.stringify(M)); const k = this._mk ? 1 - Math.exp(-dt * .45) : 1; this._mk = 1; for (const a of ['top', 'mid', 'hor', 'moon', 'p']) for (let i = 0; i < m[a].length; i++) m[a][i] += (M[a][i] - m[a][i]) * k;
    this.fogL = damp(this.fogL ?? z.fog, z.fog, .5, dt); this.cityL = damp(this.cityL ?? 1, z.tunnel ? 0 : z.bridge ? .75 : z.hill ? 0 : 1, .5, dt); this.rainL = damp(this.rainL ?? .35, z.tunnel ? 0 : z.rain ? 1 : this.state === 'poster' ? .55 : z.type === 'city' ? .16 : 0, .8, dt); const wt = this.path.wetAt(p.S)[0]; this.wetL = damp(this.wetL ?? wt, wt, 2.2, dt); const fk = .93 + .08 * Math.sin(this.time * 39) + .05 * Math.sin(this.time * 63.7 + 1);
    U.uSkyTop.value.set(...m.top); U.uSkyMid.value.set(...m.mid); U.uSkyHor.value.set(...m.hor).multiplyScalar(.55 + .45 * this.cityL); U.uMoonC.value.set(...m.moon); U.uSkyP.value.set(...m.p); U.uCity.value = this.cityL; U.uTunnelIn.value = z.tunnel ? 1 : 0; U.uRain.value = this.rainL; U.uWet.value = clamp(this.wetL * .5 + this.rainL * .8, 0, 1);
    const tn = z.tunnel ? .25 : 1, amb = U.uAmb.value.set(...m.mid).multiplyScalar(5.5).addScaledVector(V3(...m.hor), 1.6).multiplyScalar(tn); if (z.caustic) amb.set(.05, .22, .28); U.uAmbG.value.copy(amb).multiplyScalar(.35);
    const h = o.h, w = U.uMoonW.value; U.uMoonR.value.set(w.x * Math.cos(h) + w.z * Math.sin(h), w.y, w.x * Math.sin(h) - w.z * Math.cos(h)).normalize(); if (z.tunnel) U.uMoonC.value.multiplyScalar(0);
    const set = (i, q, c, s, wd) => { L[i].set(q[0], q[1], q[2], wd); C[i].set(c[0] * s, c[1] * s, c[2] * s); }, off = i => { C[i].set(0, 0, 0); L[i].set(0, -50, 0, 1); }; const fl = this.fl.level, rl = N ? N.fl.level : 0, rcar = N?.car;
    if (fl > .01) set(0, this.toRoad(this.car, 0, .74, -2.75 - fl * 1.1, 0), fl < .16 ? [.35, .55, 1] : [1, .40, .10], 58 * fl * fk, .35); else off(0); if (r && rl > .01) set(1, this.toRoad(rcar, 0, .74, -2.75 - rl * 1.1, r.S - p.S), [1, .40, .10], 58 * rl * fk, .35); else off(1);
    set(2, this.toRoad(this.car, 0, .76, -2.62, 0), [1, .018, .05], 1.15 + 2.1 * this.brkL, .22); set(3, this.toRoad(this.car, 0, .42, 2.62, 0), [.82, .92, 1], 1.5, .25); if (r) { set(4, this.toRoad(rcar, 0, .76, -2.62, r.S - p.S), [1, .018, .05], 1.8, .22); set(5, this.toRoad(rcar, 0, .42, 2.62, r.S - p.S), [.82, .92, 1], 1.5, .25); } else { off(4); off(5); }
    let a = null, b = null, da = 1e9, db = 1e9; const near = []; for (const c of g.traffic) { const d = Math.abs(c.S - p.S); if (d < 60) near.push([d, c]); const e = Math.abs(c.S - 2.6 - p.S); if (e < da) { da = e; a = c; } } for (const c of g.onc) { const d = Math.abs(c.S - 3 - p.S); if (d < db) { db = d; b = c; } } near.sort((x, y) => x[0] - y[0]);
    if (a && da < 60) set(6, [a.x, .85, a.S - 2.7 - p.S], [1, .03, .04], 1.0 + 2.2 * a.br, .3); else off(6); if (b && db < 70) set(7, [b.x, .7, b.S - 3.2 - p.S], [.95, .97, 1], 7, .5); else off(7);
    U.uHead.value.set(p.x + Math.sin(this.car.yaw) * 2.2, .60, 2.2, this.car.yaw); U.uHeadC.value.set(.88, .95, 1).multiplyScalar(F ? 1.0 : 1.35);
    const CA = U.uCA.value, sc = (i, x, s, y) => CA[i].set(x, s, Math.sin(y), Math.cos(y)); sc(0, p.x, 0, this.car.yaw); if (r) sc(1, r.x, r.S - p.S, r.yaw); else CA[1].set(0, -999, 0, 1); for (let i = 0; i < 2; i++) { const q = near[i]?.[1]; if (q) sc(2 + i, q.x, q.S - p.S, q.yaw); else CA[2 + i].set(0, -999, 0, 1); }
    // shadow casters: the two nearest street lamps and the moon
    const calm = 1 - .62 * clamp((p.v - 14) / 40, 0, 1); // lamps rush past four times a second at speed: their shadows soften into a steady one instead of strobing
    const S0 = U.uS0.value, k0 = Math.round(S0 / 20), dl = k => k * 20 - S0, k1 = dl(k0) > 0 ? k0 - 1 : k0 + 1, st = k => { const d = Math.abs(dl(k)); const x = clamp((d - 12) / 8, 0, 1); return (1 - x * x * (3 - 2 * x)) * calm; }, dir = k => { const odd = ((k % 2) + 2) % 2, T1 = z.tunnel; return V3((odd ? -1 : 1) * (T1 ? 3.6 : 8.3) - p.x, (T1 ? 6.25 : 9.3) - .4, dl(k)).normalize(); };
    this.shL = [{ k: k0, dir: dir(k0), str: st(k0) }, { k: k1, dir: dir(k1), str: st(k1) }, { k: -9, dir: U.uMoonR.value.clone(), str: z.tunnel ? 0 : .9 }]; const tz = this.path.tunnels(p.S), tr = (i, j) => tz[i] ? tz[i][j] - p.S : -9e3; U.uTun.value.set(tr(0, 0), tr(0, 1), tr(1, 0), tr(1, 1)); this.ground.tunnel.visible = tz.length > 0; this.ground.sea.visible = z.bridge || this.path.zoneAt(p.S + 1400).bridge || this.path.zoneAt(p.S + 700).bridge ? true : false;
    // volumetrics
    const u = this.post.u, W = this._lw ||= V3(), cs = this.cam.p.z; const kc = Math.round((p.S + cs) / 20) - (this.cam.t.z < cs ? 8 : 1); for (let i = 0; i < 10; i++) { const k = kc + i, s = k * 20, zz = this.path.zoneAt(s), odd = ((k % 2) + 2) % 2; const li = zz.li * (zz.tunnel ? .5 : 1); this.path.world(p.S, (odd ? -1 : 1) * (zz.tunnel ? 3.6 : 8.3), zz.tunnel ? 6.2 : 9.3, s - p.S, W); u.uLW.value[i].set(W.x - this.camW.x, W.y - this.camW.y, W.z - this.camW.z, 1); u.uLC.value[i].set(zz.lamp[0] * li * 62, zz.lamp[1] * li * 62, zz.lamp[2] * li * 62); }
    for (let i = 0; i < 8; i++) { this.path.world(p.S, L[i].x, L[i].y, L[i].z, W); u.uPLW.value[i].set(W.x - this.camW.x, W.y - this.camW.y, W.z - this.camW.z, L[i].w); }
    const fg = .0004 + .0017 * this.fogL + .0009 * this.rainL; u.uFog.value.set(fg, z.tunnel ? 60 : 24, .42, 3.4); u.uFogC.value.set(...m.mid).multiplyScalar(.75).addScaledVector(V3(...m.hor), .42 * (.4 + .6 * this.cityL)); if (z.tunnel) u.uFogC.value.set(z.lamp[0], z.lamp[1], z.lamp[2]).multiplyScalar(z.caustic ? .05 : .09);
    this.sprayT += p.v * dt * .10 + dt * .25; if (this.sprayT > 4000) this.sprayT = 0; u.uSprayT.value = this.sprayT; const wh = p.v < 20 && g.eng.wheelspin && this.state === 'drive' ? .62 : 0, sk = (p.skid || 0) * clamp(p.v / 25, .3, 1) * .55; this.smoke = damp(this.smoke || 0, Math.max(wh, sk), Math.max(wh, sk) > (this.smoke || 0) ? 5 : 1.1, dt); u.uSpray.value[0].set(p.x, 0, 0, 0); u.uSprayP.value[0].set(clamp(p.v / 60, 0, 1.15) * this.wetL * (F ? .8 : .27) + this.smoke, 0, 4 + Math.min(11, p.v * .15), 0); if (r) { u.uSpray.value[1].set(r.x, r.S - p.S, 0, 0); u.uSprayP.value[1].set(Math.abs(r.S - p.S) < 45 ? clamp(r.v / 60, 0, 1) * this.wetL * .5 : 0, 0, 4 + Math.min(9, r.v * .13), 0); } else u.uSprayP.value[1].set(0, 0, 0, 0);
    const camD = Math.hypot(this.cam.p.x - p.x, this.cam.p.z + 3), fv = clamp(fl * 1.5 / (1 + camD * .16) + (r ? rl / (1 + Math.hypot(this.cam.p.x - r.x, this.cam.p.z - (r.S - p.S) + 3) * .22) : 0), 0, 1.6); this.flash = damp(this.flash, fv, fv > this.flash ? 40 : 14, dt); this.exp = damp(this.exp, (z.tunnel ? .95 : z.hill ? 1.5 : 1.22) / (1 + .35 * this.flash), 6, dt); u.uExp.value = this.exp; u.uFlash.value = this.flash; this.viv = damp(this.viv ?? (z.tunnel ? 0 : 1), z.tunnel ? 0 : 1, 2.4, dt); u.uViv.value = this.viv; { const a = m.mid[0] + m.hor[0] * .25, b = m.mid[1] + m.hor[1] * .25, c = m.mid[2] + m.hor[2] * .25, q = (a + b + c) / 3 + 1e-4, k = .24; u.uTone.value.set(1 - k + k * a / q, 1 - k + k * b / q, 1 - k + k * c / q); } // dark parts take on a little of the night around them this.fadeIn = Math.min(1, (this.fadeIn ?? 0) + dt * 1.2); u.uFade.value = F ? (F.black ? 0 : clamp(this.film.t * 2.5, 0, 1)) : this.fadeIn;
  }

  fill(dt, z) { // instanced traffic, halos, decals, water
    const g = this.game, p = g.p, H = this.halo, D = this.decal, r = this.N?.r; for (const k in this.fleet) this.fleet[k].begin(); H.begin(); D.begin(); const cz = this.cam.p.z;
    const cx = this.cam.p.x, cy = this.cam.p.y, inside = (x, s, w, l, h) => Math.abs(cx - x) < w + .4 && Math.abs(cz - s) < l + .8 && cy < h + .3; // a car the camera is inside of is left out, or its body would hide the world
    for (const e of this.others) e.car.root.visible = !inside(e.r.x, e.r.S - p.S, 1, 2.4, 1.15);
    for (const c of g.traffic) { const s = c.S - p.S, t = c.kind === 'truck'; if (inside(c.x, s, t ? 1.25 : .95, t ? 6 : 2.5, t ? 3.7 : c.kind === 'suv' ? 1.75 : 1.45)) continue; this.fleet[c.kind].push(c.x, 0, s, c.yaw, c.c, Math.min(.98, c.br)); D.push(c.x, s, t ? 2.0 : 1.75, t ? 7.6 : 3.5, 0, 0, 0, 1); if (s < 700) { const ty = t ? .66 : c.kind === 'suv' ? 1.0 : .87, tz = t ? 5.7 : 2.42, b = .8 + c.br * 2.4; if (s - tz > cz) for (const q of [-1, 1]) H.push(c.x + q * (t ? 1.0 : .68), ty, s - tz, .34, 2.6 * b, .10 * b, .10 * b); D.push(c.x, s - tz - 2.4, 1.9, 3.2, .055 * b, .002 * b, .003 * b); D.push(c.x, s + (t ? 17 : 13), 3.0, 9.5, .07, .072, .075); } }
    for (const c of g.onc) { const s = c.S - p.S, t = c.kind === 'truck'; if (s > 1000) continue; this.fleet[c.kind].push(c.x, 0, s, Math.PI, c.c, 1); D.push(c.x, s, t ? 2.0 : 1.75, t ? 7.6 : 3.5, 0, 0, 0, 1); const hz = t ? 5.1 : 2.4, y = t ? 1.03 : .66; if (s - hz > cz) for (const q of [-1, 1]) H.push(c.x + q * (t ? .9 : .70), y, s - hz, .55, 9, 9.6, 10.6, 1); else for (const q of [-1, 1]) H.push(c.x + q * .68, t ? .66 : .87, s + hz, .18, 1.8, .06, .08); D.push(c.x, s - 13, 3.2, 10, .10, .105, .115); }
    for (const [car, s, own] of [[this.car, 0, 1], ...this.others.map(e => [e.car, e.r.S - p.S, 0])]) { D.push(car.x, s, 1.7, 3.2, 0, 0, 0, 1); if (cz > s + 2) for (const q of [-1, 1]) { const w = this.toRoad(car, q * .67, .43, 2.24, s); H.push(w[0], w[1], w[2], .60, 1.5, 1.7, 2.0, .8); } else if (cz < s - 6) for (const q of [-1, 1]) { const w = this.toRoad(car, q * .70, .78, -2.33, s); H.push(w[0], w[1], w[2], .5, 1.3, .045, .09); } }
    const k0 = Math.floor((p.S - 60) / 20); for (let i = 0; i < 62; i++) { const k = k0 + i, S = k * 20, zz = this.path.zoneAt(S); if (!zz.li || zz.tunnel) continue; const odd = ((k % 2) + 2) % 2, l = zz.lamp, q = 13 * zz.li; H.push(odd ? -8.3 : 8.3, 9.38, S - p.S, .8, l[0] * q, l[1] * q, l[2] * q, .3); if (odd) H.push(-15.6, 9.38, S - p.S, .8, l[0] * q, l[1] * q, l[2] * q, .2); }
    for (const k in this.fleet) this.fleet[k].end(); H.end(); D.end();
    const wv = []; const add = (car, s, v, x) => { const f = clamp(v / 50, 0, 1.3); if (f < .02) return; for (const [wx, wz, ww] of [[.84, 1.35, .15], [-.84, 1.35, .15], [.87, -1.35, .19], [-.87, -1.35, .19]]) { const q = this.toRoad(car, wx, 0, wz, s); if (q[2] > -24 && q[2] < 5) wv.push([q[0], q[2], f, ww]); } }; add(this.car, 0, p.v); if (r) add(this.N.car, r.S - p.S, r.v); for (const c of g.traffic) if (wv.length < 11 && Math.abs(c.S - p.S) < 20) for (const q of [-.8, .8]) wv.push([c.x + q, c.S - p.S - 1.4, clamp(c.v / 50, 0, 1), .16]); this._wv = [wv, dt];
    const f = this.rain.u; this.rainFall.y -= 9.5 * dt; this.rainFall.z -= p.v * dt; this.rainFall.x -= 1.1 * dt; const B = [26, 11, 34]; f.uFall.value.set(((this.rainFall.x % B[0]) + B[0]) % B[0], ((this.rainFall.y % B[1]) + B[1]) % B[1], ((this.rainFall.z % B[2]) + B[2]) % B[2]); f.uStreak.value.set(.012, .16, Math.min(.85, p.v * .012)); this.rain.mesh.visible = this.rainL > .03;
  }
  sound(dt, z, F, r) {
    const g = this.game, p = g.p, e = g.eng, A = this.audio; e.v8 = A.kind === 'v8'; e.sv = A.kind === 'sv'; if (!A.ok) return; const cp = this.cam.p, dx = cp.x - p.x, dz = cp.z + 2.3, d = Math.hypot(dx, dz, cp.y); const dv = this._pd === undefined || F?.cut ? 0 : clamp((d - this._pd) / dt, -60, 60); this._pd = d; this.dop = damp(this.dop ?? 1, F ? 343 / (343 + dv) : 1, 14, dt);
    const fw = V3().copy(this.cam.t).sub(cp), rx = fw.z, rz = -fw.x, rl = Math.hypot(rx, rz) || 1; const pan = (x, s) => clamp((( x - cp.x) * rx + (s - cp.z) * rz) / rl / (Math.hypot(x - cp.x, s - cp.z) + 2), -1, 1); const quiet = this.state === 'poster' ? .55 : 1; let R = null;
    if (r) { const s = r.S - p.S, q = Math.hypot(r.x - cp.x, s - 2.3 - cp.z); const rv = this._rd === undefined ? 0 : clamp((q - this._rd) / dt, -70, 70); this._rd = q; this.rdop = damp(this.rdop ?? 1, 343 / (343 + rv), 10, dt); R = { rpm: r.eng.rpm, load: r.eng.snd ?? r.eng.load, roar: this.N.fl.level * .8, dist: q, pan: pan(r.x, s), dop: this.rdop }; } else this._rd = undefined;
    A.frame({ rpm: e.rpm, load: this.film ? e.load : e.snd, lim: this.film ? 0 : e.lim, hit: this.film ? 0 : e.hit, stage: this.film ? 0 : e.stage, dip: this.film ? 0 : e.dip, scream: this.film ? 0 : e.scream, shut: this.film ? 0 : e.shut, cut: e.cut || (e.shiftT > 0 && e.up), roar: clamp(this.fl.sus, 0, 1) * .9 + this.fl.level * .2, gain: F?.black ? 0 : quiet / (1 + (Math.max(0, d - 5) / 13) ** 1.3), pan: pan(p.x, -2.3) * .8, dop: this.dop, v: F?.black ? 0 : p.v, wet: this.wetL, rain: F?.black ? 0 : this.rainL, tunnel: z.tunnel ? 1 : 0, city: z.city, skid: p.skid || 0, rival: R }); A.tick(this.state === 'poster' ? .55 : this.state === 'film' ? .42 : .20);
  }

  render() {
    const r = this.r, sc = this.scene, G = this.ground, g = this.game; if (this._wv) this.water.step(this._wv[1], g.p.S, this._wv[0], g.p.v, this.rainL);
    const L = this.others, FL = [this.fl, ...L.map(e => e.fl)]; this.shadows.render([this.car, ...[0, 1].map(i => L[i] && Math.abs(L[i].r.S - g.p.S) < 9 ? L[i].car : null)], this.shL);
    // mirrored world for the wet road
    const cam = U.uCamR.value, over = rt => { r.autoClear = false; r.setRenderTarget(rt); r.render(this.late, this.dummy); r.autoClear = true; }, hide = [G.road, G.sea, this.decal.mesh, this.rain.mesh], vis = hide.map(m => m.visible), lod = L.map(e => e.car.lo.visible); hide.forEach(m => m.visible = false); this.car.lod(true); L.forEach(e => e.car.lod(true)); U.uMir.value = -1; U.uMirF.value = 1; cam.y *= -1; U.uRes.value.copy(this.reflRes); FL.forEach(f => { f.u.uCamL.value.set(cam.x, cam.y, cam.z).applyMatrix4(f.inv); f.setPass(true); });
    r.setRenderTarget(this.post.rtR); r.clear(); r.render(sc, this.dummy); if (this.sparks.mesh.visible) over(this.post.rtR);
    hide.forEach((m, i) => m.visible = vis[i]); this.car.lod(false); L.forEach((e, i) => e.car.lod(lod[i])); U.uMir.value = 1; U.uMirF.value = 0; cam.y *= -1; U.uRes.value.set(this.w, this.h); FL.forEach(f => { f.u.uCamL.value.copy(cam).applyMatrix4(f.inv); f.setPass(false); });
    r.setRenderTarget(this.post.rt); r.clear(); r.render(sc, this.dummy); U.uDepth.value = this.post.rt.depthTexture; this.post.run(null, this.sparks.mesh.visible || this.rain.mesh.visible ? over : null);
  }
}
const app = new App(); window.SN = app; app.boot().catch(e => { console.error(e); app.ui.fail('The game could not start here: ' + e.message); });
