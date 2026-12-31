// Shared ground: maths, the uniforms every material sees, the GLSL library, full-screen passes, texture bakes.
import * as THREE from './vendor/three.module.min.js';
export { THREE };

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const mod = (a, n) => ((a % n) + n) % n;
export const wrapA = a => mod(a + Math.PI, 2 * Math.PI) - Math.PI;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const DEG = Math.PI / 180;
export const rng = seed => { let s = seed >>> 0 || 1; const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.in = (a, b) => a + (b - a) * f(); f.pick = a => a[f() * a.length | 0]; return f; };
export const hash2 = (a, b) => (Math.imul(a | 0, 0x9E3779B1) ^ Math.imul((b | 0) + 0x7F4A7C15, 0x85EBCA6B)) >>> 0;

// World scale. Things are drawn relative to an origin that jumps along in steps of ORG; every texture repeats in a whole fraction of it, so nothing shifts when it does.
export const ORG = 1024;
export const FARD = 1500;                       // how far there is anything at all; beyond it only sky
export const FADE = [1020, 1380];               // where the last things melt into the sky behind them
// the frame a car sits in on a road that climbs (gf, forwards) and leans (gl, to the left): c.l left, c.u up, c.f forwards, c.pt(x, y, z) a point of the car out in the world
export const seat = c => { const S = Math.sin(c.h), C = Math.cos(c.h), f = c.gf || 0, l = c.gl || 0, a = 1 / Math.hypot(1, f); const F = c.f = [S * a, f * a, C * a]; let u = [F[1] * -S - F[2] * l, F[2] * C + F[0] * S, F[0] * l - F[1] * C]; const b = 1 / Math.hypot(...u); u = c.u = u.map(v => v * b); const L = c.l = [u[1] * F[2] - u[2] * F[1], u[2] * F[0] - u[0] * F[2], u[0] * F[1] - u[1] * F[0]]; c.pt = (x, y, z) => [c.x + L[0] * x + u[0] * y + F[0] * z, c.y + L[1] * x + u[1] * y + F[1] * z, c.z + L[2] * x + u[2] * y + F[2] * z]; return c; };
export const LINE_N = 4096, LINE_DS = 2, LAMP_DS = 32;

const u = v => ({ value: v });
export const U = {
  uTime: u(0), uCam: u(V3()), uVP: u(new THREE.Matrix4()), uPass: u(0), uBend: u(new THREE.Vector2()), uCamS: u(0), uDirS: u(1), uOrgS: u(0),
  uKeyD: u(V3(0, 1, 0)), uKeyC: u(new THREE.Color()), uSkyK: u(1), uNight: u(0), uExp: u(1), uWet: u(0), uRain: u(0), uStreak: u(1),
  uFog: u(new THREE.Vector4(.0004, .001, 12, .5)), uFogC: u(new THREE.Color(1, 1, 1)), uFogDir: u(1), uAur: u(0),
  tSky: u(null), tEnv: u(null), tIrr: u(null), tNoise: u(null), tNoi3: u(null), tAsph: u(null), tConc: u(null), tTree: u(null), tText: u(null), tAur: u(null),
  tLine: u(null), uLineN: u(LINE_N), uLampK: u(1),
  tSh0: u(null), tSh1: u(null), tSh2: u(null), tSz0: u(null), tSz1: u(null), tSz2: u(null), uShM0: u(new THREE.Matrix4()), uShM1: u(new THREE.Matrix4()), uShM2: u(new THREE.Matrix4()), uShE: u(V3(12, 90, 700)), uShZ: u(V3(200, 900, 2400)), uShTap: u(10),
  tMir: u(null), uMirK: u(0), uRes: u(new THREE.Vector2(1, 1)),
  tProbe: u(null), uPrb: u(new THREE.Vector4(0, 0, 0, 0)),
  tFlu: u(null), uFluP: u(new THREE.Vector4(0, 0, 1 / 64, 0)), tCau: u(null),
  uHP: u(Array.from({ length: 4 }, () => new THREE.Vector4(0, -999, 0, 0))), uHD: u(Array.from({ length: 4 }, () => V3(0, 0, 1))), uHX: u(Array.from({ length: 4 }, () => V3(1, 0, 0))), uHi: u(0), uHK: u(V3(1, .90, .74)),
  uTail: u(Array.from({ length: 4 }, () => new THREE.Vector4(0, -999, 0, 0))),
};

export const GL = {};
GL.head = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265
uniform float uTime,uCamS,uDirS,uOrgS,uSkyK,uNight,uExp,uWet,uRain,uStreak,uLampK,uMirK,uAur,uShTap,uFogDir; uniform int uPass;
uniform vec2 uBend,uRes; uniform vec3 uCam,uKeyD,uKeyC,uFogC,uShE,uShZ,uHK; uniform vec4 uFog,uPrb,uFluP;
uniform sampler2D tSky,tEnv,tIrr,tNoise,tLine,tAur;
float sat(float x){ return clamp(x,0.,1.); }
vec3 sat3(vec3 x){ return clamp(x,0.,1.); }
float sq(float x){ return x*x; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
// a 4 by 4 pattern of offsets that a 4 by 4 blur removes without a trace; it never changes, so nothing it touches can flicker
float bay4(vec2 p){ ivec2 q=ivec2(p)&3; int i=q.x^q.y; return (float(((i&1)<<3)|((q.y&1)<<2)|((i&2))|((q.y&2)>>1))+.5)/16.; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// broken number? asked of the bits themselves, because graphics compilers may skip isnan()
bool broken(vec3 c){ return any(equal(floatBitsToUint(c)&0x7f800000u,uvec3(0x7f800000u))); }
bool broken(vec4 c){ return any(equal(floatBitsToUint(c)&0x7f800000u,uvec4(0x7f800000u))); }
// --- the warp: the flat world is rolled onto a cylinder (uBend.x) and twisted like a ribbon (uBend.y) around the camera ---
float sinc1(float x){ return abs(x)<1e-3?1.-x*x/6.:sin(x)/x; }
vec3 bend(vec3 P){ vec3 d=P-vec3(uCam.x,0.,uCam.z); float f=uBend.y*d.z,c=cos(f),s=sin(f); d.xy=vec2(d.x*c-d.y*s,d.x*s+d.y*c); float a=uBend.x*d.z,h=.5*a; float y=d.z*sinc1(h)*sin(h)+d.y*cos(a),z=d.z*sinc1(a)-d.y*sin(a); return vec3(uCam.x+d.x,y,uCam.z+z); }
vec3 unbend(vec3 B){ vec3 d=B-vec3(uCam.x,0.,uCam.z); float k=uBend.x,A=1.-k*d.y,Bz=k*d.z,r=sqrt(A*A+Bz*Bz),t=Bz/A,z=abs(t)<1e-3?d.z/A:atan(Bz,A)/k,y=(2.*d.y-k*d.y*d.y-k*d.z*d.z)/(1.+r); float f=-uBend.y*z,c=cos(f),s=sin(f); return vec3(uCam.x+d.x*c-y*s,d.x*s+y*c,uCam.z+z); }
// a direction seen out there, turned back into the frame of the ground beneath it
vec3 unbendDir(vec3 v,float dz){ float a=uBend.x*dz,c=cos(a),s=sin(a); v.yz=vec2(v.y*c+v.z*-s,v.y*s+v.z*c); float f=-uBend.y*dz; c=cos(f); s=sin(f); v.xy=vec2(v.x*c-v.y*s,v.x*s+v.y*c); return v; }
// --- what lies along the track: row 0 centre and half width every 2 m, row 1 lamp, row 2 its colour, row 3 the light a place gives by itself, every 32 m ---
ivec2 lineAt(float s,float ds,int row){ return ivec2(int(mod(floor(s/ds),${LINE_N}.)),row); }
vec4 lineC(float s){ float f=s/${LINE_DS}.; vec4 a=texelFetch(tLine,lineAt(s,${LINE_DS}.,0),0),b=texelFetch(tLine,lineAt(s+${LINE_DS}.,${LINE_DS}.,0),0); return mix(a,b,fract(f)); }
// how high the road is under a place, leaning bends and all
float roadH(vec3 P,float s){ vec4 a=lineC(s); vec4 q=mix(texelFetch(tLine,lineAt(s,${LINE_DS}.,4),0),texelFetch(tLine,lineAt(s+${LINE_DS}.,${LINE_DS}.,4),0),fract(s/${LINE_DS}.)); return a.y+q.z*clamp(dot(P.xz-a.xz,q.xy),-q.w,q.w); }
vec4 fillAt(float s){ float f=s/${LAMP_DS}.-.5; vec4 a=texelFetch(tLine,lineAt(s-${LAMP_DS / 2}.,${LAMP_DS}.,3),0),b=texelFetch(tLine,lineAt(s+${LAMP_DS / 2}.,${LAMP_DS}.,3),0); return mix(a,b,fract(f)); }
vec2 eqUv(vec3 d){ return vec2(atan(d.x,d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); }
vec3 eqDir(vec2 u){ float a=(u.x-.5)*2.*PI,t=u.y*PI; return vec3(sin(a)*sin(t),cos(t),cos(a)*sin(t)); }
vec3 envL(vec3 d,float rough){ return textureLod(tEnv,eqUv(d),rough*6.5).rgb; }
vec3 skyFar(vec3 d){ vec4 p=textureLod(tSky,eqUv(d),0.); return p.rgb+(uAur>0.&&d.y>0.?textureLod(tAur,vec2(eqUv(d).x,eqUv(d).y*2.),0.).rgb*p.a:vec3(0)); }
vec3 irr(vec3 n){ return textureLod(tIrr,eqUv(n),0.).rgb; }
`;

// vertex side
GL.vert = GL.head + /* glsl */`
in vec3 position; uniform mat4 modelMatrix,uVP; out vec3 vP; out float vS,vD,vH;
// P: a point of the flat world; H: height of the road there. Pass 0 camera, 1 mirror, 2 probe (the sky half, seen from the car), 3 shadow
vec4 place(vec3 P,float H,float s){ vP=P; vS=s; vH=P.y-H; vD=1.; if(uPass==1) P.y=2.*H-P.y; if(uPass==3) return uVP*vec4(P,1.);
  vec3 B=bend(P); if(uPass==2){ vec3 v=P-uPrb.xyz; float l=length(v); v/=max(l,1e-4); vD=v.y; return vec4(v.xz/(1.+max(v.y,-.6)),l/${FARD}.*2.-1.,1.); }
  return uVP*vec4(B,1.); }
`;

// --- light on surfaces ---
GL.light = /* glsl */`
precision highp sampler2DShadow; uniform sampler2DShadow tSh0,tSh1,tSh2; uniform sampler2D tSz0,tSz1,tSz2,tMir,tProbe,tFlu,tCau; uniform mat4 uShM0,uShM1,uShM2; uniform vec4 uHP[4],uTail[4]; uniform vec3 uHD[4],uHX[4]; uniform float uHi; uniform sampler3D tNoi3;
in vec3 vP; in float vS,vD,vH;
// soft shadow: the further away the thing that casts it, the wider its edge, as with the real sun
float shPcss(sampler2DShadow t,sampler2D zt,vec3 c,float ext,float zr,float soft,float bias,float sl){ bias*=sl; float b=0.,m=0.,w=min(2.4*soft/ext,.024),px=1./float(textureSize(zt,0).x); for(int i=0;i<8;i++){ float r=sqrt((float(i)+.35)/8.),q=float(i)*2.39996+.7; float z=textureLod(zt,c.xy+vec2(cos(q),sin(q))*r*w,0.).x; if(z<c.z-bias){ b+=z; m+=1.; } }
  if(m<.5) return 1.; float p=clamp((c.z-b/m)*zr*.013*soft/ext*smoothstep(0.,.45,m/8.),1.1*px,w*.8),s=0.; for(float i=0.;i<uShTap;i++){ float r=sqrt((i+.5)/uShTap),q=i*2.39996; s+=textureLod(t,vec3(c.xy+vec2(cos(q),sin(q))*r*p,c.z-bias-p*ext/zr*.8*sl),0.); } return s/uShTap; }
float shadow(vec3 P,vec3 N){ if(uKeyC.r+uKeyC.b<1e-5) return 0.; float d=bay4(gl_FragCoord.xy)*.08,g=1.-abs(dot(N,uKeyD)); g=1.+5.*g*g; if(uPass==0){ vec3 c=(uShM0*vec4(P+N*.02,1.)).xyz*.5+.5; vec2 e=abs(c.xy-.5); float s=1.; if(max(e.x,e.y)<.45-d*.5&&c.z<1.) s=shPcss(tSh0,tSz0,c,uShE.x,uShZ.x,1.,.012/uShZ.x*2.,g);
    c=(uShM1*vec4(P+N*(.10+.22*(1.-abs(dot(N,uKeyD)))),1.)).xyz*.5+.5; e=abs(c.xy-.5); if(max(e.x,e.y)<.47-d&&c.z<1.) return min(s,shPcss(tSh1,tSz1,c,uShE.y,uShZ.y,1.5,.09/uShZ.y*2.,g)); c=(uShM2*vec4(P+N*(.8+1.2*(1.-abs(dot(N,uKeyD)))),1.)).xyz*.5+.5; e=abs(c.xy-.5); if(max(e.x,e.y)<.49&&c.z<1.) return min(s,shPcss(tSh2,tSz2,c,uShE.z,uShZ.z,3.,.7/uShZ.z*2.,g)); return s; }
  vec3 c=(uShM2*vec4(P+N*1.2,1.)).xyz*.5+.5; vec2 e=abs(c.xy-.5); return max(e.x,e.y)<.49&&c.z<1.?step(c.z-1./uShZ.z*2.,textureLod(tSz2,c.xy,0.).x):1.; }
vec3 fres(float c,vec3 F0){ return F0+(1.-F0)*pow(1.-c,5.); }
// what a surface is made of
struct Mat { vec3 alb; float rough; vec3 F0; float ao; float sss; vec3 sssC; float coat; float metal; };
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 alb,float rg,vec3 F0){ float nl=dot(N,L); if(nl<=0.) return vec3(0); vec3 H=normalize(V+L); float nh=max(dot(N,H),0.),nv=max(dot(N,V),.04),vh=max(dot(V,H),0.); float a=max(rg*rg,.0016),a2=a*a,d=nh*nh*(a2-1.)+1.,D=a2/(PI*d*d),k=a*.5; float Vis=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); vec3 F=fres(vh,F0); return (alb/PI*(1.-F)+min(D*Vis,60.)*F)*nl; }
// light that goes in, wanders about and comes out elsewhere: wrapped front light, and light shining through from behind
vec3 through(vec3 N,vec3 V,vec3 L,vec3 c,float k){ float w=sat((dot(N,L)+k)/(1.+k)),b=pow(sat(dot(V,-normalize(L+N*.35))),4.)*1.4; return c*(w*w*.35+b)*k/PI; }
vec3 lit(vec3 N,vec3 V,vec3 L,Mat m){ vec3 c=brdf(N,V,L,m.alb,m.rough,m.F0); if(m.sss>0.) c+=through(N,V,L,m.sssC,m.sss); if(m.coat>0.){ vec3 f=fres(max(dot(V,normalize(V+L)),0.),vec3(.04))*m.coat; c=c*(1.-f)+brdf(N,V,L,vec3(0),.09,vec3(.04))*m.coat; } return c; }
// lamps beside the track: only the few whose turn it is are looked at, so there can be any number of them
vec3 lampsAt(vec3 P,vec3 N,vec3 V,Mat m,float s){ vec3 c=vec3(0); if(uLampK<=0.) return c; float i0=floor(s/${LAMP_DS}.-.5); int n=uPass==0?4:2; for(int i=0;i<n;i++){ float k=i0+float(i)-float(n/2-1); int x=int(mod(k,${LINE_N}.)); vec4 p=texelFetch(tLine,ivec2(x,1),0),q=texelFetch(tLine,ivec2(x,2),0); if(p.w<=0.) continue; vec3 d=p.xyz-P; float r2=dot(d,d); if(r2>p.w*p.w) continue; float r=sqrt(r2); vec3 L=d/r; float w=sq(sat(1.-sq(r2/(p.w*p.w)))); if(q.w>.5) w*=smoothstep(.12,.62,L.y); vec3 e=q.rgb*w/(r2+3.); m.rough=max(m.rough,.05); c+=e*(lit(N,V,L,m)+m.alb*.015); } return c*uLampK; }
// headlights: two beams from every car near enough to matter, bright low down, cut off above
vec3 beams(vec3 P,vec3 N,vec3 V,Mat m){ vec3 c=vec3(0); for(int i=0;i<4;i++){ if(uHP[i].w<=0.) continue; vec3 d=P-uHP[i].xyz; float r2=dot(d,d); if(r2>48400.) continue; float z=dot(d,uHD[i]); if(z<.4) continue; vec3 X=uHX[i]; float hi=i==0?uHi:0.,x=dot(d,X)/z,y=dot(d,cross(uHD[i],X))/z-.007-hi*.075; float e=exp(-sq((abs(x)-.10)/.17)*1.1)*.8+exp(-sq(x/.62))*.55+hi*1.3*exp(-sq(x/.13)-sq((y+.05)/.06)); e*=smoothstep(.055,-.02,y)*exp(-sq(max(-y,0.)/.30)*1.1)+.012*exp(-sq(x/.5)-sq(y/.35)); vec3 L=normalize(-d+cross(uHD[i],X)*(.9+.03*z));  c+=uHK*(19000.*uHP[i].w/(1.+9.*max(dot(N,L),0.)))*e*sq(1.-r2/48400.)/(r2+750.)*smoothstep(1.,9.,z)*(lit(N,V,L,m)+m.alb*.012); }
  for(int i=0;i<4;i++){ if(uTail[i].w<=0.) continue; vec3 d=uTail[i].xyz-P; float r2=dot(d,d); if(r2>400.) continue; vec3 L=d*inversesqrt(r2); c+=vec3(1.,.035,.02)*uTail[i].w*sq(1.-r2/400.)/(r2+.6)*(lit(N,V,L,m)); } return c; }
// the half of the world above the car, painted afresh every frame: what the paint reflects
vec3 probeL(vec3 R,float rough){ vec3 q=vec3(R.x,max(R.y,.0),R.z); q=normalize(q+vec3(0,1e-4,0)); vec2 u=q.xz/(1.+q.y)*.5+.5; vec4 c=textureLod(tProbe,u,rough*6.); return c.rgb; }
// all of it together. sh: sunlight that gets here
vec3 shade(vec3 P,vec3 N,vec3 V,Mat m,float s,float sh){ vec3 c=uKeyC*sh*lit(N,V,uKeyD,m); vec4 f=fillAt(s); float sky=f.w*uSkyK; vec3 F=fres(max(dot(N,V),0.),m.F0)*(1.-m.rough*.55),kd=m.alb*(1.-m.metal);
  vec3 amb=irr(N)*sky*m.ao+f.rgb*(.62+.38*N.y)*mix(m.ao,1.,.25); amb+=uKeyC*.030*sky*max(.35-N.y*.65,0.)*m.ao; c+=kd*amb/PI*PI; if(m.sss>0.) c+=m.sssC*m.sss*irr(-N)*sky*m.ao*.35;
  c+=lampsAt(P,N,V,m,s)*mix(m.ao,1.,.5); c+=beams(P,N,V,m); return c; }
vec3 specAmb(vec3 R,float rough,float s,float ao){ vec4 f=fillAt(s); return (envL(R,rough)*f.w*uSkyK*smoothstep(-.35,.12,R.y)+f.rgb*(.55+.45*R.y)*.8)*ao; }
// --- air ---
float airTau(float y0,float y1,float d){ float a=clamp(y0/uFog.z,-3.,30.),b=clamp(y1/uFog.z,-3.,30.),k=b-a; return d*(uFog.x+uFog.y*(abs(k)<.01?exp(-a):(exp(-a)-exp(-b))/k)); }
float hgP(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
vec3 fogLit(vec3 rd,float s){ vec4 f=fillAt(s); vec3 e=envL(normalize(vec3(rd.x,abs(rd.y)*.5+.12,rd.z)),.72); e=mix(irr(vec3(0,1,0)),e,uFogDir); return (e*f.w*uSkyK*.9+f.rgb*.9)*uFogC; }
// for the mirror and the probe, which skip the volumetric pass, and the melting into the sky at the far end
vec3 finish(vec3 c,vec3 P){ vec3 B=bend(P)-uCam; float d=length(B); vec3 rd=B/max(d,1e-3); float hz=length(P.xz-uCam.xz); c=mix(c,skyFar(rd),smoothstep(${FADE[0]}.,${FADE[1]}.,hz)); if(uPass==1||uPass==2){ float T=exp(-airTau(uCam.y,P.y,min(d,${FARD}.))); c=c*T+(fogLit(rd,vS)+uKeyC*.035*uFogC)*(1.-T); } return c; }
vec3 viewDir(vec3 P){ vec3 B=uCam-bend(P); return normalize(unbendDir(B,P.z-uCam.z)); }
// normal from a height-and-normal texture laid flat: t, b the two directions of the surface
vec3 bump(vec3 N,vec3 T,vec3 Bt,vec2 n,float k){ return normalize(N+(T*n.x+Bt*n.y)*k); }
vec3 caust(vec2 p,float lod){ vec3 c=textureLod(tCau,p,lod).rgb; return c; }
`;
GL.fmain = body => body + `\nvoid main(){ if(uPass==2&&vD<-.12) discard; if(uPass==1&&vH<-.02) discard; main_(); if(uPass==3) return; if(broken(o)) o=vec4(0,0,0,o.a); o.rgb=min(o.rgb,vec3(400.)); }`;

// ---- full-screen passes ----
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
export const fsCam = new THREE.Camera(); const fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(tri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export const pass = (r, m, target, layer = 0) => { fsMesh.material = m; r.setRenderTarget(target, layer); r.render(fsScene, fsCam); };
// slices of a heavy bake, so that no single draw keeps the graphics card busy for long
export const passTiled = (r, m, target, k = 4) => { fsMesh.material = m; const w = target.width / k, h = target.height / k, tx = target.texture, mips = tx.generateMipmaps; target.scissorTest = true; for (let i = 0; i < k * k; i++) { target.scissor.set((i % k) * w, (i / k | 0) * h, w, h); tx.generateMipmaps = mips && i === k * k - 1; r.setRenderTarget(target); r.render(fsScene, fsCam); r.getContext().flush(); } target.scissorTest = false; tx.generateMipmaps = mips; r.setRenderTarget(null); };
const MATS = [], keep = m => (MATS.push(m), m);
// compile everything side by side before the first picture
export async function warm(r, say) {
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); for (const m of MATS) { const q = new THREE.Mesh(g, m); q.frustumCulled = false; sc.add(q); }
  const par = r.extensions.get('KHR_parallel_shader_compile'); r.compile(sc, cam); const ps = MATS.map(m => r.properties.get(m).currentProgram).filter(Boolean); if (par) for (let i = 0; i < 1500; i++) { const n = ps.filter(p => !p.isReady()).length; say?.(1 - n / ps.length); if (!n) break; await new Promise(y => setTimeout(y, 40)); } MATS.length = 0; return ps.length;
}
const FSV = `in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }`;
export const fsMat = (frag, uniforms = {}, x = {}) => keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FSV, fragmentShader: GL.head + 'in vec2 vUv;\n' + (x.mrt ? '' : 'layout(location=0) out vec4 o;\n') + frag, uniforms: { ...U, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...(x.m || {}) }));
// a material of the world: vs must define main() and call place(); fs defines main_() and writes o
export const mat = (vs, fs, uniforms = {}, x = {}) => keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GL.vert + vs, fragmentShader: GL.head + 'layout(location=0) out vec4 o;\n' + GL.light + GL.fmain(fs), uniforms: { ...U, ...uniforms }, side: THREE.DoubleSide, ...x }));
export const plain = (vs, fs, uniforms = {}, x = {}) => keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...U, ...uniforms }, ...x }));

export const HF = THREE.HalfFloatType;
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
export const REP = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
export const MIP = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };

// ---- procedural noise and the maps made from it ----
GL.tile = /* glsl */`
float vn(vec2 p,float per,float sd){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  #define Hh(o) h22(mod(i+o,per)+sd).x
  return mix(mix(Hh(vec2(0,0)),Hh(vec2(1,0)),f.x),mix(Hh(vec2(0,1)),Hh(vec2(1,1)),f.x),f.y); }
float fb(vec2 u,float per,float sd,int n){ float a=.5,s=0.,k=0.; for(int i=0;i<n;i++){ s+=a*vn(u*per,per,sd+float(i)*7.); k+=a; a*=.5; per*=2.; } return s/k; }
vec3 voro(vec2 u,float per,float sd){ vec2 p=u*per,i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=vec2(x,y),h=h22(mod(i+q,per)+sd); float d=length(q+h-f); if(d<a){ b=a; a=d; id=h22(mod(i+q,per)+sd+3.).x; } else if(d<b) b=d; } return vec3(a,b-a,id); }`;
export function bakeTextures(r) {
  const an = Math.min(8, r.capabilities.getMaxAnisotropy());
  const mk = (n, body, type = THREE.UnsignedByteType) => { const t = rt(n, n, { type, ...REP, ...MIP }); t.texture.anisotropy = an; const m = fsMat(GL.tile + body); passTiled(r, m, t, 2); m.dispose(); return t.texture; };
  // r soft fbm, g finer fbm, b grain, a billows
  U.tNoise.value = mk(512, `void main(){ float w=voro(vUv+.03*vec2(fb(vUv,8.,3.,4),fb(vUv,8.,9.,4)),9.,5.).x; o=vec4(fb(vUv,4.,1.,6),fb(vUv,8.,31.,6),vn(vUv*128.,128.,3.),1.-w); }`);
  // tarmac, 4 m: stones pressed into bitumen. normal xy, height, how worn
  U.tAsph.value = mk(1024, `float hf(vec2 u){ vec3 v=voro(u,190.,4.),w=voro(u+.37,300.,9.); return smoothstep(.62,.08,v.x)*(.35+.65*v.z)*.62+smoothstep(.6,.1,w.x)*w.z*.26+fb(u,24.,6.,4)*.20; }
  void main(){ float e=1./1024.,h=hf(vUv),a=hf(vUv+vec2(e,0)),b=hf(vUv+vec2(0,e)); vec3 n=normalize(vec3((h-a)*2.,(h-b)*2.,1.)); o=vec4(n.xy*.5+.5,h,fb(vUv,6.,20.,5)); }`);
  // concrete, 8 m: cast against boards, with air holes and run marks. normal xy, height, stain
  U.tConc.value = mk(1024, `float hf(vec2 u){ float b=u.y*32.,i=floor(b),f=fract(b),g=vn(vec2(u.x*16.,i*4.),64.,2.)*.10+h22(vec2(i,7.)).x*.12; float seam=smoothstep(0.,.05,f)*smoothstep(1.,.95,f); vec3 v=voro(u,42.,3.); float hole=smoothstep(.10,.03,v.x)*step(.72,v.z); return g+seam*.16+fb(u,20.,4.,5)*.38+vn(vec2(u.x*32.,u.y*512.),512.,8.)*.05-hole*.42; }
  void main(){ float e=1./1024.,h=hf(vUv),a=hf(vUv+vec2(e,0)),b=hf(vUv+vec2(0,e)); vec3 n=normalize(vec3((h-a)*3.2,(h-b)*3.2,1.)); float st=fb(vUv*vec2(1.,1.),5.,40.,6),run=fb(vec2(vUv.x,vUv.y*.25),32.,11.,4); o=vec4(n.xy*.5+.5,h,st*.6+run*.4); }`);
  // noise with depth for the fog: 64 m of world, repeating
  const n = 48, d = new Uint8Array(n * n * n), R = rng(5), g = {}; for (const p of [4, 8, 16]) { g[p] = new Float32Array(p * p * p).map(() => R()); }
  const vn = (x, y, z, p) => { const G = g[p], i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t), fx = s(x - i), fy = s(y - j), fz = s(z - k), at = (a, b, c) => G[(a % p) + p * ((b % p) + p * (c % p))]; return lerp(lerp(lerp(at(i, j, k), at(i + 1, j, k), fx), lerp(at(i, j + 1, k), at(i + 1, j + 1, k), fx), fy), lerp(lerp(at(i, j, k + 1), at(i + 1, j, k + 1), fx), lerp(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), fx), fy), fz); };
  for (let z = 0, q = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d[q++] = 255 * clamp((vn(x / n * 4, y / n * 4, z / n * 4, 4) * .55 + vn(x / n * 8, y / n * 8, z / n * 8, 8) * .3 + vn(x / n * 16, y / n * 16, z / n * 16, 16) * .15 - .2) * 1.7);
  const t3 = new THREE.Data3DTexture(d, n, n, n); t3.format = THREE.RedFormat; t3.minFilter = t3.magFilter = THREE.LinearFilter; t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping; t3.unpackAlignment = 1; t3.needsUpdate = true; U.tNoi3.value = t3;
}
