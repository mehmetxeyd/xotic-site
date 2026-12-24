// Sky dome, clouds, stars and the light of the whole scene, driven by one number:
// day = 0 (sun just over the ridge, red cloud deck) → 0.3 (sun gone) → 1 (deep Arctic twilight).
import { THREE, U, G, GLSL, clamp, lerp, smooth, V3 } from './core.js';
import { T } from './terrain.js';

const K = [ // linear HDR keyframes
  { s: 0, el: 2.4, sun: [10.5, 1.15, .62], sky: [.128, .080, .100], gnd: [.085, .040, .045], fill: [.13, .030, .026], zen: [.075, .035, .07], mid: [.34, .045, .05], hor: [.30, .07, .09], band: [2.7, .62, .045], glow: [3.0, .36, .03], lit: [1.15, .045, .02], sh: [.105, .055, .072], fogS: [.34, .045, .022], fogA: [.085, .038, .055], den: .00030, star: 0, moon: 0, exp: 1.0, disk: 60 },
  { s: .18, el: .75, sun: [8.2, .72, .40], sky: [.098, .064, .092], gnd: [.062, .032, .040], fill: [.11, .024, .024], zen: [.055, .028, .065], mid: [.27, .032, .042], hor: [.24, .05, .08], band: [2.5, .46, .03], glow: [2.6, .26, .02], lit: [1.05, .034, .018], sh: [.082, .043, .063], fogS: [.28, .036, .018], fogA: [.066, .030, .049], den: .00032, star: 0, moon: 0, exp: 1.05, disk: 45 },
  { s: .32, el: -.7, sun: [0, 0, 0], sky: [.064, .046, .078], gnd: [.036, .022, .032], fill: [.075, .017, .021], zen: [.028, .020, .055], mid: [.12, .022, .042], hor: [.13, .035, .065], band: [1.35, .28, .03], glow: [.9, .13, .02], lit: [.42, .022, .022], sh: [.045, .028, .048], fogS: [.12, .022, .018], fogA: [.034, .020, .038], den: .00036, star: .02, moon: .0, exp: 1.12, disk: 0 },
  { s: .6, el: -4, sun: [0, 0, 0], sky: [.026, .027, .050], gnd: [.012, .011, .020], fill: [.020, .0085, .013], zen: [.0065, .0085, .024], mid: [.017, .013, .030], hor: [.035, .020, .040], band: [.27, .070, .022], glow: [.10, .02, .006], lit: [.050, .011, .014], sh: [.011, .010, .019], fogS: [.030, .011, .014], fogA: [.011, .010, .021], den: .00042, star: .5, moon: .5, exp: 1.2, disk: 0 },
  { s: 1, el: -8, sun: [0, 0, 0], sky: [.0092, .0122, .0225], gnd: [.0046, .0055, .0094], fill: [.0042, .0030, .0048], zen: [.0016, .0027, .0080], mid: [.0034, .0045, .0105], hor: [.0085, .0085, .0170], band: [.040, .016, .011], glow: [.010, .003, .002], lit: [.0075, .0040, .0060], sh: [.0030, .0035, .0068], fogS: [.0125, .0085, .0130], fogA: [.0058, .0078, .0160], den: .00046, star: 1, moon: 1, exp: 1.28, disk: 0 },
];
export const S = {}; for (const k in K[0]) S[k] = Array.isArray(K[0][k]) ? [...K[0][k]] : K[0][k];
function evalKeys(d) { let i = 0; while (i < K.length - 2 && K[i + 1].s <= d) i++; const a = K[i], b = K[i + 1], t = smooth(a.s, b.s, d); for (const k in a) { if (Array.isArray(a[k])) for (let j = 0; j < 3; j++) S[k][j] = lerp(a[k][j], b[k][j], t); else S[k] = lerp(a[k], b[k], t); } }

const skyU = {}; for (const k of ['zen', 'mid', 'hor', 'band', 'glow', 'lit', 'sh']) skyU[k] = { value: V3() };
Object.assign(skyU, { star: { value: 0 }, disk: { value: 0 }, cover: { value: .5 } });
const domeMat = new THREE.ShaderMaterial({
  uniforms: { ...U, ...skyU }, side: THREE.BackSide, depthWrite: false,
  vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }`,
  fragmentShader: `${GLSL} uniform vec3 zen,mid,hor,band,glow,lit,sh; uniform float star,disk,cover; varying vec3 vD;
  float dens(vec2 p){ vec2 d=uWind.xy*uTime*.0006; float a=texture2D(uNoise,p*.045+d).x, b=texture2D(uNoise,p*.16+d*1.7+.3).x, c=texture2D(uNoise,p*.42+d*2.).y; return a*.50+b*.33+c*.17; }
  void main(){
    vec3 d=normalize(vD); float y=max(d.y,0.); vec2 sa=normalize(uSunDir.xz), hz=normalize(d.xz+1e-5);
    float az=dot(hz,sa), a2=.5+.5*az, ang=acos(clamp(dot(d,normalize(uSunDir)),-1.,1.));
    vec3 c=mix(hor,mid,smoothstep(0.,.17,y)); c=mix(c,zen,smoothstep(.10,.75,y));
    float bw=.055+.045*a2*a2; c+=band*exp(-pow(y/bw,1.6))*(.10+.90*a2*a2*a2*a2);
    c+=glow*(exp(-ang*11.)*.95+exp(-ang*3.6)*.20);
    // stars sit behind the clouds
    if(star>.001){ vec3 q=d*170., ce=floor(q), f=fract(q)-.5; vec4 h=texture2D(uNoise,(ce.xy+ce.z*vec2(37.,17.)+.5)/256.); float on=step(.986,h.z)*step(.45,fract(h.z*91.7+h.x*13.)); float tw=.75+.25*sin(uTime*3.+h.x*90.);
      c+=vec3(.9,.95,1.1)*on*smoothstep(.34,.0,length(f))*star*tw*.13*smoothstep(.04,.30,y)*(1.-.8*a2*smoothstep(.4,.0,y)); }
    // cloud deck lit from beneath by a sun on the horizon
    vec2 p=d.xz/(y+.075); vec2 ps=vec2(dot(p,sa),dot(p,vec2(-sa.y,sa.x))); ps*=vec2(1.55,.8);
    float n=dens(ps*2.1), n2=dens(ps*2.1+vec2(.32,.05)), rip=texture2D(uNoise,ps*1.35+uTime*.0004).y, r2=texture2D(uNoise,ps*3.4).x;
    float cov=smoothstep(cover-.13,cover+.10,n+.10*(rip-.5));
    float edge=clamp((n-n2)*5.5+.50+(rip-.5)*1.05+(r2-.5)*.55,0.,1.); edge=smoothstep(.30,.86,edge);
    float near=exp(-ang*2.3);
    vec3 lc=lit*(.30+.95*a2*a2)+glow*near*near*.40+band*near*.14*smoothstep(.20,.07,y);
    vec3 cc=mix(sh*(.75+.5*a2)+lit*.03*a2,lc,edge*(.25+.75*smoothstep(-.6,.7,az)));
    float al=cov*smoothstep(.028,.085,y+.012*(rip-.5)); c=mix(c,cc,al*.97);
    // sun, flattened a little by refraction
    vec3 sd=normalize(uSunDir); vec2 dd=vec2(length(d.xz-sd.xz*(length(d.xz)/length(sd.xz))),d.y-sd.y); float r=length(dd*vec2(1.,1.12));
    c+=vec3(1.,.78,.36)*disk*smoothstep(.0084,.0068,r)*(1.-al*.3);
    if(d.y<0.){ float s=max(az,0.); c=mix(c,mix(uFogAway,uFogSun,s*s*s),smoothstep(0.,-.02,d.y)); }
    vec3 q=cameraPosition-uFlareP; float b=dot(d,q), k=1./sqrt(max(dot(q,q)-b*b,.6)); c+=uFlareC*(k*(atan((2500.+b)*k)-atan(b*k)));
    gl_FragColor=vec4(c,1.);
  }`
});
export let sun, fill, hemi, flareLight;
let dome, envs = [], pmrem, moonDir = V3();

export function build(scene, q) {
  if (!dome) {
    dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), domeMat); dome.frustumCulled = false; dome.renderOrder = 90; // last of the solid things, so the clouds are only worked out where sky shows
    scene.add(dome);
    sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.normalBias = .09; sun.shadow.bias = -.0006;
    fill = new THREE.DirectionalLight(0xffffff, 1); hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    flareLight = new THREE.SpotLight(0xffffff, 0, 0, 1.06, 1, 2); flareLight.castShadow = true; flareLight.shadow.bias = -.0012; flareLight.shadow.normalBias = .12; flareLight.shadow.camera.near = 4; flareLight.shadow.camera.far = 620;
    scene.add(sun, sun.target, fill, fill.target, hemi, flareLight, flareLight.target);
  }
  sun.shadow.mapSize.set(q.sunShadow, q.sunShadow); flareLight.shadow.mapSize.set(q.flareShadow, q.flareShadow);
  for (const [l, u] of [[sun, U.uShSun], [flareLight, U.uShFlare]]) { // a depth texture that answers "lit or not" directly
    l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose(); const n = l.shadow.mapSize.x, d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    l.shadow.map = new THREE.WebGLRenderTarget(n, n, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); l.shadow.camera.updateProjectionMatrix(); l.fresh = true; u.value = d;
    const r = G.renderer, was = r.getRenderTarget(); r.setRenderTarget(l.shadow.map); r.clear(); r.setRenderTarget(was); // it must exist before anything samples it, even while its light is off
  }
  const c = sun.shadow.camera, R = q.sunRange; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 700; c.updateProjectionMatrix();
}

export function setDay(d) {
  S.day = d; evalKeys(d);
  const el = S.el * Math.PI / 180, sx = -T.axis.x, sz = -T.axis.z;
  U.uSunDir.value.set(sx * Math.cos(el), Math.sin(el), sz * Math.cos(el));
  for (const k of ['zen', 'mid', 'hor', 'band', 'glow', 'lit', 'sh']) skyU[k].value.fromArray(S[k]);
  skyU.star.value = S.star; skyU.disk.value = S.disk; skyU.cover.value = lerp(.43, .53, S.day);
  U.uFogSun.value.fromArray(S.fogS); U.uFogAway.value.fromArray(S.fogA); U.uFogDen.value = S.den;
  const br = G.settings.nightBright ?? 1, nb = lerp(1, br, smooth(.3, .8, d));
  hemi.color.setRGB(...S.sky); hemi.groundColor.setRGB(...S.gnd); hemi.intensity = Math.PI * nb;
  fill.color.setRGB(...S.fill); fill.intensity = Math.PI * .55 * nb; fill.position.set(sx * 200, 60, sz * 200);
  S.moonlit = d > .42;
  if (S.moonlit) { // faint sky-glow with soft shadows once the sun has gone
    U.uSunSin.value = 9; sun.color.setRGB(.030, .040, .066); sun.intensity = Math.PI * S.moon * .9 * nb; moonDir.set(-sx * .55 + sz * .35, .82, -sz * .55 - sx * .35).normalize();
  } else { U.uSunSin.value = Math.sin(el) + .004; const m = Math.max(...S.sun, 1e-4); sun.color.setRGB(...S.sun.map(v => v / m)); sun.intensity = m * smooth(-.6, .6, S.el); moonDir.set(sx, Math.max(.022, Math.sin(el)), sz).normalize(); }
}
export function follow(p, fwd) { // keep the sun's shadow box ahead of the camera, snapped to texels
  const R = sun.shadow.camera.right, tx = 2 * R / sun.shadow.mapSize.x, x = p.x + (fwd?.x || 0) * R * .45, z = p.z + (fwd?.z || 0) * R * .45;
  sun.target.position.set(Math.round(x / tx / 8) * tx * 8, Math.round(p.y / 2) * 2, Math.round(z / tx / 8) * tx * 8); sun.position.copy(sun.target.position).addScaledVector(moonDir, 330); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
}
// Image-based light for metal and glass, captured from the sky at three moments.
export function bakeEnv(renderer) {
  pmrem ||= new THREE.PMREMGenerator(renderer); for (const e of envs) e.dispose(); envs = [];
  const sc = new THREE.Scene(), m = new THREE.Mesh(dome.geometry, domeMat); m.frustumCulled = false; sc.add(m); const day = S.day ?? 0; domeMat.depthTest = false;
  for (const d of [0, .32, 1]) { setDay(d); envs.push(pmrem.fromScene(sc, 0, .1, 100)); } domeMat.depthTest = true; setDay(day);
}
export const env = () => envs[S.day < .2 ? 0 : S.day < .55 ? 1 : 2]?.texture;
