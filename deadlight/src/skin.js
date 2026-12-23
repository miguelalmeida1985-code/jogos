// Skinned character material: bones come from a float texture (one row per body), so one hero, a survivor
// or three hundred of the dead are drawn by the same code. Lighting is shared with the rest of the world.
import * as THREE from 'three';
import { U, COMMON, LIGHT, reg } from './shaders.js';

const VERT = /* glsl */`
#include <common>
${COMMON}
#ifndef RIGID
attribute vec4 skinIndex,skinWeight,aFlex; uniform highp sampler2D uBones;
#endif
#ifdef INST
attribute vec4 iA,iB,iC,iD; // place and yaw | bone row, scale, seed, flash | dissolve, status bits, elite, wound | lag x, slope x, lag z, slope z (the dead lie along the ground)
#else
uniform float uRow; uniform vec3 uLag; uniform vec4 uHi;
#endif
varying vec3 vW,vN,vO; varying vec2 vUv; varying vec4 vF; varying vec2 vS;
void main(){
  #ifdef RIGID
  vec4 w=modelMatrix*vec4(position,1.); vO=position; vUv=uv; vS=vec2(0.,1.); vF=vec4(0.); vN=mat3(modelMatrix)*normal; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
  #else
  #ifdef INST
  int r=int(iB.x+.5);
  #else
  int r=int(uRow+.5);
  #endif
  vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.); for(int i=0;i<4;i++){ float w=skinWeight[i]; if(w>0.){ int j=int(skinIndex[i]+.5)*3; a+=w*texelFetch(uBones,ivec2(j,r),0); b+=w*texelFetch(uBones,ivec2(j+1,r),0); c+=w*texelFetch(uBones,ivec2(j+2,r),0); } }
  vec4 P=vec4(position,1.); vec3 p=vec3(dot(a,P),dot(b,P),dot(c,P)),n=vec3(dot(a.xyz,normal),dot(b.xyz,normal),dot(c.xyz,normal)); vO=position; vUv=uv; vS=vec2(0.,aFlex.y); vF=vec4(0.);
  #ifdef INST
  float cs=cos(iA.w),sn=sin(iA.w); mat3 Y=mat3(cs,0.,-sn,0.,1.,0.,sn,0.,cs); p=Y*(p*iB.y); p.y+=dot(p.xz,iD.yw); p+=iA.xyz; n=Y*n; n.xz-=iD.yw*n.y; n=normalize(n); vF=vec4(iB.w,iC.x,iC.y,iC.z); vS.x=iB.z; vec3 lag=vec3(iD.x,0.,iD.z);
  #else
  p=(modelMatrix*vec4(p,1.)).xyz; n=mat3(modelMatrix)*n; vec3 lag=uLag;
  #endif
  if(aFlex.x>.01){ vec3 wi=windAt(p.xz); float t=uDrift.w*1.7+dot(position,vec3(17.,9.,13.)); p+=aFlex.x*(lag+wi*vec3(.05,0.,.05)+n*sin(t)*(.004+.012*uWind.z)); }
  vN=n; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  #endif
}`;
const FRAG = /* glsl */`
#include <common>
${COMMON}${LIGHT}
uniform sampler2D tBase,tNorm,tOrm,tEmit; uniform vec3 uTint; uniform vec4 uHi2; uniform float uEmitK,uSkin;
varying vec3 vW,vN,vO; varying vec2 vUv; varying vec4 vF; varying vec2 vS;
#ifdef INST
// The four elites: burnt to embers, overgrown, struck by lightning, soaked in blood. All of it is anchored to the body, not to the screen.
float nz(vec3 p,float f){ return texture(uNoise,(p.xy+p.z*vec2(.62,.38))*f+vS.x*.7).r; }
vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec2 cells(vec3 p){ vec3 i=floor(p-.5),f=p-i; float d=9.,id=0.; for(int k=0;k<8;k++){ vec3 g=vec3(k&1,(k>>1)&1,k>>2),h=h3(i+g+7.); float e=length(g+.25+h*.5-f); if(e<d){d=e;id=h.x;} } return vec2(d,id); }
float crack(vec3 p,float f,float w){ return smoothstep(w,0.,abs(nz(p,f)+.35*(nz(p+3.1,f*3.7)-.5)-.5)); }
void elite(inout Surf s,int k,float fr){ vec3 p=vO; float l=lum(s.alb),t=uTime+vS.x*31.; s.metal*=.4;
  if(k==1){ float a=nz(p,1.1),c=crack(p,.62,.030)+.7*crack(p+5.,1.35,.026)*smoothstep(.42,.6,a),br=.62+.38*sin(t*2.1+a*19.),cv=1.-s.ao; s.alb=mix(vec3(.018,.015,.014),vec3(.17,.155,.14),smoothstep(.56,.74,nz(p,2.6))*.8)*(.5+l*1.6); s.rough=.93; c=clamp(c,0.,1.); s.emi+=mix(vec3(1.7,.17,.012),vec3(4.6,1.7,.32),c*c)*c*br*1.5+vec3(1.5,.20,.02)*(cv*cv*1.6+smoothstep(.60,.80,a)*.30)*br+vec3(.55,.10,.015)*fr*.5; }
  else if(k==2){ float g=smoothstep(.44,.60,nz(p,.85)+.25*(nz(p,4.)-.5)); vec2 c=cells(p*9.5),e=cells(p*21.+4.); float r1=.22+.22*c.y,b=smoothstep(r1,r1-.20,c.x)*smoothstep(.35,.85,g+.3*c.y),b2=smoothstep(.36,.12,e.x)*g,pu=.5+.5*sin(t*1.9+c.y*21.); s.alb=mix(s.alb*vec3(.72,.85,.60),mix(vec3(.040,.065,.018),vec3(.16,.21,.05),nz(p,5.5)),g*.9); s.alb=mix(s.alb,vec3(.42,.55,.14),clamp(b+b2*.6,0.,1.)); s.rough=mix(s.rough,.26,b); s.emi+=vec3(.26,.85,.09)*(b*b*(.30+.85*pu)+b2*.12)+vec3(.04,.15,.02)*fr*.5; }
  else if(k==3){ float on=step(.55,fract(sin(floor(t*11.)*12.99)*43758.5)),q=nz(p,.5),c=max(crack(p,.44,.020),max(crack(p+2.,.95,.022)*.8,crack(p+9.,2.1,.026)*.45)*smoothstep(.36,.56,q)),w=max(crack(p,.44,.09),crack(p+2.,.95,.07)*.6); s.alb=mix(s.alb*.7,vec3(.17,.19,.23)*(.35+l*1.6),.60)*(1.-w*.75); s.rough=mix(s.rough,.45,.5); s.emi+=vec3(.50,1.05,3.0)*c*(.38+2.2*on*smoothstep(.35,.65,nz(p+floor(t*11.)*.37,.7)))+vec3(.03,.08,.30)*(w*.35+fr*(.12+.5*on)); }
  else { float m=smoothstep(.30,.52,nz(p,.9)+.30*(nz(p,3.3)-.5)),b=pow(max(0.,sin(t*3.4)),8.)+.6*pow(max(0.,sin(t*3.4-.75)),8.),h=exp(-dot(p-vec3(0.,1.35,.08),p-vec3(0.,1.35,.08))*3.2),c=max(crack(p,.62,.030),crack(p+4.,1.25,.028)*.6); s.alb=mix(s.alb*vec3(.62,.50,.50),vec3(.062,.004,.006)*(.6+l*1.4),m*.88); s.rough=mix(s.rough,.17,m); s.emi+=vec3(1.7,.035,.05)*c*(.14+.35*h+(.35+1.3*h)*b)+vec3(.22,.005,.010)*(fr*.45+h*b*.6); } }
#endif
void main(){
  vec4 bc=texture(tBase,vUv);
  #ifdef CUT
  vec2 tz=vec2(textureSize(tBase,0)); vec2 dx=dFdx(vUv)*tz,dy=dFdy(vUv)*tz; float ml=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); if(bc.a*(1.+ml*.28)<.45)discard;
  #endif
  vec3 N=normalize(vN+1e-6); if(!gl_FrontFacing)N=-N; vec3 Ng=N;
  Surf s; s.alb=bc.rgb*uTint; s.trans=0.; s.emi=vec3(0.); float cav=1.;
  #ifdef HAIR
    s.alb*=.25+1.1*vS.y; s.rough=.5; s.metal=0.; s.ao=.35+.65*vS.y; s.trans=.12;
  #else
    vec4 orm=texture(tOrm,vUv); s.ao=orm.r; s.rough=orm.g; s.metal=orm.b; vec3 nm=texture(tNorm,vUv).xyz*2.-1.; nm.y=-nm.y;
    vec3 q0=dFdx(vW),q1=dFdy(vW); vec2 s0=dFdx(vUv),s1=dFdy(vUv); vec3 p1=cross(q1,N),p0=cross(N,q0); vec3 T=p1*s0.x+p0*s1.x,B=p1*s0.y+p0*s1.y; float dt=max(dot(T,T),dot(B,B)); if(dt>0.){ float k=inversesqrt(dt)*(gl_FrontFacing?1.:-1.); N=normalize(T*k*nm.x+B*k*nm.y+N*nm.z); }
    #ifdef EMIT
    s.emi+=bc.rgb*texture(tEmit,vUv).r*uEmitK*(.88+.12*sin(uTime*2.3+vS.x*40.))
      #ifdef INST
      *(1.+min(uStars,1.))+step(3.,uEmitK)*smoothstep(.12,.34,texture(tEmit,vUv).r)*min(uStars,1.)*vec3(3.4,1.9,.55) // at night their eyes catch the light
      #endif
      ;
    #endif
  #endif
  #ifdef STUDIO
  vec3 V=normalize(cameraPosition-vW);
  #else
  vec3 V=normalize(uCamP-vW);
  #endif
  s.N=N; float fr=pow(1.-max(dot(N,V),0.),2.5);
  #ifdef INST
    float h1=fract(vS.x*7.31),h2=fract(vS.x*13.7); s.alb*=mix(vec3(1.1,1.,.88),vec3(.86,.98,1.1),h1)*(.8+.42*h2);
    if(vF.y>0.){ float d=texture(uNoise,vO.xy*.7+vO.z*.5).r*.8+.1; float e=vF.y*1.25; if(d<e)discard; s.emi+=vec3(1.6,.5,.12)*smoothstep(.1,.0,d-e)*3.; }
    int sf=int(vF.z+.5); if((sf&1)>0){ // charred, with embers eating their way across
      float f=texture(uNoise,vO.xy*1.1+vO.z*.7-vec2(0.,uTime*.22)).r*.65+texture(uNoise,vO.zy*2.7+uTime*.11).r*.35,k=mix(.55,1.,min(uStars,1.)),e=smoothstep(.50,.535,f)*smoothstep(.585,.545,f);
      s.emi+=(vec3(2.6,.62,.09)*e+vec3(.20,.022,.004)*smoothstep(.52,.62,f)+vec3(.8,.19,.03)*pow(1.-max(dot(N,V),0.),4.))*k; s.alb*=.26; s.rough=.95; } if((sf&2)>0){s.alb=mix(s.alb,vec3(.3,.85,.12)*max(lum(s.alb)*2.4,.2),.5);s.emi+=vec3(.04,.18,.02);} if((sf&4)>0){float tk=floor(uTime*18.)*.37,n1=texture(uNoise,vO.xy*.8+vO.z*.5+tk).r,n2=texture(uNoise,vO.zy*1.3-tk).r;s.emi+=vec3(.5,.95,2.4)*(smoothstep(.020,.0,abs(n1-.5))*1.8+smoothstep(.016,.0,abs(n2-.5))*1.1+.02);} if((sf&8)>0){s.alb=mix(s.alb,vec3(.6,.85,1.),.6);s.rough=.2;}
    if(vF.w>.5)elite(s,int(vF.w+.5),fr);
    s.emi+=vF.x*vF.x*(s.alb*.9+vec3(.16,.05,.035));
  #else
    s.emi+=uHi2.rgb*uHi2.a*(pow(1.-max(dot(N,V),0.),1.8)*1.5+.25);
  #endif
  #ifdef STUDIO
    // a portrait studio: warm key from the side, cold rim from behind, deep shade
    vec3 L=normalize(vec3(-.85,.70,.62)),L2=normalize(vec3(.85,.40,-.50)); vec3 F0=mix(vec3(.04),s.alb,s.metal),D=s.alb*(1.-s.metal); float a=max(s.rough*s.rough,.03); vec3 H=normalize(L+V); float nh=max(dot(N,H),0.),d=nh*nh*(a*a-1.)+1.,ao=s.ao*s.ao,k=max(dot(N,L),0.),ks=max(dot(Ng,L),0.); k*=smoothstep(-.05,.35,ks); vec3 df=mix(vec3(k),clamp((dot(N,L)+vec3(.34,.20,.15))/(1.+vec3(.34,.20,.15)),0.,1.),uSkin*.8);
    vec3 c=D*(vec3(2.35,2.02,1.62)*df*mix(.55,1.,s.ao)+vec3(.55,.85,1.15)*1.7*max(dot(N,L2),0.)+mix(vec3(.055,.042,.036),vec3(.15,.185,.24),N.y*.5+.5)*ao)+F0*min(a*a/(3.14*d*d),10.)*1.2*k+mix(vec3(.04),vec3(.38,.44,.52),reflect(-V,N).y*.5+.5)*F0*(1.-s.rough)*ao+vec3(.45,.75,.95)*fr*.20*s.ao*smoothstep(-.3,.6,N.x)+s.emi*.6; c*=mix(.62,1.,smoothstep(.1,1.3,vO.y)); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
  #else
  vec3 c=shade(s,vW,V);
  if(uSkin>0.){ float nl=dot(N,uSunDir); c+=s.alb*uSunCol*vec3(.95,.32,.17)*uSkin*.2*smoothstep(-.45,.1,nl)*(1.-smoothstep(.05,.6,nl)); }
  c+=(((uSky+uHor+.03)*mix(.36,.2,clamp(uSunDir.y*1.6,0.,1.)*(1.-min(uStars,1.)))+vec3(.05,.085,.15)*min(uStars,1.))*pow(1.-max(dot(Ng,V),0.),2.6)*(.35+.65*s.ao)+s.alb*(uSky+uHor)*.34)*s.ao; // keep silhouettes readable at dusk and in shade
  #ifndef INST
  c+=s.alb*(1.-s.metal*.6)*(uSky*.55+uHor*.55+uSunCol*.10)*(.35+.65*max(dot(N,V),0.))*s.ao*.80; // the player and friends are never lost in their own shade
  #endif
  gl_FragColor=vec4(c,1.);
  #endif
}`;
const SHADOW = /* glsl */`
#include <common>
${COMMON}
uniform sampler2D tBase; varying vec3 vW,vN,vO; varying vec2 vUv; varying vec4 vF; varying vec2 vS;
void main(){
  #ifdef CUT
  if(texture(tBase,vUv).a<.35)discard;
  #endif
  if(vF.y>.3)discard; gl_FragColor=vec4(1.);
}`;
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
/** @param o {base,normal,orm,emit,bones,inst,cut,hair,skin,tint,emitK,studio,rigid}. rigid: a plain mesh placed by its own matrix */
export function skinMat(o) {
  const defines = {}; if (o.inst) defines.INST = 1; if (o.cut) defines.CUT = 1; if (o.hair) defines.HAIR = 1; if (o.emit) defines.EMIT = 1; if (o.studio) defines.STUDIO = 1; if (o.rigid) defines.RIGID = 1;
  const uniforms = { ...U, tBase: { value: o.base }, tNorm: { value: o.normal || null }, tOrm: { value: o.orm || null }, tEmit: { value: o.emit || black }, uBones: o.bones, uRow: o.row || { value: 0 }, uLag: o.lag || { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector4() }, uHi2: o.hi || { value: new THREE.Vector4() }, uTint: { value: new THREE.Vector3(...(o.tint || [1, 1, 1])) }, uEmitK: { value: o.emitK ?? 3 }, uSkin: { value: o.skin || 0 } };
  const m = new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }); if (!o.studio) reg(m);
  m.shadow = new THREE.ShaderMaterial({ uniforms, defines: { ...defines }, vertexShader: VERT, fragmentShader: SHADOW, side: THREE.DoubleSide, colorWrite: false }); return m;
}
