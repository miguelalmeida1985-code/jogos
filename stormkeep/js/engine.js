// Renderer, HDR post-processing, adaptive quality and the strategy camera.
import * as THREE from 'three';
import { U } from './materials.js';
import { clamp, damp, lerp, smooth, angDiff } from './util.js';

export const QUALITY = {
  low: { name: 'Low', scale: .7, msaa: 0, shadow: 1024, rain: .4, lights: 8, bloom: 4, parts: .5 },
  medium: { name: 'Medium', scale: .9, msaa: 2, shadow: 1536, rain: .7, lights: 14, bloom: 5, parts: .8 },
  high: { name: 'High', scale: 1, msaa: 4, shadow: 2048, rain: 1, lights: 22, bloom: 6, parts: 1 },
  ultra: { name: 'Ultra', scale: 1.5, msaa: 4, shadow: 4096, rain: 1.4, lights: 28, bloom: 6, parts: 1.2 },
};

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });

export class Engine {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(38, 1, .5, 700);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.shocks = []; this.ab = 0; this.hurt = 0; this.gray = 0; this.bloomK = 1; this.adapt = 1; this.fpsT = 0; this.fpsN = 0; this.fps = 60;
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      void main(){ vec3 a = texture2D(t, vUv).rgb * .25; vec2 o = px;
        a += (texture2D(t, vUv + o * vec2(1., 1.)).rgb + texture2D(t, vUv + o * vec2(-1., 1.)).rgb + texture2D(t, vUv + o * vec2(1., -1.)).rgb + texture2D(t, vUv - o).rgb) * .125;
        a += (texture2D(t, vUv + o * vec2(2., 0.)).rgb + texture2D(t, vUv - o * vec2(2., 0.)).rgb + texture2D(t, vUv + o * vec2(0., 2.)).rgb + texture2D(t, vUv - o * vec2(0., 2.)).rgb) * .0625;
        if (first > .5) { a = min(a, vec3(24.)); float l = max(a.r, max(a.g, a.b)); a *= smoothstep(.55, 1.6, l); }
        gl_FragColor = vec4(a, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 a = texture2D(t, vUv).rgb * .25; vec2 o = px;
        a += (texture2D(t, vUv + vec2(o.x, 0.)).rgb + texture2D(t, vUv - vec2(o.x, 0.)).rgb + texture2D(t, vUv + vec2(0., o.y)).rgb + texture2D(t, vUv - vec2(0., o.y)).rgb) * .125;
        a += (texture2D(t, vUv + o).rgb + texture2D(t, vUv - o).rgb + texture2D(t, vUv + vec2(o.x, -o.y)).rgb + texture2D(t, vUv + vec2(-o.x, o.y)).rgb) * .0625;
        gl_FragColor = vec4(a * k, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.final = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform float ab, hurt, gray, time, bk, asp; uniform vec4 sh[4];
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec2 uv = vUv, c = uv - .5; float w = 0.;
        for (int i = 0; i < 4; i++) { if (sh[i].w <= 0.) continue; vec2 d = uv - sh[i].xy; d.x *= asp; float l = length(d) + 1e-4, q = (l - sh[i].z) / .045; float f = exp(-q * q) * sh[i].w; uv -= d / l * f * .013; w += f; }
        vec2 o = c * (ab * .002 + dot(c, c) * .002 + w * .003);
        vec3 col = vec3(texture2D(t, uv + o).r, texture2D(t, uv).g, texture2D(t, uv - o).b);
        vec3 bl = texture2D(b, uv).rgb; col += bl * bk;
        col *= 1.2; col = aces(col); col = mix(col, col * col * (3. - 2. * col), .28);
        float lum = dot(col, vec3(.25, .6, .15));
        col = mix(vec3(lum), col, 1.12);                                  // richer colour
        col = mix(col, col * vec3(.9, .97, 1.12) + vec3(.004, .006, .018), .7 * (1. - lum)); // cool shadows
        col = mix(col, vec3(lum) * vec3(.72, .8, 1.), gray);
        float v = dot(c * vec2(1., .92), c * vec2(1., .92)); col *= 1. - smoothstep(.16, .62, v) * .62;
        col = mix(col, vec3(.75, .04, .07) * (lum * .8 + .35), hurt * smoothstep(.08, .5, v));
        col = pow(col, vec3(1. / 2.2)); col += (h(vUv * 917. + fract(time)) - .5) * .022;
        gl_FragColor = vec4(col, 1.); }`,
    { t: { value: null }, b: { value: null }, ab: { value: 0 }, hurt: { value: 0 }, gray: { value: 0 }, time: { value: 0 }, bk: { value: .85 }, asp: { value: 1 }, sh: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } });
    this.setQuality('high');
  }
  setQuality(q) { this.q = QUALITY[q] || QUALITY.high; this.qName = q; this.adapt = 1; this._alloc(true); }
  resize(w, h) { this.w = w; this.h = h; this._alloc(true); }
  _alloc(force) {
    if (!this.w) return; const dpr = Math.min(window.devicePixelRatio || 1, 2), s = Math.min(this.q.scale * this.adapt * (this.q.scale >= 1 ? Math.min(dpr, this.q.scale > 1 ? 2 : 1.25) / (this.q.scale > 1 ? this.q.scale : 1) : 1), 2);
    let W = Math.max(320, Math.round(this.w * s)), H = Math.max(180, Math.round(this.h * s)); const px = W * H, cap = this.qName === 'ultra' ? 8.3e6 : 3.7e6; if (px > cap) { const k = Math.sqrt(cap / px); W = Math.round(W * k); H = Math.round(H * k); }
    if (!force && W === this.W && H === this.H) return; this.W = W; this.H = H;
    this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    this.rt?.dispose(); this.mips?.forEach((m) => m.dispose());
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.q.msaa, depthBuffer: true });
    this.mips = []; let a = W, b = H; for (let i = 0; i < this.q.bloom; i++) { a = Math.max(4, a >> 1); b = Math.max(4, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
  }
  // Lowers the internal resolution when the machine cannot keep up, and raises it again when it can.
  measure(dt) {
    if (dt > .25) return; this.fpsT += dt; this.fpsN++; if (this.fpsT < 1.5) return;
    this.fps = this.fpsN / this.fpsT; this.fpsT = this.fpsN = 0; if (!this.auto) return;
    const o = this.adapt; if (this.fps < 45) this.adapt = Math.max(.5, o * .86); else if (this.fps > 57 && o < 1) { this.good = (this.good || 0) + 1; if (this.good > 5) { this.adapt = Math.min(1, o * 1.08); this.good = 0; } } else this.good = 0;
    if (Math.abs(o - this.adapt) > .01) this._alloc(true);
  }
  _q(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  shock(x, y, z, s) { const v = new THREE.Vector3(x, y, z).project(this.cam); if (v.z < 1 && Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3) { this.shocks.push({ x: v.x * .5 + .5, y: v.y * .5 + .5, t: 0, s }); if (this.shocks.length > 4) this.shocks.shift(); } }
  render(dt) {
    const r = this.r, F = this.final.uniforms; r.info.reset();
    this.ab = damp(this.ab, 0, 4, dt); this.hurt = damp(this.hurt, 0, 1.6, dt);
    for (const s of this.shocks) s.t += dt; this.shocks = this.shocks.filter((s) => s.t < .7);
    r.setRenderTarget(this.rt); r.setClearColor(0x05070f, 1); r.clear(); r.render(this.scene, this.cam);
    let src = this.rt.texture, sw = this.W, sh = this.H;
    this.mips.forEach((m, i) => { this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / sw, 1 / sh); this.down.uniforms.first.value = i ? 0 : 1; this._q(this.down, m); src = m.texture; sw = m.width; sh = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i]; this.up.uniforms.t.value = m.texture; this.up.uniforms.px.value.set(1.2 / m.width, 1.2 / m.height); this.up.uniforms.k.value = .92; this._q(this.up, this.mips[i - 1]); }
    F.t.value = this.rt.texture; F.b.value = this.mips[0].texture; F.ab.value = this.ab; F.hurt.value = this.hurt; F.gray.value = this.gray; F.time.value = U.uTime.value; F.bk.value = .24 * this.bloomK; F.asp.value = this.w / this.h;
    for (let i = 0; i < 4; i++) { const s = this.shocks[i], v = F.sh.value[i]; if (s) v.set(s.x, s.y, s.t * .8, s.s * (1 - s.t / .7)); else v.w = 0; }
    this._q(this.final, null);
  }
}

// Orbiting three-quarter camera. It always keeps part of the battlefield in view.
export class CameraRig {
  constructor(cam) {
    this.cam = cam; this.yaw = this.tYaw = 0; this.pitch = this.tPitch = .86; this.dist = this.tDist = 58; this.x = this.tx = 0; this.z = this.tz = 0; this.y = 1;
    this.trauma = 0; this.t = 0; this.cine = null; this.shakeOn = true; this.home = { yaw: 0, pitch: .88, dist: 61, x: 0, z: 3.4 };
  }
  face(beaconX) { this.home.yaw = this.tall ? Math.sign(beaconX) * Math.PI / 2 : 0; this.home.x = this.tall ? Math.sign(beaconX) * 5 : 0; this.home.z = this.tall ? 0 : 3.4; }
  reset() { Object.assign(this, { tYaw: this.yaw + angDiff(this.yaw, this.home.yaw), tPitch: this.home.pitch, tDist: this.fit || this.home.dist, tx: this.home.x, tz: this.home.z }); }
  // Wider or taller windows need a different distance to show the whole field.
  fitTo(aspect) { const was = this.fit; this.tall = aspect < .95; this.fit = this.tall ? clamp(44 / aspect, 61, 96) : clamp(61 * Math.max(1, 1.72 / aspect), 61, 108); if (!was || Math.abs(this.tDist - was) < 1) this.tDist = this.fit; }
  zoom(f) { this.tDist = clamp(this.tDist * f, 15, Math.max(74, (this.fit || 58) * 1.15)); }
  rotate(dx, dy = 0) { this.tYaw += dx; this.pitchBias = clamp((this.pitchBias || 0) + dy, -.6, .55); }
  pan(dx, dz) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.tx = clamp(this.tx + dx * c + dz * s, -30, 30); this.tz = clamp(this.tz - dx * s + dz * c, -20, 20); }
  shake(a) { if (this.shakeOn) this.trauma = Math.min(1, this.trauma + a); }
  update(dt, height) {
    this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const near = 1 - smooth(16, 52, this.tDist); const auto = this.home.pitch - near * .36;
    this.tPitch = clamp(auto + (this.pitchBias || 0), .2, 1.42);
    const k = 7; this.yaw = damp(this.yaw, this.tYaw, k, dt); this.pitch = damp(this.pitch, this.tPitch, k, dt); this.dist = damp(this.dist, this.tDist, k, dt); this.x = damp(this.x, this.tx, k, dt); this.z = damp(this.z, this.tz, k, dt);
    this.y = damp(this.y, height ? height(this.x, this.z) * .6 + near * 1.4 : 1, 4, dt);
    let { yaw, pitch, dist, x, y, z } = this;
    if (this.cine) { const c = this.cine; c.t += dt; const w = c.loop ? 1 : smooth(0, .9, c.t) * (1 - smooth(c.T - 1, c.T, c.t)); const q = c.fn(c.t); yaw = yaw + angDiff(yaw, q.yaw) * w; pitch = lerp(pitch, q.pitch, w); dist = lerp(dist, q.dist, w); x = lerp(x, q.x, w); y = lerp(y, q.y, w); z = lerp(z, q.z, w); if (!c.loop && c.t >= c.T) this.cine = null; }
    const s = this.trauma * this.trauma, n = (f, p) => Math.sin(this.t * f + p) * .6 + Math.sin(this.t * f * 2.3 + p * 1.7) * .4;
    yaw += n(31, 1) * s * .018; pitch += n(37, 4) * s * .016; const cp = Math.cos(pitch), C = this.cam;
    C.position.set(x + Math.sin(yaw) * cp * dist + n(41, 2) * s * .5, y + Math.sin(pitch) * dist + n(43, 7) * s * .5, z + Math.cos(yaw) * cp * dist);
    C.lookAt(x, y, z); C.rotateZ(n(29, 9) * s * .02); C.updateMatrixWorld();
  }
}
