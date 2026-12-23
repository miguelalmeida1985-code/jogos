// Boot, settings, the frame loop and moving between the menu and a run.
import { Renderer, PRESETS } from './renderer.js';
import { U } from './shaders.js';
import { World } from './world.js';
import { surfaces } from './surfaces.js';
import { loadAll, setTextureCap, M } from './rigs.js';
import { ESSENTIAL, REST } from './undead.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { UI, DIFFS } from './ui.js';
import { effectTextures } from './fx.js';
import { Game } from './game.js';
import { put, get } from './save.js';
import { clamp, damp } from './util.js';
const $ = s => document.getElementById(s), Q = new URLSearchParams(location.search);
const DEF = { q: 'high', scale: 1, adapt: true, dof: true, fps: false, master: .8, sfx: .9, music: .6, shake: 1, numbers: true, us: 1, gore: true, diff: 'normal' };
const guess = gl => { try { const e = gl.getExtension('WEBGL_debug_renderer_info'), n = (e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '') + ''; if (/swiftshader|llvmpipe|software/i.test(n)) return 'low'; if (/RTX|RX [67]\d|Apple M[2-9]|Apple M\d (Pro|Max|Ultra)|Arc/i.test(n)) return 'high'; if (/Intel|UHD|Iris|Mali|Adreno|Vega \d\b/i.test(n)) return 'medium'; } catch { } return 'high'; };
// whether this tab was in a game: it survives a reload, so the game can come back by itself
const tab = { get on() { try { return !!sessionStorage.getItem('deadlight.on'); } catch { return false; } }, set on(v) { try { v ? sessionStorage.setItem('deadlight.on', '1') : sessionStorage.removeItem('deadlight.on'); } catch { } } };

class App {
  constructor() { this.set = { ...DEF }; this.audio = new AudioSys(); this.g = null; this.acc = 0; this.fpsA = 60; this.res = 1; }
  async boot() {
    const s = await get('settings'); this.R = new Renderer($('view')); if (s) Object.assign(this.set, s); else this.set.q = guess(this.R.gl.getContext()); if (Q.get('q')) this.set.q = Q.get('q'); this.input = new Input($('view')); this.ui = new UI(this); for (const k in this.set) this.applySet(k, 1); this.gfx();
    const bar = (k, m) => { $('bootbar').style.width = k * 100 + '%'; $('bootmsg').textContent = m; }; setTextureCap({ low: 512, medium: 1024 }[this.set.q] || 2048, this.R.gl); surfaces(this.set.q, this.R.gl); effectTextures(this.set.q); let have = 0; const first = loadAll(['hero_head', 'hero_anims', 'survivor', 'weapons', 'props', 'fort', 'tactical', ...ESSENTIAL], (d, n) => { have = d / n; });
    const jobs = [...World.prepare().map(f => [f, 'Planting the island']), ...this.audio.bake().map(f => [f, 'Tuning the foghorn'])]; let t = performance.now(); for (let i = 0; i < jobs.length; i++) { jobs[i][0](); if (performance.now() - t > 28) { bar(i / jobs.length * .5, jobs[i][1]); await new Promise(r => setTimeout(r)); t = performance.now(); } }
    { const h = setInterval(() => bar(.5 + have * .45, 'Waking the dead'), 120); try { await first; } finally { clearInterval(h); } } World.adopt(M.props, M.fort); bar(1, 'Raising the island'); await new Promise(r => setTimeout(r, 20)); try { await Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1500))]); } catch { }
    addEventListener('resize', () => { this.R.resize(); this.ui.fit(this.set.us); }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.g && !this.g.demo) { if (!this.ui.modal && !this.g.over) this.ui.pause(); else this.save(); this.audio.c?.suspend?.(); } else this.audio.c?.resume?.(); }); addEventListener('pagehide', () => this.save()); $('view').addEventListener('webglcontextlost', () => this.dark()); addEventListener('pointerdown', () => this.audio.start()); addEventListener('keydown', () => this.audio.start());
    const more = loadAll(['walker_c', 'walker_d', ...REST.filter(k => !/^walker/.test(k)), 'military', 'elite', 'folk_a', 'folk_b', 'folk_c', 'folk_d'], null, 2).catch(e => console.error(e)); if (tab.on && await get('run')) { await more; await this.cont(); this.ui.pause('The page was reloaded while you were playing. Your game is where you left it.'); } else await this.toMenu(); $('boot').style.opacity = 0; setTimeout(() => $('boot').remove(), 850); this.last = performance.now(); if (!Q.has('manual')) requestAnimationFrame(this.loop);
  }
  applySet(k, boot) { const s = this.set, a = this.audio; if (['master', 'sfx', 'music'].includes(k)) { a.v[k] = s[k]; a.vol(); } if (k === 'us') this.ui.fit(s.us); if (k === 'fps') this.fpsEl(); if (!boot) { if (['q', 'scale', 'adapt'].includes(k)) this.gfx(); this.saveSet(); } }
  gfx() { const p = { ...PRESETS[this.set.q] }; p.scale *= this.set.scale * (this.set.adapt ? this.res : 1); const old = this.R.p; if (old && old.q === this.set.q) { this.R.p.scale = p.scale; this.R.resize(); return; } p.q = this.set.q; this.R.configure(p); if (this.g) this.g.W.grass(p.grass); }
  fpsEl() { let e = $('fps'); if (!this.set.fps) return e?.remove(); if (!e) { e = document.createElement('div'); e.id = 'fps'; e.style.cssText = 'position:fixed;right:8px;bottom:4px;font:600 13px monospace;color:#9fdc8f;z-index:9;pointer-events:none'; document.body.append(e); } }
  saveSet() { put('settings', this.set); }
  /** 'run' is the game as it stands, written every few seconds; 'dawn' is the last morning, which a lost night goes back to */
  async save(dawn) { const g = this.g; if (!g || g.demo || g.over === 'lost') return false; const d = g.save(); if (dawn) put('dawn', d); return put('run', d); }
  async lost() { const { seed } = this.g, d = await get('dawn'); if (d?.seed === seed) put('run', d); }
  /** the graphics card let go of the page: keep the game, and offer the reload that brings it back */
  dark() { this.save(); this.ui.open('dark', '<h2>The picture was lost</h2><p>The graphics card stopped answering. Your game is saved: reload and you are back where you were.</p><button class="btn pri">Reload</button>', 'end').querySelector('button').onclick = () => location.reload(); }
  swap(g) { const o = this.g; this.g = null; o?.dispose(); this.g = g(); }
  async toMenu() { tab.on = false; const has = await get('run'); this.swap(() => demo(this)); this.R.post.fade = 1; this.audio.mode = 'menu'; this.ui.menu(has); }
  start(o) { this.ui.close(); this.swap(() => new Game(this, { ...o, diffV: DIFFS[o.diff][2] })); tab.on = true; this.save(1); this.R.post.fade = 1; this.ui.show(true); this.ui.banner('Day 1', 'Gather, build, and be back before dark', '', 4.5); this.audio.duck(1); }
  async cont(k = 'run') { const d = await get(k) || await get('run'); if (!d) return this.toMenu(); tab.on = true; const m = await get('dawn'); if (m?.seed !== d.seed || m.day > d.day) put('dawn', d); this.ui.close(); this.swap(() => { const g = new Game(this, { seed: d.seed, diff: d.diff, diffV: DIFFS[d.diff][2], load: 1 }); g.load(d); return g; }); this.R.post.fade = 1; this.ui.show(true); this.ui.banner(this.g.phase === 'night' ? `Night ${d.day}` : `Day ${d.day}`, 'Welcome back', '', 3); }
  keys() { // menu keys work while the world is frozen
    const I = this.input, u = this.ui, m = u.modal; if (!m) { if (I.esc && this.g && !this.g.demo && !this.g.over) { if (this.g.build) this.g.toggleBuild(false); else u.pause(); } return; } if (m === 'level') { for (let i = 0; i < 3; i++) if (I.tap('Digit' + (i + 1))) u.take(i); } if (m === 'book' && (I.esc || I.inv || I.map)) { u.close(); I.inv = I.map = I.esc = false; } else if (m === 'pause' && I.esc) u.close(); else if (m === 'settings' && I.esc) u.back?.();
    if (I.usingPad && I.pad) { const b = [...u.$layer.querySelectorAll('button:not(:disabled),.slot[tabindex]')]; if (b.length) { const d = (I.pad.axes[0] > .5 || I.pad.axes[1] > .5 || I.pad.buttons[13]?.pressed || I.pad.buttons[15]?.pressed ? 1 : 0) - (I.pad.axes[0] < -.5 || I.pad.axes[1] < -.5 || I.pad.buttons[12]?.pressed || I.pad.buttons[14]?.pressed ? 1 : 0); if (d && !(this.nav > performance.now())) { this.nav = performance.now() + 210; const i = b.indexOf(document.activeElement); b[(i + d + b.length) % b.length].focus(); } if (I.dodge) (b.includes(document.activeElement) ? document.activeElement : b[0]).click(); if (I.rclick && u.back) u.back(); } } }
  frame(dt) {
    const g = this.g; if (!g) return; const I = this.input; I.enabled = !this.ui.modal; I.frame(g.camYaw, g.P, g.ground); this.keys(); if (g !== this.g) { I.end(); return; } const frozen = this.ui.modal && !g.demo; if (g.demo) demoCam(g, dt); if (!frozen) g.step(dt); g.draw(dt, frozen); if (!g.demo) this.ui.hud(dt); this.audio.update(dt); I.end();
  }
  loop = t => { requestAnimationFrame(this.loop); const raw = (t - this.last) / 1000; this.last = t; if (raw <= 0) return; this.fpsA = damp(this.fpsA, 1 / Math.max(raw, .001), 1.2, Math.min(raw, .2)); this.frame(Math.min(raw, .05)); if (this.set.fps && $('fps')) $('fps').textContent = `${this.fpsA.toFixed(0)} fps · ${this.R.w}×${this.R.h} · ${this.R.stats?.calls} draws`; if (this.set.adapt && !document.hidden) { this.at = (this.at || 0) + raw; if (this.at > 1.6) { this.at = 0; const o = this.res; if (this.fpsA < 38 && this.res <= .56 && this.set.q !== 'low') { const Q = ['low', 'medium', 'high', 'ultra']; this.set.q = Q[Q.indexOf(this.set.q) - 1]; this.res = .85; this.gfx(); this.saveSet(); this.ui.toast(`Graphics set to ${this.set.q} to keep it smooth`); } else if (this.fpsA < 50) this.res = Math.max(.5, this.res - (this.fpsA < 32 ? .15 : .07)); else if (this.fpsA > 58.5 && this.res < 1 && (this.up = (this.up || 0) + 1) > 4) { this.up = 0; this.res = Math.min(1, this.res + .05); } if (o !== this.res) { if (this.res < o) this.up = -6; this.gfx(); } } } };
}
// the menu backdrop: a survivor by his fire, the last lighthouse, and what walks between them
const CAM = [3.4, 1.4, -27.2], LOOK = [.2, 2.75, 0], HERO = [1.25, -21.95];
function demo(app) {
  const g = new Game(app, { seed: 7, demo: 1, diff: 'normal', diffV: { hp: 1, dmg: 1, n: 1 } }), S = g.S; S.setCore(2); const w = (k, x, z, r) => S.place(k, x, z, r, { load: 1 }); for (let i = -9; i <= 9; i += 2) { w('w1', i, 9, 0); w(i === 1 ? 'g1' : 'w1', i, -9, 0); if (Math.abs(i) < 9) { w('w1', -9, i, 0); w('w1', 9, i, 1); } } w('basic', -5, -7); w('mgun', 5, -7); w('watch', -5.5, 1); w('workshop', 5.5, 1); S.touch();
  const P = g.P; P.lvl = 8; P.x = HERO[0]; P.z = HERO[1]; P.y = g.W.G(P.x, P.z); P.yaw = P.aim = 1.35; P.campfire = 1; P.dress(); g.phase = 'night'; g.pt = .3; g.sky.next = 1e9; for (let i = 0; i < 40; i++) g.sky.update(.3, 'night', .3); g.camD = g.camT = 30; g.mt = 0; g.addProp('fire', 2.2, -22.3);
  for (let i = 0; i < 16; i++) { const a = g.Z.spawn(['walker', 'walker', 'walker', 'runner', 'walker', 'brute', 'walker', 'spitter'][i % 8], -9 + i * 1.25 + Math.sin(i * 7) * .8, -14.5 + Math.sin(i * 3.1) * 2.6, { noloot: 1 }); a.state = 'idle'; } return g;
}
function demoCam(g, dt) {
  const t = g.mt += dt, sx = Math.sin(t * .13) * .35, sy = Math.sin(t * .17) * .06, y = g.W.G(CAM[0], CAM[2]), f = .85 + Math.sin(t * 9) * .1 + Math.sin(t * 17) * .06; g.pt = .3; g.sky.w.fog = .9; g.P.x = HERO[0]; g.P.z = HERO[1]; g.camYT = g.camYaw = Math.PI;
  g.cine = { p: [CAM[0] + sx, y + CAM[1] + sy, CAM[2]], t: [LOOK[0] + sx * .4, y + LOOK[1], LOOK[2]], m: MOON, key: { x: 3.0, z: -23.3, r: 5, c: [1.5 * f, .7 * f, .27 * f], s: -1 } };
}
const MOON = (() => { const f = Math.atan2(LOOK[0] - CAM[0], LOOK[2] - CAM[2]) - .13, e = .21; return [Math.sin(f) * Math.cos(e), Math.sin(e), Math.cos(f) * Math.cos(e)]; })();
const app = window.APP = new App(); app.boot().then(() => { window.READY = 1; }).catch(e => { console.error(e); $('bootmsg').textContent = /webgl/i.test(e.message) ? 'This game needs WebGL 2. Try a current desktop browser with hardware acceleration on.' : 'Something went wrong while loading: ' + e.message; });
