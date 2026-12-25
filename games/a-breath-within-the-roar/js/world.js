'use strict';
// Endless track, road + scenery shaders, props, signs, traffic, sky, light points.
G.ROUTES = {
  highway: { id: 0, name: 'Night highway', bike: 'sport', dash: 0, livery: [.012, .12, .42], screenTint: .90, innerTint: .93, dashRefl: .012, phone: true,
    glove: { main: [.022, .022, .025], palm: [.012, .012, .013], armor: [.03, .03, .034], cuff: [.02, .02, .023], sleeve: [.018, .018, .021], sleeveT: 2 },
    xMin: -9.0, xMax: 10.9, start: 1.85, lanes: [-5.55, -1.85, 1.85, 5.55], len: 15, head: .16, beam: 2.3, headCol: [.55, .82, 1], lamp: { h: 14, x: [-31, 14.5], col: [.86, .98, 1], p: 330 } },
  boulevard: { id: 1, name: 'Sodium boulevard', bike: 'sport', dash: 1, livery: [.02, .03, .30], screenTint: .30, innerTint: .45, dashRefl: 1, phone: false,
    glove: { main: [.022, .021, .021], palm: [.012, .012, .012], armor: [.05, .05, .055], cuff: [.03, .03, .03], sleeve: [.02, .02, .021], sleeveT: 2 },
    xMin: -4.3, xMax: 5.1, start: -1.8, lanes: [-1.8, 1.8], len: 12, head: 1.25, beam: 1.8, headCol: [.68, .84, 1.12], lamp: { h: 9, x: [-7.2, 9], col: [1, .52, .24], p: 420 } },
  mountain: { id: 2, name: 'Mountain pass', bike: 'naked', dash: 2, livery: [.55, .57, .6], screenTint: .3, dashRefl: 0, phone: false,
    glove: { main: [.60, .012, .018], palm: [.02, .02, .022], armor: [.018, .018, .02], cuff: [.40, .010, .014], sleeve: [.014, .014, .017], sleeveT: 8 },
    xMin: -3.5, xMax: 3.5, start: 1.7, lanes: [1.75], len: 11, head: 1.0, beam: 1.5, headCol: [.85, .93, 1.05], lamp: { h: 9, x: [-7, 9], col: [0, 0, 0], p: 0 } },
};
{
const CH = 100, ST = 4, RW = CH / ST + 1;
class Track {
  constructor(route) { this.r = route; this.seed = 777 + route.id * 991; this.x = [0]; this.y = [0]; this.z = [0]; this.h = [0]; this.k = [0]; this.base = 0; this.kt = 0; this.seg = 50; this.sl = 0; this.slt = 0; this.extend(520); }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; } // its own dice: the same road for everyone, however long the ride
  extend(n) { const m = this.r.id === 2, hi = this.r.id === 0; while (this.base + this.x.length <= n) { const i = this.x.length - 1, idx = this.base + i; if (--this.seg <= 0) {
      const H = this.h[i]; let s = this.rnd() < .5 ? -1 : 1; if (Math.abs(H) > (m ? .45 : .25)) s = -Math.sign(H);
      if (m) { const str = this.rnd() < .28; this.kt = str ? 0 : s / lerp(75, 330, Math.pow(this.rnd(), 1.4)); this.seg = str ? 14 + this.rnd() * 24 | 0 : Math.min(14 + this.rnd() * 26, .95 / Math.abs(this.kt) / ST + 4) | 0; this.slt = (this.rnd() - .5) * .10 - clamp(this.y[i] / 210, -.07, .07); }
      else { this.kt = this.rnd() < .35 ? 0 : s / lerp(hi ? 1100 : 600, 4200, this.rnd()); this.seg = 50 + this.rnd() * 90 | 0; } }
    const kk = lerp(this.k[i], this.kt, m ? .13 : .05); this.sl = lerp(this.sl, this.slt, .05); const h = this.h[i] + kk * ST;
    this.x.push(this.x[i] + Math.sin(h) * ST); this.z.push(this.z[i] - Math.cos(h) * ST); this.y.push(this.y[i] + (m && idx > 40 ? this.sl * ST : 0)); this.h.push(h); this.k.push(kk); } }
  trim(n) { const c = n - this.base; if (c > 200) { for (const a of [this.x, this.y, this.z, this.h, this.k]) a.splice(0, c); this.base = n; } }
  at(s, lx = 0, o = {}) { const q = s / ST - this.base, i = clamp(Math.floor(q), 0, this.x.length - 2), t = q - i; const h = lerp(this.h[i], this.h[i + 1], t); o.h = h; o.k = lerp(this.k[i], this.k[i + 1], t); o.x = lerp(this.x[i], this.x[i + 1], t) + Math.cos(h) * lx; o.y = lerp(this.y[i], this.y[i + 1], t); o.z = lerp(this.z[i], this.z[i + 1], t) + Math.sin(h) * lx; o.sl = (this.y[i + 1] - this.y[i]) / ST; return o; }
}
G.Track = Track;

// ---------------- shaders ----------------
const LAMPS_ROAD = /* glsl */`
vec3 lampsRoad(vec3 p,vec3 N,vec3 V,vec3 alb,float rg,vec3 F0,float sh){ // endless periodic street lamps evaluated in road space; p=(x,y,s)
  vec3 c=vec3(0); float k0=floor(p.z/uLampSp);
  for(int i=0;i<2;i++) for(int k=-1;k<=1;k++){ float kk=k0+float(k); vec3 d=vec3((i==0?uLampX.x:uLampX.y)-p.x,uLampH-p.y,-((kk+.5)*uLampSp-p.z)); float r2=dot(d,d); vec3 L=d*inversesqrt(r2);
    float e=uLampI[int(mod(kk+40.,20.))]*lampCut(L.y)/r2; c+=e*brdf(N,V,L,alb,rg,F0); }
  return c*uLampCol*sh; }`;
const CHUNK_VS = /* glsl */`
attribute vec2 aR,aH; attribute float aM; varying vec3 vW,vN,vPr; varying vec2 vH; varying float vM; varying vec3 vL;
#ifdef USE_INSTANCING
attribute vec4 iR;
#endif
void main(){ vM=aM; vL=position;
#ifdef USE_INSTANCING
  vec3 ip=position; if(aM>9.5&&aM<10.5) ip+=normal*min(length((modelMatrix*instanceMatrix[3]).xyz-cameraPosition)*.00075,.16); vec4 lp=instanceMatrix*vec4(ip,1.); vN=normalize(mat3(instanceMatrix)*normal); vH=iR.zw; vec3 d=rot3(lp.xyz-instanceMatrix[3].xyz,vH); vPr=vec3(iR.x+d.x,d.y,iR.y-d.z); vec4 w=modelMatrix*lp;
#else
  vN=normal; vH=aH; vPr=vec3(aR.x,position.y,aR.y); vec4 w=modelMatrix*vec4(position,1.);
#endif
  vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const ROAD_FS = GL.common + LAMPS_ROAD + /* glsl */`
varying vec3 vW,vN,vPr; varying vec2 vH; varying float vM; varying vec3 vL;
uniform sampler2D tRefl,tCaus; uniform mat4 uReflM; uniform float uReflOn;
float ln(float x,float c,float w,float f){ return smoothstep(w+f,max(w-f,0.),abs(x-c))*min(1.,w/max(f,1e-4)*1.6); } // analytic AA line
float dash(float s,float per,float on,float f){ float q=abs(mod(s,per)-per*.5); return mix(smoothstep(on*.5+f,on*.5-f,q),on/per,smoothstep(per*.2,per*.7,f)); }
void main(){
  float x=vPr.x,s=vPr.z; vec3 dv=cameraPosition-vW; float dist=length(dv); vec3 V=rot3(dv/dist,vH);
  float fx=fwidth(x)*.75+.004,fs=fwidth(s)*.75+uStreak*.5; int rt=int(uRoute+.5);
  // asphalt micro-surface; fades to along-track streaks as shutter travel grows
  float st=smoothstep(.10,.75,uStreak); vec4 a=texture2D(tAsph,vec2(x,s)*.5); vec4 b=texture2D(tAsph,vec2(x*.43,s*.0125)+.31); a=mix(a,b,st*.82); vec2 n2=(a.xy*2.-1.)*(1.-.45*st);
  vec4 m1=texture2D(tNoise,vec2(x*.05,s*.0125)),m2=texture2D(tNoise,vec2(x*.23,s*.05)+.4);
  float tone=.62+.55*m1.r+.35*(m2.g-.5)+.55*(a.w-.5);
  vec3 alb=(rt==2?vec3(.185,.208,.222):rt==1?vec3(.085,.078,.073):vec3(.060,.063,.066))*mix(tone,.86,rt==2?st*.62:st*.25); float rg=a.z;
  // polished wheel tracks, oil stripe, construction seams, sealed cracks
  float lw=rt==0?3.7:rt==1?3.6:3.4; float lx=abs(fract(x/lw+(rt==1?.0:.0))-.5)*lw; float trk=exp(-pow((lx-.85)/.32,2.)); alb*=1.-.13*trk; rg-=.07*trk; alb*=1.-.16*exp(-lx*lx*5.)*(1.-m2.r);
  float seam=ln(abs(fract(x/lw)-.5)*lw,.5*lw-.05,.018,fx)*step(.42,m1.g); alb*=1.-.5*seam;
  float cr=(rt==2?.35:1.)*smoothstep(.020,.006,texture2D(tNoise,vec2(x*.045,s*.02)).a)*smoothstep(.52,.62,m1.r); alb*=1.-.55*cr; rg=mix(rg,.35,cr);
  if(rt==2){ float cs=smoothstep(.05+fx,.0,abs(x+.12+.25*(m1.g-.5))); alb*=1.+.25*cs; }
  float patchM=step(.86,h12(vec2(floor(x/lw+.5),floor(s/25.)))); alb*=1.-.22*patchM;
  // seams across the road, at the same places the suspension feels them (G.JOINTS)
  { float per=rt==0?25.:rt==1?50.:125.,jn=0.; for(int i=0;i<3;i++){ if((rt==0&&i>0)||(rt==1&&i>1)) break; float at=rt==0?0.:rt==1?(i==0?20.:23.):(i==0?15.:i==1?62.:88.); float d=abs(mod(s-at+per*.5,per)-per*.5+(rt==0?0.:.10*(texture2D(tNoise,vec2(x*.21,at*.1)).r-.5))); jn=max(jn,smoothstep(.035+fs,max(.020-fs,0.),d)*min(1.,.05/max(fs,.01))); } alb*=1.-.62*jn; rg=mix(rg,.40,jn); }
  // markings
  float w=0.,y=0.; float wear=smoothstep(.18,.55,m2.r*.6+a.w*.6);
  if(rt==0){ w=ln(x,-7.4,.075,fx); y=ln(x,7.4,.085,fx); float dd=dash(s,12.5,4.5,fs); w+=(ln(x,-3.7,.07,fx)+ln(x,3.7,.07,fx))*dd; w+=(ln(x,-.14,.055,fx)+ln(x,.14,.055,fx))*dd;
    float as=mod(s,250.)-40.; float lc=x-1.85; if(as>0.&&as<7.){ float sh=step(as,4.6)*ln(lc,0.,.10,fx)+step(4.4,as)*smoothstep(fx,0.,abs(lc)-(7.-as)*.22); w+=sat(sh); }
    if(abs(x)>9.) alb*=.86; }
  else if(rt==1){ w=ln(x,-3.75,.09,fx)+ln(x,3.75,.075,fx); w+=ln(x,0.,.06,fx)*dash(s,10.,3.5,fs); }
  else { w=ln(x,-3.32,.085,fx)+ln(x,3.32,.085,fx); float e=smoothstep(3.5,3.95,abs(x)+(m2.r-.5)*.7); alb=mix(alb,vec3(.22,.21,.19)*(.5+m2.g),e*.75); rg=mix(rg,.95,e); }
  w=sat(w)*wear; y=sat(y)*wear; float pm=max(w,y); alb=mix(alb,mix(vec3(.66,.68,.69),vec3(.66,.52,.10),y),pm*.92); rg=mix(rg,.55,pm); n2*=1.-.6*pm;
  // ---- water film, puddles (G.puddle is the same sum), simulated ripples ----
  float nm=texture2D(tNoise,vec2(x*.085+s*.007,s*.019-x*.01)+.17).r+.34*(texture2D(tNoise,vec2(s*.003,.31)).g-.5)+.10*trk*step(.5,1.-pm)+.10*smoothstep(5.,9.,abs(x)); float pud=smoothstep(.54,.68,nm)*uWet, wet=uWet*(.62+.38*pud);
  vec3 cs=texture2D(tCaus,vec2(x,s)/8.).rgb; float near=smoothstep(45.,6.,dist); vec2 rn=(cs.xy*2.-1.)*near;
  alb*=mix(1.,.42,wet*(1.-pm*.4)); float rgw=mix(mix(rg,.30,wet),.045,pud*.9);
  vec3 N=normalize(vec3(-n2.x*.9*(1.-pud*.93)*(1.-wet*.35)+rn.x*pud*.55,1.,n2.y*.9*(1.-pud*.93)*(1.-wet*.35)+rn.y*pud*.55));
  vec3 F0=vec3(mix(.035,.02,wet)); vec3 Nw=vec3(N.x*vH.y-N.z*vH.x,N.y,N.x*vH.x+N.z*vH.y);
  // ---- light ----
  float sh=1.; if(dist<14.) sh=shadowPCSS(vW,vec3(0,1,0));
  float ao=mix(1.,a.w,.55*(1.-st)); for(int i=0;i<6;i++){ vec3 r=vW-uCarP[i].xyz; vec2 f=uCarD[i].xy; vec2 q=abs(vec2(dot(r.xz,vec2(-f.y,f.x)),dot(r.xz,f)))-vec2(uCarD[i].w>1.5?.06:.72,uCarD[i].z-.35); float d=length(max(q,0.))+min(max(q.x,q.y),0.); ao*=mix(.10,1.,smoothstep(-.35,.75,d)); }
  float caustic=1.+pud*near*(cs.z-1.)*1.35; // light focused through the rippled puddle surface onto the bitumen
  vec3 irr=lampsRoad(vPr,N,V,alb,rgw,F0,mix(1.,sh,uDay>.5?0.:uKeySh*.8));
  vec3 hd=vW-uHeadPos,hq=uHeadM*hd; float he=uBeamI>0.&&dot(hd,hd)<40000.?beam(hq):0.; vec3 hl=uHeadCol*uBeamI*he*max(-hd.y,0.)*inversesqrt(dot(hd,hd)+.01)*2.*(.78+.44*smoothstep(.3,.7,texture2D(tNoise,vec2(hq.x,-hq.y)/max(-hq.z,.6)*vec2(.35,.5)).r)); vec3 c=(irr+alb*hl)*caustic;
  c+=uKeyCol*sh*(brdf(N,V,rot3(uKeyDir,vH),alb,rgw,F0))*caustic;
  c+=w*uHeadCol*uBeamI*min(he,14.)*.13; // glass beads in the paint throw the light straight back to the lamp, so lines still shine where the tarmac has gone dark
  c+=alb*(ambient(N)+carSpill(vW,N)*3.2)*ao; c*=mix(1.,ao,.6);
  float nv=max(dot(N,V),0.); float F=.02+.98*pow(1.-nv,5.);
  // low-angle asphalt sheen towards lit sky
  c+=(uSkyHor*.55)*F*(1.-rgw)*(1.-wet)*.5;
  if(wet>.02){ // ---- planar reflection, stretched by film roughness, broken by ripple normals ----
    vec4 q=uReflM*vec4(vW,1.); vec2 uv=q.xy/q.w; vec2 off=vec2(Nw.x*.05,N.z*.10+n2.y*.02); float sp=mix(.075,.010,pud)*(.35+.65*sat(12./dist)),j=ign(gl_FragCoord.xy); vec3 r=vec3(0);
    for(int i=0;i<6;i++){ float t=(float(i)+j)/6.; vec2 u2=uv+off+vec2(n2.x*.012*(1.-pud),(t-.35)*sp); r+=texture2D(tRefl,clamp(u2,.002,.998)).rgb*(1.-t*.5); }
    r/=4.5; r=mix(uSkyHor*.8,r,uReflOn); float fw=mix(.13,1.,pow(1.-nv,2.0))*mix(.62,1.,pud); c=mix(c,c*.8+r*(F*.8+fw*.42),wet); }
  c=fogP(c,vW,dist); gl_FragColor=vec4(c,1.); }`;
const SCN_FS = GL.common + LAMPS_ROAD + /* glsl */`
varying vec3 vW,vN,vPr; varying vec2 vH; varying float vM; varying vec3 vL; uniform float uLampOnly;
vec3 tri(sampler2D t,vec3 p,vec3 w){ return texture2D(t,p.zy).xyz*w.x+texture2D(t,p.xz).xyz*w.y+texture2D(t,p.xy).xyz*w.z; }
void main(){
  if(uLampOnly>.5&&vPr.y<.03) discard; // mirrored pass: drop everything below the road plane
  int m=int(vM+.5); vec3 N=normalize(vN); vec3 dv=cameraPosition-vW; float dist=length(dv); vec3 V=dv/dist; if(m==5){ if(N.y<0.) N=-N; } else if(m<=6){ if(dot(N,V)<0.) N=-N; } else if(!gl_FrontFacing&&m!=11) N=-N; vec3 Nr=rot3(N,vH),Vr=rot3(V,vH);
  vec3 p=vec3(vPr.x,vPr.y,vPr.z); vec3 w=pow(abs(Nr),vec3(4.)); w/=w.x+w.y+w.z; float st=smoothstep(.15,1.,uStreak);
  vec3 ps=vec3(p.x,p.y,p.z*mix(1.,.06,st*step(m==5?.0:1.,1.)));
  vec3 alb=vec3(.1),emi=vec3(0),sssC=vec3(0); float rg=.9,me=0.,ao=1.,bump=0.; vec4 n=texture2D(tNoise,vec2(p.z*.02,p.x*.05+p.y*.05)); vec3 rk=vec3(.5,.5,.5);
  if(m==0){ alb=mix(vec3(.030,.034,.018),vec3(.06,.05,.035),n.r)*(.6+.8*texture2D(tNoise,p.xz*.31).g); bump=.5; rk=tri(tRock,ps*.25,w); }
  else if(m==1){ // cast concrete barrier: panel joints, streak stains, scuffs
    float j=abs(mod(p.z,4.)-2.); alb=vec3(.27,.42,.44)*(.62+.5*n.r)*(.8+.35*texture2D(tNoise,vec2(p.z*.11,p.y*.45)).g); alb*=1.-.75*smoothstep(.03+uStreak*.4,.0,2.-j)*(1.-st*.8); alb*=mix(.55,1.,smoothstep(.0,.35,p.y)); bump=.25; rk=tri(tRock,ps*.6,w); }
  else if(m==2||m==10){ alb=(m==10?vec3(.12,.125,.13):vec3(.42,.43,.44))*(.7+.4*n.g); me=m==10?0.:.85; rg=m==10?1.:.48; }
  else if(m==3){ alb=vec3(.27,.27,.26)*(.55+.7*n.r); bump=.3; rk=tri(tRock,ps*.7,w); }
  else if(m==4){ float g=texture2D(tNoise,vec2(ps.z*.6,p.x*2.4)).b; alb=mix(vec3(.030,.055,.014),vec3(.085,.085,.028),n.r)*(.55+.8*g); bump=.9; rk=tri(tRock,ps*.5,w); sssC=alb*.8; }
  else if(m==5||m==13){ // alpine ground: verge gravel, olive turf, limestone, snow
    rk=tri(tRock,ps*.045,w)*.55+tri(tRock,ps*.21,w)*.45; float hN=texture2D(tNoise,p.xz*.012).r,h2=texture2D(tNoise,ps.xz*.09).g; float d=abs(p.x)-3.9; float slope=1.-Nr.y;
    vec3 turf=mix(vec3(.265,.205,.040),vec3(.105,.105,.028),smoothstep(.3,.7,hN+.5*(h2-.5))); turf*=.55+.9*texture2D(tNoise,ps.xz*.55).g; vec3 stone=mix(vec3(.36,.355,.345),vec3(.50,.40,.28),smoothstep(.45,.75,hN))*(.35+1.0*rk.z); vec3 grav=vec3(.52,.50,.46)*(.45+.9*texture2D(tNoise,ps.xz*.8).r);
    float rMask=m==13?1.:smoothstep(.24,.46,slope+.30*(h2-.5)+.18*(hN-.5)); alb=mix(turf,stone,rMask); rg=.92; alb=mix(grav,alb,smoothstep(.7,2.6,d+2.*(h2-.5))+(m==13?1.:0.)*1.); 
    float sn=smoothstep(.60,.66,hN*.62+h2*.42+.05*Nr.y)*smoothstep(1.6,4.,d)*smoothstep(.55,.35,slope); vec3 snow=vec3(.80,.86,.92); alb=mix(alb,snow,sn); rg=mix(rg,.55,sn); sssC=mix(turf*.5*(1.-rMask),vec3(.42,.62,.80),sn); bump=mix(1.5,.35,sn); ao=mix(.45+.75*rk.z,1.,sn*.7); }
  else if(m==6){ alb=vec3(.050,.051,.053)*(.7+.6*n.r); float ds=smoothstep(3.5,3.,mod(p.z,12.5)); float q=p.x+10.8; alb=mix(alb,vec3(.5),smoothstep(.14,.08,min(abs(q+3.8),abs(q+7.6)))*ds*.8); rg=mix(.75,.25,uWet); }
  else if(m==11){ float g=texture2D(tNoise,vL.xy*.9+vL.z*.7).b,h=texture2D(tNoise,vL.xz*1.3+vL.y).g; if(abs(dot(N,V))<.30&&g>.52&&dist<120.) discard; float olive=h12(floor(iRv())); 
    alb=mix(vec3(.018,.034,.013),vec3(.042,.050,.018),h)*(.5+.9*g)*(uRoute>1.5?.62:1.); N=normalize(N+(vec3(g,h,texture2D(tNoise,vL.yz).b)-.5)*1.5); sssC=alb*vec3(1.6,1.9,.7); ao=.45+.55*sat(vL.y*.4); }
  else if(m==12){ float g=texture2D(tNoise,vec2(vL.x*2.+vL.z*2.,vL.y*.35)).g; alb=vec3(.105,.082,.060)*(.4+1.1*g); N=normalize(N+(g-.5)*vec3(.8,0,.8)); }
  else if(m==14){ float I=uLampI[int(mod(floor(p.z/uLampSp)+40.,20.))]; emi=uLampCol*I*.030; alb=vec3(.3); }
  else if(m==15){ alb=vec3(.12,.105,.09); vec2 c=floor(vec2(vL.x+vL.z,vL.y)/vec2(2.4,2.8)),f=fract(vec2(vL.x+vL.z,vL.y)/vec2(2.4,2.8)); float on=step(.60,h12(c+floor(vPr.z/20.))); float wd=step(.28,f.x)*step(f.x,.72)*step(.32,f.y)*step(f.y,.78)*step(abs(N.y),.5); emi=vec3(1.,.62,.28)*wd*on*.8; }
  else if(m==18){ vec2 q=vec2(vL.z,vL.y); float sh=step(.12,fract(q.x*.42))*step(.10,fract(q.y*.9)); float g=h12(floor(q*vec2(3.2,3.6))); emi=mix(vec3(.9,.96,1.),vec3(1.,.72,.40),step(.55,g))*(.35+1.3*g*g)*sh*(1.-uDay)*1.5+vec3(.30,.34,.36)*(1.-uDay); alb=vec3(.3); } // lit shop front
  else if(m==23){ alb=vec3(.4); emi=vec3(1.,.94,.82)*2.4*(1.-uDay); }
  else if(m==19){ alb=vec3(.075); float q=exp(-abs(vL.x-13.)*.22)*smoothstep(9.,5.,abs(vL.z)); emi=vec3(1.,.90,.74)*q*.085*(.6+.8*n.r)*(1.-uDay); }
  else if(m==20){ float g=texture2D(tNoise,vec2(vL.y*1.7,atan(vL.x,vL.z)*.4)).g; alb=vec3(.16,.13,.10)*(.5+.9*g)*(.75+.4*step(.5,fract(vL.y*3.2))); } // palm trunk rings
  else if(m==21){ alb=vec3(.035,.060,.022)*(.6+.8*texture2D(tNoise,vL.xz*.8).g); sssC=alb*vec3(1.4,1.8,.7); rg=.5; }
  else if(m==22){ rk=tri(tRock,ps*.030,w)*.6+tri(tRock,ps*.13,w)*.4; float hN=texture2D(tNoise,p.xz*.010).r,h2=texture2D(tNoise,p.xz*.05).g; alb=vec3(.10,.10,.105)*(.35+1.1*rk.z); float sn=smoothstep(.50,.60,hN*.5+h2*.42+.12*rk.z+.0016*vL.y)*smoothstep(.25,.62,Nr.y); alb=mix(alb,vec3(.80,.87,.95),sn); sssC=vec3(.42,.62,.80)*sn; bump=mix(1.8,.4,sn); ao=.5+.6*rk.z; } // island: bare rock, snow in the gullies
  else if(m==16){ alb=vec3(.7); emi=vec3(0); rg=.4; } // reflector post
  else if(m==17){ alb=vec3(.75,.12,.02); }
  if(bump>0.){ vec3 t=(rk-.5)*bump; vec3 T=normalize(cross(Nr,vec3(0,0,1)+Nr.yzx*.01)); Nr=normalize(Nr+T*t.x*2.+cross(Nr,T)*t.y*2.); N=normalize(vec3(Nr.x*vH.y-Nr.z*vH.x,Nr.y,Nr.x*vH.x+Nr.z*vH.y)); } else Nr=rot3(N,vH);
  alb*=mix(1.,.55,uWet*(1.-me)); rg=mix(rg,rg*.5,uWet); vec3 F0=mix(vec3(.04),alb,me),dif=alb*(1.-me);
  vec3 c=lampsRoad(vPr,Nr,Vr,dif,rg,F0,1.); vec3 L; vec3 hl=headLight(vW,N,L); c+=dif*hl; if(m==2||m==10||m==16||m==17) c+=hl*(m>=16?1.6*smoothstep(2.,10.,length(vW-uHeadPos)):.10);
  float sh=dist<13.?shadowPCSS(vW,N):1.; c+=uKeyCol*sh*brdf(N,V,uKeyDir,dif,rg,F0)*mix(1.,ao,.5);
  // translucency (foliage back-light, snow sub-surface glow)
  if(sssC.x+sssC.y>0.){ float bk=sat((dot(N,uKeyDir)+.6)/1.6); c+=sssC*uKeyCol*(bk*bk*.22+pow(sat(dot(V,-uKeyDir)),4.)*.35); c+=sssC*hl*.10; }
  c+=dif*(ambient(N)+carSpill(vW,N))*ao; if(m==1) c+=dif*uLampCol*(.00115+.0011*texture2D(tNoise,vec2(p.z*.004,.3)).r)*(.4+.6*sat(p.y*1.4)); float nv=max(dot(N,V),0.); c+=pow(1.-nv,4.)*uSkyHor*.10*ao; 
  gl_FragColor=vec4(fogP(c,vW,dist)+emi*exp(-dist*uFogD*.8),1.); }`.replace('h12(floor(iRv()))', 'h12(floor(vPr.xz*.2))');
const CAR_VS = /* glsl */`attribute float aM; attribute vec3 iC; attribute vec4 iS; varying vec3 vW,vN,vL,vC; varying vec4 vS; varying float vM; void main(){ vM=aM; vL=position; vC=iC; vS=iS; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(instanceMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
const CAR_FS = GL.common + GL.env + /* glsl */`
varying vec3 vW,vN,vL,vC; varying vec4 vS; varying float vM;
void main(){ int m=int(vM+.5); vec3 N=normalize(vN),dv=cameraPosition-vW; float dist=length(dv); vec3 V=dv/dist; if(!gl_FrontFacing) N=-N; vec3 alb=vC,emi=vec3(0); float rg=.35,ct=1.,ao=mix(.35,1.,smoothstep(.1,.6,vL.y));
  if(m==1){ alb=vec3(.006,.008,.009); rg=.06; } else if(m==2){ alb=vec3(.012); rg=.9; ct=0.; } else if(m==6){ alb=vec3(.35); rg=.3; }
  else if(m==3){ alb=vec3(.25,.004,.004); emi=vec3(1.,.035,.025)*(.9+vS.x*5.)*(1.-uDay*.85); } else if(m==4){ alb=vec3(.8); emi=vec3(1.,.95,.86)*7.*(1.-uDay*.8); }
  else if(m==5){ alb=vec3(.7); emi=vec3(.05)*(1.-uDay); } else if(m==8){ alb=mix(vec3(.50,.52,.53),vC,smoothstep(.02,.0,abs(vL.y-1.7)-.16)); rg=.5; ct=.4; } else if(m==9){ alb=vec3(.4,.15,.01); emi=vec3(1.,.42,.03)*2.2*(1.-uDay); } else if(m==7){ alb=vec3(.4,.15,.01); float bl=step(.5,fract(uTime*1.5)); emi=vec3(1.,.42,.03)*bl*4.*(vL.x<0.?vS.y:vS.z); }
  if(m==0){ float sm=smoothstep(.012,.0,abs(vL.z-.02))+smoothstep(.012,.0,abs(vL.z+.95))+smoothstep(.012,.0,abs(vL.z-.95)); alb*=1.-.6*sat(sm)*step(.35,vL.y)*step(vL.y,1.0); }
  vec3 F0=vec3(.04),c=lampSum(vW,N,V,alb,rg,F0,1.); vec3 L; vec3 hl=headLight(vW,N,L); c+=alb*hl; if(m==3||m==5) c+=hl*alb*1.5; c+=uKeyCol*brdf(N,V,uKeyDir,alb,rg,F0); c+=alb*ambient(N)*ao*.9;
  vec3 R=reflect(-V,N); float F=.04+.96*pow(1.-max(dot(N,V),0.),5.); if(m==1) F=F*.9+.06; c+=(skyRef(R,.08)+lampGlint(vW,R,.10))*F*ct*ao; gl_FragColor=vec4(fogP(c,vW,dist)+emi*exp(-dist*uFogD*.7),clamp(vS.w,.55,1.9)); }`;
const SKY_FS = GL.common + GL.skyF + /* glsl */`
varying vec3 vD; void main(){ gl_FragColor=vec4(fullSky(normalize(vD),0.),1.); }`;
// lake / bay: rippled mirror of the same sky function, stretched vertically by wave slope, Fresnel-weighted over deep water
const WATER_FS = GL.common + GL.skyF + /* glsl */`
varying vec3 vW; uniform vec2 uWO; uniform vec3 uWaterC;
void main(){ vec3 dv=cameraPosition-vW; float dist=length(dv); vec3 V=dv/dist; vec2 p=vW.xz+uWO; float t=uTime;
  vec2 n=(TN(p*.0234375+vec2(t*.010,t*.006)).rg-.5)*1.3+(TN(p*.06640625-vec2(t*.015,-t*.011)).gr-.5)*.9*smoothstep(900.,120.,dist)+(TN(p*.23046875+vec2(t*.03,-t*.02)).rg-.5)*.6*smoothstep(170.,20.,dist);
  float amp=mix(.075,.026,smoothstep(60.,1400.,dist))*(1.+uWet*1.4); vec3 N=normalize(vec3(n.x*amp,1.,n.y*amp)); vec3 R=reflect(-V,N); R.y=abs(R.y)+.003;
  float nv=max(dot(N,V),0.),F=.05+.95*pow(1.-nv,2.8); vec3 s=vec3(0); float w=0.; for(int i=0;i<4;i++){ float k=float(i)/3.; float q=1.-.55*k; s+=fullSky(normalize(R+vec3(n.y*.02*k,k*k*.13+k*.012,n.x*.02*k)),1.5+2.5*k)*q; w+=q; }
  s*=mix(1.45,1.,uDay)/w; float mu=max(dot(normalize(R+vec3(0,.03,0)),uMoonD),0.); s+=uMoonC*uSkyP.y*(1.-uDay)*(pow(mu,500.)*1.6+pow(mu,60.)*.10);
  vec3 c=mix(uWaterC,s,F); gl_FragColor=vec4(fogP(c,vW,dist),1.); }`;
// lights are drawn as soft discs dragged along their own path for as long as the shutter is open
const PT_VS = /* glsl */`attribute vec4 aCol; attribute float aSz,aK; uniform vec3 uMot; uniform vec2 uRes; uniform float uPx,uFogD,uFogGlow; varying vec4 vC; varying vec3 vS; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); float d=length(v.xyz); vec3 m=(viewMatrix*vec4(uMot*aK,0.)).xyz*.5; m*=min(1.,max(-v.z-.4,0.)/max(abs(m.z),1e-5)); vec4 a=projectionMatrix*vec4(v.xyz-m,1.),b=projectionMatrix*vec4(v.xyz+m,1.); v.xyz*=1.-min(.35/d,.2); gl_Position=projectionMatrix*v; float s=aSz*(1.+uFogGlow*.9)*uPx/max(-v.z,.1); float mn=max(s,1.8); float k=min(1.,s*s/(mn*mn)*3.),S=min(mn*3.6*(1.+uFogGlow*.8),300.);
  vec2 q0=a.xy/max(a.w,.01),q1=b.xy/max(b.w,.01),D=(q1-q0)*.5*uRes; float L=length(D),l=min(L,420.); if(v.z>-.5) l=0.; D*=l/max(L,1e-4); if(l>0.&&L<900.) gl_Position.xy=(q0+q1)*.5*gl_Position.w; gl_PointSize=min(S+l,720.); vS=vec3(D.x,-D.y,S)/gl_PointSize; float cs=S*.30; vC=aCol; vC.a*=1.+uFogGlow*1.6; vC.rgb*=k*pow(cs/(cs+l),.85)*exp(-d*uFogD*mix(1.,.62,min(uFogGlow,1.)))/(1.+uFogGlow*.55); }`;
const PT_FS = `precision highp float; varying vec4 vC; varying vec3 vS; void main(){ vec2 p=gl_PointCoord*2.-1.; p-=vS.xy*clamp(dot(p,vS.xy)/max(dot(vS.xy,vS.xy),1e-8),-1.,1.); float r=length(p)/vS.z; if(r>1.) discard; float core=smoothstep(.34,.16,r)*(1.-.35*clamp(vC.a-1.7,0.,1.)),halo=(pow(1.-r,3.)*.16+pow(max(1.-r*1.9,0.),2.)*.30)*vC.a; gl_FragColor=vec4(vC.rgb*(core+halo),1.); }`;
const SIGN_FS = GL.common + `varying vec3 vP,vN; varying vec2 vUv2; uniform sampler2D map; uniform float uE; void main(){ vec4 t=texture2D(map,vUv2); vec3 a=pow(t.rgb,vec3(2.2)); vec3 L; vec3 hl=headLight(vP,normalize(vN),L); float d=length(cameraPosition-vP); vec3 c=a*(uE*(1.-uDay)+hl*2.+ambient(vN)+uKeyCol*.4); if(!gl_FrontFacing) c*=.06; gl_FragColor=vec4(fogP(c,vP,d),1.); }`;

const addM = (g, fn) => { const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = typeof fn === 'function' ? fn(p.getX(i), p.getY(i), p.getZ(i), i) : fn; g.setAttribute('aM', new THREE.BufferAttribute(a, 1)); return g; };
const merge = gs => { const out = new THREE.BufferGeometry(); const P = [], N = [], A = []; for (let g of gs) { if (g.index) g = g.toNonIndexed(); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); A.push(...g.attributes.aM.array); } out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); out.setAttribute('aM', new THREE.Float32BufferAttribute(A, 1)); const n = A.length; out.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); out.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return out; };
const box = (w, h, d, x, y, z, m) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return addM(g, m); };
const cyl = (a, b, h, x, y, z, m, s = 10) => { const g = new THREE.CylinderGeometry(a, b, h, s); g.translate(x, y, z); return addM(g, m); };
const blob = (r, det, amp, f, m, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position, v = V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(); const k = 1 + amp * (fbm(n.x * f + 5, n.y * f + n.z * f * 1.3, 3) + .5 * vnoise(n.z * f * 2, n.x * f * 2)); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y * sy, v.z); } g.computeVertexNormals(); return addM(g, m); };
const PROPS = {
  pole: h => { const a = h > 11 ? 2.6 : 1.8; const arm = new THREE.CylinderGeometry(.045, .06, a + .2, 8); arm.rotateZ(Math.PI / 2 - .08); arm.translate(-a / 2, h + .05, 0); return merge([cyl(.07, .14, h, 0, h / 2, 0, 10), addM(arm, 10), box(.85, .10, .30, -a - .3, h + .13, 0, 10), box(.72, .03, .24, -a - .3, h + .07, 0, 14), cyl(.24, .28, .3, 0, .15, 0, 3)]); },
  bush: () => merge([blob(1, 3, .42, 2.3, 11, .72)]),
  rock: () => merge([blob(1, 2, .5, 1.6, 13, .7)]),
  rail: () => merge([box(.10, .78, .14, 0, .38, 0, 10)]),
  delin: () => merge([box(.10, .95, .05, 0, .47, 0, 16), box(.102, .09, .052, 0, .80, 0, 17)]),
  pine: () => { const gs = [cyl(.05, .20, 3, 0, 1.5, 0, 12, 7)]; for (let t = 0; t < 14; t++) { const y = 1.0 + t * .68, R = 1.9 * Math.pow(1 - t / 14.6, .9) * (t % 2 ? .82 : 1), n = 20; const P = [], ix = []; P.push(0, y + 1.25 - t * .03, 0); for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + t, r = R * (i % 2 ? .55 : 1) * (.8 + .4 * hash(i, t)); P.push(Math.cos(a) * r, y - (i % 2 ? .05 : .42) - .2 * hash(t, i), Math.sin(a) * r); } for (let i = 0; i < n; i++) ix.push(0, 1 + (i + 1) % n, 1 + i); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); const q = g.toNonIndexed(); q.computeVertexNormals(); gs.push(addM(q, 11)); } return merge(gs); },
  bare: () => { const gs = [cyl(.03, .13, 8, 0, 4, 0, 12, 6)]; for (let i = 0; i < 26; i++) { const g = new THREE.CylinderGeometry(.008, .026, 1.5, 4), a = i * 2.4, y = 2.4 + i * .21; g.translate(0, .75, 0); g.rotateZ(1.15 - i * .012); g.rotateY(a); g.scale(1 - i * .02, 1, 1 - i * .02); g.translate(0, y, 0); gs.push(addM(g, 12)); } return merge(gs); },
  tree: () => { const gs = [cyl(.13, .34, 5, 0, 2.5, 0, 12, 8)]; for (const [a, l, t] of [[.5, 3.4, .55], [2.6, 3.2, .60], [4.5, 3.6, .48]]) { const g = new THREE.CylinderGeometry(.05, .13, l, 5); g.translate(0, l / 2, 0); g.rotateZ(t); g.rotateY(a); g.translate(0, 3.6, 0); gs.push(addM(g, 12)); } for (const [x, y, z, r, d] of [[0, 7.6, 0, 2.3, 2], [2.0, 6.5, .7, 1.7, 2], [-1.8, 6.7, -.9, 1.8, 2], [.3, 6.2, -2.0, 1.5, 1], [-.5, 6.0, 2.0, 1.6, 1], [.9, 9.0, .5, 1.4, 1], [-1.1, 8.6, .9, 1.3, 1]]) { const b = blob(r, d, .62, 2.0, 11, .74); b.rotateY(x * 3 + z); b.translate(x, y, z); gs.push(b); } return merge(gs); },
  palm: () => { const gs = []; const P = t => [.55 * t * t, 8.2 * t, 0]; for (let i = 0; i < 9; i++) { const a = P(i / 9), b = P((i + 1.06) / 9), g = new THREE.CylinderGeometry(lerp(.24, .13, (i + 1) / 9), lerp(.25, .14, i / 9), b[1] - a[1], 9); g.rotateZ(-Math.atan2(b[0] - a[0], b[1] - a[1])); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); gs.push(addM(g, 20)); }
    for (let k = 0; k < 17; k++) { const an = k * 2.4, el = lerp(1.15, -.35, k / 16), L = 2.7 + .6 * hash(k, 3), n = 9, V = [], I = []; for (let j = 0; j <= n; j++) { const t = j / n, x = L * t * Math.cos(el * (1 - t * .4)), y = L * t * Math.sin(el) - 1.9 * t * t * (1.1 - el * .3), w = .46 * Math.sin(Math.PI * Math.pow(t, .55) * .97 + .06) * (j % 2 ? .72 : 1); V.push(x, y - w * .45, -w, x, y, 0, x, y - w * .45, w); if (j < n) { const b = j * 3; for (const q of [0, 1]) I.push(b + q, b + q + 3, b + q + 1, b + q + 1, b + q + 3, b + q + 4); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); g.computeVertexNormals(); g.rotateY(an); g.translate(.55, 8.25, 0); gs.push(addM(g, 21)); } return merge(gs); },
  island: () => { const g = new THREE.CircleGeometry(1, 72, 0, Math.PI * 2), P = [], I = [], NR = 30, NA = 84; for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const a = i / NA * Math.PI * 2, r = Math.pow(j / NR, .85), cx = Math.cos(a), cz = Math.sin(a), n = fbm(cx * 1.6 + 7, cz * 1.6 + 2, 3), R = 150 * (1 + .45 * n) * r; const rg = 1 - Math.abs(fbm(cx * 3.4 * (1 + r) + 2, cz * 3.4 * (1 + r) + 8, 4)) * 1.9; const cone = Math.pow(1 - r, 1.25) * 74 + rg * 17 * Math.sin(Math.PI * Math.min(r * 1.05, 1)); const crater = 15 * smooth(.16, .0, r); P.push(cx * R * 1.25, cone - crater - 9 * smooth(.86, 1, r), cz * R); } for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i; I.push(a, a + 1, a + NA + 1, a + 1, a + NA + 2, a + NA + 1); } void g; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); return addM(q, 22); },
  house: () => merge([box(11, 5.6, 9, 0, 2.8, 0, 15), box(11.6, .5, 9.6, 0, 5.8, 0, 3)]),
  tower: () => merge([box(16, 34, 16, 0, 17, 0, 15)]),
};

// car body loft: lower shell + greenhouse
const buildCar = (o) => {
  const gs = []; const loft = (st, ring, mf, cap) => { const P = [], I = [], M = []; const n = ring(st[0]).length; st.forEach((s, j) => ring(s).forEach((q, i) => { P.push(q[0], q[1], s.z); M.push(mf(s, q, i, j)); })); for (let j = 0; j < st.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } if (cap) for (const j of [0, st.length - 1]) { const c = P.length / 3; const r = ring(st[j]); let y = 0; r.forEach(q => y += q[1]); P.push(0, y / n, st[j].z); M.push(0); for (let i = 0; i < n - 1; i++) j ? I.push(c, j * n + i, j * n + i + 1) : I.push(c, i + 1, i); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute('aM', new THREE.Float32BufferAttribute(M, 1)); gs.push(g); };
  loft(o.body.map(b => ({ z: b[0], y0: b[1], y1: b[2], w: b[3] })), s => { const r = []; for (let i = 0; i <= 18; i++) { const a = -Math.PI * .5 + i / 18 * Math.PI, c = Math.cos(a), q = Math.sin(a); void c; } const h = s.y1 - s.y0; return [[-s.w * .86, s.y0], [-s.w * .97, s.y0 + h * .12], [-s.w, s.y0 + h * .45], [-s.w * .975, s.y0 + h * .78], [-s.w * .90, s.y0 + h * .93], [-s.w * .72, s.y1], [0, s.y1 + .025], [s.w * .72, s.y1], [s.w * .90, s.y0 + h * .93], [s.w * .975, s.y0 + h * .78], [s.w, s.y0 + h * .45], [s.w * .97, s.y0 + h * .12], [s.w * .86, s.y0]]; }, () => 0, true);
  loft(o.top.map(b => ({ z: b[0], y0: b[1], y1: b[2], w: b[3], wt: b[4], g: b[5] })), s => [[-s.w, s.y0], [-lerp(s.w, s.wt, .5), lerp(s.y0, s.y1, .5)], [-s.wt, lerp(s.y0, s.y1, .9)], [-s.wt * .86, s.y1], [0, s.y1 + .02], [s.wt * .86, s.y1], [s.wt, lerp(s.y0, s.y1, .9)], [lerp(s.w, s.wt, .5), lerp(s.y0, s.y1, .5)], [s.w, s.y0]], (s, q, i) => s.g ? 1 : (i >= 3 && i <= 5 ? 0 : 1), false);
  for (const z of o.wz) for (const s of [-1, 1]) { const w = new THREE.CylinderGeometry(o.wr, o.wr, .24, 20); w.rotateZ(Math.PI / 2); w.translate(s * (o.hw - .10), o.wr, z); gs.push(addM(w, 2)); const r = new THREE.CylinderGeometry(o.wr * .62, o.wr * .62, .25, 14); r.rotateZ(Math.PI / 2); r.translate(s * (o.hw - .095), o.wr, z); gs.push(addM(r, 6)); const a = new THREE.CircleGeometry(o.wr * 1.22, 18); a.rotateY(s * Math.PI / 2); a.translate(s * (o.hw + .002), o.wr * 1.02, z); gs.push(addM(a, 2)); }
  const zf = o.body[0][0], zr = o.body[o.body.length - 1][0]; for (const s of [-1, 1]) { gs.push(box(.42, o.tl, .06, s * (o.hw - .32), o.ty, zr - .005, 3), box(.40, .13, .06, s * (o.hw - .34), o.hy, zf + .03, 4), box(.10, .10, .05, s * (o.hw - .10), o.ty - .02, zr - .06, 7)); const mi = box(.18, .13, .10, s * (o.hw + .06), o.top[0][1] + .10, o.top[1][0] + .1, 0); gs.push(mi); }
  gs.push(box(o.hw * 1.0, .035, .05, 0, o.ty + .03, zr + .005, 3), box(.50, .12, .03, 0, o.ty - .22, zr + .02, 5), box(o.hw * 1.7, .16, .05, 0, .34, zr + .01, 2), box(o.hw * 1.3, .22, .05, 0, .42, zf - .01, 2));
  if (o.box) { gs.push(box(...o.box, 8)); for (const z of [-1.6, .2, 2, 3.8]) for (const s of [-1, 1]) gs.push(box(.03, .05, .09, s * 1.19, 1.12, z, 9)); for (const s of [-1, 1]) gs.push(box(.10, .10, .04, s * 1.0, 3.5, 4.38, 3)); }
  const m = merge(gs); m.deleteAttribute('aR'); m.deleteAttribute('aH'); return m;
};
const CARS = [
  { body: [[-2.35, .30, .60, .72], [-2.22, .22, .74, .86], [-1.6, .20, .86, .91], [-.95, .20, .95, .92], [.2, .20, .97, .925], [1.5, .20, 1.00, .92], [2.15, .22, 1.02, .88], [2.34, .34, .95, .80]], top: [[-1.05, .93, .95, .80, .74, 1], [-.35, .96, 1.40, .84, .60, 1], [-.1, .97, 1.45, .84, .62, 0], [.75, .98, 1.44, .84, .61, 0], [1.05, .99, 1.38, .82, .59, 1], [1.85, 1.01, 1.03, .76, .66, 1]], wz: [-1.42, 1.40], wr: .33, hw: .925, ty: .82, tl: .12, hy: .66, len: 2.35 },
  { body: [[-2.32, .36, .74, .76], [-2.18, .28, .92, .90], [-1.5, .26, 1.04, .95], [-.85, .26, 1.10, .96], [.4, .26, 1.13, .965], [1.6, .26, 1.14, .96], [2.15, .28, 1.13, .93], [2.32, .40, 1.05, .86]], top: [[-.98, 1.08, 1.10, .84, .80, 1], [-.32, 1.12, 1.62, .88, .66, 1], [-.05, 1.12, 1.69, .88, .68, 0], [1.4, 1.13, 1.68, .88, .67, 0], [1.75, 1.13, 1.62, .86, .65, 1], [2.22, 1.12, 1.14, .82, .76, 1]], wz: [-1.42, 1.40], wr: .37, hw: .965, ty: .98, tl: .20, hy: .84, len: 2.32 },
  { body: [[-4.35, .55, 1.2, .95], [-4.2, .45, 1.5, 1.12], [-2.3, .45, 1.6, 1.15], [-2.2, .6, .95, 1.0], [4.3, .6, .95, 1.0], [4.4, .65, .9, .98]], top: [[-4.15, 1.48, 1.52, 1.08, 1.02, 1], [-3.85, 1.5, 2.5, 1.1, 1.02, 1], [-3.5, 1.5, 2.75, 1.1, 1.05, 0], [-2.35, 1.5, 2.75, 1.1, 1.05, 0], [-2.3, 1.5, 1.55, 1.1, 1.05, 0]], wz: [-3.3, 2.7, 3.75], wr: .48, hw: 1.16, ty: .78, tl: .15, hy: .98, len: 4.4, box: [2.36, 2.55, 6.5, 0, 2.28, 1.12] },
  { body: [[-2.75, .40, .95, .82], [-2.6, .32, 1.15, .96], [-2.0, .30, 1.38, 1.0], [-1.7, .30, 1.42, 1.0], [2.5, .30, 1.42, 1.0], [2.72, .42, 1.40, .98]], top: [[-2.05, 1.36, 1.38, .92, .86, 1], [-1.5, 1.40, 2.10, .96, .80, 1], [-1.2, 1.40, 2.22, .97, .84, 0], [2.6, 1.40, 2.22, .97, .84, 0], [2.71, 1.40, 2.1, .96, .82, 0], [2.72, 1.38, 1.40, .95, .84, 0]], wz: [-1.75, 1.7], wr: .37, hw: 1.0, ty: 1.10, tl: .26, hy: .92, len: 2.74 },
];
const CCOL = [[.55, .57, .58], [.60, .62, .63], [.03, .032, .036], [.16, .17, .18], [.035, .06, .13], [.24, .015, .015], [.30, .31, .32], [.012, .012, .013]];

const signTex = (w, h, bg, lines, fg = '#fff', arrow) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = fg; lines.forEach((l, i) => { x.font = `600 ${l[1]}px "Barlow Condensed","Arial Narrow",Arial,sans-serif`; x.fillText(l[0], 30, l[2]); }); if (arrow) { x.beginPath(); x.moveTo(w - 70, h - 30); x.lineTo(w - 100, h - 74); x.lineTo(w - 80, h - 74); x.lineTo(w - 80, h - 120); x.lineTo(w - 60, h - 120); x.lineTo(w - 60, h - 74); x.lineTo(w - 40, h - 74); x.fill(); } const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; };

// how deep the water stands at x, s: puddles show from .54 up, and are full from .68. The slanted walk through the noise comes round once per kilometre only, and long stretches are wetter or drier.
G.puddle = (x, s, id) => { const lw = [3.7, 3.6, 3.4][id], fr = x / lw, lx = Math.abs(fr - Math.floor(fr) - .5) * lw, trk = Math.exp(-(((lx - .85) / .32) ** 2)); return G.noise(x * .085 + s * .007 + .17, s * .019 - x * .01 + .17) + .34 * (G.noise(s * .003, .31, 1) - .5) + .10 * trk + .10 * smooth(5, 9, Math.abs(x)); };
G.World = class {
  constructor(scene, routeKey, o = {}) {
    this.scene = scene; this.dens = { light: .55, normal: 1, heavy: 1.75 }[o.traffic] || 1; this.wy = [-5.2, null, -40][G.ROUTES[routeKey].id]; this.route = G.ROUTES[routeKey]; this.id = this.route.id; this.track = new Track(this.route);
    this.root = new THREE.Group(); scene.add(this.root); this.disp = [];
    const mk = (fs, un = {}, ex = {}) => { const m = new THREE.ShaderMaterial({ vertexShader: GL.commonV + CHUNK_VS, fragmentShader: fs, uniforms: { ...G.U, ...un }, ...ex }); this.disp.push(m); return m; };
    this.roadMat = mk(ROAD_FS, { tRefl: { value: null }, tCaus: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 } }); this.scnMat = mk(SCN_FS, { uLampOnly: { value: 0 } }, { side: THREE.DoubleSide });
    const lp = this.route.lamp; G.U.uLampH.value = lp.h; G.U.uLampX.value.set(...lp.x); G.U.uLampCol.value.setRGB(...lp.col.map(c => c * lp.p)); G.U.uRoute.value = this.id;
    const I = G.U.uLampI.value; for (let i = 0; i < 20; i++) I[i] = this.id === 1 ? ([1, 1, 1, .9, 1, .0, .8, 1, 1, 1, 1, .9, .0, .0, .9, 1, 1, 1, 1, .8][i]) : this.id === 0 ? .8 + .35 * hash(i, 3) : 0;
    this.buildProps(); this.chunks = []; for (let i = 0; i < this.route.len + 1; i++) this.chunks.push(this.makeChunk());
    this.buildFeatures(); this.sky(); this.water(); this.points(); this.traffic();
    this.chunks.forEach((c, i) => this.fill(c, i - 0)); this.first = 0;
  }
  buildProps() { const P = this.id === 0 ? { pole: [PROPS.pole(14), 4], bush: [PROPS.bush(), 16], tree: [PROPS.tree(), 9], palm: [PROPS.palm(), 5], rail: [PROPS.rail(), 25] } : this.id === 1 ? { pole: [PROPS.pole(9), 4], tree: [PROPS.tree(), 6], palm: [PROPS.palm(), 5], bush: [PROPS.bush(), 8], house: [PROPS.house(), 2] } : { pine: [PROPS.pine(), 80], bare: [PROPS.bare(), 5], rock: [PROPS.rock(), 24], delin: [PROPS.delin(), 4], rail: [PROPS.rail(), 25] }; this.P = P; }
  makeChunk() {
    const c = { g: new THREE.Group(), idx: -1 }; this.root.add(c.g); const hw = this.id === 0 ? [-9.4, 11.0] : this.id === 1 ? [-4.55, 5.35] : [-4.3, 4.3]; c.rx = []; for (let i = 0; i <= 10; i++) c.rx.push(lerp(hw[0], hw[1], i / 10));
    const mkG = (nv, idx) => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['aR', 2], ['aH', 2], ['aM', 1]]) { const a = new THREE.BufferAttribute(new Float32Array(nv * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.setIndex(idx); g.boundingSphere = new THREE.Sphere(V3(), this.id === 2 ? 340 : this.id === 0 ? 600 : 170); return g; };
    const gridI = (nx, ny, o = 0) => { const I = []; for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = o + j * nx + i; I.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx); } return I; };
    c.rg = mkG(11 * RW, gridI(11, RW)); c.road = new THREE.Mesh(c.rg, this.roadMat); c.g.add(c.road);
    c.road.layers.set(1); // road itself is excluded from the mirrored pass
    // profile strips: [x0,y0,x1,y1,material]
    c.str = this.id === 0 ? [[-560, 14, -140, 1.5, 0], [-140, 1.5, -45, -.8, 0], [-45, -.8, -29, -.05, 0], [-29, -.05, -10.3, -.04, 6], [-10.45, 0, -10.2, .28, 1], [-10.2, .28, -10.02, .92, 1], [-10.02, .92, -9.78, .92, 1], [-9.78, .92, -9.6, .28, 1], [-9.6, .28, -9.35, 0, 1], [10.95, 0, 10.98, .13, 3], [10.98, .13, 11.35, .13, 3], [11.35, .13, 13, .02, 4], [13, .02, 17, -.15, 4], [17, -.15, 28, -2.6, 4], [28, -2.6, 41, -6.4, 3], [41, -6.4, 60, -9, 0], [11.52, .44, 11.44, .52, 2], [11.44, .52, 11.55, .60, 2], [11.55, .60, 11.44, .68, 2], [11.44, .68, 11.52, .77, 2]]
      : this.id === 1 ? [[-140, -.4, -15.5, -.1, 0], [-15.5, -.1, -9.8, .02, 6], [-9.8, .02, -9.7, .14, 3], [-9.7, .14, -4.85, .14, 4], [-4.85, .14, -4.6, .14, 3], [-4.6, .14, -4.52, -.02, 3], [5.3, -.02, 5.36, .15, 3], [5.36, .15, 5.7, .15, 3], [5.7, .15, 9.5, .18, 4], [9.5, .18, 22, .3, 0], [22, .3, 140, -.4, 0]]
      : [];
    if (this.id !== 2) { const n = c.str.length * 2 * RW, I = []; c.str.forEach((s, k) => { const q = gridI(2, RW, k * 2 * RW); for (const v of q) I.push(v); }); c.sg = mkG(n, I); }
    else { c.tx = [4.2, 4.9, 5.8, 7, 8.6, 10.8, 13.6, 17.2, 22, 28, 36, 46, 60, 80, 108, 145, 195, 260]; const n = c.tx.length, I = [...gridI(n, RW).map((v, i, a) => v), ...gridI(n, RW, n * RW)]; const rs = 2 * n * RW; // both sides + two guard-rail strips
      for (let k = 0; k < 8; k++) for (const v of gridI(2, RW, rs + k * 2 * RW)) I.push(v); c.sg = mkG(rs + 8 * 2 * RW, I); }
    c.scn = new THREE.Mesh(c.sg, this.scnMat); c.g.add(c.scn);
    c.inst = {}; for (const k in this.P) { const [geo, max] = this.P[k]; const g = geo.clone(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)); const m = new THREE.InstancedMesh(g, this.scnMat, max); m.count = 0; m.frustumCulled = false; c.g.add(m); c.inst[k] = m; } return c;
  }
  hill(s, side) { const n = fbm(s * .0021 + (side > 0 ? 40 : 3), 1.7, 3) * 1.9; return side < 0 ? .30 + .62 * n : -.46 + .50 * n; }
  terr(wx, wz, d, H) { // height above road for true distance d from the road edge
    if (d < 0) return -.22; const a = smooth(.4, 3, d); let h = -.10 + a * (.10 + H * 1.1); const far = Math.max(d - 2, 0); h += H * Math.pow(far, .94) * (H < 0 ? 1.12 : .52); const k = smooth(5, 60, d); h += k * (fbm(wx * .017, wz * .017, 4) * 24 + 7 * (1 - Math.abs(fbm(wx * .03 + 9, wz * .03, 3)) * 2.4)); if (H > .18) { const cl = smooth(.18, .7, H); h += cl * smooth(26, 58, d + 14 * vnoise(wx * .03, wz * .03)) * (46 + 34 * fbm(wx * .02, wz * .02 + 4, 4)); }
    h += fbm(wx * .22, wz * .22, 3) * .9 * smooth(1, 8, d); return Math.max(h, -84); }
  jump(s) { // put the world down around another place on the same road
    const i0 = Math.max(0, Math.floor(s / CH) - 1); if (s / ST - 220 < this.track.base) this.track = new Track(this.route); for (const f of this.feat) { f.idx = -99; f.g.visible = false; } this.nowIdx = i0 + 1;
    this.chunks.forEach((c, i) => this.fill(c, i0 + i)); }
  fill(c, idx) { const keep = _seed; _seed = 1 + (idx + 1) * 7919 % 2147480000; this.build(c, idx); _seed = keep; } // every stretch of roadside is grown from its own number
  build(c, idx) {
    const T = this.track, s0 = idx * CH; T.extend((s0 + CH) / ST + 90); c.idx = idx; const o = T.at(s0); c.o = { x: o.x, y: o.y, z: o.z }; c.g.position.set(o.x, o.y, o.z); const rows = []; for (let j = 0; j < RW; j++) { const q = T.at(s0 + j * ST); rows.push({ x: q.x - o.x, y: q.y - o.y, z: q.z - o.z, s: Math.sin(q.h), c: Math.cos(q.h), h: q.h, k: q.k, ax: q.x, az: q.z, ay: q.y }); }
    const sm = mod(s0, 1000), mid = rows[RW >> 1]; const put = (g, i, r, x, y, sl, nx, ny, nz, m) => { const p = g.attributes; p.position.setXYZ(i, r.x + r.c * x, r.y + y, r.z + r.s * x); p.normal.setXYZ(i, nx, ny, nz); p.aR.setXY(i, x, sl); p.aH.setXY(i, r.s, r.c); p.aM.setX(i, m); };
    rows.forEach((r, j) => c.rx.forEach((x, i) => put(c.rg, j * 11 + i, r, x, 0, sm + j * ST, 0, 1, 0, 0)));
    const strip = (st, base) => st.forEach((q, k) => { const [x0, y0, x1, y1, m] = q; const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1; rows.forEach((r, j) => { const n = -dy / l; for (let e = 0; e < 2; e++) put(c.sg, base + k * 2 * RW + j * 2 + e, r, e ? x1 : x0, e ? y1 : y0, sm + j * ST, n * r.c, dx / l, n * r.s, m); }); });
    if (this.id !== 2) strip(c.str, 0);
    else {
      const n = c.tx.length; const near = []; for (let i = -55; i <= 85; i += 2) { const q = T.at(s0 + i * ST); near.push([q.x, q.z, q.y]); }
      for (const [b, side] of [[0, -1], [1, 1]]) { const Y = [], base = b * n * RW; c.hgt ||= {}; c.H ||= {};
        rows.forEach((r, j) => { const H = this.hill(s0 + j * ST, side); c.tx.forEach((tx, i) => { const x = tx * side, wx = r.ax + r.c * x, wz = r.az + r.s * x; let d = tx - 4.2, ry = 0; if (tx > 14) { let m2 = 1e9, by = 0; for (const q of near) { const e = (q[0] - wx) ** 2 + (q[1] - wz) ** 2; if (e < m2) { m2 = e; by = q[2]; } } const dt = Math.sqrt(m2) - 4.6; if (dt < d) { ry = (by - r.ay) * smooth(d, d * .3, dt); d = dt; } } Y.push(this.terr(wx, wz, d, H) + ry); }); });
        rows.forEach((r, j) => c.tx.forEach((tx, i) => { const k = j * n + i, i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, n - 1), j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, RW - 1); const gx = (Y[j * n + i1] - Y[j * n + i0]) / (c.tx[i1] - c.tx[i0]) * side, gs = (Y[j1 * n + i] - Y[j0 * n + i]) / ((j1 - j0) * ST); const l = Math.hypot(gx, 1, gs); const nx = -gx / l, nz = -gs / l; put(c.sg, base + k, r, tx * side, Y[k], sm + j * ST, nx * r.c + nz * r.s, 1 / l, nx * r.s - nz * r.c, 5); }));
        c.hgt[side] = Y; }
      // guard rail on the drop side(s)
      const W = [[.52, .44, .44, .52], [.44, .52, .55, .60], [.55, .60, .44, .68], [.44, .68, .52, .77]]; const st = []; c.rs = []; for (const s of [-1, 1]) { const on = this.hill(s0 + 50, s) < -.12; if (on) c.rs.push(s); for (const w of W) st.push(on ? [s * (4.1 + w[0] * .5), w[1], s * (4.1 + w[2] * .5), w[3], 2] : [s * 4.2, -3, s * 4.2, -3, 2]); } strip(st, 2 * n * RW);
    }
    for (const g of [c.rg, c.sg]) { for (const k in g.attributes) g.attributes[k].needsUpdate = true; g.boundingSphere.center.set(mid.x, mid.y, mid.z); }
    // ---- props ----
    const cnt = {}; for (const k in c.inst) cnt[k] = 0; const Mx = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(); const oo = {};
    const add = (k, s, x, y, ry, sc) => { const m = c.inst[k]; if (!m || cnt[k] >= m.instanceMatrix.count) return; T.at(s0 + s, x, oo); if (Array.isArray(sc)) sc = V3(...sc); else sc = V3(sc, sc, sc); Mx.compose(V3(oo.x - o.x, oo.y - o.y + y, oo.z - o.z), q4.setFromEuler(e3.set(0, -oo.h + ry, 0)), sc); m.setMatrixAt(cnt[k], Mx); m.geometry.attributes.iR.setXYZW(cnt[k], x, sm + s, Math.sin(oo.h), Math.cos(oo.h)); cnt[k]++; };
    const R = (a, b) => a + (b - a) * rnd(), Lx = this.route.lamp.x;
    if (this.id === 0) { for (const s of [25, 75]) { add('pole', s, Lx[1] + 2.9, 0, 0, 1); add('pole', s, Lx[0] - 2.9, 0, Math.PI, 1); } for (let i = 0; i < 25; i++) add('rail', i * 4 + 2, 11.62, 0, 0, 1); const dens = clamp(fbm(idx * .31, 4.4, 2) * 2 + .7); for (let i = 0; i < 16; i++) if (rnd() < dens) { const rt = i < 5, w = rt ? R(.7, 1.6) : R(1.4, 4.2); add('bush', R(0, 100), rt ? R(13.4, 18) : -R(31, 46), rt ? -.2 : -.3, R(0, 6), [w, rt ? R(.4, .9) : R(1, 2.8), w * R(.8, 1.4)]); }
      for (let i = 0; i < 9; i++) if (rnd() < .3 + dens * .6) add('tree', R(0, 100), -R(33, 70), -.6, R(0, 6), R(.8, 1.7)); if (idx % 6 < 4) for (const s of [0, 12.5, 37.5, 50, 87.5]) if (hash(idx, s) < .62) add('palm', s, 13.4 + R(-.3, .3), -.1, R(0, 6), R(.85, 1.15)); }
    if (this.id === 1) { for (const s of [25, 75]) { const on = G.U.uLampI.value[Math.floor((sm + s) / 50) % 20] > .1; if (on) { add('pole', s, Lx[0] - 1.9, .1, Math.PI, 1); add('pole', s, Lx[1] + 1.9, .1, 0, 1); } } for (let i = 0; i < 6; i++) if (idx % 5 > 1) add('tree', i * 16.7 + R(0, 4), -8.3 + R(-.4, .4), 0, R(0, 6), R(.8, 1.15)); else if (i < 5) add('palm', i * 20 + R(0, 3), -8.3, .1, R(0, 6), R(.9, 1.2)); for (let i = 0; i < 8; i++) add('bush', R(0, 100), R(9.5, 16), .2, R(0, 6), [R(1, 2.4), R(.7, 1.6), R(1, 2.4)]); if (rnd() < .75) add('house', R(10, 90), R(24, 38), 0, R(-.2, .2), 1); if (rnd() < .6) add('house', R(10, 90), -R(28, 44), 0, R(-.2, .2), 1); }
    if (this.id === 2) { const hAt = (s, x) => { const sd = Math.sign(x), ax = Math.abs(x), j = clamp(s / ST, 0, RW - 1.001), j0 = Math.floor(j), n = c.tx.length; let i = 0; while (i < n - 2 && c.tx[i + 1] < ax) i++; const f = (ax - c.tx[i]) / (c.tx[i + 1] - c.tx[i]), Y = c.hgt[sd]; return lerp(lerp(Y[j0 * n + i], Y[j0 * n + i + 1], f), lerp(Y[(j0 + 1) * n + i], Y[(j0 + 1) * n + i + 1], f), j - j0); };
      const dn = clamp(.45 + 1.6 * fbm(idx * .23, 8.1, 2)); const wl = this.wy + 1.5; for (let i = 0; i < 80; i++) { const sd = rnd() < .5 ? -1 : 1, x = sd * (13.5 + (i > 34 ? 135 : 60) * Math.pow(rnd(), i > 34 ? .8 : 1.5)), s = R(0, 100); if (rnd() > dn + (i > 34 ? .25 : .05) || fbm((s0 + s) * .021 + sd * 9, x * .024, 2) < -.12) continue; const y = hAt(s, x); if (T.at(s0 + s).y + y < wl) continue; if (Math.abs(hAt(s, x + sd * 2) - y) > 3.2) continue; add('pine', s, x, y - .3, R(0, 6), R(.75, 1.7)); }
      for (let i = 0; i < 5; i++) if (rnd() < .5) { const x = (rnd() < .4 ? -1 : 1) * R(7, 22), s = R(0, 100); add('bare', s, x, hAt(s, x) - .2, R(0, 6), R(.8, 1.5)); } for (let i = 0; i < 24; i++) { const near = i < 16, x = (rnd() < .6 ? -1 : 1) * (near ? R(5.3, 8.5) : R(9, 34)), s = R(0, 100), w = near ? R(.14, .5) : R(.6, 2.6); add('rock', s, x, hAt(s, x) + w * .1, R(0, 6), [w * R(.8, 1.4), w, w * R(.8, 1.4)]); }
      for (const s of [20, 70]) { add('delin', s, -4.35, 0, 0, 1); add('delin', s, 4.35, 0, 0, 1); } if (c.rs.length) for (let i = 0; i < 25; i++) add('rail', i * 4 + 2, c.rs[i % c.rs.length] * 4.48, 0, 0, 1); }
    for (const k in c.inst) { const m = c.inst[k]; m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iR.needsUpdate = true; m.visible = cnt[k] > 0; }
    this.placeFeatures(c, idx);
  }
  buildFeatures() {
    this.feat = []; const VSs = `varying vec3 vP,vN; varying vec2 vUv2; void main(){ vUv2=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
    const board = (g, tex, w, h, x, y, z, e) => { const mt = new THREE.ShaderMaterial({ vertexShader: VSs, fragmentShader: SIGN_FS, uniforms: { ...G.U, map: { value: tex }, uE: { value: e } }, side: THREE.DoubleSide }); this.disp.push(mt); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mt); m.position.set(x, y, z); g.add(m); };
    const stat = (g, gs) => { const m = new THREE.Mesh(merge(gs), this.scnMat); const im = new THREE.InstancedMesh(m.geometry, this.scnMat, 1); im.geometry.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); im.setMatrixAt(0, new THREE.Matrix4()); im.frustumCulled = false; g.add(im); g.userData.im = im; };
    if (this.id === 0) {
      const g1 = new THREE.Group(); stat(g1, [cyl(.16, .2, 7.6, -9.9, 3.8, 0, 10), cyl(.16, .2, 7.6, 12.6, 3.8, 0, 10), box(22.6, .16, .16, 1.35, 7.4, 0, 10), box(22.6, .16, .16, 1.35, 6.5, 0, 10), ...Array.from({ length: 15 }, (_, i) => box(.07, .9, .07, -9 + i * 1.5, 6.95, 0, 10))]);
      board(g1, signTex(640, 384, '#0b4fae', [['City Centre', 92, 120], ['Harbour Tunnel', 72, 220], ['Airport  8 km', 72, 320]], '#fff', 1), 6.4, 3.8, -2.4, 7.3, .25, 1.5); board(g1, signTex(640, 384, '#0a7a4a', [['Exit 14', 100, 125], ['Quarry Road', 78, 230], ['1 km', 78, 325]], '#fff', 1), 6.0, 3.6, 5.2, 7.3, .25, 1.5);
      const g2 = new THREE.Group(); stat(g2, [box(120, 1.5, 11, 0, 7.4, 0, 1), box(120, .9, .3, 0, 8.6, 5.4, 1), box(120, .9, .3, 0, 8.6, -5.4, 1), ...[-10, 13.4, -29].flatMap(x => [cyl(.55, .6, 6.8, x, 3.4, -3, 1, 14), cyl(.55, .6, 6.8, x, 3.4, 3, 1, 14)])]);
      const g3 = new THREE.Group(); stat(g3, [cyl(.06, .06, 3.4, 14.0, 1.7, 0, 10), cyl(.06, .06, 3.4, 16.4, 1.7, 0, 10)]); board(g3, signTex(512, 512, '#c9a008', [['Roadworks', 92, 120], ['nights', 92, 215], ['22:00 - 05:00', 70, 320], ['Keep left', 84, 430]], '#15120a'), 3.1, 3.1, 15.2, 4.0, .1, .75);
      this.feat.push({ g: g1, at: i => i % 9 === 4 }, { g: g2, at: i => i % 17 === 12 }, { g: g3, at: i => i % 11 === 8 });
    } else if (this.id === 1) { const g = new THREE.Group(); stat(g, [cyl(.05, .05, 2.6, 6.6, 1.3, 0, 10)]); board(g, signTex(256, 256, '#e8ecee', [['80', 190, 200]], '#b01018'), .8, .8, 6.6, 2.7, .06, .35); this.feat.push({ g, at: i => i % 7 === 3 });
      const g2 = new THREE.Group(); stat(g2, [box(9, 4.6, 16, 18.6, 2.3, 0, 3), box(.12, 2.7, 13.5, 14.05, 1.65, 0, 18), box(3.4, .22, 16.4, 12.6, 3.5, 0, 10), box(3.0, .03, 15.6, 12.6, 3.37, 0, 23), box(7.4, .05, 17, 11.2, .13, 0, 19), cyl(.06, .06, 3.4, 11.2, 1.7, -7.8, 10), cyl(.06, .06, 3.4, 11.2, 1.7, 7.8, 10)]); board(g2, signTex(1024, 160, '#b3201c', [['MINI MARKET  24 H', 104, 116]], '#fff6e6'), 9, 1.3, 13.4, 4.45, 0, 1.6); g2.children[1].rotation.y = -Math.PI / 2; g2.children[1].position.x = 10.8; this.feat.push({ g: g2, at: i => i % 6 === 2 }); }
    else { const g = new THREE.Group(); stat(g, [cyl(.05, .05, 2.4, 5.0, 1.2, 0, 10)]); board(g, signTex(512, 256, '#7a4a18', [['Passo Alto', 100, 115], ['2 218 m', 84, 210]], '#f4efe6'), 1.7, .85, 5.0, 2.4, .06, .25); this.feat.push({ g, at: i => i % 14 === 6 });
      const isl = new THREE.Group(); const im = PROPS.island(); im.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(im.attributes.position.count * 2), 2)); im.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(im.attributes.position.count * 2), 2)); const q = new THREE.InstancedMesh(im, this.scnMat, 1); im.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); q.setMatrixAt(0, new THREE.Matrix4()); q.frustumCulled = false; isl.add(q); isl.userData.im = q; isl.userData.lake = 1; this.feat.push({ g: isl, at: i => i % 15 === 9, lake: 1 }); }
    for (const f of this.feat) { f.g.visible = false; this.root.add(f.g); f.idx = -99; }
  }
  placeFeatures(c, idx) { for (const f of this.feat) if (idx > 1 && f.at(idx) && (f.idx < this.nowIdx - (f.lake ? 4 : 0) || f.idx < 0)) {
      if (f.lake) { const T = this.track, X = 430, q = T.at(idx * CH + 50, X); let near = 1e9; for (let s = idx * CH - 900; s < idx * CH + 460; s += 20) { const r = T.at(Math.max(s, 0)); near = Math.min(near, Math.hypot(r.x - q.x, r.z - q.z)); } if (near < 300) continue; f.g.position.set(q.x, this.wy, q.z); f.g.rotation.y = hash(idx, 5) * 6; f.g.visible = true; f.idx = idx; f.g.userData.im.geometry.attributes.iR.setXYZW(0, X, mod(idx * CH + 50, 1000), 0, 1); f.g.userData.im.geometry.attributes.iR.needsUpdate = true; continue; } const q = this.track.at(idx * CH + 50); f.g.position.set(q.x, q.y, q.z); f.g.rotation.y = -q.h; f.g.visible = true; f.idx = idx; f.g.userData.im.geometry.attributes.iR.setXYZW(0, 0, mod(idx * CH + 50, 1000), 0, 1); f.g.userData.im.geometry.attributes.iR.needsUpdate = true; } }
  sky() { const g = new THREE.SphereGeometry(5000, 48, 32); this.skyMat = new THREE.ShaderMaterial({ vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z*=.999999; }`, fragmentShader: SKY_FS, uniforms: { ...G.U }, side: THREE.BackSide, depthWrite: false }); this.disp.push(this.skyMat); const m = new THREE.Mesh(g, this.skyMat); m.frustumCulled = false; m.renderOrder = 4; this.skyM = m; this.scene.add(m); this.stars = G.stars(); this.disp.push(this.stars.material); this.scene.add(this.stars); }
  water() { if (this.wy === null) return; const m = this.watMat = new THREE.ShaderMaterial({ vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: WATER_FS, uniforms: { ...G.U, uWO: { value: new THREE.Vector2() }, uWaterC: { value: new THREE.Color(.002, .005, .010) } } }); this.disp.push(m); const g = new THREE.PlaneGeometry(17000, 17000, 12, 12); g.rotateX(-Math.PI / 2); const w = this.wat = new THREE.Mesh(g, m); w.frustumCulled = false; w.renderOrder = 3; w.layers.set(1); this.scene.add(w); }
  points() { const N = 700; const g = new THREE.BufferGeometry(); this.pp = new Float32Array(N * 3); this.pc = new Float32Array(N * 4); this.ps = new Float32Array(N); this.pk = new Float32Array(N); g.setAttribute('aK', new THREE.BufferAttribute(this.pk, 1)); g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.pc, 4)); g.setAttribute('aSz', new THREE.BufferAttribute(this.ps, 1)); this.ptMat = new THREE.ShaderMaterial({ vertexShader: PT_VS, fragmentShader: PT_FS, uniforms: { uPx: { value: 1000 }, uMot: { value: V3() }, uRes: { value: new THREE.Vector2(1280, 720) }, uFogD: G.U.uFogD, uFogGlow: G.U.uFogGlow }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); this.disp.push(this.ptMat); this.pts = new THREE.Points(g, this.ptMat); this.pts.frustumCulled = false; this.pts.renderOrder = 6; this.scene.add(this.pts);
    // static far-field town lights in a ring
    this.city = []; _seed = 4242; if (this.id !== 2) for (let i = 0; i < 240; i++) { const a = this.id === 0 && rnd() < .7 ? -rnd() * 2.6 : (rnd() - .5) * 6.28, cl = Math.pow(rnd(), 2), r = 1500 + 2600 * rnd(), t = rnd(); const w = clamp(fbm(a * 2.2, 3, 3) * 1.4 + .75); if (rnd() > w) continue; this.city.push({ x: Math.sin(a) * r, z: -Math.cos(a) * r, y: 3 + 62 * cl * w, c: t < .5 ? [.85, .97, 1] : t < .72 ? [.2, .9, .85] : t < .93 ? [1, .62, .3] : [1, .15, .1], i: 1 + 4 * rnd() * rnd() }); } else for (let i = 0; i < 40; i++) { const a = 1.0 + rnd() * 1.4, r = 2500 + rnd() * 1500; this.city.push({ x: Math.sin(a) * r, z: -Math.cos(a) * r, y: -120 - rnd() * 200, c: [1, .7, .4], i: 1.2 }); } }
  traffic() {
    this.cars = []; this.carIM = CARS.map(o => { const g = buildCar(o); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(72), 3)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(96), 4)); const mt = this.carMat ||= new THREE.ShaderMaterial({ vertexShader: CAR_VS, fragmentShader: CAR_FS, uniforms: { ...G.U }, side: THREE.DoubleSide }); const m = new THREE.InstancedMesh(g, mt, 24); m.count = 0; m.frustumCulled = false; this.scene.add(m); return m; }); this.disp.push(this.carMat);
    this.spawn(0); }
  spawn(s0, keep = []) { this.cars = keep.slice();
    const k = this.dens, n = Math.round([12, 6, 4][this.id] * k), op = Math.round([17, 6, 4][this.id] * k); _seed = 99 + s0 | 0; for (let i = 0; i < n; i++) this.cars.push(this.newCar({}, s0 + 180 + i * [95, 150, 240][this.id] / k + rnd() * 60, 1)); for (let i = 0; i < op; i++) this.cars.push(this.newCar({}, s0 + 120 + i * [80, 170, 260][this.id] / k + rnd() * 50, -1)); }
  newCar(c, s, dir) { const R = this.route, L = R.lanes; c.dir = dir; { const r = rnd(); c.type = r < .47 ? 0 : r < .75 ? 1 : r < .87 || this.id === 2 ? 3 : 2; } c.s = s; c.col = CCOL[rnd() * CCOL.length | 0]; c.brake = 0; c.bl = 0; c.passed = false; c.lc = 0; if (dir > 0) { c.lane = c.type === 2 && this.id === 0 ? 2 + (rnd() * 2 | 0) : rnd() * L.length | 0; c.x = c.tx = L[c.lane]; c.v = this.id === 0 ? lerp(35, 24, c.lane / 3) + rnd() * 4 : this.id === 1 ? 17 + rnd() * 5 : 14 + rnd() * 4; } else { c.x = c.tx = this.id === 0 ? -14.2 - 3.8 * (rnd() * 3 | 0) : this.id === 1 ? -12.6 : -1.75; c.v = this.id === 0 ? 27 + rnd() * 8 : 15 + rnd() * 5; } return c; }
  // With others, traffic is a timetable: every lane rolls at one speed, and which slots are filled follows from the room's
  // number, so all riders see the same cars in the same places without a single message about them.
  timetable(B, riders) {
    const L = this.lanesOf ||= [[[-5.55, 35, 190, .5], [-1.85, 31, 190, .5], [1.85, 27.5, 190, .5], [5.55, 24.5, 190, .55], [-14.2, -30, 160, .66], [-18, -33, 160, .66], [-21.8, -36, 170, .6]], [[-1.8, 21, 200, .62], [1.8, 17, 200, .62], [-12.6, -17, 120, .7]], [[1.75, 15, 160, .62], [-1.75, -16, 170, .62]]][this.id];
    const t = this.shared.now(), sd = this.shared.seed % 997, far = this.route.len * CH - 120, dq = Math.sqrt(this.dens), M = this.slots ||= new Map(), out = [];
    L.forEach(([x, v, sp0, occ], j) => { const sp = sp0 / dq, base = v * t; for (let n = Math.ceil((B.s - 130 - base) / sp); n * sp + base < B.s + far; n++) { const s = n * sp + base + sp * .32 * (hash(n, j * 7 + sd) - .5); if (s < 0 || hash(n * 1.31, j * 13 + sd + 3) > Math.min(occ * dq, .96)) continue;
      const k = j * 1e8 + n; let c = M.get(k); if (!c) { const r = hash(n, j + sd * 2 + 50), slow = v > 0 && (this.id !== 0 || j > 1); c = { dir: Math.sign(v), type: r < .47 ? 0 : r < .75 ? 1 : r < .87 || this.id === 2 || v > 0 && !slow ? 3 : 2, col: CCOL[hash(n, j + sd + 9) * CCOL.length | 0], brake: 0, bl: 0, x, tx: x, v: Math.abs(v), cv: Math.abs(v), dg: 0 }; M.set(k, c); }
      let dg = 0; if (v > 0) for (const r of riders) { const d = r.s - s; if (d > -5 && d < 46 && r.v < c.v && Math.abs(r.x - x) < 1.9) dg = (r.x > x ? -1 : 1) * 2.3 * smooth(46, 18, d); } c.dg = damp(c.dg, dg, 2.2, .016); c.x = x + c.dg; c.s = s; c.seen = t; out.push(c); } });
    for (const [k, c] of M) if (c.seen !== t) M.delete(k); this.cars = out; }
  updateTraffic(dt, B, riders) {
    if (this.shared) return this.timetable(B, riders || [B]);
    const far = this.route.len * CH - 120; for (const c of this.cars) { const lead = c.dir > 0 ? this.cars.find(o => o !== c && o.dir > 0 && Math.abs(o.x - c.x) < 1.6 && o.s > c.s && o.s - c.s < 24) : null; let vt = lead ? Math.min(c.v, lead.v * .96) : c.v; if (c.dir > 0 && B.s > c.s && B.s - c.s < 34 && Math.abs(B.x - c.x) < 1.7) vt = Math.min(vt, B.v * .95); c.cv = damp(c.cv ?? c.v, vt, .8, dt); c.brake = damp(c.brake, lead && c.cv > lead.v + .4 ? 1 : 0, 6, dt); c.s += c.cv * c.dir * dt;
      if (c.dir > 0 && this.id === 0) { if (c.lc > 0) { c.lc -= dt; c.bl = Math.sign(c.tx - c.x) * (Math.abs(c.tx - c.x) > .1 ? 1 : 0); if (c.lc < 2.6) c.x += clamp(c.tx - c.x, -1.5 * dt, 1.5 * dt); } else { c.bl = 0; if (rnd() < dt * .035 && c.s - B.s > 90) { const l = clamp(c.lane + (rnd() < .5 ? -1 : 1), 0, 3), tx = this.route.lanes[l]; if (!this.cars.some(o => o !== c && o.dir > 0 && Math.abs(o.tx - tx) < 1.5 && Math.abs(o.s - c.s) < 22)) { c.lane = l; c.tx = tx; c.lc = 5.5; } } } }
      const d = c.s - B.s; if (c.dir > 0 ? d < -90 : d < -60) { let s = B.s + far * (.55 + .4 * rnd()); for (let k = 0; k < 6 && this.cars.some(o => o !== c && o.dir === c.dir && Math.abs(o.s - s) < 26); k++) s += 30; this.newCar(c, s, c.dir); c.cv = c.v; } else if (d > far + 80 && c.dir > 0) c.s = B.s - 55 - rnd() * 20, c.cv = c.v, c.back = 1; } }
  sync(B, cam, dt) { // B: bike {s,x,pos}; world is kept bike-relative so GPU floats stay small
    const T = this.track, U = G.U, idx = Math.floor(B.s / CH); this.nowIdx = idx; let done = 0; for (const c of this.chunks) if (c.idx < idx - 1 && done < 2) { this.fill(c, c.idx + this.chunks.length); done++; } T.trim(Math.floor((idx - 6) * CH / ST));
    this.root.position.set(-B.pos.x, -B.pos.y, -B.pos.z); if (this.wat) { this.wat.position.y = this.wy - B.pos.y; this.watMat.uniforms.uWO.value.set(mod(B.pos.x, 256), mod(B.pos.z, 256)); }
    const sb = mod(B.s, 1000); U.uBikeR.value.set(B.x, 0, sb); const hq = T.at(B.s); U.uBikeH.value.set(Math.sin(hq.h), Math.cos(hq.h));
    // nearest 8 lamps, key lamp drives the shadow map
    const lp = this.route.lamp, o = {}; const k0 = Math.floor(B.s / 50 - .5) - 1; let best = 0, second = 0, bi = 0; const fr = B.s / 50 - .5 - k0 - 1; U.uLvO.value = fr + 1; let av = 0; for (let i = 0; i < 16; i++) { const k = k0 + (i >> 1); T.at((k + .5) * 50, lp.x[i & 1], o); U.uLv.value[i].set(o.x - B.pos.x, o.y - B.pos.y + lp.h, o.z - B.pos.z, U.uLampI.value[mod(k, 20)] * (i > 13 ? fr : 1)); av += U.uLv.value[i].w; } U.uLvA.value = av / (14 + 2 * fr);
    for (let i = 0; i < 8; i++) { const k = k0 + (i >> 1), I = U.uLampI.value[mod(k, 20)] * (i > 5 ? smooth(0, .8, fr) : 1); // the far pair fades in instead of switching on
      T.at((k + .5) * 50, lp.x[i & 1], o); const v = U.uLp.value[i]; v.set(o.x - B.pos.x, o.y - B.pos.y + lp.h, o.z - B.pos.z, I); const r2 = v.x * v.x + (v.y - 1) ** 2 + v.z * v.z, ly = (v.y - 1) / Math.sqrt(r2), e = I * smooth(.1, .55, ly) * (.35 + .65 * ly) * ly / r2; if (e > best) { second = best; best = e; bi = i; } else if (e > second) second = e; } U.uKeyIdx.value = bi; U.uKeySh.value = lp.p ? clamp((best / (second + 1e-9) - 1) * 2.2) : 1; this.keyLamp = U.uLp.value[bi];
    // cars -> instanced meshes, spill lights and light points
    const cnt = [0, 0, 0, 0], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let np = 0; const night = 1 - U.uDay.value; const P = (x, y, z, c, i, s, h = 1, k = 1) => { if (np >= 700) return; this.pk[np] = k; this.pp[np * 3] = x; this.pp[np * 3 + 1] = y; this.pp[np * 3 + 2] = z; this.pc[np * 4] = c[0] * i; this.pc[np * 4 + 1] = c[1] * i; this.pc[np * 4 + 2] = c[2] * i; this.pc[np * 4 + 3] = h; this.ps[np++] = s; };
    const glare = (x, z, sh, ch) => smooth(.1, .75, (z * ch - x * sh) / Math.hypot(x, z, .3)); // a headlight only dazzles from in front, so it swells as you draw ahead and never switches on
    const nearC = []; for (const c of this.cars) { const rel = Math.abs(B.v - (c.cv || c.v) * c.dir) / Math.max(B.v, 6); T.at(c.s, c.x, o); const X = o.x - B.pos.x, Y = o.y - B.pos.y, Z = o.z - B.pos.z, h = o.h + (c.dir < 0 ? Math.PI : 0) + (c.dir > 0 ? clamp(c.tx - c.x, -1, 1) * .03 : 0); c.wx = X; c.wy = Y; c.wz = Z; c.wh = h; const ds = c.s - B.s; if (ds < -120 || ds > this.route.len * CH - 100) continue; const im = this.carIM[c.type], n = cnt[c.type]; if (n < 24) { M.compose(V3(X, Y, Z), q.setFromEuler(e.set(Math.atan(o.sl) * c.dir, -h, 0, 'YXZ')), V3(1, 1, 1)); im.setMatrixAt(n, M); im.geometry.attributes.iC.setXYZ(n, ...c.col); im.geometry.attributes.iS.setXYZW(n, c.brake, c.bl < 0 ? 1 : 0, c.bl > 0 ? 1 : 0, clamp(rel, 0, 3) * .45 + .55); cnt[c.type]++; }
      const O = CARS[c.type], sh = Math.sin(h), ch = Math.cos(h); if (night > .5) for (const s of [-1, 1]) { const lx = s * (O.hw - .32); P(X + ch * lx - sh * (O.len + .1), Y + O.ty, Z + sh * lx + ch * (O.len + .1), [1, .05, .035], 1.2 + c.brake * 5, .30, .6, rel); const fx = X + ch * lx + sh * (O.len + .1), fz = Z + sh * lx - ch * (O.len + .1), f = glare(fx, fz, sh, ch); if (f > .01) P(fx, Y + O.hy, fz, [1, .97, .9], 16 * f, .42, 1.4, rel); }
      nearC.push([Math.abs(ds), c]); }
    this.others = []; for (const r of this.riders || []) { const ds = r.s - B.s; r.seen = false; if (r.hide || ds < -260 || ds > this.route.len * CH - 100 || r.s < 0) continue; T.at(r.s, r.x, o); const X = r.wx = o.x - B.pos.x, Y = r.wy = o.y - B.pos.y, Z = r.wz = o.z - B.pos.z, h = r.wh = o.h + r.psi; r.sl = o.sl; r.seen = true; r.rel = Math.abs(B.v - r.v) / Math.max(B.v, 6);
      if (night > .5) { const sh = Math.sin(h), ch = Math.cos(h), up = Math.cos(r.lean), sd = Math.sin(r.lean), at = (y, z) => [X + ch * sd * y - sh * z, Y + up * y, Z + sh * sd * y + ch * z], t = at(.95, r.cruiser ? 1.42 : 1.22), f = at(.92, -.68); P(...t, [1, .05, .035], 1.4 + r.brk * 6, .24, .7, r.rel); const k = glare(f[0], f[2], sh, ch); if (k > .01) P(...f, [.97, .98, 1], 15 * k, .40, 1.5, r.rel); }
      this.others.push([Math.abs(ds), { wx: X, wy: Y, wz: Z, wh: h, brake: r.brk, bike: 1 }]); }
    const lit = nearC.concat(this.others); lit.sort((a, b) => a[0] - b[0]); nearC.sort((a, b) => a[0] - b[0]); for (let i = 0; i < 6; i++) { const c = lit[i]?.[1]; if (c && lit[i][0] < 110) { U.uCarP.value[i].set(c.wx, c.wy, c.wz, c.brake); U.uCarD.value[i].set(Math.sin(c.wh), -Math.cos(c.wh), c.bike ? 1.1 : CARS[c.type].len, c.bike ? 2 : 1); } else { U.uCarP.value[i].set(0, 0, 9999, 0); U.uCarD.value[i].set(0, 1, 2, 1); } } this.near = nearC;
    this.carIM.forEach((m, i) => { m.count = cnt[i]; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iC.needsUpdate = true; m.geometry.attributes.iS.needsUpdate = true; });
    if (lp.p) for (let k = k0; k < k0 + this.route.len * 2 - 1; k++) { const I = U.uLampI.value[mod(k, 20)]; if (I < .1) continue; for (let j = 0; j < 2; j++) { T.at((k + .5) * 50, lp.x[j], o); P(o.x - B.pos.x, o.y - B.pos.y + lp.h, o.z - B.pos.z, lp.col, 26 * I * (this.id ? .8 : 1), this.id ? .42 : .55, 1.6); } }
    if (night > .5) for (const c of this.city) P(c.x, c.y, c.z, c.c, c.i * 1.1, 5.5, .3);
    const g = this.pts.geometry; g.setDrawRange(0, np); g.attributes.position.needsUpdate = g.attributes.aCol.needsUpdate = true; g.attributes.aSz.needsUpdate = g.attributes.aK.needsUpdate = true; }
  dispose() { const L = [this.root, this.skyM, this.stars, this.pts, ...this.carIM]; if (this.wat) L.push(this.wat); this.scene.remove(...L); for (const r of L) r.traverse(o => o.geometry && o.geometry.dispose()); this.disp.forEach(m => m.dispose()); }
};
G.CARS = CARS;
}
