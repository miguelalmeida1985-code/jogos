// Turns simulation events into light, particles, sound and camera motion.
import { DMG } from './config.js';
import * as THREE from 'three';
const cols = Object.fromEntries(Object.entries(DMG).map(([k, v]) => { const c = new THREE.Color(v.color); return [k, [c.r * 1.25, c.g * 1.25, c.b * 1.25]]; }));
const boss = (e) => e.d.boss;

export function playEvent(q, o) {
  const { sim, fx, tv, ev, world, cam, engine, lights, we, audio } = o, t = q.t, a = audio;
  const M = sim.map;
  switch (q.e) {
    case 'volt': { const f = [t.x, t.y + tv.m(t).top, t.z]; fx.volt(f, q.pts, q.lance, t.spec === 'B', t.level); if (t.w) { t.w.rec = 1; t.w.boost = 5; } a?.volt(t.x, t.z, q.lance || t.spec === 'B'); if (q.lance) cam.shake(.1); break; }
    case 'ember': { if (t.w) t.w.rec = 1.15; const m = tv.muzzle(t); fx.glow(...m, 1.8, [6, 3, .9], .16); fx.part(...m, 0, 0, 0, .15, [6, 3, 1], 0, 1, 2.2, 4); fx.smoke(...m, 4, .5, [.05, .05, .06], .5, 1, 1.2, .3); fx.sparks(...m, 10, [5, 2, .5], 7, .4, .04, 8, .6); fx.smoke(t.x, t.y + .4, t.z, 4, .5, [.05, .05, .07], .3, .7, .3, 1.3); lights.flash(...m, 8, 0xff8a3a, 6, .25); a?.cannon(t.x, t.z, t.level); break; }
    case 'boom': fx.boom(q.x, q.y, q.z, q.r, M.height(q.x, q.z), q.small, q.burn); a?.boom(q.x, q.z, q.r); if (!q.small && q.r > 2.8) { cam.shake(q.r * .035); engine.shock(q.x, q.y, q.z, .28); } break;
    case 'cryo': if (t.w) t.w.rec = 1; fx.glow(t.x, t.y + tv.m(t).top, t.z, 1.1, [1, 2.2, 3.8], .2); a?.cryo(t.x, t.z, q.freeze); break;
    case 'frost': fx.frost(q.x, q.y, q.z, q.r, q.freeze, M.height(q.x, q.z)); a?.ice(q.x, q.z, q.freeze); break;
    case 'aura': { const c = [.5, 1.2, 2.2]; if (t.w) t.w.rec = .6; fx.decal(t.x, t.y, t.z, q.r * .35, q.r, .95, 0, [.3, .75, 1.4]); for (let i = 0; i < fx.count(5); i++) { const g = Math.random() * 6.28, d = Math.random() * q.r; fx.part(t.x + Math.cos(g) * d, t.y + .3 + Math.random() * 1.2, t.z + Math.sin(g) * d, -Math.sin(g) * 2.6, .5, Math.cos(g) * 2.6, 1, c, 0, .09, .03, 4, 0, .6); } break; }
    case 'void': { if (t.w) t.w.rec = 1; const f = [t.x, t.y + tv.m(t).top, t.z]; fx.tether(f, [q.en.x, q.en.y + q.en.d.h * .5, q.en.z], 1 + (t.souls || 0) * .5); for (const e of q.list) if (e !== q.en) fx.tether([q.en.x, q.en.y + .8, q.en.z], [e.x, e.y + e.d.h * .5, e.z], .5); a?.voidShot(t.x, t.z); break; }
    case 'soul': { const e = q.en, f = [t.x, t.y + tv.m(t).top, t.z], T = .7; fx.part(e.x, e.y + .8, e.z, (f[0] - e.x) / T, (f[1] - e.y - .8) / T, (f[2] - e.z) / T, T, [2, .6, 3.4], 0, .16, .07, 0); break; }
    case 'nova': fx.decal(t.x, t.y, t.z, .5, q.r, .7, 0, [2.2, .5, 3.6]); fx.decal(t.x, t.y, t.z, .5, q.r * .8, .9, 4, [1.6, .4, 2.8]); fx.glow(t.x, t.y + 2, t.z, 3, [2.4, .7, 4.4], .4); lights.flash(t.x, t.y + 2, t.z, q.r * 2, 0xa050ff, 8, .5); engine.shock(t.x, t.y + 1, t.z, .4); cam.shake(.16); a?.nova(t.x, t.z); break;
    case 'well': fx.decal(q.x, q.y, q.z, 1, q.r, q.T, 5, [1.2, .35, 2.6], .8); lights.flash(q.x, q.y + 1.4, q.z, 9, 0x8a4dff, 4, q.T); a?.nova(q.x, q.z, .6); break;
    case 'charge': { const m = tv.muzzle(t); for (let i = 0; i < fx.count(14); i++) { const u = Math.random() * 6.28, v = Math.random() * 2 - 1, d = 1.5, T = q.T * .95, x = Math.cos(u) * d, y = v * d, z = Math.sin(u) * d; fx.part(m[0] + x, m[1] + y, m[2] + z, -x / T, -y / T, -z / T, T, [4, 2.6, .8], 0, .08, .03, 0); } a?.charge(t.x, t.z, q.T); break; }
    case 'dawn': { if (t.w) t.w.rec = 1; fx.dawn(tv.muzzle(t), q.to, q.w, t.level); a?.beam(t.x, t.z, t.level); if (t.level > 2) { cam.shake(.1); engine.shock(...q.to, .12); } break; }
    case 'refract': fx.seg(q.a, q.b, [4, 2.6, 1], .22, .3, 1, 0, 2); fx.glow(...q.b, 1.2, [4, 2.8, 1.2], .25); break;
    case 'hold': a?.charge(t.x, t.z, .3); break;
    case 'magma': fx.decal(q.x, q.y, q.z, q.r * .7, q.r * 1.15, q.T, 3, [2.4, .8, .15], .95); lights.flash(q.x, q.y + .8, q.z, q.r * 3, 0xff6a20, 3.4, q.T); break;
    case 'hit': { const e = q.en; if (e.w) e.w.flash = Math.min(1, e.w.flash + (q.dot ? .12 : q.crit ? 1 : .7)); const n = e.num ??= { v: 0, t: 0, c: 0, ty: q.type }; n.v += q.v; n.c ||= q.crit; if (!q.dot) n.ty = q.type; n.now ||= q.crit; break; }
    case 'unshield': fx.sparks(q.en.x, q.en.y + 1, q.en.z, 14, [.6, 3, 2.6], 5, .5, .05, 4, .8); a?.ice(q.en.x, q.en.z); break;
    case 'heal': fx.part(q.en.x, q.en.y + q.en.d.h, q.en.z, 0, 1.2, 0, .8, [2.4, 2, .6], 0, .3, .1, 4); break;
    case 'chant': fx.decal(q.en.x, q.en.y, q.en.z, .5, q.r, .9, 4, [1.6, 1.25, .35]); a?.chant(q.en.x, q.en.z); break;
    case 'ward': fx.decal(q.en.x, q.en.y, q.en.z, .5, q.r, .8, 0, [.5, 2.6, 1.9]); fx.decal(q.en.x, q.en.y, q.en.z, .5, q.r, .9, 4, [.25, 1.4, 1]); a?.chant(q.en.x, q.en.z, .7); break;
    case 'phase': { const e = q.en, c = e.d.tint ? [3, .6, 1.3] : [.6, 1.8, 3]; fx.glow(e.x, e.y + 1, e.z, 1.4, c, .25); for (let i = 0; i < fx.count(8); i++) fx.part(e.x + Math.random() - .5, e.y + Math.random() * 2, e.z + Math.random() - .5, -e.tx * 2, .4, -e.tz * 2, .6, c, 0, .16, .02, 0); a?.phase(e.x, e.z); break; }
    case 'stun': if (q.void && q.from) fx.tether([q.from.x, q.from.y + 1.4, q.from.z], [t.x, t.y + tv.m(t).top, t.z], .8); fx.arc([t.x - .8, t.y + .6, t.z], [t.x + .5, t.y + tv.m(t).top, t.z + .4], [3.4, .7, 1.4], .1, .3, .3, 2); a?.stun(t.x, t.z); break;
    case 'echo': fx.decal(t.x, t.y, t.z, .4, 1.9, .4, 0, [2.8, 2.4, 3.4]); break;
    case 'thermal': fx.part(q.en.x, q.en.y + .8, q.en.z, 0, 0, 0, .25, [4, 4, 5], 0, .8, 2, 4); break;
    case 'shatter': for (let i = 0; i < fx.count(14); i++) { const g = Math.random() * 6.28, s = 1.5 + Math.random() * 5; fx.chunk(q.en.x, q.en.y + .8, q.en.z, Math.cos(g) * s, 2 + Math.random() * 5, Math.sin(g) * s, 1, [.4, .75, 1.1], .8, .05 + Math.random() * .12, q.en.y); } fx.decal(q.en.x, q.en.y, q.en.z, .3, 2.6, .4, 0, [1, 2.2, 3.6]); a?.ice(q.en.x, q.en.z, true); break;
    case 'kill': { const e = q.en; flushNumber(e, fx, true); fx.death(e, q.type); ev.kill(e); fx.coins(e.x, e.y, e.z, Math.ceil(q.g / 4)); if (boss(e)) { fx.bossDeath(e); cam.shake(1); engine.ab += .8; engine.shock(e.x, e.y + 3, e.z, 1); we.strike('near', { x: e.x, y: e.y, z: e.z }); a?.bossDeath(); o.slow?.(); } else a?.death(e.x, e.z, e.d.rig); break; }
    case 'spawn': if (!q.parent) { world.portalK = Math.min(1.4, world.portalK + (boss(q.en) ? 1.4 : .35)); a?.spawn(q.en.x, q.en.z); } break;
    case 'leak': { const B = world.beaconPos, e = q.en; world.shieldK = 1.6; engine.hurt = Math.min(1, engine.hurt + .35 + q.n * .08); cam.shake(.3 + q.n * .05); fx.decal(B.x, B.y, B.z, 1, 7, .7, 0, [3.6, .5, .6]); fx.boom(e.x, e.y + .5, e.z, 1.8, e.y, true); lights.flash(B.x, B.y + 5, B.z, 22, 0xff2a3a, 7, .6); a?.leak(); break; }
    case 'windup': a?.growl(q.en.x, q.en.z); break;
    case 'roar': cam.shake(.5); engine.ab += .4; fx.decal(q.en.x, q.en.y, q.en.z, 1, 9, 1, 0, [3, .6, 2.4]); engine.shock(q.en.x, q.en.y + 4, q.en.z, .7); a?.roar(); break;
    case 'stomp': { const e = q.en; cam.shake(.7); engine.shock(e.x, e.y, e.z, .7); for (const [d, k] of [[0, 1], [.12, .8]]) fx.decal(e.x, e.y, e.z, .8, q.r * k, .8, 0, [3.4, .8, 1.6], 0, d); fx.smoke(e.x, e.y + .2, e.z, 16, 1.2, [.06, .05, .08], .5, 1.3, .6, 3); for (let i = 0; i < 24; i++) { const g = Math.random() * 6.28, s = 3 + Math.random() * 6; fx.chunk(e.x + Math.cos(g), e.y + .2, e.z + Math.sin(g), Math.cos(g) * s, 3 + Math.random() * 6, Math.sin(g) * s, 1.4, [.1, .09, .13], i % 3 ? 0 : .8, .08 + Math.random() * .16, e.y); } a?.stomp(); break; }
    case 'smite': fx.skyBolt([t.x + 4, 80, t.z - 4], [t.x, t.y + 1, t.z], .4, 1.2); lights.flash(t.x, t.y + 3, t.z, 12, 0xff4060, 8, .5); cam.shake(.35); a?.thunder(1, 0, t.x); break;
    case 'boss': { cam.shake(.8); engine.ab += .6; world.portalK = 2.2; we.boss = 1; const P = sim.map.portal; engine.shock(P.x, P.y + 3, P.z, 1); fx.decal(P.x, P.y, P.z, 1, 11, 1.3, 0, [3.4, .5, 2]); lights.flash(P.x, P.y + 4, P.z, 26, 0xff3a8a, 10, 2); we.strike('near', { x: P.x, y: P.y + 5, z: P.z }); a?.bossIntro(); break; }
    case 'build': if (t.w) t.w.mat = 0; fx.build(t.x, t.y, t.z, col0(t)); a?.build(t.x, t.z); break;
    case 'upgrade': if (t.w) { t.w.flash = 2.2; t.w.boost = 9; } fx.upgrade(t.x, t.y, t.z, col0(t), tv.m(t).h); cam.shake(t.level > 2 ? .22 : .1); if (t.level > 2) engine.shock(t.x, t.y + 2, t.z, .4); a?.upgrade(t.x, t.z, t.level); break;
    case 'sell': fx.smoke(t.x, t.y + .5, t.z, 9, .8, [.07, .07, .09], .5, 1, 1.2, .9); fx.coins(t.x, t.y + 1, t.z, 6); fx.decal(t.x, t.y, t.z, .3, 2, .5, 0, [2.6, 1.9, .6]); a?.sell(); break;
    case 'wrath': { fx.skyBolt([q.x + 3, 90, q.z - 5], [q.x, q.y, q.z], .75, 2); for (let i = 0; i < 4; i++) { const g = i * 1.57 + Math.random(); fx.arc([q.x, q.y + .4, q.z], [q.x + Math.cos(g) * q.r, q.y + .3, q.z + Math.sin(g) * q.r], [1.6, 3, 5.4], .22, .4, .25, 2, .06 * i); } fx.glow(q.x, q.y + 1, q.z, 5, [3, 4.4, 7], .3); fx.decal(q.x, q.y, q.z, .5, q.r * 1.5, .7, 0, [2, 3.4, 5.4]); fx.decal(q.x, q.y, q.z, q.r * .8, q.r, 7, 1, [.05, .06, .1], .85); fx.sparks(q.x, q.y + .5, q.z, 40, [2, 3.4, 5], 13, .7, .05, 12, 1, q.y); for (let i = 0; i < 14; i++) { const g = Math.random() * 6.28, s = 2 + Math.random() * 6; fx.chunk(q.x, q.y + .2, q.z, Math.cos(g) * s, 4 + Math.random() * 7, Math.sin(g) * s, 1.4, [.1, .1, .14], .4, .08 + Math.random() * .14, q.y); } cam.shake(.6); engine.ab += .5; engine.shock(q.x, q.y, q.z, .8); we.strike('near', q); lights.flash(q.x, q.y + 2, q.z, 18, 0x9ad0ff, 12, .6); break; }
    case 'phoenix': { const B = world.beaconPos; fx.bossDeath({ x: B.x, y: B.y, z: B.z, d: { boss: 1 } }); for (let i = 0; i < 4; i++) fx.decal(B.x, B.y, B.z, 2, 14 + i * 10, 1.4, 0, [5, 2.2, .5], 0, i * .13); cam.shake(1); lights.flash(B.x, B.y + 5, B.z, 60, 0xff9a3a, 12, 1.6); a?.bossDeath(); break; }
    case 'wave': world.portalK = 1; a?.wave(q.def.boss); break;
    case 'clear': { const B = world.beaconPos; world.shieldK = 1; for (let i = 0; i < 3; i++) fx.decal(B.x, B.y, B.z, 2, 9 + i * 5, 1.3, 0, [.6, 2, 3.2], 0, i * .16); lights.flash(B.x, B.y + 6, B.z, 34, 0x7fe0ff, 6, 1.2); a?.clear(); if (q.boss) we.boss = 0; break; }
    default: break;
  }
}
const COL = { volt: 0x55d8ff, ember: 0xff7a2a, cryo: 0x8fd0ff, void: 0x9a4dff, dawn: 0xffcf5a };
const col0 = (t) => COL[t.type];

// Damage is gathered for a moment so that rapid hits read as one number.
export function flushNumber(e, fx, force) {
  const n = e.num; if (!n || n.v < 1) return; if (!force && !n.now && n.t < .38) return;
  const big = Math.min(1.7, .72 + Math.log10(n.v + 1) * .2); fx.number(e.x, e.y + e.d.h * .8 + .3, e.z, n.v, n.c ? [1.6, 1.25, .5] : cols[n.ty], big * (n.c ? 1.3 : 1), n.c); n.v = 0; n.t = 0; n.c = false; n.now = false;
}

// Continuous effects that depend on current state rather than on single events.
export function playState(o, dt) {
  const { sim, fx, tv, lights } = o, R = Math.random;
  for (const e of sim.enemies) {
    if (e.num) { e.num.t += dt; flushNumber(e, fx); } const h = e.d.h;
    if (e.markT > 0 && R() < dt * 9) { const a = R() * 6.28; fx.part(e.x + Math.cos(a) * .6, e.y + R() * h, e.z + Math.sin(a) * .6, -Math.sin(a) * .8, .8, Math.cos(a) * .8, .7, [1.3, .35, 2.6], 0, .11, .02, 0); }
    if (e.burnT > 0 && R() < dt * 16) fx.part(e.x + (R() - .5) * .8, e.y + R() * h * .6, e.z + (R() - .5) * .8, 0, 2, 0, .5, [4, 1.3, .25], .3, .2, .05, 5, 0, .5);
    if (e.frozen > 0 && R() < dt * 7) fx.part(e.x + (R() - .5), e.y + R() * h, e.z + (R() - .5), 0, .3, 0, .6, [1.6, 2.6, 4], 0, .16, .04, 4);
    if (e.d.rig === 'wraith' && R() < dt * 11) fx.part(e.x + (R() - .5) * .5, e.y + .3 + R(), e.z + (R() - .5) * .5, -e.tx * .5, .2, -e.tz * .5, .9, e.d.tint ? [1.1, .16, .45] : [.16, .5, .95], 0, .26, .05, 0);
    if (e.stun > 0 && R() < dt * 14) fx.arc([e.x - .4, e.y + R() * h, e.z], [e.x + .4, e.y + R() * h, e.z + R() * .5], [.8, 2, 4], .05, .1, .4, 0);
    if (e.d.boss) { lights.add(e.x, e.y + e.d.h * .5, e.z, 13, e.type === 'ysmere' ? .4 : 2.6, e.type === 'ysmere' ? 2.4 : .5, 1.7, 4); if (R() < dt * 30) { const a = R() * 6.28, r = 1 + R() * 1.6; fx.part(e.x + Math.cos(a) * r, e.y + R() * h, e.z + Math.sin(a) * r, 0, 1 + R() * 2, 0, 1.2, e.type === 'ysmere' ? [.3, 2, 1.7] : [2.4, .4, 1.4], 0, .13, .02, 3); } if (e.act > .6 && e.actKind === 0) for (let i = 0; i < 2; i++) { const a = R() * 6.28; fx.part(e.x + Math.cos(a) * 5, e.y + .3, e.z + Math.sin(a) * 5, -Math.cos(a) * 7, .8, -Math.sin(a) * 7, .6, [3, .6, 1.4], 0, .12, .03, 0); } }
  }
  for (const p of sim.shots) {
    if (p.t < 0) continue; const n = Math.max(1, Math.round(dt * 60));
    if (p.kind === 'shell') { const s = p.big ? 1.7 : 1; fx.glow(p.x, p.y, p.z, .75 * s, [5, 2.2, .5], .06); fx.part(p.x, p.y, p.z, 0, 0, 0, .05, [6, 4, 2], 0, .3 * s, .3 * s, 3); for (let i = 0; i < n; i++) { fx.part(p.x + (R() - .5) * .15, p.y, p.z + (R() - .5) * .15, (R() - .5) * .6, .4, (R() - .5) * .6, .42, [3.6, 1.1, .2], .4, .24 * s, .07, 5); if (R() < .5) fx.part(p.x, p.y, p.z, (R() - .5) * .4, .5, (R() - .5) * .4, .9, [.05, .05, .06], .4, .14 * s, .5 * s, 2); } lights.add(p.x, p.y, p.z, 6 * s, 3.2, 1.3, .35, 1.5); }
    else { fx.glow(p.x, p.y, p.z, p.freeze ? 1 : .62, [1.2, 2.6, 4.6], .06); fx.part(p.x, p.y, p.z, 0, 0, 0, .06, [3, 4, 5], 0, p.freeze ? .7 : .42, .3, 4); for (let i = 0; i < n; i++) fx.part(p.x + (R() - .5) * .2, p.y + (R() - .5) * .2, p.z + (R() - .5) * .2, (R() - .5) * .7, (R() - .5) * .7, (R() - .5) * .7, .5, [.6, 1.6, 3], 0, .13, .02, i % 2 ? 0 : 3); lights.add(p.x, p.y, p.z, 5, .7, 1.7, 3, 1.3); }
  }
  for (const t of sim.towers) {
    const h = t.hold; if (h && !h.en.dead) { const f = tv.muzzle(t), e = h.en, to = [e.x, e.y + e.d.h * .5, e.z], k = h.k || 0, w = (.16 + k * .3) * (t.level > 2 ? 1.35 : 1); fx.seg(f, to, [3.4 + k * 2.4, 2 + k * .6, .5], w * 1.5, .055, 1, 0, 4, 0, .4); fx.glow(...to, .8 + k * 1.2, [4.6, 2.8 - k * .8, .7], .07); fx.glow(...f, .8, [4, 2.6, .9], .06); if (R() < dt * 40) fx.sparks(...to, 2 + k * 3, [5, 2.8, .7], 6, .45, .04, 10, .9); lights.add(...to, 7, 3 + k * 3, 1.7 + k, .5, 2); }
    if (t.stun > 0 && R() < dt * 8) { const T = tv.m(t).top; fx.arc([t.x + (R() - .5), t.y + R() * T, t.z + (R() - .5)], [t.x + (R() - .5), t.y + R() * T, t.z + (R() - .5)], [2.4, .5, 1.1], .05, .12, .4, 0); }
  }
  for (const z of sim.zones) if (z.kind === 'well') { for (let i = 0; i < 2; i++) { const a = R() * 6.28, r = z.r; fx.part(z.x + Math.cos(a) * r, z.y + R() * 1.5, z.z + Math.sin(a) * r, -Math.cos(a) * 4 - Math.sin(a) * 3, 0, -Math.sin(a) * 4 + Math.cos(a) * 3, .7, [1.4, .4, 2.8], 0, .12, .03, 0); } } else if (R() < dt * 14) { const a = R() * 6.28, r = R() * z.r; fx.part(z.x + Math.cos(a) * r, z.y + .1, z.z + Math.sin(a) * r, 0, 1.6, 0, .8, [3.6, 1.1, .2], .2, .2, .05, 5); }
}
