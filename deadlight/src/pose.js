// CPU side of the character rig: pose authoring, blending and hand tracking.
import * as THREE from 'three';
import { lerp, clamp, smooth, TAU } from './util.js';
export const newPose = () => ({ tor: [0, 0, 0], y: 0, head: [0, 0, 0], aL: [0, 0, 0, 0], aR: [0, 0, 0, 0], lL: [0, 0, 0, 0], lR: [0, 0, 0, 0], root: [0, 0, 0], sq: 0, wr: 0, wy: 0, wz: 0 });
const KA = ['tor', 'head', 'aL', 'aR', 'lL', 'lR', 'root'], KN = ['y', 'sq', 'wr', 'wy', 'wz'];
export function mix(a, b, t, out = a, keys) { for (const k of KA) if (!keys || keys.includes(k)) for (let i = 0; i < a[k].length; i++) out[k][i] = lerp(a[k][i], b[k][i], t); for (const k of KN) if (!keys || keys.includes(k)) out[k] = lerp(a[k], b[k], t); return out; }
// ph: stride phase; m: 0 still .. 1 walk .. 2 run .. 3 sprint
export function locomotion(p, ph, m, time, seed = 0) {
  const s = Math.sin(ph), c = Math.cos(ph), w = clamp(m), r = clamp(m - 1, 0, 2), br = Math.sin(time * 2 + seed), idle = 1 - w; const A = (.42 + .34 * r) * w;
  p.lL = [s * A + idle * .04, .05, (Math.max(0, -c) * (.6 + .62 * r) + .08) * w + .04, 0]; p.lR = [-s * A - idle * .06, .05, (Math.max(0, c) * (.6 + .62 * r) + .08) * w + .04, 0];
  p.y = Math.abs(c) * (.035 + .035 * r) * w - .02 * w + br * .006 * idle; p.tor = [.04 + .11 * r + br * .015, s * .12 * w, 0]; p.head = [-.03 - .07 * r + br * .02, -s * .1 * w + Math.sin(time * .5 + seed) * .22 * idle, 0];
  p.aL = [-s * (.5 + .32 * r) * w + .05 + br * .03, 0, .1 + .05 * idle, .3 + .6 * r * .7 + .2 * w]; p.aR = [s * (.5 + .32 * r) * w + .05 + br * .03, 0, .1 + .05 * idle, .3 + .6 * r * .7 + .2 * w]; p.root = [0, s * .035 * w, 0]; p.sq = 0; p.wr = -.25; p.wy = 0; p.wz = 0; return p;
}
const m1 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), o = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), t = new THREE.Vector3();
const about = (M, piv, sx, ax, ay, az) => { o.set(piv.x * sx, piv.y, piv.z); q.setFromEuler(e.set(ax, ay, az, 'YXZ')); m1.compose(t.copy(o).sub(o.clone().applyQuaternion(q)), q, ONE); M.multiply(m1); };
// world matrix of a hand; side: +1 left, -1 right. Mirrors the vertex shader exactly.
export function handMatrix(out, p, piv, base, side, hand) {
  out.copy(base); q.setFromEuler(e.set(p.root[0], p.root[2], p.root[1], 'YXZ')); m1.compose(t.set(0, 0, 0), q, ONE); out.multiply(m1); m1.makeTranslation(0, p.y, 0); out.multiply(m1); m1.makeScale(1 - p.sq * .5, 1 + p.sq, 1 - p.sq * .5); out.multiply(m1); about(out, piv[0], 1, p.tor[0], p.tor[1], p.tor[2]);
  const a = side > 0 ? p.aL : p.aR; about(out, piv[2], side, -a[0], a[1], a[2] * side); about(out, piv[3], side, -a[3], 0, 0); q.setFromEuler(e.set(p.wr, p.wy * side, p.wz * side, 'YXZ')); m1.compose(t.set(hand[0] * side, hand[1], hand[2]), q, ONE); return out.multiply(m1);
}
export function upload(u, p) { const U = u.uPose.value; U[0].set(p.tor[0], p.tor[1], p.tor[2], p.y); U[1].set(p.head[0], p.head[1], p.head[2], 0); U[2].set(...p.aL); U[3].set(...p.aR); U[4].set(...p.lL); U[5].set(...p.lR); U[6].set(p.root[0], p.root[1], p.root[2], p.sq); }
