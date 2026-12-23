// One set of clips per build of body (man-sized, heavy, legless), fitted to each model when it loads:
// rotations are shared, the pelvis path and the walking speed follow the model's leg length, and every frame is
// put back on the ground. Each clip also exists mirrored under name + '~', so a crowd has twice the variety for free.
import { NB, B, BODY } from '../rigs.js';

const SWAP = Int16Array.from(BODY.map(n => B[n.endsWith('_l') ? n.slice(0, -1) + 'r' : n.endsWith('_r') ? n.slice(0, -1) + 'l' : n]));
const G = new Float32Array(NB * 4), P = new Float32Array(NB * 3);
/** height of the lowest part of the body above where it should touch the ground */
function lowest(m, q, at, rx, ry, rz) {
  let lo = 1e9; for (let b = 0; b < NB; b++) {
    const i = b * 4; let x = q[at + i], y = q[at + i + 1], z = q[at + i + 2], w = q[at + i + 3]; const p = m.par[b]; let py;
    if (p < 0) { P[0] = rx; P[1] = py = ry; P[2] = rz; } else {
      const j = p * 4, a = G[j], c = G[j + 1], e = G[j + 2], d = G[j + 3], ox = m.off[b * 3], oy = m.off[b * 3 + 1], oz = m.off[b * 3 + 2], tx = 2 * (c * oz - e * oy), ty = 2 * (e * ox - a * oz), tz = 2 * (a * oy - c * ox);
      P[b * 3] = P[p * 3] + ox + d * tx + c * tz - e * ty; P[b * 3 + 1] = py = P[p * 3 + 1] + oy + d * ty + e * tx - a * tz; P[b * 3 + 2] = P[p * 3 + 2] + oz + d * tz + a * ty - c * tx;
      const X = d * x + a * w + c * z - e * y, Y = d * y - a * z + c * w + e * x, Z = d * z + a * y - c * x + e * w; w = d * w - a * x - c * y - e * z; x = X; y = Y; z = Z;
    }
    G[i] = x; G[i + 1] = y; G[i + 2] = z; G[i + 3] = w; const r = b >= B.thigh_l && (b === B.foot_l || b === B.foot_r || b === B.ball_l || b === B.ball_r) ? m.head[b * 3 + 1] : b === B.hand_l || b === B.hand_r ? .04 : .085; if (py - r < lo) lo = py - r;
  } return lo;
}
/** clips of `src` (a loaded clip file) as played by model m */
export function fit(m, src) {
  const out = {}, k = m.hip / src.hip, x0 = src.head[0], y0 = src.head[1], z0 = src.head[2], X0 = m.head[0], Y0 = m.head[1], Z0 = m.head[2];
  for (const n in src.clips) {
    const c = src.clips[n], r = new Float32Array(c.r.length); for (let f = 0; f < c.n; f++) { const i = f * 3, x = X0 + (c.r[i] - x0) * k, y = Y0 + (c.r[i + 1] - y0) * k, z = Z0 + (c.r[i + 2] - z0) * k, d = lowest(src, c.q, f * NB * 4, c.r[i], c.r[i + 1], c.r[i + 2]) * k - lowest(m, c.q, f * NB * 4, x, y, z); r[i] = x; r[i + 1] = y + d; r[i + 2] = z; }
    const e = Object.assign(Object.create(Object.getPrototypeOf(c)), c, { r, speed: c.speed * k }); out[n] = e;
    if (!c.mq) { const q = c.mq = new Float32Array(c.q.length); for (let f = 0; f < c.n; f++) for (let b = 0; b < NB; b++) { const i = (f * NB + b) * 4, j = (f * NB + SWAP[b]) * 4; q[i] = c.q[j]; q[i + 1] = -c.q[j + 1]; q[i + 2] = -c.q[j + 2]; q[i + 3] = c.q[j + 3]; } }
    const s = r.slice(); for (let i = 0; i < s.length; i += 3) s[i] = -s[i]; out[n + '~'] = Object.assign(Object.create(Object.getPrototypeOf(c)), c, { name: n + '~', q: c.mq, r: s, speed: c.speed * k });
  } return out;
}
