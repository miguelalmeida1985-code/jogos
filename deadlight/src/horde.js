// The dead: pooled agents, flow-field navigation, crowd separation. Bodies are animated and drawn in undead.js.
import * as THREE from 'three';
import { WORLD } from './shaders.js';
import { Undead, RISE, UP } from './undead.js';
import { ZOM, hpScale } from './data.js';
import { clamp, lerp, damp, dampAng, angDiff, hyp, rr, R, pick, TAU, smooth } from './util.js';
import { T } from './fx.js';

const HW = WORLD / 2, FR = 105, FS = FR * 2; // base field covers ±105 m
const PR = 34, PS = PR * 2;
const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export class Horde {
  constructor(g) {
    this.g = g; this.l = []; this.pool = []; this.un = new Undead(g.R.scene, g.R.p.zcap || 420); this.un.gnd = (x, z) => g.W.G(x, z); this.un.edge = (s, x, z) => g.S.edge(s, x, z); this.field = new Float32Array(FS * FS).fill(1e9); this.fc = new Float32Array(FS * FS); this.pf = new Float32Array(PS * PS).fill(1e9); this.po = [0, 0]; this.dirty = true; this.ft = 0; this.pt = 0; this.head = new Int32Array(4096); this.next = []; this.tick = 0; this.boss = null; this.kills = 0; this.lying = 0; this.maxLie = Math.round((g.R.p.zcap || 420) / 6);
  }
  spawn(type, x, z, o = {}) {
    const D = ZOM[type], g = this.g, n = o.level ?? g.day, hs = hpScale(n) * (o.elite ? 5 : 1) * (g.diff.hp), b = this.pool.pop() || {}; const p = { x, z }; g.W.collide(p, D.r); b.sd0 = R(); b.dkz = 0; b.core = false; b.cast = null; this.un.attach(b);
    Object.assign(b, { type, D, x: p.x, z: p.z, y: g.W.G(p.x, p.z), vx: 0, vz: 0, kx: 0, kz: 0, yaw: R() * TAU, hp: D.hp * hs, max: D.hp * hs, dmg: D.dmg * (1 + (n - 1) * .09) * (o.elite ? 1.6 : 1) * g.diff.dmg, spd: D.spd * rr(.86, 1.14) * (1 + Math.min(n, 14) * .012), ph: R() * 9, at: 0, cd: rr(0, 1), stun: 0, burn: 0, bd: 0, poison: 0, pd: 0, slow: 0, sl: 1, flash: 0, dead: 0, seed: R(), elite: o.elite || 0, raid: !!o.raid, tgt: null, st: null, alert: 0, lx: 0, lz: 0, think: rr(0, .4), wx: x, wz: z, hx: x, hz: z, mv: 0, s: D.s * rr(.94, 1.08) * (o.elite ? 1.35 : 1), r: D.r * (o.elite ? 1.3 : 1), ab: 3, pt: 0, chase: false, stuck: 0, poi: o.poi, phase: 0, state: 'spawn', t: o.rise ? D.boss ? RISE : UP : 0, dotT: 0, barT: 0, noloot: o.noloot, charge: null, bossName: o.name || D.n });
    this.l.push(b); if (D.boss) this.boss = b; return b;
  }
  // ---- navigation ----
  buildField() { // Dijkstra outward from the Lantern; structures are passable at a price
    const g = this.g, W = g.W, S = g.S, F = this.field.fill(1e9), nav = W.nav, bk = []; const push = (d, k) => { const b = d * 2 | 0; (bk[b] ||= []).push(k); }; const c = FR; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (c + j) * FS + c + i; F[k] = 0; push(0, k); }
    const cost = this.fc; for (let j = 0; j < FS; j++) for (let i = 0; i < FS; i++) { const n = nav[(j - FR + HW) * WORLD + i - FR + HW]; cost[j * FS + i] = n ? n : 1e6; } for (const s of S.list) { if (s.dead || s.D.trap) { if (!s.dead && s.D.trap) this.eachCell(s, k => cost[k] += 1.2); continue; } const v = 6 + Math.min(70, s.hp / (16 + g.day * 5)); this.eachCell(s, k => { cost[k] = v; }); }
    for (let b = 0; b < bk.length; b++) { const l = bk[b]; if (!l) continue; for (let q = 0; q < l.length; q++) { const k = l[q], d = F[k]; if ((d * 2 | 0) < b) continue; const x = k % FS, y = k / FS | 0; for (const [i, j, w] of N8) { const u = x + i, v = y + j; if (u < 0 || v < 0 || u >= FS || v >= FS) continue; const n = v * FS + u, cc = cost[n]; if (cc > 1e5) continue; if (i && j && (cost[y * FS + u] > 1e5 || cost[v * FS + x] > 1e5)) continue; const e = d + cc * w; if (e < F[n] - .01) { F[n] = e; push(e, n); } } } l.length = 0; }
  }
  eachCell(s, f) { const x0 = s.x - s.D.s + FR, z0 = s.z - s.D.s + FR; for (let j = 0; j < s.D.s * 2; j++) for (let i = 0; i < s.D.s * 2; i++) { const u = Math.round(x0) + i, v = Math.round(z0) + j; if (u >= 0 && v >= 0 && u < FS && v < FS) f(v * FS + u); } }
  buildPlayerField() { const g = this.g, P = g.P, F = this.pf.fill(1e9), nav = g.W.nav, ox = this.po[0] = Math.floor(P.x) - PR, oz = this.po[1] = Math.floor(P.z) - PR, q = [PR * PS + PR]; F[q[0]] = 0; for (let h = 0; h < q.length; h++) { const k = q[h], x = k % PS, y = k / PS | 0, d = F[k]; for (const [i, j, w] of N8) { const u = x + i, v = y + j; if (u < 0 || v < 0 || u >= PS || v >= PS) continue; const X = u + ox + HW, Z = v + oz + HW; if (X < 0 || Z < 0 || X >= WORLD || Z >= WORLD) continue; const c = nav[Z * WORLD + X]; if (!c) continue; const s = g.S.at(u + ox + .5, v + oz + .5), e = d + w * (s && !s.D.trap ? 14 : 1), n = v * PS + u; if (e < F[n] - .3) { F[n] = e; q.push(n); } } } }
  flow(z, F, S, ox, oz, out) { const x = Math.floor(z.x) - ox, y = Math.floor(z.z) - oz; if (x < 1 || y < 1 || x >= S - 1 || y >= S - 1) return false; let b = F[y * S + x], bx = 0, by = 0; if (b < .5) return false; const jit = (z.seed - .5) * .6; for (const [i, j, w] of N8) { const v = F[(y + j) * S + x + i] + jit * ((x + i * 3 + y + j * 5) % 3 - 1) * .5; if (v < b) { b = v; bx = i; by = j; } } if (!bx && !by) return false; const tx = x + bx + .5 + ox - z.x, tz = y + by + .5 + oz - z.z, l = hyp(tx, tz) || 1; out[0] = tx / l; out[1] = tz / l; return true; }
  noise(x, z, r) { for (const a of this.l) if (!a.dead && !a.raid && !a.chase && (a.x - x) ** 2 + (a.z - z) ** 2 < r * r) { a.alert = 6; a.wx = x + rr(-3, 3); a.wz = z + rr(-3, 3); } }
  near(x, z, r, f) { const r2 = r * r; for (const a of this.l) { if (a.dead) continue; const d = (a.x - x) ** 2 + (a.z - z) ** 2; if (d < (r + a.r) ** 2) f(a, Math.sqrt(d)); } }
  nearest(x, z, r, skip) { let b = null, bd = r * r; for (const a of this.l) { if (a.dead || skip?.has(a)) continue; const d = (a.x - x) ** 2 + (a.z - z) ** 2; if (d < bd) { bd = d; b = a; } } return b; }
  // ---- damage ----
  hurt(a, dmg, o = {}) {
    if (a.dead || a.t > 0 && a.state === 'spawn' && a.D.boss) return 0; const g = this.g; let d = dmg; const ar = o.heavy ? a.D.armor * .15 : a.D.armor; if (ar && !o.dot) { d *= 1 - ar; if (o.src === 'player' && ar > .5 && R() < .5) g.fx.sparks(a.x, a.y + 1, a.z, 3, [3, 2.6, 2]); } if (a.slow && a.D.armor) d *= 1.1; a.hp -= d; a.flash = Math.min(1, a.flash + (o.dot ? .25 : .9)); a.barT = 3; if (!a.raid && !o.dot) { a.chase = o.src === 'player' || a.chase; a.alert = 8; if (o.src !== 'player') { a.wx = o.x ?? a.wx; a.wz = o.z ?? a.wz; } }
    const kb = (o.kb || 0) * (a.D.heavy ? .18 : a.elite ? .4 : 1) * (a.D.boss ? .2 : 1); if (kb) { a.kx += o.dx * kb; a.kz += o.dz * kb; if (kb > 2.4 && !a.D.boss && (a.at < .3 || kb > 5 || !(a.noS > g.time))) { a.stun = Math.max(a.stun, .16); if (!a.D.heavy) a.at = 0; a.noS = g.time + 1.1; } const c = Math.cos(a.yaw), s = Math.sin(a.yaw); a.lx = clamp((o.dx * s + o.dz * c) * .5 * Math.min(1, kb / 3), -.6, .6); a.lz = clamp(-(o.dx * c - o.dz * s) * .4 * Math.min(1, kb / 3), -.5, .5); }
    if (o.stun && !a.D.boss) a.stun = Math.max(a.stun, o.stun * (a.elite || a.D.heavy ? .4 : 1));
    if (g.near2(a.x, a.z, 32)) { if (!o.dot) { const col = a.type === 'spitter' ? [.3, .42, .03] : a.type === 'keeper' ? [.1, .5, .6] : [.32, .02, .03]; g.fx.blood(a.x, a.y + 1.2 * a.s, a.z, o.dx || 0, o.dz || 0, o.crit ? 13 : 5, col); } if (g.set.numbers) { const mine = o.src === 'player' && !o.dot, n = a.num; // hits close together add up to one number; what turrets and fire do shows only now and then
      if (mine && n && n.t < .28 && n.on < 8) { n.on++; n.v += d; n.x = a.x; n.z = a.z; n.crit ||= !!o.crit; n.s = Math.max(1, Math.round(n.v)) + (n.crit ? '!' : ''); n.t = Math.min(n.t, .05); if (n.crit) { n.c = '#ffcf4a'; n.size = 26; n.pop = 1.6; } else n.size = Math.min(24, n.size + .8); }
      else if ((mine || d >= 9) && R() < (mine ? o.quiet ? .4 : 1 : o.dot ? .07 : o.crit ? .4 : .13)) { const t = g.fx.text(a.x, a.y + 2 * a.s, a.z, Math.max(1, Math.round(d)) + (o.crit ? '!' : ''), o.crit ? '#ffcf4a' : o.col || (mine ? '#fff6e4' : '#b9cfd0'), o.crit ? 26 : o.dot ? 13 : mine ? 18 : 12, { pop: o.crit ? 1.6 : .5 }); if (mine) { a.num = t; t.v = d; t.crit = !!o.crit; t.on = 1; } } } }
    if (a.hp <= 0) this.kill(a, o); return d;
  }
  kill(a, o = {}) {
    if (a.dead) return; const g = this.g; a.dead = .001; a.lie = o.sun || a.burn > 0 || a.elite === 1 || a.D.boom ? 0 : a.D.boss ? 14 : rr(14, 24); a.sink = a.lie > 0; a.at = 0; a.stun = 0; this.kills++; g.stats.kills++; if (o.dx !== undefined) { const c = Math.cos(a.yaw), s = Math.sin(a.yaw); a.dkz = o.dx * s + o.dz * c; }
    if (g.near2(a.x, a.z, 34)) { g.fx.decal(a.x, a.z, rr(.7, 1.3) * a.s, 0, [.052, .0035, .004], 30, .86); g.A.play3(a.D.boss ? 'bossdie' : 'zdie', a.x, a.z, .5, rr(.8, 1.2) / Math.sqrt(a.s)); }
    if (a.D.boom && !o.sun) { g.C.explode(a.x, a.z, a.D.boom, a.dmg * 1.4, { src: 'zombie', c: [4.5, 2.2, .5], struct: 5 }); a.dead = 2; }
    if (!a.noloot && !o.sun) g.drops(a, o); if (o.sun && !a.noloot) g.xpOrb(a.x, a.y, a.z, a.D.xp * .3); if (a.elite) g.onElite(a); if (a.D.boss) { this.boss = this.boss === a ? null : this.boss; g.onBoss(a); }
  }
  status(a, k, p) { if (k === 'burn') { if (a.poison > 0 && this.g.flags.combust) { const d = a.pd * 3 + p * 3; a.poison = 0; a.pd = 0; this.g.C.explode(a.x, a.z, 2.6, d, { src: 'player', c: [1.6, 4.2, .5], quiet: 1 }); } a.burn = 3; a.bd = Math.max(a.bd, p); } if (k === 'poison') { a.poison = 5; a.pd = Math.min(a.pd + p, p * 6); } }
  // ---- simulation ----
  update(dt) {
    const g = this.g, P = g.P, S = g.S, W = g.W, L = this.l; this.tick++; this.ft -= dt; this.pt -= dt; if (this.dirty && this.ft <= 0) { this.buildField(); this.dirty = false; this.ft = 1.1; } let anyChase = false;
    // spatial hash
    const H = this.head.fill(-1), N = this.next; N.length = L.length; for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.dead) continue; const h = (Math.floor(a.x / 1.3) * 73856093 ^ Math.floor(a.z / 1.3) * 19349663) & 4095; N[i] = H[h]; H[h] = i; }
    const out = [0, 0], day = g.phase === 'day' || (g.phase === 'dawn' && g.pt > .55);
    this.lying = this.lyN || 0; this.lyN = 0; this.nb = this.nbN || 0; this.nbN = 0;
    for (let i = L.length - 1; i >= 0; i--) {
      const a = L[i], D = a.D; a.flash = Math.max(0, a.flash - dt * 6); a.lx = damp(a.lx, 0, 7, dt); a.lz = damp(a.lz, 0, 7, dt);
      if (a.dead > 1.3 && a.lie > 0) { a.lie -= dt * (this.lying > this.maxLie ? 9 : 1); this.lyN++; continue; } // the dead stay where they fell for a while
      if (a.dead) { a.dead += dt * (a.dead < 1 ? 2.1 : a.D.boss ? .3 : .55); a.x += a.kx * dt; a.z += a.kz * dt; a.kx *= Math.exp(-4 * dt); a.kz *= Math.exp(-4 * dt); { const e = .55 * a.s; a.gx = clamp((W.G(a.x + e, a.z) - W.G(a.x - e, a.z)) / (2 * e), -.7, .7); a.gz = clamp((W.G(a.x, a.z + e) - W.G(a.x, a.z - e)) / (2 * e), -.7, .7); } a.y = W.G(a.x, a.z) - (a.sink ? Math.max(0, a.dead - 1.4) * .62 * a.s : 0); if (a.dead > 2.2) { this.un.release(a); this.pool.push(a); L[i] = L[L.length - 1]; L.pop(); } continue; }
      const dp = hyp(a.x - P.x, a.z - P.z), far = dp > 46 && hyp(a.x - g.R.focus.x, a.z - g.R.focus.z) > 46; if (far && (this.tick + i) % 3) continue; const DT = far ? dt * 3 : dt;
      if (a.t > 0) { a.t -= DT; if (R() < .3) g.fx.dust(a.x, a.y, a.z, 1, .8, [.2, .15, .11]); if (a.t > 0) continue; a.state = ''; }
      if (a.burn > 0) { a.burn -= DT; a.dotT -= DT; if (a.dotT <= 0) { a.dotT = .4; const x3 = S.at(a.x, a.z)?.D.tar ? 3 : 1; this.hurt(a, a.bd * .4 * x3, { dot: 1, col: '#ff9a4a', src: 'player', quiet: 1 }); if (a.dead) continue; } this.nbN++; if (dp < 30 && R() < DT * (this.nb < 14 ? 40 : 12)) g.fx.p(a.x + rr(-.24, .24) * a.s, a.y + rr(.3, 1.85) * a.s, a.z + rr(-.24, .24) * a.s, a.vx * .6, rr(1, 1.9), a.vz * .6, rr(.35, .6), rr(.2, .42) * a.s, [4, 1.6, .4], -.9, T.FLAME, { grow: -.25 }); if (dp < 26 && this.nb < 9 && R() < DT * 7) g.fx.light(a.x, a.z, 4.5 * a.s, [1.9, .8, .2], .22); if (a.burn <= 0) a.bd = 0; if (R() < DT * .5) this.near(a.x, a.z, .7, b => { if (b !== a && b.burn <= 0 && g.flags.combust) this.status(b, 'burn', a.bd); }); }
      if (a.poison > 0) { a.poison -= DT; a.pt -= DT; if (a.pt <= 0) { a.pt = .5; this.hurt(a, a.pd * .5, { dot: 1, col: '#9be04a', src: 'player', quiet: 1 }); if (a.dead) continue; } if (a.poison <= 0) a.pd = 0; }
      if (day && a.raid && !D.boss) { a.burn = Math.max(a.burn, .5); a.hp -= a.max * DT * .16; if (a.hp <= 0) { this.kill(a, { sun: 1 }); continue; } }
      if (a.elite === 2) a.hp = Math.min(a.max, a.hp + a.max * .018 * DT); if (a.slow > 0) { a.slow -= DT; if (a.slow <= 0) a.sl = 1; }
      a.kx *= Math.exp(-7 * DT); a.kz *= Math.exp(-7 * DT); let mx = 0, mz = 0, run = 0;
      if (a.stun > 0) { a.stun -= DT; a.mv = damp(a.mv, 0, 10, DT); } else {
        // decisions, a few times a second
        a.think -= DT; if (a.think <= 0) { a.think = rr(.25, .5); this.decide(a, dp); } if (a.chase) anyChase = true;
        if (D.boss && g.B.boss(a, DT, dp)) { /* boss is performing an ability */ mx = a.mx || 0; mz = a.mz || 0; run = a.mrun || 0; }
        else if (a.at > 0) this.attack(a, DT); else {
          let ok = false; const T0 = a.st; let gx = 0, gz = 0, reach = false;
          if (T0 && !T0.dead) { gx = T0.x; gz = T0.z; const e = S.edge(T0, a.x, a.z); reach = e < a.r + .42 || (D.ranged && e < D.ranged); if (!reach) { const l = hyp(gx - a.x, gz - a.z) || 1; out[0] = (gx - a.x) / l; out[1] = (gz - a.z) / l; ok = true; } } else if (a.chase) { const rch = a.r + .95 + (D.boss ? .8 : 0); gx = P.x; gz = P.z; reach = dp < rch || (D.ranged && dp < D.ranged && dp > 1); if (P.dead) reach = false; if (!reach) { if (dp < 2.6) { out[0] = (P.x - a.x) / dp; out[1] = (P.z - a.z) / dp; ok = true; } else ok = this.flow(a, this.pf, PS, this.po[0], this.po[1], out); if (!ok) { out[0] = (P.x - a.x) / dp; out[1] = (P.z - a.z) / dp; ok = dp < 40; } run = 1; } }
          else if (a.raid) { const dc = hyp(a.x, a.z); gx = 0; gz = 0; reach = dc < 2.1 + a.r + .35 || (D.ranged && dc < D.ranged); if (!reach) { ok = this.flow(a, this.field, FS, -FR, -FR, out); if (!ok) { out[0] = -a.x / dc; out[1] = -a.z / dc; ok = true; } } else a.core = true; run = 1; }
          else if (a.alert > 0) { a.alert -= DT; const l = hyp(a.wx - a.x, a.wz - a.z); if (l > 1.2) { out[0] = (a.wx - a.x) / l; out[1] = (a.wz - a.z) / l; ok = true; run = .6; } else a.alert = Math.min(a.alert, 1); }
          else { a.wt = (a.wt || rr(1, 4)) - DT; if (a.wt < 0) { a.wt = rr(2, 7); const q = R() * TAU, e = rr(1, 6); a.wx = a.hx + Math.cos(q) * e; a.wz = a.hz + Math.sin(q) * e; } const l = hyp(a.wx - a.x, a.wz - a.z); if (l > .8) { out[0] = (a.wx - a.x) / l * .45; out[1] = (a.wz - a.z) / l * .45; ok = true; } }
          if (reach) { const w = Math.atan2(gx - a.x, gz - a.z); this.face(a, w, 9, DT); a.cd -= DT; if (a.cd <= 0 && Math.abs(angDiff(a.yaw, w)) < .5) { a.at = .001; a.hit = false; a.tx = gx; a.tz = gz; } } else if (ok) { mx = out[0]; mz = out[1]; }
          a.cd = Math.max(a.cd - DT * .2, 0);
        }
      }
      // steering, separation, collision
      let sp = a.spd * a.sl * (a.elite === 4 ? 1.2 : 1) * (a.hasted > 0 ? 1.35 : 1) * (a.raid || a.chase ? 1 : .6) * (run ? 1 : .75) * (g.rage && a.raid ? 1.12 : 1); a.hasted = Math.max(0, (a.hasted || 0) - DT); if (a.mspd) { sp = a.mspd; a.mspd = 0; } if (a.y < -.05) sp *= .6; /* a heavy body comes round before it sets off */ if (D.heavy && !a.cast && (mx || mz) && !a.face) sp *= .12 + .88 * smooth(1.5, .35, Math.abs(angDiff(a.yaw, Math.atan2(mx, mz)))); let sx = 0, sz = 0; const cx = Math.floor(a.x / 1.3), cz = Math.floor(a.z / 1.3); let nb = 0; for (let u = -1; u < 2 && nb < 9; u++) for (let v = -1; v < 2 && nb < 9; v++) { let k = H[((cx + u) * 73856093 ^ (cz + v) * 19349663) & 4095]; while (k >= 0 && nb < 9) { const b = L[k]; k = N[k]; if (!b || b === a || b.dead) continue; const dx = a.x - b.x, dz = a.z - b.z, rr2 = (a.r + b.r) * .98, d2 = dx * dx + dz * dz; if (d2 < rr2 * rr2 && d2 > 1e-6) { const d = Math.sqrt(d2), m = (rr2 - d) / d * (b.r / (a.r + b.r)) * 1.3; sx += dx * m; sz += dz * m; nb++; } } }
      a.vx = damp(a.vx, mx * sp, 8, DT); a.vz = damp(a.vz, mz * sp, 8, DT); const q = { x: a.x + (a.vx + a.kx) * DT + sx * Math.min(1, DT * 12), z: a.z + (a.vz + a.kz) * DT + sz * Math.min(1, DT * 12) }; if (!D.boss || !a.ghost) W.collide(q, a.r * .8);
      if (dp < 3 && !P.dead && P.dodge <= 0 && Math.abs(P.y - a.y) < 1.2) { const hx = q.x - P.x, hz = q.z - P.z, hd = hyp(hx, hz) || .01, in_ = a.r + .50 - hd; if (in_ > 0) { const m = Math.min(in_, DT * 5) / hd; q.x += hx * m; q.z += hz * m; } } // the crowd may press, but nobody is pushed into the hero's body
      const hitS = a.ghost ? null : S.collide(q, a.r, D.small); if (hitS && (a.raid || a.chase) && !a.st && !hitS.D.trap) { a.st = hitS; a.stt = 5; } const cd = hyp(q.x, q.z), cr = 2.0 + a.r; if (cd < cr) { q.x *= cr / cd; q.z *= cr / cd; } const h = W.G(q.x, q.z); if (h < -.9 && !a.raid) { q.x = a.x; q.z = a.z; } const mvd = hyp(q.x - a.x, q.z - a.z) / Math.max(DT, .001); a.x = q.x; a.z = q.z; a.y = damp(a.y, h, 14, DT);
      if (D.heavy && !a.cast && !a.face) { if (mx || mz) this.face(a, Math.atan2(mx, mz), 7, DT); else a.wy = 0; } else if ((mx || mz) && mvd > .15 && !a.face) a.yaw = dampAng(a.yaw, Math.atan2(a.vx, a.vz), 7, DT); a.mv = damp(a.mv, (mx || mz) ? clamp(mvd / 1.6, .3, 1) + smooth(2.2, 4, mvd) : 0, 7, DT); a.ph += DT * (2.4 + mvd * 2.4) / Math.sqrt(a.s) * (a.mv > .05 ? 1 : .0);
      if (a.stt > 0) { a.stt -= DT; if (a.stt <= 0) a.st = null; }
      // traits
      if (a.elite && dp < 30) this.aura(a, DT);
      if (a.elite === 1 && R() < DT * 3) { g.C.fire(a.x, a.z, .9, 4, 8, 'zombie'); } if (a.elite === 3) { a.ab -= DT; if (a.ab < 0 && dp < 9 && !P.dead) { a.ab = 3.4; g.fx.bolt(new THREE.Vector3(a.x, a.y + 1.6, a.z), new THREE.Vector3(P.x, P.y + 1, P.z)); g.A.play3('zap', a.x, a.z, .6); P.hurt(a.dmg * .6, a.x, a.z); } } if (a.elite === 4) { a.ab -= DT; if (a.ab < 0) { a.ab = 1; this.near(a.x, a.z, 7, b => { b.hasted = 1.2; b.hp = Math.min(b.max, b.hp + b.max * .03); }); } }
      if (dp < 24 && R() < DT * (a.chase || a.raid ? .06 : .03)) g.A.play3(a.type === 'runner' ? 'scream' : D.heavy ? 'groanlow' : 'groan', a.x, a.z, .34, rr(.8, 1.25) / Math.sqrt(a.s));
    }
    if (anyChase && this.pt <= 0) { this.buildPlayerField(); this.pt = .28; }
  }
  decide(a, dp) {
    const g = this.g, P = g.P, S = g.S, D = a.D; if (a.st?.dead) a.st = null; a.core = false; const see = (g.sky.night > .5 ? 12 : 9.5) * (P.sprint ? 1.35 : 1) * (g.sky.w.fog > 3 ? .6 : 1);
    if (a.raid) { const ag = D.ranged ? 9 : D.heavy ? 3.2 : 6.5; const wall = a.st; if (!P.dead && dp < ag && !(wall && dp > 2.2)) { a.chase = true; } else if (dp > ag + 5 || P.dead) a.chase = false; if (D.ranged && !a.chase && !a.st) { const s = S.nearest(a.x, a.z, D.ranged - 1, t => !t.D.trap); if (s) { a.st = s; a.stt = 7; } } if ((D.heavy || a.type === 'exploder') && !a.st) { const s = S.nearest(a.x, a.z, 2.4, t => !t.D.trap); if (s) { a.st = s; a.stt = 6; } } if (a.chase && a.st && dp < 2) a.st = null; const n = g.npcs.find(n => !n.down && hyp(n.x - a.x, n.z - a.z) < 1.5); if (n && !D.boss) { n.hurt(a.dmg * .25); } }
    else { if (!a.chase && !g.demo && !P.dead && (dp < see || (a.alert > 0 && dp < see * 1.5))) { a.chase = true; if (a.A && dp > 3.5 && R() < .5) a.A.scr = 1.4; if (dp < 20 && R() < .5) g.A.play3(a.type === 'runner' ? 'scream' : 'groan', a.x, a.z, .5, rr(.9, 1.2)); this.near(a.x, a.z, 6, b => { if (!b.raid) b.chase = true; }); } else if (a.chase && (dp > 27 || P.dead)) { a.chase = false; a.hx = a.x; a.hz = a.z; } }
  }
  /** turn towards w; the heavy ones gather speed and cannot whip round */
  face(a, w, k, dt) {
    if (!a.D.heavy) { a.yaw = dampAng(a.yaw, w, k, dt); return; }
    const d = angDiff(a.yaw, w), m = a.D.boss ? 3.3 : 4.2; a.wy = damp(a.wy || 0, clamp(d * 5, -m, m), 9, dt); a.yaw += Math.abs(a.wy * dt) > Math.abs(d) ? d : a.wy * dt;
  }
  attack(a, dt) {
    const g = this.g, D = a.D, P = g.P; a.at += dt / D.atk * (a.hasted > 0 ? 1.3 : 1); if (!a.hit && a.at > .55) {
      a.hit = true; const dp = hyp(P.x - a.x, P.z - a.z); if (D.ranged) g.C.acid(a, a.st && !a.st.dead ? a.st.x : a.chase ? P.x + P.vx * .3 : a.tx, a.st && !a.st.dead ? a.st.z : a.chase ? P.z + P.vz * .3 : a.tz); else if (a.type === 'exploder') { this.kill(a, {}); return; } else {
        const fx = a.x + Math.sin(a.yaw) * a.r, fz = a.z + Math.cos(a.yaw) * a.r; if (a.st && !a.st.dead && g.S.edge(a.st, a.x, a.z) < a.r + .8) { g.S.damage(a.st, a.dmg * D.wall, a); } else if (a.core && hyp(a.x, a.z) < 3 + a.r + .8) g.S.hitCore(a.dmg * D.wall * .8, a); if (!P.dead && dp < a.r + 1.35 && Math.abs(angDiff(a.yaw, Math.atan2(P.x - a.x, P.z - a.z))) < 1.15) P.hurt(a.dmg, a.x, a.z, D.heavy, a); if (D.heavy && g.near2(a.x, a.z, 22)) { g.shake(.18, a.x, a.z); g.fx.dust(fx, a.y, fz, 6, 1.4); g.A.play3('thud', a.x, a.z, .6); } }
    }
    if (a.at >= 1) { a.at = 0; a.cd = rr(.1, .4); }
  }
  render(dt) { this.un.render(this.l, dt, this.g.R, this.g.viewR, this.g.P); }
  occ(o) { const f = this.g.R.focus; let n = 0; for (const a of this.l) { if (a.dead > .6 || n > 420) continue; const dx = a.x - f.x, dz = a.z - f.z; if (dx * dx + dz * dz > 1500) continue; n++; o.push(a.x, a.z, a.r * .62, a.r * .62, 0, 1, .62, .8); } }
  aura(a, dt) { // what an elite sheds as it moves
    const f = this.g.fx, s = a.s, x = a.x + rr(-.28, .28) * s, z = a.z + rr(-.22, .22) * s, y = a.y + rr(.5, 1.75) * s;
    if (a.elite === 1) { if (R() < dt * 11) f.p(x, y, z, a.vx * .4, rr(.6, 1.3), a.vz * .4, rr(.35, .6), rr(.09, .17) * s, [4.6, 1.8, .45], -1, T.FLAME, { grow: .2, drag: 1 }); if (R() < dt * 5) f.p(x, y, z, rr(-.4, .4), rr(1, 2.2), rr(-.4, .4), rr(.6, 1.3), .022, [6, 2.2, .4], -1, T.DOT, { drag: .6 }); if (R() < dt * 2.5) f.p(a.x, a.y + 1.8 * s, a.z, 0, .8, 0, rr(1, 1.6), .20 * s, [.09, .08, .075], .4, T.SMOKE, { grow: .5, drag: .8 }); }
    else if (a.elite === 2) { if (R() < dt * 7) f.p(x, y, z, rr(-.25, .25), rr(.1, .5), rr(-.25, .25), rr(1.2, 2.2), rr(.018, .034), [.5, 2.1, .25], -1, T.DOT, { drag: .5 }); if (R() < dt * 1.5) f.p(a.x, a.y + .5, a.z, rr(-.3, .3), .15, rr(-.3, .3), rr(1.2, 2), .26 * s, [.17, .24, .08], .24, T.SMOKE, { grow: .5, drag: 1 }); }
    else if (a.elite === 3) { if (R() < dt * 3.2) { const q = rr(0, TAU), p = new THREE.Vector3(x, y, z); f.bolt(p, new THREE.Vector3(a.x + Math.cos(q) * rr(.3, .8) * s, a.y + rr(.05, 1.6) * s, a.z + Math.sin(q) * rr(.3, .8) * s), [.8, 1.7, 4.2], .035, .09); f.light(a.x, a.z, 3.2, [.4, .8, 2], .10); } }
    else if (R() < dt * 6) f.p(x, a.y + rr(.1, 1.1) * s, z, rr(-.3, .3), rr(-.1, .25), rr(-.3, .3), rr(.8, 1.5), rr(.14, .26) * s, [.13, .008, .014], .42, T.SMOKE, { grow: .45, drag: 1.2 });
  }
  clear() { for (const a of this.l) { this.un.release(a); this.pool.push(a); } this.l.length = 0; this.boss = null; }
}
