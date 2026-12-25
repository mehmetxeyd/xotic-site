// Shared shader library. All lighting happens in ROAD SPACE: x = right, y = up, z = metres ahead of the player.
// roadToWorld() bends that straight strip onto the real curving, climbing path.

export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
vec3 flatN(vec3 p){vec3 g=cross(dFdx(p),dFdy(p));return g/max(length(g),1e-9);} // face normal; an edge-on face gives 0 instead of NaN
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;

// Thin bright lines. Asking "is this pixel on the line?" makes a line that is narrower than a pixel blink on and off as it moves, so these work out
// how much of the pixel the line covers. A far line gets fainter instead of flickering, a fast one is drawn out along the way it moved.
export const LINES = /* glsl */`
uniform float uShut; // metres driven while the shutter is open
float fw(float x){return length(vec2(dFdx(x),dFdy(x)))*1.2+1e-6;} // size of a pixel, measured in x. Never feed it something that jumps, like fract()
float stripe(float x,float w,float p){return clamp((min(x+p*.5,w)-max(x-p*.5,-w))/p,0.,1.);} // one line, w to either side of 0
float combI(float x,float a,float b){return floor(x)*(b-a)+clamp(fract(x)-a,0.,b-a);}
float comb(float x,float a,float b,float p){p=max(p*.5,2e-5);return clamp((combI(x+p,a,b)-combI(x-p,a,b))/(2.*p),0.,1.);} // repeats every unit, lit from a to b
`;

export const PATH = /* glsl */`
uniform highp sampler2D uPath; uniform float uPathS; // 1024 samples, 2 m apart, first one at uPathS
void pathAt(float s,out vec3 c,out float h,out float bank,out float slope){
  float f=(s-uPathS)*.5,g=clamp(f,0.,1022.99);int i=int(g);float t=g-float(i);
  vec4 a=mix(texelFetch(uPath,ivec2(i,0),0),texelFetch(uPath,ivec2(i+1,0),0),t);
  vec4 b=mix(texelFetch(uPath,ivec2(i,1),0),texelFetch(uPath,ivec2(i+1,1),0),t);
  h=a.w;bank=b.x;slope=b.y;c=a.xyz+vec3(sin(h),slope,-cos(h))*(f-g)*2.;
}
vec3 roadToWorld(vec3 p){vec3 c;float h,b,sl;pathAt(p.z,c,h,b,sl);return c+vec3(cos(h),b,sin(h))*p.x+vec3(0,p.y,0);}
`;

export const SKY = /* glsl */`
uniform vec3 uSkyTop,uSkyMid,uSkyHor,uMoonW,uMoonC,uAurC; uniform vec4 uSkyP; // stars, clouds, milky way, aurora
uniform sampler2D uNoise; uniform float uT;
vec3 skyBase(vec3 d){
  float y=max(d.y,0.);vec3 c=mix(uSkyMid,uSkyTop,smoothstep(0.,.55,y));
  c+=uSkyHor*(exp(-y*9.)*.75+exp(-y*28.)*.7)*(.75+.25*sin(atan(d.x,-d.z)*2.+1.));
  float m=max(dot(d,uMoonW),0.);c+=uMoonC*(pow(m,180.)*.10+pow(m,12.)*.012);return c;
}
vec4 clouds(vec3 d){
  float y=max(d.y,.02);vec2 q=d.xz/(y+.22);vec2 w=vec2(uT*.0035,uT*.0012);
  float n=texture(uNoise,q*.11+w).r*.62+texture(uNoise,q*.31-w*1.7).r*.26+texture(uNoise,q*.83+w*2.).r*.12;
  float a=smoothstep(.60-uSkyP.y*.30,.86-uSkyP.y*.16,n)*smoothstep(.02,.16,d.y);
  float lit=smoothstep(.9,.45,n);float m=max(dot(d,uMoonW),0.);
  vec3 c=uSkyMid*1.3+uSkyHor*(.35*exp(-y*3.))+uMoonC*(.05*pow(m,4.)+.35*pow(m,40.))*lit;
  return vec4(c,a*.92);
}
`;

// Lighting library: infinite analytic street lamps, dynamic lights (flames, tail lamps), headlights, moon, soft shadows
export const LIGHT = /* glsl */`
uniform vec3 uCamR; uniform float uS0; uniform sampler2D uZone; uniform float uZoneS;
uniform vec4 uPL[8]; uniform vec3 uPLC[8]; uniform vec4 uHead; uniform vec3 uHeadC;
uniform vec3 uMoonR,uAmb,uAmbG; uniform sampler2D uShadow; uniform highp sampler2DShadow uShadowC; uniform mat4 uShM[3]; uniform vec4 uShS; uniform vec4 uShK; uniform float uHeading;
#define PI 3.14159265
vec4 zoneRow(float s,float r){return textureLod(uZone,vec2((s-uZoneS)/2048.+.5/512.,r),0.);}
#define zone0(s) zoneRow(s,.125)   // lamp rgb, tunnel
#define zone1(s) zoneRow(s,.375)   // wetness, caustics, fog, city
#define zone2(s) zoneRow(s,.625)   // bridge, mountain, neon, palms
#define zone3(s) zoneRow(s,.875)   // wet tyre tracks
// LED strips on the rails, colour * strength: pink, violet and cyan take turns in the neon district, the bridge drifts from cyan to violet, the boulevard from coral to teal
vec3 railC(float S,vec4 z2){float u=S/210.,i=mod(floor(u),3.),k=smoothstep(.96,1.,fract(u));vec3 a=vec3(1.,.07,.45),b=vec3(.34,.20,1.),c=vec3(.06,.72,1.);
  vec3 n=i<.5?mix(a,b,k):i<1.5?mix(b,c,k):mix(c,a,k),p=mix(vec3(1.,.20,.24),vec3(.05,.80,.70),smoothstep(-.35,.35,sin(S/95.))),br=mix(vec3(.08,.70,1.),vec3(.42,.26,1.),smoothstep(.1,.95,sin(S/130.)));
  return mix(mix(n,p,smoothstep(.3,.8,z2.w)),br,z2.x)*max(z2.x*.9,z2.z);}
float lampK(float s){return floor((s+uS0)/20.+.5);}
vec3 lampPos(float k,float tun){float o=mod(k,2.);return vec3(mix(mix(8.3,-8.3,o),mix(3.6,-3.6,o),tun),mix(9.3,6.25,tun),k*20.-uS0);}
vec2 shUV(int i,vec2 q){return (clamp(q,.004,.996)+vec2(float(i),0.))*vec2(1./3.,1.);}
// percentage-closer soft shadow: the penumbra widens with distance from the caster
float shadow(int i,vec3 P,float jit){
  float st=i==0?uShS.x:i==1?uShS.y:uShS.z;if(st<.01)return 1.;
  vec3 q=(uShM[i]*vec4(P,1.)).xyz*.5+.5;if(any(lessThan(q.xy,vec2(.01)))||any(greaterThan(q.xy,vec2(.99))))return 1.;
  float a=jit*6.2831,c=cos(a),s=sin(a);mat2 r=mat2(c,s,-s,c);float bl=0.,n=0.;
  for(int j=0;j<8;j++){float f=(float(j)+.5)/8.,t=float(j)*2.4;vec2 o=r*vec2(cos(t),sin(t))*sqrt(f)*.034;float d=textureLod(uShadow,shUV(i,q.xy+o),0.).r;if(d<q.z-.003){bl+=d;n+=1.;}}
  if(n<.5)return 1.;float w=clamp((q.z-bl/n)*.34,.0042,.032),v=0.;
  for(int j=0;j<14;j++){float f=(float(j)+.5)/14.,t=float(j)*2.4+1.;v+=textureLod(uShadowC,vec3(shUV(i,q.xy+r*vec2(cos(t),sin(t))*sqrt(f)*w),q.z-.0035),0.);} // the graphics chip blends four texels per tap: no grain
  return mix(1.,v/14.,st);
}
float gSh0=-1.,gSh1=-1.,gSh2=-1.; // a point's shadows, kept for its second coat of light
float gSSS=0.; // >0: light leaks through thin material (leaves, tail-lamp resin)
void lobe(vec3 N,vec3 V,vec3 L,vec3 E,float wrap,vec3 F0,float a2,inout vec3 D,inout vec3 S){
  float nl=dot(N,L);D+=E*max(0.,(nl+wrap)/(1.+wrap));if(gSSS>0.)D+=E*gSSS*(pow(max(dot(-V,normalize(L+N*.35)),0.),3.)*1.6+.18*max(-nl,0.));if(nl<=0.)return;
  vec3 H=normalize(L+V);float nh=max(dot(N,H),0.),lh=max(dot(L,H),.0),d=nh*nh*(a2-1.)+1.;
  S+=E*nl*(F0+(1.-F0)*pow(1.-lh,5.))*min(a2/(PI*d*d)*.25/max(.1,lh*lh*(a2*.5+.5)),90.);
}
// returns diffuse irradiance in D and specular radiance in S
void lightAll(vec3 P,vec3 N,vec3 V,float rough,vec3 F0,float wrap,float ao,float jit,out vec3 D,out vec3 S){
  D=vec3(0);S=vec3(0);float a2=max(rough*rough,.0016);a2*=a2;a2=max(a2,2e-5);
  float k0=lampK(P.z);vec3 Pl=P;if(P.x<-11.)Pl.x+=22.; // the oncoming side has its own row of lamps
  for(int j=-1;j<=1;j++){
    float k=k0+float(j);vec4 z=zone0(k*20.-uS0);vec3 q=lampPos(k,z.a)-Pl;float d2=dot(q,q);vec3 L=q*inversesqrt(d2);
    float cone=smoothstep(.30,.80,L.y);vec3 E=z.rgb*cone*62./(d2+6.);
    float sh=1.;
#ifndef LITE
    if(abs(k-uShK.x)<.5){if(gSh0<0.)gSh0=shadow(0,P,jit);sh=gSh0;}else if(abs(k-uShK.y)<.5){if(gSh1<0.)gSh1=shadow(1,P,jit);sh=gSh1;}
#endif
    lobe(N,V,L,E*sh,wrap,F0,a2,D,S);
  }
  for(int j=0;j<8;j++){vec3 c=uPLC[j];if(c.r+c.g+c.b<.002)continue;vec3 q=uPL[j].xyz-P;float d2=dot(q,q);vec3 L=q*inversesqrt(d2+1e-4);lobe(N,V,L,c/(d2+uPL[j].w),wrap,F0,a2,D,S);}
  { vec3 q=P-uHead.xyz;float c=cos(uHead.w),s=sin(uHead.w);q.xz=vec2(c*q.x-s*q.z,s*q.x+c*q.z);
    if(q.z>.2){float u=q.x/q.z,v=q.y/q.z,b=exp(-u*u*9.)*smoothstep(.035,-.02,v-.012*u)*(.35+.65*smoothstep(-.42,-.05,v));
      vec3 L=normalize(uHead.xyz-P);lobe(N,V,L,uHeadC*b*150./(q.z*q.z+26.),.12,F0,a2,D,S);} }
  { float sh=1.;
#ifndef LITE
    if(gSh2<0.)gSh2=shadow(2,P,jit);sh=gSh2;
#endif
    lobe(N,V,uMoonR,uMoonC*.075*sh,wrap,F0,a2,D,S); }
  D+=mix(uAmbG,uAmb,N.y*.5+.5)*ao;S*=mix(1.,ao,.6);
}
// What a mirror-like panel sees, evaluated analytically: sky, passing lamps, city lights, road, flames.
vec3 envLight(vec3 P,vec3 R,float rough){
  vec4 z=zone0(P.z);float ch=cos(uHeading),sh=sin(uHeading);
  vec3 W=vec3(R.x*ch+R.z*sh,R.y,R.x*sh-R.z*ch);vec3 c;
  float soft=.02+rough*1.4;
  if(R.y>0.){
    c=skyBase(W)*(1.-z.a);
    vec4 cl=clouds(W);c=mix(c,cl.rgb,cl.a*(1.-z.a)*.8);
    float H=mix(9.3,6.25,z.a);float t=(H-P.y)/max(R.y,.02);vec3 q=P+R*t;
    if(t<160.){float k0=lampK(q.z);for(int j=-1;j<=1;j++){float k=k0+float(j);vec4 zk=zone0(k*20.-uS0);vec3 l=lampPos(k,zk.a);
      vec2 e=(q.xz-l.xz)*vec2(1.1,1.5);float w=soft*t*.9+.22;c+=zk.rgb*64.*exp(-dot(e,e)/(w*w))*(.05/(w*w)+.05)*exp(-t*.012);}}
    // tunnel shell and light bands
    if(z.a>.01){float b=exp(-pow(abs(abs(q.x)-5.2)/(.10+soft*t*.35),2.));c+=z.a*(z.rgb*.10+z.rgb*4.5*b/(1.+soft*t*3.)*exp(-t*.02));}
  }else{
    float t=P.y/max(-R.y,.02);vec3 q=P+R*t;float ls=q.z+uS0;
    float pool=0.;vec3 pc=vec3(0);{float k=lampK(q.z);vec4 zk=zone0(k*20.-uS0);vec3 l=lampPos(k,zk.a);vec3 e=l-q;float d2=dot(e,e);pc=zk.rgb*62./(d2+6.)*.030;}
    float dash=step(fract(ls/12.),.27)*smoothstep(.10+soft*t*.2,.0,abs(abs(mod(q.x+1.8+18.,3.6)-1.8)-0.))*step(abs(q.x),9.4)*exp(-t*.12);
    c=pc*(1.+3.*dash)+uAmb*.05;
    for(int j=0;j<4;j++){vec3 e=uPL[j].xyz-q;c+=uPLC[j]*.02/(dot(e,e)+uPL[j].w);}
  }
  // horizon band: barriers and out-of-focus city lights sliding by
  float hx=abs(R.x);if(hx>.02){float sx=sign(R.x),X=sx>0.?22.:-46.;float t=(X-P.x)/R.x;vec3 q=P+R*t;float a=smoothstep(26.,3.,q.y)*step(0.,q.y)*zone1(q.z).w*(1.-z.a);
    if(a>.01){vec2 g=vec2((q.z+uS0)*.16,q.y*.34);vec2 id=floor(g),f=fract(g)-.5;float r=h21(id);vec3 tint=r<.33?vec3(1.,.55,.22):r<.66?vec3(.95,.9,.8):r<.85?vec3(.25,.8,.95):vec3(1.,.16,.3);
      float w=.10+soft*.9;c+=a*tint*step(.52,h21(id+7.))*exp(-dot(f,f)/(w*w))*(1.7/(1.+w*6.));}}
  // light sources seen directly in the reflection
  for(int j=0;j<8;j++){vec3 C=uPLC[j];if(C.r+C.g+C.b<.002)continue;vec3 q=uPL[j].xyz-P;float b=dot(q,R);if(b<0.)continue;float d=dot(q,q)-b*b,w=uPL[j].w*.35+soft*soft*b*b+.004;c+=C*exp(-d/w)*.45/(1.+b*b*.15+w*4.);}
  return c;
}
`;

// intensity of refracted light through a wavy surface: 1/|det(I + depth*Hessian(h))|
export const CAUSTIC = /* glsl */`
float causticI(vec2 p,float t,float depth){
  float xx=0.,yy=0.,xy=0.;vec2 d=vec2(1.,0.);float f=1.1,a=1.;mat2 r=mat2(.737,.676,-.676,.737);
  p+=.35*vec2(sin(p.y*.7+t*.6),cos(p.x*.8-t*.5));
  for(int i=0;i<7;i++){float s=sin(dot(p,d)*f+t*(.9+.35*f)+float(i)*1.7)*a;xx+=d.x*d.x*s;yy+=d.y*d.y*s;xy+=d.x*d.y*s;d=r*d;d=normalize(d+vec2(.13,.05));f*=1.27;a*=.93;}
  float D=abs((1.+depth*xx)*(1.+depth*yy)-depth*depth*xy*xy);return min(1./(D+.09),9.)*.42;
}
`;

export const VERT_COMMON = `precision highp float;precision highp int;uniform mat4 modelMatrix,uVP;uniform float uMir;\n`;
export const FRAG_COMMON = `precision highp float;precision highp int;precision highp sampler3D;layout(location=0) out vec4 o;\n`;
// cheap inline haze for the mirrored pass (the main pass gets real volumetrics afterwards)
export const HAZE = /* glsl */`// Also the last stop for bad numbers: one NaN or negative pixel would spread through reflections and bloom and black out the picture.
uniform float uMirF;vec3 haze(vec3 c,float d){c=mix(c,(uSkyMid+uSkyHor*.35)*.8,uMirF*(1.-exp(-d*.0022)));return any(isnan(c))||any(isinf(c))?vec3(0.):clamp(c,vec3(0.),vec3(400.));}\n`;
