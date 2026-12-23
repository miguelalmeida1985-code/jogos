// The survivor's body: modular equipment on one skeleton, layered animation (gait, stance, action), aim and
// two-handed grip corrections, and springs for the scarf and the pack. Friendly survivors use it too.
import * as THREE from 'three';
import { M, load, BoneTex, Pose, sample, blend, turn, put, NB, B } from './rigs.js';
import { skinMat } from './skin.js';
import { HeroAnim } from './anim/hero_anim.js';
import { clamp, smooth, damp, angDiff, hyp, lerp } from './util.js';

export const SETS = ['survivor', 'tactical', 'military', 'elite'];
const TIER = [
  { body: [['survivor', 'jacket', 'shirt']], legs: ['trousers', 'kneepad'], head: null },
  { body: [['tactical', 'jacket', 'cuffs', 'vest']], legs: ['trousers', 'pockets', 'kneepad', 'kneepadR'], head: 'cap' },
  { body: [['military', 'jacket', 'vest', 'shoulders']], legs: ['trousers', 'pockets', 'kneepad', 'kneepadR'], head: 'army' },
  { body: [['elite', 'jacket', 'vest', 'shoulders']], legs: ['trousers', 'kneepad', 'kneepadR', 'thighs'], head: 'nv' }];
const BODY = { leather: [['survivor', 'jacket', 'shirt']], vest: [['tactical', 'jacket', 'cuffs', 'vest']], military: [['military', 'jacket', 'vest']], reinf: [['military', 'jacket', 'vest', 'shoulders']], heavy: [['elite', 'jacket', 'vest', 'shoulders']], energy: [['elite', 'jacket', 'vest', 'shoulders']] };
const HEAD = { cap: [['tactical', 'cap']], army: [['military', 'helmet']], tac: [['tactical', 'helmet']], reinf: [['military', 'helmet', 'goggles']], nv: [['elite', 'helmet']] };
const HANDS = { combat: [['tactical', 'gloves']], reinf: [['military', 'gloves']], heavy: [['military', 'gloves'], ['elite', 'bracers']], crit: [['survivor', 'gloves']] };
const FEET = { worn: [['survivor', 'boots']], light: [['survivor', 'boots']], reinf: [['military', 'boots', 'shins']], tac: [['tactical', 'boots']], speed: [['tactical', 'boots']], shock: [['elite', 'boots', 'shins']] };
/** which mesh of which set is worn for a look {head,body,gloves,boots,tier} */
export function wearing(l) {
  const t = l.tier || 0, s = SETS[t], T = TIER[t], W = [], add = a => a?.forEach(([k, ...p]) => p.forEach(n => W.push([k, n]))); add(BODY[l.body] || T.body); add([[s, ...T.legs, 'holster', 'belt', 'backpack']]); const hat = l.head || (l.bare ? null : T.head); add(HEAD[hat]); add(HANDS[l.gloves] || [[s, 'gloves'], ...(t === 3 ? [['elite', 'bracers']] : [])]); add(FEET[l.boots] || [[s, 'boots', ...(t > 1 ? ['shins'] : [])]]); if (!l.face) add([['survivor', 'scarf', 'tail1', 'tail2']]); // the red scarf is his alone
  const g = W.find(w => w[1] === 'gloves')[0], j = W.find(w => w[1] === 'jacket')[0], full = hat === 'nv'; if (l.face) add([[l.face, 'skin', 'eyes', 'brow', 'lash', ...(full ? [] : ['beard']), ...(hat ? [] : ['hair', 'hair2'])]]); add([['hero_head', ...(l.face ? [] : ['skin', 'eyes', 'brow', 'lash', ...(full ? [] : ['beard']), ...(hat ? [] : ['hair', 'hair2'])]), ...(g === 'survivor' || g === 'tactical' ? ['fingers'] : []), ...(j === 'tactical' ? ['forearm'] : [])]]); return W;
}
/** where the left hand goes on two-handed weapons, in weapon space */
/** where the second hand takes hold, in the weapon's own axes: palm = the way the palm faces, thumb = the way the thumb points */
const hold2 = (p, palm, thumb) => { const z = new THREE.Vector3(...thumb).normalize(), x = new THREE.Vector3(...palm).addScaledVector(z, -z.dot(new THREE.Vector3(...palm))).normalize(); return { p, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)).toArray() }; };
const cradle = (y, z) => hold2([0, y, z], [-.42, 1, 0], [.62, .1, 1]); // guard resting in the palm, forearm coming from below and behind
/** where a clip works when it is left alone: distance and height of the spot, and how much the left hand goes along */
const REACH = { hammer: [.92, 1.11, .6], hammer_low: [.8, .3, .6], search_low: [.5, .44, 1], search_up: [.5, 1.05, 1], open_low: [.45, .52, 1] };
const TWO = {
  great: hold2([0, 0, -.17], [1, 0, 0], [0, 0, 1]), axe: hold2([0, 0, -.18], [1, 0, 0], [0, 0, 1]), saw: hold2([0, .16, .06], [0, -1, 0], [-1, 0, 0]), pistol: hold2([.035, -.035, .012], [-1, 0, 0], [0, 1, 0]),
  shotgun: cradle(-.007, .335), rifle: cradle(.026, .27), xbow: cradle(-.005, .26), laser: cradle(-.063, .31), flamer: cradle(-.042, .345), mg: hold2([0, .155, .10], [-1, 0, 0], [0, 0, 1]),
};
const STRING = hold2([0, .05, 0], [0, -1, 0], [-1, 0, 0]); // palm down over the bowstring
const mask = o => { const m = new Float32Array(NB); for (const k in o) m[B[k]] = o[k]; return m; }, side = (o, s) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => s.map(d => [k + d, v])));
const UP = mask({ spine_01: 1, spine_02: 1, spine_03: 1, neck_01: 1, head: 1, ...side({ clavicle: 1, upperarm: 1, lowerarm: 1, hand: 1 }, ['_l', '_r']) }), LEGS = mask({ pelvis: 1, ...side({ thigh: 1, calf: 1, foot: 1, ball: 1 }, ['_l', '_r']) }), RIGHT = mask(side({ clavicle: 1, upperarm: 1, lowerarm: 1, hand: 1 }, ['_r']));
const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), qa = Q(), qb = Q(), qc = Q(), qd = Q(), va = V(), vb = V(), vc = V(), vd = V(), YA = V(0, 1, 0), ONE = V(1, 1, 1);
const P1 = new Pose(), P2 = new Pose(), P3 = new Pose();
const chest = (p, o) => { o.fromArray(p.q, 0).normalize(); for (const b of [1, 2, 3]) o.multiply(qd.fromArray(p.q, b * 4).normalize()); return o; };
/** lay an upper-body pose over a gait so that the chest points where the pose wants it, whatever the hips do */
function over(o, p, w, legs) {
  if (w <= 0) return; const c0 = chest(o, qa.clone()), c1 = chest(p, qb.clone()); if (legs > 0) blend(o, p, w * legs, LEGS); blend(o, p, w, UP); const want = c0.slerp(c1, w), g = qc.fromArray(o.q, 0).normalize().clone(); for (let i = 1; i < 4; i++) { const rest = Q(); for (let b = i + 1; b < 4; b++) rest.multiply(qd.fromArray(o.q, b * 4).normalize()); const l = Q().fromArray(o.q, i * 4).normalize(), full = g.clone().invert().multiply(want).multiply(rest.invert()); l.slerp(full, 1 / (4 - i)); l.toArray(o.q, i * 4); g.multiply(l); }
}
const HT = { get t() { return this._t ||= new BoneTex(M.hero_head.names.length, 24); } };

export class Body {
  constructor(scene, o = {}) {
    this.o = o; this.scene = scene; this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; scene?.add(this.group); this.sk = M.hero_head; this.cl = M.hero_anims.clips; const n = this.n = this.sk.names.length; this.row = HT.t.take(); this.uRow = { value: this.row }; this.lag = { value: V() }; this.hi = { value: new THREE.Vector4() }; this.L = new Float32Array(n * 4); this.G = Array.from({ length: n }, Q); this.P = Array.from({ length: n }, () => V()); this.pose = new Pose(); this.snapP = new Pose(); this.st = new Pose(); sample(this.cl.idle, 0, this.st); this.sk0 = 0; this.skD = 1; this.key = ''; this.ph = 0; this.it = Math.random() * 4; this.mats = {}; this.sw = 0; this.rel = 0; this.gl = this.gr = 0; this.ik = 0; this.aw = 0; this.v = 0; this.base = new THREE.Matrix4(); this.hr = new THREE.Matrix4(); this.hl = new THREE.Matrix4(); this.bk = [0, 0, 0, 0]; this.pv = V(); this.pp = null; this.time = 0;
    const ix = this.sk.ix; this.tails = ['scarf_front', 'scarf_back'].map(t => { const j = [1, 2, 3, 4].map(i => ix[`${t}_0${i}`]), r = j.map(k => V().fromArray(this.sk.head, k * 3)); r.push(r[3].clone().add(r[3].clone().sub(r[2]))); const c = V().fromArray(this.sk.head, ix.spine_03 * 3); return { j, r: r.map(p => p.sub(c)), l: r.slice(1).map((p, i) => p.distanceTo(r[i])), p: r.map(() => V()), o: r.map(() => V()), s: t === 'scarf_front' ? 1 : -1, on: 0 }; }); this.fz = {}; const F = this.cl.fingers.fix, names = Object.keys(F); names.forEach(k => this.fz[ix[k]] = F[k]);
    this.order = [...Array(n).keys()].sort((a, b) => this.depth(a) - this.depth(b));
  }
  depth(i) { let d = 0; while ((i = this.sk.par[i]) >= 0) d++; return d; }
  dispose() { this.gone = 1; this.scene?.remove(this.group); this.group.children.forEach(m => m.geometry.dispose()); HT.t.give(this.row); }
  mat(set, name) {
    const id = name; if (this.mats[id]) return this.mats[id]; const s = M[set].mats[name], hair = /_hair$/.test(name), skin = /_skin$/.test(name), t = this.o.tint || {};
    return this.mats[id] = skinMat({ base: s.map, normal: s.normalMap, orm: s.roughnessMap, emit: s.emissiveMap, bones: HT.t.u, row: this.uRow, lag: this.lag, hi: this.hi, hair, cut: hair, skin: skin ? 1 : 0, studio: this.o.studio, tint: hair ? t.hair || [.2, .135, .09] : skin ? (set === 'hero_head' ? t.skin : t.face) : set === 'survivor' || t.all ? t.cloth : null, emitK: set === 'elite' ? (this.glow || 5) : 3 });
  }
  /** put on a look; sets that are still downloading are swapped in when they arrive */
  dress(look) {
    this.look = look; const W = wearing(look), miss = [...new Set(W.map(w => w[0]))].filter(k => !M[k]); if (miss.length) Promise.all(miss.map(load)).then(() => { if (!this.gone && this.look === look) { this.dress(look); this.onDress?.(); } }).catch(() => { }); this.glow = look.body === 'energy' ? 11 : 5; if (this.mats.elite) this.mats.elite.uniforms.uEmitK.value = this.glow;
    const by = {}; for (let [s, n] of W) { if (!M[s]) s = s.startsWith('folk') ? 'hero_head' : 'survivor'; const id = s === 'hero_head' ? n : s + '_' + n, g = M[s].geo[id + (this.o.lod ? '_LOD1' : '')] || M[s].geo[id]; if (g) (by[g.userData.mat] ||= { s, l: [] }).l.push(g); }
    for (const m of [...this.group.children]) { this.group.remove(m); m.geometry.dispose(); } for (const k in by) { const m = new THREE.Mesh(merge(by[k].l), this.mat(by[k].s, k)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix = this.base; this.group.add(m); }
  }
  fk() { const { sk, L, G, P } = this, hip = sk.ix.pelvis; for (const i of this.order) { const p = sk.par[i], g = G[i].fromArray(L, i * 4).normalize(); if (i === hip) P[i].fromArray(this.pose.r); else if (p < 0) P[i].fromArray(sk.head, i * 3); else { P[i].fromArray(sk.off, i * 3).applyQuaternion(G[p]).add(P[p]); g.premultiply(G[p]); } } }
  setG(b, q) { const p = this.sk.par[b]; qd.copy(this.G[p]).invert().multiply(q).toArray(this.L, b * 4); }
  /** S: {x,y,z,yaw,vx,vz, aim, stance, stanceW, act:{clip,t,w,legs,full}, two, gun, gunW, kick, spin, off, sprint} */
  step(dt, S, again) {
    this.heavyTurn(dt, S); const sk = this.sk, A = S.act, an = this.an ||= new HeroAnim(this.cl, sk); this.time += dt; const o = this.pose.copy(an.update(dt, S)); this.v = an.v;
    // spread over the full skeleton, hands closed as the weapon needs
    const L = this.L; L.fill(0); for (let q = 3; q < L.length; q += 4) L[q] = 1; for (let q = 0; q < NB; q++) for (let c = 0; c < 4; c++) L[sk.body[q] * 4 + c] = o.q[q * 4 + c]; const gR = S.gripR ?? 1, gL = S.gripL ?? 0; for (const b in this.fz) { const f = this.fz[b], l = sk.names[b].endsWith('_l'), w = l ? gL : gR; for (let c = 0; c < 4; c++) L[b * 4 + c] = lerp(f[c], f[(l ? 8 : 4) + c], w); } this.fk(); an.solve(this, S);
    // guns point exactly where the shot goes
    const ix = sk.ix, hR = ix.hand_r, hL = ix.hand_l, sr = sk.sock[S.gun ? 'attach_gun_r' : 'attach_blade_r'], sl = sk.sock.attach_blade_l; this.aw = damp(this.aw, S.gun ? S.gunW : 0, S.gunW > .5 ? 40 : 24, dt); if (this.aw > .01) { qa.setFromAxisAngle(YA, S.aim - S.yaw); qb.setFromAxisAngle(va.set(1, 0, 0), -(S.kick || 0) * .1 + (S.pitch || 0)); qa.multiply(qb).multiply(qc.fromArray(sr.q).invert()); this.setG(hR, qb.copy(this.G[hR]).slerp(qa, this.aw)); this.fk(); }
    // with nothing to fight the blade hangs: the wrist drops and the grip loosens, half each
    this.hang = damp(this.hang || 0, S.gun || S.two || S.act || S.stance ? 0 : 1, 7, dt); let slack = null; if (this.hang > .01) { va.set(0, 0, 1).applyQuaternion(qa.copy(this.G[hR]).multiply(qc.fromArray(sr.q))); const up = Math.asin(clamp(va.y, -1, 1)), drop = Math.min(Math.max(up + .85, 0), 1.25) * this.hang * smooth(1.4, .9, up) * (1 - .45 * smooth(1.5, 5, this.v)); if (drop > .01) { vb.set(va.z, 0, -va.x).normalize(); slack = Q().setFromAxisAngle(vb, drop * .5); this.setG(hR, qb.copy(this.G[hR]).premultiply(slack)); this.fk(); } }
    // work: the hands (or the head of the hammer) go to the thing itself. S.touch: { clip, y, d }: height above his feet and distance of the spot
    const tc = S.touch && REACH[S.touch.clip], fresh = !(this.tw > .02); this.tw = damp(this.tw || 0, tc ? 1 : 0, 11, dt);
    if (tc) { const y = clamp(S.touch.y - tc[1], -.4, .45), z = clamp(S.touch.d - tc[0], -.22, .24); this.ty = fresh ? y : damp(this.ty, y, 9, dt); this.tz = fresh ? z : damp(this.tz, z, 9, dt); this.tl = tc[2]; }
    if (this.tw > .01) for (const [u, l, h, w] of [[ix.upperarm_r, ix.lowerarm_r, hR, 1], [ix.upperarm_l, ix.lowerarm_l, hL, this.tl]]) if (w) { const k = this.tw * w, tp = V().copy(this.P[h]); tp.y += this.ty * k; tp.z += this.tz * k; this.reach(u, l, h, tp, this.G[h].clone(), 1); }
    const wq = qa.copy(this.G[hR]).multiply(qc.fromArray(sr.q)).clone(); if (slack) wq.premultiply(slack); const wp = vb.fromArray(sr.p).applyQuaternion(this.G[hR]).add(this.P[hR]).clone();
    // the off hand holds on to two-handed weapons
    const T = TWO[S.two]; this.ik = damp(this.ik, T && !A?.free ? S.twoW ?? 1 : 0, 16, dt); if (T) this.T = T; if (this.ik > .01 && this.T) { const t = this.T, gq = qb.fromArray(t.q), gp = va.fromArray(t.p); if (S.cock > 0) { gq.slerp(qd.fromArray(STRING.q), S.cock); gp.lerp(vb.fromArray(STRING.p).setZ(S.string), S.cock); gp.y += Math.sin(S.cock * Math.PI) * .03; } const hq = wq.clone().multiply(gq).multiply(qc.fromArray(sl.q).invert()), tp = gp.add(vc.set(0, 0, -.13 * (S.slide || 0))).applyQuaternion(wq).add(wp).sub(vc.fromArray(sl.p).applyQuaternion(hq)).clone(); this.shoulder(ix.clavicle_l, ix.upperarm_l, ix.lowerarm_l, hL, tp, this.ik); this.reach(ix.upperarm_l, ix.lowerarm_l, hL, tp, hq, this.ik); }
    // a free left hand holds the wound
    this.clutch = damp(this.clutch || 0, S.weak && !T && !(S.gripL > .5) && (!A || A.id.startsWith('calm')) ? clamp(S.weak * 1.3) * (1 - smooth(3.4, 5.4, an.v) * .6) : 0, 6, dt); if (this.clutch > .01) { const c = ix.spine_01, q = qd.copy(this.G[c]), tp = va.set(.145, .03, .28).applyQuaternion(q).add(this.P[c]).clone(), hq = q.clone().multiply(this.palm ||= this.flat()); this.reach(ix.upperarm_l, ix.lowerarm_l, hL, tp, hq, this.clutch); }
    // world matrices for whatever the hands carry
    const Bm = this.base.makeRotationY(S.yaw + (S.spin || 0)); Bm.setPosition(S.x + (S.ox || 0), S.y + (S.oy || 0), S.z + (S.oz || 0)); this.hr.compose(wp, wq, ONE).premultiply(Bm); this.hl.compose(vb.fromArray(sl.p).applyQuaternion(this.G[hL]).add(this.P[hL]), qa.copy(this.G[hL]).multiply(qc.fromArray(sl.q)), ONE).premultiply(Bm); this.soft(dt, S, Bm); if (!again && !this.sound()) { this.mend(S); return this.step(dt, S, 1); } this.upload();
  }
  /** a single broken number would travel through the springs from frame to frame and hide him for good */
  sound() { let n = this.lag.value.x + this.lag.value.y + this.lag.value.z; for (const v of this.bk) n += v; for (const v of this.base.elements) n += v; for (const p of this.P) n += p.x + p.y + p.z; return Number.isFinite(n); }
  /** forget everything that is carried over from earlier frames and stand up afresh */
  mend(S) {
    for (const k in S) if (typeof S[k] === 'number' && !Number.isFinite(S[k])) S[k] = k === 'gaze' ? undefined : 0;
    this.an = null; this.yx = undefined; this.v = this.yv = this.aw = this.hang = this.tw = this.ik = this.clutch = 0; this.lag.value.set(0, 0, 0); this.pv.set(0, 0, 0); this.bk.fill(0); this.pp = this.c0 = this.q0 = null; for (const t of this.tails) t.on = 0;
  }
  /** rotation that lays the left hand flat on the belly, fingers across, from the way the hand points in the rest pose */
  flat() {
    const { ix, head } = this.sk, p = n => V().fromArray(head, ix[n] * 3), M = (f, n) => { const s = V().crossVectors(n, f).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, s, V().crossVectors(f, s))); };
    const f = p('middle_01_l').sub(p('hand_l')).normalize(), s = p('index_01_l').sub(p('pinky_01_l')), n = V().crossVectors(f, s).normalize(), g = V(-.93, -.22, .1).normalize(), b = V(.12, 0, -1); b.addScaledVector(g, -b.dot(g)).normalize(); return M(g, b).multiply(M(f, n).invert());
  }
  /** a body has inertia: it takes a moment to start turning and to stop. Kept tight while aiming or striking */
  heavyTurn(dt, S) {
    const tp = this.yx === undefined || hyp(S.x - this.yx, S.z - this.yz) > 2.5; this.yx = S.x; this.yz = S.z; if (tp || !dt) { if (tp) { this.ya = S.yaw; this.yv = 0; } S.yaw = this.ya; return; }
    const w = S.gunW > .5 || S.act ? 60 : 30, d = angDiff(S.yaw, this.ya), t = (this.yv + w * d) * dt, e = Math.exp(-w * dt); this.yv = (this.yv - w * t) * e; this.ya = S.yaw = S.yaw + (d + t) * e;
  }
  /** an arm that is too short for what it has to hold brings the shoulder along */
  shoulder(c, u, l, h, tp, w) {
    const { P, G } = this, arm = P[l].distanceTo(P[u]) + P[h].distanceTo(P[l]), short = tp.distanceTo(P[u]) - arm + .012; this.need = short; if (short <= 0) return;
    const a = vb.copy(P[u]).sub(P[c]), r = a.length(), b = vc.copy(tp).sub(P[c]), n = vd.crossVectors(a, b), s = n.length(); if (s < 1e-5) return; const turn = Math.min(short / (r * Math.max(s / (r * b.length()), .35)), .42) * w;
    this.setG(c, qa.setFromAxisAngle(n.divideScalar(s), turn).multiply(G[c])); this.fk(); this.need = tp.distanceTo(P[u]) - arm;
  }
  reach(u, l, h, tp, hq, w) { const { P, G } = this, a = P[u], l1 = P[l].distanceTo(a), l2 = P[h].distanceTo(P[l]); vb.copy(tp).sub(P[h]).multiplyScalar(w).add(P[h]); const d = vb.sub(a), D = Math.min(d.length(), (l1 + l2) * .998), n = d.normalize().clone(), x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), hh = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); const pole = vc.copy(P[l]).sub(a).addScaledVector(YA, -.12); pole.addScaledVector(n, -pole.dot(n)).normalize(); const e = n.clone().multiplyScalar(x).addScaledVector(pole, hh), f = n.clone().multiplyScalar(D).sub(e); const hg = G[h].clone(); qa.setFromUnitVectors(vd.copy(P[l]).sub(a).normalize(), e.normalize()); const gu = qa.clone().multiply(G[u]), low = vd.copy(P[h]).sub(P[l]).applyQuaternion(qa).normalize().clone(), gl = qb.setFromUnitVectors(low, f.normalize()).clone().multiply(qa).multiply(G[l]); this.setG(u, gu); G[u].copy(gu); this.setG(l, gl); G[l].copy(gl); this.setG(h, hg.slerp(hq, w)); this.fk(); }
  soft(dt, S, Bm) { // scarf ends as short ropes, the pack as a damped spring
    const { sk, G, P, L } = this, c = sk.ix.spine_03, cq = qa.setFromRotationMatrix(Bm).multiply(G[c]).clone(), cp = va.copy(P[c]).applyMatrix4(Bm).clone(), wd = this.o.wind || [0, 0], h = Math.min(dt, .04) / 2; if (dt > 0) { const nv = cp.clone().sub(this.pp || cp).divideScalar(dt); if (nv.length() > 25) { nv.set(0, 0, 0); this.tails.forEach(t => t.on = 0); this.c0 = this.q0 = null; } const ac = nv.clone().sub(this.pv).divideScalar(Math.max(dt, .008)).clampLength(0, 60); this.pv.copy(nv); this.pp = (this.pp || V()).copy(cp); ac.applyQuaternion(qb.copy(cq).invert()); const k = this.bk; k[2] += (-k[0] * 190 - k[2] * 15 + (ac.y * .35 + ac.z * .3)) * dt; k[3] += (-k[1] * 170 - k[3] * 13 + ac.x * .4) * dt; k[0] = clamp(k[0] + k[2] * dt, -.13, .13); k[1] = clamp(k[1] + k[3] * dt, -.13, .13); const lg = this.lag.value; lg.lerp(vb.copy(nv).multiplyScalar(-.012).clampLength(0, .08), 1 - Math.exp(-9 * dt)); }
    qb.setFromEuler(new THREE.Euler(this.bk[0], 0, this.bk[1])).toArray(L, sk.ix.backpack * 4); const inv = cq.clone().invert(), g = S.still ? -9 : -7.5;
    // the neck is carried along evenly through the sub-steps: moved all at once it would throw the tails ahead of a running man
    const go = dt > 1e-3, N = 2, c0 = this.c0 || cp, q0 = this.q0 || cq, cs = V(), qs = new THREE.Quaternion(), qi = new THREE.Quaternion(), ws = V();
    for (const t of this.tails) {
      const w = t.r.map(r => r.clone().applyQuaternion(cq).add(cp)); if (!t.on) { t.p.forEach((p, i) => { p.copy(w[i]); t.o[i].set(0, 0, 0); }); t.on = 1; t.w = w; }
      for (let s = 1; s <= N && go; s++) {
        const u = s / N, X = t.p.map(p => p.clone()); cs.lerpVectors(c0, cp, u); qs.slerpQuaternions(q0, cq, u); qi.copy(qs).invert();
        for (let i = 1; i < 5; i++) { // o: velocity. Air drag grows with speed, so he trails it when he runs and it hangs when he walks
          const p = t.p[i], v = t.o[i], sp = v.length(), fl = Math.sin(this.time * (7 + sp * .9) + i * 1.3 + t.s); v.multiplyScalar(1 - Math.min(.3, (1 + .42 * sp) * h));
          v.x += (wd[0] * 3.4 + fl * (wd[1] * .8 + v.z * .5)) * h; v.y += (g + Math.min(8.5, sp * sp * .26) + fl * Math.min(5, sp) * .8) * h; v.z += (wd[1] * 3.4 - fl * (wd[0] * .8 + v.x * .5)) * h;
          p.addScaledVector(v, h).lerp(ws.lerpVectors(t.w[i], w[i], u), .03);
        }
        t.p[0].lerpVectors(t.w[0], w[0], u);
        for (let it = 0; it < 3; it++) for (let i = 1; i < 5; i++) { const p = t.p[i]; vb.copy(p).sub(t.p[i - 1]); const d = vb.length() || 1; p.addScaledVector(vb, (t.l[i - 1] - d) / d); const q = vc.copy(p).sub(cs).applyQuaternion(qi); if (drape(q, t.s, t.r[i].z)) p.copy(q.applyQuaternion(qs).add(cs)); }
        for (let i = 1; i < 5; i++) t.o[i].copy(t.p[i]).sub(X[i]).divideScalar(h).clampLength(0, 12);
      }
      if (go) t.w = w;
      let gp = cq.clone(); t.j.forEach((b, i) => { vb.copy(t.r[i + 1]).sub(t.r[i]).normalize().applyQuaternion(gp); vc.copy(t.p[i + 1]).sub(t.p[i]).normalize(); qb.setFromUnitVectors(vb, vc).multiply(gp); qc.copy(gp).invert().multiply(qb).normalize().toArray(L, b * 4); gp = qb.clone(); }); } if (go) { (this.c0 ||= V()).copy(cp); (this.q0 ||= new THREE.Quaternion()).copy(cq); } this.fk();
  }
  upload() { const { sk, G, P } = this, D = HT.t.data, at = this.row * HT.t.w * 4, H = sk.head; for (let i = 0; i < this.n; i++) { const q = G[i], p = P[i], j = i * 3; put(D, at + i * 12, q.x, q.y, q.z, q.w, p.x, p.y, p.z, H[j], H[j + 1], H[j + 2]); } HT.t.touch(); }
  /** carry a rest-pose placement along with a bone */
  ride(n, m, out) { const b = this.sk.ix[n], h = this.sk.head; return out.compose(this.P[b], this.G[b], ONE).premultiply(this.base).multiply(RIDE.makeTranslation(-h[b * 3], -h[b * 3 + 1], -h[b * 3 + 2])).multiply(m); }
  /** world position of a named attachment point */
  socket(n, out = V()) { const s = this.sk.sock[n]; return out.fromArray(s.p).applyQuaternion(this.G[s.b]).add(this.P[s.b]).applyMatrix4(this.base); }
}
const RIDE = new THREE.Matrix4();
/** keep a point of the scarf out of chest, neck, back and pack. s: 1 front tail, -1 back tail. It takes the shorter way out, so in the wind it may slip up over the shoulder */
function drape(q, s, lim) {
  let hit = 0; const out = (d, z, top) => { const u = top - q.y; if (d <= 0 || u <= 0) return; hit = 1; if (u < d) q.y = top; else q.z = z; };
  out((lim - q.z) * s - .015, lim - .015 * s, .35); if (s < 0 && Math.abs(q.x) < .19) out(-.11 - q.z, -.11, .42);
  if (q.y > .3 && q.z > -.07 && q.z < .16 && Math.abs(q.x) < .085) { q.x = .085 * s; hit = 1; } return hit;
}
function merge(l) {
  let nv = 0, ni = 0; for (const g of l) { nv += g.attributes.position.count; ni += g.index.count; } const A = { position: [Float32Array, 3, 0], normal: [Float32Array, 3, 0], uv: [Float32Array, 2, 0], skinIndex: [Uint8Array, 4, 0], skinWeight: [Uint8Array, 4, 1], aFlex: [Uint8Array, 4, 1] }, o = new THREE.BufferGeometry(), I = new Uint32Array(ni); for (const k in A) { const [T, n, nm] = A[k], d = new T(nv * n); let v = 0; for (const g of l) { const a = g.attributes[k]; for (let i = 0; i < a.count; i++, v++) for (let c = 0; c < n; c++) d[v * n + c] = nm ? Math.round(a.getComponent(i, c) * 255) : a.getComponent(i, c); } o.setAttribute(k, new THREE.BufferAttribute(d, n, !!nm)); }
  let v = 0, q = 0; for (const g of l) { const x = g.index; for (let i = 0; i < x.count; i++) I[q++] = x.getX(i) + v; v += g.attributes.position.count; } o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
}
