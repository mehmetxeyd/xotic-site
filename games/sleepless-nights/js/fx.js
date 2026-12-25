import * as T from './vendor/three.module.min.js';
import { NOISE, PATH, SKY, LIGHT, HAZE } from './glsl.js';
import { raw } from './ground.js';
import { geom } from './car.js';
import { fsMat, pass } from './textures.js';

const ADD = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, depthWrite: false, transparent: true };
const LATE = `uniform highp sampler2D uDepth;uniform float uMirF;bool behind(){return uMirF<.5&&gl_FragCoord.z>texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r;}\n`; // rain and sparks are drawn after the frames were blended, or they would be smoothed away. They look up what is in front of them themselves
const OVER = { ...ADD, blendDst: T.OneMinusSrcAlphaFactor }; // premultiplied, keeps the motion-blur mask in alpha

// ---------- exhaust flames: a ray-marched jet that carries its own combustion history downstream ----------
export class Flame {
  constructor(U, scene) {
    this.h = new Float32Array(32); this.v = 0; this.sus = 0; this.acc = 0; this.t = 0; this.level = 0;
    this.u = { uHist: { value: this.h }, uCamL: { value: new T.Vector3() }, uFlow: { value: 16 }, uSeed: { value: Math.random() * 9 }, uLen: { value: .66 } }; this.len = this.u.uLen;
    const g = new T.BoxGeometry(2.6, 2.3, 5.4); g.translate(0, 1.12, -2.24 - 2.7);
    const m = raw({ ...U, ...this.u }, PATH + `in vec3 position;out vec3 vL;void main(){vL=position;vec3 p=(modelMatrix*vec4(position,1.)).xyz;p.y*=uMir;gl_Position=uVP*vec4(roadToWorld(p),1.);}`,
      NOISE + /* glsl */`in vec3 vL;uniform sampler3D uVol;uniform float uHist[32];uniform vec3 uCamL;uniform float uFlow,uSeed,uT,uQ,uLen;
      float hist(float a){a=clamp(a*110.,0.,30.99);int i=int(a);return mix(uHist[i],uHist[i+1],a-float(i));}
      void main(){vec3 ro=uCamL,rd=normalize(vL-uCamL);vec3 lo=vec3(-1.3,-.03,-7.6),hi=vec3(1.3,2.27,-2.24);vec3 a=(lo-ro)/rd,b=(hi-ro)/rd,mn=min(a,b),mx=max(a,b);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(mx.x,min(mx.y,mx.z));if(t1<=t0)discard;
        int N=int(uQ);float dt=(t1-t0)/float(N),t=t0+dt*ign(gl_FragCoord.xy+fract(uT)*61.);vec3 C=vec3(0);float A=0.;
        for(int i=0;i<N;i++){vec3 p=ro+rd*t;t+=dt;float d=-2.24-p.z;if(d<0.)continue;float H=hist(d/uFlow);if(H<.012)continue;
          float L=.35+2.9*min(H,1.25)*uLen;if(d>L)continue;vec3 q=vec3(abs(p.x)-.225-.035*d,p.y-.645-.045*d-.05*d*d/(uFlow*.12),d);
          vec3 w=vec3(p.x*sign(p.x)+sign(p.x)*3.,p.y,d*.55)*.62+vec3(uSeed,-uT*.7,-uT*uFlow*.36);vec3 n1=textureLod(uVol,w,0.).rgb,n2=textureLod(uVol,w*2.7+n1.gbr*.35,0.).rgb;float n=(n1.r-.5)*1.25+(n2.g-.5)*.75;
          float R=(.050+.215*pow(d,.72))*(.55+.45*uLen)*(.40+.72*H)*(1.-smoothstep(L*.45,L,d));float r=length(q.xy)+n*R*1.55*smoothstep(.02,.55,d);float x=1.-r/max(R,.001);if(x<=0.)continue;
          float k=smoothstep(0.,.55,x)*min(H*1.5,1.25);float hot=clamp(x*1.35*min(H*1.3,1.2)-d*.10+n*.25,0.,1.);
          vec3 e=mix(vec3(1.,.13,.012)*2.2,mix(vec3(1.,.33,.045)*7.,vec3(1.,.62,.22)*20.,smoothstep(.50,1.,hot)),smoothstep(.02,.50,hot));
          float blue=(1.-smoothstep(.22,.55,H))+.8*exp(-d*9.);e=mix(e,vec3(.12,.30,1.)*(7.+16.*x),clamp(blue,0.,1.));
          float s=1.-exp(-k*dt*5.2);C+=(1.-A)*e*s;A+=(1.-A)*s*.62;if(A>.985)break;}
        if(A<.003)discard;o=vec4(C,A*.8);}`, { ...OVER, side: T.BackSide });
    // near faces normally; far faces without depth test once the camera is inside the jet (road space is left-handed, so sides swap)
    this.mat = m; this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; scene.add(this.mesh); this.inv = new T.Matrix4();
  }
  setPass(mirror) { const c = this.u.uCamL.value, inside = Math.abs(c.x) < 1.45 && c.y > -.2 && c.y < 2.4 && c.z > -7.8 && c.z < -2.1; this.mat.side = inside !== mirror ? T.FrontSide : T.BackSide; this.mat.depthTest = !inside; }
  bang(a) { this.v = Math.max(this.v, Math.min(1.35, a)); }
  update(dt, car, rel, camR, speed) {
    this.t += dt; this.acc += dt * 110; let n = Math.min(31, Math.floor(this.acc)); this.acc -= n;
    if (n > 0) { this.h.copyWithin(n, 0); for (let i = n - 1; i >= 0; i--) { this.v *= Math.exp(-1 / 110 / .085); const fl = .78 + .3 * Math.sin(this.t * 61 + i) * Math.sin(this.t * 37.7); this.h[i] = Math.max(this.v, this.sus * fl); } }
    let s = 0; for (let i = 0; i < 26; i++) s += this.h[i]; this.level = s / 26; this.u.uFlow.value = 15 + Math.min(26, speed * .32);
    this.mesh.visible = this.level > .004; this.mesh.position.copy(car.root.position); this.mesh.rotation.copy(car.root.rotation); this.mesh.updateMatrix();
    this.inv.copy(this.mesh.matrix).invert(); this.u.uCamL.value.copy(camR).applyMatrix4(this.inv); this.camInv = this.inv;
  }
}

// ---------- shallow water on the road: heights + velocity on a grid that scrolls with the car ----------
export class Water {
  constructor(r, U) {
    const mk = () => new T.WebGLRenderTarget(256, 256, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping });
    this.a = mk(); this.b = mk(); this.r = r; this.U = U; this.os = null; this.f = 0;
    this.u = { tS: { value: null }, uShift: { value: new T.Vector2() }, uW: { value: Array.from({ length: 12 }, () => new T.Vector4(0, 0, 0, 0)) }, uDs: { value: 0 }, uDt: { value: 1 / 60 }, uRainI: { value: 0 }, uF: { value: 0 } };
    const H = NOISE + `uniform sampler2D tS;uniform vec2 uShift;uniform float uDt,uRainI,uF,uDs;uniform vec4 uW[12];const float dx=.125;vec4 S(ivec2 p){p+=ivec2(uShift);if(any(lessThan(p,ivec2(0)))||any(greaterThan(p,ivec2(255))))return vec4(0);return texelFetch(tS,p,0);}`;
    // momentum: gravity accelerates water down the slope of h; tyres shove it sideways
    this.vel = fsMat(H + `void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=S(p);vec2 g=vec2(S(p+ivec2(1,0)).r-S(p-ivec2(1,0)).r,S(p+ivec2(0,1)).r-S(p-ivec2(0,1)).r)/(2.*dx);vec2 v=c.gb-uDt*9.2*g;
      vec2 w=(vec2(p)+.5)*dx;for(int i=0;i<12;i++){if(uW[i].z<=0.)continue;vec2 q=w-uW[i].xy;q.y=q.y<0.?min(q.y+uDs,0.):q.y;float d2=dot(q,q);v+=q/(d2+.02)*uW[i].z*exp(-d2/.10)*.16;}
      vec2 e=min(vec2(p),255.-vec2(p));float ed=smoothstep(0.,14.,min(e.x,e.y));o=vec4(c.r,clamp(v*exp(-uDt*1.1)*ed,-6.,6.),c.a);}`, this.u);
    // continuity: height changes with the divergence of the flow; tyres squeeze water out, rain adds it
    this.hei = fsMat(H + `void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=S(p),l=S(p-ivec2(1,0)),r=S(p+ivec2(1,0)),b=S(p-ivec2(0,1)),t=S(p+ivec2(0,1));float div=(r.g-l.g+t.b-b.b)/(2.*dx);float h=mix(c.r,(l.r+r.r+b.r+t.r)*.25,.12)-uDt*.95*div;float tr=c.a*exp(-uDt/2.2);
      vec2 w=(vec2(p)+.5)*dx;for(int i=0;i<12;i++){if(uW[i].z<=0.)continue;vec2 q=w-uW[i].xy;q.y=q.y<0.?min(q.y+uDs,0.):q.y;float d2=q.x*q.x/(uW[i].w*uW[i].w)+q.y*q.y/.03;float k=exp(-d2);h=mix(h,-.055*min(uW[i].z,1.4),k*.6);tr=max(tr,exp(-d2*.8)*min(uW[i].z*1.3,1.));}
      vec2 cell=floor(vec2(p+ivec2(uF*7.,uF*3.))/11.);vec2 q=(fract(vec2(p+ivec2(uF*7.,uF*3.))/11.)-.5)*11.*dx;if(h21(cell+uF*1.37)<uRainI*.045)h-=.020*exp(-dot(q,q)/.022);
      o=vec4(clamp(h*exp(-uDt*.6),-.2,.2),c.gb,tr);}`, this.u);
  }
  step(dt, S, wheels, speed, rain) {
    const os = Math.floor((S - 26) / .125), sh = this.os === null ? 0 : os - this.os; this.os = os; const o = os * .125 - S; this.U.uSimO.value.set(-16, o, 0, 0);
    this.u.uDt.value = Math.min(dt, 1 / 40) / 2; this.u.uRainI.value = rain; this.f = (this.f + 1) % 512; this.u.uF.value = this.f; this.u.uDs.value = Math.min(4, speed * dt + .1);
    for (let i = 0; i < 12; i++) { const w = wheels[i], v = this.u.uW.value[i]; if (w) v.set(w[0] + 16, w[1] - o, w[2], w[3]); else v.set(0, 0, 0, 1); }
    for (let i = 0; i < 2; i++) { this.u.uShift.value.set(0, i === 0 ? sh : 0); this.run(this.vel); this.u.uShift.value.set(0, 0); this.run(this.hei); }
    this.U.uSim.value = this.a.texture;
  }
  run(m) { this.u.tS.value = this.a.texture; pass(this.r, m, this.b); const t = this.a; this.a = this.b; this.b = t; }
}

// ---------- rain ----------
export function makeRain(U, scene) {
  const n = 1500, a = new Float32Array(n * 4 * 3), c = new Float32Array(n * 4 * 2), idx = []; for (let i = 0; i < n; i++) { const p = [Math.random(), Math.random(), Math.random()]; for (let j = 0; j < 4; j++) { a.set(p, (i * 4 + j) * 3); c.set([j & 1 ? 1 : -1, j > 1 ? 1 : 0], (i * 4 + j) * 2); } const b = i * 4; idx.push(b, b+1, b+3, b, b+3, b+2); }
  const g = new T.BufferGeometry(); g.setAttribute('aP', new T.BufferAttribute(a, 3)); g.setAttribute('aC', new T.BufferAttribute(c, 2)); g.setIndex(idx);
  const u = { uFall: { value: new T.Vector3() }, uStreak: { value: new T.Vector3() } };
  const m = raw({ ...U, ...u }, PATH + `in vec3 aP;in vec2 aC;uniform vec3 uFall,uStreak,uCamR,uCX,uCY;uniform vec2 uRes;out vec3 vP;out vec2 vC;out float vF;
    void main(){vec3 B=vec3(26.,11.,34.);vec3 o=vec3(uCamR.x-13.,max(uCamR.y-3.,0.),uCamR.z-3.);vec3 p=mod(aP*B+uFall-o,B)+o;vP=p;vC=aC;float d=length(p-uCamR);vF=smoothstep(.5,2.5,d)*smoothstep(34.,12.,d);
    p+=uStreak*aC.y;vec3 w=roadToWorld(p);float wd=.0022+.0011*d*.35,k=max(1.,d*2.*length(uCY)/uRes.y*.6/wd);vF/=k;w+=normalize(uCX)*aC.x*wd*k;gl_Position=uVP*vec4(w,1.);}`,
    NOISE + SKY + LIGHT + LATE + `in vec3 vP;in vec2 vC;in float vF;uniform float uRain;void main(){vec4 z=zone0(vP.z);if(z.a>.5||behind())discard;vec3 c=uAmb*.9+uSkyHor*.4;float k=lampK(vP.z);vec3 l=lampPos(k,z.a)-vP;c+=z.rgb*62./(dot(l,l)+8.)*.11;
      for(int i=0;i<8;i++){vec3 q=uPL[i].xyz-vP;c+=uPLC[i]/(dot(q,q)+2.)*.05;}vec3 q=vP-uHead.xyz;c+=uHeadC*smoothstep(.45,.1,abs(q.x/max(q.z,.5)))*step(.5,q.z)*1.1/(1.+q.z*.12);o=vec4(c*vF*uRain*max(1.-min(abs(vC.x),1.)*.6,0.)*.8,0.);}`, { ...ADD, side: T.DoubleSide, depthTest: false }, '#define LITE\n');
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 22; scene.add(mesh); return { mesh, u };
}

// ---------- light halos (lamps, tail lights, headlights) and road decals (glow pools, contact shadows) ----------
export class Sprites {
  constructor(U, scene, max, decal) {
    this.max = max; this.n = 0; const g = new T.InstancedBufferGeometry(); g.setAttribute('aC', new T.BufferAttribute(new Float32Array([-1,-1,1,-1,1,1,-1,1]), 2)); g.setIndex([0,1,2,0,2,3]);
    this.A = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.A.usage = this.B.usage = T.DynamicDrawUsage; g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); this.g = g;
    const m = decal ? raw(U, PATH + `in vec2 aC;in vec4 iA,iB;out vec2 vC;out vec4 vB;void main(){vC=aC;vB=iB;vec3 p=vec3(iA.x+aC.x*iA.z,.03,iA.y+aC.y*iA.w);gl_Position=uVP*vec4(roadToWorld(p),1.);gl_Position.z-=.0006*gl_Position.w;}`,
        `in vec2 vC;in vec4 vB;void main(){if(vB.a>.5){vec2 q=max(abs(vC)-vec2(.55,.72),0.)/vec2(.45,.28);o=vec4(0.,0.,0.,.88*exp(-dot(q,q)*3.5)*step(0.,1.));o.a*=smoothstep(1.,.8,max(abs(vC.x),abs(vC.y)));return;}
          float f=exp(-dot(vC,vC)*3.6)*smoothstep(1.,.6,max(abs(vC.x),abs(vC.y)));o=vec4(vB.rgb*f,0.);}`, { ...OVER, side: T.DoubleSide })
      : raw(U, PATH + `in vec2 aC;in vec4 iA,iB;uniform vec3 uCX,uCY;uniform vec2 uRes;out vec2 vC;out vec3 vK;out float vS;void main(){vC=aC;vec3 p=iA.xyz;p.y*=uMir;vec3 w=roadToWorld(p);vec4 q=uVP*vec4(w,1.);float px=iA.w*uRes.y/max(q.w,.1)/length(uCY);float k=max(1.,2.2/max(px,.001));vK=iB.rgb/(k*k*.6+.4);vS=iB.a;
          w+=(uCX/length(uCX)*aC.x+uCY/length(uCY)*aC.y)*iA.w*k;gl_Position=uVP*vec4(w,1.);gl_Position.z-=.0025*gl_Position.w/(1.+q.w*.02);if(q.w<1.2)gl_Position=vec4(2.);}`,
        `in vec2 vC;in vec3 vK;in float vS;void main(){float r=dot(vC,vC);float f=exp(-r*70.)*.8+.075*exp(-r*12.)+.016*exp(-r*2.6)*smoothstep(1.,.5,r)+vS*exp(-abs(vC.y)*40.-vC.x*vC.x*4.)*.06;f*=smoothstep(1.,.7,max(abs(vC.x),abs(vC.y)));o=vec4(vK*f,0.);}`, { ...ADD, side: T.DoubleSide });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = decal ? 8 : 15; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  push(a, b, c, d, r, g, bl, k = 0) { if (this.n >= this.max) return; const i = this.n++ * 4, A = this.A.array, B = this.B.array; A[i] = a; A[i+1] = b; A[i+2] = c; A[i+3] = d; B[i] = r; B[i+1] = g; B[i+2] = bl; B[i+3] = k; }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.A.needsUpdate = this.B.needsUpdate = true; }
}

// ---------- sparks ----------
export class Sparks {
  constructor(U, scene, max = 220) {
    this.max = max; this.p = Array.from({ length: max }, () => ({ l: 0 })); this.i = 0;
    const g = new T.InstancedBufferGeometry(); g.setAttribute('aC', new T.BufferAttribute(new Float32Array([-1,0,1,0,1,1,-1,1]), 2)); g.setIndex([0,1,2,0,2,3]); this.A = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); this.g = g;
    const m = raw(U, PATH + `in vec2 aC;in vec4 iA;in vec3 iB;uniform vec3 uCX;out float vL;out vec2 vC;void main(){vL=iA.w;vC=aC;vec3 p=iA.xyz-iB*.022*aC.y;p.y=max(p.y,.02)*uMir;vec3 w=roadToWorld(p)+normalize(uCX)*aC.x*.011;gl_Position=uVP*vec4(w,1.);}`, LATE + `in float vL;in vec2 vC;void main(){if(behind())discard;o=vec4(mix(vec3(1.,.25,.04),vec3(1.,.75,.4),vL)*22.*vL*(1.-clamp(vC.y,0.,1.)*.8),0.);}`, { ...ADD, side: T.DoubleSide, depthTest: false });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; scene.add(this.mesh);
  }
  emit(n, x, y, s, vx, vs, spread = 3) { for (; n > 0; n--) { const q = this.p[this.i = (this.i + 1) % this.max]; q.x = x; q.y = y; q.s = s; q.vx = vx + (Math.random() - .5) * spread; q.vy = Math.random() * 3.2; q.vs = vs + (Math.random() - .5) * spread * 1.6; q.l = 1; q.k = 1.2 + Math.random() * 2; } }
  update(dt, S) { let n = 0; for (const q of this.p) { if (q.l <= 0) continue; q.l -= dt * q.k; q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.s += q.vs * dt; q.vs *= 1 - 1.2 * dt; if (q.y < .02) { q.y = .02; q.vy *= -.45; } if (q.l > 0) { this.A.array.set([q.x, q.y, q.s - S, q.l], n * 4); this.B.array.set([q.vx, q.vy, q.vs - this.vs], n * 3); n++; } } this.g.instanceCount = n; this.mesh.visible = n > 0; this.A.needsUpdate = this.B.needsUpdate = true; }
}

// ---------- soft shadow atlas: two nearest street lamps + moon ----------
export class Shadows {
  constructor(r, U) {
    this.r = r; this.U = U; this.S = 512; const D = new T.DepthTexture(this.S * 3, this.S, T.UnsignedIntType); D.compareFunction = T.LessEqualCompare; D.minFilter = D.magFilter = T.LinearFilter; // the depth map doubles as a comparison texture, which the graphics chip samples smoothly
    this.rt = new T.WebGLRenderTarget(this.S * 3, this.S, { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthTexture: D }); U.uShadow.value = this.rt.texture; U.uShadowC.value = D;
    const g = geom('low'); this.u = { uM: { value: new T.Matrix4() }, uScale: { value: g.userData.scale } };
    this.mat = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: this.u, side: T.DoubleSide, vertexShader: `precision highp float;in vec4 aPos;uniform mat4 modelMatrix,uM;uniform float uScale;void main(){gl_Position=uM*(modelMatrix*vec4(aPos.xyz*uScale,1.));}`, fragmentShader: `precision highp float;layout(location=0) out vec4 o;void main(){o=vec4(gl_FragCoord.z);}` });
    this.scene = new T.Scene(); this.cam = new T.Camera(); this.c = [0, 1, 2].map(() => { const m = new T.Mesh(g, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; this.scene.add(m); return m; }); this.o = new T.OrthographicCamera(-6, 6, 6, -6, 1, 40);
  }
  render(cars, lights) { // lights: [{dir:Vector3, k, str}]
    const r = this.r, S = this.S; r.setRenderTarget(this.rt); r.setClearColor(0xffffff, 1); r.clear();
    this.c.forEach((m, i) => { const c = cars[i]; m.visible = !!c; if (c) { c.root.updateMatrix(); m.matrix.copy(c.root.matrix); m.matrixWorld.copy(c.root.matrix); } });
    const F = cars[0].root.position, ac = r.autoClear; r.autoClear = false;
    lights.forEach((L, i) => { this.U.uShS.value.setComponent(i, L.str); if (L.str < .01) return; this.o.position.set(F.x + L.dir.x * 18, .4 + L.dir.y * 18, F.z + L.dir.z * 18); this.o.up.set(0, 0, 1); this.o.lookAt(F.x, .4, F.z); this.o.updateMatrixWorld(); this.u.uM.value.multiplyMatrices(this.o.projectionMatrix, this.o.matrixWorldInverse); this.U.uShM.value[i].copy(this.u.uM.value); this.rt.viewport.set(i * S, 0, S, S); this.rt.scissor.set(i * S, 0, S, S); this.rt.scissorTest = true; r.setRenderTarget(this.rt); this.mat.uniformsNeedUpdate = true; r.render(this.scene, this.cam); });
    this.rt.scissorTest = false; this.rt.viewport.set(0, 0, S * 3, S); r.setClearColor(0x000000, 1); r.autoClear = ac; r.setRenderTarget(null); this.U.uShK.value.set(lights[0].k, lights[1].k, 0, 0);
  }
}
