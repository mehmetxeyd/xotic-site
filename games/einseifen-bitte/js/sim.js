// Paint and water on the graphics chip. State lives in the atlas (see atlas.js):
//   P  paint: colour x coverage, coverage          G  dirt: dust, grime
//   W  film: water height, foam, dirt it carries, wet spray paint    C  colour carried by the film
// Water follows the thin-film law: a film slides at a speed that grows with the square of its thickness (v = rho g h2 / 2 mu),
// and below a certain thickness it clings. That one rule gives runs, beads, drips of paint and streaks that dry out.
import { THREE, clamp, max, min, abs, hypot, sqrt, exp } from './util.js';
import { U, GANGV } from './glsl.js';

const VS = /* glsl */`in vec3 aN,aG,aI; in vec2 aAt; in vec4 aR; uniform float uDoor[13]; out vec3 vP,vN,vG,vI; out vec2 vAt; flat out vec4 vR;
void main(){ vP=position; vP.z+=uDoor[int(aI.x+.5)]; vN=aN; vG=aG; vI=aI; vAt=aAt; vR=aR; gl_Position=vec4(aAt*2.-1.,0.,1.); }`;
const HEAD = /* glsl */`precision highp float; precision highp sampler2D; in vec3 vP,vN,vG,vI; in vec2 vAt; flat in vec4 vR; layout(location=0) out vec4 A; layout(location=1) out vec4 B; uniform float uTime,uDt; uniform sampler2D tNoise;
#define SAT(x) clamp(x,0.,1.)
`;
// Where the tool acts (0..1) and how hard it presses.
const BRUSH = /* glsl */`
uniform float uMode,uRound,uSub,uForce,uRad,uRange,uKind; uniform vec3 uPos,uB0[3],uB1[3],uC0,uC1,uCN,uCU,uK; uniform vec2 uTan; uniform sampler2D tNz,tW2,tP,tG,tSt; uniform mat4 uNM; uniform float uSten;
float brush(out float pr){
  pr=0.; float nz=texture(tNoise,vAt*vec2(23.,11.5)).g;
  if(uMode<.5){
    vec3 d=vP-uPos; float L=length(d); if(dot(d,uB1[2])<.02||L>uRange) return 0.; float fc=-dot(vN,d)/L; if(fc<.03) return 0.; float k=0.; vec2 last=vec2(0.);
    for(int i=0;i<int(uSub);i++){ float t=(float(i)+1.)/uSub; vec3 w=mix(uB0[0],uB1[0],t),h=mix(uB0[1],uB1[1],t),f=mix(uB0[2],uB1[2],t); float z=max(dot(d,f),1e-3); vec2 a=vec2(dot(d,w),dot(d,h))/z; last=a;
      if(uRound>.5){ float r2=dot(a,a)/(uTan.x*uTan.x); k+=exp(-r2*2.6); }
      else { float s=.72+.56*texture(tNoise,vec2(a.x/uTan.x*.45,uTime*5.+t)).g; float th=uTan.y+.006/L; k+=(1.-smoothstep(uTan.x*.86,uTan.x*1.04+.004,abs(a.x)))*exp(-a.y*a.y/(th*th))*s; } }
    k/=uSub; if(k<.002&&uSten<.5) return 0.;
    if(uSten>.5){ vec2 q=last/uTan.x*.5+.5; k=texture(tSt,q).r*step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); }
    vec4 q=uNM*vec4(vP,1.); vec2 uv=q.xy/q.w*.5+.5; float o=0.; for(int i=0;i<4;i++){ float D=texture(tNz,uv+(vec2(i&1,i>>1)-.5)*.006).r; o+=step(L,D+.035+.03*L/max(fc,.2)); } k*=o*.25;
    float ar=(2.*L*uTan.x+.02)*(2.*L*uTan.y+.012); pr=uForce*.0222/ar*(.35+.65*fc)*exp(-L*.12); return k*smoothstep(0.,.15,fc);
  }
  vec3 s=uC1-uC0; float t=SAT(dot(vP-uC0,s)/max(dot(s,s),1e-8)); vec3 d=vP-uC0-s*t; float h=dot(d,uCN); if(abs(h)>.07||dot(vN,uCN)<.45) return 0.; d-=uCN*h; float u=dot(d,uCU), w=dot(d,cross(uCN,uCU)); vec2 e=abs(vec2(u,w))-vec2(uRad,uRad*.66)+.02; float D=length(max(e,0.))+min(max(e.x,e.y),0.)-.02; pr=uForce; return smoothstep(.004,-.012,D+(nz-.5)*.012);
}
// share of dust, grime and paint that comes off now. Soap lowers the pressure that grime and paint need.
vec3 rem(float k,float pr){ float fo=SAT(texture(tW2,vAt).g*1.6), n=texture(tNoise,vAt*vec2(41.,20.5)).g, n2=texture(tNoise,vAt*vec2(9.,4.5)).r; float f=k*uDt;
  if(uKind>2.5) return vec3(1.-exp(-f*uK.x),1.-exp(-f*uK.y*(.4+n)),0.);
  if(uMode>.5) return vec3(1.-exp(-f*uK.x*(.6+.8*n)),1.-exp(-f*uK.y*(.45+1.1*n)*(.35+fo)),1.-exp(-f*uK.z*(.35+1.3*n)*(.3+fo)));
  float pg=max(0.,pr-.28*(.6+.8*n)*(1.-.6*fo)), pp=max(0.,pr-.72*(.55+.9*mix(n,n2,.5))*(1.-.62*fo)); return vec3(1.-exp(-f*min(pr,4.)*uK.x),1.-exp(-f*min(pg,5.)*uK.y*(1.+fo)),1.-exp(-f*min(pp,6.)*uK.z*(1.+fo))); }
`;
const F = {
  // water, soap or wet paint arriving, plus whatever it just washed loose
  deposit: BRUSH + `uniform float uWater,uFoam,uWetP; uniform vec3 uCol; void main(){ float pr,k=brush(pr); if(k<=0.) discard; float f=k*uDt, wq=1.; if(uMode<.5){ float L=length(vP-uPos); wq=clamp(.02/((2.*L*uTan.x+.02)*(2.*L*uTan.y+.012)),.3,2.6); } A=vec4(f*uWater*wq,f*uFoam,0.,0.); B=vec4(0.);
    if(uWetP>0.){ float ar=(2.*length(vP-uPos)*uTan.x+.02); float x=f*uWetP/(ar*ar)*.030; A=vec4(x,0.,0.,x); B=vec4(uCol*x,x); return; }
    vec3 r=rem(k,pr); vec4 P=texture(tP,vAt); vec2 G=texture(tG,vAt).rg; A.b=(G.r*r.x*.55+G.g*r.y*.9)*.6; float p=r.z*.62; B=P*p; }`,
  foamoff: BRUSH + `uniform float uFoamK; void main(){ float pr,k=brush(pr); if(k<=0.) discard; float x=1.-exp(-k*uDt*uFoamK*(uMode<.5?min(pr,3.):1.)); A=uKind>2.5?vec4(x,x,x,0.):vec4(0.,x,0.,x*.8); B=uKind>2.5?vec4(x):vec4(0.); }`,
  clean: BRUSH + `void main(){ float pr,k=brush(pr); if(k<=0.) discard; vec3 r=rem(k,pr); A=vec4(r.z); B=vec4(r.x,r.y,0.,0.); }`,
  rub: BRUSH + `void main(){ float pr,k=brush(pr); if(k<=0.) discard; vec3 r=rem(k,pr); float e=1.6/255.; A=vec4(r.z>.03?e:0.); B=vec4(r.x>.03?e:0.,r.y>.03?e:0.,0.,0.); }`,
  paint: BRUSH + `uniform vec3 uCol; uniform float uFlow; void main(){ float pr,k=brush(pr); if(k<=0.) discard; float L=length(vP-uPos), ar=(2.*L*uTan.x+.03); float x=k*uDt*uFlow*.35/(ar*ar); float n=texture(tNoise,vAt*vec2(83.,41.5)+uTime*.37).b, n2=texture(tNoise,vAt*vec2(61.,30.5)-uTime*.21).b; float dn=SAT(x*3.2); float sp=smoothstep(1.-dn*1.3-.04,1.02-dn,max(n,n2*.9)); float a=SAT(1.-exp(-x*mix(sp*2.6,1.,SAT(k*k*1.2)))); A=vec4(uCol*a,a); B=vec4(0.,0.,0.,a); }`,
  flow: `uniform sampler2D tW,tC; uniform vec2 uWt; uniform float uAll;
    float slip(vec4 w,float n,float g){ float pin=.13+.17*n+w.a*.32; float e=max(0.,w.r-pin); return min(e*(e+.35)*(w.a>.02?9.:30.)*g*uDt*30.*vI.y/190.*(uWt.x/4096.),3.6); }
    void main(){ vec2 px=1./uWt; float g=length(vG.xy); vec2 dir=g>.001?vG.xy/g:vec2(0.); float dens=vI.y/190.;
      if(g>.15){ vec4 W=vec4(0.),C=vec4(0.); vec2 side=vec2(-dir.y,dir.x)*px; float wob=(texture(tNoise,vAt*vec2(31.,15.5)).r-.5)*1.5;
        for(int k=0;k<5;k++){ float fk=float(k); vec2 q=vAt-dir*px*fk+side*wob*min(fk,1.)*.8; if(q.x<vR.x||q.x>vR.z||q.y<vR.y||q.y>vR.w) continue; vec4 w=textureLod(tW,q,0.),c=textureLod(tC,q,0.); vec2 np=q*uWt; float n=texture(tNoise,abs(dir.y)>.5?vec2(np.x*.043,np.y*.004):vec2(np.y*.043,np.x*.004)).g; float d=slip(w,n,g), t=max(0.,1.-abs(d-fk)), tf=max(0.,1.-abs(d*.16-fk)); W.rba+=w.rba*t; W.g+=w.g*tf; C+=c*t; }
        A=W; B=C; }
      else { vec4 w=textureLod(tW,vAt,0.),c=textureLod(tC,vAt,0.); float b=texture(tNoise,vAt*vec2(5.1,2.55)).r*.75+texture(tNoise,vAt*vec2(17.,8.5)).r*.25; float H=w.r+b*.9; vec4 dW=vec4(0.),dC=vec4(0.); for(int i=0;i<4;i++){ vec2 o=(i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.))*px*1.0; vec2 q=clamp(vAt+o,vR.xy+px*.5,vR.zw-px*.5); vec4 w2=textureLod(tW,q,0.),c2=textureLod(tC,q,0.); float b2=texture(tNoise,q*vec2(5.1,2.55)).r*.75+texture(tNoise,q*vec2(17.,8.5)).r*.25; float f=clamp((w2.r+b2*.9-H)*.24,-max(0.,w.r-.07)*.23,max(0.,w2.r-.07)*.23); float s=f>0.?f/max(w2.r,.01):f/max(w.r,.01); dW+=vec4(f,(f>0.?w2.g:w.g)*s*.25,(f>0.?w2.b:w.b)*s,(f>0.?w2.a:w.a)*s); dC+=(f>0.?c2:c)*s; } A=w+dW; B=c+dC; if(vG.z<-.5) A.r*=.97; }
      float dry=uDt*(vI.z>1.5?.010:.021)*(A.r<.25?1.:.55); float lost=min(dry/max(A.r,.004),1.); A.r=clamp(A.r-dry,0.,2.4); A.g=clamp(A.g*(1.-uDt*.045)-uDt*.006,0.,1.); float keep=A.r<=0.?1.-min(1.,uDt*3.):1.; A.b=min(A.b*keep*(1.-uDt*.05),2.); A.a=max(0.,A.a*(1.-uDt*.35)-uDt*.004)*keep; B=min(B*keep*(1.-uDt*.06),vec4(3.)); if(uAll>.5){ A=vec4(0.); B=vec4(0.); } }`,
  copy: `uniform sampler2D tW,tC; void main(){ A=texelFetch(tW,ivec2(gl_FragCoord.xy),0); B=texelFetch(tC,ivec2(gl_FragCoord.xy),0); }`,
  settle: `uniform sampler2D tW,tC; void main(){ vec4 w=textureLod(tW,vAt,0.),c=textureLod(tC,vAt,0.); float a=w.a>.02&&c.a>.004?SAT((w.a-.02)*2.2)*SAT(uDt*14.):0.; if(a<=.004) discard; A=vec4(c.rgb/c.a*a,a); B=vec4(0.,0.,0.,a); }`,
  far: `uniform sampler2D tP,tG; uniform vec2 uAt; void main(){ vec2 o=1./uAt; A=B=vec4(0.); for(int i=0;i<4;i++){ vec2 q=vAt+(vec2(i&1,i>>1)*2.-1.)*o; A+=textureLod(tP,q,0.)*.25; B+=textureLod(tG,q,0.)*.25; } }`,
  peek: `uniform sampler2D tG; void main(){ A=B=vec4(texelFetch(tG,ivec2(gl_FragCoord.xy),0).rg,0.,1.); }`,
  finish: `uniform sampler2D tPart; uniform float uId; void main(){ float id=floor(texelFetch(tPart,ivec2(vAt*vec2(textureSize(tPart,0))),0).r*255.+.5); if(abs(id-uId)>.5) discard; A=B=vec4(1.); }`,
  // Months of underground on a train. Rolls off the shape itself, so streaks start under rails and soot sits low.
  dirt: `uniform float uDust,uGrime,uSeed,uClean; float N(vec2 p){ return texture(tNoise,p).r; } void main(){ A=vec4(0.); vec3 p=vP; float d=0.,g=0.; vec2 q=vec2(p.z+p.x*.7+uSeed*3.1,p.y+uSeed); if(abs(vN.y)>.6) q=p.zx+uSeed; float n=N(q*.31)*.65+N(q*1.3)*.35, sm=texture(tNoise,vec2(q.x*.55,q.y*.13)).a, gr=texture(tNoise,q*4.).g;
      if(vI.z<.5){ float low=exp(-(p.y+.28)*1.5), top=smoothstep(1.9,2.7,p.y); d=.34+.42*n+.45*low+.32*top*sm; float run=smoothstep(.45,.85,sm)*(.55*smoothstep(-.3,.9,p.y)*smoothstep(1.02,.86,p.y+gr*.10-.05)*step(p.y,1.0)+.6*smoothstep(1.92,2.1,p.y)); g=run*.9+low*.75*smoothstep(.35,.75,n+gr*.2)+smoothstep(.66,.86,N(q*.55+4.))*.7; if(abs(vN.z)>.6) d*=1.25; }
      else if(vI.z<1.5){ if(vN.y>.6){ float bench=step(.2,p.y); d=mix(.42+.5*n,.20+.35*n,bench); float st=smoothstep(.62,.80,N(q*.42+uSeed)); g=st*(.55+.5*gr)+smoothstep(.70,.86,N(q*1.7+2.))*.8; g+=mix(smoothstep(.75,.2,abs(p.x))*.35*smoothstep(.35,.7,n),0.,bench); } else if(vN.y<-.6){ d=.18+.3*n; g=smoothstep(.72,.9,N(q*.8))*.5; } else { float hand=smoothstep(.55,1.05,p.y)*smoothstep(1.75,1.25,p.y); d=.16+.30*n+.3*exp(-p.y*3.); g=smoothstep(.60,.80,N(q*1.1+7.))*(.35+.65*hand)+smoothstep(.62,.85,sm)*.35; } }
      B=vec4(SAT(d*uDust),SAT(g*uGrime),0.,1.); if(vI.z>1.5||uClean>.5) B=vec4(0.,0.,0.,1.); }`,
  stamp: `uniform sampler2D tImg; uniform vec4 uTo,uFrom; uniform float uDirt; void main(){ vec2 q=(vAt-uTo.xy)/uTo.zw; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) discard; vec4 c=texture(tImg,uFrom.xy+q*uFrom.zw); if(uDirt>.5){ A=vec4(0.); B=vec4(c.rg,0.,1.); } else { A=c; B=vec4(0.); } }`,
  aoin: `uniform vec4 uBx[180]; uniform int uBn; uniform vec3 uDir; uniform float uN; void main(){ if(vI.z<.5||vI.z>1.5) discard; float w=max(dot(vN,uDir),0.); if(w<=0.){ A=B=vec4(0.); return; } vec3 o=vP+vN*.022, iv=1./uDir; float v=1.; for(int i=0;i<uBn;i++){ vec3 a=(uBx[i*2].xyz-o)*iv,b=(uBx[i*2+1].xyz-o)*iv, lo=min(a,b),hi=max(a,b); float t0=max(max(lo.x,lo.y),lo.z), t1=min(min(hi.x,hi.y),hi.z); if(t1>max(t0,0.)&&t0<.9) v=min(v,smoothstep(0.,.9,max(t0,0.))); } A=vec4(vec3(v*w*4./uN),1.); B=A; }`,
  ao: `uniform sampler2D tD; uniform mat4 uM; uniform vec3 uDir; uniform float uN; void main(){ if(vI.z>.5&&vI.z<1.5) discard; vec4 q=uM*vec4(vP+vN*.02+uDir*.012,1.); vec3 c=q.xyz*.5+.5; float w=max(dot(vN,uDir),0.); float v=step(c.z-.002,textureLod(tD,c.xy,0.).r); A=vec4(vec3(v*w*4./uN),1.); B=A; }`,
};
const DOT_V = `in vec2 aAt; in vec4 aV; in vec4 aK; uniform float uSz; out vec4 v; out vec4 k; void main(){ gl_Position=vec4(aAt*2.-1.,0.,1.); gl_PointSize=max(1.5,aV.w*uSz); v=aV; k=aK; }`;
const DOT_F = `precision highp float; in vec4 v,k; layout(location=0) out vec4 A; layout(location=1) out vec4 B; void main(){ vec2 q=gl_PointCoord*2.-1.; float a=exp(-dot(q,q)*3.)-.05; if(a<=0.) discard; A=vec4(v.x*a,v.y*a,v.z*a,0.); B=vec4(k.rgb,1.)*k.a*a; }`;
const breath = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; setTimeout(() => c.port2.postMessage(0), document.hidden ? 0 : 8); });
const HOT = 2.5;   // seconds that water counts as freshly touched
export const DEPTH_V = `in vec3 aInfo; uniform float uDoor[13]; ${GANGV}
out vec3 vP; void main(){ vec3 p=position; int L=int(aInfo.y+.5); if(L<13) p.z+=uDoor[L]; else { vec3 n=normal; gang(p,n,aInfo.y); } mat4 M=modelMatrix; 
  #ifdef USE_INSTANCING
  M=M*instanceMatrix;
  #endif
  vec4 w=M*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

export class Sim {
  constructor(r, A, o = {}) {
    this.r = r; this.A = A; this.ws = o.ws || .5; const W = A.W, H = A.H, n8 = { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, count: 2 }, w = W * this.ws, h = H * this.ws, T = (a, b, q) => new THREE.WebGLRenderTarget(a, b, { ...n8, ...q });
    this.PG = T(W, H); this.PF = T(W / 4, H / 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.PF.textures.forEach(t => t.anisotropy = 2); const hf = { type: THREE.HalfFloatType }; this.WC = T(w, h, hf); this.WS = T(w, h, { ...hf, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.LOW = T(A.mw, A.mh, { count: 1 }); this.AO = T(W / 4, H / 4, { type: THREE.HalfFloatType });
    this.NZ = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.nzCam = new THREE.PerspectiveCamera(40, 1, .02, 12); this.nzCam.layers.set(3); this.nzMat = new THREE.ShaderMaterial({ name: 'sim-nozzle', glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uDoor: U.uDoor, uGang: U.uGang, uE: { value: new THREE.Vector3() } }, vertexShader: DEPTH_V, fragmentShader: 'precision highp float; in vec3 vP; uniform vec3 uE; layout(location=0) out vec4 O; void main(){ O=vec4(length(vP-uE)); }' });
    const pt = new THREE.DataTexture(A.pm, A.mw, A.mh, THREE.RedFormat, THREE.UnsignedByteType); pt.needsUpdate = true; pt.unpackAlignment = 1; U.tPart.value = pt;
    U.tP.value = this.PG.textures[0]; U.tG.value = this.PG.textures[1]; U.tPF.value = this.PF.textures[0]; U.tGF.value = this.PF.textures[1]; U.tW.value = this.WC.textures[0]; U.tC.value = this.WC.textures[1]; U.tAO.value = this.AO.textures[0]; U.uAt.value.set(W, H); U.uWt.value.set(w, h);
    const v = x => ({ value: x }), V3 = () => new THREE.Vector3();
    this.u = { uTime: U.uTime, uDt: v(0), tNoise: U.tNoise, uDoor: U.uDoor, uMode: v(0), uRound: v(0), uSub: v(1), uForce: v(1), uRad: v(.1), uRange: v(6), uKind: v(0), uPos: v(V3()), uB0: v([V3(), V3(), V3()]), uB1: v([V3(), V3(), V3()]), uC0: v(V3()), uC1: v(V3()), uCN: v(V3()), uCU: v(V3()), uK: v(V3()), uTan: v(new THREE.Vector2()), tNz: v(this.NZ.texture), tW2: v(this.WS.textures[0]), tP: U.tP, tG: U.tG, uNM: v(new THREE.Matrix4()), uSten: v(0), tSt: v(null), uWater: v(0), uFoam: v(0), uWetP: v(0), uCol: v(new THREE.Color()), uFlow: v(1), uFoamK: v(0), tW: v(null), tC: v(null), uWt: U.uWt, uAt: U.uAt, uAll: v(0), tPart: U.tPart, uId: v(0), uDust: v(1), uGrime: v(1), uSeed: v(0), uClean: v(0), tImg: v(null), uTo: v(new THREE.Vector4()), uFrom: v(new THREE.Vector4(0, 0, 1, 1)), tD: v(null), uM: v(new THREE.Matrix4()), uDir: v(V3()), uN: v(1), uBx: v(Array.from({ length: 180 }, () => new THREE.Vector4())), uBn: v(0), uDirt: v(0) };
    const mul = { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }, add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, sub = { ...add, blendEquation: THREE.ReverseSubtractEquation }, over = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, none = { blending: THREE.NoBlending };
    const kind = { deposit: add, foamoff: mul, clean: mul, rub: sub, paint: over, flow: none, copy: none, settle: over, far: none, finish: mul, peek: none, dirt: none, stamp: over, ao: add, aoin: add };
    this.m = {}; for (const k in kind) this.m[k] = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, name: 'sim-' + k, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, uniforms: this.u, vertexShader: VS, fragmentShader: HEAD + F[k], ...kind[k] });
    const mk = () => { const g = new THREE.BufferGeometry(); for (const k in A.geo.attributes) g.setAttribute(k, A.geo.attributes[k]); const ix = new THREE.BufferAttribute(new Uint32Array(A.n * 6), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix); return g; };
    this.gB = mk(); this.gF = mk(); this.gC = mk(); this.gA = A.geo; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.mesh = new THREE.Mesh(this.gA, this.m.copy); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.cam = new THREE.Camera();
    this.ttl = new Float32Array(A.n); this.hot = new Float32Array(A.n); this.tick = 0; const C = A.C; this.turn = Uint8Array.from({ length: A.n }, (_, i) => { const q = A.sheets[C.sheet[i]]; return C.up[i] > .6 ? C.sheet[i] & 1 : (i - q.base) % q.nu & 1; }); this.stale = new Uint8Array(A.n); this.list = new Int32Array(A.n); this.acc = 0; this.farT = 0; this.wetPaint = 0; this.low = new Uint8Array(A.mw * A.mh * 4); this.busy = false; this.ver = 0;
    // droplets that land somewhere
    const N = this.dN = 256, dg = this.dg = new THREE.BufferGeometry(); this.dA = new Float32Array(N * 2); this.dV = new Float32Array(N * 4); this.dK = new Float32Array(N * 4); for (const [k, d, s] of [['aAt', this.dA, 2], ['aV', this.dV, 4], ['aK', this.dK, 4]]) { const a = new THREE.BufferAttribute(d, s); a.setUsage(THREE.DynamicDrawUsage); dg.setAttribute(k, a); } dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); this.dn = 0;
    this.dots = new THREE.Points(dg, new THREE.ShaderMaterial({ name: 'sim-dots', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, uniforms: { uSz: { value: this.ws } }, vertexShader: DOT_V, fragmentShader: DOT_F, ...add })); this.dots.frustumCulled = false; this.dScene = new THREE.Scene(); this.dScene.add(this.dots);
    this.clearAll();
  }
  pass(m, rt, geo) { const r = this.r, a = r.autoClear; r.autoClear = false; this.mesh.material = this.m[m]; this.mesh.geometry = geo; r.setRenderTarget(rt); r.render(this.scene, this.cam); r.autoClear = a; }
  clearAll() { const r = this.r, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); for (const t of [this.PG, this.PF, this.WC, this.WS, this.AO]) { r.setRenderTarget(t); r.clear(true, false, false); } r.setClearColor(c, a); r.setRenderTarget(null); this.ttl.fill(0); this.hot.fill(0); }
  index(geo, n) { const src = this.A.full, ix = geo.index, d = ix.array; for (let i = 0; i < n; i++) { const c = this.list[i] * 6, o = i * 6; for (let k = 0; k < 6; k++) d[o + k] = src[c + k]; } ix.clearUpdateRanges(); ix.addUpdateRange(0, n * 6); ix.needsUpdate = true; geo.setDrawRange(0, n * 6); }
  wake(i, t) { const T = this.ttl, H = this.hot, C = this.A.C; if (T[i] < t) T[i] = t; H[i] = HOT; for (let b = C.below[i], g = 0; b >= 0 && g < 20; b = C.below[b], g++) { if (T[b] < t) T[b] = t; H[b] = HOT; } if (C.up[i] > .6) { const s = this.A.sheets[C.sheet[i]], k = i - s.base, x = k % s.nu; for (const j of [x > 0 ? i - 1 : -1, x < s.nu - 1 ? i + 1 : -1, k >= s.nu ? i - s.nu : -1, k + s.nu < s.nu * s.nv ? i + s.nu : -1]) if (j >= 0 && T[j] < t) T[j] = t; } }
  // cells a spray cone can reach
  coneCells(b) {
    const C = this.A.C, D = U.uDoor.value, p = b.pos, [w, h, f] = b.b1, tw = b.tanW * 1.08 + .01, th = (b.round ? b.tanW : b.tanH * 2.2) * 1.08 + .012; let n = 0;
    for (let i = 0; i < this.A.n; i++) { const dx = C.x[i] - p.x, dy = C.y[i] - p.y, dz = C.z[i] + D[C.leaf[i]] - p.z, r = C.r[i] + .02, z = dx * f.x + dy * f.y + dz * f.z; if (z < -r || z > b.range) continue; if (dx * C.nx[i] + dy * C.ny[i] + dz * C.nz[i] > r) continue; const zz = max(z, 0) + r, q = b.sweep * zz, a = abs(dx * w.x + dy * w.y + dz * w.z), c = abs(dx * h.x + dy * h.y + dz * h.z); if (a > zz * tw + r + q || c > zz * th + r + q) continue; this.list[n++] = i; } return n;
  }
  touchCells(b) { const C = this.A.C, D = U.uDoor.value, a = b.c0, c = b.c1, nn = b.n, sx = c.x - a.x, sy = c.y - a.y, sz = c.z - a.z, l2 = sx * sx + sy * sy + sz * sz + 1e-9; let n = 0; for (let i = 0; i < this.A.n; i++) { const dx = C.x[i] - a.x, dy = C.y[i] - a.y, dz = C.z[i] + D[C.leaf[i]] - a.z, t = clamp((dx * sx + dy * sy + dz * sz) / l2), ex = dx - sx * t, ey = dy - sy * t, ez = dz - sz * t, R = b.rad * 1.3 + C.r[i] + .02; if (ex * ex + ey * ey + ez * ez > R * R || C.nx[i] * nn.x + C.ny[i] * nn.y + C.nz[i] * nn.z < .3) continue; this.list[n++] = i; } return n; }
  // One frame of a tool. b: shape and place, t: what it does (see tools.js)
  apply(b, t, dt, world) {
    const u = this.u; let n; u.uDt.value = dt; u.uKind.value = t.kind; u.uForce.value = t.force ?? 1; u.uK.value.set(...(t.k || [0, 0, 0])); u.uWater.value = t.water || 0; u.uFoam.value = t.foam || 0; u.uFoamK.value = t.foamK || 0; u.uWetP.value = 0; u.uSten.value = b.stencil ? 1 : 0; u.tSt.value = b.stencil || U.tNoise.value;
    if (b.cone) { u.uMode.value = 0; u.uRound.value = b.round ? 1 : 0; u.uPos.value.copy(b.pos); for (let i = 0; i < 3; i++) { u.uB0.value[i].copy(b.b0[i]); u.uB1.value[i].copy(b.b1[i]); } u.uTan.value.set(b.tanW, b.tanH); u.uRange.value = b.range; u.uSub.value = clamp(Math.ceil(b.sweep / max(b.round ? b.tanW * .45 : b.tanH, .008) * .8), 1, 8);
      n = this.coneCells(b); if (!n) return 0; this.nozzle(b, world); }
    else { u.uMode.value = 1; u.uRad.value = b.rad; u.uC0.value.copy(b.c0); u.uC1.value.copy(b.c1); u.uCN.value.copy(b.n); u.uCU.value.copy(b.u); n = this.touchCells(b); if (!n) return 0; }
    this.index(this.gB, n); const life = t.paint ? 6 : t.foam ? 40 : 26; for (let i = 0; i < n; i++) { const c = this.list[i]; this.stale[c] = 1; if (!(t.kind === 3)) this.wake(c, this.A.C.sheet[c] >= this.plat ? life * 3 : life); }
    if (t.paint) { u.uCol.value.copy(t.paint); u.uFlow.value = t.flow; this.pass('paint', this.PG, this.gB); u.uWetP.value = t.flow * (t.drip ?? 1); this.pass('deposit', this.WC, this.gB); this.wetPaint = 8; }
    else { this.pass('deposit', this.WC, this.gB); if (t.foamK) this.pass('foamoff', this.WC, this.gB); this.pass('clean', this.PG, this.gB); this.pass('rub', this.PG, this.gB); }
    return n;
  }
  nozzle(b, world) { const c = this.nzCam, a = Math.atan(b.round ? b.tanW * 1.6 : b.tanW * 1.1) * 2 + b.sweep * 2 + .06; c.fov = clamp(a * 180 / Math.PI, 6, 110); c.position.copy(b.pos); const m = new THREE.Matrix4().makeBasis(b.b1[0], b.b1[1], b.b1[2].clone().negate()); c.quaternion.setFromRotationMatrix(m); c.updateMatrixWorld(true); c.updateProjectionMatrix(); this.u.uNM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.nzMat.uniforms.uE.value.copy(b.pos); const r = this.r, cl = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.setClearColor(0xffffff, 1); const o = world.overrideMaterial; world.overrideMaterial = this.nzMat; const bg = world.background; world.background = null; r.setRenderTarget(this.NZ); r.clear(); r.render(world, c); world.overrideMaterial = o; world.background = bg; r.setClearColor(cl, al); }
  // a drop landing on a sheet: atlas position, water, foam, dirt, size in texels, colour, strength
  drop(sheet, u, v, water, size, o = {}) { if (this.dn >= this.dN || u < 0 || v < 0 || u > sheet.w || v > sheet.h) return; const i = this.dn++, q = sheet.at(u, v); this.dA.set(q, i * 2); this.dV.set([water, o.foam || 0, o.dirt || 0, max(2, size * sheet.d * 2)], i * 4); this.dK.set([...(o.col || [0, 0, 0]), o.a || 0], i * 4); const us = sheet.w / sheet.nu, vs = sheet.h / sheet.nv; this.wake(clamp(Math.floor(v / vs), 0, sheet.nv - 1) * sheet.nu + clamp(Math.floor(u / us), 0, sheet.nu - 1) + sheet.base, sheet.group === 'plat' ? 80 : 26); }
  step(dt) {
    const r = this.r, u = this.u, T = this.ttl, A = this.A;
    if (this.dn) { const a = r.autoClear; r.autoClear = false; for (const k of ['aAt', 'aV', 'aK']) { const q = this.dg.attributes[k]; q.clearUpdateRanges(); q.addUpdateRange(0, this.dn * q.itemSize); q.needsUpdate = true; } this.dg.setDrawRange(0, this.dn); r.setRenderTarget(this.WC); r.render(this.dScene, this.cam); r.autoClear = a; this.dn = 0; }
    this.acc = min(this.acc + dt, .1); let live = 0; const h = 1 / 30;
    // Water that was just touched moves 30 times a second. The rest only trickles, so it takes turns: half of it each time, with twice the time step.
    for (let s = 0; this.acc >= h && s < 2; s++) { this.acc -= h; const H = this.hot, tk = this.tick ^= 1; let dying = 0; live = 0; const wet = this.wetPaint > 0; this.wetPaint -= wet ? h : 0;
      for (let cold = 0; cold < 2; cold++) { let n = 0; for (let i = 0; i < A.n; i++) if (T[i] > 0) { if ((H[i] <= 0) !== !!cold) continue; live++; if (cold) { if (this.turn[i] !== tk) continue; T[i] -= h * 2; } else { T[i] -= h; H[i] -= h; } this.list[n++] = i; } if (!n) continue;
        const g = cold ? this.gC : this.gF; this.index(g, n); u.uDt.value = cold ? h * 2 : h; u.uAll.value = 0; u.tW.value = this.WC.textures[0]; u.tC.value = this.WC.textures[1]; this.pass('flow', this.WS, g); if (wet) for (let i = 0; i < n; i++) this.stale[this.list[i]] = 1; g.n = n; }
      if (!live) break; u.tW.value = this.WS.textures[0]; u.tC.value = this.WS.textures[1]; for (const g of [this.gF, this.gC]) if (g.n) { g.n = 0; this.pass('copy', this.WC, g); if (wet) { u.uDt.value = g === this.gC ? h * 2 : h; this.pass('settle', this.PG, g); } }
      for (let i = 0; i < A.n; i++) if (T[i] < 0) { T[i] = 0; this.list[dying++] = i; } if (dying) { this.index(this.gB, dying); u.uAll.value = 1; u.tW.value = this.WC.textures[0]; u.tC.value = this.WC.textures[1]; this.pass('flow', this.WS, this.gB); u.tW.value = this.WS.textures[0]; u.tC.value = this.WS.textures[1]; this.pass('copy', this.WC, this.gB); u.uAll.value = 0; } }
    this.live = live; u.tW.value = u.tC.value = null;
    this.farT -= dt; if (this.farT <= 0) { let n = 0; for (let i = 0; i < A.n; i++) if (this.stale[i]) { this.stale[i] = 0; this.list[n++] = i; } if (n) { this.farT = .11; this.index(this.gB, n); this.pass('far', this.PF, this.gB); this.ver++; } }
    r.setRenderTarget(null);
  }
  // Fresh dirt for a job. clean: start from a spotless train.
  soil(o) { const u = this.u; u.uDust.value = o.dust ?? 1; u.uGrime.value = o.grime ?? 1; u.uSeed.value = o.seed % 17; u.uClean.value = o.clean ? 1 : 0; this.pass('dirt', this.PG, this.gA); this.refresh(); }
  refresh() { this.pass('far', this.PF, this.gA); this.ver++; this.r.setRenderTarget(null); }
  wipe() { const r = this.r; r.setClearColor(0, 0); for (const t of [this.PG, this.PF]) { r.setRenderTarget(t); r.clear(true, false, false); } r.setRenderTarget(null); }
  dryAll() { const r = this.r; for (const t of [this.WC, this.WS]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, false, false); } r.setRenderTarget(null); this.ttl.fill(0); this.wetPaint = 0; }
  // Puts a picture on a sheet, in metres. from: part of the picture (0..1, bottom left first)
  stamp(tex, sheet, u, v, w, h, from) { const a = sheet.at(u, v), b = sheet.at(u + w, v + h); this.u.tImg.value = tex; this.u.uTo.value.set(a[0], a[1], b[0] - a[0], b[1] - a[1]); this.u.uFrom.value.set(...(from || [0, 0, 1, 1])); this.gB.setDrawRange(0, 0); let n = 0; for (let i = sheet.base; i < sheet.base + sheet.nu * sheet.nv; i++) this.list[n++] = i; this.index(this.gB, n); this.pass('stamp', this.PG, this.gB); this.u.tImg.value = null; this.r.setRenderTarget(null); }
  finish(...ids) { for (const id of ids) { this.u.uId.value = id; this.pass('finish', this.PG, this.gA); } this.refresh(); }
  // Shade baked once from all directions, so corners, seats and door recesses sit in soft shadow.
  *bake(world, boxes, dirs = 40) {
    const near = boxes.filter(b => b.x0 > -1.4 && b.x1 < 1.4 && b.z0 > -8.2 && b.z1 < 8.2 && b.tag !== 'glass').slice(0, 90); this.u.uBn.value = near.length; near.forEach((b, i) => { this.u.uBx.value[i * 2].set(b.x0, b.y0, b.z0, 0); this.u.uBx.value[i * 2 + 1].set(b.x1, b.y1, b.z1, 0); });
    const r = this.r, S = 512, rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); rt.depthTexture = new THREE.DepthTexture(S, S, THREE.UnsignedIntType); const cam = new THREE.OrthographicCamera(-8.6, 8.6, 8.6, -8.6, .1, 30); cam.layers.set(5); this.u.tD.value = rt.depthTexture; this.u.uN.value = dirs; const bg = world.background; r.setRenderTarget(this.AO); r.setClearColor(0, 0); r.clear(true, false, false);
    for (let i = 0; i < dirs; i++) { const y = 1 - (i + .5) / dirs * 2, q = sqrt(1 - y * y), a = i * 2.399963, d = this.u.uDir.value.set(Math.cos(a) * q, y, Math.sin(a) * q); cam.position.copy(d).multiplyScalar(15); cam.position.y += 1.2; cam.up.set(0, abs(y) > .9 ? 0 : 1, abs(y) > .9 ? 1 : 0); cam.lookAt(0, 1.2, 0); cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); this.u.uM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); world.overrideMaterial = this.nzMat; world.background = null; r.setRenderTarget(rt); r.clear(); r.render(world, cam); world.overrideMaterial = null; this.pass('ao', this.AO, this.gA); this.pass('aoin', this.AO, this.gA); yield i / dirs; }
    world.background = bg; this.u.tD.value = null; rt.depthTexture.dispose(); rt.dispose(); r.setRenderTarget(null);
  }
  // Shrinks the state to one byte per block and reads it back without stalling the picture.
  async measure() {
    if (this.busy) return false; this.busy = true; if (!this.lowScene) { this.lowMat = new THREE.ShaderMaterial({ name: 'sim-measure', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tP: U.tP, tG: U.tG, uAt: U.uAt }, vertexShader: 'out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; in vec2 v; layout(location=0) out vec4 O; uniform sampler2D tP,tG; uniform vec2 uAt; void main(){ vec4 s=vec4(0.); for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec2 q=v+(vec2(x,y)*2.-3.)/uAt; float p=textureLod(tP,q,0.).a; vec2 g=textureLod(tG,q,0.).rg; s+=vec4(p,g,0.); } O=s/16.; }' }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.lowScene = new THREE.Scene(); const m = new THREE.Mesh(g, this.lowMat); m.frustumCulled = false; this.lowScene.add(m); }
    const r = this.r; r.setRenderTarget(this.LOW); r.render(this.lowScene, this.cam); r.setRenderTarget(null); try { await r.readRenderTargetPixelsAsync(this.LOW, 0, 0, this.A.mw, this.A.mh, this.low); } catch (e) { this.r.readRenderTargetPixels(this.LOW, 0, 0, this.A.mw, this.A.mh, this.low); } this.busy = false; return true;
  }
  // average dirt per part, 0..1
  stats(out) { const n = this.A.parts.length, s = out || new Float32Array(n), m = this.A.pc, l = this.low; s.fill(0); for (let i = 0; i < m.length; i++) { const p = m[i]; if (!p) continue; const o = i * 4, a = l[o] * 1.25, b = l[o + 1] * 1.15, c = l[o + 2] * 1.35, d = a > b ? a > c ? a : c : b > c ? b : c; if (d > 14) s[p] += min(d, 255) - 14; } for (let i = 1; i < n; i++) s[i] /= max(1, this.A.count[i]) * 241; return s; }
  // Paint (or dirt) as an image, for saving.
  async export(dirt) { const { W, H } = this.A, r = this.r, b = new Uint8Array(W * H * 4); let t = this.PG; if (dirt) { t = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.pass('peek', t, this.gA); r.setRenderTarget(null); } for (let y = 0; y < H; y += 256) { const q = b.subarray(y * W * 4, (y + 256) * W * 4); try { if (document.hidden) throw 0; await r.readRenderTargetPixelsAsync(t, 0, y, W, 256, q); } catch { r.readRenderTargetPixels(t, 0, y, W, 256, q); } } if (dirt) t.dispose(); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
    // in slices, with a breather in between, so that saving never shows as a hitch
    for (let y = 0, t0 = performance.now(); y < H; y += 32) { const e = (y + 32) * W * 4; for (let i = y * W * 4; i < e; i += 4) { const a = b[i + 3]; if (dirt) b[i + 3] = 255; else if (a > 3) { if (a < 255) { const k = 255 / a; b[i] = min(255, b[i] * k); b[i + 1] = min(255, b[i + 1] * k); b[i + 2] = min(255, b[i + 2] * k); } } else b[i] = b[i + 1] = b[i + 2] = b[i + 3] = 0; } x.putImageData(new ImageData(new Uint8ClampedArray(b.buffer, y * W * 4, W * 128), W, 32), 0, y); if (performance.now() - t0 > 3 && !document.hidden) { await breath(); t0 = performance.now(); } }
    return new Promise(ok => c.toBlob(ok, 'image/png')); }
  layout() { return { W: this.A.W, H: this.A.H, r: this.A.sheets.map(s => [s.rect.x, s.rect.y, s.rect.w, s.rect.h]), m: this.A.sheets.map(s => s.w) }; }
  // Loads a saved picture sheet by sheet, so old saves survive a change of layout.
  async import(blob, lay, dirt) { const bm = await createImageBitmap(blob, { premultiplyAlpha: dirt ? 'none' : 'premultiply', colorSpaceConversion: 'none' }), t = new THREE.Texture(bm); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.premultiplyAlpha = false; t.needsUpdate = true; this.u.uDirt.value = dirt ? 1 : 0; this.A.sheets.forEach((s, i) => { const r = lay.r[i]; if (r && s.group !== 'plat') { const w = lay.m?.[i] ?? s.was ?? s.w; this.stamp(t, s, s.grew ? s.w - w : 0, 0, w, s.h, [r[0] / lay.W, r[1] / lay.H, r[2] / lay.W, r[3] / lay.H]); } }); this.u.uDirt.value = 0; t.dispose(); bm.close?.(); this.refresh(); }
}
