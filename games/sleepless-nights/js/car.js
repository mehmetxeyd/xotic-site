// Car meshes (decoded from meshes.js) and one shader that knows every material on them.
import * as T from './vendor/three.module.min.js';
import { MESHES } from './meshes.js';
import { NOISE, PATH, SKY, LIGHT, FRAG_COMMON, HAZE } from './glsl.js';
import { raw } from './ground.js';

const bytes = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const cache = {};
export function geom(name) {
  if (cache[name]) return cache[name]; const m = MESHES[name], v = bytes(m.v), i = bytes(m.i), g = new T.BufferGeometry();
  g.setAttribute('aPos', new T.BufferAttribute(new Int16Array(v.buffer, 0, m.n * 4), 4, true)); g.setAttribute('aNor', new T.BufferAttribute(new Int8Array(v.buffer, m.n * 8, m.n * 4), 4, true));
  g.setIndex(new T.BufferAttribute(m.w === 2 ? new Uint16Array(i.buffer) : new Uint32Array(i.buffer), 1)); g.userData.scale = m.s; return cache[name] = g;
}

const VS = PATH + /* glsl */`
in vec4 aPos,aNor;uniform float uScale;out vec3 vP,vN,vL,vNL;out float vAO;flat out int vM;
#ifdef INST
in vec4 iP;in vec4 iC;out vec4 vC;
#endif
void main(){vec3 l=aPos.xyz*uScale;vL=l;vAO=aPos.w;vM=int(round(aNor.w*127.));vNL=aNor.xyz;
#ifdef INST
  float c=cos(iP.w),s=sin(iP.w);vec3 p=vec3(c*l.x+s*l.z,l.y,c*l.z-s*l.x)+vec3(iP.x,iP.y,iP.z);vN=vec3(c*aNor.x+s*aNor.z,aNor.y,c*aNor.z-s*aNor.x);vC=iC;
#else
  vec3 p=(modelMatrix*vec4(l,1.)).xyz;vN=mat3(modelMatrix)*aNor.xyz;
#endif
  vP=p;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`;

const FS = NOISE + SKY + LIGHT + HAZE + /* glsl */`
in vec3 vP,vN,vL,vNL;in float vAO;flat in int vM;uniform sampler2D uDrops,uSigns;uniform vec3 uPaint,uAccent;uniform vec4 uLamp;uniform vec4 uHot;uniform float uPlate,uWet,uFrame;uniform vec3 uCY;uniform vec2 uRes;
#ifdef INST
in vec4 vC;
#endif
const int PAINT=0,CARBON=1,GLASS=2,TRIM=3,GRILLE=4,METAL=5,RUBBER=6,RIM=7,CALIPER=8,DISC=9,TLENS=10,TLED=11,BAR=12,DRL=13,HLENS=14,AMBER=15,INTER=16,PLATE=17,TIPIN=18,UNDER=19;
#ifdef INST
#define FF true
#else
#define FF ff
#endif
void main(){
  vec3 N=normalize(vN),V=uCamR-vP;float d=length(V);V/=d;
#ifndef INST
  bool ff=gl_FrontFacing==(uMirF<.5);if(!ff)N=-N;
#endif
  vec3 paint=uPaint;vec4 L=uLamp; // tail, brake, daytime light, amber
#ifdef INST
  paint=vC.rgb;float br=fract(vC.a),onc=floor(vC.a);L=vec4(.55,br*2.,onc>.5?2.6:.5,.8);
#endif
  int m=vM;vec3 alb=vec3(.01);float ro=.5,me=0.,coat=0.,envK=.3;vec3 em=vec3(0);float jit=ign(gl_FragCoord.xy+uFrame*5.588);vec3 Nc=N;float px=d*2.*length(uCY)/uRes.y; // metres covered by one pixel: fine texture fades out before it can shimmer
  if(m==PAINT){alb=paint;ro=.34;coat=1.;envK=1.;
#ifndef INST
    vec3 fl=h33(floor(vL*900.))-.5;float fd=smoothstep(.0030,.0008,px);N=normalize(N+fl*.05*fd);
#endif
  }else if(m==CARBON){vec2 q=abs(vNL.y)>.6?vL.xz:abs(vNL.x)>.6?vL.zy:vL.xy;q*=110.;vec2 c=floor(q);float t=mod(c.x+floor(c.y*.5)*0.+c.y,2.);vec2 f=fract(q)-.5;float fd=smoothstep(.0048,.0014,px);
    vec3 wv=t>.5?vec3(f.x*1.1,0.,.25):vec3(.25,0.,f.y*1.1);N=normalize(N+wv*.55*fd);alb=vec3(.012,.0125,.0135)*(1.+.6*t*fd);ro=.42;coat=.9;envK=.75;}
  else if(m==GLASS){alb=vec3(.002,.003,.0035);ro=.06;coat=1.;envK=1.15;em=vec3(.004,.010,.016)*smoothstep(.72,.95,vL.y)*step(0.,vL.z)*1.;}
  else if(m==TRIM){alb=vec3(.010);ro=.45;envK=.35;}
  else if(m==GRILLE){vec2 q=vec2(vL.x+vL.z*.6,vL.y)*70.;q.x+=.5*mod(floor(q.y),2.);vec2 f=fract(q)-.5;float h=max(abs(f.x)*.9+abs(f.y)*.5,abs(f.y));float w=smoothstep(.34,.42,h);float fd=smoothstep(.0080,.0026,px);alb=vec3(.016)*mix(.5,w,fd);ro=.5;envK=.25*mix(.5,w,fd);}
  else if(m==METAL){float t=clamp((-vL.z-2.10)/.22,0.,1.);vec3 bl=mix(vec3(.62,.50,.42),mix(vec3(.50,.32,.55),vec3(.16,.28,.62),smoothstep(.45,.95,t)),smoothstep(.15,.6,t));alb=vL.z<-2.05?bl:vec3(.62,.60,.58);me=1.;ro=.24;envK=1.1;em=vec3(1.,.13,.012)*uHot.x*uHot.x*.16*smoothstep(.55,1.,t);}
  else if(m==RUBBER){alb=vec3(.013);ro=mix(.75,.45,uWet);envK=.12;}
  else if(m==RIM){alb=vec3(.055,.056,.060);me=.85;ro=.26;envK=1.;
#ifndef INST
    float rr=length(vL.yz);if(rr>.245)alb=vec3(.55);
#endif
  }else if(m==CALIPER){alb=uAccent;ro=.35;coat=.6;envK=.4;}
  else if(m==DISC){alb=vec3(.30);me=1.;ro=.38;envK=.6;float rr=length(vL.yz);em=vec3(1.,.17,.02)*uHot.y*uHot.y*2.6*smoothstep(.10,.2,rr);}
  else if(m==TLENS){ // coloured resin: red survives the path through the material, green and blue are absorbed
    float ld=abs(vL.y-.781)+.02;vec3 sig=vec3(9.,46.,40.);float th=.35+.65/max(.2,abs(dot(N,V)));em=vec3(2.3,1.1,1.2)*exp(-sig*ld*th)*L.x*(1.+1.6*L.y);alb=vec3(.10,.004,.008);ro=.12;coat=1.;envK=.8;gSSS=1.4;}
  else if(m==TLED){em=vec3(7.5,.22,.42)*L.x*(1.+1.4*L.y)*(.55+.45*max(dot(N,V),0.));}
  else if(m==BAR){float seg=.75+.25*step(.25,fract(vL.x*70.));em=vec3(7.,.20,.38)*seg*(.10+L.y*1.5);}
  else if(m==DRL){em=vec3(.86,.95,1.)*11.*L.z;}
  else if(m==HLENS){vec2 q=fract(vL.xz*vec2(16.,16.))-.5;float r=length(q);alb=vec3(.10);ro=.1;coat=1.;envK=.9;em=vec3(.8,.9,1.)*L.z*.55*smoothstep(.32,.10,r);}
  else if(m==AMBER){em=vec3(5.,1.35,.10)*L.w;}
  else if(m==PLATE){
#ifdef INST
    alb=vec3(.4);
#else
    vec2 q=vec2((vL.x)/.31+.5,1.-(vL.y-.385)/.09);alb=texture(uSigns,(vec2(mod(uPlate,4.),floor(uPlate/4.))+clamp(q,.01,.99))*.25).rgb*.62;
#endif
    em=alb*.06;ro=.4;envK=.2;}
  else if(m==TIPIN){alb=vec3(.02,.016,.013);ro=.7;envK=.05;em=vec3(1.,.17,.02)*uHot.x*uHot.x*.75+vec3(1.,.45,.12)*uHot.z*3.;}
  else if(m==INTER){alb=vec3(.015);}
  else{alb=vec3(.006);envK=.04;ro=.9;}
  // rain beads on everything that faces the sky, sliding streaks on the flanks
  float bead=0.;
#ifndef INST
  float bf=smoothstep(.0042,.0014,px)*uWet;if(coat>.5&&bf>.01){vec2 q=abs(vNL.y)>.5?vL.xz:vec2(vL.z,vL.y*.55);vec4 t=texture(uDrops,q*3.1);float f=bf;vec2 b=(t.rg*2.-1.)*t.b;bead=t.b*f;Nc=normalize(N+vec3(b.x,0.,b.y)*.6*f);}
#endif
  if(bead<=0.)Nc=m==PAINT?normalize(vN)*(FF?1.:-1.):N;
  vec3 F0=mix(vec3(.04),alb,me),D,S;lightAll(vP,N,V,ro,F0,gSSS>0.?.3:0.,vAO,jit,D,S);
#ifndef INST
  if(m==PAINT)D=mix(D,vec3(max(D.r,max(D.g,D.b)))*.85,.62*smoothstep(.02,.2,paint.g)); // a light paint keeps its own colour next to its red tail lights, or gold would look like the red car from behind
#endif
  float nv=max(dot(Nc,V),0.),fr=pow(1.-nv,5.);
  vec3 col=alb*(1.-me)*D*.32+S*.32;
  vec3 R=reflect(-V,Nc);
  // specular occlusion: AO closes down reflections in creases and under the sills
  float so=clamp(pow(nv+vAO,exp2(-8.*ro-1.))-1.+vAO,0.,1.);
#ifdef INST
  vec3 env=envLight(vP,R,.28);col+=env*(F0+(1.-F0)*fr)*envK*so*1.3;
#else
  if(coat>0.){vec3 D2,S2;lightAll(vP,Nc,V,.11,vec3(.04),0.,vAO,jit,D2,S2);col+=S2*coat*.5;vec3 env=envLight(vP,R,.03);col+=env*(.042+.85*fr)*envK*so*mix(.62,1.45,smoothstep(.02,.45,dot(env,vec3(.333))));}
  if(me>0.||coat<.5){vec3 env=envLight(vP,reflect(-V,N),ro);col+=env*(F0+(1.-F0)*fr*.6)*envK*so;}
  // fresnel rim light: the night sky wrapping round the silhouette
  if(m<=2){float rim=pow(1.-nv,3.6)*so;col+=(uSkyHor*.85+uSkyMid*1.8+uMoonC*.012+zone0(vP.z).rgb*.030)*rim*smoothstep(-.35,.5,Nc.y+.25)*.7;}
#endif
  col+=em;if(m==UNDER||m==INTER)col*=vAO;
#ifdef INST
  o=vec4(haze(col,d),onc>.5?1.:.55);
#else
  o=vec4(haze(col,d),0.);
#endif
}`;

export function carMaterial(U, inst, name) {
  const own = { uScale: { value: geom(name).userData.scale }, uPaint: { value: new T.Color(.0042, .0043, .0050) }, uAccent: { value: new T.Color(.62, .26, .0) }, uLamp: { value: new T.Vector4(1, 0, 1, 1) }, uHot: { value: new T.Vector4(0, 0, 0, 0) }, uPlate: { value: 12 } };
  return raw({ ...U, ...own }, VS, FS, { side: inst ? T.DoubleSide : T.DoubleSide }, inst ? '#define INST\n#define LITE\n' : '');
}

const WH = [[1, 1.35, .332, .837], [-1, 1.35, .332, .837], [1, -1.35, .356, .870], [-1, -1.35, .356, .870]];
export const PAINT = { v12: [.0042, .0043, .0050], v8: [.26, .0045, .0065], sv: [.60, .27, .016] }; // the cars to pick from: black, red, gold
export class Car { // hero-quality car; own = player
  constructor(U, scene, opt = {}) {
    this.root = new T.Group(); scene.add(this.root); this.mats = []; this.wheels = [];
    const mk = (n, parent, sh) => { const m = sh || carMaterial(U, false, n), o = new T.Mesh(geom(n), m); o.frustumCulled = false; o.renderOrder = -3; parent.add(o); /* nearest first: what the car hides is then never shaded */ if (!sh) this.mats.push(m); return o; };
    this.hi = new T.Group(); this.root.add(this.hi); this.body = mk('body', this.hi); let mf, mr;
    for (const [sx, z, y, x] of WH) { const g = new T.Group(); g.position.set(sx * x, y, z); const s = new T.Group(); if (sx < 0) s.scale.x = -1; g.add(s); const f = z > 0; const w = mk(f ? 'wheelF' : 'wheelR', s, f ? mf : mr); if (f) mf = w.material; else mr = w.material; this.hi.add(g); this.wheels.push({ g, w, front: f, r: y, sx, x, z }); }
    this.lo = mk('low', this.root); this.lo.visible = false;
    const share = this.mats[0].uniforms; for (const m of this.mats) for (const k of ['uPaint', 'uAccent', 'uLamp', 'uHot', 'uPlate']) m.uniforms[k] = share[k]; this.u = share;
    if (opt.accent) share.uAccent.value.setRGB(...opt.accent); if (opt.paint) share.uPaint.value.setRGB(...opt.paint); if (opt.plate) share.uPlate.value = opt.plate;
    this.x = 0; this.s = 0; this.yaw = 0; this.roll = 0; this.pitch = 0; this.heave = 0; this.steer = 0; this.spin = 0;
  }
  paint(c) { this.u.uPaint.value.setRGB(...c); }
  lod(low) { this.hi.visible = !low; this.lo.visible = low; }
  place(rel) { // rel: metres ahead of the frame origin
    const r = this.root; r.position.set(this.x, this.heave, rel); r.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); // left-handed road space: +yaw turns right
    for (const w of this.wheels) { w.g.rotation.y = w.front ? this.steer : 0; w.g.position.y = w.r - this.heave * .9; w.w.rotation.x = this.spin / w.r; }
  }
}
export class Traffic { // instanced everyday cars
  constructor(U, scene, name, max) {
    const b = geom(name), g = new T.InstancedBufferGeometry(); g.index = b.index; g.setAttribute('aPos', b.attributes.aPos); g.setAttribute('aNor', b.attributes.aNor);
    this.P = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.C = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('iP', this.P); g.setAttribute('iC', this.C); this.P.usage = this.C.usage = T.DynamicDrawUsage;
    this.g = g; this.max = max; this.mesh = new T.Mesh(g, carMaterial(U, true, name)); this.mesh.frustumCulled = false; this.mesh.renderOrder = -2; scene.add(this.mesh); this.n = 0;
  }
  begin() { this.n = 0; }
  push(x, y, s, yaw, c, flags) { if (this.n >= this.max) return; this.P.array.set([x, y, s, yaw], this.n * 4); this.C.array.set([c[0], c[1], c[2], flags], this.n * 4); this.n++; }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.P.needsUpdate = this.C.needsUpdate = true; }
}
