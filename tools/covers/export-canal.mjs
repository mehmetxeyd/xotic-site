// Writes the blocks of Canal Escape's houses, whales and rubbish to data/canal/boxes.
//   node tools/covers/export-canal.mjs ../canal-escape      (that repo, after `npm install`)
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(process.argv[2] || join(here, '../../../canal-escape'));
const out = join(here, 'data/canal'), src = join(out, 'src'), boxes = join(out, 'boxes');
rmSync(out, { recursive: true, force: true });
mkdirSync(boxes, { recursive: true });
cpSync(join(game, 'src'), src, { recursive: true });
if (!existsSync(join(out, 'node_modules'))) symlinkSync(join(game, 'node_modules'), join(out, 'node_modules'));

// The game only draws the house fronts its fixed camera can see. The picture looks down the
// canal, so here the houses on both sides get theirs.
let world = readFileSync(join(src, 'world.js'), 'utf8');
for (const [from, to] of [
  ['const wx = side < 0 ? x0 : x1;', 'const wx = x0, o = -side;'],
  ['if (f === 0 && i === 0 && side < 0) {', 'if (f === 0 && i === 0) {'],
  [/p\.box\(wx \+ 0\.0/g, 'p.box(wx + o * 0.0'],
]) {
  const next = world.replace(from, to);
  if (next === world) throw new Error(`world.js has changed, can't find: ${from}`);
  world = next;
}
writeFileSync(join(src, 'world.js'), world);

// Instead of building triangles, the box helper remembers every box:
// a 3 x 4 matrix (row by row), width, height, depth, colour (linear) and the colour's hex number.
writeFileSync(join(src, 'voxel.js'), `import * as THREE from 'three';
const _c = new THREE.Color(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export class Vox {
  constructor(rand) { this.b = []; this.M = null; this.r = rand || Math.random; }
  setTransform(m) { this.M = m ? m.clone() : null; return this; }
  box(x, y, z, w, h, d, color, o) {
    _c.set(color);
    if (o && o.j) { const k = 1 + (this.r() * 2 - 1) * o.j; _c.r *= k; _c.g *= k; _c.b *= k; }
    _q.setFromEuler(_e.set(o?.rx || 0, o?.ry || 0, o?.rz || 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
    if (this.M) m.premultiply(this.M);
    const e = m.elements, tag = parseInt(String(color).slice(1).padEnd(6, '0'), 16) || 0;
    this.b.push([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], w, h, d, _c.r, _c.g, _c.b, tag]);
    return this;
  }
  get empty() { return this.b.length === 0; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    g.userData.boxes = this.b;
    return g;
  }
}
export const sym = (f) => { f(-1); f(1); };
`);
writeFileSync(join(out, 'package.json'), '{"type":"module"}');

const load = (f) => import(pathToFileURL(join(src, f)));
const THREE = await import(pathToFileURL(join(out, 'node_modules/three/build/three.module.js')));
const { World } = await load('world.js');
const { WHALES, whaleParts, OBST, obstacleGeo } = await load('models.js');
const { END_CHUNK } = await load('consts.js');

const manifest = {};
function put(name, list, extra = {}) {
  writeFileSync(join(boxes, `${name}.f64`), Buffer.from(new Float64Array(list.flat()).buffer));
  manifest[name] = { n: list.length, ...extra };
}
const w = new World(new THREE.Scene());
for (let i = END_CHUNK - 24; i <= END_CHUNK + 2; i++) {
  const g = w.build(i);
  put(`g${i}`, g.children[0].geometry.userData.boxes);
  put(`p${i}`, g.children[1]?.geometry.userData.boxes || []);
}
for (const { id } of WHALES) {
  const p = whaleParts(id);
  put(`whale-${id}-body`, p.body.userData.boxes, { scale: p.scale, pivot: p.pivot, spout: p.spout });
  put(`whale-${id}-tail`, p.tail.userData.boxes);
}
for (const t of Object.keys(OBST)) put(`obs-${t}`, obstacleGeo(t).userData.boxes);
writeFileSync(join(boxes, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`${Object.keys(manifest).length} models written to data/canal/boxes`);
