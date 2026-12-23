// Pooled effects. Particles, arcs, rings, debris and numbers are written once and animated on the GPU.
import * as THREE from 'three';
import { U, GLSL_COMMON } from './materials.js';
import { TAU, lerp, clamp } from './util.js';

const R = Math.random, rr = (a, b) => a + (b - a) * Math.random();
const _c = new THREE.Color();
const col = (c, k = 1) => { _c.set(c); return [_c.r * k, _c.g * k, _c.b * k]; };

class Pool { // ring buffer of instanced quads (or another base geometry)
  constructor(scene, cap, names, vs, fs, o = {}) {
    this.cap = cap; this.i = 0; this.names = names; const g = this.g = new THREE.InstancedBufferGeometry();
    if (o.base) { g.setAttribute('position', o.base.attributes.position); g.setAttribute('normal', o.base.attributes.normal); if (o.base.index) g.setIndex(o.base.index); } else { g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); }
    this.a = {}; for (const n of names) { const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4).fill(n === 'aP' ? -99 : 0), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); this.a[n] = b; }
    g.instanceCount = cap; this.from = -1; this.n = 0; this.hi = 0;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...o.uniforms }, vertexShader: GLSL_COMMON + names.map((n) => `attribute vec4 ${n};`).join('') + vs, fragmentShader: GLSL_COMMON + fs, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, ...o.mat }));
    this.m.frustumCulled = false; this.m.renderOrder = o.order ?? 5; scene.add(this.m);
  }
  put(...v) { const k = this.i * 4; this.names.forEach((n, q) => { const A = this.a[n].array, s = v[q]; A[k] = s[0]; A[k + 1] = s[1]; A[k + 2] = s[2]; A[k + 3] = s[3]; }); if (this.from < 0) this.from = this.i; this.n++; this.i = (this.i + 1) % this.cap; this.hi = Math.max(this.hi, this.i || this.cap); }
  flush() {
    this.g.instanceCount = this.hi; this.m.visible = this.hi > 0; if (!this.n) return;
    for (const n of this.names) { const b = this.a[n]; b.clearUpdateRanges(); if (this.n < this.cap) { const e = this.from + this.n; b.addUpdateRange(this.from * 4, (Math.min(e, this.cap) - this.from) * 4); if (e > this.cap) b.addUpdateRange(0, (e - this.cap) * 4); } b.needsUpdate = true; }
    this.from = -1; this.n = 0;
  }
  clear() { for (const n of this.names) { this.a[n].array.fill(n === 'aP' ? -99 : 0); this.a[n].clearUpdateRanges(); this.a[n].needsUpdate = true; } this.i = 0; this.hi = 0; this.n = 0; this.from = -1; }
}

export class FX {
  constructor(scene, lights) {
    this.scene = scene; this.L = lights; this.k = 1; this.numbers = true;
    // aP pos,birth  aV vel,life  aC rgb,opacity  aS size0,size1,type,rot  aG gravity,drag,ground,-
    this.p = new Pool(scene, 9000, ['aP', 'aV', 'aC', 'aS', 'aG'], `
      varying vec2 vU; varying vec4 vC; varying float vT, vK, vR; varying vec3 vWp;
      void main(){ float t = uFx - aP.w, L = aV.w; vT = t / max(L, .001); vU = position.xy; vC = aC; vK = aS.z; vR = aS.w; if (t < 0. || t > L) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float dg = max(aG.y, .001), e = (1. - exp(-dg * t)) / dg; vec3 p = aP.xyz + aV.xyz * e; p.y -= .5 * aG.x * t * t; vec3 v = aV.xyz * exp(-dg * t); v.y -= aG.x * t; if (aG.z > -90.) p.y = max(p.y, aG.z);
        vWp = p; float s = mix(aS.x, aS.y, 1. - pow(1. - vT, 2.)); vec4 mv = viewMatrix * vec4(p, 1.);
        if (aS.z > .5 && aS.z < 1.5) { vec3 vv = mat3(viewMatrix) * v; vec2 d = vv.xy; float l = length(d); d = l > .001 ? d / l : vec2(0., 1.); float len = s + length(v) * .045; mv.xy += d * position.y * len + vec2(-d.y, d.x) * position.x * s; }
        else { float a = aS.w + (aS.z > 1.5 && aS.z < 2.5 ? vT * (aS.w > 3.14 ? 1.1 : -1.1) : 0.); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); mv.xy += m * position.xy * s; }
        gl_Position = projectionMatrix * mv; }`,
    `varying vec2 vU; varying vec4 vC; varying float vT, vK, vR; varying vec3 vWp;
      void main(){ float r = length(vU), a = 0.; vec3 c = vC.rgb; float o = vC.a, f = 1. - vT;
        if (vK < .5) { a = pow(max(0., 1. - r), 2.2) * f; }
        else if (vK < 1.5) { a = pow(max(0., 1. - abs(vU.x)), 1.5) * pow(max(0., 1. - abs(vU.y)), .7) * smoothstep(0., .35, f); c = mix(c, vec3(max(c.r, max(c.g, c.b))), .35 * f); }
        else if (vK < 2.5) { float n = texture2D(uNoise, vU * .22 + vR * 1.7 + vT * .06).r; a = smoothstep(1., .15, r + (n - .5) * 1.1) * smoothstep(0., .12, vT) * f; if (o > .01) { c += stormLights(vWp, normalize(vec3(vU.x, .8, vU.y)), vec3(0., 1., 0.), vec3(.25), 1.) * .5; } c *= .5 + n; }
        else if (vK < 3.5) { a = smoothstep(1., .5, r) * smoothstep(0., .3, f); }
        else if (vK < 4.5) { vec2 q = abs(vU); a = (pow(max(0., 1. - q.x), 3.) * pow(max(0., 1. - q.y * 12.), 2.) + pow(max(0., 1. - q.y), 3.) * pow(max(0., 1. - q.x * 12.), 2.) + pow(max(0., 1. - r * 2.2), 2.) * 1.5) * f * f; }
        else { vec4 n = texture2D(uNoise, vU * .33 + vR); float th = vT * 1.15; float e = smoothstep(1., .55, r + (n.r - .5) * .9); float b = smoothstep(th - .05, th + .25, n.r * .75 + .35 - r * .25); a = e * b; c = mix(vec3(.05, .02, .02), c, clamp(b * 1.5 - vT * .8, 0., 1.)) + c * pow(max(0., 1. - vT * 2.2), 2.) * 2.; }
        if (a < .003) discard; if (o > .01) c = stormFog(c, vWp); gl_FragColor = vec4(c * a, a * o); }`, { order: 6 });
    // aP start,birth  aE end,life  aC rgb,width  aS style,seed,u0,u1
    this.s = new Pool(scene, 5200, ['aP', 'aE', 'aC', 'aS'], `
      varying vec2 vU; varying vec4 vC; varying float vT, vK, vS; varying vec3 vWp;
      void main(){ float t = uFx - aP.w; vT = t / max(aE.w, .001); vC = aC; vK = aS.x; vS = aS.y; float e = position.y * .5 + .5; vU = vec2(position.x, mix(aS.z, aS.w, e)); if (t < 0. || t > aE.w) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 d = aE.xyz - aP.xyz; float l = length(d); d /= max(l, .001); vec3 p = mix(aP.xyz, aE.xyz, e); float w = aC.w; if (vK > .5 && vK < 1.5) { w *= (1. - vT * vT) * mix(1.15, .85, e); } else p += d * (e - .5) * w * .35;
        vec3 s = normalize(cross(d, cameraPosition - p)); p += s * position.x * w; vWp = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    `varying vec2 vU; varying vec4 vC; varying float vT, vK, vS; varying vec3 vWp;
      void main(){ float x = abs(vU.x), f = 1. - vT; vec3 c = vC.rgb; float a;
        if (vK < .5) { a = pow(max(0., 1. - x), 3.) * .35 + smoothstep(.22, .06, x) * 1.6; a *= f; c = mix(c, vec3(1.6, 1.8, 2.2) * max(c.b, max(c.r, c.g)) * .75, smoothstep(.2, .03, x)); }
        else if (vK < 1.5) { float n = texture2D(uNoise, vec2(vU.y * .12 - uFx * 2.6, vU.x * .3 + vS)).r; float core = smoothstep(.34, .10, x); a = core * 1.25 + pow(max(0., 1. - x), 2.6) * (.22 + n * .7); a *= pow(f, .8); c = mix(c, vec3(1.15, 1., .72) * max(c.r, max(c.g, c.b)), core * .75); }
        else if (vK < 2.5) { float n = texture2D(uNoise, vec2(vU.y * .22 - uFx * 1.4, vU.x * .22 + vS)).r; a = smoothstep(.75, .0, x + (n - .5) * 1.2) * f * 1.1; c = mix(c, vec3(.02, 0., .05), smoothstep(.3, .05, x + (n - .5) * .4)); }
        else { a = pow(max(0., 1. - x), 2.) * f; }
        if (a < .003) discard; gl_FragColor = vec4(c * a, 0.); }`, { order: 7 });
    // aP pos,birth  aV r0,r1,life,type  aC rgb,opacity  aS rot,-,-,-
    this.d = new Pool(scene, 520, ['aP', 'aV', 'aC', 'aS'], `
      varying vec2 vU; varying vec4 vC; varying float vT, vK, vR, vA; varying vec3 vWp;
      void main(){ float t = uFx - aP.w; vT = t / max(aV.z, .001); vK = aV.w; vC = aC; vU = position.xy; vA = t; if (t < 0. || t > aV.z) { gl_Position = vec4(2., 2., 2., 1.); return; } float r = mix(aV.x, aV.y, 1. - pow(1. - vT, 3.)); vR = r; float c = cos(aS.x), s = sin(aS.x); vec2 q = mat2(c, s, -s, c) * position.xy * r; vWp = aP.xyz + vec3(q.x, .06, q.y); vec4 mv = viewMatrix * vec4(vWp, 1.); mv.xyz *= 1. - (vK < .5 ? 1.4 : .75) / length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
    `varying vec2 vU; varying vec4 vC; varying float vT, vK, vR, vA; varying vec3 vWp;
      void main(){ float r = length(vU), a = 0., f = 1. - vT, g = atan(vU.y, vU.x); vec3 c = vC.rgb; vec4 n = texture2D(uNoise, vU * .3 + vWp.xz * .02); float o = vC.a;
        if (r > 1.) discard;
        if (vK < .5) { a = smoothstep(.78, .96, r) * smoothstep(1., .97, r) * f * f + smoothstep(.3, 1., r) * f * f * .06; }
        else if (vK < 1.5) { a = smoothstep(1., .25, r + (n.r - .5) * .9) * smoothstep(0., .25, f); c = mix(c * .04, vec3(1.8, .45, .08), smoothstep(.12, .02, n.g) * smoothstep(.75, 1., f)); }
        else if (vK < 2.5) { float cr = smoothstep(.16, .0, n.g); a = smoothstep(1., .55, r + (n.r - .5) * .5) * smoothstep(0., .4, f); c *= .35 + cr * 1.5; }
        else if (vK < 3.5) { vec4 m = texture2D(uNoise, vU * .28 + uFx * .02); float cr = smoothstep(.0, .35, m.g + (m.r - .5) * .3 + sin(uFx * 2. + m.b * 9.) * .05); a = smoothstep(1., .72, r + (n.r - .5) * .6) * smoothstep(0., .18, f) * smoothstep(0., .04, vT); c = mix(vec3(3.4, 1.1, .16), vec3(.13, .035, .02), cr) ; }
        else if (vK < 4.5) { float e = smoothstep(.035, .0, abs(r - .95)) + smoothstep(.02, 0., abs(r - .82)) + smoothstep(.05, 0., abs(r - .885)) * step(.5, fract(g * 14. / 6.2832 + uFx * .3)) + smoothstep(.02, 0., abs(max(abs(vU.x), abs(vU.y)) - .56)) + smoothstep(.02, 0., abs((abs(vU.x) + abs(vU.y)) * .7071 - .56)); a = (e + .06) * f * smoothstep(0., .1, vT); }
        else if (vK < 5.5) { float s = g + 5. / (r + .25) * .6 + uFx * 4.; float q = pow(.5 + .5 * sin(s * 3.), 3.); a = (q * .7 + .25) * smoothstep(1., .5, r) * smoothstep(0., .15, vT) * smoothstep(0., .2, f); c = mix(c, vec3(0.), smoothstep(.32, .1, r)); o = smoothstep(.45, .1, r); }
        else { a = pow(1. - r, 2.) * f; }
        if (a < .004) discard; gl_FragColor = vec4(c * a, clamp(a, 0., 1.) * o); }`, { order: 3 });
    // Debris chunks: aP pos,birth aV vel,life aC rgb,glow aS size,ground,spin,seed
    const base = new THREE.TetrahedronGeometry(1, 0); base.computeVertexNormals();
    this.b = new Pool(scene, 700, ['aP', 'aV', 'aC', 'aS'], `
      varying vec3 vN, vWp; varying vec4 vC; varying float vT; vec3 ro(vec3 p, vec3 k, float a){ float c = cos(a), s = sin(a); return p * c + cross(k, p) * s + k * dot(k, p) * (1. - c); }
      void main(){ float t = uFx - aP.w; vT = t / max(aV.w, .001); vC = aC; if (t < 0. || t > aV.w) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 p = aP.xyz + aV.xyz * t; p.y -= 11. * t * t; float tg = p.y < aS.y ? 1. : 0.; if (tg > .5) { float A = 11., B = -aV.y, C = aS.y - aP.y; float th = (-B + sqrt(max(0., B * B - 4. * A * C))) / (2. * A); p = vec3(aP.xz + aV.xz * (th + (1. - exp(-(t - th) * 5.)) * .1), 0.).xzy; float b = t - th; p.y = aS.y + max(0., b * 2.4 * (1. - b * 2.4)) * .5; t = th + (1. - exp(-(t - th) * 4.)) * .25; }
        vec3 k = normalize(vec3(sin(aS.w * 9.), cos(aS.w * 17.), sin(aS.w * 31.))); float s = aS.x * smoothstep(1., .75, vT); vec3 q = ro(position * vec3(1., .7, 1.2), k, t * aS.z); vN = ro(normal, k, t * aS.z); vWp = p + q * s; gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.); }`,
    `varying vec3 vN, vWp; varying vec4 vC; varying float vT; void main(){ vec3 n = normalize(vN); vec3 c = vC.rgb * (.25 + .5 * max(n.y, 0.)) * vec3(.6, .7, 1.2) + stormLights(vWp, n, normalize(cameraPosition - vWp), vC.rgb, .5) + vC.rgb * vC.a * pow(1. - vT, 1.5) * 4.; gl_FragColor = vec4(stormFog(c, vWp), 1.); }`, { base, order: 1, mat: { transparent: false, depthWrite: true, blending: THREE.NoBlending } });
    // Numbers: aP pos,birth  aD digit,offset,scale,life  aC rgb,kind
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const x = cv.getContext('2d'); x.font = '700 100px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    this._atlas = () => { x.clearRect(0, 0, 1024, 128); x.font = '700 100px "Saira Semi Condensed", "Arial Narrow", sans-serif'; [...'0123456789k+-!'].forEach((s, i) => { x.lineWidth = 16; x.strokeStyle = 'rgba(0,0,0,1)'; x.strokeText(s, i * 72 + 36, 68); x.fillStyle = '#fff'; x.fillText(s, i * 72 + 36, 68); }); this.at.needsUpdate = true; };
    this.at = new THREE.CanvasTexture(cv); this.at.premultiplyAlpha = true; this._atlas();
    this.n = new Pool(scene, 900, ['aP', 'aD', 'aC'], `
      varying vec2 vU; varying vec3 vC; varying float vA; void main(){ float t = (uFx - aP.w) / aD.w; vC = aC.rgb; if (t < 0. || t > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float pop = 1. + aC.a * .55 * exp(-t * 9.) * cos(t * 22.); vA = smoothstep(1., .6, t) * smoothstep(0., .06, t); vec4 mv = viewMatrix * vec4(aP.xyz + vec3(0., 1.35 * (1. - pow(1. - t, 2.6)), 0.), 1.); float s = aD.z * pow(-mv.z, .82) * .0215 * pop; mv.xy += vec2((aD.y * .56 + position.x * .5) * s, position.y * .8889 * .5 * 1. * s * 1.6); mv.xyz *= .93; vU = vec2((aD.x * 72. + 36. + position.x * 36.) / 1024., position.y * .5 + .5); gl_Position = projectionMatrix * mv; }`,
    `uniform sampler2D uAt; varying vec2 vU; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(uAt, vU); float a = t.a * vA; if (a < .01) discard; gl_FragColor = vec4(vC * t.r * vA, a * .9); }`, { order: 20, uniforms: { uAt: { value: this.at } }, mat: { depthTest: false } });
    // Health bars, rewritten every frame. aP pos,width aD hp,shield,alpha,kind
    this.h = new Pool(scene, 260, ['aP', 'aD'], `varying vec2 vU; varying vec4 vD; varying float vW; void main(){ vD = aD; vU = position.xy * .5 + .5; vec4 mv = viewMatrix * vec4(aP.xyz, 1.); float k = pow(-mv.z, .7) * .072; vW = aP.w; mv.xy += vec2(position.x * aP.w * .5, position.y * .085) * k; mv.xyz *= .94; gl_Position = projectionMatrix * mv; }`,
      `varying vec2 vU; varying vec4 vD; varying float vW; void main(){ vec2 e = vec2(.045 / vW, .22); vec2 q = (vU - e) / (1. - 2. * e); bool in_ = all(greaterThan(q, vec2(0.))) && all(lessThan(q, vec2(1.))); vec3 c = vec3(.004, .006, .015); float a = .82; if (in_) { vec3 h = mix(vec3(1.5, .12, .12), mix(vec3(1.4, .7, .12), vec3(.35, 1.1, .62), smoothstep(.45, .8, vD.x)), smoothstep(.12, .4, vD.x)); if (vD.w > .5) h = vec3(1.4, .12, .22); if (q.x < vD.x) { c = h * (.55 + .4 * q.y); a = 1.; } else if (q.x < vD.x + .0) c = vec3(1.); if (q.x < vD.y && q.y > .42) { c = vec3(.25, 1.1, 1.2); a = 1.; } } gl_FragColor = vec4(c * a * vD.z, a * vD.z); }`, { order: 19, mat: { depthTest: false } });
    this.pools = [this.p, this.s, this.d, this.b, this.n];
  }
  get t() { return U.uFx.value; }
  clear() { for (const p of [...this.pools, this.h]) p.clear(); }
  flush() { for (const p of this.pools) p.flush(); }

  // ---------- primitives ----------
  part(x, y, z, vx, vy, vz, life, c, op, s0, s1, type, g = 0, drag = 0, floor = -99, delay = 0) { this.p.put([x, y, z, this.t + delay], [vx, vy, vz, life], [c[0], c[1], c[2], op], [s0, s1, type, R() * TAU], [g, drag, floor, 0]); }
  seg(a, b, c, w, life, style = 0, u0 = 0, u1 = 1, delay = 0, seed = R()) { this.s.put([a[0], a[1], a[2], this.t + delay], [b[0], b[1], b[2], life], [c[0], c[1], c[2], w], [style, seed, u0, u1]); }
  decal(x, y, z, r0, r1, life, type, c, op = 0, delay = 0) { this.d.put([x, y, z, this.t + delay], [r0, r1, life, type], [c[0], c[1], c[2], op], [R() * TAU, 0, 0, 0]); }
  chunk(x, y, z, vx, vy, vz, life, c, glow, size, floor) { this.b.put([x, y, z, this.t], [vx, vy, vz, life], [c[0], c[1], c[2], glow], [size, floor, rr(4, 14), R()]); }
  count(n) { return Math.max(1, Math.round(n * this.k)); }

  // A jagged arc with optional forks.
  arc(a, b, c, w, life, amp = .16, forks = 1, delay = 0) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = clamp(Math.round(L / (w * 3.2 + .22)), 3, 26), P = []; const A = L * amp;
    const o1 = R() * 9, o2 = R() * 9;
    for (let i = 0; i <= n; i++) { const k = i / n, e = Math.min(1, Math.min(k, 1 - k) * 5); const j = A * e; P.push([lerp(a[0], b[0], k) + (rr(-1, 1) * .5 + Math.sin(k * 7 + o1) * .4) * j, lerp(a[1], b[1], k) + (rr(-1, 1) * .5 + Math.sin(k * 5 + o2) * .4) * j, lerp(a[2], b[2], k) + (rr(-1, 1) * .5 + Math.cos(k * 6 + o1) * .4) * j]); }
    for (let i = 0; i < n; i++) this.seg(P[i], P[i + 1], c, w, life, 0, 0, 1, delay);
    for (let f = 0; f < forks; f++) { const i = 1 + Math.floor(R() * (n - 1)), p = P[i], l = L * rr(.12, .3); this.arc(p, [p[0] + rr(-1, 1) * l, p[1] + rr(-1, .5) * l, p[2] + rr(-1, 1) * l], c, w * .5, life * .8, .25, 0, delay); }
  }
  skyBolt(a, b, w, k = 1) {
    const c = [1.6 * k, 2.1 * k, 4.2 * k]; const P = [a]; const n = 26; let x = a[0], z = a[2]; for (let i = 1; i <= n; i++) { const q = i / n; x += rr(-3.4, 3.4); z += rr(-3.4, 3.4); P.push([lerp(x, b[0], q * q), lerp(a[1], b[1], q), lerp(z, b[2], q * q)]); }
    for (const [d, l, g] of [[0, .13, 1], [.09, .1, .6], [.17, .34, 1]]) for (let i = 0; i < n; i++) this.seg(P[i], P[i + 1], c.map((v) => v * g), w * 2.2, l, 0, 0, 1, d);
    for (let f = 0; f < 5; f++) { const i = 4 + Math.floor(R() * (n - 8)), p = P[i], l = rr(8, 22); let q = p; const dx = rr(-1, 1), dz = rr(-1, 1); for (let s = 0; s < 7; s++) { const e = [q[0] + dx * l / 7 + rr(-1.4, 1.4), q[1] - l / 9, q[2] + dz * l / 7 + rr(-1.4, 1.4)]; this.seg(q, e, c.map((v) => v * .55), w * (1 - s / 8), .3, 0, 0, 1, .02); q = e; } }
  }
  sparks(x, y, z, n, c, sp, life = .5, size = .035, g = 9, up = .6, floor = -99) { n = this.count(n); for (let i = 0; i < n; i++) { const a = R() * TAU, u = rr(-.25, 1) * up + rr(0, .5), s = sp * rr(.35, 1); this.part(x, y, z, Math.cos(a) * s, u * s, Math.sin(a) * s, life * rr(.5, 1.2), c, 0, size, size * .5, 1, g, 1.2, floor); } }
  glow(x, y, z, r, c, life, delay = 0) { this.part(x, y, z, 0, 0, 0, life, c, 0, r * .6, r, 0, 0, 0, -99, delay); }
  smoke(x, y, z, n, r, c, op, life, up = 1, spread = 1) { n = this.count(n); for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * spread; this.part(x + Math.cos(a) * d, y + rr(0, .4), z + Math.sin(a) * d, Math.cos(a) * d * .7, up * rr(.5, 1.3), Math.sin(a) * d * .7, life * rr(.7, 1.3), c, op, r * .45, r * rr(1.1, 1.7), 2, 0, .8); } }

  number(x, y, z, v, c, scale = 1, crit = 0, prefix = '') {
    if (!this.numbers) return; let s = v >= 10000 ? Math.round(v / 1000) + 'k' : String(Math.max(1, Math.round(v))); s = prefix + s + (crit ? '!' : ''); const ox = rr(-.35, .35), oz = rr(-.2, .2);
    for (let i = 0; i < s.length; i++) this.n.put([x + ox, y, z + oz, this.t], ['0123456789k+-!'.indexOf(s[i]), i - (s.length - 1) / 2, scale, crit ? 1.05 : .8], [c[0], c[1], c[2], crit ? 1 : .35]);
  }

  // ---------- composed effects ----------
  volt(from, pts, lance, big, tier) {
    const c = lance ? [3.4, 3.2, 5.2] : [.9, 2.5, 5], w = (lance ? .36 : big ? .24 : .15) * (1 + tier * .12); let a = from;
    pts.forEach((p, i) => { const k = Math.pow(.93, i); for (const [d, l] of [[i * .022, .10], [i * .022 + .07, .16]]) this.arc(a, p, c.map((v) => v * k), w * k, l + (lance ? .1 : 0), i ? .2 : .1, i ? 0 : 1 + (lance ? 3 : 0), d); this.sparks(p[0], p[1], p[2], lance ? 16 : 5, [1.2, 2.4, 4.4], lance ? 9 : 5, .35, .035); this.glow(p[0], p[1], p[2], lance ? 2.4 : 1.1, [.5, 1.4, 2.8], .2, i * .022); this.decal(p[0], p[1] - .7, p[2], .2, lance ? 2 : .9, .35, 6, [.3, 1, 2]); if (i < 5) this.L.flash(p[0], p[1] + .6, p[2], lance ? 8 : 5, 0x66ccff, lance ? 5 : 2.6, .22); a = p; });
    this.glow(...from, lance ? 2.6 : 1.5, [1, 2.4, 4.6], .2); this.L.flash(from[0], from[1], from[2], 9, 0x66ccff, lance ? 6 : 3, .2);
  }
  boom(x, y, z, r, floor, small, burn) {
    const k = r / 2.5, F = [3.6, 1.15, .2];
    this.glow(x, y + .5, z, r * 1.5, [3.6, 1.9, .6], .12); this.part(x, y + .6, z, 0, 0, 0, .2, [3.4, 1.7, .5], 0, r * .9, r * 1.7, 4);
    const n = this.count(small ? 5 : 11 * Math.min(k, 1.6)); for (let i = 0; i < n; i++) { const a = R() * TAU, s = rr(1.4, 5) * k; this.part(x + Math.cos(a) * r * .15, y + rr(.2, .6), z + Math.sin(a) * r * .15, Math.cos(a) * s, rr(.8, 4.4) * k, Math.sin(a) * s, rr(.38, .78), [F[0] * rr(.6, 1.1), F[1] * rr(.6, 1.2), F[2]], .75, r * .2, r * rr(.38, .62), 5, -1, 3.2); }
    this.sparks(x, y + .3, z, small ? 10 : 26 * k, [5, 2.1, .5], 10 * Math.sqrt(k), .75, .045, 14, 1, floor + .05);
    this.decal(x, y, z, r * .2, r * 1.25, .42, 0, [2, .8, .22]); if (!small) this.decal(x, y, z, r * .75, r * .95, burn ? 9 : 5.5, 1, [.05, .05, .06], .85);
    if (!small) { this.smoke(x, y + .4, z, 6 * k, r * .55, [.035, .032, .042], .55, 1.7, 1.7, r * .55); const m = this.count(9 * k); for (let i = 0; i < m; i++) { const a = R() * TAU, s = rr(2, 6.5); this.chunk(x, y + .3, z, Math.cos(a) * s, rr(4, 9.5), Math.sin(a) * s, rr(1, 1.9), [.09, .08, .1], i % 3 ? 0 : 1.2, rr(.07, .2) * Math.sqrt(k), floor); } for (let i = 0; i < 6; i++) this.part(x + rr(-1, 1) * r * .5, y + .5, z + rr(-1, 1) * r * .5, rr(-.8, .8), rr(1.5, 3.5), rr(-.8, .8), rr(1, 2), [4, 1.4, .3], 0, .05, .02, 3, 0, .7); }
    this.L.flash(x, y + 1.2, z, r * 4.6, 0xff8a3a, small ? 3 : 6, .5);
  }
  frost(x, y, z, r, freeze, floor) {
    const c = [1, 2.3, 4]; this.glow(x, y, z, r * 1.3, [1.1, 2.4, 3.8], .22); this.decal(x, floor, z, r * .3, r * (freeze ? 1.35 : 1.05), freeze ? 2.2 : 1.1, 2, [.25, .62, 1.05], .15); this.decal(x, floor, z, .2, r * 1.25, .4, 0, [1, 2.2, 3.6]);
    const n = this.count(freeze ? 22 : 9); for (let i = 0; i < n; i++) { const a = R() * TAU, s = rr(1.5, 5); this.part(x, y, z, Math.cos(a) * s, rr(.5, 3.5), Math.sin(a) * s, rr(.4, .9), c, 0, .05, .02, i % 3 ? 3 : 4, 5, 2.5, floor + .04); } this.smoke(x, floor + .3, z, 3, r * .6, [.10, .17, .28], .12, .9, .4, r * .5);
    if (freeze) for (let i = 0; i < 10; i++) { const a = R() * TAU, s = rr(1, 4); this.chunk(x, y, z, Math.cos(a) * s, rr(2, 6), Math.sin(a) * s, 1, [.3, .65, 1], .7, rr(.05, .13), floor); }
    this.L.flash(x, y + .8, z, r * 3.6, 0x88ccff, freeze ? 4.5 : 2.2, .3);
  }
  tether(from, to, k = 1) { const c = [1.5, .4, 3.4]; const m = [lerp(from[0], to[0], .5) + rr(-1, 1), Math.max(from[1], to[1]) + rr(.2, 1.3), lerp(from[2], to[2], .5) + rr(-1, 1)]; let p = from; const n = 12; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t, q = [0, 1, 2].map((a) => u * u * from[a] + 2 * u * t * m[a] + t * t * to[a]); this.seg(p, q, c, .30 * k, .34, 2, (i - 1) * .6, i * .6, i * .006, .3); p = q; }
    for (let i = 0; i < this.count(8); i++) { const a = R() * TAU; this.part(to[0] + Math.cos(a) * 1.1, to[1] + rr(-.6, .8), to[2] + Math.sin(a) * 1.1, -Math.cos(a) * 2.2, rr(-.4, .4), -Math.sin(a) * 2.2, .42, [1.3, .35, 2.8], 0, .11, .02, 0); } this.L.flash(...to, 5, 0x9a4dff, 2.4, .3); }
  dawn(from, to, w, tier) {
    const c = [2.7, 1.5, .34], L = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), W = w * (.24 + tier * .055); this.seg(from, to, c, W, .42, 1, 0, L * .4); this.seg(from, to, [1.1, .5, .1], W * 2.6, .22, 1, 0, L * .3);
    this.part(...from, 0, 0, 0, .3, [4, 2.4, .7], 0, 1.4, 2.6, 4); this.glow(...from, 1.7, [2, 1.2, .3], .25); this.glow(...to, 1.6 + tier * .3, [2.4, 1.4, .4], .3); this.part(...to, 0, 0, 0, .25, [4, 2.6, .8], 0, 1.2, 2.6, 4); this.sparks(...to, 22, [5, 3, .8], 9, .6, .05, 12, .9, to[1] - .8); this.decal(to[0], to[1] - .8, to[2], .3, 2.2 + tier * .4, .4, 0, [3.6, 2.2, .6]);
    const n = this.count(L * 1.6); for (let i = 0; i < n; i++) { const k = R(); this.part(lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k), rr(-.8, .8), rr(0, 1.6), rr(-.8, .8), rr(.4, 1), [3.4, 1.9, .5], 0, .05, .02, 3, -.4, 1); } for (let i = 0; i < 4; i++) { const k = (i + .5) / 4; this.L.flash(lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k), 8, 0xffcf6a, 2.6, .3); } this.L.flash(...to, 9, 0xffd070, 4.5, .35);
  }
  death(e, type) { // each creature leaves differently
    const { x, y, z } = e, h = e.d.h, f = y, rig = e.d.rig; const tint = e.d.tint ? col(e.d.tint, 2.6) : null;
    if (rig === 'wraith') { const c = tint || [.6, 1.7, 3]; for (let i = 0; i < this.count(16); i++) { const a = R() * TAU; this.part(x + Math.cos(a) * .3, y + rr(.2, h), z + Math.sin(a) * .3, Math.cos(a) * rr(.2, 1.4), rr(1.4, 4), Math.sin(a) * rr(.2, 1.4), rr(.6, 1.3), c, 0, rr(.12, .3), .02, 0, -1, .7); } this.decal(x, f, z, .3, 1.8, .6, 0, c); this.smoke(x, y + .8, z, 4, .7, c.map((v) => v * .12), .05, .9, 2, .3); }
    else if (rig === 'brood') { const c = tint || [1.4, 3.2, .5]; this.glow(x, y + .6, z, 1.9, c, .22); for (let i = 0; i < this.count(20); i++) { const a = R() * TAU, s = rr(1.5, 5.5); this.part(x, y + .7, z, Math.cos(a) * s, rr(2, 6), Math.sin(a) * s, rr(.5, .9), c.map((v) => v * .6), .5, .12, .06, 3, 13, .5, f + .05); } this.decal(x, f, z, .4, 1.5, 4.5, 6, c.map((v) => v * .22), .3); this.L.flash(x, y + 1, z, 5, 0x9aff3a, 3, .3); }
    else if (rig === 'brute') { for (let i = 0; i < this.count(16); i++) { const a = R() * TAU, s = rr(1, 4); this.chunk(x, y + rr(.5, h), z, Math.cos(a) * s, rr(2, 7), Math.sin(a) * s, rr(1.2, 2.2), [.13, .13, .17], i % 4 ? 0 : 1.2, rr(.1, .27), f); } this.smoke(x, y + .4, z, 5, .9, [.05, .05, .07], .5, 1.1, 1.1, .8); this.decal(x, f, z, .4, 2.2, .45, 0, tint || [2.6, 1.1, .4]); this.sparks(x, y + 1.2, z, 12, tint || [4, 1.7, .5], 7, .6, .045, 14, .8, f); }
    else if (rig === 'chanter') { const c = [2.6, 2.1, .7]; this.decal(x, f, z, .5, 2.6, .8, 4, c); for (let i = 0; i < this.count(18); i++) { const a = i / 18 * TAU; this.part(x + Math.cos(a) * .7, y + .3, z + Math.sin(a) * .7, -Math.sin(a) * 2.4, rr(2, 4.4), Math.cos(a) * 2.4, rr(.6, 1.1), c, 0, .09, .02, 0, -1, .9); } this.glow(x, y + 1.2, z, 2, c, .3); }
    else { const c = type === 'fire' ? [4, 1.4, .3] : tint || [.8, 1.6, 3.4]; for (let i = 0; i < this.count(6); i++) { const a = R() * TAU, s = rr(1.4, 4); this.chunk(x, y + .4, z, Math.cos(a) * s, rr(2, 5.5), Math.sin(a) * s, rr(.7, 1.3), [.10, .09, .15], i % 2 ? 1 : 0, rr(.05, .14), f); } this.sparks(x, y + .4, z, 7, c, 5, .4, .035, 9, .8, f); this.glow(x, y + .4, z, .9, c, .18); }
  }
  bossDeath(e) { const { x, y, z } = e; for (let i = 0; i < 9; i++) { const a = R() * TAU, d = rr(0, 2.6); this.glow(x + Math.cos(a) * d, y + rr(1, 5), z + Math.sin(a) * d, rr(2.5, 5), [5, 2, 4], .35, i * .12); } for (let i = 0; i < 90 * this.k; i++) { const a = R() * TAU, s = rr(2, 11); this.chunk(x, y + rr(1, 6), z, Math.cos(a) * s, rr(4, 14), Math.sin(a) * s, rr(1.6, 3.2), [.12, .1, .17], i % 3 ? 0 : 1.6, rr(.12, .5), y); } for (let i = 0; i < 90 * this.k; i++) { const a = R() * TAU; this.part(x + rr(-1, 1), y + rr(.5, 6), z + rr(-1, 1), Math.cos(a) * rr(1, 7), rr(2, 10), Math.sin(a) * rr(1, 7), rr(1, 2.4), i % 2 ? [3.6, .8, 3] : [1, 2.4, 4.4], 0, rr(.1, .34), .02, 0, -1, 1.1); } for (const [r, d] of [[7, 0], [12, .15], [18, .32]]) this.decal(x, y, z, 1, r, 1, 0, [3.4, 1, 3.4], 0, d); this.decal(x, y, z, 3.4, 4.2, 14, 1, [.05, .04, .07], .9); this.smoke(x, y + 1, z, 18, 2.4, [.06, .04, .09], .5, 2.6, 2.6, 2.6); this.skyBolt([x, 90, z], [x, y, z], .9, 1.5); this.L.flash(x, y + 4, z, 34, 0xd070ff, 12, 1.6); }
  build(x, y, z, c, r = 2.1) { const q = col(c, 2.8); this.decal(x, y, z, .4, r, .9, 4, q); this.decal(x, y, z, .3, r * 1.3, .5, 0, q); for (let i = 0; i < this.count(26); i++) { const a = R() * TAU, d = rr(.6, 1.3); this.part(x + Math.cos(a) * d, y + .1, z + Math.sin(a) * d, -Math.sin(a) * .9, rr(2, 6), Math.cos(a) * .9, rr(.5, 1.1), q, 0, .07, .02, 0, 0, 1); } this.smoke(x, y + .1, z, 5, .7, [.05, .06, .09], .3, .8, .5, 1.1); this.L.flash(x, y + 2, z, 9, c, 5, .6); }
  upgrade(x, y, z, c, h) { const q = col(c, 3.2); this.build(x, y, z, c, 2.8); this.seg([x, y, z], [x, y + 16, z], q, 1.1, .7, 1, 0, 5); for (let i = 0; i < this.count(40); i++) { const a = i / 40 * TAU * 3, k = i / 40; this.part(x + Math.cos(a) * 1.4, y + k * h, z + Math.sin(a) * 1.4, -Math.sin(a) * 1.8, 2.6, Math.cos(a) * 1.8, 1, q, 0, .1, .01, 0, 0, 1.4, -99, k * .32); } this.part(x, y + h * .8, z, 0, 0, 0, .5, q.map((v) => v * 1.5), 0, 2.4, 4.4, 4, 0, 0, -99, .1); this.L.flash(x, y + h, z, 14, c, 8, .8); }
  coins(x, y, z, n, to) { for (let i = 0; i < Math.min(6, n); i++) { const a = R() * TAU; this.part(x, y + .5, z, Math.cos(a) * rr(.5, 1.6), rr(2.8, 5), Math.sin(a) * rr(.5, 1.6), rr(.6, .95), [2.6, 1.8, .5], 0, .075, .03, 0, 7, .3); } }
  portal(p, k = 1) { for (let i = 0; i < this.count(3 * k); i++) { const a = R() * TAU, d = rr(2, 4.4); this.part(p.x + Math.cos(a) * d * .9 * -p.tz, p.y + 3.2 + Math.sin(a) * d, p.z + Math.cos(a) * d * .9 * p.tx, Math.cos(a) * p.tz * d * 1.1, -Math.sin(a) * d * 1.1, -Math.cos(a) * p.tx * d * 1.1, .8, [1.8, .35, 2.2], 0, .09, .01, 0); } }
}
export { col };
