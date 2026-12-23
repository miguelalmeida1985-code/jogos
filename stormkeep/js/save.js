// Persistent progress in localStorage. Every access is guarded: some browsers block storage.
import { RANKS } from './config.js';
const KEY = 'stormkeep.v1';
const DEF = { best: 0, highest: 0, wins: 0, losses: 0, runs: 0, kills: 0, xp: 0, ach: {}, run: null, seen: 0, tier: 0,
  set: { quality: 'high', auto: true, master: .8, music: .55, sfx: .8, amb: .6, mute: false, shake: true, flash: 1, numbers: true, autoLaunch: false } };
let mem = null;
export const store = {
  load() {
    if (mem) return mem; let d = {}; try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* blocked or damaged: start fresh */ }
    mem = { ...DEF, ...d, ach: { ...d.ach }, set: { ...DEF.set, ...d.set } }; return mem;
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* storage unavailable */ } },
  wipe() { const set = mem.set; mem = { ...DEF, ach: {}, set }; this.save(); return mem; },
};
export const rankOf = (xp) => { let r = 0; RANKS.forEach((q, i) => { if (xp >= q.xp) r = i; }); return r; };
export function legacyOf(xp) { const l = { gold: 0, reroll: 0, life: 0, wrath: 1 }; for (let i = 0; i <= rankOf(xp); i++) { const r = RANKS[i]; l.gold += r.gold || 0; l.reroll += r.reroll || 0; l.life += r.life || 0; l.wrath *= r.wrath || 1; } return l; }
export const tierOpen = (i, s = store.load()) => i === 0 || (i === 1 ? s.highest >= 13 : s.wins > 0);
