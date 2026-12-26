// Shared ground: maths helpers, the uniforms every material sees, the GLSL library, full-screen passes, texture bakes.
import * as THREE from './vendor/three.module.min.js';
export { THREE };

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const mod = (a, n) => ((a % n) + n) % n;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const DEG = Math.PI / 180;
export const interp = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x < xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[ys.length - 1]; };
const h1 = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
export const vnoise = (x, y = 0) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h1(i, j), h1(i + 1, j), u), lerp(h1(i, j + 1), h1(i + 1, j + 1), u), v) * 2 - 1; };

// The world repeats every WORLD metres in both directions, so there is no edge to fly off.
export const WORLD = 65536;
// Things are drawn relative to an origin that moves along with the camera in steps: numbers stay small, nothing trembles far from the start.
export const FAR = 420000;
export const LOGC = 1 / Math.log2(FAR + 1);

const u = v => ({ value: v });
export const U = {
  uTime: u(0), uFrame: u(0), uCam: u(V3()), uO: u(new THREE.Vector2()), uO4: u(new THREE.Vector2()), uLogC: u(LOGC),
  uSunD: u(V3(0, 1, 0)), uSunC: u(new THREE.Color()), uMoonD: u(V3(0, 1, 0)), uMoonC: u(new THREE.Color()), uKeyD: u(V3(0, 1, 0)), uKeyC: u(new THREE.Color()),
  uExp: u(1), uNight: u(0), uStars: u(0), uHaze: u(1), uWet: u(0), uRain: u(0), uFogD: u(0), uFogH: u(300), uFogC: u(new THREE.Color()),
  uMieK: u(1), uCamKm: u(0.1), uFlash: u(new THREE.Vector4(0, 0, 0, 0)), uAmbK: u(1.35),
  tTrans: u(null), tMulti: u(null), tSky: u(null), tStar: u(null), tEnv: u(null), tNoise: u(null), tDetail: u(null), tCloudSh: u(null), uCSh: u(new THREE.Vector4(0, 0, 1000, 1e-5)),
  tHeight: u(null), tCover: u(null), tNorm: u(null), tTSh: u(null),
  // the jet: where it is, its shadow map, and the light its burner throws on everything near it
  uJet: u(V3()), uJetF: u(V3(0, 0, -1)), uBurnP: u(V3()), uBurnC: u(new THREE.Color(0, 0, 0)), tShadow: u(null), uShM: u(new THREE.Matrix4()), uShOn: u(0), uShK: u(1),
  tShadow2: u(null), uShM2: u(new THREE.Matrix4()), uShOn2: u(0),
  uShip: u(new THREE.Vector4(0, 0, 0, 1)), uShipOn: u(0), uInside: u(0),
  // up to eight lamps on the carrier
  uLp: u(Array.from({ length: 8 }, () => new THREE.Vector4(0, -999, 0, 0))), uLc: u(Array.from({ length: 8 }, () => new THREE.Vector3())),
};

export const GL = {};
GL.head = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DShadow;
#define PI 3.14159265
#define WORLD ${WORLD}.
uniform float uTime,uFrame,uLogC,uExp,uNight,uStars,uHaze,uWet,uRain,uFogD,uFogH,uMieK,uCamKm,uAmbK;
uniform vec2 uO,uO4; uniform vec3 uCam,uSunD,uSunC,uMoonD,uMoonC,uKeyD,uKeyC,uFogC; uniform vec4 uFlash;
uniform sampler2D tTrans,tMulti,tSky,tStar,tEnv,tNoise,tDetail,tCloudSh,tTSh; uniform vec4 uCSh;
uniform vec3 uJet,uJetF,uBurnP,uBurnC; uniform sampler2D tShadow,tShadow2; uniform mat4 uShM,uShM2; uniform float uShOn,uShK,uShOn2;
uniform vec4 uLp[8]; uniform vec3 uLc[8]; uniform vec4 uShip; uniform float uShipOn,uInside;
float sat(float x){ return clamp(x,0.,1.); }
vec3 sat3(vec3 x){ return clamp(x,0.,1.); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float sq(float x){ return x*x; }
// broken number? asked of the bits themselves, because graphics compilers may skip isnan()
bool broken(vec3 c){ return any(equal(floatBitsToUint(c)&0x7f800000u,uvec3(0x7f800000u))); }
bool broken(vec4 c){ return any(equal(floatBitsToUint(c)&0x7f800000u,uvec4(0x7f800000u))); }
`;

// --- air -------------------------------------------------------------------------------------------------------------
// Light scattered by the air, after Hillaire 2020: a table for what gets through, one for light that bounces many times,
// and one for the whole dome as seen from here, redrawn every frame. Distances in kilometres.
GL.air = /* glsl */`
const float RG=6360.,RT=6460.;
const vec3 bR=vec3(5.802,13.558,33.1)*1e-3; const float bMs=3.996e-3,bMa=4.4e-3; const vec3 bO=vec3(.650,1.881,.085)*1.25e-3;
void medium(float h,out vec3 sR,out float sM,out vec3 ext){ float dr=exp(-h/8.),dm=exp(-h/1.2)*uMieK,oz=max(0.,1.-abs(h-25.)/15.); sR=bR*dr; sM=bMs*dm; ext=sR+(bMs+bMa)*dm+bO*oz; }
float raySph(float r,float mu,float R){ float d=r*r*(mu*mu-1.)+R*R; return d<0.?-1.:-r*mu+sqrt(d); }
bool hitG(float r,float mu){ return mu<0.&&r*r*(mu*mu-1.)+RG*RG>=0.; }
vec2 trUv(float r,float mu){ float H=sqrt(RT*RT-RG*RG),rho=sqrt(max(r*r-RG*RG,0.)); float d=max(raySph(r,mu,RT),0.),a=RT-r,b=rho+H; return vec2((d-a)/(b-a),rho/H); }
vec3 trans(float r,float mu){ return textureLod(tTrans,trUv(r,mu),0.).rgb; }
vec3 transSun(float r,float mu){ float hz=-sqrt(max(1.-sq(RG/r),0.)); return trans(r,max(mu,hz))*smoothstep(hz-.0046,hz+.0046,mu); }
vec3 multi(float r,float mu){ return textureLod(tMulti,vec2(mu*.5+.5,(r-RG)/(RT-RG))*(31./32.)+.5/32.,0.).rgb; }
float pR(float c){ return 3./(16.*PI)*(1.+c*c); }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
float pM(float c){ return mix(hg(c,.80),hg(c,.20),.35); }
// the dome table: most of its rows sit close to the horizon, where the colours change fastest
vec2 skyUv(vec3 d){ float r=RG+uCamKm,hz=-asin(sqrt(max(1.-sq(RG/r),0.))),el=asin(clamp(d.y,-1.,1.)); float v; if(el>=hz) v=.5+.5*sqrt(sat((el-hz)/(PI*.5-hz))); else v=.5-.5*sqrt(sat((hz-el)/(hz+PI*.5))); float u=atan(d.x,-d.z)/(2.*PI)+.5; v=v>=.5?max(v,.5+.5/160.):min(v,.5-.5/160.); return vec2(u,v); }
vec3 skyDir(vec2 uv){ float r=RG+uCamKm,hz=-asin(sqrt(max(1.-sq(RG/r),0.))); float el=uv.y>=.5?hz+sq(uv.y*2.-1.)*(PI*.5-hz):hz-sq(1.-uv.y*2.)*(hz+PI*.5); float a=(uv.x-.5)*2.*PI; return vec3(sin(a)*cos(el),sin(el),-cos(a)*cos(el)); }
vec3 skyLut(vec3 d){ return textureLod(tSky,skyUv(d),0.).rgb; }
// how much air lies between here and a point d kilometres away, for each colour
vec3 airTau(float h0,float h1,float d){ float a=min(h0,h1),b=max(h0,h1),k=b-a; float eR=k<.02?exp(-a/8.):8.*(exp(-a/8.)-exp(-b/8.))/k, eM=k<.02?exp(-a/1.2):1.2*(exp(-a/1.2)-exp(-b/1.2))/k; return (bR*eR+(bMs+bMa)*uMieK*eM)*d; }
// rain is lit by whatever sky there is: bright grey by day, a warm murk at sunset, never black
// lightning: how much of it arrives here, and from which side
float flashAt(vec3 p){ vec3 v=p-uFlash.xyz; return uFlash.w/(1.+dot(v,v)*1.6e-7); }
float flashOn(vec3 p,vec3 N){ return flashAt(p)*(.30+.70*max(dot(N,normalize(uFlash.xyz-p)),0.)); }
vec3 fogCol(vec3 rd){ vec3 c=skyLut(vec3(0,1,0))*.5+skyLut(normalize(vec3(rd.x,.12,rd.z)+1e-5))*.5; return mix(vec3(lum(c)),c,.38)*uFogC+flashAt(uCam)*vec3(.62,.60,1.)*.035; }
// everything far away takes on the colour of the sky behind it, by exactly as much air as there is in between
vec3 aerial(vec3 c,vec3 P){ vec3 v=P-uCam; float d=length(v); vec3 rd=v/max(d,1e-3); float dk=d*1e-3; vec3 T=exp(-airTau(uCamKm,max(P.y*1e-3,0.),dk));
  float r=RG+uCamKm; float tg=hitG(r,rd.y)?-r*rd.y-sqrt(max(r*r*(rd.y*rd.y-1.)+RG*RG,0.)):raySph(r,rd.y,RT); float he=hitG(r,rd.y)?0.:60.; vec3 Tg=exp(-airTau(uCamKm,he,tg));
  vec3 S=skyLut(rd)*min((1.-T)/max(1.-Tg,1e-4),vec3(1.)); c=c*T+S;
  if(uFogD>0.){ float k=clamp((P.y-uCam.y)/uFogH,-6.,20.),e=exp(-clamp(uCam.y/uFogH,-2.,12.)),f=abs(k)<.01?1.:(1.-exp(-k))/k; float F=exp(-d*uFogD*e*f); c=mix(fogCol(rd),c,F); } return c; }
vec2 octE(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); vec2 p=n.xz; if(n.y<0.) p=(1.-abs(p.yx))*vec2(p.x>=0.?1.:-1.,p.y>=0.?1.:-1.); return p*.5+.5; }
vec3 octD(vec2 f){ f=f*2.-1.; vec3 n=vec3(f.x,1.-abs(f.x)-abs(f.y),f.y); float t=max(-n.y,0.); n.x+=n.x>=0.?-t:t; n.z+=n.z>=0.?-t:t; return normalize(n); }
vec3 envL(vec3 d,float lod){ return textureLod(tEnv,octE(d)*(126./128.)+1./128.,lod).rgb; }
vec3 ambient(vec3 n){ return envL(n,5.2)*uAmbK; }
// clouds overhead dim the sun; the map moves with them
float hillSh(vec3 P){ vec3 t=textureLod(tTSh,(P.xz+uO)/WORLD,0.).xyz; vec2 r=P.xz-uCam.xz; return smoothstep(-t.z,t.z,P.y+dot(r,r)*7.86e-8-t.x-t.y+t.z*.4); }
float cloudSh(vec3 P){ float hs=hillSh(P); if(hs<=0.) return 0.; vec2 q=(P.xz-uKeyD.xz/max(uKeyD.y,.06)*(P.y-uCSh.z)*step(P.y,uCSh.z)-uCSh.xy)*uCSh.w+.5; vec2 e=abs(q-.5); float s=textureLod(tCloudSh,q,0.).r; s=mix(s,textureLod(tCloudSh,vec2(.5),7.).r,smoothstep(.40,.5,max(e.x,e.y))); return hs*mix(s,1.,smoothstep(uCSh.z,uCSh.z+900.,P.y)); }
`;

// --- light on surfaces -------------------------------------------------------------------------------------------------
GL.light = /* glsl */`
vec3 fres(float c,vec3 F0){ return F0+(1.-F0)*pow(1.-c,5.); }
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 alb,float rg,vec3 F0){ float nl=dot(N,L); if(nl<=0.) return vec3(0); vec3 H=normalize(V+L); float nh=max(dot(N,H),0.),nv=max(dot(N,V),.03),vh=max(dot(V,H),0.); float a=max(rg*rg,.0025),a2=a*a,d=nh*nh*(a2-1.)+1.,D=a2/(PI*d*d),k=a*.5; float Vis=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); vec3 F=fres(vh,F0); return (alb/PI*(1.-F)+min(D*Vis,40.)*F)*nl; }
// soft shadow of the jet and of the ship: the further the caster, the wider the blur, as with the real sun
float shTap(sampler2D t,vec3 c,float w,float far,int n){ float a=ign(gl_FragCoord.xy)*6.2832,b=0.,m=0.; for(int i=0;i<6;i++){ float r=sqrt((float(i)+.5)/6.),q=float(i)*2.39996+a; float z=textureLod(t,c.xy+vec2(cos(q),sin(q))*r*w,0.).x; if(z<c.z-.0010){ b+=z; m+=1.; } } float p=m<.5?.0011:clamp((c.z-b/m)*far,.0011,w),s=0.; for(int i=0;i<12;i++){ if(i>=n) break; float r=sqrt((float(i)+.5)/float(n)),q=float(i)*2.39996+a; s+=smoothstep(-.0005,.0005,textureLod(t,c.xy+vec2(cos(q),sin(q))*r*p,0.).x-c.z+.0010+p*.02); } return s/float(n); }
float shadow(vec3 P,vec3 N){ float s=1.; if(uShOn>.01){ vec3 c=(uShM*vec4(P+N*.075,1.)).xyz*.5+.5; vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.49&&c.z>0.) s=mix(1.,shTap(tShadow,vec3(c.xy,min(c.z,.9999+max(0.,0.))),.045,clamp((c.z-.5)*.02,.004,.05)*uShK,12),smoothstep(.49,.42,max(e.x,e.y))*uShOn); }
  if(uShOn2>.01){ vec3 c=(uShM2*vec4(P+N*.25,1.)).xyz*.5+.5; vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.49&&c.z>0.&&c.z<1.) s=min(s,mix(1.,shTap(tShadow2,c,.006,.02,10),smoothstep(.49,.45,max(e.x,e.y))*uShOn2)); } return s; }
// the burner and the lamps on deck
#ifndef BURNK
#define BURNK 1.
#endif
vec3 localLights(vec3 P,vec3 N,vec3 V,vec3 alb,float rg,vec3 F0){ vec3 c=vec3(0); vec3 d=uBurnP-P; float r2=dot(d,d); if(uBurnC.r+uBurnC.b>.0001&&r2<90000.){ vec3 L=d*inversesqrt(r2); c+=uBurnC*BURNK/(r2+14.)*(brdf(N,V,L,alb,max(rg,.25),F0)+alb*.03); }
  for(int i=0;i<8;i++){ if(uLp[i].w<=0.) continue; d=uLp[i].xyz-P; r2=dot(d,d); if(r2>uLp[i].w*uLp[i].w) continue; vec3 L=d*inversesqrt(r2); c+=uLc[i]/(r2+4.)*sq(sat(1.-r2/sq(uLp[i].w)))*(brdf(N,V,L,alb,max(rg,.2),F0)+alb*.02); } return c; }
`;
GL.fsv = `#version 300 es
in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }`.replace('#version 300 es\n', '');

// vertex side: attributes three.js hands over, and the logarithmic depth that lets a rivet and the horizon share one depth buffer
GL.vhead = GL.head + /* glsl */`
in vec3 position; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; uniform mat3 normalMatrix;
vec4 clipP(vec3 P){ vec4 c=projectionMatrix*viewMatrix*vec4(P,1.); c.z=c.w>.02?(log2(1.+c.w)*uLogC*2.-1.)*c.w:-c.w*1.02-.01; return c; }
`;
// depth for the coarse passes (clouds, mist). Seen from the seat, a coarse pixel that is part window and part cockpit counts as window, so that the frame gets no halo
GL.zin = `float zIn(sampler2D t,vec2 u){ float d=texture(t,u).x; if(uInside>.5){ vec2 e=fwidth(u)*.42; for(int i=0;i<4;i++) d=max(d,textureLod(t,u+e*(vec2(i&1,i>>1)*2.-1.),0.).x); } return exp2(d/uLogC)-1.; }\n`;
GL.fdepth = `in float vW; void putDepth(){ gl_FragDepth=log2(1.+vW)*uLogC; }\n`;

// ---- full-screen passes ----
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const fsCam = new THREE.Camera(); const fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(tri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export const pass = (r, mat, target, layer = 0) => { fsMesh.material = mat; r.setRenderTarget(target, layer); r.render(fsScene, fsCam); };
// slices of a heavy bake, so that no single draw keeps the graphics card busy for long
export const passTiled = (r, mat, target, k = 4) => { fsMesh.material = mat; const w = target.width / k, h = target.height / k; target.scissorTest = true; const mips = target.textures.map(t => t.generateMipmaps); for (let i = 0; i < k * k; i++) { target.scissor.set((i % k) * w, (i / k | 0) * h, w, h); target.textures.forEach((t, j) => t.generateMipmaps = mips[j] && i === k * k - 1); r.setRenderTarget(target); r.render(fsScene, fsCam); r.getContext().flush(); } target.scissorTest = false; target.textures.forEach((t, j) => t.generateMipmaps = mips[j]); r.setRenderTarget(null); };
// every shader is remembered, so that all of them can be compiled side by side before the first picture
const MATS = [], keep = m => (MATS.push(m), m);
export async function warm(r, say) {
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); for (const m of MATS) { const q = new THREE.Mesh(g, m); q.frustumCulled = false; sc.add(q); }
  const par = r.extensions.get('KHR_parallel_shader_compile'); r.compile(sc, cam); const ps = MATS.map(m => r.properties.get(m).currentProgram).filter(Boolean); if (par) { const gl = r.getContext(); for (let i = 0; i < 1200; i++) { const n = ps.filter(p => !p.isReady()).length; say?.(1 - n / ps.length); if (!n) break; await new Promise(y => setTimeout(y, 40)); } } MATS.length = 0; return ps.length;
}
export const fsMat = (frag, uniforms = {}, extra = {}) => keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GL.fsv, fragmentShader: (extra.bare ? 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\n' : GL.head) + 'in vec2 vUv;\n' + (extra.mrt ? '' : 'layout(location=0) out vec4 o;\n') + frag, uniforms: extra.bare ? uniforms : { ...U, ...uniforms }, depthTest: false, depthWrite: false, blending: extra.blending ?? THREE.NoBlending, transparent: !!extra.blending, ...(extra.m || {}) }));
// everything drawn into the world ends with the same check: one broken pixel would otherwise bleed through blur and glow over the whole picture
const safe = fs => fs.replace(/void main\(\)\s*\{/, 'void main_(){') + '\nvoid main(){ main_(); if(broken(o)) o=vec4(0); }';
export const mat = (vs, fs, uniforms = {}, extra = {}) => keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GL.vhead + vs, fragmentShader: GL.head + 'layout(location=0) out vec4 o;\n' + safe(fs), uniforms: { ...U, ...uniforms }, ...extra }));

// Fire, vapour, trails, drops and rain hang in the air close to you, so they are drawn after the clouds, onto the finished picture. Each one looks up for itself
// what stands in front of it: the solid world from the depth picture, and how much cloud there is on the way.
Object.assign(U, { tSD: { value: null }, tSC: { value: null }, tSCz: { value: null }, tSL: { value: null } });
GL.near = `uniform sampler2D tSD,tSC,tSCz,tSL; float sceneZ(){ return exp2(texelFetch(tSD,ivec2(gl_FragCoord.xy),0).x/uLogC)-1.; }
float cloudCut(float z){ float a=exp(-texelFetch(tSL,ivec2(0),0).a*min(z,400.)); if(z<140.) return a; vec2 u=gl_FragCoord.xy/vec2(textureSize(tSD,0)); float T=mix(1.,textureLod(tSC,u,0.).a,smoothstep(z*1.3,z*.8,textureLod(tSCz,u,0.).x)); return mix(a,T,smoothstep(140.,400.,z)); }\n`;
export const NEAR = 4;
// own: the shader ends its own rays at the solid world (volumes); otherwise the whole patch fades where it touches something
export const nearMat = (vs, fs, uniforms = {}, extra = {}, own = false) => mat(vs, GL.near + (own ? fs : fs.replace(/void main\(\)\s*\{/, 'void main0(){') + '\nvoid main(){ float z=1./gl_FragCoord.w,k=smoothstep(0.,1.,(sceneZ()-z)/max(z*.02,.12)); if(k<=0.) discard; main0(); o*=k*cloudCut(z); }'), uniforms, { ...extra, depthTest: false, depthWrite: false });

export const HF = THREE.HalfFloatType;
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
export const REP = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
export const MIP = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };

// ---- procedural textures ----
GL.tile = /* glsl */`
float vn(vec2 p,float per,float sd){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  #define Hh(o) h22(mod(i+o,per)+sd).x
  return mix(mix(Hh(vec2(0,0)),Hh(vec2(1,0)),f.x),mix(Hh(vec2(0,1)),Hh(vec2(1,1)),f.x),f.y); }
float fb(vec2 u,float per,float sd,int n){ float a=.5,s=0.,k=0.; for(int i=0;i<n;i++){ s+=a*vn(u*per,per,sd+float(i)*7.); k+=a; a*=.5; per*=2.; } return s/k; }
vec3 voro(vec2 u,float per,float sd){ vec2 p=u*per,i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=vec2(x,y),h=h22(mod(i+q,per)+sd); float d=length(q+h-f); if(d<a){ b=a; a=d; id=h22(mod(i+q,per)+sd+3.).x; } else if(d<b) b=d; } return vec3(a,b-a,id); }`;
export function bakeTextures(r) {
  const an = Math.min(8, r.capabilities.getMaxAnisotropy());
  const mk = (n, body, type = THREE.UnsignedByteType) => { const t = rt(n, n, { type, ...REP, ...MIP }); t.texture.anisotropy = an; const m = fsMat(GL.tile + body); pass(r, m, t); r.setRenderTarget(null); m.dispose(); return t.texture; };
  // r: soft fbm, g: another, b: fine grain, a: billow
  U.tNoise.value = mk(512, `void main(){ float w=voro(vUv+.03*vec2(fb(vUv,8.,3.,4),fb(vUv,8.,9.,4)),9.,5.).x; o=vec4(fb(vUv,4.,1.,6),fb(vUv,8.,31.,6),vn(vUv*128.,128.,3.),1.-w); }`);
  // broken rock and turf: normal in xy, height in z, hollows (ambient occlusion) in w
  U.tDetail.value = mk(1024, `float hf(vec2 u){ vec2 q=u+.05*vec2(fb(u,5.,3.,4),fb(u,5.,7.,4)); float a=1.-abs(fb(q,6.,2.,7)*2.-1.); float c=voro(q,11.,4.).y; return a*a*.62+smoothstep(0.,.3,c)*.20+fb(u,48.,6.,3)*.18; }
  void main(){ float e=1./1024.,h=hf(vUv),a=hf(vUv+vec2(e,0)),b=hf(vUv+vec2(0,e)); vec3 n=normalize(vec3((h-a)*18.,(h-b)*18.,1.)); o=vec4(n.xy*.5+.5,h,smoothstep(.15,.75,h)); }`);
}

export const canFloat = r => !!r.getContext().getExtension('EXT_color_buffer_float');
