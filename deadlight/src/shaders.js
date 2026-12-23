// GLSL library and material factory. One physically based lighting model is
// shared by every surface: a shadowed sun/moon, analytic sky ambient, and a
// world-space light map that gives an unlimited number of soft, occluded lights.
import * as THREE from 'three';
import { GROUND, PROPTEX, LEAF, layerGLSL, layer as TX } from './surfaces.js';

export const WORLD = 400; // metres, square map centred on the origin
const v3 = () => ({ value: new THREE.Vector3() });
export const U = {
  uTime: { value: 0 }, uSunDir: v3(), uSunCol: v3(), uSky: v3(), uHor: v3(), uGnd: v3(), uSunDisc: v3(), uStars: { value: 0 }, uMoonDir: v3(),
  uShadowMap: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowTexel: { value: .02 },
  uLM: { value: null }, uOcc: { value: null }, uLRect: { value: new THREE.Vector4(0, 0, 90, 1 / 512) },
  uNoise: { value: null }, uHeight: { value: null }, uSplat: { value: null }, uSplat2: { value: null }, uBiome: { value: null }, uGC: { value: null }, uGN: { value: null }, uPC: { value: null }, uPN: { value: null }, uFC: { value: null }, uFN: { value: null },
  uWet: { value: 0 }, uRain: { value: 0 }, uWind: { value: new THREE.Vector4(1, .3, .5, 0) }, uDrift: { value: new THREE.Vector4() }, uCloud: { value: .4 }, uFlash: { value: 0 },
  uPlayer: v3(), uFadeOn: { value: 1 }, uCamP: v3(), uPrevCol: { value: null }, uPrevZ: { value: null }, uPrevVP: { value: new THREE.Matrix4() }, uPrevV: { value: new THREE.Matrix4() }, uSSR: { value: 1 }, uNightVis: { value: 0 },
};

export const COMMON = /* glsl */`
uniform float uTime,uWet,uRain,uCloud,uFlash,uStars,uShadowTexel,uFadeOn,uSSR,uNightVis; uniform vec3 uSunDir,uSunCol,uSky,uHor,uGnd,uSunDisc,uMoonDir,uPlayer,uCamP; uniform vec4 uWind,uDrift,uLRect;
uniform mat4 uShadowMat,uPrevVP,uPrevV; uniform sampler2D uLM,uOcc,uNoise,uHeight,uSplat,uBiome,uPrevCol,uPrevZ; uniform highp sampler2DShadow uShadowMap;
const float WORLD=${WORLD}.;
float hash1(float n){return fract(sin(n*12.9898)*43758.5453);}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec2 wuv(vec2 p){return (p+WORLD*.5+.5)/(WORLD+1.);}
float groundH(vec2 p){return texture(uHeight,wuv(p)).r;}
// wind: uWind.xy heading, uWind.z force. uDrift is integrated on the CPU (xy: metres the gusts have travelled, z: cloud travel, w: flutter phase), so nothing jumps when force or heading change.
// gusts are bright patches of noise carried downwind; everything leans the same way and springs back between them
vec2 jag(vec2 p){ return (vec2(texture(uNoise,p*.031).r,texture(uNoise,p*.031+.43).r)-.5)*2.6+(vec2(texture(uNoise,p*.17).r,texture(uNoise,p*.17+.43).r)-.5)*1.7+(vec2(texture(uNoise,p*.63).r,texture(uNoise,p*.63+.43).r)-.5)*.6; } // ragged borders between ground layers
vec3 windAt(vec2 p){vec2 q=p-uDrift.xy; float g=texture(uNoise,q*.0055).r, r=texture(uNoise,q*.019+.37).r; float a=uWind.z*(.22+1.15*smoothstep(.38,.78,g)+.4*(r-.5)); return vec3(uWind.x*a,g,uWind.y*a);}
`;

export const LIGHT = /* glsl */`
float cloudAt(vec2 p){float n=texture(uNoise,p*.0021-uDrift.z*vec2(.0011,.0004)).r*.65+texture(uNoise,p*.0063-uDrift.z*vec2(.0019,.0008)).r*.35;return smoothstep(.72-uCloud*.5,.86-uCloud*.32,n);}
vec3 skyC(vec3 d,bool full){
  float y=max(d.y,0.); vec3 c=mix(uHor,uSky,1.-exp(-y*4.2)); float s=max(dot(d,uSunDir),0.);
  c+=uSunDisc*(pow(s,8.)*.16+pow(s,64.)*.5); c=mix(c,uGnd*.6,smoothstep(0.,-.25,d.y));
  if(full){ c+=uSunDisc*smoothstep(.9992,.9996,s)*24.;
    float m=max(dot(d,uMoonDir),0.); vec3 mc=vec3(.8,.9,1.)*uStars; c+=mc*(pow(m,40.)*.05+smoothstep(.9985,.9988,m)*(1.4+.8*texture(uNoise,d.xz*2.).r)); 
    if(uStars>.01){vec3 q=d*140.; vec3 f=floor(q); float h=hash12(f.xy+f.z*7.13); c+=step(.9965,h)*uStars*smoothstep(.6,.0,length(fract(q)-.5))*(.6+.6*sin(uTime*3.+h*900.))*vec3(.9,.95,1.)*1.6*step(0.,d.y);} }
  float cl=0.; if(d.y>.02){vec2 p=d.xz/(d.y+.12); float n=texture(uNoise,p*.09-uDrift.z*vec2(.0012,.0005)).r*.6+texture(uNoise,p*.27-uDrift.z*vec2(.0021,.0009)).r*.28+texture(uNoise,p*.8).r*.12; cl=smoothstep(.66-uCloud*.42,.92-uCloud*.36,n)*smoothstep(.02,.22,d.y);
    vec3 cc=mix(uHor*1.05+uSunDisc*(.12+pow(s,6.)*.7),uSky*.55+uHor*.25,smoothstep(.5,.95,n)); c=mix(c,cc,cl*.92);}
  return c+uFlash*vec3(.5,.6,.9)*(.3+cl);
}
float sunShadow(vec3 w,vec3 N){
  float nl=clamp(dot(N,uSunDir),0.,1.); vec4 s=uShadowMat*vec4(w+N*(uShadowTexel*1.6+.02)*(1.6-nl),1.); vec3 c=s.xyz/s.w*.5+.5; vec2 e=abs(c.xy-.5); if(max(e.x,e.y)>.495||c.z>1.)return 1.;
  c.z-=.0006; float a=ign(gl_FragCoord.xy)*6.2832,r=0.; float px=1./float(textureSize(uShadowMap,0).x);
  #ifdef HQ
  const int NS=9;
  #else
  const int NS=4;
  #endif
  for(int i=0;i<NS;i++){float t=sqrt((float(i)+.5)/float(NS));float b=float(i)*2.39996+a; r+=texture(uShadowMap,vec3(c.xy+vec2(cos(b),sin(b))*t*px*2.6,c.z));}
  return r/float(NS);
}
float lum(vec3 c){return dot(c,vec3(.3,.55,.15));}
struct Surf{vec3 alb,N,emi;float rough,metal,ao,trans;};
vec3 shade(Surf s,vec3 w,vec3 V){
  float up=clamp(s.N.y,0.,1.); float wet=uWet*(.35+.65*up)*(1.-s.metal*.5); s.alb*=1.-.38*wet; s.rough=mix(s.rough,min(s.rough,.22),wet*.85); s.rough=max(s.rough,.07);
  vec3 F0=mix(vec3(.04),s.alb,s.metal),D=s.alb*(1.-s.metal); float a=s.rough*s.rough,nv=max(dot(s.N,V),.03);
  // sun or moon
  float sh=sunShadow(w,s.N); sh*=1.-.72*cloudAt(w.xz+uSunDir.xz*(30./max(uSunDir.y,.2)));
  float nl=dot(s.N,uSunDir); vec3 H=normalize(uSunDir+V); float nh=max(dot(s.N,H),0.),d=nh*nh*(a*a-1.)+1.; float sp=a*a/(3.14159*d*d)*.25/max(mix(nv*max(nl,.05),1.,a*.5+.1),.02);
  vec3 F=F0+(1.-F0)*pow(1.-max(dot(H,V),0.),5.); vec3 sun=uSunCol*sh; vec3 c=D*sun*max(nl,0.)+sun*F*min(sp,18.)*step(0.,nl)*max(nl,0.);
  c+=D*sun*s.trans*(pow(max(dot(-V,uSunDir),0.),3.)*1.1+.28)*clamp(1.-nl,0.,1.);
  // sky dome, ground bounce and reflections
  vec3 dome=uSky*.62+uHor*.38; dome=mix(vec3(lum(dome)),dome,.8); vec3 bounce=uSunCol*vec3(.20,.165,.11)*max(uSunDir.y,0.)*(1.-.55*min(uCloud,1.)); vec3 amb=(mix(uGnd,dome,s.N.y*.5+.5)+bounce*(.62-.5*s.N.y))*(1.+uFlash*3.); c+=D*amb*s.ao*(1.+1.*(1.-sh)*clamp(uSunDir.y*5.,0.,1.)*(1.-min(uStars,1.))); // sunlit ground lights everything above it, and shade by day stays readable
  vec3 Rf=reflect(-V,s.N); vec3 Fa=F0+(max(vec3(1.-s.rough),F0)-F0)*pow(1.-nv,5.); vec3 env=mix(mix(uGnd,uHor,.4)+bounce*.6,skyC(Rf,false),smoothstep(-.25,.45,Rf.y)); env=mix(vec3(lum(env)),env,.62); c+=env*Fa*s.ao*(1.-s.rough*.55);
  // world-space light map
  vec2 uv=(w.xz-uLRect.xy)/uLRect.z+.5; vec2 ed=smoothstep(.5,.46,abs(uv-.5)); float ef=ed.x*ed.y;
  if(ef>0.){ float t=uLRect.w*1.5; vec3 L=texture(uLM,uv).rgb; L/=1.+max(0.,lum(L)-1.4)*.42; float h=max(w.y-groundH(w.xz),0.);
    float l0=lum(L); vec2 g=vec2(lum(texture(uLM,uv+vec2(t,0.)).rgb)-lum(texture(uLM,uv-vec2(t,0.)).rgb),lum(texture(uLM,uv+vec2(0.,t)).rgb)-lum(texture(uLM,uv-vec2(0.,t)).rgb))/(l0+.02);
    g*=5.; float gl=length(g); g*=min(1.,1.6/(gl+1e-4)); vec3 Ld=normalize(vec3(g.x,.75-min(h,3.)*.22,g.y)); float hf=exp(-max(h-2.2,0.)*.3)*ef;
    float dn=dot(s.N,Ld); c+=D*L*hf*max(dn*.8+.2,0.)*mix(1.,s.ao,.5); vec3 H2=normalize(Ld+V); float n2=max(dot(s.N,H2),0.),d2=n2*n2*(a*a-1.)+1.; c+=L*hf*F0*min(a*a/(3.14159*d2*d2)*1.4,9.)*step(0.,dn);
    vec3 gi=textureLod(uLM,uv,4.5).rgb; c+=D*gi*.3*ef*s.ao*exp(-max(h-4.,0.)*.2)*(1.+s.trans);
  }
  c+=D*uNightVis*vec3(.1,.34,.16)*(.5+.5*s.N.y);
  return c+s.emi;
}
vec4 ssr(vec3 w,vec3 r){ // march last frame's half-resolution colour and depth
  float j=ign(gl_FragCoord.xy); float st=.35; vec3 p=w; 
  for(int i=0;i<16;i++){ p+=r*st*(i==0?j:1.); st*=1.22; vec4 c=uPrevVP*vec4(p,1.); vec2 u=c.xy/c.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return vec4(0.); float z=texture(uPrevZ,u).r,pz=-(uPrevV*vec4(p,1.)).z; float dz=pz-z; if(dz>0.&&dz<st*1.6+.3){ vec2 e=smoothstep(.5,.4,abs(u-.5)); return vec4(min(texture(uPrevCol,u).rgb,vec3(8.)),e.x*e.y);} } return vec4(0.); }
`;

const RIG = /* glsl */`
attribute vec4 aRig; attribute vec2 aX; uniform vec3 uPiv[6];
mat3 rX(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);} mat3 rY(float a){float s=sin(a),c=cos(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);} mat3 rZ(float a){float s=sin(a),c=cos(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
vec4 PO[7];
void about(inout vec3 p,inout vec3 n,vec3 o,vec3 a){mat3 m=rY(a.y)*rX(a.x)*rZ(a.z); p=m*(p-o)+o; n=m*n;}
void rig(inout vec3 p,inout vec3 n){
  float c=aRig.x,sd=(c==2.||c==4.)?1.:-1.; vec3 mi=vec3(sd,1.,1.);
  if(c==2.||c==3.){vec4 q=c==2.?PO[2]:PO[3]; about(p,n,uPiv[3]*mi,vec3(-q.w*aRig.z,0.,0.)); about(p,n,uPiv[2]*mi,vec3(-q.x,q.y,q.z*sd)*aRig.y);}
  else if(c>=4.){vec4 q=c==4.?PO[4]:PO[5]; about(p,n,uPiv[5]*mi,vec3(q.z*aRig.z,0.,0.)); about(p,n,uPiv[4]*mi,vec3(-q.x,q.w,q.y*sd)*aRig.y);}
  else if(c==1.) about(p,n,uPiv[1],PO[1].xyz*aRig.y);
  if(c<4.) about(p,n,uPiv[0],PO[0].xyz*aRig.w);
  float sq=PO[6].w; p*=vec3(1.-sq*.5,1.+sq,1.-sq*.5); p.y+=PO[0].w; about(p,n,vec3(0.),vec3(PO[6].x,PO[6].z,PO[6].y));
}
`;
// Procedural zombie animation, evaluated entirely on the GPU.
const ZPOSE = /* glsl */`
attribute vec4 iA,iB,iC,iD;
void zpose(){
  float ph=iB.x,mv=min(iB.y,2.),at=iB.z,de=clamp(iB.w,0.,1.),sd=iC.x,st=iD.z; float s=sin(ph),c=cos(ph),run=max(mv-1.,0.),wk=min(mv,1.); float h=hash1(sd*91.7),h2=hash1(sd*37.3),br=sin(uTime*1.6+sd*40.);
  float amp=(.38+.45*run)*wk; for(int i=0;i<7;i++)PO[i]=vec4(0.);
  PO[4]=vec4(s*amp,.05,max(0.,-c)*(.55+.9*run)*wk+.08,0.); PO[5]=vec4(-s*amp*(.55+.45*h),.05,max(0.,c)*(.5+.9*run)*wk+.08,0.);
  PO[0]=vec4(.16+.3*run+br*.03,s*.16*wk+(h-.5)*.25,c*.1*wk+(h2-.5)*.22,abs(c)*.045*wk-.03);
  PO[1]=vec4(-.12-.2*run,(h2-.5)*.4-s*.1,(h-.5)*.6+br*.05,0.);
  float lift=.9+.5*h; if(st>1.5&&st<2.5) lift=.25;
  PO[2]=vec4(mix(lift+s*.12+br*.05,-s*1.0,run*step(st,1.5)),.0,.12,.35+.3*h2+run*.7); PO[3]=vec4(mix(lift*(.35+.65*h2)-s*.12,s*1.0,run*step(st,1.5)),.0,.14,.3+.4*h+run*.7);
  if(at>0.){float u=smoothstep(0.,.42,at)*(1.-smoothstep(.42,.6,at)),d=smoothstep(.42,.6,at)*(1.-smoothstep(.75,1.,at)); PO[2].x=mix(PO[2].x,2.7,u)*(1.-d)+d*.55;PO[3].x=mix(PO[3].x,2.7,u)*(1.-d)+d*.55; PO[2].w=mix(PO[2].w,.9,u)*(1.-d*.8);PO[3].w=PO[2].w; PO[0].x+=-u*.35+d*.55; PO[1].x+=u*-.3+d*.2;}
  if(st>2.5&&st<3.5){ PO[0].x=.35;PO[1].x=-1.0; PO[6].x=1.15; PO[0].w=.12+abs(s)*.04; PO[2]=vec4(2.3+s*.7,0.,.3,.5-s*.4);PO[3]=vec4(2.3-s*.7,0.,.3,.5+s*.4); PO[0].z=s*.2;}
  PO[6].x+=iD.x; PO[6].y+=iD.y;
  if(de>0.){float e=1.-pow(1.-de,2.5),f=h>.45?-1.:1.; PO[6].x=mix(PO[6].x,f*1.5,e); PO[6].y+=(h2-.5)*.9*e; PO[0].w+=.14*e-smoothstep(1.4,2.2,iB.w)*.5; PO[2]=mix(PO[2],vec4(1.6*h2,0.,1.2,.3),e);PO[3]=mix(PO[3],vec4(.4,0.,1.3*h,.6),e); PO[4].x*=1.-e;PO[5].x*=1.-e; PO[4].z=mix(PO[4].z,.7*h,e); PO[1].z+=(h-.5)*e;}
}
`;

export function uberVert() {
  return /* glsl */`
#include <common>
${COMMON}
attribute vec4 aMat;
#ifndef USE_COLOR_ALPHA
attribute vec4 color;
#endif
#ifdef PROP
attribute vec4 iFx; // seed, damage, shake, glow
#endif
varying vec3 vW,vN,vO; varying vec4 vC,vM,vF; varying float vSeed;
#ifndef RIGGED
attribute vec4 aTx; varying vec2 vT; flat varying vec2 vL;
#endif
#ifdef RIGGED
${RIG}
#ifdef ZOMBIE
${ZPOSE}
uniform vec3 uTintA[8],uTintB[8],uTintC[6];
#else
uniform vec4 uPose[7]; uniform vec3 uTints[4];
#endif
#endif
void main(){
  vec3 p=position,n=normal; vC=color; vM=aMat; vF=vec4(0.); vSeed=0.; vO=p;
  #ifndef RIGGED
  vT=aTx.xy; vL=aTx.zw;
  #endif
  #ifdef RIGGED
    #ifdef ZOMBIE
      vSeed=iC.x; zpose(); float o=aX.x; if(o>0.){ float hh=fract(iC.x*7.77+floor(o/10.)*.371)*10.; if(abs(floor(hh)-mod(o,10.))>.5) p=vec3(0.); }
      int t=int(aX.y+.5); if(t==1)vC.rgb*=uTintA[int(hash1(iC.x*3.1)*7.99)]; else if(t==2)vC.rgb*=uTintB[int(hash1(iC.x*5.7)*7.99)]; else if(t==3)vC.rgb*=uTintC[int(hash1(iC.x*9.3)*5.99)];
      rig(p,n); p*=iC.z; mat3 yw=rY(iA.w); p=yw*p+iA.xyz; n=yw*n; vF=vec4(iC.y,max(iB.w-1.4,0.),iC.w,iD.w); vec4 w=vec4(p,1.); vN=n;
    #else
      for(int i=0;i<7;i++)PO[i]=uPose[i]; int t=int(aX.y+.5); if(t>0)vC.rgb*=uTints[t]; rig(p,n); vec4 w=modelMatrix*vec4(p,1.); vN=mat3(modelMatrix)*n; 
    #endif
  #else
    #ifdef PROP
      vF=iFx; vSeed=iFx.x; 
    #endif
    #ifdef USE_INSTANCING
      #ifdef PROP
      if(iFx.y>.02){ float hd=hash12(floor(position.xz*3.)+floor(position.y*3.)); p+=normal*(hd-.5)*.18*iFx.y; p.x+=(hd-.5)*.1*iFx.y*position.y; }
      p.xz+=sin(uTime*46.+vec2(0.,1.7))*iFx.z*.07*max(p.y,.2);
      #endif
      vec4 w=modelMatrix*instanceMatrix*vec4(p,1.); mat3 im=mat3(instanceMatrix); n/=vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])); vN=mat3(modelMatrix)*im*n;
    #else
      vec4 w=modelMatrix*vec4(p,1.); vN=mat3(modelMatrix)*n;
    #endif
  #endif
  #ifdef SWAY
    if(aMat.w>0.){ vec3 wi=windAt(w.xz); float gs=length(wi.xz), fl=sin(uDrift.w*(1.+.35*hash1(dot(floor(position*3.),vec3(1.,7.,13.))))+dot(position,vec3(5.,3.,6.)))*gs; w.xyz+=vec3(wi.x,-.1*gs,wi.z)*aMat.w*.36+normalize(vN+.001)*fl*.045*aMat.w; }
  #endif
  vN=normalize(vN+1e-5); vW=w.xyz;
  #ifdef FLOATER
  gl_Position=projectionMatrix*viewMatrix*w; 
  #else
  gl_Position=projectionMatrix*viewMatrix*w;
  #endif
}`;
}
const FADE = /* glsl */`
#ifdef FADE
 if(uFadeOn>.5){ 
#ifdef FOLIAGE
 vec3 a=uPlayer+vec3(0.,.15,0.);
#else
 vec3 a=uPlayer+vec3(0.,.9,0.);
#endif
 vec3 ab=uCamP-a; float t=dot(vW-a,ab)/dot(ab,ab); if(t>.02&&t<1.){float d=length(vW-a-ab*t); 
#ifdef FOLIAGE
 float R=3.1;
#else
 float R=1.75;
#endif
 float k=smoothstep(R,R-.55,d)*smoothstep(.03,.06,t);
#ifdef FOLIAGE
 k*=smoothstep(.8,1.25,vW.y-uPlayer.y); // bushes and ferns stay whole
#endif
 if(ign(gl_FragCoord.xy)<k)discard;} }
#endif
`;
// what a surface is made of: a photographed layer laid along each part, plus wear, rust and moss
const SKIN_TX = /* glsl */`
uniform highp sampler2DArray uPC,uPN,uFC,uFN; varying vec2 vT; flat varying vec2 vL; ${layerGLSL('PM', PROPTEX)} ${layerGLSL('FM', LEAF)}
const float PS[13]=float[](.6,1.15,1.25,1.2,1.1,1.05,1.3,.62,.5,.6,.85,2.1,.9);
bool leafCut(vec3 uv,out vec4 c){ vec2 a=dFdx(uv.xy)*512.,b=dFdy(uv.xy)*512.; float ml=max(0.,.5*log2(max(dot(a,a),dot(b,b)))); c=texture(uFC,uv); return c.a*(1.+ml*.1)<.44; }
void bend(inout vec3 N,vec2 q1,vec2 q2,vec2 n){ vec3 d1=dFdx(vW),d2=dFdy(vW),c2=cross(d2,N),c1=cross(N,d1),Tu=c2*q1.x+c1*q2.x,Tv=c2*q1.y+c1*q2.y; float iv=inversesqrt(max(max(dot(Tu,Tu),dot(Tv,Tv)),1e-14)); N=normalize(N+(Tu*n.x+Tv*n.y)*iv); }
void dress(inout Surf s,inout vec3 N,vec3 V){
  if(vL.x>99.){ int l=int(vL.x-99.5); vec3 uv=vec3(vT,float(l)); vec4 c; if(leafCut(uv,c))discard; vec3 rt=c.rgb/FM[l]; vec2 bu=texture(uNoise,vW.xz*.013).rg; float hv=fract(vSeed*13.7);
    rt=mix(vec3(1.),rt,1.3); s.alb*=max(mix(vec3(lum(rt)),rt,.4),0.)*mix(vec3(.84,.93,.84),vec3(1.14,1.02,.8),hv*.6+bu.x*.4); s.alb=mix(vec3(lum(s.alb)),s.alb,.82); bend(N,dFdx(vT),dFdy(vT),(texture(uFN,uv).rg*2.-1.)*.8); s.rough=.6; return; }
  if(vL.x<-.5)return;
  int l=int(vL.x+.5); vec2 q,dx,dy; vec3 a=dFdx(vO),b=dFdy(vO);
  if(vL.y<.5){ q=vT; dx=dFdx(vT); dy=dFdy(vT); }
  else { vec3 on=abs(cross(a,b)); if(on.y>max(on.x,on.z)*1.15){ q=vO.xz; dx=a.xz; dy=b.xz; } else if(on.x>on.z){ q=vO.zy; dx=a.zy; dy=b.zy; } else { q=vO.xy; dx=a.xy; dy=b.xy; } }
  float sc=PS[l]; vec2 u=q*sc+fract(vSeed*vec2(7.31,3.77)); vec4 t=textureGrad(uPC,vec3(u,vL.x),dx*sc,dy*sc); vec2 n=textureGrad(uPN,vec3(u,vL.x),dx*sc,dy*sc).rg*2.-1.;
  vec3 rt=t.rgb/PM[l]; vec4 w=texture(uNoise,q*.29+vSeed*3.); float dirt=w.r*.75+w.b*.25;
  s.alb*=mix(vec3(lum(rt)),rt,.55); s.alb=mix(vec3(lum(s.alb)),s.alb,l==1?.7:.78)*(.62+.62*dirt); s.ao*=.55+.55*t.a; s.rough=clamp(s.rough+(.5-t.a)*.22,.08,1.); float k=1.;
  if(vM.y>.05){ // paint chips and steel rusts, first in the pits
    float ru=smoothstep(.56,.68,dirt+(.5-t.a)*.16+(vM.y<.5?.02:0.)); if(ru>.01){ vec4 r=textureGrad(uPC,vec3(u*.7+.3,${TX.rust}.),dx*sc*.7,dy*sc*.7); s.alb=mix(s.alb,r.rgb*1.15,ru*.9); s.metal*=1.-ru*.8; s.rough=mix(s.rough,.88,ru); } }
  else if(l==${TX.stone}||l==${TX.rock}||l==${TX.barkmoss}||l==${TX.wood}){ float mo=smoothstep(.5,.72,w.r+(t.a-.5)*.25)*smoothstep(.45,.95,N.y)*(l==${TX.wood}?.25:.62); s.alb=mix(s.alb,vec3(.085,.105,.035)*(.5+t.a*1.3),mo); }
  bend(N,dx,dy,n*1.15);
}`;
export function uberFrag() {
  return /* glsl */`
#include <common>
${COMMON}${LIGHT}
varying vec3 vW,vN,vO; varying vec4 vC,vM,vF; varying float vSeed; uniform float uAlphaK; uniform vec3 uEmi; uniform vec4 uHi;
#ifndef RIGGED
${SKIN_TX}
#endif
void main(){
  ${FADE}
  Surf s; vec3 N=normalize(vN);
  #ifndef RIGGED
  if(!gl_FrontFacing&&vL.x<99.)N=-N;
  #else
  if(!gl_FrontFacing)N=-N;
  #endif
  vec3 V=normalize(uCamP-vW); s.alb=vC.rgb; s.rough=vM.x; s.metal=vM.y; s.ao=vC.a; s.trans=0.;
  vec3 an=abs(N); vec2 q=an.y>max(an.x,an.z)?vO.xz:(an.x>an.z?vO.zy:vO.xy);
  #ifndef RIGGED
    s.trans=.75*step(.01,vM.w); dress(s,N,V);
  #else
    vec4 n2=texture(uNoise,q*1.7); s.alb*=.9+.2*n2.r;
  #endif
  s.N=N; s.emi=vC.rgb*vM.z*(.85+.15*sin(uTime*9.+vSeed*40.))+uEmi;
  #ifdef PROP
    #ifndef FOLIAGE
    if(vF.y>.02){ float cr=texture(uNoise,q*.5+vSeed).g; float k=smoothstep(.62-.5*vF.y,.5-.5*vF.y,abs(cr-.5)*2.); float ed=texture(uNoise,q*.23).r; s.alb*=mix(1.,.28,smoothstep(1.05-vF.y*.75,1.2-vF.y*.75,ed+.2)*.9); s.alb*=1.-.6*vF.y*step(.86,1.-abs(cr-.5)*2.); }
    #endif
    s.emi+=vF.w*vec3(1.,.85,.6)*.8;
  #endif
  #ifdef ZOMBIE
    if(vF.y>0.){ float d=texture(uNoise,vO.xy*.7+vO.z*.5).r*.8+.1; float e=vF.y*1.25; if(d<e)discard; s.emi+=vec3(1.6,.5,.12)*smoothstep(.1,.0,d-e)*3.; }
    int sf=int(vF.z+.5); if((sf&1)>0){float f=texture(uNoise,vO.xy*.9-vec2(0.,uTime*1.3)).r; s.emi+=vec3(3.,.9,.15)*smoothstep(.5,.75,f)*2.2; s.alb*=.5;} if((sf&2)>0){s.alb=mix(s.alb,vec3(.3,.85,.12),.45);s.emi+=vec3(.05,.22,.02);} if((sf&4)>0){float f=step(.93,texture(uNoise,vO.xy*1.6+floor(uTime*18.)*.37).r+.25);s.emi+=vec3(.5,.9,2.4)*f*1.6;} if((sf&8)>0){s.alb=mix(s.alb,vec3(.6,.85,1.),.6);s.rough=.2;}
    if(vF.w>0.){ float fr=pow(1.-max(dot(N,V),0.),2.5); vec3 ec=vF.w<1.5?vec3(1.8,.45,.1):vF.w<2.5?vec3(.35,1.7,.4):vF.w<3.5?vec3(.4,.8,2.4):vec3(1.7,.15,.9); s.emi+=ec*fr*1.5; }
    s.emi+=vF.x*(s.alb*1.3+vec3(.5,.26,.2));
  #else
    #ifdef RIGGED
      s.emi+=uHi.rgb*uHi.a*(pow(1.-max(dot(N,V),0.),1.8)*1.5+.25);
    #endif
  #endif
  vec3 c=shade(s,vW,V);
  #ifdef RIGGED
    c+=(uSky*.24+uHor*.24+.010)*pow(1.-max(dot(N,V),0.),3.5)*s.ao+s.alb*(uSky+uHor)*.16*s.ao; // silhouette rim, never lost in shade
  #endif
  #ifdef GHOST
    float gl=uHi.a; vec3 g=mix(vec3(1.4,.12,.08),vec3(.12,1.1,.65),gl); c=mix(c,g*(.5+.5*s.N.y+.4),.55); gl_FragColor=vec4(c,.78); return;
  #endif
  gl_FragColor=vec4(c,1.);
}`;
}
const SHADOW_FRAG = `#include <common>
${COMMON}
varying vec3 vW,vN,vO; varying vec4 vC,vM,vF; varying float vSeed;
#ifndef RIGGED
uniform highp sampler2DArray uFC; varying vec2 vT; flat varying vec2 vL;
#endif
void main(){
#ifndef RIGGED
 if(vL.x>99.&&texture(uFC,vec3(vT,vL.x-100.)).a<.38)discard;
 #ifdef FOLIAGE
 // gaps in the crown line up along the light, so spots of sun reach the ground and drift with the leaves; more of them open over the player
 if(vL.x>99.){ vec2 g=vW.xz-uSunDir.xz*((vW.y-uPlayer.y)/max(uSunDir.y,.2)); float n=texture(uNoise,g*.37+uWind.xy*sin(uTime*.9+g.x*.7)*.006).r*.7+texture(uNoise,g*.83).r*.3; if(n>mix(.575,.475,smoothstep(8.,2.5,distance(g,uPlayer.xz))))discard; }
 #endif
#endif
#ifdef ZOMBIE
 if(vF.y>.3)discard;
#endif
 gl_FragColor=vec4(1.);}`;

const mats = [];
export let HQ = true;
export function setHQ(v) { HQ = v; for (const m of mats) { if (v) m.defines.HQ = 1; else delete m.defines.HQ; m.needsUpdate = true; } }
export function reg(m) { mats.push(m); if (HQ) m.defines.HQ = 1; return m; }

export function uber(o = {}) {
  const defines = {}; for (const k of ['PROP', 'SWAY', 'FADE', 'FOLIAGE', 'RIGGED', 'ZOMBIE', 'GHOST']) if (o[k.toLowerCase()]) defines[k] = 1;
  const uniforms = { ...U, uAlphaK: { value: 1 }, uEmi: v3(), uHi: { value: new THREE.Vector4() } };
  if (o.rigged) { uniforms.uPiv = { value: o.piv || Array.from({ length: 6 }, () => new THREE.Vector3()) }; uniforms.uPose = { value: Array.from({ length: 7 }, () => new THREE.Vector4()) }; uniforms.uTints = { value: Array.from({ length: 4 }, () => new THREE.Vector3(1, 1, 1)) }; }
  if (o.zombie) Object.assign(uniforms, o.tints);
  const m = reg(new THREE.ShaderMaterial({ uniforms, defines, vertexShader: uberVert(), fragmentShader: uberFrag(), side: o.side ?? THREE.FrontSide, transparent: !!o.ghost, depthWrite: !o.ghost }));
  m.shadow = new THREE.ShaderMaterial({ uniforms, defines: { ...defines }, vertexShader: uberVert(), fragmentShader: SHADOW_FRAG, side: THREE.DoubleSide, colorWrite: false });
  return m;
}

/* ---------- terrain ---------- */
export function terrainMat() {
  const vs = `#include <common>
${COMMON}
varying vec3 vW,vN; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*w;}`;
  const L = Object.fromEntries(Object.keys(GROUND).map((k, i) => [k, i + '.']));
  const fs = `#include <common>
${COMMON}${LIGHT}
uniform sampler2D uSplat2; uniform highp sampler2DArray uGC,uGN; ${layerGLSL('GM', GROUND)}
varying vec3 vW,vN;
vec2 gX,gY; float kA; // screen derivatives of the ground position, and the noise that hides repeats
// one photographed layer. Every few metres noise hands over to another copy, turned and shifted, so no pattern repeats
void tap(float l,vec2 u,float i,float turn,vec2 dx,vec2 dy,out vec4 c,out vec2 n){ float a=i*turn*2.1; vec2 cs=vec2(cos(a),sin(a)); mat2 R=mat2(cs.x,cs.y,-cs.y,cs.x); vec3 v=vec3(R*u+i*vec2(.37,.71),l); dx=R*dx; dy=R*dy; c=textureGrad(uGC,v,dx,dy); n=(textureGrad(uGN,v,dx,dy).rg*2.-1.)*R; }
void lay(float l,vec2 q,float s,float turn,out vec4 c,out vec2 n){
  float k=kA*13.,i=floor(k),f=k-i;
  #ifdef HQ
  float t=smoothstep(.36,.64,f);
  #else
  float t=step(.5,f);
  #endif
  c=vec4(0.); n=vec2(0.);
  if(t<1.)tap(l,q*s,i,turn,gX*s,gY*s,c,n);
  if(t>0.){ vec4 c2; vec2 n2; tap(l,q*s,i+1.,turn,gX*s,gY*s,c2,n2); t=clamp((t-.5+(c2.a-c.a)*.35*step(.001,1.-t))*2.4+.5,t>=1.?1.:0.,1.); c=mix(c,c2,t); n=mix(n,n2,t); }
}
// how much of an upper layer shows: its high spots break through first
float over(float m,float up,float lo){ return smoothstep(0.,1.,clamp((m*2.-1.+(up-lo)*.55)*2.2+.5,0.,1.))*step(.004,m); }
void main(){
  vec2 p=vW.xz; vec4 a=texture(uNoise,p*.031),b=texture(uNoise,p*.17),c=clamp((texture(uNoise,p*.63)+texture(uNoise,mat2(.79,.61,-.61,.79)*p*.387+.3)-1.)*.72+.5,0.,1.); vec3 N=normalize(vN); gX=dFdx(p); gY=dFdy(p); kA=texture(uNoise,p*.045+.21).r*.7+b.r*.3; float w1=texture(uNoise,p*.058+.63).r*.75+c.r*.25;
  vec2 jt=jag(p); vec4 sp=texture(uSplat,wuv(p+jt)),s2=texture(uSplat2,wuv(p+jt)); vec4 bi=texture(uBiome,wuv(p+jt*2.));
  float slope=1.-N.y, rk=clamp(smoothstep(.16,.34,slope+(b.r-.5)*.22)+sp.g*.0,0.,1.);
  float dirt=smoothstep(.3,.66,sp.r+(b.r-.5)*.5+(c.b-.45)*.24), soil=smoothstep(.4,.6,sp.b+(c.r-.5)*.2), sand=smoothstep(.3,.7,bi.a+(b.r-.5)*.35), grav=clamp(s2.a+sp.g+(b.r-.5)*.5*step(.02,s2.a+sp.g),0.,1.), cob=s2.b;
  vec4 t; vec2 n; vec3 col; vec2 nn; float h,ro=.95;
  // living ground: turf in the colour of its region, worn thin in patches
  lay(${L.turf},p,.42,1.,t,n); vec3 g=bi.rgb*(.62+.6*b.r); g=mix(g,g*vec3(1.4,1.1,.6),smoothstep(.42,.75,a.r)*.55); g=mix(g,vec3(dot(g,vec3(.34,.5,.16)))*vec3(1.22,1.06,.72),.34)*.8; col=g*mix(vec3(lum(t.rgb/GM[0])),t.rgb/GM[0],.6)*(.55+.6*t.a); h=t.a; nn=n;
  float thin=smoothstep(.56,.72,w1); if(thin>.01){ lay(${L.moss},p,.36,1.,t,n); float k=over(thin*.9,t.a,h); vec3 m=mix(t.rgb*.7,g*lum(t.rgb/GM[9])*1.1,.62); col=mix(col,m,k); h=mix(h,t.a,k); nn=mix(nn,n*1.6,k); }
  float lit=clamp(s2.r*1.15+(c.r-.5)*.55*step(.01,s2.r),0.,1.);
  if(lit>.01){ float k=over(lit,.5,h*.6); vec3 lc=vec3(0.); vec2 ln=vec2(0.); float lh=0.,au=smoothstep(.35,.65,s2.g+(b.b-.5)*.6);
    if(au<.99){ lay(${L.litter},p,.36,1.,t,n); lc=t.rgb*(1.-au); ln=n*(1.-au); lh=t.a*(1.-au); } if(au>.01){ lay(${L.autumn},p,.36,1.,t,n); lc+=mix(vec3(lum(t.rgb)),t.rgb,.74)*vec3(.80,.77,.78)*au; ln+=n*au; lh+=t.a*au; }
    col=mix(col,lc*(.7+.45*b.r),k); h=mix(h,lh,k); nn=mix(nn,ln,k); ro=mix(ro,.86,k); }
  // trodden earth, stony where the wear is deepest
  if(dirt>.004){ lay(${L.earth},p,.33,1.,t,n); vec3 dc=t.rgb*vec3(1.02,.86,.66); float dh=t.a,rd=.92; vec2 dn=n*1.3; float st=smoothstep(.5,.66,1.-w1+sp.r*.06); if(st>.01){ lay(${L.stony},p,.3,1.,t,n); float k=over(st*.85,t.a,dh); dc=mix(dc,t.rgb*vec3(1.35,1.2,1.05),k); dh=mix(dh,t.a,k); dn=mix(dn,n*1.2,k); }
    dc*=.74+.42*b.r; float k=over(dirt,dh,h); col=mix(col,dc,k); h=mix(h,dh,k); nn=mix(nn,dn,k); ro=mix(ro,rd,k); }
  if(soil>.004){ lay(${L.stony},p,.4,1.,t,n); float ph=p.x*6.2832/.9+(b.r-.5)*1.2,fur=.5+.5*sin(ph); vec3 so=t.rgb*vec3(1.02,.82,.68)*(.42+.62*fur); col=mix(col,so,soil); h=mix(h,fur*.7+t.a*.3,soil); nn=mix(nn,n-vec2(cos(ph)*.42,0.),soil); }
  if(sand>.004){ lay(${L.sand},p,.3,1.,t,n); float rip=sin(dot(p,vec2(1.7,4.2))+b.r*7.); vec3 sa=t.rgb*vec3(1.42,1.36,1.28)*(.86+.24*b.r); float k=sand*(1.-dirt*.35); col=mix(col,sa,k); h=mix(h,t.a,k); nn=mix(nn,n*1.4+vec2(.38,.92)*rip*.05,k); }
  if(grav>.004){ lay(${L.gravel},p,.45,1.,t,n); float k=over(grav,t.a,h); col=mix(col,t.rgb*vec3(1.22,1.1,.94)*(.75+.4*c.r),k); h=mix(h,t.a,k); nn=mix(nn,n,k); ro=mix(ro,.84,k); }
  if(cob>.004){ float kq=kA; kA=0.; lay(${L.cobble},p,.36,0.,t,n); kA=kq; float k=over(cob,t.a*1.3,.55+.25*b.r); col=mix(col,t.rgb*vec3(.86,.76,.68)*(.7+.45*b.r),k); h=mix(h,t.a,k); nn=mix(nn,n,k); ro=mix(ro,.7,k); }
  vec3 bump=vec3(nn.x,0.,nn.y);
  if(rk>.004){ bool sx=abs(N.x)>abs(N.z); vec2 q=sx?vW.zy:vW.xy; vec2 ox=gX,oy=gY; gX=dFdx(q); gY=dFdy(q); q.y=-q.y; gX.y=-gX.y; gY.y=-gY.y; lay(${L.rock},q,.3,0.,t,n); gX=ox; gY=oy; float k=over(rk,t.a,h); vec3 rc=t.rgb*vec3(1.35,1.27,1.16)*(.75+.5*b.r); rc=mix(rc,bi.rgb*.5*(.5+t.a),smoothstep(.6,.82,N.y+(c.r-.5)*.4)*.55); col=mix(col,rc,k); h=mix(h,t.a,k); ro=mix(ro,.82,k); bump=mix(bump,sx?vec3(0.,-n.y,n.x):vec3(n.x,-n.y,0.),k); }
  col*=.84+.32*a.r;
  // shoreline
  float wl=smoothstep(.5,.02,vW.y); col*=mix(1.,.5,wl); ro=mix(ro,.35,wl*.8);
  float puddle=0.; if(uWet>.05){ puddle=smoothstep(.655-uWet*.12,.70-uWet*.12,a.r*.45+b.r*.4+dirt*.07+(.5-h)*.20)*uWet*smoothstep(.1,.03,slope)*(1.-rk*.6); }
  vec3 Nb=normalize(N+bump*1.15*(1.-puddle));
  if(uRain>.05&&puddle>.1){ vec2 rp=p*2.6; vec2 f=floor(rp); float rt=fract(uTime*1.3+hash12(f)); float d=length(fract(rp)-.5-(vec2(hash12(f+3.),hash12(f+9.))-.5)*.4); Nb.xz+=normalize(fract(rp)-.5)*sin((d-rt*.5)*40.)*smoothstep(.08,0.,abs(d-rt*.5))*(1.-rt)*.35*uRain; Nb=normalize(Nb); }
  Surf s; s.alb=mix(col,col*.35,puddle); s.N=Nb; s.rough=mix(ro,.06,puddle); s.metal=0.; s.trans=0.; s.emi=vec3(0.);
  float gd=sp.a*(1.-dirt)*(1.-soil)*(1.-rk)*(1.-sand); s.ao=mix(1.,.62,gd)*mix(1.,.5+.62*h,.8*(1.-puddle));
  if(vW.y<0.){ float ca=pow(1.-abs(texture(uNoise,p*.22+uTime*.03).r-texture(uNoise,p*.27-uTime*.025).r)*2.,9.); s.emi+=s.alb*uSunCol*ca*.5*exp(vW.y*.8); s.alb*=exp(vW.y*vec3(1.1,.5,.4)); }
  vec3 V=normalize(uCamP-vW); vec3 o=shade(s,vW,V);
  if(puddle>.05){ vec3 r=reflect(-V,normalize(mix(vec3(0.,1.,0.),Nb,.8))),k=skyC(r,false); o+=mix(vec3(lum(k)),k,.7)*puddle*.26*(.6+.4*sunShadow(vW,vec3(0.,1.,0.))); } // standing water shows the sky more than it would on a photograph
  if(puddle>.3&&uSSR>.5){ vec3 r=reflect(-V,normalize(mix(vec3(0.,1.,0.),Nb,.6))); vec4 z=ssr(vW,r); float f=.04+.96*pow(1.-max(V.y,0.),5.); o=mix(o,z.rgb,z.a*puddle*clamp(f+.18,0.,.8)); }
  gl_FragColor=vec4(o,1.);
}`;
  const m = reg(new THREE.ShaderMaterial({ uniforms: { ...U }, defines: {}, vertexShader: vs, fragmentShader: fs }));
  m.shadow = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: vs, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', colorWrite: false, side: THREE.DoubleSide });
  return m;
}

export function waterMat() {
  return reg(new THREE.ShaderMaterial({
    uniforms: { ...U }, defines: {}, transparent: true, depthWrite: false,
    vertexShader: `#include <common>
${COMMON}
varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `#include <common>
${COMMON}${LIGHT}
varying vec3 vW;
float wave(vec2 p,float t){ vec2 w=uWind.xy; mat2 m=mat2(.8,.6,-.6,.8); return texture(uNoise,p*.040+w*t*.010).r*1.5+texture(uNoise,m*p*.12-w.yx*t*.015).r*.62+texture(uNoise,p.yx*.37+w*t*.04).r*.25+texture(uNoise,m*p.yx*1.05+vec2(-w.y,w.x)*t*.06).r*.10; }
void main(){
  vec2 p=vW.xz; float gh=max(abs(p.x),abs(p.y))>WORLD*.5?-4.:groundH(p); float d=max(-gh,0.); float t=uTime;
  float e=.09,h0=wave(p,t),am=(.30+uWind.z*.40)*smoothstep(0.,.5,d+.12); vec2 sl=vec2(h0-wave(p+vec2(e,0.),t),h0-wave(p+vec2(0.,e),t))/e; vec3 N=normalize(vec3(sl.x*am,1.,sl.y*am));
  if(uRain>.05){ vec2 rp=p*2.2; vec2 f=floor(rp); float rt=fract(t*1.4+hash12(f)); vec2 o=fract(rp)-.5; float dd=length(o); N.xz+=o/(dd+.01)*sin((dd-rt*.5)*36.)*smoothstep(.09,0.,abs(dd-rt*.5))*(1.-rt)*.5*uRain; N=normalize(N);}
  vec3 V=normalize(uCamP-vW); vec3 r=reflect(-V,N); r.y=abs(r.y); vec3 rf=skyC(r,true); rf=min(rf,vec3(14.)); if(uSSR>.5){vec4 z=ssr(vW,normalize(mix(reflect(-V,vec3(0.,1.,0.)),r,.35)));rf=mix(rf,z.rgb,z.a);}
  float f=.03+.97*pow(1.-max(dot(N,V),0.),5.); float sh=sunShadow(vW,vec3(0.,1.,0.));
  vec3 amb=uSky*.5+uHor*.5+uSunCol*.28*sh; vec3 body=mix(vec3(.10,.23,.18),vec3(.010,.060,.082),1.-exp(-d*1.15))*amb*(.72+.5*smoothstep(.9,1.9,h0)); body+=vec3(.03,.14,.11)*uSunCol*sh*max(dot(N.xz,-uSunDir.xz),0.)*.9;
  vec3 H=normalize(uSunDir+V); { float nh=max(dot(normalize(N+vec3(sl.x,0.,sl.y)*.6),H),0.); body+=uSunCol*sh*(pow(nh,900.)*7.+pow(nh,90.)*.10); }
  vec2 uv=(p-uLRect.xy)/uLRect.z+.5; vec2 ed=smoothstep(.5,.45,abs(uv-.5)); vec3 L=texture(uLM,uv+N.xz*.02).rgb*ed.x*ed.y; body+=L*vec3(.06,.12,.12); rf+=L*.5*pow(max(1.-abs(N.x)*3.,0.),3.);
  float fo=texture(uNoise,p*.33+vec2(sin(t*.5),t*.04)).r; float edge=sin(d*13.-t*1.6+fo*4.)*.5+.5; float foam=smoothstep(.42,.0,d)*smoothstep(.35,.7,fo*.6+edge*.45)+smoothstep(.1,.0,d)*.6; { vec2 w=normalize(uWind.xy+1e-4),q=vec2(dot(p,w),dot(p,vec2(-w.y,w.x))); foam+=smoothstep(.70,.86,texture(uNoise,vec2(q.x*.03-t*.004,q.y*.34)).r*.75+texture(uNoise,p*.9+t*.02).g*.25)*(.10+.30*min(uWind.z,1.3))*smoothstep(.3,1.2,d); }
  vec3 c=mix(body,rf,clamp(f+.1,0.,1.)); c=mix(c,(amb*.9+L*.4),clamp(foam,0.,1.)*.8); float al=clamp((1.-exp(-d*1.7))*.9+.12+foam*.5+f*.6,0.,.97)*smoothstep(0.,.05,d);
  gl_FragColor=vec4(c,al);
}`
  }));
}

// Grass is a carpet of fixed tiles: every clump has one place in the world and never leaves it. Zooming out only thins
// the carpet: clumps are ranked, those past uDen shrink away one by one, and the rest grow a little wider.
export const TILE = 6;
export function grassMat(flower) {
  return reg(new THREE.ShaderMaterial({
    uniforms: { ...U, uDen: { value: 1 }, uWide: { value: 1 }, uFar: { value: 40 }, uEye: v3() }, defines: flower ? { FLOWER: 1 } : {}, side: THREE.DoubleSide,
    vertexShader: `#include <common>
${COMMON}
attribute vec2 iT; attribute vec4 aG; attribute vec4 aB; uniform float uDen,uWide,uFar; uniform vec3 uEye; varying vec3 vW,vN; varying vec4 vG; varying vec3 vPet; varying float vBack;
// aG: place in the tile, rank, seed. aB: blade foot offset, lean heading, blade length
void main(){
  vec2 l=aG.xy-.5; float q=floor(hash12(iT)*4.); l=q<1.?l:q<2.?vec2(-l.y,l.x):q<3.?-l:vec2(l.y,-l.x); vec2 w=(iT+.5+l)*${'6.'}; float sd=fract(aG.w+hash12(iT+7.3)); vec2 uv=wuv(w); vec4 sp=texture(uSplat,wuv(w+jag(w))),bi=texture(uBiome,uv); float ns=texture(uNoise,w*.045).r, n2=texture(uNoise,w*.013+.2).r;
  float gy=texture(uHeight,uv).r; float den=sp.a*(1.-smoothstep(.25,.5,sp.r))*(1.-sp.g)*(1.-smoothstep(.2,.5,sp.b))*(1.-smoothstep(.3,.6,bi.a))*smoothstep(.12,.45,gy);
  #ifdef FLOWER
  float keep=smoothstep(0.,.05,den*smoothstep(.52,.72,ns)*.42-sd); float H=.25+.17*hash1(sd*77.);
  #else
  float keep=smoothstep(0.,.12,den*(.5+.7*ns)-sd); float H=(.2+.42*ns*ns+.3*smoothstep(.5,.75,n2)*ns+.16*hash1(sd*51.))*mix(.75,1.2,sp.a);
  #endif
  keep*=smoothstep(uDen,uDen*.86-.001,aG.z)*smoothstep(uFar,uFar*.86,distance(w,uEye.xz));
  if(keep<.02){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec2 ouv=(w-uLRect.xy)/uLRect.z+.5; float tr=texture(uOcc,ouv).g; keep*=1.-smoothstep(.93,.99,tr); if(keep<.02){ gl_Position=vec4(2.,2.,2.,1.); return; } H*=(1.-.75*tr)*(.35+.65*keep); // trodden grass is short, under a floor there is none
  float an=sd*443.; mat2 m=mat2(cos(an),sin(an),-sin(an),cos(an));
  // each blade is a stiff spring: it bows along an arc of constant length, downwind, with its own stiffness and lag
  vec2 foot=m*aB.xy; float t=position.y; vec3 wi=windAt(w+foot-uWind.xy*hash1(sd*91.)*.8); float f=length(wi.xz), sf=.7+.6*hash1(sd*131.+aB.z);
  vec2 lean=m*vec2(cos(aB.z),sin(aB.z))*(.22+.3*hash1(sd*17.+aB.z)) + wi.xz*1.15*sf; lean+=vec2(-uWind.y,uWind.x)*sin(uDrift.w*(1.6+sf)+sd*60.+aB.z*3.)*f*.09;
  float pd=length(w-uPlayer.xz); lean+=(w-uPlayer.xz)/(pd+.05)*smoothstep(.85,.25,pd)*1.3*step(abs(gy-uPlayer.y),1.);
  float ll=min(length(lean),1.45); vec2 ld=lean/(length(lean)+1e-4); float Lb=H*aB.w; 
  #ifdef FLOWER
  ll*=.6; vec3 p=vec3(0.); p.xz=m*position.xz*1.1+ld*t*H*sin(ll*t*.5); p.y=t*H*cos(ll*t*.5); vec3 bn=vec3(ld.x*.4,1.,ld.y*.4);
  #else
  vec2 sdv=m*vec2(-sin(aB.z*1.7),cos(aB.z*1.7)); vec3 p; p.xz=foot+sdv*position.x*uWide*(.7+.6*H)+ld*t*Lb*sin(ll*t*.62); p.y=t*Lb*cos(ll*t*.62);
  vec3 tg=normalize(vec3(ld.x*sin(ll*t*1.24),cos(ll*t*1.24),ld.y*sin(ll*t*1.24))); vec3 bn=normalize(cross(vec3(sdv.x,0.,sdv.y),tg)); if(bn.y<0.)bn=-bn; bn=normalize(bn*.55+vec3(0.,1.,0.)+vec3(sdv.x,0.,sdv.y)*position.x*9.);
  #endif
  vec3 wp=vec3(w.x,gy-.02,w.y)+p; vW=wp; vN=bn; vG=vec4(bi.rgb*(.82+.36*hash1(sd*211.+aB.z)),t); vBack=f;
  float k=hash1(sd*313.); vPet=aB.w>1.5?(k<.35?vec3(.95,.92,.85):k<.6?vec3(.9,.58,.12):k<.8?vec3(.78,.16,.18):vec3(.46,.33,.75)):vec3(-1.); if(aB.w>2.5)vPet=vec3(.85,.55,.08);
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`,
    fragmentShader: `#include <common>
${COMMON}${LIGHT}
varying vec3 vW,vN; varying vec4 vG; varying vec3 vPet; varying float vBack;
void main(){ Surf s; vec4 b=texture(uNoise,vW.xz*.17),a=texture(uNoise,vW.xz*.031); vec3 g=vG.rgb*(.6+.65*b.r); g=mix(g,g*vec3(1.4,1.12,.62),smoothstep(.42,.75,a.r)*.6); g=mix(g,vec3(dot(g,vec3(.34,.5,.16)))*vec3(1.25,1.08,.72),.18+.3*vG.a*smoothstep(.5,.8,b.g));
  s.alb=g*mix(.5,1.42,vG.a)*(1.+.18*(vBack-.35))+vec3(.035,.03,.004)*vG.a*vG.a; if(vPet.x>-.5)s.alb=vPet; s.N=normalize(vN); s.rough=.7; s.metal=0.; s.ao=mix(.34,1.,vG.a); s.trans=.55*vG.a; s.emi=vec3(0.);
  gl_FragColor=vec4(shade(s,vW,normalize(uCamP-vW)),1.); }`
  }));
}
export function skyMat() {
  return new THREE.ShaderMaterial({ uniforms: { ...U }, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vD; void main(){vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww;}`,
    fragmentShader: `#include <common>
${COMMON}${LIGHT}
varying vec3 vD; void main(){gl_FragColor=vec4(skyC(normalize(vD),true),1.);}` });
}
