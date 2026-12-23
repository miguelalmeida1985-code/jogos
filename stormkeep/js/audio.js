// All sound is synthesised with the Web Audio API: no files to load. Starts only after a player gesture.
import { clamp } from './util.js';
const R = Math.random;
export class Sound {
  constructor() { this.on = false; this.v = { master: .8, music: .55, sfx: .8, amb: .6, mute: false }; this.last = {}; this.voices = 0; this.cam = null; this.mood = 0; this.moodT = 0; }
  start() {
    if (this.on) { if (this.c.state === 'suspended') this.c.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; let c; try { c = this.c = new AC({ latencyHint: 'interactive' }); } catch { return; } this.on = true;
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    this.out = g(0, c.destination); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 5; this.comp.attack.value = .004; this.comp.release.value = .22; this.comp.connect(this.out);
    this.sfx = g(1, this.comp); this.amb = g(1, this.comp); this.mus = g(1, this.comp);
    const L = c.sampleRate * 2.8, ir = c.createBuffer(2, L, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < L; i++) { const k = i / L; y += (R() * 2 - 1 - y) * (.65 - k * .5); d[i] = y * Math.pow(1 - k, 2.6); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = g(.9, this.comp); this.rev.connect(rg); this.send = g(.35, this.rev); this.sfx.connect(this.send); this.msend = g(.6, this.rev); this.mus.connect(this.msend);
    const N = c.sampleRate * 4, w = this.white = c.createBuffer(1, N, c.sampleRate), b = this.brown = c.createBuffer(1, N, c.sampleRate), wd = w.getChannelData(0), bd = b.getChannelData(0); let q = 0; for (let i = 0; i < N; i++) { const x = R() * 2 - 1; wd[i] = x; q = (q + .02 * x) / 1.02; bd[i] = q * 3.4; }
    // Rain: a hiss, a patter layer and low wind that breathes.
    const loop = (buf, type, f, Q, v) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = Q; const gn = g(v, this.amb); s.connect(fl).connect(gn); s.start(0, R() * 3); return { fl, gn }; };
    loop(w, 'highpass', 3200, .3, .035); loop(w, 'bandpass', 1100, .5, .05); loop(b, 'lowpass', 420, .4, .16); this.wind = loop(b, 'bandpass', 240, 2.2, .3); const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .07; lg.gain.value = 110; lfo.connect(lg).connect(this.wind.fl.frequency); lfo.start();
    this.apply(); this.nextBar = c.currentTime + .3; this.bar = 0;
  }
  apply(v) { Object.assign(this.v, v || {}); if (!this.on) return; const t = this.c.currentTime, s = (n, x) => n.gain.setTargetAtTime(x, t, .05); s(this.out, this.v.mute ? 0 : this.v.master * 1.15); s(this.sfx, this.v.sfx); s(this.amb, this.v.amb); s(this.mus, this.v.music * .8); }
  duck(x) { if (this.on) { this.sfx.gain.setTargetAtTime(this.v.sfx * x, this.c.currentTime, .1); } }
  // Limits repeated sounds and places them left/right of the camera.
  at(name, x, z, gap = .05) {
    if (!this.on || this.v.mute || document.hidden) return null; const t = this.c.currentTime; if (t - (this.last[name] || -1) < gap || this.voices > 34) return null; this.last[name] = t;
    let vol = 1, pan = 0; if (x !== undefined && this.cam) { const k = this.cam, dx = x - k.x, dz = z - k.z, c = Math.cos(k.yaw), s = Math.sin(k.yaw); pan = clamp((dx * c - dz * s) / (k.dist * .7), -.85, .85); vol = clamp(1.15 - Math.hypot(dx, dz) / (k.dist * 1.5), .25, 1) * clamp(46 / k.dist, .6, 1.25); }
    const p = this.c.createStereoPanner(); p.pan.value = pan; const g = this.c.createGain(); g.gain.value = vol; g.connect(p).connect(this.sfx); return { g, t, end: 0 };
  }
  _env(o, v, a, d, t, to) { const g = this.c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); o.connect(g).connect(to); this.voices++; o.onended = () => { this.voices--; g.disconnect(); }; }
  noise(s, v, d, type, f0, f1, Q = 1, dl = 0, a = .002, buf) { if (!s) return; const c = this.c, t = s.t + dl, n = c.createBufferSource(); n.buffer = buf || this.white; n.loop = true; const f = c.createBiquadFilter(); f.type = type; f.Q.value = Q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d); n.connect(f); this._env(f, v, a, d, t, s.g); n.start(t, R() * 3); n.stop(t + a + d + .02); n.onended = f.onended || (() => { this.voices--; }); }
  tone(s, v, d, type, f0, f1, dl = 0, a = .002, det = 0) { if (!s) return; const c = this.c, t = s.t + dl, o = c.createOscillator(); o.type = type; o.detune.value = det; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + a + d); this._env(o, v, a, d, t, s.g); o.start(t); o.stop(t + a + d + .02); }
  bell(s, v, f, d, dl = 0) { this.tone(s, v, d, 'sine', f, f, dl); this.tone(s, v * .35, d * .6, 'sine', f * 2.76, f * 2.75, dl); this.tone(s, v * .18, d * .35, 'sine', f * 5.4, f * 5.38, dl); }

  // ---------- towers ----------
  volt(x, z, big) { const s = this.at('volt', x, z, .045), p = .9 + R() * .25; this.noise(s, big ? .34 : .2, big ? .22 : .12, 'bandpass', 5200 * p, 900, 1.1); this.tone(s, big ? .17 : .08, big ? .2 : .1, 'sawtooth', 1900 * p, 90); this.noise(s, .09, .16, 'highpass', 6000, 3000, .6, .05); if (big) this.tone(s, .25, .22, 'sine', 160, 45); }
  cannon(x, z, l) { const s = this.at('cannon', x, z, .06); this.tone(s, .5, .28, 'sine', 150 - l * 14, 34); this.noise(s, .34, .16, 'lowpass', 1500, 140, 1); this.tone(s, .06, .1, 'square', 90, 50); }
  boom(x, z, r) { const k = clamp(r / 3.2, .5, 1.4), s = this.at('boom', x, z, .05); this.noise(s, .5 * k, .5 * k, 'lowpass', 1500, 70, .8); this.tone(s, .55 * k, .42, 'sine', 95, 26); this.noise(s, .16 * k, .9, 'lowpass', 420, 90, .5, .06, .02, this.brown); }
  cryo(x, z, f) { const s = this.at('cryo', x, z, .06), p = 1 + R() * .15; this.tone(s, .08, .16, 'triangle', 1500 * p, 2600 * p); this.noise(s, .06, .16, 'bandpass', 5200, 7600, 3); if (f) this.bell(s, .07, 1760, .5); }
  ice(x, z, f) { const s = this.at('ice', x, z, .06); for (let i = 0; i < (f ? 5 : 2); i++) this.tone(s, .045, .12 + R() * .16, 'sine', 2200 + R() * 3200, 2000 + R() * 2600, i * .028); this.noise(s, f ? .16 : .07, f ? .3 : .12, 'highpass', 4600, 6800, .7); }
  voidShot(x, z) { const s = this.at('void', x, z, .08); this.tone(s, .16, .42, 'sine', 70, 190); this.tone(s, .05, .36, 'sawtooth', 220, 58, 0, .06); this.noise(s, .08, .34, 'bandpass', 380, 1500, 5, 0, .1); }
  nova(x, z, k = 1) { const s = this.at('nova', x, z, .2); this.tone(s, .5 * k, .9, 'sine', 210, 28); this.noise(s, .2 * k, .7, 'bandpass', 2600, 140, 2); this.tone(s, .09 * k, .8, 'sawtooth', 440, 55); }
  charge(x, z, T) { const s = this.at('charge', x, z, .1); this.tone(s, .05, T, 'sawtooth', 220, 880, 0, T * .9); this.tone(s, .06, T, 'sine', 440, 1760, 0, T * .9); }
  beam(x, z, l) { const s = this.at('beam', x, z, .06); this.tone(s, .16, .42, 'sawtooth', 1320, 180); this.tone(s, .1, .5, 'square', 660, 98, 0, .002, 9); this.tone(s, .45, .4, 'sine', 180, 40); this.noise(s, .2, .3, 'bandpass', 7000, 1200, .8); this.bell(s, .05, 1174, .8, .03); }
  stun(x, z) { const s = this.at('stun', x, z, .15); this.tone(s, .12, .5, 'sawtooth', 320, 40); this.noise(s, .1, .3, 'bandpass', 1800, 300, 4); }
  // ---------- enemies ----------
  death(x, z, rig) { const s = this.at('die' + rig, x, z, .055); if (!s) return; const p = .85 + R() * .3;
    if (rig === 'brute') { this.tone(s, .32, .42, 'sawtooth', 120 * p, 34); this.noise(s, .3, .4, 'lowpass', 900, 120, 1); } else if (rig === 'wraith') { this.tone(s, .11, .6, 'sine', 900 * p, 260); this.tone(s, .07, .7, 'triangle', 1340 * p, 380, .02); this.noise(s, .07, .5, 'bandpass', 2400, 700, 6); } else if (rig === 'brood') { this.noise(s, .3, .22, 'lowpass', 1300, 180, 5); this.tone(s, .2, .16, 'sine', 260 * p, 70); } else if (rig === 'chanter') { this.bell(s, .11, 523 * p, 1); this.tone(s, .08, .6, 'triangle', 392, 196); } else { this.noise(s, .15, .09, 'bandpass', 2600 * p, 900, 2.4); this.tone(s, .1, .1, 'square', 620 * p, 120); } }
  spawn(x, z) { const s = this.at('spawn', x, z, .3); this.tone(s, .09, .4, 'sine', 90, 210); this.noise(s, .04, .35, 'bandpass', 500, 1300, 4, 0, .1); }
  phase(x, z) { const s = this.at('phase', x, z, .15); this.noise(s, .09, .5, 'bandpass', 600, 3800, 7, 0, .15); this.tone(s, .05, .5, 'sine', 520, 1200, 0, .1); }
  chant(x, z, p = 1) { const s = this.at('chant', x, z, .3); for (const f of [220, 277, 330]) this.tone(s, .05, .8, 'triangle', f * p, f * p, 0, .12); }
  growl(x, z) { const s = this.at('growl', x, z, .5); this.tone(s, .26, 1, 'sawtooth', 58, 92, 0, .3); this.noise(s, .22, 1, 'lowpass', 240, 520, 6, 0, .3, this.brown); }
  roar() { const s = this.at('roar', undefined, undefined, .5); for (const [f, d] of [[74, 0], [78, 0], [111, .03]]) this.tone(s, .2, 1.7, 'sawtooth', f * 1.5, f * .55, d, .12); this.noise(s, .4, 1.7, 'bandpass', 900, 180, 1.4, 0, .1); }
  stomp() { const s = this.at('stomp', undefined, undefined, .3); this.tone(s, .9, .8, 'sine', 74, 20); this.noise(s, .5, .7, 'lowpass', 700, 60, 1, 0, .002, this.brown); this.noise(s, .2, .3, 'lowpass', 2200, 200); }
  bossIntro() { const s = this.at('bossin'); this.tone(s, .7, 3.4, 'sine', 55, 27); for (const [f, d] of [[55, 0], [82.4, .05], [58.3, 1.1], [116.5, 1.15], [51.9, 2.2], [103.8, 2.25]]) { this.tone(s, .2, 2, 'sawtooth', f, f * .98, d, .1); this.tone(s, .12, 2, 'sawtooth', f, f, d, .1, 14); } this.noise(s, .3, 3.2, 'lowpass', 200, 1300, 2, 0, 1.4, this.brown); }
  bossDeath() { const s = this.at('bossdie'); this.tone(s, .9, 2.6, 'sine', 120, 18); this.noise(s, .7, 2.6, 'lowpass', 2600, 60, .8); this.noise(s, .3, 1.6, 'bandpass', 5000, 300, 1, .2); [146.8, 220, 293.7, 440].forEach((f, i) => this.bell(s, .12, f, 3, .5 + i * .14)); }
  leak() { const s = this.at('leak', undefined, undefined, .15); this.tone(s, .3, .6, 'sawtooth', 196, 92); this.tone(s, .22, .6, 'square', 185, 87); this.tone(s, .5, .5, 'sine', 90, 36); this.bell(s, .1, 311, .8, .05); }
  // ---------- interface ----------
  ui(k = 0) { const s = this.at('ui', undefined, undefined, .03); this.tone(s, .06, .05, 'triangle', [1200, 760, 1650][k] || 1200, [1500, 520, 2200][k] || 1400); this.noise(s, .03, .03, 'highpass', 5000, 6000); }
  hover() { const s = this.at('hov', undefined, undefined, .05); this.tone(s, .018, .035, 'sine', 1900, 2100); }
  deny() { const s = this.at('deny', undefined, undefined, .12); this.tone(s, .1, .12, 'square', 180, 140); this.tone(s, .1, .14, 'square', 150, 110, .08); }
  build(x, z) { const s = this.at('build', x, z, .05); this.tone(s, .4, .25, 'sine', 130, 48); this.noise(s, .2, .2, 'lowpass', 1800, 300); this.bell(s, .09, 587, .7, .06); this.bell(s, .07, 880, .8, .14); }
  upgrade(x, z, l) { const s = this.at('upg', x, z, .05); [392, 494, 587, 784, l > 2 ? 1175 : 988].forEach((f, i) => this.bell(s, .1, f, .9, i * .065)); this.noise(s, .1, .8, 'bandpass', 700, 7200, 2, 0, .4); this.tone(s, .4, .4, 'sine', 80, 170); }
  sell() { const s = this.at('sell'); [1320, 1760, 1480].forEach((f, i) => this.bell(s, .06, f, .25, i * .05)); }
  relic() { const s = this.at('relic'); [293.7, 440, 587.3, 698.5, 880, 1174.7].forEach((f, i) => this.bell(s, .09, f, 1.8, i * .09)); this.noise(s, .07, 1.4, 'bandpass', 900, 6400, 2, 0, .8); }
  offer() { const s = this.at('offer'); [220, 277, 330, 440].forEach((f, i) => { this.tone(s, .05, 1.8, 'triangle', f, f, i * .06, .35); this.bell(s, .04, f * 2, 1.2, .1 + i * .11); }); }
  wave(boss) { const s = this.at('wave'); const L = boss ? [73.4, 77.8, 110] : [110, 164.8, 220]; L.forEach((f, i) => { this.tone(s, .13, 1.5, 'sawtooth', f, f * .99, i * .05, .09); this.tone(s, .08, 1.5, 'sawtooth', f, f, i * .05, .09, 11); }); this.tone(s, .5, .5, 'sine', 80, 36); }
  clear() { const s = this.at('clear'); [440, 554, 659, 880, 1109].forEach((f, i) => this.bell(s, .085, f, 1.5, i * .1)); }
  ach() { const s = this.at('ach'); [659, 988, 1319].forEach((f, i) => this.bell(s, .08, f, 1.1, i * .08)); }
  victory() { const s = this.at('win'); [[293.7, 0], [370, .16], [440, .32], [587.3, .5], [740, .9], [880, 1.05], [1174.7, 1.25]].forEach(([f, d]) => { this.bell(s, .13, f, 3.4, d); this.tone(s, .06, 2.8, 'sawtooth', f / 2, f / 2, d, .12); }); this.tone(s, .5, 1.4, 'sine', 73, 73, .5, .05); }
  defeat() { const s = this.at('lose'); [[220, 0], [207.6, .5], [174.6, 1], [146.8, 1.6]].forEach(([f, d]) => { this.tone(s, .13, 2.4, 'sawtooth', f / 2, f / 2.05, d, .12); this.tone(s, .1, 2.4, 'triangle', f, f * .985, d, .12); }); this.tone(s, .8, 3.6, 'sine', 70, 22, 1.6); this.noise(s, .3, 3.4, 'lowpass', 1100, 50, 1, 1.6); }
  thunder(v, delay) { if (!this.on || this.v.mute) return; const c = this.c, t = c.currentTime + delay, near = v > .7, g = c.createGain(), f = c.createBiquadFilter(), n = c.createBufferSource(); n.buffer = this.brown; n.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(near ? 2400 : 420, t); f.frequency.exponentialRampToValueAtTime(55, t + (near ? 3.2 : 4.4)); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v * 1.3, t + (near ? .012 : .5)); let q = t + .15; for (let i = 0; i < 5; i++) { q += .16 + R() * .34; g.gain.linearRampToValueAtTime(v * (.95 - i * .16) * (.5 + R() * .6), q); } g.gain.exponentialRampToValueAtTime(.0001, t + 4.6); n.connect(f).connect(g); g.connect(this.amb); g.connect(this.send); n.start(t, R() * 3); n.stop(t + 4.7);
    if (near) { const s = { g: this.amb, t }; this.noise(s, .5, .14, 'highpass', 2600, 900, .6); this.noise(s, .35, .3, 'bandpass', 4200, 300, .8, .03); } }

  // ---------- adaptive music ----------
  update(mood) { // 0 calm, 1 battle, 2 boss
    if (!this.on || this.c.state !== 'running') return; const c = this.c; this.mood = mood; if (this.nextBar < c.currentTime - 1) this.nextBar = c.currentTime + .1; if (c.currentTime < this.nextBar - .35) return;
    const t = this.nextBar, B = mood === 2 ? .47 : .56, T = B * 8, ch = (mood === 2 ? [[38, 45, 50, 53], [39, 46, 51, 54], [38, 45, 50, 53], [36, 43, 48, 51]] : [[38, 45, 53, 57], [34, 41, 53, 58], [31, 43, 50, 58], [33, 45, 52, 57]])[this.bar % 4], hz = (m) => 440 * Math.pow(2, (m - 69) / 12), s = { g: this.mus, t };
    ch.forEach((m, i) => { for (const d of [-7, 6]) { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d + R() * 3; f.type = 'lowpass'; f.Q.value = .8; const top = 260 + mood * 260 + i * 70; f.frequency.setValueAtTime(140, t); f.frequency.linearRampToValueAtTime(top, t + T * .5); f.frequency.linearRampToValueAtTime(150, t + T * 1.12); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(i ? .026 : .05, t + T * .3); g.gain.linearRampToValueAtTime(.0001, t + T * 1.18); o.connect(f).connect(g).connect(this.mus); o.start(t); o.stop(t + T * 1.2); } });
    const sc = [62, 65, 69, 72, 74, 77]; if (!mood) { for (let i = 0; i < 3; i++) if (R() < .6) this.bell(s, .028, hz(sc[Math.floor(R() * 6)]), 2.6, B * Math.floor(R() * 8)); }
    else { for (let i = 0; i < 16; i++) { const d = i * B / 2, m = ch[1 + (i * 3 % 3)] + 12 + (i % 8 === 6 ? 12 : 0); if (i % 2 === 0 || R() < .7) this.tone(s, i % 4 ? .018 : .03, .16, mood === 2 ? 'sawtooth' : 'triangle', hz(m), hz(m), d, .004); } const K = mood === 2 ? [0, 1.5, 2, 3, 4, 5.5, 6, 7, 7.5] : [0, 3, 4, 6.5]; for (const k of K) { this.tone(s, .3, .26, 'sine', 100, 36, k * B); this.noise(s, .05, .08, 'lowpass', 900, 200, 1, k * B); } for (const k of [2, 6]) this.noise(s, .05, .18, 'bandpass', 1800, 900, .9, k * B); for (let k = 0; k < 16; k += mood === 2 ? 1 : 2) this.noise(s, .012, .04, 'highpass', 8000, 9000, .7, k * B / 2); if (mood === 2) for (const k of [0, 4]) this.tone(s, .1, B * 3, 'sawtooth', hz(ch[0] - 12), hz(ch[0] - 12), k * B, .04); }
    this.nextBar = t + T; this.bar++;
  }
}
