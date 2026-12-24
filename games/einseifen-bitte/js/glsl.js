// The look of the station, in shader code: lamps, soft shadows, reflections, and everything that can sit on a surface.
import { THREE, noiseTex, domeTex } from './util.js';
export const CY = 3.72, LX = 3.95, LS = 5, WX = 9.3, PE = 6.27;   // ceiling height, lamp rows, lamp spacing, outer walls, outer platform edge
const v2 = () => ({ value: new THREE.Vector2() }), v3 = (a = 0, b = 0, c = 0) => ({ value: new THREE.Vector3(a, b, c) }), v4 = () => ({ value: new THREE.Vector4() }), f = (x = 0) => ({ value: x }), t = () => ({ value: null });
export const U = {
  uTime: f(), tNoise: t(), tBead: t(), tFoam: t(), tShadow: t(), uShM: { value: new THREE.Matrix4() }, uShK: f(1), uTaps: f(8), uTrains: v4(), uLamp: f(1), uIn: f(1), tCaus: t(), uPud: v3(), tRef: t(), uRefM: { value: new THREE.Matrix4() }, uRef: f(0), uRain: f(0),
  tP: t(), tG: t(), tPF: t(), tGF: t(), tW: t(), tC: t(), tAO: t(), tPart: t(), uAt: v2(), uWt: v2(), uDoor: { value: new Float32Array(13) }, uHi: f(0), uFlash: v2(), tDecal: t(), tLed: t(), uHead: f(1), uEnv: f(1), uCar: f(0), tShadowC: t(), uLow: f(0), uGang: f(0),
};
export function textures() { U.tNoise.value = noiseTex(); U.tBead.value = domeTex(512, 1500, 2.2, 13, 3, .8); U.tFoam.value = domeTex(256, 2600, 2.4, 15, 11, 1); }

// The footbridges across the track: leaves 13 to 16, hinged at the platform edge. uGang is how far they are folded up.
export const GANGV = /* glsl */`
uniform float uGang; void gang(inout vec3 p,inout vec3 n,float leaf){ float s=mod(leaf-13.,2.)<.5?1.:-1., c=cos(uGang), q=sin(uGang), dx=p.x-s*1.6; p=vec3(s*1.6+dx*c+s*p.y*q,-s*dx*q+p.y*c,p.z); n=vec3(n.x*c+s*n.y*q,-s*n.x*q+n.y*c,n.z); }`;

export const VERT = /* glsl */`
in vec2 aUv,aAt; in vec3 aInfo,aCol; uniform float uDoor[13];
#ifdef TRAIN
in vec2 aOpen;
#endif
${GANGV}
out vec3 vP,vN,vC; out vec2 vUv; out vec2 vAt; flat out vec3 vI; flat out vec3 vO;
void main(){ vO=vec3(0.);
  vec3 p=position,nn=normal; 
  #ifdef STATION
  if(aInfo.y>12.5) gang(p,nn,aInfo.y);
  #endif
  #ifdef SIM
  p.z+=uDoor[int(aInfo.y+.5)];
  #endif
  #ifdef TRAIN
  if(aInfo.y>.5){ float i=aInfo.y-1.; p.z+=(mod(floor(i+.5),2.)<.5?-1.:1.)*.612*(i<5.5?aOpen.x:aOpen.y); }
  vO=vec3(instanceMatrix[3].x,0.,instanceMatrix[3].z);
  #endif
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=M*instanceMatrix;
  #endif
  vec4 w=M*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(M)*nn); vUv=aUv; vAt=aAt; vI=aInfo; vC=aCol;
  #ifdef USE_INSTANCING_COLOR
  vC*=instanceColor;
  #endif
  gl_Position=projectionMatrix*viewMatrix*w;
  #ifdef VM
  gl_Position.z=gl_Position.z*.06-gl_Position.w*.94;
  #endif
}`;

// Light from the two rows of dome lamps (outside) and the two light strips (inside)
export const LIGHT = /* glsl */`
const float CY=${CY.toFixed(2)},LX=${LX.toFixed(2)},LS=${LS.toFixed(1)},WX=${WX.toFixed(2)},PE=${PE.toFixed(2)};
#define SAT(x) clamp(x,0.,1.)
uniform float uLamp,uIn; const vec3 LAMP=vec3(1.,.90,.73), STRIP=vec3(1.,.95,.84);
float insideCar(vec3 p){ return step(abs(p.x),1.262)*step(-7.9,p.z)*step(p.z,6.4)*step(-.06,p.y)*step(p.y,2.24); }
float lampRows(vec3 p,vec3 n,float wrap){
  float e=0.; float k=floor(p.z/LS);
  for(int i=-1;i<=1;i++){ float z=(k+float(i)+.5)*LS; if(abs(z)>23.) continue; for(int s=-1;s<=1;s+=2){ vec3 L=vec3(float(s)*LX,CY-.22,z)-p; float d2=dot(L,L)+.05, d=sqrt(d2); e+=max((dot(n,L)/d+wrap)/(1.+wrap),0.)*(.35+.65*max(L.y/d,0.))/d2; } }
  return e*8.5;
}
float strips(vec3 p,vec3 n,float wrap){ float e=0.; for(int s=-1;s<=1;s+=2){ vec2 L=vec2(float(s)*1.02,2.06)-p.xy; float d=length(L)+.04; float f=(dot(n.xy,L)/d+wrap)/(1.+wrap); e+=(max(f,0.)+.42*abs(n.z))/(d+.15); } return e*.40; }`;

export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
${LIGHT}
uniform float uTime,uShK,uTaps,uRef,uHi,uHead,uEnv,uCar,uLow; uniform sampler2D tNoise,tBead,tFoam,tShadow,tCaus,tRef; uniform sampler2DShadow tShadowC; uniform mat4 uShM,uRefM; uniform vec4 uTrains; uniform vec3 uPud; uniform float uRain;
float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// Texture steps are worked out once per pixel (gL: metres per pixel, log2), so that lookups can sit inside branches and be skipped.
float gL=0.; void lodOf(vec2 m){ vec2 a=dFdx(m),b=dFdy(m); gL=.5*log2(max(dot(a,a),dot(b,b))+1e-12)-.4; }
#define NO(q,k) textureLod(tNoise,q,gL+log2(k)+8.)
#define BE(q,k) textureLod(tBead,q,gL+log2(k)+9.)
#define FO(q,k) textureLod(tFoam,q,gL+log2(k)+8.)

// --- soft shadow: four looks for whatever is in the way, and only where the answer is unclear a wider filter
float shadow(vec3 p,vec3 n){
  if(uShK<=0.) return 1.; vec3 c=(uShM*vec4(p+n*.025,1.)).xyz; if(any(lessThan(c.xy,vec2(.01)))||any(greaterThan(c.xy,vec2(.99)))||c.z>.999) return 1.;
  float a=ign(gl_FragCoord.xy)*6.2831, bd=0., bn=0.; vec2 asp=vec2(1.,.5), e=vec2(cos(a),sin(a));
  for(int i=0;i<4;i++){ float r=.0085+.0038*float(i); float d=textureLod(tShadow,c.xy+e*r*asp,0.).r; e=vec2(-e.y,e.x); if(d<c.z-.0014){ bd+=d; bn+=1.; } }
  if(bn<.5){ float d=textureLod(tShadowC,vec3(c.xy,c.z-.0014),0.); if(d>.99) return 1.; bd=c.z-.02; bn=1.; } else if(bn>3.5&&c.z-bd*.25>.0) { float d=textureLod(tShadowC,vec3(c.xy,c.z-.0014),0.); if(d<.01) return 1.-uShK; }
  float w=clamp((c.z-bd/bn)*.085,.0012,.02), s=0.; int N=int(uTaps); for(int i=0;i<N;i++){ float k=(float(i)+.5)/uTaps, t=a+1.7+float(i)*2.39996; s+=textureLod(tShadowC,vec3(c.xy+vec2(cos(t),sin(t))*sqrt(k)*w*asp,c.z-.0012-w*.05),0.); }
  return mix(1.,s/uTaps,uShK);
}
// inside, the strips run along both sides, so nothing falls into full shadow
float soft(float sh,float ins){ return ins>.5?.45+.55*sh:sh; }
vec3 direct(vec3 p,vec3 n,float ins,float wrap){ return ins>.5?STRIP*strips(p,n,wrap)*uIn:LAMP*lampRows(p,n,wrap)*uLamp; }
vec3 ambient(vec3 p,vec3 n,float ins){
  if(ins>.5) return mix(vec3(.52,.50,.455),vec3(.50,.48,.44),n.y*.5+.5)*mix(.78,1.,SAT(p.y))*(.35+.65*uIn);
  vec3 up=vec3(.46,.42,.335), dn=vec3(.33,.30,.25), c=mix(dn,up,n.y*.5+.5);
  float wl=SAT(1.-(WX-abs(p.x))/3.5); c+=vec3(.0,.055,.045)*wl;                                    // turquoise from the tiled walls
  float tr=SAT(1.-(abs(p.x)-1.35)/1.6)*uCar*step(1.3,abs(p.x))*SAT(1.-abs(p.z)/8.5+.4); c+=vec3(.11,.06,.0)*tr*SAT(.6-sign(p.x)*n.x*.6);  // yellow from the train
  if(p.y<-.02){ float k=exp(p.y*1.5); c*=k*.75; if(abs(p.x)<1.42&&abs(p.z)<8.2) c*=mix(1.,.28,uCar); }
  return c*(.3+.7*uLamp)*(1.-.94*smoothstep(27.,42.,abs(p.z)));   // it gets dark in the tunnel
}
// --- what a reflection sees: the station (or the car) as a simple box, traced exactly
vec3 envOut(vec3 p,vec3 r,float ro){
  vec3 q=vec3(abs(r.x)<1e-3?1e-3:r.x,abs(r.y)<1e-3?1e-3:r.y,abs(r.z)<1e-3?1e-3:r.z); bool up=q.y>0.;
  float ty=((up?CY:0.)-p.y)/q.y, tx=((q.x>0.?WX:-WX)-p.x)/q.x, tz=((q.z>0.?26.:-26.)-p.z)/q.z; if(ty<0.) ty=1e4; if(tx<0.) tx=1e4; if(tz<0.) tz=1e4; float t=min(ty,min(tx,tz)); vec3 h=p+q*t, c; float bl=ro*t*.9+.015;
  if(t==ty){ if(up){ vec2 l=vec2(abs(h.x)-LX,(fract(h.z/LS)-.5)*LS); float d=length(l), R=.36; float g=R/(R+bl*.8); c=vec3(.23,.205,.16)*(1.+1.2*exp(-d*d*.6)); if(abs(h.z)<24.) c+=LAMP*15.*g*g*smoothstep(R+bl,R-min(bl,R*.9),d); }
    else { float pit=smoothstep(1.42+bl,1.42-bl,abs(h.x))+smoothstep(PE-bl,PE+bl,abs(h.x)); vec2 l=vec2(abs(h.x)-LX,(fract(h.z/LS)-.5)*LS); c=mix(vec3(.24,.215,.18)*(.6+.7*exp(-dot(l,l)*.16)),vec3(.02),SAT(pit)); } }
  else if(t==tx){ c=vec3(.055,.165,.145)*(.35+.65*SAT(h.y/3.))*(.85+.3*textureLod(tNoise,h.zy*.7,1.+ro*5.).g); vec2 tr=q.x>0.?uTrains.zw:uTrains.xy; if(tr.y>.5){ float in_=smoothstep(tr.y*.5+bl,tr.y*.5-bl,abs(h.z-tr.x))*smoothstep(-.6,.0,h.y)*smoothstep(3.2+bl,3.0-bl,h.y); vec3 y=vec3(.42,.24,.01)*(.5+.4*SAT(h.y/2.)); float w=smoothstep(.13+bl*.3,.13-bl*.3,abs(fract(h.z*.42)-.5)-.22)*smoothstep(.62+bl,.62-bl,abs(h.y-1.65)); y=mix(y,vec3(.62,.58,.48),w*.8); c=mix(c,y,in_); } }
  else c=vec3(.03,.033,.03)*SAT(h.y);
  // green steel columns
  float tp=((q.x>0.?4.95:-4.95)-p.x)/q.x; if(tp>0.&&tp<t){ vec3 g=p+q*tp; float z=(fract(g.z/LS+.0)-.5)*LS, w=.13, b=ro*tp*.9+.01; float k=smoothstep(w+b,w-min(b,w*.9),abs(abs(z)-2.5))*w/(w+b*.7); c=mix(c,vec3(.10,.145,.10)*(.5+.5*SAT(g.y/3.)),k); }
  return mix(c,mix(vec3(.10,.09,.07),vec3(.36,.31,.23),r.y*.5+.5),smoothstep(.45,.95,ro))*uLamp;
}
vec3 envIn(vec3 p,vec3 r,float ro){
  vec3 q=vec3(abs(r.x)<1e-3?1e-3:r.x,abs(r.y)<1e-3?1e-3:r.y,abs(r.z)<1e-3?1e-3:r.z); float ty=((q.y>0.?2.2:0.)-p.y)/q.y, tx=((q.x>0.?1.21:-1.21)-p.x)/q.x, tz=((q.z>0.?6.35:-7.86)-p.z)/q.z; if(ty<0.) ty=1e4; if(tx<0.) tx=1e4; if(tz<0.) tz=1e4;
  float t=min(ty,min(tx,tz)); vec3 h=p+q*t, c; float bl=ro*t*.9+.01;
  if(t==ty&&q.y>0.) c=vec3(.42,.40,.36)+STRIP*4.6*smoothstep(.86-bl,.86+bl,abs(h.x))*(.17/(.17+bl)); else if(t==ty) c=vec3(.13,.12,.10); else if(t==tx){ float st=smoothstep(1.97-bl,1.97+bl,h.y); float w=smoothstep(.98-bl,.98+bl,h.y)*smoothstep(1.92+bl,1.92-bl,h.y)*step(.35,abs(fract(h.z/4.75)-.0)); c=mix(vec3(.33,.32,.29),vec3(.10,.095,.08),w*.8)+STRIP*4.6*st*(.2/(.2+bl)); } else c=vec3(.33,.32,.29);
  return mix(c,vec3(.36,.34,.30),smoothstep(.5,1.,ro))*(.25+.75*uIn);
}
vec3 envBRDF(vec3 f0,float ro,float nv){ vec4 r=ro*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y; vec2 ab=vec2(-1.04,1.04)*a+r.zw; return f0*ab.x+ab.y; }
// caustics: light focused by moving water, thrown back up onto whatever is near a puddle
float caus(vec2 p,float l){ return textureLod(tCaus,p,l).r; }

struct Surf{ vec3 a; float r; float m; vec3 n; float wet; float sss; vec3 e; float ao; };
vec3 shade(Surf s,vec3 p,vec3 v,float ins,float sh){ sh=soft(sh,ins);
  float nv=max(dot(s.n,v),.03); vec3 d=direct(p,s.n,ins,s.sss*.7)*mix(sh,1.,s.sss*.3), am=ambient(p,s.n,ins)*s.ao; vec3 f0=mix(vec3(.04),s.a,s.m);
  vec3 r=reflect(-v,s.n), env; if(uLow>.5) env=am*1.2; else if(ins>.5) env=envIn(p,r,s.r); else env=envOut(p,r,s.r); vec3 F=envBRDF(f0,s.r,nv); float so=SAT(pow(nv+s.ao,exp2(-16.*s.r-1.))-1.+s.ao)*mix(.45,1.,sh);
  vec3 c=s.a*(1.-s.m)*(d+am)*(1.-F*.8)+env*F*so*uEnv;
  // light that enters foam and sponge on one side and leaves on the other
  if(s.sss>0.){ vec3 L=ins>.5?vec3(-sign(p.x)*.3,1.,0.):normalize(vec3(sign(p.x)*LX-p.x,CY-p.y,(floor(p.z/LS)+.5)*LS-p.z)); float back=pow(SAT(dot(v,-normalize(L+s.n*.5))),3.); c+=s.a*s.a*s.sss*(back*.8+.10)*(ins>.5?STRIP*uIn:LAMP*uLamp); }
  float rim=pow(1.-nv,4.); c+=(ins>.5?vec3(.20,.19,.17)*uIn:vec3(.17,.15,.12)*uLamp)*rim*s.wet*s.ao;   // fresnel rim on wet edges
  return c+s.e;
}
vec3 bump(vec3 n,vec3 p,float h,float k){ vec3 dx=dFdx(p),dy=dFdy(p); vec3 r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-k*g+n*1e-9); }
vec3 tangentN(vec3 n,vec2 g){ vec3 u=abs(n.y)<.9?normalize(cross(vec3(0.,1.,0.),n)):vec3(1.,0.,0.); vec3 w=cross(n,u); return normalize(n+u*g.x+w*g.y); }
`;

// Dirt, paint, soap and water. One function for every sheet, inside or out.
export const LAYERS = /* glsl */`
uniform sampler2D tP,tG,tPF,tGF,tW,tC,tAO,tPart; uniform vec2 uAt,uWt,uFlash;
struct Lay{ vec4 paint; float dust,grime; vec4 w; float lod; };
Lay layers(vec2 at){
  Lay l; vec2 gx=dFdx(at),gy=dFdy(at), dx=gx*uAt,dy=gy*uAt; float d=max(dot(dx,dx),dot(dy,dy)); l.lod=smoothstep(1.2,5.,d); l.paint=vec4(0.); l.dust=l.grime=0.;
  if(l.lod<.99){ l.paint=textureLod(tP,at,0.); vec2 g=textureLod(tG,at,0.).rg; l.dust=g.r; l.grime=g.g; } if(l.lod>.01){ vec4 a=textureGrad(tPF,at,gx,gy); vec2 g=textureGrad(tGF,at,gx,gy).rg; l.paint=mix(l.paint,a,l.lod); l.dust=mix(l.dust,g.r,l.lod); l.grime=mix(l.grime,g.g,l.lod); }
  l.w=textureLod(tW,at,0.); return l;
}
const vec3 DUST=vec3(.205,.165,.118), GRIME=vec3(.062,.048,.035);
// porous: how much water soaks in instead of standing on top (seats, floor)
void dress(inout Surf s,Lay l,vec2 m,float porous,float up){
  vec4 n1=NO(m*.9,.9), n2=NO(m*5.3,5.3); float nd=n1.r*.6+n2.g*.4;
  // spray paint: hard where thick, speckled where thin
  float pa=l.paint.a; if(pa>.004){ vec3 pc=l.paint.rgb/max(pa,.004); float cov=smoothstep(.16+.62*n2.g*(1.-pa),.42+.5*n2.g*(1.-pa),pa*1.12); cov=mix(cov,SAT(pa*1.25),l.lod); s.a=mix(s.a,pc,cov); s.r=mix(s.r,.34+.16*n2.g,cov); s.m*=1.-cov; }
  // dust film and stuck-on grime
  float du=smoothstep(.02,.95,l.dust*(.45+1.1*nd)); s.a=mix(s.a,DUST*(.75+.5*n1.g),du*.86); s.r=mix(s.r,.93,du); s.m*=1.-du;
  float gr=smoothstep(.12,.72,l.grime*(.35+1.3*mix(n2.r,n2.g,.35))); s.a=mix(s.a,GRIME*(.7+.8*n2.g),gr*.92); s.r=mix(s.r,.62+.3*n2.r,gr); s.m*=1.-gr;
  // water: a thin film that turns to beads as it dries, or soaks in
  float h=l.w.r; if(h>.002||l.w.g>.004){
    float film=smoothstep(.10,.55,h), wet=smoothstep(.005,.16,h); vec4 lc=textureLod(tC,vAt,0.), b=BE(m*2.3,2.3), b2=BE(m*5.1+.37,5.1); float th=.02+.42*b.b, bead=smoothstep(0.,.10,b.a)*smoothstep(th,th+.06,h*1.5)*(1.-porous)*(1.-film*.75)*(1.-l.lod)*(1.-up*.9), bd2=smoothstep(0.,.12,b2.a)*smoothstep(.02+.3*b2.b,.08+.3*b2.b,h*1.3)*(1.-porous)*(1.-film)*(1.-l.lod)*(1.-bead)*(1.-up*.9);
    float hx=textureLod(tW,vAt+vec2(1.3/uWt.x,0.),0.).r-textureLod(tW,vAt-vec2(1.3/uWt.x,0.),0.).r, hy=textureLod(tW,vAt+vec2(0.,1.3/uWt.y),0.).r-textureLod(tW,vAt-vec2(0.,1.3/uWt.y),0.).r;
    vec2 g=-vec2(hx,hy)*.55; g+=(up>.5?(NO(m*1.7+uTime*.03,1.7).rg-.5)*.05:(NO(m*3.+vec2(0.,uTime*.06),3.).rg-.5)*.10)*film; g+=(b.rg*2.-1.)*bead*.9+(b2.rg*2.-1.)*bd2*.7;
    float cover=max(film,max(bead,bd2)); s.a*=mix(1.,mix(.86,.50,porous),wet*max(porous,cover)); float ca=lc.a; if(ca>.004) s.a=mix(s.a,s.a*.25+lc.rgb/ca*.75,SAT(ca*2.6)*max(cover,wet*.5)*.9); s.a=mix(s.a,s.a*.4+DUST*.45,SAT(l.w.b*2.2)*max(cover,.4*wet)*.85);
    float k=cover*(1.-porous*.55*(1.-film)); s.r=mix(s.r,.045,k); s.n=tangentN(normalize(s.n),g*k); s.wet=max(s.wet,k); s.m*=1.-k*.5;
    if(up>.5) s.a*=1.+(caus(m*.55,gL+7.1)-.35)*film*.55;
    // soap: bubbles that burst from the thin places first
    float fo=l.w.g; if(fo>.004){ vec4 f1=FO(m*4.1+vec2(0.,h*.02),4.1), f2=FO(m*9.7+.21,9.7); float cv=smoothstep(1.-fo*1.25,1.12-fo*1.0,f1.b*.45+f2.b*.25+n1.r*.35+.12); cv=mix(cv,SAT(fo),l.lod); if(cv>.01){ vec3 fc=mix(vec3(.90,.92,.94),vec3(.62,.55,.44),SAT(l.w.b*.9)); if(ca>.01) fc=mix(fc,lc.rgb/ca,SAT(ca*1.4)*.55); fc*=.60+.46*smoothstep(.0,.75,f1.a*.6+f2.a*.4); s.a=mix(s.a,fc,cv); s.r=mix(s.r,.38,cv); s.m*=1.-cv; s.n=normalize(mix(s.n,tangentN(s.n,(f1.rg*2.-1.)*.80+(f2.rg*2.-1.)*.55),cv*(1.-l.lod*.6))); s.sss=max(s.sss,cv*.55); s.wet=max(s.wet,cv*.5); } }
  }
  // helper views: what's still dirty, and the flash when a part is done
  if(uHi>0.){ float d=SAT(max(max(pa*1.4,l.grime*1.3),l.dust)*1.3-.06); s.e+=vec3(.02,.55,.95)*d*uHi*(.55+.45*sin(uTime*5.+m.x*3.)); }
  if(uFlash.y>0.){ float id=floor(texelFetch(tPart,ivec2(at_*vec2(textureSize(tPart,0))),0).r*255.+.5); if(abs(id-uFlash.x)<.5) s.e+=vec3(.42,.48,.54)*uFlash.y*(.35+.65*pow(SAT(1.-abs(fract(m.x*.35-uFlash.y*1.6)-.5)*3.),2.)); }
}`.replace('at_', 'vAt');

const LEDPIX = /* glsl */`vec3 ledPix(vec2 uv){ vec2 n=vec2(textureSize(tLed,0)), q=uv*n; float w=max(fwidth(q.x),fwidth(q.y)); vec3 c=texelFetch(tLed,ivec2(q),0).rgb; vec2 f=fract(q)-.5; float d=smoothstep(.46,.28,length(f)); vec3 s=textureLod(tLed,uv,0.).rgb; return mix(c*d*1.6,s,SAT(w*1.4-.3)); }`;
const FLOOR = /* glsl */`void platformFloor(inout Surf s,vec3 p,out float porous){
  float d=abs(p.x)-1.42, e=min(d,PE-abs(p.x)), z=p.z; vec4 g=texture(tNoise,p.xz*3.1), g2=texture(tNoise,p.xz*11.3), g3=texture(tNoise,p.xz*.13); porous=.55; vec3 c;
  if(e<.42){ c=vec3(.115,.108,.10)*(.8+.4*g.g); s.r=.72; if(e<.17&&e>.02){ float k=smoothstep(.0,.01,.14-abs(fract(z/.58)-.5)*.58+.0); c=mix(c,vec3(.62,.60,.55)*(.8+.25*g.r),k); } s.n=bump(s.n,p,g2.g,.0016); }
  else if(e<.78){ float k=abs(fract((e-.42)/.045)-.5)*2.; c=vec3(.40,.385,.35)*(.82+.3*g.g)*mix(.72,1.,smoothstep(.12,.4,k)); s.r=.6; vec3 nn=vec3(sign(p.x)*(fract((e-.42)/.045)<.5?-1.:1.)*(1.-smoothstep(.25,.6,k)),2.6,0.); s.n=normalize(nn); }
  else { vec2 q=vec2(p.x+z,p.x-z)*.7071/.40, id=floor(q), f=abs(fract(q)-.5); float w=max(fwidth(q.x),fwidth(q.y)); float m=max(f.x,f.y), gt=smoothstep(.488-w*.5,.497+w*.2,m); float h=hash(id); c=mix(vec3(.40,.365,.315),vec3(.46,.43,.38),h)*(.86+.28*g.g)*(.92+.16*g2.g); c=mix(c,vec3(.17,.12,.10),smoothstep(.70,.86,g2.g*.6+g.b*.4)*.35*(1.-SAT(w*2.))); c=mix(c,vec3(.17,.155,.135),gt*(1.-SAT(w))*.85); s.r=mix(.30+.16*g.r,.8,gt); s.n=normalize(s.n+vec3(h-.5,0.,hash(id+7.)-.5)*.012); s.n=bump(s.n,p,-gt,.0012); porous=mix(.18,.7,gt); }
  c*=.80+.35*g3.r; s.a=c; 
}`;
// Surfaces, by material number (see M in car.js). g, g2, g3: noise at three sizes, d: the printed sheet, bh and bk: height and depth of a fine relief.
const CASES = {
  0: `s.a=vec3(.83,.455,.006)*(.97+.05*g.r); s.r=.20+.10*g.a*g.g; s.n=tangentN(s.n,(g3.rg-.5)*.016+(g2.rg-.5)*.012);`,
  1: `s.a=vec3(.013); s.r=.55+.2*g.g;`,
  2: `s.a=vec3(.56,.55,.53); s.m=1.; s.r=.30+.18*g3.a;`,
  3: `s.a=vec3(.60,.585,.53)*(.97+.05*g.r); s.r=.42+.1*g2.g; bh=g2.g; bk=.0004;`,
  4: `s.a=vec3(.70,.69,.65); s.r=.5;`,
  5: `{ float k=smoothstep(.62,.72,g2.g), k2=smoothstep(.66,.75,texture(tNoise,m*7.+.4).g); s.a=mix(vec3(.30,.275,.235),vec3(.15,.14,.125),k*.7)+k2*.10; s.r=.46+.12*g.r; porous=.12; }`,
  6: `{ vec2 q=m*21.; float a=0.; for(int i=0;i<2;i++){ vec2 o=q*(i==0?1.:.83)+float(i)*13.7, c=floor(o), f=fract(o)-.5; float t=hash(c+float(i)*5.)*6.28; vec2 d=vec2(cos(t),sin(t)); f-=(vec2(hash(c+3.),hash(c+9.))-.5)*.4; float l=length(f-d*clamp(dot(f,d),-.2,.2)); a=max(a,smoothstep(.10,.055,l)*step(.28,hash(c+1.))); } float w=fwidth(q.x); a=mix(a,.22,SAT(w*1.2-.2)); vec3 sp=mix(vec3(.42,.40,.30),vec3(.52,.31,.03),step(.72,hash(floor(q)+2.))); s.a=mix(vec3(.040,.042,.040),sp,a*.85)*(.8+.4*g2.g); s.r=.93; s.n=bump(s.n,p,g2.g+texture(tNoise,m*24.).g,.0007); porous=1.; s.sss=.08; }`,
  7: `s.a=vec3(.56,.55,.51)*(.96+.07*g.g); s.r=.36+.1*g2.g;`,
  8: `s.a=vec3(.85,.50,.01); s.r=.26;`,
  9: `s.a=vec3(.030,.027,.024)*(.6+.8*g.r); s.r=.85;`,
  10: `{ vec2 e=smoothstep(vec2(0.),vec2(.012,.12),m)*smoothstep(vec2(0.),vec2(.012,.12),1.-m); s.a=vec3(.8); s.e=STRIP*(1.15+1.35*sin(m.y*3.1416))*e.x*(.7+.3*e.y)*uIn; }`,
  11: `{ vec2 q=m*2.-1.; float r=length(vec2((m.x-.62)*1.7,m.y-.5)); float l=.5+.5*sin(m.x*70.); s.a=vec3(.5); s.r=.12; s.e=vec3(1.,.87,.62)*uHead*(6.*exp(-r*r*18.)+.8*step(.36,m.x)*(.6+.4*l)+.12); }`,
  12: `s.a=vec3(.30,.01,.008); s.r=.15; s.e=vec3(1.,.03,.015)*(.12+1.1*(1.-uHead));`,
  13: `{ s.a=vec3(.008,.009,.010); s.r=.045; vec3 v=normalize(vP-cameraPosition); float dash=smoothstep(1.32,1.22,p.y+v.y*.6)*.5; s.e=vec3(.02,.022,.02)*dash+vec3(.05,.045,.03)*smoothstep(.3,.0,abs(p.y+v.y*.9-1.75))*.4*uIn; }`,
  14: `s.a=vec3(.20,.19,.17)*(.7+.5*g.r); s.r=.8;`,
  15: `{  vec3 b=id==15?vec3(.83,.455,.006):vec3(.60,.585,.53); s.a=mix(b,d.rgb,d.a); s.r=mix(.25,.34,d.a); }`,
  16: `s.a=vec3(.012); s.r=.16; s.e=ledPix(m)*vec3(3.6);`,
  20: `platformFloor(s,p,porous);`,
  21: `{ float cw=.30, ch=.15; vec2 q=vec2(m.x/cw,m.y/ch); q.x+=.5*mod(floor(q.y),2.); vec2 id2=floor(q), f=fract(q); vec2 e=min(f,1.-f)*vec2(cw,ch); float d=min(e.x,e.y), w=max(fwidth(m.x),fwidth(m.y)); float gt=1.-smoothstep(.0035-w*.3,.006+w,d); float h=hash(id2), h2=hash(id2+11.); s.a=mix(mix(vec3(.050,.215,.190),vec3(.135,.300,.190),h),vec3(.075,.265,.250),step(.72,h2))*(.86+.22*g.r); s.a=mix(s.a,vec3(.21,.20,.17),gt*(1.-SAT(w*18.))); s.r=mix(.10+.08*g.g,.85,gt); vec2 ed=(1.-smoothstep(.0,.014,e))*sign(f-.5); s.n=tangentN(s.n,vec2(-1.,1.)*0.+ed*vec2(.30,.30)*(1.-SAT(w*40.))+(vec2(h,h2)-.5)*.045+(texture(tNoise,m*1.9).rg-.5)*.05); }`,
  22: `s.a=vec3(.60,.545,.44)*(.93+.10*g.r); s.r=.85; bh=g2.g; bk=.0012;`,
  23: `{ s.a=vec3(.215,.335,.215)*(.92+.12*g.r); s.r=.34+.12*g.g; s.n=tangentN(s.n,(g2.rg-.5)*.05); }`,
  24: `{ vec2 q=m*15.; vec2 c=floor(q), f=fract(q); float d=9., hh=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y)); vec2 r=o+vec2(hash(c+o),hash(c+o+5.))-f; float dd=dot(r,r); if(dd<d){ d=dd; hh=hash(c+o+9.); } } s.a=mix(vec3(.13,.095,.07),vec3(.20,.165,.13),hh)*(1.15-d)*(.7+.6*g.g); s.r=.95; s.n=normalize(s.n+vec3(hh-.5,0.,fract(hh*7.)-.5)*.7); s.ao*=.55+.45*(1.-d); }`,
  25: `s.a=vec3(.17,.155,.135)*(.7+.5*g.g); s.r=.92; bh=g2.g; bk=.002;`,
  26: `{ float t=smoothstep(.5,.9,s.n.y); s.a=mix(vec3(.12,.065,.035)*(.6+.8*g.g),vec3(.60,.59,.57),t); s.m=t; s.r=mix(.9,.22,t); }`,
  27: `{ float k=SAT(dot(normalize(cameraPosition-vP),s.n)); s.a=vec3(.8); s.r=.25; s.e=vec3(1.,.87,.66)*mix(1.6,7.5,pow(k,.8))*uLamp; }`,
  28: `{  s.a=d.rgb*(1.-.6*col.r); s.r=col.g; s.e=d.rgb*col.r*uLamp; }`,
  30: `s.a=vec3(.045,.042,.038)*(.6+.8*g.r); s.r=.9; s.ao*=SAT(1.15-(abs(p.z)-26.)*.16);`,
  31: `s.a=col; s.m=1.; s.r=.24+.16*g2.g;`,
  32: `s.a=col*(.9+.2*g2.g); s.r=.72;`,
  33: `s.a=col; s.r=.13;`,
  34: `s.a=col*(.95+.1*g.r); s.r=.40+.10*g2.g; s.sss=.35; bh=g2.g; bk=.0005;`,
  35: `{ float h=smoothstep(.35,.62,g2.g); s.a=col*(.55+.45*h); s.r=.95; s.sss=.45; bh=h; bk=.0014; }`,
  36: `{ float k=pow(1.-SAT(dot(normalize(cameraPosition-vP),s.n)),2.); s.a=col*(.35+.9*k); s.r=.05; s.sss=.5; }`,
  37: `{ vec4 f1=FO(m*4.1+uTime*.003,4.1), f2=FO(m*9.7+.21,9.7); s.a=vec3(.90,.92,.94)*(.80+.2*f1.a); s.r=.36; s.n=tangentN(s.n,(f1.rg*2.-1.)*.55+(f2.rg*2.-1.)*.45); s.sss=.6; s.wet=.6; }`,
  38: `{ vec4 f=NO(m*vec2(3.,40.),20.); s.a=mix(vec3(.62,.60,.54),vec3(.12),step(.60,f.g)*step(.06,abs(fract(m.x*2.)-.5))*.75); s.r=.9; }`,
  39: `s.a=col; s.r=.5; s.e=col*1.8;`,
};
CASES[17] = CASES[15];
// Which materials share a program. Each program holds only what it needs: small ones are quick to run and quick to build.
export const SETS = {
  SIM: { plain: [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14], print: [15, 16, 17, 28], lino: [5], seat: [6] },
  STATION: { plain: [2, 8, 22, 23, 25, 26, 27, 30], print: [16, 28], floor: [20], tile: [21], gravel: [24] },
  TRAIN: { all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] }, PROP: { all: [2, 8, 31, 32, 33, 34, 35, 36, 37, 38, 39] },
};
// the passing trains get simpler floors and seats
const FAR = { 5: `s.a=vec3(.27,.25,.215)*(.8+.4*g2.g); s.r=.5;`, 6: `s.a=mix(vec3(.040,.042,.040),vec3(.42,.33,.20),smoothstep(.55,.8,g2.g)*.5); s.r=.93;` };
function mats(kind, set) {
  const ids = SETS[kind][set], T = kind === 'TRAIN', code = i => T && FAR[i] || CASES[i], one = ids.length === 1, has = k => ids.includes(k), dflt = set === 'plain' || set === 'all', body = ids.map(code).join(''), print = has(15) || has(28);
  return `uniform sampler2D tDecal,tLed;
${has(16) ? LEDPIX : ''}${has(20) ? FLOOR : ''}
void material(inout Surf s,int id,vec3 p,vec2 m,vec3 col,float ins,out float porous){
  porous=0.; vec4 g=texture(tNoise,m*2.1), g2=texture(tNoise,m*9.); float bh=0.,bk=0.;
  ${/g3/.test(body) ? T ? 'vec4 g3=g;' : 'vec4 g3=texture(tNoise,id==2?m*vec2(1.,14.):m*1.3);' : ''} ${print ? `vec4 d=${T ? 'vec4(0.); if(id==15||id==17) d=textureGrad(tDecal,m,gx,gy)' : 'texture(tDecal,m)'};` : ''}
  ${one ? body : `switch(id){\n${ids.map(i => `case ${i}: { ${code(i)} break; }`).join('\n')}\n${dflt ? 'default: s.a=col*(.95+.08*g.g); s.r=.42; break;' : 'default: break;'} }`}
  ${/bk=/.test(body) ? 's.n=bump(s.n,p,bh,bk);' : ''}
}`;
}

// The program for one set of materials. kind: SIM (our car), STATION, TRAIN (passing), PROP (everything else). VM: held in the hands.
export const frag = (kind, set, o = {}) => COMMON + /* glsl */`
in vec3 vP,vN,vC; in vec2 vUv; in vec2 vAt; flat in vec3 vI; flat in vec3 vO; layout(location=0) out vec4 O; vec2 gx,gy;
${kind === 'SIM' || set === 'floor' ? LAYERS : ''}${mats(kind, set)}
${o.gloss ? 'uniform float uRough;' : ''}
void main(){
  vec3 v=normalize(cameraPosition-vP), n=normalize(vN); int id=int(vI.x+.5); float ins=${kind === 'PROP' ? 'insideCar(vP)' : 'vI.z>.5?1.:0.'};
  Surf s=Surf(vC,.5,0.,n,0.,0.,vec3(0.),1.); float por; vec2 m=${set === 'floor' || set === 'gravel' ? 'vP.xz' : 'vUv'}; gx=dFdx(m); gy=dFdy(m); lodOf(${kind === 'SIM' && set === 'print' ? 'vP.zy+vP.xx' : 'm'});
  material(s,id,vP,m,vC,ins,por);
  ${o.gloss ? 's.r=uRough;' : ''}${o.glow ? 'if(uHi>0.) s.e+=vec3(.02,.55,.95)*uHi*(.75+.45*sin(uTime*5.));' : ''}
  { float q=dot(s.n,v); if(q<.02) s.n=normalize(s.n+v*(.03-q)); }
  ${kind === 'SIM' ? `if(vAt.x>=0.){ Lay l=layers(vAt); s.ao*=mix(1.,textureLod(tAO,vAt,0.).r,.82); dress(s,l,${set === 'print' ? 'vP.zy+vP.xx' : 'm'},por,step(.7,n.y)); }` : ''}
  ${set === 'floor' ? `if(vAt.x>=0.||uRain>0.){ Lay l=Lay(vec4(0.),0.,0.,vec4(0.),0.); if(vAt.x>=0.) l=layers(vAt); if(uRain>0.) l.w.r=max(l.w.r,uRain*(.06+.85*smoothstep(.36,.60,NO(vP.xz*.21,.21).r*.7+NO(vP.xz*.9,.9).r*.3))); if(l.w.r+l.w.g+l.paint.a+l.dust+l.grime+uHi>.004) dress(s,l,m,por,1.); }
  s.ao*=mix(.55,1.,smoothstep(0.,.35,PE+.0-abs(vP.x)+.35))*mix(mix(1.,.62,uCar),1.,smoothstep(.0,.5,abs(vP.x)-1.42));` : ''}
  float sh=${kind === 'TRAIN' ? '1.' : kind === 'SIM' ? '(id==10)?1.:ins<.5&&abs(n.y)<.6?mix(.36,1.,smoothstep(.3,2.5,vP.y)):shadow(vP,n)' : '(id==27||id==10)?1.:shadow(vP,n)'};   // lamps overhead graze the sides of the train, so there a smooth falloff replaces the shadow map
  vec3 c;
  ${set === 'floor' ? `if(uRef>.5){ // planar reflection: the mirrored station, broken up by the water film and blurred by roughness
    float nv=max(dot(s.n,v),.03); vec4 q=uRefM*vec4(vP,1.); vec2 uv=q.xy/q.w+s.n.xz*vec2(.35,.35)*(.35+s.r); float b=s.r*s.r*26.; vec3 rf=textureLod(tRef,uv,b*.22).rgb*.4+(textureLod(tRef,uv+vec2(0.,.004+.03*s.r),b*.25).rgb+textureLod(tRef,uv-vec2(0.,.004+.03*s.r),b*.25).rgb)*.3;
    vec3 F=envBRDF(vec3(.04),s.r,nv); c=s.a*(direct(vP,s.n,0.,s.sss)*sh+ambient(vP,s.n,0.)*s.ao)*(1.-F*.8)+rf*F*(1.+.7*s.wet)*mix(.5,1.,sh)*(1.-s.sss)+s.e; if(s.sss>.01) c+=envOut(vP,reflect(-v,s.n),s.r)*F*s.sss; }
  else` : ''} c=shade(s,ins>.5?vP-vO:vP,v,ins,sh);
  // caustics thrown from the wet platform onto the side of the train and the wall
  if(ins<.5&&vP.y<2.6&&vP.y>-.1&&abs(n.y)<.6){ float side=vP.x>0.?uPud.y:uPud.x; if(side>.01){ vec2 q=vec2(vP.z+vP.x,vP.y)*.42; float l=log2(length(cameraPosition-vP)*.16+.01), k=caus(q+vec2(uTime*.006,0.),l)*caus(q*1.37+.3,l); c+=s.a*LAMP*k*2.0*side*exp(-vP.y*1.15)*smoothstep(6.,2.,abs(vP.x))*smoothstep(9.,4.,abs(vP.z-uPud.z)); } }
  O=vec4(max(c,vec3(0.)),-(viewMatrix*vec4(vP,1.)).z);
}`;

// Window panes carry two sheets, one per side, so paint outside is visible (back to front) from inside.
export const GLASSV = /* glsl */`
in vec2 aUv,aAt,aAt2; in vec3 aInfo; uniform float uDoor[13]; 
#ifdef TRAIN
in vec2 aOpen;
#endif
out vec3 vP,vN; out vec2 vUv,vA,vB;
void main(){ vec3 p=position; mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=M*instanceMatrix;
  #endif
  #ifdef SIM
  p.z+=uDoor[int(aInfo.y+.5)];
  #endif
  #ifdef TRAIN
  if(aInfo.y>.5){ float i=aInfo.y-1.; p.z+=(mod(floor(i+.5),2.)<.5?-1.:1.)*.612*(i<5.5?aOpen.x:aOpen.y); }
  #endif
  vec4 w=M*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(M)*normal); vUv=aUv; vA=aAt; vB=aAt2; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const GLASSF = COMMON + /* glsl */`
in vec3 vP,vN; in vec2 vUv,vA,vB; layout(location=0) out vec4 O;
#define vAt vA
#ifdef SIM
${LAYERS}
vec4 side(vec2 at,vec2 m,vec3 n,vec3 v,float ins,float front,float sh,out vec3 no,out float ro){
  ro=.03; no=n; Lay l=layers(at); if(l.paint.a+l.dust+l.grime+l.w.r+l.w.g<.004) return vec4(0.); vec4 lc=textureLod(tC,at,0.), n2=NO(m*5.3,5.3), n1=NO(m*.9,.9); float nd=n1.r*.6+n2.g*.4; vec3 a=vec3(0.); float o=0.; ro=.03; no=n;
  float pa=l.paint.a; if(pa>.004){ float cov=smoothstep(.16+.62*n2.g*(1.-pa),.42+.5*n2.g*(1.-pa),pa*1.12); cov=mix(cov,SAT(pa*1.25),l.lod); a=l.paint.rgb/pa; o=cov; }
  float du=smoothstep(.02,.95,l.dust*(.45+1.1*nd))*.55; a=mix(a,DUST*1.2,du/max(max(o,du),.001)*(1.-o*.3)); o=max(o,du); float gr=smoothstep(.12,.72,l.grime*(.35+1.3*mix(n2.r,n2.g,.35)))*.86; a=mix(a,GRIME*1.3,gr); o=max(o,gr); ro=mix(ro,.55,o);
  float h=l.w.r; vec4 b=BE(m*2.3,2.3); float th=.02+.42*b.b, bead=smoothstep(0.,.1,b.a)*smoothstep(th,th+.06,h*1.5)*(1.-l.lod); float hx=textureLod(tW,at+vec2(1.3/uWt.x,0.),0.).r-textureLod(tW,at-vec2(1.3/uWt.x,0.),0.).r; float film=smoothstep(.10,.55,h); no=tangentN(n,((b.rg*2.-1.)*bead*.9*(1.-film*.7)+vec2(-hx*.5+(NO(m*3.+vec2(0.,uTime*.06),3.).r-.5)*.12*film,0.))*front);
  if(lc.a>.004){ float k=SAT(lc.a*2.)*max(film,bead); a=mix(a,lc.rgb/lc.a,k); o=max(o,k*.7); } o=max(o,SAT(l.w.b)*film*.4);
  float fo=l.w.g; if(fo>.004){ vec4 f1=FO(m*4.1+vec2(0.,h*.02),4.1), f2=FO(m*9.7+.21,9.7); float cv=smoothstep(1.-fo*1.25,1.12-fo,f1.b*.45+f2.b*.25+n1.r*.35+.12); a=mix(a,vec3(.9,.92,.94)*(.8+.2*f1.a),cv); o=max(o,cv*.92); no=normalize(mix(no,tangentN(n,(f1.rg*2.-1.)*.5*front),cv)); ro=mix(ro,.4,cv); }
  if(uHi>0.){ float d=SAT(max(max(pa*1.4,l.grime*1.3),l.dust)*1.3-.06); a=mix(a,vec3(.05,.9,1.4),d*uHi*.7*(.55+.45*sin(uTime*5.+m.x*3.))); o=max(o,d*uHi*.6); }
  return vec4(a,o);
}
#endif
void main(){ lodOf(vUv);
  vec3 v=normalize(cameraPosition-vP); bool out_=dot(vN,v)>0.; vec3 n=out_?normalize(vN):-normalize(vN); float ins=out_?0.:1.; float sh=1.; vec3 c=vec3(.012,.018,.016)*.6; float o=.07; vec3 n0=n; float r0=.03;
  #ifdef SIM
  vec3 n1; float r1; vec4 A=side(out_?vA:vB,vUv,n,v,ins,1.,sh,n0,r0), B=side(out_?vB:vA,vUv,n,v,ins,-1.,sh,n1,r1);
  // far side of the glass: lit from behind, seen through the pane
  vec3 lf=direct(vP+n*.02,n,ins,.0)+ambient(vP,n,ins), lb=(direct(vP-n*.02,-n,1.-ins,.0)+ambient(vP,-n,1.-ins)); vec3 cb=B.rgb*(lb*.30+lf*.45); c=mix(c,cb,B.a); o=max(o,B.a); vec3 cf=A.rgb*(lf*.95+lb*.12); c=mix(c,cf,A.a); o=1.-(1.-o)*(1.-A.a);
  #endif
  float nv=max(dot(n0,v),.03); vec3 r=reflect(-v,n0); vec3 env=ins>.5?envIn(vP,r,r0):envOut(vP,r,r0); float F=envBRDF(vec3(.045),r0,nv).x; 
  c=c*o+env*F; o=o+(1.-o)*F; O=vec4(c,o);
}`;
