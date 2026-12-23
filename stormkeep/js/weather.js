// Rain, splashes, embers in the air and the lightning director.
import * as THREE from 'three';
import { U, GLSL_COMMON } from './materials.js';
import { RNG, TAU, damp, lerp } from './util.js';

const quadInst = (n, attrs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, a, s] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s)); g.instanceCount = n; return g; };

export class Weather {
  constructor(scene, fx, audio) {
    this.scene = scene; this.fx = fx; this.audio = audio; this.next = 4; this.level = .65; this.rainK = 1; this.flashes = []; this.rng = new RNG(Date.now()); this.boss = 0; this.flashOn = 1;
    const N = this.N = 9000, r = new RNG(3), a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = r.next();
    this.rain = new THREE.Mesh(quadInst(N, [['aR', a, 4]]), new THREE.ShaderMaterial({ uniforms: { ...U, uC: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3(70, 46, 70) }, uWind: { value: new THREE.Vector2(-.22, .08) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: GLSL_COMMON + `attribute vec4 aR; uniform vec3 uC, uB; uniform vec2 uWind; varying vec3 vL; varying float vA;
        void main(){ float sp = 34. + aR.w * 14.; vec3 vel = normalize(vec3(uWind.x, -1., uWind.y)); vec3 p = aR.xyz * uB + vel * sp * uTime; p = mod(p - uC + uB * .5, uB) - uB * .5 + uC;
          vec3 toC = cameraPosition - p; float cd = length(toC); vec3 side = normalize(cross(vel, toC)); float len = .75 + aR.w * .7; vec3 q = p - vel * len * position.y + side * position.x * (.0075 + cd * .00026);
          vL = vec3(.10, .13, .22) + vec3(.5, .6, 1.) * uFlash.w * .5; for (int i = 0; i < 12; i++) { if (i >= uLn) break; float d = distance(uLp[i].xyz, p); float k = max(0., 1. - d / uLp[i].w); vL += uLc[i] * k * k * .55; }
          vA = (1. - position.y) * smoothstep(2., 9., cd) * smoothstep(105., 45., cd) * .62; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
      fragmentShader: 'varying vec3 vL; varying float vA; void main(){ gl_FragColor = vec4(vL * vA, 1.); }' }));
    this.rain.frustumCulled = false; this.rain.renderOrder = 8; scene.add(this.rain);
    this.K = 2600; const s = new Float32Array(this.K * 4); this.sp = new THREE.Mesh(quadInst(this.K, [['aP', s, 4]]), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: GLSL_COMMON + `attribute vec4 aP; varying vec2 vU; varying float vT; varying vec3 vL; void main(){ float t = fract(uTime * 1.7 + aP.w); vT = t; vU = vec2(position.x, position.y); vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); float s = .05 + t * .09; vec3 p = aP.xyz + r * position.x * s + vec3(0., 1., 0.) * position.y * s * 1.5;
        vL = vec3(.16, .2, .32) + vec3(.5, .6, 1.) * uFlash.w * .4; for (int i = 0; i < 10; i++) { if (i >= uLn) break; float k = max(0., 1. - distance(uLp[i].xyz, p) / uLp[i].w); vL += uLc[i] * k * k * .5; } gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 vU; varying float vT; varying vec3 vL; void main(){ float x = vU.x, y = vU.y; float a = 0.; for (int i = -2; i <= 2; i++) { float q = float(i); vec2 c = vec2(q * (.2 + vT * .2), (.75 - abs(q) * .16) * 4. * vT * (1. - vT) * .8 + .05); a += smoothstep(.16, .02, length((vec2(x, y) - c) * vec2(1., 1.4))); } a += smoothstep(.10, .0, y) * smoothstep(1., .3, abs(x)) * .5; gl_FragColor = vec4(vL * a * (1. - vT) * 1.1, 1.); }` }));
    this.sp.frustumCulled = false; this.sp.renderOrder = 7; scene.add(this.sp);
  }
  setMap(map) { const a = this.sp.geometry.attributes.aP, r = new RNG(map.seed); for (let i = 0; i < this.K; i++) { let x, z; do { x = r.range(-34, 34); z = r.range(-23, 23); } while (map.edge(x, z) > .97); let y = map.height(x, z); if (map.riverDist(x, z) < 1.8) y += .6; a.setXYZW(i, x, y, z, r.next()); } a.needsUpdate = true; this.map = map; }
  setQuality(k) { this.rain.geometry.instanceCount = Math.min(this.N, Math.round(5600 * k)); this.sp.geometry.instanceCount = Math.min(this.K, Math.round(1700 * k)); }
  // near: a bolt hits the keep's surroundings. far: a glow inside the clouds.
  strike(kind, at) {
    const r = this.rng; let x, z, y, p;
    if (kind === 'far') { const a = r.range(0, TAU), d = r.range(70, 180); x = Math.cos(a) * d; z = Math.sin(a) * d; y = r.range(20, 70); p = r.range(.35, .8); if (r.chance(.55)) this.fx.skyBolt([x, 88, z], [x + r.range(-18, 18), -40, z + r.range(-18, 18)], .5, 1.1); }
    else { if (at) { x = at.x; z = at.z; y = at.y; } else { const a = r.range(0, TAU); x = Math.cos(a) * r.range(37, 44); z = Math.sin(a) * r.range(26, 32); y = -8; } p = at ? 1.25 : 1.15; this.fx.skyBolt([x + r.range(-9, 9), 85, z + r.range(-9, 9)], [x, y, z], at ? .5 : .42, 1.5); }
    this.flashes.push({ x, y: y + (kind === 'far' ? 0 : 22), z, p, t: 0, n: r.next() * 9, L: r.range(.45, .8) }); this.dirty = true;
    this.audio?.thunder(kind === 'far' ? r.range(.12, .4) : at ? .8 : 1, kind === 'far' ? r.range(.7, 2.6) : .05, x);
    return p;
  }
  update(dt, cam, world, engine, active = true) {
    const m = this.rain.material.uniforms; m.uC.value.set(cam.x, cam.y + 13, cam.z); m.uB.value.set(74, 46, 74);
    if (active && (this.next -= dt) <= 0) { const near = this.rng.chance(.2 + this.boss * .25); this.strike(near ? 'near' : 'far'); if (near) { engine.ab += .15; cam.shake?.(.22); } this.next = this.rng.range(2.6, 8.5) / (1 + this.boss * 1.2); if (this.rng.chance(.25)) this.next = .35; }
    let best = null, bv = 0; for (const f of this.flashes) { f.t += dt; const k = f.t / f.L; if (k >= 1) continue; const fl = .55 + .45 * Math.sin(f.t * 62 + f.n) * Math.sign(Math.sin(f.t * 23 + f.n)); const v = f.p * Math.pow(1 - k, 1.7) * Math.max(.12, fl); if (v > bv) { bv = v; best = f; } }
    this.flashes = this.flashes.filter((f) => f.t < f.L); bv *= this.flashOn;
    const F = U.uFlash.value; if (best) F.set(best.x, best.y, best.z, bv); else F.w = 0;
    if (world) { const b = world.bolt; if (best && this.dirty) { const l = Math.hypot(best.x, best.z) || 1, k = Math.min(1, 46 / l); b.position.set(best.x * k, 38, best.z * k); b.shadow.needsUpdate = true; this.dirty = false; } b.intensity = bv * 3.9; world.hemi.intensity = .72 + bv * 1.05; world.scene.environmentIntensity = .5 + bv * .9; }
  }
}
