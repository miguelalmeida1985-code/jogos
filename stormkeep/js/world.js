// The battlefield as seen by the player: terrain, cliffs, river, ruins, sky, distant structures, beacon and rift.
import * as THREE from 'three';
import { U, GLSL_COMMON, useShared, RigBatch, J } from './materials.js';
import { Rig, box, cyl, cone, ball, orb, torus, lathe, slab, crystal, gem, rock, limb, petal } from './rig.js';
import { HX, HZ, STEP, PATH_W, LEY } from './map.js';
import { RNG, TAU, lerp, clamp, smooth, damp, noise2, hash1 } from './util.js';

const STONE = 0x343a4c, STONE2 = 0x454c61, DARK = 0x1b1f2c, METAL = 0x2b3142, BRASS = 0x8a6a3a, CY = 0x3fd8ff, VI = 0x8a5bff;

function glyphAtlas() { // 8 angular runes + 8 more, drawn as strokes
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#fff'; g.lineCap = 'square'; g.lineJoin = 'miter'; g.lineWidth = 7; const r = new RNG(77);
  for (let k = 0; k < 8; k++) {
    const ox = (k % 4) * 128 + 64, oy = (k / 4 | 0) * 128 + 64; g.save(); g.translate(ox, oy); g.beginPath(); g.moveTo(0, -42); g.lineTo(0, 42);
    for (let i = 0; i < 3; i++) { const y = r.int(-2, 2) * 16, l = r.pick([18, 28]), d = r.pick([-14, 0, 14]); g.moveTo(0, y); g.lineTo(l, y + d); g.moveTo(0, y); g.lineTo(-l, y + (r.chance(.6) ? d : -d)); }
    if (r.chance(.6)) { const s = 26; g.moveTo(0, -s); g.lineTo(s, 0); g.lineTo(0, s); g.lineTo(-s, 0); g.closePath(); } g.stroke(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

function terrainMaterial(field, glyphs) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, metalness: 0 });
  const V = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0));
  const X = m.userData.u = {
    uField: { value: field }, uGlyph: { value: glyphs }, uLey: { value: V(5) }, uLeyC: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) },
    uRange: { value: V(2) }, uRangeC: { value: [new THREE.Color(), new THREE.Color()] }, uPlace: { value: new THREE.Vector4(0, 0, 0, 0) }, uWave: { value: 0 }, uDanger: { value: 0 },
  };
  m.onBeforeCompile = (s) => {
    useShared(s); Object.assign(s.uniforms, X);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${GLSL_COMMON}
      varying vec3 vWp; uniform sampler2D uField, uGlyph; uniform vec4 uLey[5]; uniform vec3 uLeyC[5]; uniform vec4 uRange[2]; uniform vec3 uRangeC[2]; uniform vec4 uPlace; uniform float uWave, uDanger;
      #define TX(p) texture2D(uNoise, p)
      float roadMask(vec4 F, vec2 w){ return 1. - smoothstep(1.2, 1.6, abs(F.r) + (TX(w * .13).r - .5) * .8); }
      vec2 surf(vec2 w, vec4 F, float road){ // height, joint mask
        vec4 c = TX(vec2(F.r, F.g) * .118); float st = smoothstep(.03, .3, c.g);
        float hr = st * .55 + c.b * .18 + TX(w * .5).a * .16;
        vec4 k = TX(w * .045 + TX(w * .03).r * .12); float hg = smoothstep(0., .42, k.g) * .55 + k.b * .3 + TX(w * .21).r * .75 + TX(w * .7).a * .2;
        return vec2(mix(hg, hr, road), mix(smoothstep(0., .2, k.g), st, road)); }
      vec2 rip(vec2 w, float s, float o){ vec2 q = w * s + o * 7.3, c = floor(q); vec4 r = TX((c + .5) / 256.); vec2 p = q - c - .5 - (r.ab - .5) * .5; float t = fract(uTime * 1.25 + r.r * 9. + o), d = length(p) + 1e-4;
        float w1 = sin((d - t * .5) * 42.) * exp(-pow((d - t * .5) * 11., 2.)) * (1. - t); return p / d * w1; }
      float ringL(float r, float a, float w){ return smoothstep(w, w * .35, abs(r - a)); }`)
      .replace('#include <map_fragment>', `
        vec2 W = vWp.xz; vec2 fuv = vec2((W.x + ${HX.toFixed(1)}) / ${(2 * HX).toFixed(1)}, (W.y + ${HZ.toFixed(1)}) / ${(2 * HZ).toFixed(1)}); vec4 F = texture2D(uField, fuv);
        float road = roadMask(F, W); vec2 sf = surf(W, F, road); vec3 gN = normalize(cross(dFdx(vWp), dFdy(vWp))); float up = clamp(gN.y, 0., 1.);
        vec4 n1 = TX(W * .028), n2 = TX(W * .11), n3 = TX(W * .43);
        vec3 rk = mix(vec3(.010, .011, .018), vec3(.036, .036, .054), sf.x) * (.6 + n3.a * .8);
        vec3 moss = mix(vec3(.006, .036, .036), vec3(.034, .018, .062), smoothstep(.4, .62, n1.b * .3 + n2.r * .7)) * (.6 + n3.r);
        float mo = smoothstep(.50, .66, n1.r * .55 + n2.r * .5) * smoothstep(.72, .92, up) * (1. - road) * smoothstep(1.2, 3., abs(F.r));
        vec3 pave = mix(vec3(.018, .019, .028), vec3(.185, .178, .200), sf.x) * (.66 + .62 * TX(vec2(F.r, F.g) * .118).b);
        vec3 bs = mix(mix(rk, moss, mo), pave, road);
        { float cb = smoothstep(.16, .05, abs(abs(F.r) - 1.5 + (n2.r - .5) * .25)); bs = mix(bs, vec3(.24, .235, .26) * (.6 + .6 * step(.12, fract(F.g * .8))), cb * .5); }
        bs *= mix(.55, 1., smoothstep(.45, .9, up)); bs = mix(bs, vec3(.02, .035, .05), smoothstep(2.2, 1.2, F.b) * (1. - road));
        float pud = smoothstep(.50, .60, n1.g * .12 + n2.r * .55 + n1.r * .42 - sf.x * .10) * smoothstep(.93, .985, up) * uWet * (1. - road * .72);
        pud = max(pud, road * (1. - sf.y) * .75 * uWet);
        diffuseColor.rgb = mix(bs, bs * .35 + vec3(.004, .008, .016), pud);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.82, .4, uWet * (.55 + .45 * n2.a)) + mo * .15, .045, pud);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.;')
      .replace('#include <normal_fragment_maps>', `
        { vec2 wx = dFdx(W), wy = dFdy(W); vec4 Fx = F + dFdx(F), Fy = F + dFdy(F); if (abs(Fx.g - F.g) > 1.) Fx = F; if (abs(Fy.g - F.g) > 1.) Fy = F;
          float hx = (surf(W + wx, Fx, road).x - sf.x), hy = (surf(W + wy, Fy, road).x - sf.x); float bk = .16 * (1. - pud);
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec3 g = sign(det) * (hx * r1 + hy * r2) * bk; normal = normalize(abs(det) * normal - g);
          vec2 rp = (rip(W, 1.5, 0.) + rip(W + 3.7, 1.1, .37) + rip(W * 1.07, 2.1, .71)) * uWet * (.25 + pud) * .34; float fd = smoothstep(75., 25., length(vViewPosition));
          normal = normalize(normal + mat3(viewMatrix) * vec3(rp.x, 0., rp.y) * fd); if (pud > .01) normal = normalize(mix(normal, normalize(mat3(viewMatrix) * vec3(rp.x * fd, 1., rp.y * fd)), pud * .85)); }`)
      .replace('#include <opaque_fragment>', `
        vec3 wn = inverseTransformDirection(normal, viewMatrix), Vv = normalize(cameraPosition - vWp);
        outgoingLight *= 1. - pud * .5;
        outgoingLight += stormLights(vWp, wn, Vv, diffuseColor.rgb * 1.5 + .008, roughnessFactor);
        float fr = pow(1. - max(dot(wn, Vv), 0.), 4.); outgoingLight += pud * (vec3(.03, .045, .10) * (.25 + fr) + vec3(.4, .5, 1.) * uFlash.w * .16 * exp(-distance(vWp, uFlash.xyz) * .02));
        // Runes set into the road light up in waves that run toward the beacon.
        { float al = F.g / 7.5, id = floor(al); vec2 g = vec2(F.r / 1.9 + .5, (al - id - .5) * 7.5 / 1.9 + .5);
          float puls = pow(.5 + .5 * sin(F.g * .16 - uTime * 1.7), 6.); vec3 rc = mix(vec3(.12, .75, 1.3), vec3(1.6, .15, .3), uDanger);
          if (all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) { float q = mod(id * 5., 8.); vec2 cell = vec2(mod(q, 4.), floor(q / 4.)); float gl = texture2D(uGlyph, (cell + clamp(g, .02, .98)) / vec2(4., 2.)).r; outgoingLight += rc * gl * (.35 + 2.6 * puls) * road; }
          outgoingLight += rc * road * (1. - sf.y) * (.015 + .42 * puls * puls) * smoothstep(1.5, .7, abs(F.r)); }
        for (int i = 0; i < 5; i++) { vec2 d = W - uLey[i].xy; float r = length(d); if (r > 2.2 || uLey[i].z < .5) continue; float a = atan(d.y, d.x), k = uLey[i].w;
          float o = ringL(r, 1.25, .05) + ringL(r, 1.02, .03) + ringL(r, 1.13, .07) * step(.5, fract(a * 12. / 6.2832 + uTime * .06)) + ringL(r, 1.5, .035) * step(.3, fract(a * 5. / 6.2832 - uTime * .04));
          vec2 g = d / 1.35 + .5; if (r < .8) { float q = uLey[i].z; vec2 cell = vec2(mod(q, 4.), floor(q / 4.)); o += texture2D(uGlyph, (cell + clamp(g, .02, .98)) / vec2(4., 2.)).r * 1.2; }
          outgoingLight += uLeyC[i] * (o * (1.1 + .5 * sin(uTime * 1.9 + float(i))) + .10 * smoothstep(1.7, .2, r)) * k; }
        if (uPlace.w > .01) { float ok = F.a; vec2 q = W * 1.; vec2 gr = abs(fract(q) - .5); float ln = smoothstep(.46, .5, max(gr.x, gr.y)); float fa = smoothstep(15., 4., distance(W, uPlace.xy)) * uPlace.w;
          outgoingLight = mix(outgoingLight, outgoingLight * .7 + mix(vec3(.55, .05, .07) * (.10 + .22 * step(.6, fract((W.x + W.y) * .9))), vec3(.05, .5, .72) * (.05 + ln * .55), smoothstep(.4, .6, ok)), fa * (1. - road * .55)); }
        for (int i = 0; i < 2; i++) { if (uRange[i].w < .01) continue; vec2 d = W - uRange[i].xy; float r = length(d), R = uRange[i].z, a = atan(d.y, d.x); if (r > R + .4) continue;
          float w = .05 + fwidth(r) * .9; float e = smoothstep(w, w * .3, abs(r - R)) * 1.6 + smoothstep(w, w * .3, abs(r - R + .28)) * step(.5, fract(a * 24. / 6.2832 + uTime * .08)) * .9;
          outgoingLight += uRangeC[i] * uRange[i].w * (e + smoothstep(R * .55, R, r) * .11 + .025); }
        outgoingLight = stormFog(outgoingLight, vWp);
        #include <opaque_fragment>`);
  };
  return m;
}

const SKY = /* glsl */`
  varying vec3 vD; uniform vec3 uEye; uniform float uRift;
  float cl(vec2 p, float t){ float a = texture2D(uNoise, p * .06 + t * .004).r * .55 + texture2D(uNoise, p * .15 - t * .007).r * .3 + texture2D(uNoise, p * .41 + t * .011).r * .15; return a; }
  vec2 swirl(vec2 p, float k){ float r = length(p); float a = k / (1. + r * .22) + uTime * .012; float c = cos(a), s = sin(a); return mat2(c, -s, s, c) * p; }
  void main(){ vec3 d = normalize(vD); vec3 cp = cameraPosition; vec3 col; float hz = exp(-abs(d.y) * 6.5);
    vec3 fl = vec3(.42, .52, 1.) * uFlash.w;
    if (d.y > 0.) {
      float H = 95.; vec2 p = (cp.xz - uEye.xz + d.xz / (d.y + .36) * H * 1.5); float r = length(p); vec2 q = swirl(p * .035, 3.6);
      float c = cl(q, uTime), c2 = cl(q + vec2(.35, .2), uTime); float den = smoothstep(.34, .68, c); float lit = clamp((c - c2) * 5. + .45, 0., 1.);
      vec3 dk = vec3(.010, .013, .032), md = vec3(.045, .058, .125), hi = vec3(.12, .13, .27);
      // a shattered moon hangs behind the storm
      vec3 M = normalize(vec3(-.52, .30, -.80)); float md0 = dot(d, M); vec3 bg = vec3(.018, .024, .062) + vec3(.05, .03, .11) * hz;
      float disc = smoothstep(.9875, .9882, md0); vec3 mt = normalize(cross(M, vec3(0., 1., 0.))), mb = cross(mt, M); vec2 mu = vec2(dot(d, mt), dot(d, mb)) * 6.4; float cr = texture2D(uNoise, mu * .3 + .3).r, crk = smoothstep(.05, .0, texture2D(uNoise, mu * .22 + .1).g);
      float ph = smoothstep(-.7, .8, mu.x * .8 + mu.y * .5); bg += disc * (vec3(.42, .50, .78) * ph * (.35 + cr * .8) + vec3(.55, .16, .95) * crk * .9) + vec3(.10, .13, .26) * exp((md0 - 1.) * 55.) * .8;
      col = mix(bg, mix(dk, md, lit) + hi * pow(lit, 3.) * .5, den * .94 * (1. - .72 * smoothstep(.90, .984, md0)));
      float eye = exp(-r * .021); col += vec3(.10, .42, .62) * eye * (.55 + c) + vec3(.3, .8, 1.) * exp(-r * .075) * 1.1;
      col += fl * (den * .8 + .2) * exp(-distance(p + uEye.xz, uFlash.xz) * .013) * (.35 + lit) * .95;
      col = mix(col, vec3(.030, .040, .098) + fl * .07, smoothstep(.17, .0, d.y) * .93);
    } else {
      float H = cp.y + 52.; vec2 p = cp.xz + d.xz / (.34 - d.y) * H * 1.45; float r = length(p); vec2 q = swirl(p * .036, -4.2); float c = cl(q, uTime * 1.3), c2 = cl(q + vec2(.3, .1), uTime * 1.3); float lit = clamp((c - c2) * 5. + .45, 0., 1.);
      col = mix(vec3(.004, .007, .020), vec3(.026, .040, .098), smoothstep(.3, .7, c)) + vec3(.05, .06, .14) * pow(lit, 2.) * .6;
      float ctr = exp(-r * .017); float vein = smoothstep(.60, .74, c) * ctr; col += (vec3(.32, .09, .62) * (.16 + vein * 1.1) * ctr + vec3(.04, .24, .42) * pow(1. - lit, 3.) * ctr * .4) * uRift;
      col += fl * (.16 + lit * .7) * exp(-distance(p, uFlash.xz) * .017) * .75;
      col = mix(col, vec3(.030, .040, .098) + fl * .07, smoothstep(.26, .0, -d.y) * .95);
    }
    gl_FragColor = vec4(col, 1.); }`;

function towerRuin(R, x, z, h, rng) { R.add(cyl(1.1, 1.5, h, 7), { p: [x, h / 2, z], c: STONE, r: .7, e: [rng.range(-.06, .06), 0, rng.range(-.06, .06)] }); R.add(cyl(1.6, 1.2, .5, 7), { p: [x, h * .72, z], c: STONE2 }); R.add(box(.25, h * .35, .1), { p: [x, h * .45, z + 1.24], c: CY, g: 1.6 }); }

const PROPS = {
  rock: (v) => { const R = new Rig(); R.add(rock(1, 3 + v * 7, .72, 2, .75), { c: [0x2c3040, 0x323648, 0x282a38][v % 3], r: .75, p: [0, .2, 0] }); R.add(rock(.45, 5 + v, .7, 1, .8), { c: 0x262a38, p: [.85, 0, .4] }); return R; },
  spire: (v) => { const R = new Rig(), r = new RNG(9 + v); for (let i = 0; i < 5; i++) { const a = i * 1.35 + r.range(0, .5), d = i ? r.range(.35, .85) : 0, h = i ? r.range(1.2, 2.6) : r.range(3.6, 4.8); R.add(limb([[0, -.8, 0, .62], [.05, h * .35, .03, .5], [.12, h * .7, -.05, .3], [.22, h, .05, .05]], 5), { c: i % 2 ? 0x2b2f40 : 0x353a4e, p: [Math.cos(a) * d, 0, Math.sin(a) * d], e: [Math.sin(a) * d * .35, a, -Math.cos(a) * d * .35], r: .65 }); } return R; },
  crystal: (v) => { const R = new Rig(), r = new RNG(31 + v), c = v % 2 ? [0x7a3cff, 0xb46bff] : [0x1a9cff, 0x5fe4ff]; for (let i = 0; i < 8; i++) { const a = i * 2.4, d = i ? r.range(.2, .62) : 0, h = i ? r.range(.6, 1.7) : 2.5; R.add(crystal(i ? r.range(.12, .24) : .34, h), { c: c[i % 2], g: i ? 1.0 : 1.5, r: .12, m: .1, p: [Math.cos(a) * d, -.15, Math.sin(a) * d], e: [Math.sin(a) * d * .85, a, -Math.cos(a) * d * .85] }); } R.add(rock(.75, 4, .35, 1, .7), { c: 0x262a3a }); return R; },
  arch: () => { const R = new Rig(); for (const s of [-1, 1]) { R.add(slab(.95, .5, 1.1), { p: [s * 1.75, .2, 0], c: STONE2, r: .7 }); for (let i = 0; i < 5; i++) R.add(slab(.72 - i * .02, .66, .82, .07), { p: [s * 1.75, .75 + i * .66, 0], c: i % 2 ? STONE : STONE2, e: [0, (i * 37 % 7 - 3) * .03, 0], r: .7 }); R.add(box(.1, 1.7, .06), { p: [s * 1.75, 2.1, .42], c: CY, g: 1.2 }); }
    for (let i = 0; i < 9; i++) { if (i === 6 || i === 7) continue; const a = Math.PI * (i + .5) / 9; R.add(slab(.75, .62, .8, .07), { p: [Math.cos(a) * 1.75, 4.05 + Math.sin(a) * 1.55, 0], e: [0, 0, a - Math.PI / 2], c: i % 2 ? STONE : STONE2, r: .7 }); } R.add(slab(.7, .6, .8, .07), { p: [-.9, .15, 1.2], e: [.3, .6, .2], c: STONE }); return R; },
  pillar: (v) => { const R = new Rig(), h = v % 2 ? 2.2 : 3.9; R.add(slab(1.15, .35, 1.15), { p: [0, .12, 0], c: STONE2 }); R.add(cyl(.38, .44, h, 9), { p: [0, h / 2 + .2, 0], c: STONE, r: .65 }); for (let i = 1; i < h; i += 1) R.add(cyl(.45, .45, .1, 9), { p: [0, i, 0], c: STONE2 }); if (v % 2) { R.add(cyl(.36, .4, 1.5, 9), { p: [1.05, .3, .35], e: [1.45, .4, .2], c: STONE }); R.add(rock(.36, 7, .5, 1), { p: [0, h + .2, 0], c: STONE }); } else { R.add(slab(1.05, .4, 1.05), { p: [0, h + .35, 0], c: STONE2 }); R.add(gem(.22, .34), { p: [0, h + 1.15, 0], c: VI, g: 2, j: R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .12, 1.3) }); } return R; },
  pylon: () => { const R = new Rig(); R.add(cyl(.5, .85, .6, 6), { p: [0, .2, 0], c: METAL, m: .7, r: .4 }); R.add(limb([[0, .3, 0, .34], [0, 2.2, 0, .2], [0, 4.4, 0, .12]], 6), { c: METAL, m: .8, r: .35 }); const s = R.joint(J.SPIN, [0, 4.9, 0], [0, 1, 0], 0, .7); for (let i = 0; i < 3; i++) { const a = i * TAU / 3; R.add(petal(.2, 1.1, .4, .05), { p: [Math.cos(a) * .35, 4.1, Math.sin(a) * .35], e: [0, -a + Math.PI / 2, 0], c: BRASS, m: .8, r: .35, j: s }); } R.add(gem(.24, .42), { p: [0, 5, 0], c: CY, g: 3, j: s }); R.add(torus(.62, .035, 24), { p: [0, 4.9, 0], e: [1.57, 0, 0], c: CY, g: 1.4, j: R.joint(J.SPIN, [0, 4.9, 0], [.3, .2, 1], 0, .9) }); return R; },
  wall: () => { const R = new Rig(), r = new RNG(4); for (let i = 0; i < 4; i++) for (let k = 0; k < 4 - Math.abs(i - 1); k++) R.add(slab(.84, .52, .7, .06), { p: [-1.3 + i * .86 + (k % 2) * .2, .2 + k * .53, 0], e: [0, r.range(-.05, .05), 0], c: (i + k) % 2 ? STONE : STONE2, r: .75 }); R.add(slab(.8, .5, .7, .06), { p: [1.5, .1, .9], e: [.2, .7, .1], c: STONE }); return R; },
  statue: () => { const R = new Rig(); R.add(slab(2, .7, 2), { p: [0, .3, 0], c: STONE2 }); R.add(lathe([[.0, 0], [.85, 0], [.7, 1.2], [.45, 2.3], [.55, 2.7], [.2, 3], [0, 3.05]], 8), { p: [0, .6, 0], c: STONE, r: .6 }); R.add(ball(.32, 1), { p: [0, 3.85, .08], c: STONE2 }); R.add(limb([[.5, 3.1, 0, .16], [.85, 2.6, .45, .14], [.35, 2.3, .85, .1]], 5), { c: STONE }); R.add(limb([[-.5, 3.1, 0, .16], [-.85, 2.6, .45, .14], [-.35, 2.3, .85, .1]], 5), { c: STONE }); R.add(cyl(.05, .05, 3.4, 5), { p: [0, 2.2, .92], c: METAL, m: .8 }); R.add(gem(.2, .3), { p: [0, 4.2, .92], c: 0xffc860, g: 3 }); for (const s of [-1, 1]) R.add(petal(.45, 2.2, -.3, .08), { p: [s * .35, 2.4, -.35], e: [-.35, 0, -s * .75], c: STONE2 }); return R; },
  fern: () => { const R = new Rig(); for (let i = 0; i < 7; i++) { const a = i * TAU / 7; const s = R.joint(J.SWAY, [0, 0, 0], [Math.cos(a), 0, Math.sin(a)], .12, 1.5 + i * .1, i); R.add(petal(.1, .85, .75, .02, 4), { e: [.35, a, 0], c: i % 2 ? 0x0d5a5e : 0x1a3f6a, g: .12, r: .5, j: s }); } R.add(ball(.05, 0), { p: [0, .5, 0], c: 0x4affe0, g: 3 }); return R; },
  bulb: () => { const R = new Rig(); for (let i = 0; i < 3; i++) { const a = i * 2.2, h = .5 + i * .22, x = Math.cos(a) * .16 * i, z = Math.sin(a) * .16 * i, s = R.joint(J.SWAY, [x, 0, z], [.6, 0, .8], .16, 1.2 + i * .2, i * 2); R.add(limb([[x, 0, z, .045], [x + .05, h * .6, z, .03], [x + .16, h, z + .05, .025]], 4), { c: 0x233a55, j: s }); R.add(orb(.12, 8, 6), { p: [x + .16, h + .05, z + .05], s: [1, 1.25, 1], c: 0xb04aff, g: 2.2, j: s, smooth: true }); } return R; },
  grass: () => { const R = new Rig(); for (let i = 0; i < 6; i++) { const a = i * 1.9, x = Math.cos(a) * .16, z = Math.sin(a) * .16, s = R.joint(J.SWAY, [x, 0, z], [1, 0, .3], .22, 2.2, i); const g = new THREE.BufferGeometry(); const h = .3 + (i % 3) * .14; g.setAttribute('position', new THREE.Float32BufferAttribute([-.03, 0, 0, .03, 0, 0, .06, h, .05], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, .3, 0, 1, .3, 0, 1, .3], 3)); R.add(g, { p: [x, 0, z], e: [0, a, 0], c: i % 2 ? 0x15696b : 0x2a4a8a, g: .1, j: s, smooth: true }); } return R; },
  pebble: () => { const R = new Rig(); R.add(rock(.22, 2, .6, 1, .6), { c: 0x3a4054, r: .5 }); return R; },
  brazier: () => { const R = new Rig(); R.add(slab(.5, .3, .5, .06), { p: [0, .05, 0], c: STONE2 }); R.add(cyl(.09, .15, 1.15, 6), { p: [0, .65, 0], c: METAL, m: .7, r: .35 }); R.add(lathe([[.1, 1.1], [.36, 1.38], [.42, 1.6], [.34, 1.56], [.0, 1.42]], 8), { c: BRASS, m: .8, r: .35 }); for (let i = 0; i < 3; i++) R.add(petal(.06, .5, .4, .03, 4), { p: [Math.cos(i * 2.09) * .3, 1.3, Math.sin(i * 2.09) * .3], e: [.1, -i * 2.09 + 1.57, 0], c: METAL, m: .8 }); R.add(ball(.27, 1), { p: [0, 1.52, 0], s: [1, .5, 1], c: 0xff7a22, g: 3.2 }); return R; },
  sigil: () => { const R = new Rig(); R.add(slab(.55, .7, .16, .04), { p: [0, .28, 0], e: [-.25, 0, .08], c: STONE2 }); R.add(torus(.13, .02, 5), { p: [0, .36, .11], e: [-.25, 0, 0], c: 0xffd070, g: .8 }); return R; },
};
const VARIANTS = { rock: 3, spire: 2, crystal: 2, pillar: 2 };
const CAST = new Set(['brazier', 'rock', 'spire', 'crystal', 'arch', 'pillar', 'pylon', 'wall', 'statue']);

function islandRig(v) {
  const R = new Rig(), r = new RNG(60 + v), b = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], 1.1, .22);
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = noise2(x * 2 + 9, z * 2 + y + 9, v) - .5; const k = y > 0 ? .16 : 1.5 + n * .9; const s = y < 0 ? Math.pow(1 + y, .55) * .75 + .25 : 1; p.setXYZ(i, x * 5 * (1 + n * .35) * s, y * 4.2 * k + n * .5, z * 5 * (1 + n * .35) * s); }
  R.add(g, { c: 0x242838, r: .85, j: b });
  for (let i = 0; i < 5; i++) { const a = r.range(0, TAU), d = r.range(1, 3.6); R.add(crystal(r.range(.15, .35), r.range(1, 2.4)), { p: [Math.cos(a) * d, .4, Math.sin(a) * d], e: [r.range(-.3, .3), a, r.range(-.3, .3)], c: i % 2 ? CY : VI, g: 1.8, j: b }); }
  if (v === 0) { towerRuin2(R, 1.2, -.6, 6, b); towerRuin2(R, -1.8, .8, 3.6, b); } else if (v === 1) { for (const s of [-1, 1]) R.add(slab(.8, 5, .9), { p: [s * 1.7, 2.8, 0], c: STONE, j: b }); R.add(slab(4.6, .8, 1), { p: [0, 5.6, 0], c: STONE2, j: b }); R.add(gem(.5, .9), { p: [0, 3.2, 0], c: CY, g: 2.5, j: [R.joint(J.SPIN, [0, 3.2, 0], [0, 1, 0], 0, .6), b] }); } else R.add(rock(1.8, 8, 1.7, 2, .7), { p: [-.6, 1.6, .4], c: 0x2c3144, j: b });
  return R;
}
function towerRuin2(R, x, z, h, b) { R.add(cyl(.8, 1.05, h, 7), { p: [x, h / 2, z], c: STONE, j: b }); R.add(cyl(1.15, .85, .45, 7), { p: [x, h * .8, z], c: STONE2, j: b }); R.add(cone(.95, 1.5, 7), { p: [x, h + .7, z], c: DARK, j: b }); R.add(box(.22, h * .3, .08), { p: [x, h * .45, z + .97], c: CY, g: 2.2, j: b }); }

function gateRig() { // colossal broken containment ring
  const R = new Rig(), a = R.joint(J.SPIN, [0, 0, 0], [0, 0, 1], 0, .03), b = R.joint(J.SPIN, [0, 0, 0], [0, 0, 1], 0, -.07), c = R.joint(J.SPIN, [0, 0, 0], [0, 1, 0], 0, .25);
  for (let i = 0; i < 26; i++) { if (i > 20 && i < 24) continue; const q = i / 26 * TAU; R.add(slab(4.6, 3 + (i % 3) * .8, 4.4, .5), { p: [Math.cos(q) * 20, Math.sin(q) * 20, 0], e: [0, 0, q], c: i % 2 ? 0x20263a : 0x2a3148, m: .5, r: .5, j: a }); if (i % 2) R.add(box(.5, 2.2, 4.6), { p: [Math.cos(q) * 17.8, Math.sin(q) * 17.8, 0], e: [0, 0, q + 1.57], c: CY, g: 2.2, j: a }); }
  R.add(torus(14.5, .5, 60, 6, TAU * .82), { c: 0x39425c, m: .8, r: .3, j: b }); for (let i = 0; i < 12; i++) { const q = i / 12 * TAU * .82; R.add(slab(1.6, 1.4, 1.8, .2), { p: [Math.cos(q) * 14.5, Math.sin(q) * 14.5, 0], e: [0, 0, q], c: BRASS, m: .7, r: .4, j: b }); }
  R.add(gem(2, 4), { c: VI, g: 2.4, j: c }); R.add(torus(6, .25, 40, 5), { c: VI, g: 1.2, j: R.joint(J.SPIN, [0, 0, 0], [1, .3, 0], 0, .2) }); return R;
}
function spireRig() { // distant keep towers
  const R = new Rig(), s = R.joint(J.SPIN, [0, 30, 0], [0, 1, 0], 0, .12), s2 = R.joint(J.SPIN, [0, 22, 0], [0, 1, 0], 0, -.08);
  R.add(lathe([[0, -34], [2, -30], [4.2, -8], [5.4, 0], [4, 2], [3.4, 14], [4.4, 16], [3, 18], [2.2, 27], [3, 28], [.6, 36], [0, 44]], 8), { c: 0x232940, m: .25, r: .6 }); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; for (let k = 0; k < 4; k++) R.add(box(.35, 2.2, .3), { p: [Math.cos(a) * (3.6 - k * .22), 5 + k * 5.2, Math.sin(a) * (3.6 - k * .22)], e: [0, -a, 0], c: k % 2 ? VI : CY, g: 2 }); }
  R.add(torus(7.5, .4, 40, 6, TAU * .7), { p: [0, 30, 0], e: [1.57, 0, 0], c: 0x465070, m: .7, r: .35, j: s }); R.add(torus(6, .3, 40, 6, TAU * .5), { p: [0, 22, 0], e: [1.57, 0, 2], c: 0x465070, m: .7, r: .35, j: s2 }); for (let i = 0; i < 4; i++) { const a = i * TAU / 4; R.add(limb([[Math.cos(a) * 4, 0, Math.sin(a) * 4, .9], [Math.cos(a) * 9, 5, Math.sin(a) * 9, .6], [Math.cos(a) * 8, 14, Math.sin(a) * 8, .15]], 5), { c: 0x2b3250 }); } return R;
}

function beaconRig() {
  const R = new Rig(), sp = (y, ax, s, ph = 0) => R.joint(J.SPIN, [0, y, 0], ax, 0, s, ph), bob = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .22, 1.1);
  for (let i = 0; i < 4; i++) R.add(cyl(3.9 - i * .55, 4.2 - i * .55, .42, 8), { p: [0, .12 + i * .4, 0], c: i % 2 ? STONE : STONE2, r: .55 });
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8; R.add(box(.1, .06, 1.5), { p: [Math.sin(a) * 2.6, 1.12 + .0, Math.cos(a) * 2.6], e: [.28, a, 0], c: CY, g: 2 }); }
  for (let i = 0; i < 4; i++) { // four curved ribs
    const a = i * TAU / 4 + TAU / 8, c = Math.cos(a), s = Math.sin(a), P = (r, y, t) => [c * r, y, s * r, t];
    R.add(limb([P(2.7, 1, .62), P(3.1, 2.6, .55), P(2.7, 5, .46), P(1.9, 7.4, .36), P(1.75, 9, .26), P(2.3, 10.6, .08)], 6), { c: 0x39415a, m: .45, r: .42 });
    R.add(limb([P(3.32, 1.6, .1), P(3.66, 2.7, .1), P(3.16, 5.1, .09), P(2.28, 7.4, .07), P(2.04, 8.9, .05)], 4), { c: CY, g: 2.6 });
    R.add(slab(1, .5, 1, .1), { p: [c * 2.75, 1.5, s * 2.75], e: [0, -a, 0], c: BRASS, m: .8, r: .35 });
    R.add(torus(.55, .12, 12, 5), { p: [c * 2.72, 5, s * 2.72], e: [0, -a, .2], c: BRASS, m: .85, r: .3 });
  }
  R.add(lathe([[0, 1.4], [1.5, 1.4], [1.2, 2], [.55, 2.7], [.8, 3.4], [.3, 3.9], [0, 3.95]], 8), { c: METAL, m: .7, r: .35 });
  R.add(gem(1.05, 2.1), { p: [0, 6.6, 0], c: 0x9feaff, g: 3.4, r: .1, j: [sp(6.6, [0, 1, 0], .45), bob] });
  for (let i = 0; i < 5; i++) { const a = i * TAU / 5; R.add(gem(.17, .5), { p: [Math.cos(a) * 1.65, 6.4 + Math.sin(i * 2) * .6, Math.sin(a) * 1.65], c: 0x7fe0ff, g: 2.6, j: [sp(6.6, [0, 1, 0], -.8), bob] }); }
  R.add(torus(2.15, .1, 48, 6), { p: [0, 6.6, 0], e: [1.57, 0, 0], c: BRASS, m: .9, r: .25, j: sp(6.6, [.35, 0, 1], .5) }); R.add(torus(2.5, .07, 48, 6), { p: [0, 6.6, 0], e: [1.57, 0, 0], c: CY, g: 1.8, j: sp(6.6, [1, 0, .4], -.4) }); R.add(torus(2.8, .12, 48, 6, TAU * .8), { p: [0, 6.6, 0], e: [1.57, 0, 0], c: 0x4a5475, m: .9, r: .25, j: sp(6.6, [0, 1, 0], .25) });
  return R;
}
function portalRig() {
  const R = new Rig(), s1 = R.joint(J.SPIN, [0, 3.3, 0], [0, 0, 1], 0, .18), s2 = R.joint(J.SPIN, [0, 3.3, 0], [0, 0, 1], 0, -.3), r = new RNG(5);
  R.add(cyl(3.1, 3.5, .5, 8), { p: [0, 0, 0], c: STONE, s: [1.1, 1, .8] });
  for (let i = 0; i < 15; i++) { const a = i / 15 * TAU; if (i === 3) continue; R.add(slab(.9, 1.15 + (i % 3) * .2, 1, .1), { p: [Math.cos(a) * 2.85, 3.3 + Math.sin(a) * 2.85, 0], e: [0, 0, a - Math.PI / 2 + Math.PI / 2], c: i % 2 ? 0x2a2438 : 0x3a3050, r: .55 }); if (i % 2) R.add(box(.1, .5, 1.06), { p: [Math.cos(a) * 2.75, 3.3 + Math.sin(a) * 2.75, 0], e: [0, 0, a + 1.57], c: 0xff3a8a, g: 2.4 }); }
  R.add(torus(2.35, .07, 40, 5, TAU * .85), { p: [0, 3.3, 0], c: 0xd04aff, g: 2.4, j: s1 }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; R.add(cone(.16, .8, 4), { p: [Math.cos(a) * 2.1, 3.3 + Math.sin(a) * 2.1, 0], e: [0, 0, a + 1.57], c: 0x1a1226, j: s2 }); }
  for (const s of [-1, 1]) { R.add(limb([[s * 2.6, 0, .6, .5], [s * 3.9, 2, .4, .4], [s * 4.1, 4.2, 0, .26], [s * 3.3, 6.6, -.1, .04]], 5), { c: 0x241d33, r: .5 }); R.add(limb([[s * 2.9, 0, -.5, .4], [s * 3.6, 1.4, -.8, .3], [s * 4.4, 3, -.9, .04]], 5), { c: 0x2c2440 }); }
  for (let i = 0; i < 7; i++) { const a = r.range(0, TAU), d = r.range(3.4, 4.6); R.add(rock(r.range(.14, .36), i, 1, 1), { p: [Math.cos(a) * d, 3.3 + Math.sin(a) * d, r.range(-.6, .6)], c: 0x342a48, j: R.joint(J.BOB, [0, 0, 0], [.2, 1, 0], .22, 1 + i * .13, i) }); }
  return R;
}

const fxMat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; varying vec3 vWp, vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: GLSL_COMMON + 'varying vec2 vUv; varying vec3 vWp, vN;' + fs, ...o });

export class World {
  constructor(engine) {
    this.e = engine; const S = this.scene = engine.scene; this.glyphs = glyphAtlas(); this.batches = [];
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...U, uEye: { value: new THREE.Vector3() }, uRift: { value: 1 } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: GLSL_COMMON + SKY }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -10; S.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0x5f7ad8, 0x2a1a55, .72); S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xa9bdf2, 1.9); sun.position.set(-24, 44, 18); sun.castShadow = true; S.add(sun, sun.target); this._shadow(sun, 40);
    this.bolt = new THREE.DirectionalLight(0xbccaff, 0); this.bolt.position.set(20, 40, -30); this.bolt.castShadow = true; this._shadow(this.bolt, 40); this.bolt.shadow.autoUpdate = false; S.add(this.bolt, this.bolt.target);
    this._env(); this.stars = 0;
  }
  _shadow(l, r) { const c = l.shadow.camera; c.left = -r; c.right = r; c.top = r * .8; c.bottom = -r * .8; c.near = 1; c.far = 130; l.shadow.bias = -.0006; l.shadow.normalBias = .05; l.shadow.radius = 2.5; }
  setShadow(size) { for (const l of [this.sun, this.bolt]) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; } }
  _env() { // small sky used for wet reflections
    const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16); s.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(.05,.07,.16), vec3(.16,.22,.46), smoothstep(-.1, .9, n.y)); c += vec3(.25,.6,.95) * pow(max(n.y, 0.), 14.) * 1.4; c += vec3(.35,.4,.8) * smoothstep(.93, .97, dot(n, normalize(vec3(-.5,.35,-.8)))) * 3.; c = mix(c, vec3(.05,.03,.12), smoothstep(0., -.4, n.y)); gl_FragColor = vec4(c, 1.); }' })));
    const p = new THREE.PMREMGenerator(this.e.r); this.scene.environment = p.fromScene(s, .02).texture; this.scene.environmentIntensity = .5; p.dispose(); g.dispose();
  }
  clear() { for (const b of this.batches) b.dispose(); this.batches = []; for (const m of this.meshes || []) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose?.(); } this.meshes = []; this.field?.dispose(); }
  _batch(rig, cap, opts) { const b = new RigBatch(rig.build(), cap, 'prop', { static: true, ...opts }); this.batches.push(b); this.scene.add(b.mesh); return b; }
  _mesh(g, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); this.meshes.push(o); this.scene.add(o); return o; }

  build(map) {
    this.clear(); this.map = map; const rng = new RNG(map.seed ^ 0x77);
    // ---- data texture read by the ground shader
    const { nx, nz } = map, D = new Uint16Array(nx * nz * 4), hf = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < nx * nz; i++) { const x = -HX + (i % nx) * STEP, z = -HZ + (i / nx | 0) * STEP; D[i * 4] = hf(map.PS[i]); D[i * 4 + 1] = hf(map.PA[i]); D[i * 4 + 2] = hf(Math.min(map.RD[i], 50)); D[i * 4 + 3] = hf(map.blocked(x, z, 1) ? 0 : 1); }
    const f = this.field = new THREE.DataTexture(D, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType); f.magFilter = f.minFilter = THREE.LinearFilter; f.needsUpdate = true;
    // ---- top surface
    const pos = new Float32Array(nx * nz * 3), idx = []; const inside = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; let x = -HX + i * STEP, z = -HZ + j * STEP; const e = map.edge(x, z); inside[k] = e < 1 ? 1 : 0; let y = map.H[k]; if (e >= 1) { x /= e; z /= e; y = map.height(x, z); } pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (inside[a] || inside[b] || inside[c] || inside[d]) idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const tm = this.tm = terrainMaterial(f, this.glyphs); this.tu = tm.userData.u; const T = this.ground = this._mesh(g, tm); T.receiveShadow = true; T.castShadow = true;
    map.ley.forEach((l, i) => { const c = new THREE.Color(LEY[l.kind].color); this.tu.uLey.value[i].set(l.x, l.z, { might: 2, reach: 5, haste: 6 }[l.kind], 1); this.tu.uLeyC.value[i].set(c.r, c.g, c.b); });
    // ---- cliffs and underside
    const N = 260, M = 26, cp = [], ci = [], rim = [];
    for (let i = 0; i < N; i++) { const a = i / N * TAU, dx = Math.cos(a) * 1.5, dz = Math.sin(a), e = map.edge(dx * 20, dz * 20); rim.push([dx * 20 / e, dz * 20 / e]); }
    for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) { const t = j / M, [rx, rz] = rim[i], y0 = map.height(rx, rz); const n = noise2(rx * .22 + 50, rz * .22 + t * 3 + 50, 7) - .5, n2 = noise2(rx * .8 + 50, rz * .8 + t * 14 + 50, 9) - .5; const ledge = (Math.floor(t * 9 + n * 2) % 2) * .035; let s = 1 - Math.pow(t, 1.7) * .97 + (j ? (n * .16 + n2 * .05 + ledge) * Math.min(1, t * 6) * (1 - t) : 0); cp.push(rx * s, j ? lerp(y0, -34 - n * 6, Math.pow(t, .92)) + n2 * 1.2 : y0 + .02, rz * s); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, d = b + N; ci.push(a, b, c, b, d, c); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); cg.computeVertexNormals();
    const CR = new Rig(); CR.add(cg, { c: 0x4a5068, r: .7 });
    for (let i = 0; i < 46; i++) { const a = rng.range(0, TAU), t = rng.range(.12, .75), [rx, rz] = rim[(a / TAU * N) | 0], s = 1 - Math.pow(t, 1.7) * .97, y = lerp(1, -34, t); CR.add(crystal(rng.range(.25, .75), rng.range(1.6, 4.6)), { p: [rx * s * .98, y, rz * s * .98], e: [Math.PI * .5 + rng.range(.1, .9), Math.atan2(rx, rz), rng.range(-.4, .4)], c: i % 3 ? CY : VI, g: 1.5, r: .15 }); }
    const cb = this._batch(CR, 1, { cast: false }); cb.push(0, 0, 0, 0, 1); cb.end();
    // ---- ruins, rocks and plants
    const groups = {}; for (const p of map.props) { const v = VARIANTS[p.type] ? Math.floor(p.v * VARIANTS[p.type]) : 0; (groups[p.type + v] ??= { type: p.type, v, list: [] }).list.push(p); }
    this.crystals = map.props.filter((p) => p.type === 'crystal' || p.type === 'pylon');
    for (const G of Object.values(groups)) { const b = this._batch(PROPS[G.type](G.v), G.list.length, { cast: CAST.has(G.type), double: ['fern', 'grass'].includes(G.type) }); for (const p of G.list) { const i = b.push(p.x, p.y - .08, p.z, p.rot, p.s); b.set('iA', i, 0, p.v, 0, 0); } b.end(); if (G.type === 'pylon') b.spinning = true; }
    this.fires = map.props.filter((p) => p.type === 'brazier'); this.sigil = map.props.find((p) => p.type === 'sigil');
    this._river(map, rng); this._distant(map, rng); this._landmarks(map);
    this.motes = null; this.sun.shadow.needsUpdate = this.bolt.shadow.needsUpdate = true;
  }
  _river(map, rng) {
    const R = map.river, v = [], u = [], ix = [], W = 2.3; const n = R.length;
    const add = (x, y, z, a, b) => { v.push(x, y, z); u.push(a, b); };
    for (let i = 0; i < n; i++) { const a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; for (let k = 0; k <= 4; k++) { const s = (k / 4 - .5) * 2 * W; add(R[i][0] - tz * s, R[i][2] - .12, R[i][1] + tx * s, k / 4, i * .5); } }
    const E = R[n - 1], P = R[n - 2], tx = (E[0] - P[0]) / .5, tz = (E[1] - P[1]) / .5; let rows = n;
    for (let j = 1; j <= 26; j++) { const d = 1.6 * Math.sqrt(j * .5), y = E[2] - .12 - j * j * .045 - j * .22; for (let k = 0; k <= 4; k++) { const s = (k / 4 - .5) * 2 * W * (.62 + j * .012); add(E[0] + tx * d - tz * s, y, E[1] + tz * d + tx * s, k / 4, n * .5 + j * 1.1); } rows++; }
    for (let i = 0; i < rows - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; ix.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
    this._mesh(g, fxMat(`uniform float uEnd; void main(){ float fall = smoothstep(uEnd - .4, uEnd + 1.5, vUv.y); float sp = mix(1.3, 6., fall); vec2 p = vec2(vUv.x * 1.5 + sin(vUv.y * .7) * .06, vUv.y * mix(.09, .05, fall) - uTime * .22 * sp);
      float a = texture2D(uNoise, p).r, b = texture2D(uNoise, p * 2.3 + vec2(.3, -uTime * .1 * sp)).r; float c3 = texture2D(uNoise, p * vec2(3., 2.) - uTime * .05).a; float f = a * .4 + b * .35 + c3 * .25; float ed = abs(vUv.x - .5) * 2.;
      vec3 N = normalize(vec3((a - .5) * 1.2, 1., (b - .5) * 1.2)), V = normalize(cameraPosition - vWp); float fr = pow(1. - max(dot(N, V), 0.), 3.);
      vec3 c = mix(vec3(.004, .016, .034), vec3(.010, .055, .095), f) + vec3(.06, .10, .22) * fr; float foam = smoothstep(.60, .80, f + pow(ed, 5.) * .22 + fall * .2); c += vec3(.09, .17, .24) * foam * (.4 + fall * .7);
      c += vec3(.01, .20, .30) * smoothstep(.55, .85, b) * .35; c += stormLights(vWp, N, V, vec3(.04, .08, .12), .08); c += vec3(.4, .5, 1.) * uFlash.w * .16 * (.3 + foam);
      c = stormFog(c, vWp); float al = mix(.9 * smoothstep(1., .8, ed), (.35 + foam * .5) * smoothstep(1., .5, ed) * smoothstep(uEnd + 30., uEnd + 8., vUv.y), fall); gl_FragColor = vec4(c, al); }`, { uEnd: { value: n * .5 } }, { blending: THREE.NormalBlending })).renderOrder = 1;
    this.falls = { x: E[0] + tx * 1.5, y: E[2] - 1.5, z: E[1] + tz * 1.5 };
    // Spring: water pours out of a carved rock.
    const S = R[0], q = new Rig(); for (let i = 0; i < 6; i++) { const a = i * 1.05 + 2.6; q.add(rock(rng.range(.7, 1.3), i + 3, 1.1, 2, .7), { p: [Math.cos(a) * 1.7, .2 + (i % 3) * .3, Math.sin(a) * 1.4 - .6], c: 0x2c3143 }); } q.add(slab(1.8, 2.6, 1, .15), { p: [0, 1, -1.1], c: STONE2 }); q.add(torus(.5, .14, 8, 5), { p: [0, 1.6, -.6], c: STONE }); q.add(crystal(.3, 1.8), { p: [1, 1.2, -1.2], e: [0, 0, -.3], c: CY, g: 1.8 }); q.add(box(.7, 1.9, .1), { p: [0, .75, -.42], e: [-.1, 0, 0], c: 0x5fb8e0, g: .5, r: .1 });
    const b = this._batch(q, 1); b.push(S[0], S[2] - .3, S[1], Math.atan2(R[2][0] - S[0], R[2][1] - S[1]), 1.05); b.end();
    // Low parapets where the road crosses the water.
    let best = 0, bd = 9; R.forEach((p, i) => { const d = map.pathDist(p[0], p[1]); if (d < bd) { bd = d; best = i; } }); const X = R[best]; let bi = 0, bb = 1e9; map.path.forEach((p, i) => { const d = (p[0] - X[0]) ** 2 + (p[1] - X[1]) ** 2; if (d < bb) { bb = d; bi = i; } });
    const br = new Rig(); for (const s of [-1, 1]) { for (let i = -3; i <= 3; i++) { if ((i + s) % 4 === 3) continue; br.add(slab(.42, i % 3 ? .55 : 1, .95, .06), { p: [s * 1.95, i % 3 ? .2 : .42, i * .98], c: i % 2 ? STONE : STONE2 }); } br.add(torus(1.5, .32, 14, 5, Math.PI), { p: [s * 1.72, -1.55, 0], e: [0, 1.57, 0], c: STONE2 }); br.add(gem(.13, .24), { p: [s * 1.95, 1.2, 0], c: CY, g: 2.4 }); }
    const o = map.at(bi * map.ds, 0, {}), bb2 = this._batch(br, 1); bb2.push(o.x, o.y, o.z, Math.atan2(o.tx, o.tz), 1); bb2.end();
  }
  _distant(map, rng) {
    for (let v = 0; v < 3; v++) { const b = this._batch(islandRig(v), 6, { cast: false, receive: false }); for (let i = 0; i < 6; i++) { const a = (i + v / 3) / 6 * TAU + rng.range(-.12, .12), d = rng.range(52, 118), k = b.push(Math.cos(a) * d * 1.15, rng.range(-26, 6) + (d - 52) * .22, Math.sin(a) * d, rng.range(0, TAU), rng.range(.7, 1.9) * (d / 70)); b.set('iA', k, 0, rng.next(), 0, 0); } b.end(); b.spinning = true; }
    const G = this._batch(gateRig(), 2, { cast: false, receive: false }); G.push(-20, 16, -150, .25, 1.7); G.push(150, -4, -40, -1.25, 1.1); G.end(); G.spinning = true;
    const S = this._batch(spireRig(), 5, { cast: false, receive: false }); for (const [x, y, z, s] of [[-120, -14, -90, 1.2], [96, -8, -118, 1.4], [135, -22, 52, .9], [-140, -20, 34, 1], [30, -30, 150, 1]]) S.push(x, y, z, x, s); S.end(); S.spinning = true;
    this.spin = this.batches.filter((b) => b.spinning);
    // Chains hold the keep to its neighbours.
    const L = new Rig(); L.add(torus(.75, .2, 14, 6), { s: [.72, 1.15, 1], c: 0x3b4258, m: .75, r: .4 }); const ch = this._batch(L, 200, { cast: false }); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), Z = new THREE.Vector3(0, 1, 0);
    for (const [ax, az, bx, by, bz] of [[-31, -16, -74, 14, -48], [31, -16, 78, 20, -52], [31, 15, 76, -18, 44], [-31, 15, -76, -16, 42]]) { const e = map.edge(ax, az), A = new THREE.Vector3(ax / e * .97, 0, az / e * .97); A.y = map.height(A.x, A.z) - 1; const B = new THREE.Vector3(bx, by, bz), n = 44; let p = null; for (let i = 0; i <= n; i++) { const k = i / n, c = A.clone().lerp(B, k); c.y -= Math.sin(k * Math.PI) * 9; if (p && ch.count < 200) { t.copy(c).sub(p); const l = t.length(); t.normalize(); q.setFromUnitVectors(Z, t); qq.setFromAxisAngle(up, i % 2 ? 1.57 : 0); q.multiply(qq); m4.compose(c.clone().add(p).multiplyScalar(.5), q, new THREE.Vector3(l * .75, l * .75, l * .75)); m4.toArray(ch.M, ch.count * 16); ch.count++; } p = c; } } ch.end();
  }
  _landmarks(map) {
    const B = map.beacon, P = map.portal; this.beaconPos = new THREE.Vector3(B.x, B.y, B.z); this.sky.material.uniforms.uEye.value.set(B.x, 0, B.z);
    const b = this.beacon = this._batch(beaconRig(), 1); b.push(B.x, B.y - .1, B.z, 0, 1); b.end();
    const p = this.portal = this._batch(portalRig(), 1); this.portalYaw = Math.atan2(P.tx, P.tz); p.push(P.x - P.tx * .8, P.y - .1, P.z - P.tz * .8, this.portalYaw, 1); p.end();
    this.beam = this._mesh(new THREE.CylinderGeometry(1, 1, 1, 28, 1, true), fxMat(`uniform float uK; void main(){ vec3 V = normalize(cameraPosition - vWp); float f = pow(abs(dot(vN, V)), 2.2); float n = texture2D(uNoise, vec2(vUv.x * 2., vWp.y * .02 - uTime * .5)).r; float a = f * (.35 + n * .9) * smoothstep(0., .02, vUv.y) * pow(1. - vUv.y, 1.3); gl_FragColor = vec4(vec3(.16, .62, 1.) * a * uK, 1.); }`, { uK: { value: .55 } }), B.x, B.y + 6.6 + 45, B.z); this.beam.scale.set(.85, 90, .85); this.beam.renderOrder = 3;
    this.disc = this._mesh(new THREE.CircleGeometry(2.55, 48), fxMat(`uniform float uK; void main(){ vec2 p = vUv * 2. - 1.; float r = length(p), a = atan(p.y, p.x); float sw = a + 3.5 / (r + .35) - uTime * 1.5; vec2 q = vec2(cos(sw), sin(sw)) * r; float n = texture2D(uNoise, q * .33 + uTime * .02).r, n2 = texture2D(uNoise, q * .8 - uTime * .05).r; float f = smoothstep(.25, .8, n * .65 + n2 * .45);
      vec3 c = mix(vec3(.10, .01, .22), vec3(.95, .16, .85), f) + vec3(1.1, .5, 1.6) * pow(f, 5.); c *= .25 + smoothstep(.0, .9, r) * 1.1; c += vec3(1.3, .3, 1.1) * smoothstep(.82, 1., r) * .8; gl_FragColor = vec4(c * (.8 + uK * 1.6), smoothstep(1.02, .93, r)); }`, { uK: { value: 0 } }, { blending: THREE.NormalBlending }), P.x - P.tx * .8, P.y + 3.2, P.z - P.tz * .8); this.disc.rotation.y = this.portalYaw; this.disc.renderOrder = 2;
    this.shield = this._mesh(new THREE.SphereGeometry(5.1, 40, 24, 0, TAU, 0, Math.PI * .55), fxMat(`uniform float uK; void main(){ vec3 V = normalize(cameraPosition - vWp); float f = pow(1. - abs(dot(normalize(vN), V)), 2.6); vec4 n = texture2D(uNoise, vec2(vUv.x * 3., vUv.y * 1.4)); float h = smoothstep(.12, .0, n.g); gl_FragColor = vec4(mix(vec3(.12, .5, 1.), vec3(1.2, .12, .2), clamp(uK - .5, 0., 1.)) * (f * .55 + h * .10) * (.32 + uK), 1.); }`, { uK: { value: 0 } }), B.x, B.y - .4, B.z); this.shield.renderOrder = 3;
    this.portalK = 0; this.shieldK = 0;
  }
  // lights every frame + slow machinery
  update(dt, lights, life = 1) {
    const t = U.uTime.value, B = this.map.beacon, P = this.map.portal; this.portalK = damp(this.portalK, 0, 2.2, dt); this.shieldK = damp(this.shieldK, 0, 1.8, dt);
    this.disc.material.uniforms.uK.value = this.portalK; this.shield.material.uniforms.uK.value = this.shieldK; const low = life < .3 ? .75 + .25 * Math.sin(t * 7) : 1; this.beam.material.uniforms.uK.value = (.28 + .42 * life) * low * (this.beamK ?? 1);
    for (const b of [this.beacon, this.portal, ...this.spin]) { const a = b.iA; for (let i = 0; i < b.count; i++) a[i * 4] = t; b.mesh.geometry.attributes.iA.needsUpdate = true; }
    this.beacon.set('iTint', 0, 1.5, .25, .3, (1 - smooth(.15, .6, life)) * .8); this.beacon.mesh.geometry.attributes.iTint.needsUpdate = true;
    const lw = 1 - smooth(.15, .6, life), pu = (1.5 + .3 * Math.sin(t * 2.1)) * low; lights.add(B.x, B.y + 6.5, B.z, 19, lerp(.5, 2, lw) * pu, lerp(1.9, .5, lw) * pu, lerp(2.8, .7, lw) * pu, 5);
    const pk = 1.5 + this.portalK * 3 + .3 * Math.sin(t * 5); lights.add(P.x + P.tx * 1.6, P.y + 3, P.z + P.tz * 1.6, 13, 1.5 * pk, .35 * pk, 1.7 * pk, 5);
    for (const c of this.fires) { const k = .85 + .15 * Math.sin(t * 11 + c.v * 30) + .1 * Math.sin(t * 23 + c.v * 9); lights.add(c.x, c.y + 2, c.z, 7.5, 2.5 * k, 1.0 * k, .26 * k, .9); }
    for (const c of this.crystals) { const v = c.type === 'crystal' && Math.floor(c.v * 2) === 1, k = .8 + .25 * Math.sin(t * 1.7 + c.v * 20); if (c.type === 'pylon') lights.add(c.x, c.y + 4.4, c.z, 9, .3 * k, 1.2 * k, 1.6 * k, .55); else lights.add(c.x, c.y + 1.1 * c.s, c.z, 6 * c.s, (v ? .95 : .15) * k, (v ? .35 : .85) * k, 1.5 * k, .5); }
  }
  groundAt(ray) { // march a ray against the height field
    const o = ray.origin, d = ray.direction; let t = Math.max(0, (o.y - 9) / -d.y), px = 0, pz = 0; if (d.y > -.01) return null;
    for (let i = 0; i < 400; i++) { px = o.x + d.x * t; const y = o.y + d.y * t; pz = o.z + d.z * t; const h = this.map.height(px, pz); if (y <= h) { let a = t - .3, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (o.y + d.y * m > this.map.height(o.x + d.x * m, o.z + d.z * m)) a = m; else b = m; } return { x: o.x + d.x * b, z: o.z + d.z * b, y: this.map.height(o.x + d.x * b, o.z + d.z * b) }; } if (y < -6) break; t += .3; }
    return null;
  }
}
