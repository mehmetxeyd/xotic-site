// Everything the surfaces need is baked here at start-up from procedural noise. No image files.
import * as T from './vendor/three.module.min.js';
import { NOISE } from './glsl.js';

const VS = `void main(){gl_Position=vec4(position.xy,0.,1.);}`;
let quadScene, quadCam, quad;
export function pass(r, mat, target) { // full-screen helper used across the renderer
  if (!quadScene) { quadScene = new T.Scene(); quadCam = new T.Camera(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]), 3)); quad = new T.Mesh(g); quad.frustumCulled = false; quadScene.add(quad); }
  quad.material = mat; r.setRenderTarget(target); r.render(quadScene, quadCam);
}
export const fsMat = (fs, uniforms = {}, extra = {}) => new T.ShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, depthWrite: false, vertexShader: VS, fragmentShader: `precision highp float;precision highp int;layout(location=0) out vec4 o;\n` + fs, uniforms, ...extra });

function bake(r, size, fs, uniforms = {}, opt = {}) {
  const t = new T.WebGLRenderTarget(size, size, { type: opt.float ? T.HalfFloatType : T.UnsignedByteType, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: opt.float ? T.LinearFilter : T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: !opt.float, depthBuffer: false, anisotropy: opt.float ? 1 : 8 });
  const m = fsMat(NOISE + TILE + `const float SZ=${size}.;\n` + fs, uniforms); pass(r, m, t); m.dispose(); r.setRenderTarget(null); return t.texture;
}
// tileable noises: lattice coordinates wrap at period n
const TILE = /* glsl */`
float tv(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);vec2 a=mod(i,n),b=mod(i+1.,n);return mix(mix(h21(a),h21(vec2(b.x,a.y)),f.x),mix(h21(vec2(a.x,b.y)),h21(b),f.x),f.y);}
float tf(vec2 u,float n,int oct){float s=0.,a=.5,t=0.;for(int i=0;i<oct;i++){s+=a*tv(u*n+float(i)*17.,n);t+=a;n*=2.;a*=.5;}return s/t;}
vec3 cell(vec2 u,float n){vec2 p=u*n,i=floor(p),f=p-i;float d1=9.,d2=9.;vec2 id=vec2(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,n),q=g+h22(c+3.7)-f;float d=dot(q,q);if(d<d1){d2=d1;d1=d;id=c;}else if(d<d2)d2=d;}return vec3(sqrt(d1),sqrt(d2),h21(id+.5));}
`;

export function makeTextures(r) {
  const tx = {};
  tx.noise = bake(r, 512, `void main(){vec2 u=gl_FragCoord.xy/SZ;float a=tf(u,6.,6),b=tf(u+.37,14.,5);vec3 c=cell(u,22.);o=vec4(a,b,1.-c.x,h21(gl_FragCoord.xy));}`);
  // asphalt: aggregate stones + tar, cracks, patches -> height
  const H = `float hgt(vec2 u){vec3 a=cell(u,96.),b=cell(u,210.);float s=(1.-smoothstep(.0,.62,a.x))*(.45+.55*a.z);float t=(1.-smoothstep(0.,.6,b.x))*.5*b.z;float w=tf(u,5.,4);
    vec2 q=u+(vec2(tf(u,8.,3),tf(u+.5,8.,3))-.5)*.10;vec3 k=cell(q,3.);float cr=smoothstep(.0,.014,k.y-k.x);cr=mix(1.,cr,step(.45,tf(u+.2,3.,2)));
    return max(s,t)*(.55+.6*tf(u+.7,24.,2))*.8+w*.35-(1.-cr)*.8;}`;
  const ah = bake(r, 1024, H + `void main(){o=vec4(hgt(gl_FragCoord.xy/SZ),0.,0.,1.);}`, {}, { float: true });
  // rg: normal map, b: roughness map, a: ambient occlusion (height versus its neighbourhood)
  tx.asphalt = bake(r, 1024, `uniform sampler2D uH;float g(vec2 u){return texture(uH,u).r;}void main(){vec2 u=gl_FragCoord.xy/SZ,e=vec2(1./SZ,0.);float h=g(u);
    vec2 n=vec2(g(u-e.xy)-g(u+e.xy),g(u-e.yx)-g(u+e.yx))*1.15;float m=0.;for(int i=0;i<16;i++){float a=float(i)*2.4,q=(float(i)+.5)*.55;m+=g(u+vec2(cos(a),sin(a))*q*e.x*2.2);}m/=16.;
    float ao=clamp(1.-(m-h)*1.6,.25,1.);float ro=clamp(.86-.30*smoothstep(.35,.95,h)+.12*(tf(u,30.,3)-.5),.3,1.);o=vec4(n*.5+.5,ro,ao);}`, { uH: { value: ah } });
  // beaded rain on paint: rg normal, b drop mask
  tx.drops = bake(r, 512, `void main(){vec2 u=gl_FragCoord.xy/SZ;vec2 N=vec2(0);float M=0.;for(int L=0;L<3;L++){float n=L==0?18.:L==1?34.:70.;vec2 p=u*n+float(L)*3.1,i=floor(p),f=p-i;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,n);vec2 j=h22(c+float(L)*9.);float R=(.16+.30*h21(c+4.))*step(.35,h21(c+8.));vec2 d=f-g-j*.8-.1;d.y*=.85;float l=length(d);if(l<R){float z=l/R;N=d/R*smoothstep(0.,.75,z);M=1.;}}}
    o=vec4(N*.5+.5,M,1.);}`);
  // concrete: normal, roughness, stains
  const ch = bake(r, 512, `void main(){vec2 u=gl_FragCoord.xy/SZ;vec3 c=cell(u,60.);o=vec4(tf(u,10.,6)*.8-(1.-smoothstep(0.,.25,c.x))*.35*step(.8,c.z),0,0,1);}`, {}, { float: true });
  tx.concrete = bake(r, 512, `uniform sampler2D uH;float g(vec2 u){return texture(uH,u).r;}void main(){vec2 u=gl_FragCoord.xy/SZ,e=vec2(1./SZ,0.);vec2 n=vec2(g(u-e.xy)-g(u+e.xy),g(u-e.yx)-g(u+e.yx))*3.;o=vec4(n*.5+.5,.6+.4*tf(u,7.,4),.55+.45*tf(u*vec2(1.,1.)+.3,12.,4));}`, { uH: { value: ch } });
  // tileable 3D noise for flames, spray and smoke
  const N = 48, d = new Uint8Array(N * N * N * 4), L = [];
  for (const [n, sd] of [[4, 1], [8, 2], [16, 3], [6, 4], [12, 5], [24, 6]]) { const a = new Float32Array(n * n * n); let s = sd * 9301 + 7; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; } L.push([n, a]); }
  const sm = t => t * t * (3 - 2 * t), smp = ([n, a], x, y, z) => { x *= n; y *= n; z *= n; const i = x | 0, j = y | 0, k = z | 0, u = sm(x - i), v = sm(y - j), w = sm(z - k), I = (i + 1) % n, J = (j + 1) % n, K = (k + 1) % n, q = (p, t, s) => a[p + n * (t + n * s)];
    const m = (A, B, t) => A + (B - A) * t; return m(m(m(q(i, j, k), q(I, j, k), u), m(q(i, J, k), q(I, J, k), u), v), m(m(q(i, j, K), q(I, j, K), u), m(q(i, J, K), q(I, J, K), u), v), w); };
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = x / N, b = y / N, c = z / N; d[o++] = 255 * (smp(L[0], a, b, c) * .55 + smp(L[1], a, b, c) * .3 + smp(L[2], a, b, c) * .15); d[o++] = 255 * (smp(L[3], a, b, c) * .5 + smp(L[4], a, b, c) * .32 + smp(L[5], a, b, c) * .18); d[o++] = 255 * smp(L[5], a, b, c); d[o++] = 255; }
  const v = new T.Data3DTexture(d, N, N, N); v.format = T.RGBAFormat; v.wrapS = v.wrapT = v.wrapR = T.RepeatWrapping; v.minFilter = v.magFilter = T.LinearFilter; v.unpackAlignment = 1; v.needsUpdate = true; tx.vol = v;
  tx.signs = signAtlas(); return tx;
}

function signAtlas() { // 4 x 4 atlas: road signs, neon boards, number plates
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  const F = '"Saira Extra Condensed","Arial Narrow",Arial,sans-serif'; g.textBaseline = 'middle';
  const cell = (i, f) => { g.save(); g.translate((i % 4) * 256, (i >> 2) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); f(); g.restore(); };
  const green = (a, b, n) => () => { g.fillStyle = '#04583c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#eef5f0'; g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, 238, 238, 18); g.stroke(); g.fillStyle = '#eef5f0'; g.textAlign = 'left'; g.font = `600 58px ${F}`; g.fillText(a, 26, 66, 204); g.fillText(b, 26, 128, 204); g.font = `600 52px ${F}`; g.fillText(n, 26, 198, 204); };
  [['Ocean', 'Bridge', 'Exit 9'], ['Neon', 'District', '2 km'], ['Redline', 'Avenue', 'Exit 12'], ['Aqua', 'Tunnel', '1 km'], ['North', 'Pass', 'Exit 21'], ['Airport', 'Terminal', '4 km']].forEach((s, i) => cell(i, green(...s)));
  const neon = (a, b, col) => () => { g.fillStyle = '#050308'; g.fillRect(0, 0, 256, 256); g.textAlign = 'center'; g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 7; g.strokeRect(16, 16, 224, 224); g.font = `italic 700 78px ${F}`; g.fillText(a, 128, 96, 210); g.font = `600 50px ${F}`; g.fillText(b, 128, 176, 210); };
  [['HOTEL', 'open late', '#ff3b6b'], ['V12', 'only club', '#ff7a2e'], ['RAMEN', '24 hours', '#ffd24a'], ['ARCADE', 'level 8', '#39d5ff'], ['CINEMA', 'midnight', '#b46bff'], ['FUEL', '98 octane', '#4dffb0']].forEach((s, i) => cell(6 + i, neon(...s)));
  const plate = t => () => { g.fillStyle = '#d9dde2'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#10151f'; g.textAlign = 'center'; g.font = `700 150px ${F}`; g.save(); g.scale(1, 1.25); g.fillText(t, 128, 108, 232); g.restore(); };
  ['SLP 000', 'REV 8K7', 'NO SLP', 'LATE 01'].forEach((t, i) => cell(12 + i, plate(t)));
  const t = new T.CanvasTexture(c); t.anisotropy = 8; t.flipY = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; return t;
}
