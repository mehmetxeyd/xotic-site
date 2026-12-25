// Instanced roadside world. Each 40 m chunk is filled deterministically from its district.
import * as T from './vendor/three.module.min.js';
import { NOISE, LINES, PATH, SKY, LIGHT, HAZE } from './glsl.js';
import { raw } from './ground.js';
import { rng, hillY, WRAP } from './path.js';

// kinds: 0 concrete 1 metal 2 lamp head 3 palm frond 4 canopy 5 road sign 6 facade 7 beacon 8 neon board 9 bark 10 fairy light 11 cable light 12 roof slab 13 bridge cable
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  v(p, n, u, v, k) { this.p.push(...p); this.n.push(...n); this.u.push(u, v, k); return this.p.length / 3 - 1; }
  quad(a, b, c, d, k, uv = [0, 1, 1, 1, 1, 0, 0, 0]) { const e = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], f = [d[0]-a[0], d[1]-a[1], d[2]-a[2]]; const n = [e[1]*f[2]-e[2]*f[1], e[2]*f[0]-e[0]*f[2], e[0]*f[1]-e[1]*f[0]], l = Math.hypot(...n) || 1; const N = n.map(x => x / l); const i = [a, b, c, d].map((q, j) => this.v(q, N, uv[j*2], uv[j*2+1], k)); this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); return this; }
  box(x0, x1, y0, y1, z0, z1, k, top = k) { const P = (x, y, z) => [x, y, z], q = (a, b, c, d, kk, n) => { const i = [a, b, c, d].map((v, j) => this.v(v, n, j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0, kk)); this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
    q(P(x0,y0,z0),P(x1,y0,z0),P(x1,y1,z0),P(x0,y1,z0),k,[0,0,-1]); q(P(x0,y0,z1),P(x1,y0,z1),P(x1,y1,z1),P(x0,y1,z1),k,[0,0,1]); q(P(x0,y0,z0),P(x0,y0,z1),P(x0,y1,z1),P(x0,y1,z0),k,[-1,0,0]); q(P(x1,y0,z0),P(x1,y0,z1),P(x1,y1,z1),P(x1,y1,z0),k,[1,0,0]); q(P(x0,y1,z0),P(x1,y1,z0),P(x1,y1,z1),P(x0,y1,z1),top,[0,1,0]); q(P(x0,y0,z0),P(x1,y0,z0),P(x1,y0,z1),P(x0,y0,z1),top,[0,-1,0]); return this; }
  tube(pts, k, n = 7) { const base = []; pts.forEach(([x, y, z, r], j) => { const a = pts[Math.max(0, j-1)], b = pts[Math.min(pts.length-1, j+1)]; let d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]]; const l = Math.hypot(...d); d = d.map(q => q / l); const u = Math.abs(d[1]) > .9 ? [1,0,0] : [0,1,0]; let s = [d[1]*u[2]-d[2]*u[1], d[2]*u[0]-d[0]*u[2], d[0]*u[1]-d[1]*u[0]]; const m = Math.hypot(...s); s = s.map(q => q / m); const t = [d[1]*s[2]-d[2]*s[1], d[2]*s[0]-d[0]*s[2], d[0]*s[1]-d[1]*s[0]]; base.push(this.p.length / 3);
    for (let i = 0; i <= n; i++) { const A = i / n * Math.PI * 2, c = Math.cos(A), S = Math.sin(A), N = [s[0]*c+t[0]*S, s[1]*c+t[1]*S, s[2]*c+t[2]*S]; this.v([x+N[0]*r, y+N[1]*r, z+N[2]*r], N, i / n, j / (pts.length-1), k); } });
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < n; i++) { const a = base[j] + i, b = base[j+1] + i; this.i.push(a, a+1, b+1, a, b+1, b); } return this; }
  build() { const g = new T.InstancedBufferGeometry(), f = (n, a, s) => g.setAttribute(n, new T.BufferAttribute(new Float32Array(a), s)); f('aP', this.p, 3); f('aN', this.n, 3); f('aU', this.u, 3); g.setIndex(this.i); return g; }
}
function ico(geo, cx, cy, cz, r, k, sq = 1) { const n = 9, m = 6, b = geo.p.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, t = j / m * Math.PI, N = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]; geo.v([cx + N[0]*r, cy + N[1]*r*sq, cz + N[2]*r], N, i / n * 3, j / m * 2, k); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i; geo.i.push(a, a+1, a+n+2, a, a+n+2, a+n+1); } }

function shapes() {
  const S = {}, R = rng(99);
  S.building = [new Geo().box(-.5, .5, 0, 1, -.5, .5, 6, 12), 420];
  { const g = new Geo(); g.tube([[0,0,0,.13],[0,.6,0,.10],[0,8.6,0,.06]], 1, 6).tube([[0,8.6,0,.06],[-.5,9.3,0,.05],[-1.6,9.55,0,.045],[-3.4,9.6,0,.04]], 1, 5).box(-4.1, -3.2, 9.44, 9.56, -.17, .17, 1).quad([-4.05,9.43,-.15],[-3.25,9.43,-.15],[-3.25,9.43,.15],[-4.05,9.43,.15], 2); S.lamp = [g, 130]; }
  { const g = new Geo(), t = []; for (let i = 0; i <= 7; i++) { const f = i / 7; t.push([.55 * f * f, 9 * f, .1 * Math.sin(f * 3), .19 - .07 * f + (i === 0 ? .1 : 0)]); } g.tube(t, 9, 6); const top = [.55, 9, .01];
    for (let q = 0; q < 17; q++) { const a = q * 2.399, up = .75 - 1.1 * (q / 17), L = 2.9 + .5 * R(); let p0 = [...top], dir = [Math.cos(a), up, Math.sin(a)]; const sd = [-Math.sin(a), 0, Math.cos(a)];
      for (let j = 0; j < 6; j++) { const st = L / 6, l = Math.hypot(...dir), d = dir.map(v => v / l), p1 = p0.map((v, i) => v + d[i] * st), w0 = .62 * Math.sin(Math.PI * (.12 + .80 * j / 6)), w1 = .62 * Math.sin(Math.PI * (.12 + .80 * (j + 1) / 6)); for (const s of [-1, 1]) { const o = w => [sd[0] * s * w, -.42 * w, sd[2] * s * w], A = o(w0), B = o(w1); g.quad(p0, p1, p1.map((v, i) => v + B[i]), p0.map((v, i) => v + A[i]), 3, [j / 6, 0, (j+1) / 6, 0, (j+1) / 6, 1, j / 6, 1]); } p0 = p1; dir[1] -= .30 + .05 * j; } }
    S.palm = [g, 150]; }
  { const g = new Geo(); g.tube([[0,0,0,.2],[.05,1.4,0,.15],[0,2.6,.05,.12],[.1,4,0,.07]], 9, 6).tube([[.02,2,0,.09],[.9,3.6,.4,.05]], 9, 5).tube([[.02,2.2,0,.09],[-.8,3.7,-.5,.05]], 9, 5); ico(g, 0, 4.6, 0, 1.75, 4, .85); ico(g, 1.1, 3.9, .5, 1.25, 4, .8); ico(g, -1.0, 4.0, -.6, 1.3, 4, .8); ico(g, .1, 4.1, 1.1, 1.15, 4, .8); ico(g, -.2, 5.4, -.3, 1.1, 4, .8); S.tree = [g, 260]; }
  { const g = new Geo(); g.tube([[0,0,0,.22],[0,3,0,.15],[0,10.5,0,.03]], 9, 5); const n = 8; for (let j = 0; j < 7; j++) { const y = 1.6 + j * 1.35, r = 2.5 * (1 - j / 7.6), b = g.p.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832 + j, N = [Math.cos(a) * .8, .6, Math.sin(a) * .8]; g.v([Math.cos(a) * r, y - .55, Math.sin(a) * r], N, i / n * 5, 1, 4); g.v([Math.cos(a) * r * .1, y + 1.5, Math.sin(a) * r * .1], N, i / n * 5, 0, 4); } for (let i = 0; i < n; i++) { const a = b + i * 2; g.i.push(a, a+2, a+3, a, a+3, a+1); } } S.pine = [g, 520]; }
  { const g = new Geo(); g.box(-.5, .5, 0, 1, -.05, .05, 1, 1).quad([-.48,.97,-.06],[.48,.97,-.06],[.48,.03,-.06],[-.48,.03,-.06], 8, [0,0,1,0,1,1,0,1]).quad([-.48,.97,.06],[.48,.97,.06],[.48,.03,.06],[-.48,.03,.06], 8, [0,0,1,0,1,1,0,1]); S.board = [g, 40]; }
  { const g = new Geo(); g.tube([[12.6,0,0,.2],[12.6,7.6,0,.16]], 1, 6).tube([[-10.9,0,0,.2],[-10.9,7.6,0,.16]], 1, 6).box(-11, 12.7, 7.2, 7.36, -.08, .08, 1).box(-11, 12.7, 6.2, 6.32, -.08, .08, 1); for (let i = 0; i < 12; i++) g.box(-10.5 + i * 2, -10.42 + i * 2, 6.3, 7.25, -.04, .04, 1);
    for (const [x, u] of [[-6.4, 0], [1.6, 1]]) { g.quad([x,8.3,-.16],[x+4.4,8.3,-.16],[x+4.4,5.7,-.16],[x,5.7,-.16], 5, [u,0,u+1,0,u+1,1,u,1]); g.box(x, x+4.4, 5.7, 8.3, -.13, -.05, 1); } S.gantry = [g, 12]; }
  { const g = new Geo(); g.box(-48, 26, 7.3, 8.9, -6.5, 6.5, 0).box(-48, 26, 8.9, 9.9, -6.5, -6.2, 0).box(-48, 26, 8.9, 9.9, 6.2, 6.5, 0); for (const x of [-35.5, 13.8]) for (const z of [-4, 4]) g.box(x-.7, x+.7, 0, 7.3, z-.7, z+.7, 0); for (const x of [-6, 4, -28, -18]) g.quad([x-.5,7.28,-.4],[x+.5,7.28,-.4],[x+.5,7.28,.4],[x-.5,7.28,.4], 2); S.overpass = [g, 10]; }
  { const g = new Geo(); for (const x of [-35.2, 13.4]) { g.tube([[x,-20,0,1.5],[x,0,0,1.35],[x + (x<0?3:-3),58,0,.85],[x + (x<0?3.6:-3.6),72,0,.6]], 0, 8); g.box(x-.2, x+.2, 70, 72.5, -.2, .2, 7); for (let i = 1; i <= 9; i++) for (const s of [-1, 1]) { const T0 = [x + (x<0?3:-3), 56 - i * 1.4 + 12, 0], B = [x + (x<0?1.4:-1.4), .9, s * i * 19]; g.tube([[...T0, .05], [...B, .05]], 13, 3); } } g.box(-32.5, 10.6, 26, 28, -.9, .9, 0).box(-32, 10, 60, 61.5, -.7, .7, 0); S.tower = [g, 8]; }
  { const g = new Geo(); const f = (x0,x1,y0,y1) => g.quad([x0,y1,0],[x1,y1,0],[x1,y0,0],[x0,y0,0], 0, [x0/6,y1/6,x1/6,y1/6,x1/6,y0/6,x0/6,y0/6]); f(-70,-12.05,0,15); f(12.05,60,0,15); f(-12.05,12.05,6.9,15); for (let i = 0; i < 12; i++) { const a0 = i/12*Math.PI/2, a1 = (i+1)/12*Math.PI/2, P = a => [12.1*Math.cos(a)**.55, 3.6+3.3*Math.sin(a)**.8]; const A = P(a0), B = P(Math.min(a1, 1.5707)); for (const s of [1,-1]) g.quad([s*A[0],A[1],0],[s*12.2,A[1],0],[s*12.2,B[1]+.01,0],[s*B[0],B[1]+.01,0], 0, [0,A[1]/6,.1,A[1]/6,.1,B[1]/6,0,B[1]/6]); } g.box(-12.4, 12.4, 7.1, 7.5, -.3, 0, 1); g.quad([-9,8.9,-.05],[9,8.9,-.05],[9,8.6,-.05],[-9,8.6,-.05], 11); S.portal = [g, 6]; }
  { const g = new Geo(), H = .035; for (let i = 0; i < 90; i++) { const f = i / 90; let p; if (f < .3) { const a = f * 90, y = f / .3 * 2.6; p = [Math.cos(a) * .22, y, Math.sin(a) * .22]; } else { const a = i * 2.4, t = Math.acos(1 - 1.7 * R()); p = [Math.sin(t) * Math.cos(a) * 1.95, 4.3 + Math.cos(t) * 1.7, Math.sin(t) * Math.sin(a) * 1.95]; } const b = g.p.length / 3; for (const [u, v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) g.v(p, [u * H, v * H, 0], u, v, 10); g.i.push(b, b+1, b+2, b, b+2, b+3); } S.fairy = [g, 90]; }
  return S;
}

const VS = PATH + /* glsl */`in vec3 aP,aN,aU;in vec4 iA,iB,iC;uniform float uBase;uniform vec3 uCX,uCY;uniform vec2 uRes;out vec3 vP,vN,vU,vL;out vec4 vI;flat out int vK;
void main(){vec3 l=aP*iB.xyz;float c=cos(iA.w),s=sin(iA.w);int k=int(aU.z+.5);vK=k;vec3 n=aN/iB.xyz;
  vec3 p=vec3(c*l.x+s*l.z,l.y,c*l.z-s*l.x)+vec3(iA.xy,iA.z+uBase);vN=normalize(vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x));vL=l;vU=aU;vI=vec4(iC.xyz,iB.w);vP=p;p.y*=uMir;vec3 w=roadToWorld(p);
  if(k==10){vec4 q=uVP*vec4(w,1.);float z=max(1.,q.w*1.7/uRes.y/.035);w+=(uCX/length(uCX)*aN.x+uCY/length(uCY)*aN.y)*z;vL.x=z;}
  if(k==13){float m=(uVP*vec4(w,1.)).w*2.*length(uCY)/uRes.y,z=max(1.,m*.55/.05);p.xyz+=vec3(c*aN.x+s*aN.z,aN.y,c*aN.z-s*aN.x)*.05*(z-1.)*vec3(1.,uMir,1.);w=roadToWorld(p);vL.x=z;} // never thinner than a pixel, but dimmer for it
  gl_Position=uVP*vec4(w,1.);}`;
const FS = NOISE + LINES + SKY + LIGHT + HAZE + /* glsl */`in vec3 vP,vN,vU,vL;in vec4 vI;flat in int vK;uniform sampler2D uConc,uSigns;
void main(){int k=vK;vec3 V=uCamR-vP;float d=length(V);V/=d;vec3 N=normalize(vN);if(dot(N,V)<0.)N=-N;vec3 alb=vec3(.05),em=vec3(0),D,S;float ro=.8,sp=.1;float S0=vP.z+uS0;
#ifdef ALPHA
  if(k==3){float e=fract(vU.x*17.+vU.y*1.6);if(vU.y>.10&&e>.62-.25*vU.y)discard;alb=mix(vec3(.045,.065,.022),vec3(.10,.085,.04),h11(vI.a)*.5);gSSS=.9;ro=.5;}
  else if(k==4){vec2 q=vU.xy*3.+vI.a*7.;float n=texture(uNoise,q*.21).g*.6+texture(uNoise,q*.63).b*.5;if(n<.50)discard;N=normalize(N+(vec3(texture(uNoise,q*.5).r,texture(uNoise,q*.5+.3).r,texture(uNoise,q*.5+.6).r)-.5)*1.6);alb=mix(vec3(.022,.036,.014),vec3(.050,.055,.018),n)*vI.rgb;gSSS=.8;}
#endif
  if(k==10){float r=length(vU.xy);float tw=.75+.25*sin(uT*3.+vP.x*9.+vP.y*13.);o=vec4(vec3(1.,.72,.38)*exp(-r*r*3.)*6.*tw/vL.x,0.);return;}
  if(k==0){vec2 q=abs(vN.x)>.7?vec2(vP.z+uS0,vP.y):abs(vN.y)>.7?vec2(vP.x,vP.z+uS0):vP.xy;vec4 c=texture(uConc,q/6.);alb=vec3(.16,.155,.15)*(.4+.8*c.a);N=normalize(N+vec3(c.x-.5,c.y-.5,0.)*.4);}
  else if(k==1){alb=vec3(.035,.037,.04);ro=.45;sp=.3;}
  else if(k==2){vec4 z=zone0(vP.z);em=z.rgb*34.;}
  else if(k==5){vec2 q=vec2(mod(floor(vU.x)*2.+floor(vI.x),6.),0.);float id=mod(vI.x+step(1.0001,vU.x),6.);vec2 u=vec2(fract(vU.x*.99999),clamp(vU.y,0.,1.));alb=texture(uSigns,(vec2(mod(id,4.),floor(id/4.))+clamp(u,.01,.99))*.25).rgb;em=alb*(.10+uHeadC.r*.10*exp(-d*.012));ro=.5;}
  else if(k==6){ // facade: every window is a real room, ray-traced in the shader (interior mapping), and a hash decides who is still awake
    bool xf=abs(vN.x)>.5;vec2 q=vec2(xf?vL.z:vL.x,vL.y);float sd=vI.a,nn=vI.z,gl=step(.60,h11(sd*71.));bool shop=vL.y<4.4&&vI.y>.5;
    vec2 cs=shop?vec2(5.5,4.4):vec2(mix(2.3+1.1*h11(sd*3.1),1.7,gl),mix(3.2,3.7,gl)),g=q/cs,id=floor(g)+floor(sd*911.),f=fract(g),pg=vec2(fw(g.x),fw(g.y)),aa=min(pg*.6,.35)+.004;float far=smoothstep(.55,1.5,max(pg.x,pg.y)),fine=1.-smoothstep(.03,.12,pg.x);
    vec2 m0=shop?vec2(.03,.13):mix(vec2(.20,.26),vec2(.025,.17),gl),m1=shop?vec2(.97,.74):mix(vec2(.80,.80),vec2(.975,.97),gl);vec2 e=smoothstep(m0-aa,m0+aa,f)*smoothstep(m1+aa,m1-aa,f);float w=e.x*e.y;
    vec2 u=clamp((f-m0)/(m1-m0),0.,1.);float fy=h11(id.y*1.7+sd*50.),mull=shop?abs(fract(u.x*3.)-.5):abs(u.x-.5);float near=smoothstep(170.,60.,d);
    {float pm=pg.x/(m1.x-m0.x);w*=1.-.85*(shop?comb(u.x*3.,-.0,.02,pm*3.)+comb(u.x*3.,.98,1.,pm*3.):stripe(u.x-.5,.017,pm)*(1.-gl));}
    float on=step(shop?.25:.74-.24*step(.82,fy)-.14*vI.x,h21(id)),t=h21(id+31.),st=h21(id+5.);
    vec3 c=t<.56?vec3(1.,.60,.25):t<.78?vec3(.70,.86,1.):t<.92?vec3(.30,.90,.90):vec3(1.,.34,.46);c=mix(c,t<.45?vec3(1.,.14,.52):t<.75?vec3(.24,.42,1.):vec3(.10,.85,1.),nn*.62);
    vec3 r=vec3(xf?-V.z:-V.x,-V.y,max(abs(xf?V.x:V.z),.04))+vec3(1e-4,1e-4,0.),B=vec3(cs,shop?6.:3.+2.2*h21(id+9.)),P0=vec3(f*cs,0.),t3=(step(vec3(0),r)*B-P0)/r;float th=min(t3.x,min(t3.y,t3.z));vec3 h=P0+r*th;
    float wc=th==t3.z?.55:th==t3.x?.36:r.y>0.?.80:.13;vec3 lp=h-vec3(B.x*.5,B.y*.92,B.z*.45);float il=1.5/(.55+dot(lp,lp)*.42);
    if(th==t3.z){float bh=.5+1.5*h21(vec2(floor(h.x*1.7),id.x+id.y*3.));wc*=mix(1.,.22,step(h.y,bh)*step(.35,h21(vec2(floor(h.x*1.7)+9.,id.y))));}
    vec3 room=c*wc*il+c*2.2*step(length(vec2(lp.x,lp.z*.6)),.32)*step(0.,r.y)*step(.0,th-t3.y+.001);
    float pl=.72+.28*sin(q.x*31.+sin(q.x*7.)*2.)*near*fine;vec3 curt=c*(.16+.20*exp(-pow((u.x-.5)*2.4,2.)))*pl;float bl=.25+.6*h21(id+13.);
    vec3 pane=st<.42?curt:st<.70?mix(room,c*(.20+.10*mix(.65,step(.35,fract(q.y*13.)),near*fine)),step(bl,u.y)):room;if(shop)pane=room*.9;if(st>.95)pane=vec3(.22,.38,.85)*(.35+.3*sin(uT*7.+t*40.)*sin(uT*3.1));
    vec4 cc=texture(uConc,q/7.);float led=comb(g.y,0.,.026,pg.y)*.5,pier=step(.82,h11(sd*9.))*comb(g.x/4.+.5,.455,.545,pg.x/4.);
    alb=mix(mix(vec3(.040,.039,.040),vec3(.10,.074,.056),h11(sd*7.)),vec3(.018,.020,.024),gl)*(.45+.8*cc.a)*(1.+led)*(1.-.45*pier);N=normalize(N+vec3((cc.x-.5)*.35,(cc.y-.5)*.35,0.)*(1.-gl)*(1.-w));
    // window reveal: the lintel shades the top of the glass
    alb*=1.-.8*w;ro=mix(.85,.14,w);sp=.10+.35*w;float nv=abs(dot(N,V));em=pane*on*w*(.24+1.15*pow(h21(id+3.),2.6))*(.55+.7*vI.x)*mix(1.,.55,smoothstep(.75,1.,u.y)*(1.-gl));em=mix(em,mix(c,vec3(.85,.72,.62),.5)*(shop?.075:mix(.012,.026,gl))*(.7+.6*vI.x),far); // windows smaller than a pixel: their average, not a lottery
    em+=(uSkyHor*.35+uSkyMid*.9)*w*(.04+.7*pow(1.-nv,4.));
    if(shop){float band=comb(g.y,.78,.96,pg.y),tiny=smoothstep(.35,.95,pg.x*cs.x*2.3);float hs=h21(id+17.);vec3 sc=hs<.3?vec3(1.,.08,.20):hs<.55?vec3(.06,.72,1.):hs<.75?vec3(1.,.48,.10):hs<.9?vec3(.62,.22,1.):vec3(.9,.95,1.);vec2 lt=vec2(f.x*cs.x*2.3,(f.y-.77)/.2);float ink=step(.16,fract(lt.x))*step(.24,h21(vec2(floor(lt.x),id.x)))*step(.22,lt.y)*step(lt.y,.78)*step(.16,f.x)*step(f.x,.50+.36*hs);
      vec2 cg=vec2(fract(lt.x),(lt.y-.22)/.56);float ch=max(step(abs(cg.x-.58),.42)*step(.24,abs(cg.y-.5)*step(.5,h21(vec2(floor(lt.x)+3.,id.x)))+.12*step(abs(cg.x-.58),.12)),step(abs(cg.x-.28),.11));em=mix(em,sc*.09,band);em+=sc*mix(ink*ch,.10,tiny)*band*2.6*mix(step(.3,h21(id+23.)),.7,far);alb=mix(alb,vec3(.02),band);}
    if(nn>.3){float P=7.+6.*h11(sd);vec3 nc=h11(sd*17.)<.4?vec3(1.,.10,.45):h11(sd*17.)<.7?vec3(.15,.75,1.):vec3(.55,.25,1.);em+=nc*comb(q.x/P,.485,.515,fw(q.x)/P)*3.4*step(.45,h11(sd*23.))*nn;em+=nc*exp(-vL.y/7.)*.055*nn*(1.-w*.6);}
    else if(vI.y>.5||h11(sd*29.)<.5){float hw=h11(sd*19.);vec3 wc=hw<.34?vec3(1.,.42,.12):hw<.58?vec3(.95,.10,.42):hw<.80?vec3(.06,.62,.85):vec3(.36,.20,1.);em+=wc*(.4+alb*9.)*exp(-vL.y/5.5)*.050*(1.-w*.6);} // floodlights at the foot of the wall
    // a lit crown on some of the towers
    if(vI.y<.5&&h11(sd*37.)>.45){float hc=h11(sd*41.);vec3 cc2=hc<.34?vec3(1.,.55,.18):hc<.56?vec3(.10,.66,1.):hc<.78?vec3(1.,.12,.34):vec3(.50,.22,1.);em+=cc2*smoothstep(.90,1.,vU.y)*.42+cc2*stripe(vU.y-.9955,.0045,fw(vU.y))*2.6;}
    alb*=smoothstep(-1.,5.,vL.y)*.7+.3;}
  else if(k==7){em=vec3(8.,.25,.12)*smoothstep(.55,.95,sin(uT*2.2+vI.a*9.));}
  else if(k==8){float id=6.+floor(vI.x*5.99);vec3 c=texture(uSigns,(vec2(mod(id,4.),floor(id/4.))+clamp(vU.xy,.01,.99))*.25).rgb;em=c*c*4.6;alb=vec3(.02);}
  else if(k==9){alb=vec3(.045,.035,.028)*(.6+.6*texture(uNoise,vU.xy*vec2(1.,6.)).g);}
  else if(k==11){alb=vec3(.12);em=vec3(.30,.75,1.)*.55;}
  else if(k==13){float z=1./vL.x;alb=vec3(.12)*z;em=mix(vec3(.16,.72,1.),vec3(.50,.32,1.),smoothstep(12.,58.,vP.y))*.95*z+(uSkyMid+uSkyHor*.25)*(1.-z);}
  else if(k==12){alb=vec3(.02);}
  if(k==9||k==3||k==4){float pz=smoothstep(.4,.9,zone2(vP.z).w);if(pz>.01){float h=h11(floor(vI.a*97.)+3.);vec3 uc=h<.40?vec3(1.,.10,.42):h<.75?vec3(.04,.66,.95):vec3(1.,.36,.12);float un=max(-vN.y,0.),cr=exp(-length(vL.xz)*.55);em+=uc*pz*(k==9?vec3(.034)*(8.*exp(-vL.y*.50)+.9)*(.55+9.*alb.g):(k==3?vec3(.055)*(.30+2.6*cr*cr)+alb*1.1*un:alb*(.5+2.2*un)*smoothstep(7.,2.,vL.y)*1.5));}}
  if(k==0&&vP.y>1.){vec4 b=zone2(vP.z);if(b.x>.5)em+=mix(vec3(.05,.50,1.),vec3(.45,.16,1.),smoothstep(4.,60.,vP.y))*b.x*alb*(3.4*exp(-max(vP.y,0.)/26.)+.35);} // the bridge towers, floodlit
  lightAll(vP,N,V,ro,vec3(.04),gSSS>0.?.4:0.,1.,0.,D,S);vec3 col=alb*D*.32+S*sp+em;
  o=vec4(haze(col,d),1.);}`;

export class Props {
  constructor(U, scene, path) {
    this.path = path; this.pools = {}; this.chunks = new Map(); this.base = { value: 0 }; this.key = null;
    const mk = (def, extra) => raw({ ...U, uBase: this.base }, VS, FS, { side: T.DoubleSide, ...extra }, '#define LITE\n' + def);
    const solid = mk('', {}), alpha = mk('#define ALPHA\n', {}), glow = mk('', { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, depthWrite: false, transparent: true });
    const S = shapes(); for (const n in S) { const [geo, max] = S[n], g = geo.build(), a = {}; for (const k of ['iA', 'iB', 'iC']) { a[k] = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); a[k].usage = T.DynamicDrawUsage; g.setAttribute(k, a[k]); }
      const m = new T.Mesh(g, n === 'fairy' ? glow : ['palm', 'tree', 'pine'].includes(n) ? alpha : solid); m.frustumCulled = false; if (n === 'fairy') m.renderOrder = 12; scene.add(m); this.pools[n] = { g, m, a, max }; }
  }
  fill(c) { // -> list of [pool, x, y, S, rot, sx, sy, sz, seed, r, g, b, w]
    const out = [], S0 = c * 40, z = this.path.zoneAt(S0 + 1), R = rng(c * 131 + this.path.seed * 7 + 5), id = c + 100000, add = (p, x, y, S, rot, sx, sy, sz, r = 0, g = 0, b = 0) => out.push([p, x, y, S, rot, sx, sy, sz, R(), r, g, b, 0]);
    if (S0 < z.s0 + 1 && z.tunnel) add('portal', 0, 0, z.s0 + .2, 0, 1, 1, 1); if (z.tunnel) { if (S0 + 40 >= z.s1) add('portal', 0, 0, z.s1 - .2, 0, 1, 1, 1); return out; }
    if (z.li > 0) for (const o of [0, 20]) { const S = S0 + o, k = Math.round(S / 20); if (((k % 2) + 2) % 2 === 0) add('lamp', 11.95, 0, S, 0, 1, 1, 1); else { add('lamp', -11.95, 0, S, Math.PI, 1, 1, 1); add('lamp', -11.95, 0, S, 0, 1, 1, 1); } }
    const B = (x, S, w, h, d, lit, shop, neon) => add('building', x, 0, S, 0, w, h, d, lit, shop, neon);
    if (z.type === 'city') { for (const sd of [1, -1]) for (let r = 0; r < 3; r++) { if (R() < .22 - .05 * r) continue; const w = 14 + R() * 14, h = r === 0 ? 7 + R() * 14 : 14 + R() ** 2 * 90, x = sd > 0 ? 24 + r * 27 + w / 2 : -46 - r * 28 - w / 2, S = S0 + R() * 14, d = 20 + R() * 16, lt = R(); B(x, S, w, h, d, lt, r === 0 ? 1 : 0, 0); if (h > 26 && R() < .7) { const f = .5 + R() * .3; B(x, S, w * f, h * (1.12 + R() * .25), d * f, lt, 0, 0); } }
      if (R() < .28) add('tree', 15 + R() * 5, 0, S0 + R() * 30, R() * 6, 1, .9 + R() * .5, 1, 1, 1, 1); if (id % 9 === 4) add('overpass', 0, 0, S0 + 20, 0, 1, 1, 1); if (id % 13 === 7) add('gantry', 0, 0, S0 + 11, 0, 1, 1, 1, Math.floor(R() * 6)); if (R() < .16) add('board', 19 + R() * 6, 7 + R() * 5, S0 + 20, -.35, 7, 5, 1, R()); if (id % 6 === 0) add('palm', 14.5, 0, S0 + 6, R() * 6, 1, .9 + R() * .4, 1); }
    if (z.type === 'palms') { for (const S of [S0 + 5, S0 + 25]) { add('palm', 15.2, 0, S, R() * 6, 1, .85 + R() * .4, 1); add('palm', -36.5, 0, S + 8, R() * 6, 1, .85 + R() * .4, 1); }
      if (id % 2) { for (const x of [18.6, -39.5]) { const s = .9 + R() * .4, S = S0 + 15 + R() * 4, y = R() * 6; add('tree', x, 0, S, y, s, s, s, 1, 1, 1); if (id % 4 < 3) add('fairy', x, 0, S, y, s, s, s); } }
      for (const sd of [1, -1]) if (R() < .72) { const w = 12 + R() * 14; B(sd > 0 ? 32 + w / 2 : -54 - w / 2, S0 + 20, w, 5 + R() * 11, 24 + R() * 10, .6, 1, 0); } if (R() < .22) add('board', 24, 5 + R() * 3, S0 + 20, -.3, 5.5, 4, 1, R()); if (id % 15 === 7) add('gantry', 0, 0, S0 + 11, 0, 1, 1, 1, Math.floor(R() * 6)); }
    if (z.type === 'neon') { for (const sd of [1, -1]) for (let r = 0; r < 2; r++) { const w = 18 + R() * 12, h = r ? 40 + R() * 90 : 16 + R() * 46; B(sd > 0 ? 22 + r * 34 + w / 2 : -44 - r * 34 - w / 2, S0 + 18, w, h, 26 + R() * 10, .8, r ? 0 : 1, .5 + R() * .5); if (!r && R() < .85) add('board', sd > 0 ? 20.4 : -42.4, 5 + R() * 9, S0 + 8 + R() * 20, sd > 0 ? -.2 : .2, 3.2 + R() * 3, 3.4 + R() * 5, 1, R()); } if (id % 7 === 3) add('overpass', 0, 0, S0 + 20, 0, 1, 1, 1); if (id % 11 === 6) add('gantry', 0, 0, S0 + 11, 0, 1, 1, 1, Math.floor(R() * 6)); }
    if (z.type === 'bridge') { const rel = S0 - z.s0; if (rel > 100 && rel % 360 === 200 && S0 + 160 < z.s1) add('tower', 0, 0, S0, 0, 1, 1, 1); }
    if (z.type === 'pass') { for (let i = 0; i < 15; i++) { const sd = R() < .55 ? 1 : -1, x = sd > 0 ? 16.5 + R() ** 1.6 * 95 : -38 - R() ** 1.6 * 95, S = S0 + R() * 40, s = .75 + R() * 1.0; add('pine', x, hillY(x, S, 1) - .3, S, R() * 6, s, s * (.9 + R() * .4), s, .8 + R() * .4, 1, .8 + R() * .3); } if (id % 14 === 7) add('gantry', 0, 0, S0 + 11, 0, 1, 1, 1, 4); }
    return out;
  }
  update(S) {
    const c0 = Math.floor(S / 40) - 3, key = c0; if (key !== this.key) { this.key = key; const c1 = c0 + 33; for (const k of this.chunks.keys()) if (k < c0 || k > c1) this.chunks.delete(k); for (let c = c0; c <= c1; c++) if (!this.chunks.has(c)) this.chunks.set(c, this.fill(c));
      this.B = c0 * 40; const n = {}; for (const p in this.pools) n[p] = 0;
      for (let c = c0; c <= c1; c++) for (const q of this.chunks.get(c)) { const p = this.pools[q[0]], i = n[q[0]]; if (i >= p.max) continue; n[q[0]]++; p.a.iA.array.set([q[1], q[2], q[3] - this.B, q[4]], i * 4); p.a.iB.array.set([q[5], q[6], q[7], q[8]], i * 4); p.a.iC.array.set([q[9], q[10], q[11], q[12]], i * 4); }
      for (const k in this.pools) { const p = this.pools[k]; p.g.instanceCount = n[k]; p.m.visible = n[k] > 0; for (const a in p.a) p.a[a].needsUpdate = true; } }
    this.base.value = this.B - S;
  }
}
