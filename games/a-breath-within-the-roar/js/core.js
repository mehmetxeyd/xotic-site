'use strict';
// Shared namespace, maths helpers, global uniforms, GLSL library, procedural texture bakes, SDF mesher.
const G = {};
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const mod = (a, n) => ((a % n) + n) % n;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const interp = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x < xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[ys.length - 1]; };
const hash = (x, y = 0) => { let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1; };
const fbm = (x, y, o = 4) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= .5; } return s; };
let _seed = 12345; const rnd = () => { _seed = (_seed * 16807) % 2147483647; return _seed / 2147483647; };

// ---- Uniforms shared by every material (same object references everywhere) ----
const u = v => ({ value: v });
G.U = {
  uTime: u(0), uWet: u(0), uRain: u(0), uDay: u(0), uStreak: u(0),
  uLampH: u(14), uLampSp: u(50), uLampX: u(new THREE.Vector2(-30, 14.5)), uLampI: u(new Float32Array(20).fill(1)), uLampCol: u(new THREE.Color(1, 1, 1)),
  uLp: u(Array.from({ length: 8 }, () => new THREE.Vector4(0, 100, 0, 0))), uLv: u(Array.from({ length: 16 }, () => new THREE.Vector4(0, 100, 0, 0))), uLvO: u(0), uLvA: u(0), uRun: u(0), uRunV: u(0), uBead: u(0), uSpl: u(0), uDashK: u(.12), uKeyIdx: u(0), uKeySh: u(1),
  uKeyDir: u(V3(0, 1, 0)), uKeyCol: u(new THREE.Color(0, 0, 0)), uShM: u(new THREE.Matrix4()), tShadow: u(null), uShSoft: u(.05),
  uAmbS: u(new THREE.Color()), uAmbG: u(new THREE.Color()), uFogCol: u(new THREE.Color()), uFogD: u(.0004), uFogH: u(400), uFogGlow: u(0),
  uHeadPos: u(V3()), uHeadM: u(new THREE.Matrix3()), uHeadCol: u(new THREE.Color(.8, .9, 1)), uHeadI: u(.1), uBeamI: u(.5), uHigh: u(0), uCorn: u(0),
  uBikeR: u(V3()), uBikeH: u(new THREE.Vector2(0, 1)),
  uDashP: u(V3()), uDashN: u(V3(0, 0, 1)), uDashC: u(new THREE.Color(.3, .5, .7)),
  uCarP: u(Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 9999, 0))), uCarD: u(Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 1))),
  tNoise: u(null), tAsph: u(null), tRock: u(null), tLeather: u(null),
  uSunDir: u(V3(.4, .6, -.5)), uSkyZen: u(new THREE.Color()), uSkyHor: u(new THREE.Color()), uRoute: u(0),
};

// the baked noise, read on the page: channel k at u, v (repeats)
G.noise = (u, v, k = 0) => { const d = G.noiseD, n = G.noiseN; if (!d) return 0; const x = mod(u, 1) * n - .5, y = mod(v, 1) * n - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = (p, q) => d[(mod(q, n) * n + mod(p, n)) * 4 + k] / 255; return lerp(lerp(a(i, j), a(i + 1, j), f), lerp(a(i, j + 1), a(i + 1, j + 1), f), g); };
const GL = {};
GL.common = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
#define PI 3.14159265
uniform float uFogH; uniform float uTime,uWet,uRain,uDay,uStreak,uLampH,uLampSp,uKeySh,uShSoft,uFogD,uHeadI,uBeamI,uHigh,uCorn,uRoute;
uniform vec2 uLampX,uBikeH; uniform float uLampI[20];
uniform vec3 uLampCol,uKeyDir,uKeyCol,uAmbS,uAmbG,uFogCol,uHeadPos,uHeadCol,uBikeR,uDashP,uDashN,uDashC,uSunDir,uSkyZen,uSkyHor;
uniform vec4 uLp[8],uCarP[6],uCarD[6]; uniform int uKeyIdx;
uniform mat3 uHeadM; uniform mat4 uShM;
uniform sampler2D tShadow,tNoise,tAsph,tRock,tLeather;
float sat(float x){return clamp(x,0.,1.);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
// Cook-Torrance GGX with Schlick fresnel; irradiance pre-scaled by PI
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 alb,float rg,vec3 F0){
  float nl=dot(N,L); if(nl<=0.) return vec3(0);
  vec3 H=normalize(V+L); float nh=max(dot(N,H),0.),nv=max(dot(N,V),.03),vh=max(dot(V,H),0.);
  float a=max(rg*rg,.002),a2=a*a,d=nh*nh*(a2-1.)+1.,D=a2/(d*d),k=a*.5;
  float Vis=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));
  vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
  return (alb*(1.-F)+min(D*Vis,60.)*F)*nl; }
// street-lamp photometric cut-off (flat glass LED head)
float lampCut(float c){return smoothstep(.10,.55,c)*(.35+.65*c);}
// ---- soft directional shadow: blocker search + variable penumbra (PCSS), Vogel disc ----
float shadowPCSS(vec3 P,vec3 N){
  vec3 c=(uShM*vec4(P+N*.008,1.)).xyz*.5+.5;
  vec2 e=abs(c.xy-.5); if(max(e.x,e.y)>.495||c.z>1.||c.z<0.) return 1.;
  float a=ign(gl_FragCoord.xy)*6.2832,b=0.,n=0.;
  for(int i=0;i<8;i++){float r=sqrt((float(i)+.5)/8.),t=float(i)*2.39996+a;
    float z=textureLod(tShadow,c.xy+vec2(cos(t),sin(t))*r*uShSoft*.7,0.).x; if(z<c.z-.0012){b+=z;n+=1.;}}
  if(n<.5) return 1.;
  float w=clamp((c.z-b/n)*uShSoft*9.,.0012,uShSoft),s=0.;
  for(int i=0;i<14;i++){float r=sqrt((float(i)+.5)/14.),t=float(i)*2.39996+a;
    s+=step(c.z-.0012,textureLod(tShadow,c.xy+vec2(cos(t),sin(t))*r*w,0.).x);}
  float f=smoothstep(.495,.44,max(e.x,e.y)); return mix(1.,s/14.,f); }
// ---- headlight, measured off night riding footage. It is bolted to the bike, so it dives under braking, lifts on the gas, points at the
// sky in a wheelie and rolls with the lean. q is the point seen from the lamp (x right, y up, -z ahead). What comes back is the light that
// falls on a surface facing the lamp: strength in that direction over the distance squared.
float beam(vec3 q){
  float f=-q.z,u=abs(q.x),v=-q.y,r2=dot(q,q)+.35,I=0.;
  if(f>.05){ float x=q.x/f,s=v/f; // sideways and down, as slopes
    // low beam: a soft oval some 15 degrees to each side, strongest just under a flat cut-off, so the road looks evenly lit from 3 to 20 m although far away gets less
    float t=sqrt(max(s,0.)*max(s,0.)+.0020),w=mix(.20,.30,smoothstep(.02,.12,s));
    float a=exp(-x*x/(w*w))*(1.+.10*uHigh)+.25*exp(-x*x*200.)+.03*exp(-x*x);
    I=1.48/(t*t*t*(pow(.126/t,1.6)+pow(t/.126,1.6)))*a*mix(.035,1.,smoothstep(-.006,.018,s));
    // high beam: a narrow lobe straight ahead with no cut-off
    I+=uHigh*(4700.*exp(-x*x*38.-(s+.004)*(s+.004)*600.)+800.*exp(-x*x*7.-s*s*22.));
    // cornering light: lean over and the lamp on that side fills in the bend
    float k=clamp(uCorn*sign(q.x),0.,1.); if(k>0.){ vec2 g=vec2(u/f-.85,s-.24)/vec2(.55,.17); I+=k*13.*exp(-dot(g,g))*smoothstep(-.02,.05,s); } }
  // the wings: light that leaves the lamp sideways, cut off by the edge of the fairing in one straight line, with a fainter band above it
  if(v>.02&&f>-.1*u){ float n=u+v,e1=(.81*v+.36*u-f)/n,e2=(1.02*v+.53*u-f)/n,k=clamp(uCorn*sign(q.x),0.,1.);
    I+=(smoothstep(-.012,.022,e1)+.24*smoothstep(-.02,.03,e2)+.16*exp(-e2*e2*2200.))*smoothstep(.45,1.0,u/v)*smoothstep(-.1,.2,f/u)*3.4*(1.+.5*k); }
  return I/r2; }
vec3 headLight(vec3 P,vec3 N,out vec3 L){
  vec3 d=P-uHeadPos; float r=length(d); L=-d/max(r,.01); if(uBeamI<=0.) return vec3(0);
  float e=beam(uHeadM*d); return uHeadCol*uBeamI*(.62*e/(1.+.12*e))*pow(max(dot(N,L),0.),.6); }
// the same lamp in the air: what mist and falling rain catch of it
vec3 headHaze(vec3 P,vec3 N,out vec3 L){
  vec3 d=P-uHeadPos; vec3 q=uHeadM*d; float f=-q.z,r=length(d); L=-d/max(r,.01);
  if(f<.02||uHeadI<=0.) return vec3(0);
  float az=q.x/f,el=q.y/f;
  float cut=smoothstep(.05+.03*sat(az*2.),-.05,el);
  float I=exp(-az*az*1.5)*.55+exp(-pow(abs(az)-.55,2.)*9.)*.45+exp(-az*az*24.)*.9*smoothstep(-.45,-.02,el);
  float bl=texture2D(tNoise,vec2(az*.35,el*.5)).r; I*=.45+1.1*smoothstep(.3,.7,bl);
  I*=mix(.02,1.,cut); I+=uHigh*1.5*exp(-az*az*22.-el*el*70.);
  vec3 c=uHeadCol*uHeadI*I/(1.+r*r*.0022)*pow(max(dot(N,L),0.),.38)*3.;
  return c; }
vec3 lampSum(vec3 P,vec3 N,vec3 V,vec3 alb,float rg,vec3 F0,float sh){
  vec3 c=vec3(0);
  for(int i=0;i<8;i++){vec3 d=uLp[i].xyz-P;float r2=dot(d,d);vec3 L=d*inversesqrt(r2);
    float e=uLp[i].w*lampCut(L.y)/r2; if(i==uKeyIdx) e*=mix(1.,sh,uKeySh); if(e>1e-5) c+=e*brdf(N,V,L,alb,rg,F0);}
  return c*uLampCol; }
// tail-light and headlamp spill from nearby traffic
vec3 carSpill(vec3 P,vec3 N){
  vec3 c=vec3(0);
  for(int i=0;i<6;i++){ vec3 r=P-uCarP[i].xyz; vec2 f=uCarD[i].xy; float al=dot(r.xz,f),la=dot(r.xz,vec2(-f.y,f.x));
    float back=-al-uCarD[i].z, fr=al-uCarD[i].z;
    if(back>-.3&&back<14.) c+=vec3(1.,.035,.02)*(.10+.5*uCarP[i].w)*exp(-back*.34)*exp(-la*la*.45/(1.+back*.25))*smoothstep(-.3,.4,back);
    if(fr>-.2&&fr<34.) c+=vec3(1.,.93,.8)*.55*exp(-la*la/(2.+fr*.7))*smoothstep(-.2,2.5,fr)*exp(-fr*.075);
  } return c*(.4+.6*max(N.y,0.))*min(uCarD[0].w,1.)*(1.-uDay); }
vec3 fogIt(vec3 c,float d){ return mix(uFogCol,c,exp(-d*uFogD)); }
// exponential height fog integrated analytically along the view ray
vec3 fogP(vec3 c,vec3 P,float d){ float k=clamp((P.y-cameraPosition.y)/uFogH,-5.,20.); float e=exp(-clamp(cameraPosition.y/uFogH,-3.,8.)); float f=abs(k)<.01?1.:(1.-exp(-k))/k; float T=exp(-d*uFogD*e*f); float lift=1.+uLampCol.g*.0006*(1.-uDay)*smoothstep(14.,0.,P.y)*smoothstep(10.,160.,d)*step(uFogH,100.); return mix(uFogCol*lift,c,T); }
vec3 ambient(vec3 N){return mix(uAmbG,uAmbS,N.y*.5+.5);}
vec3 rot3(vec3 v,vec2 h){return vec3(v.x*h.y+v.z*h.x,v.y,-v.x*h.x+v.z*h.y);} // world -> road frame, h=(sin,cos) heading
`;
// Analytic reflection of the endless lamp rows, used by glossy surfaces (paint, glass, metal, car bodies)
GL.env = /* glsl */`
uniform sampler2D tSky; uniform vec4 uSkyP; uniform vec3 uMoonD,uMoonC;
vec3 lampGlint(vec3 P,vec3 R,float rg){
  if(R.y<.015) return vec3(0);
  vec3 p=rot3(P,uBikeH),r=rot3(R,uBikeH); vec3 c=vec3(0);
  float t=(uLampH-p.y-uBikeR.y)/r.y; if(t>900.) return c;
  vec2 h=vec2(uBikeR.x+p.x+r.x*t, uBikeR.z-(p.z+r.z*t));
  float k=floor(h.y/uLampSp); float w=uLampI[int(mod(k,20.))];
  float dz=(fract(h.y/uLampSp)-.5)*uLampSp;
  float w2=.10+pow(t*(.012+rg*rg*1.6),2.);
  for(int i=0;i<2;i++){ float dx=h.x-(i==0?uLampX.x:uLampX.y); c+=w*exp(-(dx*dx+dz*dz*.55)/w2)/(w2); }
  return c*uLampCol*.011*exp(-t*.004); }
vec3 skyRef(vec3 R,float rg){
  float y=R.y; float s=.02+rg*.6;
  vec3 up=mix(uSkyHor,uSkyZen,pow(sat(y),.5));
  float cl=texture2D(tNoise,R.xz/(abs(y)+.35)*.12).r; up*=mix(1.,.78+.5*cl,uDay);
  if(uDay<.5){ up+=textureLod(tSky,R.xz/(1.+max(y,-.25))*.43+.5,2.+rg*7.).rgb*uSkyP.x*(1.-.75*uSkyP.y)*exp(-uSkyP.z/max(y,.03)); float mu=max(dot(R,uMoonD),0.); up+=uMoonC*uSkyP.y*(pow(mu,60./(1.+rg*12.))*.45+pow(mu,6.)*.06)*(.5+cl); }
  vec3 dn=mix(uSkyHor*.9,uAmbG*.6,sat(-y*3.))+vec3(.10,.115,.125)*uDay+uLampCol*2.6e-5*(1.-uDay);
  // dark treeline / hills band just above the horizon
  float hill=.10+.16*(texture2D(tNoise,vec2(atan(R.x,-R.z)*.16,.31)).r-.3); up=mix(up,up*vec3(.16,.2,.22),uDay*smoothstep(s,-s,y-hill)*.85);
  return mix(dn,up,smoothstep(-s,s,y)); }
`;
GL.commonV = GL.common.replace(/gl_FragCoord\.xy/g, 'vec2(0.)');
GL.fsq = `varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }`;

// ---- Fullscreen pass helper ----
G.fsGeo = new THREE.BufferGeometry(); G.fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
G.fsCam = new THREE.Camera(); G.fsScene = new THREE.Scene(); G.fsMesh = new THREE.Mesh(G.fsGeo); G.fsMesh.frustumCulled = false; G.fsScene.add(G.fsMesh);
G.pass = (r, mat, target) => { G.fsMesh.material = mat; r.setRenderTarget(target); r.render(G.fsScene, G.fsCam); };
G.fsMat = (frag, uniforms = {}, extra = {}) => new THREE.ShaderMaterial({ vertexShader: GL.fsq, fragmentShader: 'precision highp float;varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, ...extra });

// ---- Procedural texture bakes: tileable noise -> height -> normal / roughness / AO maps ----
G.bakeTextures = (r) => {
  const lib = /* glsl */`
  vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
  float vn(vec2 p,float per,float sd){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
    #define H(o) h22(mod(i+o,per)+sd).x
    return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
  float fb(vec2 u,float per,float sd,int o){float a=.5,s=0.,n=0.;for(int i=0;i<o;i++){s+=a*vn(u*per,per,sd+float(i)*7.);n+=a;a*=.5;per*=2.;}return s/n;}
  vec3 voro(vec2 u,float per,float sd){vec2 p=u*per,i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),h=h22(mod(i+o,per)+sd);float d=length(o+h-f);if(d<a){b=a;a=d;id=h.x;}else if(d<b)b=d;}return vec3(a,b-a,id);}`;
  const mk = (size, body, aniso = 8) => {
    const t = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
    t.texture.anisotropy = Math.min(aniso, r.capabilities.getMaxAnisotropy());
    const m = G.fsMat(lib + body); G.pass(r, m, t); r.setRenderTarget(null); m.dispose(); return t.texture;
  };
  const nrm = (hf, s, k) => `void main(){float e=1./${s}.;float h=${hf}(vUv),a=${hf}(vUv+vec2(e,0)),b=${hf}(vUv+vec2(0,e));vec3 n=normalize(vec3((h-a)*${k},(h-b)*${k},1.));gl_FragColor=vec4(n.xy*.5+.5,`;
  G.U.tNoise.value = mk(512, `void main(){float c=voro(vUv+.03*vec2(fb(vUv,8.,3.,4),fb(vUv,8.,9.,4)),7.,5.).y;gl_FragColor=vec4(fb(vUv,4.,1.,6),fb(vUv,8.,31.,6),vn(vUv*128.,128.,3.),c);}`);
  // the same noise for the page, so that the tyres can find the puddles the eye sees
  try { const n = 256, t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false }), m = G.fsMat('uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,vUv); }', { t: { value: G.U.tNoise.value } }), d = new Uint8Array(n * n * 4); G.pass(r, m, t); r.readRenderTargetPixels(t, 0, 0, n, n, d); r.setRenderTarget(null); G.noiseN = n; G.noiseD = d; m.dispose(); t.dispose(); } catch (e) { G.noiseD = null; }
  // asphalt: bound aggregate stones in bitumen; roughness = z, AO = w
  G.U.tAsph.value = mk(1024, `float hf(vec2 u){vec3 v=voro(u,96.,2.),w=voro(u+.37,170.,8.);float st=smoothstep(.62,.1,v.x)*(.45+.55*v.z);return st*.62+smoothstep(.6,.1,w.x)*.26*w.z+fb(u,24.,4.,4)*.4;}
   ${nrm('hf', 1024, '7.')} mix(.92,.62,smoothstep(.35,.95,h)),smoothstep(.08,.72,h));}`, 16);
  G.U.tRock.value = mk(1024, `float hf(vec2 u){vec2 q=u+.06*vec2(fb(u,5.,3.,4),fb(u,5.,7.,4));float a=1.-abs(fb(q,6.,2.,7)*2.-1.);float c=voro(q,9.,4.).y;return a*a*.7+smoothstep(0.,.25,c)*.22+fb(u,40.,6.,3)*.16;}
   ${nrm('hf', 1024, '16.')} h*.9,smoothstep(.12,.75,h));}`);
  G.U.tLeather.value = mk(512, `float hf(vec2 u){vec3 v=voro(u+.012*vec2(fb(u,16.,1.,3),fb(u,16.,5.,3)),44.,3.);return smoothstep(0.,.32,v.y)*.7+.3*fb(u,30.,8.,4)+.1*v.z;}
   ${nrm('hf', 512, '3.5')} h,smoothstep(.1,.7,h));}`);
};

// ---- Naive surface nets: polygonise an SDF into a smooth mesh with baked AO + per-vertex material ----
G.sdfMesh = (sdf, matf, min, max, st) => {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / st) + 1), [nx, ny, nz] = n;
  const D = new Float32Array(nx * ny * nz); let k = 0;
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) D[k++] = sdf(min[0] + x * st, min[1] + y * st, min[2] + z * st);
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], X = 1, Y = nx, Z = nx * ny;
  const ed = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], co = [0, X, Y, X + Y, Z, X + Z, Y + Z, X + Y + Z];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = x + y * Y + z * Z; let m = 0; for (let c = 0; c < 8; c++) if (D[i + co[c]] < 0) m |= 1 << c; if (m === 0 || m === 255) continue;
    let px = 0, py = 0, pz = 0, c = 0;
    for (const [a, b] of ed) { const da = D[i + co[a]], db = D[i + co[b]]; if ((da < 0) === (db < 0)) continue; const t = da / (da - db); px += lerp(a & 1, b & 1, t); py += lerp(a >> 1 & 1, b >> 1 & 1, t); pz += lerp(a >> 2, b >> 2, t); c++; }
    id[i] = pos.length / 3; pos.push(min[0] + (x + px / c) * st, min[1] + (y + py / c) * st, min[2] + (z + pz / c) * st);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = x + y * Y + z * Z, s = D[i] < 0;
    if (s !== D[i + X] < 0) quad(id[i - Y - Z], id[i - Z], id[i], id[i - Y], s);
    if (s !== D[i + Y] < 0) quad(id[i - X - Z], id[i - X], id[i], id[i - Z], s);
    if (s !== D[i + Z] < 0) quad(id[i - X - Y], id[i - Y], id[i], id[i - X], s);
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 3), prm = new Float32Array(N * 4), ao = new Float32Array(N), uv = new Float32Array(N * 2), e = st * .6;
  for (let i = 0; i < N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let a = sdf(x + e, y, z) - sdf(x - e, y, z), b = sdf(x, y + e, z) - sdf(x, y - e, z), c = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    nor.set([a, b, c], i * 3); let o = 1; for (const h of [.006, .014, .03]) o -= clamp((h - sdf(x + a * h, y + b * h, z + c * h)) / h) * .32; ao[i] = clamp(o, .12, 1);
    const m = matf(x, y, z); col.set(m.c, i * 3); prm.set([m.r, m.m || 0, m.k || 0, m.t || 0], i * 4); uv.set([x * 8 + y * 3, z * 8 + y * 5], i * 2);
  }
  const g = new THREE.BufferGeometry(); const A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(a, s));
  A('position', new Float32Array(pos), 3); A('normal', nor, 3); A('uv', uv, 2); A('aC', col, 3); A('aP', prm, 4); A('aAO', ao, 1); g.setIndex(idx); return g;
};
G.sd = {
  sph: (x, y, z, r) => Math.hypot(x, y, z) - r,
  ell: (x, y, z, a, b, c) => { const k = Math.hypot(x / a, y / b, z / c), q = Math.hypot(x / a / a, y / b / b, z / c / c); return q < 1e-6 ? -Math.min(a, b, c) : k * (k - 1) / q; },
  cap: (x, y, z, a, b, r1, r2) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]; const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - lerp(r1, r2, h); },
  smin: (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); },
};
