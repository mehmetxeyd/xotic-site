// The sea. Thousands of waves summed by FFT on the graphics card in three sizes, and around the jet a live patch of water
// that is pushed down, ripples, foams and throws up spray.
import { THREE, U, GL, fsMat, mat, pass, rt, HF, MIP, REP, V3, clamp, mod, lerp, smooth, canFloat, interp } from './core.js';

const L = [1370, 231, 37.3], CUT = [0, .165, 1.05, 1e9];

// rings of squares around the camera, each twice as coarse as the last. Where one hands over to the next its corners slide on to the coarser grid,
// so the ground never pops while you fly over it.
export function rings(M, levels) {
  const pos = [], idx = []; for (let l = 0; l < levels; l++) { const id = new Map(), h = l ? M / 2 - 1 : -1; const v = (x, z) => { const k = (x + M) * 4096 + z + M; let i = id.get(k); if (i === undefined) { i = pos.length / 3; pos.push(x, l, z); id.set(k, i); } return i; };
    for (let z = -M; z < M; z++) for (let x = -M; x < M; x++) { if (l && x >= -h && x < h && z >= -h && z < h) continue; const a = v(x, z), b = v(x + 1, z), c = v(x + 1, z + 1), d = v(x, z + 1); idx.push(a, d, c, a, c, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); return g;
}
GL.rings = /* glsl */`uniform vec2 uRing; // cells to the edge, size of the smallest
vec2 ringP(out float s){ s=uRing.y*exp2(position.y); vec2 w=uO+uCam.xz,c=floor(w/(2.*s))*2.*s-uO; vec2 g=position.xz,p=c+g*s; vec2 e=abs(p-uCam.xz)/(uRing.x*s); float m=smoothstep(.72,.95,max(e.x,e.y)); g-=fract(abs(g)*.5)*2.*m; return c+g*s; }
float bend(vec2 p){ vec2 q=p-uCam.xz; return dot(q,q)*7.86e-8; }
`;

GL.sea = /* glsl */`
uniform sampler2D tD0,tD1,tD2,tG0,tG1,tG2,tSim,tCaus; uniform vec2 uOff0,uOff1,uOff2; uniform vec3 uSeaK; uniform vec4 uSim; uniform vec3 uSeaV;
const vec3 LL=vec3(${L.map(x => x.toFixed(2)).join(',')});
vec4 simAt(vec2 p){ vec2 q=(p-uSim.xy)*uSim.z+.5; vec2 e=abs(q-.5); if(max(e.x,e.y)>.495||uSim.w<=0.) return vec4(0); return textureLod(tSim,q,0.)*smoothstep(.495,.44,max(e.x,e.y)); }
`;
Object.assign(U, { tD0: { value: null }, tD1: { value: null }, tD2: { value: null }, tG0: { value: null }, tG1: { value: null }, tG2: { value: null }, uOff0: { value: new THREE.Vector2() }, uOff1: { value: new THREE.Vector2() }, uOff2: { value: new THREE.Vector2() }, uSeaK: { value: V3(1, 1, 1) }, uSeaV: { value: V3() }, tSim: { value: null }, uSim: { value: new THREE.Vector4(0, 0, 1 / 512, 1) }, tCaus: { value: null }, tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 } });

export class Ocean {
  constructor(r, tier) {
    this.r = r; const N = this.N = tier < 1 ? 128 : 256, big = canFloat(r), type = big ? THREE.FloatType : HF; const near = { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, count: 2 };
    // --- the spectrum: a wind sea after JONSWAP plus a long swell from further off
    let sd = 7; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283185 * R()); const G = 9.81, data = new Float32Array(N * 3 * N * 4), va = [0, 0, 0], sl = [0, 0, 0];
    const spec = (kx, kz) => { const k = Math.hypot(kx, kz); if (k < 1e-5) return 0; const w = Math.sqrt(G * k), th = Math.atan2(kz, kx), S = (wp, g, a, sp, dir) => { const s = w < wp ? .07 : .09, q = Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp)), e = a * G * G / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * g ** q, c = Math.cos(th - dir), n = sp * (w > wp ? (wp / w) ** 1.2 : 1); return e * Math.pow(Math.max(.5 + .5 * c, 0), n) * (.4 + .16 * n); }; return (S(.92, 3.3, .0085, 9, .55) + S(.53, 5, .0011, 30, -.35)) * .5 * Math.sqrt(G / k) / k; };
    for (let c = 0; c < 3; c++) { const dk = 2 * Math.PI / L[c], a = new Float32Array(N * N * 2); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const nx = x < N / 2 ? x : x - N, ny = y < N / 2 ? y : y - N, kx = nx * dk, kz = ny * dk, k = Math.hypot(kx, kz); const i = (y * N + x) * 2; if (k < Math.max(CUT[c], 1e-4) || k >= CUT[c + 1] || nx === -N / 2 || ny === -N / 2) { gs(); gs(); continue; } const A = Math.sqrt(spec(kx, kz) * dk * dk * .5) * Math.exp(-((k * .02) ** 2)); a[i] = gs() * A; a[i + 1] = gs() * A; const e = 2 * A * A * 2; va[c] += e; sl[c] += e * k * k; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 2, j = (((N - y) % N) * N + (N - x) % N) * 2, o = (y * N * 3 + c * N + x) * 4; data[o] = a[i]; data[o + 1] = a[i + 1]; data[o + 2] = a[j]; data[o + 3] = -a[j + 1]; } }
    this.sig = Math.sqrt(va[0] + va[1] + va[2]); U.uSeaV.value.set(sl[0], sl[1], sl[2]);
    const t0 = new THREE.DataTexture(data, N * 3, N, THREE.RGBAFormat, THREE.FloatType); t0.needsUpdate = true; this.f = [rt(N * 3, N, near), rt(N * 3, N, near)];
    const mrt = 'layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;\n';
    this.mT = fsMat(mrt + `uniform sampler2D t0; uniform float uT; vec2 mul(vec2 a,vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); } vec2 pk(vec2 a,vec2 b){ return vec2(a.x-b.y,a.y+b.x); }
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int q=c.x/${N}; float LQ=q==0?${L[0].toFixed(2)}:q==1?${L[1].toFixed(2)}:${L[2].toFixed(2)}; vec2 n=vec2(c.x-q*${N},c.y); n-=step(${N / 2}.,n)*${N}.; vec2 k=n*6.2831853/LQ; float kl=max(length(k),1e-5),w=sqrt(9.81*kl); vec4 h0=texelFetch(t0,c,0); float a=mod(w*uT,6.2831853); vec2 e=vec2(cos(a),sin(a)); vec2 h=mul(h0.xy,e)+mul(h0.zw,vec2(e.x,-e.y)),ih=vec2(-h.y,h.x); vec2 u=k/kl;
        o0=vec4(pk(ih*u.x,ih*u.y),pk(h,-h*k.x*u.y)); o1=vec4(pk(ih*k.x,ih*k.y),pk(-h*k.x*u.x,-h*k.y*u.y)); }`, { t0: { value: t0 }, uT: { value: 0 } }, { bare: true, mrt: true });
    this.mF = fsMat(mrt + `uniform sampler2D a,b; uniform float uS; uniform int uV; vec4 tw(vec4 e,vec4 d,vec2 w){ return e+vec4(d.x*w.x-d.y*w.y,d.x*w.y+d.y*w.x,d.z*w.x-d.w*w.y,d.z*w.y+d.w*w.x); }
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int q=c.x/${N},x=c.x-q*${N}; float i=float(uV==1?c.y:x); int ev=int(floor(i/uS)*(uS*.5)+mod(i,uS*.5)),od=ev+${N / 2}; ivec2 p=uV==1?ivec2(c.x,ev):ivec2(q*${N}+ev,c.y),r=uV==1?ivec2(c.x,od):ivec2(q*${N}+od,c.y); float an=6.2831853*i/uS; vec2 w=vec2(cos(an),sin(an)); o0=tw(texelFetch(a,p,0),texelFetch(a,r,0),w); o1=tw(texelFetch(b,p,0),texelFetch(b,r,0),w); }`, { a: { value: null }, b: { value: null }, uS: { value: 2 }, uV: { value: 0 } }, { bare: true, mrt: true });
    // sorted into one tileable picture per size: displacement + foam, slopes + squeeze
    const an = Math.min(8, r.capabilities.getMaxAnisotropy()); const mk = () => { const t = rt(N, N, { ...REP, ...MIP, count: 2 }); t.textures.forEach(x => { x.anisotropy = an; }); return t; }; this.c = [0, 1, 2].map(() => [mk(), mk()]);
    this.mA = fsMat(mrt + `uniform sampler2D a,b,p; uniform int uQ; uniform float uLam,uKeep,uAdd; void main(){ ivec2 c=ivec2(gl_FragCoord.xy)+ivec2(uQ*${N},0); vec4 A=texelFetch(a,c,0),B=texelFetch(b,c,0); float J=(1.+uLam*B.z)*(1.+uLam*B.w)-uLam*uLam*A.w*A.w; float old=textureLod(p,vUv,0.).a; float f=max(old*uKeep-.0012,smoothstep(.72,.05,J)*uAdd); o0=vec4(A.x*uLam,A.z,A.y*uLam,clamp(f,0.,1.2)); o1=vec4(B.xy,B.zw*uLam); }`, { a: { value: null }, b: { value: null }, p: { value: null }, uQ: { value: 0 }, uLam: { value: 1.15 }, uKeep: { value: .985 }, uAdd: { value: 1 } }, { bare: true, mrt: true });
    // light bundled by the small waves: how strongly the wavy surface squeezes the rays together
    this.caus = rt(256, 256, { ...REP, ...MIP }); U.tCaus.value = this.caus.texture; this.mC = fsMat(`uniform sampler2D g; void main(){ float e=1.2/${N}.; vec2 l=texture(g,vUv-vec2(e,0)).xy,r=texture(g,vUv+vec2(e,0)).xy,d=texture(g,vUv-vec2(0,e)).xy,u=texture(g,vUv+vec2(0,e)).xy; float k=5.2; float a=1.+k*(r.x-l.x),b=1.+k*(u.y-d.y),q=k*(u.x-d.x); float J=abs(a*b-q*q); o=vec4(clamp(.62/max(J,.14),0.,5.)); }`, { g: { value: null } }, { bare: true });
    // --- the live patch: height, speed, foam, spray
    this.SZ = 640; const sn = this.sn = tier < 1 ? 256 : 512; this.s = [0, 1].map(() => rt(sn, sn, {})); this.sc = V3(); this.sHas = false; this.sAcc = 0; this.stamps = [];
    this.mS = fsMat(`uniform sampler2D t; uniform vec2 uSh,uW; uniform vec4 uA,uB; uniform vec4 uK; uniform vec4 uP; vec4 at(vec2 u){ vec2 e=abs(u-.5); return max(e.x,e.y)>.5?vec4(0):texture(t,u); }
      void main(){ vec2 u=vUv+uSh; float e=1./${sn}.; vec4 c=at(u),l=at(u-vec2(e,0)),r=at(u+vec2(e,0)),d=at(u-vec2(0,e)),b=at(u+vec2(0,e)); vec4 m=(l+r+d+b)*.25; float h=c.x,v=c.y; v+=(m.x-h)*.115; v*=.988; h=(h+v)*.997; h=mix(h,m.x,.02); float f=mix(c.z,m.z,.030)*.9965-.0004,s=mix(c.w,m.w,.050)*.9865-.0006;
        vec2 p=(vUv-.5)*${this.SZ}.; vec2 a=uA.xy,g=uB.xy-uA.xy; float len=max(length(g),1e-3); vec2 dir=length(g)>.01?g/len:vec2(1.,0.); vec2 q=p-a; float al=dot(q,dir),la=dot(q,vec2(-dir.y,dir.x)); float en=smoothstep(-6.,2.,al)*smoothstep(len+6.,len-2.,al);
        if(uK.x>0.){ float w=uK.y; float mid=exp(-la*la/(w*w*.20)),sd=exp(-sq2((abs(la)-w*.92)/(w*.42))); float n=.45+1.1*texture(tN,p*.021+uW).r*texture(tN,p*.083-uW).g*2.; v-=uK.x*.026*mid*en; v+=uK.x*.017*sd*en; f=max(f,uK.x*en*(mid*.75+sd*.95)*n); s=max(s,uK.x*en*(sd*1.05*n+mid*uK.z*n)); }
        if(uP.w>0.){ float R=length(p-uP.xy),k=exp(-R*R/(uP.z*uP.z)),ri=exp(-sq2((R-uP.z*1.5)/(uP.z*.45))); v+=uP.w*(ri*.5-k*.8); f=max(f,sat2(uP.w)*(k+ri)); s=max(s,uP.w*(k*1.4+ri*.8)); }
        o=vec4(clamp(h,-4.,4.),clamp(v,-1.5,1.5),clamp(f,0.,1.4),clamp(s,0.,1.6)); }`.replace('void main', 'uniform sampler2D tN; float sq2(float x){ return x*x; } float sat2(float x){ return clamp(x,0.,1.); } void main'), { t: { value: null }, tN: U.tNoise, uSh: { value: new THREE.Vector2() }, uW: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector4() }, uP: { value: new THREE.Vector4() } }, { bare: true });
    this.mesh = this.build(tier); this.time = 0;
  }
  build(tier) {
    const M = tier < 1 ? 44 : 64; const m = mat(GL.rings + GL.sea + /* glsl */`out vec3 vP; /* graphics cards promise 16 textures per shader, not one more: count before adding */ out vec2 vX; out float vH;
      void main(){ float s; vec2 p=ringP(s); float d=length(p-uCam.xz); vec4 cv=vec4(textureLod(tTSh,(p+uO)/WORLD,0.).w); float calm=mix(.10,1.,cv.a); vec3 D=vec3(0); float a=log2(max(s/(LL.x/${this.N}.),1.)),b=log2(max(s/(LL.y/${this.N}.),1.)),c=log2(max(s/(LL.z/${this.N}.),1.));
        D+=textureLod(tD0,(p+uOff0)/LL.x,a).xyz*uSeaK.x*calm; if(s<60.) D+=textureLod(tD1,(p+uOff1)/LL.y,b).xyz*uSeaK.y*mix(.35,1.,calm)*smoothstep(60.,24.,s);
        vec4 S=simAt(p); D.y+=S.x*smoothstep(8.,2.,s); vP=vec3(p.x+D.x,D.y-bend(p),p.y+D.z); vX=p; vH=D.y; gl_Position=clipP(vP); }`,
      GL.air + GL.light + GL.sea + /* glsl */`in vec3 vP; in vec2 vX; in float vH; uniform sampler2D tHeight,tRefl; uniform mat4 uReflM; uniform float uReflOn;
      void main(){ vec2 wu=(vX+uO)/WORLD; vec4 cv=vec4(textureLod(tTSh,wu,0.).w); float bed=-textureLod(tHeight,wu,0.).x; if(bed<-7.) discard; vec3 Vv=uCam-vP; float d=length(Vv); vec3 V=Vv/d; float calm=mix(.10,1.,cv.a);
        vec2 u0=(vX+uOff0)/LL.x,u1=(vX+uOff1)/LL.y,u2=(vX+uOff2)/LL.z; vec4 g0=texture(tG0,u0),g1=texture(tG1,u1),g2=texture(tG2,u2); float k0=uSeaK.x*calm,k1=uSeaK.y*mix(.35,1.,calm),k2=uSeaK.z; float gust=.62+.76*textureLod(tNoise,(vX+uO4)/2048.+uTime*.0015,0.).r; k2*=gust; k1*=mix(1.,gust,.5);
        vec2 px=fwidth(vX); float ft=max(px.x,px.y); vec3 un=smoothstep(vec3(0.),vec3(5.5),log2(max(ft/(LL/${this.N}.),1.)));
        vec2 sl=g0.xy*k0+g1.xy*k1+g2.xy*k2; vec2 sq2=g0.zw*k0+g1.zw*k1+g2.zw*k2; sl/=max(1.+sq2,.35); vec4 S=simAt(vX); if(uSim.w>0.&&d<700.){ float e=1.4; vec2 sg=vec2(simAt(vX+vec2(e,0)).x-simAt(vX-vec2(e,0)).x,simAt(vX+vec2(0,e)).x-simAt(vX-vec2(0,e)).x)/(2.*e); sl+=sg*1.1; }
        // drops hitting the surface
        if(uRain>.02&&d<160.){ vec2 rp=vX+uO4; float rk=uRain*smoothstep(160.,30.,d); for(int i=0;i<2;i++){ vec2 q=rp*(1.7+.9*float(i))+float(i)*17.; vec2 c=floor(q),f=fract(q)-.5; float hh=h12(mod(c,1024.)+float(i)*31.),t=fract(uTime*(1.1+hh)+hh*7.); vec2 of=(h22(mod(c,1024.))-.5)*.5; float r=length(f-of),w=sin((r-t*.42)*46.)*exp(-sq((r-t*.42)*13.))*(1.-t); sl+=normalize(f-of+1e-4)*w*.42*rk; } }
        float s2=dot(uSeaV*vec3(k0*k0,k1*k1,k2*k2),un)*.5+uRain*.006+.0009; vec3 N=normalize(vec3(-sl.x,1.,-sl.y)); float nv=dot(N,V); if(nv<.02) N=normalize(N+V*(.021-nv)); nv=max(dot(N,V),.02);
        // mirror: at a low angle over rough water you see the wave faces that lean your way, so the picture comes from higher up in the sky
        float sg=sqrt(s2); vec3 R=reflect(-V,N); R.y=max(R.y,0.)+sg*.55*(1.-nv); R=normalize(R+vec3(0,.004,0)); float F=.02+.98*pow(1.-nv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
        float cs=cloudSh(vP),sh=min(shadow(vP,vec3(0,1,0)),1.)*cs; vec3 sky=envL(R,clamp(1.2+sg*9.,0.,5.));
        if(uReflOn>.5&&d<9000.){ vec4 q=uReflM*vec4(vP.x,vP.y*.0,vP.z,1.); if(q.w>0.){ vec2 ru=q.xy/q.w+vec2(sl.x,sl.y)*vec2(.055,.11)*clamp(60./d+.25,.0,1.); vec4 rf=vec4(0); for(int i=0;i<4;i++){ float y=(float(i)-1.2)*(sg*.035+.0012); rf+=texture(tRefl,clamp(ru+vec2(0.,y),.001,.999)); } rf*=.25; sky=sky*(1.-rf.a)+rf.rgb; } }
        // the water itself: light that went in and came back out, brighter through thin crests
        vec3 E=uKeyC*max(uKeyD.y,0.)*sh/PI+skyLut(vec3(0,1,0))*.9; float cre=sat(vH*.16+.10+.35*dot(sl,sl)); float thru=pow(sat(dot(-V,normalize(uKeyD*vec3(1,.35,1)))*.5+.5),4.); vec3 deep=mix(vec3(.0035,.0190,.0300),vec3(.0060,.0290,.0270),1.-cv.a); vec3 W=E*deep*1.25+uKeyC*sh*vec3(.0030,.0230,.0200)*thru*cre*1.7*smoothstep(-.02,.12,uKeyD.y);
        float dp=max(bed+vH,0.); if(dp<38.){ float path=dp*(1./max(uKeyD.y,.35)+1./max(V.y,.30)); vec3 ab=exp(-vec3(.30,.075,.060)*path); vec2 b2=(vX-V.xz/max(V.y,.25)*dp*.7+uOff2)/LL.z; float lf=clamp(dp*.16,0.,4.); float ca=textureLod(tCaus,b2,lf).r*.62+textureLod(tCaus,b2*1.37+.31,lf).r*.38; vec3 bot=mix(vec3(.30,.255,.17),vec3(.10,.11,.075),smoothstep(3.,16.,dp))*(E*.35+uKeyC*max(uKeyD.y,0.)*sh/PI*(.35+.95*ca)); W=mix(W,bot,ab*smoothstep(38.,20.,dp)); }
        vec3 c=mix(W,sky,F);
        // the sun's path on the water
        { vec3 H=normalize(V+uKeyD); float nh=max(dot(N,H),1e-3),a2=clamp(2.*s2*1.25+.0022,.0022,.5),t2=(1.-nh*nh)/(nh*nh); float D=exp(-t2/a2)/(PI*a2*nh*nh*nh*nh); float Fs=.02+.98*pow(1.-max(dot(V,H),0.),5.); float G=1./(4.*max(nv,.06)); c+=uKeyC*sh*min(D*Fs*G,14.)*smoothstep(-.01,.02,uKeyD.y); }
        // foam: breaking crests, the surf line, and whatever the jet has torn up
        float fo=(texture(tD0,u0).a*k0*1.05+texture(tD1,u1).a*k1*1.05); float sf=0.; if(bed<7.){ float w=sin(bed*1.7+uTime*.9+textureLod(tNoise,(vX+uO4)/256.,0.).r*7.)*.5+.5; sf=smoothstep(3.4,.2,dp)*(.35+.65*w)*mix(.45,1.,cv.a); } vec2 fu=(vX+uO4)/32.; float fn=texture(tNoise,fu*1.0+sl*.10).a*.55+texture(tNoise,fu*3.7).a*.45; float fa=sat((fo*.75+sf)*1.5-(1.-fn)*.85+.04)*smoothstep(26000.,3000.,d); float f3=fn*.45+texture(tNoise,fu*11.3+sl*.2).a*.33+texture(tNoise,fu*31.).a*.22; fa=max(fa,sat(min(S.z,.82)*2.2-(1.-f3)*1.75)*.88);
        // the carrier's bow wave, the froth along its side and the long wake behind it
        if(uShipOn>.5){ vec2 r=vX-uShip.xy; vec2 l=vec2(r.x*uShip.w+r.y*uShip.z,-r.x*uShip.z+r.y*uShip.w); if(l.y>-190.&&l.y<2600.&&abs(l.x)<420.){ float ax=abs(l.x); float hb=20.*pow(max(0.,1.-pow(max(-l.y,0.)/150.,2.2)),.8); float al=step(l.y,158.)*step(-152.,l.y); float sd=exp(-max(ax-hb,0.)/(2.2+max(l.y+150.,0.)*.022))*al*(.55+.45*smoothstep(-60.,-150.,l.y)); float vb=exp(-sq((ax-hb-6.-max(l.y+150.,0.)*.17)/(3.+max(l.y+150.,0.)*.030)))*smoothstep(-158.,-140.,l.y)*exp(-(l.y+150.)/420.)*.62; float ww=21.+max(l.y-150.,0.)*.030; float wk=smoothstep(ww,ww*.55,ax)*smoothstep(150.,172.,l.y)*exp(-(l.y-150.)/900.); float k=max(max(sd,vb),wk*.95); fa=max(fa,sat(k*1.75-(1.-fn)*1.0)); } }
        c=mix(c,vec3(.80,.86,.88)*(E*.66),fa*.92);
        if(uFlash.w>0.){ vec3 l=uFlash.xyz-vP; float q=length(l); l/=q; float a=dot(l,R); c+=vec3(.62,.58,1.)*uFlash.w*(.9*F*(exp((a-1.)*26./(1.+sg*6.))*.55+.06)+.004*(.3+fa*3.))/(1.+q*q*4e-8); }
        c+=localLights(vP,N,V,vec3(.02)+fa*.8,mix(.20,.6,fa)+sg*.3,vec3(.025)); if(broken(c)) c=vec3(0); o=vec4(aerial(c,vP),0.); }`, { uRing: { value: new THREE.Vector2(M, tier < 1 ? 1.4 : .8) }, tRefl: U.tRefl }, {});
    const g = rings(M, 13), me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 1; return me;
  }
  // O: where the drawing origin stands in the world, never wrapped
  update(dt, ox, oz, chop, jet) {
    const r = this.r; this.time += dt; [U.uOff0, U.uOff1, U.uOff2].forEach((q, i) => q.value.set(mod(ox, L[i]), mod(oz, L[i])));
    const s = chop; U.uSeaK.value.set(lerp(.35, 1.5, s), lerp(.55, 1.35, s), lerp(.8, 1.3, s));
    this.mT.uniforms.uT.value = this.time; pass(r, this.mT, this.f[0]); let a = 0; const F = this.mF.uniforms, n = Math.log2(this.N); for (let v = 0; v < 2; v++) for (let i = 1; i <= n; i++) { F.a.value = this.f[a].textures[0]; F.b.value = this.f[a].textures[1]; F.uS.value = 2 ** i; F.uV.value = v; pass(r, this.mF, this.f[1 - a]); a = 1 - a; }
    const A = this.mA.uniforms; A.a.value = this.f[a].textures[0]; A.b.value = this.f[a].textures[1]; A.uKeep.value = Math.exp(-dt * .55); A.uAdd.value = lerp(.35, 1.1, s); for (let q = 0; q < 3; q++) { const c = this.c[q]; A.uQ.value = q; A.p.value = c[0].textures[0]; pass(r, this.mA, c[1]); c.reverse(); U['tD' + q].value = c[0].textures[0]; U['tG' + q].value = c[0].textures[1]; }
    this.mC.uniforms.g.value = U.tG2.value; pass(r, this.mC, this.caus); this.patch(dt, ox, oz, jet);
  }
  // jet: {x,z world, px,pz where it was, k push 0..1, w half width, tail}
  patch(dt, ox, oz, j) {
    const px = this.SZ / this.sn, cx = Math.round(j.x / px) * px, cz = Math.round(j.z / px) * px, S = this.mS.uniforms; this.sAcc = Math.min(this.sAcc + dt, .05); const st = 1 / 60; let n = 0;
    if (!this.sHas || Math.abs(cx - this.sc.x) > this.SZ || Math.abs(cz - this.sc.z) > this.SZ) { for (const t of this.s) { this.r.setRenderTarget(t); this.r.setClearColor(0, 0); this.r.clear(); } this.sc.set(cx, 0, cz); this.sHas = true; this.lx = j.x; this.lz = j.z; }
    const jump = this.who !== j.who || Math.hypot(j.x - this.lx, j.z - this.lz) > 60; if (jump) { this.who = j.who; this.lx = j.x; this.lz = j.z; } // another aircraft, or somewhere else: no line from there to here
    while (this.sAcc >= st || n === 0) { this.sAcc -= st; n++; S.uSh.value.set((cx - this.sc.x) / this.SZ, (cz - this.sc.z) / this.SZ); this.sc.set(cx, 0, cz); S.t.value = this.s[0].texture; S.uW.value.set(this.time * .11 % 1, this.time * .07 % 1); S.uA.value.set(this.lx - cx, this.lz - cz, 0, 0); S.uB.value.set(j.x - cx, j.z - cz, 0, 0); S.uK.value.set(n === 1 && !jump ? j.k : 0, j.w, j.tail, 0); const p = n === 1 && this.stamps.shift(); if (p) S.uP.value.set(p.x - cx, p.z - cz, p.r, p.k); else S.uP.value.w = 0; pass(this.r, this.mS, this.s[1]); this.s.reverse(); if (n > 2) { this.sAcc = 0; break; } }
    this.lx = j.x; this.lz = j.z; U.tSim.value = this.s[0].texture; U.uSim.value.set(cx - ox, cz - oz, 1 / this.SZ, 1);
  }
  splash(x, z, r, k) { this.stamps.push({ x, z, r, k }); if (this.stamps.length > 6) this.stamps.shift(); }
}
