// Keeps the picture smooth. Finds how often the screen refreshes, draws on an even beat that fits it, and
// trades detail for speed in small steps when frames come late. Knows nothing about the game itself.

// Steps from best to fastest: share of full resolution, edge smoothing (samples, or in the final pass where "edge"
// is set), shadow redraw interval, detail distance. "out" is the size of the finished picture, which the browser
// stretches to the window; without it the final pass would cost the same on every step. "plain" steps drop lens
// effects, frost and fine relief: they keep the game playable where no graphics chip helps at all.
export const LADDER = [
  { s: 1, aa: 4, every: 1, lod: 1, edge: 0 }, { s: 1, aa: 2, every: 2, lod: 1, edge: 0 }, { s: .88, aa: 2, every: 2, lod: .92, edge: 0 }, { s: .78, aa: 2, every: 2, lod: .86, edge: 0 }, { s: .74, aa: 0, every: 2, lod: .8, edge: 1 },
  { s: .64, aa: 0, every: 3, lod: .72, edge: 1, out: .9 }, { s: .55, aa: 0, every: 3, lod: .62, edge: 1, out: .78 }, { s: .46, aa: 0, every: 3, lod: .52, edge: 1, out: .66 },
  { s: .40, aa: 0, every: 4, lod: .42, plain: 1, out: .5 }, { s: .32, aa: 0, every: 6, lod: .34, plain: 1, out: .4 }, { s: .25, aa: 0, every: 8, lod: .28, plain: 1, out: .32 },
];
// A fixed quality only gives up resolution.
export const fixed = q => [1, .93, .86, .8, .74, .68, .62, .56, .5].filter(s => s >= q.min - .001).map(s => ({ s, aa: q.msaa, every: q.every, lod: 1 }));
const cost = l => ((l.plain ? .05 : .12) + .1 * (l.out || 1) ** 2 * (l.plain ? .4 : 1) + l.s * l.s * (1 + l.aa * .09)) * (.8 + .2 * l.lod) * (1 + .12 / l.every);
const pct = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };

export class Pace {
  constructor(levels = LADDER, level = 0, o = {}) { this.late = o.late ?? .10; this.refresh = 1000 / 60; this.beats = []; this.n = this.n0 = 1; this.set(levels, level); this.last = -1e9; this.prev = 0; this.fps = 0; this.stall = 0; }
  set(levels, level) { this.levels = levels; this.level = Math.max(0, Math.min(levels.length - 1, level)); this.hold = levels.map(() => 0); this.until = levels.map(() => 0); this.fastUntil = 0; this.fastHold = 30000; this.slowHold = 60000; this.fresh = true; this.rest(); }
  get T() { return this.n * this.refresh; }
  get now() { return this.levels[this.level]; }
  rest(ms = 900) { this.wait = ms; this.d = []; this.c = []; this.g = []; this.calm = 0; }   // loading, a hidden tab, a new match: don't judge these frames
  // the screen's own beat, from every animation callback, drawn or not
  beat(t) {
    const d = t - this.prev; this.prev = t; if (d < 2 || d > 60) return; this.beats.push(d); if (this.beats.length < 90) return;
    const b = pct(this.beats, .15); this.beats.length = 0; if (b < this.refresh * .8) this.screen(b);
  }
  // Never believe a screen slower than 60 a second unless nothing else explains it: a busy browser looks the same.
  screen(ms, sure) { if (!sure) ms = Math.min(ms, 1000 / 60); const hz = [30, 48, 50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 200, 240, 280, 360].find(h => Math.abs(1000 / h - ms) < ms * .045); this.refresh = hz ? 1000 / hz : ms; this.n = this.n0 = Math.max(1, Math.floor(1000 / 60 / this.refresh + .12)); this.rest(400); }
  due(t) { return this.n === 1 || t - this.last >= this.T - this.refresh * .5; }
  // one drawn frame: when, script time, graphics time (null when the browser won't say). True when the step or beat changed.
  frame(t, cpu, gpu) {
    const d = t - this.last; this.last = t; if (d > 250) { if (++this.stall < 8) { this.rest(); return false; } this.stall = 0; this.fps = 1000 / d; if (this.level === this.levels.length - 1) return false; this.level = this.levels.length - 1; return true; } this.stall = Math.max(0, this.stall - 1); if (this.wait > 0) { this.wait -= d; return false; }
    this.d.push(d); this.c.push(cpu); if (gpu > 0) this.g.push(gpu); let sum = 0; for (const x of this.d) sum += x; if (this.d.length < 24 || sum < 600) return false;
    const r = this.judge(t, sum); this.d.length = this.c.length = this.g.length = 0; return r;
  }
  judge(t, sum) {
    const T = this.T, late = this.d.filter(x => x > T + this.refresh * .45).length / this.d.length, g = this.g.length > 7 ? pct(this.g, .85) : null, c = pct(this.c, .85), busy = Math.max(g ?? 0, c) / T, last = this.levels.length - 1; this.fps = 1000 * this.d.length / sum; this.gpu = g; this.cpu = c;
    if (late > this.late || (g !== null && this.level < last && Math.max(g, g * .85 + c) > T * .88)) { // keep some air: a frame that is only just ready in time is late as soon as anything else happens
      this.calm = 0;
      this.fresh = false; const hidden = g !== null && busy < .55; // late although script and chip report little work: the browser itself is behind, and fewer, lighter objects help it too
      if (hidden && this.level === last) { const m = pct(this.d, .5); if (++this.odd > 3 && m > T * 1.4 && this.n === 1) { this.odd = 0; this.screen(m, true); return true; } }
      if (this.n < this.n0) { this.n++; this.fastUntil = t + this.fastHold; this.fastHold *= 3; return true; }              // the faster beat was too much
      if (this.level === last) { if (T < 26) { this.n++; this.fastUntil = t + this.slowHold; this.slowHold = Math.min(600000, this.slowHold * 3); this.until.fill(0); return true; } return false; }                                       // an even slower beat looks better than an uneven one
      const k = g !== null && !hidden ? Math.max(1, Math.min(4, Math.ceil(Math.log(busy / .72) / Math.log(1.24)))) : late > .5 ? 3 : late > .25 || g === null ? 2 : 1, to = Math.min(last, this.level + k);
      for (let i = this.level; i < to; i++) { this.hold[i] = Math.min(600000, Math.max(30000, this.hold[i] * 2)); this.until[i] = t + this.hold[i]; } this.level = to; return true;
    }
    this.odd = 0; if (late > .04) { this.calm = 0; return false; }
    if (++this.calm < (this.fresh ? 2 : 5)) return false; // at the start climb quickly, until the first step that is too much
    if (this.n > this.n0 && busy * T < .6 * (this.n - 1) * this.refresh && (g !== null || this.calm > 14) && t > this.fastUntil) { this.n--; this.calm = 0; return true; }
    if (this.level > 0) { const up = this.level - 1; if (t < this.until[up] || (g !== null && g * cost(this.levels[up]) / cost(this.now) > T * .66)) return false; this.level = up; this.calm = 0; return true; }
    if (this.n > 1 && this.n <= this.n0 && t > this.fastUntil && (g !== null ? Math.max(g, c) < .62 * (this.n - 1) * this.refresh : this.calm > 16)) { this.n--; this.calm = 0; return true; }
    return false;
  }
}

// Time the graphics chip spends on a frame, where the browser offers it.
export class GpuClock {
  constructor(gl) { this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.free = []; this.wait = []; this.on = null; this.ms = 0; }
  begin() { if (!this.x || this.on || this.wait.length > 3) return; this.on = this.free.pop() || this.gl.createQuery(); this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.on); }
  end() { if (!this.on) return; this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.wait.push(this.on); this.on = null; }
  read() { // newest finished measurement in ms, or 0
    if (!this.x) return 0; let ms = 0; const bad = this.gl.getParameter(this.x.GPU_DISJOINT_EXT); while (this.wait.length && this.gl.getQueryParameter(this.wait[0], this.gl.QUERY_RESULT_AVAILABLE)) { const q = this.wait.shift(), v = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) / 1e6; this.free.push(q); if (!bad && v > .05 && v < 500) ms = v; } return ms;
  }
}

// What draws the picture, and a sensible first step for it.
export function chip(gl) { const x = gl.getExtension('WEBGL_debug_renderer_info'); let n = ''; try { n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { } const m = n.match(/^ANGLE \([^,]*, ?(.*?)(?:, ?[^,]*)?\)$/); return { raw: n, name: (m ? m[1] : n).replace(/^ANGLE Metal Renderer: /, '').replace(/ (Direct3D|OpenGL|vs_|\(0x).*$/, '').replace(/\((R|TM)\)/g, '').trim(), soft: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(n) }; }
// Start on the light side and climb: the first seconds should be smooth, and a strong chip gets to the top in moments.
export function guess(c) { const n = c.name; if (c.soft) return 9; if (/RTX|RX [6-9]\d\d\d|M\d+ (Pro|Max|Ultra)/i.test(n)) return 2; if (/Apple M\d|GTX|RX \d|Arc/i.test(n)) return 3; if (/UHD|HD Graphics|Mali|Adreno/i.test(n)) return 7; if (/Intel|Iris|Radeon.*Graphics|Vega/i.test(n)) return 6; return 5; }
