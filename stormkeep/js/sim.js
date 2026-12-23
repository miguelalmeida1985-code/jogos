// The whole game simulation. It never touches the screen: it changes state and pushes events
// that the renderer, the sound engine and the interface read once per frame.
import { RNG, clamp, lerp, TAU } from './util.js';
import { GameMap } from './map.js';
import { TOWERS, ENEMIES, WAVES, CAMPAIGN, RELICS, RELIC_WAVES, RARITY, TIERS, RULES } from './config.js';

const TICK = 1 / 60;

export class Sim {
  constructor(o = {}) {
    this.seed = (o.seed ?? (Math.random() * 1e9)) >>> 0;
    this.map = o.map || new GameMap(this.seed, o.mapOpts);
    this.rng = new RNG(this.seed ^ 0x9e37);
    this.tier = o.tier ?? 0; this.T = TIERS[this.tier];
    this.legacy = { gold: 0, reroll: 0, life: 0, wrath: 1, ...o.legacy };
    this.time = 0; this.acc = 0; this.id = 1;
    this.gold = RULES.startGold + this.legacy.gold;
    this.maxLives = this.lives = RULES.lives + this.legacy.life;
    this.score = 0; this.wave = 0; this.endless = false;
    this.phase = 'build'; this.over = null; // over: 'won' | 'lost'
    this.timer = 0; this.waves = [];
    this.enemies = []; this.towers = []; this.shots = []; this.zones = [];
    this.relics = {}; this.offer = null; this.offers = 0; this.rerolls = 1 + this.legacy.reroll;
    this.wrath = 0; this.phoenixUsed = false;
    this.ev = [];
    this.stats = { kills: 0, bosses: 0, dmg: 0, built: 0, leaks: 0, early: 0, clean: 0, bestClean: 0, gold: 0, byType: {}, scoreParts: { kills: 0, waves: 0, bosses: 0, bonus: 0, beacon: 0 } };
    this.killTimes = []; this.leakedThisWave = false;
    this.refreshMods();
  }
  emit(e, d) { d.e = e; this.ev.push(d); }
  drain() { const a = this.ev; this.ev = []; return a; }
  r(k) { return this.relics[k] || 0; }

  // ---------- derived numbers ----------
  refreshMods() {
    const kinds = new Set(this.towers.map((t) => t.type)).size;
    this.kinds = kinds;
    for (const t of this.towers) this.refreshTower(t);
  }
  levelDef(type, level, spec) {
    const T = TOWERS[type], b = { ...T.base };
    if (level >= 2 && spec) Object.assign(b, T.specs[spec].l2);
    if (level >= 3 && spec) Object.assign(b, T.specs[spec].l3);
    return b;
  }
  statsFor(type, level, spec, x, z, self) {
    const b = this.levelDef(type, level, spec);
    const ley = this.map.ley.find((l) => Math.hypot(l.x - x, l.z - z) < .7);
    let dmg = 1, rate = 1, range = 1;
    if (ley?.kind === 'might') dmg *= 1.2;
    if (ley?.kind === 'reach') range *= 1.18;
    if (ley?.kind === 'haste') rate *= 1.18;
    const high = clamp((this.map.height(x, z) - 1.2) * .025, 0, .1); // high ground sees further
    range *= (1 + high) * (1 + .1 * this.r('sight'));
    rate *= 1 + .12 * this.r('overcharged');
    if (this.r('lattice')) dmg *= 1 + .06 * this.kinds;
    if (this.r('monolith') && !this.towers.some((t) => t !== self && Math.hypot(t.x - x, t.z - z) < 4)) dmg *= 1 + .35 * this.r('monolith');
    if (type === 'dawn') dmg *= 1 + .3 * this.r('prism');
    if (type === 'ember') { dmg *= 1 + .3 * this.r('volcanic'); if (b.burn) b.burn *= 1 + .3 * this.r('volcanic'); }
    if (type === 'volt') b.chains += 2 * this.r('resonance');
    if (type === 'void') { b.mark += .15 * this.r('horizon'); b.markT *= 1 + .5 * this.r('siphon'); }
    b.crit += .1 * this.r('convergence');
    b.dmg *= dmg; b.rate *= rate; b.range *= range; if (b.dot) b.dot *= dmg; if (b.burn) b.burn *= dmg;
    b.ley = ley?.kind; b.high = high;
    return b;
  }
  refreshTower(t) { t.s = this.statsFor(t.type, t.level, t.spec, t.x, t.z, t); }
  upgradeCost(t, spec) {
    if (t.level >= 3) return Infinity;
    const S = TOWERS[t.type].specs[spec || t.spec]; if (!S) return Infinity;
    return Math.round((t.level === 1 ? S.l2.cost : S.l3.cost) * Math.pow(.85, this.r('engineering')) / 5) * 5;
  }
  sellValue(t) { return Math.round(t.spent * RULES.refund); }

  // ---------- player commands ----------
  canPlace(type, x, z) {
    const why = this.map.blocked(x, z, 1); if (why) return why;
    if (this.towers.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 2.15 ** 2)) return 'Too close to another tower';
    if (this.gold < TOWERS[type].cost) return 'Not enough aether';
    return '';
  }
  snap(x, z) { // pull the cursor onto a nearby free ley node
    const l = this.map.ley.find((n) => Math.hypot(n.x - x, n.z - z) < 1.3 && !this.towers.some((t) => Math.hypot(t.x - n.x, t.z - n.z) < 2));
    return l ? { x: l.x, z: l.z, ley: l } : { x, z };
  }
  place(type, x, z) {
    if (this.over || this.canPlace(type, x, z)) return null;
    const cost = TOWERS[type].cost; this.gold -= cost;
    const t = { id: this.id++, type, x, z, y: this.map.height(x, z), level: 1, spec: null, spent: cost, cd: .35, mode: type === 'dawn' ? 'strong' : 'first', aim: 0, souls: 0, soulT: 0, soulN: 0, shots: 0, stun: 0, kills: 0, dealt: 0, born: this.time, charge: 0, wellT: 4 };
    this.towers.push(t); this.stats.built++; this.refreshMods();
    this.emit('build', { t }); if (type === 'volt') this.emit('ach', { id: 'storm_master' });
    if (this.towers.length >= 10) this.emit('ach', { id: 'architect' });
    if (this.kinds === 5) this.emit('ach', { id: 'full_arsenal' });
    return t;
  }
  upgrade(t, spec) {
    if (this.over || !t || t.level >= 3) return false;
    if (t.level === 2) spec = t.spec;
    const c = this.upgradeCost(t, spec); if (!(this.gold >= c)) return false;
    this.gold -= c; t.spent += c; t.level++; t.spec = spec; t.shots = 0; t.hold = null;
    this.refreshTower(t); this.emit('upgrade', { t }); if (t.level === 3) this.emit('ach', { id: 'ascendant' });
    return true;
  }
  sell(t) {
    const i = this.towers.indexOf(t); if (i < 0 || this.over) return 0;
    const v = this.sellValue(t); this.gold += v; this.towers.splice(i, 1); t.dead = true;
    this.refreshMods(); this.emit('sell', { t, v }); return v;
  }
  wrathCd() { return RULES.wrathCd * Math.pow(.65, this.r('crown')) * this.legacy.wrath; }
  castWrath(x, z) {
    if (this.wrath > 0 || this.over || this.offer) return false;
    this.wrath = this.wrathCd();
    const d = (RULES.wrathDmg + this.wave * 16) * (1 + .6 * this.r('crown'));
    this.emit('wrath', { x, z, y: this.map.height(x, z), r: RULES.wrathR });
    for (const e of [...this.enemies]) if (Math.hypot(e.x - x, e.z - z) < RULES.wrathR + e.d.radius) { this.hit(e, d, 'pure', { crit: true, splash: true }); if (!e.dead && !e.d.boss) e.stun = Math.max(e.stun, .8); }
    return true;
  }

  // ---------- waves ----------
  waveDef(n) { // 1-based
    if (n <= CAMPAIGN) return WAVES[n - 1];
    const rng = new RNG(this.seed + n * 7919), k = n - CAMPAIGN, g = [];
    const pool = ['razor', 'brute', 'bulwark', 'wraith', 'dread', 'brood', 'matron', 'chanter', 'skitter'];
    rng.shuffle(pool);
    const count = { razor: 26, brute: 10, bulwark: 7, wraith: 14, dread: 8, brood: 9, matron: 5, chanter: 4, skitter: 40 };
    for (let i = 0; i < 4; i++) { const c = Math.round(count[pool[i]] * (.7 + k * .05)); g.push([pool[i], c, Math.max(.2, 16 / c), i * 3]); }
    let boss; if (n % 5 === 0) { boss = ['gorrath', 'ysmere', 'vaelthuun'][(n / 5 | 0) % 3]; g.push([boss, 1, 0, 8]); }
    return { name: 'Beyond ' + k, boss, g };
  }
  hpMul(n) { let m = (1 + .15 * (n - 1) + .06 * (n - 1) ** 2) * this.T.hp; if (n > CAMPAIGN) m *= Math.pow(1.12, n - CAMPAIGN); return m; }
  canLaunch() {
    if (this.over || this.offer) return false;
    if (!this.endless && this.wave >= CAMPAIGN) return false;
    return this.waves.length < 2 && this.waves.every((w) => !w.queue.length);
  }
  earlyBonus() {
    if (!this.wave) return 0;
    if (this.waves.length) return 25 + this.wave * 3;
    return Math.ceil(Math.max(0, this.timer) * (1 + this.wave * .05));
  }
  launch() {
    if (!this.canLaunch()) return false;
    const b = this.earlyBonus(), risky = this.waves.length > 0 || this.timer > 3;
    if (b > 0 && this.wave) {
      this.gold += b; this.addScore(b * 4, 'bonus');
      if (risky) { this.stats.early++; if (this.stats.early === 5) this.emit('ach', { id: 'reckless' }); }
      this.emit('early', { v: b });
    }
    this.wave++; this.phase = 'wave'; this.timer = 0;
    const def = this.waveDef(this.wave), queue = [];
    for (const [type, n, gap, delay] of def.g) for (let i = 0; i < n; i++) queue.push({ t: delay + i * gap, type });
    queue.sort((a, b2) => a.t - b2.t);
    this.waves.push({ n: this.wave, def, queue, t: 0, total: queue.length, alive: 0, leaked: false });
    this.emit('wave', { n: this.wave, def });
    if (this.wave === 30) this.emit('ach', { id: 'beyond' });
    return true;
  }
  spawn(type, wave, dist = 0, lat, parent) {
    const d = ENEMIES[type], rng = this.rng, w = wave.n;
    const hp = Math.round(d.hp * (d.boss ? this.T.hp * (w > CAMPAIGN ? Math.pow(1.17, w - CAMPAIGN) * (type === 'vaelthuun' ? 1 : 3) : 1) : this.hpMul(w)));
    const e = { id: this.id++, type, d, wave, hp, maxHp: hp, dist, lat0: lat ?? (d.boss ? 0 : rng.range(-.85, .85)), lat: 0, x: 0, y: 0, z: 0, tx: 1, tz: 0, slow: 0, slowT: 0, frozen: 0, stun: 0, mark: 0, markT: 0, dot: 0, dotT: 0, weaken: 0, weakenT: 0, sunderT: 0, burnT: 0, shield: 0, phase: 0, phaseCd: (d.phase || 0) * rng.range(.5, 1), cd: rng.range(2, 4), stompCd: d.stomp ? 7 : 0, stage: 0, act: 0, warp: 1, seed: rng.next(), born: this.time, age: 0, vis: 1 };
    if (!d.boss && this.r('distortion') && rng.chance(.3 * this.r('distortion'))) e.warp = .75;
    e.lat = e.lat0; this.enemies.push(e); wave.alive++; this.place3(e);
    this.emit('spawn', { en: e, parent });
    if (d.boss) this.emit('boss', { en: e });
    return e;
  }
  place3(e) {
    this.map.at(e.dist, e.lat, e);
  }
  addScore(v, part) { v = Math.round(v * this.T.score); this.score += v; this.stats.scoreParts[part] += v; }

  // ---------- main loop ----------
  update(dt) {
    if (this.offer || this.over) return;
    this.acc += Math.min(dt, .25);
    while (this.acc >= TICK) { this.acc -= TICK; this.tick(TICK); if (this.offer || this.over) { this.acc = 0; break; } }
  }
  tick(dt) {
    this.time += dt;
    this.wrath = Math.max(0, this.wrath - dt);
    if (this.phase === 'build' && this.wave && this.timer > 0) this.timer = Math.max(0, this.timer - dt);
    for (const w of this.waves) { w.t += dt; while (w.queue.length && w.queue[0].t <= w.t) this.spawn(w.queue.shift().type, w); }
    this.moveEnemies(dt); if (this.over) return;
    for (const z of this.zones) this.tickZone(z, dt);
    this.zones = this.zones.filter((z) => z.t < z.T);
    for (const t of this.towers) this.tickTower(t, dt);
    this.tickShots(dt);
    if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
    for (const w of [...this.waves]) if (!w.queue.length && w.alive <= 0) { this.waves.splice(this.waves.indexOf(w), 1); this.clearWave(w); }
  }
  clearWave(w) {
    const st = this.stats, bonus = 32 + w.n * 5 + 35 * this.r('economy');
    this.gold += bonus; st.gold += bonus;
    this.addScore(100 + w.n * 40, 'waves');
    if (!w.leaked) { st.clean++; this.addScore(50 + w.n * 10, 'bonus'); if (st.clean === 5) this.emit('ach', { id: 'untouchable' }); } else st.clean = 0;
    st.bestClean = Math.max(st.bestClean, st.clean);
    if (this.lives <= 3) this.emit('ach', { id: 'last_stand' });
    this.emit('clear', { n: w.n, bonus, clean: !w.leaked, boss: w.def.boss });
    if (w.n === CAMPAIGN && !this.endless) return this.finish('won');
    if (!this.waves.length) { this.phase = 'build'; this.timer = RULES.prep; }
    if (RELIC_WAVES.has(w.n) || (w.n > CAMPAIGN && w.n % 2 === 0)) this.rollOffer(!!w.def.boss);
  }
  finish(how) {
    this.over = how;
    this.addScore(this.lives * 60, 'beacon');
    if (how === 'won') { this.addScore(5000, 'bonus'); this.emit('ach', { id: 'stormkeeper' }); }
    this.emit('over', { how });
  }
  continueEndless() { if (this.over !== 'won') return; this.over = null; this.endless = true; this.phase = 'build'; this.timer = RULES.prep; this.waves = []; this.rollOffer(true); }

  // ---------- relics ----------
  rollOffer(boss) {
    const own = new Set(this.towers.map((t) => t.type)), pool = [];
    for (const [id, r] of Object.entries(RELICS)) {
      if (this.r(id) >= r.max) continue;
      let w = RARITY[r.r].w; if (boss) w = { common: 8, rare: 34, epic: 30, legendary: 18 }[r.r];
      if (r.tags.length) w *= r.tags.every((t) => own.has(t)) ? 1.7 : .45;
      pool.push([id, w]);
    }
    const out = [];
    while (out.length < 3 && pool.length) {
      let s = pool.reduce((a, p) => a + p[1], 0) * this.rng.next(), i = 0;
      while (i < pool.length - 1 && (s -= pool[i][1]) > 0) i++;
      out.push(pool.splice(i, 1)[0][0]);
    }
    if (!out.length) return;
    this.offer = out; this.offerBoss = !!boss; this.emit('offer', { ids: out });
  }
  reroll() { if (!this.offer || this.rerolls <= 0) return false; this.rerolls--; this.rollOffer(this.offerBoss); return true; }
  takeRelic(id) {
    if (!this.offer?.includes(id)) return false;
    this.offer = null; this.relics[id] = this.r(id) + 1;
    if (id === 'shield') { this.maxLives += 5; this.lives = Math.min(this.maxLives, this.lives + 5); }
    this.refreshMods(); this.emit('relic', { id });
    if (Object.values(this.relics).reduce((a, b) => a + b, 0) === 8) this.emit('ach', { id: 'collector' });
    return true;
  }

  // ---------- enemies ----------
  speedOf(e) {
    if (e.stun > 0 || e.frozen > 0 || e.act > 0) return 0;
    let s = e.d.speed * (this.T.speed || 1) * e.warp;
    if (e.slowT > 0) s *= 1 - e.slow * (e.d.boss ? .45 : 1);
    if (e.markT > 0 && this.r('horizon')) s *= e.d.boss ? .9 : .78;
    if (e.d.frenzy && e.hp < e.maxHp * .6) s *= 1.45;
    if (e.d.boss && e.hp < e.maxHp * .3) s *= 1.2;
    if (e.phase > 0) s *= 2.1;
    return s;
  }
  moveEnemies(dt) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.age += dt;
      for (const k of ['slowT', 'frozen', 'stun', 'markT', 'dotT', 'weakenT', 'sunderT', 'burnT', 'act']) if (e[k] > 0) e[k] = Math.max(0, e[k] - dt);
      if (e.slowT <= 0) e.slow = 0;
      if (e.dotT > 0) { this.hit(e, e.dot * dt, 'void', { dot: true, src: e.dotSrc, noArmor: true }); if (e.dead) continue; }
      this.enemyAbility(e, dt); if (e.dead) continue;
      const sp = this.speedOf(e); e.v = sp; e.dist += sp * dt;
      if (e.d.rig === 'wraith') e.lat = e.lat0 + Math.sin(e.age * 1.7 + e.seed * 9) * .75;
      this.place3(e);
      if (e.dist >= this.map.length - 2.2) { this.leak(e); if (this.over) return; }
    }
  }
  enemyAbility(e, dt) {
    const d = e.d; if (e.stun > 0 || e.frozen > 0) return;
    if (d.phase) {
      if (e.phase > 0) e.phase -= dt;
      else if ((e.phaseCd -= dt) <= 0) {
        e.phase = 1.15; e.phaseCd = d.phase * this.rng.range(.85, 1.2); this.emit('phase', { en: e });
        if (d.silence) { const t = this.nearest(this.towers.filter((q) => q.stun <= 0), e, 6.5); if (t) { t.stun = 2.6; this.emit('stun', { t, from: e, void: true }); } }
      }
    }
    if (d.ward && (e.cd -= dt) <= 0) {
      e.cd = 5; const amt = e.maxHp * .2; this.emit('ward', { en: e, r: 4.2 });
      for (const o of this.enemies) if (!o.dead && !o.d.boss && Math.hypot(o.x - e.x, o.z - e.z) < 4.2) o.shield = Math.max(o.shield, amt), o.shieldMax = Math.max(o.shield, 1);
    }
    if (d.heal && (e.cd -= dt) <= 0) {
      e.cd = 2.4; let any = false;
      for (const o of this.enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 4.6 && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + (o.d.boss ? o.maxHp * .008 : o.maxHp * .13)); any = true; this.emit('heal', { en: o }); }
      if (any) this.emit('chant', { en: e, r: 4.6 });
    }
    if (d.boss) this.bossAbility(e, dt);
  }
  bossAbility(e, dt) {
    const d = e.d;
    if (e.stompAt > 0 && (e.stompAt -= dt) <= 0) {
      const r = 6.2 + d.boss * .8; this.emit('stomp', { en: e, r });
      for (const t of this.towers) if (Math.hypot(t.x - e.x, t.z - e.z) < r) { t.stun = Math.max(t.stun, 1.8 + d.boss * .35); this.emit('stun', { t }); }
    }
    if (e.smiteAt > 0 && (e.smiteAt -= dt) <= 0 && this.towers.length) {
      const t = this.towers.reduce((a, b) => (b.stun <= 0 && b.spent > (a?.spent || 0) ? b : a), null);
      if (t) { t.stun = Math.max(t.stun, 4); this.emit('smite', { t, en: e }); this.emit('stun', { t }); }
    }
    if ((e.stompCd -= dt) <= 0) { e.stompCd = d.stomp; e.act = 1.5; e.actT = 1.5; e.stompAt = .95; e.actKind = 0; this.emit('windup', { en: e }); if (d.smite) e.smiteAt = 1.3; }
    const f = e.hp / e.maxHp, st = f < .33 ? 2 : f < .66 ? 1 : 0;
    if (d.summon && st > e.stage) {
      e.stage = st; e.act = 1.8; e.actT = 1.8; e.shield = e.shieldMax = e.maxHp * .1; this.emit('roar', { en: e });
      const type = d.boss === 3 ? 'dread' : 'wraith', n = d.boss === 3 ? 4 : 5;
      for (let i = 0; i < n; i++) this.spawn(type, e.wave, Math.max(0, e.dist - 1 + i * .7), this.rng.range(-1, 1), e);
    } else if (!d.summon && st > e.stage) { e.stage = st; this.emit('roar', { en: e }); }
  }
  leak(e) {
    e.dead = true; e.leaked = true; e.wave.alive--; e.wave.leaked = true; this.stats.leaks++;
    this.lives = Math.max(0, this.lives - e.d.leak); this.emit('leak', { en: e, n: e.d.leak });
    if (this.lives > 0) return;
    if (this.r('phoenix') && !this.phoenixUsed) {
      this.phoenixUsed = true; this.lives = 8; this.emit('phoenix', {});
      for (const o of [...this.enemies]) if (!o.dead) this.hit(o, o.d.boss ? 1500 : 1e6, 'pure', {});
      return;
    }
    this.finish('lost');
  }
  nearest(list, p, r = 1e9) { let b = null, bd = r * r; for (const t of list) { const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2; if (d < bd) { bd = d; b = t; } } return b; }

  // ---------- damage ----------
  hit(e, dmg, type, o = {}) {
    if (e.dead) return 0;
    const t = o.src, chilled = e.slowT > 0 || e.frozen > 0; let m = e.d.res[type] ?? 1;
    if (e.phase > 0) m *= .3;
    if (e.markT > 0) m *= 1 + e.mark;
    if (e.weakenT > 0) m *= 1 + e.weaken;
    const fz = this.r('frozen'); if (fz) m *= e.frozen > 0 ? 1 + .5 * fz : e.slowT > 0 ? 1 + .18 * fz : 1;
    if (type === 'storm' && chilled && this.r('conductive')) m *= 1.6;
    if (this.r('execution') && e.hp < e.maxHp * .2) m *= 1 + .6 * this.r('execution');
    if (this.r('lastlight') && this.lives <= this.maxLives / 2) m *= 1.6;
    if (e.d.boss && t?.s.bossMul) m *= t.s.bossMul;
    let crit = false; if (!o.dot && t && this.rng.chance(t.s.crit || 0)) { crit = true; m *= RULES.critMul; }
    let v = dmg * m;
    if (!(o.noArmor || type === 'light' || type === 'pure')) { const a = e.d.armor * (e.sunderT > 0 ? .5 : 1); v = Math.max(v * .25, v - a); }
    if (o.maxHp) v += e.maxHp * o.maxHp;
    let left = v;
    if (e.shield > 0) { const s = Math.min(e.shield, left); e.shield -= s; left -= s; if (e.shield <= 0) this.emit('unshield', { en: e }); }
    const real = Math.min(left, e.hp); e.hp -= left; this.stats.dmg += real; if (t) t.dealt += real;
    this.emit('hit', { en: e, v, type, crit: crit || o.crit, dot: o.dot, res: (e.d.res[type] ?? 1) });
    if (e.hp <= 0) this.kill(e, type, o);
    return v;
  }
  kill(e, type, o = {}) {
    e.dead = true; e.hp = 0; e.wave.alive--; const st = this.stats, d = e.d;
    st.kills++; st.byType[e.type] = (st.byType[e.type] || 0) + 1; if (o.src) o.src.kills++;
    if (st.kills === 1) this.emit('ach', { id: 'first_blood' });
    let g = d.bounty * (1 + .15 * this.r('tithe')); if (e.markT > 0) g += 3 * this.r('siphon');
    for (const t of this.towers) if (t.type === 'void' && t.stun <= 0 && Math.hypot(t.x - e.x, t.z - e.z) < t.s.range + 1) {
      t.souls = Math.min(t.s.soulCap, t.souls + .05); t.soulT = 9; t.soulN++; if (t.s.tithe && !d.boss) g += t.s.tithe * .5;
      this.emit('soul', { t, en: e });
      if (t.s.nova && t.soulN >= t.s.nova) { t.soulN = 0; t.novaAt = .25; }
    }
    g = Math.round(g); this.gold += g; st.gold += g; this.addScore(d.bounty * 6, d.boss ? 'bosses' : 'kills');
    if (d.boss) { st.bosses++; this.addScore(1500 * d.boss, 'bosses'); this.emit('ach', { id: 'boss_slayer' }); }
    this.killTimes.push(this.time); while (this.killTimes[0] < this.time - 1) this.killTimes.shift();
    if (this.killTimes.length >= 8) this.emit('ach', { id: 'overkill' });
    this.emit('kill', { en: e, type, g, combo: this.killTimes.length });
    if (d.split) for (let i = 0; i < d.split[1]; i++) this.spawn(d.split[0], e.wave, Math.max(0, e.dist - .5 + i * .45), clamp(e.lat + this.rng.range(-.9, .9), -1.1, 1.1), e);
    if (type === 'fire' && this.r('reaction') && !o.chain) this.blast(e.x, e.y + .5, e.z, 2.4, e.maxHp * .3 * this.r('reaction') * (d.boss ? .2 : 1), 'fire', { chain: true, small: true });
    if (e.frozen > 0 && !o.shatter) { const c = this.towers.find((t) => t.s.shatter); if (c) { this.emit('shatter', { en: e }); for (const q of [...this.enemies]) if (!q.dead && Math.hypot(q.x - e.x, q.z - e.z) < 2.6) this.hit(q, e.maxHp * c.s.shatter, 'frost', { shatter: true, src: null }); } }
  }
  blast(x, y, z, r, dmg, type, o = {}) {
    this.emit('boom', { x, y, z, r, small: o.small, burn: o.burn });
    let n = 0;
    for (const e of [...this.enemies]) {
      if (e.dead || e.born === this.time) continue; const d = Math.hypot(e.x - x, e.z - z) - e.d.radius * .6; if (d > r) continue;
      const k = 1 - .45 * clamp(d / r), th = this.r('thermal') && type === 'fire' && (e.slowT > 0 || e.frozen > 0) ? (e.d.boss ? .02 : .1) : 0;
      this.hit(e, dmg * k, type, { ...o, maxHp: th }); n++;
      if (th) this.emit('thermal', { en: e });
    }
    return n;
  }
  chill(e, slow, T) { if (e.d.boss) T *= .6; slow *= clamp(e.d.res.frost ?? 1, .4, 1); if (slow >= e.slow) e.slow = slow; e.slowT = Math.max(e.slowT, T); }

  // ---------- towers ----------
  inRange(t, e, r = t.s.range) { return (e.x - t.x) ** 2 + (e.z - t.z) ** 2 < (r + e.d.radius * .5) ** 2; }
  pick(t, filter) {
    let best = null, bs = -Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.phase > 0 || e.dist < .6 || !this.inRange(t, e) || (filter && !filter(e))) continue;
      let s; switch (t.mode) {
        case 'last': s = -e.dist; break;
        case 'strong': s = e.hp + e.shield + e.dist * .001; break;
        case 'weak': s = -e.hp; break;
        case 'near': s = -((e.x - t.x) ** 2 + (e.z - t.z) ** 2); break;
        default: s = e.dist;
      }
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  }
  tickTower(t, dt) {
    if (t.soulT > 0 && (t.soulT -= dt) <= 0) t.souls = 0;
    if (t.stun > 0) { t.stun -= dt; t.hold = null; t.charge = 0; if (t.stun <= 0) this.emit('unstun', { t }); return; }
    if (t.novaAt > 0 && (t.novaAt -= dt) <= 0) {
      const r = t.s.range * .8; this.emit('nova', { t, r });
      for (const e of [...this.enemies]) if (!e.dead && this.inRange(t, e, r)) this.hit(e, t.s.dmg * 4 * (1 + t.souls), 'void', { src: t });
    }
    if (t.s.well && (t.wellT -= dt) <= 0) {
      const e = this.pick(t); if (e) { t.wellT = t.s.well; this.zones.push({ kind: 'well', x: e.x, z: e.z, y: e.y, r: 3.4, t: 0, T: 2.4, src: t }); this.emit('well', { t, x: e.x, y: e.y, z: e.z, r: 3.4, T: 2.4 }); }
    }
    if (t.s.hold) return this.tickHold(t, dt);
    t.cd -= dt;
    // The Dawn Cannon visibly charges before each shot.
    if (t.charge > 0) { t.charge -= dt; if (t.charge <= 0) { const e = t.lock && !t.lock.dead && this.inRange(t, t.lock, t.s.range * 1.15) ? t.lock : this.pick(t); if (e) this.fireDawn(t, e); else t.cd = .2; } return; }
    if (t.cd > 0) return;
    if (t.s.aura) { t.cd += 1 / t.s.rate; return this.fireAura(t); }
    const e = t.type === 'void' ? this.pick(t, (q) => q.markT < .5) || this.pick(t) : t.type === 'cryo' ? this.pick(t, (q) => q.slowT < .4) || this.pick(t) : this.pick(t);
    if (!e) { t.cd = 0; return; }
    t.cd = Math.max(0, t.cd + 1 / t.s.rate); t.aim = Math.atan2(e.x - t.x, e.z - t.z); t.target = e;
    if (t.type === 'dawn') { t.charge = Math.min(.45, .3 / t.s.rate); t.lock = e; this.emit('charge', { t, en: e, T: t.charge }); return; }
    this.fire(t, e);
    if (this.r('echo') && this.rng.chance(.16)) { this.emit('echo', { t }); const q = e.dead ? this.pick(t) : e; if (q) this.fire(t, q); }
  }
  fire(t, e) { t.shots++; if (t.type === 'volt') this.fireVolt(t, e); else if (t.type === 'ember') this.fireEmber(t, e); else if (t.type === 'cryo') this.fireCryo(t, e); else this.fireVoid(t, e); }
  fireVolt(t, e) {
    const s = t.s, lance = s.lance && t.shots % s.lance === 0, hitL = [e], pts = [[e.x, e.y + e.d.h * .5, e.z]];
    let cur = e; while (hitL.length < s.chains) {
      let b = null, bd = s.jump * s.jump;
      for (const q of this.enemies) { if (q.dead || q.phase > 0 || hitL.includes(q)) continue; const d = (q.x - cur.x) ** 2 + (q.z - cur.z) ** 2; if (d < bd) { bd = d; b = q; } }
      if (!b) break; hitL.push(b); pts.push([b.x, b.y + b.d.h * .5, b.z]); cur = b;
    }
    this.emit('volt', { t, pts, lance });
    const keep = this.r('conductive'); let d = s.dmg;
    for (const q of hitL) {
      this.hit(q, lance && q === e ? d * 3 : d, 'storm', { src: t, noArmor: lance && q === e });
      if (s.stun && !q.dead && !q.d.boss && this.rng.chance(s.stun)) q.stun = Math.max(q.stun, .45);
      if (!(keep && q.slowT > 0)) d *= s.falloff;
    }
  }
  fireEmber(t, e) {
    const s = t.s, o = {};
    for (let i = 0; i < s.shells; i++) {
      const T = clamp(Math.hypot(e.x - t.x, e.z - t.z) / 9, .55, 1.25) + i * .1;
      this.map.at(Math.min(e.dist + this.speedOf(e) * T, this.map.length), e.lat, o);
      const a = this.rng.range(0, TAU), q = i ? this.rng.range(.6, 2) : 0;
      this.shots.push({ id: this.id++, kind: 'shell', src: t, x0: t.x, y0: t.y + 2.4, z0: t.z, x1: o.x + Math.cos(a) * q, y1: o.y + .1, z1: o.z + Math.sin(a) * q, t: -i * .07, T, h: 3.4 + T * 2.4, big: !!s.burn, x: t.x, y: t.y + 2.4, z: t.z });
    }
    this.emit('ember', { t, n: s.shells });
  }
  fireCryo(t, e) {
    const s = t.s, fr = s.freezeN && t.shots % s.freezeN === 0;
    this.shots.push({ id: this.id++, kind: 'frost', src: t, en: e, freeze: fr, x: t.x, y: t.y + 2.6, z: t.z, sp: 15, t: 0 }); this.emit('cryo', { t, freeze: fr });
  }
  fireAura(t) {
    let n = 0; for (const e of [...this.enemies]) if (!e.dead && this.inRange(t, e)) {
      n++; this.chill(e, t.s.slow, .8); e.weaken = Math.max(e.weakenT > 0 ? e.weaken : 0, t.s.weaken); e.weakenT = .8; if (t.s.sunder) e.sunderT = .8; this.hit(e, t.s.dmg, 'frost', { src: t, noArmor: true, dot: true });
    }
    if (n) this.emit('aura', { t, r: t.s.range });
  }
  fireVoid(t, e) {
    const s = t.s, pow = 1 + t.souls, list = s.spread ? this.enemies.filter((q) => !q.dead && Math.hypot(q.x - e.x, q.z - e.z) < s.spread) : [e];
    this.emit('void', { t, en: e, list });
    for (const q of list) {
      q.mark = Math.max(q.markT > 0 ? q.mark : 0, s.mark); q.markT = s.markT; q.dot = Math.max(q.dotT > 0 ? q.dot : 0, s.dot * pow); q.dotT = s.markT; q.dotSrc = t;
      this.hit(q, (q === e ? 1 : .5) * s.dmg * pow, 'void', { src: t });
    }
  }
  fireDawn(t, e, echo) {
    const s = t.s, sy = t.y + 3, dx = e.x - t.x, dz = e.z - t.z, L = Math.hypot(dx, dz) || 1; t.aim = Math.atan2(dx, dz); t.shots++;
    let hitL = [e], end = [e.x, e.y + e.d.h * .5, e.z];
    if (s.pierce) {
      const R = s.range, ux = dx / L, uz = dz / L; end = [t.x + ux * R, 0, t.z + uz * R]; end[1] = this.map.height(end[0], end[2]) + .8;
      hitL = this.enemies.filter((q) => { if (q.dead || q.phase > 0) return false; const a = (q.x - t.x) * ux + (q.z - t.z) * uz, b = Math.abs((q.x - t.x) * uz - (q.z - t.z) * ux); return a > 0 && a < R + .5 && b < s.width + q.d.radius * .6; });
      if (!hitL.includes(e)) hitL.push(e);
    }
    this.emit('dawn', { t, from: [t.x, sy, t.z], to: end, pierce: !!s.pierce, w: s.width || .5 });
    for (const q of hitL) this.hit(q, s.dmg, 'light', { src: t });
    this.refract(t, e, s.dmg);
    if (!echo && this.r('echo') && this.rng.chance(.16)) { this.emit('echo', { t }); const q = this.pick(t); if (q) this.fireDawn(t, q, true); }
  }
  refract(t, e, dmg, quiet) {
    let n = this.r('prism'); if (!n) return; const used = [e];
    while (n-- > 0) {
      const q = this.nearest(this.enemies.filter((x) => !x.dead && x.phase <= 0 && !used.includes(x)), e, 6); if (!q) return; used.push(q);
      if (!quiet) this.emit('refract', { a: [e.x, e.y + e.d.h * .5, e.z], b: [q.x, q.y + q.d.h * .5, q.z] });
      this.hit(q, dmg * .5, 'light', { src: t, dot: quiet });
    }
  }
  tickHold(t, dt) {
    let h = t.hold;
    if (h && (h.en.dead || h.en.phase > 0 || !this.inRange(t, h.en))) h = t.hold = null;
    if (!h) { const e = this.pick(t); if (!e) { t.cd = 0; return; } h = t.hold = { en: e, t: 0 }; this.emit('hold', { t }); }
    h.t += dt; t.aim = Math.atan2(h.en.x - t.x, h.en.z - t.z); h.k = clamp(h.t / 3.2);
    t.cd -= dt; if (t.cd <= 0) {
      t.cd += 1 / t.s.rate; const m = lerp(1, t.s.ramp, h.k), echo = this.r('echo') && this.rng.chance(.16) ? 2 : 1;
      const en = h.en; this.hit(en, t.s.dmg * m * echo, 'light', { src: t }); this.refract(t, en, t.s.dmg * m, true);
    }
  }
  tickShots(dt) {
    for (const p of this.shots) {
      p.t += dt; if (p.t < 0) continue;
      if (p.kind === 'shell') {
        const k = clamp(p.t / p.T), arc = 4 * p.h * k * (1 - k); p.x = lerp(p.x0, p.x1, k); p.z = lerp(p.z0, p.z1, k); p.y = lerp(p.y0, p.y1, k) + arc;
        if (k >= 1) {
          p.dead = true; const s = p.src.s; this.blast(p.x1, p.y1, p.z1, s.splash, s.dmg, 'fire', { src: p.src, burn: s.burn });
          if (s.burn) { this.zones.push({ kind: 'magma', x: p.x1, y: p.y1, z: p.z1, r: s.splash * .75, t: 0, T: 4, dps: s.burn, src: p.src }); this.emit('magma', { x: p.x1, y: p.y1, z: p.z1, r: s.splash * .75, T: 4 }); }
        }
      } else {
        const e = p.en; if (!e.dead) { p.gx = e.x; p.gy = e.y + e.d.h * .45; p.gz = e.z; }
        const dx = p.gx - p.x, dy = p.gy - p.y, dz = p.gz - p.z, L = Math.hypot(dx, dy, dz), st = p.sp * dt;
        if (L <= st + .2 || p.t > 3) {
          p.dead = true; const s = p.src.s; this.emit('frost', { x: p.gx, y: p.gy, z: p.gz, r: s.splash, freeze: p.freeze });
          for (const q of [...this.enemies]) if (!q.dead && Math.hypot(q.x - p.gx, q.z - p.gz) < s.splash + q.d.radius * .4) {
            this.chill(q, s.slow, s.slowT); if (p.freeze) { q.frozen = Math.max(q.frozen, q.d.boss ? .35 : s.freeze * (q.d.res.frost ?? 1)); }
            this.hit(q, s.dmg, 'frost', { src: p.src });
          }
        } else { p.x += dx / L * st; p.y += dy / L * st; p.z += dz / L * st; }
      }
    }
    if (this.shots.some((p) => p.dead)) this.shots = this.shots.filter((p) => !p.dead);
  }
  tickZone(z, dt) {
    z.t += dt;
    for (const e of [...this.enemies]) {
      if (e.dead) continue; const d = Math.hypot(e.x - z.x, e.z - z.z); if (d > z.r + e.d.radius * .4) continue;
      if (z.kind === 'magma') { e.burnT = .5; if (z.dps > 40) e.sunderT = .5; this.hit(e, z.dps * dt, 'fire', { src: z.src, dot: true, noArmor: true }); }
      else { // every enemy can only be dragged so far in its life
        const pull = (e.d.boss ? .3 : 3.4) * dt; e.pulled = (e.pulled || 0) + pull; if (e.pulled < 7) e.dist = Math.max(.6, e.dist - pull);
      }
    }
  }

  // ---------- run saving (only between waves) ----------
  serialize() {
    if (this.phase !== 'build' || this.over || this.waves.length) return null;
    return { v: 1, seed: this.seed, layout: this.map.layout, mirror: this.map.mirror, tier: this.tier, legacy: this.legacy, rng: this.rng.s, gold: this.gold, lives: this.lives, maxLives: this.maxLives, score: this.score, wave: this.wave, endless: this.endless, relics: this.relics, rerolls: this.rerolls, phoenixUsed: this.phoenixUsed, stats: this.stats, offer: this.offer, offerBoss: this.offerBoss,
      towers: this.towers.map((t) => ({ type: t.type, x: t.x, z: t.z, level: t.level, spec: t.spec, spent: t.spent, mode: t.mode, kills: t.kills, dealt: t.dealt, souls: t.souls })) };
  }
  static restore(d) {
    const s = new Sim({ seed: d.seed, tier: d.tier, legacy: d.legacy, mapOpts: { layout: d.layout, mirror: d.mirror } });
    for (const k of ['gold', 'lives', 'maxLives', 'score', 'wave', 'endless', 'relics', 'rerolls', 'phoenixUsed', 'stats', 'offer', 'offerBoss']) s[k] = d[k];
    s.rng.s = d.rng;
    for (const t of d.towers) s.towers.push({ id: s.id++, y: s.map.height(t.x, t.z), cd: .4, aim: 0, souls: 0, soulT: 0, soulN: 0, shots: 0, stun: 0, born: 0, charge: 0, wellT: 4, ...t });
    s.timer = s.wave ? RULES.prep : 0; s.refreshMods(); return s;
  }
}
