// The battlefield: enemy road, river, terrain heights, props and ley nodes. Pure data, no rendering.
import { RNG, clamp, lerp, smooth, fbm2, noise2, TAU } from './util.js';

export const HX = 37, HZ = 26, STEP = 0.4, PATH_W = 1.55;
const AX = 34.5, AZ = 23;

// x, z, height. z+ points to the default camera.
const LAYOUTS = [
  { name: 'The Coil',
    path: [[-28, -13, 3.6], [-20, -13, 3.1], [-12, -13.5, 2.4], [-7, -8.5, 1.8], [-10, -2, 1.3], [-18, 1, 1], [-22.5, 7, .6], [-17, 13.5, .2], [-7, 14, 0], [0, 9.5, .3], [1.5, 1, .8], [4.5, -7.5, 1.5], [12, -12, 2.2], [18.5, -7, 2.4], [14.5, -.5, 2.2], [9, 5.5, 1.9], [12, 13, 1.7], [20, 13.5, 2], [25.5, 7, 2.9], [26, -1, 3.8], [26.3, -8, 4.4]],
    river: [[-2.5, -24], [-1.5, -17], [-3, -10], [-4, -3], [-6, 4], [-5, 9], [-3.4, 14], [-3, 19], [-3.5, 25]] },
  { name: 'The Serpent',
    path: [[-28.5, 7, 3.4], [-22, 10, 2.8], [-14, 13.5, 2], [-7, 11, 1.4], [-6.5, 3.5, 1.2], [-14, 0, 1.4], [-22, -3, 1.7], [-22.5, -10.5, 1.8], [-14, -14.5, 1.5], [-4, -13, 1], [3, -8.5, .7], [4, 0, .4], [3.5, 8, .2], [9, 13.8, .4], [17, 13, .9], [20.5, 6.5, 1.5], [15.5, .5, 2], [13, -6.5, 2.6], [18, -12.5, 3.3], [26, -10.5, 4.3]],
    river: [[-1, -25], [-.5, -19], [-1.5, -11.5], [-2, -5], [-1.5, 2], [-2, 9], [-1, 15], [0, 25]] },
  { name: 'The Broken Crown',
    path: [[-27, -10, 3.2], [-23, -4, 2.6], [-22.5, 4, 1.9], [-20, 11.5, 1.3], [-12.5, 13, 1], [-9.5, 6.5, 1.1], [-13, -1, 1.5], [-12.5, -9, 1.8], [-6, -14, 1.7], [2, -13, 1.3], [5, -6.5, .9], [2.5, 1, .5], [3, 8.5, .3], [8.5, 13.5, .5], [16, 12.5, 1], [17, 5.5, 1.7], [12.5, -1, 2.2], [13.5, -9, 2.8], [20.5, -12, 3.5], [26, -6.5, 4.2], [26.5, -1, 4.5]],
    river: [[-2.5, -25], [-2, -20], [-3, -14], [-4.5, -7], [-4, 0], [-3.5, 7], [-4.5, 14], [-4, 25]] },
];
export const LEY = {
  might: { name: 'Node of Might', text: '+20% damage', color: 0xff6a4a, css: '#ff8a66' },
  reach: { name: 'Node of Sight', text: '+18% range', color: 0x5affc8, css: '#6dffd0' },
  haste: { name: 'Node of Haste', text: '+18% attack speed', color: 0x6ab8ff, css: '#8cc8ff' },
};

function spline(pts, step, dim) {
  // Centripetal-ish Catmull-Rom, resampled at an even spacing.
  const P = [pts[0].map((v, i) => 2 * v - pts[1][i]), ...pts, pts.at(-1).map((v, i) => 2 * v - pts.at(-2)[i])];
  const raw = [];
  for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, a = P[i - 1], b = P[i], c = P[i + 1], d = P[i + 2], o = [];
    for (let j = 0; j < dim; j++) o.push(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t));
    raw.push(o);
  }
  raw.push([...pts.at(-1)]);
  const out = [raw[0]]; let need = step;
  for (let i = 1; i < raw.length; i++) {
    let a = raw[i - 1], b = raw[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = 0;
    while (L - at >= need) { at += need; const t = at / L; out.push(a.map((v, j) => lerp(v, b[j], t))); need = step; }
    need -= L - at;
  }
  return out;
}

export class GameMap {
  constructor(seed, opts = {}) {
    this.seed = seed;
    const rng = this.rng = new RNG(seed ^ 0x51ab);
    const li = opts.layout ?? rng.int(0, LAYOUTS.length - 1), mir = opts.mirror ?? rng.chance(.5);
    this.layout = li; this.mirror = mir; this.name = LAYOUTS[li].name;
    const m = mir ? -1 : 1, L = LAYOUTS[li];
    // Every run bends the road slightly, except at its two ends.
    const pts = L.path.map((p, i) => { const j = i > 1 && i < L.path.length - 2 ? .55 : 0; return [p[0] * m + rng.range(-j, j), p[1] + rng.range(-j, j), p[2]]; });
    this.ds = .25;
    this.path = spline(pts, this.ds, 3);
    this.length = (this.path.length - 1) * this.ds;
    this.river = spline(L.river.map((p) => [p[0] * m, p[1]]), .5, 2);
    this.n = this.path.length;
    this.portal = this.at(0, 0, {}); this.beacon = this.at(this.length, 0, {});
    this.seedN = seed % 997;
    this._bakeFields();
    this._placeProps(rng);
    this._placeLey(rng);
  }
  // Position along the road, with a sideways offset.
  at(d, lat = 0, o = {}) {
    const f = clamp(d / this.ds, 0, this.n - 1.001), i = Math.floor(f), t = f - i, a = this.path[i], b = this.path[i + 1];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    o.tx = tx; o.tz = tz;
    o.x = lerp(a[0], b[0], t) - tz * lat; o.z = lerp(a[1], b[1], t) + tx * lat; o.y = lerp(a[2], b[2], t);
    return o;
  }
  edge(x, z) { // 1 at the rim of the island, smaller inside
    const a = Math.atan2(z / AZ, x / AX), n = 2.7;
    const rho = Math.pow(Math.pow(Math.abs(x / AX), n) + Math.pow(Math.abs(z / AZ), n), 1 / n);
    const w = 1 + .07 * Math.sin(a * 3 + this.seedN) + .035 * Math.sin(a * 7 + this.seedN * 2) + .025 * Math.sin(a * 13 + 1);
    return rho / w;
  }
  _bakeFields() {
    const nx = this.nx = Math.round(2 * HX / STEP) + 1, nz = this.nz = Math.round(2 * HZ / STEP) + 1;
    const H = this.H = new Float32Array(nx * nz), PD = this.PD = new Float32Array(nx * nz), PA = this.PA = new Float32Array(nx * nz), RD = this.RD = new Float32Array(nx * nz);
    const path = this.path, s = this.seedN;
    // The river starts at a spring inside the rim, only ever flows downhill, and passes under the road.
    const base = (x, z) => { let w = 0, h = 0; for (let q = 0; q < path.length; q += 4) { const p = path[q], k = 1 / ((x - p[0]) ** 2 + (z - p[1]) ** 2 + 2) ** 2; w += k; h += k * p[2]; } return h / w; };
    const riv = this.river = this.river.filter((p) => p[1] > 0 ? this.edge(p[0], p[1]) < 1.03 : this.edge(p[0], p[1]) < .86);
    for (let i = 0; i < riv.length; i++) riv[i][2] = Math.min(i ? riv[i - 1][2] - .008 : 1e9, base(riv[i][0], riv[i][1]) - .62);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = -HX + i * STEP, z = -HZ + j * STEP, k = j * nx + i;
      let best = 1e9, bi = 0, wS = 0, hS = 0;
      for (let q = 0; q < path.length; q += 2) {
        const p = path[q], dx = x - p[0], dz = z - p[1], d = dx * dx + dz * dz;
        if (d < best) { best = d; bi = q; }
        const w = 1 / ((d + 2) * (d + 2)); wS += w; hS += w * p[2];
      }
      for (let q = Math.max(0, bi - 1); q <= Math.min(path.length - 1, bi + 1); q++) { const p = path[q], d = (x - p[0]) ** 2 + (z - p[1]) ** 2; if (d < best) { best = d; bi = q; } }
      let rd = 1e9, ry = 0; for (const p of riv) { const d = (x - p[0]) ** 2 + (z - p[1]) ** 2; if (d < rd) { rd = d; ry = p[2]; } }
      const pd = Math.sqrt(best); rd = Math.sqrt(rd);
      PD[k] = pd; RD[k] = rd;
      const p = path[bi], q = path[Math.min(bi + 1, path.length - 1)], o = path[Math.max(bi - 1, 0)];
      const side = (q[0] - o[0]) * (z - p[1]) - (q[1] - o[1]) * (x - p[0]) > 0 ? 1 : -1;
      PA[k] = bi * this.ds * 1 + 0; this.PS ??= new Float32Array(nx * nz); this.PS[k] = pd * side;
      const e = this.edge(x, z), away = smooth(PATH_W + .2, PATH_W + 4.5, pd);
      let h = hS / wS;
      const n = fbm2(x * .13 + 40, z * .13 + 40, 4, s) - .5;
      // Soft terraces give the ground a built, layered look.
      let t = h + n * 3.4 * away; const st = .7, fr = t / st - Math.floor(t / st); t = (Math.floor(t / st) + smooth(.55, 1, fr)) * st * .55 + t * .45;
      h = lerp(h, t, away);
      h += smooth(.86, .97, e) * (noise2(x * .42, z * .42, s + 5) * 1.9 - .5) * away;
      const core = 1 - smooth(PATH_W, PATH_W + 1.5, pd);
      h = lerp(h, p[2] - .12, core);
      const bank = (1 - smooth(.9, 2.7, rd)) * smooth(PATH_W + .1, PATH_W + 1, pd);
      h = lerp(h, Math.min(h, ry - .75), bank);
      // Level the ground under the beacon and the portal.
      for (const [c, r] of [[this.beacon, 4.4], [this.portal, 3.2]]) h = lerp(h, c.y - .1, 1 - smooth(r, r + 2.4, Math.hypot(x - c.x, z - c.z)));
      H[k] = h;
    }
  }
  _s(A, x, z) {
    const fx = clamp((x + HX) / STEP, 0, this.nx - 1.001), fz = clamp((z + HZ) / STEP, 0, this.nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * this.nx + i;
    return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + this.nx], A[k + this.nx + 1], u), v);
  }
  height(x, z) { return this._s(this.H, x, z); }
  pathDist(x, z) { return this._s(this.PD, x, z); }
  riverDist(x, z) { return this._s(this.RD, x, z); }
  slope(x, z, r = 1) {
    let a = 1e9, b = -1e9;
    for (let i = 0; i < 8; i++) { const h = this.height(x + Math.cos(i * TAU / 8) * r, z + Math.sin(i * TAU / 8) * r); a = Math.min(a, h); b = Math.max(b, h); }
    return b - a;
  }
  // Empty string when a tower can stand here, else the reason it cannot.
  blocked(x, z, r = 1) {
    if (this.edge(x, z) > .925) return 'Too close to the edge';
    if (Math.hypot(x - this.beacon.x, z - this.beacon.z) < 4.6 + r * .4) return 'The beacon needs room';
    if (Math.hypot(x - this.portal.x, z - this.portal.z) < 4.2) return 'Too close to the rift';
    if (this.pathDist(x, z) < PATH_W + r * .85) return 'Blocks the road';
    if (this.riverDist(x, z) < 1.7 + r * .5) return 'Too wet to build';
    for (const p of this.props) if (p.block && (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2) return 'Ruins are in the way';
    if (this.slope(x, z) > 1.7) return 'Too steep';
    return '';
  }
  _placeProps(rng) {
    const P = this.props = [];
    const free = (x, z, r) => this.edge(x, z) < .985 && this.pathDist(x, z) > PATH_W + r + .25 && this.riverDist(x, z) > 1.3 + r
      && Math.hypot(x - this.beacon.x, z - this.beacon.z) > 5 + r && Math.hypot(x - this.portal.x, z - this.portal.z) > 4.4 + r
      && !P.some((p) => p.r > .3 && (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2);
    const add = (type, n, r, cond, s0, s1, block = true) => {
      for (let i = 0, t = 0; i < n && t < 900; t++) {
        const x = rng.range(-HX, HX), z = rng.range(-HZ, HZ), s = rng.range(s0, s1);
        if (!free(x, z, r * s) || !cond(this.edge(x, z), this.pathDist(x, z))) continue;
        P.push({ type, x, z, s, r: r * s, rot: rng.range(0, TAU), v: rng.next(), block, y: this.height(x, z) }); i++;
      }
    };
    const rim = (e) => e > .87, off = (e, d) => e > .8 || d > 6.4, any = () => true;
    add('arch', 3, 2.2, (e) => e > .74 && e < .93, .85, 1.25);
    add('pillar', 9, .7, off, .8, 1.4);
    add('spire', 13, 1.3, rim, .8, 1.7);
    add('rock', 34, .9, rim, .7, 1.7);
    add('rock', 9, .7, off, .5, 1);
    add('crystal', 13, .8, (e) => e > .82, .7, 1.7);
    add('crystal', 5, .6, off, .5, .9);
    add('pylon', 3, .9, (e) => e > .8 && e < .95, .9, 1.15);
    add('wall', 5, 1.5, (e) => e > .82 && e < .95, .8, 1.1);
    add('statue', 1, 1.2, (e) => e > .78 && e < .93, 1, 1.1);
    add('brazier', 9, .34, (e, d) => d < 2.7 && e < .9, .95, 1.1);
    add('fern', 90, .25, any, .6, 1.5, false);
    add('bulb', 34, .25, any, .6, 1.4, false);
    add('grass', 340, .12, (e, d) => d > PATH_W + .3, .6, 1.5, false);
    add('pebble', 150, .1, any, .5, 1.6, false);
    add('sigil', 1, .5, (e) => e > .8 && e < .93, 1, 1, false);
  }
  _placeLey(rng) {
    this.ley = [];
    const kinds = rng.shuffle(['might', 'reach', 'haste', 'might', 'haste']);
    for (let t = 0; t < 4000 && this.ley.length < 5; t++) {
      const x = rng.range(-28, 28), z = rng.range(-18, 18), d = this.pathDist(x, z);
      if (d < 2.7 || d > 5.2 || this.blocked(x, z, 1.2) || this.riverDist(x, z) < 3.8 || this.slope(x, z, 1.4) > .8 || this.ley.some((l) => Math.hypot(l.x - x, l.z - z) < 10)) continue;
      this.ley.push({ x, z, y: this.height(x, z), kind: kinds[this.ley.length] });
    }
  }
}
