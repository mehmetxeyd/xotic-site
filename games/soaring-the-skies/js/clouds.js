// Clouds you can fly through: a slab of air filled from two blocks of 3D noise and a weather map, marched through for every ray.
// The picture is built at low resolution and steadied against the frames before it, following the world, so nothing shimmers.
import { THREE, U, GL, fsMat, pass, rt, HF, MIP, REP, WORLD, mod, clamp, lerp, damp } from './core.js';
import { SUN_E } from './sky.js';

const N3 = /* glsl */`
uint hs(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; return v.x^v.y; }
vec3 h33(vec3 p,float per,float sd){ uvec3 q=uvec3(ivec3(mod(p,per))+ivec3(int(sd))); uint a=hs(q),b=hs(q+131u),c=hs(q+977u); return vec3(a&65535u,b&65535u,c&65535u)/65535.; }
float gn(vec3 p,float per,float sd){ vec3 i=floor(p),f=fract(p),k=f*f*f*(f*(f*6.-15.)+10.);
  #define GG(o) dot(h33(i+o,per,sd)*2.-1.,f-o)
  return mix(mix(mix(GG(vec3(0,0,0)),GG(vec3(1,0,0)),k.x),mix(GG(vec3(0,1,0)),GG(vec3(1,1,0)),k.x),k.y),mix(mix(GG(vec3(0,0,1)),GG(vec3(1,0,1)),k.x),mix(GG(vec3(0,1,1)),GG(vec3(1,1,1)),k.x),k.y),k.z); }
float wo(vec3 u,float per,float sd){ vec3 p=u*per,i=floor(p),f=fract(p); float a=9.; for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 q=vec3(x,y,z),d=q+h33(i+q,per,sd)-f; a=min(a,dot(d,d)); } return 1.-sqrt(a); }
float pf(vec3 u,float per,int n){ float a=.5,s=0.; for(int i=0;i<n;i++){ s+=a*gn(u*per,per,float(i)*13.); a*=.5; per*=2.; } return s; }
float rm(float x,float a,float b,float c,float d){ return c+(x-a)/(b-a)*(d-c); }
`;

GL.clouds = /* glsl */`
uniform sampler3D tShape,tFine; uniform sampler2D tWeather; uniform vec4 uCl,uCl2; uniform vec2 uWind; uniform vec3 uCKey; uniform vec3 uCKeyD; uniform float uShaft;
// uCl: cover, base, top, density. uCl2: how heaped (0 flat sheet, 1 towers), how frayed, spread of the tops
float rmp(float x,float a,float b){ return sat((x-a)/(b-a)); }
float altOf(vec3 p){ vec2 q=p.xz-uCam.xz; return p.y+dot(q,q)*7.86e-8; }
vec4 weather(vec2 xz,float lod){ return textureLod(tWeather,(xz+uO+uWind)/WORLD,lod); }
vec4 weather(vec2 xz){ return weather(xz,0.); }
float cloudBase(vec3 p,float alt,vec4 w,out float h,float wide){ float top=mix(uCl.z,mix(uCl.y,uCl.z,.34+.66*w.g),uCl2.z); h=(alt-uCl.y)/(top-uCl.y); if(h<=0.||h>=1.) return 0.;
  float c=rmp(w.r,1.-uCl.x,1.-uCl.x*.42); if(c<=.001) return 0.; vec3 q=vec3(p.x+uO.x+uWind.x,alt*1.35,p.z+uO.y+uWind.y)/8192.; q.xz+=h*.012; vec4 s=textureLod(tShape,q,0.); vec4 s2=textureLod(tShape,q*4.+.37,0.); if(wide>0.){ s=mix(s,vec4(.74,.48,.48,1.),wide); s2=mix(s2,vec4(.74,.48,.48,1.),min(wide*2.5,1.)); }
  float f=rmp(s.r,-(1.-s.g)*.55,1.)*.70+(s2.r*.55+s2.g*.45)*.30; float prof=mix(smoothstep(0.,.22,h)*smoothstep(1.,.62,h),smoothstep(0.,.07,h)*pow(sat(1.-h),.62+.35*(1.-c)),uCl2.x);
  return rmp(f*mix(1.,prof,.92),1.-c*mix(.92,.80,uCl2.x),1.)*mix(.75,1.,c); }
float cloudBase(vec3 p,float alt,vec4 w,out float h){ return cloudBase(p,alt,w,h,0.); }
float cloudDens(vec3 p,float alt,float far,float dt){ float wide=smoothstep(500.,2600.,dt); vec4 w=weather(p.xz,log2(max(dt/190.,1.))); float h; float d=cloudBase(p,alt,w,h,wide); if(d<=0.) return 0.; if(dt>900.) return rmp(d,.36*uCl2.y,1.)*(.35+.85*h)*1.25; vec3 q=vec3(p.x+uO.x+uWind.x*1.02,alt-uTime*1.1,p.z+uO.y+uWind.y)/1024.; vec3 n=textureLod(tFine,q,0.).rgb; float e=n.r*.62+n.g*.25+n.b*.13; if(far<2600.){ vec3 m=textureLod(tFine,q*4.3+.21,0.).rgb; e=mix(e,mix(e,m.r*.6+m.g*.4,.42),smoothstep(2600.,500.,far)); }
  e=mix(e*.8,1.-e,sat(h*5.)); d=rmp(d,e*uCl2.y*(1.-.5*d),1.); return d*(.35+.85*h)*1.25; }
float hgc(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
float sunTau(vec3 p,float alt){ float s=0.,t=0.,dt=45.; for(int i=0;i<5;i++){ vec3 q=p+uCKeyD*(t+dt*.5); float a=alt+uCKeyD.y*(t+dt*.5),h; s+=cloudBase(q,a,weather(q.xz),h)*dt; t+=dt; dt*=2.05; } return s*uCl.w*.72; }
vec2 slab(float y,float dy,float a){ float A=max(1.-dy*dy,1e-5)*7.86e-8,B=dy,C=y-a,D=B*B-4.*A*C; if(D<0.) return vec2(-1.); float q=-.5*(B+(B>=0.?1.:-1.)*sqrt(D)),t0=q/A,t1=C/q; return t0<t1?vec2(t0,t1):vec2(t1,t0); } // where a ray meets the height a, over a round earth
vec4 clouds(vec3 ro,vec3 rd,float tmax,float j,int N,float grow,out float zc){ zc=60000.; if(uCl.x<=.001) return vec4(0,0,0,1);
  float lo=uShaft>.01?0.:uCl.y,hi=uCl.z,y=ro.y; vec2 b=slab(y,rd.y,lo),t2=slab(y,rd.y,hi); float t0,t1;
  if(y<lo){ t0=max(b.y,0.); t1=t2.y; if(b.y<0.) return vec4(0,0,0,1); } else if(y<hi){ t0=0.; t1=t2.y; if(b.x>0.) t1=min(t1,b.x); } else { if(t2.x<=0.) return vec4(0,0,0,1); t0=t2.x; t1=b.x>0.?b.x:t2.y; }
  t1=min(t1,min(tmax,t0+68000.)); if(t1<=t0||t0>150000.) return vec4(0,0,0,1);
  float cs=dot(rd,uCKeyD); vec3 ph=vec3(mix(hgc(cs,.82),hgc(cs,-.22),.30),mix(hgc(cs,.50),hgc(cs,-.12),.35),hgc(cs,.18));
  vec3 aT=skyLut(vec3(0,1,0))*.55+skyLut(normalize(vec3(uCKeyD.x,.22,uCKeyD.z)))*.22+skyLut(normalize(vec3(-uCKeyD.x,.22,-uCKeyD.z)))*.23,aB=aT*.42;
  float T=1.,zs=0.,za=0.; vec3 L=vec3(0); float t=t0,dm=mix(34.,26.,sat(uCl2.x)),empty=1.,c0=t0*.5,g=grow,dt=dm;
  for(int i=0;i<N;i++){ if(t>=t1||T<.012) break;
    // the first third of the steps are short, for what is near; the rest stretch by just as much as it takes to arrive at the far end, or the layer would stop in mid-air and leave a gap along the horizon
    if(i*3>N) g=max(grow,exp(log((t1-c0)/max(t-c0,1.))/float(N-i))-1.); dt=min(max(dm,(t-c0)*g),t1-t); float ts=t+dt*j; vec3 p=ro+rd*ts; float alt=altOf(p);
    if(alt<uCl.y){ if(uShaft>.01){ vec4 w=weather(p.xz); float k=uShaft*smoothstep(.50,.72,w.b)*smoothstep(uCl.y,uCl.y-160.,alt)*(.55+.9*textureLod(tNoise,vec2((p.x+uO.x)*.00035+(p.z+uO.y)*.0002,alt*.00012+uTime*.006),0.).r); float s=k*.00085,D=min(dt*2.5,t1-t),a=1.-exp(-s*D); L+=T*a*aB*1.15; T*=1.-a; zs+=ts*a; za+=a; t+=D; continue; } }
    float d=cloudDens(p,alt,ts,dt); if(d<=.0005){ empty=min(empty+.35,2.2); t+=dt*empty; continue; } if(empty>1.4){ t=max(t-dt*(empty-1.)*.62,t0); empty=1.; continue; } empty=1.;
    float s=d*uCl.w,h=sat((alt-uCl.y)/(uCl.z-uCl.y)); float tau=sunTau(p,alt); vec3 key=uCKey*transSun(RG+alt*1e-3,uCKeyD.y);
    float pw=1.-.72*exp(-d*7.); vec3 S=key*(exp(-tau)*ph.x+.52*exp(-tau*.36)*ph.y+.30*exp(-tau*.11)*ph.z)*3.1*mix(pw,1.,sat(cs*.6+.4)); S+=mix(aB,aT,h*.85+.15)*(.55+.45*exp(-d*2.5));
    if(uFlash.w>0.){ float q=length(p-uFlash.xyz); vec2 w=p.xz+uO4-vec2(uTime*2.27556,uTime*1.13778); float n=textureLod(tNoise,w/4096.+alt*2.4e-4,0.).r*.6+textureLod(tNoise,w/1365.33+alt*5e-4,1.).g*.4; S+=mix(vec3(.80,.80,1.),vec3(.47,.36,1.),smoothstep(100.,1300.,q))*uFlash.w*(.16+2.1*sq(smoothstep(.30,.72,n)))*(.45+.55*exp(-d*3.))*(exp(-q/620.)+.13*exp(-q/2600.)); }
    if(uBurnC.b>.001){ vec3 q=uBurnP-p; S+=uBurnC*.08/(dot(q,q)+60.); }
    float a=1.-exp(-s*dt); L+=T*a*S; zs+=ts*T*a; za+=T*a; T*=1.-a; t+=dt; }
  T=max(T-.014,0.)/.986; if(za>.001) zc=zs/za; if(T<.99){ vec3 P=ro+rd*zc; vec3 q=aerial(L/max(1.-T,.001),P); L=q*(1.-T); } return vec4(L,T); }
`;
Object.assign(U, { tLow: { value: null }, uMist: { value: new THREE.Vector4(0, 0, 60, 0) }, tShape: { value: null }, tFine: { value: null }, tWeather: { value: null }, uCl: { value: new THREE.Vector4(.4, 1200, 3000, .05) }, uCl2: { value: new THREE.Vector4(1, .35, .7, 0) }, uWind: { value: new THREE.Vector2() }, uCKey: { value: new THREE.Vector3() }, uCKeyD: { value: new THREE.Vector3(0, 1, 0) }, uShaft: { value: 0 } });

// ---- ground fog: it lies in the valleys like water in a bowl, thinner over the sea, in patches that belong to the place and only drift with the wind. Ridges stand out of it.
// uMist: density over land, over the sea, how thick it lies in metres. tLow: the floor of the valley around each spot, and how much of the surroundings is land
GL.mist = /* glsl */`
uniform sampler2D tLow; uniform vec4 uMist;
vec2 mistAt(vec2 xz,float d){ vec2 w=xz+uO,q=xz+uO4-vec2(uTime*2.27556,uTime*1.13778); vec4 l=textureLod(tLow,w/WORLD,0.); float m=l.x+l.y,e=log2(max(d/900.,1.)); vec4 a=textureLod(tNoise,q/4096.,e); float b=textureLod(tNoise,q/1024.+.37,e+2.).g,g=textureLod(tWeather,w/WORLD+.31,1.).b;
  float k=a.r*.42+a.g*.26+g*.32; return vec2(m+uMist.z*(.22+.95*a.g+.25*(b-.5)),mix(uMist.y,uMist.x,l.z)*smoothstep(.36,.63,k)*(.55+.9*b)*smoothstep(430.,280.,m)); }
// how much of the way from height a to height b (both seen from the top of the fog) lies in it; the top is a soft one
float mistRamp(float y,float s){ return y<=-s?y:y>=s?0.:y-(y+s)*(y+s)/(4.*s); }
float mistPart(float a,float b){ float s=uMist.z*.42; return abs(b-a)<.5?clamp(.5-(a+b)*.25/s,0.,1.):clamp((mistRamp(b,s)-mistRamp(a,s))/(b-a),0.,1.); }
vec3 mistSun(vec3 rd){ float c=dot(rd,uKeyD); return uKeyC*(hg(c,.62)*.42+hg(c,.10)*.58)*2.3; }
// the sun has to come through the fog above: bright on top, dim further down
float mistDeep(vec2 m,float h){ float x=m.y*max(m.x-h,0.)/max(uKeyD.y,.09); return (1.+.35*x)/(1.+1.15*x+.5*x*x); }
vec3 mistSky(vec3 rd){ return ambient(vec3(0,1,0))*.50+skyLut(normalize(vec3(rd.x,.07,rd.z)+1e-5))*.46+flashAt(uCam)*vec3(.62,.60,1.)*.035; }
`;
const MARCH = /* glsl */`
// up to 140 m ahead it is one even body (the finished picture does the same sum for what stands that close), then in ever longer steps
vec4 mist(vec3 rd,float tmax,float j,int N,bool open,out float zc){ zc=6e4; float hi=430.+uMist.z*1.6,y=uCam.y; if(uMist.x+uMist.y<1e-7) return vec4(0,0,0,1); vec2 b=slab(y,rd.y,hi); float t0=0.,t1=b.y; if(y>hi){ if(b.x<=0.) return vec4(0,0,0,1); t0=b.x; } t1=min(t1,min(tmax,t0+48000.)); if(t1<=t0) return vec4(0,0,0,1);
  vec3 key=mistSun(rd),sky=mistSky(rd),L=vec3(0); float T=1.,zs=0.,za=0.; if(t0<140.){ float e=min(140.,t1); vec2 m=mistAt(uCam.xz,0.); float a=1.-exp(-m.y*mistPart(y+rd.y*t0-m.x,y+rd.y*e-m.x)*(e-t0)); if(a>1e-4){ L+=a*(key*cloudSh(uCam)*mistDeep(m,y)+sky); zs+=a*e*.5; za+=a; T-=a; } t0=140.; if(t1<=t0){ zc=za>1e-4?zs/za:6e4; return vec4(L,T); } }
  float A=log(1.+(t1-t0)/220.),D=exp(A)-1.,f0=0.; for(int i=0;i<N;i++){ float f1=(exp(A*float(i+1)/float(N))-1.)/D,ta=mix(t0,t1,f0),tb=mix(t0,t1,f1),dt=tb-ta,t=ta+dt*j; f0=f1; vec3 p=uCam+rd*t; float h=altOf(p),h0=altOf(uCam+rd*ta),h1=altOf(uCam+rd*tb); if(open&&h<-6.) break; vec2 m=mistAt(p.xz,t); if(m.y<1e-7) continue; float k=mistPart(h0-m.x,h1-m.x); if(k<.002) continue;
    if(t<3200.){ vec3 q=vec3(p.x+uO4.x-uTime*2.27556,h*1.6,p.z+uO4.y-uTime*1.13778); float n=textureLod(tFine,q/256.,0.).r*.62+textureLod(tFine,q/78.769,0.).g*.38; k*=mix(1.,.25+1.45*smoothstep(.22,.78,n),smoothstep(140.,420.,t)*smoothstep(3200.,1500.,t)); }
    float a=1.-exp(-m.y*k*dt); L+=T*a*(key*cloudSh(vec3(p.x,h,p.z))*mistDeep(m,min(h,m.x)*.5+m.x*.5)+sky); zs+=T*a*t; za+=T*a; T*=1.-a; if(T<.02) break; }
  if(za<1e-4) return vec4(0,0,0,1); zc=zs/za; return vec4(aerial(L/za,uCam+rd*zc)*za,1.-za); }
`;

export class Clouds {
  constructor(r) {
    this.r = r; const mk3 = (n, body) => { const t = new THREE.WebGL3DRenderTarget(n, n, n, { type: THREE.UnsignedByteType, depthBuffer: false }); const x = t.texture; x.wrapS = x.wrapT = x.wrapR = THREE.RepeatWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.generateMipmaps = false; const m = fsMat(N3 + 'uniform float uZ; ' + body, { uZ: { value: 0 } }, { bare: true }); for (let i = 0; i < n; i++) { m.uniforms.uZ.value = (i + .5) / n; pass(r, m, t, i); } r.setRenderTarget(null); m.dispose(); return x; };
    U.tShape.value = mk3(96, `void main(){ vec3 p=vec3(vUv,uZ); float w1=wo(p,4.,1.)*.62+wo(p,8.,5.)*.26+wo(p,16.,9.)*.12,w2=wo(p,8.,21.)*.6+wo(p,16.,25.)*.4; float pn=sat3v(pf(p,4.,5)*1.05+.5); float pw=rm(pn,0.,1.,sat3v(w1),1.); o=vec4(pw,w2,w1,1.); }`.replace(/sat3v\(/g, 'satf(').replace('void main', 'float satf(float x){ return clamp(x,0.,1.); } void main'));
    U.tFine.value = mk3(32, `void main(){ vec3 p=vec3(vUv,uZ); o=vec4(clamp(vec3(wo(p,3.,2.)*.65+wo(p,6.,3.)*.35,wo(p,7.,7.)*.65+wo(p,13.,8.)*.35,wo(p,14.,11.)),0.,1.),1.); }`);
    { const t = rt(512, 512, { type: THREE.UnsignedByteType, ...REP, ...MIP }), m = fsMat(GL.tile + `void main(){ vec2 u=vUv; vec2 q=u+.02*vec2(fb(u,8.,51.,4),fb(u,8.,57.,4)); float a=fb(q,14.,41.,5),b=1.-voro(q,22.,43.).x,c=fb(u,5.,47.,4); float r=smoothstep(.22,.78,a*.58+b*.20+c*.22); o=vec4(r,smoothstep(.25,.75,fb(u,18.,61.,4)),smoothstep(.2,.8,fb(u,9.,71.,4)),c); }`); pass(r, m, t); r.setRenderTarget(null); m.dispose(); U.tWeather.value = t.texture; }
    this.mMarch = fsMat(GL.air + GL.sky + GL.clouds + GL.mist + MARCH + GL.zin + /* glsl */`layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D tDepth; uniform vec3 uRF,uRR,uRU; uniform float uN,uGrow,uJ;
      void main(){ vec2 q=vUv*2.-1.; vec3 r=uRF+uRR*q.x+uRU*q.y; float l=length(r); vec3 rd=r/l; float z=zIn(tDepth,vUv); float tm=z<140.||z>${'400000.'}?1e7:z*l; float j=fract(ign(gl_FragCoord.xy)+uJ*.61803399); float zc; vec4 c=clouds(uCam,rd,tm,j,int(uN),uGrow,zc); float zm; vec4 m=mist(rd,tm,j,int(uN*.34),z<140.,zm); if(m.a<.9999){ float wm=1.-m.a,wc=1.-c.a; if(uCam.y<uCl.y){ wc*=m.a; c=vec4(m.rgb+m.a*c.rgb,m.a*c.a); } else { wm*=c.a; c=vec4(c.rgb+c.a*m.rgb,m.a*c.a); } zc=(zm*wm+zc*wc)/max(wm+wc,1e-5); } if(broken(c)) c=vec4(0,0,0,1); o0=c; o1=vec4(min(zc,6e4),min(z,6e4),0,1); }` /* half floats end at 65504 */, { tDepth: { value: null }, uRF: { value: new THREE.Vector3() }, uRR: { value: new THREE.Vector3() }, uRU: { value: new THREE.Vector3() }, uN: { value: 64 }, uGrow: { value: .03 }, uJ: { value: 0 } }, { mrt: true });
    this.mKeep = fsMat(/* glsl */`layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D tC,tZ,tH,tHZ; uniform mat4 uPVP; uniform vec3 uRF,uRR,uRU; uniform vec2 uPx; uniform float uKeep;
      void main(){ vec4 c=texture(tC,vUv),z=texture(tZ,vUv); vec4 lo=c,hi=c,m=c,m2=c*c; float zn=z.x; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; vec2 u=vUv+vec2(x,y)*uPx; vec4 s=texture(tC,u); lo=min(lo,s); hi=max(hi,s); m+=s; m2+=s*s; zn=min(zn,texture(tZ,u).x); } m/=9.; vec4 sd=sqrt(max(m2/9.-m*m,0.)); lo=min(lo,m-sd*1.4)-.002; hi=max(hi,m+sd*1.4)+.002;
        vec2 q=vUv*2.-1.; vec3 r=normalize(uRF+uRR*q.x+uRU*q.y); vec4 h=uPVP*vec4(uCam+r*zn,1.); vec2 hu=h.xy/h.w*.5+.5; vec2 in2=step(vec2(0.),hu)*step(hu,vec2(1.)); vec4 k=mix(c,m,.35); if(uKeep>0.&&h.w>0.&&in2.x*in2.y>0.){ vec4 p=clamp(texture(tH,hu),lo,hi); float mv=length((hu-vUv)/uPx); k=mix(k,p,uKeep*mix(1.,.82,sat(mv*.05))); } o0=k; o1=z; }`, { tC: { value: null }, tZ: { value: null }, tH: { value: null }, tHZ: { value: null }, uPVP: { value: new THREE.Matrix4() }, uRF: this.mMarch.uniforms.uRF, uRR: this.mMarch.uniforms.uRR, uRU: this.mMarch.uniforms.uRU, uPx: { value: new THREE.Vector2() }, uKeep: { value: .93 } }, { mrt: true });
    // shade on the ground and in the haze
    this.sh = rt(256, 256, { ...MIP }); U.tCloudSh.value = this.sh.texture; this.mSh = fsMat(GL.air + GL.clouds + `void main(){ vec2 xz=(vUv-.5)/uCSh.w+uCSh.xy; if(uCl.x<.002){ o=vec4(1); return; } vec3 d=normalize(vec3(uKeyD.x,max(uKeyD.y,.22),uKeyD.z)); float s=0.,H=uCl.z-uCl.y,dt=H/d.y/12.; for(int i=0;i<12;i++){ float t=(float(i)+.5)*dt; vec3 p=vec3(xz.x,uCl.y,xz.y)+d*t; float h; s+=cloudBase(p,p.y,weather(p.xz),h)*dt; } o=vec4(vec3(mix(1.,exp(-s*uCl.w*.42),.90)),1.); }`);
    // the surroundings as a small picture of the whole sphere, for reflections and for the light that comes from everywhere
    this.mEnv = fsMat(GL.air + GL.sky + GL.clouds + `uniform vec3 uGround; void main(){ vec3 d=octD((vUv*128.-1.)/126.); vec3 c; float up=smoothstep(-.03,.01,d.y); vec3 g=normalize(vec3(d.x,max(d.y,.004),d.z)); c=skyAll(g,0.); float z; vec4 k=clouds(uCam,g,1e7,.5,26,.085,z); c=c*k.a+k.rgb; if(up<1.){ vec3 gl=uGround*(uKeyC*max(uKeyD.y,0.)/PI*cloudSh(vec3(uCam.x,0.,uCam.z))+skyLut(vec3(0,1,0))*.9); vec3 dn=normalize(vec3(d.x,min(d.y,-.02),d.z)); float t=max(uCam.y,30.)/max(-dn.y,.02); gl=aerial(gl,uCam+dn*min(t,60000.)); vec4 kk=clouds(uCam,dn,min(t,60000.),.5,14,.12,z); gl=gl*kk.a+kk.rgb; c=mix(gl,c,up); } o=vec4(min(c,vec3(60.)),1.); }`, { uGround: { value: new THREE.Vector3(.03, .05, .06) } });
    this.frame = 0; this.first = true;
  }
  resize(w, h) { for (const k of ['a', 'b', 'c']) this[k]?.dispose(); const o = { count: 2 }; this.a = rt(w, h, o); this.b = rt(w, h, o); this.c = rt(w, h, o); this.w = w; this.h = h; this.first = true; }
  // preset p: cover, base, top, density, heaped, frayed, spread, cirrus, shaft
  set(p, dt, snap) { const c = U.uCl.value, d = U.uCl2.value, k = snap ? 1 : 1 - Math.exp(-dt * .55); const L = (a, b) => a + (b - a) * k; c.set(L(c.x, p.cover), L(c.y, p.base), L(c.z, p.top), L(c.w, p.dens)); d.set(L(d.x, p.heap), L(d.y, p.fray), L(d.z, p.spread), 0); U.uCirrus.value = L(U.uCirrus.value, p.cirrus); U.uShaft.value = L(U.uShaft.value, p.shaft || 0); const w = U.uWind.value; w.set(mod(w.x + dt * 7, WORLD), mod(w.y + dt * 3, WORLD)); }
  light(sky) { const k = U.uCKey.value, d = U.uCKeyD.value; if (sky.el > -4) { k.setScalar(SUN_E); d.copy(U.uSunD.value); } else { const m = U.uMoonC.value; k.set(m.r, m.g, m.b); d.copy(U.uMoonD.value); } const s = 36000, t = s / 256, cx = Math.round(U.uCam.value.x / t) * t, cz = Math.round(U.uCam.value.z / t) * t; U.uCSh.value.set(cx, cz, U.uCl.value.y, 1 / s); pass(this.r, this.mSh, this.sh); }
  env(target) { pass(this.r, this.mEnv, target); }
  march(cam, depth, view, steps, grow) {
    if (this.first) { this.n = 0; if (!this.twice) { this.twice = true; const p = view.pvp.clone(); view.pvp.copy(view.vp); for (let i = 0; i < 2; i++) this.march(cam, depth, view, steps, grow); view.pvp.copy(p); this.twice = false; } }
    const m = this.mMarch.uniforms; m.tDepth.value = depth; m.uRF.value.copy(view.F); m.uRR.value.copy(view.R); m.uRU.value.copy(view.U); m.uN.value = steps; m.uGrow.value = grow; m.uJ.value = this.frame++ % 1024; pass(this.r, this.mMarch, this.a);
    const k = this.mKeep.uniforms; k.tC.value = this.a.textures[0]; k.tZ.value = this.a.textures[1]; k.tH.value = this.b.textures[0]; k.uPVP.value.copy(view.pvp); k.uPx.value.set(1 / this.w, 1 / this.h); const fw = U.uFlash.value.w, fd = Math.abs(fw - (this.fw || 0)) / (Math.max(fw, this.fw || 0) + .6 / Math.max(U.uExp.value, .2)); this.fw = fw; /* light that jumps must not be averaged with what was there before */ if (fd > .01) this.n = Math.min(this.n, 1 / Math.max(fd * 1.5, .08)); k.uKeep.value = this.first ? 0 : Math.min(.93, this.n / (this.n + 1)) * Math.max(1 - fd * 1.2, .1); this.n++; pass(this.r, this.mKeep, this.c); const t = this.b; this.b = this.c; this.c = t; this.first = false; return this.b;
  }
}
export const WEATHER = {
  clear: { mist: 1, cover: .20, base: 1500, top: 2500, dens: .045, heap: 1, fray: .60, spread: .9, cirrus: .75, haze: .55, rain: 0, wind: 6, name: 'Clear' },
  broken: { mist: .9, cover: .47, base: 1150, top: 3300, dens: .055, heap: 1, fray: .58, spread: .85, cirrus: .55, haze: .8, rain: 0, wind: 8, name: 'Broken clouds' },
  sea: { mist: .8, cover: .90, base: 700, top: 1750, dens: .050, heap: .55, fray: .64, spread: .75, cirrus: .45, haze: .7, rain: 0, wind: 6, name: 'Sea of clouds' },
  rain: { mist: .75, cover: .95, base: 780, top: 3600, dens: .050, heap: .8, fray: .58, spread: .6, cirrus: 0, haze: 2.2, rain: .75, shaft: .8, wind: 12, name: 'Rain' },
  storm: { mist: .55, cover: 1.0, base: 620, top: 5200, dens: .062, heap: 1, fray: .56, spread: .8, cirrus: 0, haze: 2.8, rain: 1, shaft: 1, bolt: 1, wind: 17, name: 'Thunderstorm' },
};
