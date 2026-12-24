// Puddle: a word on the bottom of some glittering water, to play with, or to leave running on a
// whole screen. The water (light, glitter, lens) is drawn by /js/water.js. This file adds the
// ripples, the colours, the word and the panel. Nothing leaves the browser.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- colours -----------------------------------------------------------------------------------
  // Everything is worked out from two colours, the water and the glitter. It happens in OKLab, where
  // "lighter" means lighter to people's eyes, whatever the colour.
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gam = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const toLab = c => {
    const [r, g, b] = c.map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const toRgb = lab => {
    // a colour the screen can't show loses some of its strength, but never its lightness or hue
    for (let k = 1; ; k -= 0.05) {
      const [L, A, B] = [clamp(lab[0], 0, 1), lab[1] * k, lab[2] * k];
      const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
      const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (k <= 0 || c.every(v => v > -0.0005 && v < 1.0005)) return c.map(v => gam(clamp(v, 0, 1)));
    }
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // the same hue, at another lightness, and at least / at most this colourful
  const tone = (lab, L, min = 0, max = 1) => {
    const c = Math.hypot(lab[1], lab[2]), k = c < 0.004 ? 0 : clamp(c, min, max) / c;
    return [L, lab[1] * k, lab[2] * k];
  };
  // a colour in the shade. Yellow would turn olive there; real gold turns to copper, and on
  // pink water even more so (red)
  const shade = (lab, L, min, max, red = 0) => {
    const [, a, b] = tone(lab, L, min, max), h = Math.atan2(b, a), turn = -(0.34 + red) * Math.exp(-(((h - 1.45) / 0.45) ** 2));
    return [L, a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn)];
  };
  const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function look(water, glitter, petrol) {
    const W = toLab(hex(water)), G = toLab(hex(glitter)), L = W[0], pale = L > 0.66;
    const colour = (lab, a) => (a === undefined ? toRgb(lab) : [...toRgb(lab), a]);
    const out = { uBase: colour(W), uDark: [pale ? 0 : 1], uPetrol: [petrol ? 1 : 0] };
    if (!pale) {
      // dark water: light lines, and sparks that are brighter than anything around them. The lighter
      // the water, the bigger they have to be to stand out as much.
      const k = ramp(0.24, 0.62, L);
      out.uDeep = colour([L * 0.72, W[1] * 0.9, W[2] * 0.9]);
      out.uShade = colour([L * 0.7, W[1] * 0.75, W[2] * 0.75]);
      out.uShine = colour(mix([Math.min(0.97, L + 0.3), W[1], W[2]], tone(G, Math.min(0.97, L + 0.34)), 0.35));
      out.uInk = [0.929 + 0.07 * k, 0.902 + 0.09 * k, 0.839 + 0.12 * k, 0.4 + 0.25 * k];
      out.uLine = colour(mix(tone(W, Math.min(0.9, L + 0.34), 0, 0.12), shade(G, clamp(L + 0.36, 0.64, 0.86), 0, 0.14), 0.65), (petrol ? 0.3 : 0.21) + 0.11 * k);
      out.uGlow = colour(shade(G, clamp(G[0] - 0.05, 0.74, 0.92), 0, 0.14), 0.27 + 0.13 * k);
      const strong = petrol ? 1 : 0.72 + 0.28 * k;
      out.uFlake = colour(tone(G, clamp(G[0], 0.8, 0.95)), strong);
      out.uTone = colour(tone(G, clamp(G[0], 0.8, 0.95) + 0.03 * k), strong);
      out.uFlash = colour(tone(G, 0.985, 0, 0.03), 0.88 + 0.12 * k);
      out.uGrain = [2.7 + 0.6 * k, (petrol ? 0.24 : 0.215) + 0.105 * k, (petrol ? 4 : 5) - 2.6 * k];
      out.uCut = [0.12 + 0.08 * k, 0.18 + 0.19 * k, 0, 0];
      out.uFlare = [0.7 + 0.3 * k];
    } else {
      // pale water: nothing can be much brighter than the water itself, so the light gathers in deep
      // lines, where bright flakes stand out, and between them lie dark ones
      out.uDeep = colour([L - 0.055, W[1] * 1.25, W[2] * 1.25]);
      out.uShade = colour(shade(W, L * 0.76, 0, 0.15));
      out.uShine = [1, 1, 1];
      out.uInk = colour(tone(W, 0.2, 0, 0.04), 0.55);
      // silver has no colour of its own, so there the lines are a deep tone of the water
      const red = clamp(W[1] * 4, 0, 0.3);
      const deep = l => mix(tone(W, l, 0, 0.15), shade(G, l, 0, 0.17, red), clamp(Math.hypot(G[1], G[2]) / 0.06, petrol ? 1 : 0.15, 1));
      out.uLine = colour(deep(clamp(L - 0.36, 0.34, 0.54)), 0.8);
      out.uGlow = colour(deep(clamp(L - 0.2, 0.5, 0.72)), 0.55);
      out.uFlake = colour(shade(G, 0.33, 0, 0.12, red), 1);
      out.uTone = colour(tone(G, 0.92, 0, 0.12), 1);
      out.uFlash = [1, 0.99, 0.95, 1];
      out.uGrain = [3.1, 0.42, 1.6];
      out.uCut = [0.22, 0.42, 1, 0.7];
      out.uFlare = [1];
    }
    return out;
  }
  // ---- end of colours ----------------------------------------------------------------------------

  // ---- ripples -----------------------------------------------------------------------------------
  // The surface is a grid of heights, a few px wide each. Every step a point is pulled towards its
  // neighbours, and that is all a wave needs. This runs 120 times a second whatever the screen does,
  // so the water moves at the same speed on every device.
  const STEP = 1 / 120, PULL = 0.24, FADE = 0.9925, GAIN = 420, FLAT = 0xff808080;
  const waves = {
    w: 0, h: 0, cell: 5, now: null, before: null, bytes: null, view: null, alive: 0, top: 0, falling: [],
    fit(W, H) {
      this.cell = Math.max(4.5, Math.sqrt(W * H / 64000));
      const w = Math.ceil(W / this.cell) + 2, h = Math.ceil(H / this.cell) + 2;
      if (w === this.w && h === this.h) return;
      this.w = w; this.h = h;
      this.now = new Float32Array(w * h); this.before = new Float32Array(w * h);
      this.bytes = new Uint32Array(w * h).fill(FLAT); this.view = new Uint8Array(this.bytes.buffer);
      this.falling = []; this.alive = 0;
    },
    // pushes the surface around (x, y), in CSS px. With a direction it piles up in front and sinks
    // behind, like water around a finger
    push(x, y, radius, by, dx = 0, dy = 0) {
      const { w, h, now } = this, r = Math.max(1.6, radius / this.cell), cx = x / this.cell + 0.5, cy = y / this.cell + 0.5;
      const x0 = Math.max(1, Math.ceil(cx - r)), x1 = Math.min(w - 2, Math.floor(cx + r)), y0 = Math.max(1, Math.ceil(cy - r)), y1 = Math.min(h - 2, Math.floor(cy + r));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const u = (i - cx) / r, v = (j - cy) / r, q = 1 - u * u - v * v;
        if (q > 0) now[j * w + i] += by * q * q * (dx || dy ? u * dx + v * dy : 1);
      }
      this.alive = 1;
    },
    // a drop goes up and down a few times where it lands, which sends out several rings
    drop(x, y, size) { if (this.falling.length < 60) this.falling.push({ x, y, size, t: 0 }); this.alive = 1; },
    step() {
      for (const d of this.falling) { this.push(d.x, d.y, 9 + 9 * d.size, -0.15 * d.size * Math.sin(d.t * 0.36) * Math.exp(-d.t / 26)); d.t++; }
      this.falling = this.falling.filter(d => d.t < 90);
      const { w, h, now, before } = this;
      for (let y = 1; y < h - 1; y++) {
        for (let i = y * w + 1, end = i + w - 2; i < end; i++) {
          const c = now[i], around = (now[i - 1] + now[i + 1] + now[i - w] + now[i + w]) * 0.66667 + (now[i - w - 1] + now[i - w + 1] + now[i + w - 1] + now[i + w + 1]) * 0.166667 - c * 3.333333;
          before[i] = (c + (c - before[i]) * FADE + around * PULL) * 0.9997;
        }
        before[y * w] = before[y * w + 1]; before[y * w + w - 1] = before[y * w + w - 2];      // the edge throws waves back
      }
      before.copyWithin(0, w, 2 * w); before.copyWithin((h - 1) * w, (h - 2) * w, (h - 1) * w);
      this.now = before; this.before = now;
    },
    // slopes and bulges as a picture for the graphics card
    paint() {
      const { w, h, now, bytes } = this;
      let top = 0;
      for (let y = 1; y < h - 1; y++) for (let i = y * w + 1, end = i + w - 2; i < end; i++) {
        const l = now[i - 1], r = now[i + 1], u = now[i - w], d = now[i + w];
        let sx = 128 + (r - l) * GAIN | 0, sy = 128 + (d - u) * GAIN | 0, b = 128 + (now[i] * 4 - l - r - u - d) * GAIN * 1.2 | 0;
        sx = sx < 0 ? 0 : sx > 255 ? 255 : sx; sy = sy < 0 ? 0 : sy > 255 ? 255 : sy; b = b < 0 ? 0 : b > 255 ? 255 : b;
        bytes[i] = 0xff000000 | b << 16 | sy << 8 | sx;
        const s = sx > 128 ? sx - 128 : 128 - sx; if (s > top) top = s;
      }
      this.top = top;                               // 0 flat … 127
      if (top < 1 && !this.falling.length) { this.alive = 0; this.now.fill(0); this.before.fill(0); bytes.fill(FLAT); }
    }
  };

  // ---- the word ----------------------------------------------------------------------------------
  const MAX = 20;
  const parts = window.Intl && Intl.Segmenter
    ? s => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), p => p.segment)
    : s => Array.from(s);
  const isEmoji = s => /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f|\p{Regional_Indicator}|\u20e3/u.test(s);
  const FONT = "900 100px 'Big Shoulders Display', 'Arial Narrow', Impact, sans-serif";
  const CAP = 80, GAP = 9, PAD = 8;           // at that size: height of the capitals, space between lines, space around
  const textCanvas = document.createElement('canvas'), picCanvas = document.createElement('canvas');
  const T = textCanvas.getContext('2d'), P = picCanvas.getContext('2d');
  const word = { w: 1, h: 1, lines: [], emoji: false };

  // One line, cut into letters and emoji, with the place of each. Emoji are made as tall as the
  // capitals, however tall this device draws them
  let smile = null;
  function measure(line) {
    const runs = [];
    for (const c of parts(line)) { const e = isEmoji(c), l = runs[runs.length - 1]; if (l && l.e === e) l.s += c; else runs.push({ e, s: c }); }
    let w = 0, up = 0, down = 0;
    for (const r of runs) {
      r.x = w;
      if (r.e) {
        if (!smile) { T.font = '100px sans-serif'; const m = T.measureText('🙂'), a = m.actualBoundingBoxAscent || 90, d = m.actualBoundingBoxDescent || 20, k = (CAP + 6) / (a + d); smile = { font: 100 * k + 'px sans-serif', y: (a - d) * k / 2 - CAP / 2 }; }
        T.font = r.font = smile.font; r.y = smile.y;
        up = Math.max(up, CAP + 3); down = Math.max(down, 3);
        w += T.measureText(r.s).width;
      } else {
        T.font = r.font = FONT; r.y = 0;
        const m = T.measureText(r.s);
        up = Math.max(up, m.actualBoundingBoxAscent || 0); down = Math.max(down, m.actualBoundingBoxDescent || 0);
        w += m.width;
      }
    }
    return { runs, w, up, down };
  }
  // Splits the words over the lines that make the letters biggest on this screen
  function breakLines(text, W, H) {
    const words = text.split(/\s+/).filter(Boolean), known = new Map();
    const get = l => known.get(l) || (known.set(l, measure(l)), known.get(l));
    let best = null;
    T.setTransform(1, 0, 0, 1, 0, 0);
    for (let cut = 0; cut < 2 ** Math.max(0, Math.min(words.length, 7) - 1); cut++) {
      const strings = [words[0] || ''];
      for (let i = 1; i < words.length; i++) if (cut >> (i - 1) & 1) strings.push(words[i]); else strings[strings.length - 1] += ' ' + words[i];
      const lines = strings.map(get), w = Math.max(1, ...lines.map(l => l.w)), h = Math.max(1, lines.reduce((sum, l) => sum + l.up + l.down + GAP, -GAP));
      const k = Math.min(W / w, H / h);
      if (!best || k > best.k * 1.001) best = { k, w, h, lines };
    }
    return best;
  }

  // ---- everything together -----------------------------------------------------------------------
  const KEY = 'xotic-puddle';
  const WATERS = [...document.querySelectorAll('[name="water"]')], GLITTERS = [...document.querySelectorAll('[name="glitter"]')];
  const HEX = /^#[0-9a-f]{6}$/i;
  const set = { word: 'XOTIC', water: '#1A1714', glitter: '#F7C77A', lens: false, rain: true };
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    if (typeof s.word === 'string') set.word = parts(s.word).slice(0, MAX).join('');
    if (HEX.test(s.water)) set.water = s.water;
    if (HEX.test(s.glitter) || s.glitter === 'petrol') set.glitter = s.glitter;
    if (typeof s.lens === 'boolean') set.lens = s.lens;
    if (typeof s.rain === 'boolean') set.rain = s.rain;
  } catch (e) { /* private mode, or something odd in there: start fresh */ }
  let saving = 0;
  const save = () => { clearTimeout(saving); saving = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { /* not kept, still works */ } }, 300); };

  const panel = $('panel'), handle = $('handle');
  let canvas = $('water'), water = null, W = 0, H = 0, quality = 1, ready = false;

  function colours() {
    const petrol = set.glitter === 'petrol';
    water.set(look(set.water, petrol ? '#E9ECF2' : set.glitter, petrol));
    document.querySelector('meta[name="theme-color"]').content = set.water;
    root.style.backgroundColor = set.water;
  }

  // the word's place: in the middle of what the panel leaves free
  const WIDE = 0.86, TALL = 0.62;
  const place = { from: null, to: null, t: 1 };
  function free() {
    if (panel.classList.contains('shut')) return [0, 0, W, H];
    if (panel.offsetWidth < W * 0.7) return [0, 0, W - panel.offsetWidth - handle.offsetWidth, H];
    // the drawer on a phone: between the link at the top and the grip
    const v = window.visualViewport, top = (v ? v.offsetTop : 0) + 52, bottom = (v ? v.offsetTop + v.height : H) - panel.offsetHeight - handle.offsetHeight;
    return [0, top, W, Math.max(60, bottom - top)];
  }
  function rect() {
    const [x, y, w, h] = free(), tall = h < H ? 0.84 : TALL, k = Math.min(w * WIDE / word.w, h * tall / word.h);
    return [x + w / 2 - word.w * k / 2, y + h / 2 - word.h * k / 2, word.w * k, word.h * k];
  }
  function move(now) {
    place.from = now || !place.to ? rect() : place.from && place.t < 1 ? current() : place.to;
    place.to = rect(); place.t = now || still.matches ? 1 : 0;
    // small letters are bent less, so the word doesn't fall apart
    water.set({ uBend: [clamp(5 + 0.036 * CAP * place.to[3] / word.h, 8, 24)] });
    wake();
  }
  const current = () => { const e = 1 - (1 - place.t) ** 3; return place.to.map((v, i) => place.from[i] + (v - place.from[i]) * e); };

  function letters() {
    const text = set.word.trim(), fit = breakLines(text, W * WIDE, H * TALL);
    word.lines = fit.lines; word.w = fit.w + PAD * 2; word.h = fit.h + PAD * 2;
    const emoji = fit.lines.some(l => l.runs.some(r => r.e));
    const k = Math.min(Math.min(W * WIDE / word.w, H * TALL / word.h) * canvas.width / W, 4000 / word.w, 4000 / word.h);
    picCanvas.width = picCanvas.height = 2;
    for (const [c, x] of emoji ? [[textCanvas, T], [picCanvas, P]] : [[textCanvas, T]]) {
      c.width = Math.max(2, Math.round(word.w * k)); c.height = Math.max(2, Math.round(word.h * k));
      x.setTransform(c.width / word.w, 0, 0, c.height / word.h, 0, 0);
      x.lineJoin = 'round'; x.fillStyle = '#EDE6D6';
    }
    T.fillStyle = '#000'; T.fillRect(0, 0, word.w, word.h);
    T.globalCompositeOperation = 'lighter';
    // letters go into the green (bodies) and red (outlines) picture, emoji into the coloured one
    let y = PAD;
    for (const line of fit.lines) {
      y += line.up;
      for (const r of line.runs) {
        const x = word.w / 2 - line.w / 2 + r.x, c = r.e ? P : T;
        c.font = r.font;
        if (r.e) P.fillText(r.s, x, y + r.y);
        else {
          T.fillStyle = '#0f0'; T.fillText(r.s, x, y);
          T.strokeStyle = '#f00'; T.lineWidth = Math.max(0.42, 1.5 / k * canvas.width / W); T.strokeText(r.s, x, y);
        }
      }
      y += line.down + GAP;
    }
    water.word(textCanvas, picCanvas);
    canvas.setAttribute('aria-label', text ? `The word “${text}” under glittering water` : 'Glittering water');
  }

  function layout() {
    W = innerWidth; H = innerHeight;
    const dpr = devicePixelRatio || 1;
    water.size(W, H, Math.min(dpr, 2, Math.sqrt(2400000 / (W * H))) * quality);
    waves.fit(W, H);
    water.waves(waves.view, waves.w, waves.h);
    letters();
    water.ring(Math.round(clamp(Math.min(W, H) * 0.12, 58, 118)), true);
    move(true);
    ready = true;
  }

  // Keeps it smooth: when the pictures come too slowly, draw fewer pixels. If that doesn't help, the
  // screen itself is slow (an iPhone in low power mode shows 30 a second), so back to all of them.
  const pace = { ms: 16, n: -30, was: 0, missed: 0, fixed: false, good: 0, wait: 80, tried: false };
  function watch(ms) {
    if (ms > 250) return;
    pace.ms += (ms - pace.ms) * 0.06;
    if (++pace.n < 45) return;
    pace.n = 0;
    if (pace.was) {
      pace.missed = pace.ms > pace.was * 0.9 ? pace.missed + 1 : 0;
      pace.was = 0;
      if (pace.missed > 1) { pace.fixed = true; sharpness(1); return; }
    }
    if (pace.ms > 21 && quality > 0.45 && !pace.fixed) {
      if (pace.tried) { pace.wait *= 4; pace.tried = false; }     // more pixels were too much: next time wait longer
      pace.was = pace.ms; pace.good = 0;
      sharpness(Math.max(0.45, quality * 0.8));
    } else if (pace.ms < 18 && quality < 1) {
      if (++pace.good > 20) pace.tried = false;
      if (pace.good > pace.wait) { pace.good = 0; pace.tried = true; sharpness(Math.min(1, quality * 1.25)); }    // smooth for a minute: try more
    }
  }
  function sharpness(q) { quality = q; pace.n = -15; layout(); }

  // ---- drawing -----------------------------------------------------------------------------------
  let last = 0, clock = 4, due = 0, busyUntil = 0, running = false, nextDrop = 2.5, touched = performance.now();
  function frame(now) {
    if (document.hidden || !ready) { running = false; return; }
    const busy = waves.top > 3 || waves.falling.length || now < busyUntil || place.t < 1;
    if (!busy && still.matches) { running = false; return; }  // someone prefers no movement: only what they stir moves
    requestAnimationFrame(frame);
    if (!busy && last && now - last < 31) return;             // nothing happens: 30 pictures a second are plenty
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    if (busy && last) watch(now - last);
    last = now;
    tick(dt);
  }
  function tick(dt) {
    if (!still.matches) clock += dt;
    if (set.rain && !still.matches && (nextDrop -= dt) < 0) {
      waves.drop(Math.random() * W, Math.random() * H, 0.5 + Math.random() * 0.7);
      nextDrop = 0.8 + Math.random() * 2.6;
    }
    if (waves.alive) {
      for (due = Math.min(due + dt, 0.06); due >= STEP; due -= STEP) waves.step();
      waves.paint();
      water.waves(waves.view, waves.w, waves.h);
    }
    if (place.t < 1) place.t = Math.min(1, place.t + dt / 0.55);
    water.set({ uRect: current() });
    water.lens.step(dt);
    water.draw(clock);
  }
  function wake() {
    busyUntil = performance.now() + 1500;
    if (running || !ready || document.hidden) return;
    running = true; last = 0;
    requestAnimationFrame(frame);
  }

  // ---- mouse, pen and fingers ----------------------------------------------------------------------
  const fingers = new Map();      // where each pointer was last
  let resets = 0;
  function stir(e) {
    const p = fingers.get(e.pointerId), x = e.clientX, y = e.clientY;
    if (p && !(p.x === x && p.y === y)) {
      // it pushes the water along, and every few cm a small ring starts, like behind a finger
      const dx = x - p.x, dy = y - p.y, far = Math.hypot(dx, dy), n = Math.min(24, Math.ceil(far / 9));
      const r = set.lens ? 34 : 24, by = clamp(far / 14, 0.1, 1.5) * (set.lens ? 0.16 : 0.2);
      for (let i = 1; i <= n; i++) {
        const px = p.x + dx * i / n, py = p.y + dy * i / n;
        waves.push(px, py, r, by, dx / far, dy / far);
        if ((p.far += far / n) > 44) { p.far = 0; waves.drop(px, py, clamp(0.2 + far / 90, 0.2, 0.5)); }
      }
    }
    fingers.set(e.pointerId, { x, y, far: p ? p.far : 30 });
    if (set.lens && e.isPrimary) water.lens.aim(x, y);
    wake();
  }
  function listen() {
    canvas.addEventListener('pointermove', e => { const all = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (all.length ? all : [e]).forEach(stir); });
    canvas.addEventListener('pointerdown', e => {
      field.blur();                                  // an iPhone would keep its keyboard open
      fingers.delete(e.pointerId); stir(e); waves.drop(e.clientX, e.clientY, 1.35);
    });
    for (const t of ['pointerleave', 'pointercancel']) canvas.addEventListener(t, e => fingers.delete(e.pointerId));
    canvas.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') fingers.delete(e.pointerId); });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    // the graphics card was reset (a long sleep, another tab): fill the puddle again
    canvas.addEventListener('webglcontextlost', () => {
      ready = false;
      if (++resets > 4) { root.classList.add('no-water'); return; }
      const fresh = canvas.cloneNode(); canvas.replaceWith(fresh); canvas = fresh;
      setTimeout(start, 400);
    }, { once: true });
  }

  // ---- the panel -------------------------------------------------------------------------------------
  function shut(yes) {
    if (!yes && root.classList.contains('quiet')) { root.classList.remove('quiet'); stayAwake(false); }
    panel.classList.toggle('shut', yes);
    handle.setAttribute('aria-expanded', String(!yes));
    $('inside').inert = yes;
    if (ready) move();
  }
  handle.addEventListener('click', () => shut(!panel.classList.contains('shut')));

  const field = $('word'), count = $('count');
  field.value = set.word;
  const counted = () => { const n = parts(field.value).length; count.textContent = n + ' / ' + MAX; count.classList.toggle('full', n >= MAX); };
  counted();
  let drawing = 0;
  field.addEventListener('input', e => {
    if (!e.isComposing && parts(field.value).length > MAX) field.value = parts(field.value).slice(0, MAX).join('');
    counted();
    set.word = parts(field.value).slice(0, MAX).join(''); save();
    cancelAnimationFrame(drawing);
    drawing = requestAnimationFrame(async () => {
      if (!ready) return;
      try { await document.fonts.load(FONT, set.word || 'X'); } catch (err) { /* another font */ }
      letters(); move(true);
    });
  });
  // on a phone only the word stays in the drawer while its keyboard is open
  field.addEventListener('focus', () => { panel.classList.add('typing'); if (ready) move(); });
  field.addEventListener('blur', () => { panel.classList.remove('typing'); if (ready) move(); });
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) field.blur(); });

  // colours: ready-made ones, or your own
  function choices(name, inputs) {
    const own = $(name + '-own'), ownRadio = inputs[inputs.length - 1], label = $(name + '-name');
    const show = () => {
      const r = inputs.find(i => i !== ownRadio && i.value.toLowerCase() === set[name].toLowerCase()) || ownRadio;
      r.checked = true;
      label.textContent = r.dataset.name;
      if (r === ownRadio) { own.value = set[name]; own.parentNode.style.setProperty('--c', set[name]); own.parentNode.classList.add('mixed'); }
    };
    const pick = v => { set[name] = v; save(); show(); if (ready) { colours(); wake(); } };
    inputs.forEach(i => i.addEventListener('change', () => pick(i === ownRadio ? own.value : i.value)));
    own.addEventListener('input', () => pick(own.value));
    own.addEventListener('click', () => { if (!ownRadio.checked) pick(own.value); });
    show();
  }
  choices('water', WATERS); choices('glitter', GLITTERS);

  function lens(on) {
    set.lens = on; save();
    $('lens').setAttribute('aria-pressed', String(on));
    root.classList.toggle('has-lens', on);
    if (!ready) return;
    if (on) {
      const [x, y, w, h] = current(), at = [...fingers.values()].pop() || { x: x + w * 0.72, y: y + h * 0.5 };
      water.lens.aim(at.x, at.y);
    } else water.lens.on = false;
    wake();
  }
  function rain(on) { set.rain = on; save(); $('rain').setAttribute('aria-pressed', String(on)); nextDrop = 0.3; wake(); }
  $('lens').addEventListener('click', () => lens(!set.lens));
  $('rain').addEventListener('click', () => rain(!set.rain));
  $('lens').setAttribute('aria-pressed', String(set.lens)); root.classList.toggle('has-lens', set.lens);
  $('rain').setAttribute('aria-pressed', String(set.rain));

  // ---- full screen -------------------------------------------------------------------------------------
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFill = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  let awake = null;
  async function stayAwake(yes) {       // so the screen doesn't go dark while the water is all there is
    try {
      if (yes && navigator.wakeLock && !awake) { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); }
      if (!yes && awake) awake.release();
    } catch (e) { awake = null; }
  }
  function fill() {
    if (fsElement()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    if (canFill) { try { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); if (p && p.catch) p.catch(quiet); } catch (e) { quiet(); } }
    else quiet();
  }
  // iPhones can't give a page the whole screen. There, everything but the water goes away; a tap
  // brings the grip back
  function quiet() { shut(true); root.classList.add('quiet', 'alone'); touched = -1e9; stayAwake(true); }
  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, () => {
    const on = !!fsElement();
    $('fill').querySelector('span').textContent = on ? 'Leave full screen' : 'Full screen';
    shut(on); stayAwake(on);
  });
  $('fill').addEventListener('click', fill);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (fsElement() || root.classList.contains('quiet')) stayAwake(true); wake(); });

  // With the panel shut, the handle and the mouse pointer go away when nothing moves for a while
  setInterval(() => { if (performance.now() - touched > 3000 && panel.classList.contains('shut')) root.classList.add('alone'); }, 500);
  for (const t of ['pointermove', 'pointerdown', 'keydown']) addEventListener(t, () => { touched = performance.now(); root.classList.remove('alone'); }, { passive: true });

  // F full screen, L lens, R rain, P panel, space a drop
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input:not([type="radio"])')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (!fsElement()) shut(true); return; }
    if (k === 'f') fill();
    else if (k === 'l') lens(!set.lens);
    else if (k === 'r') rain(!set.rain);
    else if (k === 'p') shut(!panel.classList.contains('shut'));
    else if (k === ' ' && !e.target.closest('button, a, input')) { waves.drop(W * (0.2 + Math.random() * 0.6), H * (0.2 + Math.random() * 0.6), 1.35); wake(); } else return;
    e.preventDefault();
  });

  // a phone's keyboard would cover the drawer: lift it on top
  if (window.visualViewport) for (const t of ['resize', 'scroll']) visualViewport.addEventListener(t, () => {
    const v = visualViewport, covered = v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop));
    root.style.setProperty('--keyboard', covered + 'px');
    if (ready) move();
  });
  if (!canFill && !navigator.standalone && /iPhone|iPod/.test(navigator.userAgent)) root.classList.add('is-iphone');

  let sizing = 0;
  addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(() => { if (ready) { layout(); wake(); } }, 120); });

  function start() {
    water = window.XoticWater && XoticWater(canvas, true);
    if (!water) { root.classList.add('no-water'); return; }
    listen();
    water.whenReady(async () => {
      try { await Promise.all([document.fonts.load(FONT, set.word || 'X'), document.fonts.load('600 10px Archivo', '18–55mmØ')]); } catch (e) { /* drawn in another font */ }
      colours(); layout();
      if (set.lens) water.lens.aim(W * 0.62, H * 0.5);
      wake();
    }, () => root.classList.add('no-water'));
  }
  start();
})();
