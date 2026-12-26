// Frame pipeline: HDR world → bloom → (optional) second render through the rifle scope → lens composite.
import { THREE, U, G, clamp } from './core.js';
import * as Sky from './sky.js'; import { GpuClock } from './pace.js';

const FS = new THREE.BufferGeometry(); FS.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VS = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const quad = m => { const s = new THREE.Scene(), q = new THREE.Mesh(FS, m); q.frustumCulled = false; s.add(q); return s; };
const cam0 = new THREE.Camera();

export class Pipeline {
  constructor(renderer) {
    this.r = renderer; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.info.autoReset = false;
    // shadow pass draws dedicated low-detail casters that the colour pass never sees
    const orig = renderer.shadowMap.render, self = this; this.shadowHooks = [];
    renderer.shadowMap.render = (lights, scene, camera) => {
      if (!renderer.shadowMap.needsUpdate && !renderer.shadowMap.autoUpdate) return;
      const act = lights.filter(l => self.shadowLights.has(l) || l.fresh); if (!act.length) return; for (const l of act) l.fresh = false;
      for (const h of self.shadowHooks) h(true, act); orig.call(renderer.shadowMap, act, scene, camera); for (const h of self.shadowHooks) h(false, act);
    };
    this.shadowLights = new Set();
    const hdr = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, resolveDepthBuffer: false }, gl = renderer.getContext();
    // four bytes a pixel instead of eight, where the browser can draw into that format
    if (gl.getExtension('EXT_color_buffer_float') && (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES) || []).length) { hdr.format = THREE.RGBFormat; hdr.internalFormat = 'R11F_G11F_B10F'; }
    this.clock = new GpuClock(renderer.getContext()); this.level = { s: 1, aa: 4 }; this.hdr = hdr; this.main = new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples: 4 }); this.scope = new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples: 4 }); this.mips = [];
    this.down = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, sc: { value: 1 }, first: { value: 0 } }, vertexShader: VS, fragmentShader: `uniform sampler2D t; uniform vec2 px; uniform float sc,first; varying vec2 v;
      vec3 s(vec2 o){ vec3 c=texture2D(t,min(v*sc+o*px,vec2(sc)-px*.5)).rgb; if(first>0.){ c=min(c,vec3(60.)); c*=1./(1.+max(c.r,max(c.g,c.b))*.12);} return c; }
      void main(){ // the first step goes straight to a quarter: four blended lookups see all sixteen pixels
        vec3 c=first>0.?(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25:(s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; gl_FragColor=vec4(c,1.); }` });
    this.up = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, vertexShader: VS, fragmentShader: `uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 v; vec3 s(float x,float y){ return texture2D(t,v+vec2(x,y)*px).rgb; }
      void main(){ gl_FragColor=vec4((s(-.5,-.5)+s(.5,-.5)+s(-.5,.5)+s(.5,.5))*.25*k,1.); }` });
    this.cu = {
      tM: { value: null }, tB2: { value: null }, mpx: { value: new THREE.Vector2() }, smoothE: { value: 0 }, lite: { value: 0 }, sharp: { value: 0 }, tS: { value: null }, uNoise: U.uNoise, res: { value: new THREE.Vector2() }, sc: { value: 1 }, time: U.uTime, expo: { value: 1 }, bloom: { value: .06 },
      sOn: { value: 0 }, sC: { value: new THREE.Vector2() }, sR: { value: .8 }, sS: { value: .85 }, sTan: { value: .05 }, eye: { value: new THREE.Vector2() }, eyeR: { value: 1 }, ret: { value: 0 }, retC: { value: new THREE.Vector3(1, .05, .02) }, retI: { value: 1 }, fogG: { value: 0 }, par: { value: new THREE.Vector2() },
      hurt: { value: 0 }, dead: { value: 0 }, flash: { value: 0 }, fade: { value: 0 }, faint: { value: 0 }, focus: { value: 0 }, grain: { value: 1 }, cold: { value: .3 }, sup: { value: 0 },
    };
    this.comp = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.cu, vertexShader: VS, fragmentShader: COMP });
    this.sD = quad(this.down); this.sU = quad(this.up); this.sC = quad(this.comp);
  }
  setSize(w, h, q) {
    this.w = w; this.h = h; this.q = q; this.cu.res.value.set(w, h); this.setLevel(this.level);
  }
  // l.s: share of the full size, l.aa: edge smoothing. Buffers are made to measure, so a lower step is cheaper in every pass.
  setLevel(l) {
    this.level = l; U.uSamples.value = Math.max(1, l.aa); const k = Math.min(1, l.s / (l.out || 1)); this.cu.lite.value = l.plain ? 1 : 0; this.cu.smoothE.value = l.edge ? 1 : 0; this.cu.sharp.value = l.edge === undefined ? 0 : .55 * Math.min(1, (1 - l.s) * 2.2); const w = Math.max(16, Math.round(this.w * k)), h = Math.max(16, Math.round(this.h * k)); for (const t of [this.main, this.scope]) if (t.samples !== l.aa) { t.samples = l.aa; t.dispose(); }
    const sz = Math.round(Math.min(this.q.scopeMax, Math.min(this.w, this.h) * .96) * Math.max(.6, k)); this.scope.setSize(sz, sz); if (this.main.width === w && this.main.height === h && this.mips.length) return;
    this.main.setSize(w, h); for (const m of this.mips) m.dispose(); this.mips = []; let a = Math.max(1, w >> 2), b = Math.max(1, h >> 2); for (let i = 0; i < 5 && (!i || Math.min(a, b) > 6); i++) { this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...this.hdr, depthBuffer: false })); a >>= 1; b >>= 1; }
  }
  // scopeCam null when not looking through glass
  render(scene, cam, scopeCam, beforeView) {
    const r = this.r, u = this.cu; r.info.reset(); this.clock.begin(); const sc = scopeCam ? Math.min(1, .55 / this.level.s) : 1; u.sc.value = sc; // around the scope the world is out of focus anyway
    const W = Math.round(this.main.width * sc), H = Math.round(this.main.height * sc);
    r.shadowMap.needsUpdate = this.shadowLights.size > 0 || !this.warm; this.warm = true;
    beforeView?.('main', cam); this.main.viewport.set(0, 0, W, H); this.main.scissor.set(0, 0, W, H); this.main.scissorTest = true; r.setRenderTarget(this.main); r.render(scene, cam);
    if (scopeCam) { beforeView?.('scope', scopeCam); r.setRenderTarget(this.scope); r.render(scene, scopeCam); }
    let src = this.main, ss = sc; const D = this.down.uniforms;
    for (let i = 0; i < this.mips.length; i++) { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.sc.value = ss; D.first.value = i ? 0 : 1; r.setRenderTarget(this.mips[i]); r.render(this.sD, cam0); src = this.mips[i]; ss = 1; }
    const P = this.up.uniforms; r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { P.t.value = this.mips[i].texture; P.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); P.k.value = i > 2 ? .75 : .9; r.setRenderTarget(this.mips[i - 1]); r.render(this.sU, cam0); }
    r.autoClear = true; u.tM.value = this.main.texture; u.tB2.value = this.mips[0].texture; u.mpx.value.set(1 / this.main.width, 1 / this.main.height); u.tS.value = this.scope.texture; u.sOn.value = scopeCam ? 1 : 0;
    r.setRenderTarget(null); r.render(this.sC, cam0); this.clock.end();
  }
}

const COMP = /* glsl */`
uniform sampler2D tM,tB2,tS,uNoise; uniform vec2 res,sC,eye,par,mpx; uniform float smoothE,sharp,lite,sc,time,expo,bloom,sOn,sR,sS,sTan,eyeR,ret,retI,fogG,hurt,dead,flash,fade,faint,focus,grain,cold,sup; uniform vec3 retC; varying vec2 v;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
// Smooths stair-steps along edges and brings back the crispness a smaller picture loses, in one go.
vec3 sq(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); }
vec3 look(vec2 q){ return sq(texture2D(tM,clamp(q,mpx,vec2(sc)-mpx)).rgb*expo*2.); }
vec3 clean(vec2 q){
  vec3 M=look(q), A=look(q+vec2(-.75,-.75)*mpx), B=look(q+vec2(.75,-.75)*mpx), C=look(q+vec2(-.75,.75)*mpx), D=look(q+vec2(.75,.75)*mpx), L=vec3(.3,.59,.11), av=(A+B+C+D)*.25, r=M;
  float a=dot(A,L), b=dot(B,L), c=dot(C,L), d=dot(D,L), m=dot(M,L), lo=min(m,min(min(a,b),min(c,d))), hi=max(m,max(max(a,b),max(c,d)));
  if(smoothE>.5&&hi-lo>max(.02,hi*.10)){ vec2 e=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); e*=1./(min(abs(e.x),abs(e.y))+max((a+b+c+d)*.03,.004)); e=clamp(e,-6.,6.)*mpx;
    vec3 n=.5*(look(q-e*.1667)+look(q+e*.1667)), f=n*.5+.25*(look(q-e*.5)+look(q+e*.5)); float lf=dot(f,L); r=lf<lo||lf>hi?n:f; }
  r=clamp(r+(M-av)*sharp,min(M,min(min(A,B),min(C,D))),max(M,max(max(A,B),max(C,D)))); return r/max(1.-max(r.r,max(r.g,r.b)),.004)/(expo*2.); }
float line(float d,float w,float px){ return smoothstep(w+px,w,abs(d)); }
float box(vec2 p,vec2 b,float px){ vec2 d=abs(p)-b; return smoothstep(px,-px*.2,max(d.x,d.y)); }
// Reticles are drawn in milliradians at the first focal plane, so holds stay true at every magnification.
vec2 reticle(vec2 m,float px,float full){
  float k=0.,lit=0.; vec2 a=abs(m); float th=max(.018,px*.55);
  if(ret<.5){ // tree: 0.5 mil hashes, wind dots below centre
    float gap=.10; k=max(line(m.x,th*.8,px)*step(gap,a.y),line(m.y,th*.8,px)*step(gap,a.x)); k*=step(max(a.x,a.y),full);
    float hx=abs(fract(m.x*2.+.5)-.5)*.5, hy=abs(fract(m.y*2.+.5)-.5)*.5; float big=1.;
    float wx=mod(floor(a.x*2.+.5),2.)<.5?.16:.09, wy=mod(floor(a.y*2.+.5),2.)<.5?.16:.09;
    if(a.x>.3&&a.x<10.3) k=max(k,line(hx,th*.7,px)*step(a.y,wx)); if(a.y>.3&&(m.y<0.||a.y<5.3)&&a.y<14.3) k=max(k,line(hy,th*.7,px)*step(a.x,wy));
    if(m.y<-.7&&m.y>-12.3){ float row=floor(-m.y+.5); float n=min(6.,1.+row*.6); vec2 c=vec2(m.x-floor(m.x+.5),m.y+row); float dt=smoothstep(.045+px,.045-px*.2,length(c)); k=max(k,dt*step(.5,a.x)*step(a.x,n+.3)); }
    k=max(k,box(vec2(a.x-(full*.5+8.),m.y),vec2(full*.5-1.,.11),px)); k=max(k,box(vec2(m.x,m.y-(full*.5+6.)),vec2(.11,full*.5-1.),px));
    lit=smoothstep(.035+px,.035,length(m)); lit=max(lit,(line(m.x,th*.8,px)*step(a.y,.5)+line(m.y,th*.8,px)*step(a.x,.5))*step(.1,max(a.x,a.y)));
  } else if(ret<1.5){ // German post
    k=max(box(vec2(a.x-(full*.5+3.),m.y),vec2(full*.5,.22),px),box(vec2(m.x,m.y+(full*.5+.2)),vec2(.20,full*.5),px)); k=max(k,line(m.y,th,px)*step(a.x,3.)*step(.25,a.x)); k=max(k,smoothstep(.2,.0,m.y+.2+a.x*1.5)*step(a.x,.2)*step(-.4,m.y)*0.); lit=smoothstep(.07+px,.07,length(m));
  } else { // mil-dot duplex
    k=max(line(m.x,th*.7,px),line(m.y,th*.7,px))*step(.02,max(a.x,a.y)); for(float i=1.;i<5.;i++){ k=max(k,max(smoothstep(.09+px,.09,length(vec2(a.x-i,m.y))),smoothstep(.09+px,.09,length(vec2(m.x,a.y-i))))); }
    k=max(k,max(box(vec2(a.x-(full*.5+5.),m.y),vec2(full*.5,.13),px),box(vec2(m.x,a.y-(full*.5+5.)),vec2(.13,full*.5),px))); lit=smoothstep(.05+px,.05,length(m));
  } return vec2(clamp(k,0.,1.),clamp(lit,0.,1.)); }
void main(){
  float asp=res.x/res.y; vec2 uv=v; vec2 c0=uv-.5; float rv=length(c0*vec2(asp,1.));
  float ca=.0012+.006*hurt; vec2 dir=c0*rv*ca*2.;
  vec3 c=texture2D(tM,uv*sc).rgb; if(lite<.5) c.rb=vec2(texture2D(tM,(uv+dir)*sc).r,texture2D(tM,(uv-dir)*sc).b);
  if(lite<.5&&(smoothE>.5||sharp>.01)&&focus<.3){ vec3 k=clean(uv*sc), o=texture2D(tM,uv*sc).rgb; float w=length(dir*res); c=mix(k,k+(c-o),clamp(w-.5,0.,1.)); }
  vec3 b2=texture2D(tB2,uv).rgb, bl=b2*.9+min(c,vec3(20.)); c=mix(c,b2*.42,max(focus,0.)); c=c+bl*bloom;
  if(sOn>.5){
    vec2 q=(uv*2.-1.)*vec2(asp,1.)-sC; float r=length(q)/sR; float aa=2./(res.y*sR);
    vec3 ring=vec3(.006,.0065,.007); 
    if(r<1.){ vec2 n=q/sR; float r2=r*r, e8=pow(r,14.);
      float f=1.+.055*r2+.16*e8; vec3 s=vec3(0.); float wS=0.; float cr=.0025*r2+.022*e8;
      if(lite>.5) s=texture2D(tS,.5+.5*n*sS*f).rgb; else for(int i=0;i<3;i++){ float k=float(i)-1.; vec2 t=.5+.5*n*sS*(f+k*cr); vec3 m=vec3(i==0?1.:0.,i==1?1.:0.,i==2?1.:0.);
        float bl_=(.0012*r2+.010*e8+fogG*.004); vec3 a=texture2D(tS,t).rgb*2.; a+=texture2D(tS,t+vec2(bl_,0.)).rgb+texture2D(tS,t-vec2(bl_,0.)).rgb+texture2D(tS,t+vec2(0.,bl_)).rgb+texture2D(tS,t-vec2(0.,bl_)).rgb; s+=m*a/6.; }
      vec2 tq=n*sS*f; vec2 mil=(tq*sTan+par)*1000.; float px=sTan*1000.*aa*1.1; vec2 R=reticle(mil,px,sTan*1000.*1.2);
      s*=vec3(.93,.965,.94);                                                          // coated-glass tint
      vec3 veil=b2*.03+texture2D(tS,.5-.42*n).rgb*.018*r2; s+=veil;                         // internal reflections
      s=mix(s,texture2D(tS,vec2(.5),6.).rgb*.0+b2*.55+vec3(.012,.015,.02),fogG*smoothstep(.2,1.,r+.35*texture2D(uNoise,n*.7).x));
      s*=1.-R.x*.965; s+=retC*R.y*retI;
      float sh=smoothstep(eyeR,eyeR-.16,length(n-eye)); sh*=smoothstep(1.35*eyeR,.9*eyeR,length(n-eye*2.1)); // exit pupil drifting off the eye
      s*=sh*(1.-.42*r2*r2); 
      vec2 L=normalize(vec2(-.5,.8)); s+=vec3(.05,.07,.10)*b2*smoothstep(.955,.985,r)*pow(max(dot(n/r,L),0.),3.)*4.; // light catching the ground edge of the lens
      s*=smoothstep(1.,1.-aa*2.5,r)*mix(1.,.0,smoothstep(.984,1.,r));
      c=s+bl*bloom*.25;
    } else { float w=(r-1.)*sR; vec2 n=q/length(q); float rim=smoothstep(.105,.10,w); float bev=sin(clamp(w/.10,0.,1.)*3.1416); vec3 li=b2*(.10+.55*pow(max(0.,dot(n,normalize(vec2(-.35,.94)))),2.)); ring+=li*bev*.30+li*.5*smoothstep(.012,.0,abs(w-.012))+li*.25*smoothstep(.01,.0,abs(w-.088));
      ring*=.75+.25*step(.5,fract(atan(n.y,n.x)*19.))*step(.03,w)*step(w,.075)+.2; c=mix(c*smoothstep(-.1,.55,w)*.75,ring,rim); }
  }
  c*=expo; float lum=dot(c,vec3(.3,.59,.11));
  c=mix(c,vec3(lum)*vec3(.92,1.0,1.12),clamp(dead*.75+hurt*.38,0.,.9));
  c*=mix(1.,.0,smoothstep(.35,1.15,rv+hurt*.28+sup*.12)*(.62+hurt*.5));
  c=aces(c*1.02); c=pow(c,vec3(1./2.2));
  c=mix(c,c*vec3(.95,.99,1.06)+vec3(.0,.002,.007),cold);
  if(hurt>.01){ float n=texture2D(uNoise,uv*vec2(asp,1.)*.9).x*.6+texture2D(uNoise,uv*vec2(asp,1.)*2.7).y*.4; float e=smoothstep(.62-hurt*.42,1.15,rv+n*.42); c=mix(c,vec3(.22,.006,.006)*(.5+n),e*min(1.,hurt*1.5)); }
  if(lite<.5){ float g=texture2D(uNoise,uv*res/256.+fract(vec2(time*7.31,time*3.77))).z-.5; c+=g*(.016+.026*(1.-smoothstep(.0,.35,lum)))*grain; }
  c=mix(c,vec3(1.,.96,.9),flash); c*=1.-fade; if(faint>0.) c*=(1.-smoothstep(1.05-.95*faint,1.45-1.05*faint,rv))*(1.-smoothstep(.93,1.,faint)); gl_FragColor=vec4(c,1.);
}`;

// Is a graphics chip doing the drawing? Browsers may hide its name, so time a little work that any chip finishes
// in a few milliseconds and a processor does not.
export function drawsWithoutChip(r) {
  const n = 64, px = new Uint8Array(n * n * 4); for (let i = 0; i < px.length; i++) px[i] = i * 7919 >> 3 & 255; const tex = new THREE.DataTexture(px, n, n); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: tex } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ vec4 a=vec4(0.); for(int i=0;i<8;i++) a+=texture2D(t,v*(3.+float(i)*2.7)+a.xy*.1); gl_FragColor=a*.125; }' });
  const s = new THREE.Scene(), o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), c = new THREE.Camera(), one = new Uint8Array(4), was = r.getRenderTarget(); o.frustumCulled = false; s.add(o); r.setRenderTarget(rt); let best = 1e9; for (const k of [1, 8, 8, 8]) { const t = performance.now(); for (let i = 0; i < k; i++) r.render(s, c); r.readRenderTargetPixels(rt, 0, 0, 1, 1, one); if (k > 1) best = Math.min(best, performance.now() - t); if (best < 12 || (k > 1 && best > 120)) break; }
  r.setRenderTarget(was); rt.dispose(); tex.dispose(); m.dispose(); o.geometry.dispose(); return best;
}
