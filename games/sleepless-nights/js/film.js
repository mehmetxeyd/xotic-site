// The opening film: seven shots on the freeway, flames first, then a hard cut to black.
import { clamp, lerp } from './game.js';
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// c: camera (right, up, ahead of the car), t: target, f: field of view, r: roll in degrees, h: handheld shake
export const SHOTS = [
  { a: 0,    b: 4.3,  c: u => [lerp(3.4, 2.1, u), lerp(.50, .42, u), lerp(-34, -5.6, u ** .72)], t: u => [lerp(.4, 0, u), lerp(1.0, .72, u), 8], f: u => lerp(30, 58, u), r: -1.2, h: 1 },
  { a: 4.3,  b: 6.3,  c: u => [1.62, 1.18, lerp(1.0, .55, u)], t: () => [1.02, .80, -6], f: () => 66, r: 15, h: 1.3 },
  { a: 6.3,  b: 9.1,  c: u => [lerp(1.32, 1.48, u), lerp(.80, .74, u), lerp(-2.62, -2.95, u)], t: u => [-.35, .70, lerp(-2.75, -3.15, u)], f: () => 60, r: -13, h: 1.5 },
  { a: 9.1,  b: 11.0, c: u => [lerp(3.3, 2.5, u), .58, lerp(6.6, 5.0, u)], t: u => [-.1, .60, lerp(.6, .1, u)], f: () => 47, r: 4, h: 1.2 },
  { a: 11.0, b: 13.6, c: u => [lerp(4.7, 4.2, u), lerp(1.05, .8, u), lerp(-.6, -5.4, u)], t: u => [0, .66, lerp(-.9, -2.4, u)], f: () => 54, r: -4, h: 1.2 },
  { a: 13.6, b: 16.2, c: u => [lerp(8.6, 8.1, u), .92, lerp(-1.6, .4, u)], t: u => [0, .62, lerp(-.5, .1, u)], f: () => 34, r: 0, h: .7 },
  { a: 16.2, b: 19.0, c: u => [lerp(-1.5, -.7, u), lerp(.78, .95, u), lerp(-5.0, -26, u ** 1.7)], t: () => [0, .75, 10], f: u => lerp(64, 44, u), r: 1.5, h: 1 },
];
export const END = 19.0, TITLE_END = 23.6;
// time, amplitude; long burns are [start, end, level]
const BANGS = [[.75, .6], [.90, .9], [1.10, .7], [2.55, .8], [4.5, .5], [6.65, .30], [6.95, .34], [7.30, .9], [9.3, .9], [9.62, 1.1], [11.05, .8], [14.1, .30], [14.6, .7], [15.35, .5], [16.9, 1.2], [18.2, 1.3]];
const BURNS = [[2.9, 4.3, 1.0], [5.0, 6.3, .95], [7.6, 9.0, 1.2], [9.9, 10.9, .9], [11.4, 13.3, 1.15], [17.2, 18.1, .9]];
const RPM = [[0, 5200, .7], [.7, 6900, 1], [.76, 4700, 0], [1.4, 4300, .15], [2.5, 6400, 1], [4.2, 8300, 1], [4.35, 5600, .9], [6.2, 7700, 1], [6.4, 5400, .05], [7.25, 4600, .1], [7.5, 6900, 1], [9.05, 8500, 1], [9.2, 5900, .9], [11.0, 8450, 1], [11.12, 5600, 1], [13.5, 7600, 1], [13.7, 5200, .1], [14.6, 4300, .05], [15.3, 5000, .4], [16.2, 6100, 1], [16.88, 8500, 1], [16.98, 5900, 1], [18.18, 8450, 1], [18.28, 6000, 1], [19, 6700, 1]];

export class Film {
  constructor() { this.t = 0; this.i = 0; this.cut = -1; }
  update(dt) {
    const a = this.t; this.t += dt; const t = this.t, ev = []; for (const [q, v] of BANGS) if (q >= a && q < t) ev.push(v);
    let burn = 0; for (const [p, q, l] of BURNS) burn = Math.max(burn, l * ss(p, p + .06, t) * (1 - ss(q - .12, q, t)));
    let k = 0; while (k < RPM.length - 2 && RPM[k + 1][0] < t) k++; const A = RPM[k], B = RPM[k + 1], f = clamp((t - A[0]) / (B[0] - A[0]), 0, 1), rpm = lerp(A[1], B[1], f), load = lerp(A[2], B[2], f);
    const i = Math.max(0, SHOTS.findIndex(s => t < s.b)), s = SHOTS[t >= END ? SHOTS.length - 1 : i], u = clamp((t - s.a) / (s.b - s.a), 0, 1), cut = i !== this.cut; this.cut = i;
    return { ev, burn, rpm, load, c: s.c(u), tg: s.t(u), fov: s.f(u), roll: s.r * Math.PI / 180, h: s.h, cut, black: t >= END, done: t >= TITLE_END, shot: i };
  }
}
