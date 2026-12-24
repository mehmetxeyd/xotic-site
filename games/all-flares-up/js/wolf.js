// Wolf voices, rendered sample by sample. A howl is a held, slightly unsteady note: harmonics of a moving pitch
// pass through a mouth that opens and closes, the voice cracks between registers, and breath leaks around it.
export const RATE = 22050;
const lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k), TAU = Math.PI * 2;
function curve(pts) { return t => { let i = 1; while (i < pts.length - 1 && t > pts[i][0]) i++; const a = pts[i - 1], b = pts[i], k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); return lerp(a[1], b[1], ease(k)); }; }
const drift = (r, hz) => { let y = 0, v = 0; const k = 1 - Math.exp(-TAU * hz / RATE), g = Math.sqrt(1 / k); return () => { v += ((r() * 2 - 1) - v) * k; y += (v - y) * k; return y * g * 2.4; }; }; // slow random wander, about ±1

// kind: 'lone' long and lonely, 'low' an old deep voice, 'break' climbs and cracks, 'join' short and restless
export function* howl(r, kind = 'lone', f = 430) {
  const j = (a, b) => lerp(a, b, r()), hold = { lone: j(2.4, 3.8), low: j(2.6, 4.2), break: j(1.5, 2.3), join: j(.7, 1.5) }[kind], up = j(.28, .5), fall = j(.5, .9), tail = kind === 'join' ? j(.3, .6) : j(1.1, 1.9), T = up + hold + fall + tail, drop = j(.66, .76), st = kind === 'low' ? .8 : j(.58, .7);
  const p = [[0, f * st], [up * .55, f * (st + .12)], [up, f * j(.99, 1.02)]]; // slides up to the note
  if (kind === 'break') { const c = up + hold * j(.35, .55); p.push([c, f * 1.01], [c + .035, f * j(1.17, 1.28)], [up + hold, f * j(1.14, 1.2)]); } // the voice cracks upward
  else if (kind === 'join') { const n = 2 + (r() * 2 | 0); for (let i = 1; i <= n; i++) { const t = up + hold * i / n; p.push([t - .05, f * j(.97, 1.03)], [t, f * (i % 2 ? j(1.1, 1.24) : j(.88, 1))]); } }
  else p.push([up + hold * .5, f * j(.985, 1.01)], [up + hold, f * j(.965, .99)]);
  const e = p[p.length - 1][1]; p.push([up + hold + fall, e * .87], [up + hold + fall + .05, f * drop], [T, f * drop * j(.93, .97)]); // sags, slips to the lower register, dies away
  const pitch = curve(p), mouth = curve([[0, 1050], [up, 620], [up + hold * .8, 560], [up + hold + fall * .8, 1000], [up + hold + fall + .12, 640], [T, 470]]);
  const loud = curve([[0, 0], [.07, .28], [up, .8], [up + hold * .3, 1], [up + hold, .8], [up + hold + fall, .5], [up + hold + fall + .07, .22], [T - .25, .07], [T, 0]]);
  const N = Math.ceil((T + .05) * RATE), d = new Float32Array(N), w1 = drift(r, 1.6), w2 = drift(r, 7), w3 = drift(r, 4), H = 12, ph = new Float64Array(H + 1), amp = new Float64Array(H + 1), dA = new Float64Array(H + 1); let n1 = 0, n2 = 0, b1 = 0, b2 = 0, base = 0;
  for (let i = 0; i < N; i++) {
    const t = i / RATE, wob = 1 + .007 * w1() + .0075 * w2(), f0 = pitch(t) * wob; base += TAU * f0 / RATE; const L = loud(t) * (1 + .13 * w3());
    if (i % 64 === 0) { const F1 = mouth(t), F2 = F1 * 1.55 + 620, push = .55 + .45 * loud(t); for (let h = 1; h <= H; h++) { const q = f0 * h, res = (c, w) => 1 / (1 + ((q - c) / w) ** 2); const a = q > 7000 ? 0 : Math.pow(h, -1.15 - .9 * (1 - push)) * (res(F1, 210) + .20 * res(F2, 300) + .035 * res(3000, 700) + .012); dA[h] = (a - amp[h]) / 64; if (!i) { amp[h] = a; dA[h] = 0; } } }
    let s = 0; for (let h = 1; h <= H; h++) { amp[h] += dA[h]; s += amp[h] * Math.sin(base * h + h * h * .7); }
    const rough = Math.max(0, 1 - t / .2) + Math.max(0, 1 - Math.abs(t - (up + hold + fall + .05)) / .09); if (rough > 0) s *= 1 - .45 * rough * (.5 + .5 * Math.sin(base * .5)); // a rasp where the voice catches
    const F = TAU * mouth(t) / RATE, x = r() * 2 - 1; n1 += F * n2; n2 += F * (x - n1 - .45 * n2); s += n2 * (.016 + .03 * Math.max(0, 1 - t / .25) + .012 * (t > up + hold + fall ? 1 : 0)); // breath
    d[i] = s * L; if (i % 3000 === 2999) yield;
  }
  return level(d, .8);
}
// throat pulses at an uneven 25 to 60 a second, shaped by a half-open mouth
export function* growl(r, snap = false) {
  const j = (a, b) => lerp(a, b, r()), T = snap ? j(.55, .8) : j(1.3, 2.2), N = Math.ceil(T * RATE), d = new Float32Array(N), rate = j(30, 42), w = drift(r, 3), s1 = drift(r, 2.2); const band = [[j(105, 135), 60, 1], [j(290, 360), 110, .95], [j(560, 700), 170, .8], [j(1050, 1300), 260, snap ? .5 : .22], [2300, 700, snap ? .22 : .05]].map(([f, q, g]) => ({ a: TAU * f / RATE, q: q / f, g, l: 0, b: 0 }));
  let next = 0, e = 0, k = 1, lp = 0; const env = curve(snap ? [[0, 0], [.03, 1], [T * .5, .7], [T, 0]] : [[0, 0], [T * .18, .7], [T * .45, 1], [T * .7, .6], [T * .82, .8], [T, 0]]);
  for (let i = 0; i < N; i++) { const t = i / RATE; if (t >= next) { next = t + 1 / (rate * (1 + .35 * w()) * j(.72, 1.3) * (snap ? 1.5 : 1)); k = j(.62, 1); e = 1; } e *= 1 - 1 / (RATE * .0075); const x = (r() * 2 - 1); lp += (x - lp) * .5; const src = (lp * .85 + (e > .93 ? .45 : 0)) * e * k + x * .035; let s = 0; for (const b of band) { b.l += b.a * b.b; b.b += b.a * (src - b.l - b.q * b.b); s += b.b * b.g * b.q; } d[i] = s * env(t) * (1 + .22 * s1()); if (i % 3000 === 2999) yield; }
  let q = 0; for (const v of d) q += v * v; q = Math.sqrt(q / N); for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] / q * .75); // the throat saturates
  if (snap) { const c = N * .12 | 0; for (let i = 0; i < 260; i++) d[c + i] += (r() * 2 - 1) * Math.exp(-i / 45) * .11; } // teeth
  return level(d, .85);
}
export const now = g => { let s; do s = g.next(); while (!s.done); return s.value; };
function level(d, k) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= k / m; return d; }
