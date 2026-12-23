// Creature models. Every limb is moved by the rig joints; bodies are built from tapered limbs, plates and shells.
import { Rig, box, cyl, cone, ball, orb, torus, lathe, slab, crystal, gem, rock, limb, petal } from './rig.js';
import { J, RigBatch } from './materials.js';
import { TAU, clamp, damp, angDiff, smooth } from './util.js';
import * as THREE from 'three';

const SHELL = 0x1c1a2c, SHELL2 = 0x2c2842, FLESH = 0x3b2438, EYE = 0x59d8ff;

const MODELS = {
  // Six-legged blade insect, facing +z.
  skitter() {
    const R = new Rig(), b = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .035, 11);
    R.add(ball(.5, 1), { p: [0, .72, -.35], s: [.8, .62, 1.25], c: SHELL, r: .3, m: .2, j: b }); R.add(ball(.36, 1), { p: [0, .68, .42], s: [.95, .7, 1], c: SHELL2, r: .3, m: .2, j: b });
    for (let i = 0; i < 4; i++) R.add(petal(.24 - i * .03, .72 - i * .06, .35, .05, 4), { p: [0, .92 - i * .015, .12 - i * .3], e: [-1.15 - i * .1, 0, 0], c: i % 2 ? 0x34305a : 0x252143, r: .25, m: .35, j: b });
    for (let i = 0; i < 3; i++) R.add(crystal(.07, .42 - i * .07), { p: [0, .98, -.12 - i * .3], e: [-.75, 0, 0], c: EYE, g: 2.2, j: b });
    for (const s of [-1, 1]) {
      R.add(orb(.075, 6, 5), { p: [s * .2, .78, .7], c: EYE, g: 4, j: b }); R.add(orb(.045, 6, 5), { p: [s * .3, .72, .58], c: EYE, g: 4, j: b });
      const jw = R.joint(J.SWING, [s * .14, .6, .72], [0, 1, 0], .25 * s, 1.1); R.add(limb([[s * .14, .6, .7, .07], [s * .3, .55, .98, .05], [s * .08, .5, 1.22, .01]], 4), { c: 0x6b5a8a, r: .25, j: [jw, b] });
      for (let i = 0; i < 3; i++) {
        const z = .38 - i * .42, ph = (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0), sx = s * (1.15 + (i === 1 ? .12 : 0)), sz = z + (1 - i) * .42;
        const hip = R.joint(J.SWING, [s * .3, .68, z], [0, 1, 0], .5 * s, 1, ph), lift = R.joint(J.LIFT, [s * .3, .68, z], [0, 0, 1], .42 * s, 1, ph + Math.PI / 2);
        R.add(limb([[s * .3, .68, z, .085], [s * .72, 1.12, (z + sz) / 2, .07], [s * .78, 1.1, (z + sz) / 2 + .02, .06]], 4), { c: SHELL2, r: .3, j: [lift, hip, b] }); R.add(limb([[s * .76, 1.12, (z + sz) / 2, .075], [s * 1.02, .6, sz * .95, .045], [sx, 0, sz, .008]], 4), { c: 0x4a4470, r: .25, m: .3, j: [lift, hip, b] });
      }
    }
    return R;
  },
  // Armoured ape-like siege beast.
  brute() {
    const R = new Rig(), b = R.joint(J.LIFT, [0, 0, 0], [0, 0, 1], .0, 1), sw = R.joint(J.SWING, [0, .9, 0], [0, 0, 1], .07, 1), nod = R.joint(J.SWING, [0, 1.75, .5], [1, 0, 0], .08, 2);
    R.add(rock(.72, 2, .95, 1, .3), { p: [0, 1.45, 0], s: [1.15, 1, .9], c: FLESH, r: .6, j: sw }); R.add(rock(.5, 4, .9, 1, .3), { p: [0, .98, -.05], c: 0x33202f, j: sw });
    for (let i = 0; i < 3; i++) R.add(slab(1.15 - i * .2, .34, .7 - i * .12, .1), { p: [0, 1.8 + i * .2, -.28 - i * .1], e: [-.55 - i * .18, 0, 0], c: i % 2 ? 0x565d74 : 0x434a60, m: .65, r: .38, j: sw });
    R.add(slab(.85, .75, .26, .1), { p: [0, 1.38, .62], e: [.12, 0, 0], c: 0x4b526a, m: .65, r: .35, j: sw }); R.add(gem(.13, .24), { p: [0, 1.42, .78], c: 0xff7a2a, g: 3, j: sw }); R.add(box(.5, .045, .04), { p: [0, 1.18, .76], c: 0xff7a2a, g: 1.8, j: sw });
    R.add(rock(.29, 6, 1, 1, .3), { p: [0, 1.82, .62], c: FLESH, j: [nod, sw] }); R.add(slab(.52, .28, .5, .08), { p: [0, 1.98, .64], e: [.15, 0, 0], c: 0x565d74, m: .7, r: .35, j: [nod, sw] }); R.add(box(.34, .06, .05), { p: [0, 1.86, .9], c: 0xffa040, g: 4, j: [nod, sw] });
    for (const s of [-1, 1]) {
      R.add(limb([[s * .18, 2.02, .6, .08], [s * .48, 2.2, .72, .06], [s * .5, 2.42, 1.02, .01]], 5), { c: 0x8a8294, r: .4, j: [nod, sw] });
      const arm = R.joint(J.SWING, [s * .85, 1.72, 0], [1, 0, 0], .5, 1, s > 0 ? 0 : Math.PI);
      R.add(limb([[s * .8, 1.75, 0, .27], [s * 1.12, 1.25, .1, .22], [s * 1.12, .75, .3, .24], [s * 1.05, .32, .42, .26]], 6), { c: FLESH, r: .6, j: [arm, sw] }); R.add(rock(.4, 8 + s, .8, 1, .25), { p: [s * .98, 1.86, -.02], c: 0x4b526a, j: [arm, sw] }); for (let k = 0; k < 3; k++) R.add(cone(.075, .3, 5), { p: [s * (1 + k * .13), 2.16 - k * .1, -.18 + k * .16], e: [0, 0, -s * .5], c: 0x9a93a6, j: [arm, sw] }); R.add(slab(.42, .5, .44, .08), { p: [s * 1.12, .72, .3], c: 0x565d74, m: .7, r: .35, j: [arm, sw] }); R.add(rock(.26, 5, .8, 1, .2), { p: [s * 1.05, .2, .46], c: 0x2d1b2a, j: [arm, sw] });
      const leg = R.joint(J.SWING, [s * .38, .95, 0], [1, 0, 0], .42, 1, s > 0 ? Math.PI : 0); R.add(limb([[s * .36, .98, 0, .27], [s * .48, .5, .12, .21], [s * .46, .12, -.02, .2]], 6), { c: 0x33202f, j: [leg] }); R.add(slab(.42, .2, .62, .07), { p: [s * .46, .1, .1], c: 0x434a60, m: .6, r: .4, j: [leg] });
    }
    return R;
  },
  // Hooded spectre.
  wraith() {
    const R = new Rig(), b = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .16, 1.9), c = 0x23456a;
    R.add(lathe([[.62, .12], [.5, .5], [.36, 1.1], [.4, 1.45], [.3, 1.7], [.1, 1.85]], 12), { c, r: .7, g: .1, j: b, smooth: true }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; const s = R.joint(J.SWAY, [0, .6, 0], [Math.cos(a), 0, Math.sin(a)], .22, 2.6, i); R.add(petal(.15, .85, .15, .02, 4), { p: [Math.cos(a) * .52, .5, Math.sin(a) * .52], e: [Math.PI, -a, .1], c: 0x1b3556, g: .15, j: [s, b] }); }
    R.add(lathe([[.0, 2.42], [.2, 2.3], [.32, 2.05], [.3, 1.8], [.22, 1.65]], 9), { p: [0, 0, .02], c: 0x1a3050, r: .6, j: b, smooth: true }); R.add(ball(.2, 1), { p: [0, 1.98, .2], c: 0x02030a, r: 1, j: b }); for (const s of [-1, 1]) { R.add(orb(.05, 6, 5), { p: [s * .085, 2.02, .38], c: 0xaef4ff, g: 7, j: b });
      const ar = R.joint(J.SWAY, [s * .32, 1.55, 0], [1, 0, 0], .28, 1.7, s); R.add(limb([[s * .3, 1.6, .02, .14], [s * .62, 1.32, .3, .11], [s * .5, 1.22, .78, .06]], 5), { c, j: [ar, b] }); for (let k = 0; k < 3; k++) R.add(limb([[s * .5, 1.22, .78, .035], [s * (.42 + k * .09), 1.16, 1, .025], [s * (.4 + k * .1), 1.02, 1.15, .004]], 3), { c: 0x9fd8ff, g: 1, j: [ar, b] }); }
    R.add(gem(.1, .2), { p: [0, 1.35, .38], c: 0x8fe8ff, g: 4, j: b }); return R;
  },
  // Swollen egg-carrier.
  brood() {
    const R = new Rig(), P = R.joint(J.PULSE, [0, .9, -.25], [0, 1, 0], .055, 3.2), w = R.joint(J.SWING, [0, .5, 0], [0, 0, 1], .08, 1);
    R.add(rock(.72, 3, .95, 2, .28), { p: [0, .98, -.3], s: [1, 1, 1.12], c: 0x39422a, r: .32, j: [P, w] }); for (let i = 0; i < 13; i++) { const a = i * 2.4, y = 1 - (i + .5) / 13 * 1.35, r = Math.sqrt(Math.max(0, 1 - y * y)); R.add(orb(.12 + (i % 3) * .05, 8, 6), { p: [Math.cos(a) * r * .7, .98 + y * .66, -.3 + Math.sin(a) * r * .78], c: 0xa6ff3a, g: 1.5, r: .15, j: [P, w], smooth: true }); }
    R.add(rock(.36, 7, .8, 1, .3), { p: [0, .72, .6], c: 0x2a2f22, r: .4, j: w }); for (let i = 0; i < 3; i++) R.add(slab(.6 - i * .1, .1, .3, .04), { p: [0, 1.02 + i * .16, .52 - i * .17], e: [-.7, 0, 0], c: 0x4c4a38, m: .2, r: .4, j: w });
    for (const s of [-1, 1]) { for (let k = 0; k < 2; k++) R.add(orb(.05, 6, 5), { p: [s * (.12 + k * .11), .84 - k * .05, .9 - k * .06], c: 0xffe04a, g: 4, j: w }); const m = R.joint(J.SWING, [s * .16, .55, .85], [0, 1, 0], .3 * s, 2); R.add(limb([[s * .14, .58, .82, .075], [s * .32, .5, 1.08, .05], [s * .06, .46, 1.26, .008]], 4), { c: 0xb8b08a, j: [m, w] });
      for (let i = 0; i < 3; i++) { const z = .45 - i * .5, l = R.joint(J.SWING, [s * .42, .6, z], [0, 1, 0], .42 * s, 1, (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0)), u = R.joint(J.LIFT, [s * .42, .6, z], [0, 0, 1], .32 * s, 1, (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0) + 1.57); R.add(limb([[s * .4, .62, z, .13], [s * .85, .72, z, .1], [s * 1, .32, z + .03, .075], [s * 1.02, 0, z + .08, .03]], 5), { c: 0x2f3524, r: .4, j: [u, l] }); } } return R;
  },
  // Antlered priest that heals.
  chanter() {
    const R = new Rig(), b = R.joint(J.BOB, [0, 0, 0], [0, 1, 0], .06, 2.4), h = R.joint(J.SPIN, [0, 2.45, 0], [0, 1, 0], 0, .35), sw = R.joint(J.SWING, [0, 1, 0], [0, 0, 1], .05, 1), G = 0xffd46a;
    R.add(lathe([[.58, 0], [.5, .35], [.34, 1.05], [.4, 1.5], [.22, 1.78], [.1, 1.85]], 9), { c: 0x3a2238, r: .7, j: [sw, b] }); for (let i = 0; i < 4; i++) R.add(petal(.2, 1.15, .1, .03, 4), { p: [Math.cos(i * 1.57 + .78) * .36, 1.35, Math.sin(i * 1.57 + .78) * .36], e: [Math.PI, -(i * 1.57 + .78) + 1.57, 0], c: 0x5a2f3e, j: [sw, b] }); R.add(torus(.4, .05, 14, 5), { p: [0, 1.42, 0], e: [1.57, 0, 0], c: 0x9a7a3a, m: .8, r: .3, j: [sw, b] });
    R.add(rock(.22, 3, 1.25, 1, .2), { p: [0, 2.04, .04], c: 0xb8a890, r: .5, j: [sw, b] }); for (const s of [-1, 1]) { R.add(orb(.045, 6, 5), { p: [s * .08, 2.06, .24], c: G, g: 5, j: [sw, b] }); R.add(limb([[s * .1, 2.2, 0, .05], [s * .38, 2.45, -.05, .04], [s * .42, 2.85, .02, .025], [s * .3, 3.1, .08, .004]], 4), { c: 0xa89878, j: [sw, b] }); R.add(limb([[s * .38, 2.45, -.05, .035], [s * .66, 2.62, .02, .02], [s * .7, 2.84, .06, .004]], 4), { c: 0xa89878, j: [sw, b] }); R.add(limb([[s * .34, 1.6, 0, .12], [s * .6, 1.3, .25, .1], [s * .55, 1.42, .55, .06]], 5), { c: 0x3a2238, j: [sw, b] }); }
    R.add(cyl(.035, .045, 2.5, 5), { p: [.56, 1.3, .6], c: 0x4a3626, j: [sw, b] }); R.add(torus(.24, .035, 16, 5, TAU * .8), { p: [.56, 2.72, .6], e: [0, 0, .9], c: 0x9a7a3a, m: .8, r: .3, j: [sw, b] }); R.add(gem(.12, .2), { p: [.56, 2.72, .6], c: G, g: 4, j: [sw, b] }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; R.add(box(.09, .16, .02), { p: [Math.cos(a) * .95, 2.3 + (i % 2) * .16, Math.sin(a) * .95], e: [0, -a + 1.57, 0], c: G, g: 2.4, j: [h, b] }); } return R;
  },
  // The bosses: a chained titan of rock and crystal.
  colossus() {
    const R = new Rig(), sw = R.joint(J.SWING, [0, 1.6, 0], [0, 0, 1], .055, 1), nod = R.joint(J.SWING, [0, 3.2, .5], [1, 0, 0], .06, 2), roar = R.joint(J.ACT, [0, 3.2, .3], [1, 0, 0], -.4), fl = R.joint(J.SPIN, [0, 3.4, 0], [0, 1, 0], 0, .12), P = R.joint(J.PULSE, [0, 2.45, .7], [0, 1, 0], .08, 2.4);
    const ST = 0x2b2a3e, ST2 = 0x3c3a54, PL = 0x4d4a66, G = 0xff4a8a;
    R.add(rock(1.05, 5, .95, 2, .45), { p: [0, 2.55, 0], s: [1.25, 1, .85], c: ST, r: .55, j: sw }); R.add(rock(.72, 9, .85, 2, .4), { p: [0, 1.65, 0], c: ST2, j: sw }); R.add(rock(.42, 2, 1, 2, .2), { p: [0, 2.5, .62], c: G, g: 2.6, j: [P, sw] }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; R.add(petal(.17, .62, .5, .06, 4), { p: [Math.cos(a) * .48, 2.5 + Math.sin(a) * .48, .72], e: [0, 0, a - 1.57], c: PL, r: .4, m: .4, j: sw }); } for (let i = 0; i < 6; i++) { const y = 1.55 + i * .28; R.add(box(.05, .24, .05), { p: [(i % 2 ? .2 : -.22) * (1 + i * .16), y, .66 + Math.sin(i) * .05], e: [0, 0, i % 2 ? .6 : -.6], c: G, g: 2.4, j: sw }); }
    for (let i = 0; i < 8; i++) { const x = (i % 2 ? 1 : -1) * (.18 + (i >> 1) * .24); R.add(crystal(.17, 1.45 - (i >> 1) * .22), { p: [x, 3 - (i >> 1) * .1, -.55], e: [-.75, 0, -x * .75], c: i % 3 ? 0xb45aff : G, g: 1.5, r: .15, j: sw }); }
    R.add(rock(.46, 4, 1.05, 2, .35), { p: [0, 3.42, .42], c: ST2, j: [nod, roar, sw] }); R.add(slab(.72, .26, .6, .09), { p: [0, 3.7, .46], e: [.2, 0, 0], c: PL, m: .5, r: .4, j: [nod, roar, sw] }); R.add(slab(.5, .2, .4, .06), { p: [0, 3.12, .62], c: PL, m: .4, r: .45, j: [nod, sw] }); R.add(gem(.09, .16), { p: [0, 3.72, .82], c: 0xffffff, g: 4, j: [nod, roar, sw] });
    for (const s of [-1, 1]) {
      R.add(gem(.1, .07), { p: [s * .17, 3.46, .86], c: 0xffd0ff, g: 8, j: [nod, roar, sw] }); R.add(limb([[s * .3, 3.7, .35, .17], [s * .85, 3.95, .3, .14], [s * 1.15, 4.5, .55, .08], [s * 1, 5, .85, .01]], 6), { c: 0x8c84a4, r: .35, j: [nod, roar, sw] }); R.add(limb([[s * .32, 3.5, .3, .1], [s * .7, 3.42, .55, .07], [s * .78, 3.3, 1, .01]], 5), { c: 0x8c84a4, j: [nod, roar, sw] });
      const arm = R.joint(J.SWING, [s * 1.35, 3.05, 0], [1, 0, 0], .36, 1, s > 0 ? 0 : Math.PI), act = R.joint(J.ACT, [s * 1.35, 3.05, 0], [1, 0, 0], -2.5);
      R.add(rock(.62, 12 + s, .85, 2, .4), { p: [s * 1.42, 3.12, 0], c: PL, j: [act, sw] }); for (let k = 0; k < 4; k++) R.add(crystal(.12, .85 - k * .12), { p: [s * (1.25 + k * .2), 3.45 - k * .1, -.15 + (k % 2) * .25], e: [-.2, 0, -s * (.25 + k * .22)], c: k % 2 ? G : 0xb45aff, g: 1.6, j: [act, sw] });
      R.add(limb([[s * 1.4, 3, 0, .4], [s * 1.78, 2.25, .05, .34], [s * 1.8, 1.7, .2, .36]], 7), { c: ST, r: .6, j: [arm, act, sw] }); R.add(limb([[s * 1.8, 1.75, .18, .4], [s * 1.74, 1.1, .42, .46], [s * 1.68, .62, .55, .42]], 7), { c: ST2, r: .55, j: [arm, act, sw] }); R.add(rock(.52, 7 + s, .85, 2, .35), { p: [s * 1.66, .42, .62], c: ST, j: [arm, act, sw] }); R.add(torus(.46, .13, 12, 5), { p: [s * 1.76, 1.2, .38], e: [1.4, 0, 0], c: 0x8a6a3a, m: .85, r: .3, j: [arm, act, sw] }); for (let k = 0; k < 3; k++) R.add(torus(.14, .045, 8, 4), { p: [s * 1.95, .95 - k * .24, .1], e: [0, k % 2 ? 1.57 : 0, 0], s: [1, 1.4, 1], c: 0x5a5f78, m: .85, r: .35, j: [arm, act, sw] }); for (let k = 0; k < 3; k++) R.add(box(.06, .34, .05), { p: [s * (1.98), 1.55 - k * .34, .44], e: [0, 0, k % 2 ? .4 : -.4], c: G, g: 2.2, j: [arm, act, sw] });
      const leg = R.joint(J.SWING, [s * .6, 1.5, 0], [1, 0, 0], .34, 1, s > 0 ? Math.PI : 0); R.add(limb([[s * .55, 1.6, 0, .44], [s * .78, .95, .12, .38], [s * .74, .35, 0, .4]], 7), { c: ST, r: .6, j: leg }); R.add(rock(.46, 20 + s, .5, 1, .3), { p: [s * .74, .2, .12], s: [1, 1, 1.3], c: ST2, j: leg }); R.add(slab(.55, .5, .3, .08), { p: [s * .78, .95, .45], e: [-.15, 0, 0], c: PL, m: .5, r: .4, j: leg });
    }
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; R.add(rock(.12 + (i % 3) * .06, i, 1.6, 1, .8), { p: [Math.cos(a) * 2.5, 3.6 + Math.sin(i * 2) * .7, Math.sin(a) * 2.5], c: ST2, j: fl }); R.add(gem(.05, .1), { p: [Math.cos(a + .4) * 2.4, 3.6 + Math.cos(i * 3) * .8, Math.sin(a + .4) * 2.4], c: G, g: 4, j: fl }); }
    return R;
  },
};
export const buildCreature = (rig) => MODELS[rig]().build();

export class EnemyView {
  constructor(scene, sets) {
    this.scene = scene; this.b = {}; this.dying = [];
    for (const [k, cap] of Object.entries({ skitter: 200, brute: 60, wraith: 60, brood: 60, chanter: 30, colossus: 6 })) { const b = this.b[k] = new RigBatch({ ...this._g(k) }, cap, k === 'wraith' ? 'ghost' : 'enemy', { cast: true, receive: k !== 'wraith' }); scene.add(b.mesh); if (k === 'wraith') b.mesh.renderOrder = 4; }
  }
  _g(k) { return buildCreature(k); }
  kill(e) { e.v2 ??= {}; this.dying.push({ e, t: 0, T: e.d.boss ? 2.6 : e.d.rig === 'wraith' ? .55 : .5 }); }
  clear() { this.dying = []; }
  _put(e, dt, dis) {
    const d = e.d, b = this.b[d.rig], v = e.w ??= { yaw: Math.atan2(e.tx, e.tz), walk: e.seed * 9, flash: 0, y: e.y, fz: 0, mk: 0, bn: 0, gh: 0, act: 0, sh: 0 };
    const ty = Math.atan2(e.tx, e.tz) + (d.rig === 'wraith' ? Math.sin(e.age * 1.7 + e.seed * 9) * .3 : 0); v.yaw += angDiff(v.yaw, ty) * (1 - Math.exp(-9 * dt)); v.y = dis ? v.y : damp(v.y, e.y, 14, dt);
    v.walk += dt * (e.v || 0) * (d.rig === 'skitter' ? 4.6 : d.boss ? 1.75 : d.rig === 'brood' ? 3.6 : 2.5) / d.size * (d.rig === 'skitter' ? .62 : 1); v.flash = Math.max(0, v.flash - dt * 7);
    v.fz = damp(v.fz, e.frozen > 0 ? 1 : e.slowT > 0 ? .38 : 0, 10, dt); v.mk = damp(v.mk, e.markT > 0 ? 1 : 0, 8, dt); v.bn = damp(v.bn, e.burnT > 0 ? 1 : 0, 8, dt); v.gh = damp(v.gh, e.phase > 0 ? 1 : 0, 9, dt); v.sh = damp(v.sh, e.shield > 0 ? 1 : 0, 9, dt);
    // Attack pose: arms rise slowly, then crash down.
    let act = 0; if (e.act > 0 && e.actT) { const k = 1 - e.act / e.actT; act = k < .55 ? smooth(0, .55, k) : 1 - smooth(.58, .68, k) * 1.25 + smooth(.72, 1, k) * .25; }
    const em = dis ? 1 : Math.min(1, e.age * (d.boss ? .5 : 2.2)), lift = d.rig === 'wraith' ? .35 : 0, sink = dis && d.rig !== 'wraith' ? -dis * d.size * .5 : 0;
    const s = d.size * (dis ? 1 - dis * .12 : .6 + .4 * em), i = b.push(e.x, v.y + lift + sink, e.z, v.yaw, s, s * (dis ? 1 - dis * .25 : 1), d.frenzy && e.hp < e.maxHp * .6 ? .16 : 0); if (i < 0) return;
    const T = d.tint; b.set('iA', i, v.walk, e.seed, 0, 0); b.set('iB', i, v.flash, v.fz, dis ? .12 + dis : 1 - em, v.sh); b.set('iC', i, v.gh, v.mk, v.bn, act); if (T) { v.c ??= new THREE.Color(T); b.set('iTint', i, v.c.r * 1.6, v.c.g * 1.6, v.c.b * 1.6, d.boss ? .55 : 1); } else b.set('iTint', i, 0, 0, 0, 0);
  }
  update(list, dt) {
    for (const k in this.b) this.b[k].begin(); for (const e of list) if (!e.dead) this._put(e, dt, 0);
    for (const q of this.dying) { q.t += dt; this._put(q.e, dt, clamp(q.t / q.T, .001, 1)); } this.dying = this.dying.filter((q) => q.t < q.T);
    for (const k in this.b) this.b[k].end();
  }
}
