'use strict';
// Night sky: one baked HDR star map (Milky Way, dust lanes, airglow), thousands of real star points, moonlit clouds,
// ridge lines and a lit skyline. GL.sky is shared by the dome, the water and glossy surfaces, so reflections match.
{
const SKS = .43; // stereographic dome projection: zenith in the middle of the map, horizon at r = 1
G.CORE = { az: .34, el: .20 }; // galactic core sits just right of straight ahead
GL.sky = /* glsl */`
uniform sampler2D tSky; uniform vec4 uSkyP; uniform vec3 uMoonD,uMoonC,uGlow; // uSkyP: star gain, cloud cover, fog on the dome, city gain
vec3 starMap(vec3 d,float lod){ return textureLod(tSky,d.xz/(1.+max(d.y,-.25))*${SKS}+.5,lod).rgb; }
float cld(vec2 u){ float a=TN(u*.085).r,b=TN(u*.21+a*.10).g,c=TN(u*.62+b*.05).r; return a*.60+b*.30+c*.17; }
float cloudA(vec3 d,out float ds){ float el=max(d.y,0.); vec2 u=d.xz/(el+.20)*1.15+vec2(uTime*.0035,uTime*.0016); vec2 m=uMoonD.xz/(uMoonD.y+.20)*1.15; ds=cld(u)+.10*smoothstep(.30,.02,el)-.10*exp(-dot(u-m,u-m)*2.2); float th=mix(.80,.40,uSkyP.y); return smoothstep(th,th+.13,ds)*smoothstep(0.,.05,uSkyP.y); }
vec4 moonClouds(vec3 d){ // silver-lined cumulus around a veiled moon; rgb premultiplied, a = cover
  float ds,a=cloudA(d,ds); float el=max(d.y,0.); vec2 u=d.xz/(el+.20)*1.15+vec2(uTime*.0035,uTime*.0016),m=uMoonD.xz/(uMoonD.y+.20)*1.15+vec2(uTime*.0035,uTime*.0016); vec2 l=m-u; float r=length(l); l/=max(r,.001);
  float s1=cld(u+l*.22),s2=cld(u+l*.55); float occ=exp(-max(s1-ds+.05,0.)*9.-max(s2-ds+.04,0.)*5.); float mu=max(dot(d,uMoonD),0.); float g=.08+.42*pow(mu,6.)+1.5*pow(mu,40.);
  float edge=a*(1.-a)*4.; vec3 c=uMoonC*(occ*g*.62+edge*pow(mu,10.)*.75)+vec3(.0034,.0066,.0150)*(.35+1.2*occ); return vec4(c*a,a); }
float rdg(float a,float f,float sd){ float s=0.,k=.5; a=a*f+sd; for(int i=0;i<4;i++){ s+=k*abs(TN(vec2(a,sd*.13)).r*2.-1.); a*=2.1; k*=.5; } return s; }
// ridge heights by azimuth: x far massif, y middle range, z near shoulder
vec3 ridge(float az){
  if(uRoute>1.5){ float jg=rdg(az,.55,.3),j2=rdg(az,2.3,.8),tw=TR(vec2(az*1.1,.37)).z; float g=smoothstep(-.25,-.13,az)*smoothstep(.27,.13,az),q=smoothstep(-.25,-.1,az)*smoothstep(.27,.1,az); if(uDay<.5){ g*=.55; q*=.6; }
    float m1=.050+.155*g*(.62+.62*jg+.16*j2)+.03*tw*q+.115*smoothstep(.80,.98,az)*smoothstep(1.62,1.35,az)*(.5+.8*jg+.2*j2)+.105*smoothstep(-1.55,-1.35,az)*smoothstep(-.85,-1.0,az)*(.5+.8*jg+.2*j2)+.030*rdg(az,.9,.5);
    float k=smoothstep(.05,.12,m1); m1+=(TN(vec2(az*2.6,.71)).r-.5)*.050*k+(TN(vec2(az*9.,.23)).g-.5)*.016*k; return vec3(m1,.030+.075*rdg(az+2.,.34,.11)+.02*rdg(az,2.2,.4),.006+.045*rdg(az+5.,.27,.63)*(uDay>.5?1.2:.8)+.005*TN(vec2(az*22.,.5)).g); }
  float city=smoothstep(.10,.32,az)*smoothstep(1.75,1.1,az); float h1=.012+.085*rdg(az+1.3,.42,.21)*(1.-.75*city)+.012*TN(vec2(az*3.,.61)).r; if(uRoute>.5) h1*=.85; return vec3(h1,h1*.62*(.6+.8*TN(vec2(az*.9,.17)).r),.004+.010*TN(vec2(az*7.,.35)).g); }
float skyTop(float az){ vec3 r=ridge(az); return max(r.x,max(r.y,r.z)); }
// lit towers across the bay
vec3 skyline(vec3 c,float az,float el){ if(uSkyP.w<.01||el>.16||el<-.002) return c; float env=smoothstep(.12,.42,az)*smoothstep(1.55,.95,az);
  for(int k=0;k<2;k++){ float w=k==0?.0230:.0340,i=floor(az/w+float(k)*.37),f=fract(az/w+float(k)*.37); float h=h12(vec2(i,3.+float(k)*7.)),hh=(.012+.105*h*h*h)*(.25+env)*(k==0?1.:.60)*step(.04,env+h*.05); float sb=h12(vec2(i,9.)),mg=.05+.16*sb*smoothstep(hh*.62,hh*.70,el); float ae=.0011/w; float in1=smoothstep(mg-ae,mg+ae,f)*smoothstep(1.-mg+ae,1.-mg-ae,f); float e=.0012; float b=smoothstep(e,-e,el-hh)*in1; if(b<=0.) continue;
    vec2 q=vec2(f*w,el)/vec2(.0046,.0050); vec2 qi=floor(q),qf=fract(q)-.5; float on=step(.40+.35*h12(vec2(i,floor(q.y*.5)+40.)),h12(qi+vec2(i*13.,float(k)*5.))); float wd=smoothstep(.50,.12,abs(qf.x))*smoothstep(.50,.10,abs(qf.y)); vec3 tint=mix(vec3(1.,.66,.32),vec3(.62,.86,1.),step(.62,h12(vec2(i,floor(q.y/3.)))));
    vec3 bc=vec3(.0022,.0034,.0056)*(.6+.8*sb)+tint*on*wd*(.07+.30*h12(qi+3.))+tint*.05*smoothstep(.0022,.0,abs(el-hh+.003))*step(.6,h); c=mix(c,bc*uSkyP.w,b);
    c+=vec3(1.,.06,.03)*step(.86,h)*exp(-(pow((f-.5)*w,2.)+pow(el-hh-.0022,2.))*4.5e5)*(.7+.5*sin(uTime*2.+h*40.))*uSkyP.w; }
  return c; }
// painted relief for the far massifs: buttresses and gullies that fan downhill, faint strata, light from the upper right
float relf(vec2 p){ float w=TN(p*1.7).r-.5; p.x+=w*.05; float a=1.-abs(TN(vec2(p.x+p.y*.55,p.y*.42-p.x*.12)*2.3).r*2.-1.)*2.2,b=1.-abs(TN(vec2(p.x-p.y*.70,p.y*.50+p.x*.1)*4.9+.37).r*2.-1.)*2.2,c=1.-abs(TN(vec2(p.x+p.y*.3,p.y*.8)*11.+.7).r*2.-1.)*2.2; return a*.52+b*.32+c*.16; }
vec2 relief(vec2 p,out float h){ h=relf(p); float k=relf(p+vec2(.0065,.0050)),st=TN(vec2(p.x*.7,p.y*15.+p.x*1.2)).g-.5; return vec2(sat(.50+(h-k)*2.1+st*.35),sat((.62-h)*1.5+.5+(TN(p*vec2(4.,7.)+.2).r-.5)*1.4)); } // x light, y how well snow holds
vec3 snowRock(vec2 p,vec3 rock,vec3 snow,float cov){ float h; vec2 r=relief(p,h); float s=smoothstep(cov,cov+.13,r.y); return mix(rock*(.35+1.5*r.x),snow*(.30+.95*r.x),s); }
vec3 nightSky(vec3 d,float lod,float full){ // everything above the horizon after dark
  float el=d.y,az=atan(d.x,-d.z); vec3 c=mix(uSkyHor,uSkyZen,smoothstep(0.,.42,el)); float cl=0.;
  float fogT=exp(-uSkyP.z/max(el,.012)); // optical depth of the fog layer along the view ray
  c+=starMap(d,lod)*uSkyP.x*(1.-.80*uSkyP.y)*smoothstep(-.01,.05,el);
  c+=uGlow*(exp(-abs(el)*24.)*.60+exp(-abs(el)*6.5)*.20)*(.5+1.0*TN(vec2(az*.18,.2)).r); float ec=az-.72; c+=vec3(1.,.60,.26)*uSkyP.w*(.030*exp(-ec*ec*3.2)*exp(-abs(el)*13.)); 
  if(uSkyP.y>.01){ vec4 k=moonClouds(d); float mu=max(dot(d,uMoonD),0.); float disc=smoothstep(.99994,.99996,mu); vec3 md=uMoonC*(disc*14.*(.7+.6*TN(d.xy*7.).r)+pow(mu,1800.)*1.6+pow(mu,90.)*.32+pow(mu,12.)*.055); float sh=TN(vec2(atan(d.y-uMoonD.y,az-atan(uMoonD.x,-uMoonD.z))*.55,.33)).r; md+=uMoonC*pow(mu,16.)*.10*smoothstep(.42,.66,sh)*step(el,uMoonD.y); c=(c*vec3(.75,.85,1.)+md)*(1.-k.a*.96)+k.rgb; cl=k.a; }
  c=mix(uFogCol*1.15,c,fogT);
  // ridges and city, each with its own haze
  vec3 rh=ridge(az); float e=.0014,hz=uSkyP.z*14.; 
  if(uRoute>1.5){ float lift=.9+uSkyP.x*.25; vec3 L=uAmbS*lift+uKeyCol*.8; vec3 r1=snowRock(vec2(az,el*1.6),vec3(.055,.075,.105),vec3(.78,.90,1.05),.50-1.1*(el-.05)); r1=mix(r1,vec3(.10,.17,.24),smoothstep(.09,.0,el)*.45)*L; c=mix(c,mix(r1,uFogCol,sat(hz*.9)),smoothstep(e,-e,el-rh.x));
    vec3 r2=snowRock(vec2(az*1.3+4.,el*2.1),vec3(.030,.042,.055),vec3(.62,.74,.90),.575)*L; c=mix(c,mix(r2,uFogCol,sat(hz*.7)),smoothstep(e,-e,el-rh.y)); vec3 r3=vec3(.012,.018,.020)*L; c=mix(c,mix(r3,uFogCol,sat(hz*.5)),smoothstep(e,-e,el-rh.z)); }
  else { vec3 b=uSkyHor*.16+vec3(.0004,.0007,.0012); c=mix(c,mix(b*1.9,uFogCol,sat(hz)),smoothstep(e,-e,el-rh.x)); c=mix(c,mix(b*1.1,uFogCol,sat(hz)),smoothstep(e,-e,el-rh.y)); vec3 k=skyline(c,az,el); c=mix(k,c,sat(hz*.55)); c=mix(c,b*.5,smoothstep(e,-e,el-rh.z)*(1.-sat(hz))); }
  if(uSkyP.z>.004){ float bank=TN(vec2(az*1.1+uTime*.002,el*3.4)).r; c=mix(c,uFogCol*(1.05+.9*bank),smoothstep(.16*(.5+bank),.0,el)*.75); }
  if(el<0.) c=mix(c,mix(uFogCol,uSkyHor*.5,.5),.9);
  return c; }
vec3 daySky(vec3 d){ float el=d.y,az=atan(d.x,-d.z); // high overcast with cyan breaks; cover opens or closes with the weather
  vec2 u=d.xz/(max(el,.0)+.16); float a=TN(u*.045+uTime*.0004).r,b=TN(u*vec2(.13,.05)+a*.12).r; float th=mix(.40,.33,uSkyP.y); float cl=smoothstep(th,th+.22,a*.62+b*.42);
  vec3 c=mix(vec3(.34,.66,.86),vec3(.92,.97,1.),cl*.88+.12*smoothstep(.35,.0,el)); c*=1.02+.35*pow(sat(dot(d,uSunDir)),6.); c*=1.-(.18+.30*uSkyP.y)*smoothstep(.45,.75,b)*cl; c*=1.05; c=mix(uSkyHor,c,exp(-uSkyP.z/max(el,.012)));
  vec3 rh=ridge(az); float e=.0015,n=TN(vec2(az*1.9,el*2.2)).r,n2=TN(vec2(az*5.,el*3.4)+.3).g,hz=sat(uSkyP.z*9.);
  vec3 r1=vec3(0); if(el<rh.x+.01){ float h; vec2 q=relief(vec2(az,el*1.25),h); r1=mix(vec3(.040,.140,.265),vec3(.215,.440,.630),q.x); r1=mix(r1,vec3(.60,.80,.94)*(.55+.60*q.x),smoothstep(.74-.8*max(el-.10,0.),.90,q.y)*.85); } r1=mix(r1,vec3(.36,.62,.82),smoothstep(.10,.0,el)*.55); c=mix(c,mix(r1,uSkyHor,hz),smoothstep(e,-e,el-rh.x));
  vec3 r2=mix(vec3(.030,.13,.24),vec3(.10,.24,.33),n); r2+=.26*smoothstep(.60,.72,TN(vec2(az*4.,el*13.)+.3).g*.7+n*.3)*smoothstep(.02,.07,el)*vec3(.7,.85,1.); c=mix(c,mix(r2,uSkyHor,hz*.9),smoothstep(e,-e,el-rh.y)); vec3 r3=mix(vec3(.012,.020,.014),vec3(.042,.050,.026),n2); r3=mix(r3,vec3(.12,.26,.36),.35); c=mix(c,mix(r3,uSkyHor,hz*.8),smoothstep(e,-e,el-rh.z)); if(el<0.) c=mix(c,vec3(.16,.30,.38),.8);
  return c; }
vec3 fullSky(vec3 d,float lod){ return uDay>.5?daySky(d):nightSky(d,lod,1.); }
`;
const frag = '#define TN(u) texture2D(tNoise,u)\n#define TR(u) texture2D(tRock,u)\n', vert = '#define TN(u) textureLod(tNoise,u,0.)\n#define TR(u) textureLod(tRock,u,0.)\n';
GL.skyF = frag + GL.sky; GL.skyV = vert + GL.sky;
Object.assign(G.U, { tSky: { value: null }, uSkyP: { value: new THREE.Vector4(1, 0, 0, 0) }, uMoonD: { value: V3(.2, .3, -.9).normalize() }, uMoonC: { value: new THREE.Color(.5, .7, 1) }, uGlow: { value: new THREE.Color() } });

// galactic frame: core direction, tangent rising to the upper left, pole
const C = V3(Math.sin(G.CORE.az) * Math.cos(G.CORE.el), Math.sin(G.CORE.el), -Math.cos(G.CORE.az) * Math.cos(G.CORE.el)).normalize(), rt = V3(0, 1, 0).cross(C).negate().normalize(), up = rt.clone().cross(C).normalize(), T = rt.clone().multiplyScalar(-Math.cos(.80)).addScaledVector(up, Math.sin(.80)).normalize(), P = C.clone().cross(T).normalize();
G.bakeSky = (r, size) => {
  const v = a => `vec3(${a.x.toFixed(5)},${a.y.toFixed(5)},${a.z.toFixed(5)})`; const t = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const m = G.fsMat(/* glsl */`
  float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fb(vec3 p,int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ s+=a*n3(p); n+=a; a*=.52; p=p*2.03+vec3(17.1,9.2,5.7); } return s/n; }
  void main(){ vec2 q=(vUv-.5)/${SKS}; float r2=dot(q,q); vec3 d=vec3(2.*q.x,1.-r2,2.*q.y)/(1.+r2); float el=d.y; vec3 p=d+20.;
    float x=dot(d,${v(C)}),y=dot(d,${v(T)}),z=dot(d,${v(P)}); float l=atan(y,x),b=asin(clamp(z,-1.,1.)); vec3 g=vec3(l,b,0.)*1.; vec3 w=vec3(fb(p*3.,4),fb(p*3.+7.,4),0.)-.5; 
    float cf=exp(-pow(l/.62,2.)),bw=b+w.x*.10; float wd=.115+.085*cf+.03*w.y; float band=exp(-pow(abs(bw)/wd,1.7)),wide=exp(-pow(abs(b)/.34,1.5)); float c1=fb(p*8.+w*2.,6),c2=fb(p*21.,5);
    float glow=band*(.26+1.05*cf+.10*exp(-l*l*.35))*(.35+1.25*smoothstep(.30,.72,c1))*(.72+.55*c2)+wide*.050*(.6+.8*c1);
    float bulge=exp(-(l*l/.045+bw*bw/.0075))*.60+exp(-(l*l/.16+bw*bw/.018))*.55; glow+=bulge*(.30+1.05*smoothstep(.36,.66,c1))*(.55+.8*c2);
    // dust: filaments hugging the plane, the great rift climbing away from the core
    vec3 s=vec3(l*4.2,bw*11.,3.)+w*2.4; float f1=1.-abs(fb(s+11.,6)*2.-1.),f2=fb(p*12.+w*5.,6),f3=1.-abs(fb(p*17.+w*4.,5)*2.-1.); float rift=exp(-pow((bw-.022-.018*sin(l*5.))/(.034+.030*smoothstep(0.,.8,l)),2.)); float du=smoothstep(.60,.90,f1*.62+f2*.34+rift*.34)*exp(-pow(b/.17,2.))+.55*smoothstep(.80,.97,f3+rift*.10)*exp(-pow(b/.13,2.)); float f4=1.-abs(fb(p*34.+w*6.,5)*2.-1.); du+=.50*smoothstep(.74,.96,f4)*smoothstep(.42,.62,fb(p*6.+40.,4)+.15*cf)*exp(-pow(b/.12,2.)); float ext=exp(-du*2.9); vec3 red=pow(vec3(ext),vec3(.72,1.,1.22));
    vec3 col=mix(vec3(.20,.36,.80),vec3(.58,.50,.90),smoothstep(.08,.55,cf*band)); col=mix(col,vec3(1.06,.90,.86),smoothstep(.25,1.05,bulge+cf*band*.35)); vec3 c=col*glow*red*.70; c/=1.+dot(c,vec3(.33))*.75;
    float neb=smoothstep(.70,.86,fb(p*26.+3.,4))*band*(.25+cf); c+=vec3(.90,.16,.42)*neb*.20*ext; c+=vec3(.12,.30,.75)*pow(fb(p*4.+31.,5),3.)*.16*wide;
    // unresolved star dust, one grain per texel, packed along the plane
    vec2 px=floor(vUv*${size}.); vec3 h=fract(sin(vec3(dot(px,vec2(12.989,78.233)),dot(px,vec2(39.346,11.135)),dot(px,vec2(73.156,52.235))))*43758.5453); float gr=pow(h.x,34.)*(.06+1.5*band*ext+.35*wide); c+=mix(vec3(.75,.86,1.2),vec3(1.2,.95,.75),h.y)*gr*.85;
    // sky background: indigo overhead, teal lower down, green airglow bands above the horizon
    float ag=exp(-pow((el-.13)/.15,2.)); c+=mix(vec3(.0060,.0270,.0420),vec3(.0055,.0125,.0390),smoothstep(.05,.75,el)); c+=vec3(.0110,.0500,.0200)*ag*(.30+1.2*fb(vec3(p.xz*2.2,el*9.),4)); c+=vec3(.016,.030,.030)*exp(-max(el,0.)*16.);
    gl_FragColor=vec4(max(c,0.),1.); }`);
  G.fsMesh.material = m; t.scissorTest = true; const k = 4, s = size / k; for (let i = 0; i < k * k; i++) { t.scissor.set((i % k) * s, (i / k | 0) * s, s, s); r.setRenderTarget(t); t.texture.generateMipmaps = i === k * k - 1; r.render(G.fsScene, G.fsCam); } t.scissorTest = false; r.setRenderTarget(null); m.dispose(); G.U.tSky.value = t.texture;
};

// star points: positions on the unit dome, power-law brightness, blackbody tints, crowded towards the galactic plane
G.stars = () => {
  let sd = 20251; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, N = 10500, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), v = V3(), gs = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R());
  for (let i = 0; i < N; i++) { do { if (i < N * .42) { const l = R() < .4 ? gs() * .5 : R() * 6.2832, b = gs() * .13; v.copy(C).multiplyScalar(Math.cos(l) * Math.cos(b)).addScaledVector(T, Math.sin(l) * Math.cos(b)).addScaledVector(P, Math.sin(b)); } else { const y = R(), a = R() * 6.2832, q = Math.sqrt(1 - y * y); v.set(Math.cos(a) * q, y, Math.sin(a) * q); } } while (v.y < .015);
    pos.set([v.x, v.y, v.z], i * 3); const m = Math.min(Math.pow(R() + 1e-4, -.62) * .075, 7), t = R(); const c = t < .30 ? [.62, .78, 1.25] : t < .72 ? [.92, .97, 1.08] : t < .90 ? [1.12, .98, .78] : [1.25, .78, .50]; col.set([c[0] * m, c[1] * m, c[2] * m, R()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(col, 4));
  const m = new THREE.ShaderMaterial({ uniforms: { ...G.U, uPxS: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: GL.commonV + GL.skyV + `attribute vec4 aS; uniform float uPxS; varying vec3 vC; varying float vG; void main(){ vec3 d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*100.,1.); gl_Position=p.xyww; gl_Position.z*=.99999; float az=atan(d.x,-d.z),top=skyTop(az); float L=max(aS.x,max(aS.y,aS.z)); float k=uSkyP.x*smoothstep(top+.002,top+.010,d.y)*mix(.35,1.,smoothstep(.0,.22,d.y))*exp(-uSkyP.z/max(d.y,.012)); if(uSkyP.y>.01){ float ds; k*=1.-cloudA(d,ds); }
      k*=1.+.22*sin(uTime*(3.+5.*aS.w)+aS.w*90.)*smoothstep(.55,.05,d.y); float s=(1.55+1.05*sqrt(min(L,5.)))*uPxS; float m=max(s,1.9); vG=smoothstep(1.4,4.5,L); gl_PointSize=min(m*(1.+2.6*vG),40.); vC=aS.rgb*k*(s*s)/(m*m); if(k<.004||p.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: `precision highp float; varying vec3 vC; varying float vG; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; float s=mix(1.,3.6,vG); float core=exp(-r*r*s*s*2.6),halo=vG*pow(1.-r,3.)*.10; gl_FragColor=vec4(vC*(core+halo),1.); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; return p; };
}
