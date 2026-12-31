// Builds the solid world: strips swept along a path, boxes, plates. One vertex layout for everything, so a stretch of world is a single draw.
import { THREE, V3 } from './core.js';

// what a surface is made of; the shader in surface.js knows them by number
export const M = { concrete: 0, tile: 1, wall: 2, light: 3, metal: 4, facade: 5, board: 6, dark: 7, rock: 8, curb: 9, fence: 10, marble: 11, stand: 12 };

export class Build {
  constructor(ox, oy, oz) { this.sw = this.sway = this.sOff = 0; this.o = [ox, oy, oz]; this.p = []; this.n = []; this.u = []; this.a = []; this.s = []; this.i = []; this.k = 0; }
  // position in the world, normal, metres across the surface, material, openness to the sky 0..1, a free number 0..1, how far along the track
  v(x, y, z, nx, ny, nz, u, w, m, ao, e, s) { this.p.push(x - this.o[0], y - this.o[1], z - this.o[2]); this.n.push(nx * 127 | 0, ny * 127 | 0, nz * 127 | 0, 0); this.u.push(u, w); this.a.push(m, ao * 255 | 0, e * 255 | 0, this.sw || this.sway | 0); this.s.push(s); return this.k++; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // path: [{p:[x,y,z], r:[..] (left), u:[..] (up), s}], profile: [[x,y,x2,y2,material,ao,free]] pieces of the cross-section, each with its own flat normal, seen from its left-hand side
  sweep(path, prof, uv0 = 0) {
    let len = uv0; const rows = []; for (let j = 0; j < path.length; j++) { const f = path[j]; if (j) { const q = path[j - 1]; len += Math.hypot(f.p[0] - q.p[0], f.p[1] - q.p[1], f.p[2] - q.p[2]); } const row = []; let w = 0;
      for (const [x1, y1, x2, y2, m, ao, e = 0, ao2 = ao] of (typeof prof === 'function' ? prof(j / (path.length - 1), f) : prof)) { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, N = [f.r[0] * nx + f.u[0] * ny, f.r[1] * nx + f.u[1] * ny, f.r[2] * nx + f.u[2] * ny];
        row.push(this.v(f.p[0] + f.r[0] * x1 + f.u[0] * y1, f.p[1] + f.r[1] * x1 + f.u[1] * y1, f.p[2] + f.r[2] * x1 + f.u[2] * y1, ...N, len, w, m, ao, e, f.s)); w += l; row.push(this.v(f.p[0] + f.r[0] * x2 + f.u[0] * y2, f.p[1] + f.r[1] * x2 + f.u[1] * y2, f.p[2] + f.r[2] * x2 + f.u[2] * y2, ...N, len, w, m, ao2, e, f.s)); }
      rows.push(row); }
    for (let j = 1; j < rows.length; j++) for (let k = 0; k < rows[j].length; k += 2) this.quad(rows[j - 1][k], rows[j - 1][k + 1], rows[j][k + 1], rows[j][k]);
    return len;
  }
  // a box: centre, three half axes as vectors
  box(c, X, Y, Z, m, ao, e, s, skip = '') {
    const f = (o, a, b, n, id) => { if (skip.includes(id)) return; const l = Math.hypot(...n), N = n.map(v => v / l), la = 2 * Math.hypot(...a), lb = 2 * Math.hypot(...b), P = (i, j) => [0, 1, 2].map(k => c[k] + o[k] + a[k] * i + b[k] * j); const lo = ao * (id === 'd' ? .35 : 1); const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => this.v(...P(i, j), ...N, (i + 1) / 2 * la, (j + 1) / 2 * lb, m, id === 'u' || id === 'd' ? lo : lo * (j > 0 && b === Y ? 1 : .55 + .45 * (b === Y ? 0 : 1)), e, s)); this.quad(...q); };
    const g = v => v.map(x => -x); f(X, Z, Y, X, 'l'); f(g(X), Z, Y, g(X), 'r'); f(Z, X, Y, Z, 'f'); f(g(Z), X, Y, g(Z), 'b'); f(Y, X, Z, Y, 'u'); f(g(Y), X, Z, g(Y), 'd');
  }
  // four corners, one normal
  plate(a, b, c, d, n, m, ao, e, s, w, h) { this.quad(this.v(...a, ...n, 0, 0, m, ao, e, s), this.v(...b, ...n, w, 0, m, ao, e, s), this.v(...c, ...n, w, h, m, ao, e, s), this.v(...d, ...n, 0, h, m, ao, e, s)); }
  done() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('aN', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('aM', new THREE.BufferAttribute(new Uint8Array(this.a), 4)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(this.s), 1));
    g.setIndex(this.k > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let q = 0; q < this.p.length; q += 3) for (let k = 0; k < 3; k++) { const v = this.p[q + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    const c = V3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); g.boundingSphere = new THREE.Sphere(c, this.k ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 : 0); this.p = this.n = this.u = this.a = this.s = this.i = null; return g;
  }
}
