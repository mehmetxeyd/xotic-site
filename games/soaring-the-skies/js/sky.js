// The sky: air that scatters light the way real air does, so sunset, blue hour and dawn come out of the sun's height alone,
// plus the Milky Way, star points and the moon.
import { THREE, U, GL, fsMat, pass, passTiled, rt, HF, MIP, V3, lerp, clamp, interp, DEG, mat, smooth } from './core.js';

const N1 = 40;
const TRANS = GL.air + /* glsl */`void main(){ float H=sqrt(RT*RT-RG*RG),rho=vUv.y*H,r=sqrt(rho*rho+RG*RG),a=RT-r,b=rho+H,d=a+vUv.x*(b-a),mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.); vec3 t=vec3(0); float dt=max(raySph(r,mu,RT),0.)/${N1}.; for(int i=0;i<${N1};i++){ float s=(float(i)+.5)*dt,h=sqrt(r*r+s*s+2.*r*mu*s)-RG; vec3 sR,e; float sM; medium(max(h,0.),sR,sM,e); t+=e*dt; } o=vec4(exp(-t),1.); }`;
const MULTI = GL.air + /* glsl */`void main(){ vec2 q=(vUv-.5/32.)*(32./31.); float mu=q.x*2.-1.,r=RG+sat(q.y)*(RT-RG)+.01; vec3 L2=vec3(0),fm=vec3(0); vec3 sd=vec3(sqrt(1.-mu*mu),mu,0.);
  for(int i=0;i<8;i++) for(int j=0;j<8;j++){ float a=PI*2.*(float(i)+.5)/8.,c=1.-2.*(float(j)+.5)/8.,s=sqrt(1.-c*c); vec3 d=vec3(cos(a)*s,c,sin(a)*s); bool g=hitG(r,d.y); float tm=g?-r*d.y-sqrt(max(r*r*(d.y*d.y-1.)+RG*RG,0.)):raySph(r,d.y,RT); vec3 T=vec3(1),L=vec3(0),f=vec3(0); float dt=tm/20.;
    for(int k=0;k<20;k++){ float t=(float(k)+.33)*dt; vec3 p=vec3(0,r,0)+d*t; float R=length(p),h=max(R-RG,0.); vec3 sR,e; float sM; medium(h,sR,sM,e); vec3 S=sR+sM,Ts=exp(-e*dt),I=(1.-Ts)/max(e,vec3(1e-7)); float ms=dot(p,sd)/R; L+=T*S*transSun(R,ms)*(1./(4.*PI))*I; f+=T*S*I; T*=Ts; }
    if(g){ vec3 p=vec3(0,r,0)+d*tm; float ms=dot(p,sd)/length(p); L+=T*transSun(RG+.01,ms)*max(ms,0.)*.25/PI; } L2+=L; fm+=f; }
  L2/=64.; fm/=64.; o=vec4(L2/(1.-fm),1.); }`;
const VIEW = GL.air + /* glsl */`void main(){ vec3 d=skyDir(vUv); float r=RG+max(uCamKm,.005); bool g=hitG(r,d.y); float tm=g?-r*d.y-sqrt(max(r*r*(d.y*d.y-1.)+RG*RG,0.)):raySph(r,d.y,RT); float cs=dot(d,uSunD),cm=dot(d,uMoonD); float pr=pR(cs),pm=pM(cs),qr=pR(cm),qm=pM(cm); vec3 T=vec3(1),L=vec3(0); float t0=0.; const int N=36;
  for(int i=0;i<N;i++){ float t1=tm*pow(float(i+1)/float(N),2.),dt=t1-t0,t=t0+dt*.4; vec3 p=vec3(0,r,0)+d*t; float R=length(p),h=max(R-RG,0.); vec3 sR,e; float sM; medium(h,sR,sM,e); vec3 Ts=exp(-e*dt),I=(1.-Ts)/max(e,vec3(1e-7)); float ms=dot(p,uSunD)/R,mm=dot(p,uMoonD)/R;
    vec3 S=${'20.'}*(transSun(R,ms)*(sR*pr+sM*pm)+multi(R,ms)*(sR+sM)); S+=uMoonC*(transSun(R,mm)*(sR*qr+sM*qm)+multi(R,mm)*(sR+sM)); L+=T*S*I; T*=Ts; t0=t1; }
  o=vec4(L,1.); }`;
export const SUN_E = 20;

// what the air lets through from the sun to a point h km up (for the light on the page's side)
const sunT = (h, el, mie) => { const RG = 6360, RT = 6460, r = RG + h, mu = Math.sin(el); const hz = -Math.sqrt(1 - (RG / r) ** 2); const m = Math.max(mu, hz), D = -r * m + Math.sqrt(r * r * (m * m - 1) + RT * RT), t = [0, 0, 0], n = 40, dt = D / n; for (let i = 0; i < n; i++) { const s = (i + .5) * dt, H = Math.max(Math.sqrt(r * r + s * s + 2 * r * m * s) - RG, 0), a = Math.exp(-H / 8), b = Math.exp(-H / 1.2) * mie * 8.396e-3, o = Math.max(0, 1 - Math.abs(H - 25) / 15) * 1.25e-3; t[0] += (5.802e-3 * a + b + .650 * o) * dt; t[1] += (13.558e-3 * a + b + 1.881 * o) * dt; t[2] += (33.1e-3 * a + b + .085 * o) * dt; } const k = smooth(hz - .008, hz + .008, mu); return t.map(x => Math.exp(-x) * k); };

// Where the sun stands (degrees above the horizon) decides everything else. The table keeps the picture at the brightness a camera would choose.
const EXP = [[-90, 66], [-14, 66], [-9, 60], [-6, 30], [-4, 12], [-2, 4.6], [0, 2.1], [2, 1.32], [6, .76], [14, .49], [30, .33], [90, .29]];
export const TIMES = {
  dawn: { mist: 1, el: 1.6, az: 78, name: 'Dawn' }, day: { mist: .45, el: 41, az: 140, name: 'Day' }, golden: { mist: .8, el: 7.5, az: 246, name: 'Golden hour' }, sunset: { mist: .9, el: .3, az: 262, name: 'Sunset' }, dusk: { mist: .9, el: -4.6, az: 268, name: 'Dusk' }, night: { mist: .75, el: -32, az: 290, name: 'Night' },
};

// galactic frame, as in the bike game: core direction, tangent, pole
const SKS = .43, CORE = { az: 2.7, el: .34 };
const C = V3(Math.sin(CORE.az) * Math.cos(CORE.el), Math.sin(CORE.el), -Math.cos(CORE.az) * Math.cos(CORE.el)).normalize(), rgt = V3(0, 1, 0).cross(C).negate().normalize(), up = rgt.clone().cross(C).normalize(), T = rgt.clone().multiplyScalar(-Math.cos(.95)).addScaledVector(up, Math.sin(.95)).normalize(), P = C.clone().cross(T).normalize();

// the finished sky in one function: used by the dome, the reflections in the sea and the paint of the jet
GL.sky = /* glsl */`
vec3 starMap(vec3 d,float lod){ return textureLod(tStar,d.xz/(1.+max(d.y,-.25))*${SKS}+.5,lod).rgb; }
float cirrus(vec3 d){ if(d.y<.015) return 0.; vec2 u=uO4/4096.*.5+(uCam.xz+d.xz/max(d.y+.05,.02)*max(8500.-uCam.y,300.))/8192.; u+=uTime*.0006; float a=textureLod(tNoise,u*vec2(.30,.9),1.).r; vec2 w=u+vec2(.10,.035)*a; float b=textureLod(tNoise,w*vec2(.45,2.6),1.5).g,e=textureLod(tNoise,w*vec2(1.1,7.),1.).r,c=textureLod(tNoise,u*.17,0.).g; return smoothstep(.38,.92,b*.72+e*.28)*smoothstep(.44,.74,c*.6+a*.4)*.85*smoothstep(.015,.22,d.y); }
uniform float uCirrus;
vec3 skyAll(vec3 d,float full){ vec3 c=skyLut(d); float hz=-sqrt(max(1.-sq(RG/(RG+uCamKm)),0.)),up=smoothstep(hz,hz+.004,d.y); vec3 Tv=trans(RG+uCamKm,max(d.y,hz+.0005));
  if(uStars>.001&&full>.5) c+=starMap(d,0.)*uStars*Tv*up;
  if(uCirrus>.01){ float k=cirrus(d)*uCirrus; vec3 hi=${SUN_E}.*transSun(RG+9.,uSunD.y)*(.055+.55*pow(max(dot(d,uSunD),0.),7.))+multi(RG+9.,uSunD.y)*${SUN_E}.*.55+uMoonC*.06*(1.+4.*pow(max(dot(d,uMoonD),0.),12.)); c=mix(c,hi*Tv+c*.45,k*.62*up); }
  // the sun's disc, flattened and reddened as it sinks, and the moon with its seas
  float ms=dot(d,uSunD); if(ms>.9999&&full>.5){ float a=acos(min(ms,1.)),k=smoothstep(.0098,.0086,a); c+=${SUN_E}.*520.*transSun(RG+uCamKm,d.y)*k*up*sqrt(max(1.-sq(a/.0102)*.7,.05)); }
  float mm=dot(d,uMoonD); if(mm>.9997&&full>.5){ vec3 x=normalize(cross(vec3(0,1,0),uMoonD)),y=cross(uMoonD,x); vec2 q=vec2(dot(d,x),dot(d,y))/.0088; float r=length(q),k=smoothstep(1.,.93,r); float sea=smoothstep(.40,.62,textureLod(tNoise,q*.11+.2,0.).r)*.45+.25*textureLod(tNoise,q*.4,0.).g; float ph=smoothstep(-.55,.55,q.x*.8+sqrt(max(1.-r*r,0.))*.75); c+=uMoonC*260.*k*(1.-sea)*ph*Tv*up; }
  return c; }
`;
U.uCirrus = { value: .5 };

export class Sky {
  constructor(r, size = 2048) {
    this.r = r; this.tr = rt(256, 64); this.mu = rt(32, 32); this.vw = rt(256, 160, { wrapS: THREE.RepeatWrapping }); U.tTrans.value = this.tr.texture; U.tMulti.value = this.mu.texture; U.tSky.value = this.vw.texture;
    this.mT = fsMat(TRANS); this.mM = fsMat(MULTI); this.mV = fsMat(VIEW); this.mie = -1; this.el = TIMES.dusk.el; this.az = TIMES.dusk.az; this.bakeStars(size); this.env = rt(128, 128, { ...MIP }); U.tEnv.value = this.env.texture;
  }
  // one HDR picture of the night dome: Milky Way, dust lanes, faint airglow
  bakeStars(size) {
    const v = a => `vec3(${a.x.toFixed(5)},${a.y.toFixed(5)},${a.z.toFixed(5)})`, t = rt(size, size, { ...MIP });
    const m = fsMat(/* glsl */`
    float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
    float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fb3(vec3 p,int n){ float a=.5,s=0.,k=0.; for(int i=0;i<n;i++){ s+=a*n3(p); k+=a; a*=.52; p=p*2.03+vec3(17.1,9.2,5.7); } return s/k; }
    void main(){ vec2 q=(vUv-.5)/${SKS}; float r2=dot(q,q); if(r2>1.6){ o=vec4(0); return; } vec3 d=vec3(2.*q.x,1.-r2,2.*q.y)/(1.+r2); float el=d.y; vec3 p=d+20.;
      float x=dot(d,${v(C)}),y=dot(d,${v(T)}),z=dot(d,${v(P)}); float l=atan(y,x),b=asin(clamp(z,-1.,1.)); vec3 w=vec3(fb3(p*3.,4),fb3(p*3.+7.,4),0.)-.5;
      float cf=exp(-sq(l/.62)),bw=b+w.x*.10,wd=.115+.085*cf+.03*w.y,band=exp(-pow(abs(bw)/wd,1.7)),wide=exp(-pow(abs(b)/.34,1.5)),c1=fb3(p*8.+w*2.,6),c2=fb3(p*21.,5);
      float glow=band*(.26+1.05*cf+.10*exp(-l*l*.35))*(.35+1.25*smoothstep(.30,.72,c1))*(.72+.55*c2)+wide*.050*(.6+.8*c1);
      float bulge=exp(-(l*l/.045+bw*bw/.0075))*.60+exp(-(l*l/.16+bw*bw/.018))*.55; glow+=bulge*(.30+1.05*smoothstep(.36,.66,c1))*(.55+.8*c2);
      vec3 s=vec3(l*4.2,bw*11.,3.)+w*2.4; float f1=1.-abs(fb3(s+11.,6)*2.-1.),f2=fb3(p*12.+w*5.,6),f3=1.-abs(fb3(p*17.+w*4.,5)*2.-1.); float rift=exp(-sq((bw-.022-.018*sin(l*5.))/(.034+.030*smoothstep(0.,.8,l)))); float du=smoothstep(.60,.90,f1*.62+f2*.34+rift*.34)*exp(-sq(b/.17))+.55*smoothstep(.80,.97,f3+rift*.10)*exp(-sq(b/.13)); float ext=exp(-du*2.9); vec3 red=pow(vec3(ext),vec3(.72,1.,1.22));
      vec3 col=mix(vec3(.20,.36,.80),vec3(.58,.50,.90),smoothstep(.08,.55,cf*band)); col=mix(col,vec3(1.06,.90,.86),smoothstep(.25,1.05,bulge+cf*band*.35)); vec3 c=col*glow*red*.70; c/=1.+dot(c,vec3(.33))*.75;
      float neb=smoothstep(.70,.86,fb3(p*26.+3.,4))*band*(.25+cf); c+=vec3(.90,.16,.42)*neb*.20*ext; c+=vec3(.12,.30,.75)*pow(fb3(p*4.+31.,5),3.)*.16*wide;
      c+=mix(vec3(.0060,.0240,.0420),vec3(.0055,.0115,.0390),smoothstep(.05,.75,el))*.8; c+=vec3(.0080,.0360,.0180)*exp(-sq((el-.13)/.15))*(.30+1.2*fb3(vec3(p.xz*2.2,el*9.),4)); o=vec4(max(c,0.),1.); }`);
    passTiled(this.r, m, t, 4); m.dispose(); U.tStar.value = t.texture;
  }
  // star points: power-law brightness, blackbody tints, crowded towards the galactic plane
  stars() {
    let sd = 20251; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, N = 9000, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), v = V3(), gs = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R());
    for (let i = 0; i < N; i++) { do { if (i < N * .42) { const l = R() < .4 ? gs() * .5 : R() * 6.2832, b = gs() * .13; v.copy(C).multiplyScalar(Math.cos(l) * Math.cos(b)).addScaledVector(T, Math.sin(l) * Math.cos(b)).addScaledVector(P, Math.sin(b)); } else { const y = R() * 1.08 - .08, a = R() * 6.2832, q = Math.sqrt(1 - y * y); v.set(Math.cos(a) * q, y, Math.sin(a) * q); } } while (v.y < -.08);
      pos.set([v.x, v.y, v.z], i * 3); const m = Math.min(Math.pow(R() + 1e-4, -.62) * .075, 7), t = R(), c = t < .30 ? [.62, .78, 1.25] : t < .72 ? [.92, .97, 1.08] : t < .90 ? [1.12, .98, .78] : [1.25, .78, .50]; col.set([c[0] * m, c[1] * m, c[2] * m, R()], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(col, 4));
    const m = mat(GL.air + `in vec4 aS; uniform float uPxS; out vec3 vC; out float vG; void main(){ vec3 d=position; gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*100.,1.); gl_Position.z=gl_Position.w*.9999999; float hz=-sqrt(max(1.-sq(RG/(RG+uCamKm)),0.)); float L=max(aS.x,max(aS.y,aS.z)); vec3 k=uStars*trans(RG+uCamKm,max(d.y,hz+.001))*smoothstep(hz,hz+.02,d.y); k*=1.+.20*sin(uTime*(3.+5.*aS.w)+aS.w*90.)*smoothstep(.55,.05,d.y)*exp(-uCamKm*.3); float s=(1.55+1.05*sqrt(min(L,5.)))*uPxS,m=max(s,1.9); vG=smoothstep(1.4,4.5,L); gl_PointSize=min(m*(1.+2.6*vG),40.); vC=aS.rgb*k*(s*s)/(m*m)*1.6; if(k.g<.004||gl_Position.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
      `in vec3 vC; in float vG; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; float s=mix(1.,3.6,vG); o=vec4(vC*(exp(-r*r*s*s*2.6)+vG*pow(1.-r,3.)*.10),0.); }`, { uPxS: { value: 1 } }, { depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 2; return p;
  }
  // el, az in degrees; mie: how hazy the air is
  set(el, az, mie, camY) {
    this.el = el; const e = el * DEG, a = az * DEG; U.uSunD.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); U.uCamKm.value = clamp(camY * 1e-3, .004, 60);
    const night = smooth(-3.5, -11, el), me = lerp(8, 38, smooth(-2, -16, el)) * DEG, ma = (az + 145) * DEG; U.uMoonD.value.set(Math.sin(ma) * Math.cos(me), Math.sin(me), -Math.cos(ma) * Math.cos(me)); U.uMoonC.value.setRGB(.0125, .0150, .0200).multiplyScalar(night); U.uNight.value = smooth(-1, -8, el); U.uStars.value = .0088 * smooth(-6.5, -15, el);
    const h = clamp(camY * 1e-3, 0, 12), t = sunT(h, e, mie); U.uSunC.value.setRGB(t[0] * SUN_E, t[1] * SUN_E, t[2] * SUN_E);
    U.uExp.value = interp(EXP.map(x => x[0]), EXP.map(x => Math.log(x[1])), el); U.uExp.value = Math.exp(U.uExp.value);
    // one light casts the shadows: the sun while it is up, then the moon
    const day = t[0] + t[1] > .004; U.uKeyD.value.copy(day ? U.uSunD.value : U.uMoonD.value); if (day) U.uKeyC.value.copy(U.uSunC.value); else { const q = sunT(h, me, mie); U.uKeyC.value.setRGB(q[0] * U.uMoonC.value.r, q[1] * U.uMoonC.value.g, q[2] * U.uMoonC.value.b); } this.day = day;
    if (Math.abs(mie - this.mie) > .002) { U.uMieK.value = this.mie = mie; pass(this.r, this.mT, this.tr); pass(this.r, this.mM, this.mu); }
    pass(this.r, this.mV, this.vw);
  }
}
