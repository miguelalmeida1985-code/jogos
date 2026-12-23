// Frame pipeline: shadow map → occluders → light map → HDR scene (MSAA) →
// linear depth → ambient occlusion → volumetrics → bloom chain → grade.
import * as THREE from 'three';
import { U, COMMON, LIGHT, setHQ, skyMat } from './shaders.js';
import { vnoise, clamp } from './util.js';

export const PRESETS = {
  low: { scale: .7, msaa: 0, shadow: 1024, lm: 256, vol: 0, ao: 0, ssr: 0, hq: false, grass: .35, zcap: 180, parts: 1500, bloom: 4 },
  medium: { scale: .85, msaa: 2, shadow: 2048, lm: 384, vol: 8, ao: 1, ssr: 0, hq: false, grass: .6, zcap: 280, parts: 2500, bloom: 5 },
  high: { scale: 1, msaa: 4, shadow: 3072, lm: 512, vol: 12, ao: 1, ssr: 1, hq: true, grass: 1, zcap: 420, parts: 4000, bloom: 6 },
  ultra: { scale: 1, msaa: 4, shadow: 4096, lm: 768, vol: 20, ao: 1, ssr: 1, hq: true, grass: 1.5, zcap: 600, parts: 6000, bloom: 6 },
};
const HF = THREE.HalfFloatType, FS_V = 'varying vec2 vUv; void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';

function noiseTex() {
  const S = 256, d = new Uint8Array(S * S * 4), per = (x, y, f, s) => { // tileable value noise
    const X = x * f, Y = y * f, xi = Math.floor(X), yi = Math.floor(Y); let u = X - xi, v = Y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const h = (a, b) => { let q = Math.imul((a % f + f) % f + s * 57, 374761393) + Math.imul((b % f + f) % f + s * 131, 668265263); q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) / 4294967296; };
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
  };
  const C = 14, pts = []; for (let i = 0; i < C * C; i++) pts.push([Math.random(), Math.random()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4; let f = 0, a = .5; for (let o = 0; o < 6; o++) { f += a * per(u, v, 4 << o, o + 1); a *= .52; }
    let m1 = 9, m2 = 9; const cx = Math.floor(u * C), cy = Math.floor(v * C); for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const p = pts[((cy + j + C) % C) * C + (cx + k + C) % C], dd = Math.hypot(cx + k + p[0] - u * C, cy + j + p[1] - v * C); if (dd < m1) { m2 = m1; m1 = dd; } else if (dd < m2) m2 = dd; }
    let g = 0; a = .5; for (let o = 0; o < 3; o++) { g += a * per(u, v, 48 << o, o + 11); a *= .6; } let s = 0; a = .55; for (let o = 0; o < 4; o++) { s += a * per(u * .999, v, 1, 1) * 0 + a * (() => { const fx = 3 << o, fy = 24 << o; const X = u * fx, Y = v * fy, xi = Math.floor(X), yi = Math.floor(Y); let q = X - xi, w = Y - yi; q = q * q * (3 - 2 * q); w = w * w * (3 - 2 * w); const h = (A, B) => { let z = Math.imul(A % fx + o * 77 + 5, 374761393) + Math.imul(B % fy + o * 31, 668265263); z = Math.imul(z ^ z >>> 13, 1274126177); return ((z ^ z >>> 16) >>> 0) / 4294967296; }; return (h(xi, yi) * (1 - q) + h(xi + 1, yi) * q) * (1 - w) + (h(xi, yi + 1) * (1 - q) + h(xi + 1, yi + 1) * q) * w; })(); a *= .55; }
    d[i] = clamp((f - .5) * 1.75 + .5) * 255; d[i + 1] = clamp((m2 - m1) * 1.15) * 255; d[i + 2] = clamp(g * .9) * 255; d[i + 3] = clamp((s - .55) * 1.6 + .5) * 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export class Renderer {
  constructor(canvas) {
    const r = this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true; this.cam = new THREE.PerspectiveCamera(34, 1, .5, 420);
    this.fx = new THREE.Scene(); // transparent layer drawn after opaques
    U.uNoise.value = noiseTex();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat()); this.sky.frustumCulled = false; this.sky.renderOrder = -100; this.scene.add(this.sky);
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.lights = []; this.occ = []; this.shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 220); this.focus = new THREE.Vector3(); this.shadowR = 40;
    this.post = { exposure: 1, bloom: .07, fogD: .004, fogH: .06, fogCol: new THREE.Vector3(.5, .6, .7), tint: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3(), sat: 1.08, vig: .35, dof: 1, focusD: 22, hurt: 0, aber: 0, fade: 0, glowV: .1, shaft: .02, contrast: 1.04 };
    this._mats(); this._lightPass();
  }
  _mats() {
    const mk = (fs, u, d = {}) => new THREE.ShaderMaterial({ vertexShader: FS_V, fragmentShader: fs, uniforms: u, defines: d, depthTest: false, depthWrite: false });
    const S = () => ({ value: null });
    this.mLin = mk(`varying vec2 vUv; uniform highp sampler2D tD; uniform vec2 uNF; void main(){float d=texelFetch(tD,ivec2(gl_FragCoord.xy)*2,0).r; float z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); gl_FragColor=vec4(z,0.,0.,1.);}`, { tD: S(), uNF: { value: new THREE.Vector2(.5, 420) } });
    this.mAO = mk(`varying vec2 vUv; uniform highp sampler2D tZ; uniform vec4 uPr; uniform vec2 uPx; 
      vec3 vp(vec2 u){float z=texture2D(tZ,u).r; return vec3((u*2.-1.)*uPr.xy*z,-z);} float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){ vec3 p=vp(vUv); if(-p.z>120.){gl_FragColor=vec4(1.);return;} vec3 a=vp(vUv+vec2(uPx.x,0.))-p,b=p-vp(vUv-vec2(uPx.x,0.)),c=vp(vUv+vec2(0.,uPx.y))-p,d=p-vp(vUv-vec2(0.,uPx.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float r=.85,sr=r/(-p.z)/uPr.y*.5; float ph=ign(gl_FragCoord.xy)*6.2832,o=0.; for(int i=0;i<10;i++){float t=(float(i)+.6)/10.;float an=float(i)*2.4+ph; vec2 u=vUv+vec2(cos(an)*uPr.y/uPr.x,sin(an))*sr*t; vec3 v=vp(u)-p; float dd=dot(v,v); o+=max(dot(v,n)-.02-.002*-p.z,0.)/(dd+.03)*smoothstep(r*r*1.4,0.,dd);} gl_FragColor=vec4(max(0.,1.-o*.17)); }`, { tZ: S(), uPr: { value: new THREE.Vector4() }, uPx: { value: new THREE.Vector2() } });
    this.mVol = mk(`#include <common>
${COMMON}${LIGHT}
      varying vec2 vUv; uniform highp sampler2D tZ; uniform mat4 uIV; uniform vec4 uPr; uniform vec3 uFogCol; uniform vec4 uFog; uniform float uShaft;
      void main(){ float z=min(texture(tZ,vUv).r,160.); vec3 dv=vec3((vUv*2.-1.)*uPr.xy,-1.); vec3 rd=mat3(uIV)*dv; vec3 ro=uCamP; float L=length(rd); rd/=L; float D=z*L;
        float t0=0.; if(rd.y<-.01&&ro.y>9.)t0=max(0.,(9.-ro.y)/rd.y); t0=min(t0,D*.95); float st=(min(D,t0+95.)-t0)/float(STEPS),t=t0+st*(float((((int(gl_FragCoord.x)^int(gl_FragCoord.y))&1)<<3)|((int(gl_FragCoord.y)&1)<<2)|((((int(gl_FragCoord.x)>>1)^(int(gl_FragCoord.y)>>1))&1)<<1)|((int(gl_FragCoord.y)>>1)&1))+.5)/16.; vec3 acc=vec3(0.); float T=1.; float ms=pow(max(dot(rd,uSunDir),0.),4.)*1.6+.35;
        for(int i=0;i<STEPS;i++){ vec3 p=ro+rd*t; float gh=groundH(p.xz); float h=max(p.y-max(gh,0.),0.); float nz=texture(uNoise,p.xz*.018+uTime*.006*uWind.xy+p.y*.02).r; float den=uFog.x+uFog.y*exp(-h*uFog.z)*smoothstep(.25,.75,nz)*1.6;
          vec4 s=uShadowMat*vec4(p,1.); vec3 c=s.xyz*.5+.5; float sh=1.; if(all(lessThan(abs(c.xy-.5),vec2(.49))))sh=texture(uShadowMap,vec3(c.xy,c.z-.001));
          vec2 uv=(p.xz-uLRect.xy)/uLRect.z+.5; vec2 e=smoothstep(.5,.44,abs(uv-.5)); vec3 lm=textureLod(uLM,uv,1.5).rgb*e.x*e.y*exp(-h*.42);
          float a=1.-exp(-den*st); acc+=T*(a*(uFogCol+uSunCol*sh*ms*.12)+uSunCol*sh*ms*uShaft*st*exp(-h*.12)+lm*uFog.w*st*(.35+nz)); T*=1.-a; t+=st; }
        gl_FragColor=vec4(acc,T); }`, { ...U, tZ: S(), uIV: { value: new THREE.Matrix4() }, uPr: { value: new THREE.Vector4() }, uFogCol: { value: this.post.fogCol }, uFog: { value: new THREE.Vector4() }, uShaft: { value: .02 } }, { STEPS: 12 });
    this.mDown = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uTh; vec3 s(float x,float y){return min(texture2D(tC,vUv+vec2(x,y)*uPx).rgb,vec3(40.));}
      void main(){ vec3 c=s(0.,0.)*.125+(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125+(s(0.,-2.)+s(0.,2.)+s(-2.,0.)+s(2.,0.))*.0625+(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125; if(uTh>0.){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uTh*.6,uTh*2.2,l);} gl_FragColor=vec4(c,1.); }`, { tC: S(), uPx: { value: new THREE.Vector2() }, uTh: { value: 0 } });
    this.mUp = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec2 p=uPx; vec3 c=texture2D(tC,vUv).rgb*4.+(texture2D(tC,vUv+vec2(p.x,0.)).rgb+texture2D(tC,vUv-vec2(p.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,p.y)).rgb+texture2D(tC,vUv-vec2(0.,p.y)).rgb)*2.+texture2D(tC,vUv+p).rgb+texture2D(tC,vUv-p).rgb+texture2D(tC,vUv+vec2(p.x,-p.y)).rgb+texture2D(tC,vUv+vec2(-p.x,p.y)).rgb; gl_FragColor=vec4(c/16.,1.); }`, { tC: S(), uPx: { value: new THREE.Vector2() } }); this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    // the last mix reads full-size depth, so the half-size effects stop exactly at every silhouette
    this.mFin = mk(`varying vec2 vUv; uniform sampler2D tC,tAO,tV,tB,tH,tQ; uniform highp sampler2D tZ,tD; uniform vec2 uNF; uniform vec2 uPx; uniform vec4 uA,uB2; uniform vec3 uTint,uLift; uniform float uTime,uHasV,uHasAO,uSat,uHurt,uAber,uFade,uCon;
      vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
      void main(){ float d=texelFetch(tD,ivec2(vUv*vec2(textureSize(tD,0))),0).r,z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); vec2 q=vUv-.5; vec3 c; if(uAber>.001){vec2 o=q*uAber*.03; c=vec3(texture2D(tC,vUv+o).r,texture2D(tC,vUv).g,texture2D(tC,vUv-o).b);} else c=texture2D(tC,vUv).rgb;
        float coc=clamp((abs(z-uA.w)-uA.w*.42)/(uA.w*1.1),0.,1.)*uB2.x*.8; // sharp where the fight is, soft only far away or right against the lens
        if(coc>.01){ vec3 h=texture2D(tH,vUv).rgb,qq=texture2D(tQ,vUv).rgb; c=mix(c,h,smoothstep(0.,.45,coc)); c=mix(c,qq,smoothstep(.4,1.,coc)*.85);}
        if(uHasAO>.5){ float a=0.,W=0.; for(int i=0;i<4;i++){vec2 u=vUv+(vec2(float(i&1),float(i>>1))-.5)*uPx*2.; float w=1./(1.+max(0.,abs(texture2D(tZ,u).r-z)-z*.02)*30.); a+=texture2D(tAO,u).r*w; W+=w;} a/=W; float l=max(c.r,max(c.g,c.b)); c*=mix(a,1.,smoothstep(1.2,4.,l)); }
        if(uHasV>.5){ vec4 v=vec4(0.); float W=0.; for(int i=0;i<16;i++){vec2 u=vUv+(vec2(float(i&3),float(i>>2))-1.5)*uPx*2.; float w=1./(1.+max(0.,abs(texture2D(tZ,u).r-z)-z*.02)*30.); v+=texture2D(tV,u)*w; W+=w;} v/=W; c=c*v.a+v.rgb; }
        c+=texture2D(tB,vUv).rgb*uA.y; c*=uA.x*uTint; c=aces(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),uCon); c+=uLift*(1.-l)*(1.-l);
        float vg=dot(q*vec2(1.05,1.15),q*vec2(1.05,1.15)); c*=1.-uA.z*smoothstep(.08,.62,vg); c=mix(c,vec3(.34,.012,.01)*(l*1.5+.12),uHurt*.85*smoothstep(.14,.60,vg)); 
        c=pow(max(c,0.),vec3(1./2.2)); c=clamp(c,0.,1.)*(1.-uFade); gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114))); }`,
      { tC: S(), tAO: S(), tV: S(), tB: S(), tH: S(), tQ: S(), tZ: S(), tD: S(), uNF: { value: new THREE.Vector2(.5, 420) }, uPx: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector4() }, uB2: { value: new THREE.Vector4() }, uTint: { value: this.post.tint }, uLift: { value: this.post.lift }, uTime: U.uTime, uHasV: { value: 1 }, uHasAO: { value: 1 }, uSat: { value: 1 }, uHurt: { value: 0 }, uAber: { value: 0 }, uFade: { value: 0 }, uCon: { value: .2 } });
    // last pass: smooths the edges the half-size effects leave behind and brings back fine detail everywhere else
    this.mAA = mk(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uTime; vec4 s(float x,float y){return texture2D(tC,vUv+vec2(x,y)*uPx);}
      void main(){ vec4 M=s(0.,0.),n=s(0.,-1.),e=s(1.,0.),w=s(-1.,0.),b=s(0.,1.); float a=s(-1.,-1.).a,c=s(1.,-1.).a,d=s(-1.,1.).a,f=s(1.,1.).a;
        float lo=min(M.a,min(min(n.a,b.a),min(e.a,w.a))),hi=max(M.a,max(max(n.a,b.a),max(e.a,w.a))),R=hi-lo; vec3 o;
        if(R<max(.055,hi*.16)){ vec3 k=(n.rgb+e.rgb+w.rgb+b.rgb)*.25; o=M.rgb+clamp((M.rgb-k)*.45,-.05,.05); }
        else { vec2 g=vec2((d+f)-(a+c),(a+d)-(c+f)); float r=max((a+c+d+f)*.03125,.0078),q=1./(min(abs(g.x),abs(g.y))+r); g=clamp(g*q,-6.,6.); vec3 A=.5*(s(g.x*-.16667,g.y*-.16667).rgb+s(g.x*.16667,g.y*.16667).rgb),B=A*.5+.25*(s(g.x*-.5,g.y*-.5).rgb+s(g.x*.5,g.y*.5).rgb); float l=dot(B,vec3(.299,.587,.114)); o=(l<min(lo,min(min(a,c),min(d,f)))||l>max(hi,max(max(a,c),max(d,f))))?A:B; }
        o+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(.06711056,.00583715))))-.5)*.012; gl_FragColor=vec4(o,1.); }`, { tC: S(), uPx: { value: new THREE.Vector2() }, uTime: U.uTime });
  }
  _lightPass() {
    const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    this.MAXL = 160; this.MAXO = 1400;
    const lg = quad(); this.lA = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXL * 4), 4); this.lB = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXL * 4), 4); lg.setAttribute('iA', this.lA); lg.setAttribute('iB', this.lB);
    this.lMesh = new THREE.Mesh(lg, new THREE.ShaderMaterial({ uniforms: { uOcc: U.uOcc, uLRect: U.uLRect }, defines: { ST: 14 }, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 iA,iB; uniform vec4 uLRect; varying vec2 vP; varying vec4 vA,vB; void main(){vA=iA;vB=iB;vP=iA.xy+position.xy*iA.z; gl_Position=vec4((vP-uLRect.xy)/uLRect.z*2.,0.,1.);}`,
      fragmentShader: `varying vec2 vP; varying vec4 vA,vB; uniform sampler2D uOcc; uniform vec4 uLRect; float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
        void main(){ vec2 d=vA.xy-vP; float r=length(d),x=r/vA.z; if(x>1.)discard; float f=1.-x*x; f=f*f/(1.+r*r*3./vA.z); float T=1.; if(vA.w>=0.){ float j=ign(gl_FragCoord.xy); for(int i=0;i<ST;i++){float t=(float(i)+j)/float(ST); float m=t*r; if(m<.45||r-m<vA.w)continue; float o=texture2D(uOcc,(vP+d*t-uLRect.xy)/uLRect.z+.5).r; T*=1.-o*min(1.,r/float(ST)*3.2);} } gl_FragColor=vec4(vB.rgb*f*mix(.07,1.,T),1.); }` })); this.lMesh.frustumCulled = false;
    const og = quad(); this.oA = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXO * 4), 4); this.oB = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXO * 4), 4); og.setAttribute('iA', this.oA); og.setAttribute('iB', this.oB);
    this.oMesh = new THREE.Mesh(og, new THREE.ShaderMaterial({ uniforms: { uLRect: U.uLRect }, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 iA,iB; uniform vec4 uLRect; varying vec2 vQ; varying vec4 vA,vB; void main(){vA=iA;vB=iB; vQ=position.xy*(iA.zw+.3); float c=cos(iB.x),s=sin(iB.x); vec2 w=vec2(c*vQ.x+s*vQ.y,-s*vQ.x+c*vQ.y)+iA.xy; gl_Position=vec4((w-uLRect.xy)/uLRect.z*2.,0.,1.);}`,
      fragmentShader: `varying vec2 vQ; varying vec4 vA,vB; void main(){ float d; if(vB.y>.5)d=length(vQ)-vA.z; else {vec2 q=abs(vQ)-vA.zw; d=length(max(q,0.))+min(max(q.x,q.y),0.);} float a=smoothstep(.2,-.05,d); gl_FragColor=vec4(a*vB.z,a*vB.w,0.,1.); }` })); this.oMesh.frustumCulled = false;
    this.lScene = new THREE.Scene(); this.lScene.add(this.lMesh); this.oScene = new THREE.Scene(); this.oScene.add(this.oMesh);
  }
  configure(p) {
    this.p = p; const o = (w, h, t, f = THREE.LinearFilter, ex = {}) => new THREE.WebGLRenderTarget(w, h, { type: t, minFilter: f, magFilter: f, depthBuffer: false, ...ex });
    this.shadowRT?.dispose(); const s = this.shadowRT = new THREE.WebGLRenderTarget(p.shadow, p.shadow, { depthBuffer: true, format: THREE.RedFormat }); s.depthTexture = new THREE.DepthTexture(p.shadow, p.shadow, THREE.UnsignedIntType); s.depthTexture.compareFunction = THREE.LessEqualCompare; s.depthTexture.minFilter = s.depthTexture.magFilter = THREE.LinearFilter; U.uShadowMap.value = s.depthTexture;
    this.lmRT?.dispose(); this.occRT?.dispose(); this.lmRT = o(p.lm, p.lm, HF, THREE.LinearFilter, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.occRT = o(p.lm, p.lm, THREE.UnsignedByteType); U.uLM.value = this.lmRT.texture; U.uOcc.value = this.occRT.texture; U.uLRect.value.w = 1 / p.lm;
    this.mVol.defines.STEPS = Math.max(p.vol, 1); this.mVol.needsUpdate = true; U.uSSR.value = p.ssr; setHQ(p.hq); this.resize(true);
  }
  resize(force) {
    const c = this.gl.domElement, dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(320, Math.round(innerWidth * dpr * this.p.scale)), h = Math.max(200, Math.round(innerHeight * dpr * this.p.scale));
    if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h; this.gl.setPixelRatio(1); this.gl.setSize(w, h, false); c.style.width = '100%'; c.style.height = '100%';
    const o = (w, h, t, f = THREE.LinearFilter, ex = {}) => new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: t, minFilter: f, magFilter: f, depthBuffer: false, ...ex });
    for (const k of ['rt', 'rz', 'rao', 'rv', 'rl']) this[k]?.dispose(); this.mips?.forEach(m => m.dispose());
    this.rt = o(w, h, HF, THREE.LinearFilter, { samples: this.p.msaa, depthBuffer: true }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.rl = o(w, h, THREE.UnsignedByteType); this.rz = o(w / 2, h / 2, THREE.FloatType, THREE.NearestFilter, { format: THREE.RedFormat }); this.rao = o(w / 2, h / 2, THREE.UnsignedByteType); this.rv = o(w / 2, h / 2, HF); this.mips = []; for (let i = 0; i < this.p.bloom + 1; i++) this.mips.push(o(w >> i + 1, h >> i + 1, HF));
    U.uPrevCol.value = this.mips[0].texture; U.uPrevZ.value = this.rz.texture; this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  pass(m, rt) { this.quad.material = m; this.gl.setRenderTarget(rt); this.gl.render(this.qs, this.qc); }
  // lights: push {x,z,r,c:[r,g,b],s: skip radius or -1 for no occlusion}
  render() {
    const gl = this.gl, p = this.p, cam = this.cam, P = this.post; gl.info.reset(); cam.updateMatrixWorld(); U.uCamP.value.setFromMatrixPosition(cam.matrixWorld);
    // light-map window
    const S = U.uLRect.value.z = clamp(this.shadowR * 2.1, 50, 150), tx = S / p.lm * 4; U.uLRect.value.x = Math.round(this.focus.x / tx) * tx; U.uLRect.value.y = Math.round(this.focus.z / tx) * tx;
    // shadow camera, snapped to texels
    const R = this.shadowR, sc = this.shadowCam; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.position.copy(this.focus).addScaledVector(U.uSunDir.value, 100); sc.lookAt(this.focus); sc.updateMatrixWorld(); const t = 2 * R / p.shadow, m = sc.matrixWorldInverse, f = this.focus.clone().applyMatrix4(new THREE.Matrix4().extractRotation(m)); const dx = Math.round(f.x / t) * t - f.x, dy = Math.round(f.y / t) * t - f.y; const right = new THREE.Vector3().setFromMatrixColumn(sc.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(sc.matrixWorld, 1); sc.position.addScaledVector(right, dx).addScaledVector(up, dy); sc.updateMatrixWorld(); sc.updateProjectionMatrix(); U.uShadowMat.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); U.uShadowTexel.value = t;
    const sw = [], hid = []; this.scene.traverseVisible(o => { if (o.isMesh) { if (o.material.shadow && !o.noShadow) { sw.push(o, o.material); } else hid.push(o); } });
    for (let i = 0; i < sw.length; i += 2) sw[i].material = sw[i + 1].shadow; for (const o of hid) o.visible = false;
    U.uShadowMap.value = null; gl.setRenderTarget(this.shadowRT); gl.clear(true, true, false); gl.render(this.scene, sc); U.uShadowMap.value = this.shadowRT.depthTexture;
    for (let i = 0; i < sw.length; i += 2) sw[i].material = sw[i + 1]; for (const o of hid) o.visible = true;
    // occluders and lights
    const oc = this.occ, no = Math.min(oc.length / 8, this.MAXO); for (let i = 0; i < no; i++) { this.oA.array.set([oc[i * 8], oc[i * 8 + 1], oc[i * 8 + 2], oc[i * 8 + 3]], i * 4); this.oB.array.set([oc[i * 8 + 4], oc[i * 8 + 5], oc[i * 8 + 6], oc[i * 8 + 7]], i * 4); } this.oA.needsUpdate = this.oB.needsUpdate = true; this.oMesh.geometry.instanceCount = no; const cc = this._cc ||= new THREE.Color(0); gl.setClearColor(cc, 1); gl.setRenderTarget(this.occRT); gl.clear(true, false, false); if (no) gl.render(this.oScene, this.qc);
    const L = this.lights, nl = Math.min(L.length, this.MAXL); for (let i = 0; i < nl; i++) { const l = L[i]; this.lA.array.set([l.x, l.z, l.r, l.s ?? .3], i * 4); this.lB.array.set([l.c[0], l.c[1], l.c[2], 1], i * 4); } this.lA.needsUpdate = this.lB.needsUpdate = true; this.lMesh.geometry.instanceCount = nl; gl.setRenderTarget(this.lmRT); gl.clear(true, false, false); if (nl) gl.render(this.lScene, this.qc);
    // main
    gl.setRenderTarget(this.rt); gl.clear(true, true, false); gl.render(this.scene, cam); gl.render(this.fx, cam);
    this.stats = { calls: gl.info.render.calls, tris: gl.info.render.triangles };
    const th = Math.tan(cam.fov * Math.PI / 360), pr = [th * cam.aspect, th]; this.mLin.uniforms.tD.value = this.rt.depthTexture; this.mLin.uniforms.uNF.value.set(cam.near, cam.far); this.pass(this.mLin, this.rz);
    if (p.ao) { const u = this.mAO.uniforms; u.tZ.value = this.rz.texture; u.uPr.value.set(pr[0], pr[1], 0, 0); u.uPx.value.set(1 / this.rz.width, 1 / this.rz.height); this.pass(this.mAO, this.rao); }
    { const u = this.mVol.uniforms; if (p.vol) { u.tZ.value = this.rz.texture; u.uIV.value.copy(cam.matrixWorld); u.uPr.value.set(pr[0], pr[1], 0, 0); u.uFog.value.set(P.fogD, P.fogH, .55, P.glowV); u.uShaft.value = P.shaft; this.pass(this.mVol, this.rv); } }
    // bloom
    const mp = this.mips; let src = this.rt; for (let i = 0; i < mp.length; i++) { const u = this.mDown.uniforms; u.tC.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uTh.value = i === 2 ? 1.0 : 0; this.pass(this.mDown, mp[i]); src = mp[i]; }
    for (let i = mp.length - 1; i > 2; i--) { const u = this.mUp.uniforms; u.tC.value = mp[i].texture; u.uPx.value.set(1 / mp[i].width, 1 / mp[i].height); this.pass(this.mUp, mp[i - 1]); }
    const u = this.mFin.uniforms; u.tC.value = this.rt.texture; u.tAO.value = this.rao.texture; u.tV.value = this.rv.texture; u.tB.value = mp[2].texture; u.tH.value = mp[0].texture; u.tQ.value = mp[1].texture; u.tZ.value = this.rz.texture; u.tD.value = this.rt.depthTexture; u.uNF.value.set(this.cam.near, this.cam.far); u.uPx.value.set(1 / this.w, 1 / this.h); u.uA.value.set(P.exposure, P.bloom, P.vig, P.focusD); u.uB2.value.x = P.dof; u.uHasV.value = p.vol ? 1 : 0; u.uHasAO.value = p.ao; u.uSat.value = P.sat; u.uHurt.value = P.hurt; u.uAber.value = P.aber; u.uFade.value = P.fade; u.uCon.value = clamp(P.contrast - 1, 0, 1); this.pass(this.mFin, this.rl); this.mAA.uniforms.tC.value = this.rl.texture; this.mAA.uniforms.uPx.value.set(1 / this.w, 1 / this.h); this.pass(this.mAA, null);
    U.uPrevVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uPrevV.value.copy(cam.matrixWorldInverse);
  }
  // Studio thumbnails: every icon in the UI is a render of the real model
  thumb(mesh, { yaw = .6, pitch = .35, size = 160, pad = 1.12, bg = null, frame = null } = {}) {
    const gl = this.gl, T = (this._tR ||= {})[size] ||= new THREE.WebGLRenderTarget(size * 2, size * 2, { samples: 4, type: THREE.UnsignedByteType }), sc = this._tS ||= new THREE.Scene(), cm = this._tC ||= new THREE.PerspectiveCamera(22, 1, .05, 60);
    if (!this.mT) { this.mT = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec4 color,aMat; varying vec4 vC,vM; varying vec3 vN,vP; void main(){vC=color;vM=aMat;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec4 vC,vM; varying vec3 vN,vP; vec3 env(vec3 r){float k=smoothstep(.1,.9,dot(r,normalize(vec3(-.5,.8,.6))));float b=smoothstep(.75,.95,dot(r,normalize(vec3(.9,.1,-.3))));return mix(vec3(.1,.12,.16),vec3(.75,.8,.85),r.y*.5+.5)*.55+k*k*vec3(2.6,2.3,1.9)+b*vec3(.5,1.1,1.1)*1.5;}
      void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vP); if(dot(N,V)<0.)N=-N; vec3 L=normalize(vec3(-.5,.9,.7)); vec3 D=vC.rgb*(1.-vM.y),F0=mix(vec3(.04),vC.rgb,vM.y); vec3 c=D*(vec3(2.2,2.05,1.8)*max(dot(N,L),0.)+mix(vec3(.25,.2,.22),vec3(.6,.7,.8),N.y*.5+.5)*vC.a); float a=vM.x*vM.x; vec3 H=normalize(L+V); float nh=max(dot(N,H),0.),d=nh*nh*(a*a-1.)+1.; c+=F0*min(a*a/(3.14*d*d),12.)*1.2*max(dot(N,L),0.); c+=env(reflect(-V,N))*(F0+(1.-F0)*pow(1.-max(dot(N,V),0.),5.)*(1.-vM.x))*(1.-vM.x*.5); c+=vC.rgb*min(vM.z,3.)*.7; c+=vec3(.25,.75,.7)*pow(1.-max(dot(N,V),0.),3.)*.35; c=c/(c+.75)*1.35; gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.); }` }); }
    let o, r = 0; const c = new THREE.Vector3(); if (frame) { o = mesh; c.set(...frame.c); r = frame.r; } else { const g = mesh.geometry || mesh; o = new THREE.Mesh(g, this.mT); g.computeBoundingBox(); g.boundingBox.getCenter(c); const P = g.attributes.position; for (let i = 0; i < P.count; i += P.count > 600 ? 3 : 1) r = Math.max(r, Math.hypot(P.getX(i) - c.x, P.getY(i) - c.y, P.getZ(i) - c.z)); o.position.copy(c).negate(); } const hold = new THREE.Group(); hold.add(o); sc.add(hold); const at = frame ? c : new THREE.Vector3();
    const D = r * pad / Math.sin(11 * Math.PI / 180); cm.position.set(Math.sin(yaw) * Math.cos(pitch) * D, Math.sin(pitch) * D, Math.cos(yaw) * Math.cos(pitch) * D).add(at); cm.lookAt(at); cm.near = Math.max(D - r * 2, .02); cm.far = D + r * 3; cm.updateProjectionMatrix();
    gl.setClearColor(new THREE.Color(0), 0); gl.setRenderTarget(T); gl.clear(true, true, false); gl.render(sc, cm); const n = size * 2, buf = new Uint8Array(n * n * 4); gl.readRenderTargetPixels(T, 0, 0, n, n, buf); sc.remove(hold); gl.setRenderTarget(null); gl.setClearColor(this._cc || new THREE.Color(0), 1);
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'), im = x.createImageData(n, n); for (let y = 0; y < n; y++) im.data.set(buf.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(im, 0, 0); if (frame) { const out = document.createElement('canvas'); out.width = out.height = size; const q = out.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(cv, 0, 0, size, size); return out; }
    // crop to content
    let x0 = n, y0 = n, x1 = 0, y1 = 0; for (let y = 0; y < n; y += 2) for (let q = 0; q < n; q += 2) if (im.data[(y * n + q) * 4 + 3] > 20) { x0 = Math.min(x0, q); x1 = Math.max(x1, q); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const w = Math.max(x1 - x0, y1 - y0, 4) * 1.08, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, out = document.createElement('canvas'); out.width = out.height = size; const q = out.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(cv, cx - w / 2, cy - w / 2, w, w, 0, 0, size, size); return out;
  }
}
