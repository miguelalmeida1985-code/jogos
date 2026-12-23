// Everything the player can build. The shapes are sculpted in the art pipeline (assets/world/fort.glb, meshes b_<structure>_<part>).
// Parts: base (static), head (aims, turns at height hy, muzzle at mz forward and my up), post and arm (auto-joining walls), leaf (gate doors).
const HEAD = { basic: [.75, 1.05, .58], mgun: [.75, 1.3, .62], shot: [.75, .95, .62], sniper: [3.25, 1.8, .6], flamer: [.75, 1.1, .6], tesla: [2.9, 0, .2], rocket: [.75, .7, .7], aegis: [1.25, .75, .36] };
export const PARTS = {};
for (const k of ['w1', 'w2', 'w3', 'w4', 'w5']) PARTS[k] = { post: true, arm: true };
for (const k of ['g1', 'g2', 'g3']) PARTS[k] = { base: true, leaf: true };
for (const k of ['spikes', 'wire', 'bear', 'shock', 'flame', 'mine', 'tar', 'watch', 'storage', 'workshop', 'generator', 'ammofab', 'medic', 'repair', 'barracks', 'lab']) PARTS[k] = { base: true };
for (const k in HEAD) { const [hy, mz, my] = HEAD[k]; PARTS[k] = { base: true, head: true, hy, mz, my }; }
export const partName = (k, p) => `b_${k}_${p}`;
export const FORT = Object.keys(PARTS).flatMap(k => Object.keys(PARTS[k]).filter(p => PARTS[k][p] === true).map(p => partName(k, p)));
