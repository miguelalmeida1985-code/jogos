// How the survivor moves. Turns the state of the game (S) into a pose every frame:
//   gait      a directional blend of recorded walks, jogs, runs, side-steps and back-steps, matched to the real speed
//   feet      a planted foot stays where it was put in the world; standing still, feet are re-placed one step at a time
//   balance   the trunk leans into acceleration and turns, the hips follow the chest, the head leads
//   layers    weapon stance, one-shot actions with their recovery, hit reactions, breathing, weight of the weapon
import * as THREE from 'three';
import { Pose, sample, blend, turn, NB, B } from '../rigs.js';
import { clamp, smooth, damp, angDiff, hyp, lerp } from '../util.js';

const { PI } = Math, RAD = PI / 180;
const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), YA = V(0, 1, 0), XA = V(1, 0, 0), ZA = V(0, 0, 1);
const sides = (o, s = ['_l', '_r']) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => s.map(d => [k + d, v])));
const mask = o => { const m = new Float32Array(NB); for (const k in o) m[B[k]] = o[k]; return m; };
const ARM = { clavicle: 1, upperarm: 1, lowerarm: 1, hand: 1 };
const UPPER = mask({ spine_01: 1, spine_02: 1, spine_03: 1, neck_01: 1, head: 1, ...sides(ARM) }), LOWER = mask({ pelvis: 1, ...sides({ thigh: 1, calf: 1, foot: 1, ball: 1 }) });
const SIDE = Object.fromEntries(['l', 'r'].map(d => [d, mask(Object.fromEntries(['clavicle', 'upperarm', 'lowerarm', 'hand'].map(b => [b + '_' + d, 1])))]));
const P2 = new Pose(), P3 = new Pose(), P4 = new Pose();
const q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V();
const wrap = x => x - Math.floor(x), ease = x => x * x * (3 - 2 * x);

/** orientation of the chest in body space */
const chest = (p, o) => { o.fromArray(p.q, 0).normalize(); for (let b = 1; b < 4; b++) o.multiply(q4.fromArray(p.q, b * 4).normalize()); return o; };
const c0 = Q(), c1 = Q(), cg = Q(), cl = Q(), cr = Q();
/** make the spine carry the chest to an orientation in body space, sharing the work between its three joints */
function aimChest(o, want) {
  cg.fromArray(o.q, 0).normalize();
  for (let i = 1; i < 4; i++) {
    cr.identity(); for (let b = i + 1; b < 4; b++) cr.multiply(q4.fromArray(o.q, b * 4).normalize());
    cl.fromArray(o.q, i * 4).normalize(); q3.copy(cg).invert().multiply(want).multiply(cr.invert()); cl.slerp(q3, 1 / (4 - i)); cl.toArray(o.q, i * 4); cg.multiply(cl);
  }
}
/** blend of two moving poses that decides once which way round each joint goes, and keeps to it */
function steady(o, p, w, way) {
  for (let i = 0; i < NB * 4; i += 4) {
    const a = o.q, b = p.q, d0 = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3], g = way[i >> 2] ||= d0 < 0 ? -1 : 1, d = clamp(d0 * g, -.9995, 1), th = Math.acos(d), n = Math.sin(th); let u = 1 - w, v = w; if (n > .02) { u = Math.sin(th * u) / n; v = Math.sin(th * v) / n; }
    let l = 0; for (let c = 0; c < 4; c++) { const x = a[i + c] * u + b[i + c] * v * g; a[i + c] = x; l += x * x; } l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) a[i + c] /= l;
  }
  for (let c = 0; c < 3; c++) o.r[c] = lerp(o.r[c], p.r[c], w);
}
/** lay the upper body of p over o. arms: how much of the arms, trunk: how much of the chest direction, legs: how much of the legs */
function over(o, p, arms, trunk, legs) {
  chest(o, c0); chest(p, c1); if (legs > 0) blend(o, p, legs, LOWER); blend(o, p, arms, UPPER); aimChest(o, c0.slerp(c1, trunk));
}
/** a damped spring towards x */
class Spring { constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; } to(x, dt) { for (let n = Math.ceil(dt / .012), h = dt / n; n-- > 0;) { this.v += ((x - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }

/** clip time for a swing that has run for t of d seconds and lands at the fraction hit: slow into the wind-up, fast into the blow, then at its own pace */
export function swingTime(c, t, d, hit) {
  const h = d * hit, H = c.hit * c.len; if (t < h) { const u = t / h; return H * (u < .5 ? u * 1.16 : .58 + (u - .5) * .84); } return H + (t - h) * clamp((c.len - H) / Math.max(d - h, .05) * .55, 1, 2.2);
}

class Foot {
  constructor(d, i) { this.d = d; this.i = i; this.on = false; this.p = V(); this.yaw = 0; this.step = 0; this.T = .25; this.from = V(); this.fy = 0; this.out = V(); this.oy = 0; this.off = V(); this.offy = 0; this.lift = 0; this.live = false; this.air = 0; }
}

export class HeroAnim {
  constructor(clips, sk) {
    this.C = clips; this.sk = sk; this.pose = new Pose(); this.snap = new Pose(); this.st = new Pose(); this.stOn = 0; this.feet = [new Foot('l', 0), new Foot('r', 1)];
    this.v = 0; this.gv = 0; this.ph = .25; this.dir = 0; this.it = Math.random() * 20; this.mvg = 0; this.w = {}; this.hip = null; this.time = Math.random() * 50; this.key = ''; this.sk0 = 0; this.skD = 1; this.tail = null; this.sw = 0; this.legs = 0; this.act = 0;
    this.leanF = new Spring(90, 13); this.leanS = new Spring(90, 13); this.drop = new Spring(170, 17); this.bob = new Spring(210, 16); this.sway = new Spring(120, 11); this.jolt = new Spring(260, 19); this.joltS = new Spring(260, 19); this.ax = this.az = 0; this.pvx = this.pvz = 0; this.effort = 0; this.head = 0; this.wy = null; this.oy = 0; this.fid = 6 + Math.random() * 8; this.free = 0;
    this.len = ['l', 'r'].map(d => { const H = b => V().fromArray(sk.head, sk.ix[b + '_' + d] * 3); return [H('thigh').distanceTo(H('calf')), H('calf').distanceTo(H('foot'))]; });
  }
  has(n) { const c = this.C[n]; return c && c.name === n; }

  // ---------------------------------------------------------------- pose before the feet are solved
  update(dt, S) {
    const C = this.C, o = this.pose; this.time += dt; this.dt = dt;
    if (this.wy === null || hyp(S.x - this.px, S.z - this.pz) > 2.5) { this.wy = S.yaw; this.feet.forEach(f => f.live = false); this.pvx = S.vx; this.pvz = S.vz; } this.px = S.x; this.pz = S.z;
    const v = hyp(S.vx, S.vz), idle = this.calm(S, v, dt), A = S.act || idle, whole = A?.full ? 1 : 0;
    this.v = damp(this.v, v, 16, dt); this.gv = damp(this.gv, v, v > this.gv ? 7 : 11, dt); const was = this.mvg; this.mvg = damp(this.mvg, smooth(.35, 1.15, this.v), 18, dt); if (this.mvg < .004) this.mvg = 0;
    // acceleration drives the balance of the whole body
    if (dt > 0) { const k = 1 - Math.exp(-14 * dt); this.ax += ((S.vx - this.pvx) / dt - this.ax) * k; this.az += ((S.vz - this.pvz) / dt - this.az) * k; this.pvx = S.vx; this.pvz = S.vz; }
    const sy = Math.sin(S.yaw), cy = Math.cos(S.yaw), af = this.ax * sy + this.az * cy, as = this.ax * cy - this.az * sy; // forward, to the left
    this.effort = damp(this.effort, S.sprint && v > 5 ? 1 : A && !A.calm ? .7 : v > 3 ? .35 : 0, v > 3 || A && !A.calm ? .35 : .12, dt);

    this.gait(o, S, dt, was);
    this.balance(o, S, dt, v, af, as, whole);
    this.stance(o, S, dt, A);
    this.action(o, S, dt, A);
    this.reactions(o, S, dt, af, as, whole);
    if (!whole) this.wound(o, S, dt, v, A); this.water(o, S, dt, A);
    if (S.crouch) o.r[1] -= S.crouch;
    if (this.sk0 > 0) { this.sk0 -= dt; const w = ease(clamp(this.sk0 / this.skD)); if (w > 0) blend(o, this.snap, w); }
    this.last = this.last || new Pose(); this.last.copy(o); return o;
  }

  /** after a few quiet seconds: wipes the brow, looks into the distance, rubs the beard, stretches. Anything that happens ends it */
  calm(S, v, dt) {
    if (S.act || S.near || S.gunW || S.spin || v > .12 || this.mvg > 0 || (S.flinch || 0) > .05) { this.fid = 5 + Math.random() * 7; this.fd = null; return null; }
    const d = this.fd; if (d) { d.t += dt; if (d.t < this.C[d.clip].len) return d; this.fd = null; this.fid = 7 + Math.random() * 11; return null; }
    if ((this.fid -= dt) > 0) return null;
    const all = (S.two || S.stance || S.gripL > .5 ? ['fid_look'] : ['fid_brow', 'fid_far', 'fid_beard', 'fid_look', ...S.gun || S.gripR < .5 ? ['fid_stretch'] : []]).filter(n => this.has(n)), ch = all.length > 1 ? all.filter(n => n !== this.fl0) : all; if (!ch.length) { this.fid = 20; return null; }
    const clip = this.fl0 = ch[Math.random() * ch.length | 0]; return this.fd = { id: 'calm' + (this.fn = (this.fn || 0) + 1), clip, t: 0, legs: 1, fade: .25, calm: 1, arms: clip === 'fid_look' ? 0 : 1 };
  }

  /** directional gait: every clip is turned at the hips so that its feet travel exactly along the real direction of motion */
  gait(o, S, dt, was) {
    const C = this.C, v = this.v, g = this.gv, rest = S.near || S.stance ? 'guard' : 'relax'; this.it += dt;
    this.gw = damp(this.gw ?? 0, rest === 'guard' ? 1 : 0, 5, dt); sample(C.relax, this.it, o); if (this.gw > .01) blend(o, sample(C.guard, this.it, P2), this.gw);
    if (v > .25) { const d = angDiff(S.yaw, Math.atan2(S.vx, S.vz)); this.dir = this.mvg < .15 ? d : angDiff(0, this.dir + angDiff(this.dir, d) * (1 - Math.exp(-15 * dt))); }
    if (this.mvg <= 0) { this.turnHips = 0; this.con = null; return; }
    // how much of forward, sideways and backward, with a little memory so that a zig-zag does not flicker
    const a = Math.abs(this.dir) / RAD, L = this.dir > 0 ? 'strafe_l' : 'strafe_r', quick = smooth(2.3, 3.3, g), f0 = 1 - smooth(48, 74, a), b0 = smooth(108, 134, a), s0 = 1 - f0 - b0, back = (this.bk = damp(this.bk ?? 0, a > (this.bk > .5 ? 92 : 104) ? 1 : 0, 14, dt)), sd = s0 * (1 - quick), fw = lerp(f0, 1 - back, quick), bk = lerp(b0, back, quick), W = {}; // side-steps when slow; at speed the hips turn and the legs run
    const F = [['walk', C.walk.speed], ['walkf', C.walkf.speed], ['jog', C.jog.speed], ['run', C.run.speed], ['sprint', C.sprint.speed]];
    const top = S.sprint ? 4 : 3, add = (n, w) => { if (w > .004) W[n] = (W[n] || 0) + w; };
    if (fw > 0) { let i = 0; while (i < top - 1 && g > F[i + 1][1]) i++; const k = S.sprint && i === 3 ? smooth(4.6, 6.2, g) : clamp((g - F[i][1]) / (F[i + 1][1] - F[i][1])); add(F[i][0], fw * (1 - k)); add(F[i + 1][0], fw * k); }
    if (sd > 0) add(L, sd); if (bk > 0) { const k = smooth(1.5, 2.6, g); add('back', bk * (1 - k)); add('backrun', bk * k); }
    let sum = 0, hips = 0, ws = 0; for (const n in W) { hips += angDiff(C[n].dir || 0, this.dir) * W[n]; ws += W[n]; } for (const n of new Set([...Object.keys(this.w), ...Object.keys(W)])) { const w = damp(this.w[n] || 0, W[n] || 0, was < .1 ? 60 : 11, dt); if (w < .01 && !W[n]) delete this.w[n]; else sum += this.w[n] = w; }
    let sp = 0, inv = 0, first = 1, acc = 0; const con = [0, 0, 0, 0]; let base = null;
    for (const n in this.w) {
      const c = C[n], w = this.w[n] / sum; sp += c.speed * w; inv += w / c.len; base ||= c.con; (c.con || base || [0, .5, .5, .5]).forEach((x, i) => { con[i] += i % 2 ? x * w : angDiff(0, (x - (base ? base[i] : 0)) * 2 * PI) / (2 * PI) * w; });
    }
    con[0] = wrap(con[0] + (base ? base[0] : 0)); con[2] = wrap(con[2] + (base ? base[2] : .5)); this.con = con;
    // speed beyond the recording is shared between longer steps and quicker ones
    const r = clamp(v / Math.max(sp, .4), .55, 1.9), str = this.stride = clamp(r ** .45, .8, 1.16), cad = clamp(r / str, .62, 1.5);
    if (was <= .02 && this.mvg > .02) this.ph = this.kick(con); // the first step is taken by the foot that is behind
    this.ph = wrap(this.ph + dt * cad * inv);
    for (const n in this.w) { const c = C[n], w = this.w[n] / sum; acc += w; const p = first ? P3 : P2; sample(c, this.ph * c.len, p); if (!first) blend(P3, P2, w / acc); first = 0; }
    hips = clamp(hips / (ws || 1), -1.35, 1.35); this.turnHips = hips = was < .1 ? hips : damp(this.turnHips, hips, 13, dt);
    // hips point along the travel, the chest comes back towards where the hero is looking
    const m = q1.setFromAxisAngle(YA, hips); m.multiply(q2.fromArray(P3.q, 0)).toArray(P3.q, 0); const x = P3.r[0], z = P3.r[2]; P3.r[0] = x * Math.cos(hips) + z * Math.sin(hips); P3.r[2] = z * Math.cos(hips) - x * Math.sin(hips);
    chest(P3, c0); c0.premultiply(q1.setFromAxisAngle(YA, -hips * .86)); aimChest(P3, c0); blend(o, P3, ease(this.mvg));
  }
  /** phase of the first step: weight on the front foot, the rear one already on its way */
  kick(con) { const s = Math.sin(this.dir + this.wy), c = Math.cos(this.dir + this.wy), [l, r] = this.feet, back = (l.out.x - r.out.x) * s + (l.out.z - r.out.z) * c < 0; return wrap(back ? con[2] + con[3] * .4 : con[0] + con[1] * .4); }

  /** lean, turning, breathing */
  balance(o, S, dt, v, af, as, whole) {
    // hips trail the chest when the hero turns on the spot
    const dy = angDiff(this.wy, S.yaw), rate = this.mvg > .3 ? 16 : this.act ? 15 : 8.5; this.wy = S.yaw - clamp(dy * Math.exp(-rate * dt), -1, 1); this.lag = angDiff(S.yaw, this.wy); const om = dt > 0 ? clamp(angDiff(this.yw ?? S.yaw, S.yaw) / dt, -9, 9) : 0; this.yw = S.yaw; this.om = damp(this.om || 0, om, 12, dt);
    if (whole) { this.leanF.to(0, dt); this.leanS.to(0, dt); return; }
    const run = smooth(1.5, 6, v), lf = this.leanF.to(clamp(af * .0125, -.26, .27), dt), ls = this.leanS.to(clamp(as * .0125 + this.om * v * .009, -.24, .24), dt);
    if (this.lag) { this.yawPelvis(o, this.lag); }
    this.leanBody(o, lf, ls);
    // breathing: slow and shallow at rest. After a long sprint he stands stooped and pants until the breath comes back
    const e = this.effort, f = 1.5 + e * 3.1, tired = this.pant = damp(this.pant || 0, smooth(.5, .9, e) * (1 - this.mvg) * (S.gunW > .5 || S.act && !S.act.calm ? .25 : S.near ? .5 : 1), 3.2, dt); this.br = (this.br || 0) + dt * f;
    const b = Math.sin(this.br) + .22 * Math.sin(this.br * 2 + .5), k = (.011 + e * .024) * (1 - run * .6) + tired * .026; turn(o, B.spine_02, -b * k + tired * .10, 0, 0); turn(o, B.spine_03, -b * k * .8 + tired * .09, 0, 0); turn(o, B.neck_01, b * k * 1.1 - tired * .02, 0, 0); turn(o, B.clavicle_l, 0, 0, b * k * 1.3); turn(o, B.clavicle_r, 0, 0, -b * k * 1.3);
    if (tired > .01) { turn(o, B.spine_01, tired * .09, 0, 0); turn(o, B.head, -tired * .07 + b * tired * .035, 0, 0); turn(o, B.upperarm_l, -tired * .13, 0, tired * .05 + b * tired * .03); if (!S.gunW) turn(o, B.upperarm_r, -tired * .13, 0, -tired * .05 - b * tired * .03); o.r[2] -= tired * .03; o.r[1] -= tired * (.016 - .007 * b); }
  }
  yawPelvis(o, a) { chest(o, c0); q1.setFromAxisAngle(YA, a).multiply(q2.fromArray(o.q, 0)).toArray(o.q, 0); c0.premultiply(q1.setFromAxisAngle(YA, a * .35)); aimChest(o, c0); }
  /** tip the trunk over the feet: forward and to the left */
  leanBody(o, f, s) { if (Math.abs(f) + Math.abs(s) < .002) return; q1.setFromAxisAngle(XA, f).multiply(q2.setFromAxisAngle(ZA, -s)).multiply(q3.fromArray(o.q, 0)).toArray(o.q, 0); o.r[2] += Math.sin(f) * .5; o.r[0] += Math.sin(s) * .5; o.r[1] -= (f * f + s * s) * .4; turn(o, B.head, -f * .55, 0, s * .5); }

  /** the weapon in hand decides arms and chest; running still swings the shoulders and bounces the weapon */
  stance(o, S, dt, A) {
    const C = this.C, m = this.mvg; this.up = S.gunW > .5 ? Math.min((this.up || 0) + dt, 1) : 0; if (this.up > .2) this.up = 1; const snap = this.up > 0 && this.up < 1; if (S.stance) { sample(C[S.stance], this.it, P2); blend(this.st, P2, this.sw < .02 ? 1 : 1 - Math.exp(-(snap ? 60 : 11) * dt)); } // the first shot cannot wait: the gun comes up in three or four frames
    this.sw = damp(this.sw, S.stance ? S.stanceW : 0, snap ? 48 : 9, dt); this.tw = damp(this.tw || 0, S.gunW > .5 ? clamp(angDiff(S.yaw, S.aim), -1.35, 1.35) : 0, snap ? 40 : 16, dt); if (this.sw < .01) return;
    const w = this.sw, run = m * smooth(1, 4.5, this.v), aim = S.gunW > .5 ? 1 : 0; over(o, this.st, w * (1 - run * (aim ? 0 : .14)), w * lerp(1, aim ? .92 : .5, run), w * (1 - m));
    // a shot to the side is taken from the waist: the chest carries the gun round, the shoulders do the rest
    if (Math.abs(this.tw) > .01) { chest(o, c0); c0.premultiply(q1.setFromAxisAngle(YA, this.tw * .72)); aimChest(o, c0); for (const b of [B.clavicle_r, B.clavicle_l]) turn(o, b, 0, this.tw * .16, 0); }
  }

  /** attacks, tools, rolls. After the game has finished a swing the body still finishes the movement, unless something else comes up */
  action(o, S, dt, A) {
    const C = this.C, key = A ? A.id : '';
    if (key !== this.key) {
      const old = this.cur, on = old || this.tail; this.tail = null;
      if (A && on && A.link && !A.full && !on.full && on.link && C[on.clip]) { this.xf = { clip: on.clip, t: on.t }; this.xd = this.xt = A.link; this.xod = this.xo = A.offT || 0; this.sk0 = 0; } // one blow runs into the next: the old one is still finishing while the new one winds up
      else if (!A && old && !old.full && C[old.clip] && old.t < C[old.clip].len * .97) this.tail = { ...old, w: old.w ?? 1, age: 0 }; else if (this.last) { this.snap.copy(this.last); this.skD = this.sk0 = A ? A.fade ?? .07 : .2; }
      this.key = key;
    }
    this.cur = A ? { ...A } : null; let T = A, w = A?.w ?? 1;
    if (!A && this.tail) { const t = this.tail, c = C[t.clip]; t.t += dt * (c.rec || 1); t.age += dt; const left = c.len - t.t, out = Math.min(smooth(.34 + (1 - this.mvg) * .5, 0, t.age), smooth(0, .2, left)); if (out <= .01) this.tail = null; else { T = t; w = t.w * out; } }
    this.act = damp(this.act, A && !A.calm ? 1 : 0, 20, dt); this.full = T?.full ? w : 0; if (!T) { this.legs = damp(this.legs, 0, 14, dt); return; }
    sample(C[T.clip], T.t, P2); if (!A) this.xt = 0; if (this.xt > 0) { this.xt -= dt; const x = this.xf, c = C[x.clip], k = ease(clamp(this.xt / this.xd)); x.t = Math.min(x.t + dt * (.25 + .75 * k), c.len); if (k > 0) steady(P2, sample(c, x.t, P4), k, x.way ||= new Int8Array(NB)); }
    if (A?.off && this.xf && this.xo > 0) { this.xo -= dt; const k = ease(clamp(this.xo / this.xod)); if (k > 0) blend(P2, sample(C[this.xf.clip], this.xf.t, P4), k, SIDE[A.off]); } // the hand that is not striking takes its time
    if (T.full) { blend(o, P2, w); return; } const lg = (T.legs ?? 1) * w * (1 - this.mvg); this.legs = lg; over(o, P2, w * (T.arms ?? 1), w * lerp(1, .88, this.mvg), lg);
  }

  /** blows, recoil, gaze and the drag of whatever is being carried */
  reactions(o, S, dt, af, as, whole) {
    const C = this.C; if (S.flinch > (this.fl || 0) + .2) { const a = S.hitDir === undefined ? PI * (Math.random() < .5 ? .15 : -.15) : angDiff(S.yaw, S.hitDir); this.jolt.v -= Math.cos(a) * 5.2; this.joltS.v -= Math.sin(a) * 5.2; this.hd = a; } this.fl = S.flinch;
    const j = this.jolt.to(0, dt), js = this.joltS.to(0, dt); if (Math.abs(j) + Math.abs(js) > .002) { const k = whole ? .3 : 1; turn(o, B.spine_01, j * .5 * k, js * .5 * k, -js * .4 * k); turn(o, B.spine_02, j * .6 * k, js * .7 * k, -js * .4 * k); turn(o, B.spine_03, j * .4 * k, js * .6 * k, 0); turn(o, B.neck_01, -j * .9 * k, 0, js * .5 * k); turn(o, B.head, -j * .7 * k, -js * .8 * k, 0); o.r[2] += j * .16 * k; o.r[0] += js * .16 * k; o.r[1] -= (Math.abs(j) + Math.abs(js)) * .09 * k; turn(o, B.upperarm_l, j * .5 * k, 0, Math.abs(j) * .5 * k); if (!S.gunW) turn(o, B.upperarm_r, j * .4 * k, 0, -Math.abs(j) * .3 * k); }
    if (S.kick) { const k = S.kick; turn(o, B.spine_02, -k * .035, -k * .03, 0); turn(o, B.spine_03, -k * .05, -k * .03, 0); turn(o, B.clavicle_r, 0, -k * .09, 0); turn(o, B.upperarm_r, -k * .05, 0, 0); turn(o, B.neck_01, k * .05, 0, 0); o.r[2] -= k * .018; }
    if (whole) return;
    // arms are heavy: they arrive late when the body starts, stops, lands or turns
    const hy = dt > 0 ? clamp((o.r[1] - (this.hy ?? o.r[1])) / dt, -2.5, 2.5) : 0; this.hy = o.r[1]; const heavy = S.heavy || 1, b = this.bob.to(clamp(-hy * .05 * heavy, -.16, .16), dt), sw = this.sway.to(clamp(-this.om * .035 * heavy, -.24, .24), dt), k = this.sw * (S.gunW > .5 ? .35 : 1);
    if (k > .02) { turn(o, B.upperarm_r, b * k, sw * .55 * k, 0); turn(o, B.lowerarm_r, b * .8 * k, sw * .4 * k, 0); turn(o, B.upperarm_l, b * .8 * k, sw * .55 * k, 0); turn(o, B.lowerarm_l, b * .6 * k, sw * .4 * k, 0); }
    // eyes first: the head turns towards the aim or the way ahead before the shoulders do
    const want = S.look !== undefined && S.look !== 0 ? S.look : clamp(this.look(S) + this.om * .07, -1.05, 1.05); this.head = damp(this.head, want, 10, dt); if (Math.abs(this.head) > .01) { turn(o, B.neck_01, 0, this.head * .4, 0); turn(o, B.head, 0, this.head * .55, 0); }
    this.nod = damp(this.nod || 0, S.nod || 0, 7, dt); if (this.nod > .01) { turn(o, B.neck_01, this.nod * .35, 0, 0); turn(o, B.head, this.nod * .5, 0, 0); }
  }

  /** in the water: arms up and out for balance, the trunk thrown from side to side to drag each leg forward */
  water(o, S, dt, A) {
    const w = this.wet = damp(this.wet || 0, smooth(.08, .6, S.wade || 0) * (A && !A.calm ? .25 : S.gunW > .5 ? .4 : 1), 5, dt); if (w < .01) return; const m = this.mvg, p = this.ph, a = Math.sin(p), b = Math.sin(p * 2), k = S.two ? .45 : 1, t = this.time ?? (this.wt = (this.wt || 0) + dt), i = Math.sin(t * 1.3) * (1 - m);
    turn(o, B.pelvis, 0, w * m * .10 * a, w * m * .06 * a); turn(o, B.spine_01, w * m * .10, -w * m * .10 * a, -w * m * .08 * a); turn(o, B.spine_02, w * m * .06, -w * m * .10 * a, -w * m * .05 * a); turn(o, B.head, -w * m * .10, w * m * .08 * a, 0);
    turn(o, B.clavicle_l, 0, 0, w * .16); turn(o, B.clavicle_r, 0, 0, -w * .16); turn(o, B.upperarm_l, 0, 0, w * k * (.34 + .24 * m + .10 * a * m + .04 * i)); turn(o, B.upperarm_r, 0, 0, -w * k * (.40 + .12 * m - .10 * a * m + .04 * i)); turn(o, B.lowerarm_l, 0, -w * k * (.85 - .4 * m + .05 * i), 0); turn(o, B.lowerarm_r, 0, w * k * (.7 - .4 * m - .05 * i), 0);
    o.r[1] -= w * (.02 + .025 * m * (1 + b)); o.r[0] += w * m * .035 * a;
  }

  /** badly hurt: he stoops over the wound, breathes hard and spares his left leg */
  wound(o, S, dt, v, A) {
    const w = this.weak = damp(this.weak || 0, (S.weak || 0) * (A && !A.calm ? .35 : S.gunW > .5 ? .5 : 1), 4, dt); if (w < .01) return; const m = this.mvg, still = 1 - m;
    this.wb = (this.wb || 0) + dt * (4.6 + 1.6 * w); const b = Math.sin(this.wb) + .3 * Math.sin(this.wb * 2 + .6), c = this.con; // quick, uneven breath
    turn(o, B.spine_01, w * .10, 0, -w * .05); turn(o, B.spine_02, w * (.12 - .03 * b), w * .05, -w * .06); turn(o, B.spine_03, w * (.06 - .035 * b), w * .04, -w * .03); turn(o, B.neck_01, w * (-.04 + .02 * b), 0, w * .05); turn(o, B.head, w * (-.10 + .02 * b), 0, w * .07); turn(o, B.clavicle_l, 0, 0, -w * .10); o.r[1] -= w * (.022 + .006 * b) * (.4 + .6 * still);
    if (m > .02 && c) { const p = wrap(this.ph - c[0]), q = p < c[1] ? Math.sin(PI * p / c[1]) : 0, r = p >= c[1] ? Math.sin(PI * (p - c[1]) / (1 - c[1])) : 0, k = w * m * (1 - smooth(3.2, 6, this.v) * .55); o.r[1] -= k * .045 * q; turn(o, B.pelvis, 0, 0, k * .07 * q); turn(o, B.spine_01, k * .05 * q, 0, -k * .10 * q); turn(o, B.head, 0, 0, k * .05 * q); o.r[1] += k * .012 * r; } // he drops onto the bad leg and gets off it again
  }

  look(S) { if (S.gaze === undefined) return 0; const a = angDiff(S.yaw, S.gaze); return a * smooth(2.5, 1.7, Math.abs(a)); }

  // ---------------------------------------------------------------- feet, once the skeleton stands in body space
  /** G,P: joint rotations and positions in body space; setG writes a rotation back; fk refreshes */
  solve(body, S) {
    const { G, P, sk } = body, dt = this.dt, ix = sk.ix, yaw = S.yaw + (S.spin || 0), s = Math.sin(yaw), c = Math.cos(yaw), ox = S.x + (S.ox || 0), oz = S.z + (S.oz || 0), oy = S.y + (S.oy || 0), free = this.full > .5 || S.spin; const gnd = S.ground || null; this.free = damp(this.free, free ? 1 : 0, free ? 30 : 14, dt);
    const W = (p, o) => o.set(ox + p.x * c + p.z * s, oy + p.y, oz - p.x * s + p.z * c), I = (p, o) => { const x = p.x - ox, z = p.z - oz; return o.set(x * c - z * s, p.y - oy, x * s + z * c); };
    const m = this.mvg, act = this.legs > .3, T = []; let sink = 0; const [fl, fr] = this.feet, going = this.con && (m > .5 || m > .02 && hyp(S.vx, S.vz) > .7);
    for (const f of this.feet) {
      const b = ix['ball_' + f.d], a = ix['foot_' + f.d], ball = W(P[b], v1), ank = P[a]; v2.set(0, 0, 1).applyQuaternion(G[a]); const fy = Math.atan2(v2.x, v2.z) + yaw, str = this.stride || 1; // where the animation wants this foot
      if (m > .02 && str !== 1) { const k = (str - 1) * m, dx = Math.sin(this.dir + S.yaw), dz = Math.cos(this.dir + S.yaw), al = (ball.x - ox) * dx + (ball.z - oz) * dz; ball.x += dx * al * k; ball.z += dz * al * k; }
      const gy = gnd ? gnd(ball.x, ball.z) - oy : 0; if (gnd) ball.y += clamp(gy, -.45, .45) * (1 - this.free); const o = f.o = f.o || {}; o.want = (o.want || V()).copy(ball); o.wy = fy;
      if (!f.live) { f.live = true; f.on = m < .5; f.p.copy(ball); f.yaw = fy; f.out.copy(ball); f.oy = fy; f.off.set(0, 0, 0); f.offy = 0; f.step = 0; }
    }
    for (const f of this.feet) {
      const o = f.o, w = o.want, other = f === fl ? fr : fl, before = f.on ? 1 : f.step > 0 ? 2 : 0; let mode;
      if (free) mode = 0;
      else if (going) { // moving: planted during the recorded contact
        const p = wrap(this.ph - this.con[f.i * 2]), inside = p < this.con[f.i * 2 + 1] - .03, e = hyp(w.x - f.p.x, w.z - f.p.z), lim = f.first ? .52 : .34, far = f.on && e > lim; mode = inside && !far ? 1 : 0; if (inside && !f.on && (f.late > 0 || hyp(w.x - f.out.x, w.z - f.out.z) > .16)) mode = 0; if (far) f.late = .1; if (!mode) f.first = 0; f.late = Math.max(0, (f.late || 0) - dt); if (mode && f.on && f.over && p > this.con[f.i * 2 + 1] * .45) { mode = 0; f.late = .08; } if (mode && !f.on) { f.p.copy(w).add(f.off.length() < .25 ? f.off : v5.set(0, 0, 0)); f.p.y = w.y; f.off.set(0, 0, 0); f.fresh = 1; f.yaw = o.wy; }
      } else { // standing: stay put until the stance has drifted too far, then take one step
        f.first = 1;
        if (f.step > 0) mode = 2; else {
          const e = hyp(w.x - f.p.x, w.z - f.p.z), ey = Math.abs(angDiff(f.yaw, o.wy)), lim = act ? .1 : .13; const lifted = act && w.y - (gnd ? gnd(w.x, w.z) : oy) > .075; mode = f.on ? 1 : 2;
          if (lifted) mode = 0; else if (f.on && (e > lim || ey > .52) && !(other.step > 0 && other.step < .55 && e < .3)) { const oe = hyp(other.o.want.x - other.p.x, other.o.want.z - other.p.z) + Math.abs(angDiff(other.yaw, other.o.wy)) * .2; if (!other.on || e + ey * .2 >= oe - .001 || other.step > 0) mode = 2; }
          if (mode === 2) { f.step = 1e-4; f.from.copy(f.out); f.fy = f.oy; const far = clamp(e / .5); f.T = act ? .15 : lerp(.24, .3, far) * (this.v > .8 ? .8 : 1); f.lift = f.on ? lerp(.05, .11, Math.max(far, clamp(ey / 1.2))) : .02; f.on = false; }
        }
      }
      // the target of this frame
      const t = v3; let ty;
      if (mode === 1) { f.on = true; f.step = 0; t.copy(f.p); t.y = w.y; ty = f.yaw; const ey = angDiff(f.yaw, o.wy); if (Math.abs(ey) > .75) { ty = f.yaw = o.wy - Math.sign(ey) * .75; } }
      else if (mode === 2) { f.step = Math.min(1, f.step + dt / f.T); const k = ease(f.step), lead = f.T * (1 - f.step); t.set(lerp(f.from.x, w.x + S.vx * lead * .6, k), 0, lerp(f.from.z, w.z + S.vz * lead * .6, k)); t.y = lerp(f.from.y, w.y, k) + Math.sin(PI * f.step) * f.lift; ty = f.fy + angDiff(f.fy, o.wy) * k; if (f.step >= 1) { f.step = 0; f.on = true; f.p.copy(w); f.yaw = o.wy; } }
      else { f.on = false; f.step = 0; t.copy(w); ty = o.wy; }
      // changes of plan are absorbed instead of popping
      if (mode !== before && mode !== 2 && !f.fresh) { f.off.copy(f.out).sub(t); if (f.off.length() > .8) f.off.set(0, 0, 0); f.offy = clamp(angDiff(ty, f.oy), -1.2, 1.2); if (before === 0 && mode === 1 && going) f.off.y = 0; }
      const dk = Math.exp(-(m > .5 ? 15 : 12) * dt); f.off.multiplyScalar(dk); f.offy *= dk; t.add(f.off); ty += f.offy; if (free) { t.lerp(w, this.free); ty = lerp(ty, ty + angDiff(ty, o.wy), this.free); }
      f.fresh = 0; f.out.copy(t); f.oy = ty; f.mode = mode;
      // ankle that puts the ball there, with the foot turned to match
      const a = ix['foot_' + f.d], b = ix['ball_' + f.d], q = f.q = (f.q || Q()).setFromAxisAngle(YA, angDiff(o.wy, ty)).multiply(G[a]); const tgt = I(t, f.t = f.t || V()); v4.copy(P[a]).sub(P[b]).applyQuaternion(q3.setFromAxisAngle(YA, angDiff(o.wy, ty)));
      if (gnd) { // the sole lies on the slope, a foot in the air only half
        const e = .12, k = (mode === 1 ? 1 : .5) * (1 - this.free), n = 1 - Math.exp(-18 * dt), g0 = gnd(t.x, t.z); f.gx = lerp(f.gx || 0, clamp((gnd(t.x + e, t.z) - g0) / e, -.5, .5) * k, n); f.gz = lerp(f.gz || 0, clamp((gnd(t.x, t.z + e) - g0) / e, -.5, .5) * k, n);
        if (Math.abs(f.gx) + Math.abs(f.gz) > .01) { v5.set(-(f.gx * c - f.gz * s), 1, -(f.gx * s + f.gz * c)).normalize(); q3.setFromUnitVectors(YA, v5); q.premultiply(q3); v4.applyQuaternion(q3); }
      }
      tgt.add(v4);
      const hip = P[ix['thigh_' + f.d]], [l1, l2] = this.len[f.i], R = (l1 + l2) * .985, h = hyp(tgt.x - hip.x, tgt.z - hip.z), dy = hip.y - tgt.y; if (mode === 1 || mode === 2) { const mx = Math.sqrt(Math.max(R * R - h * h, .3)); sink = Math.max(sink, dy - mx); } f.over = mode === 1 && h * h + dy * dy > (l1 + l2) ** 2 * 1.01;
    }
    // knees give when a foot is far away
    const dr = this.drop.to(free ? 0 : clamp(sink, 0, .2), dt); if (dr > .001) { const h = ix.pelvis; body.pose.r[1] -= dr; for (const p of P) p.y -= dr; }
    for (const f of this.feet) this.leg(body, f); body.fk();
  }
  leg(body, f) {
    const { G, P, sk } = body, ix = sk.ix, th = ix['thigh_' + f.d], ca = ix['calf_' + f.d], fo = ix['foot_' + f.d], [l1, l2] = this.len[f.i], H = P[th];
    const d = v1.copy(f.t).sub(H), mx = l1 + l2, L = d.length(), soft = mx * .985, D = L > soft ? soft + (mx * .999 - soft) * (1 - Math.exp(-(L - soft) / (mx * .999 - soft))) : L, n = d.divideScalar(L), a = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    const pole = v2.set(0, 0, 1).applyQuaternion(G[ix.pelvis]).multiplyScalar(.07).add(P[ca]).sub(H); v4.set(0, 0, 1).applyQuaternion(f.q).setY(0).normalize(); pole.addScaledVector(v4, .06); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const k = v3.copy(n).multiplyScalar(a).addScaledVector(pole, h), an = v4.copy(n).multiplyScalar(D); // knee and ankle from the hip
    q1.setFromUnitVectors(v5.copy(P[ca]).sub(H).normalize(), v2.copy(k).normalize()); const g1 = q1.clone().multiply(G[th]); v5.copy(P[fo]).sub(P[ca]).applyQuaternion(q1).normalize(); const g2 = q2.setFromUnitVectors(v5, v2.copy(an).sub(k).normalize()).multiply(q1).multiply(G[ca]).clone();
    body.setG(th, g1); G[th].copy(g1); body.setG(ca, g2); G[ca].copy(g2); body.setG(fo, f.q);
  }
}
