// Procedural model builder. Parts are merged into one geometry whose vertices know which joints move them.
import * as THREE from 'three';
import { J, MAX_J } from './materials.js';
import { noise2, TAU, RNG } from './util.js';
export { J };

const _c = new THREE.Color();
export class Rig {
  constructor() { this.parts = []; this.j = []; this.stack = []; }
  joint(kind, pivot = [0, 0, 0], axis = [0, 1, 0], amp = 0, speed = 1, phase = 0, extra = 0) {
    if (this.j.length >= MAX_J) throw new Error('too many joints');
    this.j.push([...pivot, kind, ...axis, amp, speed, phase, extra, 0]); return this.j.length - 1;
  }
  /** o: c colour, g glow, m metal, r rough, j [joints child→parent], p position, e euler, s scale, smooth */
  add(geo, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const s = o.s === undefined ? [1, 1, 1] : Array.isArray(o.s) ? o.s : [o.s, o.s, o.s];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(o.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.e || [0, 0, 0]))), new THREE.Vector3(...s));
    g.applyMatrix4(m); if (m.determinant() < 0) { const P = g.attributes.position; for (let i = 0; i < P.count; i += 3) for (const at of Object.values(g.attributes)) { const A = at.array, n = at.itemSize; for (let q = 0; q < n; q++) { const t = A[(i + 1) * n + q]; A[(i + 1) * n + q] = A[(i + 2) * n + q]; A[(i + 2) * n + q] = t; } } }
    if (!o.smooth) g.computeVertexNormals();
    this.parts.push({ g, o }); return this;
  }
  build() {
    let n = 0; for (const p of this.parts) n += p.g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 4), mat = new Float32Array(n * 2), jj = new Float32Array(n * 3); let k = 0;
    for (const { g, o } of this.parts) {
      const c = g.attributes.position.count; pos.set(g.attributes.position.array, k * 3); nor.set(g.attributes.normal.array, k * 3); _c.set(o.c ?? 0x888888);
      const js = o.j === undefined ? [] : Array.isArray(o.j) ? o.j : [o.j];
      for (let i = 0; i < c; i++) {
        const q = k + i; col[q * 4] = _c.r; col[q * 4 + 1] = _c.g; col[q * 4 + 2] = _c.b; col[q * 4 + 3] = o.g || 0;
        mat[q * 2] = o.m ?? 0; mat[q * 2 + 1] = o.r ?? .8; for (let a = 0; a < 3; a++) jj[q * 3 + a] = js[a] ?? -1;
      }
      k += c; g.dispose();
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); G.setAttribute('aMat', new THREE.BufferAttribute(mat, 2)); G.setAttribute('aJ', new THREE.BufferAttribute(jj, 3));
    const u = new Float32Array(MAX_J * 12); this.j.forEach((q, i) => u.set(q, i * 12));
    const joints = []; for (let i = 0; i < MAX_J * 3; i++) joints.push(new THREE.Vector4().fromArray(u, i * 4));
    this.parts.length = 0; return { geometry: G, joints };
  }
}

// ---------- shapes ----------
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
export const cyl = (a, b, h, n = 8, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
export const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
export const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const orb = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);
export const torus = (r, t, n = 28, m = 6, arc = TAU) => new THREE.TorusGeometry(r, t, m, n, arc);
export const lathe = (pts, n = 12) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), n);
// Bevelled block: reads as carved stone or forged metal instead of a plain box.
export function slab(x, y, z, b = .12) {
  const s = new THREE.Shape(), w = x / 2 - b, d = z / 2 - b; s.moveTo(-w, -d - b); s.lineTo(w, -d - b); s.lineTo(w + b, -d); s.lineTo(w + b, d); s.lineTo(w, d + b); s.lineTo(-w, d + b); s.lineTo(-w - b, d); s.lineTo(-w - b, -d); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, y - b * 1.2), bevelEnabled: true, bevelThickness: b * .6, bevelSize: b * .6, bevelSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, -y / 2 + b * .6, 0); g.deleteAttribute('uv'); return g;
}
export function crystal(r, h, n = 6, tip = .3) {
  const g = new THREE.CylinderGeometry(r * .82, r * .55, h * (1 - tip), n, 1); g.translate(0, h * (1 - tip) / 2, 0); const p = g.attributes.position; const top = h * (1 - tip);
  for (let i = 0; i < p.count; i++) if (p.getY(i) > top - .001 && Math.hypot(p.getX(i), p.getZ(i)) < .001) p.setXYZ(i, r * .15, h, r * .1);
  return g;
}
export function gem(r, h) { return new THREE.OctahedronGeometry(1, 0).scale(r, h, r); }
export function rock(r, seed = 1, sq = 1, d = 2, rough = .5) {
  const g = new THREE.IcosahedronGeometry(1, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = 1 + (noise2(x * 1.7 + seed * 9.1 + 5, y * 1.7 + z * 1.3 + 5, seed) - .5) * rough * 1.6 + (noise2(x * 4 + 11, z * 4 + y * 3 + 11, seed + 3) - .5) * rough * .5; p.setXYZ(i, x * r * n, y * r * n * sq, z * r * n); }
  return g;
}
// Tapered tube through points [x,y,z,radius]: limbs, horns, roots, tentacles.
export function limb(pts, n = 6) {
  const P = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), v = [], idx = [], up = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  P.forEach((p, i) => {
    t.copy(P[Math.min(i + 1, P.length - 1)]).sub(P[Math.max(i - 1, 0)]).normalize(); up.set(0, 1, 0); if (Math.abs(t.y) > .9) up.set(0, 0, 1);
    a.crossVectors(up, t).normalize(); b.crossVectors(t, a);
    for (let k = 0; k < n; k++) { const w = k / n * TAU, r = pts[i][3]; v.push(p.x + (a.x * Math.cos(w) + b.x * Math.sin(w)) * r, p.y + (a.y * Math.cos(w) + b.y * Math.sin(w)) * r, p.z + (a.z * Math.cos(w) + b.z * Math.sin(w)) * r); }
  });
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < n; k++) { const q = i * n + k, r = i * n + (k + 1) % n; idx.push(q, r, q + n, r, r + n, q + n); }
  const s = v.length / 3; v.push(P[0].x, P[0].y, P[0].z, P.at(-1).x, P.at(-1).y, P.at(-1).z); const l = (P.length - 1) * n;
  for (let k = 0; k < n; k++) { idx.push(s, (k + 1) % n, k, s + 1, l + k, l + (k + 1) % n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Curved blade or petal.
export function petal(w, h, curl = .5, thick = .06, n = 6) {
  const v = [], idx = []; for (let i = 0; i <= n; i++) { const t = i / n, ww = w * Math.sin(Math.PI * Math.min(1, t * .85 + .12)) * (1 - t * .35), y = h * t, z = curl * t * t * h; v.push(-ww, y, z + ww * .45, 0, y, z - thick, ww, y, z + ww * .45, 0, y, z + thick * 1.6); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const rngFor = (s) => new RNG(s);
