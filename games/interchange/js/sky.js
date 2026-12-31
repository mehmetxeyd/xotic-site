// The sky, painted once for every time of day and weather: air, clouds with real depth, stars, moon. It costs nothing while you drive. Only the northern lights move.
import { THREE, U, GL, V3, fsMat, pass, passTiled, rt, MIP, DEG, clamp } from './core.js';

//  sun: height and direction in degrees. key: what lights the ground. fog: base, near the ground, how high, how uneven
export const TIMES = {
  amber:  { name: 'Amber', sun: [41, 207], exp: .70, tint: [1.10, .965, .84], sat: .90, con: .30, lift: [.018, .016, .017], key: [1.18, .93, .70], fog: [.0011, .0024, 34, .55] },
  day:    { name: 'Day',    sun: [36, 205], exp: .88, tint: [1.02, 1, .97], sat: 1.04, con: .30, lift: [.012, .014, .02] },
  golden: { name: 'Golden', sun: [11, 214], exp: .95, tint: [1.05, .985, .90], sat: 1.02, con: .34, lift: [.014, .012, .018] },
  dusk:   { name: 'Dusk',   sun: [1.2, 222], exp: 2.1, tint: [1.02, .99, 1.0], sat: 1.04, con: .30, lift: [.010, .012, .024] },
  night:  { name: 'Night',  sun: [-24, 222], moon: [38, 155], exp: 3.1, tint: [.98, 1, 1.03], sat: .98, con: .26, lift: [.006, .008, .016], night: 1 },
  aurora: { name: 'Aurora', sun: [-30, 222], moon: [26, 200], exp: 3.1, tint: [.97, 1.01, 1.03], sat: 1.1, con: .26, lift: [.005, .010, .018], night: 1, aurora: 1 },
};
export const WEATHER = {
  dry:  { name: 'Dry',  cover: .46, dens: 1, wet: 0, rain: 0, fog: [.00028, .0009, 14, .4], key: 1, grey: 0 },
  damp: { name: 'After rain', cover: .52, dens: 1, wet: .66, rain: 0, fog: [.0005, .0020, 14, .5], key: 1, grey: 0 },
  mist: { name: 'Mist', cover: .62, dens: 1, wet: .35, rain: 0, fog: [.0022, .0085, 16, .75], key: .55, grey: .45 },
  rain: { name: 'Rain', cover: .93, dens: 1.5, wet: 1, rain: 1, fog: [.0016, .0052, 15, .65], key: .26, grey: .8 },
};

const AIR = /* glsl */`
uniform sampler2D tTr; uniform vec3 uSun,uMoon; uniform vec4 uCl; uniform float uGrey,uMoonK,uSeed; uniform sampler3D tNoi3;
const float RG=6360.,RT=6460.; const vec3 bR=vec3(5.802,13.558,33.1)*1e-3; const float bM=.0040,bMx=.0084; const vec3 bO=vec3(.650,1.881,.085)*1.25e-3;
float raySph(float r,float mu,float R){ float d=r*r*(mu*mu-1.)+R*R; return d<0.?-1.:-r*mu+sqrt(d); }
bool hitG(float r,float mu){ return mu<0.&&r*r*(mu*mu-1.)+RG*RG>=0.; }
void med(float h,out vec3 sR,out float sM,out vec3 ext){ float dr=exp(-h/8.),dm=exp(-h/1.2),oz=max(0.,1.-abs(h-25.)/15.); sR=bR*dr; sM=bM*dm; ext=sR+bMx*dm+bO*oz; }
vec3 tr(float r,float mu){ if(hitG(r,mu)) return vec3(0); return textureLod(tTr,vec2(mu*.5+.5,sqrt(sat((r-RG)/(RT-RG)))),0.).rgb; }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
vec3 air(vec3 rd,vec3 sd,float E,out vec3 Tv){ float r0=RG+.25,mu=rd.y; float tm=hitG(r0,mu)?-r0*mu-sqrt(max(r0*r0*(mu*mu-1.)+RG*RG,0.)):raySph(r0,mu,RT); vec3 L=vec3(0),T=vec3(1); float c=dot(rd,sd),pr=3./(16.*PI)*(1.+c*c),pm=mix(hg(c,.80),hg(c,.2),.35),t0=0.;
  for(int i=0;i<28;i++){ float f=(float(i)+1.)/28.,t1=tm*f*f,t=(t0+t1)*.5,dt=t1-t0; t0=t1; vec3 p=vec3(0,r0,0)+rd*t; float r=length(p); vec3 sR,ex; float sM; med(r-RG,sR,sM,ex); vec3 S=tr(r,dot(p,sd)/r),st=exp(-ex*dt),ms=(tr(r,.18)*.5+S*.5)*smoothstep(-.12,.12,sd.y+.05)*.055; vec3 J=(sR*pr+sM*pm)*S+(sR+sM)*ms; L+=T*J*(1.-st)/max(ex,1e-6); T*=st; } Tv=T; return L*E; }
`;
const SKY = AIR + /* glsl */`
float dens(vec3 p,float h){ vec2 q=p.xz*.052+uSeed; float c=texture(tNoise,q).r*.62+texture(tNoise,q*2.7+.3).g*.38; float cov=smoothstep(1.-uCl.x*.92-.06,1.-uCl.x*.92+.28,c+.09); if(cov<=0.) return 0.; float n=textureLod(tNoi3,p*vec3(.9,1.3,.9)+uSeed,0.).r*.6+textureLod(tNoi3,p*3.1,0.).r*.27+textureLod(tNoi3,p*8.3,0.).r*.13; float hh=smoothstep(0.,.16,h)*smoothstep(1.,.35,h); return sat(cov*hh-n*(1.-cov*.55)*.72)*uCl.y; }
vec3 clouds(vec3 rd,vec3 sd,vec3 E,vec3 amb,vec3 bg,out float cT){ cT=1.; if(rd.y<.012) return bg; float b=1.35,t=3.1; float t0=b/rd.y,t1=t/rd.y; if(t0>70.) return bg; t1=min(t1,t0+16.); float dt=(t1-t0)/56.; vec3 L=vec3(0); float T=1.,c=dot(rd,sd),ph=mix(hg(c,.72),hg(c,-.2),.35)*.9+.045; float j=h12(gl_FragCoord.xy);
  for(int i=0;i<56;i++){ vec3 p=rd*(t0+(float(i)+j)*dt); float h=(p.y-b)/(t-b),d=dens(p,h); if(d>.003){ float tau=0.; for(int k=0;k<5;k++){ float s=.05*pow(1.9,float(k)); vec3 q=p+sd*s*1.4; tau+=dens(q,(q.y-b)/(t-b))*s; } vec3 S=E*(exp(-tau*26.)+exp(-tau*6.)*.28+exp(-tau*1.6)*.06)*ph*(1.-.55*exp(-d*16.))+amb*(.35+.65*h); float a=1.-exp(-d*dt*20.); L+=T*a*S; T*=1.-a; if(T<.01) break; } }
  float f=exp(-t0*.034); cT=mix(1.,T,f); return mix(bg,L+bg*T,f); }
float star(vec3 d,float n,float k){ vec3 a=abs(d); vec2 q; float f; if(a.y>=a.x&&a.y>=a.z){ q=d.xz/a.y; f=d.y>0.?0.:1.; } else if(a.x>=a.z){ q=d.yz/a.x; f=d.x>0.?2.:3.; } else { q=d.xy/a.z; f=d.z>0.?4.:5.; } q=q*n; vec2 i=floor(q),h=h22(i+f*131.); float m=h12(i+f*77.+5.); if(m<k) return 0.; vec2 o=fract(q)-.2-.6*h; return pow((m-k)/(1.-k),5.)*exp(-dot(o,o)*90.); }
void main(){ vec3 rd=eqDir(vUv); vec3 up=vec3(rd.x,max(rd.y,.0015),rd.z); up=normalize(up); vec3 Tv,T2; vec3 c=air(up,uSun,20.,Tv); vec3 E=20.*tr(RG+2.,uSun.y+.02),amb=air(vec3(0,1,0),uSun,20.,T2)*1.25+vec3(.0006,.0009,.0016); vec3 kd=uSun;
  if(uMoonK>0.){ c+=air(up,uMoon,.055*uMoonK,T2)+vec3(.0011,.0016,.0030)*(.6+.8*exp(-up.y*3.)); c+=vec3(.024,.015,.0085)*exp(-up.y*9.)*.55; float mw=texture(tNoise,eqUv(rd)*vec2(2.,1.)).r; float s=star(rd,95.,.955)*1.5+star(rd,210.,.95)*.5; c+=Tv*s*vec3(.86,.93,1.)*.55; float b=dot(rd,normalize(vec3(.5,.35,-.75))); c+=Tv*exp(-b*b*22.)*(.4+mw*mw*2.)*vec3(.0030,.0033,.0044);
    float md=dot(rd,uMoon); float ds=sqrt(max(2.-2.*md,0.))/.0105; c+=Tv*vec3(.9,.95,1.)*smoothstep(1.,.93,ds)*(.55+.5*texture(tNoise,eqUv(rd)*30.).r)*3.; c+=vec3(.5,.6,.8)*.004/(ds*.22+1.); E=vec3(.20,.24,.32)*uMoonK; amb=vec3(.0022,.0031,.0055); kd=uMoon; }
  float cT; vec3 k=clouds(up,kd,E,amb,c,cT); c=k; if(uMoonK<=0.){ }
  // a grey lid for mist and rain, with folds in it
  if(uGrey>0.){ vec2 q=up.xz/(up.y+.16)*.10+uSeed; float n=texture(tNoise,q).r*.6+texture(tNoise,q*2.3+.2).g*.4; vec3 g=vec3(lum(amb+E*max(kd.y,.10)*.115)); g*=mix(vec3(.90,.97,1.06),amb/max(lum(amb),1e-5),.35)*(.62+.72*n)*(.72+.45*sat(1.-up.y)); if(uMoonK>0.) g=g*.7+vec3(.011,.0078,.0052)*(.5+n)*.7; c=mix(c,g,uGrey); }
  if(rd.y<0.){ vec3 gr=(E*max(kd.y,0.)*.10+amb*.35)*.5; c=mix(c,gr,smoothstep(0.,-.30,rd.y)*.85); } if(broken(c)) c=vec3(0); o=vec4(min(c,vec3(60.)),cT); }`;

const AUR = /* glsl */`uniform sampler3D tNoi3; float cur(vec2 p,float t){ vec2 w=vec2(texture(tNoise,p*.021+t*.0011).r,texture(tNoise,p*.017-t*.0009+.4).r)-.5; p+=w*17.; float a=texture(tNoise,p*vec2(.012,.020)+vec2(t*.0016,0)).r; return pow(sat(1.-abs(a-.5)*7.5),2.2); }
void main(){ vec3 rd=eqDir(vec2(vUv.x,vUv.y*.5)); vec3 c=vec3(0); if(rd.y>.02){ for(int i=0;i<26;i++){ float f=(float(i)+h12(gl_FragCoord.xy))/26.,h=9.+f*f*17.; vec2 p=rd.xz/(rd.y+.10)*h; float k=cur(p,uTime); float ray=.45+.9*texture(tNoise,p*vec2(.21,.10)+uTime*.002).g; vec3 q=mix(vec3(.10,1.,.62),mix(vec3(.12,.55,1.),vec3(.62,.22,1.),smoothstep(.35,1.,f)),smoothstep(.05,.55,f)); c+=q*k*ray*exp(-f*2.1)*smoothstep(0.,.05,f); } float big=.35+1.1*texture(tNoise,eqUv(rd)*vec2(1.,1.)+uTime*.0006).r; c*=.052*big*smoothstep(.02,.20,rd.y); } o=vec4(c*uAur,1.); }`;

export class Sky {
  constructor(r, w = 2048) {
    this.r = r; this.tr = rt(128, 48); const m = fsMat(AIR.replace('uniform sampler2D tTr;', '').replace(/vec3 tr\([^\n]*\n/, '\n').replace(/vec3 air\([^]*$/, '') + `void main(){ float mu=vUv.x*2.-1.,r=RG+vUv.y*vUv.y*(RT-RG); float t=raySph(r,mu,RT),d=t/48.; vec3 a=vec3(0); for(int i=0;i<48;i++){ float x=(float(i)+.5)*d,q=sqrt(r*r+x*x+2.*r*mu*x); vec3 sR,ex; float sM; med(max(q-RG,0.),sR,sM,ex); a+=ex*d; } o=vec4(exp(-a),1.); }`, { uSun: { value: V3() }, uMoon: { value: V3() }, uCl: { value: null }, uGrey: { value: 0 }, uMoonK: { value: 0 }, uSeed: { value: 0 } }); this.mTr = m; this.trDone = false;
    this.pano = rt(w, w / 2, { ...MIP, wrapS: THREE.RepeatWrapping }); this.env = rt(512, 256, { ...MIP, wrapS: THREE.RepeatWrapping }); this.irr = rt(32, 16, { wrapS: THREE.RepeatWrapping }); this.aur = rt(512, 128, { wrapS: THREE.RepeatWrapping });
    this.m = fsMat(SKY, { tTr: { value: this.tr.texture }, uSun: { value: V3(0, 1, 0) }, uMoon: { value: V3(0, 1, 0) }, uCl: { value: new THREE.Vector4() }, uGrey: { value: 0 }, uMoonK: { value: 0 }, uSeed: { value: .13 } });
    this.mE = fsMat(`uniform sampler2D t; void main(){ vec3 c=vec3(0); for(int y=0;y<4;y++) for(int x=0;x<4;x++) c+=min(textureLod(t,vUv+(vec2(x,y)-1.5)*vec2(1./2048.,1./1024.),0.).rgb,vec3(24.)); o=vec4(c/16.,1.); }`, { t: { value: this.pano.texture } });
    this.mI = fsMat(`uniform sampler2D t; void main(){ vec3 n=eqDir(vUv),s=vec3(0); float w=0.; for(int y=0;y<16;y++) for(int x=0;x<32;x++){ vec2 u=(vec2(x,y)+.5)/vec2(32,16); vec3 d=eqDir(u); float k=max(dot(n,d),0.)*sin(u.y*PI); s+=textureLod(t,u,4.).rgb*k; w+=k; } o=vec4(s/w,1.); }`, { t: { value: this.env.texture } });
    this.mA = fsMat(AUR); U.tSky.value = this.pano.texture; U.tEnv.value = this.env.texture; U.tIrr.value = this.irr.texture; U.tAur.value = this.aur.texture;
  }
  set(time, weather, az = 0) {
    const T = TIMES[time], W = WEATHER[weather], dir = ([e, a]) => { const h = (a + az) * DEG; return V3(-Math.sin(h) * Math.cos(e * DEG), Math.sin(e * DEG), Math.cos(h) * Math.cos(e * DEG)); };
    const M = this.m.uniforms, sun = dir(T.sun), r = this.r; if (!this.trDone) { pass(r, this.mTr, this.tr); this.trDone = true; } M.uSun.value.copy(sun); M.uMoon.value.copy(T.moon ? dir(T.moon) : V3(0, 1, 0)); M.uMoonK.value = T.night ? 1 : 0; M.uCl.value.set(T.aurora ? Math.min(W.cover, .30) : W.cover, W.dens, 0, 0); M.uGrey.value = W.grey * (T.aurora ? .35 : 1);
    // the light that falls on things: sunlight on its way through the air, or the moon
    const e = Math.max(T.sun[0], .4) * DEG, am = 1 / (Math.sin(e) + .0508 * Math.pow(Math.max(T.sun[0], .4) + 6.08, -1.25)), tr = [.095, .165, .335].map((k, i) => Math.exp(-(k * .92 + [.012, .028, .002][i] + .055) * am * .62)); const K = T.night ? [.17, .205, .275] : tr.map(v => v * 20 * (T.sun[0] < 3 ? .75 : 1));
    U.uKeyD.value.copy(T.night ? M.uMoon.value : sun); if (U.uKeyD.value.y < .045) U.uKeyD.value.setY(.045).normalize(); U.uKeyC.value.setRGB(...K.map((v, i) => v * W.key * (T.key?.[i] ?? 1))); U.uSunShow = T.night ? 0 : W.grey > .6 ? 0 : 1 - W.grey; U.uNight.value = T.night ? 1 : T.sun[0] < 3 ? .5 : 0; U.uAur.value = T.aurora ? (weather === 'rain' ? .4 : 1) : 0;
    U.uFog.value.set(...((weather === 'dry' || weather === 'damp') && T.fog || W.fog)); if (T.night) U.uFog.value.multiply(new THREE.Vector4(1.25, 1.5, 1, 1)); U.uWet.value = W.wet; U.uRain.value = W.rain;
    passTiled(r, this.m, this.pano, 4); pass(r, this.mE, this.env); pass(r, this.mI, this.irr); r.setRenderTarget(null); if (!U.uAur.value) { r.setRenderTarget(this.aur); r.setClearColor(0, 1); r.clear(); r.setRenderTarget(null); } this.T = T; this.W = W;
  }
  tick() { if (U.uAur.value > 0) pass(this.r, this.mA, this.aur); }
}
