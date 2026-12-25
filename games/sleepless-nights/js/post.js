// HDR pipeline: MSAA scene -> volumetrics -> steadying against the last frames -> bloom pyramid -> motion blur, lens, ACES.
import * as T from './vendor/three.module.min.js';
import { NOISE } from './glsl.js';
import { fsMat, pass } from './textures.js';

const HF = (w, h, o = {}) => new T.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o });

export class Post {
  constructor(r, U) {
    this.r = r; this.U = U; const V = v => ({ value: v });
    this.u = { tC: V(null), tD: V(null), tV: V(null), tB: V(null), tB2: V(null), uPx: V(new T.Vector2()), uNF: V(new T.Vector2(.1, 2400)), uCX: U.uCX, uCY: U.uCY, uCZ: U.uCZ, uReproj: V(new T.Matrix4()), uExp: V(1), uFlash: V(0), uBloom: V(1), uMB: V(1), uMBL: V(.055), uFade: V(1), uTime: U.uT, uGrade: V(0), uMuzz: V(0), uViv: V(0),
      uLW: V(Array.from({ length: 10 }, () => new T.Vector4())), uLC: V(Array.from({ length: 10 }, () => new T.Vector3())), uPLW: V(Array.from({ length: 8 }, () => new T.Vector4())), uPLC: U.uPLC, uFog: V(new T.Vector4()), uFogC: V(new T.Vector3()), uSpray: V([new T.Vector4(), new T.Vector4()]), uSprayP: V([new T.Vector4(), new T.Vector4()]), uVol: U.uVol, uCamR: U.uCamR, uHeading: U.uHeading, uHead: U.uHead, uHeadC: U.uHeadC, uPL: U.uPL, uFrame: U.uFrame, uSteps: V(14), uSprayT: V(0), tH: V(null), uJit: V(new T.Vector2()), uReprojC: V(new T.Matrix4()), uKeep: V(0), uTone: V(new T.Vector3(1, 1, 1)) }; this.fresh = true;
    const DEP = `uniform sampler2D tD;uniform vec2 uNF;uniform vec3 uCX,uCY,uCZ;float lin(vec2 u){float z=texture(tD,u).r;return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x));}float mir(float a){return smoothstep(.22,.70,a-1.)*55.;}\n`;
    // ---- volumetrics: analytic in-scatter for every lamp + ray-marched tyre spray and headlight beams
    this.vol = fsMat(NOISE + DEP + /* glsl */`precision highp sampler3D;uniform vec2 uPx;uniform vec4 uLW[10];uniform vec3 uLC[10];uniform vec4 uPLW[8];uniform vec3 uPLC[8];uniform vec4 uPL[8];uniform vec4 uFog;uniform vec3 uFogC;uniform vec4 uSpray[2],uSprayP[2];uniform sampler3D uVol;uniform vec3 uCamR;uniform float uHeading,uFrame,uSteps,uSprayT;uniform vec4 uHead;uniform vec3 uHeadC;
      float air(vec3 q,vec3 rd,float T0,float e){float b=dot(q,rd),h=sqrt(max(dot(q,q)-b*b,0.)+e);return (atan((T0-b)/h)+atan(b/h))/h;}
      void main(){vec2 uv=gl_FragCoord.xy*uPx;float ld=lin(uv);vec3 dr=uCX*(uv.x*2.-1.)+uCY*(uv.y*2.-1.)+uCZ;float L=length(dr);vec3 rd=dr/L;float tm=min(ld*L,1500.);float j=ign(gl_FragCoord.xy+uFrame*5.588);
        float sg=uFog.x,H=uFog.y;float k=rd.y/H;float od=sg*exp(-max(uCamR.y,0.)/H)*(abs(k)<1e-4?tm:(1.-exp(-clamp(k*tm,-6.,60.)))/k);float Tr=exp(-od);vec3 C=uFogC*(1.-Tr);
        for(int i=0;i<10;i++){vec3 q=uLW[i].xyz;if(uLC[i].r+uLC[i].g+uLC[i].b<.001)continue;float b=clamp(dot(q,rd),0.,tm);vec3 pc=rd*b-q;float dn=-pc.y/(length(pc)+.4);C+=uLC[i]*air(q,rd,tm,.05)*smoothstep(-.25,.85,dn)*sg*uFog.z*exp(-length(q)*sg*1.5);}
        for(int i=0;i<8;i++){vec3 c=uPLC[i];if(c.r+c.g+c.b<.002)continue;C+=c*air(uPLW[i].xyz,rd,tm,uPLW[i].w*.5+.02)*sg*uFog.w*(i<2?.16:1.);}
        // road-space ray (valid near the car, which is where these live)
        float ch=cos(uHeading),sh=sin(uHeading);vec3 R=vec3(rd.x*ch+rd.z*sh,rd.y,rd.x*sh-rd.z*ch);
        if(uHeadC.r>.01){float te=min(tm,46.),dt=te/8.;for(int i=0;i<8;i++){vec3 p=uCamR+R*(float(i)+j)*dt-uHead.xyz;float c=cos(uHead.w),s=sin(uHead.w);p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);if(p.z<.3)continue;float u=p.x/p.z,v=p.y/p.z;C+=uHeadC*exp(-u*u*14.)*smoothstep(.05,-.02,v)*smoothstep(-.5,-.05,v)/(p.z*p.z+14.)*dt*sg*uFog.z*2.6;}}
        for(int n=0;n<2;n++){if(uSprayP[n].x<.01)continue;vec3 c=vec3(uSpray[n].x,0.,uSpray[n].y);float len=uSprayP[n].z;vec3 lo=c+vec3(-2.6,-.1,-2.2-len),hi=c+vec3(2.6,2.7,1.9);vec3 a=(lo-uCamR)/R,b=(hi-uCamR)/R,mn=min(a,b),mx=max(a,b);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,tm));if(t1<=t0)continue;
          int N=int(uSteps);float dt=(t1-t0)/float(N),t=t0+dt*j,A=1.;vec3 S=vec3(0);for(int i=0;i<N;i++){vec3 p=uCamR+R*t;t+=dt;vec3 q=p-c;float bk=-q.z;float wh=min(length(vec2(abs(q.x)-.86,0.)),1.6);float ax=bk>1.3?bk-1.3:(bk>-1.4?0.:-1.);
            float ht=.16+.42*pow(max(bk+1.6,0.),.62);float wd=.20+.17*max(bk+1.4,0.);float env=exp(-wh*wh/(wd*wd))*exp(-pow(max(q.y,0.)/ht,1.6))*smoothstep(-1.55,-1.1,bk)*smoothstep(len+1.8,len*.35,bk);if(abs(q.x)<.95&&bk<2.0&&bk>-2.2&&q.y>.30)env=0.;
            env*=smoothstep(2.6,1.7,abs(q.x))*smoothstep(2.7,1.5,q.y)*smoothstep(len+2.,len*.5,bk)*smoothstep(.8,4.5,t);if(env<.004)continue;vec3 w=vec3(p.x*.30,p.y*.34-uSprayT*.12,q.z*.17+uSprayT)+float(n)*.37;float d=env*smoothstep(.28,.80,textureLod(uVol,w,0.).r*.75+textureLod(uVol,w*2.9,0.).g*.42);d*=uSprayP[n].x;
            float a1=1.-exp(-d*dt);vec3 l=uFogC*.8+vec3(.004,.005,.006);for(int m=0;m<8;m++){vec3 e=uPL[m].xyz-p;l+=uPLC[m]/(dot(e,e)+uPL[m].w+.10)*(m<2?.012:.045);}vec3 lk=uLC[0]+uLC[1];l+=mix(lk,vec3(dot(lk,vec3(.33))),.45)*.0015;S+=A*a1*l;A*=1.-a1;if(A<.03)break;}
          C=C*A+S;Tr*=A;}
        o=vec4(C,Tr);}`, this.u);
    // ---- combine: depth-aware upsample of the volumetrics
    this.comb = fsMat(DEP + `uniform sampler2D tC,tV;uniform vec2 uPx;void main(){vec2 uv=gl_FragCoord.xy*uPx;vec4 c=texture(tC,uv);float d=lin(uv);vec2 e=1./vec2(textureSize(tV,0));vec4 s=vec4(0);float W=0.;for(int i=0;i<9;i++){vec2 q=uv+(vec2(i%3,i/3)-1.)*e*.9;float w=1./(.02+abs(lin(q)-d)/(d*.08+.05))*(i==4?2.:1.);s+=texture(tV,q)*w;W+=w;}s/=W;vec3 r=any(isnan(c.rgb))?vec3(0.):clamp(c.rgb,vec3(0.),vec3(220.));if(any(isnan(s)))s=vec4(0.,0.,0.,1.);o=vec4(clamp(r*s.a+s.rgb,vec3(0.),vec3(300.)),c.a);}`, this.u);
    // ---- steadying: every frame looks through a slightly different part of the pixel, and is blended into the picture so far, which is first moved to where
    // things are now. What the history shows but the new frame has nothing like is dropped, so nothing leaves a ghost. Blending happens in display brightness: a bright line on black keeps a smooth edge
    this.taa = fsMat(DEP + /* glsl */`uniform sampler2D tC,tH;uniform vec2 uPx,uJit;uniform mat4 uReproj,uReprojC;uniform float uKeep;
      vec3 f(vec3 c){c/=1.+max(c.r,max(c.g,c.b));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}
      vec3 g(vec3 c){c=max(vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z),0.);return c/max(1.-max(c.r,max(c.g,c.b)),.003);}
      void main(){vec2 uv=gl_FragCoord.xy*uPx;vec4 c0=texture(tC,uv);if(uKeep<.5){o=c0;return;}
        vec3 m1=vec3(0),m2=vec3(0),lo=vec3(9.),hi=vec3(-9.),cu=vec3(0);float W=0.,al=1.,ah=0.,zn=2.;vec2 zu=uv,j=uJit/uPx;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 q=vec2(x,y),u=uv+q*uPx;vec4 s=texture(tC,u);vec3 c=f(s.rgb);float w=exp(-2.7*dot(q-j,q-j));cu+=c*w;W+=w;m1+=c;m2+=c*c;lo=min(lo,c);hi=max(hi,c);al=min(al,s.a);ah=max(ah,s.a);if((x+y&1)==0){float z=texture(tD,u).r;if(z<zn){zn=z;zu=u;}}}
        cu/=W;m1/=9.;vec3 sd=sqrt(max(m2/9.-m1*m1,0.));float d=uNF.x*uNF.y/(uNF.y-zn*(uNF.y-uNF.x)),a=texture(tC,zu).a;d+=mir(a);
        vec4 P=vec4((uCX*(uv.x*2.-1.)+uCY*(uv.y*2.-1.)+uCZ)*d,1.),h=a<.02?uReprojC*P:uReproj*P;vec2 hu=h.xy/h.w*.5+.5+uJit;if(a>=.02)hu=uv+(hu-uv)*min(a,1.); // our car moves with us, traffic in between
        if(h.w<.05||any(lessThan(hu,vec2(0)))||any(greaterThan(hu,vec2(1)))){o=vec4(g(cu),c0.a);return;}
        // history, sharply resampled (Catmull-Rom in five taps)
        vec2 sz=1./uPx,p=hu*sz,tc=floor(p-.5)+.5,t=p-tc,w0=t*(-.5+t*(1.-.5*t)),w1=1.+t*t*(-2.5+1.5*t),w2=t*(.5+t*(2.-1.5*t)),w3=t*t*(-.5+.5*t),w12=w1+w2,t0=(tc-1.)*uPx,t3=(tc+2.)*uPx,t12=(tc+w2/w12)*uPx;
        vec4 H=texture(tH,vec2(t12.x,t0.y))*w12.x*w0.y+texture(tH,vec2(t0.x,t12.y))*w0.x*w12.y+texture(tH,t12)*w12.x*w12.y+texture(tH,vec2(t3.x,t12.y))*w3.x*w12.y+texture(tH,vec2(t12.x,t3.y))*w12.x*w3.y;H/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
        vec3 hc=f(max(H.rgb,0.)),A=max(m1-sd*1.25,lo),B=min(m1+sd*1.25,hi),c=(A+B)*.5,e=(B-A)*.5+1e-4,v=hc-c,r=abs(v/e);float k=max(r.x,max(r.y,r.z));hc=k>1.?c+v/k:hc;
        float df=abs(cu.x-hc.x)/max(max(cu.x,hc.x),.15),q=(1.-df);q*=q;float b=mix(.16,.055,q);
        o=vec4(clamp(g(mix(hc,cu,b)),vec3(0.),vec3(300.)),mix(clamp(H.a,al,ah),c0.a,.2));}`, this.u);
    // ---- bloom: 13-tap down, tent up
    this.dn = fsMat(`uniform sampler2D tC;uniform vec2 uPx;uniform float uFirst;vec3 S(vec2 u){vec3 c=texture(tC,u).rgb;return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.045):c;}void main(){vec2 u=gl_FragCoord.xy*uPx*2.,e=uPx;u=gl_FragCoord.xy/vec2(textureSize(tC,0)/2);e=1./vec2(textureSize(tC,0));vec3 c=S(u)*.125;c+=(S(u+e*vec2(-1,-1))+S(u+e*vec2(1,-1))+S(u+e*vec2(-1,1))+S(u+e*vec2(1,1)))*.125;c+=(S(u+e*vec2(-2,0))+S(u+e*vec2(2,0))+S(u+e*vec2(0,-2))+S(u+e*vec2(0,2)))*.0625;c+=(S(u+e*vec2(-2,-2))+S(u+e*vec2(2,-2))+S(u+e*vec2(-2,2))+S(u+e*vec2(2,2)))*.03125;if(uFirst>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.10,1.6,l);}o=vec4(c,1.);}`, { tC: V(null), uPx: this.u.uPx, uFirst: V(0) });
    this.up = fsMat(`uniform sampler2D tC,tB;uniform float uK;void main(){vec2 u=gl_FragCoord.xy/vec2(textureSize(tB,0)),e=1./vec2(textureSize(tC,0));vec3 c=texture(tC,u).rgb*4.;c+=(texture(tC,u+vec2(e.x,0)).rgb+texture(tC,u-vec2(e.x,0)).rgb+texture(tC,u+vec2(0,e.y)).rgb+texture(tC,u-vec2(0,e.y)).rgb)*2.;c+=texture(tC,u+e).rgb+texture(tC,u-e).rgb+texture(tC,u+vec2(e.x,-e.y)).rgb+texture(tC,u+vec2(-e.x,e.y)).rgb;o=vec4(texture(tB,u).rgb+c/16.*uK,1.);}`, { tC: V(null), tB: V(null), uK: V(.9) });
    // ---- velocity blur, first of two passes: long steps here, the gaps are filled in the final pass. Cars keep alpha 0 and stay sharp
    const VEL = `uniform mat4 uReproj;uniform vec2 uJit;uniform float uMB,uMBL,uTime;vec2 vel(vec2 uv,float a){float d=min(lin(uv)+mir(a),900.);a=min(a,1.);vec3 P=(uCX*(uv.x*2.-1.)+uCY*(uv.y*2.-1.)+uCZ)*d;vec4 h=uReproj*vec4(P,1.);if(h.w<.05)return vec2(0);vec2 v=(uv-uJit-(h.xy/h.w*.5+.5))*uMB*a;return v*min(1.,uMBL/max(length(v),1e-5));}
      vec3 smear(sampler2D t,vec2 uv,vec2 v,vec3 c,float j){float W=1.;for(int i=0;i<8;i++){vec4 s=textureLod(t,uv+v*((float(i)+j+.5)/8.-.5),0.);float w=smoothstep(.55,.95,s.a)+.35*smoothstep(.3,.5,s.a)*(1.-smoothstep(.6,.9,s.a));c+=s.rgb*w;W+=w;}return c/W;}\n`;
    this.mb = fsMat(NOISE + DEP + `uniform sampler2D tC;uniform vec2 uPx;` + VEL + `void main(){vec2 uv=gl_FragCoord.xy*uPx;vec4 c=textureLod(tC,uv,0.);if(uMB>.01&&c.a>.02){vec2 v=vel(uv,c.a);if(length(v)>.0008)c.rgb=smear(tC,uv,v,c.rgb,ign(gl_FragCoord.xy+uTime*331.)-.5);}o=c;}`, this.u);
    // ---- final: velocity blur from depth reprojection, anamorphic streak, veil, ACES filmic, grade, grain
    this.fin = fsMat(NOISE + DEP + /* glsl */`uniform sampler2D tC,tB,tB2;uniform vec2 uPx;uniform float uExp,uFlash,uBloom,uFade,uViv;uniform vec3 uTone;` + VEL + `
      vec3 aces(vec3 v){v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
      void main(){vec2 uv=gl_FragCoord.xy*uPx;vec2 q=uv-.5;float r2=dot(q,q);vec4 c0=texture(tC,uv);vec3 c=c0.rgb;float vl=0.;
        if(uMB>.01&&c0.a>.02){vec2 v=vel(uv,c0.a);vl=length(v);if(vl>.0008)c=smear(tC,uv,v*.14,c,0.);}
        // a touch of sharpening, held back where neighbours already differ a lot, or edges would ring
        if(vl<.004){vec3 n=texture(tC,uv+vec2(0,uPx.y)).rgb,s=texture(tC,uv-vec2(0,uPx.y)).rgb,e=texture(tC,uv+vec2(uPx.x,0)).rgb,w=texture(tC,uv-vec2(uPx.x,0)).rgb,lo=min(min(n,s),min(min(e,w),c)),hi=max(max(n,s),max(max(e,w),c));c=clamp(c+(c-(n+s+e+w)*.25)*.55*(1.-smoothstep(.0008,.004,vl)),lo,hi);}
        // lens: faint chromatic fringe, bloom, horizontal anamorphic streak, veiling glare when the flames go off
        vec2 ca=q*r2*.007;float ck=.6*(1.-smoothstep(.0,.0010,vl));c.r+=clamp(texture(tC,uv+ca).r-c0.r,-c.r*.6,1.5)*ck;c.b+=clamp(texture(tC,uv-ca).b-c0.b,-c.b*.6,1.5)*ck;
        vec3 b=texture(tB,uv).rgb;vec3 st=vec3(0);for(int i=-5;i<=5;i++){float f=float(i);st+=texture(tB2,uv+vec2(f*.034,0.)).rgb*exp(-f*f*.09);}
        float bl=dot(b,vec3(.3,.5,.2));b=max(mix(vec3(bl),b,1.+.30*uViv),0.);c+=b*(.052+.012*uViv)*uBloom+st*(.0060+.0016*uViv)*uBloom*vec3(1.05,.9,1.05);c+=vec3(1.,.36,.09)*uFlash*(.006+.020*exp(-r2*3.));
        c*=uExp*(1.-smoothstep(.18,.95,r2*1.35)*.62);c=aces(c*1.55);
        float l=dot(c,vec3(.2126,.7152,.0722));vec3 sh=mix(vec3(.90,1.03,1.05),vec3(1.),smoothstep(0.,.45,l));c=pow(max(c*sh,0.),vec3(1.05))*vec3(1.02,1.,.985);c=mix(vec3(l),c,1.10);
        // out in the open the colours sing: strongest where there is a little colour already, gently towards greys and towards what is nearly pure
        if(uViv>.001){c*=mix(vec3(1.),uTone,uViv*(1.-smoothstep(.0,.30,l)));float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),s=(mx-mn)/(mx+1e-4),y=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(y),c,1.+uViv*.62*(1.-.72*s));y=dot(c,vec3(.2126,.7152,.0722));c*=mix(1.,.80+.62*smoothstep(0.,.34,y)-.22*smoothstep(.3,1.,y),uViv);}
        c=pow(max(c,0.),vec3(1./2.2));c+=(h21(gl_FragCoord.xy+fract(uTime*7.13)*911.)-.5)*(.008+.008*(1.-l));o=vec4(c*uFade,1.);}`, this.u);
  }
  size(w, h, q) {
    for (const k of ['rt', 'rtB', 'rtM', 'rtV', 'rtR', 'rtH', 'rtG']) this[k]?.dispose(); this.bl?.forEach(b => b.dispose()); this.w = w; this.h = h;
    const dt = new T.DepthTexture(w, h, T.UnsignedIntType); this.rt = HF(w, h, { depthBuffer: true, depthTexture: dt, samples: q.msaa }); this.rtB = HF(w, h); this.rtM = HF(w, h); this.rtH = HF(w, h); this.rtG = HF(w, h); this.fresh = true; this.rtV = HF(w / q.vol, h / q.vol);
    this.rtR = HF(w * q.refl, h * q.refl, { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); this.bl = []; let a = w, b = h; for (let i = 0; i < 7; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.bl.push(HF(a, b)); }
    this.U.uRefl.value = this.rtR.texture; this.u.uSteps.value = q.steps;
  }
  run(out, late) { // late: draws what must not be blended between frames
    const r = this.r, u = this.u; u.tD.value = this.rt.depthTexture; u.tC.value = this.rt.texture;
    u.uPx.value.set(1 / this.rtV.width, 1 / this.rtV.height); pass(r, this.vol, this.rtV); u.tV.value = this.rtV.texture; u.uPx.value.set(1 / this.w, 1 / this.h); pass(r, this.comb, this.rtB);
    u.tC.value = this.rtB.texture; u.tH.value = this.rtG.texture; u.uKeep.value = this.fresh ? 0 : 1; this.fresh = false; pass(r, this.taa, this.rtH); const lit = this.rtH; this.rtH = this.rtG; this.rtG = lit; late?.(lit);
    let src = lit; this.bl.forEach((b, i) => { this.dn.uniforms.tC.value = src.texture; this.dn.uniforms.uFirst.value = i === 0 ? 1 : 0; pass(r, this.dn, b); src = b; });
    this._up ||= []; for (let i = this.bl.length - 2; i >= 0; i--) { const b = this.bl[i]; if (!this._up[i] || this._up[i].width !== b.width || this._up[i].height !== b.height) { this._up[i]?.dispose(); this._up[i] = HF(b.width, b.height); } this.up.uniforms.tC.value = src.texture; this.up.uniforms.tB.value = b.texture; pass(r, this.up, this._up[i]); src = this._up[i]; }
    u.tC.value = lit.texture; pass(r, this.mb, this.rtM); u.tC.value = this.rtM.texture; u.tB.value = src.texture; u.tB2.value = this._up[3].texture; pass(r, this.fin, out || null);
  }
}
