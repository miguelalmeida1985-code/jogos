// World dressing: vegetation, rocks, buildings and landmarks, all modelled in code.
import { GB, M, sculptGB, col } from '../geo.js';
import { TAU, clamp } from '../util.js';
import { layer as L } from '../surfaces.js';

const leafM = [.68, 0, 0, .9];
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// one photographed spray of leaves on a slightly domed card. c centre, n facing, up direction of the card's top, w x h size, o: { c0: centre of the crown (for soft shading), ao, sway, base: the card starts at c instead of being centred}
function card(b, kind, c, n, up, w, h, color, o = {}) {
  n = unit(n); const x = unit(crossV(up, n)), y = crossV(n, x), base = b.p.length / 3, cc = col(color), ly = L['leaf_' + kind], flip = o.flip ? -1 : 1, dome = o.dome ?? .16, V = o.base ? [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1], [0, .5]] : [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5], [0, 0]];
  V.forEach(([u, v], k) => { const lift = (k === 4 ? dome : 0) * w - (o.droop || 0) * h * (o.base ? v * v : 0), p = [0, 1, 2].map(e => c[e] + x[e] * u * w + y[e] * v * h + n[e] * lift * (o.droop ? .4 : 1)); if (o.droop) p[1] -= o.droop * h * v * v; const d = o.c0 ? unit([p[0] - o.c0[0], (p[1] - o.c0[1]) * 1.15 + .25, p[2] - o.c0[2]]) : n, q = unit([d[0] * .8 + n[0] * .35, d[1] * .8 + n[1] * .35, d[2] * .8 + n[2] * .35]);
    b.p.push(...p); b.n.push(...q); b.c.push(cc[0], cc[1], cc[2], clamp((o.ao ?? 1) * (o.base ? .55 + .5 * v : 1))); b.m.push(.65, 0, 0, (o.sway ?? .7) * (o.base ? .3 + .7 * v : 1)); b.t.push(.5 + u * flip, o.base ? 1 - v : .5 - v, ly, 0); });
  b.i.push(base, base + 1, base + 4, base + 1, base + 2, base + 4, base + 2, base + 3, base + 4, base + 3, base, base + 4);
}
// a crown: sprays on nested shells, facing outward and a little up, dark inside and light on top
function crown(b, kind, c, rad, n, size, colors, o = {}) {
  const r = b.r, ga = 2.39996; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n; if (o.top && y < -.35) continue; const a = i * ga + r() * .7, s = Math.sqrt(1 - y * y), k = (i % 4 === 0 ? .58 : .84) + r() * .2, d = [Math.cos(a) * s, y, Math.sin(a) * s], p = [0, 1, 2].map(e => c[e] + d[e] * rad[e] * k), j = o.top ? 1.5 : .7, f = [d[0] + (r() - .5) * j, d[1] * .7 + .5 + (r() - .5) * .3, d[2] + (r() - .5) * j], sp = r() * TAU, sz = size * (.8 + r() * .45);
    card(b, kind, p, f, unit([Math.cos(sp), (r() - .5) * .6, Math.sin(sp)]), sz, sz, colors[Math.floor(r() * colors.length)], { c0: [c[0], c[1] - rad[1] * .35, c[2]], ao: clamp(.3 + (k - .58) * 1.35 + y * .28, .2, o.top ? .72 : 1), sway: .5 + r() * .5, flip: r() < .5 }); }
}
const leaves = (b, c, rad, n, size, colors, o = {}) => crown(b, 'walnut', c, rad, Math.max(5, Math.round(n / 9)), Math.max(.34, size * 2.4), colors, o); // ivy and small growth
function trunk(b, h, r, color, o = {}) {
  const m = o.m || M.bark, P = [{ t: 'c', p: [0, -.2, 0], q: [o.lx || .08, h, o.lz || 0], r, r2: r * .5, c: color, m }]; const n = 4 + (b.r() * 2 | 0);
  for (let i = 0; i < n; i++) { const a = i / n * TAU + b.r() * .6; P.push({ t: 'c', p: [Math.cos(a) * r * .4, r * 1.5, Math.sin(a) * r * .4], q: [Math.cos(a) * r * 2.6, -.1, Math.sin(a) * r * 2.6], r: r * .5, r2: r * .2, c: color, m, k: r * .6 }); }
  for (const q of o.br || []) P.push({ t: 'c', p: q[0], q: q[1], r: q[2] || r * .4, r2: q[3] || r * .18, c: color, m, k: r * .4 });
  b.add(sculptGB(P, { cell: o.cell || r * .42 }));
}
function oak(seed, kind, cols, o = {}) {
  const b = new GB(seed), r = b.r, h = 2.05 + r() * .5, J = () => (r() - .5) * .5, cl = [[.1 + J() * .6, h + 1.15, J() * .6, 1.15, .8, 1.1], [1.35 + J(), h + .3 + J() * .8, .5 + J(), .9, .58, .85], [-1.3 + J(), h + .5 + J() * .8, -.45 + J(), .95, .62, .9], [.35 + J(), h + .2 + J() * .8, -1.35 + J(), .85, .55, .85], [-.45 + J(), h + .3 + J() * .8, 1.35 + J(), .9, .56, .85], [.85 + J(), h + 1.45, -.75 + J(), .72, .52, .7], [-.8 + J(), h + 1.3, .8 + J(), .66, .5, .66]];
  trunk(b, h + .35, .23, o.bark || '#6b5442', { m: o.m || M.bark, cell: .085, br: cl.slice(1).map((c, i) => [[0, h * (.52 + i * .07), 0], [c[0] * .8, c[1] - .05, c[2] * .8], .1, .04]) });
  for (const c of cl) crown(b, kind, c, [c[3], c[4], c[5]], Math.round((o.n || 14) * c[3] * c[3]) + 8, o.size || 1.36, cols); return b;
}
function pine(seed, H = 5.2, cols = ['#2b4630', '#344f35', '#263d2b', '#3e573a']) {
  const b = new GB(seed), r = b.r; trunk(b, H * .93, .17, '#6a5546', { m: M.barkpine, cell: .085, lx: .05 }); const T = Math.round(H * 1.75);
  for (let i = 0; i < T; i++) { const t = i / (T - 1), y = .95 + t * (H - 1.35), len = (1.85 * (1 - t) ** .85 + .34) * (.92 + r() * .16), n = Math.max(5, Math.round(10 - t * 5)), a0 = r() * TAU;
    for (let j = 0; j < n; j++) { const a = a0 + j / n * TAU + (r() - .5) * .35, d = [Math.cos(a), 0, Math.sin(a)], pit = .28 + t * .35 - r() * .15, f = [-d[0] * pit, 1, -d[2] * pit], up = [d[0], pit, d[2]], L1 = len * (.86 + r() * .28); card(b, 'pine', [d[0] * .05, y + (r() - .5) * .16, d[2] * .05], f, up, L1 * 1.12, L1 * 1.16, cols[r() * cols.length | 0], { base: 1, droop: .3 - t * .12, ao: .62 + t * .4, sway: .35 + t * .3, flip: r() < .5, dome: .05 }); } }
  for (let j = 0; j < 4; j++) { const a = j * 1.57 + r(); card(b, 'pine', [Math.cos(a) * .02, H - .62, Math.sin(a) * .02], [Math.cos(a), .25, Math.sin(a)], [0, 1, 0], .62, .85, cols[3], { base: 1, sway: .7, dome: .04 }); } return b;
}
function birch(seed, cols) { const b = new GB(seed); const cl = [[.3, 4.0, 0, .8, 1.0, .8], [.8, 3.25, .35, .55, .5, .55], [-.3, 3.3, -.35, .62, .55, .6], [.25, 3.1, -.6, .45, .42, .45]]; trunk(b, 3.7, .115, '#d6cfc2', { m: M.barkbirch, cell: .055, lx: .25, br: cl.slice(1).map((c, i) => [[.1, 1.7 + i * .35, 0], [c[0] * .85, c[1], c[2] * .85], .045, .02]) }); for (let i = 0; i < 16; i++) b.box(.07 + b.r() * .11, .03 + b.r() * .02, .05, '#2b2722', M.barkdead, { x: Math.cos(i * 2.4) * .1 + i * .014, y: .4 + i * .2, z: Math.sin(i * 2.4) * .1, ry: -i * 2.4 + 1.57, b: .01 }); for (const c of cl) crown(b, 'walnut', c, [c[3], c[4], c[5]], Math.round(22 * c[3] * c[3]) + 8, .95, cols); return b; }
function dead(seed) { const b = new GB(seed); const br = []; for (let i = 0; i < 7; i++) { const a = i * 1.9 + b.r(), y = 1.2 + i * .28, l = 1.25 - i * .1; const e = [Math.cos(a) * l, y + .5 + b.r() * .5, Math.sin(a) * l]; br.push([[0, y, 0], e, .085, .035], [e, [e[0] + Math.cos(a + .8) * .55, e[1] + .4, e[2] + Math.sin(a + .8) * .55], .035, .014], [e, [e[0] + Math.cos(a - .9) * .4, e[1] + .25, e[2] + Math.sin(a - .9) * .4], .03, .012]); } trunk(b, 3.2, .23, '#6d6258', { m: M.barkdead, br, lx: .3, cell: .065 }); return b; }
function bush(seed, kind, cols, berries) {
  const b = new GB(seed), r = b.r, lobes = [[0, .42, 0, .5, .44, .48]]; for (let i = 0; i < 4; i++) { const a = i * 1.57 + r() * 1.1, d = .34 + r() * .22, k = .28 + r() * .16; lobes.push([Math.cos(a) * d, .2 + r() * .16, Math.sin(a) * d, k, k * .85, k]); }
  for (const c of lobes) { crown(b, kind, c, [c[3], c[4], c[5]], c[3] > .45 ? 21 : 13, .7, cols, { top: 1 });
    if (berries) for (let i = 0; i < 7; i++) { const a = r() * TAU, e = r() * 1.2; b.sph(.036, berries, [.25, 0, .1, 0], { x: c[0] + Math.cos(a) * Math.cos(e) * c[3] * 1.12, y: c[1] + Math.sin(e) * c[4] * 1.12, z: c[2] + Math.sin(a) * Math.cos(e) * c[5] * 1.12, seg: 8, seg2: 6 }); } }
  for (let i = 0; i < 7; i++) { const a = i * .9 + r() * .6, d = [Math.cos(a), 0, Math.sin(a)], l = .75 + r() * .4, pit = .9 + r() * .9; card(b, kind, [d[0] * .2, .28, d[2] * .2], [-d[0] * pit, 1, -d[2] * pit], [d[0], pit, d[2]], l * .8, l, cols[i % cols.length], { base: 1, droop: .18, ao: 1, sway: .8, dome: .04, flip: i % 2 }); } // shoots that stick out of the round shape
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(); b.bar([0, 0, 0], [Math.cos(a) * .4, .4, Math.sin(a) * .4], .018, '#5f4c3c', M.bark, { seg: 5 }); } return b;
}
function fern(seed) {
  const b = new GB(seed), r = b.r; for (let i = 0; i < 17; i++) { const ring = i < 11 ? 0 : 1, a = i * (ring ? 1.047 : .571) + r() * .35, d = [Math.cos(a), 0, Math.sin(a)], pit = ring ? 1.7 + r() * .8 : .7 + r() * .45, l = (ring ? .62 : .8) + r() * .28; card(b, 'fern', [d[0] * .04, .02, d[2] * .04], [-d[0] * pit, 1, -d[2] * pit], [d[0], pit, d[2]], l * .52, l, ['#48662a', '#557531', '#3d5a26'][i % 3], { base: 1, droop: ring ? .3 : .46, ao: 1, sway: .45, dome: .02, flip: i % 2 }); } return b;
}

/* ---- buildings ---- */
function campfireB(b, x = 0, z = 0) { b.at(x, 0, z, 0, 0, 0, () => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; b.rock(.17, '#77716a', M.rock, { x: Math.cos(a) * .5, z: Math.sin(a) * .5, y: .08, det: 1 }); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.bar([Math.cos(a) * .4, .05, Math.sin(a) * .4], [-Math.cos(a) * .08, .42, -Math.sin(a) * .08], .06, '#4a3020', M.wood); } b.sph(.22, '#ff7a1c', M.glow2, { y: .1, sy: .5 }); }); }

const G = ['#4c6a2a', '#587631', '#3f5a24', '#66803a'], G2 = ['#3f5f2c', '#4a6b33', '#355226', '#587a3c'], A1 = ['#93602c', '#9c7236', '#83491f', '#8a6a38'], A2 = ['#7a3320', '#8a4424', '#692819', '#855028'], BY = ['#747a30', '#847f3a', '#666d2c', '#8c8244'], BU = ['#3b5128', '#465c2d', '#324521', '#52662f'], SW = ['#565c33', '#64683b', '#484f2c'];
// name: { g: builder, r collider radius | hx,hz box, fade, foliage, node:{res,hp}, occ }
/** modelled in the art pipeline (wrecks.py), read from assets/world/props.glb */
export const SCULPTED = ['car1', 'car2', 'heli', 'boat', 'tent1', 'tent2', 'crates', 'barrels', 'container', 'scrap', 'electro', 'military', 'station', 'windmill', 'silo', 'church', 'tower', 'well', 'grave', 'grave2', 'house1', 'house2', 'house3', 'house4', 'barn', 'shrine', 'crystal', 'gmush', 'cage', 'chest0', 'chest0o', 'chest1', 'chest1o', 'chest2', 'chest2o', 'field', 'reeds', 'hay', 'lamp', 'sign', 'fence1', 'mush', 'log', 'stump', 'dock', 'bridge', 'ore', 'rock1', 'rock2', 'rock3', 'pebble'];
export const LOOT = ['wood', 'stone', 'metal', 'scrap', 'elec', 'ammo', 'food', 'rare', 'heal', 'magnet', 'weapon', 'shield', 'boot', 'chain', 'ring']; // what drops on the ground
export const PROPS = {
  oak1: { g: () => oak(1, 'walnut', G), r: .34, tree: 1, node: ['wood', 70, 16] }, oak2: { g: () => oak(7, 'walnut', G2, { m: M.barkmoss, bark: '#7d705c' }), r: .34, tree: 1, node: ['wood', 70, 16] },
  aut1: { g: () => oak(3, 'autumn', A1, { n: 19, size: 1.3 }), r: .34, tree: 1, node: ['wood', 70, 16] }, aut2: { g: () => oak(9, 'autumn', A2, { n: 19, size: 1.3 }), r: .34, tree: 1, node: ['wood', 70, 16] },
  pine1: { g: () => pine(2, 5.6), r: .34, tree: 1, node: ['wood', 80, 20] }, pine2: { g: () => pine(8, 7), r: .36, tree: 1, node: ['wood', 95, 24] },
  birch1: { g: () => birch(4, BY), r: .24, tree: 1, node: ['wood', 50, 12] }, swamp1: { g: () => oak(12, 'walnut', SW, { m: M.barkmoss, bark: '#5d5a48', n: 13 }), r: .34, tree: 1, node: ['wood', 70, 16] }, dead1: { g: () => dead(6), r: .3, tree: 1, node: ['wood', 45, 10] }, dead2: { g: () => dead(16), r: .3, tree: 1, node: ['wood', 45, 10] },
  bush1: { g: () => bush(1, 'walnut', BU), tree: 1 }, bush2: { g: () => bush(5, 'autumn', A1), tree: 1 }, fern: { g: () => fern(3), tree: 1 }, berry: { g: () => bush(8, 'walnut', BU, '#a3203a'), tree: 1, node: ['food', 14, 5], label: 'Berry bush' },
  rock1: { r: .55, node: ['stone', 80, 14] }, rock2: { r: .95, node: ['stone', 130, 26] },
  rock3: { r: 1.75, fade: 1 }, pebble: {},
  ore: { r: .85, node: ['metal', 130, 18], label: 'Ore vein' },
  crystal: { r: .7, node: ['rare', 160, 3], light: [.25, 1.1, .95, 5], label: 'Deadlight crystal' },
  scrap: { r: .8, node: ['scrap', 60, 20], label: 'Scrap heap' },
  electro: { hx: .5, hz: .35, node: ['elec', 60, 8], label: 'Relay cabinet' },
  log: { hx: 1.3, hz: .28, node: ['wood', 30, 12] },
  stump: { r: .35 },
  mush: {},
  gmush: { light: [.15, .8, .6, 4] },
  reeds: { tree: 1 },
  house1: { hx: 2.3, hz: 2.7, fade: 1, search: 2, label: 'Abandoned house' }, house2: { hx: 2.6, hz: 2.4, fade: 1, search: 2, label: 'Abandoned house' }, house3: { hx: 2.3, hz: 2.7, fade: 1, search: 1, label: 'Ruined house' }, house4: { hx: 2.8, hz: 3.1, fade: 1, search: 3, label: 'Old manor' },
  barn: { hx: 3.6, hz: 4.3, fade: 1, search: 3, label: 'Barn' },
  silo: { r: 1.6, fade: 1 },
  windmill: { r: 1.9, fade: 1, search: 2, label: 'Windmill', blades: 1 },
  church: { hx: 2.6, hz: 5, fade: 1, search: 3, label: 'Chapel of the Drowned' },
  station: { hx: 3.4, hz: 1.2, oz: -2.4, fade: 1, search: 3, label: 'Filling station' },
  container: { hx: 1.2, hz: 2.8, fade: 1, search: 2, label: 'Shipping container' },
  heli: { hx: 1.1, hz: 2.3, fade: 1, search: 3, label: 'Crashed helicopter' },
  car1: { hx: .95, hz: 2.15, search: 1, label: 'Wrecked car' }, car2: { hx: 1, hz: 2.25, search: 1, label: 'Wrecked car' },
  tent1: { hx: 1.15, hz: 1.45, search: 1, label: 'Abandoned tent', fade: 1 }, tent2: { hx: 1.15, hz: 1.45, search: 1, label: 'Abandoned tent', fade: 1 },
  crates: { hx: 1.1, hz: .5, search: 1, label: 'Supply crates' }, barrels: { r: .85, search: 1, label: 'Barrels' },
  military: { hx: 1.1, hz: .75, search: 2, label: 'Army cache', light: 0 },
  hay: { r: .8 }, well: { r: 1 },
  grave: { hx: .35, hz: .2 }, grave2: { hx: .35, hz: .2 }, lamp: { r: .14, light: [1.5, .95, .45, 9] },
  sign: { r: .12 }, fence1: { hx: 1, hz: .08, node: ['wood', 14, 4] }, dock: {},
  boat: { hx: .85, hz: 1.95, search: 1, label: 'Stranded boat' },
  shrine: { light: [.25, 1.1, .95, 7] },
  tower: { r: 2.1, fade: 1, search: 3, label: 'Watchman’s ruin' },
  bridge: {},
  cage: { hx: .85, hz: .85 },
  field: { tree: 1, node: ['food', 20, 6], label: 'Corn', r: 0 },
  chest0: { hx: .5, hz: .35, chest: 0, label: 'Chest' }, chest0o: { hx: .5, hz: .35 }, chest1: { hx: .5, hz: .35, chest: 1, label: 'Fine chest' }, chest1o: { hx: .5, hz: .35 }, chest2: { hx: .5, hz: .35, chest: 2, label: 'Legendary chest', light: [1.3, .7, 1.5, 4] }, chest2o: { hx: .5, hz: .35 },
  fire: { g: () => { const b = new GB(70); campfireB(b); return b; }, r: .5, light: [2.6, 1.15, .35, 9], fire: 1 },
};
export const PIECES = ['blades', 'lampA', 'lampR', 'lampW', 'lampT', 'lampK2', 'lampK3', 'lampT3', 'lampT4', 'lampT5']; // sculpted parts that are put together elsewhere
// The Lantern: the lighthouse at the heart of the base. Grows with its level.
/** ivy round the foot of the lighthouse, so that it moves with the wind like every other leaf */
export const lampIvy = () => { const b = new GB(80); for (let i = 0; i < 7; i++) { const a = i * .92 + 1.2, y = .4 + (i % 3) * .16; leaves(b, [Math.sin(a) * 1.5, y, Math.cos(a) * 1.5], [.36, .24 + (i % 3) * .12, .3], 40, .17, G); } return b.shade(0, 1.2, .72).build(); };
