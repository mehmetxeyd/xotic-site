// Draws a frame: soft shadows, moving caustics, the mirrored floor, the scene in high dynamic range, then mist, lens and film.
// Speed comes from doing nothing twice: big shapes are first drawn as depth only, so every pixel is shaded once; each kind of
// surface has its own small program; the mirror and the shadows are skipped when nobody can see them or nothing has changed.
// Layers: 0 the world, 1 things in the hands and water in the air, 3 what stops spray, 4 what casts shadows, 5 what shades corners, 6 depth only.
import { THREE, clamp, min, max, sin, cos, sqrt, PI } from './util.js';
import { U, VERT, frag, SETS, GLASSV, GLASSF } from './glsl.js';
import { DEPTH_V } from './sim.js';
import { GpuClock } from './pace.js';

const G3 = { glslVersion: THREE.GLSL3 }, QV = `out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`, HP = 'precision highp float; precision highp sampler2D; in vec2 v; layout(location=0) out vec4 O;\n';
export const NP = 10;
// ACES filmic curve (Stephen Hill's fit), then sRGB
const ACES = `vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; c=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c)); }`;
const PS = {
  // tileable web of light under moving water
  caus: `uniform float uTime; void main(){ vec2 p=mod(v*6.28318*2.,6.28318)-250.; vec2 i=p; float c=1., t=uTime*.55; for(int n=0;n<5;n++){ float a=t*(1.-3.5/float(n+1)); i=p+vec2(cos(a-i.x)+sin(a+i.y),sin(a-i.y)+cos(a+i.x)); c+=1./length(vec2(p.x/(sin(i.x+a)/.005),p.y/(cos(i.y+a)/.005))); } c=1.17-pow(c/5.,1.4); O=vec4(clamp(pow(abs(c),7.),0.,1.)); }`,
  // first step of the glow: straight to a quarter of the size, four looks cover all sixteen pixels
  first: `uniform sampler2D t; uniform vec2 px; vec3 s(vec2 o){ vec3 c=min(textureLod(t,v+o*px,0.).rgb,vec3(24.)); float l=max(c.r,max(c.g,c.b)); return c*smoothstep(.9,2.6,l)/(1.+l*.12); } void main(){ O=vec4((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,1.); }`,
  bright: `uniform sampler2D t; uniform vec2 px; uniform float uK; vec3 s(vec2 o){ vec3 c=min(textureLod(t,v+o*px,0.).rgb,vec3(24.)); float l=max(c.r,max(c.g,c.b)); return c*(uK>0.?smoothstep(.9,2.6,l):1.)/(1.+l*.12*uK); } void main(){ vec3 c=s(vec2(0.))*.25; c+=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; O=vec4(c,1.); }`,
  up: `uniform sampler2D t; uniform vec2 px; uniform float uK; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; c+=textureLod(t,v+vec2(x,y)*px,0.).rgb*w; } O=vec4(c*uK,1.); }`,
  // lens blur for photos: every sample reaches as far as its own blur circle
  dof: `uniform sampler2D t; uniform vec2 px; uniform float uFoc,uAp; float coc(float d){ return clamp(uAp*abs(d-uFoc)/max(d,.05),0.,26.); } void main(){ vec4 c0=textureLod(t,v,0.); float r0=coc(c0.a); vec3 c=c0.rgb; float w=1.; float a0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831; for(int i=1;i<90;i++){ float r=sqrt(float(i)/90.)*26., a=a0+float(i)*2.39996; vec4 s=textureLod(t,v+vec2(cos(a),sin(a))*r*px,0.); float rs=coc(s.a); if(s.a>c0.a) rs=min(rs,r0*1.6); float k=smoothstep(r-1.5,r+.5,rs); c+=min(s.rgb,vec3(30.))*k; w+=k; } O=vec4(c/w,c0.a); }`,
  // the air, at half size: light caught around each lamp, and spray mist. Both are exact integrals along the view ray.
  air: `uniform sampler2D t,tNoise; uniform float uTime,uIns,uHaze,uLampK; uniform mat3 uCamM; uniform vec3 uCam; uniform vec2 uTanF; uniform vec4 uP[${NP}],uPC[${NP}]; uniform int uNP;
    float erf_(float x){ return tanh(clamp(1.2*x,-6.,6.)); }
    void main(){ float a0=textureLod(t,v,0.).a; vec3 rd=normalize(uCamM*vec3((v*2.-1.)*uTanF,-1.)); float T=a0/max(dot(rd,uCamM*vec3(0.,0.,-1.)),.2), tr=1.; if(a0<=0.) T=60.; vec3 c=vec3(0.);
      if(uIns<.99){ float hz=0.; float k=floor(uCam.z/5.); for(int i=-2;i<=2;i++) for(int q=-1;q<=1;q+=2){ float z=(k+float(i)+.5)*5.; if(abs(z)>23.) continue; vec3 L=vec3(float(q)*3.95,3.45,z)-uCam; float b=dot(L,rd), h=inversesqrt(max(dot(L,L)-b*b,.02)); hz+=(atan((T-b)*h)+atan(b*h))*h; } c=vec3(1.,.88,.68)*hz*.0042*uHaze*(1.-uIns)*uLampK; }
      for(int i=0;i<uNP;i++){ float den=uPC[i].a; vec3 o=uP[i].xyz-uCam; float r=uP[i].w, b=dot(o,rd), d2=dot(o,o)-b*b; if(d2>r*r*6.) continue; den*=smoothstep(.25,1.5,length(o)); float n=textureLod(tNoise,(uCam.xy+rd.xy*b)*.35+(uCam.zy+rd.zy*b)*.35+vec2(uTime*.013,-uTime*.021),1.).r; float od=den*exp(-d2/(r*r))*r*.886*(erf_((T-b)/r)+erf_(b/r))*(.35+1.3*n); float a=1.-exp(-od); c=mix(c,uPC[i].rgb,a); tr*=1.-a; }
      O=vec4(c,tr); }`,
  final: `uniform sampler2D t,tB,tAir; uniform float uTime,uExp,uVig,uGrain,uBloom,uAsp,uSat,uCon,uWarm,uFade2; ${ACES}
    void main(){ vec3 c=textureLod(t,v,0.).rgb; vec4 w=textureLod(tAir,v,0.); c=c*w.a+w.rgb;
      c+=textureLod(tB,v,0.).rgb*uBloom; c*=uExp*mix(vec3(1.),vec3(1.09,1.,.88),uWarm); vec2 q=(v-.5)*vec2(uAsp,1.)/max(uAsp,1.); c*=1.-uVig*smoothstep(.12,.75,dot(q,q)*2.6);
      c=srgb(aces(c)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat); c=clamp((c-.5)*uCon+.5,0.,1.); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime*7.)*vec2(91.7,37.3),vec2(12.9898,78.233)))*43758.5453)-.5; c+=g*(uGrain+1./255.)*(1.-l*.6); O=vec4(c*uFade2,1.); }`,
  // edge smoothing on the finished picture, for graphics chips where real multisampling costs too much
  fxaa: `uniform sampler2D t; uniform vec2 px; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); } void main(){ vec3 m=textureLod(t,v,0.).rgb; float a=L(textureLod(t,v+vec2(-.5,-.5)*px,0.).rgb), b=L(textureLod(t,v+vec2(.5,-.5)*px,0.).rgb), c=L(textureLod(t,v+vec2(-.5,.5)*px,0.).rgb), d=L(textureLod(t,v+vec2(.5,.5)*px,0.).rgb), k=L(m), lo=min(k,min(min(a,b),min(c,d))), hi=max(k,max(max(a,b),max(c,d))); if(hi-lo<max(.045,hi*.11)){ O=vec4(m,1.); return; }
    vec2 e=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); e=clamp(e/(min(abs(e.x),abs(e.y))+max((a+b+c+d)*.03125,1./128.)),-6.,6.)*px; vec3 p=.5*(textureLod(t,v-e/6.,0.).rgb+textureLod(t,v+e/6.,0.).rgb), q=p*.5+.25*(textureLod(t,v-e*.5,0.).rgb+textureLod(t,v+e*.5,0.).rgb); float s=L(q); O=vec4(s<lo||s>hi?p:q,1.); }`,
};
// A material for one set of surfaces. kind: SIM (our car), STATION, TRAIN (passing trains), PROP (everything else); vm: held in the hands
export function surf(kind = 'PROP', set = 'all', o = {}) { const m = new THREE.ShaderMaterial({ ...G3, uniforms: o.gloss ? { ...U, uRough: { value: o.gloss } } : U, vertexShader: VERT, fragmentShader: frag(kind, set, o), side: o.side ?? THREE.FrontSide, name: `${kind}-${set}` }); m.defines[kind] = 1; if (o.vm) m.defines.VM = 1; return m; }
// Sorts the triangles of a mesh by program: one draw call and one small program per kind of surface.
export function parted(geo, kind, o = {}) {
  const sets = SETS[kind], names = Object.keys(sets), of = id => { const i = names.findIndex(n => sets[n].includes(id)); return i < 0 ? names.findIndex(n => n === 'plain' || n === 'all') : i; }, inf = geo.attributes.aInfo.array, ix = geo.index.array, L = names.map(() => []); for (let i = 0; i < ix.length; i += 3) L[of(Math.round(inf[ix[i] * 3]))].push(ix[i], ix[i + 1], ix[i + 2]);
  const g = new THREE.BufferGeometry(), mats = []; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(L.flat()); let at = 0; L.forEach((l, i) => { if (!l.length) return; g.addGroup(at, l.length, mats.length); mats.push(surf(kind, names[i], o)); at += l.length; }); return [g, mats];
}
export function pane(kind) { const m = new THREE.ShaderMaterial({ ...G3, uniforms: U, vertexShader: GLASSV, fragmentShader: GLASSF, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, name: 'glass' }); m.defines[kind] = 1; return m; }
// depth only, a hair further away than the real thing, so the real thing always passes
export const depthOnly = () => new THREE.ShaderMaterial({ ...G3, uniforms: { uDoor: U.uDoor, uGang: U.uGang }, vertexShader: DEPTH_V, fragmentShader: 'precision mediump float; layout(location=0) out vec4 O; void main(){ O=vec4(0.); }', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, name: 'depth' });

export class Render {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false; r.setPixelRatio(1); r.sortObjects = true; this.gl = r.getContext(); this.clock = new GpuClock(this.gl); this.maxMS = r.capabilities.maxSamples;
    this.level = { s: 1, aa: 4, every: 1, lod: 1 }; this.q = { ref: .4, taps: 8, budget: 2.1e6, bloom: 1 }; this.W = this.H = 0; this.look = { exp: 1.55, vig: .32, grain: .018, sat: 1.04, con: 1.03, warm: 0, bloom: .075, fade: 1 };
    // shadow camera: nearly overhead, leaning a little, like light from a long row of lamps
    const S = this.shCam = new THREE.OrthographicCamera(-7.7, 7.7, 15.4, -15.4, .1, 12.1), L = new THREE.Vector3(.20, 1, .26).normalize(); S.position.copy(L).multiplyScalar(6.8); S.up.set(0, 0, -1); S.lookAt(0, 0, 0); S.updateMatrixWorld(true); S.updateProjectionMatrix(); S.layers.set(4);
    const sh = this.shRT = new THREE.WebGLRenderTarget(1024, 2048, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const dt = sh.depthTexture = new THREE.DepthTexture(1024, 2048, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.LinearFilter; dt.compareFunction = THREE.LessEqualCompare; U.tShadow.value = sh.texture; U.tShadowC.value = dt; U.uShM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(S.projectionMatrix).multiply(S.matrixWorldInverse);
    this.shMat = new THREE.ShaderMaterial({ ...G3, name: 'shadow', side: THREE.DoubleSide, uniforms: { uDoor: U.uDoor, uGang: U.uGang }, vertexShader: DEPTH_V, fragmentShader: 'precision highp float; in vec3 vP; layout(location=0) out vec4 O; void main(){ if(vP.y>1.96&&abs(vP.x)<1.42&&abs(vP.z)<8.4) discard; O=vec4(gl_FragCoord.z); }' }); this.shDirty = 2; this.shN = 0;
    this.causRT = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); U.tCaus.value = this.causRT.texture;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.qs = new THREE.Scene(); this.qm = new THREE.Mesh(g); this.qm.frustumCulled = false; this.qs.add(this.qm); this.qc = new THREE.Camera();
    const v = x => ({ value: x }); this.u = { t: v(null), tB: v(null), tNoise: U.tNoise, px: v(new THREE.Vector2()), uK: v(1), uTime: U.uTime, uExp: v(1), uIns: v(0), uVig: v(.3), uGrain: v(.02), uBloom: v(.1), uHaze: v(1), uLampK: U.uLamp, uAsp: v(1), uSat: v(1), uCon: v(1), uWarm: v(0), uFade2: v(1), uCamM: v(new THREE.Matrix3()), uCam: v(new THREE.Vector3()), uTanF: v(new THREE.Vector2()), tAir: v(null), uNP: { value: 0 }, uP: v(Array.from({ length: NP }, () => new THREE.Vector4(0, -99, 0, 1))), uPC: v(Array.from({ length: NP }, () => new THREE.Vector4())), uFoc: v(3), uAp: v(0) };
    this.m = {}; for (const k in PS) this.m[k] = new THREE.ShaderMaterial({ ...G3, name: 'post-' + k, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: QV, fragmentShader: HP + PS[k] }); this.m.up.blending = THREE.CustomBlending; this.m.up.blendSrc = this.m.up.blendDst = THREE.OneFactor; this.m.up.transparent = true;
    this.refCam = new THREE.PerspectiveCamera(); this.refCam.layers.set(0); this.refCam.layers.enable(6); this.refCam.matrixAutoUpdate = false; const clear = this.noAir = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); clear.needsUpdate = true; this.low = new THREE.Vector3(); this.dofOn = 0; this.focus = 3;
  }
  rt(w, h, o = {}) { return new THREE.WebGLRenderTarget(max(1, w | 0), max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); }
  // css size and device pixel ratio in, targets out. force: exact size for a photo
  size(w, h, dpr, force) {
    const l = force || this.level; let k = force ? 1 : min(1, sqrt(this.q.budget / (w * h * dpr * dpr))) * l.s; const W = max(2, Math.round(w * dpr * k)), H = max(2, Math.round(h * dpr * k)), aa = min(this.maxMS, l.aa); if (W === this.W && H === this.H && aa === this.aa) return; this.W = W; this.H = H; this.aa = aa; this.r.setSize(W, H, false);
    for (const t of ['hdr', 'ref', 'post', 'ldr', 'air']) this[t]?.dispose(); this.mips?.forEach(t => t.dispose()); this.hdr = this.rt(W, H, { samples: aa, depthBuffer: true }); this.post = null; this.ldr = aa ? null : this.rt(W, H, { type: THREE.UnsignedByteType }); this.air = this.rt(W / 2, H / 2);
    const R = this.q.ref; this.ref = this.rt(W * max(R, .1), H * max(R, .1), { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.tRef.value = this.ref.texture; this.mips = []; let a = W / 2, b = H / 2; for (let i = 0; i < 5 && min(a, b) > 12; i++) { a = a / 2; b = b / 2; this.mips.push(this.rt(a, b)); } this.hadRef = false;
  }
  setLevel(l) { this.level = l; }
  full(m, rt, clear) { this.qm.material = this.m[m]; this.r.setRenderTarget(rt); if (clear) this.r.clear(); this.r.render(this.qs, this.qc); }
  shadow(scene) { const r = this.r, o = scene.overrideMaterial; scene.overrideMaterial = this.shMat; r.setRenderTarget(this.shRT); r.setClearColor(0xffffff, 1); r.clear(); r.render(scene, this.shCam); scene.overrideMaterial = o; }
  mirror(scene, cam) {
    const c = this.refCam, M = c.matrixWorld.copy(cam.matrixWorld), e = M.elements; e[1] *= -1; e[5] *= -1; e[9] *= -1; e[13] *= -1; e[0] *= -1; e[1] *= -1; e[2] *= -1;   // flip y in the world, then x in the picture, so triangles keep their winding
    c.matrixWorldInverse.copy(M).invert(); c.projectionMatrix.copy(cam.projectionMatrix); U.uRefM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.004).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = c.projectionMatrix, p = P.elements, q = new THREE.Vector4((Math.sign(cp.x) + p[8]) / p[0], (Math.sign(cp.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); cp.multiplyScalar(2 / cp.dot(q)); p[2] = cp.x; p[6] = cp.y; p[10] = cp.z + 1; p[14] = cp.w; c.projectionMatrixInverse.copy(P).invert();
    const r = this.r, k = U.uShK.value; U.uRef.value = 0; U.tRef.value = null; U.uShK.value = 0; U.uLow.value = 1; r.setRenderTarget(this.ref); r.setClearColor(0x050505, 1); r.clear(); r.render(scene, c); U.uShK.value = k; U.uLow.value = 0; U.tRef.value = this.ref.texture; U.uRef.value = 1;
  }
  // is any of the shiny floor in the picture? Only if one of the four corners looks down onto a platform.
  floorSeen(cam) { const e = cam.matrixWorld.elements, f = Math.tan(cam.fov * PI / 360) / cam.zoom, g = f * cam.aspect; if (e[13] < .02) return false; for (const a of [-1, 1]) for (const b of [-1, 1]) if (a * g * e[1] + b * f * e[5] - e[9] < -.02) return true; return false; }
  frame(scene, cam, o = {}) {
    const r = this.r, u = this.u, L = this.look, out = o.out || null, inside = u.uIns.value > .5; r.info.reset(); this.clock.begin(); cam.updateMatrixWorld(true); this.pre?.(cam); U.uTaps.value = this.q.taps; this.n = (this.n || 0) + 1;
    if (this.q.taps > 0) { U.uShK.value = 1; if (this.shDirty > 0 && this.n % this.level.every === 0) { this.shadow(scene); this.shDirty--; } } else U.uShK.value = 0;
    if (this.n % 2 === 0 || this.n < 3) { const w = U.uPud.value; if (this.n < 3 || w.x + w.y > 0 || U.uRain.value > 0 || o.out) this.full('caus', this.causRT); }
    if (this.q.ref > 0 && o.mirror !== false && !inside && this.floorSeen(cam)) this.mirror(scene, cam); else U.uRef.value = 0;
    r.setRenderTarget(this.hdr); r.setClearColor(0x050505, 0); r.clear(); r.render(scene, cam); let src = this.hdr;
    if (this.dofOn > 0) { this.post ||= this.rt(this.W, this.H); u.t.value = src.texture; u.px.value.set(1 / this.W, 1 / this.H).multiplyScalar(this.H / 1080); u.uFoc.value = this.focus; u.uAp.value = this.dofOn; this.full('dof', this.post); src = this.post; }
    u.uCam.value.setFromMatrixPosition(cam.matrixWorld); u.uCamM.value.setFromMatrix4(cam.matrixWorld); const f = Math.tan(cam.fov * PI / 360) / cam.zoom; u.uTanF.value.set(f * cam.aspect, f);
    let np = 0; for (let i = 0; i < NP; i++) if (u.uPC.value[i].w > .002) { if (np !== i) { const a = u.uP.value[np], b = u.uPC.value[np]; u.uP.value[np] = u.uP.value[i]; u.uPC.value[np] = u.uPC.value[i]; u.uP.value[i] = a; u.uPC.value[i] = b; } np++; } u.uNP.value = np;
    if (np || !inside) { u.t.value = src.texture; this.full('air', this.air); u.tAir.value = this.air.texture; } else u.tAir.value = this.noAir;
    const m = this.mips; if (this.q.bloom && m.length) { u.t.value = src.texture; for (let i = 0; i < m.length; i++) { if (i) { u.px.value.set(.5 / m[i].width, .5 / m[i].height); u.uK.value = 0; this.full('bright', m[i]); } else { u.px.value.set(1 / this.W, 1 / this.H); this.full('first', m[0]); } u.t.value = m[i].texture; } for (let i = m.length - 2; i >= 0; i--) { u.t.value = m[i + 1].texture; u.px.value.set(1 / m[i + 1].width, 1 / m[i + 1].height); u.uK.value = .92; this.full('up', m[i]); } u.tB.value = m[0].texture; u.uBloom.value = L.bloom; } else u.uBloom.value = 0;
    u.t.value = src.texture; u.uExp.value = L.exp; u.uVig.value = L.vig; u.uGrain.value = L.grain; u.uSat.value = L.sat; u.uCon.value = L.con; u.uWarm.value = L.warm; u.uFade2.value = L.fade; u.uAsp.value = this.W / this.H; this.full('final', this.ldr || out);
    if (this.ldr) { u.t.value = this.ldr.texture; u.px.value.set(1 / this.W, 1 / this.H); this.full('fxaa', out); } this.clock.end();
  }
}
