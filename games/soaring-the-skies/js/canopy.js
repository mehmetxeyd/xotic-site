// Rain on the canopy, seen from the pilot's seat. Every bead and every thread of water has its own place on the glass, a long bubble round the cockpit,
// so they stay where they are when you turn your head. Standing still the glass is covered in small beads. From walking pace on the wind takes the heavy ones first:
// each runs back, swallows what it meets and leaves a thin wavering thread. The faster you go the finer it gets, and from about a hundred knots the glass is clear but for a few quick threads.
import { THREE, GL, nearMat, clamp, lerp, damp, smooth } from './core.js';

// the bubble: a is the way round it (0 is up), q runs from the tip far ahead (0) past your shoulders (about 1.6)
const TIP = 1.72, WID = .515, TOP = .325, LOW = .43, MID = -.09, BACK = .15, QE = 2.02, AE = 2.25;
const SURF = `uniform mat4 modelViewMatrix; vec3 srf(float a,float q){ float s=sin(q),c=cos(a); return vec3(${WID}*s*sin(a),${MID}+s*c*mix(${LOW},${TOP},.5+.5*c),${BACK}-${TIP}*cos(q)); }
uniform vec2 uRes; uniform float uT; vec2 px(vec3 v){ vec4 c=projectionMatrix*vec4(v,1.); return c.xy/max(c.w,.02)*uRes*.5; }\n`;
// how a thread wanders from its straight way back, in metres
const WIG = `float wig(float q,float s){ return .0110*sin(q*7.3+s*6.283+1.8*sin(q*3.1+s*11.)+uT*.21)+.0058*sin(q*21.+s*27.+1.3*sin(q*9.7+s*5.))+.0030*sin(q*57.+s*43.+2.*sin(q*13.+s*19.)); } float way(float a,float s,float k,float q){ return a+k*wig(q,s)/max(.43*sin(q),.10); }\n`;
const wig = (q, s, t) => .0110 * Math.sin(q * 7.3 + s * 6.283 + 1.8 * Math.sin(q * 3.1 + s * 11) + t * .21) + .0058 * Math.sin(q * 21 + s * 27 + 1.3 * Math.sin(q * 9.7 + s * 5)) + .0030 * Math.sin(q * 57 + s * 43 + 2 * Math.sin(q * 13 + s * 19));
const round = q => Math.max(.43 * Math.sin(q), .10), along = q => Math.hypot(TIP * Math.sin(q), .43 * Math.cos(q)); // metres per step in a, in q
// what a drop shows: the scene upside down, bright below where it catches the sky, dark above, darkest at its rim
const LOOK = `uniform vec2 uRes,uUp; uniform sampler2D tS; vec3 seen(vec2 d){ return min(texture(tS,clamp(gl_FragCoord.xy/uRes-d,.015,.985)).rgb,vec3(400.)); } vec3 sky(){ return envL(vec3(0.,1.,0.),4.)*(1.75-.75*uNight)+fogCol(vec3(0.,.3,-.95))*.45*(1.-uNight)+uFlash.w*vec3(.5,.6,.8)*.10; }\n`;

const BLEND = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
const BINS = 160, bin = a => clamp((a + AE) / (2 * AE) * BINS | 0, 0, BINS - 1);

export class Canopy {
  constructor(tier) {
    const N = this.N = [5000, 11000, 15000, 17000][tier] || 11000, M = this.M = [100, 180, 230, 260][tier] || 180, S = [90, 120, 140, 160][tier] || 120, dyn = (n, k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    this.on = false; this.fresh = true; this.n = 0; this.m = 0; this.t = 0; this.k = 0; this.acc = 0; this.run = 0; this.turn = 0; this.hold = new Float32Array(N); this.pl = new Float32Array(N); this.age = new Float32Array(N); this.th = Array.from({ length: M }, () => ({})); this.tab = Array.from({ length: BINS }, () => []);
    const u = this.u = { uRes: { value: new THREE.Vector2(1, 1) }, uUp: { value: new THREE.Vector2(0, 1) }, tS: { value: null }, uT: { value: 0 }, uRun: { value: 0 } };
    const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.setAttribute('iA', this.A = dyn(N, 4)); quad.setAttribute('iB', this.B = dyn(N, 2));
    // beads lie flat on the glass: seen at a slant they are ovals. None is ever thinner than a pixel, it gets fainter instead, so nothing sparkles
    const bead = nearMat(SURF + `in vec4 iA; in vec2 iB; out vec2 vQ; out float vPx,vK; flat out vec4 vE; flat out float vS; void main(){ vec3 p=srf(iA.x,iA.y),v=(modelViewMatrix*vec4(p,1.)).xyz; vec3 a=normalize(srf(iA.x+.01,iA.y)-p)*iA.z,b=normalize(srf(iA.x,iA.y+.01)-p)*iA.z*iB.x; mat3 m=mat3(modelViewMatrix); vec2 s=px(v),J=px(v+m*a)-s,K=px(v+m*b)-s;
      float A=J.x*J.x+K.x*K.x,B=J.x*J.y+K.x*K.y,C=J.y*J.y+K.y*K.y,h=.5*(A+C),g=sqrt(max(.25*(A-C)*(A-C)+B*B,1e-12)); vec2 e=abs(B)>1e-6?normalize(vec2(B,h+g-A)):A>=C?vec2(1.,0.):vec2(0.,1.); float l1=sqrt(max(h+g,1e-8)),l2=sqrt(max(h-g,1e-8)),L1=max(l1,.8),L2=max(l2,.8); vK=iB.y*(l1*l2)/(L1*L2); vE=vec4(e,-e.y,e.x); vPx=L2; vS=iA.w; vQ=position.xy*vec2((L1+1.)/L1,(L2+1.)/L2); vec2 o=s+e*position.x*(L1+1.)+vE.zw*position.y*(L2+1.); gl_Position=v.z<-.06&&vK>.02?vec4(o/(uRes*.5)*-v.z,0.,-v.z):vec4(2.,2.,2.,1.); }`,
      GL.air + LOOK + `in vec2 vQ; in float vPx,vK; flat in vec4 vE; flat in float vS; void main(){ float r0=length(vQ),t=r0>1e-4?atan(vQ.y,vQ.x):0.,R=1.-.09*(1.+sin(2.*t+vS*41.))-.06*(1.+sin(3.*t+vS*97.)),r=r0/R,e=smoothstep(1.+.7/vPx,1.-.7/vPx,r); if(e<.004) discard; vec2 n=(vQ.x*vE.xy+vQ.y*vE.zw)/R; float up=dot(n,uUp); vec3 c=seen(n*vec2(.20,.34)*(.55+.45*r)); c=mix(c,sky(),.80*smoothstep(.35,-.60,up)); c*=mix(1.12,.26,smoothstep(-.20,.75,up))*(1.-.42*smoothstep(.70,1.,r)*smoothstep(-.9,.2,up)); o=vec4(c,1.)*e*vK*.95; }`, u, BLEND);
    // threads: a strip along the glass, bright on the side that faces the sky and dark on the other
    const strip = new THREE.InstancedBufferGeometry(), P = [], I = []; for (let i = 0; i <= S; i++) { P.push(-1, i / S, 0, 1, i / S, 0); if (i < S) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); strip.setIndex(I); strip.setAttribute('iA', this.C = dyn(M, 4)); strip.setAttribute('iB', this.D = dyn(M, 4)); strip.setAttribute('iC', this.E = dyn(M, 4));
    const thread = nearMat(SURF + WIG + `in vec4 iA,iB,iC; uniform float uRun; out float vX,vK; flat out float vSide; out vec2 vN; out float vPx; float at(float q){ float a=way(iA.x,iA.y,iB.z,q); return iB.w>0.?mix(a,way(iC.x,iC.y,iC.z,q),smoothstep(iB.w-.26,iB.w,q)):a; } void main(){ float q=clamp(mix(.08,${QE},position.y),iA.z,iA.w); vec3 p=srf(at(q),q),f=srf(at(q+.012),q+.012); mat3 m=mat3(modelViewMatrix); vec3 v=(modelViewMatrix*vec4(p,1.)).xyz,d=m*(f-p); vec2 s=px(v),T=px(v+d)-s; float l=length(T); T=l>1e-5?T/l:vec2(0.,1.); vec2 E=vec2(T.y,-T.x);
      float w=iB.x*(.80+.28*sin(q*24.-uRun+iA.y*50.)+.20*sin(q*88.+iA.y*70.)*sin(q*47.+iA.y*21.)); w*=smoothstep(iA.w+.002,iA.w-.012,q)*(1.+.9*smoothstep(iA.w-.040,iA.w-.012,q))*(.15+.85*smoothstep(iA.z,iA.z+.12,q)); vec3 n=normalize(cross(srf(at(q)+.01,q)-p,f-p)),x=m*normalize(cross(n,f-p))*max(w,1e-5); float h=abs(dot(px(v+x)-s,E)),H=max(h,.75); vPx=H; vK=iB.y*h/H; vX=position.x*(H+1.)/H; vN=E; vSide=iA.x>0.?1.:-1.; float z=max(-v.z,.02); gl_Position=vec4((s+E*position.x*(H+1.))/(uRes*.5)*z,0.,z); if(v.z>-.03) gl_Position=vec4(2.,2.,2.,1.); }`,
      GL.air + LOOK + `in float vX,vK,vPx; flat in float vSide; in vec2 vN; void main(){ float e=smoothstep(1.+.7/vPx,1.-.7/vPx,abs(vX)); if(e*vK<.004) discard; float s=vX*vSide; vec3 c=mix(seen(vN*vX*.16)*.42,mix(seen(vec2(0.,-.24)*uUp.y),sky(),.55)*1.12,smoothstep(-.55,.35,s)); o=vec4(c,1.)*e*vK; }`, u, BLEND);
    const g = this.g = new THREE.Group(); g.matrixAutoUpdate = false; for (const [geo, mt] of [[quad, bead], [strip, thread]]) { const o = new THREE.Mesh(geo, mt); o.frustumCulled = false; o.renderOrder = g.children.length; g.add(o); } this.sc = new THREE.Scene(); this.sc.add(g); this.quad = quad; this.strip = strip;
  }
  // ---- beads
  size() { return .00095 + .0037 * Math.pow(Math.random(), 2.5); }
  put(i, a, q, r) { const A = this.A.array, B = this.B.array; A[i * 4] = a; A[i * 4 + 1] = q; A[i * 4 + 2] = r; A[i * 4 + 3] = Math.random(); B[i * 2] = 1; B[i * 2 + 1] = 0; this.hold[i] = .55 + .9 * Math.random(); this.age[i] = 0; this.weigh(i); }
  // the wind on a bead against its grip on the glass, for a speed of 1. At the tip the air stands still, along the sides it is fastest
  weigh(i) { const A = this.A.array, w = Math.min(1, .30 + .95 * Math.sin(A[i * 4 + 1])); this.pl[i] = w * w * A[i * 4 + 2] / (.075 * this.hold[i]); }
  add(a, q, r) { if (this.n < this.N) this.put(this.n++, a, q, r); }
  drop(i) { const j = --this.n; if (i === j) return; this.A.array.copyWithin(i * 4, j * 4, j * 4 + 4); this.B.array.copyWithin(i * 2, j * 2, j * 2 + 2); this.hold[i] = this.hold[j]; this.age[i] = this.age[j]; this.pl[i] = this.pl[j]; }
  // anywhere on the glass, evenly by area; k > 0: more towards the front, as when you fly into it
  spot(k = 0) { let q; do q = .10 + (QE - .10) * Math.random(); while (Math.random() > Math.sin(q) * (.42 * Math.abs(Math.cos(q)) + Math.sin(q)) * (1 - k * smooth(.7, 1.5, q) * .85) * (1 - .6 * smooth(1.45, 1.7, q))); return [(Math.random() * 2 - 1) * AE, q]; }
  // ---- threads
  start(a, q, r, v) {
    if (this.m >= this.M) return null; const o = this.th[this.m++], s = Math.random(), k = lerp(1, .40, smooth(12, 80, v)) * (.6 + .8 * Math.random()); o.s = s; o.k = k; o.a = a - k * wig(q, s, this.t) / round(q); o.q0 = o.q1 = q; o.w = clamp(r * .55, .00042, .00115) * lerp(1, .62, smooth(20, 90, v)); o.al = 0; o.top = lerp(.95, .60, smooth(20, 100, v)) * (.65 + .35 * Math.random()); o.feed = lerp(4.5, .35, smooth(6, 60, v)) * (.4 + 1.1 * Math.random()); o.sp = .75 + .5 * Math.random(); o.end = QE; o.qm = 0; o.pa = o.ps = o.pk = 0;
    // some run into their neighbour and go on as one
    if (Math.random() < .5) { let d = .16; for (let i = 0; i < this.m - 1; i++) { const p = this.th[i], e = Math.abs(p.a - o.a); if (e < d && p.q1 > q + .3 && !p.qm) { d = e; o.pa = p.a; o.ps = p.s; o.pk = p.k; o.qm = Math.min(q + .32 + .5 * Math.random(), QE); } } if (o.qm) o.end = o.qm; } return o;
  }
  // the state it would be in after a while at this speed
  settle(v, rain) {
    this.n = this.m = 0; if (rain > .02) { const n = this.N * Math.min(1, rain * 1.15) | 0; for (let i = 0; i < n; i++) { const [a, q] = this.spot(); this.add(a, q, this.size()); if (v * v * this.pl[this.n - 1] > 1) this.n--; else { this.age[this.n - 1] = 1; this.B.array[this.n * 2 - 1] = 1; } } if (v > 4) for (let i = 0; i < 40; i++) this.step(1 / 30, rain, v); }
  }
  // spray thrown up by the sea
  burst(k) { for (let n = 90 * k | 0; n--;) { const [a, q] = this.spot(1); this.add(a, q, .0008 + .0026 * Math.random() ** 2); } }
  step(dt, rain, v) {
    this.t = (this.t + dt) % 3600; const A = this.A.array, B = this.B.array, fast = smooth(4, 45, v), T = this.tab, N1 = this.N * Math.min(1, rain * 1.15);
    // new drops land. On full glass each one swallows a neighbour, so their number stays the same and nothing blinks out
    if (rain > .02) { this.acc += dt * rain * (this.N * .030 + v * 1.6); for (let c = 0; this.acc > 1 && c < 60; c++) { this.acc--; if (this.n < N1) { const [a, q] = this.spot(fast); this.add(a, q, this.size() * lerp(1, .62, fast)); } else if (this.n > 0) { const j = Math.random() * this.n | 0, q = clamp(A[j * 4 + 1] + (Math.random() - .5) * .010, .10, QE); this.put(j, clamp(A[j * 4] + (Math.random() - .5) * .024 / round(q), -AE, AE), q, Math.max(A[j * 4 + 2], this.size())); } } if (this.acc > 1) this.acc = 0; }
    else for (let k = Math.ceil(this.n * dt * .10); k-- > 0 && this.n;) this.drop(Math.random() * this.n | 0);
    if (rain > .05 && v > 3) { this.run += dt * rain * lerp(6, 52, smooth(15, 110, v)) * this.M / 180; while (this.run > 1) { this.run--; const [a] = this.spot(); this.start(a, .13 + .95 * Math.random() ** 1.6, .0010 + .0008 * Math.random(), v); } }
    // threads: the head runs back with the wind, the spring behind it dries up, then the tail follows
    for (let i = 0; i < BINS; i++) T[i].length = 0;
    for (let i = 0; i < this.m; i++) { const o = this.th[i], w = v * Math.min(1, .30 + .95 * Math.sin(o.q1)), sp = Math.min(.08 + .05 * Math.pow(w, 1.12), 6.5) * o.sp; o.q1 = Math.min(o.q1 + sp * dt / along(o.q1), o.end); o.feed -= dt; o.al = damp(o.al, o.feed > 0 ? o.top : 0, o.feed > 0 ? 9 : .5 + .05 * Math.min(v, 90), dt); if (o.feed <= 0) o.q0 += Math.max(sp * .55, .05) * dt / along(o.q0); if (o.q0 >= o.q1 - .004 && o.feed <= 0 || o.feed <= 0 && o.al < .02) { const l = this.th[--this.m]; this.th[this.m] = o; this.th[i] = l; i--; continue; } const b = bin(o.a); for (let k = Math.max(0, b - 1); k <= Math.min(BINS - 1, b + 1); k++) T[k].push(o); }
    // beads: held until the wind beats their grip. The heavy ones start a thread, the light ones slide and thin out
    this.turn = (this.turn + 1) & 3; const vv = v * v, k6 = 1 - Math.exp(-dt * 6), k9 = 1 - Math.exp(-dt * 9), still = vv < .5; for (let i = 0; i < this.n; i++) { const j = i * 4, f = vv * this.pl[i], b = this.age[i] < .1 ? Math.min(1, (this.age[i] += dt) * 14) : 1; if (f > 1) { if (A[j + 2] > .0011 && Math.random() < dt * 5 && this.start(A[j], A[j + 1], A[j + 2], v)) { this.drop(i--); continue; } const s = Math.min(.03 + (f - 1) * .055, 3.4); A[j + 1] += s * dt / along(A[j + 1]); A[j + 2] -= dt * (.00006 + s * .0016); B[i * 2] += (1 + Math.min(s * 2.2, 4.5) - B[i * 2]) * k9; this.weigh(i); if (A[j + 2] < .00022 || A[j + 1] > QE) { this.drop(i--); continue; } } else if (!still) B[i * 2] += (1 + .35 * f - B[i * 2]) * k6; B[i * 2 + 1] = b;
      if ((i & 3) === this.turn && this.m) { const L = T[bin(A[j])], q = A[j + 1]; for (let k = 0; k < L.length; k++) { const o = L[k]; if (q > o.q0 && q < o.q1 && Math.abs(o.a + o.k * wig(q, o.s, this.t) / round(q) - A[j]) * round(q) < .0032 + A[j + 2]) { this.drop(i--); break; } } } }
  }
  // on: you sit inside. K: where the cockpit is, v: speed through the air, rain 0..1
  update(dt, on, K, v, rain) {
    this.k = rain; if (!(this.on = on)) { this.fresh = true; return; } if (this.fresh) { this.fresh = false; this.settle(v, rain); } if (dt > 0) this.step(Math.min(dt, .05), rain, v); this.live = this.n + this.m > 0; if (!this.live) return; const C = this.C.array, D = this.D.array, E = this.E.array; for (let i = 0; i < this.m; i++) { const o = this.th[i]; C.set([o.a, o.s, o.q0, o.q1], i * 4); D.set([o.w, o.al, o.k, o.qm], i * 4); E.set([o.pa, o.ps, o.pk, 0], i * 4); }
    for (const [x, n] of [[this.A, this.n], [this.B, this.n], [this.C, this.m], [this.D, this.m], [this.E, this.m]]) { x.clearUpdateRanges(); if (n) { x.addUpdateRange(0, n * x.itemSize); x.needsUpdate = true; } } this.quad.instanceCount = this.n; this.strip.instanceCount = this.m; this.g.children[0].visible = this.n > 0; this.g.children[1].visible = this.m > 0; this.g.matrix.copy(K.matrixWorld); this.u.uT.value = this.t; this.u.uRun.value = (this.u.uRun.value + dt * Math.min(4 + v * .5, 26)) % (Math.PI * 200);
  }
  // laid over the finished picture before it goes to the screen, sharp, whatever the speed blurs outside
  draw(R, cam) { if (!this.on || !this.live) return; const u = this.u, e = cam.matrixWorldInverse.elements, l = Math.hypot(e[4], e[5]); u.uRes.value.set(R.W, R.H); u.uUp.value.set(l > .05 ? e[4] / l : 0, l > .05 ? e[5] / l : 1); u.tS.value = R.soft[0].texture; R.r.setRenderTarget(R.mbl); R.r.render(this.sc, cam); }
}
