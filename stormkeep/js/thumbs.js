// Portraits for the interface are photographs of the real models.
import * as THREE from 'three';
import { TOWERS, ENEMIES } from './config.js';
import { vKey } from './towers.js';
import { U } from './materials.js';

export function makeThumbs(engine, tv, ev, S = 144) {
  const r = engine.r, rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: 4 }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, .1, 200), out = {}, buf = new Uint16Array(S * S * 4), cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'), im = g.createImageData(S, S), fh = THREE.DataUtils.fromHalfFloat;
  sc.environment = engine.scene.environment; sc.environmentIntensity = .9; sc.add(new THREE.HemisphereLight(0x9fb4ff, 0x3a2a66, 1.5)); const k = new THREE.DirectionalLight(0xdfe8ff, 3.4); k.position.set(-3, 5, 5); sc.add(k); const b = new THREE.DirectionalLight(0x8a5bff, 3); b.position.set(4, 2, -5); sc.add(b);
  const fogD = U.uFogD.value, wet = U.uWet.value; U.uFogD.value = 0; U.uWet.value = .3; const Y = 30, tone = (x) => { x *= 1.1; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return 255 * Math.pow(Math.min(1, Math.max(0, x)), 1 / 2.2); };
  const snap = (batch, fill, h, w) => { const par = batch.mesh.parent; batch.begin(); fill(batch); batch.end(); sc.add(batch.mesh); const d = Math.max(h, w * 1.1) * 2.75; cam.position.set(d * .42, Y + h * .5 + d * .34, d * .84); cam.lookAt(0, Y + h * .47, 0); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, S, S, buf); par.add(batch.mesh); batch.begin(); batch.end();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = ((S - 1 - y) * S + x) * 4, q = (y * S + x) * 4, al = fh(buf[a + 3]); for (let c = 0; c < 3; c++) im.data[q + c] = al > .01 ? tone(fh(buf[a + c]) / al) : 0; im.data[q + 3] = Math.min(255, al * 255); } g.putImageData(im, 0, 0); return cv.toDataURL('image/png'); };
  for (const t in TOWERS) for (const [l, s] of [[1, ''], [2, 'A'], [2, 'B'], [3, 'A'], [3, 'B']]) { const key = vKey(t, l, s), m = tv.meta[key], c = tv.col[t]; out[key] = snap(tv.b[key], (B) => { const i = B.push(0, Y, 0, 0, 1); B.set('iA', i, 2.2, .3, 0, .1); B.set('iB', i, 0, 0, 0, 0); B.set('iC', i, t === 'dawn' ? 1.15 : .95, t === 'dawn' ? .12 : .5, 0, 0); B.set('iTint', i, ...c, 0); }, m.h, 2.3); }
  for (const t in ENEMIES) { const d = ENEMIES[t], c = d.tint ? new THREE.Color(d.tint) : null, H = { skitter: 1.3, brute: 2.5, wraith: 2.5, brood: 1.7, chanter: 3.1, colossus: 5 }[d.rig], W = { skitter: 2.3, brute: 2.6, wraith: 1.6, brood: 2, chanter: 1.6, colossus: 4.6 }[d.rig]; out[t] = snap(ev.b[d.rig], (B) => { const i = B.push(0, Y, 0, .25, 1); B.set('iA', i, .8, .2, 0, 0); B.set('iB', i, 0, 0, 0, 0); B.set('iC', i, 0, 0, 0, 0); if (c) B.set('iTint', i, c.r * 1.6, c.g * 1.6, c.b * 1.6, d.boss ? .55 : 1); else B.set('iTint', i, 0, 0, 0, 0); }, H, W); }
  U.uFogD.value = fogD; U.uWet.value = wet; r.setRenderTarget(null); rt.dispose(); return out;
}
