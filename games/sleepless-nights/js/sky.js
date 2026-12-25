import * as T from './vendor/three.module.min.js';
import { NOISE, LINES, SKY, FRAG_COMMON } from './glsl.js';

const c = (r, g, b) => [r, g, b];
export const MOODS = { // stars, clouds, milky way, aurora
  ember:    { top: c(.0026,.0056,.013), mid: c(.0085,.0145,.028), hor: c(.135,.056,.027), moon: c(.75,.85,1), p: [.45,.80,.15,0] },
  midnight: { top: c(.0025,.0055,.017), mid: c(.009,.020,.048), hor: c(.060,.058,.085), moon: c(.8,.88,1), p: [1.1,.30,.75,0] },
  moonlit:  { top: c(.0035,.0095,.023), mid: c(.013,.033,.060), hor: c(.045,.075,.095), moon: c(1.5,1.7,2.0), p: [.8,.55,.35,0] },
  violet:   { top: c(.0090,.0035,.025), mid: c(.040,.013,.075), hor: c(.210,.045,.165), moon: c(.9,.7,1), p: [.5,.78,.2,0] },
  aurora:   { top: c(.0018,.0045,.012), mid: c(.004,.015,.026), hor: c(.012,.034,.040), moon: c(.5,.65,.8), p: [1.5,.22,1.2,1] },
};

export function makeSky(U, scene) {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]), 3));
  const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: U, depthWrite: false, depthFunc: T.LessEqualDepth,
    vertexShader: `precision highp float;in vec3 position;out vec3 vD;uniform vec3 uCX,uCY,uCZ;void main(){vD=uCX*position.x+uCY*position.y+uCZ;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: FRAG_COMMON + NOISE + LINES + SKY + /* glsl */`in vec3 vD;uniform float uMir,uCity,uTunnelIn;uniform vec3 uCY;uniform vec2 uRes;
    vec3 stars(vec3 d,float S,float th,float sz){vec3 q=d*S,i=floor(q),r=h33(i);float k=fract(r.x*13.7+r.y*7.1+r.z*3.3);if(k<th)return vec3(0);float sg=.5/sz,mn=length(uCY)*.8/uRes.y*S;mn*=mn;sz=.5/max(sg,mn);float dim=min(1.,sg/mn);vec3 p=i+.25+.5*r;float e=length(cross(q-p,d));float tw=.7+.3*sin(uT*(2.+r.x*5.)+r.y*40.);
      return mix(vec3(1.,.78,.6),vec3(.65,.8,1.),r.z)*exp(-e*e*sz)*dim*tw*(.25+pow((k-th)/(1.-th),6.)*2.4);}
    void main(){
      vec3 d=normalize(vD);if(uMir<0.)d.y=abs(d.y);if(uTunnelIn>.5&&uMir<0.){o=vec4(0,0,0,1);return;}
      vec3 col=skyBase(d);float up=smoothstep(-.02,.22,d.y);
      if(uMir>0.){
        vec3 bn=normalize(vec3(.62,.44,-.65));float b=dot(d,bn);vec3 t1=normalize(cross(bn,vec3(0,1,0)));vec2 mu=vec2(atan(dot(d,cross(bn,t1)),dot(d,t1))*.5,b);
        float mw=exp(-b*b*16.);float neb=texture(uNoise,mu*vec2(1.2,1.5)).r*.6+texture(uNoise,mu*vec2(3.1,3.7)+.4).r*.4,dust=smoothstep(.35,.72,texture(uNoise,mu*vec2(2.2,2.9)+.7).r+.35*exp(-b*b*90.)-.12);
        col+=uSkyP.z*up*mw*(neb*neb)*(1.-.8*dust)*mix(vec3(.030,.040,.075),vec3(.085,.060,.055),exp(-b*b*40.))*1.7;
        vec3 st=stars(d,95.,.972,95.)*1.3+stars(d,210.,.962-.05*mw*uSkyP.z,60.)*.65;col+=st*uSkyP.x*up;
        // moon: limb-darkened disc with maria
        float mc=dot(d,uMoonW);if(mc>.9993){vec3 a=normalize(cross(uMoonW,vec3(0,1,0))),q=cross(a,uMoonW);vec2 p=vec2(dot(d,a),dot(d,q))/.0185;float r=length(p);float mr=smoothstep(1.,.965,r);float mt=texture(uNoise,p*.13+.3).r;col=mix(col,uMoonC*(.50+.9*smoothstep(.62,.36,mt))*sqrt(max(1.-r*r*.55,0.))*1.5,mr);}
      }
      if(uSkyP.w>.01&&d.y>.02){vec3 a=vec3(0);float j=ign(gl_FragCoord.xy);for(int i=0;i<14;i++){float h=.75+(float(i)+j)*.085;vec2 p=d.xz/(d.y+.16)*h;float n=texture(uNoise,p*.055+vec2(uT*.0025,0.)).r+.35*texture(uNoise,p*vec2(.22,.05)+uT*.004).g;
          float cu=exp(-pow(abs(n-.74)*15.,1.4));a+=cu*mix(vec3(.05,1.,.45),vec3(.55,.18,.95),float(i)/13.)*exp(-float(i)*.17);}col+=a*uAurC*uSkyP.w*.045*smoothstep(.03,.30,d.y);}
      vec4 cl=clouds(d);col=mix(col,cl.rgb,cl.a);
      // distant skyline. The windows come in sizes that never drop below two pixels
      float pa=length(uCY)*2./uRes.y,cw=exp2(ceil(max(0.,log2(2.2*pa/.00125))));
      float az=atan(d.x,-d.z);if(d.y<.20&&d.y>-.03&&uCity>.01){for(int L=0;L<2;L++){float W=L==0?.0125:.021,id=floor(az/W),f=fract(az/W);float cen=.35+.65*pow(.5+.5*cos(az*1.-.5),2.);float hh=(.016+.075*pow(h11(id+float(L)*77.),3.)*cen+.010*h11(id*3.1))*(L==0?1.25:.8)*uCity;
          float w=comb(az/W,.07,.93,pa*1.5/W)*(1.-smoothstep(-pa,pa,d.y-hh));if(w>.01){vec3 sk=col;vec2 g=vec2(f*W/(.00125*cw),d.y/(.0021*cw)),pg=pa*1.4/vec2(.00125*cw,.0021*cw);vec2 gi=floor(g),gf=fract(g);float on=step(.60,h21(gi+id*13.))*smoothstep(.2-pg.x*.5,.2+pg.x*.5,gf.x)*smoothstep(1.,1.-pg.x*.5,gf.x)*smoothstep(.25-pg.y*.5,.25+pg.y*.5,gf.y)*smoothstep(1.,1.-pg.y*.5,gf.y);float hue=h11(id*5.7);vec3 tint=hue<.55?vec3(1.,.72,.42):hue<.85?vec3(.72,.86,1.):vec3(.25,.85,1.);
            col=mix(uSkyMid*.55+uSkyHor*.10,uSkyHor*.6,exp(-d.y*34.)*.55)+on*tint*(L==0?.16:.34)*step(.0,d.y);if(h11(id*9.1)>.90)col+=tint*vec3(.4,.9,1.)*.7*smoothstep(-pa,pa,d.y-hh+.007);col=mix(sk,col,w);}}}
      // a rare meteor
      float mt=fract(uT/11.),mi=floor(uT/11.);vec3 ma=normalize(vec3(h11(mi)*2.-1.,.45+.3*h11(mi+3.),-1.+.8*h11(mi+7.))),md=normalize(vec3(.8,-.35,.1));if(mt<.07&&uMir>0.){vec3 mp=normalize(ma+md*mt*7.);vec3 q=d-mp;float al=dot(q,-md),ac=length(q+md*al);col+=vec3(.7,.9,1.)*step(0.,al)*exp(-al*14.)*exp(-ac*ac*9e5)*smoothstep(.07,.03,mt)*2.;}
      o=vec4(col,1.);}` });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh); return mesh;
}
