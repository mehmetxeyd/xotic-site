// Silver lining: a 3D browser game.
// Copyright (c) 2026 Mehmet X. All rights reserved.
// Uses three.js r128 (MIT, see LICENSE-three.txt).
{
const $=id=>document.getElementById(id);
const V3=THREE.Vector3,Y=new V3(0,1,0),TAU=Math.PI*2;
const R=64,RS=118,A=40/R,CAP=20,NS=3,G=8,DAY=150,REGROW=45;
const clamp=(x,a,b)=>x<a?a:x>b?b:x,lerp=(a,b,t)=>a+(b-a)*t;
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
let seed=20611;
const rnd=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const randDir=()=>{const u=rnd()*2-1,a=rnd()*TAU,r=Math.sqrt(1-u*u);return new V3(r*Math.cos(a),u,r*Math.sin(a))};
const hsh=(i,j,k)=>{const x=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453;return(x-Math.floor(x))*2-1};
function vnoise(x,y,z){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
 let u=x-i,v=y-j,w=z-k;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);
 const a=lerp(hsh(i,j,k),hsh(i+1,j,k),u),b=lerp(hsh(i,j+1,k),hsh(i+1,j+1,k),u),
  c=lerp(hsh(i,j,k+1),hsh(i+1,j,k+1),u),d=lerp(hsh(i,j+1,k+1),hsh(i+1,j+1,k+1),u);
 return lerp(lerp(a,b,v),lerp(c,d,v),w);
}
const fbm=(x,y,z)=>vnoise(x,y,z)*.6+vnoise(x*2.1,y*2.1,z*2.1)*.28+vnoise(x*4.3+5,y*4.3,z*4.3)*.12;
const Hraw=d=>3.4*fbm(d.x*1.6+3.1,d.y*1.6+1.3,d.z*1.6+.7)-.1;
const FLAT=[];
function H(d){let h=Hraw(d);for(const f of FLAT){const c=d.dot(f.d);if(c>f.c1){const a=Math.acos(Math.min(1,c));h=lerp(h,f.h,1-sstep(f.r*.7,f.r,a))}}return h}
const flat=(d,r,h)=>FLAT.push({d,r,h,c1:Math.cos(r)});
function tangents(d){const a=Math.abs(d.y)<.95?Y:new V3(1,0,0);const e1=new V3().crossVectors(a,d).normalize();return[e1,new V3().crossVectors(d,e1)]}
const offDir=(d,x,y)=>{const[e1,e2]=tangents(d);return d.clone().addScaledVector(e1,x).addScaledVector(e2,y).normalize()};
const _q=new THREE.Quaternion(),_q2=new THREE.Quaternion(),_m=new THREE.Matrix4(),_x=new V3(),_e=new THREE.Euler(),_v=new V3(),_s=new V3();
function orient(o,d,yaw,r){o.quaternion.setFromUnitVectors(Y,d).multiply(_q2.setFromAxisAngle(Y,yaw||0));o.position.copy(d).multiplyScalar(r)}
const isTouch=matchMedia('(pointer:coarse)').matches;

const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(_){return null}};

// ---------- sound: everything is synthesised, no audio files ----------
const SND=(()=>{
 let ctx=null,master=null,nb=null,wind=null,windF=null,windG=null,muted=LS('silver-lining-sound')==='off';
 function init(){
  if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
   ctx=new AC();master=ctx.createGain();master.gain.value=muted?0:.55;master.connect(ctx.destination);
   nb=ctx.createBuffer(1,ctx.sampleRate*2|0,ctx.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
   // the wind: a looped hiss through a low-pass filter, louder and brighter in the midday heat
   wind=ctx.createBufferSource();wind.buffer=nb;wind.loop=true;windF=ctx.createBiquadFilter();windF.type='lowpass';windF.frequency.value=400;windF.Q.value=.7;
   windG=ctx.createGain();windG.gain.value=0;wind.connect(windF).connect(windG).connect(master);wind.start()}
  if(ctx.state==='suspended')ctx.resume();
 }
 function tone(f1,f2,dur,type,vol,delay){
  if(!ctx||muted)return;const t=ctx.currentTime+(delay||0),o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(f1,t);o.frequency.exponentialRampToValueAtTime(Math.max(f2,1),t+dur);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol||.2,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.connect(g).connect(master);o.start(t);o.stop(t+dur+.02);
 }
 function noise(dur,vol,freq,delay,type,q){
  if(!ctx||muted)return;const t=ctx.currentTime+(delay||0),s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
  s.buffer=nb;f.type=type||'lowpass';f.frequency.setValueAtTime(freq,t);f.frequency.exponentialRampToValueAtTime(Math.max(freq*.3,40),t+dur);if(q)f.Q.value=q;
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  s.connect(f).connect(g).connect(master);s.start(t,Math.random()*Math.max(0,1.9-dur));s.stop(t+dur);
 }
 return{
  init,tone,
  get muted(){return muted},
  setMuted(m){muted=m;LS('silver-lining-sound',m?'off':'on');if(master)master.gain.value=m?0:.55},
  amb(level,bright){if(!ctx)return;const t=ctx.currentTime;windG.gain.setTargetAtTime(muted?0:level,t,.6);windF.frequency.setTargetAtTime(bright,t,.6)},
  click(){tone(660,880,.05,'sine',.1)},
  tear(){noise(.32,.32,3200,0,'bandpass',.8);noise(.18,.2,5200,.1,'highpass');tone(1400,2400,.12,'triangle',.05,.05)},
  pick(){tone(520,780,.09,'triangle',.14);tone(780,1040,.1,'triangle',.12,.07)},
  launch(){noise(.9,.14,900,0,'bandpass',.6);tone(220,660,.7,'sine',.12);tone(330,990,.7,'triangle',.05,.05)},
  dock(c){const b=440*Math.pow(2,Math.round(c*12)/12);tone(b,b,.5,'triangle',.13);tone(b*1.5,b*1.5,.6,'sine',.09,.09);tone(b*2,b*2,.7,'sine',.05,.18)},
  stall(){tone(520,170,.6,'sawtooth',.06);tone(400,140,.6,'triangle',.08,.05)},
  good(){[523,659,784].forEach((f,i)=>tone(f,f,.28,'triangle',.12,i*.1))},
  corp(){tone(880,880,.12,'square',.05);tone(660,660,.18,'square',.05,.14)},
  beat(){tone(80,45,.14,'sine',.38);tone(70,40,.16,'sine',.28,.16)},
  step(w){w?noise(.16,.09,900,0,'lowpass'):noise(.07,.07,1700+Math.random()*700,0,'bandpass',1.2)},
  bump(){noise(.1,.09,2600,0,'bandpass',.9);tone(220,150,.08,'triangle',.05)},
  chirp(){const f=2300+Math.random()*900,n=2+(Math.random()*3|0);for(let i=0;i<n;i++)tone(f,f*1.35,.07,'sine',.035,i*.11)},
  crackle(v){for(let i=0;i<3;i++)if(Math.random()<.6)noise(.03+Math.random()*.04,.05+.12*v,1800+Math.random()*2600,Math.random()*.22,'bandpass',2)},
  faint(){tone(420,90,1.4,'sine',.18);noise(1.2,.12,700)},
  win(){[523,659,784,1047,1319].forEach((f,i)=>tone(f,f*1.01,.3,'triangle',.16,i*.12));noise(.8,.12,1800,.6)}
 };
})();

// ---------- renderer ----------
const cv=$('c'),ren=new THREE.WebGLRenderer({canvas:cv,antialias:true});
ren.setPixelRatio(Math.min(devicePixelRatio,2));
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(60,1,.1,4000);
scene.background=new THREE.Color(0x1b0c08);scene.fog=new THREE.Fog(0xe9763b,45,250);
function size(){const w=innerWidth,h=innerHeight;ren.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
addEventListener('resize',size);size();

function canv(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t}
const radTex=st=>canv(128,128,g=>{const r=g.createRadialGradient(64,64,0,64,64,64);st.forEach(s=>r.addColorStop(s[0],s[1]));g.fillStyle=r;g.fillRect(0,0,128,128)});

// ---------- sun, light, stars ----------
const sunDir=new V3(1,.28,0).normalize();
const sunL=new THREE.DirectionalLight(0xfff1dc,1.05);scene.add(sunL,sunL.target);
scene.add(new THREE.AmbientLight(0x8a7480,.45));
const sun=new THREE.Mesh(new THREE.SphereGeometry(40,32,16),new THREE.MeshBasicMaterial({color:0xfff4c8,fog:false}));
const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:radTex([[0,'rgba(255,225,160,1)'],[.3,'rgba(255,150,60,.45)'],[1,'rgba(255,90,30,0)']]),fog:false,depthWrite:false,blending:THREE.AdditiveBlending}));
halo.scale.setScalar(340);scene.add(sun,halo);
const starA=[];for(let i=0;i<800;i++){const d=randDir().multiplyScalar(1800);starA.push(d.x,d.y,d.z)}
const starG=new THREE.BufferGeometry();starG.setAttribute('position',new THREE.Float32BufferAttribute(starA,3));
const starM=new THREE.PointsMaterial({color:0xffffff,size:1.6,sizeAttenuation:false,transparent:true,opacity:0,fog:false,depthWrite:false});
scene.add(new THREE.Points(starG,starM));

// ---------- ads & shared materials ----------
const ADS=[
 {b:'HELIOCORP',n:'HelioCorp',s:'Sunlight, now with more sun',bg:'#ffc72c',fg:'#2a1200'},
 {b:'BREATHE+',n:'Breathe+',s:'Premium oxygen. Cancel anytime*',bg:'#14a88f',fg:'#ffffff'},
 {b:'OMNIMART',n:'OmniMart',s:'Everything. Forever. Delivered hot.',bg:'#e3402f',fg:'#fff6e8'},
 {b:'COOLR',n:'Coolr',s:'Shade, by subscription',bg:'#2f7fe0',fg:'#ffffff'},
 {b:'AQUAVAULT',n:'AquaVault',s:'Water, licensed to you',bg:'#0e3b5c',fg:'#8fe6ff'},
 {b:'SKYRIGHTS',n:'SkyRights',s:'We own the view. You rent it.',bg:'#f4efe4',fg:'#161616'}
];
ADS.forEach(a=>{
 a.tex=canv(512,256,(g,w,h)=>{g.fillStyle=a.bg;g.fillRect(0,0,w,h);g.fillStyle=a.fg;g.textAlign='center';
  g.font='900 82px Impact, "Arial Black", sans-serif';g.fillText(a.b,w/2,120,w-30);
  g.font='700 32px Arial, sans-serif';g.fillText(a.s,w/2,178,w-36);
  g.globalAlpha=.6;g.font='18px Arial, sans-serif';g.fillText('*Terms and temperatures may apply.',w/2,228,w-40)});
 a.mat=new THREE.MeshLambertMaterial({map:a.tex,emissive:0xffffff,emissiveMap:a.tex,emissiveIntensity:.4});
 a.back=new THREE.MeshLambertMaterial({color:new THREE.Color(a.bg)});
});
const foilM=new THREE.MeshPhongMaterial({color:0xc6ced7,specular:0xffffff,shininess:110});
const postM=new THREE.MeshLambertMaterial({color:0x4a3a34}),frameM=new THREE.MeshLambertMaterial({color:0x3b302c}),edgeM=new THREE.MeshLambertMaterial({color:0x8d949c});
const darkM=new THREE.MeshLambertMaterial({color:0x221a18});

// ---------- sky cells ----------
const cg=new THREE.IcosahedronGeometry(1,3),cp=cg.attributes.position,NC=cp.count/3,FA=new Uint8Array(NC);
const silverM=new THREE.MeshPhongMaterial({color:0xb7c0ca,emissive:0x2a3038,specular:0xffffff,shininess:90,transparent:true,opacity:.62,depthWrite:false});
const innerM=[0xe8463a,0xffc531,0x2f7fe0,0x1fb59b,0xf7efe2,0x3fc3e8,0xff7a3d].map(c=>new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.3,side:THREE.BackSide,depthWrite:false}));
const cells=[];
for(let i=0;i<NC;i++){
 const vs=[0,1,2].map(k=>new V3().fromBufferAttribute(cp,i*3+k));
 const dir=vs[0].clone().add(vs[1]).add(vs[2]).normalize(),C=dir.clone().multiplyScalar(RS),arr=[];
 vs.forEach(v=>{const w=v.clone().normalize().multiplyScalar(RS).sub(C).multiplyScalar(.955);arr.push(w.x,w.y,w.z)});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));g.computeVertexNormals();
 const grp=new THREE.Group();grp.position.copy(C);grp.add(new THREE.Mesh(g,silverM),new THREE.Mesh(g,innerM[i%innerM.length]));
 grp.visible=false;scene.add(grp);
 cells.push({i,dir,grp,f:false,t:0});
}
const grid=new THREE.LineSegments(new THREE.EdgesGeometry(cg),new THREE.LineBasicMaterial({color:0xfff1e0,transparent:true,opacity:.14,depthWrite:false}));
grid.scale.setScalar(RS+.05);scene.add(grid);
const cellOf=d=>{let bi=0,bd=-2;for(let i=0;i<NC;i++){const x=cells[i].dir.dot(d);if(x>bd){bd=x;bi=i}}return bi};

// ---------- world layout ----------
const occ=[],COL=[],TH=[],BB=[],flames=[];
function freeDir(sep,ok){for(let k=0;k<800;k++){const d=randDir();if(Math.abs(d.y)>.86)continue;if(ok&&!ok(d))continue;if(occ.every(o=>d.angleTo(o.d)>o.r+sep))return d}return null}
const shelterDir=new V3(.2,.3,1).normalize();
flat(shelterDir,.12*A,Math.max(Hraw(shelterDir),.25));occ.push({d:shelterDir,r:.13*A});

const CORPS=[{b:'HELIOCORP',n:'HelioCorp',bg:'#ffc72c',fg:'#2a1200'},{b:'OMNIMART',n:'OmniMart',bg:'#e3402f',fg:'#fff6e8'}];
const winTex=canv(64,128,g=>{g.fillStyle='#fff';g.fillRect(0,0,64,128);g.fillStyle='#4e423c';for(let y=8;y<128;y+=16)for(let x=6;x<64;x+=16)if(hsh(x,y,3)>-.6)g.fillRect(x,y,9,9)});
const bMats=[0xbfa98f,0xa08b78,0x857266,0xcdbba3,0x8f7f74].map(c=>new THREE.MeshLambertMaterial({color:c,map:winTex}));
const cities=[];
for(let c=0;c<5;c++){const d=freeDir(.5,d=>Hraw(d)>-.4);if(!d)continue;const h0=Math.max(Hraw(d),.3);flat(d,.22*A,h0);occ.push({d,r:.22*A});cities.push({d,h0})}
const towerM=new THREE.MeshLambertMaterial({color:0x40373a,map:winTex});
cities.forEach((ct,ci)=>{
 const corp=CORPS[ci];let vent=null;
 if(corp){
  const tw=new THREE.Mesh(new THREE.BoxGeometry(5,26,5).translate(0,13,0),towerM);orient(tw,ct.d,rnd()*TAU,R+ct.h0-.5);scene.add(tw);
  const tex=canv(512,200,(g,w,h)=>{g.fillStyle=corp.bg;g.fillRect(0,0,w,h);g.fillStyle=corp.fg;g.textAlign='center';g.font='900 110px Impact, "Arial Black", sans-serif';g.fillText(corp.b,w/2,145,w-30)});
  const sign=new THREE.Mesh(new THREE.BoxGeometry(5.8,2.4,5.8).translate(0,24,0),new THREE.MeshLambertMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:.5}));
  sign.quaternion.copy(tw.quaternion);sign.position.copy(tw.position);scene.add(sign);
  COL.push({d:ct.d,r:3.7/R,top:ct.h0+26});
  vent=offDir(ct.d,.14*A,0);
  const ch=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.5,4,14).translate(0,1.6,0),new THREE.MeshLambertMaterial({color:0x4b4442}));orient(ch,vent,0,R+ct.h0);scene.add(ch);
  const glow=new THREE.Mesh(new THREE.CircleGeometry(1,16).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xff7a2a}));orient(glow,vent,0,R+ct.h0+3.62);scene.add(glow);
  COL.push({d:vent,r:1.6/R,top:ct.h0+4});
  TH.push({dir:vent,type:'vent',base:2.8,rad:.065,name:corp.n+' exhaust vent'});
 }
 for(let k=0;k<10;k++){
  const bd=offDir(ct.d,(rnd()-.5)*.26*A,(rnd()-.5)*.26*A);
  if(corp&&(bd.angleTo(ct.d)<.08*A||bd.angleTo(vent)<.07*A))continue;
  const w=1.6+rnd()*2.4,dp=1.6+rnd()*2.4,h=2+rnd()*rnd()*10;
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,dp).translate(0,h/2,0),bMats[k%bMats.length]);
  orient(m,bd,rnd()*TAU,R+ct.h0-.5);m.rotateX((rnd()-.5)*.08);scene.add(m);
  COL.push({d:bd,r:Math.hypot(w,dp)*.5/R,top:ct.h0-.5+h});
 }
});
// open-air thermals
const firstT=offDir(shelterDir,.42*A,.04*A);
for(let k=0;k<10;k++){
 const d=k===0?firstT:freeDir(.3,d=>Hraw(d)>-.3);if(!d)continue;
 const type=k%3===2?'tire':'lot',rad=(type==='lot'?.085:.075)*A;
 flat(d,rad*1.5,Math.max(Hraw(d),0));occ.push({d,r:rad*1.6});
 TH.push({dir:d,type,base:type==='lot'?4:3.4,rad,name:type==='lot'?'Asphalt lot':'Tire fire'});
}
// billboards
const bbPostG=new THREE.CylinderGeometry(.13,.15,4.6,6).translate(0,1.8,0),bbFrameG=new THREE.BoxGeometry(4.3,2.3,.12),bbPlaneG=new THREE.PlaneGeometry(4,2);
function billboard(d,ad){
 const g=new THREE.Group();
 [-1.5,1.5].forEach(x=>{const p=new THREE.Mesh(bbPostG,postM);p.position.x=x;g.add(p)});
 const fr=new THREE.Mesh(bbFrameG,frameM);fr.position.y=4.4;g.add(fr);
 const front=new THREE.Mesh(bbPlaneG,ad.mat);front.position.set(0,4.4,.07);
 const back=new THREE.Mesh(bbPlaneG,foilM);back.position.set(0,4.4,-.07);back.rotation.y=Math.PI;
 g.add(front,back);orient(g,d,rnd()*TAU,R+H(d)-.3);scene.add(g);
 occ.push({d,r:.035*A});BB.push({d,ad,front,back,torn:false,t:0,pop:1});
}
[offDir(shelterDir,.16*A,.05*A),offDir(shelterDir,-.12*A,.15*A),offDir(shelterDir,.05*A,-.2*A)].forEach((d,i)=>billboard(d,ADS[i]));
for(let k=0;k<37;k++){const d=freeDir(.05*A,d=>Hraw(d)>-.15);if(d)billboard(d,ADS[(k+3)%ADS.length])}
// two more places to cool off, out in the open: a dead overpass and a Coolr shade stop whose paywall broke
const SHADE=[{d:shelterDir,r:3.6,name:'Shelter'}];
const signTex=(w,h,bg,fg,l1,l2)=>canv(w,h,(g,W,Hh)=>{g.fillStyle=bg;g.fillRect(0,0,W,Hh);g.fillStyle=fg;g.textAlign='center';
 g.font='900 '+(Hh*.42|0)+'px Impact, "Arial Black", sans-serif';g.fillText(l1,W/2,Hh*.52,W-20);g.font='700 '+(Hh*.2|0)+'px Arial, sans-serif';g.fillText(l2,W/2,Hh*.85,W-24)});
const shadeSpot=()=>freeDir(.1,d=>Hraw(d)>0&&SHADE.every(s=>d.angleTo(s.d)>1.25));
{const d=shadeSpot();if(d){
 const h0=Math.max(Hraw(d),.3);flat(d,.1*A,h0);occ.push({d,r:.11*A});
 const g=new THREE.Group(),conc=new THREE.MeshLambertMaterial({color:0x8b8580}),pG=new THREE.BoxGeometry(.8,5.5,.8).translate(0,2.75,0);
 [[-3.4,-1.6],[3.4,-1.6],[-3.4,1.6],[3.4,1.6]].forEach(([x,z])=>{const m=new THREE.Mesh(pG,conc);m.position.set(x,0,z);g.add(m)});
 const deck=new THREE.Mesh(new THREE.BoxGeometry(9.5,.7,5.2),conc);deck.position.y=5.85;g.add(deck);
 [-2.4,2.4].forEach(z=>{const w=new THREE.Mesh(new THREE.BoxGeometry(9.5,.5,.16),darkM);w.position.set(0,6.45,z);g.add(w)});
 const st=signTex(256,96,'#1f5e3a','#f2f2e6','SKYWAY 9','TOLL: 3 LITRES OF WATER');
 const sm=new THREE.MeshLambertMaterial({map:st,emissive:0xffffff,emissiveMap:st,emissiveIntensity:.35}),sg=new THREE.Mesh(new THREE.BoxGeometry(3,1.1,.06),[darkM,darkM,darkM,darkM,sm,sm]);sg.position.set(0,4.95,2.62);g.add(sg);
 g.add(new THREE.Mesh(new THREE.BoxGeometry(1.4,.5,.9).translate(1.3,.25,-.5),new THREE.MeshLambertMaterial({color:0x5a3a2a})));
 orient(g,d,rnd()*TAU,R+h0-.1);scene.add(g);g.updateMatrixWorld(true);
 [[-3.4,-1.6],[3.4,-1.6],[-3.4,1.6],[3.4,1.6]].forEach(([x,z])=>COL.push({d:g.localToWorld(new V3(x,0,z)).normalize(),r:.6/R,top:h0+6}));
 SHADE.push({d,r:3.4,name:'Overpass'})}}
{const d=shadeSpot();if(d){
 const h0=Math.max(Hraw(d),.3);flat(d,.08*A,h0);occ.push({d,r:.09*A});
 const g=new THREE.Group(),pole=new THREE.CylinderGeometry(.09,.09,3,6).translate(0,1.5,0);
 const wall=new THREE.Mesh(new THREE.BoxGeometry(4.6,2.6,.14),[edgeM,edgeM,edgeM,edgeM,ADS[3].mat,edgeM]);wall.position.set(0,1.5,-1.3);g.add(wall);
 [[-2.2,1.3],[2.2,1.3]].forEach(([x,z])=>{const m=new THREE.Mesh(pole,postM);m.position.set(x,0,z);g.add(m)});
 const roof=new THREE.Mesh(new THREE.BoxGeometry(5,.12,3.2),[edgeM,edgeM,foilM,ADS[3].back,edgeM,edgeM]);roof.position.set(0,3,0);roof.rotation.x=-.06;g.add(roof);
 const bench=new THREE.Mesh(new THREE.BoxGeometry(3.4,.14,.6),new THREE.MeshLambertMaterial({color:0x2f7fe0}));bench.position.set(0,.55,-.8);g.add(bench);
 const st=signTex(256,80,'#ffffff','#2f7fe0','COOLR SHADE STOP','PAYWALL BROKEN · FREE TODAY');
 const sm=new THREE.MeshLambertMaterial({map:st,emissive:0xffffff,emissiveMap:st,emissiveIntensity:.35}),sg=new THREE.Mesh(new THREE.BoxGeometry(3.2,1,.06),[edgeM,edgeM,edgeM,edgeM,sm,sm]);sg.position.set(0,3.62,1.25);g.add(sg);
 const sp=new THREE.Mesh(new THREE.CylinderGeometry(.04,.04,.6,4).translate(0,3.3,0),postM);sp.position.z=1.25;g.add(sp);
 orient(g,d,rnd()*TAU,R+h0-.05);scene.add(g);
 SHADE.push({d,r:2.6,name:'Shade stop'})}}

// ---------- planet ----------
const pg=new THREE.IcosahedronGeometry(1,24),pa=pg.attributes.position,NV=pa.count;
const vc=new Uint16Array(NV*3),sc=new Float32Array(NV*3),lc=new Float32Array(NV*3),life=new Float32Array(NV),col=new Float32Array(NV*3);
const SC=[[.82,.63,.46],[.68,.29,.13],[.36,.17,.12]],LC=[[.5,.62,.34],[.34,.6,.25],[.44,.47,.37]];
{const tv=new V3();
for(let i=0;i<NV;i++){
 tv.fromBufferAttribute(pa,i).normalize();
 const h=H(tv);pa.setXYZ(i,tv.x*(R+h),tv.y*(R+h),tv.z*(R+h));
 let b0=-2,b1=-2,b2=-2,i0=0,i1=0,i2=0;
 for(let c=0;c<NC;c++){const x=cells[c].dir.dot(tv);if(x>b2){if(x>b1){b2=b1;i2=i1;if(x>b0){b1=b0;i1=i0;b0=x;i0=c}else{b1=x;i1=c}}else{b2=x;i2=c}}}
 vc[i*3]=i0;vc[i*3+1]=i1;vc[i*3+2]=i2;
 const lo=1-sstep(-1.1,-.4,h),hi=sstep(.9,1.6,h),mi=Math.max(0,1-lo-hi),j=1+hsh(i/3|0,7,3)*.07;
 for(let k=0;k<3;k++){sc[i*3+k]=(SC[0][k]*lo+SC[1][k]*mi+SC[2][k]*hi)*j;lc[i*3+k]=(LC[0][k]*lo+LC[1][k]*mi+LC[2][k]*hi)*j}
}}
pg.setAttribute('color',new THREE.BufferAttribute(col,3));pg.computeVertexNormals();
scene.add(new THREE.Mesh(pg,new THREE.MeshLambertMaterial({vertexColors:true})));
let wl=-4;
const water=new THREE.Mesh(new THREE.SphereGeometry(1,72,36),new THREE.MeshPhongMaterial({color:0x2b86a8,specular:0xbfeaff,shininess:70,transparent:true,opacity:.84}));
water.scale.setScalar(R+wl);scene.add(water);

// ---------- thermals ----------
const lotTex=canv(256,256,g=>{g.fillStyle='#2e2826';g.fillRect(0,0,256,256);g.strokeStyle='rgba(255,240,220,.55)';g.lineWidth=4;for(let x=20;x<240;x+=30){g.beginPath();g.moveTo(x,34);g.lineTo(x,104);g.moveTo(x,152);g.lineTo(x,222);g.stroke()}});
const colTex=canv(4,128,g=>{const r=g.createLinearGradient(0,0,0,128);r.addColorStop(0,'rgba(255,110,40,0)');r.addColorStop(1,'rgba(255,110,40,.75)');g.fillStyle=r;g.fillRect(0,0,4,128)});
const tireG=new THREE.TorusGeometry(.5,.22,6,12).rotateX(Math.PI/2),flameG=new THREE.ConeGeometry(.45,1.7,6).translate(0,.85,0),flameM=new THREE.MeshBasicMaterial({color:0xff8a2a});
TH.forEach(t=>{
 t.h=H(t.dir);[t.e1,t.e2]=tangents(t.dir);t.S=0;
 const L=RS-R-t.h,cm=new THREE.Mesh(new THREE.CylinderGeometry(t.rad*RS*.85,t.rad*(R+t.h)*.85,L,24,1,true).translate(0,L/2,0),
  new THREE.MeshBasicMaterial({map:colTex,transparent:true,opacity:.5,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));
 orient(cm,t.dir,0,R+t.h);scene.add(cm);t.col=cm;
 if(t.type!=='vent'){
  const dc=new THREE.Mesh(new THREE.CircleGeometry(t.rad*R*1.05,28).rotateX(-Math.PI/2),t.type==='lot'?new THREE.MeshLambertMaterial({map:lotTex}):darkM);
  orient(dc,t.dir,rnd()*TAU,R+t.h+.06);scene.add(dc);
 }
 if(t.type==='tire')for(let k=0;k<6;k++){
  const d=offDir(t.dir,(rnd()-.5)*.06*A,(rnd()-.5)*.06*A),tr=new THREE.Mesh(tireG,darkM);orient(tr,d,0,R+t.h+.25);scene.add(tr);
  const f=new THREE.Mesh(flameG,flameM);orient(f,d,0,R+t.h+.3);scene.add(f);flames.push(f);
 }
});
const NPT=48,PT=[];TH.forEach(t=>{for(let k=0;k<NPT;k++)PT.push({t,a:rnd(),x:rnd()*2-1,y:rnd()*2-1,s:.6+rnd()*.8})});
const ptPos=new Float32Array(PT.length*3),ptCol=new Float32Array(PT.length*3),ptG=new THREE.BufferGeometry();
ptG.setAttribute('position',new THREE.BufferAttribute(ptPos,3));ptG.setAttribute('color',new THREE.BufferAttribute(ptCol,3));
const pts=new THREE.Points(ptG,new THREE.PointsMaterial({size:.9,map:radTex([[0,'rgba(255,255,255,1)'],[1,'rgba(255,255,255,0)']]),vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));
pts.frustumCulled=false;scene.add(pts);

// ---------- shelter ----------
{const g=new THREE.Group(),pG=new THREE.CylinderGeometry(.12,.12,3.5,6).translate(0,1.7,0);
 [[-2.4,-2.4],[2.4,-2.4],[-2.4,2.4],[2.4,2.4]].forEach(([x,z])=>{const m=new THREE.Mesh(pG,postM);m.position.set(x,0,z);g.add(m)});
 const roof=new THREE.Mesh(new THREE.BoxGeometry(6,.14,6),[edgeM,edgeM,foilM,ADS[3].back,edgeM,edgeM]);roof.position.y=3.45;g.add(roof);
 const bar=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1.1,12),new THREE.MeshLambertMaterial({color:0x2f6f8f}));bar.position.set(1.5,.55,-1.4);g.add(bar);
 orient(g,shelterDir,.4,R+H(shelterDir)-.05);scene.add(g)}

// ---------- trees ----------
const TR=[];
for(let k=0;k<3200&&TR.length<820;k++){const d=randDir(),h=H(d);if(h<-.25)continue;if(occ.some(o=>d.angleTo(o.d)<o.r+.015*A))continue;
 TR.push({d,h,c:cellOf(d),g:0,s:.7+rnd()*.7,q:new THREE.Quaternion().setFromUnitVectors(Y,d).multiply(_q2.setFromAxisAngle(Y,rnd()*TAU))})}
const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.1,.18,1.5,5).translate(0,.75,0),new THREE.MeshLambertMaterial({color:0x33221a}),TR.length);
const leaves=new THREE.InstancedMesh(new THREE.ConeGeometry(.95,2.4,6).translate(0,2.3,0),new THREE.MeshLambertMaterial({color:0x3f8f3a}),TR.length);
TR.forEach((t,i)=>{_v.copy(t.d).multiplyScalar(R+t.h-.1);_m.compose(_v,t.q,_s.setScalar(t.s));trunks.setMatrixAt(i,_m);_m.compose(_v,t.q,_s.setScalar(.001));leaves.setMatrixAt(i,_m)});
scene.add(trunks,leaves);

// ---------- player: a scavenger in a foil poncho, orange goggles, a red bandana and a clip-on fan ----------
const PM=new THREE.Group();
{const skin=new THREE.MeshLambertMaterial({color:0xc98b62}),suit=new THREE.MeshLambertMaterial({color:0x3b3346}),
  boot=new THREE.MeshLambertMaterial({color:0x6b4426}),red=new THREE.MeshLambertMaterial({color:0xd9432b}),
  foil=new THREE.MeshPhongMaterial({color:0xd2dae3,specular:0xffffff,shininess:120,side:THREE.DoubleSide}),
  lens=new THREE.MeshBasicMaterial({color:0xffa53a}),yel=new THREE.MeshLambertMaterial({color:0xffc72c});
 const add=(p,g,m,x,y,z)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o};
 // legs and boots, pivoting at the hip
 PM.legs=[-.14,.14].map(x=>{const l=new THREE.Group();l.position.set(x,.72,0);PM.add(l);
  add(l,new THREE.CylinderGeometry(.1,.09,.56,7),suit,0,-.28,0);add(l,new THREE.BoxGeometry(.2,.16,.32),boot,0,-.62,.04);return l});
 // the poncho, with a HelioCorp patch stitched on
 PM.poncho=new THREE.Group();PM.poncho.position.y=1.66;PM.add(PM.poncho);
 add(PM.poncho,new THREE.CylinderGeometry(.2,.62,1.05,12,1,true),foil,0,-.52,0);
 add(PM.poncho,new THREE.BoxGeometry(.28,.2,.02),yel,0,-.6,.45).rotation.x=-.38;
 // arms in foil sleeves, pivoting at the shoulder
 PM.arms=[-1,1].map(s=>{const a=new THREE.Group();a.position.set(s*.33,1.56,0);a.rotation.z=s*.16;PM.add(a);
  add(a,new THREE.CylinderGeometry(.09,.13,.58,8),foil,0,-.29,0);add(a,new THREE.SphereGeometry(.085,8,6),skin,0,-.62,0);return a});
 // head: face, hood, goggles, bandana
 add(PM,new THREE.SphereGeometry(.25,14,10),skin,0,1.9,0);
 add(PM,new THREE.SphereGeometry(.3,16,10,Math.PI*.8,Math.PI*1.4,0,Math.PI*.62),foil,0,1.92,-.02);
 const gg=new THREE.CylinderGeometry(.075,.075,.07,12).rotateX(Math.PI/2);
 add(PM,gg,lens,-.1,1.95,.215);add(PM,gg,lens,.1,1.95,.215);
 add(PM,new THREE.TorusGeometry(.255,.022,5,20).rotateX(Math.PI/2),darkM,0,1.95,0);
 add(PM,new THREE.SphereGeometry(.262,14,6,Math.PI/2-1,2,Math.PI*.52,Math.PI*.3),red,0,1.9,0);
 add(PM,new THREE.TorusGeometry(.19,.06,6,14).rotateX(Math.PI/2),red,0,1.68,0);
 // clip-on fan on the hood: it spins faster as you heat up
 add(PM,new THREE.CylinderGeometry(.018,.018,.12,5),darkM,0,2.24,0);
 PM.fan=new THREE.Group();PM.fan.position.y=2.31;PM.add(PM.fan);
 const bl=new THREE.BoxGeometry(.17,.012,.065).translate(.095,0,0);
 for(let k=0;k<3;k++)add(PM.fan,bl,yel,0,0,0).rotation.y=k*TAU/3;
 add(PM.fan,new THREE.SphereGeometry(.035,8,6),darkM,0,0,0);
 // pack frame with a roll of foil, and the stack of sheets you carry
 const pack=new THREE.MeshLambertMaterial({color:0x7d6b43});
 add(PM,new THREE.BoxGeometry(.5,.66,.22),pack,0,1.2,-.5);add(PM,new THREE.BoxGeometry(.4,.22,.08),pack,0,1.02,-.64);
 add(PM,new THREE.CylinderGeometry(.11,.11,.46,10).rotateZ(Math.PI/2),foil,0,1.6,-.58);
 PM.stack=add(PM,new THREE.BoxGeometry(.74,1,.12).translate(0,.5,0),foilM,0,.8,-.66);
 const sh=add(PM,new THREE.CircleGeometry(.7,16).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:.28,depthWrite:false}),0,.05,0);sh.renderOrder=1;
}
PM.scale.setScalar(.8);scene.add(PM);
const P={p:offDir(shelterDir,0,.06*A),f:new V3(),r:R,heat:20,sheets:0,adj:0,walk:0,warned:false,step:0,beat:0,sw:1};
P.f.copy(tangents(P.p)[0]);

// ---------- panels ----------
const seamTex=canv(64,64,g=>{g.fillStyle='#eef2f6';g.fillRect(0,0,64,64);g.strokeStyle='#8f99a4';g.lineWidth=4;g.strokeRect(0,0,64,64)});
const panels=[],FL=[];
const W=n=>.8+.09*n,ratio=(S,n)=>.7*S/W(n),maxN=S=>Math.floor((.7*S/1.1-.8)/.09);
function panelMesh(n){
 const c=Math.ceil(Math.sqrt(n)),r=Math.ceil(n/c),t=seamTex.clone();t.needsUpdate=true;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(c,r);
 const top=new THREE.MeshPhongMaterial({map:t,specular:0xffffff,shininess:110});
 const m=new THREE.Mesh(new THREE.BoxGeometry(c*.95,.07,r*.75),[edgeM,edgeM,top,ADS[n%ADS.length].back,edgeM,edgeM]);m.userData.top=top;scene.add(m);return m;
}
const flashTex=radTex([[0,'rgba(255,255,255,1)'],[.4,'rgba(220,235,255,.5)'],[1,'rgba(220,235,255,0)']]);
function flash(p){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:flashTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));s.position.copy(p);scene.add(s);FL.push({s,t:0})}

// ---------- life on the ground: tumbleweeds while it is dry, birds once it heals, flying foil, sweat ----------
function mergeG(gs){const p=[],n=[],ix=[];let o=0;
 for(const g of gs){const a=g.attributes.position,b=g.attributes.normal;for(let i=0;i<a.count;i++){p.push(a.getX(i),a.getY(i),a.getZ(i));n.push(b.getX(i),b.getY(i),b.getZ(i))}for(const k of g.index.array)ix.push(k+o);o+=a.count}
 const m=new THREE.BufferGeometry();m.setAttribute('position',new THREE.Float32BufferAttribute(p,3));m.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));m.setIndex(ix);return m}
const twG=mergeG([0,1,2,3,4,5,6].map(()=>new THREE.TorusGeometry(.38+Math.random()*.16,.03,3,11).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.random()*TAU,Math.random()*TAU,Math.random()*TAU)))));
const twM=new THREE.MeshLambertMaterial({color:0x9c7650}),TW=[];
for(let i=0;i<14;i++){const m=new THREE.Mesh(twG,twM);m.visible=false;scene.add(m);TW.push({m,d:new V3(0,1,0),hd:new V3(1,0,0),q:new THREE.Quaternion(),s:0,r:.48+Math.random()*.14,ph:Math.random()*TAU,on:false,ct:0,c:0})}
function twSpawn(t){const a=Math.random()*TAU,dd=(14+Math.random()*40)/R;t.d.copy(offDir(P.p,Math.cos(a)*dd,Math.sin(a)*dd));
 const[e1,e2]=tangents(t.d),b=Math.random()*TAU;t.hd.copy(e1).multiplyScalar(Math.cos(b)).addScaledVector(e2,Math.sin(b));t.s=0;t.ct=0}
function updTumble(dt){
 const want=Math.round(TW.length*(1-sstep(.25,.75,cov)));
 TW.forEach((t,i)=>{
  if(!t.on){if(i>=want)return;twSpawn(t);t.on=true;t.m.visible=true}
  const up=t.d;
  if((t.ct-=dt)<=0){t.ct=.5;t.c=cellOf(up)}
  const ok=i<want&&!FA[t.c]&&H(up)>wl+.15&&up.angleTo(P.p)*R<80;
  t.s=clamp(t.s+(ok?1.5:-1.2)*dt,0,1);
  if(!ok&&t.s<=0){t.on=false;t.m.visible=false;return}
  const sp=(2.2+1.6*Math.sin(clock*.6+t.ph)+.8*Math.sin(clock*1.7+t.ph*2))*t.s;
  _q.setFromAxisAngle(up,Math.sin(clock*.35+t.ph)*.5*dt);t.hd.applyQuaternion(_q);
  // they bounce off you
  if(started&&up.angleTo(P.p)*R<1.5){_v.copy(up).sub(P.p);_v.addScaledVector(up,-_v.dot(up));if(_v.lengthSq()>1e-9&&t.hd.dot(_v)<0){t.hd.reflect(_v.normalize());SND.bump()}}
  _x.crossVectors(up,t.hd).normalize();
  _q.setFromAxisAngle(_x,sp*dt/R);up.applyQuaternion(_q).normalize();t.hd.applyQuaternion(_q);t.hd.addScaledVector(up,-t.hd.dot(up)).normalize();
  _q.setFromAxisAngle(_x,sp*dt/t.r);t.q.premultiply(_q);
  const hop=Math.abs(Math.sin(clock*2.6+t.ph))*.45*Math.min(1,sp/2.5);
  t.m.position.copy(up).multiplyScalar(R+Math.max(H(up),wl)+t.r*t.s+hop);t.m.quaternion.copy(t.q);t.m.scale.setScalar(Math.max(.001,t.s));
 });
}
const birdM=new THREE.MeshLambertMaterial({color:0x2c2422,side:THREE.DoubleSide}),wingG=new THREE.BufferGeometry();
wingG.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.12,.6,0,-.1,.12,0,-.28],3));wingG.computeVertexNormals();
const BIRDS=[],flock=new V3(0,1,0);let chirpT=3;
for(let i=0;i<9;i++){const g=new THREE.Group(),l=new THREE.Mesh(wingG,birdM),r=new THREE.Mesh(wingG,birdM);r.scale.x=-1;g.add(l,r);g.visible=false;scene.add(g);
 BIRDS.push({g,l,r,a:Math.random()*TAU,rad:7+Math.random()*11,h:6+Math.random()*6,sp:(.3+Math.random()*.25)*(Math.random()<.5?1:-1),ph:Math.random()*TAU,s:0})}
function updBirds(dt){
 const want=Math.round(BIRDS.length*sstep(.3,.75,cov));
 flock.lerp(P.p,Math.min(1,dt*.2)).normalize();
 const[e1,e2]=tangents(flock);
 BIRDS.forEach((b,i)=>{
  b.s=clamp(b.s+(i<want?.5:-.5)*dt,0,1);b.g.visible=b.s>.01;if(!b.g.visible)return;
  b.a+=b.sp*dt;const c=Math.cos(b.a),s=Math.sin(b.a),k=Math.sign(b.sp);
  const d=_v.copy(flock).addScaledVector(e1,c*b.rad/R).addScaledVector(e2,s*b.rad/R).normalize();
  const fw=_x.copy(e1).multiplyScalar(-s*k).addScaledVector(e2,c*k);fw.addScaledVector(d,-fw.dot(d)).normalize();
  b.g.position.copy(d).multiplyScalar(R+Math.max(H(d),wl)+b.h*b.s+Math.sin(clock*.8+b.ph)*.8);
  _m.makeBasis(_s.crossVectors(d,fw).normalize(),d,fw);b.g.quaternion.setFromRotationMatrix(_m);
  const f=Math.sin(clock*11+b.ph)*.55;b.l.rotation.z=f;b.r.rotation.z=-f;b.g.scale.setScalar(1.5*b.s+.001);
 });
 if(want&&started&&(chirpT-=dt)<=0){SND.chirp();chirpT=1.2+Math.random()*4*(1-cov)}
}
const FLY=[],flyG=new THREE.PlaneGeometry(1.2,.6),flyM=new THREE.MeshPhongMaterial({color:0xd5dde6,specular:0xffffff,shininess:120,side:THREE.DoubleSide});
function flyFrom(p){for(let k=0;k<3;k++){const m=new THREE.Mesh(flyG,flyM);m.position.copy(p);m.visible=false;scene.add(m);FLY.push({m,t:-k*.09,p0:p.clone(),ax:new V3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize()})}}
function updFly(dt){
 for(let i=FLY.length-1;i>=0;i--){const f=FLY[i];f.t+=dt;if(f.t<0)continue;f.m.visible=true;const k=clamp(f.t/.55,0,1),e=k*k*(3-2*k);
  _v.copy(PM.position).addScaledVector(P.p,1.1);f.m.position.copy(f.p0).lerp(_v,e).addScaledVector(P.p,Math.sin(k*Math.PI)*1.8);
  f.m.rotateOnAxis(f.ax,dt*10);f.m.scale.setScalar(Math.max(.05,1-k*.8));if(k>=1){scene.remove(f.m);FLY.splice(i,1)}}
}
const DROPS=[],dropM=new THREE.SpriteMaterial({map:radTex([[0,'rgba(215,240,255,1)'],[.5,'rgba(190,225,255,.7)'],[1,'rgba(190,225,255,0)']]),transparent:true,depthWrite:false});
function drop(){const[e1,e2]=tangents(P.p),a=Math.random()*TAU,s=new THREE.Sprite(dropM);s.scale.setScalar(.16);
 s.position.copy(PM.position).addScaledVector(P.p,1.55).addScaledVector(e1,Math.cos(a)*.18).addScaledVector(e2,Math.sin(a)*.18);scene.add(s);
 DROPS.push({s,v:P.p.clone().multiplyScalar(1.4).addScaledVector(e1,Math.cos(a)*1.1).addScaledVector(e2,Math.sin(a)*1.1),up:P.p.clone(),t:0})}
function updDrops(dt){for(let i=DROPS.length-1;i>=0;i--){const d=DROPS[i];d.t+=dt;d.v.addScaledVector(d.up,-7*dt);d.s.position.addScaledVector(d.v,dt);if(d.t>.6){scene.remove(d.s);DROPS.splice(i,1)}}}

// ---------- state ----------
let started=false,paused=false,won=false,dead=false,deadT=0,clock=0,filled=0,cov=0,view='ground',vb=1,zoom=11,pitch=.35,dragYaw=0,acc=0,msI=0,firstSheets=true,ambT=0;
const stats={launch:0,faint:0,t0:0};
const phi=Math.atan2(shelterDir.z,shelterDir.x),th0=phi-1.3;
const K={};

function strength(t){if(t.type==='vent')return t.base*(1-.25*cov);const s=Math.max(0,t.dir.dot(sunDir));return t.base*(t.type==='tire'?.55+.45*s:.3+.7*s)*(1-.55*cov)}
function thermAt(d){let best=null;for(const t of TH){const a=d.angleTo(t.dir);if(a<t.rad){const pr=1-(a/t.rad)**2;if(!best||t.S*pr>best.t.S*best.prof)best={t,prof:pr}}}return best}
const nearAd=()=>{let b=null,bd=4.6;for(const a of BB){if(a.torn)continue;const d=P.p.angleTo(a.d)*R;if(d<bd){bd=d;b=a}}return b};
const nearLand=()=>{let b=null,bd=3.2;for(const p of panels){if(p.state!=='land')continue;const d=P.p.angleTo(p.dir)*R;if(d<bd){bd=d;b=p}}return b};
const nearShade=()=>{let b=SHADE[0],bd=1e9;for(const s of SHADE){const d=P.p.angleTo(s.d)*R;if(d<bd){bd=d;b=s}}return{s:b,d:bd}};
const inShade=()=>{const n=nearShade();return n.d<n.s.r?n.s:null};
const inShelter=()=>!!inShade();
function curSize(t){const a=clamp(maxN(t.S),1,P.sheets);return clamp(a+P.adj,1,P.sheets)}

function toast(msg,cls){const d=document.createElement('div');d.className='toast '+(cls||'');d.textContent=msg;const box=$('toasts');box.prepend(d);
 while(box.children.length>(isTouch?2:3))box.lastChild.remove();setTimeout(()=>d.classList.add('out'),3800);setTimeout(()=>d.remove(),4400)}

function act(){
 if(!started||dead)return;
 const lp=nearLand();
 if(lp){const take=Math.min(lp.n,CAP-P.sheets);if(!take){toast('Your pack is full.');return}
  P.sheets+=take;lp.n-=take;scene.remove(lp.mesh);lp.mesh.geometry.dispose();
  if(lp.n>0){lp.mesh=panelMesh(lp.n);lp.mesh.position.copy(lp.pos);lp.mesh.quaternion.setFromUnitVectors(Y,lp.dir)}else lp.state='done';
  SND.pick();toast(`Picked up ${take} sheet${take>1?'s':''}`);return}
 const bb=nearAd();
 if(bb){if(P.sheets>=CAP){toast('Your pack is full. Take it to an updraft.');return}
  const got=Math.min(NS,CAP-P.sheets);P.sheets+=got;bb.torn=true;bb.t=REGROW;bb.front.visible=bb.back.visible=false;
  flyFrom(_v.copy(bb.d).multiplyScalar(R+H(bb.d)+3.9));SND.tear();
  toast(`+${got} foil sheets from the ${bb.ad.n} ad`);
  if(firstSheets){firstSheets=false;setTimeout(()=>toast('Grab a few more, then follow the orange marker to an updraft.'),1600)}
 }
}
function release(){
 if(!started||dead)return;
 if(P.sheets<=0){toast('No foil to stitch. Tear down some ads first.');return}
 const th=thermAt(P.p);
 if(!th||th.prof<.2){toast('No updraft here. Look for a glowing column.');return}
 const n=curSize(th.t);P.sheets-=n;P.adj=0;stats.launch++;
 panels.push({n,pos:P.p.clone().multiplyScalar(P.r+2.6).addScaledVector(P.f,.4),vel:P.p.clone().multiplyScalar(2),mesh:panelMesh(n),state:'fly',st:0,stall:false,alt:0,ph:rnd()*TAU,dir:null});
 SND.launch();toast(`A panel of ${n} is riding the updraft.`);
}
// one button for everything: pick up, tear, or launch, whichever fits where you stand
function doAct(){
 if(!started||dead||paused)return;
 if(nearLand()||nearAd()){act();return}
 const th=thermAt(P.p);
 if(th&&th.prof>.2){release();return}
 toast(P.sheets?'No updraft here. Follow the orange marker.':'Nothing to tear here. Follow the yellow marker to an ad.');
}
function adj(dx){if(!started)return;const th=thermAt(P.p);if(!th||!P.sheets)return;const a=clamp(maxN(th.t.S),1,P.sheets);P.adj=clamp(a+P.adj+dx,1,P.sheets)-a;SND.click()}
function toggleView(){if(!started)return;view=view==='ground'?'orbit':'ground';const b=$('viewBtn');b.classList.toggle('on',view==='orbit');b.setAttribute('aria-pressed',String(view==='orbit'))}

const MS=[[.04,'HelioCorp: Unlicensed shade detected. Shade is a premium feature.','corp'],[.15,'Clouds over the dry lake. First rain in eleven years.','good'],[.33,'Something green is growing under the panels.','good'],[.5,'The birds are back.','good'],[.55,'OmniMart: The sky is now available in silver. You are welcome.','corp'],[.8,'Nights are cool enough to sleep outside again.','good']];
function milestones(){while(msI<MS.length&&cov>=MS[msI][0]){toast(MS[msI][1],MS[msI][2]);SND[MS[msI][2]]();msI++}}
function dock(pa){
 pa.state='done';
 const up=pa.pos.clone().normalize();
 const free=cells.filter(c=>!c.f).sort((a,b)=>b.dir.dot(up)-a.dir.dot(up)).slice(0,pa.n);
 free.forEach((c,i)=>{c.f=true;FA[c.i]=1;c.t=-i*.08;c.grp.visible=true;c.grp.scale.setScalar(.001)});
 filled+=free.length;cov=filled/NC;flash(up.multiplyScalar(RS));SND.dock(cov);
 toast(`+${free.length} sky cell${free.length>1?'s':''} · ${Math.round(cov*100)}% covered`,'good');
 milestones();
 if(filled>=NC&&!won){won=true;setTimeout(()=>{const m=Math.round((clock-stats.t0)/60);$('winStats').textContent=`${stats.launch} panel${stats.launch===1?'':'s'} launched in ${m<1?'under a minute':'about '+m+' minute'+(m===1?'':'s')}. Passed out ${stats.faint} time${stats.faint===1?'':'s'}.`;$('win').hidden=false;document.body.classList.add('paused');SND.win()},1800)}
}

function updPanels(dt){
 for(const pa of panels){
  if(pa.state!=='fly')continue;
  const r=pa.pos.length(),up=pa.pos.clone().divideScalar(r),gh=R+Math.max(H(up),wl);
  pa.alt=clamp((r-gh)/(RS-gh),0,1);
  let L=0,near=null,nd=9;
  for(const t of TH){const a=up.angleTo(t.dir);if(a<t.rad*2&&a<nd){nd=a;near=t}if(a<t.rad&&!pa.stall)L=Math.max(L,t.S*(1-(a/t.rad)**2)*(1-.3*pa.alt)/W(pa.n))}
  const vUp=pa.vel.dot(up),aUp=G*(L-1)-1.6*vUp;
  const aT=new V3().crossVectors(Y,up).multiplyScalar(1.3).sub(pa.vel.clone().addScaledVector(up,-vUp)).multiplyScalar(.6);
  if(near&&!pa.stall){const to=near.dir.clone().multiplyScalar(r).sub(pa.pos);to.addScaledVector(up,-to.dot(up));aT.addScaledVector(to,1.4*near.S)}
  pa.vel.addScaledVector(up,aUp*dt).addScaledVector(aT,dt);pa.pos.addScaledVector(pa.vel,dt);
  if(pa.alt>.04&&vUp<.35&&!pa.stall){pa.st+=dt;if(pa.st>3){pa.stall=true;SND.stall();toast('A panel stalled and is drifting back down. Use fewer sheets.')}}else pa.st=Math.max(0,pa.st-dt*.5);
  if(r>=RS-1.2){dock(pa);continue}
  if(r<=gh+.1&&vUp<0){pa.state='land';pa.dir=up.clone();pa.pos.copy(up).multiplyScalar(gh+.06);pa.vel.set(0,0,0);pa.mesh.position.copy(pa.pos);pa.mesh.quaternion.setFromUnitVectors(Y,up);toast(`A panel of ${pa.n} landed. Walk over to pick it up.`);continue}
  pa.mesh.position.copy(pa.pos);pa.mesh.quaternion.setFromUnitVectors(Y,up);
  _e.set(Math.sin(clock*1.7+pa.ph)*.25,clock*.4+pa.ph,Math.cos(clock*1.3+pa.ph)*.25);pa.mesh.quaternion.multiply(_q2.setFromEuler(_e));
 }
 for(let i=panels.length-1;i>=0;i--)if(panels[i].state==='done'){const m=panels[i].mesh;scene.remove(m);m.geometry.dispose();m.userData.top.map.dispose();m.userData.top.dispose();panels.splice(i,1)}
}

function updPts(dt){
 for(let i=0;i<PT.length;i++){
  const p=PT[i],t=p.t;p.a+=dt*(.03+.05*t.S)*p.s;if(p.a>1){p.a=0;p.x=rnd()*2-1;p.y=rnd()*2-1}
  const r=R+t.h+p.a*(RS-R-t.h),sp=t.rad*r*.8,x=p.x*sp+Math.sin(clock*2+i)*.3,y=p.y*sp;
  ptPos[i*3]=t.dir.x*r+t.e1.x*x+t.e2.x*y;ptPos[i*3+1]=t.dir.y*r+t.e1.y*x+t.e2.y*y;ptPos[i*3+2]=t.dir.z*r+t.e1.z*x+t.e2.z*y;
  const k=clamp(t.S/4,0,1)*(1-p.a)*Math.min(1,p.a*8);ptCol[i*3]=k*.85;ptCol[i*3+1]=k*.42;ptCol[i*3+2]=k*.16;
 }
 ptG.attributes.position.needsUpdate=true;ptG.attributes.color.needsUpdate=true;
}

function recolor(dt){
 const k=Math.min(1,dt*1.2);
 for(let i=0;i<NV;i++){
  const tgt=clamp(.95*cov+.55*(FA[vc[i*3]]*.6+FA[vc[i*3+1]]*.25+FA[vc[i*3+2]]*.15)-.04,0,1);
  const L=life[i]+=(tgt-life[i])*k;
  for(let j=i*3;j<i*3+3;j++)col[j]=sc[j]+(lc[j]-sc[j])*L;
 }
 pg.attributes.color.needsUpdate=true;
}
function updTrees(dt){
 const k=Math.min(1,dt*.8);let ch=false;
 TR.forEach((t,i)=>{const life=clamp(.95*cov+.55*FA[t.c]-.04,0,1),tg=sstep(.3,.7,life);if(Math.abs(tg-t.g)<.002)return;
  t.g+=(tg-t.g)*k;ch=true;_v.copy(t.d).multiplyScalar(R+t.h-.1);_m.compose(_v,t.q,_s.setScalar(Math.max(.001,t.g*t.s)));leaves.setMatrixAt(i,_m)});
 if(ch)leaves.instanceMatrix.needsUpdate=true;
}

function updPlayer(dt){
 // keyboard, or the touch stick: sideways turns, up walks, all the way up runs
 const jOn=JOY.id!==null,jx=jOn?JOY.x:0,jy=jOn?JOY.y:0,tx=Math.abs(jx)>.12?Math.sign(jx)*(Math.abs(jx)-.12)/.88:0;
 const yaw=((K.left?1:0)-(K.right?1:0)-tx)*2.3*dt+dragYaw;dragYaw=0;
 if(yaw){_q.setFromAxisAngle(P.p,yaw);P.f.applyQuaternion(_q)}
 let mv=(K.up?1:0)-(K.down?.6:0);if(jOn)mv=jy>.2?Math.min(1,(jy-.1)/.75):jy<-.35?-.6:0;
 const run=K.run||(jOn&&jy>.88),gh0=H(P.p),inWater=gh0<wl-.5,sp=(run?13:8)*(inWater?.55:1)*(1-.35*sstep(70,100,P.heat));
 if(mv){_x.crossVectors(P.p,P.f).normalize();_q.setFromAxisAngle(_x,mv*sp*dt/R);P.p.applyQuaternion(_q);P.f.applyQuaternion(_q);P.walk+=dt*sp*1.1*Math.sign(mv)}
 for(const b of COL){const a=P.p.angleTo(b.d);if(a<b.r&&a>1e-5){_x.crossVectors(b.d,P.p).normalize();_q.setFromAxisAngle(_x,b.r-a);P.p.applyQuaternion(_q);P.f.applyQuaternion(_q)}}
 P.p.normalize();P.f.addScaledVector(P.p,-P.f.dot(P.p)).normalize();
 const gh=H(P.p);P.r=R+Math.max(gh,wl-1.1);
 // heat
 const local=Math.max(0,P.p.dot(sunDir))*(1-.7*FA[cellOf(P.p)])*(1-.45*cov);
 let rate=local>.15?(6.5*local-1.15)*(run&&mv?1.4:1):-5;
 if(inShade())rate=-14;if(gh<wl-.5)rate=Math.min(rate,-9);
 P.heat=clamp(P.heat+rate*dt,0,100);
 if(P.heat>72&&!P.warned){P.warned=true;toast('Overheating, you are slowing down. Get to shade, water or the night side.')}
 if(P.heat<40)P.warned=false;
 if(P.heat>=100){dead=true;deadT=0;stats.faint++;$('fade').style.opacity=1;SND.faint()}
 // footsteps, and a heartbeat when you are close to passing out
 const st=Math.floor(P.walk/Math.PI);if(st!==P.step){P.step=st;if(mv&&dt)SND.step(inWater)}
 if(P.heat>75&&dt){if((P.beat-=dt)<=0){SND.beat();P.beat=lerp(1.1,.5,(P.heat-75)/25)}}else P.beat=0;
 PM.position.copy(P.p).multiplyScalar(P.r);
 _m.makeBasis(_x.crossVectors(P.p,P.f),P.p,P.f);PM.quaternion.setFromRotationMatrix(_m);
 const sw=mv?Math.sin(P.walk)*.7:0;
 PM.legs[0].rotation.x=lerp(PM.legs[0].rotation.x,sw,.3);PM.legs[1].rotation.x=lerp(PM.legs[1].rotation.x,-sw,.3);
 PM.arms[0].rotation.x=lerp(PM.arms[0].rotation.x,-sw*.8,.3);PM.arms[1].rotation.x=lerp(PM.arms[1].rotation.x,sw*.8,.3);
 // fan your face when it is hot and you stand still; sweat; the clip-on fan; the poncho in the wind
 if(P.heat>65&&!mv)PM.arms[1].rotation.x=lerp(PM.arms[1].rotation.x,-2.3+Math.sin(clock*16)*.4,.35);
 PM.fan.rotation.y+=dt*(5+P.heat*.3);
 PM.poncho.rotation.z=(mv?Math.sin(P.walk)*.06:0)+Math.sin(clock*2.7)*.03;
 if(P.heat>55&&dt){P.sw-=dt*(P.heat-50)/14;if(P.sw<=0){P.sw=1;drop()}}
 PM.stack.visible=P.sheets>0;PM.stack.scale.y=Math.max(.02,P.sheets*.06);
}

const camPos=new V3(0,70/A,200/A),camLook=new V3(),camUp=new V3(0,1,0);
function updCam(dt){
 let tp,tl,tu;
 if(!started){const a=Math.atan2(sunDir.z,sunDir.x)+.95;tp=new V3(Math.cos(a)*200/A,55/A,Math.sin(a)*200/A);tl=innerWidth>=1000?_x.subVectors(new V3(),tp).normalize().cross(Y).normalize().multiplyScalar(-60/A):new V3();tu=Y}
 else if(view==='ground'){const b=P.p.clone().multiplyScalar(P.r);tp=b.clone().addScaledVector(P.p,1.7+zoom*pitch).addScaledVector(P.f,-zoom);tl=b.clone().addScaledVector(P.p,1.8).addScaledVector(P.f,4);tu=P.p}
 else{tp=P.p.clone().multiplyScalar(185/A).addScaledVector(P.f,-55/A);tl=new V3();tu=P.f}
 const k=1-Math.exp(-dt*(started&&view==='ground'&&vb<.05?7:2.5));
 camPos.lerp(tp,k);camLook.lerp(tl,k);camUp.lerp(tu,k).normalize();
 const cd=camPos.clone().normalize();let minR=R+Math.max(H(cd),wl)+1.2;
 for(const b of COL)if(cd.angleTo(b.d)<b.r*1.25+.02)minR=Math.max(minR,R+b.top+1.5);
 if(camPos.length()<minR)camPos.copy(cd.multiplyScalar(lerp(camPos.length(),minR,Math.min(1,dt*10))));
 cam.position.copy(camPos);cam.up.copy(camUp);cam.lookAt(camLook);
 vb=lerp(vb,(!started||view==='orbit')?1:0,Math.min(1,dt*3));
}
const cSD=new THREE.Color(0xf4bf86),cCD=new THREE.Color(0x8cc5ea),cSN=new THREE.Color(0x2b1012),cCN=new THREE.Color(0x0c1631),cSpace=new THREE.Color(0x0b0609),tc1=new THREE.Color(),tc2=new THREE.Color();
function updSky(){
 const ref=started?P.p:_v.copy(camPos).normalize(),day=sstep(-.25,.35,ref.dot(sunDir));
 tc1.copy(cSD).lerp(cCD,cov);tc2.copy(cSN).lerp(cCN,cov);
 scene.background.copy(tc2).lerp(tc1,day).lerp(cSpace,vb);scene.fog.color.copy(scene.background);
 scene.fog.near=lerp(45,1500,vb);scene.fog.far=lerp(250,4000,vb);
 starM.opacity=Math.max(vb,1-day)*.9;sunL.intensity=1.05-.3*cov;
}

// ---------- HUD ----------
const setT=(el,s)=>{if(el._t!==s){el._t=s;el.textContent=s}};
const setW=(el,p)=>{const v=p.toFixed(1)+'%';if(el._w!==v){el._w=v;el.style.width=v}};
const hud={};
function updHUD(){
 setT($('covT'),Math.round(cov*100)+'%');setW($('covB'),cov*100);setT($('tempT'),Math.round(64-42*cov)+'°C');
 setT($('heatT'),Math.round(P.heat)+'%');setW($('heatB'),P.heat);
 const hot=P.heat>72;if(hud.hot!==hot){hud.hot=hot;$('heatC').classList.toggle('hot',hot)}
 setT($('shT'),`${P.sheets}/${CAP}`);
 const night=P.p.dot(sunDir)<-.1;if(hud.night!==night){hud.night=night;$('sunI').toggleAttribute('hidden',night);$('moonI').toggleAttribute('hidden',!night)}
 const v=sstep(55,100,P.heat).toFixed(2);if(hud.vig!==v){hud.vig=v;$('vig').style.opacity=v}
}
// what you can do where you stand
function here(){
 if(!started||dead)return null;
 const lp=nearLand(),bb=nearAd(),th=thermAt(P.p);
 if(lp)return{w:'Pick up',t:`Pick up the fallen panel (${lp.n} sheets)`,s:`Fallen panel · ${lp.n} sheets`,can:P.sheets<CAP};
 if(bb){if(P.sheets>=CAP)return{w:'Full',t:'Your pack is full. Take it to an updraft.',s:'Pack full · find an updraft',can:false};
  const n=Math.min(NS,CAP-P.sheets);return{w:'Tear',t:`Tear down the ${bb.ad.n} ad (+${n} sheets)`,s:`${bb.ad.n} ad · +${n} sheets`,can:true}}
 if(th&&th.prof>.2){
  if(!P.sheets)return{w:'Launch',t:`${th.t.name}, strength ${th.t.S.toFixed(1)}. Bring foil here.`,s:`${th.t.name} · bring foil here`,can:false};
  const n=curSize(th.t);return{w:'Launch',t:`Stitch ${n} sheet${n>1?'s':''} into a panel and let go`,s:`${th.t.name} · panel of ${n}`,can:true,lift:{n,r:ratio(th.t.S,n),weak:ratio(th.t.S,1)<1.1}}}
 const sh=inShade();if(sh)return{w:'',t:`${sh.name}. Cooling down.`,s:`${sh.name} · cooling down`,can:false};
 return null;
}
function updPrompt(){
 const c=here(),L=c&&c.lift;
 $('prompt').hidden=!c;
 if(c){setT($('pText'),isTouch?c.s:c.t);$('pKey').hidden=isTouch||!c.can;$('liftW').hidden=!L;
  if(L){const ok=L.r>=1.1;setW($('liftB'),clamp(L.r/2.2,0,1)*100);$('liftB').style.background=ok?'var(--life)':'var(--heat)';
   setT($('liftT'),L.weak?'Too weak now. Try near midday, or a corp vent.':ok?`Lift ${L.r.toFixed(2)} · reaches the sky`:`Lift ${L.r.toFixed(2)} · too heavy, use fewer`)}}
 // the round action button: its label says what a tap does, its ring shows your pack (or the lift, in an updraft)
 const a=$('act'),can=!!(c&&c.can);if(hud.can!==can){hud.can=can;a.classList.toggle('can',can)}
 setT($('actL'),c&&c.w?c.w:'Foil');setT($('actS'),`${P.sheets}/${CAP}`);
 const p=(L?clamp(L.r/2.2,0,1):P.sheets/CAP).toFixed(3),ring=L?(L.r>=1.1?'#8fd36b':'#ff5a24'):'rgba(223,230,238,.85)';
 if(hud.p!==p||hud.ring!==ring){hud.p=p;hud.ring=ring;a.style.setProperty('--p',p);a.style.setProperty('--ring',ring)}
 $('size').hidden=!L;if(L)setT($('sizeN'),String(L.n));
}
function place(el,pos){
 _v.copy(pos).project(cam);let x=_v.x,y=_v.y;if(_v.z>1){x=-x;y=-y}
 const m=Math.max(Math.abs(x),Math.abs(y),1);x/=m;y/=m;
 const w=innerWidth,h=innerHeight,hw=Math.min(90,w/2-10),px=clamp((x*.5+.5)*w,hw,w-hw),py=clamp((-y*.5+.5)*h,Math.min(112,h*.25),h-(isTouch?190:80));
 el.style.transform=`translate(${px.toFixed(0)}px,${py.toFixed(0)}px) translate(-50%,-50%)`;
}
function updMarks(){
 const on=started&&!dead;
 let ad=null,ab=1e9;if(on&&P.sheets<CAP)for(const b of BB){if(b.torn)continue;const d=P.p.angleTo(b.d);if(d<ab){ab=d;ad=b}}
 $('mAd').hidden=!ad||ab*R<4;if(ad&&ab*R>=4){setT($('mAd'),`Ad · ${Math.round(ab*R)} m`);place($('mAd'),_x.copy(ad.d).multiplyScalar(R+H(ad.d)+6.5))}
 let ut=null,us=-1e9;if(on&&P.sheets>0)for(const t of TH){const sc=Math.min(maxN(t.S),P.sheets)-P.p.angleTo(t.dir)*R/25;if(sc>us){us=sc;ut=t}}
 const ud=ut?P.p.angleTo(ut.dir)*R:0;$('mUp').hidden=!ut||ud<3;
 if(ut&&ud>=3){const mx=maxN(ut.S);setT($('mUp'),mx>=1?`Updraft · lifts ${Math.min(mx,CAP)} · ${Math.round(ud)} m`:`Updraft too weak · ${Math.round(ud)} m`);place($('mUp'),_x.copy(ut.dir).multiplyScalar(R+ut.h+7))}
 const ns=nearShade(),showS=on&&P.heat>55&&ns.d>ns.s.r+1;$('mSh').hidden=!showS;
 if(showS){setT($('mSh'),`${ns.s.name} · ${Math.round(ns.d)} m`);place($('mSh'),_x.copy(ns.s.d).multiplyScalar(R+H(ns.s.d)+5))}
}

function step(dt){
 clock+=dt;
 const th=th0+clock*TAU/DAY;sunDir.set(Math.cos(th),.28,Math.sin(th)).normalize();
 sun.position.copy(sunDir).multiplyScalar(800);halo.position.copy(sun.position);sunL.position.copy(sunDir).multiplyScalar(300);
 for(const t of TH){t.S=strength(t);t.col.material.opacity=clamp(t.S/4,.04,1)*.42}
 flames.forEach((f,i)=>{f.scale.y=.75+.45*Math.abs(Math.sin(clock*7+i*1.7))});
 updPts(dt);
 wl=lerp(wl,lerp(-4,-.55,sstep(.1,.85,cov)),Math.min(1,dt*.3));water.scale.setScalar(R+wl);
 if(started&&!dead)updPlayer(dt);
 if(dead){deadT+=dt;
  if(deadT>1.2&&deadT-dt<=1.2){const n=nearShade();P.p.copy(offDir(n.s.d,0,.03*A));P.f.copy(tangents(P.p)[0]);P.sheets=0;P.heat=30;P.adj=0;updPlayer(0)}
  if(deadT>2.8){dead=false;$('fade').style.opacity=0}}
 updPanels(dt);updTumble(dt);updBirds(dt);updFly(dt);updDrops(dt);
 for(const c of cells)if(c.f&&c.t<1){c.t+=dt*1.6;const t=clamp(c.t,0,1);c.grp.scale.setScalar(t<=0?.001:Math.max(.001,1+2.70158*(t-1)**3+1.70158*(t-1)**2))}
 for(let i=FL.length-1;i>=0;i--){const f=FL[i];f.t+=dt;f.s.scale.setScalar(4+f.t*34);f.s.material.opacity=Math.max(0,1-f.t);if(f.t>1){scene.remove(f.s);f.s.material.dispose();FL.splice(i,1)}}
 for(const b of BB){
  if(b.torn){b.t-=dt;if(b.t<=0){b.torn=false;b.pop=0;b.front.visible=b.back.visible=true;if(started&&rnd()<.25)toast(`${b.ad.n} reprinted an ad. Thanks, ${b.ad.n}.`,'corp')}}
  else if(b.pop<1){b.pop=Math.min(1,b.pop+dt*2.2);const t=b.pop,s=Math.max(.01,1+2.70158*(t-1)**3+1.70158*(t-1)**2);b.front.scale.setScalar(s);b.back.scale.setScalar(s)}
 }
 acc+=dt;if(acc>.25){recolor(acc);updTrees(acc);acc=0}
 // ambient sound: hot wind that calms as the sky fills, and fires crackling when you are near one
 if((ambT-=dt)<=0){ambT=.25;
  const day=sstep(-.2,.4,P.p.dot(sunDir));SND.amb(started?.02+.045*day*(1-cov)+.025*(1-cov):.015,350+900*day*(1-.7*cov));
  if(started&&!dead)for(const t of TH)if(t.type==='tire'){const d=P.p.angleTo(t.dir)*R;if(d<22&&Math.random()<.8)SND.crackle(1-d/22)}}
 updCam(dt);updSky();updHUD();updPrompt();updMarks();
}

// ---------- input ----------
const keymap={KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',ShiftLeft:'run',ShiftRight:'run'};
addEventListener('keydown',e=>{
 const k=keymap[e.code];if(k){K[k]=1;if(started)e.preventDefault()}
 if(e.repeat||!started)return;
 if(e.code==='KeyP'||e.code==='Escape'){setPause(!paused);return}
 if(paused)return;
 const onBtn=e.target&&e.target.closest&&e.target.closest('button,a');
 if(e.code==='KeyE'||((e.code==='Space'||e.code==='Enter')&&!onBtn)){e.preventDefault();doAct()}
 else if(e.code==='BracketLeft'||e.code==='Minus')adj(-1);
 else if(e.code==='BracketRight'||e.code==='Equal')adj(1);
 else if(e.code==='KeyV')toggleView();
 else if(e.code==='KeyM')setMute(!SND.muted);
});
addEventListener('keyup',e=>{const k=keymap[e.code];if(k)K[k]=0});
addEventListener('blur',()=>{for(const k in K)K[k]=0});
// touch: the left half of the screen is a walking stick that appears under your thumb; anywhere else, drag to look
const JOY={id:null,x:0,y:0,ox:0,oy:0},joy=$('joy'),knob=joy.firstElementChild,JR=52;let drag=null;
function joyEnd(){JOY.id=null;JOY.x=JOY.y=0;joy.classList.remove('live');joy.style.left=joy.style.top='';knob.style.transform=''}
cv.addEventListener('pointerdown',e=>{
 if(paused)return;
 if(e.pointerType!=='mouse'&&started&&JOY.id===null&&e.clientX<innerWidth*.5){JOY.id=e.pointerId;JOY.ox=e.clientX;JOY.oy=e.clientY;joy.classList.add('live');joy.style.left=e.clientX+'px';joy.style.top=e.clientY+'px'}
 else if(!drag)drag={x:e.clientX,y:e.clientY,id:e.pointerId};
 try{cv.setPointerCapture(e.pointerId)}catch(_){}
 cv.focus()});
cv.addEventListener('pointermove',e=>{
 if(e.pointerId===JOY.id){let dx=e.clientX-JOY.ox,dy=e.clientY-JOY.oy;const m=Math.hypot(dx,dy);
  if(m>JR){JOY.ox+=dx*(1-JR/m);JOY.oy+=dy*(1-JR/m);dx*=JR/m;dy*=JR/m;joy.style.left=JOY.ox+'px';joy.style.top=JOY.oy+'px'}
  JOY.x=dx/JR;JOY.y=-dy/JR;knob.style.transform=`translate(${dx.toFixed(0)}px,${dy.toFixed(0)}px)`;return}
 if(!drag||e.pointerId!==drag.id)return;dragYaw-=(e.clientX-drag.x)*.006;pitch=clamp(pitch+(e.clientY-drag.y)*.004,-.15,1.3);drag.x=e.clientX;drag.y=e.clientY});
const endP=e=>{if(e.pointerId===JOY.id)joyEnd();if(drag&&e.pointerId===drag.id)drag=null};
cv.addEventListener('pointerup',endP);cv.addEventListener('pointercancel',endP);
cv.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom+e.deltaY*.01,6,26)},{passive:false});
const pop=el=>{el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')};
$('act').addEventListener('pointerdown',e=>{e.preventDefault();pop($('act'));doAct()});
[['minus',-1],['plus',1]].forEach(([id,dx])=>$(id).addEventListener('pointerdown',e=>{e.preventDefault();adj(dx)}));
$('viewBtn').addEventListener('click',()=>{toggleView();cv.focus()});
$('pauseBtn').addEventListener('click',()=>setPause(true));
$('resume').addEventListener('click',()=>setPause(false));
$('pSound').addEventListener('click',()=>setMute(!SND.muted));
$('sndBtn').addEventListener('click',()=>setMute(!SND.muted));
function sndUI(){const m=SND.muted,b=$('sndBtn');b.classList.toggle('off',m);b.setAttribute('aria-label',m?'Sound off':'Sound on');$('pSound').textContent='Sound: '+(m?'off':'on')}
function setMute(m){SND.setMuted(m);if(!m){SND.init();SND.click()}sndUI()}
sndUI();
function setPause(p){
 if(!started||p===paused)return;
 paused=p;$('pause').hidden=!p;document.body.classList.toggle('paused',p);for(const k in K)K[k]=0;joyEnd();drag=null;
 if(p){$('pStats').textContent=`${Math.round(cov*100)}% of the sky covered · ${filled} of ${NC} cells`;SND.amb(0,300);$('resume').focus()}else cv.focus();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&started)setPause(true)});
$('go').addEventListener('click',()=>{SND.init();SND.click();$('intro').hidden=true;document.body.classList.remove('pre');started=true;if(!filled)clock=0;stats.t0=clock;cv.focus();
 setTimeout(()=>toast(isTouch?'Drag on the left to walk. Follow the yellow marker to an ad.':'Follow the yellow marker to an ad and press E to tear it down.'),500)});
$('again').addEventListener('click',()=>{$('win').hidden=true;document.body.classList.remove('paused');cv.focus()});

// ---------- boot ----------
let last=0;
function frame(now){const dt=last?Math.min(.05,(now-last)/1000):.016;last=now;if(!paused)step(dt);ren.render(scene,cam);requestAnimationFrame(frame)}
function start(d){
 d=d||{};
 if(typeof d.f==='string'){for(let i=0;i<NC&&i<d.f.length;i++)if(d.f[i]==='1'){const c=cells[i];c.f=true;FA[i]=1;c.t=1;c.grp.visible=true;c.grp.scale.setScalar(1);filled++}cov=filled/NC}
 if(d.p&&d.fw){P.p.fromArray(d.p).normalize();P.f.fromArray(d.fw);P.f.addScaledVector(P.p,-P.f.dot(P.p)).normalize()}
 P.sheets=d.sh||0;P.heat=d.h??20;clock=d.ck||0;msI=d.ms||0;if(d.stats)Object.assign(stats,d.stats);
 wl=lerp(-4,-.55,sstep(.1,.85,cov));
 if(d.st){started=true;view='ground';$('intro').hidden=true;document.body.classList.remove('pre')}
 recolor(10);TR.forEach(t=>{t.g=sstep(.3,.7,clamp(.95*cov+.55*FA[t.c]-.04,0,1))-.01});updTrees(10);
 updPlayer(0);
 requestAnimationFrame(frame);
}
start({});
}
