// Animation and drawing of the dead. Every body has its own skeleton state: gaits blended by real ground speed,
// attacks timed to the hit, staggers, knockdowns and deaths, cross-faded from a snapshot of the last pose.
// Drawing is instanced per model and level of detail; far bodies are posed less often.
import * as THREE from 'three';
import { M, FILES, load, onModel, BoneTex, Pose, sample, blend, turn, writeRow, NB, B } from './rigs.js';
import { skinMat } from './skin.js';
import { clamp, smooth, damp, angDiff, hyp, TAU } from './util.js';
import { fit } from './anim/undead_clips.js';
import { newFeet, plant } from './anim/undead_feet.js';

// what each kind can do; every name also exists mirrored ('~')
const HEAVY = { set: 'z_heavy', idle: ['b_idle'], slow: ['b_walk'], fast: ['b_walk'], run: ['b_charge'], att: ['b_slam', 'b_swing'], wall: ['b_slam', 'b_swing'], rise: 'b_rise', hit: ['b_hit', 'b_hit', 'b_hit'], stag: ['b_kneel', 'b_kneel', 'b_kneel', 'b_kneel', 'b_kneel'], die: { back: ['b_die2', 'b_die'], front: ['b_die'], side: ['b_die', 'b_die2'], any: ['b_die'], flung: ['b_die2'], run: ['b_die'] }, slam: 'b_slam', cast: 'b_cast', roar: 'b_roar', rises: 2, sink: 2.2 };
// the Breaker's right hand is an anchor: his moves are his own, all led by that arm, and never mirrored
const ANCHOR = { set: 'z_anchor', idle: ['a_idle'], slow: ['a_walk'], fast: ['a_walk'], run: ['a_charge'], att: ['a_slam', 'a_sweep'], wall: ['a_slam', 'a_sweep'], rise: 'a_rise', hit: ['a_hit', 'a_hit', 'a_hit'], stag: ['a_kneel', 'a_kneel', 'a_kneel', 'a_kneel', 'a_kneel'], die: { back: ['a_die'], front: ['a_die'], side: ['a_die'], any: ['a_die'], flung: ['a_die'], run: ['a_die'] }, slam: 'a_slam', cast: 'a_cast', roar: 'a_roar', ready: 'a_ready', rises: 2.15, sink: 2.5, one: 1 };
const LIGHT = { set: 'z_light', idle: ['i_sway', 'i_drift', 'i_twitch'], wall: ['wall', 'wall', 'double', 'ram', 'swipe'], rise: 'rise', hit: ['h_front', 'h_side', 'h_gut'], stag: ['s_back', 's_fwd', 's_side', 's_kneel', 'k_down'], die: { back: ['d_back', 'd_sit', 'd_spin', 'd_knees', 'd_back'], front: ['d_face', 'd_knees', 'd_face'], side: ['d_side', 'd_spin', 'd_spin'], any: ['d_knees', 'd_sit', 'd_side', 'd_face'], flung: ['d_flung', 'd_whirl', 'd_over'], hurl: ['d_hurl'], pitch: ['d_tumble', 'd_slew', 'd_face'], run: ['d_tumble', 'd_slew'] } };
const LOW = { set: 'z_low', idle: ['crawl_idle'], slow: ['crawl'], fast: ['crawl'], run: ['crawl'], att: ['crawl_attack'], wall: ['crawl_attack'], rise: 'crawl_idle', hit: ['crawl_hit', 'crawl_hit', 'crawl_hit'], stag: ['crawl_hit', 'crawl_hit', 'crawl_hit', 'crawl_hit', 'crawl_hit'], die: { back: ['crawl_die'], front: ['crawl_die'], side: ['crawl_die'], any: ['crawl_die'], flung: ['crawl_die'], run: ['crawl_die'] }, low: 1 };
const SLOW = ['w_sway', 'w_hunch', 'w_drag', 'w_reach'], FAST = ['f_lurch', 'f_bent', 'f_limp', 'f_reach', 'f_swing'];
export const KIND = {
  walker: { ...LIGHT, m: ['walker_a', 'walker_b', 'walker_c', 'walker_d'], slow: SLOW, fast: FAST, run: ['r_reach', 'r_low'], att: ['swipe', 'rake', 'double', 'grab'] },
  runner: { ...LIGHT, m: ['runner'], idle: ['i_twitch', 'i_drift'], slow: ['w_hunch', 'w_sway'], fast: ['f_lurch', 'f_bent'], run: ['r_wild', 'r_reach', 'r_low'], wall: ['wall', 'swipe', 'rake', 'ram'], att: ['swipe', 'rake', 'grab'] },
  spitter: { ...LIGHT, m: ['spitter'], wall: ['spit'], slow: ['w_sway', 'w_drag'], fast: ['f_limp', 'f_bent'], run: ['r_low'], att: ['spit'], scale: 1 },
  exploder: { ...LIGHT, m: ['exploder'], wall: ['grab'], slow: ['w_sway', 'w_hunch'], fast: ['f_lurch', 'f_limp'], run: ['r_reach'], att: ['grab'] },
  armored: { ...LIGHT, m: ['armored'], slow: ['w_drag', 'w_sway'], fast: ['f_swing', 'f_lurch'], run: ['r_reach'], att: ['swipe', 'rake', 'double'] },
  crawler: { ...LOW, m: ['crawler'] },
  brute: { ...HEAVY, m: ['brute'], rise: 'b_up' }, breaker: { ...ANCHOR, m: ['breaker'], k: 1.45 }, mother: { ...HEAVY, m: ['mother'], k: 1.5, acts: { spew: ['m_spew', 0, .5], birth: ['m_birth'] } },
  keeper: { ...HEAVY, m: ['keeper'], k: 1.4, idle: ['k_idle'], slow: ['k_walk'], fast: ['k_walk'], att: ['b_slam', 'k_reap', 'k_reap'], wall: ['b_slam', 'k_reap'], acts: { storm: ['k_storm', .86, 1.66], sink: ['k_sink'], draw: ['k_draw'] } }, // acts: what a boss does while he casts: clip, and where it loops
};
const BODIES = ['walker_a', 'walker_b', 'runner', 'walker_c', 'walker_d', 'crawler', 'brute', 'spitter', 'exploder', 'armored', 'breaker', 'mother', 'keeper'];
export const ESSENTIAL = ['z_light', ...BODIES.slice(0, 3)], REST = ['walker_c', 'walker_d', 'z_low', 'crawler', 'z_heavy', 'z_anchor', 'brute', 'spitter', 'exploder', 'armored', 'breaker', 'mother', 'keeper'];
const SETS = {}, ONE = {}; for (const k in KIND) for (const m of KIND[k].m) { SETS[m] = KIND[k].set; ONE[m] = KIND[k].one; }
/** a body is usable once its clips are there too */
const ready = k => { const m = M[k], c = M[SETS[k]]; if (!m || !c) return null; if (!m.fit) { m.clips = fit(m, c); if (ONE[k]) for (const n in c.clips) m.clips[n + '~'] = m.clips[n]; m.fit = 1; } return m; };
const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/** a boss takes his time: out of the ground, then a roar */
export const RISE = 3.7;
/** and everybody else: the clip `rise` keeps the hands on the grass while the body is lifted by this curve */
export const UP = 1.6;
const EMIT = { spitter: 2.2, exploder: 2.4, mother: 2, keeper: 5 };
const NAME = Object.fromEntries(Object.keys(FILES).map(k => [k, FILES[k].split('/').pop().replace('.glb', '')]));
const ARMS = new Float32Array(NB); for (const [k, v] of Object.entries({ spine_02: .5, spine_03: .8, neck_01: .9, head: 1, clavicle_l: 1, upperarm_l: 1, lowerarm_l: 1, hand_l: 1, clavicle_r: 1, upperarm_r: 1, lowerarm_r: 1, hand_r: 1 })) ARMS[B[k]] = v;
const pk = (l, s) => l[Math.min(l.length - 1, s * l.length | 0)], h = (s, k) => { const x = Math.sin(s * 91.7 + k * 37.3) * 43758.5; return x - Math.floor(x); };
const A1 = new Pose(), A2 = new Pose();

class Anim { constructor() { this.p = new Pose(); this.s = new Pose(); this.feet = newFeet(); this.row = -1; this.reset(); } reset() { this.key = ''; this.sk = 0; this.sd = 1; this.ph = Math.random(); this.it = Math.random() * 9; this.v = 0; this.t = 0; this.c = null; this.age = 1e9; this.look = 0; this.ox = NaN; this.lx = this.lz = 0; this.scr = 0; this.n = 0; this.side = Math.random() < .5; this.last = ''; this.f0 = 0; this.hc = null; this.yw = NaN; this.yr = 0; this.g = this.g0 = 0; this.gw = 0; this.vf = 0; this.hold = 1; this.up = this.fwd = this.jam = this.jolt = 0; this.mode = ''; this.wt = this.bw = 0; this.pt = Math.random() * 9; this.feet.live = 0; } }

export class Undead {
  constructor(scene, cap) {
    this.group = new THREE.Group(); scene.add(this.group); this.bt = new BoneTex(NB, cap + 60 + Math.ceil(cap / 5)); this.im = {}; this.free = []; this.cap = cap; this.tick = 0; for (const k of BODIES) if (M[k]) this.add(k); this.off = onModel(k => { if (NAME[k] && KEYS.has(k)) this.add(k); });
  }
  add(k) {
    if (this.im[k]) return; const m = M[k], mt = m.mats[Object.keys(m.mats)[0]], boss = /breaker|mother|keeper/.test(k), cap = boss ? 3 : Math.min(this.cap, 420), L = this.im[k] = [];
    const mat = skinMat({ base: mt.map, normal: mt.normalMap, orm: mt.roughnessMap, emit: mt.emissiveMap, bones: this.bt.u, inst: 1, cut: 1, emitK: EMIT[k] || 3.4 });
    for (let l = 0; l < 3; l++) { const s = m.geo[NAME[k] + '_LOD' + l], g = new THREE.InstancedBufferGeometry(); for (const a in s.attributes) g.setAttribute(a, s.attributes[a]); g.setIndex(s.index); const at = ['iA', 'iB', 'iC', 'iD'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.visible = false; this.group.add(me); L.push({ me, g, at, n: 0, cap }); }
  }
  dispose(scene) { this.off(); scene.remove(this.group); this.bt.dispose(); }
  attach(a) { const A = a.A = this.free.pop() || new Anim(); A.reset(); if (A.row < 0) A.row = this.bt.take(); a.mk = null; }
  release(a) { if (a.A) { this.free.push(a.A); if (this.free.length > 40) { const o = this.free.shift(); this.bt.give(o.row); o.row = -1; } a.A = null; } }
  model(a) { const l = KIND[a.type].m, k = l[Math.min(l.length - 1, h(a.sd0, 3) * l.length | 0)]; const m = ready(k); if (m) return m; for (const q of [...l, 'walker_a', 'walker_b']) { const n = ready(q); if (n) return n; } return null; }
  /** which way is this body falling, and how hard was it hit */
  fall(a, A, C, D) {
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), f = a.kx * s + a.kz * c, r = a.kx * c - a.kz * s, k = Math.hypot(f, r), dk = a.dkz || 0; let l = D.any, side = Math.random() < .5;
    if (A.v / a.rs > 2.4 && f > -5) l = D.run; else if (k > 4.5 && Math.abs(r) > Math.abs(f) * 1.2) { l = D.hurl || D.side; side = r < 0; } else if (f < -4.5) l = D.flung; else if (f > 4.5) l = D.pitch || D.front; else if (k > .6 && Math.abs(r) > Math.abs(f) * 1.3) { l = D.side; side = r < 0; } else if (f < -.3 || dk < -.2) l = D.back; else if (f > .3 || dk > .2) l = D.front;
    if (a.burn > 0 && a.elite !== 1 && C.d_burn && k < 4.5) l = ['d_burn', 'd_burn2', 'd_burn'];
    let n = pk(l, Math.random()); if (l.length > 1 && n === this.fell) n = l[(l.indexOf(n) + 1) % l.length]; this.fell = n; // two bodies in a row never fall alike
    return C[n + (side ? '~' : '')] || C[l[0]];
  }
  pose(a, m, dt, tgt, near) {
    const A = a.A, C = m.clips, K = C[KIND[a.type].idle[0]] ? KIND[a.type] : KIND.walker, s = a.sd0, mir = h(s, 4) < .5 ? '~' : '', ck = (l, n = 1) => C[pk(l, h(s, n)) + mir] || C[l[0]]; let key = 'go', c = null, t = 0, fade = .2;
    // which act is this body in
    const mode = !a.dead && a.state !== 'spawn' && !(a.stun > .3) && !a.cast && !K.low && C.press && (!(a.at > 0) || a.core || a.st && !a.st.dead) ? this.crowd(a, A, dt) : A.mode = '', back = mode && mode !== 'press';
    if (a.dead) { if (A.key !== 'die') { A.c = this.fall(a, A, C, K.die); A.t = 0; A.f0 = .94 + Math.random() * .2; } key = 'die'; A.t += dt; c = A.c; t = Math.min(A.t * A.f0, c.len); fade = .13; }
    else if (a.t > 0 && a.state === 'spawn') { key = 'rise'; c = C[K.rise + mir]; t = K.low ? A.it : (1 - a.t / UP) * c.len; if (a.D.boss) { t = RISE - a.t; if (t < K.rises) t *= c.len / K.rises; else { key = 'roar'; c = C[K.roar]; t = Math.min((t - K.rises) * c.len / (RISE - K.rises), c.len); } } }
    else if (a.cast?.k && K.acts?.[a.cast.k] && C[K.acts[a.cast.k][0]]) { const [n, l0, l1] = K.acts[a.cast.k], q = a.cast.t; key = n; c = C[n + mir]; t = l1 && q > l1 ? l0 + (q - l0) % (l1 - l0) : Math.min(q, c.len); }
    else if (K.ready && a.cast && a.cast.go !== undefined && a.cast.t < 1) { key = 'ready'; c = C[K.ready]; t = a.cast.t * c.len; }
    else if (a.at > 0 && !back) {
      if (A.key !== 'att' || a.at < A.la) { const wall = a.st && !a.st.dead || a.core, l = wall ? K.wall : K.att; A.side = !A.side; let n = a.cast ? (a.cast.slam ? K.slam : K.cast) : l[Math.random() * l.length | 0]; if (n === A.last && !a.cast) n = l[Math.random() * l.length | 0]; A.last = n; c = C[n + (A.side ? '~' : '')] || C[K.att[0]]; if (A.key === 'att') this.snap(A, .12); A.c = c; }
      A.la = a.at; key = 'att'; c = A.c; fade = .12; if (c.beat) { t = (a.at * .5 - .025) * c.len; } else t = a.at * c.len;
    }
    else if (a.stun > .3 || (A.key === 'down' && a.stun > 0)) {
      if (A.key !== 'down' || a.stun > A.st + .25) { const q = Math.sin(a.yaw), w = Math.cos(a.yaw), f = a.kx * q + a.kz * w, r = a.kx * w - a.kz * q, G = K.stag; let n = a.stun > 1.7 ? 4 : a.stun > .9 ? 3 : Math.abs(r) > Math.abs(f) * 1.2 ? 2 : f > .4 ? 1 : 0; A.dn = n; if (A.key === 'down') this.snap(A, .1); A.c = C[G[n] + (n === 2 ? (r < 0 ? '' : '~') : Math.random() < .5 ? '~' : '')]; A.f0 = Math.max(.9, A.c.len * (n > 2 ? 1 : .86) / (a.stun + .05)); A.t = 0; }
      A.st = a.stun; key = 'down'; c = A.c; A.t += dt; t = Math.min(A.t * A.f0, c.len); fade = .07;
    }
    // nothing to strike this instant: what the crowd does with its hands
    if (mode && key === 'go') { key = mode; c = C[mode + mir]; A.pt += dt * (.8 + h(s, 14) * .45); t = A.pt % c.len; }
    A.up = damp(A.up, key === 'heap' ? .5 + h(s, 15) * .25 : 0, key === 'heap' ? 2.6 : 8, dt);
    if (key !== A.key) { this.snap(A, mode === key ? .34 : A.key === 'down' || /^[km]_/.test(A.key) ? .3 : fade); A.key = key; }
    const o = A1;
    if (c) sample(c, t, o); else this.gait(o, A, K, C, ck, a, dt);
    // light hits flinch over the top of whatever the legs do; new targets are screamed at
    if (!a.dead) {
      if (a.flash > .75 && A.age > .3 && key !== 'att') { A.age = 0; const f = Math.abs(a.lx || 0), r = Math.abs(a.lz || 0), n = f + r < .05 ? (Math.random() * 3 | 0) : r > f * 1.2 ? 1 : a.lx > 0 ? 2 : Math.random() < .3 ? 2 : 0; A.hc = C[K.hit[n] + (n === 1 ? (a.lz > 0 ? '' : '~') : Math.random() < .5 ? '~' : '')]; }
      A.age += dt; const hc = A.hc; if (hc && A.age < hc.len && !a.D.boss && key !== 'down') blend(o, sample(hc, A.age, A2), Math.sin(clamp(A.age / .07) * Math.PI / 2) * smooth(hc.len, hc.len * .4, A.age) * (a.D.heavy ? .5 : .85), ARMS);
      if (A.scr > 0 && C.scream && key === 'go') { A.scr -= dt; const q = C.scream.len - A.scr; blend(o, sample(C['scream' + mir], q, A2), smooth(0, .15, q) * smooth(0, .25, A.scr), ARMS); }
      // on fire: beats at itself and reels; where it goes and what it strikes stay the same
      A.bw = damp(A.bw, a.burn > 0 && a.elite !== 1 && key !== 'down' ? key === 'att' ? .4 : 1 : 0, 6, dt);
      if (A.bw > .02) { const T = A.it * 1.1 + s * 31, w = A.bw * (a.D.boss ? .25 : a.D.heavy ? .6 : 1); if (C.burn_a) { const f = C[(h(s, 21) < .55 ? 'burn_a' : 'burn_b') + mir]; blend(o, sample(f, A.it * (.9 + h(s, 22) * .3) % f.len, A2), A.bw * .92, ARMS); } else if (!K.low) { turn(o, B.spine_03, Math.sin(T * 4.1) * .2 * w, Math.sin(T * 2.9) * .28 * w, 0); turn(o, B.head, Math.sin(T * 5.3) * .3 * w, Math.sin(T * 3.7) * .35 * w, 0); } if (!K.low) { turn(o, B.spine_01, (.08 + Math.sin(T * 1.9) * .12) * w, Math.sin(T * 1.3) * .22 * w, Math.sin(T * 1.6) * .16 * w); } }
      if (tgt && !a.stun) { const w = clamp(angDiff(a.yaw, Math.atan2(tgt.x - a.x, tgt.z - a.z)), -1, 1); A.look = damp(A.look, (a.chase ? w : 0) * .45, 5, dt); } else A.look = damp(A.look, 0, 6, dt); if (Math.abs(A.look) > .01) { turn(o, B.spine_03, 0, A.look * .3, 0); turn(o, B.neck_01, 0, A.look * .5, 0); turn(o, B.head, 0, A.look * .8, 0); }
      // each body carries itself a little differently, never repeats a cycle exactly, and rolls into its turns
      const b1 = (h(s, 5) - .5) * .2, b2 = (h(s, 6) - .5) * .28, T = A.it * 1.3 + s * 50, n1 = Math.sin(T) * Math.sin(T * .37 + 1), n2 = Math.sin(T * .83 + 2) * Math.sin(T * .29); if (dt > 0) { if (A.yw === A.yw) A.yr = damp(A.yr, clamp(angDiff(A.yw, a.yaw) / dt, -5, 5), 6, dt); A.yw = a.yaw; }
      const ln = -A.yr * .035 * Math.min(1, A.v * .5); if (!K.low) { turn(o, B.spine_02, (a.lx || 0) * .5 + (h(s, 7) - .4) * .12 + n1 * .05, b1 + n2 * .06, (a.lz || 0) * .5 + b2 * .35 + ln); turn(o, B.head, n2 * .09, n1 * .12, b2 - ln * .5); }
    }
    if (A.jolt > .01 && !a.dead) { A.jolt *= Math.exp(-5 * dt); const q = A.jolt * (1 - A.jolt) * 4; if (!K.low && !a.D.heavy) { turn(o, B.spine_02, q * .16, 0, 0); turn(o, B.head, -q * .2, 0, 0); } }
    if (A.sk > 0) { A.sk -= dt; const w = smooth(0, A.sd, A.sk); if (w > 0) blend(o, A.s, w); } A.p.copy(o);
    // near the camera the ground holds the feet, unless the body is on the floor or leaving it
    if (near && !K.low && key !== 'rise') { A.hold = damp(A.hold, key === 'die' || A.up > .03 || key === 'down' && A.dn > 3 ? 0 : 1, key === 'die' ? 7 : 12, dt); if (A.hold > .02) plant(A.feet, o, m, a, dt, A.hold, this.gnd); else A.feet.live = 0; } else A.feet.live = 0;
    writeRow(m, o, this.bt.data, A.row * this.bt.w * 4);
  }
  /** at a wall: claws at it between blows; with bodies in between or held up behind them: shoves, or, after a while, climbs their backs. '' = none of it */
  crowd(a, A, dt) {
    A.wt -= dt; const t = a.st && !a.st.dead ? a.st : null, far = o => t ? this.edge(t, o.x, o.z) : hyp(o.x, o.z) - 2, wall = (t || a.core) && far(a) < a.r + .6, v = hyp(a.vx, a.vz), free = wall && A.v < .7 ? 'press' : '';
    if (!wall && !((a.raid || a.chase) && v > .5 && A.v < .4 * v)) { A.jam = Math.max(A.jam - dt * 3, 0); if (A.jam <= 0 || !A.mode) return A.mode = ''; }
    if (A.wt > 0) return A.mode === 'press' ? free : A.mode || free; A.wt = .3 + h(a.sd0, 17) * .2; const e = far(a), q = Math.sin(a.yaw), w = Math.cos(a.yaw); let b = null, B = 1.1;
    for (const o of this.list) { if (o === a || o.dead || !o.A || o.D.boss) continue; const x = o.x - a.x, z = o.z - a.z; if (x > 1.1 || x < -1.1 || z > 1.1 || z < -1.1) continue; const d = hyp(x, z); if (d < B && x * q + z * w > d * .7 && far(o) < e - .16) { B = d; b = o; } }
    A.jam = b ? Math.min(A.jam + A.wt, 6) : 0; if (!b || A.jam < .5) return A.mode = free; b.A.jolt = 1;
    return A.mode = A.mode === 'heap' || A.jam > 1.2 && h(a.sd0, 16) < .4 && !b.D.heavy && b.type !== 'crawler' && !(b.A.up > .05) ? 'heap' : 'shove';
  }
  snap(A, d) { A.s.copy(A.p); A.sk = A.sd = A.key ? d : 0; }
  /** one gait at a time, played at the speed of the ground; gaits share their footfall phase, so a change of gait keeps the step */
  gait(o, A, K, C, ck, a, dt) {
    const v = A.v / a.rs, G = [ck(K.slow), ck(K.fast, 11), ck(K.run, 12)]; A.it += dt * (.8 + h(a.sd0, 2) * .4); let g = A.g; const up = i => Math.sqrt(G[i].speed * G[i + 1].speed);
    while (g < 2 && G[g + 1].speed > G[g].speed && v > up(g) * 1.12) g++; while (g > 0 && (v < up(g - 1) * .88 || G[g].speed <= G[g - 1].speed)) g--; if (g !== A.g) { A.g0 = A.g; A.g = g; A.gw = 1; }
    const x = G[g], y = G[A.g0]; A.ph = (A.ph + (A.vf < -.35 * A.v ? -1 : 1) * dt * Math.min(v / x.speed, 2) / x.len + 1) % 1; sample(x, A.ph * x.len, o); if (A.gw > 0) { A.gw -= dt / .28; if (A.gw > 0 && y !== x) blend(o, sample(y, A.ph * y.len, A2), smooth(0, 1, A.gw)); }
    const w = smooth(.3, .06, v); if (w > 0) blend(o, sample(ck(K.idle, 13), A.it, A2), w);
  }
  /** did this body just close its hands on somebody? */
  grabs(a) { return a.A?.key === 'att' && /^grab/.test(a.A.c?.name || ''); }
  /** thrown off: reels a moment later, when the hero's arm comes round */
  shoved(a) { const c = this.model(a)?.clips.h_front; if (c) { a.A.hc = c; a.A.age = -.24; } }
  render(list, dt, R, viewR, tgt) {
    const f = R.focus, vr = viewR + 6, cam = R.cam.position, many = list.length > 150, d0 = many ? 13 : 17, d1 = many ? 27 : 36; this.tick++; this.list = list; for (const k in this.im) for (const l of this.im[k]) l.n = 0; let i = 0;
    for (const a of list) {
      i++; if (!a.A) this.attach(a); const dx = a.x - f.x, dz = a.z - f.z, A = a.A; if (dx * dx + dz * dz > vr * vr) { A.ox = NaN; continue; } const m = this.model(a); if (!m) continue; const K = KIND[a.type], L = this.im[m.key]; if (!L) continue;
      a.rs = a.s / a.D.s * (K.k || 1); if (A.ox === A.ox && dt > 0) { A.v = damp(A.v, Math.min(hyp(a.x - A.ox, a.z - A.oz) / dt, 16), 12, dt); A.vf = damp(A.vf, clamp(((a.x - A.ox) * Math.sin(a.yaw) + (a.z - A.oz) * Math.cos(a.yaw)) / dt, -16, 16), 12, dt); } if (dt > 0) { const e = Math.exp(-9 * dt); A.lx = clamp(A.lx * e - (a.x - (A.ox === A.ox ? A.ox : a.x)) * .32, -.12, .12); A.lz = clamp(A.lz * e - (a.z - (A.ox === A.ox ? A.oz : a.z)) * .32, -.12, .12); } A.ox = a.x; A.oz = a.z;
      const d = hyp(a.x - cam.x, a.z - cam.z), q = Math.hypot(d, cam.y - a.y), lod = a.D.boss ? 0 : q < d0 ? 0 : q < d1 ? 1 : 2, every = lod === 2 ? (many ? 4 : 2) : lod === 1 && many ? 2 : 1; A.acc = (A.acc || 0) + dt; const still = a.dead > 1.3 && a.lie > 0 && A.key === 'die' && A.t * A.f0 > A.c.len + .4; if (still) A.acc = 0; else if (A.n++ === 0 || a.at > 0 && a.at < .6 && lod < 2 || (this.tick + i) % every === 0) { this.pose(a, m, A.acc, tgt, lod === 0 || lod === 1 && !many); A.acc = 0; }
      A.fwd = damp(A.fwd, a.dead || KIND[a.type].low || a.D.boss ? 0 : A.key === 'heap' ? .3 : a.st && !a.st.dead && A.v < .7 && (A.key === 'press' || A.key === 'att') ? clamp(this.edge(a.st, a.x, a.z) - .6 * a.rs, -.2, .2) : 0, 5, dt);
      const l = L[lod]; if (l.n >= l.cap) continue; const j = l.n++ * 4, [P, Q, S, T] = l.at.map(x => x.array), rise = a.t > 0 && a.state === 'spawn' ? (a.D.boss ? -KIND[a.type].sink * (1 - ease((RISE - a.t - .45) / 1.45)) : KIND[a.type].low ? -a.t * 1.1 : -(KIND[a.type].sink || 1.7) * (1 - ease((UP - a.t - .22) / .98))) * a.rs : 0; P[j] = a.x + Math.sin(a.yaw) * A.fwd; P[j + 1] = a.y + rise + A.up; P[j + 2] = a.z + Math.cos(a.yaw) * A.fwd; P[j + 3] = a.yaw; Q[j] = A.row; Q[j + 1] = a.rs; Q[j + 2] = a.sd0; Q[j + 3] = a.flash;
      S[j] = a.sink ? 0 : Math.max(a.dead - 1.4, 0); S[j + 1] = (a.burn > 0 ? 1 : 0) + (a.poison > 0 ? 2 : 0) + (a.shockT > 0 ? 4 : 0) + (a.sl < .7 && a.stun > .3 ? 8 : 0); S[j + 2] = a.elite || (a.D.boss && a.phase > 1 ? 1 : 0); S[j + 3] = 0; const lay = a.dead ? Math.min(1, a.dead * 1.2) : 0; T[j] = A.lx; T[j + 1] = lay && (a.gx || 0) * lay; T[j + 2] = A.lz; T[j + 3] = lay && (a.gz || 0) * lay; if (a.shockT > 0) a.shockT -= .016;
    }
    for (const k in this.im) for (const l of this.im[k]) { l.me.visible = l.n > 0; l.g.instanceCount = l.n; if (l.n) for (const q of l.at) { q.clearUpdateRanges(); q.addUpdateRange(0, l.n * 4); q.needsUpdate = true; } } this.bt.touch();
  }
}
const KEYS = new Set(BODIES);
