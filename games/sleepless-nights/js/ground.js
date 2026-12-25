// Continuous surfaces: road + verge, barriers, tunnel shells, ocean. All are strips in road space.
import * as T from './vendor/three.module.min.js';
import { NOISE, LINES, PATH, SKY, LIGHT, CAUSTIC, VERT_COMMON, FRAG_COMMON, HAZE } from './glsl.js';
import { HILL } from './path.js';
import { RAIL } from './game.js';

export const raw = (U, vs, fs, extra = {}, defs = '') => new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: U, vertexShader: VERT_COMMON + defs + vs, fragmentShader: FRAG_COMMON + defs + fs, ...extra });

function strip(xs, ss, cols) { // grid: lateral columns x stations; attributes: aX = column data (vec4), aS
  const n = xs.length, m = ss.length, a = new Float32Array(n * m * 4), s = new Float32Array(n * m), idx = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; a.set(xs[i], k * 4); s[k] = ss[j]; }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { if (cols && cols[i]) continue; const k = j * n + i; idx.push(k, k + 1, k + n + 1, k, k + n + 1, k + n); }
  const g = new T.BufferGeometry(); g.setAttribute('aX', new T.BufferAttribute(a, 4)); g.setAttribute('aS', new T.BufferAttribute(s, 1)); g.setIndex(idx); return g;
}
const stations = (a, b) => { const r = []; let s = a; while (s < b) { r.push(s); s += Math.max(1.6, Math.min(24, Math.abs(s) * .035)); } r.push(b); return r; };

const RIPPLE = /* glsl */`
vec2 rings(vec2 p,float t){vec2 g=vec2(0);for(int L=0;L<2;L++){vec2 q=p*(L==0?2.3:3.7)+float(L)*5.3;vec2 i=floor(q),f=q-i;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=vec2(x,y);vec2 h=h22(i+c);float ph=fract(t*(1.1+.5*h.x)+h.y*7.);vec2 d=f-c-h;float r=length(d),w=ph*1.1;float e=exp(-pow((r-w)*9.,2.))*(1.-ph);g+=d/(r+.01)*sin((r-w)*26.)*e;}}return g;}
`;

export function makeGround(U, scene) {
  const G = {};
  // ---------------- road, verge, sidewalks, hills ----------------
  const cols = [-420, -240, -150, -100, -75, -60, -48, -40, -36, -34, -33, -22, -11, -5.5, 0, 5.5, 11, 12, 13.2, 16, 20, 27, 36, 48, 62, 78, 100, 150, 240, 420].map(x => [x, 0, 0, 0]);
  const road = raw(U, PATH + HILL + `uniform highp sampler2D uZone;uniform float uZoneS,uS0;in vec4 aX;in float aS;out vec3 vP,vN;
    void main(){vec3 p=vec3(aX.x,0.,aS);float z=textureLod(uZone,vec2((p.z-uZoneS)/2048.+.5/512.,.625),0.).y;float S=p.z+uS0;p.y=hillY(p.x,S,z);
    float e=1.5;vN=normalize(vec3(hillY(p.x-e,S,z)-hillY(p.x+e,S,z),2.*e,hillY(p.x,S-e,z)-hillY(p.x,S+e,z)));vP=p;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`,
    NOISE + LINES + SKY + LIGHT + CAUSTIC + RIPPLE + HAZE + /* glsl */`
    in vec3 vP,vN;uniform sampler2D uAsph,uConc,uRefl,uSim;uniform vec2 uRes;uniform vec4 uSimO;uniform float uRain,uFrame;uniform vec4 uCA[4];
    vec3 reflAt(vec2 uv,float lod){return textureLod(uRefl,clamp(uv,vec2(.002),vec2(.998)),lod).rgb;}
    void main(){
      float x=vP.x,s=vP.z,S=s+uS0;vec4 z1=zone1(s),z2=zone2(s),z0=zone0(s);vec3 V=uCamR-vP;float d=length(V);V/=d;
      float xr=x>-11.?x:x+22.;float out1=max(x-11.4,-33.4-x);bool offr=out1>0.;
      if(offr&&(z2.x>.5||z0.a>.5))discard;
      float jit=ign(gl_FragCoord.xy+uFrame*5.588);
      vec4 a=texture(uAsph,vec2(x,S)/3.2),b=texture(uAsph,vec2(S,x)/12.+.31);
      float tone=texture(uNoise,vec2(x*.05,S/120.)).r,ao=a.a*mix(1.,b.a,.6),rough,film,pud;vec3 n,alb;vec4 sim=vec4(0);vec2 mi=vec2(0);
      float wet=z1.x,trk=zone3(s).x,px=fw(x),ps=fw(S)+uShut;
      if(!offr){
        n=vec3((a.xy*2.-1.)*.95+(b.xy*2.-1.)*.55,0.).xzy;rough=a.b;
        float lane=mod(xr+9.,3.6)-1.8,rut=exp(-pow((abs(lane)-.86)/.34,2.));
        float pn=texture(uNoise,vec2(x*.041,S/75.)).r+.22*(texture(uNoise,vec2(x*.13,S/16.)).g-.5)+rut*.07;
        pud=smoothstep(.70-wet*.24,.80-wet*.22,pn)*smoothstep(.1,.5,wet);film=wet*(.55+.45*tone);
        vec2 su=(vec2(x,s)-uSimO.xy)/32.;mi=n.xz;
        if(all(greaterThan(su,vec2(.01)))&&all(lessThan(su,vec2(.99)))){float e=1./256.;sim=texture(uSim,su);vec2 g=vec2(texture(uSim,su-vec2(e,0)).r-texture(uSim,su+vec2(e,0)).r,texture(uSim,su-vec2(0,e)).r-texture(uSim,su+vec2(0,e)).r);
          float fd=smoothstep(.0,.08,min(min(su.x,1.-su.x),min(su.y,1.-su.y)));film*=1.-.75*sim.a*fd;pud*=1.-.85*sim.a*fd;n.xz=n.xz*mix(1.,.4,film)*(1.-pud*.96)+g*fd*3.2*(.30+pud);}
        else n.xz*=mix(1.,.4,film)*(1.-pud*.96);
        mi*=mix(1.,.4,film)*(1.-pud*.96);
        // wet tyres carry the rain into a tunnel: narrow tracks where the wheels run, wandering a little and breaking up as they dry
        if(trk>.01&&z0.a>.5){float li=floor((xr+9.)/3.6),w1=(texture(uNoise,vec2(li*.37+.1,S/310.)).r-.5)*1.1,w2=(texture(uNoise,vec2(li*.71+.6,S/190.)).r-.5)*1.7,q1=abs(lane-w1)-.80,q2=abs(lane-w2)-.78;
          float br=smoothstep(.30,.62,texture(uNoise,vec2(x*.9,S/9.)).g*.7+texture(uNoise,vec2(li*.3+.2,S/60.)).r*.5+trk*.75-.42),wd=.4*px*px,st=max(exp(-q1*q1/(.017+wd))*sqrt(.017/(.017+wd)),.7*exp(-q2*q2/(.012+wd))*sqrt(.012/(.012+wd)))*br*smoothstep(0.,.35,trk);film=max(film,st*.95);pud=max(pud,st*.34);n.xz*=1.-.6*st;}
        if(uRain>.02&&d<38.&&z0.a<.5){vec2 rg=rings(vec2(x,S),uT)*uRain*(.10+.32*pud)*smoothstep(38.,12.,d);n.xz+=rg;mi+=rg;}
        alb=vec3(.030,.031,.033)*(.65+.8*tone)*(.6+.55*a.a);
        // lane paint: dashes, solid edges, worn by the aggregate
        float l=0.,lx=abs(mod(xr+9.+1.8,3.6)-1.8),ds=comb(S/12.,0.,.26,ps/12.);
        l=stripe(lx,.075,px)*(abs(xr)>8.?1.:ds);if(abs(xr)>9.3)l=0.;
        l*=smoothstep(.10,.42,a.a+.25*tone-.12)*mix(1.,.8,b.b);vec3 lc=(xr<-8.&&x>-11.)||(xr>8.&&x<-11.)?vec3(.62,.42,.10):vec3(.60);alb=mix(alb,lc,l*.92);rough=mix(rough,.55,l);
        float gut=smoothstep(9.4,11.,abs(xr));alb*=1.-.35*gut;pud=max(pud,gut*smoothstep(.45,.6,pn)*wet);
        rough=mix(rough,.36,film*.85);rough=mix(rough,.05,pud);alb*=mix(1.,.5,film);
      }else{
        vec4 c=texture(uConc,vec2(x,S)/6.);float walk=smoothstep(6.5,6.2,out1)*(1.-z2.y),plaza=max(walk,z2.z);
        n=normalize(vN+vec3((c.xy*2.-1.)*.5,0.).xzy*1.);vec3 grass=mix(vec3(.012,.018,.009),vec3(.030,.034,.018),texture(uNoise,vec2(x*.3,S/4.)).g)*(.5+tone);vec3 pave=vec3(.055,.054,.053)*(.5+.7*c.a);
        pave*=mix(1.,.55,max(comb(x/1.6+.5,.491,.509,px/1.6),comb(S/1.6+.5,.491,.509,ps/1.6)));
        alb=mix(grass,pave,plaza);rough=mix(.95,mix(c.b,.35,wet*.7),plaza);film=wet*plaza*.55;pud=plaza*wet*smoothstep(.55,.62,tone)*.7;rough=mix(rough,.08,pud);n=mix(n,vec3(0,1,0),pud);ao=c.a;
        if(z2.y>.01)n=normalize(vN+vec3((c.xy*2.-1.)*.6,0.).xzy);
      }
      float cm=mix(exp(-uShut*14.),1.,z0.a);vec2 nr=n.xz-mi*(1.-cm);n.xz-=mi*(1.-cm)*.75;
      n=normalize(vec3(n.x,1.,n.z));if(offr&&z2.y>.01)n=normalize(vN+vec3(n.x,0.,n.z)*.5);
      // contact occlusion under the nearest cars
      float ca=1.;for(int i=0;i<4;i++){vec4 c=uCA[i];vec2 q=vec2(x,s)-c.xy;q=vec2(c.w*q.x-c.z*q.y,c.z*q.x+c.w*q.y);vec2 e=abs(q)-vec2(.62,1.95);float r=length(max(e,0.))+min(max(e.x,e.y),0.);ca*=mix(.03,1.,smoothstep(-.25,.85,r));}
      vec3 D,Sp;lightAll(vP,n,V,rough,vec3(.04),0.,ao*ca,jit,D,Sp);float k=mix(1.,ca,.72);D*=k;Sp*=k;
      if(z2.x+z2.z>.02&&z0.a<.5){vec3 q=vec3(x-10.8,x+11.,x+33.3);q=.9/(q*q+.9);D+=railC(S,z2)*(q.x+q.y+q.z)*2.6*(offr?.5:1.);} // the LED strips throw their colour on the road beside them
      // caustics: the aqua tunnel floods the road, and puddles focus lamp light through their own ripples
      if(z1.y>.01){float cz=causticI(vec2(x,S)*.62,uT*1.3,.55);D+=vec3(.30,.95,1.05)*z1.y*cz*.75*ca;}
      if(pud>.05&&!offr){vec2 su=(vec2(x,s)-uSimO.xy)/32.;float e=1./256.,L=0.;if(d<24.){float h=sim.r;L=(texture(uSim,su+vec2(e,0)).r+texture(uSim,su-vec2(e,0)).r+texture(uSim,su+vec2(0,e)).r+texture(uSim,su-vec2(0,e)).r-4.*h);}D*=mix(1.,clamp(1./(abs(1.-L*26.)+.12),.4,3.5),pud*.8);}
      vec3 col=alb*D*.32*1.6+Sp*.30;
      // planar reflection, smeared vertically the way wet asphalt does it
      float open=1.-z0.a,lit=dot(col,vec3(.3,.5,.2)),rl=0.,nv=max(dot(n,V),.02),F=mix(.025,.05,open)+mix(.975,.95,open)*pow(1.-clamp(mix(nv,V.y,.5),0.,1.),mix(5.,3.7,open)); // out in the rain the film of water is thick and mirrors more
      float str=offr?film*.55+pud:mix(.10+.62*film,1.,pud);
      if(str>.01){vec2 uv=gl_FragCoord.xy/uRes;float r=mix(.42*(1.-.45*film),.03,pud);
        // the grain of the asphalt breaks the mirror image up only as long as you can see the grain. At speed it rushes by too fast for that and just softens the image; what stays are long slow waves in the water
        if(open>.01&&!offr)nr+=(textureLod(uNoise,vec2(x*.055+uT*.012,S/105.),4.3).rg+.5*textureLod(uNoise,vec2(x*.050+.4,S/170.-uT*.015),3.6).gr-.75)*(.10+.24*pud+.18*film)*open;
        vec2 of=vec2(nr.x*.085,nr.y*.05)/(1.+d*.05);
        float sm=r*.20/(1.+d*.012),lod=r*6.2+(1.-cm)*(.55-.2*pud);vec3 q=vec3(0);float W=0.;for(int i=0;i<7;i++){float f=(float(i)+jit)/7.*2.-1.,w=1.-f*f*.7;q+=reflAt(uv+of+vec2(f*sm*.10,f*sm),lod)*w;W+=w;}
        q/=W;if(open>.01){vec3 g=vec3(0);float G=0.;for(int i=0;i<4;i++){float f=(float(i)+jit)/2.-1.,w=1.-abs(f)*.75;g+=reflAt(uv+of*.6+vec2(0.,f*.12/(1.+d*.018)),2.6)*w;G+=w;}q=mix(q,q*.72+g/G*.62,open*(1.-pud*.75)); // every light pulls a long streak towards you
          rl=dot(q,vec3(.3,.5,.2));q=max(mix(vec3(rl),q,1.+.40*open),0.)*(1.+.55*open);}
        q=min(q,vec3(mix(60.,26.,open)))*F*str*mix(1.,ca,.35);col+=q;rl=dot(q,vec3(.3,.5,.2));}
      // road studs answering the headlights
      if(!offr&&x>-11.&&d<140.){float st=stripe(mod(xr+9.+1.8,3.6)-1.8,.055,px)*comb(S/12.,.6246,.6354,ps/12.)*step(abs(xr),9.4);vec3 q=vP-uHead.xyz;float hb=smoothstep(.5,.1,abs(q.x/max(q.z,1.)))*step(2.,q.z);col+=st*hb*uHeadC*vec3(1.,.85,.55)*6./(1.+d*.02);}
      o=vec4(haze(col,d),1.+open*rl/(rl+lit+1e-4)); // above 1: how much of this pixel is a mirror image. The later passes let it move like the lights it shows, not like the asphalt
    }`, { side: T.DoubleSide });
  G.road = new T.Mesh(strip(cols, stations(-118, 1500)), road); G.road.renderOrder = 2;

  // ---------------- barriers and sound walls ----------------
  const J = (x, sg, tall, id) => [[x + sg * .34, 0, id, 0], [x + sg * .30, .12, id, 0], [x + sg * .10, .42, id, 0], [x + sg * .07, .92, id, tall], [x - sg * .07, .92, id, tall], [x - sg * .10, .42, id, 0], [x - sg * .30, .12, id, 0], [x - sg * .34, 0, id, 0]];
  const bx = [...J(RAIL, -1, 1, 0), ...J(-11, -1, 0, 1), ...J(-33.4, 1, 1, 2)], cut = bx.map((_, i) => i % 8 === 7);
  const bar = raw(U, PATH + `uniform highp sampler2D uZone;uniform float uZoneS,uS0;in vec4 aX;in float aS;out vec3 vP;out float vI,vH;
    void main(){float u=(aS-uZoneS)/2048.+.5/512.;vec4 z=textureLod(uZone,vec2(u,.375),0.),z2=textureLod(uZone,vec2(u,.625),0.);float S=aS+uS0;
    float wall=smoothstep(.72,.95,z.w)*step(.30,fract(S/240.));vec3 p=vec3(aX.xy,aS);p.y+=aX.w*wall*2.3;vH=.92+wall*2.3;vP=p;vI=aX.z;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`,
    NOISE + LINES + SKY + LIGHT + HAZE + /* glsl */`in vec3 vP;in float vI,vH;uniform sampler2D uConc;
    void main(){float S=vP.z+uS0;vec4 z2=zone2(vP.z),z0=zone0(vP.z);if(z0.a>.5)discard;vec3 V=uCamR-vP;float d=length(V);V/=d;vec3 N=flatN(vP);if(dot(N,V)<0.)N=-N;
      vec4 c=texture(uConc,vec2(S,vP.y*1.+vI*3.)/5.),c2=texture(uConc,vec2(S,vP.y)/1.6);N=normalize(N+vec3(0.,(c.x-.5)*.35+(c2.x-.5)*.3,(c.y-.5)*.35+(c2.y-.5)*.3));
      float py=fw(vP.y),ps=fw(S)+uShut;vec3 alb=vec3(.20,.19,.18)*(.35+.75*c.a)*(.55+.45*c2.a)*mix(1.,.35,comb(S/6.+.5,.4965,.5035,ps/6.));alb*=mix(.45,1.,smoothstep(0.,.55,vP.y));
      if(vH>1.4){alb*=.75+.25*(1.-comb(S/1.5,.37,.63,ps/1.5));alb*=1.+.35*stripe(vP.y-vH,.22,py);}
      vec3 D,Sp;lightAll(vP,N,V,.55,vec3(.04),0.,smoothstep(-.2,.6,vP.y),0.,D,Sp);vec3 col=alb*D*.32+Sp*.12;
      // reflectors, and LED strips along bridge and neon-district rails
      float rf=comb(S/12.,.4958,.5042,ps/12.)*stripe(vP.y-.70,.05,py)*2.5;col+=rf*(vI>.5&&vI<1.5?vec3(1.,.55,.1):vec3(.9,.1,.1))*uHeadC*1.2/(1.+d*.03);
      float led=stripe(vP.y-.86,.034,py)*step(vH,1.4);col+=led*railC(S,z2)*4.4;
      o=vec4(haze(col,d),1.);}`, { side: T.DoubleSide }, '#define LITE\n');
  G.bar = new T.Mesh(strip(bx, stations(-118, 1100), cut), bar);

  // ---------------- tunnel shells ----------------
  const kerb = x => [[x, 0, 0, 0], [x, .36, 0, 0], [x + Math.sign(x) * .1, .42, 0, 0]], tp = [...kerb(RAIL - .32), [12.1, .42, 0, 0]]; for (let i = 1; i <= 6; i++) tp.push([12.1, .42 + i * .53, i, 0]); for (let i = 1; i <= 16; i++) { const a = i / 16 * Math.PI / 2; tp.push([12.1 * Math.cos(a) ** .55, 3.6 + 3.3 * Math.sin(a) ** .8, 6 + i, 0]); }
  const full = [...tp, ...tp.slice(3, -1).reverse().map(p => [-p[0] + .55, p[1], p[2], 1]), ...kerb(-10.72).reverse().map(p => [p[0], p[1], p[2], 1])]; full.forEach((p, i) => { if (p[3] === 0 && p[0] <= 0.001) p[0] = .27; });
  const tun = raw(U, PATH + `in vec4 aX;in float aS;out vec3 vP;out float vI;void main(){vec3 p=vec3(aX.xy,aS);vP=p;vI=aX.z;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`,
    NOISE + LINES + SKY + LIGHT + CAUSTIC + HAZE + /* glsl */`in vec3 vP;in float vI;uniform vec4 uTun;uniform sampler2D uConc;
    void main(){if((vP.z<uTun.x||vP.z>uTun.y)&&(vP.z<uTun.z||vP.z>uTun.w))discard;float S=vP.z+uS0;vec3 V=uCamR-vP;float d=length(V);V/=d;vec3 N=flatN(vP);if(dot(N,V)<0.)N=-N;
      float py=fw(vP.y),ps=fw(S)+uShut;float aq=zone1(vP.z).y;vec4 z=zone0(vP.z);vec4 c=texture(uConc,vec2(S,vP.y+vP.x)/6.);vec3 col;vec3 D,Sp;
      if(aq<.5){ // tiled walls, soot, light bands
        vec2 t=vec2(S*1.25,vP.y*2.5);float gr=max(comb(t.x+.5,.485,.515,ps*1.25),comb(t.y+.5,.485,.515,py*2.5));bool wall=vP.y<3.6;vec3 alb=wall?mix(vec3(.62,.59,.55),vec3(.14),gr)*(.45+.6*c.a):vec3(.17,.16,.15)*(.4+.8*c.a);
        if(vP.y<.75)alb=vec3(.12)*c.a;float ro=wall?.22:.8;N=normalize(N+vec3(0.,c.y-.5,c.x-.5)*(wall?.06:.4));
        lightAll(vP,N,V,ro,vec3(.05),0.,1.,0.,D,Sp);col=alb*D*.32+Sp*.25;if(wall)col+=envLight(vP,reflect(-V,N),.35)*(.03+.5*pow(1.-max(dot(N,V),0.),5.));
        // light bouncing off the wet road onto the vault
        col+=z.rgb*alb*causticI(vec2(S*.5,vP.x*.6+vP.y),uT*.9,.5)*.035*step(1.,vP.y)*zone1(vP.z).x;
        float band=stripe(abs(vP.x)-5.2,.13,fw(vP.x))*step(5.2,vP.y)*mix(comb(S/4.,.12,1.,ps/4.),.88,smoothstep(.05,.24,uShut)); // the gaps between the tubes run together at speed instead of strobing
        col+=z.rgb*band*9.;
        float ex=comb(S/80.,.49375,.50625,ps/80.)*stripe(vP.y-2.4,.18,py);col+=ex*vec3(.1,1.,.45)*2.4;
      }else{ // glass tube on the sea bed: absorption, light shafts, caustic net, steel ribs
        float ang=atan(vP.y-1.,vP.x);float p16=(ps+uShut*1.6)/16.,rs=S/16.+.5,rib=comb(rs,.4875,.5125,p16); // one rib every 16 m: they pass calmly, and at speed each one is a soft sweep of light
        float up=smoothstep(.0,6.5,vP.y);
        vec3 sea=mix(vec3(.001,.010,.022),vec3(.010,.16,.24),pow(up,1.6));vec3 R=-V;vec2 w=vec2(ang*4.,S*.10)+R.xz*1.2;
        float shaft=pow(texture(uNoise,vec2(ang*.35+R.x*.1,S/300.)+vec2(uT*.006,0.)).r,3.)*up;sea+=vec3(.05,.42,.52)*shaft*1.6;
        sea+=vec3(.10,.55,.62)*mix(causticI(w*1.6,uT,.6),.45,smoothstep(.35,1.3,fw(w.x)+fw(w.y)))*.10*(.25+up); // far off, the net melts into its average
        // shoals drifting past outside
        vec2 f=vec2(S*.35+uT*.8,ang*7.);vec2 id=floor(f);vec2 q=fract(f)-.5-.25*(h22(id)-.5);float fish=smoothstep(.10,.07,length(q*vec2(1.,3.2))+.03*sin(uT*9.+id.x*5.)*step(0.,-q.x))*step(.72,h21(id))*smoothstep(.8,.25,fw(f.x)+fw(f.y));sea*=1.-.75*fish*step(2.,vP.y);
        lightAll(vP,N,V,.08,vec3(.04),0.,1.,0.,D,Sp);col=mix(sea+Sp*.35+envLight(vP,reflect(-V,N),.1)*pow(1.-max(dot(N,V),0.),4.)*.35,vec3(.05,.055,.06)*D*.32+Sp*.3,rib);
        col+=vec3(.25,.95,1.)*(comb(rs,.4812,.4875,p16)+comb(rs,.5125,.5188,p16))*3.*smoothstep(-.2,.6,sin(vP.y*1.2+.4));if(vP.y<.9)col=vec3(.03)*D*.32+vec3(.1,.7,1.)*stripe(vP.y-.82,.035,py)*3.;
      }
      o=vec4(haze(col,d),1.);}`, { side: T.DoubleSide }, '#define LITE\n');
  G.tunnel = new T.Mesh(strip(full, stations(-118, 900)), tun);

  // ---------------- ocean ----------------
  const wx = [-1400, -900, -600, -400, -260, -160, -90, -40, 0, 40, 90, 160, 260, 400, 600, 900, 1400].map(x => [x, 0, 0, 0]);
  const sea = raw(U, PATH + `in vec4 aX;in float aS;out vec3 vP,vWd;void main(){vec3 p=vec3(aX.x,-17.,aS);vP=p;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`,
    NOISE + LINES + SKY + LIGHT + HAZE + /* glsl */`in vec3 vP;
    void main(){if(zone2(vP.z).x<.5)discard;vec3 V=uCamR-vP;float d=length(V);V/=d;vec2 p=vec2(vP.x,vP.z+uS0);vec2 g=vec2(0);float A=1.;vec2 q=p/60.;
      for(int i=0;i<4;i++){vec2 e=vec2(.004,0.);vec2 u=q+uT*vec2(.010,.006)*float(i+1);g+=A*vec2(texture(uNoise,u-e.xy).r-texture(uNoise,u+e.xy).r,texture(uNoise,u-e.yx).r-texture(uNoise,u+e.yx).r);q*=vec2(2.,2.)*1.0;q+=.17;A*=.62;}
      vec3 N=normalize(vec3(g.x*4.5,1.,g.y*4.5)*vec3(1./(1.+d*.0012),1.,1./(1.+d*.0012)));vec3 R=reflect(-V,N);R.y=abs(R.y);float ch=cos(uHeading),sh=sin(uHeading);vec3 W=vec3(R.x*ch+R.z*sh,R.y,R.x*sh-R.z*ch);
      float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);vec3 c=mix(vec3(.001,.006,.011),skyBase(W)*1.1,F);float m=max(dot(W,uMoonW),0.);c+=uMoonC*(pow(m,240.)*2.2+pow(m,30.)*.05)*F*3.;
      // shoreline lights laid down as shaky columns
      vec3 R0=vec3(-V.x,V.y,-V.z);vec2 w0=vec2(R0.x*ch+R0.z*sh,R0.x*sh-R0.z*ch);float az=atan(w0.x,-w0.y)*60.+N.x*7./(1.+d*.004),ai=floor(az),af=fract(az)-.5,gr=.55+.9*(N.z*3.+.5);float cl=step(.45,h11(ai))*exp(-af*af*14.)*exp(-R0.y*9.)*clamp(gr,.1,1.6);c+=mix(vec3(1.,.6,.25),vec3(.3,.8,1.),step(.6,h11(ai+9.)))*cl*.085;
      o=vec4(haze(c,d),1.);}`, { side: T.DoubleSide }, '#define LITE\n');
  G.sea = new T.Mesh(strip(wx, stations(-200, 1600)), sea); G.sea.renderOrder = 4; // after the road, which hides most of it
  for (const k in G) { G[k].frustumCulled = false; scene.add(G[k]); }
  return G;
}
