// Tower models. Each level and specialization is its own silhouette, animated by joints and by tower state.
import * as THREE from 'three';
import { Rig, box, cyl, cone, ball, orb, torus, lathe, slab, crystal, gem, rock, limb, petal } from './rig.js';
import { J, RigBatch } from './materials.js';
import { TOWERS } from './config.js';
import { TAU, damp, angDiff, clamp, lerp } from './util.js';

const ST = 0x3b4256, ST2 = 0x4d5670, IRON = 0x2a3042, STEEL = 0x5b6684, BRASS = 0xa07a3c, GOLD = 0xd9a94a;
const ring = (n, f) => { for (let i = 0; i < n; i++) f(i / n * TAU, i); };

function plinth(R, r, lvl, glow) { // foundation reaches below ground so slopes never show a gap
  R.add(cyl(r * 1.02, r * 1.12, 1.4, 8), { p: [0, -.52, 0], c: ST, r: .6 }); R.add(cyl(r * .86, r * 1.0, .24, 8), { p: [0, .28, 0], c: ST2, r: .5 });
  ring(4, (a) => R.add(slab(.36, .5, .36, .06), { p: [Math.cos(a + .785) * r * .98, .2, Math.sin(a + .785) * r * .98], e: [0, -a - .785, 0], c: lvl > 1 ? IRON : ST2, m: lvl > 1 ? .6 : 0, r: .45 }));
  ring(8, (a) => R.add(box(.05, .05, .34), { p: [Math.sin(a) * r * .74, .41, Math.cos(a) * r * .74], e: [0, a, 0], c: glow, g: 1 + lvl * .5 }));
  if (lvl > 2) ring(4, (a) => R.add(crystal(.09, .55), { p: [Math.cos(a) * r * .98, .3, Math.sin(a) * r * .98], e: [Math.sin(a) * .3, 0, -Math.cos(a) * .3], c: glow, g: 1.8, r: .15 }));
}

const BUILD = {
  volt(L, S) {
    const R = new Rig(), C = S === 'B' ? 0x9a8cff : 0x4fd2ff, h = [2.5, 3.1, 3.9][L - 1], cy = h + .75; plinth(R, 1, L, C);
    R.add(lathe([[.62, .35], [.5, .7], [.26, 1.1], [.2, h * .7], [.3, h * .82], [.16, h * .9], [.1, h]], 8), { c: IRON, m: .75, r: .32 }); for (let y = 1; y < h * .72; y += .32) R.add(torus(.27, .045, 14, 5), { p: [0, y, 0], e: [1.57, 0, 0], c: BRASS, m: .9, r: .28 });
    const n = L === 1 ? 3 : 4, pr = .82; ring(n, (a) => { const c = Math.cos(a), s = Math.sin(a), P = (r, y, t) => [c * r, y, s * r, t]; R.add(limb([P(pr, .3, .16), P(.72, h * .4, .12), P(.58, h * .75, .09), P(.86, h + .25, .06), P(.6, h + (S === 'B' ? 1.6 : 1.15), .015)], 5), { c: L > 2 ? STEEL : ST2, m: .6, r: .35 }); R.add(limb([P(pr + .15, .6, .03), P(.84, h * .4, .03), P(.68, h * .74, .025)], 4), { c: C, g: 2 }); });
    const bob = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .08, 1.8), sp = R.joint(J.SPIN, [0, cy, 0], [0, 1, 0], 0, 1), pu = R.joint(J.PULSE, [0, cy, 0], [0, 1, 0], .05, 5, 0, .5), cr = .24 + L * .055;
    R.add(gem(cr, cr * 1.9), { p: [0, cy, 0], c: 0xb8f0ff, g: 3.2, r: .08, j: [sp, pu, bob] }); R.add(orb(cr * .75, 10, 8), { p: [0, cy, 0], c: C, g: 4, j: [pu, bob], smooth: true });
    R.add(torus(.62, .035, 32, 5), { p: [0, cy, 0], e: [1.57, 0, 0], c: C, g: 2, j: [R.joint(J.SPIN, [0, cy, 0], [1, 0, .4], 0, 1.3), bob] });
    if (L > 1) { R.add(torus(.8, .05, 32, 5, TAU * .86), { p: [0, cy, 0], e: [1.57, 0, 0], c: BRASS, m: .9, r: .25, j: [R.joint(J.SPIN, [0, cy, 0], [.3, 0, 1], 0, -1), bob] }); }
    if (S === 'A') { const k = L > 2 ? 6 : 3, o = R.joint(J.SPIN, [0, cy, 0], [0, 1, 0], 0, -.7); ring(k, (a) => { R.add(gem(.09, .24), { p: [Math.cos(a) * 1.15, cy + Math.sin(a * 2) * .22, Math.sin(a) * 1.15], c: 0xa8f4ff, g: 3.4, j: [o, bob] }); }); if (L > 2) R.add(torus(1.15, .028, 48, 4), { p: [0, cy, 0], e: [1.57, 0, 0], c: C, g: 2.2, j: [o, bob] }); }
    if (S === 'B') { R.add(crystal(.12, .9 + L * .25), { p: [0, cy + .35, 0], c: 0xe0d8ff, g: 3, j: bob }); ring(2 + L, (a) => R.add(cone(.07, .5, 4), { p: [Math.cos(a) * .55, cy - .55, Math.sin(a) * .55], e: [Math.sin(a) * 2.2, 0, -Math.cos(a) * 2.2], c: BRASS, m: .9, r: .25, j: sp })); if (L > 2) for (let i = 0; i < 3; i++) R.add(torus(.5 - i * .1, .05, 24, 5), { p: [0, cy + 1 + i * .22, 0], e: [1.57, 0, 0], c: C, g: 2.6, j: [R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .06, 3, i * 1.5)] }); }
    return { R, top: cy, h: cy + .8 };
  },
  ember(L, S) {
    const R = new Rig(), C = 0xff6a1e, y = [1.35, 1.5, 1.7][L - 1], k = [1, 1.12, S === 'B' ? 1.42 : 1.25][L - 1]; plinth(R, 1.08, L, C);
    const yaw = R.joint(J.YAW, [0, 0, 0], [0, 1, 0]), pit = R.joint(J.PITCH, [0, y, 0], [1, 0, 0], -1), rec = R.joint(J.RECOIL, [0, 0, 0], [0, 0, -1], .42 * k), gear = R.joint(J.SPIN, [0, .62, 0], [0, 1, 0], 0, .4);
    R.add(cyl(.86, .95, .3, 12), { p: [0, .55, 0], c: IRON, m: .7, r: .4, j: gear }); ring(12, (a) => R.add(box(.16, .26, .2), { p: [Math.cos(a) * .95, .55, Math.sin(a) * .95], e: [0, -a, 0], c: BRASS, m: .85, r: .35, j: gear })); ring(10, (a) => R.add(box(.05, .2, .2), { p: [Math.cos(a) * .72, .82, Math.sin(a) * .72], e: [0, -a, 0], c: C, g: 2, j: gear })); R.add(cyl(.62, .74, .32, 10), { p: [0, .84, 0], c: IRON, m: .7, r: .4, j: yaw });
    for (const s of [-1, 1]) { R.add(slab(.26, y * .95, .95, .08), { p: [s * .62 * k, .55 + y * .42, -.05], c: ST2, m: .4, r: .42, j: yaw }); R.add(cyl(.27, .27, .18, 10), { p: [s * .78 * k, y, 0], e: [0, 0, 1.57], c: BRASS, m: .9, r: .3, j: yaw }); R.add(cyl(.1, .1, .22, 8), { p: [s * .82 * k, y, 0], e: [0, 0, 1.57], c: C, g: 2.4, j: yaw }); R.add(limb([[s * .55 * k, .75, -.7, .12], [s * .5 * k, 1.3, -.95, .1], [s * .42 * k, 1.9, -.88, .07]], 5), { c: IRON, m: .7, j: yaw }); R.add(cyl(.09, .11, .3, 6), { p: [s * .42 * k, 2, -.88], c: 0x15161c, j: yaw }); }
    const J3 = [rec, pit, yaw], cv = (r1, r2, len, z, o) => R.add(cyl(r1 * k, r2 * k, len * k, 10), { p: [0, y, z * k], e: [1.57, 0, 0], j: J3, ...o });
    R.add(orb(.52 * k, 10, 8), { p: [0, y, -.35 * k], s: [1, 1, 1.05], c: IRON, m: .75, r: .35, j: J3 });
    const barrel = (dx, dy, r, len) => { R.add(cyl(r * .92, r * 1.2, len, 10), { p: [dx, y + dy, len / 2], e: [1.57, 0, 0], c: 0x343b50, m: .8, r: .32, j: J3 }); for (let i = 0; i < 3; i++) R.add(torus(r * 1.16, r * .17, 14, 5), { p: [dx, y + dy, .2 + i * len * .3], c: BRASS, m: .9, r: .28, j: J3 }); R.add(cyl(r * 1.3, r * 1.05, .24, 10), { p: [dx, y + dy, len], e: [1.57, 0, 0], c: IRON, m: .8, r: .3, j: J3 }); R.add(cyl(r * .86, r * .86, .02, 10), { p: [dx, y + dy, len + .125], e: [1.57, 0, 0], c: 0x050304, j: J3 }); R.add(cyl(r * .5, r * .5, .02, 10), { p: [dx, y + dy, len + .14], e: [1.57, 0, 0], c: 0xff5a14, g: 1.5, j: J3 }); for (const s of [-1, 1]) R.add(box(.05, .05, len * .6), { p: [dx + s * r * 1.12, y + dy, len * .5], c: C, g: 1.6 + L * .4, j: J3 }); };
    let L2 = 1.55; if (S === 'A') { const n = L > 2 ? 5 : 3; ring(n, (a) => barrel(Math.sin(a) * .34 * k, Math.cos(a) * .34 * k, .17 * k, 1.35 * k)); R.add(cyl(.62 * k, .7 * k, .4, 10), { p: [0, y, .1], e: [1.57, 0, 0], c: IRON, m: .75, r: .35, j: J3 }); L2 = 1.4 * k; } else { barrel(0, 0, (L === 1 ? .36 : .48) * (L > 2 ? 1.22 : 1), (L === 1 ? 1.55 : 1.8) * (L > 2 ? 1.12 : 1)); L2 = (L === 1 ? 1.55 : 1.8) * (L > 2 ? 1.12 : 1); }
    if (S === 'B') { ring(6, (a) => R.add(petal(.16, .8, .3, .06, 4), { p: [Math.cos(a) * .55 * k, y + Math.sin(a) * .55 * k, -.4], e: [1.3, 0, a - 1.57, ], c: BRASS, m: .85, r: .3, j: J3 })); if (L > 2) { R.add(torus(1.35, .07, 36, 5, TAU * .8), { p: [0, .95, 0], e: [1.57, 0, 0], c: C, g: 2.4, j: R.joint(J.SPIN, [0, .95, 0], [0, 1, 0], 0, .8) }); } }
    for (let i = 0; i < L; i++) R.add(orb(.12, 8, 6), { p: [0, y + .42 * k, -.7 * k + i * .24], c: 0xffb050, g: 3, j: J3 });
    return { R, top: y, muzzle: L2 + .1, h: y + 1.1 };
  },
  cryo(L, S) {
    const R = new Rig(), C = 0x7fc8ff, h = [1.8, 2.15, 2.6][L - 1], y = h + .45; plinth(R, .95, L, C); const sway = R.joint(J.SWAY, [0, .3, 0], [.7, 0, .7], .045, 1.2);
    R.add(limb([[0, .3, 0, .34], [.1, h * .35, .05, .22], [-.06, h * .7, -.04, .18], [0, h, 0, .26]], 7), { c: 0x2b5a78, r: .3, g: .08, j: sway }); ring(3 + L, (a, i) => R.add(limb([[Math.cos(a) * .25, .35, Math.sin(a) * .25, .12], [Math.cos(a) * .72, .62, Math.sin(a) * .72, .08], [Math.cos(a) * 1.1, .3, Math.sin(a) * 1.1, .05], [Math.cos(a) * 1.32, -.1, Math.sin(a) * 1.32, .01]], 5), { c: 0x1f4a66, r: .35 })); ring(3, (a) => R.add(crystal(.08, .5 + L * .1), { p: [Math.cos(a) * .55, .45, Math.sin(a) * .55], e: [Math.sin(a) * .6, 0, -Math.cos(a) * .6], c: C, g: 1.4, r: .1 }));
    const pu = R.joint(J.PULSE, [0, y, 0], [0, 1, 0], .07, 2.4, 0, .4), np = 5 + (L > 1 ? 1 : 0), open = S === 'B' ? .95 : .55, sc = .8 + L * .16;
    ring(np, (a, i) => { const j = R.joint(J.SWING + 0, [Math.sin(a) * .14, h, Math.cos(a) * .14], [Math.cos(a), 0, -Math.sin(a)], .13, 1.6, i * 1.1); R.add(petal(.27 * sc, 1.12 * sc, .32, .05, 6), { p: [Math.sin(a) * .16, h, Math.cos(a) * .16], e: [open, a, 0, ], c: i % 2 ? 0x9adfff : 0x5aaef0, g: .75, r: .1, j: [j, sway] }); });
    if (L > 1) ring(np, (a, i) => R.add(petal(.2 * sc, .85 * sc, .5, .04, 5), { p: [Math.sin(a + .5) * .14, h - .1, Math.cos(a + .5) * .14], e: [open + .55, a + .5, 0], c: 0x3f7fd8, g: .55, r: .12, j: [sway] }));
    R.add(ball(.24 * sc, 1), { p: [0, y, 0], c: 0xe4f8ff, g: 2.6, r: .05, j: [R.joint(J.SPIN, [0, y, 0], [.3, 1, 0], 0, .6), pu, sway] });
    const o = R.joint(J.SPIN, [0, y, 0], [0, 1, 0], 0, .5); ring(2 + L * 2, (a, i) => R.add(gem(.05, .13), { p: [Math.cos(a) * (.9 + L * .08), y + Math.sin(i * 2.1) * .3, Math.sin(a) * (.9 + L * .08)], c: 0xd0f2ff, g: 2.4, j: o }));
    if (S === 'A') ring(L > 2 ? 7 : 4, (a, i) => R.add(crystal(.1, 1 + (i % 2) * .4 + (L > 2 ? .4 : 0)), { p: [Math.cos(a) * .82, .3, Math.sin(a) * .82], e: [Math.sin(a) * .38, 0, -Math.cos(a) * .38], c: 0xb0e6ff, g: 1.3, r: .08 }));
    if (S === 'B') { R.add(torus(1.25, .04, 40, 5), { p: [0, y - .1, 0], e: [1.57, 0, 0], c: C, g: 1.8, j: R.joint(J.SPIN, [0, y - .1, 0], [.14, 1, .1], 0, .9) }); if (L > 2) R.add(torus(1.55, .035, 40, 5, TAU * .75), { p: [0, y + .15, 0], e: [1.57, 0, 0], c: 0xe0f6ff, g: 1.8, j: R.joint(J.SPIN, [0, y + .15, 0], [-.12, 1, .16], 0, -1.2) }); }
    return { R, top: y, h: y + 1 };
  },
  void(L, S) {
    const R = new Rig(), C = S === 'A' ? 0xd23aff : 0x8a4dff, y = [2.3, 2.7, 3.2][L - 1]; plinth(R, 1, L, C); const bob = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .1, 1.3);
    ring(3 + (L > 2 ? 1 : 0), (a) => { const c = Math.cos(a), s = Math.sin(a), P = (r, h, t) => [c * r, h, s * r, t]; R.add(limb([P(.85, .3, .2), P(1.12, y * .4, .17), P(1, y * .78, .12), P(.62, y * 1.02, .015)], 5), { c: 0x18131f, m: .3, r: .25 }); R.add(limb([P(1, .55, .03), P(1.27, y * .42, .035), P(1.1, y * .76, .02)], 4), { c: C, g: 2.2 }); });
    R.add(cone(.42, 1, 6), { p: [0, .85, 0], c: 0x1d1628, r: .3 }); R.add(gem(.13, .3), { p: [0, 1.5, 0], c: C, g: 2.6, j: bob });
    const pu = R.joint(J.PULSE, [0, y, 0], [0, 1, 0], .06, 3, 0, .45), r = .32 + L * .05; R.add(orb(r, 16, 12), { p: [0, y, 0], c: 0x020104, r: .15, j: [pu, bob], smooth: true }); R.add(torus(r * 1.28, .035, 32, 5), { p: [0, y, 0], e: [1.25, 0, 0], c: 0xe6b8ff, g: 3.4, j: [R.joint(J.SPIN, [0, y, 0], [0, 1, 0], 0, 1.1), bob] }); R.add(torus(r * 1.75, .05, 36, 5, TAU * .88), { p: [0, y, 0], e: [1.57, 0, 0], c: C, g: 2, j: [R.joint(J.SPIN, [0, y, 0], [1, .3, 0], 0, .8), bob] });
    if (L > 1) R.add(torus(r * 2.3, .06, 40, 5), { p: [0, y, 0], e: [1.57, 0, 0], c: 0x3a2c52, m: .9, r: .2, j: [R.joint(J.SPIN, [0, y, 0], [.2, .4, 1], 0, -.6), bob] });
    const fr = R.joint(J.SPIN, [0, y, 0], [0, 1, 0], 0, -.55), fr2 = R.joint(J.SPIN, [0, y, 0], [.3, 1, 0], 0, .4); ring(5 + L * 2, (a, i) => R.add(rock(.09 + (i % 3) * .045, i, 1.7, 0, .9), { p: [Math.cos(a) * (1 + (i % 2) * .3), y + Math.sin(i * 1.9) * .55, Math.sin(a) * (1 + (i % 2) * .3)], c: 0x15101c, m: .4, r: .2, j: [i % 2 ? fr : fr2, bob] }));
    if (S === 'A') { const sc = R.joint(J.SPIN, [0, y, 0], [0, 1, 0], 0, 1.4); ring(L > 2 ? 4 : 2, (a) => { const g = petal(.16, 1.25, 1, .03, 7); R.add(g, { p: [Math.cos(a) * .85, y - .2, Math.sin(a) * .85], e: [.2, -a, -.7], c: 0xf0c0ff, g: .9, m: .6, r: .15, j: [sc, bob] }); }); }
    if (S === 'B') { R.add(torus(r * 3.1, .025, 48, 4), { p: [0, y, 0], e: [1.57, 0, 0], c: C, g: 2.4, j: [R.joint(J.SPIN, [0, y, 0], [1, 0, 0], .0, .5), bob] }); if (L > 2) { R.add(torus(r * 3.5, .04, 48, 4, TAU * .8), { p: [0, y, 0], e: [1.57, 0, 0], c: 0xe6b8ff, g: 2, j: [R.joint(J.SPIN, [0, y, 0], [0, .3, 1], 0, -.7), bob] }); R.add(lathe([[.0, 0], [.55, .02], [.75, .1], [.8, .14], [.5, .08], [0, .06]], 24), { p: [0, y - .06, 0], c: C, g: 1.6, j: [R.joint(J.SPIN, [0, y, 0], [.25, 1, 0], 0, 2), bob] }); } }
    return { R, top: y, h: y + 1.1 };
  },
  dawn(L, S) {
    const R = new Rig(), C = 0xffc04a, y = [2.35, 2.7, 3.15][L - 1], k = [1, 1.12, 1.3][L - 1]; plinth(R, 1.12, L, C);
    R.add(cyl(.5, .8, y - .9, 8), { p: [0, .35 + (y - .9) / 2, 0], c: 0x5a5f72, m: .35, r: .4 }); ring(4, (a) => { a += .785; const c = Math.cos(a), s = Math.sin(a); R.add(limb([[c * 1.05, .2, s * 1.05, .2], [c * .85, y * .4, s * .85, .15], [c * .5, y * .72, s * .5, .1]], 5), { c: 0x8a8370, m: .5, r: .35 }); R.add(limb([[c * 1.2, .45, s * 1.2, .035], [c * 1, y * .4, s * 1, .035], [c * .6, y * .7, s * .6, .025]], 4), { c: C, g: 1.9 }); });
    const yaw = R.joint(J.YAW, [0, 0, 0], [0, 1, 0]), pit = R.joint(J.PITCH, [0, y, 0], [1, 0, 0], -1), rec = R.joint(J.RECOIL, [0, 0, 0], [0, 0, -1], .3 * k), J3 = [rec, pit, yaw]; const spin = R.joint(J.SPIN, [0, y, 0], [0, 0, 1], 0, 1.2), Js = [spin, pit, yaw];
    R.add(cyl(.62 * k, .7 * k, .22, 10), { p: [0, y - .52 * k, 0], c: GOLD, m: .9, r: .25, j: yaw }); for (const s of [-1, 1]) { R.add(slab(.18, .95 * k, .6, .06), { p: [s * .62 * k, y - .12, 0], c: 0x8a8370, m: .6, r: .3, j: yaw }); R.add(slab(.12, .34 * k, 1.5 * k, .04), { p: [s * .74 * k, y, .15 * k], c: GOLD, m: .9, r: .25, j: [pit, yaw] }); R.add(box(.05, .06, 1.2 * k), { p: [s * .81 * k, y, .2 * k], c: C, g: 2, j: [pit, yaw] }); }
    R.add(slab(.95 * k, .62 * k, .8 * k, .1), { p: [0, y, -.45 * k], c: 0x6d6a5e, m: .7, r: .3, j: [pit, yaw] }); R.add(orb(.3 * k, 14, 10), { p: [0, y + .3 * k, -.35 * k], c: 0xffd98a, g: 2.2, j: [R.joint(J.PULSE, [0, y + .3 * k, -.35 * k], [0, 1, 0], .05, 4, 0, .3), pit, yaw], smooth: true }); R.add(torus(.58 * k, .075, 28, 6), { p: [0, y, -.1], c: GOLD, m: .95, r: .2, j: Js });
    const n = S === 'B' ? 6 : S === 'A' ? 4 : 3, len = (S === 'A' ? 2.9 : 2.3) * k; ring(n, (a) => { const c = Math.cos(a), s = Math.sin(a), q = .3 * k; R.add(limb([[c * .46 * k, y + s * .46 * k, .15, .12 * k], [c * q * 1.25, y + s * q * 1.25, len * .55, .085 * k], [c * q * .72, y + s * q * .72, len, .025]], 5), { c: L > 2 ? GOLD : 0xb09a68, m: .9, r: .22, j: Js }); });
    for (let i = 0; i < 1 + L; i++) R.add(torus((.36 - i * .045) * k, .04, 24, 5), { p: [0, y, .45 * k + i * .42 * k], c: i % 2 ? GOLD : C, g: i % 2 ? 0 : 2.4, m: i % 2 ? .9 : 0, r: .25, j: J3 }); R.add(gem(.1 * k, .42 * k), { p: [0, y, .95 * k], e: [1.57, 0, 0], s: [1, 1, 1], c: 0xffdf90, g: 2.6, j: J3 });
    if (S) ring(L > 2 ? 12 : 8, (a) => R.add(cone(.06, .5 + (L > 2 ? .2 : 0), 4), { p: [Math.cos(a) * .92 * k, y + Math.sin(a) * .92 * k, -.35], e: [0, 0, a - 1.57], c: S === 'A' ? 0xfff0c0 : 0xffa040, g: 1.8, j: Js })); if (L > 2) R.add(torus(.92 * k, .05, 40, 5), { p: [0, y, -.35], c: GOLD, m: .95, r: .2, j: Js });
    return { R, top: y, muzzle: len + .1, h: y + 1.3 };
  },
};
export const vKey = (type, level, spec) => type + level + (level > 1 ? spec : '');
export function buildTower(type, level, spec) { const o = BUILD[type](level, spec); const g = o.R.build(); return { ...g, top: o.top, muzzle: o.muzzle || 0, h: o.h }; }

export class TowerView {
  constructor(scene) {
    this.scene = scene; this.b = {}; this.meta = {};
    for (const type of Object.keys(TOWERS)) for (const [l, s] of [[1, ''], [2, 'A'], [2, 'B'], [3, 'A'], [3, 'B']]) { const g = buildTower(type, l, s), k = vKey(type, l, s); const b = this.b[k] = new RigBatch(g, 48, 'tower'); this.meta[k] = { top: g.top, muzzle: g.muzzle, h: g.h }; scene.add(b.mesh); }
    const c = new THREE.Color(); this.col = {}; for (const [k, T] of Object.entries(TOWERS)) { c.set(T.color); this.col[k] = [c.r, c.g, c.b]; }
    this.ghosts = [];
  }
  m(t) { return this.meta[vKey(t.type, t.level, t.spec)]; }
  muzzle(t) { const m = this.m(t), v = t.w; if (!m.muzzle || !v) return [t.x, t.y + m.top, t.z]; const cp = Math.cos(v.pitch); return [t.x + Math.sin(v.yaw) * cp * m.muzzle, t.y + m.top + Math.sin(v.pitch) * m.muzzle, t.z + Math.cos(v.yaw) * cp * m.muzzle]; }
  update(sim, dt, lights, sel) {
    for (const k in this.b) this.b[k].begin(); const U0 = sim.time;
    for (const t of sim.towers) {
      const v = t.w ??= { yaw: t.aim || Math.random() * 6, pitch: .3, clock: Math.random() * 20, boost: 0, rec: 0, flash: 0, mat: 0, stun: 0, glow: 0 }; const m = this.m(t), c = this.col[t.type];
      v.mat = Math.min(1, v.mat + dt * 1.7); v.boost = damp(v.boost, t.hold ? 3 : t.charge > 0 ? 6 : 0, 5, dt); v.rec = damp(v.rec, 0, t.type === 'ember' ? 5 : 9, dt); v.flash = damp(v.flash, 0, 4, dt); v.stun = damp(v.stun, t.stun > 0 ? 1 : 0, 9, dt); v.clock += dt * (1 + v.boost + (t.souls || 0) * 1.5) * (1 - v.stun * .92);
      const e = t.hold?.en || t.lock || t.target; let py = .32; if (t.type === 'ember') { v.yaw += angDiff(v.yaw, t.aim) * (1 - Math.exp(-9 * dt)); py = .85; } else if (t.type === 'dawn') { v.yaw += angDiff(v.yaw, t.aim) * (1 - Math.exp(-14 * dt)); if (e && !e.dead) py = -Math.atan2(t.y + m.top - e.y - e.d.h * .5, Math.hypot(e.x - t.x, e.z - t.z)); else py = .1; }
      v.pitch = damp(v.pitch, t.stun > 0 ? -.35 : py, 7, dt); v.glow = damp(v.glow, t.charge > 0 ? 1.4 : t.hold ? .5 + t.hold.k : (t.souls || 0) * .5, 8, dt);
      const b = this.b[vKey(t.type, t.level, t.spec)], i = b.push(t.x, t.y, t.z, 0, 1); if (i < 0) continue; const hl = t === sel ? .16 + .06 * Math.sin(U0 * 5) : 0;
      b.set('iA', i, v.clock, (t.id * .37) % 1, 0, v.glow); b.set('iB', i, v.flash + hl, v.stun, 1 - v.mat, 0); b.set('iC', i, v.yaw, v.pitch, v.rec, 0); b.set('iTint', i, c[0], c[1], c[2], 0);
      const p = (.55 + t.level * .3 + v.flash * 2.5 + v.glow * 1.1) * (1 - v.stun) * v.mat; lights.add(t.x, t.y + m.top + .3, t.z, 4.6 + t.level * 1.1, c[0] * p * 1.4, c[1] * p * 1.4, c[2] * p * 1.4, .8);
    }
    for (const g of this.ghosts) { const b = this.b[vKey(g.type, 1, '')], i = b.push(g.x, g.y, g.z, 0, 1); if (i < 0) continue; const c = g.ok ? [.25, 1, .9] : [1.6, .15, .15]; b.set('iA', i, U0 * .5 + performance.now() / 1000, 0, 0, .3); b.set('iB', i, .55, g.ok ? 0 : .6, .32, 0); b.set('iC', i, .5, .5, 0, 0); b.set('iTint', i, ...c, 0); }
    for (const k in this.b) this.b[k].end();
  }
}
