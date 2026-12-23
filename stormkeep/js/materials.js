// Shared uniforms, storm fog, the pooled light system and the "rig" material used by nearly every object.
import * as THREE from 'three';
import { noise2, fbm2, TAU } from './util.js';

export const MAX_L = 28;
export const U = {
  uTime: { value: 0 }, uFx: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 60, -40, 0) },
  uNoise: { value: null }, uFogD: { value: 0.0072 }, uWet: { value: 1 },
  uFogLow: { value: new THREE.Color(0.012, 0.018, 0.05) }, uFogHigh: { value: new THREE.Color(0.035, 0.05, 0.11) },
  uLp: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4()) },
  uLc: { value: Array.from({ length: MAX_L }, () => new THREE.Vector3()) },
  uLn: { value: 0 },
};

// One tiling texture feeds rock, clouds, water, fog and smoke. R fbm, G cell edges, B cell id, A fine noise.
export function makeNoiseTexture(S = 256) {
  const d = new Uint8Array(S * S * 4), C = 10, pts = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + .15 + .7 * noise2(i * 7.3 + .5, j * 3.1 + .5, 3)) / C, (j + .15 + .7 * noise2(i * 2.7 + .5, j * 9.1 + .5, 8)) / C, noise2(i * 5.5 + .3, j * 6.6 + .3, 21)]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, k = (y * S + x) * 4; let a = 9, b = 9, id = 0;
    const ci = Math.floor(u * C), cj = Math.floor(v * C);
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const P = pts[((cj + q + C) % C) * C + ((ci + p + C) % C)]; let dx = Math.abs(P[0] - u), dy = Math.abs(P[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const e = Math.hypot(dx, dy) * C; if (e < a) { b = a; a = e; id = P[2]; } else if (e < b) b = e;
    }
    d[k] = 255 * Math.min(1, Math.max(0, (fbm2(u * 8, v * 8, 5, 4, 8) - .5) * 1.7 + .5));
    d[k + 1] = 255 * Math.min(1, (b - a) * 1.6); d[k + 2] = 255 * id; d[k + 3] = 255 * fbm2(u * 32, v * 32, 3, 9, 32);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const GLSL_COMMON = /* glsl */`
uniform float uTime, uFx, uFogD, uWet; uniform vec4 uFlash; uniform sampler2D uNoise; uniform vec3 uFogLow, uFogHigh;
uniform vec4 uLp[${MAX_L}]; uniform vec3 uLc[${MAX_L}]; uniform int uLn;
vec3 stormFog(vec3 col, vec3 wp){
  vec3 d = wp - cameraPosition; float L = length(d); vec3 dir = d / L;
  float n = texture2D(uNoise, wp.xz * .011 + vec2(uTime * .006, uTime * .003)).r;
  float n2 = texture2D(uNoise, wp.xz * .031 - vec2(uTime * .011, 0.)).r;
  float f = 1. - exp(-pow(L * uFogD, 2.2));
  float hf = smoothstep(-3., -34., wp.y + (n - .5) * 9.);
  float mist = smoothstep(3.6, -1.6, wp.y) * smoothstep(.42, .85, n * .6 + n2 * .5) * .2;
  float a = clamp(1. - (1. - f) * (1. - hf * .93) * (1. - mist), 0., 1.);
  vec3 fc = mix(uFogLow, uFogHigh, smoothstep(-.75, .15, dir.y)) * (.75 + n * .6);
  fc += vec3(.36, .46, .95) * uFlash.w * .3 * exp(-distance(wp, uFlash.xyz) * .018);
  return mix(col, fc, a);
}
vec3 stormLights(vec3 wp, vec3 n, vec3 v, vec3 alb, float rough){
  vec3 o = vec3(0.); float gl = mix(260., 5., sqrt(rough)); float ks = (1. - rough) * (1. - rough) * 1.6 + .03;
  for (int i = 0; i < ${MAX_L}; i++) { if (i >= uLn) break;
    vec3 l = uLp[i].xyz - wp; float d2 = dot(l, l), r = uLp[i].w; if (d2 > r * r) continue;
    float d = sqrt(d2) + .001; l /= d; float a = 1. - d / r; a = a * a / (1. + d2 * .06);
    float nl = max(dot(n, l) * .75 + .25, 0.); vec3 h = normalize(l + v);
    o += uLc[i] * a * (alb * nl + ks * pow(max(dot(n, h), 0.), gl));
  }
  return o;
}`;

export function useShared(shader) { for (const k in U) shader.uniforms[k] = U[k]; }

// Joint kinds understood by the vertex shader.
export const J = { SWING: 1, SPIN: 2, BOB: 3, YAW: 4, PITCH: 5, RECOIL: 6, ACT: 7, PULSE: 8, LIFT: 9, SWAY: 10 };
export const MAX_J = 44;

const RIG_VERT = /* glsl */`
uniform vec4 uJ[${MAX_J * 3}];
attribute vec4 aCol; attribute vec2 aMat; attribute vec3 aJ;
attribute vec4 iA, iB, iC, iTint;
vec3 rotA(vec3 p, vec3 k, float a){ float c = cos(a), s = sin(a); return p * c + cross(k, p) * s + k * dot(k, p) * (1. - c); }
void rigJ(float idx, inout vec3 p, inout vec3 n){
  if (idx < -.5) return; int i = int(idx + .5) * 3; vec4 a = uJ[i], b = uJ[i + 1], c = uJ[i + 2]; float k = a.w, g = 0.;
  if (k < 1.5) g = b.w * sin(iA.x * c.x + c.y);
  else if (k < 2.5) g = iA.x * c.x + c.y;
  else if (k < 3.5) { p += b.xyz * b.w * sin(uFx * c.x + c.y + iA.y * 6.28); return; }
  else if (k < 4.5) g = iC.x;
  else if (k < 5.5) g = iC.y * b.w;
  else if (k < 6.5) { p += b.xyz * b.w * iC.z; return; }
  else if (k < 7.5) g = b.w * iC.w;
  else if (k < 8.5) { p = a.xyz + (p - a.xyz) * (1. + b.w * sin(uFx * c.x + c.y + iA.y * 6.28) + c.z * iC.z); return; }
  else if (k < 9.5) g = b.w * max(0., sin(iA.x * c.x + c.y));
  else g = b.w * sin(uFx * c.x + c.y + iA.y * 6.28 + dot(p - a.xyz, p - a.xyz) * c.z);
  p = a.xyz + rotA(p - a.xyz, b.xyz, g); n = rotA(n, b.xyz, g);
}
void rigAll(inout vec3 p, inout vec3 n){ rigJ(aJ.x, p, n); rigJ(aJ.y, p, n); rigJ(aJ.z, p, n); }`;

const RIG_FRAG = /* glsl */`
varying vec4 vCol; varying vec2 vMat; varying vec3 vWp, vRp; varying vec4 vA, vB, vC, vTint;
float rigH(vec3 p){ return texture2D(uNoise, p.xy * .23 + p.z * .17).r * .6 + texture2D(uNoise, p.zy * .31 + p.x * .13).a * .4; }`;

const depthCache = new Map();
/** Material for rigged, instanced geometry. mode: 'enemy' | 'tower' | 'prop' | 'ghost' */
export function rigMaterial(joints, mode = 'prop', opts = {}) {
  const uJ = { value: joints };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: mode === 'ghost', side: opts.double || mode === 'ghost' ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: opts.env ?? 1 });
  const def = `#define M_${mode.toUpperCase()}\n#define M_MINR ${mode === 'enemy' ? '.36' : '.07'}\n`;
  const vert = (s) => def + s.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + RIG_VERT + 'varying vec4 vCol; varying vec2 vMat; varying vec3 vWp, vRp; varying vec4 vA, vB, vC, vTint;');
  m.onBeforeCompile = (sh) => {
    useShared(sh); sh.uniforms.uJ = uJ;
    sh.vertexShader = vert(sh.vertexShader)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; vec3 rigP = position; rigAll(rigP, objectNormal);
        #ifdef M_GHOST
        { float k = smoothstep(1.7, 0., rigP.y); rigP.xz += k * vec2(sin(uFx * 3.1 + rigP.y * 4. + iA.y * 20.), cos(uFx * 2.3 + rigP.y * 5. + iA.y * 9.)) * .16; }
        #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = rigP; vCol = aCol; vMat = aMat; vRp = position; vA = iA; vB = iB; vC = iC; vTint = iTint;
        #if defined(M_ENEMY) || defined(M_GHOST)
        transformed *= 1. + iB.x * .07;
        #endif`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = def + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + RIG_FRAG)
      .replace('#include <color_fragment>', `
        float hN = rigH(vRp); float glow = vCol.a; vec3 base = vCol.rgb;
        #if defined(M_ENEMY) || defined(M_GHOST) || defined(M_TOWER)
        if (vB.z > .001) { float dn = texture2D(uNoise, vRp.xy * .5 + vRp.z * .37).r * .7 + texture2D(uNoise, vRp.zx * 1.3).a * .3; if (dn < vB.z * 1.05 - .02) discard; }
        #endif
        base = mix(base, base * .3 + vTint.rgb * (glow > .01 ? 1. : .42), glow > .01 ? min(vTint.a * 1.7, .92) : vTint.a * vTint.a * .32);
        diffuseColor.rgb = base * (.62 + hN * .75);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.y * (.72 + hN * .5) - uWet * .05, M_MINR, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx = dFdx(vRp), dy = dFdy(vRp); float hx = rigH(vRp + dx) - hN, hy = rigH(vRp + dy) - hN;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec3 g = sign(det) * (hx * r1 + hy * r2) * .12; vec3 nn = abs(det) * normal - g; if (dot(nn, nn) > 1e-12) normal = normalize(nn); }`)
      .replace('#include <opaque_fragment>', `
        vec3 wn = inverseTransformDirection(normal, viewMatrix), V = normalize(cameraPosition - vWp);
        outgoingLight += stormLights(vWp, wn, V, diffuseColor.rgb * (1. - vMat.x * .5), max(roughnessFactor, M_MINR * 2.));
        float rim = pow(1. - max(dot(wn, V), 0.), 3.4);
        float pulse = .82 + .18 * sin(uTime * 2.3 + vWp.x * .7 + vWp.z * .9);
        vec3 em = base * glow * pulse;
        #ifdef M_TOWER
          em *= (1. - vB.y * .92) * (1. + vA.w * 1.6); outgoingLight = mix(outgoingLight, outgoingLight * .35, vB.y);
          outgoingLight += em + vTint.rgb * vB.x * (.35 + rim * 2.5);
          if (vB.z > .001) { float dn = texture2D(uNoise, vRp.xy * .5 + vRp.z * .37).r * .7 + texture2D(uNoise, vRp.zx * 1.3).a * .3; outgoingLight += vTint.rgb * 5. * min(1., vB.z * 3.) * smoothstep(.14, .0, dn - vB.z * 1.05); }
        #elif defined(M_ENEMY) || defined(M_GHOST)
          outgoingLight += em + vec3(.16, .2, .42) * rim * .45;
          #ifdef M_GHOST
            outgoingLight = outgoingLight * .5 + mix(vec3(.25, .75, 1.), vTint.rgb, vTint.a) * (pow(rim, .6) * .9 + .07);
            diffuseColor.a = clamp(.35 + rim * .8 + glow, 0., 1.) * smoothstep(-.2, 1.1, vRp.y) * mix(1., .22, vC.x);
          #endif
          outgoingLight = mix(outgoingLight, vec3(.32, .62, 1.) * (.25 + rim * 1.6 + hN * .5), vB.y * .72);
          outgoingLight += vec3(.55, .15, 1.) * vC.y * (rim * 1.5 + .05) + vec3(1.4, .4, .06) * vC.z * (hN * .55 + rim * .5);
          outgoingLight += vec3(.25, 1., .85) * vB.w * (rim * 1.3 + .05);
          outgoingLight += vec3(.75, .8, .95) * vB.x * (.24 + rim * .35);
          if (vB.z > .001) { float dn = texture2D(uNoise, vRp.xy * .5 + vRp.z * .37).r * .7 + texture2D(uNoise, vRp.zx * 1.3).a * .3; vec3 ec = vTint.a > .01 ? vTint.rgb : vec3(.45, .3, 1.); outgoingLight += ec * 6. * min(1., vB.z * 3.) * smoothstep(.12, 0., dn - vB.z * 1.05); }
        #else
          outgoingLight += em * (1. + uFlash.w * .4);
        #endif
        outgoingLight = stormFog(outgoingLight, vWp);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rig-' + mode + (opts.double ? 'd' : '');
  // Shadows need the same joint motion.
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  dm.onBeforeCompile = (sh) => {
    useShared(sh); sh.uniforms.uJ = uJ;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFx;\n' + RIG_VERT)
      .replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 rn = vec3(0., 1., 0.); rigAll(transformed, rn); if (iB.z > .6) transformed *= 0.;');
  };
  dm.customProgramCacheKey = () => 'rigdepth';
  m.userData.depth = dm; m.userData.uJ = uJ;
  return m;
}

/** A pool of instances sharing one rigged geometry: one draw call for every copy. */
export class RigBatch {
  constructor(rig, cap, mode, opts = {}) {
    const g = rig.geometry.clone(); this.cap = cap; this.count = 0;
    this.mat = rigMaterial(rig.joints, mode, opts);
    this.mesh = new THREE.InstancedMesh(g, this.mat, cap);
    this.mesh.instanceMatrix.setUsage(opts.static ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage);
    for (const n of ['iA', 'iB', 'iC', 'iTint']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); if (!opts.static) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); this[n] = a.array; }
    this.mesh.customDepthMaterial = this.mat.userData.depth; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.castShadow = opts.cast ?? true; this.mesh.receiveShadow = opts.receive ?? true;
    this.M = this.mesh.instanceMatrix.array;
  }
  begin() { this.count = 0; }
  // Writes a yaw + scale transform without allocating.
  push(x, y, z, yaw, s, sy = s, tiltX = 0) {
    if (this.count >= this.cap) return -1; const i = this.count++, k = i * 16, M = this.M, c = Math.cos(yaw), n = Math.sin(yaw), ct = Math.cos(tiltX), st = Math.sin(tiltX);
    M[k] = c * s; M[k + 1] = 0; M[k + 2] = -n * s; M[k + 3] = 0;
    M[k + 4] = n * st * sy; M[k + 5] = ct * sy; M[k + 6] = c * st * sy; M[k + 7] = 0;
    M[k + 8] = n * ct * s; M[k + 9] = -st * s; M[k + 10] = c * ct * s; M[k + 11] = 0;
    M[k + 12] = x; M[k + 13] = y; M[k + 14] = z; M[k + 15] = 1; return i;
  }
  set(name, i, a, b, c, d) { const A = this[name], k = i * 4; A[k] = a; A[k + 1] = b; A[k + 2] = c; A[k + 3] = d; }
  end() {
    this.mesh.count = this.count; this.mesh.visible = this.count > 0; if (!this.count) return; this.mesh.instanceMatrix.needsUpdate = true;
    for (const n of ['iA', 'iB', 'iC', 'iTint']) this.mesh.geometry.attributes[n].needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mat.userData.depth.dispose(); this.mesh.dispose(); this.mesh.removeFromParent(); }
}

// Pool of simple coloured lights. Requests are ranked each frame and the strongest ones reach the shaders.
export class LightPool {
  constructor() { this.req = []; this.timed = []; this.max = MAX_L; }
  add(x, y, z, r, cr, cg, cb, pri = 1) { this.req.push([x, y, z, r, cr, cg, cb, pri * (cr + cg + cb) * r]); }
  flash(x, y, z, r, col, power, life) { this.timed.push({ x, y, z, r, c: new THREE.Color(col), p: power, t: 0, life }); if (this.timed.length > 60) this.timed.shift(); }
  update(dt, focus) {
    for (const l of this.timed) { l.t += dt; const k = 1 - l.t / l.life; if (k > 0) { const p = l.p * k * k; this.add(l.x, l.y, l.z, l.r * (.7 + .3 * k), l.c.r * p, l.c.g * p, l.c.b * p, 1.4); } }
    this.timed = this.timed.filter((l) => l.t < l.life);
    this.req.sort((a, b) => b[7] - a[7]); const n = Math.min(this.max, this.req.length);
    for (let i = 0; i < n; i++) { const q = this.req[i]; U.uLp.value[i].set(q[0], q[1], q[2], q[3]); U.uLc.value[i].set(q[4], q[5], q[6]); }
    U.uLn.value = n; this.req.length = 0;
  }
}
