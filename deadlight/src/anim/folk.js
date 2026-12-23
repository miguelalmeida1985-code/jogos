// What the survivors do while nothing attacks: stand watch with the rifle upright, walk over to somebody for a talk
// (one tells, the other listens, then the other way round), go to the edge of the camp and look out. An enemy, a hit or the night ends it.
const hyp = Math.hypot, rr = (a, b) => a + Math.random() * (b - a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const part = n => { const m = n.mate; n.mate = null; if (m && m.mate === n) { m.mate = null; m.think = Math.min(m.think, rr(.5, 3)); } };

/** where to next; called when a survivor has been long enough in one place */
export function plan(n, g, night) {
  part(n); n.out = 0; const home = n.i * 2.4, q = Math.random(); if (night) { spot(n, home, 5.2); n.think = rr(3, 8); return; }
  if (q < .24) {
    const f = g.npcs.filter(o => o !== n && !o.down && !o.rising && !o.mate && !(o.hot > 0) && hyp(o.vx, o.vz) < .1 && hyp(o.x - n.x, o.z - n.z) < 15 && hyp(o.x, o.z) < 12)[0];
    if (f) { const d = hyp(n.x - f.x, n.z - f.z) || 1; n.mate = f; f.mate = n; n.tx = f.x + (n.x - f.x) / d * 1.3; n.tz = f.z + (n.z - f.z) / d * 1.3; f.tx = f.x; f.tz = f.z; f.out = 0; n.think = f.think = rr(15, 24); n.word = f.word = g.time; return; }
  }
  if (q < .6) { n.out = 1; spot(n, home, 8.2); n.think = rr(12, 22); return; }
  spot(n, home, 6.5); n.think = rr(9, 18);
}
function spot(n, home, rad) { const a = home + rr(-.7, .7), r = rad + rr(-1, 1.5); n.tx = Math.cos(a) * r; n.tz = Math.sin(a) * r; }

const POSE = ['n_shoulder', 'n_scan', 'n_shade', 'n_kneel'];
/** how he waits: something else than last time, and than anybody near him is doing right now */
function pose(n, g, C) {
  if (n.pose && n.folk) return n.pose; const l = POSE.filter(k => C[k]?.name === k && k !== n.pose && !(k === 'n_kneel' && hyp(n.x, n.z) < 4)), f = l.filter(k => !g.npcs.some(o => o !== n && !o.down && o.folk && o.pose === k));
  const q = f.length ? f : l; return n.pose = q[Math.random() * q.length | 0] || 'n_shoulder';
}

/** the act for this frame, or null; turns the body towards whoever or whatever it is about */
export function rest(n, g, dt, busy) {
  const C = n.body.cl, S = n.S, P = g.P; if (busy || g.phase === 'night' || !C.n_talk || C.n_talk.name !== 'n_talk') { if (busy && n.mate) part(n); n.still = 0; n.folk = null; S.gripL = 1; return null; }
  // the night is over: one cheers, the others let go of it
  if (g.phase !== 'dawn') n.dawn = 0; else if (!n.dawn && C.n_relief?.name === 'n_relief') { n.dawn = 1; part(n); const up = g.npcs.filter(o => !o.down); n.ease = { clip: up[g.day % up.length] === n ? 'n_cheer' : 'n_relief', t: -rr(.3, 1.6) }; }
  if (n.ease) { const e = n.ease; n.tx = n.x; n.tz = n.z; n.think = Math.max(n.think, .5); if (hyp(n.vx, n.vz) < .3) e.t += dt; if (e.t < 0) { S.gripL = 1; return null; } if (e.t < C[e.clip].len - .1) { S.gripL = e.clip === 'n_cheer' ? 1 : 0; return n.folk = { id: 'dawn_' + e.clip, clip: e.clip, t: e.t, legs: 1, full: 1, fade: .3 }; } n.ease = null; n.folk = null; n.think = rr(2, 6); }
  n.still = hyp(n.vx, n.vz) < .12 ? (n.still || 0) + dt : 0; if (n.still < .35) { n.folk = null; S.gripL = 1; return null; }
  const m = n.mate, dp = P.dead ? 99 : hyp(P.x - n.x, P.z - n.z); let clip = pose(n, g, C), to;
  if (m && hyp(m.x - n.x, m.z - n.z) < 2.1) { to = Math.atan2(m.x - n.x, m.z - n.z); clip = m.still > .35 ? (((g.time - n.word) / 7 | 0) + (n.i > m.i ? 1 : 0)) % 2 ? 'n_listen' : 'n_talk' : 'n_listen'; }
    else if (dp < 5 && n.say) { to = Math.atan2(P.x - n.x, P.z - n.z); clip = 'n_talk'; }
  else if (dp < 2.6) to = Math.atan2(P.x - n.x, P.z - n.z); else if (n.out) to = Math.atan2(n.x, n.z);
  if (to !== undefined) { const d = wrap(to - n.yaw); if (Math.abs(d) > .04) n.yaw += d * (1 - Math.exp(-4.5 * dt)); if (Math.abs(d) > .5 && !n.folk) return null; }
  const f = n.folk && n.folk.clip === clip ? n.folk : (n.folk = { id: 'folk_' + clip, clip, t: POSE.includes(clip) && clip !== 'n_shade' ? (n.i * 3.7 + g.time) % C[clip].len : 0, legs: 1, full: 1, fade: clip === 'n_kneel' ? .75 : .5 });
  f.t = (f.t + dt) % C[clip].len; S.gripL = clip === 'n_scan' ? 1 : 0; return f;
}
