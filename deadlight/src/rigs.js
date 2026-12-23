// Character assets and skeletal animation. Models are standard glTF 2.0 (they also play in GLTFLoader + AnimationMixer);
// here the clips are unpacked into flat arrays so that hundreds of bodies can be posed on the CPU each frame.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

export const BODY = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
export const NB = BODY.length, B = Object.fromEntries(BODY.map((n, i) => [n, i]));
const H = 'assets/characters/hero/', Z = 'assets/zombies/';
export const FILES = {
  hero_head: H + 'models/hero_head.glb', hero_anims: H + 'animations/hero_animations.glb', survivor: H + 'equipment/survivor.glb', tactical: H + 'equipment/tactical.glb', military: H + 'equipment/military.glb', elite: H + 'equipment/elite.glb',
  folk_a: 'assets/characters/folk/folk_a.glb', folk_b: 'assets/characters/folk/folk_b.glb', folk_c: 'assets/characters/folk/folk_c.glb', folk_d: 'assets/characters/folk/folk_d.glb',
  weapons: 'assets/weapons/weapons.glb', props: 'assets/world/props.glb', fort: 'assets/world/fort.glb',
  z_light: Z + 'animations/undead.glb', z_heavy: Z + 'animations/undead_heavy.glb', z_low: Z + 'animations/undead_low.glb', z_anchor: Z + 'animations/undead_anchor.glb',
  walker_a: Z + 'walker/walker_a.glb', walker_b: Z + 'walker/walker_b.glb', walker_c: Z + 'walker/walker_c.glb', walker_d: Z + 'walker/walker_d.glb', runner: Z + 'runner/runner.glb', crawler: Z + 'crawler/crawler.glb', brute: Z + 'brute/brute.glb', spitter: Z + 'spitter/spitter.glb', exploder: Z + 'exploder/exploder.glb', armored: Z + 'armored/armored.glb', breaker: Z + 'bosses/breaker.glb', mother: Z + 'bosses/mother_rot.glb', keeper: Z + 'bosses/drowned_keeper.glb',
};
export const M = {}; // loaded models by key
const wait = {}, subs = new Set(); export const onModel = f => (subs.add(f), () => subs.delete(f));

/* ---------- parsing ---------- */
class Clip {
  constructor(a, names) {
    const u = a.userData || {}, T = Object.fromEntries(a.tracks.map(t => [t.name, t])), any = a.tracks.find(t => t.times.length > 1) || a.tracks[0]; this.name = a.name; this.loop = !!u.loop; this.speed = u.speed || 0; this.hit = u.hit || .55; this.beat = u.beat || 0; this.con = u.con || null; this.dir = u.dir || 0; this.turn = u.turn || null; this.n = any.times.length; this.fps = this.n > 1 ? (this.n - 1) / any.times[this.n - 1] : 30; this.len = (this.n - 1) / this.fps;
    this.q = new Float32Array(this.n * NB * 4); this.r = new Float32Array(this.n * 3); BODY.forEach((b, k) => { const t = T[b + '.quaternion']; for (let i = 0; i < this.n; i++) for (let c = 0; c < 4; c++) this.q[(i * NB + k) * 4 + c] = t ? t.values[(t.times.length > 1 ? i : 0) * 4 + c] : c === 3 ? 1 : 0; }); const p = T['pelvis.position']; if (p) this.r.set(p.values.subarray(0, this.n * 3));
    // hand shapes ride along as constants
    this.fix = {}; for (const t of a.tracks) { const b = t.name.split('.')[0]; if (t.name.endsWith('quaternion') && B[b] === undefined) this.fix[b] = t.values; }
  }
}
export class Model {
  constructor(key, gltf) {
    this.key = key; this.geo = {}; this.mats = {}; this.sock = {}; let sk = null; gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => { if (o.isSkinnedMesh) { sk ||= o.skeleton; const g = o.geometry; if (g.attributes._flex) { g.setAttribute('aFlex', g.attributes._flex); g.deleteAttribute('_flex'); } if (g.attributes.color) g.deleteAttribute('color'); this.geo[o.name] = g; g.userData.mat = o.material.name; g.userData.pack = /pack/.test(o.name); if (g.userData.pack) g.computeBoundingBox(); this.mats[o.material.name] = o.material; } else if (o.isMesh) { this.geo[o.name] = o.geometry; o.geometry.computeBoundingBox(); this.mats[o.material.name] = o.material; } });
    const list = []; if (sk) list.push(...sk.bones); else gltf.scene.traverse(o => { if (!o.isMesh && o.name && !o.name.startsWith('attach_') && o.parent && (o.name === 'pelvis' || list.includes(o.parent))) list.push(o); });
    this.names = list.map(b => b.name); this.ix = Object.fromEntries(this.names.map((n, i) => [n, i])); this.par = Int16Array.from(list.map(b => list.indexOf(b.parent))); this.off = new Float32Array(list.length * 3); this.head = new Float32Array(list.length * 3); list.forEach((b, i) => { b.position.toArray(this.off, i * 3); new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).toArray(this.head, i * 3); });
    gltf.scene.traverse(o => { if (o.name.startsWith('attach_')) this.sock[o.name] = { b: this.ix[o.parent.name], q: o.quaternion.toArray(), p: o.position.toArray() }; });
    this.clips = Object.fromEntries(gltf.animations.map(a => [a.name, new Clip(a)])); this.body = Int16Array.from(BODY.map(b => this.ix[b])); this.hip = this.head[(this.ix.pelvis || 0) * 3 + 1];
  }
}
let loader = null, cap = 4096, gl = null; export const setTextureCap = (n, r) => { cap = n; gl = r; };
const shrink = async t => { const im = t?.image; if (!im || !im.width || im.width <= cap || t.userData.small) return; t.userData.small = 1; const c = document.createElement('canvas'); c.width = cap; c.height = Math.round(im.height * cap / im.width); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; im.close?.(); };
// the web build ships each model as gzip in a JSON string (tools/build.py), since the page host serves only plain web types
const packed = !!document.querySelector('meta[name=deadlight-packed]');
async function unpack(url) { const r = await fetch(url + '.json'); if (!r.ok) throw new Error(url + ' ' + r.status); const b = Uint8Array.from(atob(await r.json()), c => c.charCodeAt(0)); return loader.parseAsync(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), url.slice(0, url.lastIndexOf('/') + 1)); }
export function load(key) {
  return wait[key] ||= (async () => { loader ||= new GLTFLoader(); const g = await (packed ? unpack('./' + FILES[key]) : loader.loadAsync('./' + FILES[key])), m = new Model(key, g); for (const n in m.mats) { const a = m.mats[n]; for (const t of new Set([a.map, a.normalMap, a.roughnessMap, a.emissiveMap])) if (t) { await shrink(t); t.anisotropy = 4; gl?.initTexture?.(t); } } M[key] = m; for (const f of subs) f(key, m); return m; })().catch(e => { delete wait[key]; throw e; });
}
/** load a list a few at a time; step(done,total) reports progress */
export async function loadAll(keys, step, par = 4) { let i = 0, d = 0; const one = async () => { while (i < keys.length) { const k = keys[i++]; try { await load(k); } catch (e) { console.error('asset', k, e); await new Promise(r => setTimeout(r, 400)); await load(k); } step?.(++d, keys.length); } }; await Promise.all(Array.from({ length: par }, one)); }

/* ---------- bone texture ---------- */
export class BoneTex {
  constructor(bones, rows) { this.w = bones * 3; this.data = new Float32Array(this.w * 4 * rows); const t = this.tex = new THREE.DataTexture(this.data, this.w, rows, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; this.u = { value: t }; this.free = Array.from({ length: rows }, (_, i) => rows - 1 - i); this.rows = rows; }
  take() { return this.free.pop() ?? 0; } give(r) { this.free.push(r); } touch() { this.tex.needsUpdate = true; } dispose() { this.tex.dispose(); }
}

/* ---------- pose maths on flat arrays: q = NB quaternions, r = pelvis position ---------- */
export class Pose { constructor() { this.q = new Float32Array(NB * 4); this.r = new Float32Array(3); for (let i = 3; i < NB * 4; i += 4) this.q[i] = 1; } copy(p) { this.q.set(p.q); this.r.set(p.r); return this; } }
/** sample a clip at time t (seconds) into o */
export function sample(c, t, o) {
  let f = t * c.fps, n = c.n - 1; if (c.loop) { f %= n; if (f < 0) f += n; } else f = f < 0 ? 0 : f > n ? n : f; const i = Math.min(f | 0, n - 1 < 0 ? 0 : n - 1), k = n ? f - i : 0, a = i * NB * 4, b = n ? a + NB * 4 : a, Q = c.q, q = o.q; for (let j = 0; j < NB * 4; j++) q[j] = Q[a + j] + (Q[b + j] - Q[a + j]) * k; const r = i * 3, s = n ? r + 3 : r; for (let j = 0; j < 3; j++) o.r[j] = c.r[r + j] + (c.r[s + j] - c.r[r + j]) * k; return o;
}
/** o = mix(o, p, w * mask[bone]) */
export function blend(o, p, w, mask) {
  if (w <= 0) return o; const q = o.q, s = p.q; for (let b = 0; b < NB; b++) { const k = mask ? w * mask[b] : w; if (k <= 0) continue; const i = b * 4, d = q[i] * s[i] + q[i + 1] * s[i + 1] + q[i + 2] * s[i + 2] + q[i + 3] * s[i + 3], g = d < 0 ? -k : k, h = 1 - k; q[i] = q[i] * h + s[i] * g; q[i + 1] = q[i + 1] * h + s[i + 1] * g; q[i + 2] = q[i + 2] * h + s[i + 2] * g; q[i + 3] = q[i + 3] * h + s[i + 3] * g; } const k = mask ? w * mask[0] : w; for (let j = 0; j < 3; j++) o.r[j] += (p.r[j] - o.r[j]) * k; return o;
}
/** post-multiply a bone by a small euler rotation */
export function turn(o, b, x, y, z) { const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2); mulTo(o.q, b * 4, sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz); }
function mulTo(q, i, x, y, z, w) { const a = q[i], b = q[i + 1], c = q[i + 2], d = q[i + 3]; q[i] = d * x + a * w + b * z - c * y; q[i + 1] = d * y - a * z + b * w + c * x; q[i + 2] = d * z + a * y - b * x + c * w; q[i + 3] = d * w - a * x - b * y - c * z; }
/** body-only forward kinematics straight into a bone texture row (used by the horde) */
const G = new Float32Array(NB * 4), P = new Float32Array(NB * 3);
export function writeRow(m, o, D, at) {
  const q = o.q, par = m.par, off = m.off, hd = m.head; for (let b = 0; b < NB; b++) {
    const i = b * 4; let x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3]; const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1); x *= l; y *= l; z *= l; w *= l; const p = par[b]; let px, py, pz;
    if (p < 0) { px = o.r[0]; py = o.r[1]; pz = o.r[2]; } else { const j = p * 4, a = G[j], c = G[j + 1], e = G[j + 2], d = G[j + 3], ox = off[b * 3], oy = off[b * 3 + 1], oz = off[b * 3 + 2]; const tx = 2 * (c * oz - e * oy), ty = 2 * (e * ox - a * oz), tz = 2 * (a * oy - c * ox); px = P[p * 3] + ox + d * tx + c * tz - e * ty; py = P[p * 3 + 1] + oy + d * ty + e * tx - a * tz; pz = P[p * 3 + 2] + oz + d * tz + a * ty - c * tx; const X = d * x + a * w + c * z - e * y, Y = d * y - a * z + c * w + e * x, W = d * z + a * y - c * x + e * w, S = d * w - a * x - c * y - e * z; x = X; y = Y; z = W; w = S; }
    G[i] = x; G[i + 1] = y; G[i + 2] = z; G[i + 3] = w; P[b * 3] = px; P[b * 3 + 1] = py; P[b * 3 + 2] = pz; put(D, at + b * 12, x, y, z, w, px, py, pz, hd[b * 3], hd[b * 3 + 1], hd[b * 3 + 2]);
  }
}
export function put(D, o, x, y, z, w, px, py, pz, hx, hy, hz) { const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), i = 1 - 2 * (x * x + y * y); D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = px - a * hx - b * hy - c * hz; D[o + 4] = d; D[o + 5] = e; D[o + 6] = f; D[o + 7] = py - d * hx - e * hy - f * hz; D[o + 8] = g; D[o + 9] = h; D[o + 10] = i; D[o + 11] = pz - g * hx - h * hy - i * hz; }
