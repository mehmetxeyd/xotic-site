// The underground car, built from numbers: 16 m long, six double doors, seats along the walls.
// z runs along the train (the driver's cab is at +z), y = 0 is the platform and the car floor.
import { THREE, PI, sin, cos, abs, min, max, floor, sqrt, hypot, atan2, clamp, lerp } from './util.js';
import { Sheet, Geo, roundRect } from './atlas.js';

export const W = 1.32, WI = 1.22, YB = -.28, YT = 2.28, Z0 = -8, ZF = 7.77, GE = .997, Z1 = ZF + .23 * sqrt(sqrt(1 - GE ** 4)), IZ0 = -7.86, IZ1 = 6.35, DOORS = [4.75, 0, -4.75], DH = .625, DT = 2.08, IH = 2.0, CX = .86, CY = 2.2, OX = 1.362, LW = .638, SLIDE = .612;
const WY = [.98, 1.92], GAPS = [[1.36, 2.31], [2.44, 3.39]];
export const WINDOWS = [[-7.35, -6.15], ...[0, -4.75].flatMap(d => GAPS.map(([a, b]) => [d + a, d + b]))];
export const BENCHES = [[.74, 4.01], [-4.01, -.74], [-7.8, -5.49]];
const PART = [[.74, 1], [4.01, -1], [-.74, -1], [-4.01, 1], [-5.49, -1]];
// Materials (see the switch in glsl.js)
export const M = { yellow: 0, rubber: 1, steel: 2, wall: 3, ceil: 4, lino: 5, seat: 6, panel: 7, pole: 8, under: 9, light: 10, head: 11, tail: 12, cab: 13, roof: 14, decal: 15, led: 16, decalIn: 17, floor: 20, tile: 21, conc: 22, green: 23, ballast: 24, sleeper: 25, rail: 26, lamp: 27, sign: 28, prop: 29, tunnel: 30 };

const SR = .55, SA = 75 * PI / 180, SL = SR * SA;                      // roof shoulder: radius, angle, length
const curve = []; for (let i = 0; i <= 10; i++) { const t = i / 10 * SA; curve.push([W - SR + SR * cos(t), YT + SR * sin(t)]); } for (let i = 1; i <= 8; i++) { const x = curve[10][0] * (1 - i / 8); curve.push([x, curve[10][1] + .1 * (1 - (x / curve[10][0]) ** 2)]); }
const polar = curve.map(([x, y]) => [atan2(y - YT, x), hypot(x, y - YT)]);
const gauge = (x, y) => { x = abs(x); if (y <= YT) return x / W; const a = atan2(y - YT, x), r = hypot(x, y - YT); let k = 1; while (k < polar.length - 1 && polar[k][0] < a) k++; const [a0, r0] = polar[k - 1], [a1, r1] = polar[k]; return r / lerp(r0, r1, clamp((a - a0) / (a1 - a0 || 1))); };
// The front is a cushion shape. It gets endlessly steep at its rim, so it stops at GE, and the walls and the roof (Z1) reach exactly up to there.
const bulge = g => .23 * sqrt(sqrt(1 - min(GE, g) ** 4));
export const frontZ = (x, y) => ZF + bulge(gauge(x, y));

export function sheets(A) {
  const S = {}, L = Z1 - Z0, zz = DOORS.flatMap(d => [d - LW, d, d + LW]);
  for (const s of [1, -1]) {
    const k = s > 0 ? 'R' : 'L', u = z => s > 0 ? Z1 - z : z - Z0, zOf = q => s > 0 ? Z1 - q : Z0 + q, si = s > 0 ? 0 : 6;
    const leaf = (q, v) => { const y = v + YB, z = zOf(q); if (y < -.02 || y > 2.12) return 0; for (let d = 0; d < 3; d++) if (abs(z - DOORS[d]) < LW) return si + d * 2 + (z > DOORS[d] ? 1 : 0) + 1; return 0; };
    S['out' + k] = A.add(new Sheet('out' + k, L, YT - YB + SL, 190, (q, v, o) => { const f = YT - YB, l = leaf(q, v); o[2] = zOf(q); if (v <= f) { o[0] = s * (l ? OX : W); o[1] = YB + v; o[3] = s; o[4] = o[5] = 0; } else { const t = (v - f) / SR; o[0] = s * (W - SR + SR * cos(t)); o[1] = YT + SR * sin(t); o[3] = s * cos(t); o[4] = sin(t); o[5] = 0; } }, { ub: zz.map(u), vb: [-.02 - YB, 2.12 - YB, YT - YB, YT - YB + SL / 3, YT - YB + SL * 2 / 3], leaf, side: s, zu: u, uz: zOf, was: 15.77, grew: s > 0 ? 1 : 0 }));   // was, grew: older saves have a slightly shorter wall that ended here (1) or at the far end (0)
    const iu = z => s > 0 ? z - IZ0 : IZ1 - z, iz = q => s > 0 ? IZ0 + q : IZ1 - q, il = (q, v) => { const z = iz(q); if (v > DT) return 0; for (let d = 0; d < 3; d++) if (abs(z - DOORS[d]) < DH) return si + d * 2 + (z > DOORS[d] ? 1 : 0) + 1; return 0; };
    S['in' + k] = A.add(new Sheet('in' + k, IZ1 - IZ0, IH, 116, (q, v, o) => { o[0] = s * (il(q, v) ? OX - .035 : WI); o[1] = v; o[2] = iz(q); o[3] = -s; o[4] = o[5] = 0; }, { ub: DOORS.flatMap(d => [d - DH, d, d + DH]).map(iu), leaf: il, group: 'in', side: s, zu: iu, uz: iz }));
  }
  S.front = A.add(new Sheet('front', 2 * W, 3.2, 170, (u, v, o) => { let x = u - W, y = v + YB; const e = .004, f = frontZ; o[0] = x; o[1] = y; o[2] = f(x, y); const k = min(1, .99 / max(gauge(x, y), .01)); x *= k; if (y > YT) y = YT + (y - YT) * k; let nx = -(f(x + e, y) - f(x - e, y)) / (2 * e), ny = -(f(x, y + e) - f(x, y - e)) / (2 * e); nx = clamp(nx, -6, 6); ny = clamp(ny, -6, 6); const l = hypot(nx, ny, 1); o[3] = nx / l; o[4] = ny / l; o[5] = 1 / l; }, { cell: .22, ub: [.03, .08, .15, 2 * W - .15, 2 * W - .08, 2 * W - .03], vb: [2.45, 2.56, 2.67, 2.78, 2.89, 3, 3.1] }));
  S.rear = A.add(new Sheet('rear', 2 * W, 3.16, 150, (u, v, o) => { o[0] = W - u; o[1] = v + YB; o[2] = Z0; o[3] = o[4] = 0; o[5] = -1; }));
  S.floor = A.add(new Sheet('floor', IZ1 - IZ0, 2 * WI, 108, (u, v, o) => { o[0] = v - WI; o[1] = 0; o[2] = IZ0 + u; o[3] = 0; o[4] = 1; o[5] = 0; }, { group: 'in' }));
  S.ceil = A.add(new Sheet('ceil', IZ1 - IZ0, 2 * CX, 64, (u, v, o) => { o[0] = v - CX; o[1] = CY; o[2] = IZ0 + u; o[3] = 0; o[4] = -1; o[5] = 0; }, { group: 'in' }));
  S.endA = A.add(new Sheet('endA', 2 * WI, CY, 100, (u, v, o) => { o[0] = u - WI; o[1] = v; o[2] = IZ0; o[3] = o[4] = 0; o[5] = 1; }, { group: 'in' }));
  S.endB = A.add(new Sheet('endB', 2 * WI, CY, 100, (u, v, o) => { o[0] = WI - u; o[1] = v; o[2] = IZ1; o[3] = o[4] = 0; o[5] = -1; }, { group: 'in' }));
  // bench profile: up the front, over the cushion, up the back
  const prof = smoothPoly([[.70, .05], [.70, .43], [1.09, .405], [1.165, .95]], [.045, .05]);
  S.bench = []; S.part = [];
  for (const s of [1, -1]) {
    for (const [a, b] of BENCHES) S.bench.push(A.add(new Sheet('bench', b - a, prof.len, 104, (u, v, o) => { const [x, y, nx, ny] = prof(v); o[0] = s * x; o[1] = y; o[2] = s > 0 ? a + u : b - u; o[3] = s * nx; o[4] = ny; o[5] = 0; }, { group: 'in', cell: .2, vb: [.33, .37, .41, .69, .74, .79], a, b, side: s })));   // finer where the cushion bends
    for (const [z, d] of PART) for (const f of [1, -1]) S.part.push(A.add(new Sheet('part', .6, 1.26, 104, (u, v, o) => { o[0] = s * (1.21 - (s * f > 0 ? .6 - u : u)); o[1] = .06 + v; o[2] = z + f * .016; o[3] = o[4] = 0; o[5] = f; }, { group: 'in', side: s, z, f })));
  }
  for (const s of [1, -1]) S['plat' + (s > 0 ? 'R' : 'L')] = A.add(new Sheet('plat', 23, 4.85, 40, (u, v, o) => { o[0] = s * (1.42 + v); o[1] = 0; o[2] = u - 11.5; o[3] = 0; o[4] = 1; o[5] = 0; }, { group: 'plat', cell: .5, side: s }));
  return S;
}
function smoothPoly(P, r) {
  const pts = []; P.forEach((p, i) => { if (i === 0 || i === P.length - 1) { pts.push(p); return; } const a = P[i - 1], b = P[i + 1], R = r[i - 1], da = hypot(a[0] - p[0], a[1] - p[1]), db = hypot(b[0] - p[0], b[1] - p[1]), q0 = [p[0] + (a[0] - p[0]) / da * R, p[1] + (a[1] - p[1]) / da * R], q1 = [p[0] + (b[0] - p[0]) / db * R, p[1] + (b[1] - p[1]) / db * R]; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push([0, 1].map(m => (1 - t) ** 2 * q0[m] + 2 * t * (1 - t) * p[m] + t * t * q1[m])); } });
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const f = v => { v = clamp(v, 0, L[L.length - 1] - 1e-6); let i = 1; while (L[i] < v) i++; const t = (v - L[i - 1]) / (L[i] - L[i - 1]), a = pts[i - 1], b = pts[i], q = k => { const m = pts[max(0, k - 1)], n = pts[min(pts.length - 1, k + 1)], x = n[0] - m[0], y = n[1] - m[1], l = hypot(x, y); return [-y / l, x / l]; }, n0 = q(i - 1), n1 = q(i), nx = lerp(n0[0], n1[0], t), ny = lerp(n0[1], n1[1], t), l = hypot(nx, ny); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), nx / l, ny / l]; };
  f.len = L[L.length - 1]; return f;
}

// What counts towards a finished job. LOW, LOWF: a little above the platform's edge and the planks in front of the train.
export function parts(A, S) {
  const y = v => v - YB, LOW = .07, LOWF = .13;
  for (const [k, side] of [['R', 'right'], ['L', 'left']]) {
    const s = S['out' + k], i = S['in' + k], r = (a, b, y0, y1) => { const p = s.zu(a), q = s.zu(b); return [s, min(p, q), y(y0), max(p, q), y(y1)]; }, ri = (a, b, y0, y1) => { const p = i.zu(a), q = i.zu(b); return [i, min(p, q), y0, max(p, q), y1]; }, g = [[.65, 4.1], [-4.1, -.65], [-7.98, -5.4]];
    // everything below the platform's edge and high up on the roof is out of sight
    A.part(`Roof edge, ${side}`, 'out', [r(Z0, Z1, 2.13, 2.70)], [r(Z0, Z1, 2.13, 3.01)]); A.part('', '', []);   // the empty one keeps the numbers in old saves right
    A.part(`Cab door, ${side}`, 'out', [r(5.4, Z1, LOW, 2.13)], [r(5.4, Z1, YB, 2.13)]);
    g.forEach(([a, b], n) => { A.part(`Lower panel ${n + 1}, ${side}`, 'out', [r(a, b, LOW, .93)], [r(n === 2 ? Z0 : a, b, YB, .93)]); A.part(`Windows ${n + 1}, ${side}`, 'out', [r(a, b, .93, 2.13)], [r(n === 2 ? Z0 : a, b, .93, 2.13)]); });
    DOORS.forEach((d, n) => A.part(`Door ${n + 1}, ${side}`, 'out', [r(d - LW, d + LW, LOW, 2.12)], [r(d - LW - .02, d + LW + .02, YB, 2.13)]));
    [[.63, 4.12], [-4.12, -.63], [IZ0, -5.38]].forEach(([a, b], n) => { A.part(`Inside windows ${n + 1}, ${side}`, 'in', [ri(a, b, .97, IH)], [ri(a, b, 0, IH)]); });
    A.part(`Inside wall by the cab, ${side}`, 'in', [ri(5.38, IZ1, .04, IH)], [ri(5.38, IZ1, 0, IH)]); DOORS.forEach((d, n) => A.part(`Inside door ${n + 1}, ${side}`, 'in', [ri(d - DH, d + DH, .04, DT)], [ri(d - DH, d + DH, 0, DT)]));
  }
  const F = S.front, R = S.rear, ww = 2 * W; A.part('Front, windscreen', 'out', [[F, .04, y(.98), ww - .04, y(2.1)]], [[F, 0, y(.98), ww, y(2.1)]]); A.part('Front, lower half', 'out', [[F, .04, y(LOWF), ww - .04, y(.98)]], [[F, 0, 0, ww, y(.98)]]); A.part('Front, sign and brow', 'out', [[F, .10, y(2.1), ww - .10, y(2.42)], [F, .4, y(2.42), ww - .4, y(2.62)]], [[F, 0, y(2.1), ww, F.h]]);
  A.part('Back end', 'out', [[R, .02, y(LOWF), ww - .02, y(2.3)], [R, .3, y(2.3), ww - .3, y(2.56)]], [[R, 0, 0, ww, R.h]]);
  S.bench.forEach((b, n) => A.part(`Seats ${n % 3 + 1}, ${n < 3 ? 'right' : 'left'}`, 'in', [[b, 0, .04, b.w, b.h - .02]], [[b, 0, 0, b.w, b.h]]));
  for (let n = 0; n < S.part.length; n += 2) A.part(`Screen ${n / 2 % 5 + 1}, ${n < 10 ? 'right' : 'left'}`, 'in', [S.part[n], S.part[n + 1]].map(p => [p, .04, .04, p.w - .04, p.h - .02]), [S.part[n], S.part[n + 1]].map(p => [p, 0, 0, p.w, p.h]));
  const L = IZ1 - IZ0; for (let n = 0; n < 3; n++) { A.part(`Floor ${n + 1}`, 'in', [[S.floor, L * n / 3, .06, L * (n + 1) / 3, 2 * WI - .06]], [[S.floor, L * n / 3, 0, L * (n + 1) / 3, 2 * WI]]); } for (let n = 0; n < 3; n++) A.part(`Ceiling ${n + 1}`, 'in', [[S.ceil, L * n / 3, 0, L * (n + 1) / 3, 2 * CX]]);
  // the floor under the benches and the screens beside them can't be reached
  for (const p of S.part) if (PART.some(([z, d]) => z === p.z && d === p.f)) A.hide(p, p.side * p.f > 0 ? .08 : 0, 0, p.side * p.f > 0 ? .6 : .52, .43);
  for (const [a, b] of BENCHES) for (const s of [1, -1]) A.hide(S.floor, a - IZ0, s > 0 ? WI + .69 : 0, b - IZ0, s > 0 ? 2 * WI : WI - .69);
  for (const [k, e] of [['back', S.endA], ['cab', S.endB]]) A.part(`End wall, ${k}`, 'in', [[e, .06, .12, e.w - .06, 1.98]], [[e, 0, 0, e.w, e.h]]);
}

// Geometry. lite: for the trains that only pass through.
export function build(S, D, lite) {
  const o = new Geo(), roof = new Geo(), gl = new Geo(), seg = lite ? 2 : 5, m = (id, ins = 0, leaf = 0, g = o) => { g.mat = id; g.ins = ins; g.leaf = leaf; }, rg = (s, u0, v0, u1, v1, r, w, h, q = {}) => o.ring(s, u0, v0, u1, v1, r, w, h, { seg, ...q });
  const hole = (s, rects, w, h, uv0, off = 0) => { const c = [[0, 0], [w, 0], [w, h], [0, h]].map(([a, b]) => new THREE.Vector2(a + uv0[0], b + uv0[1])), H = rects.map(r => roundRect(...r, seg).map(p => new THREE.Vector2(p[0], p[1]))), F = THREE.ShapeUtils.triangulateShape(c, H), all = c.concat(...H), id = all.map(p => { const q = s.pos(p.x, p.y, off); return o.vert(...q, p.x, p.y, ...s.at(p.x, p.y)); }); for (const f of F) o.tri(id[f[0]], id[f[1]], id[f[2]]); };
  for (const [k, s] of [['R', 1], ['L', -1]]) {
    const so = S['out' + k], si = S['in' + k], sp = (sh, a, b) => { const p = sh.zu(a), q = sh.zu(b); return p < q ? [p, q] : [q, p]; }, win = (sh, a, b, y, r) => { const [u0, u1] = sp(sh, a, b); return [u0, WY[0] + y, u1, WY[1] + y, r]; };
    const flatO = { ...so, at: so.at, A: so.A, pos: (u, v, off = 0) => [s * (W + off), YB + v, so.uz(u), s, 0, 0] }, flatI = { ...si, pos: (u, v, off = 0) => [s * (WI - off), v, si.uz(u), -s, 0, 0] };   // the walls behind the door leaves
    flatO.at = (u, v) => so.at(u, v); flatI.at = (u, v) => si.at(u, v);
    const doorO = DOORS.map(d => { const [a, b] = sp(so, d - DH, d + DH); return [a, -YB, b, DT - YB, .06]; }), doorI = DOORS.map(d => { const [a, b] = sp(si, d - DH, d + DH); return [a, .001, b, IH - .001, .02]; });
    m(M.yellow); hole(flatO, [...WINDOWS.map(([a, b]) => win(so, a, b, -YB, .11)), ...doorO], so.w, YT - YB, [0, 0]); o.patch(so, 0, YT - YB, so.w, YT - YB + SL, { nv: lite ? 3 : 8, nu: 8 });
    m(M.rubber); { const [a, b] = sp(so, 6.62, 7.36); m(M.yellow); rg(so, a, .02 - YB, b, 2.1 - YB, .06, .02, .006); m(M.cab); o.patch(so, a + .13, .95 - YB, b - .13, 1.9 - YB, { r: .1, off: .004 }); m(M.rubber); rg(so, a + .13, .95 - YB, b - .13, 1.9 - YB, .1, .035, .014); m(M.steel); if (!lite) for (const z of [6.55, 7.43]) o.bar([s * 1.375, .55, z], [s * 1.375, 1.5, z], .014, 6); o.bar([s * 1.35, 1.0, 6.72], [s * 1.35, 1.0, 6.84], .012, 6); }
    m(M.wall, 1); hole(flatI, [...WINDOWS.map(([a, b]) => win(si, a, b, 0, .11)), ...doorI], si.w, IH, [0, 0]);
    // reveals: the thickness of the wall around every opening
    const rev = (r, f, mat) => { m(mat, 1); let p0 = null, first = null; for (const [u, v, nu, nv] of roundRect(...r, seg)) { const z = so.uz(u), y = v + YB, nz = -nu * (s > 0 ? -1 : 1), a = o.vert(s * W, y, z, 0, -nv, nz, z, y), b = o.vert(s * WI, y, z, 0, -nv, nz, z, y); if (p0) o.quad(p0[0], a, b, p0[1]); else first = [a, b]; p0 = [a, b]; } o.quad(p0[0], first[0], first[1], p0[1]); };
    for (const [a, b] of WINDOWS) { const w = win(so, a, b, -YB, .11); rev(w, 0, M.rubber); m(M.rubber); rg(flatO, ...w, .045, .016); m(M.steel); if (!lite) { const y = 1.66; o.box(s > 0 ? 1.285 : -1.3, y - .012, a, s > 0 ? 1.3 : -1.285, y + .012, b); } m(M.rubber, 1); rg(flatI, ...win(si, a, b, 0, .11), .035, .01);
      const [u0, u1] = sp(so, a, b); gl.mat = 0; gl.leaf = 0; gl.ins = 0; gl.patch({ pos: (u, v) => [s * 1.29, YB + v, so.uz(u), s, 0, 0], at: (u, v) => so.at(u, v) }, u0, WY[0] - YB, u1, WY[1] - YB, { r: .11, s2: (u, v) => si.at(si.zu(so.uz(u)), v + YB) }); }
    for (const r of doorO) rev(r, 0, M.steel);
    // door leaves
    DOORS.forEach((d, n) => { for (const h of [0, 1]) {
      const id = (s > 0 ? 0 : 6) + n * 2 + h + 1, a = h ? d + .004 : d - LW, b = h ? d + LW : d - .004, [u0, u1] = sp(so, a, b), v0 = -.02 - YB, v1 = 2.12 - YB, wa = h ? d + .15 : d - .49, wb = h ? d + .49 : d - .15, [w0, w1] = sp(so, wa, wb), w = [w0, .93 - YB, w1, 1.92 - YB, .1];
      const lo = { pos: (u, v, off = 0) => [s * (OX + off), YB + v, so.uz(u), s, 0, 0], at: (u, v) => so.at(u, v) }, li = { pos: (u, v, off = 0) => [s * (OX - .035 - off), v, si.uz(u), -s, 0, 0], at: (u, v) => si.at(u, v) };
      m(M.yellow, 0, id); { const c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => new THREE.Vector2(...p)), H = roundRect(...w, seg).map(p => new THREE.Vector2(p[0], p[1])), F = THREE.ShapeUtils.triangulateShape(c, [H]), all = c.concat(H); const q = all.map(p => o.vert(...lo.pos(p.x, p.y), p.x, p.y, ...so.at(p.x, p.y))); for (const f of F) o.tri(q[f[0]], q[f[1]], q[f[2]]); m(M.panel, 1, id); const q2 = all.map(p => { const z = so.uz(p.x), y = p.y + YB, u = si.zu(z); return o.vert(...li.pos(u, y), u, y, ...(y > 0 && y < IH ? si.at(clamp(u, 0, si.w), y) : si.at(clamp(u, 0, si.w), clamp(y, .002, IH - .002)))); }); for (const f of F) o.tri(q2[f[0]], q2[f[1]], q2[f[2]]);
        m(M.rubber, 0, id); H.forEach((p, i) => { const r = H[(i + 1) % H.length], z0 = so.uz(p.x), z1 = so.uz(r.x), y0 = p.y + YB, y1 = r.y + YB, l = hypot(z1 - z0, y1 - y0) || 1, cz = (wa + wb) / 2, cy = 1.42, nz = -(y1 - y0) / l, ny = (z1 - z0) / l, sg = (cz - z0) * nz + (cy - y0) * ny > 0 ? 1 : -1, N = [0, ny * sg, nz * sg]; const e = [[OX, y0, z0], [OX, y1, z1], [OX - .035, y1, z1], [OX - .035, y0, z0]].map(t => o.vert(s * t[0], t[1], t[2], ...N)); o.quad(...e); }); }
      m(M.yellow, 0, id); o.box(s > 0 ? OX - .035 : -OX, -.02, a, s > 0 ? OX : -OX + .035, 2.12, b, { faces: 'zZyY' });
      m(M.rubber, 0, id); rg(lo, ...w, .042, .014); { const e = h ? a : b; o.box(s > 0 ? OX - .036 : -OX - .003, -.02, e - .012, s > 0 ? OX + .003 : -OX + .036, 2.12, e + .012, { faces: 'xXzZ' }); } m(M.rubber, 1, id); { const [p, q] = sp(si, wa, wb); rg(li, p, .93, q, 1.92, .1, .036, .01); }
      m(M.rubber, 0, id); if (!lite) { const [gu0, gu1] = sp(so, h ? a + .05 : a + .01, h ? b - .01 : b - .05); o.patch(lo, gu0, .74 - YB, gu1, .75 - YB, { off: .002 }); }
      m(M.steel, 0, id); { const z = h ? d + .075 : d - .075; o.lathe(s * OX, 1.12, z, [[.034, 0], [.034, .01], [.022, .014], [.02, .008], [0, .008]], 12, p => [s * p[1], p[0], p[2]]); m(M.steel, 1, id); o.box(min(s * (OX - .05), s * (OX - .035)), .98, z - .014, max(s * (OX - .05), s * (OX - .035)), 1.2, z + .014); }
      gl.mat = 0; gl.leaf = id; gl.ins = 0; gl.patch({ pos: (u, v) => [s * (OX - .017), YB + v, so.uz(u), s, 0, 0], at: (u, v) => so.at(u, v) }, ...w.slice(0, 4), { r: .1, s2: (u, v) => si.at(si.zu(so.uz(u)), v + YB) });
    } });
    m(M.steel); o.box(min(s * W, s * 1.385), 2.125, -5.99, max(s * W, s * 1.385), 2.145, 5.99, { faces: 'xXyY' }); o.box(min(s * W, s * 1.385), -.045, -5.99, max(s * W, s * 1.385), -.022, 5.99, { faces: 'xXyY' }); m(M.steel, 1); for (const d of DOORS) o.box(min(s * WI, s * 1.33), -.012, d - DH, max(s * WI, s * 1.33), .003, d + DH);
    // light panel along the ceiling edge
    m(M.light, 1, 0, roof); { const n = hypot(WI - CX, CY - IH), nx = -(CY - IH) / n * s, ny = -(WI - CX) / n; for (let i = 0; i < 10; i++) { const za = lerp(IZ0, IZ1, i / 10) + .02, zb = lerp(IZ0, IZ1, (i + 1) / 10) - .02, q = [[WI, IH, za], [WI, IH, zb], [CX, CY, zb], [CX, CY, za]].map((p, j) => roof.vert(s * p[0], p[1], p[2], nx, ny, 0, j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0)); roof.quad(...q); } roof.mat = M.steel; for (let i = 0; i <= 10; i++) { const z = lerp(IZ0, IZ1, i / 10), q = [[WI, IH, z - .02], [WI, IH, z + .02], [CX, CY, z + .02], [CX, CY, z - .02]].map(p => roof.vert(s * p[0], p[1] - .001, p[2], nx, ny, 0)); roof.quad(...q); } }
  }
  m(M.ceil, 1, 0, roof); roof.patch(S.ceil, 0, 0, S.ceil.w, 2 * CX); m(M.roof, 0, 0, roof); { const x0 = curve[10][0], y0 = curve[10][1]; roof.grid(8, 1, (a, b) => { const x = lerp(-x0, x0, a), t = x / x0; return [x, y0 + .1 * (1 - t * t), lerp(Z0, Z1, b), .22 * t, 1, 0, x, b * 16]; }); for (const z of [-5, -1.5, 2, 5.2]) roof.box(-.55, 2.88, z - .7, .55, 3.02, z + .7, { bev: .03 }); }
  m(M.lino, 1); o.patch(S.floor, 0, 0, S.floor.w, 2 * WI);
  // front: one smooth face, then everything that sits on it
  const F = S.front, y = v => v - YB; m(M.yellow); { const nx = lite ? 14 : 30, X = i => { const t = i / nx * 2 - 1; return W * (t < 0 ? -1 : 1) * (1 - (1 - abs(t)) ** 1.7); }; o.grid(nx, lite ? 2 : 6, (a, b) => { const u = X(round(a * nx)) + W, v = b * (YT - YB); return [...F.pos(u, v), u, v, ...F.at(u, v)]; }); const top = [...curve, ...curve.slice(0, -1).reverse().map(([a, b]) => [-a, b])]; o.grid(top.length - 1, lite ? 7 : 15, (a, b) => { const c = top[round(a * (top.length - 1))], k = 1 - b ** 1.7, x = c[0] * k, yy = YT + (c[1] - YT) * k, u = x + W, v = yy - YB, q = F.pos(u, v); return [...q, u, v, ...F.at(u, v)]; }); }
  function round(x) { return Math.round(x); }
  m(M.rubber); o.patch(F, .13, y(1.0), 2.51, y(2.06), { r: .16, off: .004, nu: 22, nv: 3 }); m(M.cab); o.patch(F, .18, y(1.05), .93, y(2.01), { r: .12, off: .009, nu: 8, nv: 2 }); o.patch(F, .98, y(1.05), 1.66, y(2.01), { r: .04, off: .009, nu: 5, nv: 2 }); o.patch(F, 1.71, y(1.05), 2.46, y(2.01), { r: .12, off: .009, nu: 8, nv: 2 });
  m(M.rubber); o.patch(F, .57, y(2.17), 2.07, y(2.5), { r: .07, off: .005, nu: 14, nv: 4 }); m(M.led); { const [a, b, c, d] = D.led.front; o.patch(F, .63, y(2.205), 2.01, y(2.465), { off: .009, nu: 14, nv: 4, uv: [a, b, c, d] }); }
  m(M.yellow); rg(F, .955, y(-.02), 1.685, y(2.1), .04, .014, .005, { sub: lite ? 2 : 6 }); for (const u of [.42, 2.22]) { m(M.rubber); rg(F, u - .19, y(.4), u + .19, y(.66), .05, .05, .022, { sub: 2 }); m(M.head); o.patch(F, u - .17, y(.42), u + .17, y(.64), { r: .04, off: .006, nu: 4, uv: [u < 1 ? 0 : 1, 0, u < 1 ? 1 : 0, 1] }); m(M.tail); o.patch(F, u - .05, y(.29), u + .05, y(.34), { off: .006, r: .02 }); }
  m(M.steel); o.bar([.27, 1.0 - .1, 8.05], [.13, .9, 8.05], .012, 8); o.bar([.27, .9, 7.98], [.27, .9, 8.055], .02, 10); if (!lite) for (const [x, k] of [[-.95, 1], [.95, 1]]) { m(M.rubber); const a = F.pos(x + W, y(2.04), .02), b = F.pos(x * .72 + W, y(1.35), .022), c = F.pos(x * .78 + W, y(1.62), .025); o.bar(a.slice(0, 3), c.slice(0, 3), .009, 6); o.bar(b.slice(0, 3), F.pos(x * .84 + W, y(1.92), .02).slice(0, 3), .007, 6); }
  // back end
  const R = S.rear; m(M.yellow); { const c = curve.map(([a, b]) => [W - a, b - YB]).concat(curve.slice(0, -1).reverse().map(([a, b]) => [W + a, b - YB])), P = [...c, [2 * W, 0], [0, 0]].map(p => new THREE.Vector2(...p)), id = P.map(p => o.vert(...R.pos(p.x, p.y), p.x, p.y, ...R.at(p.x, p.y))); for (const f of THREE.ShapeUtils.triangulateShape(P, [])) o.tri(id[f[0]], id[f[1]], id[f[2]]); }
  rg(R, .95, y(-.02), 1.69, y(2.05), .05, .03, .012); m(M.cab); for (const [a, b] of [[.2, .82], [1.06, 1.58], [1.82, 2.44]]) o.patch(R, a, y(1.02), b, y(1.92), { r: .1, off: .004 }); m(M.rubber); for (const [a, b] of [[.2, .82], [1.06, 1.58], [1.82, 2.44]]) rg(R, a, y(1.02), b, y(1.92), .1, .04, .014);
  m(M.tail); for (const u of [.35, 2.29]) o.patch(R, u - .07, y(.4), u + .07, y(.54), { r: .05, off: .006 }); m(M.rubber); for (const u of [.35, 2.29]) rg(R, u - .07, y(.4), u + .07, y(.54), .05, .03, .02);
  // underneath
  m(M.under); o.box(-1.2, -.5, Z0 + .1, 1.2, YB + .02, Z1 - .05); for (const z of [4.9, -5.2]) { o.box(-1.02, -.78, z - 1.15, -.86, -.5, z + 1.15); o.box(.86, -.78, z - 1.15, 1.02, -.5, z + 1.15); if (!lite) for (const w of [-.8, .8]) for (const x of [-.72, .72]) o.bar([x - .06, -.62, z + w], [x + .06, -.62, z + w], .39, 20); } if (!lite) { o.box(-.95, -.86, -2.6, .95, -.48, -.6, { bev: .03 }); o.box(-.9, -.8, .2, .9, -.48, 1.9, { bev: .03 }); } o.bar([0, -.4, 7.7], [0, -.4, 8.22], .09, 12); o.box(-.16, -.56, 8.1, .16, -.24, 8.26, { bev: .03 }); o.bar([0, -.4, -7.9], [0, -.4, -8.25], .09, 12);
  // inside: end walls, seats, screens, poles
  m(M.wall, 1); for (const e of [S.endA, S.endB]) { o.patch(e, 0, 0, e.w, IH); { const q = [[0, IH], [e.w, IH], [WI + CX, CY], [WI - CX, CY]].map(p => o.vert(...e.pos(...p), ...p, ...e.at(...p))); o.quad(...q); } rg(e, .86, .02, 1.58, 1.96, .05, .02, .008); m(M.rubber, 1); m(M.steel, 1); o.bar([e === S.endB ? -.28 : .28, 1.02, e === S.endB ? IZ1 - .05 : IZ0 + .05], [e === S.endB ? -.16 : .16, 1.02, e === S.endB ? IZ1 - .05 : IZ0 + .05], .012, 8); m(M.wall, 1); }
  m(M.cab, 1); o.patch(S.endA, 1.02, 1.05, 1.42, 1.85, { r: .06, off: .004 }); m(M.rubber, 1); rg(S.endA, 1.02, 1.05, 1.42, 1.85, .06, .03, .01); o.box(-.36, 2.03, IZ1 - .1, .36, 2.19, IZ1 - .01, { faces: 'zxXy' }); m(M.led, 1); { const [a, b, c, d] = D.led.inside, q = [[.33, 2.05], [-.33, 2.05], [-.33, 2.17], [.33, 2.17]].map(([x, yy], i) => o.vert(x, yy, IZ1 - .102, 0, 0, -1, i === 0 || i === 3 ? a : c, i < 2 ? b : d)); o.quad(...q); }
  for (const b of S.bench) { m(M.seat, 1); o.patch(b, 0, 0, b.w, b.h, { nv: lite ? 8 : 26 }); m(M.panel, 1); o.box(min(b.side * 1.16, b.side * 1.22), .93, b.a, max(b.side * 1.16, b.side * 1.22), .965, b.b, { bev: .008 }); m(M.steel, 1); if (!lite) for (let z = b.a + .54; z < b.b - .2; z += .54) o.box(min(b.side * .72, b.side * 1.1), .43, z - .004, max(b.side * .72, b.side * 1.1), .437, z + .004); }
  for (const p of S.part) { m(M.panel, 1); o.patch(p, 0, 0, p.w, p.h); if (p.f > 0) { m(M.panel, 1); o.box(min(p.side * .61, p.side * 1.21), .06, p.z - .015, max(p.side * .61, p.side * 1.21), 1.32, p.z + .015, { faces: 'xXyY' }); m(M.pole, 1); const x = p.side * .6; o.bar([x, 0, p.z], [x, CY, p.z], .017, lite ? 6 : 12, { cap: 0 }); if (!lite) { o.lathe(x, 0, p.z, [[.035, 0], [.035, .012], [.018, .03]], 12); o.lathe(x, CY - .03, p.z, [[.018, 0], [.035, .018], [.035, .03]], 12); o.bar([x, 1.34, p.z], [p.side * 1.2, 1.34, p.z], .015, 10); } } }
  m(M.pole, 1); if (!lite) for (const s of [1, -1]) { o.bar([s * .6, 1.94, -7.7], [s * .6, 1.94, 6.25], .015, 10); for (const z of [-7.0, -2.4, 2.4, 6.1]) o.bar([s * .6, 1.94, z], [s * .6, CY, z], .012, 8, { cap: 0 }); }
  // stickers and lettering
  const dec = (s, u, v, h, name, ins = 0, leaf = 0, off = .0015) => { const r = D.at[name]; if (!r) return; m(ins ? M.decalIn : M.decal, ins, leaf); const w = h * r.asp; o.patch(s, u - w / 2, v - h / 2, u + w / 2, v + h / 2, { off, uv: r.uv, nu: s === F ? 6 : 1 }); };
  for (const k of ['R', 'L']) { const s = S['out' + k], si = S['in' + k], s1 = k === 'R' ? 0 : 6; dec(s, s.zu(6.1), y(.62), .2, 'number'); dec(s, s.zu(-7.7), y(.2), .11, 'number'); dec(s, s.zu(5.95), y(1.6), .3, 'crest'); dec(s, s.zu(1.02), y(.3), .13, 'small'); dec(s, s.zu(-3.9), y(1.98), .1, 'small'); DOORS.forEach((d, n) => { dec(s, s.zu(d + .32), y(1.28), .1, 'nosmoke', 0, s1 + n * 2 + 2); dec(si, si.zu(d - .32), 1.75, .1, 'lean', 1, s1 + n * 2 + 1); }); dec(s, s.zu(-5.75), y(1.62), .26, 'bike'); if (!lite) { [[1.0, 'adA'], [3.72, 'adB'], [-1.0, 'adC'], [-3.72, 'adD'], [-5.74, 'adA'], [-7.62, 'adC']].forEach(([z, n]) => dec(si, si.zu(z), 1.46, .52, n, 1)); dec(si, si.zu(5.85), 1.45, .62, 'map', 1); } }
  dec(F, 1.32, y(.3), .17, 'number', 0, 0, .004); dec(F, 1.32, y(.62), .2, 'crest', 0, 0, .004); if (!lite) { dec(S.endB, 1.86, 1.5, .5, 'rules', 1); dec(S.endB, .52, 1.52, .38, 'adB', 1); dec(S.endA, 1.95, 1.45, .55, 'adD', 1); dec(S.endA, .5, 1.45, .5, 'map', 1); dec(R, 1.32, y(.55), .16, 'number', 0, 0, .004); }
  return { op: o.build(), roof: roof.build(), glass: gl.build() };
}

// Solid shapes for walking, aiming and spraying.
export function solids() {
  const b = [], add = (x0, y0, z0, x1, y1, z1, tag, o) => b.push({ x0: min(x0, x1), y0, z0, x1: max(x0, x1), y1, z1, tag, ...o });
  for (const s of [1, -1]) {
    const zs = [Z0, ...[...DOORS].reverse().flatMap(d => [d - DH, d + DH]), Z1]; for (let i = 0; i < zs.length; i += 2) add(s * WI, YB, zs[i], s * W, YT, zs[i + 1], 'metal', { win: true }); for (const d of DOORS) { add(s * WI, DT, d - DH, s * W, YT, d + DH, 'metal'); add(s * WI, YB, d - DH, s * W, 0, d + DH, 'metal'); }
    DOORS.forEach((d, n) => { for (const h of [0, 1]) add(s * (OX - .035), -.02, h ? d : d - LW, s * OX, 2.12, h ? d + LW : d, 'metal', { leaf: (s > 0 ? 0 : 6) + n * 2 + h + 1, win: true }); });
    add(s * (W - SR), YT, Z0, s * W, YT + .56, Z1, 'metal', { bent: 'edge', s }); for (const [a, e] of BENCHES) { add(s * .7, .05, a, s * WI, .43, e, 'seat'); add(s * 1.1, .4, a, s * WI, .96, e, 'seat'); } for (const [z] of PART) add(s * .6, .05, z - .016, s * 1.22, 1.33, z + .016, 'metal');
  }
  add(-WI, -.3, IZ0, WI, 0, IZ1, 'floor'); add(-CX, CY, IZ0, CX, CY + .2, IZ1, 'metal'); for (const s of [1, -1]) add(s * CX, 2.1, IZ0, s * WI, 2.35, IZ1, 'glass'); add(-.8, 2.8, Z0, .8, 2.95, Z1, 'metal'); add(-W, YB, Z0, W, 2.85, IZ0, 'metal'); add(-WI, YB, IZ1, WI, 2.4, 7.7, 'metal'); add(-W, YB, 7.6, W, 2.92, 8.0, 'metal', { bent: 'front' });
  return b;
}
