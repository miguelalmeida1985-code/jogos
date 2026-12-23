// Feet of the dead: near the camera a foot that touches the ground stays where it landed. The body may be shoved, squeezed
// or turned; the leg reaches back for its foot until it has to take a step. Works on the flat pose, before it is written out.
import * as THREE from 'three';
import { B } from '../rigs.js';
const PI = Math.PI, clamp = (x, a, b) => x < a ? a : x > b ? b : x, wrap = a => { a = (a + PI) % (PI * 2); return a < 0 ? a + PI : a - PI; };
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const LEG = ['l', 'r'].map(d => ['thigh_', 'calf_', 'foot_', 'ball_'].map(n => B[n + d])), PEL = B.pelvis;
const leg = () => ({ b: [0, 1, 2, 3].map(V), g: [0, 1, 2].map(Q), t: V(), yw: 0, on: 0 }), L = [leg(), leg()], gp = Q(), q1 = Q(), q2 = Q(), q3 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V();
const local = (o, i, q) => q.set(o.q[i * 4], o.q[i * 4 + 1], o.q[i * 4 + 2], o.q[i * 4 + 3]).normalize(), store = (o, i, q) => { o.q[i * 4] = q.x; o.q[i * 4 + 1] = q.y; o.q[i * 4 + 2] = q.z; o.q[i * 4 + 3] = q.w; };
export const newFeet = () => ({ live: 0, drop: 0, gx: 0, gz: 0, tx: 0, tz: 0, px: 1e9, pz: 0, f: [0, 1].map(() => ({ on: 0, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, st: 0, sx: 0, sz: 0, sy: 0 })) });
/** F: state from newFeet, o: pose, m: rig, a: the zombie (x, z, yaw, rs), hold: 0..1 how much the ground holds the feet, gnd(x, z): height of the ground */
export function plant(F, o, m, a, dt, hold, gnd) {
  const s = Math.sin(a.yaw), c = Math.cos(a.yaw), k = a.rs, off = m.off, hd = m.head; local(o, PEL, gp);
  for (let i = 0; i < 2; i++) { // where the clip puts hip, knee, ankle and ball, in body space
    const l = L[i], J = LEG[i]; let g = gp; l.b[0].set(off[J[0] * 3], off[J[0] * 3 + 1], off[J[0] * 3 + 2]).applyQuaternion(gp); l.b[0].x += o.r[0]; l.b[0].y += o.r[1]; l.b[0].z += o.r[2];
    for (let j = 0; j < 3; j++) { local(o, J[j], l.g[j]).premultiply(g); g = l.g[j]; const n = J[j + 1] * 3; l.b[j + 1].set(off[n], off[n + 1], off[n + 2]).applyQuaternion(g).add(l.b[j]); }
    v1.set(0, 0, 1).applyQuaternion(l.g[2]); l.yw = Math.atan2(v1.x, v1.z) + a.yaw;
  }
  if (gnd) { // the slope under him, read again every hand's breadth
    if (Math.abs(a.x - F.px) + Math.abs(a.z - F.pz) > .12) { const e = .28, g0 = gnd(a.x, a.z); F.tx = clamp((gnd(a.x + e, a.z) - g0) / e, -.5, .5); F.tz = clamp((gnd(a.x, a.z + e) - g0) / e, -.5, .5); if (F.px === 1e9) { F.gx = F.tx; F.gz = F.tz; } F.px = a.x; F.pz = a.z; }
    const n = 1 - Math.exp(-9 * dt); F.gx += (F.tx - F.gx) * n; F.gz += (F.tz - F.gz) * n;
  }
  const slope = Math.abs(F.gx) + Math.abs(F.gz) > .015; if (slope) tilt.setFromUnitVectors(UP, v3.set(-(F.gx * c - F.gz * s) * hold, 1, -(F.gx * s + F.gz * c) * hold).normalize());
  let sink = 0; const jump = F.live && Math.hypot(a.x - F.x, a.z - F.z) > .7;
  for (let i = 0; i < 2; i++) {
    const l = L[i], f = F.f[i], e = F.f[1 - i], b = l.b[3], wx = a.x + (b.z * s + b.x * c) * k, wz = a.z + (b.z * c - b.x * s) * k, h = b.y - hd[LEG[i][3] * 3 + 1], low = h < (f.on ? .055 : .03);
    if (!F.live || jump) { f.on = 0; f.st = 0; f.ox = f.oz = f.oy = 0; }
    if (f.on && !f.st) { const dx = f.x - wx, dz = f.z - wz, d = Math.hypot(dx, dz), y = Math.abs(wrap(l.yw - f.yaw)); if (!low) { f.on = 0; f.ox = dx; f.oz = dz; f.oy = wrap(f.yaw - l.yw); } else if ((d > .26 * k || y > .7) && (!e.st || d > .5 * k)) { f.st = 1e-3; f.sx = dx; f.sz = dz; f.sy = wrap(f.yaw - l.yw); f.T = clamp(.3 - d * .16, .16, .26); } }
    else if (!f.on && low) { f.on = 1; const d = Math.hypot(f.ox, f.oz), q = d > .16 * k ? .16 * k / d : 1; f.x = wx + f.ox * q; f.z = wz + f.oz * q; f.yaw = l.yw + f.oy; f.ox = f.oz = f.oy = 0; }
    let dx, dz, dy, up = 0;
    if (f.st) { f.st = Math.min(1, f.st + dt / f.T); const q = 1 - f.st * f.st * (3 - 2 * f.st); dx = f.sx * q; dz = f.sz * q; dy = f.sy * q; up = Math.sin(PI * f.st) * (.05 + .1 * Math.min(1, Math.hypot(f.sx, f.sz) / .5)); if (f.st >= 1) { f.st = 0; f.on = 1; f.x = wx; f.z = wz; f.yaw = l.yw; } }
    else if (f.on) { dx = f.x - wx; dz = f.z - wz; dy = wrap(f.yaw - l.yw); }
    else { const q = Math.exp(-11 * dt); f.ox *= q; f.oz *= q; f.oy *= q; dx = f.ox; dz = f.oz; dy = f.oy; }
    dx *= hold / k; dz *= hold / k; dy = clamp(dy, -.8, .8) * hold; l.dy = dy; q1.setFromAxisAngle(UP, dy); // ankle that keeps the ball in place while the foot turns about it
    const gy = slope ? clamp(F.gx * (wx - a.x + dx * k) + F.gz * (wz - a.z + dz * k), -.3, .3) / k * hold : 0; l.t.copy(l.b[2]).sub(b).applyQuaternion(q1); if (slope) l.t.applyQuaternion(tilt); l.t.add(b); l.t.y += gy; l.t.x += dx * c - dz * s; l.t.z += dx * s + dz * c; l.t.y += up * hold; l.move = Math.abs(dx) + Math.abs(dz) + up + Math.abs(dy) > .002 || slope;
    const n1 = LEG[i][1] * 3, n2 = LEG[i][2] * 3; l.l1 = Math.hypot(off[n1], off[n1 + 1], off[n1 + 2]); l.l2 = Math.hypot(off[n2], off[n2 + 1], off[n2 + 2]); const R = (l.l1 + l.l2) * .985, w = Math.hypot(l.t.x - l.b[0].x, l.t.z - l.b[0].z); if (l.move && w < R) sink = Math.max(sink, l.b[0].y - l.t.y - Math.sqrt(R * R - w * w));
  }
  F.live = 1; F.x = a.x; F.z = a.z; F.drop += (clamp(sink, 0, slope ? .22 : .14) * hold - F.drop) * (1 - Math.exp(-14 * dt)); if (F.drop > .001) { o.r[1] -= F.drop; for (const l of L) { l.b[0].y -= F.drop; l.b[1].y -= F.drop; l.b[2].y -= F.drop; l.move = true; } }
  for (let i = 0; i < 2; i++) {
    const l = L[i]; if (!l.move) continue; const J = LEG[i], H = l.b[0], l1 = l.l1, l2 = l.l2, n = v1.copy(l.t).sub(H), len = n.length() || 1, D = clamp(len, Math.abs(l1 - l2) + .02, (l1 + l2) * .997); n.divideScalar(len);
    const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); v4.set(0, 0, 1).applyQuaternion(l.g[2]).setY(0).normalize(); const pole = v2.copy(l.b[1]).sub(H).addScaledVector(v4, .05); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const kn = v3.copy(n).multiplyScalar(x).addScaledVector(pole, h), an = v4.copy(n).multiplyScalar(D);
    q1.setFromUnitVectors(v5.copy(l.b[1]).sub(H).normalize(), v2.copy(kn).normalize()); v5.copy(l.b[2]).sub(l.b[1]).applyQuaternion(q1).normalize(); q2.setFromUnitVectors(v5, v2.copy(an).sub(kn).normalize()).multiply(q1).multiply(l.g[1]); q1.multiply(l.g[0]); q3.setFromAxisAngle(UP, l.dy).multiply(l.g[2]); if (slope) q3.premultiply(tilt);
    store(o, J[2], q3.premultiply(v5q.copy(q2).invert())); store(o, J[1], q2.premultiply(v5q.copy(q1).invert())); store(o, J[0], q1.premultiply(v5q.copy(gp).invert()));
  }
}
const v5q = Q(), tilt = Q();
