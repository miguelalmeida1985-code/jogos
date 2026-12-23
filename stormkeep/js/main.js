// Stormkeep: The Last Beacon. Boots the systems, owns the game state and runs the frame loop.
import * as THREE from 'three';
import { Engine, CameraRig, QUALITY } from './engine.js';
import { U, makeNoiseTexture, LightPool } from './materials.js';
import { World } from './world.js';
import { Weather } from './weather.js';
import { FX } from './fx.js';
import { EnemyView } from './enemies.js';
import { TowerView } from './towers.js';
import { Sound } from './audio.js';
import { Sim } from './sim.js';
import { UI } from './ui.js';
import { makeThumbs } from './thumbs.js';
import { playEvent, playState } from './play.js';
import { store, rankOf, legacyOf } from './save.js';
import { TOWERS, TOWER_IDS, TARGET_MODES, RULES, CAMPAIGN } from './config.js';
import { LEY } from './map.js';
import { clamp, lerp, TAU } from './util.js';

const _v = new THREE.Vector3(), _ray = new THREE.Raycaster(), _m = new THREE.Vector2();
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

class Game {
  async boot() {
    const say = async (t, p) => { document.getElementById('bootmsg').textContent = t; document.getElementById('bootbar').style.width = p + '%'; await wait(16); };
    this.canvas = document.getElementById('c'); this.state = 'menu'; this.paused = false; this.speed = 1; this.keys = new Set(); this.ptr = { x: -1, y: -1 }; this.touches = new Map(); this.place = null; this.sel = null; this.insp = null; this.slowT = 0; this.time = 0;
    const st = this.store = store.load(); const S = st.set;
    this.audio = new Sound(); this.audio.v = { master: S.master, music: S.music, sfx: S.sfx, amb: S.amb, mute: S.mute };
    this.ui = new UI(this);
    await say('Gathering the storm', 12);
    try { this.engine = new Engine(this.canvas); } catch (e) { document.getElementById('bootmsg').textContent = 'This browser could not start WebGL 2. Turn on hardware acceleration, or try another browser.'; throw e; }
    U.uNoise.value = makeNoiseTexture(); await say('Carving the ruins', 30);
    const E = this.engine; this.lights = new LightPool(); this.cam = new CameraRig(E.cam); this.world = new World(E); this.fx = new FX(E.scene, this.lights); this.we = new Weather(E.scene, this.fx, this.audio);
    await say('Waking the horde', 45); this.ev = new EnemyView(E.scene); await say('Forging the towers', 60); this.tv = new TowerView(E.scene);
    await say('Painting portraits', 74); await document.fonts?.load('700 20px Saira').catch(() => {}); this.fx._atlas(); this.ui.setThumbs(makeThumbs(E, this.tv, this.ev));
    await say('Lighting the beacon', 88); this.applyQuality(S.quality); this.engine.auto = S.auto; this.cam.shakeOn = S.shake; this.we.flashOn = S.flash; this.fx.numbers = S.numbers; this.audio.cam = this.cam;
    this.setSim(new Sim({ seed: Math.random() * 1e9, tier: 0 })); this.resize(); this.bind(); this.toMenu(true); this.frame(0.016); await say('Ready', 100); this.canvas.focus();
    document.getElementById('boot').classList.add('off'); setTimeout(() => document.getElementById('boot').remove(), 1000);
    this.last = performance.now(); this.loop = (t) => { requestAnimationFrame(this.loop); const dt = Math.min(.1, (t - this.last) / 1000); this.last = t; if (this.hold) return; E.measure(dt); this.frame(dt); }; requestAnimationFrame(this.loop);
    window.__ready = true;
  }
  setSim(s) { this.sim = s; this.world.build(s.map); this.we.setMap(s.map); this.fx.clear(); this.ev.clear(); this.we.boss = 0; this.sel = this.insp = this.place = null; this.ui.c = {}; this.ui.goldV = this.ui.scV = undefined; this.fresh = !s.wave; }
  ctx() { return this._ctx ??= { fx: this.fx, tv: this.tv, ev: this.ev, world: this.world, cam: this.cam, engine: this.engine, lights: this.lights, we: this.we, audio: this.audio, slow: () => { this.slowT = 1.6; } }; }

  // ---------- flow ----------
  async swap(fn) { if (this.busy) return; this.busy = true; this.ui.fade(true); await wait(420); try { fn(); } finally { this.busy = false; } await wait(60); this.ui.fade(false); }
  closeAll() { for (const i of ['menu', 'pause', 'over', 'offer', 'settings', 'how', 'achs']) this.ui.show(i, false); }
  begin() { this.closeAll(); this.state = 'play'; this.paused = false; this.engine.gray = 0; this.ui.show('hud'); this.ui.cards(null); this.ui.side(); this.ui.inspect(null); this.ui.relics(this.sim.relics); this.setSpeed(1); this.cam.pitchBias = 0; this.cam.face(this.sim.map.beacon.x); this.cam.reset(); Object.assign(this.cam, { yaw: this.cam.tYaw, x: this.cam.home.x, z: this.cam.home.z, dist: this.cam.tDist, pitch: this.cam.home.pitch }); this.audio.start(); }
  newRun(tier = 0) { this.audio.start(); this.swap(() => { const st = this.store; st.runs++; st.run = null; store.save(); if (!(this.sim.virgin && this.sim.tier === tier)) this.setSim(new Sim({ seed: Math.random() * 1e9, tier, legacy: legacyOf(st.xp) })); else { const s = new Sim({ seed: this.sim.seed, map: this.sim.map, tier, legacy: legacyOf(st.xp) }); this.setSim(s); } this.begin(); this.intro(); }); }
  continueRun() { this.audio.start(); this.swap(() => { let s; try { s = Sim.restore(this.store.run); } catch { this.store.run = null; store.save(); this.ui.menu(); return; } this.setSim(s); this.begin(); this.ui.banner('The watch resumes', `Wave ${s.wave + 1} awaits`); if (s.offer) this.ui.offer(s.offer, s, s.offerBoss); }); }
  intro() { // fly from the rift to the beacon, then settle over the field
    const P = this.sim.map.portal, B = this.sim.map.beacon, y0 = Math.atan2(P.x, 14), y1 = Math.atan2(B.x, 10), h = this.cam.home, D = this.cam.fit || 58;
    this.cam.cine = { t: 0, T: 5.6, fn: (t) => { const k = clamp(t / 2.4), q = clamp((t - 2.2) / 2.4), e = (x) => x * x * (3 - 2 * x), a = e(k), b = e(q); return { yaw: lerp(lerp(y0 * .55, y1 * .5, a), h.yaw, b), pitch: lerp(lerp(.24, .3, a), h.pitch, b), dist: lerp(lerp(20, 27, a), D, b), x: lerp(lerp(P.x, B.x, a), h.x, b), y: lerp(4.5, 1, b), z: lerp(lerp(P.z, B.z, a), h.z, b) }; } };
    this.ui.banner(this.sim.map.name, this.sim.T.name + '. Survive twenty waves.');
  }
  toMenu(first) { const go = () => { if (!first && this.state === 'play' && !this.sim.over) this.saveRun(); this.closeAll(); this.state = 'menu'; this.paused = false; this.engine.gray = 0; if (!first) { this.setSim(new Sim({ seed: Math.random() * 1e9, tier: 0 })); } this.sim.virgin = true; this.ui.show('hud', false); this.ui.menu(); this.ui.show('menu'); this.cancel();
      const B = this.sim.map.beacon, s = B.x > 0 ? 1 : -1; this.cam.cine = { t: 0, T: 1e9, loop: true, fn: (t) => ({ yaw: .3 * s + Math.sin(t * .05) * .5, pitch: .17 + Math.sin(t * .07) * .05, dist: 33 + Math.sin(t * .043) * 5, x: B.x * .62 - 7, y: 6.6, z: B.z * .6 }) }; }; if (first) go(); else this.swap(go); }
  saveRun() { const d = this.sim.serialize(); if (d) { this.store.run = d; store.save(); } }
  togglePause(v = !this.paused) { if (this.state !== 'play' || this.sim.over || this.sim.offer) return; this.paused = v; this.ui.show('pause', v); this.ui.speed(this.speed, v); this.audio.ui(v ? 1 : 0); this.audio.duck(v ? .3 : 1); }
  setSpeed(n) { this.speed = n; this.ui.speed(n, this.paused); if (this.paused) this.togglePause(false); }
  toggleMute() { this.setSetting('mute', !this.store.set.mute); }
  setSetting(k, v) {
    const S = this.store.set; S[k] = v; store.save();
    if (['master', 'music', 'sfx', 'amb', 'mute'].includes(k)) { this.audio.start(); this.audio.apply({ [k]: v }); this.ui.mute(S.mute); } else if (k === 'quality') this.applyQuality(v); else if (k === 'auto') { this.engine.auto = v; if (!v) { this.engine.adapt = 1; this.engine._alloc(true); } } else if (k === 'shake') this.cam.shakeOn = v; else if (k === 'flash') this.we.flashOn = v; else if (k === 'numbers') this.fx.numbers = v;
  }
  applyQuality(q) { if (!QUALITY[q]) q = 'high'; this.engine.setQuality(q); const Q = QUALITY[q]; this.world.setShadow(Q.shadow); this.lights.max = Q.lights; this.we.setQuality(Q.rain); this.fx.k = Q.parts; }
  fullscreen() { const d = document; try { (d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen())?.catch?.(() => {}); } catch { /* not allowed in this frame */ } }
  achieve(id) { const a = this.store.ach; if (a[id]) return; a[id] = 1; store.save(); this.ui.ach(id); this.audio.ach(); }
  finish() {
    const s = this.sim, d = this.store, won = s.over === 'won'; this.cancel(); this.select(null); const r0 = rankOf(d.xp), best = s.score > d.best; const add = s.score - (s.banked || 0); s.banked = s.score;
    d.best = Math.max(d.best, s.score); d.highest = Math.max(d.highest, s.wave); d.xp += add; d.run = null; if (won) d.wins++; else d.losses++; store.save(); won ? this.audio.victory() : this.audio.defeat(); this.slowT = won ? 0 : 2; if (!won) { const B = this.world.beaconPos; this.fx.bossDeath({ x: B.x, y: B.y, z: B.z, d: {} }); this.cam.shake(1); this.engine.shock(B.x, B.y + 5, B.z, 1); }
    const B = s.map.beacon; this.cam.cine = { t: 0, T: 1e9, loop: false, fn: (t) => ({ yaw: this.cam.tYaw + t * .06, pitch: .4, dist: 32, x: B.x * .85, y: 5, z: B.z * .85 }) }; this.over = s.over; setTimeout(() => { if (this.sim === s && this.state === 'play') this.ui.results(s, { best, up: rankOf(d.xp) > r0 }); }, won ? 2200 : 2600);
  }
  endless() { this.ui.show('over', false); this.cam.cine = null; this.sim.continueEndless(); this.ui.c = {}; this.ui.banner('The endless storm', 'How long can one light last?', '#b58bff'); }

  // ---------- player actions ----------
  choose(type) { if (this.state !== 'play' || this.sim.over || this.sim.offer) return; if (this.place?.type === type) return this.cancel(); if (this.sim.gold < TOWERS[type].cost) { this.audio.deny(); this.ui.goldNo(); this.flashHint('Not enough aether'); return; } this.select(null); this.inspect(null); this.place = { type, x: 0, z: 0, ok: false, on: false }; document.body.classList.add('placing'); this.ui.cards(type); this.audio.ui(); this.canvas.focus(); if (this.touchMode) { const p = this.world.groundAt(this.rayAt(innerWidth / 2, innerHeight / 2)); if (p) this.moveGhost(p); } else this.hover(); }
  aimWrath() { if (this.state !== 'play' || this.sim.over || this.sim.offer) return; if (this.place?.wrath) return this.cancel(); if (this.sim.wrath > 0) { this.audio.deny(); return; } this.select(null); this.place = { wrath: true, x: 0, z: 0, ok: true, on: false }; document.body.classList.add('placing'); this.ui.cards(null); document.getElementById('wrath').classList.add('sel'); this.audio.ui(2); if (this.touchMode) { const p = this.world.groundAt(this.rayAt(innerWidth / 2, innerHeight / 2)); if (p) this.moveGhost(p); } else this.hover(); }
  cancel() { this.place = null; document.body.classList.remove('placing'); this.ui.cards(null); this.ui.hint(''); document.getElementById('wrath')?.classList.remove('sel'); this.canvas.style.cursor = ''; }
  confirmPlace(keep) {
    const p = this.place; if (!p || !p.on) return; if (p.wrath) { if (this.sim.castWrath(p.x, p.z)) this.cancel(); return; }
    const t = this.sim.place(p.type, p.x, p.z); if (!t) { this.audio.deny(); if (this.sim.gold < TOWERS[p.type].cost) this.ui.goldNo(); return; }
    if (keep && this.sim.gold >= TOWERS[p.type].cost) this.moveGhost(p.raw); else this.cancel();
  }
  moveGhost(p) { const g = this.place; if (!g || !p) return; g.raw = p; if (g.wrath) { Object.assign(g, { x: p.x, z: p.z, y: p.y, on: true, ok: true }); this.ui.hint('Strike anywhere on the battlefield'); return; } const q = this.sim.snap(p.x, p.z); g.x = q.x; g.z = q.z; g.y = this.sim.map.height(q.x, q.z); g.on = true; const why = this.sim.canPlace(g.type, q.x, q.z); g.ok = !why; g.s = this.sim.statsFor(g.type, 1, null, q.x, q.z, null); this.ui.hint(why || (g.s.ley ? `${LEY[g.s.ley].name}: ${LEY[g.s.ley].text}` : g.s.high > .015 ? `High ground: +${Math.round(g.s.high * 100)}% range` : this.touchMode ? 'Drag to move' : 'Click to build. Hold Shift to build several.'), !!why); }
  select(t) { this.sel = t; this.ui.c.side = null; this.ui.side(); if (t) { this.audio.ui(); this.inspect(null); if (t.w) t.w.flash = Math.max(t.w.flash, .5); } }
  inspect(e) { this.insp = e; this.ui.inspect(e); }
  upgrade(spec) { const t = this.sel; if (!t || t.level >= 3) return; if (t.level === 2) spec = t.spec; if (this.sim.upgrade(t, spec)) { this.ui.c.side = null; this.ui.side(); } else { this.audio.deny(); this.ui.goldNo(); } }
  sell() { const t = this.sel; if (!t) return; const v = this.sim.sell(t); if (v) { this.ui.fly('+' + v); this.select(null); } }
  setMode(m) { if (!this.sel) return; this.sel.mode = m; this.ui.side(); this.audio.ui(); }
  launch() { if (this.state !== 'play' || this.paused) return; if (!this.sim.launch()) this.audio.deny(); }
  takeRelic(id) { this.sim.takeRelic(id); this.ui.relics(this.sim.relics); this.audio.relic(); if (this.sel) { this.ui.c.side = null; this.ui.side(); } this.saveRun(); this.last = performance.now(); }
  reroll() { if (this.sim.reroll()) this.audio.offer(); }
  flashHint(t) { this.hintT = 1.6; this.ui.hint(t, true); }

  // ---------- input ----------
  rayAt(x, y) { const r = this.canvas.getBoundingClientRect(); _m.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1); _ray.setFromCamera(_m, this.engine.cam); return _ray.ray; }
  pick(x, y) { // nearest tower or enemy in screen space
    let best = null, bd = 1e9; const test = (o, wx, wy, wz, rad, kind) => { _v.set(wx, wy, wz).project(this.engine.cam); if (_v.z > 1) return; const sx = (_v.x * .5 + .5) * innerWidth, sy = (-_v.y * .5 + .5) * innerHeight, px = rad * innerHeight / (2 * Math.tan(this.engine.cam.fov * Math.PI / 360) * _ray.ray.origin.distanceTo({ x: wx, y: wy, z: wz })), d = Math.hypot(sx - x, sy - y) / Math.max(px, 13); if (d < 1 && d < bd) { bd = d; best = { kind, o }; } }; this.rayAt(x, y);
    for (const t of this.sim.towers) { const h = this.tv.m(t).h; test(t, t.x, t.y + h * .22, t.z, 1.15, 'tower'); test(t, t.x, t.y + h * .7, t.z, .95, 'tower'); } for (const e of this.sim.enemies) if (!e.dead) test(e, e.x, e.y + e.d.h * .5, e.z, Math.max(.8, e.d.h * .5), 'enemy');
    const s = this.sim.map.props.find((p) => p.type === 'sigil'); if (s && !this.sigilDone) test(s, s.x, s.y + .4, s.z, .6, 'sigil'); return best;
  }
  hover() { if (this.ptr.x < 0 || this.state !== 'play') return; if (this.place) { if (this.overUI) return; this.moveGhost(this.world.groundAt(this.rayAt(this.ptr.x, this.ptr.y))); this.canvas.style.cursor = this.place.wrath || this.place.ok ? 'crosshair' : 'not-allowed'; } else { this.hov = this.overUI ? null : this.pick(this.ptr.x, this.ptr.y); this.canvas.style.cursor = this.hov ? 'pointer' : ''; } }
  click(x, y, shift) {
    if (this.state !== 'play' || this.sim.over) return; if (this.place) { if (!this.touchMode) { this.ptr = { x, y }; this.overUI = false; this.hover(); this.confirmPlace(shift); } else { this.moveGhost(this.world.groundAt(this.rayAt(x, y))); } return; }
    const h = this.pick(x, y); if (!h) { this.select(null); this.inspect(null); return; } if (h.kind === 'tower') this.select(h.o === this.sel ? null : h.o); else if (h.kind === 'enemy') { this.select(null); this.inspect(h.o); this.audio.ui(); } else { this.sigilDone = true; this.achieve('stargazer'); const s = h.o; this.fx.upgrade(s.x, s.y, s.z, 0xffd070, 2); this.sim.gold += 40; this.ui.fly('+40'); this.audio.relic(); }
  }
  bind() {
    const c = this.canvas; addEventListener('resize', () => this.resize()); addEventListener('pagehide', () => { if (this.state === 'play' && !this.sim.over) this.saveRun(); }); c.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('visibilitychange', () => { this.last = performance.now(); if (document.hidden && this.state === 'play' && !this.paused) this.togglePause(true); if (this.audio.on) document.hidden ? this.audio.c.suspend() : this.audio.c.resume(); });
    c.addEventListener('pointerdown', (e) => { this.audio.start(); c.focus(); this.touchMode = e.pointerType === 'touch'; document.body.classList.toggle('touch', this.touchMode); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, moved: false }); if (this.cam.cine && !this.cam.cine.loop && this.state === 'play' && !this.sim.over) this.cam.cine = null; this.pinch = null; if (this.touchMode && this.place && this.touches.size === 1) this.moveGhost(this.world.groundAt(this.rayAt(e.clientX, e.clientY))); });
    c.addEventListener('pointermove', (e) => { this.ptr = { x: e.clientX, y: e.clientY }; this.overUI = false; const p = this.touches.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > (this.touchMode ? 10 : 6)) p.moved = true; p.x = e.clientX; p.y = e.clientY; if (this.state !== 'play') return;
      if (this.touches.size === 2) { const [a, b] = [...this.touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(a.y - b.y, a.x - b.x); if (this.pinch) { this.cam.zoom(this.pinch.d / Math.max(d, 1)); let q = an - this.pinch.an; if (q > Math.PI) q -= TAU; if (q < -Math.PI) q += TAU; this.cam.rotate(q); } this.pinch = { d, an }; a.moved = b.moved = true; return; }
      if (this.place) { if (this.touchMode) this.moveGhost(this.world.groundAt(this.rayAt(e.clientX, e.clientY - 46))); return; } // the camera never moves while placing
      if (!p.moved) return; if (p.b === 2 || p.b === 1) this.cam.rotate(-dx * .006, dy * .005); else { const k = this.cam.dist * .00125 * 38 / 38 * (900 / innerHeight); this.cam.pan(-dx * k, -dy * k * 1.35); } });
    const up = (e) => { const p = this.touches.get(e.pointerId); this.touches.delete(e.pointerId); this.pinch = null; if (!p || e.type === 'pointercancel') return; if (!p.moved || (this.place && !this.touchMode && p.b === 0)) { if (p.b === 2) { if (this.place) this.cancel(); else { this.select(null); this.inspect(null); } } else if (p.b === 0) this.click(e.clientX, e.clientY, e.shiftKey); } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', () => { this.overUI = true; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.state === 'play') this.cam.zoom(Math.exp(clamp(e.deltaY, -160, 160) * .0011)); }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.key !== 'Escape') return; const k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === 'escape') { if (this.ui.anyModal()) this.ui.close(); else if (this.place) this.cancel(); else if (this.sel || this.insp) { this.select(null); this.inspect(null); } else this.togglePause(); return; }
      if (k === 'm' && !e.repeat) return this.toggleMute(); if (this.state !== 'play' || this.ui.anyModal()) return; if (this.sim.offer && '123'.includes(k)) { document.querySelectorAll('.card')[+k - 1]?.click(); return; }
      if (k === ' ') { e.preventDefault(); if (!e.repeat) this.togglePause(); return; } this.keys.add(k); if (e.repeat || this.paused) return; this.audio.start();
      if (k >= '1' && k <= '5') this.choose(TOWER_IDS[+k - 1]); else if (k === 'enter') { e.preventDefault(); this.launch(); } else if (k === 'f') this.aimWrath(); else if (k === 'r') { this.cam.pitchBias = 0; this.cam.reset(); } else if (k === 'z') this.setSpeed(this.speed % 3 + 1); else if (k === 'h') { this.hud0 = !this.hud0; this.ui.show('hud', !this.hud0); } else if (k === 'u') this.upgrade(this.sel?.spec || 'A'); else if (k === 'i') this.upgrade(this.sel?.spec || 'B'); else if (k === 'x') this.sell(); else if (k === 't' && this.sel) { const i = TARGET_MODES.findIndex((m) => m[0] === this.sel.mode); this.setMode(TARGET_MODES[(i + 1) % 5][0]); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { this.keys.clear(); this.touches.clear(); });
  }
  resize() { const w = innerWidth, h = innerHeight; if (!w || !h) return; this.engine.resize(w, h); const was = this.cam.tall; this.cam.fitTo(w / h); this.world.beamK = this.cam.tall ? .28 : 1; if (was !== undefined && was !== this.cam.tall && this.sim) { this.cam.face(this.sim.map.beacon.x); this.cam.reset(); } }

  // ---------- frame ----------
  frame(dt) {
    const s = this.sim, K = this.keys, play = this.state === 'play', frozen = play && (this.paused || s.offer); this.time += dt;
    if (play && !this.paused) { const r = dt * 1.7, p = dt * this.cam.dist * .75; if (K.has('q')) this.cam.rotate(-r); if (K.has('e')) this.cam.rotate(r); const x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0), z = (K.has('s') || K.has('arrowdown') ? 1 : 0) - (K.has('w') || K.has('arrowup') ? 1 : 0); if (x || z) this.cam.pan(x * p, z * p); }
    let g = 0; if (play && !frozen) { g = dt * this.speed; if (this.slowT > 0) { this.slowT -= dt; g = dt * .32; } if (!s.over) { s.update(g); if (this.store.set.autoLaunch && s.phase === 'build' && s.wave && s.timer <= 0) s.launch(); } } else if (!play) g = dt;
    U.uTime.value += dt * (this.paused ? .15 : 1); U.uFx.value += g;
    if (play) this.events(); const C = this._ctx || this.ctx(); C.sim = s;
    if (g > 0) { playState(C, g); if (Math.random() < g * 14) this.fx.portal(s.map.portal, .4 + this.world.portalK); for (const f of this.world.fires) if (Math.random() < g * 13) this.fx.part(f.x + (Math.random() - .5) * .35, f.y + 1.55, f.z + (Math.random() - .5) * .35, 0, 1.3 + Math.random(), 0, .7, [3.4, 1.1, .2], .25, .26, .06, 5, -.4, .4); if (Math.random() < g * 9) { const a = Math.random() * TAU, d = 10 + Math.random() * 22; this.fx.part(Math.cos(a) * d, 1 + Math.random() * 6, Math.sin(a) * d * .7, (Math.random() - .5), .35, (Math.random() - .5), 5, Math.random() < .6 ? [.25, .9, 1.3] : [.8, .35, 1.4], 0, .06, .02, 0); } const w = this.world.falls; if (Math.random() < g * 16) this.fx.part(w.x + (Math.random() - .5) * 3, w.y - Math.random() * 10, w.z + Math.random(), (Math.random() - .5), -1.5, .6, 2.4, [.05, .08, .13], .1, .8, 2.6, 2, 0, .5); }
    const life = s.lives / s.maxLives; this.world.update(dt, this.lights, s.over === 'lost' ? .02 : life); this.ev.update(s.enemies, g); this.ghosts(s); this.tv.update(s, g, this.lights, this.sel); this.bars(s); this.we.update(this.paused ? 0 : dt, this.cam, this.world, this.engine, !frozen); this.lights.update(g, this.cam);
    this.world.tu.uDanger.value = lerp(this.world.tu.uDanger.value, s.enemies.some((e) => e.d.boss) || life <= .3 ? 1 : 0, 1 - Math.exp(-2 * dt)); this.engine.gray = lerp(this.engine.gray, this.paused ? .75 : s.over === 'lost' ? .5 : 0, 1 - Math.exp(-6 * dt)); U.uFlash.value.w *= 1;
    this.cam.update(dt, (x, z) => s.map.height(x, z)); if (play) { if (!this.touchMode && (this.frameN = (this.frameN || 0) + 1) % 3 === 0) this.hover(); this.ui.frame(s); if (this.hintT > 0 && (this.hintT -= dt) <= 0 && !this.place) this.ui.hint(''); this.guide(s); }
    this.fx.flush(); this.engine.render(dt); this.audio.update(!play || s.phase === 'build' ? 0 : s.enemies.some((e) => e.d.boss) ? 2 : 1);
  }
  guide(s) { // a few lines of guidance during the first run only
    if (this.place || this.hintT > 0 || s.over) return; const st = this.store; if (st.seen >= 4) { this.ui.hint(''); return; } let t = '';
    if (!s.towers.length) t = this.touchMode ? 'Tap a tower below, then place it beside the road' : 'Press 1 or pick the Volt Spire, then build it beside the road'; else if (!s.wave) t = s.gold >= 90 ? 'Build a second tower, or launch the first wave when you are ready' : 'Launch the first wave when you are ready'; else if (s.wave === 1 && s.waves.length) t = 'Beacon Wrath calls lightning wherever you point. It recharges over time.'; else if (s.phase === 'build' && s.wave < 4 && !s.towers.some((q) => q.level > 1)) t = 'Select a tower to upgrade it. Level 2 opens two different paths.'; else if (s.wave >= 4) { st.seen = 4; store.save(); }
    this.ui.hint(t);
  }
  ghosts(s) {
    const T = this.world.tu, R = T.uRange.value, C = T.uRangeC.value, p = this.place, k = .3; this.tv.ghosts.length = 0; let a = 0, b = 0;
    if (p?.on) { const c = p.wrath ? 0x9ad8ff : p.ok ? TOWERS[p.type].color : 0xff3048, r = p.wrath ? RULES.wrathR : p.s.range; R[0].set(p.x, p.z, r, R[0].w); C[0].set(c); a = 1; if (!p.wrath) { this.tv.ghosts.push(p); T.uPlace.value.set(p.x, p.z, 0, lerp(T.uPlace.value.w, 1, .2)); } } else if (this.sel) { R[0].set(this.sel.x, this.sel.z, this.sel.s.range, R[0].w); C[0].set(TOWERS[this.sel.type].color); a = .85; }
    if (!p || p.wrath) T.uPlace.value.w *= .8; const h = this.hov?.kind === 'tower' && this.hov.o !== this.sel && !this.hov.o.dead ? this.hov.o : null; if (h && !p) { R[1].set(h.x, h.z, h.s.range, R[1].w); C[1].set(TOWERS[h.type].color); b = .45; } R[0].w = lerp(R[0].w, a, k); R[1].w = lerp(R[1].w, b, k); if (!s.towers.includes(this.sel) && this.sel) this.select(null);
  }
  bars(s) {
    const H = this.fx.h, A = H.a.aP.array, D = H.a.aD.array; let i = 0; for (const e of s.enemies) { if (e.dead || i >= H.cap || (e.d.boss)) continue; const on = e.hp < e.maxHp - .5 || e.shield > 0 || e === this.insp || this.hov?.o === e; if (!on) continue; const k = i * 4; A[k] = e.x; A[k + 1] = e.y + e.d.h * 1.02 + .42 + (e.d.rig === 'wraith' ? .35 : 0); A[k + 2] = e.z; A[k + 3] = clamp(e.d.radius * 1.5, .8, 1.9); D[k] = e.hp / e.maxHp; D[k + 1] = e.shield > 0 ? clamp(e.shield / (e.maxHp * .25)) : 0; D[k + 2] = 1; D[k + 3] = 0; i++; }
    H.g.instanceCount = i; H.m.visible = i > 0; if (i) for (const n of ['aP', 'aD']) { H.a[n].clearUpdateRanges(); H.a[n].addUpdateRange(0, i * 4); H.a[n].needsUpdate = true; }
  }
  events() {
    const C = this.ctx(), s = C.sim = this.sim, ui = this.ui; let snd = 0;
    for (const q of s.drain()) {
      playEvent(q, C);
      switch (q.e) {
        case 'ach': this.achieve(q.id); break;
        case 'wave': ui.banner(q.def.boss ? 'Something vast approaches' : q.def.name, `Wave ${q.n}`, q.def.boss ? '#ff2a5a' : '#4ac8ff'); break;
        case 'early': ui.fly(`+${q.v} early`); ui.goldBump(); break;
        case 'boss': { ui.banner(q.en.d.name, q.en.d.sub, '#ff2a5a'); const P = s.map.portal; if (!this.place) this.cam.cine = { t: 0, T: 3.6, fn: () => ({ yaw: Math.atan2(P.tx, P.tz) + (P.x > 0 ? -.45 : .45), pitch: .26, dist: 9 + q.en.d.h * 2.3, x: P.x + P.tx * 4, y: q.en.d.h * .58, z: P.z + P.tz * 4 }) }; this.slowT = .9; break; }
        case 'clear': ui.fly(`+${q.bonus}`); ui.goldBump(); if (s.wave < CAMPAIGN || s.endless) ui.banner(q.clean ? 'Untouched' : 'Wave held', `+${q.bonus} aether`, '#7dffc4'); this.store.highest = Math.max(this.store.highest, q.n); if (!s.offer) this.saveRun(); store.save(); break;
        case 'offer': if (this.place) this.cancel(); { const r = () => { if (this.sim === s && s.offer) { ui.offer(s.offer, s, s.offerBoss); this.audio.offer(); } }; if (ui.isOpen('offer')) ui.offer(s.offer, s, s.offerBoss); else setTimeout(r, 950); } this.saveRun(); break;
        case 'kill': if (q.combo >= 8 && q.combo % 4 === 0 && !(this.comboT > this.time)) { this.comboT = this.time + 3; ui.banner(`${q.combo} at once`, 'Chain of ruin', '#ffb04a'); this.cam.shake(.25); } this.store.kills++; break;
        case 'phoenix': ui.banner('The ember reignites', 'The beacon burns on', '#ff9a3a'); break;
        case 'over': this.finish(); break;
        default: break;
      }
    }
  }
}
const game = new Game(); window.game = game; game.boot().catch((e) => { console.error(e); });
