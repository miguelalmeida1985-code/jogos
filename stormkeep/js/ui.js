// The interface: HUD, panels, screens. It reads game state and calls back into the Game object.
import { TOWERS, TOWER_IDS, ENEMIES, RELICS, RARITY, ACHIEVEMENTS, STAT_LABELS, TARGET_MODES, TIERS, RANKS, DMG, CAMPAIGN } from './config.js';
import { LEY } from './map.js';
import { QUALITY } from './engine.js';
import { icon } from './icons.js';
import { store, rankOf, tierOpen } from './save.js';
import { vKey } from './towers.js';
import { fmt, clamp } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const KEYS = [['1 – 5', 'Choose a tower'], ['Click', 'Build, select, inspect'], ['Shift + click', 'Build several'], ['Esc / right click', 'Cancel'], ['Space', 'Pause'], ['Enter', 'Launch wave'], ['F', 'Beacon Wrath'], ['U / I', 'Upgrade first / second path'], ['X', 'Sell selected tower'], ['T', 'Change target priority'], ['Q / E', 'Rotate camera'], ['Wheel', 'Zoom'], ['WASD / drag', 'Move camera'], ['Right drag', 'Orbit camera'], ['R', 'Reset camera'], ['Z', 'Game speed'], ['M', 'Mute'], ['H', 'Hide interface']];

export class UI {
  constructor(game) {
    this.g = game; this.c = {}; this.root = $('#ui'); this.tier = Math.min(store.load().tier, 2); if (!tierOpen(this.tier)) this.tier = 0;
    this.root.innerHTML = `
    <div id="hud">
      <div id="top">
        <div class="tl"><div class="panel stat life" id="life">${icon('heart')}<div><span class="v num" id="lv"></span><div class="bar"><b></b><i></i></div></div></div>
          <div class="panel stat gold" id="gold" data-tip="Aether|Earned by destroying enemies and clearing waves. Spend it on towers and upgrades.">${icon('aether')}<div><span class="v num" id="gv"></span><small>Aether</small></div></div></div>
        <div class="panel" id="wave"><div class="r"><span class="num" id="wn"></span><h2 id="wt"></h2><small id="ws"></small></div><div class="bar"><i></i></div></div>
        <div class="tr"><div class="panel stat score">${icon('trophy')}<div><span class="v num" id="sv"></span><small>Score</small></div></div>
          <div class="panel spd" role="group" aria-label="Game speed">${[1, 2, 3].map((n) => `<button data-spd="${n}" aria-label="Speed ${n}x">${n}×</button>`).join('')}</div>
          <button class="panel sq" id="bp" data-tip="Pause|Space">${icon('pause')}</button><button class="panel sq" id="bm" data-tip="Sound|M mutes everything">${icon('sound')}</button><button class="panel sq" id="bs" data-tip="Settings|">${icon('cog')}</button></div>
      </div>
      <div id="boss"><h2></h2><div class="hp"><b></b><i></i><u></u></div></div>
      <div id="relics"></div>
      <div class="panel" id="side"></div>
      <div class="panel" id="insp"></div>
      <div id="hint"><span></span><div class="btns"><button class="btn panel main" id="hy">Build here</button><button class="btn panel" id="hn">Cancel</button></div></div>
      <div id="bot"><button class="panel abl" id="wrath" data-tip="Beacon Wrath (F)|Call a colossal bolt on any point of the battlefield. It damages everything it hits and stuns lesser enemies.">${icon('bolt')}<span>Wrath</span><i></i><em></em></button>
        <div id="cards">${TOWER_IDS.map((id) => { const T = TOWERS[id]; return `<button class="panel tw" data-tw="${id}" style="--c:${T.css}"><kbd>${T.key}</kbd><img alt=""><span>${T.name}</span><span class="c num">${T.cost}</span></button>`; }).join('')}</div>
        <div class="panel" id="next"><h3></h3><div class="en"></div><button class="btn panel gold" id="bl"></button></div></div>
      <div id="toast"></div>
    </div>
    <div id="ban"><h1></h1><p></p></div>
    <div class="scr" id="menu"><div class="in"></div></div>
    <div class="scr dim" id="offer"><div class="in"></div></div>
    <div class="scr dim" id="pause"><div class="panel box"><h2>The storm holds its breath</h2><div class="end col"><button class="btn panel main" data-do="resume">Resume</button><button class="btn panel" data-do="settings">Settings</button><button class="btn panel" data-do="how">How to play</button><button class="btn panel" data-do="restart">Restart run</button><button class="btn panel" data-do="menu">Save and leave to menu</button></div></div></div>
    <div class="scr dim" id="over"><div class="panel box"></div></div>
    <div class="scr dim" id="settings"><div class="panel box"></div></div>
    <div class="scr dim" id="how"><div class="panel box"></div></div>
    <div class="scr dim" id="achs"><div class="panel box"></div></div>
    <div class="panel" id="tip"></div><div id="fade"></div>`;
    this.hud = $('#hud'); this.tipEl = $('#tip'); this._bind();
  }
  _bind() {
    const g = this.g, R = this.root;
    R.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; g.audio.start();
      if (d.tw) g.choose(d.tw); else if (d.spd) g.setSpeed(+d.spd); else if (b.id === 'bp') g.togglePause(); else if (b.id === 'bm') g.toggleMute(); else if (b.id === 'bs') this.openSettings(); else if (b.id === 'bl') g.launch(); else if (b.id === 'wrath') g.aimWrath(); else if (b.id === 'hy') g.confirmPlace(); else if (b.id === 'hn') g.cancel(); else if (d.up) g.upgrade(d.up); else if (d.mode) g.setMode(d.mode); else if (d.sell) g.sell(); else if (d.relic) this.pickRelic(b, d.relic); else if (d.tier) { this.tier = +d.tier; store.load().tier = this.tier; store.save(); this.menu(); g.audio.ui(); } else if (d.do) this.act(d.do); else if (d.set) this.setOpt(d.set, d.val); else return;
      if (!b.closest('.scr')) b.blur();
    });
    R.addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && b !== this.hovB) { this.hovB = b; g.audio.hover(); } const t = e.target.closest('[data-tip],[data-tw],[data-en],[data-rl],[data-up]'); if (e.pointerType !== 'touch') this.tip(t); });
    R.addEventListener('pointerout', (e) => { if (!e.relatedTarget?.closest?.('[data-tip],[data-tw],[data-en],[data-rl],[data-up]')) this.tip(null); if (!e.relatedTarget?.closest?.('button')) this.hovB = null; });
    R.addEventListener('input', (e) => { const s = e.target.dataset.rng; if (!s) return; e.target.style.setProperty('--p', e.target.value + '%'); e.target.parentElement.querySelector(`[data-o="${s}"]`).textContent = e.target.value; g.setSetting(s, e.target.value / 100); });
  }
  act(a) {
    const g = this.g; g.audio.ui(a === 'back' ? 1 : 0);
    ({ play: () => g.newRun(this.tier), cont: () => g.continueRun(), settings: () => this.openSettings(), how: () => this.openHow(), achs: () => this.openAchs(), back: () => this.close(), resume: () => g.togglePause(false), restart: () => g.newRun(g.sim.tier), menu: () => g.toMenu(), again: () => g.newRun(g.sim.tier), endless: () => g.endless(), reroll: () => g.reroll(), full: () => g.fullscreen(), wipe: () => { if (this.wiping) { store.wipe(); this.wiping = false; this.menu(); this.openSettings(); } else { this.wiping = true; this.openSettings(); } } }[a] || (() => {}))();
  }
  show(id, on = true) { $('#' + id).classList.toggle('on', on); }
  isOpen(id) { return $('#' + id).classList.contains('on'); }
  close() { for (const i of ['settings', 'how', 'achs']) this.show(i, false); this.wiping = false; if (this.isOpen('menu')) this.menu(); }
  anyModal() { return ['settings', 'how', 'achs'].some((i) => this.isOpen(i)); }
  fade(on) { $('#fade').classList.toggle('on', on); }
  setThumbs(t) { this.th = t; this.root.querySelectorAll('[data-tw]').forEach((b) => { $('img', b).src = t[b.dataset.tw + '1']; }); }
  set(k, v, fn) { if (this.c[k] !== v) { this.c[k] = v; fn(v); } } // touch the page only when a value changed

  // ---------- per-frame HUD ----------
  frame(s) {
    const g = this.g;
    this.set('lives', s.lives + '/' + s.maxLives, () => { $('#lv').innerHTML = `${s.lives} <small>/ ${s.maxLives}</small>`; const k = `scaleX(${clamp(s.lives / s.maxLives)})`, L = $('#life'); $('i', L).style.transform = k; $('b', L).style.transform = k; L.classList.toggle('low', s.lives <= s.maxLives * .3); });
    this.goldV = this.goldV === undefined ? s.gold : Math.abs(s.gold - this.goldV) < 1 ? s.gold : this.goldV + (s.gold - this.goldV) * .22;
    this.set('gold', Math.round(this.goldV), (v) => { $('#gv').textContent = fmt(v); });
    this.set('goldT', Math.floor(s.gold), (v) => { for (const id of TOWER_IDS) this.root.querySelector(`[data-tw="${id}"]`).classList.toggle('poor', v < TOWERS[id].cost); if (g.sel) this.side(); });
    this.scV = this.scV === undefined || s.score < this.scV ? s.score : this.scV + (s.score - this.scV) * .15; this.set('score', Math.round(this.scV), (v) => { $('#sv').textContent = fmt(v); });
    const w = s.waves[0], n = Math.max(1, w ? w.n : s.wave), left = w ? w.queue.length + w.alive : 0;
    this.set('wn', (w ? n : s.wave) + '|' + s.endless, () => { $('#wn').textContent = s.endless ? `Wave ${w ? n : s.wave}` : `${w ? n : s.wave} / ${CAMPAIGN}`; });
    this.set('wt', w ? w.def.name : s.wave ? 'Calm' : 'Prepare your defence', (v) => { $('#wt').textContent = v; });
    this.set('ws', w ? `${left} left` : s.wave && s.timer > 0 ? `${Math.ceil(s.timer)}s bonus` : 'Ready', (v) => { $('#ws').textContent = v; });
    this.set('wp', w ? Math.round(100 * (1 - Math.min(1, left / Math.max(w.total, left)))) : s.wave ? Math.round(s.timer / .3) : 100, (v) => { $('#wave i').style.transform = `scaleX(${v / 100})`; });
    const can = s.canLaunch(), bon = can ? s.earlyBonus() : 0, lab = !can ? (s.waves.length >= 2 ? 'Two waves active' : 'Enemies arriving') : !s.wave ? 'Launch wave 1' : bon > 0 ? `Launch early  +${bon}` : 'Launch wave ' + (s.wave + 1);
    this.set('bl', lab + can, () => { const b = $('#bl'); b.textContent = lab; b.disabled = !can; $('#next').classList.toggle('calm', can && !s.waves.length); });
    this.set('nx', s.wave + '|' + s.endless + '|' + (s.wave >= CAMPAIGN && !s.endless), () => this.nextWave(s));
    const cd = Math.ceil(s.wrath), ck = s.wrath / s.wrathCd(); this.set('wr', cd, () => { $('#wrath em').textContent = cd || ''; $('#wrath').classList.toggle('rdy', !cd); }); this.set('wrk', Math.round(ck * 60), (v) => { $('#wrath i').style.transform = `scaleY(${v / 60})`; });
    const B = s.enemies.find((e) => e.d.boss && !e.dead); this.set('boss', B ? B.id : 0, () => { $('#boss').classList.toggle('on', !!B); if (B) $('#boss h2').textContent = B.d.name; });
    if (B) this.set('bhp', Math.round(B.hp / B.maxHp * 500) + '|' + Math.round(B.shield), () => { const k = `scaleX(${clamp(B.hp / B.maxHp)})`; $('#boss i').style.transform = k; $('#boss b').style.transform = k; $('#boss u').style.transform = `scaleX(${clamp(B.shield / (B.shieldMax || 1))})`; });
    if (g.insp) { if (g.insp.dead) g.inspect(null); else this.set('ihp', Math.ceil(g.insp.hp), (v) => { const p = $('#insp .bar i'); if (p) { p.style.transform = `scaleX(${v / g.insp.maxHp})`; $('#insp .hpv').textContent = `${fmt(v)} / ${fmt(g.insp.maxHp)}`; } }); }
    if (g.sel) this.set('sk', g.sel.kills + '|' + Math.round(g.sel.dealt / 50) + '|' + g.sel.souls, () => { const k = $('#side .kd'); if (k) k.textContent = `${fmt(g.sel.kills)} kills, ${fmt(g.sel.dealt)} damage dealt`; const q = $('#side .sl'); if (q) q.textContent = '+' + Math.round(g.sel.souls * 100) + '%'; });
  }
  nextWave(s) {
    const n = s.wave + 1; if (!s.endless && s.wave >= CAMPAIGN) { $('#next h3').textContent = 'The last wave'; $('#next .en').innerHTML = ''; return; }
    const d = s.waveDef(n), c = {}; for (const [t, k] of d.g) c[t] = (c[t] || 0) + k; $('#next h3').textContent = `Next: ${d.name}`;
    $('#next .en').innerHTML = Object.entries(c).slice(0, 5).map(([t, k]) => `<div class="eni" data-en="${t}"><img alt="${ENEMIES[t].name}" src="${this.th?.[t] || ''}"><b>${k > 1 ? k : ''}</b></div>`).join('');
  }
  cards(type) { this.root.querySelectorAll('[data-tw]').forEach((b) => b.classList.toggle('sel', b.dataset.tw === type)); }
  speed(n, paused) { this.root.querySelectorAll('[data-spd]').forEach((b) => b.classList.toggle('act', !paused && +b.dataset.spd === n)); $('#bp').innerHTML = icon(paused ? 'play' : 'pause'); $('#bp').classList.toggle('act', paused); }
  mute(m) { $('#bm').innerHTML = icon(m ? 'mute' : 'sound'); }
  relics(r) { $('#relics').innerHTML = Object.entries(r).map(([id, n]) => `<div class="panel rl hit" data-rl="${id}" style="--c:${RARITY[RELICS[id].r].color}">${icon(RELICS[id].icon)}${n > 1 ? `<em>${n}</em>` : ''}</div>`).join(''); }
  hint(t, bad) { const h = $('#hint'); this.set('hint', (t || '') + (bad ? '!' : ''), () => { h.classList.toggle('on', !!t); h.classList.toggle('bad', !!bad); if (t) $('span', h).textContent = t; $('#hy').disabled = !!bad; $('#hy').textContent = this.g.place?.wrath ? 'Strike here' : 'Build here'; }); }
  goldNo() { const e = $('#gold'); e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); }
  goldBump() { const e = $('#gv'); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
  fly(text) { const r = $('#gold').getBoundingClientRect(), d = document.createElement('div'); d.className = 'fly'; d.textContent = text; d.style.left = r.left + 40 + 'px'; d.style.top = r.bottom + 18 + 'px'; this.root.append(d); setTimeout(() => d.remove(), 1100); }
  banner(t, sub = '', c = '#4ac8ff') { const b = $('#ban'); $('h1', b).textContent = t; $('p', b).textContent = sub; b.style.setProperty('--c', c); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  ach(id) { const a = ACHIEVEMENTS[id], d = document.createElement('div'); d.className = 'panel ach'; d.innerHTML = `${icon('trophy')}<div><h3>${a[0]}</h3><p>${a[1]}</p></div>`; $('#toast').append(d); setTimeout(() => d.remove(), 5200); }

  // ---------- tooltips and panels ----------
  tip(t) {
    const T = this.tipEl; if (!t) { T.classList.remove('on'); return; } let h = '', c = '#fff'; const d = t.dataset;
    if (d.tw) { const q = TOWERS[d.tw], b = q.base; c = q.css; h = `<h3>${q.name}</h3><p>${q.role}</p><p>${q.desc}</p><p class="num">${Math.round(b.dmg)} damage, ${b.rate}/s, range ${b.range}</p>`; }
    else if (d.en) { const q = ENEMIES[d.en]; h = `<h3>${q.name}</h3><p>${q.desc}</p>${this.res(q)}`; }
    else if (d.rl) { const q = RELICS[d.rl]; c = RARITY[q.r].color; h = `<h3>${q.name}</h3><p>${q.text}</p>`; }
    else if (d.up) return; else { const [a, b] = d.tip.split('|'); h = `<h3>${a}</h3>${b ? `<p>${b}</p>` : ''}`; }
    T.style.setProperty('--c', c); T.innerHTML = h; T.classList.add('on'); const r = t.getBoundingClientRect(), w = T.offsetWidth, H = T.offsetHeight; let x = r.left + r.width / 2 - w / 2, y = r.top > innerHeight / 2 ? r.top - H - 12 : r.bottom + 10; if (d.rl) { x = r.right + 10; y = r.top; } T.style.left = clamp(x, 8, innerWidth - w - 8) + 'px'; T.style.top = clamp(y, 8, innerHeight - H - 8) + 'px';
  }
  res(q) { const r = Object.entries(q.res), a = r.map(([k, v]) => `<span style="color:${DMG[k].color}">${DMG[k].name} ${v > 1 ? '+' : '−'}${Math.abs(Math.round((v - 1) * 100))}%</span>`); if (q.armor) a.unshift(`<span>Armour ${q.armor}</span>`); return a.length ? `<div class="chips">${a.join('')}</div>` : ''; }
  inspect(e) { const p = $('#insp'); p.classList.toggle('on', !!e); this.c.ihp = null; if (!e) return; p.innerHTML = `<div class="hd"><img alt="" src="${this.th?.[e.type] || ''}"><div style="flex:1"><h3>${e.d.name}</h3><small class="hpv num"></small><div class="bar"><i></i></div></div></div><p>${e.d.desc}</p>${this.res(e.d)}`; }
  rows(s, keys) { return keys.filter((k) => s[k]).map((k) => `<dt>${STAT_LABELS[k][0]}</dt><dd class="num">${STAT_LABELS[k][1](s[k])}</dd>`).join(''); }
  side() {
    const t = this.g.sel, p = $('#side'); p.classList.toggle('on', !!t); this.root.classList.toggle('sided', !!t); if (!t) { this.c.side = null; return; } const s = this.g.sim, T = TOWERS[t.type];
    const key = [t.id, t.level, t.mode, t.s.dmg, t.s.rate, t.s.range, ...['A', 'B'].map((k) => s.gold >= s.upgradeCost(t, k)), s.upgradeCost(t, t.spec || 'A')].join(); if (this.c.side === key) return; this.c.side = key;
    const ks = Object.keys(STAT_LABELS), sp = t.spec && T.specs[t.spec], opts = t.level >= 3 ? [] : t.level === 1 ? ['A', 'B'] : [t.spec]; const top = p.scrollTop;
    p.style.setProperty('--c', T.css);
    p.innerHTML = `<div class="hd"><img alt="" src="${this.th?.[vKey(t.type, t.level, t.spec)] || ''}"><div><h2>${sp ? sp.name : T.name}</h2><small>${sp ? T.name : T.role}</small><div class="pips">${[1, 2, 3].map((i) => `<i class="${i <= t.level ? 'f' : ''}"></i>`).join('')}</div></div></div>
      <dl>${this.rows(t.s, ks.filter((k) => k !== 'chains' || t.type === 'volt'))}${t.type === 'void' ? `<dt>Soul power now</dt><dd class="num sl">+${Math.round(t.souls * 100)}%</dd>` : ''}</dl>
      ${t.s.ley ? `<p class="tag">${LEY[t.s.ley].name}: ${LEY[t.s.ley].text}</p>` : ''}
      <div class="seg" role="group" aria-label="Target priority">${TARGET_MODES.map(([k, n]) => `<button data-mode="${k}" class="${t.mode === k ? 'act' : ''}">${n}</button>`).join('')}</div>
      ${opts.map((o, i) => { const c = s.upgradeCost(t, o), n = s.statsFor(t.type, t.level + 1, o, t.x, t.z, t), S = T.specs[o], ch = ks.filter((k) => (n[k] || 0) !== (t.s[k] || 0) && STAT_LABELS[k][1](n[k] || 0) !== STAT_LABELS[k][1](t.s[k] || 0)).slice(0, 5); return `<button class="up panel ${s.gold < c ? 'poor' : ''}" data-up="${o}"><div class="t"><img alt="" src="${this.th?.[vKey(t.type, t.level + 1, o)] || ''}"><span>${S.name}${t.level === 2 ? ' III' : ''}</span><b class="price num">${c}</b></div><p>${t.level === 1 ? S.l2.note : S.l3.note}</p><ul>${ch.map((k) => `<li><span>${STAT_LABELS[k][0]}</span><span class="num">${t.s[k] ? STAT_LABELS[k][1](t.s[k]) + ' → ' : ''}<b>${n[k] ? STAT_LABELS[k][1](n[k]) : 'none'}</b></span></li>`).join('')}</ul></button>`; }).join('')}
      ${t.level >= 3 ? `<p class="tag">Fully awakened</p>` : ''}<p class="note kd">${fmt(t.kills)} kills, ${fmt(t.dealt)} damage dealt</p>
      <button class="btn panel" data-sell="1">Sell for <span class="price num">${s.sellValue(t)}</span></button>`; p.scrollTop = top;
  }

  // ---------- screens ----------
  menu() {
    const d = store.load(), rk = rankOf(d.xp), nx = RANKS[rk + 1], r = RANKS[rk], T = TIERS;
    $('#menu .in').innerHTML = `<h1>Stormkeep</h1><p class="sub">The Last Beacon</p>
      <div class="tiers">${T.map((t, i) => `<button class="tier panel ${i === this.tier ? 'act' : ''}" data-tier="${i}" ${tierOpen(i) ? '' : 'disabled'}>${t.name}</button>`).join('')}</div>
      <p id="tdesc">${T[this.tier].desc}${T.some((t, i) => !tierOpen(i)) ? ` <span style="color:var(--dim)">${T.filter((t, i) => !tierOpen(i)).slice(0, 1).map((t) => `${t.need} to unlock ${t.name}.`)}</span>` : ''}</p>
      <div class="go">${d.run ? `<button class="btn panel main" data-do="cont">Continue, wave ${d.run.wave + 1}</button>` : ''}<button class="btn panel ${d.run ? '' : 'main'}" data-do="play">${d.run ? 'New run' : 'Light the beacon'}</button>
      <div class="row"><button class="btn panel" data-do="how">How to play</button><button class="btn panel" data-do="settings">Settings</button><button class="btn panel" data-do="achs">Achievements</button></div></div>
      <div class="rec"><div><b class="num">${fmt(d.best)}</b>Best score</div><div><b class="num">${d.highest}</b>Highest wave</div><div><b class="num">${d.wins} / ${d.losses}</b>Won / lost</div></div>
      <div class="rank"><b>${r.name}</b> ${nx ? `Next rank: ${nx.name}. ${nx.perk}` : 'You have reached the highest rank.'}<div class="bar"><i style="transform:scaleX(${nx ? (d.xp - r.xp) / (nx.xp - r.xp) : 1})"></i></div></div>`;
  }
  offer(ids, s, boss) { $('#ban').classList.remove('go');
    const own = new Set(s.towers.map((t) => t.type));
    $('#offer .in').innerHTML = `<h2>${boss ? 'The fallen giant leaves a gift' : 'A relic stirs in the ruins'}</h2><p>Choose one. It stays with you for the rest of this run.</p><div class="three">${ids.map((id, i) => { const r = RELICS[id], c = RARITY[r.r], n = s.r(id), syn = r.tags.filter((t) => own.has(t)); return `<button class="card panel" data-relic="${id}" style="--c:${c.color};--d:${i * .11}s"><div class="em">${icon(r.icon)}</div><h3>${r.name}</h3><div class="ra">${c.name}${n ? `, you hold ${n}` : ''}</div><p>${r.text}</p>${syn.length ? `<div class="syn">Strengthens your ${syn.map((t) => TOWERS[t].name + 's').join(' and ')}</div>` : r.tags.length ? `<div class="syn" style="color:var(--dim)">Needs ${r.tags.map((t) => TOWERS[t].name).join(' and ')}</div>` : ''}</button>`; }).join('')}</div>
      ${s.rerolls > 0 ? `<button class="btn panel" data-do="reroll">Draw again (${s.rerolls} left)</button>` : ''}`; this.show('offer'); this.picking = false; this.offerAt = performance.now();
  }
  pickRelic(b, id) { if (this.picking || performance.now() - this.offerAt < 350) return; this.picking = true; b.style.transform = 'translateY(-20px) scale(1.08)'; b.style.filter = 'brightness(1.9)'; this.root.querySelectorAll('.card').forEach((c) => { if (c !== b) { c.style.transition = '.3s'; c.style.opacity = 0; } }); setTimeout(() => { this.show('offer', false); this.g.takeRelic(id); }, 380); }
  results(s, r) {
    const w = s.over === 'won', P = s.stats.scoreParts, d = store.load(), rk = rankOf(d.xp), nx = RANKS[rk + 1], box = $('#over .box');
    box.innerHTML = `<h1 style="color:${w ? '#ffe2a3' : '#ff9daa'};text-shadow:0 0 34px ${w ? '#ffb02a' : '#ff2a4a'}">${w ? 'The beacon endures' : 'The light goes out'}</h1><p style="color:#b9c6df;margin:8px 0 0">${w ? 'The storm below is silent. For now.' : `The keep fell on wave ${s.wave}. The storm remembers.`}</p>
      <div class="big num">0</div><small style="color:${r.best ? 'var(--gold)' : 'var(--dim)'}">${r.best ? 'New best score' : `Best score ${fmt(d.best)}`}</small>
      <div class="part">${[['Enemies destroyed', P.kills], ['Waves survived', P.waves], ['Bosses defeated', P.bosses], ['Strategy bonuses', P.bonus], ['Beacon health', P.beacon]].map(([a, b]) => `<span>${a}</span><b class="num">${fmt(b)}</b>`).join('')}</div>
      <div class="facts"><div><b class="num">${fmt(s.stats.kills)}</b>Kills</div><div><b class="num">${fmt(s.stats.dmg)}</b>Damage</div><div><b class="num">${s.towers.length}</b>Towers</div><div><b class="num">${Object.values(s.relics).reduce((a, b) => a + b, 0)}</b>Relics</div></div>
      <div class="rank" style="margin:18px auto 0;max-width:380px"><b>${RANKS[rk].name}</b> ${r.up ? `Rank gained! ${RANKS[rk].perk}` : nx ? `${fmt(nx.xp - d.xp)} score to ${nx.name}` : ''}<div class="bar"><i style="transform:scaleX(${nx ? (d.xp - RANKS[rk].xp) / (nx.xp - RANKS[rk].xp) : 1})"></i></div></div>
      <div class="end">${w ? `<button class="btn panel gold" data-do="endless">Continue into the endless storm</button>` : ''}<button class="btn panel main" data-do="again">${w ? 'New run' : 'Stand again'}</button><button class="btn panel" data-do="menu">Main menu</button></div>`;
    this.show('over'); const el = $('.big', box), t0 = performance.now(), tick = () => { const k = clamp((performance.now() - t0) / 1500); el.textContent = fmt(s.score * (1 - Math.pow(1 - k, 3))); if (k < 1 && this.isOpen('over')) requestAnimationFrame(tick); else el.textContent = fmt(s.score); }; tick();
  }
  openSettings() {
    const s = store.load().set, rng = (k, n) => `<label for="r-${k}">${n}</label><input id="r-${k}" type="range" min="0" max="100" value="${Math.round(s[k] * 100)}" data-rng="${k}" style="--p:${s[k] * 100}%"><span class="num" data-o="${k}">${Math.round(s[k] * 100)}</span>`, tog = (k, n) => `<label>${n}</label><button class="tog ${s[k] ? 'act' : ''}" data-set="${k}" role="switch" aria-checked="${!!s[k]}" aria-label="${n}"></button><span></span>`;
    $('#settings .box').innerHTML = `<h2>Settings</h2><div class="set"><label>Graphics</label><div class="opts wide">${Object.entries(QUALITY).map(([k, q]) => `<button data-set="quality" data-val="${k}" class="${s.quality === k ? 'act' : ''}">${q.name}</button>`).join('')}</div>${tog('auto', 'Adapt resolution')}${rng('master', 'Master volume')}${rng('music', 'Music')}${rng('sfx', 'Effects')}${rng('amb', 'Storm')}${tog('mute', 'Mute')}${rng('flash', 'Lightning flashes')}${tog('shake', 'Camera shake')}${tog('numbers', 'Damage numbers')}${tog('autoLaunch', 'Launch waves by timer')}</div>
      <div class="end"><button class="btn panel main" data-do="back">Done</button><button class="btn panel" data-do="full">Fullscreen</button><button class="btn panel" data-do="wipe">${this.wiping ? 'Press again to erase' : 'Erase progress'}</button></div>`; this.show('settings');
  }
  setOpt(k, v) { const s = store.load().set; this.g.setSetting(k, v ?? !s[k]); this.g.audio.ui(); this.openSettings(); }
  openHow() {
    $('#how .box').innerHTML = `<h2>How to play</h2><div class="how"><p>Creatures climb out of the <b>rift</b> and follow the road to the <b>beacon</b>. Raise towers beside the road and stop them. When the beacon runs out of health, the run ends.</p>
      <div class="twl">${TOWER_IDS.map((t) => `<div style="--c:${TOWERS[t].css}"><img alt="" src="${this.th?.[t + '1'] || ''}"><span><b>${TOWERS[t].name}.</b> ${TOWERS[t].desc}</span></div>`).join('')}</div>
      <p><b>Glowing circles</b> on the ground are ley nodes. Red gives damage, green gives range, blue gives attack speed. <b>High ground</b> adds a little range.</p><p>At level 2 each tower takes one of <b>two paths</b>. <b>Relics</b> last for the whole run and stack. Launch waves <b>early</b> for extra aether and score.</p><p>Combine towers: the Cryo Bloom slows, the Void Harvester marks, and everything else hits harder.</p>
      <div class="keys">${KEYS.map(([k, t]) => `<kbd>${k}</kbd><span>${t}</span>`).join('')}</div></div><div class="end"><button class="btn panel main" data-do="back">Done</button></div>`; this.show('how');
  }
  openAchs() { const a = store.load().ach; $('#achs .box').innerHTML = `<h2>Achievements</h2><div class="achs">${Object.entries(ACHIEVEMENTS).map(([k, [n, t]]) => `<div class="${a[k] ? 'got' : ''}">${icon('trophy')}<span><b>${n}</b>${t}</span></div>`).join('')}</div><div class="end"><button class="btn panel main" data-do="back">Done</button></div>`; this.show('achs'); }
}
