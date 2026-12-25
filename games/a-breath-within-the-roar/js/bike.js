'use strict';
// Cockpits (fully faired supersport + naked), gloves, dash displays and their shaders.
{
const VS = /* glsl */`
attribute vec3 aC; attribute vec4 aP; attribute float aAO;
varying vec3 vP,vN,vO,vOn,vC; varying vec4 vA; varying vec2 vUv; varying float vAO;
void main(){ vO=position; vOn=normal; vC=aC; vA=aP; vAO=aAO; vUv=uv;
  vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
const BEADS = /* glsl */`
vec3 beads(vec2 p,float sp){ vec3 r=vec3(0); float S=62.;
  float fw=length(fwidth(p)); for(int k=0;k<2;k++){ vec2 q=p*S; float vis=smoothstep(.30,.10,fw*S); q.y+=sp*uTime*(.25+.2*float(k)); vec2 i=floor(q),f=fract(q)-.5; float h=h12(i+float(k)*17.),g=h12(i*1.7+3.);
    vec2 c=(vec2(h,g)-.5)*.5; vec2 d=f-c; d.y*=1.-.35*sp; float R=(.10+.24*g*g)*step(.62,h); float l=length(d); float m=smoothstep(R,R*.62,l)*step(.001,R)*vis; r=mix(r,vec3(d/max(R,.01),1.),m); S*=2.1; }
  return r; }`;
const FS = GL.common + GL.env + BEADS + /* glsl */`
varying vec3 vP,vN,vO,vOn,vC; varying vec4 vA; varying vec2 vUv; varying float vAO;
uniform vec3 uLiv; uniform float uShift,uA; // uA: 0 = this is the bike you sit on, above that somebody else's
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=normalize(cameraPosition-vP),Ng=N;
  float rg=vA.x,me=vA.y,ct=vA.z; int ty=int(vA.w+.5); vec3 alb=vC; float ao=vAO,sss=0.; vec3 sssC=vec3(0); vec3 emi=vec3(0);
  vec3 an=abs(vOn); vec2 q=an.y>an.x&&an.y>an.z?vO.xz:(an.x>an.z?vO.zy:vO.xy);
  vec3 T=normalize(cross(abs(N.y)>.9?vec3(1,0,0):vec3(0,1,0),N)),B=cross(N,T);
  vec3 Nc=N; // clear-coat normal stays smooth
  if(ty==1){ // 2x2 twill carbon under lacquer
    vec2 w=vec2(q.x+q.y,q.x-q.y)*.7071/.0021; vec2 c=floor(w),f=fract(w)-.5; float o=mod(c.x+c.y*1.,4.); bool warp=o<2.;
    float fa=clamp(fwidth(w.x)*1.2,0.,1.); vec2 b=(warp?vec2(f.x,f.y*.25):vec2(f.x*.25,f.y)); N=normalize(N+(T*b.x+B*b.y)*1.5*(1.-fa));
    alb=vec3(.028,.029,.032)*(warp?1.35:.75); rg=.42; me=.4; ct=1.;
  } else if(ty==2){ // leather: grain normal + SSS wrap
    vec4 l=texture2D(tLeather,vUv*2.2); N=normalize(N+(T*(l.x*2.-1.)+B*(l.y*2.-1.))*.75); ao*=l.w*.5+.5; rg=mix(rg+.12,rg-.12,l.z); sss=.45; sssC=alb*vec3(1.25,.75,.6)+vec3(.004,.001,.001);
    alb*=.8+.4*texture2D(tNoise,vUv*.7).r;
  } else if(ty==3){ // painted bodywork with two-tone livery + metallic flake
    float s=vUv.x*1.3+vUv.y*.8; float m=smoothstep(.0,.012,abs(fract(s*1.25+.1)-.5)-.29)*smoothstep(.06,.09,vUv.y);
    alb=mix(vC,uLiv,m); float fl=h12(floor(q*2600.)); N=normalize(N+(T*(fl-.5)+B*(h12(floor(q*2600.)+9.)-.5))*.22*uDay*smoothstep(1.3,.4,length(fwidth(q))*2600.)); float ek=smoothstep(.05,.16,vUv.y); alb*=ek; ct=ek; rg=mix(.9,.38,ek); me=.35*ek;
  } else if(ty==4){ vec4 l=texture2D(tNoise,q*22.); N=normalize(N+(T*(l.r-.5)+B*(l.g-.5))*.5); }
  else if(ty==5){ // turned aluminium: circular anisotropic brushing
    vec2 d=vUv-.5; float an2=atan(d.y,d.x); float ln=h12(vec2(floor(length(d)*160.),1.))-.5; vec3 rad=normalize(T*d.x+B*d.y+1e-4); N=normalize(N+rad*ln*.35); rg=.22+.1*ln; }
  else if(ty==6){ sss=1.; sssC=alb*1.6; }
  else if(ty==7){ float k=sin(vO.x*2600.)*.5; N=normalize(N+normalize(vec3(1,0,0)-N*N.x)*k*.6); ao*=.75+.25*k; }
  else if(ty==8){ // woven stretch textile with folds
    vec2 w=vUv*vec2(260.,120.); float k=sin(w.x)*sin(w.y); float fo=texture2D(tNoise,vUv*vec2(.5,1.6)).r-.5, fo2=texture2D(tNoise,vUv*vec2(.5,1.6)+vec2(0,.012)).r-.5;
    N=normalize(N+B*(fo-fo2)*9.+T*k*.12); alb*=.8+.3*k+fo; ao*=.7+fo; sss=.25; sssC=alb; }
  else if(ty==9){ emi=vC*(vA.y>.5?uShift*14.:3.); }
  if(uWet>.05&&ty!=9){ // rain beads on every surface
    vec3 b=beads(q,ty==1||ty==3?1.:.35); float k=b.z*sat(uWet*1.4)*sat(uRain+.4); vec3 nb=normalize(Ng+(T*b.x+B*b.y)*.65); N=normalize(mix(N,nb,k)); Nc=normalize(mix(Nc,nb,k)); ct=max(ct,k); alb*=mix(1.,.62,uWet*(ty==2||ty==8?1.:.3)); rg*=mix(1.,.6,uWet); }
  vec3 F0=mix(vec3(.04),alb,me); vec3 dif=alb*(1.-me);
  float sh=shadowPCSS(vP,Ng); float nv=max(dot(N,V),0.);
  vec3 c=lampSum(vP,N,V,dif,rg,F0,sh)+uKeyCol*sh*brdf(N,V,uKeyDir,dif,rg,F0);
  if(ct>.01){ c+=(lampSum(vP,Nc,V,vec3(0),.12,vec3(.04),sh)+uKeyCol*sh*brdf(Nc,V,uKeyDir,vec3(0),.09,vec3(.04)))*ct; }
  if(sss>0.){ // wrapped diffusion + forward scatter through thin edges
    vec3 L=uDay>.5?uKeyDir:normalize(uLp[uKeyIdx].xyz-vP); vec3 li=uDay>.5?uKeyCol:uLampCol*uLp[uKeyIdx].w/dot(uLp[uKeyIdx].xyz-vP,uLp[uKeyIdx].xyz-vP);
    float w=sat((dot(N,L)+.55)/1.55); float tr=pow(sat(dot(V,-normalize(L+N*.35))),3.); c+=sssC*li*(w*w*.35*mix(.35,1.,sh)+tr*.6)*sss;
    vec3 dl=normalize(uDashP-vP); c+=sssC*uDashC*sat((dot(N,dl)+.6)/1.6)*.02*sss; }
  // dash screen acts as a small area light on everything around it
  vec3 dd=uDashP-vP; float d2=dot(dd,dd)+.004; dd=normalize(dd); c+=uDashC*.011/d2*max(dot(-dd,uDashN)+.25,0.)*brdf(N,V,dd,dif,max(rg,.25),F0);
  c+=dif*ambient(N)*ao;
  vec3 R=reflect(-V,N),Rc=reflect(-V,Nc); float ge=max(nv,.16); vec3 Fr=F0+(max(vec3(1.-rg),F0)-F0)*pow(1.-ge,5.); float occ=mix(ao,1.,.25);
  c+=(skyRef(R,rg)+lampGlint(vP,R,rg)*mix(.35,1.,sh))*Fr*occ*(1.-rg*.5);
  if(ct>.01){ float fc=.04+.96*pow(1.-max(dot(Nc,V),.14),5.); c=c*(1.-fc*ct)+(skyRef(Rc,.03)+lampGlint(vP,Rc,.04))*fc*ct*occ; }
  // fresnel rim picked up from the sky / lamp haze
  c+=pow(1.-ge,4.)*(uSkyHor*mix(.35,.12,uDay)+uLampCol*.00004)*ao*(.3+.7*sat(N.y+.4));
  if(uA>.5){ vec3 hd; float d=length(cameraPosition-vP); c+=dif*(headLight(vP,N,hd)+carSpill(vP,N)); c=fogP(c,vP,d); emi*=exp(-d*uFogD*.7); }
  gl_FragColor=vec4(c+emi,uA); }`;
const SCREEN_FS = GL.common + GL.env + BEADS + /* glsl */`
varying vec3 vP,vN,vO; varying vec2 vUv; uniform sampler2D map; uniform float uGain; uniform vec3 uTint;
void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vP); vec2 uv=vUv; vec3 No=N;
  if(uWet>.05){ vec3 b=beads(vO.xy,.5); float k=b.z*sat(uWet*1.3); uv-=b.xy*.035*k; N=normalize(N+vec3(b.xy*.35*k,0)); }
  vec3 c=texture2D(map,uv).rgb; c=pow(c,vec3(2.2))*uGain*uTint; vec3 R=reflect(-V,N); float f=.04+.96*pow(1.-max(dot(N,V),0.),5.);
  c+=(skyRef(R,.05)+lampGlint(vP,R,.06))*f; gl_FragColor=vec4(c,0.); }`;
const GLASS_FS = GL.common + GL.env + BEADS + /* glsl */`
varying vec3 vP,vN,vO,vOn; varying vec2 vUv; uniform sampler2D map; uniform vec3 uCamO,uDc,uDx,uDy; uniform vec2 uDs; uniform float uTintA,uDashR,uGain,uInner,uRun,uRunV,uBead,uDashK,uLvA,uDropK; uniform vec3 uLiv,uTint;
vec3 dashSoft(vec2 q){ vec3 r=vec3(0); for(int i=0;i<7;i++){ float t=float(i)*2.4,k=.016*sqrt(float(i)); vec2 u=q+vec2(cos(t),sin(t)*1.5)*k; r+=pow(textureLod(map,u,2.2).rgb,vec3(2.2))*step(0.,min(min(u.x,u.y),min(1.-u.x,1.-u.y))); } return r/7.; } // the screen is curved and the eye looks past it at the road, so its mirror image is never sharp
// Rain on the outside of the screen, p in metres. Beads that come and go, and larger drops that the wind drives up the screen (or that run down it at rest), each leaving a wet track. Returns slope.xy, cover; w = track.
vec4 screenRain(vec2 p){ vec4 r=vec4(0); float fw=length(fwidth(p));
  for(int k=0;k<2;k++){ float S=k==0?88.:176.; vec2 q=p*S+float(k)*7.3,i=floor(q),f=fract(q)-.5; float b=h12(i*1.7+5.),lf=b*97.7+uBead,n=mod(floor(lf),61.),a=h12(i+float(k)*31.+n*vec2(3.7,9.1)),b2=h12(i*1.3+n*vec2(7.9,2.3)+2.),life=fract(lf); vec2 d=f-(vec2(b2,h12(vec2(a,b2)*91.))-.5)*.52; d.y*=1.-.25*abs(uRunV); float R=(.15+.27*a*a)*smoothstep(0.,.12,life)*smoothstep(1.,.80,life)*step(.22,fract(a*13.1)),l=length(d),e=fw*S*.75; float m=smoothstep(R+e*.5,R*.55-e*.5,l)*step(.01,R)*smoothstep(1.1,.35,e); r.xyz=mix(r.xyz,vec3(d/max(R,.02),1.),m); }
  for(int k=0;k<2;k++){ float W=k==0?.019:.012,Ly=k==0?.150:.095; vec2 q=p; q.x/=1.+.9*max(p.y,0.); q.x+=float(k)*.0063; float ix=floor(q.x/W),hx=h12(vec2(ix,3.+float(k))); float y=(q.y-uRun*(.6+.8*hx))/Ly+hx*9.; float iy=floor(y),fy=fract(y),h=h12(vec2(ix*3.1,iy+float(k)*17.)); if(h<.42) continue; float sg=uRunV<0.?-1.:1.; if(sg<0.) fy=1.-fy;
    float wig=(sin(q.y*70.+ix*2.)+.5*sin(q.y*163.+ix))*.0008,cx=((h-.42)/.58-.5)*.5*W+wig; float dx=(fract(q.x/W)-.5)*W-cx,dy=(fy-.80)*Ly*sg; float R=.0021+.0022*h*h; vec2 d=vec2(dx,dy*(sg*dy>0.?1.:.62)); float l=length(d),e=fw*.75; float m=smoothstep(R+e*.5,R*.5-e*.5,l); 
    float tw=R*.55*smoothstep(.02,.72,fy),tr=smoothstep(tw+e,tw*.3,abs(dx))*step(fy,.80)*smoothstep(.0,.25,fy); float br=smoothstep(.35,.6,texture2D(tNoise,vec2(ix*.37,q.y*7.)).r+fy*.35); r.w=max(r.w,tr*(.45+.55*br)); r.xyz=mix(r.xyz,vec3(dx/max(tw,.0004)*.7,0.,.45),tr*br*.7*(1.-r.z)); r.xyz=mix(r.xyz,vec3(d/R,1.),m); }
  return r; }
void main(){
  if(uInner>.5){ // inside face of the screen: a faint, soft mirror image of the instruments, upside down and bowed by the curvature
    float x=vUv.x*2.-1.; vec2 q=vec2(.5+x*.56,.06+vUv.y*1.02-.30*x*x*(1.-vUv.y*.4));
    gl_FragColor=vec4(dashSoft(q)*uGain*uTint*uDashR*uDashK*(.16+.20*vUv.y),mix(uTintA,.97,smoothstep(.25,.85,vUv.y))); return; }
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP); vec3 no=normalize(vOn),vo=normalize(uCamO-vO); if(dot(N,V)<0.) N=-N; if(dot(no,vo)<0.) no=-no;
  float al=uTintA; vec4 bd=vec4(0); float wk=sat(uWet*1.6)*sat(uRain*2.+.25);
  float nv=max(dot(N,V),0.),F=.045+.955*pow(1.-nv,5.); vec3 R=reflect(-V,N); vec3 c=(skyRef(R,.03)+lampGlint(vP,R,.05))*F;
  // mirror image of the dash in the main sweep of the screen
  vec2 q0=vec2((vUv.x-.5)*1.5+.5+(vo.x)*.35,1.-(vUv.y-.16-vo.y*.10)/.60); if(all(greaterThan(q0,vec2(-.05)))&&all(lessThan(q0,vec2(1.05)))) c+=dashSoft(q0)*uGain*uTint*uDashR*uDashK*.05;
  // painted decals low on the screen edges
  float e=smoothstep(.86,.9,abs(vUv.x*2.-1.))*smoothstep(.02,.05,vUv.y); vec2 q=vec2(vUv.y*7.,abs(vUv.x*2.-1.)*22.); float st=step(.32,fract(q.x*.7+q.y*.35))*step(.12,fract(q.x*2.1));
  vec3 dc=uLiv*st; vec3 li=lampSum(vP,N,V,dc,.4,vec3(.04),1.)+dc*ambient(N)+uKeyCol*brdf(N,V,uKeyDir,dc,.4,vec3(.04))+dc*uDashC*.12; c=mix(c,c+li,e); al=max(al,e*.97);
  float rim=smoothstep(.035,.0,vUv.y); al=max(al,rim);
  if(wk>.01){ bd=screenRain(vec2((vUv.x-.5)*.44,(1.-vUv.y)*.40)); /* the surface is laid out from its top edge down; p.y counts up from the nose */ vec3 Tx=normalize(vec3(1,0,0)-N*N.x),Ty=cross(N,Tx); if(Ty.y<0.) Ty=-Ty; float k=bd.z*wk;
    vec3 tl=Tx*bd.x+Ty*bd.y,go=normalize(-V-tl*1.25),nb=normalize(N+tl*.85),rb=reflect(-V,nb); // each drop is a tiny strong lens: through it the lamps and sky stand upside down
    vec3 road=(uAmbS+uAmbG)*.10+uFogCol*.5+uHeadCol*uHeadI*.006*exp(-abs(go.y+.18)*7.)*sat(-go.z); vec3 lp=vec3(0); for(int i=0;i<8;i++){ vec3 o=uLp[i].xyz-vP; float r2=dot(o,o); o*=inversesqrt(r2); float s=max(dot(o,go),0.),s2=max(dot(o,rb),0.); lp+=uLampCol*uLp[i].w*(exp((s-1.)*20.)*.034+exp((s2-1.)*90.)*.022)/(1.+r2*.0011); } lp+=(lampGlint(vP,go,.24)*5.+uLampCol*uLvA*.00065); lp*=uDropK;
    vec3 w=mix(road,skyRef(go,.12),smoothstep(-.06,.10,go.y))*.9+lp+uKeyCol*.10*pow(max(dot(rb,uKeyDir),0.),30.); w*=1.-.35*smoothstep(.55,1.,length(bd.xy)); c=mix(c,w,k); al=mix(al,max(al,.62),k); c+=(uLampCol*uLvA*.00011*uDropK+uAmbS*.02)*bd.w*(1.-k)*wk; }
  gl_FragColor=vec4(c,al); }`;

// ------- geometry helpers -------
const rbox = (w, h, d, r = .004) => { r = Math.min(r, w / 2, h / 2, d / 2); const g = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5), p = g.attributes.position, n = g.attributes.normal, v = V3(), c = V3();
  const f = (t, s) => { const i = Math.round((t + .5) * 5), e = [0, .45 * r, r, s - r, s - .45 * r, s][i]; return e - s / 2; };
  for (let i = 0; i < p.count; i++) { v.set(f(p.getX(i), w), f(p.getY(i), h), f(p.getZ(i), d)); c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r)); const q = v.clone().sub(c); if (q.lengthSq() > 1e-12) { q.normalize(); v.copy(c).addScaledVector(q, r); n.setXYZ(i, q.x, q.y, q.z); } p.setXYZ(i, v.x, v.y, v.z); } return g; };
const lathe = (pts, seg = 28) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); const p = g.attributes.position, uv = g.attributes.uv; const R = Math.max(...pts.map(q => q[0])); for (let i = 0; i < p.count; i++) uv.setXY(i, .5 + p.getX(i) / R * .5, .5 + p.getZ(i) / R * .5); return g; };
const cyl = (r1, r2, h, seg = 20) => lathe([[0, h / 2], [r1 * .9, h / 2], [r1, h / 2 - r1 * .08], [r2, -h / 2 + r2 * .08], [r2 * .9, -h / 2], [0, -h / 2]].reverse(), seg);
const tube = (pts, r, seg = 40, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V3(...p))), seg, r, rs);
const surf = (fn, nu, nv) => { const pos = [], uv = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv); pos.push(p[0], p[1], p[2]); uv.push(i / nu, j / nv); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
const extr = (shape, d, b = .002) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 20 }); return g; };
const bez = (a, b, c, t) => [0, 1, 2].map(i => (1 - t) * (1 - t) * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]);
const E3 = new THREE.Euler(), Q4 = new THREE.Quaternion();
class Bucket {
  constructor() { this.l = []; }
  add(g, m, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    g = g.index ? g : (() => { const h = g.clone(); h.setIndex([...Array(g.attributes.position.count).keys()]); return h; })(); g = g.clone(); if (typeof s === 'number') s = [s, s, s];
    const M = new THREE.Matrix4().compose(V3(...p), Q4.setFromEuler(E3.set(...r)), V3(...s)); g.applyMatrix4(M);
    if (M.determinant() < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } }
    const n = g.attributes.position.count;
    if (!g.attributes.aC) { const c = new Float32Array(n * 3), q = new Float32Array(n * 4); for (let i = 0; i < n; i++) { c.set(m.c, i * 3); q.set([m.r ?? .5, m.m || 0, m.k || 0, m.t || 0], i * 4); } g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); g.setAttribute('aP', new THREE.BufferAttribute(q, 4)); g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(m.ao ?? 1), 1)); }
    this.l.push(g); return this;
  }
  mesh(mat) {
    const names = { position: 3, normal: 3, uv: 2, aC: 3, aP: 4, aAO: 1 }, out = new THREE.BufferGeometry(); let nv = 0, ni = 0; for (const g of this.l) { nv += g.attributes.position.count; ni += g.index.count; }
    for (const k in names) { const a = new Float32Array(nv * names[k]); let o = 0; for (const g of this.l) { a.set(g.attributes[k].array.subarray ? g.attributes[k].array.subarray(0, g.attributes.position.count * names[k]) : g.attributes[k].array, o); o += g.attributes.position.count * names[k]; } out.setAttribute(k, new THREE.BufferAttribute(a, names[k])); }
    const I = new Uint32Array(ni); let o = 0, b = 0; for (const g of this.l) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[o++] = a[i] + b; b += g.attributes.position.count; } out.setIndex(new THREE.BufferAttribute(I, 1));
    const m = new THREE.Mesh(out, mat); m.frustumCulled = false; m.layers.set(1); m.layers.enable(2); return m;
  }
}
// material presets
const M = { abs: { c: [.018, .018, .02], r: .58 }, gloss: { c: [.012, .012, .014], r: .3, k: 1 }, carbon: { c: [.03, .03, .03], r: .4, k: 1, t: 1 }, rub: { c: [.014, .014, .015], r: .85, t: 4 }, alu: { c: [.62, .63, .65], r: .28, m: 1 }, turned: { c: [.72, .73, .75], r: .24, m: 1, t: 5 }, steel: { c: [.45, .45, .47], r: .35, m: 1 }, blk: { c: [.03, .03, .034], r: .36, m: .85 }, paint: { c: [.008, .009, .012], r: .35, k: 1, t: 3 }, mirror: { c: [.86, .9, .9], r: .03, m: 1 }, gold: { c: [.72, .48, .16], r: .3, m: 1 }, blue: { c: [.03, .16, .5], r: .3, m: .9, k: 1 }, red: { c: [.62, .012, .035], r: .3, m: .85, k: 1 }, fluid: { c: [.55, .33, .08], r: .2, k: 1, t: 6 }, hose: { c: [.016, .016, .018], r: .45, k: .3 } };

G.geo = {}; // shared with riders.js
// ------- Gloves: signed-distance hand wrapped round the grip -------
const S = G.sd, FX = [-.033, -.011, .0115, .0325], FL = [1, 1.05, 1, .84], FR = [.0118, .0118, .0112, .0100];
const J = [[.039, .004], [.0165, -.036], [-.013, -.0345], [-.031, -.0135]]; // MCP, PIP, DIP, tip (y,z) round a 17.5 mm grip
const finger = (x, y, z, i, a, b) => { let d = 9; const L = i === 3 ? .93 : 1; for (let k = a; k < b; k++) d = Math.min(d, S.cap(x, y, z, [FX[i], J[k][0] * L, J[k][1] * L], [FX[i] * .985, J[k + 1][0] * L, J[k + 1][1] * L], FR[i] * (1 - k * .06), FR[i] * (1 - (k + 1) * .06))); return d + .0007 * Math.cos((y - z) * 900) * smooth(.012, .0, Math.abs(Math.hypot(y - J[1][0], z - J[1][1]))); };
const armorF = (x, y, z, i) => { const c = [(J[0][0] + J[1][0]) / 2 + .0075, (J[0][1] + J[1][1]) / 2 - .0062], a = Math.atan2(J[1][0] - J[0][0], J[1][1] - J[0][1]), dy = y - c[0], dz = z - c[1], u = dz * Math.cos(a) + dy * Math.sin(a), w = -dz * Math.sin(a) + dy * Math.cos(a); return S.ell(x - FX[i], w, u, .0068, .0052, .0145); };
const palmSDF = (x, y, z) => {
  const t = clamp((z - .002) / .088), hw = lerp(.041, .029, t), cy = lerp(.037, .030, t), q = [Math.max(Math.abs(x) - hw + .012, 0), Math.max(Math.abs(y - cy + .004) - .002, 0), Math.max(Math.abs(z - .046) - .036, 0)];
  let d = Math.hypot(...q) - .0135; d = S.smin(d, S.ell(x, y - .016, z - .047, .038, .021, .038), .018); // back of hand + heel
  for (let i = 0; i < 4; i++) d = S.smin(d, S.sph(x - FX[i], y - J[0][0], z - J[0][1], FR[i] * 1.12), .007);
  const th = Math.min(S.cap(x, y, z, [-.036, .022, .058], [-.058, .008, .022], .0165, .0132), S.cap(x, y, z, [-.058, .008, .022], [-.050, -.020, -.008], .0132, .0112)); d = S.smin(d, th, .010);
  const cu = S.cap(x * .92, y, z, [0, .028, .088], [0, .020, .176], .0335, .0445); const strap = Math.abs(z - .112) < .02 ? .0022 * smooth(.02, .016, Math.abs(z - .112)) : 0; d = S.smin(d, cu - strap - .0012 * Math.sin(z * 260) * smooth(.13, .15, z), .012);
  d -= .0009 * fbm(x * 90, z * 70 + y * 60, 3); return d;
};
const knuckle = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) d = S.smin(d, S.ell(x - FX[i], y - .0505, z + .0005, .0098, .0062, .0145), .004); d = S.smin(d, S.ell(x, y - .0465, z - .012, .034, .0058, .011), .006); return d; };
const vent = (x, y, z) => { const c = Math.abs(x) < .024 && z > .03 && z < .078; return S.ell(x, y - .0445 + (z - .05) * .06, z - .054, .023, .0052, .024) + (c ? .0007 * Math.cos(z * 900) : 0); };
const HANDS = new Map(); // glove meshes are shared between hands and bikes
G.buildHand = (pal, mat) => {
  const g = new THREE.Group(), lea = { c: pal.main, r: .52, t: 2 }, dk = { c: pal.palm, r: .6, t: 2 }, arm = { c: pal.armor, r: .22, k: 1, t: 0 }, cf = { c: pal.cuff, r: .5, t: 2 };
  const base = (x, y, z) => Math.min(palmSDF(x, y, z), finger(x, y, z, 2, 0, 3), finger(x, y, z, 3, 0, 3), knuckle(x, y, z), vent(x, y, z), armorF(x, y, z, 2), armorF(x, y, z, 3));
  const bm = (x, y, z) => { const p = Math.min(palmSDF(x, y, z), finger(x, y, z, 2, 0, 3), finger(x, y, z, 3, 0, 3)); if (Math.min(knuckle(x, y, z), vent(x, y, z), armorF(x, y, z, 2), armorF(x, y, z, 3)) < p - .0001) return arm; if (z > .094) return Math.abs(z - .112) < .02 ? dk : cf; return y < .018 || (z < .02 && y < .03 && z > -.02) ? dk : lea; };
  const key = JSON.stringify(pal); let gi = 0; const add = (sdf, m, a, b, par, st = .0023) => { const id = key + gi++; let geo = HANDS.get(id); if (!geo) { geo = G.sdfMesh(sdf, m, a, b, st); geo.userData.keep = 1; HANDS.set(id, geo); } const ms = new THREE.Mesh(geo, mat); ms.frustumCulled = false; ms.layers.set(1); ms.layers.enable(2); par.add(ms); return ms; };
  add(base, bm, [-.082, -.048, -.056], [.056, .074, .186], g);
  const prox = new THREE.Group(); prox.position.set(0, J[0][0], J[0][1]); g.add(prox); const pin = new THREE.Group(); pin.position.set(0, -J[0][0], -J[0][1]); prox.add(pin);
  const two = f => (x, y, z) => Math.min(f(x, y, z, 0), f(x, y, z, 1));
  const pS = two((x, y, z, i) => Math.min(finger(x, y, z, i, 0, 1), armorF(x, y, z, i))); add(pS, (x, y, z) => Math.min(armorF(x, y, z, 0), armorF(x, y, z, 1)) < two((a, b, c, i) => finger(a, b, c, i, 0, 1))(x, y, z) ? arm : lea, [-.048, -.002, -.056], [.004, .058, .020], pin);
  const dist = new THREE.Group(); dist.position.set(0, J[1][0], J[1][1]); pin.add(dist); const din = new THREE.Group(); din.position.set(0, -J[1][0], -J[1][1]); dist.add(din);
  add(two((x, y, z, i) => finger(x, y, z, i, 1, 3)), (x, y, z) => z > -.028 ? dk : lea, [-.048, -.048, -.052], [.004, .032, .006], din);
  g.userData.fingers = k => { prox.rotation.x = -k * .30; dist.rotation.x = k * .95; }; return g;
};
const forearm = (pal, mat) => { const b = new Bucket(); b.add(surf((u, v) => { const a = u * Math.PI * 2, r = lerp(.0500, .064, Math.pow(v, .9)) * (1 + .05 * Math.sin(v * 26 + Math.sin(a * 2) * 1.2) * smooth(0, .15, v) + .03 * Math.sin(a * 3 + v * 9)); return [Math.cos(a) * r * 1.02, Math.sin(a) * r * .92, v * .42]; }, 28, 36), { c: pal.sleeve, r: .8, t: pal.sleeveT ?? 8 }); const m = b.mesh(mat); return m; };

// ------- Dash displays (2D canvas -> emissive texture) -------
const mkScreen = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; return { c, x: c.getContext('2d'), t }; };
const F = (s, w = 700, i = 'italic') => `${i} ${w} ${s}px "Barlow Condensed","Arial Narrow",Arial,sans-serif`;
const dashTFT = (x, d) => { // race TFT: sweeping arc tacho, big italic speed
  x.fillStyle = '#01030a'; x.fillRect(0, 0, 512, 304);
  const P = t => [18 + t * 478, 214 - 168 * Math.pow(Math.sin(t * 1.45), .85)], N = 36, r = d.rpm / (d.max * 1000), rd = d.lim * .932 / (d.max * 1000);
  for (let i = 0; i < N; i++) { const a = i / N, b = (i + .82) / N, p = P(a), q = P(b), h = 26 + a * 20; x.fillStyle = a < r ? (a > rd ? '#ff4a3a' : d.rpm > d.lim * .9 ? '#fff0c0' : '#f4fbff') : (a > rd ? '#571019' : a > .62 ? '#1d55c8' : '#0c2147'); x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.lineTo(q[0] + 5, q[1] + h); x.lineTo(p[0] + 5, p[1] + h); x.fill(); }
  x.fillStyle = '#9fd4ff'; x.font = F(19, 600); x.textAlign = 'center'; for (let k = 2; k < d.max; k += 2) { const p = P(k / d.max); x.fillText(k, p[0] - 4, p[1] - 6); }
  x.textAlign = 'left'; x.fillStyle = '#ffe9a6'; x.font = F(78, 700, ''); x.fillText(d.gear || 'N', 22, 96); x.fillStyle = '#c9e6ff'; x.fillRect(20, 14, 34, 9);
  x.fillStyle = '#fff'; x.textAlign = 'right'; x.font = F(134, 800); x.fillText(d.spd, 446, 214); x.font = F(24, 600); x.fillText(d.unit, 500, 212);
  x.fillStyle = '#35d36d'; x.fillRect(14, 228, 484, 5); x.font = F(26, 600, ''); x.textAlign = 'left'; x.fillStyle = '#cfeaff';
  x.fillText('TC ' + d.tc, 98, 262); x.fillText('PWR 1', 176, 262); x.fillStyle = '#35d36d'; x.fillText('QS', 262, 262); x.fillStyle = d.whl ? '#ff5a4a' : '#5b87b8'; x.fillText('WHL', 308, 262); x.fillStyle = '#eaf6ff'; x.fillText('22:18', 430, 292); x.fillText(d.km.toFixed(1) + ' km', 300, 292); x.fillText('86°', 176, 292);
  x.fillStyle = '#f4fbff'; x.beginPath(); x.moveTo(42, 292); x.lineTo(42 + 30 * d.thr, 214); x.lineTo(82, 214); x.lineTo(70, 292); x.fill(); x.fillStyle = '#ff4a3a'; x.fillRect(88, 292 - 60 * d.brk, 6, 60 * d.brk);
};
const seg7 = (x, n, px, py, s) => { const m = [119, 36, 93, 109, 46, 107, 123, 37, 127, 111][n], w = s * .52, t = s * .1; const H = (a, b) => { x.beginPath(); x.moveTo(px + a + t, py + b); x.lineTo(px + a + w - t, py + b); x.lineTo(px + a + w - t * 1.7, py + b + t); x.lineTo(px + a + t * 1.7, py + b + t); x.fill(); }, V = (a, b) => x.fillRect(px + a, py + b + t * .6, t, s * .5 - t * .9); if (m & 1) H(0, 0); if (m & 8) H(0, s * .5 - t * .5); if (m & 64) H(0, s - t); if (m & 2) V(0, 0); if (m & 4) V(w - t, 0); if (m & 16) V(0, s * .5); if (m & 32) V(w - t, s * .5); };
const dashAnalog = (x, d) => { // analogue tacho + LCD panel
  x.fillStyle = '#000005'; x.fillRect(0, 0, 512, 304); const cx = 168, cy = 156, R = 138; x.save(); x.translate(cx, cy);
  const A = k => Math.PI * (.62 + k / d.max * 1.5); for (let k = 0; k <= d.max * 2; k++) { const a = A(k / 2), L = k % 2 ? 12 : 22; x.strokeStyle = k > d.lim / 500 - 1.5 ? '#ff2a30' : '#c9d2ff'; x.lineWidth = k % 2 ? 3 : 6; x.beginPath(); x.moveTo(Math.cos(a) * R, Math.sin(a) * R); x.lineTo(Math.cos(a) * (R - L), Math.sin(a) * (R - L)); x.stroke(); }
  x.fillStyle = '#e8ecff'; x.font = F(31, 600); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let k = 0; k <= d.max; k += 2) { const a = A(k); x.fillText(k, Math.cos(a) * (R - 43), Math.sin(a) * (R - 43)); } x.font = F(17, 500, ''); x.fillText('x1000 r/min', 0, 36);
  const a = A(clamp(d.rpm / 1000, 0, d.max)); x.strokeStyle = '#f2f5ff'; x.lineWidth = 7; x.beginPath(); x.moveTo(-Math.cos(a) * 20, -Math.sin(a) * 20); x.lineTo(Math.cos(a) * (R - 24), Math.sin(a) * (R - 24)); x.stroke(); x.fillStyle = '#0a0b14'; x.beginPath(); x.arc(0, 0, 20, 0, 7); x.fill(); x.restore(); x.textBaseline = 'alphabetic';
  x.fillStyle = '#c4c8ff'; x.beginPath(); x.moveTo(318, 60); x.lineTo(504, 60); x.lineTo(504, 214); x.lineTo(396, 298); x.lineTo(262, 270); x.quadraticCurveTo(340, 190, 318, 60); x.fill();
  x.fillStyle = '#0b0d28'; const s = String(d.spd); for (let i = 0; i < s.length; i++) seg7(x, +s[s.length - 1 - i], 446 - i * 42, 132, 66); if (d.gear) { x.fillStyle = '#0b0d28'; seg7(x, d.gear, 294, 226, 44); }
  x.font = F(25, 600, ''); x.fillText('22:18', 420, 92); x.fillText('A', 346, 92); x.fillRect(372, 74, 34 * d.thr + 3, 18); x.fillText('23.8', 400, 236);
};
const dashNaked = (x, d) => { // daylight-readable white TFT
  x.fillStyle = '#c3d8e0'; x.fillRect(0, 0, 512, 304); const r = d.rpm / (d.max * 1000); x.lineWidth = 34; for (let i = 0; i < 30; i++) { const t = i / 30; x.strokeStyle = t < r ? (t > .8 ? '#e02238' : '#17212b') : '#9fb7c2'; const X = 40 + t * 430, Y = 170 - 120 * Math.sin(t * 1.4); x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 10, Y); x.stroke(); }
  x.fillStyle = '#0d151c'; x.textAlign = 'right'; x.font = F(150, 800); x.fillText(d.spd, 440, 236); x.font = F(28, 600); x.fillText(d.unit, 498, 236); x.textAlign = 'left'; x.font = F(110, 800); x.fillText(d.gear || 'N', 36, 262); x.font = F(26, 600, ''); x.fillText('SPORT', 150, 286); x.fillText('14:06', 420, 286); x.fillText('11°', 260, 286); x.fillStyle = '#e02238'; x.fillRect(0, 0, 512, 10); };
// digital bar dash, themed per bike: th = [text, accent, dim, warning]
const dashBar = (x, d) => { const [fg, ac, dm, wr] = d.th; x.fillStyle = '#020306'; x.fillRect(0, 0, 512, 304); const N = 44, r = d.rpm / (d.max * 1000), red = d.lim * .93 / (d.max * 1000); for (let i = 0; i < N; i++) { const t = i / N, X = 14 + i * 11, h = 24 + 46 * Math.pow(t, 1.3); x.fillStyle = t < r ? (t > red ? wr : t > .55 ? fg : ac) : t > red ? '#401015' : dm; x.beginPath(); x.moveTo(X + 7, 86 - h); x.lineTo(X + 15, 86 - h); x.lineTo(X + 8, 86); x.lineTo(X, 86); x.fill(); }
  x.fillStyle = ac; x.font = F(20, 600); x.textAlign = 'center'; const st = d.max > 12 ? 2 : 1; for (let k = st; k < d.max; k += st) x.fillText(k, 18 + k / d.max * 484, 108); x.fillStyle = fg; x.textAlign = 'left'; x.font = F(168, 800); x.fillText(d.gear || 'N', 22, 248); x.textAlign = 'right'; x.font = F(150, 800); x.fillText(d.spd, 448, 242); x.font = F(26, 600); x.fillText(d.unit, 502, 240);
  x.fillStyle = ac; x.fillRect(0, 262, 512, 4); x.textAlign = 'left'; x.font = F(25, 600, ''); x.fillStyle = fg; x.fillText('22:18', 440, 292); if (d.boost) { x.fillText('BOOST', 14, 292); x.fillStyle = dm; x.fillRect(92, 274, 170, 18); x.fillStyle = d.bst > .8 ? wr : ac; x.fillRect(92, 274, 170 * d.bst, 18); x.fillStyle = fg; x.fillText((d.bst * 1.4).toFixed(1) + ' bar', 276, 292); } else { x.fillText('TC ' + d.tc, 14, 292); x.fillText('RACE', 88, 292); x.fillStyle = d.whl ? wr : ac; x.fillText('AW', 160, 292); x.fillStyle = fg; x.fillText('91°', 214, 292); x.fillText(d.km.toFixed(1) + ' km', 280, 292); }
  x.fillStyle = ac; x.fillRect(150, 250 - 120 * d.thr, 7, 120 * d.thr); x.fillStyle = wr; x.fillRect(162, 250 - 120 * d.brk, 7, 120 * d.brk); };
// round tacho on a colour screen for the twins
const dashDial = (x, d) => { const [fg, ac, dm, wr] = d.th; x.fillStyle = '#030203'; x.fillRect(0, 0, 512, 304); const cx = 160, cy = 158, R = 134, A = k => Math.PI * (.72 + k / d.max * 1.45); x.lineCap = 'butt'; x.lineWidth = 26; const r = d.rpm / 1000, red = d.lim * .93 / 1000; const arc = (a, b, c) => { x.strokeStyle = c; x.beginPath(); x.arc(cx, cy, R - 14, A(a), A(b)); x.stroke(); }; arc(0, d.max, dm); arc(red, d.max, '#5a1210'); arc(0, clamp(r, .02, d.max), r > red ? wr : ac);
  x.fillStyle = fg; x.font = F(27, 600); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let k = 0; k <= d.max; k += d.max > 9 ? 2 : 1) { const a = A(k); x.fillText(k, cx + Math.cos(a) * (R - 46), cy + Math.sin(a) * (R - 46)); } x.font = F(112, 800, ''); x.fillText(d.gear || 'N', cx, cy + 10); const a = A(clamp(r, 0, d.max)); x.strokeStyle = fg; x.lineWidth = 5; x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - 34), cy + Math.sin(a) * (R - 34)); x.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.stroke(); x.textBaseline = 'alphabetic';
  x.textAlign = 'right'; x.font = F(128, 800); x.fillText(d.spd, 496, 162); x.font = F(24, 600); x.fillStyle = ac; x.fillText(d.unit, 496, 192); x.fillRect(312, 208, 184, 3); x.fillStyle = fg; x.font = F(24, 600, ''); x.textAlign = 'left'; x.fillText('DTC ' + d.tc, 316, 242); x.fillText('SPORT', 412, 242); x.fillText('22:18', 316, 276); x.fillText('88°', 440, 276); x.fillStyle = ac; x.fillRect(312, 288, 184 * d.thr, 8); };
// white-faced race tacho with a small speed window
const dashWhite = (x, d) => { x.fillStyle = '#07080a'; x.fillRect(0, 0, 512, 304); const cx = 176, cy = 152, R = 142, A = k => Math.PI * (.70 + k / d.max * 1.42); x.fillStyle = '#e9ecec'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); x.strokeStyle = d.th[3]; x.lineWidth = 12; x.beginPath(); x.arc(cx, cy, R - 10, A(d.lim * .95 / 1000), A(d.max)); x.stroke(); for (let k = 0; k <= d.max * 2; k++) { const a = A(k / 2), L = k % 2 ? 10 : 20; x.strokeStyle = '#14181c'; x.lineWidth = k % 2 ? 2 : 5; x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5)); x.lineTo(cx + Math.cos(a) * (R - 5 - L), cy + Math.sin(a) * (R - 5 - L)); x.stroke(); }
  x.fillStyle = '#14181c'; x.font = F(30, 700); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let k = 0; k <= d.max; k += 2) { const a = A(k); x.fillText(k, cx + Math.cos(a) * (R - 42), cy + Math.sin(a) * (R - 42)); } const a = A(clamp(d.rpm / 1000, 0, d.max)); x.strokeStyle = '#d01824'; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - Math.cos(a) * 26, cy - Math.sin(a) * 26); x.lineTo(cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22)); x.stroke(); x.fillStyle = '#14181c'; x.beginPath(); x.arc(cx, cy, 18, 0, 7); x.fill(); x.textBaseline = 'alphabetic';
  x.fillStyle = '#b9c6b2'; x.fillRect(340, 84, 158, 92); x.fillRect(340, 190, 74, 74); x.fillStyle = '#10160e'; const s = String(d.spd); for (let i = 0; i < s.length; i++) seg7(x, +s[s.length - 1 - i], 452 - i * 46, 96, 68); if (d.gear) seg7(x, d.gear, 362, 200, 54); x.fillStyle = '#e9ecec'; x.font = F(22, 600, ''); x.fillText(d.unit, 460, 208); x.fillText('TEMP 62', 460, 250); };
// monochrome trip computer
const dashMono = (x, d) => { x.fillStyle = '#aab89a'; x.fillRect(0, 0, 512, 304); x.fillStyle = '#10170f'; const r = d.rpm / (d.max * 1000); for (let i = 0; i < 30; i++) if (i / 30 < r) x.fillRect(14 + i * 16.2, 14, 12, 30 + i * .8); x.globalAlpha = .12; for (let i = 0; i < 30; i++) x.fillRect(14 + i * 16.2, 14, 12, 30 + i * .8); x.globalAlpha = 1; const s = String(d.spd); for (let i = 0; i < s.length; i++) seg7(x, +s[s.length - 1 - i], 372 - i * 104, 88, 170); if (d.gear) seg7(x, d.gear, 26, 160, 96); x.textAlign = 'left'; x.font = F(30, 700, ''); x.fillText(d.unit, 450, 292 - 40); x.fillText('GEAR', 18, 146); x.fillText('22:18', 18, 294); x.fillText(d.km.toFixed(1) + ' km', 180, 294); };
// single round clock for the cruiser: a big needle speedometer you can read at a glance, rev counter arc inside it, and
// the exact speed and gear in the window
const dashClock = (x, d) => { const c = 256, mx = d.unit === 'mph' ? 120 : 200, st = d.unit === 'mph' ? 10 : 20, A = k => Math.PI * (.75 + k / mx * 1.5), P = (a, r) => [c + Math.cos(a) * r, c + Math.sin(a) * r];
  const g = x.createRadialGradient(c, c - 40, 20, c, c, 256); g.addColorStop(0, '#1d1a16'); g.addColorStop(1, '#060505'); x.fillStyle = g; x.fillRect(0, 0, 512, 512); x.lineCap = 'butt'; x.strokeStyle = '#e9d9b4'; x.lineWidth = 3; x.beginPath(); x.arc(c, c, 247, A(0), A(mx)); x.stroke();
  for (let k = 0; k <= mx; k += st / 4) { const a = A(k), big = k % st === 0, L = big ? 32 : k % (st / 2) === 0 ? 20 : 12; x.lineWidth = big ? 8 : 4; x.strokeStyle = big ? '#fff4d8' : '#b9a987'; x.beginPath(); x.moveTo(...P(a, 244)); x.lineTo(...P(a, 244 - L)); x.stroke(); }
  x.fillStyle = '#fff4d8'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = F(52, 700, ''); for (let k = 0; k <= mx; k += st) x.fillText(k, ...P(A(k), 178));
  const N = 30, r = clamp(d.rpm / d.lim); for (let i = 0; i < N; i++) { const a = A(0) + (A(mx) - A(0)) * (i / N), b = a + (A(mx) - A(0)) * (.74 / N); x.strokeStyle = i / N < r ? (i > 26 ? '#ff3a24' : '#ffb040') : i > 26 ? '#46130d' : '#322a1c'; x.lineWidth = 13; x.beginPath(); x.arc(c, c, 128, a, b); x.stroke(); }
  x.fillStyle = '#fff'; x.font = F(118, 800, ''); x.fillText(d.spd, c, 372); x.font = F(32, 600, ''); x.fillStyle = '#cdbb95'; x.fillText(d.unit, c, 440); x.fillStyle = '#ffb040'; x.font = F(74, 800, ''); x.fillText(d.gear || 'N', c, 186);
  const a = A(clamp(d.spd, 0, mx)), n = [Math.cos(a + 1.5708), Math.sin(a + 1.5708)], t = P(a, 232), h = P(a, -40); x.fillStyle = '#ff4a26'; x.beginPath(); x.moveTo(h[0] + n[0] * 10, h[1] + n[1] * 10); x.lineTo(t[0] + n[0] * 3.5, t[1] + n[1] * 3.5); x.lineTo(t[0] - n[0] * 3.5, t[1] - n[1] * 3.5); x.lineTo(h[0] - n[0] * 10, h[1] - n[1] * 10); x.fill(); x.fillStyle = '#c9c4ba'; x.beginPath(); x.arc(c, c, 24, 0, 7); x.fill(); x.fillStyle = '#2a2723'; x.beginPath(); x.arc(c, c, 15, 0, 7); x.fill(); x.textBaseline = 'alphabetic'; };
const DASH = [ // draw, brightness, tint, light it throws on the cockpit
  [dashTFT, 2.6, [.82, .97, 1.06], [.42, .80, 1.05]], [dashAnalog, 2.6, [.62, .7, 1.5], [.40, .46, 1.35]], [dashNaked, 1.15, [.95, 1, 1], [.1, .1, .1]], [dashClock, 1.7, [1.04, .97, .86], [.55, .38, .18]], [dashBar, 2.3, [1, 1, 1], null], [dashDial, 2.2, [1, .98, .95], null], [dashWhite, .85, [.95, 1, 1.1], [.30, .34, .40]], [dashMono, .62, [.95, 1.05, .9], [.22, .28, .18]]];


// ------- shared cockpit parts -------
const lever = (b, s, mt, px, py, pz, len, yaw) => { // curved blade with ball end; s = side
  const sh = new THREE.Shape(); sh.moveTo(0, -.009); sh.bezierCurveTo(len * .3, -.016, len * .55, -.012, len, .004); sh.absarc(len, .009, .0062, -1.4, 1.7, false); sh.bezierCurveTo(len * .55, .004, len * .3, .002, 0, .010); sh.closePath(); b.add(extr(sh, .008, .0018), mt, [px, py, pz], [-Math.PI / 2 - .12, 0, s > 0 ? yaw : Math.PI - yaw], [1, s > 0 ? 1 : -1, 1]); };
const switchgear = (b, s, x, y, z, ry, rz) => { b.add(rbox(.052, .044, .046, .009), M.abs, [x, y, z], [0, ry, rz]); b.add(rbox(.02, .008, .013, .003), { c: [.03, .03, .032], r: .4 }, [x - s * .008, y + .024, z + .01], [0, ry, rz]); b.add(rbox(.013, .013, .008, .004), s > 0 ? { c: [.5, .02, .02], r: .35, k: .6 } : { c: [.55, .3, .03], r: .35, k: .6 }, [x, y + .008, z + .025], [0, ry, rz]); b.add(rbox(.02, .007, .008, .003), { c: [.08, .08, .085], r: .4 }, [x + s * .004, y - .010, z + .025], [0, ry, rz]); b.add(cyl(.003, .003, .012, 10), { c: [.1, .9, .25], t: 9 }, [x - s * .018, y + .0235, z - .008], [0, 0, 0], [.8, .15, .8]); };
const reservoir = (b, x, y, z) => { b.add(lathe([[0, -.024], [.021, -.024], [.0225, -.02], [.0225, .012], [.021, .016], [0, .016]]), M.fluid, [x, y, z], [.18, 0, .08]); b.add(lathe([[0, .031], [.022, .031], [.0245, .028], [.0245, .013], [.0225, .012], [0, .012]]), M.abs, [x, y, z], [.18, 0, .08]); for (const a of [.6, 2.7, 4.8]) b.add(cyl(.0028, .0028, .004, 8), M.steel, [x + Math.cos(a) * .017, y + .031, z + Math.sin(a) * .017]); b.add(rbox(.007, .03, .02, .002), M.alu, [x - .0265, y - .008, z]); };
const forkCap = (b, x, y, z, k = 1) => { b.add(lathe([[.0, .0], [.030, .0], [.030, .006], [.0285, .009], [0, .009]]), M.blk, [x, y, z]); b.add(lathe([[0, .021], [.0215, .021], [.0245, .018], [.0245, .008], [.0265, .007], [.0265, .0]], 40), k ? M.turned : M.steel, [x, y, z]); b.add(cyl(.009, .009, .008, 6), { c: [.05, .2, .55], r: .3, m: .9 }, [x, y + .024, z]); b.add(rbox(.013, .002, .0022, .0008), M.abs, [x, y + .0285, z]); };
const mats = (glass) => { const U = G.U; const base = { ...U, uLiv: { value: new THREE.Color() }, uShift: { value: 0 }, uA: { value: 0 } }; const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: base, side: THREE.DoubleSide }); return m; };
const scrMat = (tex, gain, tint) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SCREEN_FS, uniforms: { ...G.U, map: { value: tex }, uGain: { value: gain }, uTint: { value: new THREE.Color(...tint) } } });
const planeAttrs = g => { const n = g.attributes.position.count; g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); return g; };
const mount = (o, layers = [1]) => { o.frustumCulled = false; o.layers.set(layers[0]); layers.slice(1).forEach(l => o.layers.enable(l)); return o; };

Object.assign(G.geo, { rbox, lathe, cyl, tube, surf, extr, Bucket, M, mats });
// frame built from an outboard grip axis
const gripFrame = (p, dir) => { const g = new THREE.Group(); const X = V3(...dir).normalize(), Z = V3(0, 0, 1); Z.addScaledVector(X, -Z.dot(X)).normalize(); const Y = Z.clone().cross(X); g.matrixAutoUpdate = true; g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); g.position.set(...p); return g; };

// the rider's own legs: thigh, knee, shin and boot on each side (hip, knee, ankle)
const legs = (b, fx, hip, knee, foot, cloth, boot) => { for (const s of [-1, 1]) { const X = p => [p[0] * s, p[1], p[2]], L = (a, c, r0, r1, n = 22) => { const A = V3(...X(a)), B = V3(...X(c)), d = B.clone().sub(A), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()); const g = surf((u, v) => { const an = u * 6.2832, r = lerp(r0, r1, v) * (1 + .05 * Math.sin(v * 9 + an) + .04 * Math.sin(an * 2 + v * 5)); const p = V3(Math.cos(an) * r, (v - .5) * len * 1.05, Math.sin(an) * r).applyQuaternion(q).add(A.clone().add(B).multiplyScalar(.5)); return [p.x, p.y, p.z]; }, 20, n); b.add(g, { c: cloth, r: .85, t: 8 }); };
    L(hip, knee, .092, .066); const k = new THREE.SphereGeometry(.069, 20, 16); b.add(k, { c: cloth, r: .85, t: 8 }, X(knee)); L(knee, foot, .064, .050); const d = [0, foot[1] - .055, foot[2] - .075]; b.add(rbox(.098, .105, .285, .045), { c: boot, r: .5, t: 2 }, [s * fx, d[1], d[2]], [-.06, s * -.10, 0]); } };

G.buildBike = bike => {
  const kind = bike.kind, route = bike, sport = kind === 'sport', naked = !sport, cruiser = kind === 'cruiser', moto = kind === 'moto', root = new THREE.Group(), steer = new THREE.Group(), front = new THREE.Group(), mat = mats(); mat.uniforms.uLiv.value.setRGB(...route.livery); root.add(steer);
  const pal = route.glove, A = new Bucket(), T = new Bucket(), W = new Bucket(); const paint = { ...M.paint, c: bike.paint }, tankP = { c: bike.paint, r: .33, m: .55, k: 1 }, accent = { c: bike.accent || [.62, .012, .035], r: .3, m: .85, k: 1 }, anod = { c: bike.anod || [.03, .16, .5], r: .3, m: .9, k: 1 }, chrome = { c: [.80, .82, .84], r: .10, m: 1, k: .5 };
  const stem = naked ? [0, 1.0, .10] : [0, .93, .27]; steer.position.set(...stem); front.position.set(...stem); front.userData.y = stem[1]; root.add(front); const st = p => [p[0] - stem[0], p[1] - stem[1], p[2] - stem[2]];
  // --- dash ---
  const D = cruiser ? { p: [0, 1.112, -.075], tilt: .50, w: .146, h: .146 } : moto ? { p: [0, 1.128, -.068], tilt: .60, w: .092, h: .055 } : naked ? { p: [0, 1.105, -.035], tilt: .62, w: .118, h: .070 } : { p: [0, 1.0, 0], tilt: .50, w: .116, h: .069 };
  const style = route.dash, scr = mkScreen(512, style === 3 ? 512 : 304), [draw, gain, tint, glowC] = DASH[style];
  const dash = new THREE.Group(); dash.position.set(...D.p); dash.rotation.x = -D.tilt; (naked ? steer : root).add(dash); if (naked) dash.position.set(...st(D.p));
  const db = new Bucket(); if (cruiser) { db.add(lathe([[0, -.062], [.036, -.060], [.068, -.038], [.0805, -.008], [.081, .004], [.0775, .0065], [.0735, .002], [.0730, -.001], [0, -.001]], 56), chrome, [0, 0, 0], [Math.PI / 2, 0, 0]); } else { db.add(rbox(D.w + .036, D.h + .030, .026, .011), M.abs, [0, 0, -.015]); db.add(rbox(D.w + .006, D.h + .006, .004, .002), M.gloss, [0, 0, -.001]);
  db.add(surf((u, v) => { const a = u * 2 - 1; return [a * (D.w * .5 + .02), D.h * .5 + .016 + .010 * (1 - a * a) + v * .012, -.028 + v * .045]; }, 16, 4), M.abs); // sun hood
  db.add(rbox(.007, .007, .005, .003), { c: [.25, .7, 1], t: 9 }, [D.w * .5 + .011, .008, 0]); db.add(rbox(.007, .007, .005, .003), { c: [.03, .06, .02], r: .3 }, [D.w * .5 + .011, -.012, 0]);
  db.add(rbox(style === 1 ? .013 : .020, style === 1 ? .013 : .006, .006, .003), { c: [.86, .92, 1], m: 1, t: 9 }, [style === 1 ? -.004 : 0, D.h * .5 + .0095, .002]); } dash.add(db.mesh(mat));
  const dm = scrMat(scr.t, gain, tint); const dscr = mount(new THREE.Mesh(planeAttrs(cruiser ? new THREE.CircleGeometry(.0730, 56) : new THREE.PlaneGeometry(D.w, D.h)), dm)); dscr.position.z = .0015; dash.add(dscr);
  const V = { root, steer, dash, mat, D, screenTex: scr.t, dashMat: dm, naked, bike }; { const h = c => new THREE.Color(c), t = bike.theme && h(bike.theme[1]).lerp(h(bike.theme[0]), .35); V.dashC = glowC || [t.r * .9, t.g * .9, t.b * .9]; }
  V.view = cruiser ? { S: [0, 1.400, .700], T: [0, 1.375, .660], pS: -13.5, pT: -15, el: [.56, 1.04, .68] } : moto ? { S: [0, 1.560, .600], T: [0, 1.470, .540], pS: -17.5, pT: -22.5, el: [.55, 1.20, .56] } : naked ? { S: [0, 1.495, .650], T: [0, 1.350, .575], pS: -17.5, pT: -25, el: [.50, 1.13, .60] } : { S: [0, 1.418, .650], T: [0, 1.272, .560], pS: -14.5, pT: -21.6 };
  V.drawDash = d => { d.max = bike.dmax; d.lim = bike.limit; d.th = bike.theme; d.boost = bike.boost; d.bst = clamp(d.thr * Math.pow(d.rpm / bike.limit, 1.3) * 1.15); draw(scr.x, d); scr.t.needsUpdate = true; };
  let gripR, gripL, gx;
  if (!naked) {
    // ===== supersport =====
    const rim = a => [.208 * Math.sin(a), 1.035 + .178 * Math.pow(Math.max(Math.cos(a), 0), .82), .022 - .03 * Math.abs(Math.sin(a))];
    const wsF = (u, v) => { const a = (u * 2 - 1) * 1.5, r = rim(a), k = Math.pow(v, .9); const n = [.165 * Math.sin(a), .985 + .045 * Math.cos(a), -.46 + .16 * Math.pow(Math.abs(Math.sin(a)), 2)]; return [lerp(r[0], n[0], k), lerp(r[1], n[1], k) + .052 * Math.sin(Math.PI * v) * (.35 + .65 * Math.cos(a)), lerp(r[2], n[2], k)]; };
    const gm = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: GLASS_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...G.U, map: { value: scr.t }, uCamO: { value: V3() }, uDc: { value: V3(...D.p) }, uDx: { value: V3(1, 0, 0) }, uDy: { value: V3(0, Math.cos(D.tilt), -Math.sin(D.tilt)) }, uDs: { value: new THREE.Vector2(D.w, D.h) }, uTintA: { value: route.screenTint }, uDashR: { value: route.dashRefl }, uDropK: { value: route.screenTint > .5 ? 3.8 : .55 }, uGain: { value: gain }, uTint: { value: new THREE.Color(...tint) }, uLiv: { value: new THREE.Color(...route.livery) } } });
    gm.uniforms.uInner = { value: 0 }; const gi = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: GLASS_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: { ...gm.uniforms, uInner: { value: 1 }, uTintA: { value: route.innerTint } } });
    const inF = (u, v) => { const r = rim((u * 2 - 1) * 1.5); return [r[0] * .985, lerp(r[1] - .003, Math.min(1.012, r[1] - .003), v), r[2] - .004 - .15 * Math.sin(v * Math.PI / 2)]; }; const wi = mount(new THREE.Mesh(planeAttrs(surf(inF, 40, 14)), gi)); wi.renderOrder = 6; root.add(wi);
    const ws = mount(new THREE.Mesh(planeAttrs(surf(wsF, 48, 24)), gm)); ws.renderOrder = 5; root.add(ws); V.glass = gm;
    const RP = []; for (let i = 0; i <= 24; i++) RP.push(rim((i / 12 - 1) * 1.55)); A.add(tube(RP, .0030, 80, 8), M.rub);
    // action-cam foot with three prongs on top of the screen
    A.add(rbox(.030, .009, .026, .003), M.abs, [0, 1.219, .004]); for (const i of [-1, 0, 1]) A.add(rbox(.0042, .020, .014, .002), M.abs, [i * .0085, 1.232, .002]); A.add(cyl(.004, .004, .034, 10), M.steel, [0, 1.231, .002], [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) {
      const X = (a) => a.map((p) => [p[0] * s, p[1], p[2]]);
      const L = X([[.05, .985, -.47], [.20, 1.05, -.22], [.200, 1.035, -.004]]), H = X([[.10, .955, -.50], [.30, 1.02, -.24], [.292, .990, .020]]), O = X([[.12, .86, -.50], [.385, .92, -.24], [.392, .885, .055]]), W = X([[.12, .70, -.45], [.35, .68, -.22], [.36, .66, .08]]);
      const cat = (a, b, c, d, t) => { const q = t * 3, i = Math.min(2, Math.floor(q)), f = q - i, P = [a, a, b, c, d, d], p0 = P[i], p1 = P[i + 1], p2 = P[i + 2], p3 = P[i + 3]; return [0, 1, 2].map(k => .5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f * f * f)); };
      const f = (u, v) => cat(bez(...L, u), bez(...H, u), bez(...O, u), bez(...W, u), v); A.add(surf(s > 0 ? f : (u, v) => f(1 - u, v), 26, 26), paint);
      const RE = []; for (let i = 0; i <= 16; i++) RE.push(f(1, i / 16)); A.add(tube(RE, .0065, 40, 8), M.gloss); // bright rolled rear edge
      // inner carbon panel from dash to fairing, with a duct slot
      A.add(surf((u, v) => { const a = [s * lerp(.072, .198, u), lerp(1.02, 1.032, u), -.012 - .03 * u], b = [s * lerp(.080, .372, u), lerp(.955, .895, u), .03 + .015 * u]; const k = v, sag = .03 * Math.sin(Math.PI * v); return [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - sag, lerp(a[2], b[2], k) - .02 * Math.sin(Math.PI * u)]; }, 14, 14), M.carbon);
      A.add(rbox(.075, .012, .02, .005), M.gloss, [s * .155, 1.018, .012], [.4, s * -.25, s * -.15]); A.add(rbox(.060, .004, .012, .002), M.alu, [s * .155, 1.0255, .015], [.4, s * -.25, s * -.15]);
      // blade mirror
      const my = s > 0 ? .30 : .05; A.add(tube([[s * .262, 1.012, -.18], [s * .30, 1.026, -.175], [s * .33, 1.03, -.165]], .0075, 12, 8), M.abs);
      A.add(rbox(.150, .030, .012, .005), M.gloss, [s * .385, 1.035 + (s > 0 ? .016 : 0), -.150], [-.10, s * -.22, s * my]); A.add(rbox(.138, .0225, .004, .002), M.mirror, [s * .384, 1.0352 + (s > 0 ? .016 : 0), -.1435], [-.10, s * -.22, s * my]);
      A.add(rbox(.12, .003, .055, .0015), M.carbon, [s * .40, .955, -.20], [.1, 0, s * -.12]); // winglet
    }
    // cowl floor, headstock and airbox: nothing under the dash is see-through
    A.add(surf((u, v) => { const a = u * 2 - 1, w = lerp(.192, .06, v * v); return [a * w, lerp(1.004, .925, v) + .010 * a * a, lerp(-.035, -.45, v)]; }, 14, 12), { c: [.006, .006, .007], r: .8 });
    A.add(rbox(.46, .34, .60, .06), { c: [.007, .007, .008], r: .85 }, [0, .665, .02]); A.add(rbox(.30, .16, .22, .04), { c: [.009, .009, .010], r: .75 }, [0, .80, .20]); for (let i = 0; i < 5; i++) A.add(tube([[-.16 + i * .02, .845, -.02 + i * .03], [-.02 * i, .875 - i * .004, .05 + i * .02], [.17 - i * .015, .842, .02 + i * .035]], .0042, 24, 6), M.hose);
    // subframe, front tank edge, tank
    A.add(rbox(.16, .02, .05, .008), M.abs, [0, .955, .03], [-.3, 0, 0]); A.add(tube([[-.10, .965, .06], [0, .985, .045], [.10, .965, .06]], .0055, 30, 8), M.hose);
    A.add(surf((u, v) => { const a = (u * 2 - 1) * Math.PI * .62, w = lerp(.10, .165, Math.sin(clamp(v * 1.25) * Math.PI * .5)) * (1 - .42 * smooth(.55, 1, v)); return [Math.sin(a) * w, .755 + (.185 * Math.sin(clamp(v * 2.2 + .28, 0, 1) * Math.PI * .5) - .05 * smooth(.5, 1, v)) * Math.max(Math.cos(a), -.3) + .02, .36 + v * .42]; }, 32, 24), paint);
    A.add(lathe([[0, .010], [.03, .010], [.034, .007], [.036, 0]], 36), M.blk, [0, .945, .50], [.08, 0, 0]);
    // --- steering assembly ---
    const cl = new THREE.Shape(); cl.moveTo(-.168, .022); cl.bezierCurveTo(-.168, .06, -.10, .056, -.085, .030); cl.bezierCurveTo(-.05, .012, .05, .012, .085, .030); cl.bezierCurveTo(.10, .056, .168, .06, .168, .022); cl.bezierCurveTo(.168, -.012, .10, -.03, .042, -.062); cl.bezierCurveTo(.02, -.076, -.02, -.076, -.042, -.062); cl.bezierCurveTo(-.10, -.03, -.168, -.012, -.168, .022);
    T.add(extr(cl, .012, .0025), ['midnight', 'wasp', 'tempesta'].includes(bike.id) ? { c: [.26, .26, .28], r: .34, m: .9 } : M.carbon, [0, -.006, -.018], [-Math.PI / 2 + .34, 0, 0]);
    forkCap(T, .132, .012, -.045); forkCap(T, -.132, .012, -.045, 0);
    T.add(lathe([[.011, .012], [.023, .012], [.0265, .008], [.0265, .0], [.011, 0], [.011, .012]], 36), M.turned, [0, -.004, .034], [.34, 0, 0]); T.add(cyl(.011, .011, .006), M.abs, [0, -.001, .034], [.34, 0, 0]);
    T.add(cyl(.017, .019, .02), M.abs, [-.008, .010, -.040], [.34, 0, 0]); T.add(cyl(.013, .013, .006), M.steel, [-.008, .021, -.037], [.34, 0, 0]); T.add(rbox(.003, .026, .014, .0014), M.blk, [-.008, .035, -.034], [.34, .5, 0]);
    T.add(cyl(.0105, .0105, .15, 18), anod, [.01, .020, -.088], [0, 0, Math.PI / 2 + .04]); T.add(cyl(.0055, .0055, .24, 12), M.alu, [.02, .020, -.088], [0, 0, Math.PI / 2 + .04]); T.add(cyl(.0125, .0125, .014, 18), M.gold, [-.06, .023, -.088], [0, 0, Math.PI / 2 + .04]); T.add(cyl(.0125, .0125, .014, 18), M.gold, [.08, .017, -.088], [0, 0, Math.PI / 2 + .04]);
    reservoir(T, .150, .058, -.120);
    gripR = [.325, .008, -.055]; gx = [.93, -.13, .30];
    T.add(tube([[.150, .058, -.12], [.165, .028, -.135], [.19, .012, -.125], [.205, .012, -.115]], .005, 24, 8), M.hose);
    T.add(tube([[.205, .010, -.12], [.17, .05, -.18], [.08, .045, -.21], [.02, -.02, -.19]], .0048, 40, 8), M.hose); T.add(tube([[-.21, .012, -.12], [-.17, .055, -.185], [-.07, .05, -.20], [-.01, -.02, -.18]], .0048, 40, 8), M.hose); T.add(tube([[.25, -.012, -.075], [.19, -.02, -.02], [.10, -.05, -.02]], .0046, 30, 8), M.hose); T.add(tube([[.25, -.004, -.09], [.20, .03, -.06], [.17, .02, .01], [.12, -.05, .0]], .0036, 30, 8), M.hose);
  } else if (cruiser) {
    // ===== big V-twin cruiser: teardrop tank, chrome console, pulled-back bars =====
    const tk = (u, v) => { const a = (u * 2 - 1) * Math.PI * .60, w = lerp(.085, .200, Math.sin(clamp(v * 1.25) * Math.PI * .5)) * (1 - .62 * smooth(.45, 1, v)), c = Math.cos(a); return [Math.sin(a) * w, .815 + (.185 * Math.sin(clamp(v * 1.7 + .30, 0, 1) * Math.PI * .5) - .085 * smooth(.40, 1, v)) * Math.max(Math.sign(c) * Math.pow(Math.abs(c), .80), -.35), .11 + v * .56]; };
    A.add(surf(tk, 52, 36), tankP); for (const e of [.30, .70]) for (const k of [0, .012]) { const L = []; for (let i = 0; i <= 24; i++) { const v = .05 + i / 24 * .80, p = tk(e + (e < .5 ? k : -k) + .07 * (e < .5 ? 1 : -1) * Math.sin(v * 3), v); L.push([p[0] * 1.004, p[1] + .0012, p[2]]); } A.add(tube(L, .0016, 60, 6), { c: bike.livery, r: .3, m: .6 }); }
    A.add(surf((u, v) => { const a = u * 2 - 1, w = lerp(.034, .020, v) * (1 - .3 * Math.pow(2 * v - 1, 4)); const p = tk(.5, .06 + v * .80); return [a * w, p[1] + .010 * (1 - Math.pow(a, 4)) - .002, p[2]]; }, 14, 30), chrome); for (const z of [.27, .40]) { const p = tk(.5, (z - .11) / .56); A.add(lathe([[0, .020], [.022, .019], [.029, .014], [.031, .004], [.031, 0]], 36), chrome, [0, p[1] + .006, z], [.05 + (z > .3 ? .16 : 0), 0, 0]); }
    A.add(surf((u, v) => { const a = (u * 2 - 1) * 1.3; return [Math.sin(a) * lerp(.10, .19, v), .800 + .060 * Math.cos(a) - .02 * v, .66 + v * .42]; }, 20, 12), { c: [.085, .042, .020], r: .55, t: 2 });
    A.add(rbox(.24, .36, .50, .07), { c: [.012, .012, .014], r: .7 }, [0, .64, .16]); for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) A.add(rbox(.13, .008, .15, .003), { c: [.10, .10, .105], r: .4, m: .8 }, [s * .10, .78 - i * .022, .10 + s * .03], [0, 0, s * -.08]); A.add(lathe([[0, .024], [.055, .022], [.068, .012], [.070, 0], [0, 0]], 40), chrome, [s * .205, .70, .33], [0, 0, -s * Math.PI / 2]); A.add(tube([[s * .15, .72, .10], [s * .22, .60, .16], [s * .20, .40, .50]], .026, 30, 14), chrome); }
    { // nacelle, fork covers, headlight and spotlight bar, valanced fender: all of it turns with the bars
      const w = (g, m, p, ...r) => W.add(g, m, st(p), ...r), tb = (pts, r, n = 24, s = 12) => tube(pts.map(st), r, n, s);
      w(rbox(.235, .20, .20, .075), tankP, [0, .935, -.115], [.42, 0, 0]); w(new THREE.SphereGeometry(.112, 40, 28), chrome, [0, .945, -.270], [0, 0, 0], [1, .98, 1.18]); w(new THREE.TorusGeometry(.107, .009, 10, 48), chrome, [0, .945, -.335]);
      w(surf((u, v) => { const a = u * 2 - 1; return [a * lerp(.118, .085, v), 1.034 - .010 * a * a - .030 * v * v, lerp(.055, -.235, v)]; }, 16, 14), chrome, [0, 0, 0]);
      for (const s of [-1, 1]) { W.add(tb([[s * .112, .992, .075], [s * .112, .86, -.005], [s * .112, .70, -.105]], .037, 20, 18), chrome); W.add(tb([[s * .112, .72, -.09], [s * .105, .31, -.36]], .027, 12, 14), M.alu); w(new THREE.SphereGeometry(.052, 22, 16), chrome, [s * .245, .925, -.215], [0, 0, 0], [1, 1, 1.25]); w(new THREE.TorusGeometry(.050, .006, 8, 30), chrome, [s * .245, .925, -.262]); w(new THREE.SphereGeometry(.026, 16, 12), { c: [.75, .28, .02], r: .25, k: 1, t: 6 }, [s * .345, .905, -.170], [0, 0, 0], [1, 1, 1.35]); }
      W.add(tb([[-.345, .905, -.165], [-.16, .895, -.20], [0, .885, -.21], [.16, .895, -.20], [.345, .905, -.165]], .0085, 40, 10), chrome); }
    { for (const s of [-1, 1]) { A.add(tube([[s * .10, .62, -.02], [s * .30, .64, -.01], [s * .385, .55, 0], [s * .375, .38, .01], [s * .28, .30, .03], [s * .10, .29, .05]], .0145, 50, 12), chrome); A.add(rbox(.11, .018, .32, .008), M.blk, [s * .295, .315, .02], [-.10, 0, 0]); } legs(A, .285, [.13, .80, .68], [.255, .875, .215], [.29, .43, .055], [.034, .043, .066], [.055, .030, .016]); }
    T.add(rbox(.24, .018, .075, .008), chrome, [0, -.006, -.004]); for (const s of [-1, 1]) { forkCap(T, s * .100, -.002, -.010); T.add(cyl(.016, .019, .085, 18), chrome, [s * .042, .040, .006], [.18, 0, 0]); T.add(rbox(.040, .030, .040, .008), chrome, [s * .042, .088, .000]);
      T.add(tube([[0, .090, .000], [s * .08, .091, -.002], [s * .17, .118, -.020], [s * .27, .118, .010], [s * .36, .092, .075], [s * .44, .066, .118]], .0132, 60, 16), chrome);
      T.add(tube([[s * .315, .108, .040], [s * .345, .175, .010], [s * .375, .205, .000]], .0055, 16, 8), chrome); T.add(lathe([[0, -.022], [.026, -.018], [.046, -.004], [.049, .002], [0, .002]], 36), chrome, [s * .395, .222, .000], [Math.PI / 2 - .10, 0, s * -.12]); T.add(lathe([[0, .003], [.045, .003], [.045, .002]], 36), M.mirror, [s * .395, .222, .001], [Math.PI / 2 - .10, 0, s * -.12]); }
    reservoir(T, .300, .140, .005); gripR = [.418, .073, .108]; gx = [.915, -.115, .385]; T.add(tube([[.28, .10, -.02], [.18, .05, -.10], [.05, -.02, -.16]], .0050, 40, 8), M.hose); T.add(tube([[-.28, .10, -.02], [-.18, .05, -.10], [-.05, -.02, -.16]], .0050, 40, 8), M.hose);
  } else if (moto) {
    // ===== supermoto: tall braced bar, hand guards, splayed shrouds, flat bench seat =====
    A.add(surf((u, v) => { const a = (u * 2 - 1) * 1.45, w = lerp(.062, .118, smooth(.0, .9, v)); return [Math.sin(a) * w, .905 - .035 * Math.sin(v * 3) + .035 * Math.cos(a), .20 + v * .82]; }, 22, 24), { c: [.02, .02, .022], r: .7, t: 2 }); A.add(rbox(.075, .012, .10, .006), M.abs, [0, .945, .235], [.10, 0, 0]); A.add(lathe([[0, .020], [.026, .020], [.031, .015], [.033, 0]], 30), M.abs, [0, .940, .205], [.12, 0, 0]);
    A.add(rbox(.15, .34, .46, .05), { c: [.012, .012, .014], r: .7 }, [0, .70, .10]); for (const s of [-1, 1]) { A.add(surf((u, v) => { const k = s > 0 ? u : 1 - u; return [s * (.070 + .135 * Math.sin(k * 1.9) * (1 - .30 * v) + .03 * v * (1 - k)), lerp(.955, .640, v) - .055 * k + .03 * Math.sin(k * 3), lerp(.24, -.20, k) + .10 * v]; }, 24, 16), { ...tankP, m: .1, t: 0 }); A.add(surf((u, v) => { const k = s > 0 ? u : 1 - u; return [s * (.074 + .137 * Math.sin((.45 + k * .5) * 1.9) * (1 - .30 * (.25 + v * .35)) + .004), lerp(.955, .640, .25 + v * .35) - .055 * (.45 + k * .5) + .03 * Math.sin((.45 + k * .5) * 3), lerp(.24, -.20, .45 + k * .5) + .10 * (.25 + v * .35) - .002]; }, 12, 8), { c: bike.livery, r: .4, k: 1 }); }
    A.add(surf((u, v) => { const a = u * 2 - 1; return [a * lerp(.075, .105, v), lerp(1.075, .86, v), -.175 - .05 * (1 - a * a) + .05 * v]; }, 14, 12), { ...tankP, m: .1 }); 
    { const tb = (pts, r) => tube(pts.map(st), r, 14, 14); W.add(surf((u, v) => { const a = u * 2 - 1, h = 1 - Math.pow(Math.abs(v * 2 - .9), 2.6) * .35; return st([a * lerp(.050, .072, Math.sin(v * 2.6)) * h * (1 - .45 * smooth(.72, 1, v)), .955 - .020 * a * a - .05 * v - .11 * v * v, lerp(-.10, -.80, v)]); }, 14, 26), { ...tankP, m: .1, r: .5 }); for (const s of [-1, 1]) { W.add(tb([[s * .092, .99, .09], [s * .092, .62, -.13]], .026), M.gold); W.add(tb([[s * .092, .64, -.12], [s * .088, .31, -.33]], .022), M.alu); } }
    legs(A, .24, [.13, .92, .74], [.215, .845, .26], [.215, .43, .46], [.42, .42, .44], [.03, .03, .032]);
    T.add(rbox(.225, .020, .060, .007), anod.c && { c: [.16, .16, .17], r: .35, m: .9 }, [0, -.004, 0]); T.add(lathe([[.010, .012], [.020, .012], [.022, .008], [.022, 0]], 30), M.turned, [0, .004, .012]); T.add(rbox(.125, .036, .040, .012), { c: [.70, .24, .01], r: .7, t: 8 }, [0, .104, -.006]);
    for (const s of [-1, 1]) { forkCap(T, s * .092, .000, -.004); T.add(rbox(.034, .040, .040, .006), M.blk, [s * .046, .024, -.004]); T.add(tube([[0, .046, -.004], [s * .07, .047, -.004], [s * .125, .066, -.006], [s * .195, .098, -.004], [s * .29, .097, .020], [s * .42, .078, .060]], .0132, 60, 14), { c: [.30, .31, .33], r: .32, m: .95 }); T.add(tube([[0, .100, -.006], [s * .165, .096, -.005]], .0058, 14, 10), M.alu);
      T.add(surf((u, v) => { const k = s > 0 ? u : 1 - u; return [s * lerp(.285, .500, k), .100 + (v - .5) * lerp(.085, .115, Math.sin(k * 3)) + .008, -.045 - .055 * Math.sin(k * 2.7) + .055 * k * k - .012 * Math.pow(v * 2 - 1, 2)]; }, 20, 10), { ...tankP, m: .1, r: .5 }); T.add(tube([[s * .27, .102, .012], [s * .29, .100, -.040], [s * .40, .098, -.085], [s * .485, .092, -.030], [s * .488, .072, .070]], .0062, 40, 8), M.blk); }
    reservoir(T, .235, .118, -.020); gripR = [.402, .080, .055]; gx = [.962, -.10, .255]; T.add(tube([[.25, .07, -.03], [.14, .02, -.13], [.02, -.06, -.16]], .0046, 40, 8), M.hose); T.add(tube([[-.25, .07, -.03], [-.14, .02, -.13], [-.02, -.06, -.16]], .0040, 40, 8), M.hose);
  } else {
    // ===== naked streetfighter =====
    A.add(surf((u, v) => { const a = (u * 2 - 1) * Math.PI * .62, w = lerp(.105, .188, Math.sin(clamp(v * 1.3) * Math.PI * .5)) * (1 - .5 * smooth(.5, 1, v)); const c = Math.cos(a), pw = Math.sign(c) * Math.pow(Math.abs(c), .72); return [Math.sin(a) * w * (1 + .10 * Math.pow(Math.abs(Math.sin(a * 1.6)), 3)), .840 + (.205 * Math.sin(clamp(v * 2 + .32, 0, 1) * Math.PI * .5) - .075 * smooth(.45, 1, v)) * Math.max(pw, -.35), .135 + v * .50]; }, 48, 32), tankP); {
    A.add(lathe([[.058, .0], [.058, .008], [.055, .011], [.047, .011], [.045, .007]], 48), M.turned, [0, 1.037, .350], [.07, 0, 0]); { const sh = new THREE.Shape(); for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2, r = .0425 + .0032 * (Math.cos(a * 8) > 0 ? 1 : -1) * .8; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(r, 0); } A.add(extr(sh, .008, .002), M.abs, [0, 1.039, .350], [-Math.PI / 2 + .07, 0, 0]); A.add(rbox(.016, .006, .046, .003), M.blk, [0, 1.053, .347], [.07, 0, 0]); } }
    A.add(surf((u, v) => { const a = (u * 2 - 1) * 1.3; return [Math.sin(a) * lerp(.10, .15, v), .855 + .055 * Math.cos(a) - .02 * v, .62 + v * .42]; }, 20, 12), { c: [.02, .02, .022], r: .75, t: 2 });
    A.add(rbox(.27, .40, .52, .07), { c: [.012, .012, .014], r: .7 }, [0, .70, .06]); A.add(rbox(.15, .11, .20, .03), { c: [.015, .015, .017], r: .6 }, [0, .90, .02]); for (let i = 0; i < 4; i++) A.add(tube([[-.09, .93, -.05 + i * .03], [0, .965 - i * .008, -.02 + i * .03], [.09, .92, -.04 + i * .035]], .0042, 20, 6), M.hose);
    for (const s of [-1, 1]) { // splinter-graphic radiator shrouds
      A.add(surf((u, v) => { const k = s > 0 ? u : 1 - u; return [s * (.105 + .10 * Math.sin(k * 2.4) * (1 - .25 * v) + .02 * v), lerp(1.005, .72, v) + .055 * Math.sin(k * 3) * (1 - v), lerp(-.16, .26, k) + .03 * v]; }, 20, 14), { c: [.02, .022, .026], r: .35, k: 1, t: 3 });
      T.add(tube([[s * .035, .010, -.015], [s * .085, .036, -.020], [s * .17, .062, -.012], [s * .30, .050, .030], [s * .40, .036, .066]], .0112, 40, 12), accent); T.add(rbox(.03, .032, .036, .006), M.blk, [s * .036, .012, -.014]);
      if (bike.id !== 'mantis') { T.add(tube([[s * .27, .066, .010], [s * .30, .135, -.020], [s * .33, .165, -.030]], .0055, 16, 8), M.blk); const rd = bike.id === 'drift'; if (rd) { T.add(lathe([[0, -.020], [.030, -.016], [.050, -.003], [.052, .002], [0, .002]], 32), M.abs, [s * .355, .190, -.030], [Math.PI / 2 - .08, 0, s * -.10]); T.add(lathe([[0, .003], [.048, .003], [.048, .002]], 32), M.mirror, [s * .355, .190, -.029], [Math.PI / 2 - .08, 0, s * -.10]); } else { T.add(rbox(.135, .042, .014, .006), M.gloss, [s * .365, .185, -.030], [-.06, s * -.16, s * .12]); T.add(rbox(.122, .033, .004, .002), M.mirror, [s * .3645, .185, -.0215], [-.06, s * -.16, s * .12]); } } else { T.add(tube([[s * .43, .028, .08], [s * .435, -.01, .075], [s * .405, -.055, .055]], .0055, 14, 8), M.blk); { const sh = new THREE.Shape(); sh.moveTo(-.05, -.01); sh.lineTo(-.02, -.036); sh.lineTo(.035, -.034); sh.lineTo(.062, -.004); sh.lineTo(.045, .020); sh.lineTo(-.035, .022); sh.closePath(); T.add(extr(sh, .006, .003), M.abs, [s * .385, -.070, .052], [-.35, s * .18, 0], [s, 1, 1]); T.add(new THREE.ShapeGeometry(sh), M.mirror, [s * .385, -.070 + .0036, .052 + .0098], [-.35, s * .18, 0], [s * .92, .9, 1]); } }
      forkCap(T, s * .105, .000, -.002); }
    T.add(rbox(.25, .014, .062, .007), M.abs, [0, -.004, 0]); T.add(lathe([[.010, .012], [.021, .012], [.024, .008], [.024, 0]], 30), M.turned, [0, .002, .018]); T.add(rbox(.02, .05, .02, .004), M.abs, [0, .04, -.09]);
    reservoir(T, .185, .108, -.030); gripR = [.385, .040, .060]; gx = [.955, -.08, .285];
    T.add(tube([[.23, .062, -.03], [.15, .03, -.10], [.05, -.02, -.12], [.0, -.10, -.08]], .0046, 40, 8), M.hose); T.add(tube([[-.23, .062, -.03], [-.15, .02, -.10], [-.05, -.03, -.12], [.01, -.10, -.08]], .0046, 40, 8), M.hose); T.add(tube([[.02, -.01, -.03], [.04, -.05, .05], [-.02, -.07, .09]], .0035, 24, 6), { c: [.5, .28, .08], r: .5 });
    { const w = (g, m, p, ...r) => W.add(g, m, st(p), ...r), tb = (pts, r) => tube(pts.map(st), r, 14, 14), gold = bike.id === 'mantis' ? { c: [.60, .012, .03], r: .28, m: .9, k: 1 } : M.gold; // headlight cowl, forks and fender steer with the bars
      w(surf((u, v) => { const a = (u * 2 - 1) * 1.5, q = Math.sin(v * 1.9 + .35); return [Math.sin(a) * lerp(.085, .125, q), 1.035 - .16 * v - .030 * (1 - Math.cos(a)), -.105 - .15 * Math.cos(a) * q]; }, 26, 14), tankP, [0, 0, 0]); w(rbox(.17, .10, .10, .03), M.abs, [0, .955, -.115]); w(rbox(.12, .034, .02, .010), { c: [.8, .9, 1], r: .1, k: 1 }, [0, .945, -.245], [.25, 0, 0]);
      for (const s of [-1, 1]) { W.add(tb([[s * .105, .985, .088], [s * .105, .60, -.12]], .0275), gold); W.add(tb([[s * .105, .62, -.11], [s * .100, .31, -.28]], .0225), M.alu); w(rbox(.050, .014, .020, .006), { c: [.65, .25, .02], r: .3, k: 1, t: 6 }, [s * .175, .945, -.130], [0, s * .3, 0]); } }
    legs(A, .25, [.13, .90, .74], [.225, .835, .285], [.225, .44, .53], pal.sleeve.map(v => v * 1.3), [.02, .02, .022]);
  }
  // grips, levers, switchgear, hands -- mirrored left/right
  V.levers = {}; V.arms = [];
  for (const s of [1, -1]) {
    const gp = [gripR[0] * s, gripR[1], gripR[2]], gd = [gx[0] * s, gx[1], gx[2]]; const fr = gripFrame(gp, [gx[0], gx[1], gx[2]].map((v, i) => i ? v : v)); // right-hand frame; left is mirrored below
    const H = new THREE.Group(); if (s < 0) H.scale.x = -1; steer.add(H); const fr2 = gripFrame(gripR, gx); H.add(fr2);
    const gb = new Bucket(); gb.add(cyl(.0165, .0165, .135, 24), { ...M.rub, t: 7 }, [.004, 0, 0], [0, 0, Math.PI / 2]); gb.add(cyl(.0195, .0195, .006, 24), M.rub, [-.062, 0, 0], [0, 0, Math.PI / 2]); gb.add(lathe([[0, .012], [.012, .012], [.017, .004], [.017, -.012], [0, -.012]], 24), cruiser ? chrome : naked ? accent : M.alu, [.086, 0, 0], [0, 0, -Math.PI / 2]);
    const roll = new THREE.Group(); fr2.add(roll); roll.add(gb.mesh(mat));
    const hand = G.buildHand(pal, mat); roll.add(hand); hand.rotation.x = -.10; hand.position.x = .004;
    const fa = forearm(pal, mat); H.add(fa); V.arms.push({ fa, hand, H, s });
    const lb = new Bucket(); const lg = new THREE.Group(); lg.position.set(-.075, .002, cruiser ? -.058 : -.052); fr2.add(lg); lever(lb, 1, cruiser ? chrome : naked ? accent : M.blk, 0, 0, 0, .150, -.10); lg.add(lb.mesh(mat));
    const sb = new Bucket(); switchgear(sb, 1, -.094, .002, .004, 0, 0); sb.add(rbox(.03, .024, .05, .005), M.blk, [-.082, .004, -.036]); sb.add(cyl(.0085, .0085, .062, 14), M.blk, [-.118, .008, -.040], [0, 0, Math.PI / 2]); if (!naked) { sb.add(cyl(.0145, .0145, .155, 16), M.blk, [-.12, 0, 0], [0, 0, Math.PI / 2]); sb.add(rbox(.045, .03, .045, .008), M.blk, [-.192, .0, .004]); } fr2.add(sb.mesh(mat));
    if (s > 0) { V.throttle = roll; V.levers.R = lg; V.handR = hand; } else { V.levers.L = lg; V.handL = hand; V.rollL = roll; }
  }
  // phone on a bar mount
  if (route.phone) { const ph = new THREE.Group(); if (sport) { ph.position.set(-.232, .085, -.045); ph.rotation.set(-.72, .22, .10); } else { ph.position.set(-.165, .125, -.030); ph.rotation.set(-.70, .16, .06); ph.scale.setScalar(.86); } steer.add(ph); const pb = new Bucket(); pb.add(rbox(.079, .162, .010, .005), M.gloss); pb.add(rbox(.05, .02, .02, .004), M.abs, [0, -.01, -.015]); for (const a of [-1, 1]) for (const c of [-1, 1]) pb.add(rbox(.010, .016, .018, .004), M.abs, [a * .040, c * .055, .001]); pb.add(tube([[0, 0, -.02], [.03, -.05, -.04], [.07, -.09, -.03]], .008, 14, 8), M.abs); ph.add(pb.mesh(mat)); const ps = mkScreen(256, 512); V.drawPhone = g => { G.drawMap(ps.x, 256, 512, g, { top: 78, foot: 44 }); ps.t.needsUpdate = true; }; const pm = mount(new THREE.Mesh(planeAttrs(new THREE.PlaneGeometry(.072, .154)), scrMat(ps.t, 1.15, [.95, 1, 1.06]))); pm.position.z = .0055; ph.add(pm); }
  { // front wheel and fender, close to where the tyre meets the road
    const z = cruiser ? -.40 : moto ? -.36 : -.34, R = .305, tw = cruiser ? .070 : .058, ax = st([0, R, z]); const ty = new THREE.TorusGeometry(R - tw, tw, 14, 56); ty.rotateY(Math.PI / 2); W.add(ty, { c: [.020, .020, .021], r: .9 }, ax); W.add(cyl(.12, .12, .05, 24), M.blk, ax, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) W.add(cyl(.150, .150, .005, 40), M.steel, [ax[0] + s * .070, ax[1], ax[2]], [0, 0, Math.PI / 2]);
    if (!moto) { const w = cruiser ? .092 : .066, r1 = R + (cruiser ? .040 : .026); W.add(surf((u, v) => { const a = u * 2 - 1, th = lerp(cruiser ? -.75 : -.15, cruiser ? 2.45 : 2.05, v), r = r1 - (cruiser ? .075 : .040) * Math.pow(Math.abs(a), 3); return [ax[0] + a * w, ax[1] + Math.sin(th + .55) * r, ax[2] - Math.cos(th + .55) * r]; }, 14, 40), sport ? paint : tankP); } }
  front.add(W.mesh(mat)); V.front = front;
  root.add(A.mesh(mat)); steer.add(T.mesh(mat));
  // shadow-only silhouette of bike + rider
  { const C = new Bucket(); const cp = (a, b, r1, r2) => { const p = V3(...a), q = V3(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r2, r1, d.length(), 10, 1), m = p.add(q).multiplyScalar(.5); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())); C.add(g, M.abs, m.toArray()); };
    for (const z of [-.36, 1.02]) { const g = new THREE.TorusGeometry(.255, .06, 8, 24); g.rotateY(Math.PI / 2); C.add(g, M.abs, [0, .31, z]); } C.add(rbox(.34, .5, .9, .1), M.abs, [0, .62, .05]); C.add(rbox(.24, .14, .6, .06), M.abs, [0, .86, .75]); for (const s of [-1, 1]) { cp([s * .13, .82, .62], [s * .24, .70, .22], .085, .07); cp([s * .24, .70, .22], [s * .17, .38, .48], .065, .05); cp([s * .22, 1.24, .60], [s * .36, 1.02, .42], .06, .05); }
    cp([0, .92, .78], [0, 1.30, .60], .17, .19); const h = new THREE.SphereGeometry(.135, 14, 10); C.add(h, M.abs, [0, 1.52, .55]); const m = C.mesh(mat); m.layers.set(2); root.add(m); V.rider = m; }
  V.dispose = () => root.traverse(o => { if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); if (o.material) { o.material.dispose(); } });
  return V;
};
}
