// Procedural modelling kit: a bevelled-primitive builder for hard surfaces and
// a signed-distance-field sculptor for organic shapes. Every mesh in the game
// comes from here, and all of them share one vertex layout:
//   position, normal, color (rgb linear + baked AO), aMat (rough, metal, emissive, sway)
//   aTx (u, v in metres, surface layer, 1 = project from the object's own axes)
//   rigged meshes add aRig (chain, w1, w2, torsoWeight) and aX (option group, tint slot)
import * as THREE from 'three';
import { rng, clamp } from './util.js';
import { layer as L } from './surfaces.js';

const _c = new THREE.Color();
const cache = new Map();
export function col(hex) { if (Array.isArray(hex)) return hex; let c = cache.get(hex); if (!c) { _c.set(hex); c = [_c.r, _c.g, _c.b]; cache.set(hex, c); } return c; }
export const M = { // rough, metal, emissive, sway, surface layer
  wood: [.82, 0, 0, 0, L.wood], stone: [.88, 0, 0, 0, L.stone], metal: [.42, .85, 0, 0, L.steel], dark: [.52, .7, 0, 0, L.steel], paint: [.5, .1, 0, 0, L.plain],
  cloth: [.92, 0, 0, 0, L.cloth], skin: [.6, 0, 0, 0, L.plain], leather: [.62, 0, 0, 0, L.cloth], glow: [.6, 0, 3, 0, -1], glow2: [.6, 0, 7, 0, -1], glass: [.12, .1, 0, 0, -1], leaf: [.7, 0, 0, 1, -1], gold: [.28, 1, 0, 0, L.steel], plastic: [.3, 0, 0, 0, L.plain],
  rock: [.86, 0, 0, 0, L.rock], bark: [.9, 0, 0, 0, L.bark], barkpine: [.9, 0, 0, 0, L.barkpine], barkmoss: [.92, 0, 0, 0, L.barkmoss], barkdead: [.92, 0, 0, 0, L.barkdead], barkbirch: [.8, 0, 0, 0, L.barkbirch], straw: [.95, 0, 0, 0, L.turf], rust: [.8, .3, 0, 0, L.rust]
};
const layerOf = m => m[4] ?? (m[2] > 0 || m[0] < .2 || m[3] > 0 ? -1 : 0);
const hash = i => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3();

export class GB {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.m = []; this.t = []; this.i = []; this.stack = [new THREE.Matrix4()]; this.r = rng(seed); this.jit = .07; }
  get cur() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')); _s.set(s, s, s); _m.compose(_v.set(x, y, z), _q, _s);
    this.stack.push(this.cur.clone().multiply(_m)); return this;
  }
  pop() { this.stack.pop(); return this; }
  at(x, y, z, rx, ry, rz, f) { this.push(x, y, z, rx, ry, rz); f(this); return this.pop(); }
  raw(pos, nor, idx, color, mat, o = {}) {
    _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')); _s.set(o.sx || 1, o.sy || 1, o.sz || 1);
    _m.compose(_v.set(o.x || 0, o.y || 0, o.z || 0), _q, _s).premultiply(this.cur); _n3.getNormalMatrix(_m);
    const base = this.p.length / 3, j = 1 + (this.r() - .5) * 2 * this.jit, c = col(color); mat = mat || M.wood; const uv = o._uv, ly = o.tx !== undefined ? L[o.tx] : layerOf(mat), ou = hash(base + 1) * 7, ov = hash(base + 2) * 7;
    for (let k = 0; k < pos.length; k += 3) {
      _v.set(pos[k], pos[k + 1], pos[k + 2]).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z);
      _v.set(nor[k], nor[k + 1], nor[k + 2]).applyMatrix3(_n3).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(c[0] * j, c[1] * j, c[2] * j, 1); this.m.push(mat[0], mat[1], mat[2], mat[3]); uv ? this.t.push(uv[k / 3 * 2] + ou, uv[k / 3 * 2 + 1] + ov, ly, 0) : this.t.push(0, 0, ly, 1);
    }
    for (const k of idx) this.i.push(base + k);
    return this;
  }
  geo(g, color, mat, o) { if (!g.index) { const n = g.attributes.position.count; return this.raw(g.attributes.position.array, g.attributes.normal.array, [...Array(n).keys()], color, mat, o); } return this.raw(g.attributes.position.array, g.attributes.normal.array, g.index.array, color, mat, o); }
  // Rounded box, centred. b = bevel radius
  box(w, h, d, color, mat, o = {}) {
    const b = Math.min(o.b ?? .035, w / 2.01, h / 2.01, d / 2.01), H = [w / 2, h / 2, d / 2], P = [], N = [], I = [], UV = [], G = H[0] >= H[1] && H[0] >= H[2] ? 0 : H[1] >= H[2] ? 1 : 2; // grain follows the longest side
    const tw = o.taper ?? 1; if (o.lo) return this.geo(new THREE.BoxGeometry(w, h, d), color, mat, o);
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, bs = P.length / 3;
      const us = [-H[u], -H[u] + b, H[u] - b, H[u]], vs = [-H[v], -H[v] + b, H[v] - b, H[v]];
      for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) {
        const p = [0, 0, 0]; p[ax] = sg * H[ax]; p[u] = us[a]; p[v] = vs[c];
        const q = p.map((x, k) => clamp(x, -(H[k] - b), H[k] - b)), dd = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], L = Math.hypot(...dd) || 1;
        const n = dd.map(x => x / L); let r = q.map((x, k) => x + n[k] * b);
        if (tw !== 1) { const t = r[1] / h + .5, s = 1 + (tw - 1) * t; r[0] *= s; r[2] *= s; }
        P.push(...r); N.push(...n); const g = ax === G ? (H[u] >= H[v] ? u : v) : G, x = 3 - ax - g; UV.push(p[x] + ax * .37, p[g]);
      }
      for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) { const i = bs + a * 4 + c; sg > 0 ? I.push(i, i + 4, i + 5, i, i + 5, i + 1) : I.push(i, i + 5, i + 4, i, i + 1, i + 5); }
    }
    return this.raw(P, N, I, color, mat, { ...o, _uv: UV });
  }
  cyl(r0, r1, h, color, mat, o = {}) { // r0 bottom, r1 top, with a small bevel
    const b = Math.min(o.b ?? .025, h * .3, Math.max(r0, r1) * .5), prof = [];
    if (!o.open) prof.push([0, -h / 2]);
    prof.push([Math.max(r0 - b, .0001), -h / 2], [r0, -h / 2 + b], [r1, h / 2 - b], [Math.max(r1 - b, .0001), h / 2]);
    if (!o.open) prof.push([0, h / 2]);
    return this.lathe(prof, o.seg ?? 12, color, mat, o);
  }
  lathe(prof, seg, color, mat, o) { // unrolled: u runs around, v along the profile
    const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), seg), R = Math.max(...prof.map(p => p[0])), A = [0], uv = []; for (let i = 1; i < prof.length; i++) A.push(A[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    for (let i = 0; i <= seg; i++) for (const v of A) uv.push(i / seg * 6.2832 * R, v); return this.geo(g, color, mat, { ...o, _uv: uv });
  }
  sph(r, color, mat, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.seg ?? 12, o.seg2 ?? 8, 0, Math.PI * 2, 0, o.half ? Math.PI / 2 : Math.PI), color, mat, o); }
  torus(r, t, color, mat, o = {}) { return this.geo(new THREE.TorusGeometry(r, t, 6, o.seg ?? 16, o.arc ?? Math.PI * 2), color, mat, o); }
  cone(r, h, color, mat, o = {}) { return this.cyl(r, .012, h, color, mat, { seg: 8, b: .01, ...o }); }
  // tube between two points
  bar(a, b, r, color, mat, o = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), yaw = Math.atan2(d[0], d[2]), pit = Math.acos(clamp(d[1] / L, -1, 1));
    this.push(a[0], a[1], a[2], 0, yaw, 0); this.push(0, 0, 0, pit, 0, 0);
    o.sq ? this.box(r * 2, L, (o.d ?? r) * 2, color, mat, { y: L / 2, b: o.b ?? .02 }) : this.cyl(r, o.r1 ?? r, L, color, mat, { y: L / 2, seg: o.seg ?? 8 });
    this.pop(); return this.pop();
  }
  tri(a, b, c, color, mat, two = true) {
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = ab.cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    this.raw([...a, ...b, ...c], [n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], [0, 1, 2], color, mat);
    if (two) this.raw([...a, ...c, ...b], [-n.x, -n.y, -n.z, -n.x, -n.y, -n.z, -n.x, -n.y, -n.z], [0, 1, 2], color, mat);
    return this;
  }
  // chiselled boulder: soft minimum over random cutting planes
  rock(r, color, mat, o = {}) {
    const g = new THREE.IcosahedronGeometry(1, o.det ?? 3), P = g.attributes.position, pl = [], rn = this.r, sq = o.sq ?? .8;
    for (let i = 0; i < (o.cuts ?? 15); i++) { const a = rn() * 6.283, z = rn() * 2 - 1, s = Math.sqrt(1 - z * z); pl.push([Math.cos(a) * s, z, Math.sin(a) * s, .72 + rn() * .3]); }
    const f = (x, y, z) => { let m = 0; for (const p of pl) { const d = x * p[0] + y * p[1] + z * p[2]; if (d > .05) m += Math.exp(-14 * p[3] / d); } return Math.min(1.25, -Math.log(m + 1e-9) / 14); };
    // weld, displace, then compute analytic-ish normals by finite difference
    const pos = [], nor = [];
    for (let i = 0; i < P.count; i++) {
      const d = [P.getX(i), P.getY(i), P.getZ(i)], pt = (x, y, z) => { const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; const k = f(x, y, z) * r; return [x * k, y * k * sq, z * k]; };
      const t = Math.abs(d[1]) < .9 ? [d[2], 0, -d[0]] : [1, 0, 0], tl = Math.hypot(...t), T = t.map(x => x / tl * .06), B = [d[1] * T[2] - d[2] * T[1], d[2] * T[0] - d[0] * T[2], d[0] * T[1] - d[1] * T[0]];
      const p = pt(...d), a = pt(d[0] + T[0], d[1] + T[1], d[2] + T[2]), b = pt(d[0] + B[0], d[1] + B[1], d[2] + B[2]);
      const u = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], v = [b[0] - p[0], b[1] - p[1], b[2] - p[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0) n = n.map(x => -x);
      const l = Math.hypot(...n) || 1; pos.push(...p); nor.push(n[0] / l, n[1] / l, n[2] / l);
    }
    return this.raw(pos, nor, [...Array(P.count).keys()], color, mat || M.stone, o);
  }
  add(other, o = {}) { // merge another builder, keeping its colours
    _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')); const s = o.s ?? 1; _s.set(s, s, s); _m.compose(_v.set(o.x || 0, o.y || 0, o.z || 0), _q, _s).premultiply(this.cur); _n3.getNormalMatrix(_m);
    const base = this.p.length / 3;
    for (let k = 0; k < other.p.length; k += 3) { _v.set(other.p[k], other.p[k + 1], other.p[k + 2]).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z); _v.set(other.n[k], other.n[k + 1], other.n[k + 2]).applyMatrix3(_n3).normalize(); this.n.push(_v.x, _v.y, _v.z); }
    for (const x of other.c) this.c.push(x); for (const x of other.m) this.m.push(x); for (const x of other.t) this.t.push(x); for (const x of other.i) this.i.push(x + base); return this;
  }
  // darken towards the ground and recolour helpers
  shade(y0, y1, lo) { for (let k = 0; k < this.p.length / 3; k++) { const t = clamp((this.p[k * 3 + 1] - y0) / (y1 - y0)); this.c[k * 4 + 3] *= lo + (1 - lo) * t; } return this; }
  build() {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 4)); g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(this.m), 4)); g.setAttribute('aTx', new THREE.BufferAttribute(new Float32Array(this.t), 4));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}

/* ---------- SDF sculptor ----------
   prim: {t:'s'|'c'|'b'|'e'|'t'|'y', p, (q), r, (r2), (h), (R:[x,y,z]), c, m, k, rig, opt, tint, sub}
   s sphere, c tapered capsule p->q r->r2, b rounded box half-size h radius r, e ellipsoid radii h, t torus (R axis y) r major r2 minor, y cylinder half-height h radius r */
function prep(P) {
  for (const a of P) {
    a.k ??= .05; a.C = col(a.c ?? '#ffffff'); a.m ??= M.skin; a.rig ??= 0; a.tint ??= 0;
    if (a.R) { _q.setFromEuler(_e.set(a.R[0], a.R[1], a.R[2], 'YXZ')).invert(); _m.makeRotationFromQuaternion(_q); const e = _m.elements; a.W = [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]]; }
    if (a.t === 'c') { a.r2 ??= a.r; a.d = [a.q[0] - a.p[0], a.q[1] - a.p[1], a.q[2] - a.p[2]]; a.L = a.d[0] ** 2 + a.d[1] ** 2 + a.d[2] ** 2; }
    // bounds
    let e; if (a.t === 's') e = [a.r, a.r, a.r]; else if (a.t === 'b') { const l = Math.hypot(...a.h) + a.r; e = a.R ? [l, l, l] : a.h.map(x => x + a.r); } else if (a.t === 'e') { const l = Math.max(...a.h); e = a.R ? [l, l, l] : a.h; } else if (a.t === 't') { const l = a.r + a.r2; e = [l, l, l]; } else if (a.t === 'y') { const l = Math.hypot(a.r, a.h); e = [l, l, l]; }
    if (a.t === 'c') { const r = Math.max(a.r, a.r2); a.lo = [0, 1, 2].map(i => Math.min(a.p[i], a.q[i]) - r); a.hi = [0, 1, 2].map(i => Math.max(a.p[i], a.q[i]) + r); }
    else { a.lo = a.p.map((x, i) => x - e[i]); a.hi = a.p.map((x, i) => x + e[i]); }
  }
  return P;
}
function pd(a, x, y, z) {
  if (a.t === 'c') { x -= a.p[0]; y -= a.p[1]; z -= a.p[2]; const d = a.d; let h = (x * d[0] + y * d[1] + z * d[2]) / a.L; h = h < 0 ? 0 : h > 1 ? 1 : h; x -= d[0] * h; y -= d[1] * h; z -= d[2] * h; return Math.sqrt(x * x + y * y + z * z) - a.r - (a.r2 - a.r) * h; }
  x -= a.p[0]; y -= a.p[1]; z -= a.p[2];
  if (a.W) { const w = a.W, X = w[0] * x + w[1] * y + w[2] * z, Y = w[3] * x + w[4] * y + w[5] * z; z = w[6] * x + w[7] * y + w[8] * z; x = X; y = Y; }
  if (a.t === 's') return Math.sqrt(x * x + y * y + z * z) - a.r;
  if (a.t === 'e') { const h = a.h, X = x / h[0], Y = y / h[1], Z = z / h[2], k0 = Math.sqrt(X * X + Y * Y + Z * Z), x2 = X / h[0], y2 = Y / h[1], z2 = Z / h[2], k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2); return k1 < 1e-6 ? -Math.min(h[0], h[1], h[2]) : k0 * (k0 - 1) / k1; }
  if (a.t === 'b') { const h = a.h, X = Math.abs(x) - h[0], Y = Math.abs(y) - h[1], Z = Math.abs(z) - h[2], u = X > 0 ? X : 0, v = Y > 0 ? Y : 0, w = Z > 0 ? Z : 0; return Math.sqrt(u * u + v * v + w * w) + Math.min(Math.max(X, Y, Z), 0) - a.r; }
  if (a.t === 't') { const q = Math.sqrt(x * x + z * z) - a.r; return Math.sqrt(q * q + y * y) - a.r2; }
  if (a.t === 'y') { const q = Math.sqrt(x * x + z * z) - a.r + .02, w = Math.abs(y) - a.h + .02, u = q > 0 ? q : 0, v = w > 0 ? w : 0; return Math.sqrt(u * u + v * v) + Math.min(Math.max(q, w), 0) - .02; }
}
function field(P, x, y, z) {
  let d = 1e3;
  for (let i = 0; i < P.length; i++) {
    const a = P[i]; const e = pd(a, x, y, z), k = a.k;
    if (a.sub) { const h = clamp(.5 - .5 * (d + e) / k); d = d + (-e - d) * h + k * h * (1 - h); }
    else if (e < d + k) { const h = clamp(.5 + .5 * (d - e) / k); d = d + (e - d) * h - k * h * (1 - h); }
  }
  return d;
}
// rigW(chain,x,y,z) -> [w1,w2,torsoW]
export function sculpt(prims, { cell = .04, rigW = null, opt = 0, ao = true, aoWith = null } = {}) {
  const P = prep(prims), Q = aoWith ? prep(aoWith) : P, memo = new Map(), CS = .12;
  const local = (S, tag, x, y, z, m) => { const i = Math.floor(x / CS), j = Math.floor(y / CS), k = Math.floor(z / CS), h = tag + ((i + 512) * 1048576 + (j + 512) * 1024 + k + 512) * 4; let l = memo.get(h); if (!l) { const X = i * CS, Y = j * CS, Z = k * CS; l = S.filter(a => a.lo[0] - m < X + CS && a.hi[0] + m > X && a.lo[1] - m < Y + CS && a.hi[1] + m > Y && a.lo[2] - m < Z + CS && a.hi[2] + m > Z); memo.set(h, l); } return l; };
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const a of P) if (!a.sub) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a.lo[i]); hi[i] = Math.max(hi[i], a.hi[i]); }
  const pad = cell * 2.5, B = 4; const n = [0, 1, 2].map(i => { lo[i] -= pad; return Math.ceil((hi[i] + pad - lo[i]) / cell / B) * B + 1; });
  const [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1), id = (x, y, z) => x + nx * (y + ny * z), R = cell * B * .87 + cell;
  // coarse blocks first; only refine near the surface
  for (let bz = 0; bz < nz - 1; bz += B) for (let by = 0; by < ny - 1; by += B) for (let bx = 0; bx < nx - 1; bx += B) {
    const cx = lo[0] + (bx + 2) * cell, cy = lo[1] + (by + 2) * cell, cz = lo[2] + (bz + 2) * cell, near = [];
    for (const a of P) { // conservative bounds test
      const dx = Math.max(a.lo[0] - cx, 0, cx - a.hi[0]), dy = Math.max(a.lo[1] - cy, 0, cy - a.hi[1]), dz = Math.max(a.lo[2] - cz, 0, cz - a.hi[2]);
      if (dx * dx + dy * dy + dz * dz < (R + a.k * 1.5 + .02) ** 2) near.push(a);
    }
    if (!near.some(a => !a.sub)) continue;
    const c = field(near, cx, cy, cz); if (Math.abs(c) > R * 2.2) { if (c < 0) for (let z = bz; z <= bz + B; z++) for (let y = by; y <= by + B; y++) for (let x = bx; x <= bx + B; x++) { const q = id(x, y, z); if (F[q] === 1) F[q] = -1; } continue; }
    for (let z = bz; z <= bz + B; z++) for (let y = by; y <= by + B; y++) for (let x = bx; x <= bx + B; x++) F[id(x, y, z)] = field(near, lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
  }
  const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const V = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let m = 0; const o = id(x, y, z);
    for (let k = 0; k < 8; k++) { V[k] = F[o + (k & 1) + (k >> 1 & 1) * nx + (k >> 2) * nx * ny]; if (V[k] < 0) m |= 1 << k; }
    if (!m || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of E) if ((V[a] < 0) !== (V[b] < 0)) { const t = V[a] / (V[a] - V[b]); sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++; }
    vi[o] = pos.length / 3; pos.push(lo[0] + (x + sx / c) * cell, lo[1] + (y + sy / c) * cell, lo[2] + (z + sz / c) * cell);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = id(x, y, z), s = F[o] < 0;
    if (s !== (F[o + 1] < 0)) quad(vi[o - nx - nx * ny], vi[o - nx * ny], vi[o], vi[o - nx], s);
    if (s !== (F[o + nx] < 0)) quad(vi[o - 1 - nx * ny], vi[o - nx * ny], vi[o], vi[o - 1], !s);
    if (s !== (F[o + nx * ny] < 0)) quad(vi[o - 1 - nx], vi[o - nx], vi[o], vi[o - 1], s);
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), co = new Float32Array(N * 4), ma = new Float32Array(N * 4), rg = new Float32Array(N * 4), ax = new Float32Array(N * 2), tx = new Float32Array(N * 4), e = cell * .35;
  for (let i = 0; i < N; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz;
    const near = local(P, 0, x, y, z, .05 + cell);
    for (let it = 0; it < 2; it++) {
      const d = field(near, x, y, z); gx = field(near, x + e, y, z) - field(near, x - e, y, z); gy = field(near, x, y + e, z) - field(near, x, y - e, z); gz = field(near, x, y, z + e) - field(near, x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; const mv = clamp(d, -cell * .5, cell * .5); x -= gx * mv; y -= gy * mv; z -= gz * mv;
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nor[i * 3] = gx; nor[i * 3 + 1] = gy; nor[i * 3 + 2] = gz;
    let best = 1e9, ba = near[0]; const ds = near.map(a => { const d = a.sub ? 1e3 : pd(a, x, y, z) - (a.pr || 0); if (d < best) { best = d; ba = a; } return d; });
    let W = 0, r = 0, g = 0, b = 0, m0 = 0, m1 = 0, m2 = 0; const bw = cell * .1;
    near.forEach((a, j) => { const w = Math.exp(-(ds[j] - best) / bw); if (w < .01) return; W += w; r += a.C[0] * w; g += a.C[1] * w; b += a.C[2] * w; m0 += a.m[0] * w; m1 += a.m[1] * w; m2 += a.m[2] * w; });
    let A = 1; if (ao) { const nq = local(Q, 1, x, y, z, .22); let oc = 0; for (const s of [.04, .1, .19]) oc += Math.max(0, s - field(nq, x + gx * s, y + gy * s, z + gz * s)) / s; A = clamp(1.08 - oc * .3, .35, 1); }
    co.set([r / W, g / W, b / W, A], i * 4); ma.set([m0 / W, m1 / W, m2 / W, 0], i * 4);
    if (rigW) { const w = rigW(ba.rig, x, y, z); rg.set([ba.rig, w[0], w[1], w[2]], i * 4); }
    ax[i * 2] = opt; ax[i * 2 + 1] = ba.tint; tx.set([0, 0, layerOf(ba.m), 1], i * 4);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(co, 4)); G.setAttribute('aMat', new THREE.BufferAttribute(ma, 4)); G.setAttribute('aTx', new THREE.BufferAttribute(tx, 4));
  if (rigW) { G.setAttribute('aRig', new THREE.BufferAttribute(rg, 4)); G.setAttribute('aX', new THREE.BufferAttribute(ax, 2)); }
  G.setIndex(new THREE.BufferAttribute(N > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); G.computeBoundingSphere(); return G;
}
export function merge(list) {
  const g = new THREE.BufferGeometry(); let nv = 0, ni = 0; for (const a of list) { nv += a.attributes.position.count; ni += a.index.count; }
  for (const k of Object.keys(list[0].attributes)) { const s = list[0].attributes[k].itemSize, A = new Float32Array(nv * s); let o = 0; for (const a of list) { A.set(a.attributes[k].array, o); o += a.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(A, s)); }
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, b = 0; for (const a of list) { for (let i = 0; i < a.index.count; i++) I[o++] = a.index.array[i] + b; b += a.attributes.position.count; }
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
export const sculptGB = (prims, o) => { const g = sculpt(prims, o), b = new GB(); b.p = [...g.attributes.position.array]; b.n = [...g.attributes.normal.array]; b.c = [...g.attributes.color.array]; b.m = [...g.attributes.aMat.array]; b.t = [...g.attributes.aTx.array]; b.i = [...g.index.array]; return b; };
