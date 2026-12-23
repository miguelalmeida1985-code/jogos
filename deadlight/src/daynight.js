// Sun, moon, colour script and weather. Everything visual about time lives here.
import * as THREE from 'three';
import { U } from './shaders.js';
import { clamp, lerp, smooth, damp, rr, weighted, R } from './util.js';

const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// key: [sun colour, intensity, sky, horizon, ground, exposure, fog colour, tint, lift, saturation]
const K = {
  dawn: { sun: C('#ffd9b4'), si: 2.7, sky: C('#7d9cc8'), hor: C('#e8d3c6'), gnd: C('#5f564c'), am: .98, ex: 1.04, fog: C('#dcc3b4'), tint: [1.015, 1, .985], lift: [.008, .006, .014], sat: .93 },
  day: { sun: C('#ffedd0'), si: 2.9, sky: C('#4f93e0'), hor: C('#bfdcea'), gnd: C('#6d6a4a'), am: .9, ex: 1.0, fog: C('#bcd6dc'), tint: [1.02, 1, .97], lift: [.0, .003, .008], sat: .94 },
  gold: { sun: C('#ffca8c'), si: 3.3, sky: C('#5f86c8'), hor: C('#ffd9a0'), gnd: C('#6d5a3e'), am: .8, ex: .95, fog: C('#f0c896'), tint: [1.05, 1, .93], lift: [.008, .004, .012], sat: .96 },
  sunset: { sun: C('#ffcfac'), si: 2.7, sky: C('#7282b6'), hor: C('#e6b8a0'), gnd: C('#5a5150'), am: .86, ex: 1.05, fog: C('#c9a698'), tint: [1.01, .995, .99], lift: [.005, .003, .010], sat: .9 },
  dusk: { sun: C('#b08ab0'), si: .7, sky: C('#2f3a72'), hor: C('#75567f'), gnd: C('#282438'), am: .5, ex: 1.15, fog: C('#463c60'), tint: [.99, .97, 1.04], lift: [.006, .002, .024], sat: 1.02 },
  first: { sun: C('#ffc9a4'), si: 1.6, sky: C('#5a6c92'), hor: C('#a08f98'), gnd: C('#34323a'), am: .8, ex: 1.18, fog: C('#8a8694'), tint: [1.0, 1, 1.02], lift: [.004, .005, .012], sat: .95 },
  night: { sun: C('#7fa4ff'), si: .5, sky: C('#0e1b3e'), hor: C('#1c2c4e'), gnd: C('#0b1016'), am: .55, ex: 1.25, fog: C('#1a2a48'), tint: [.95, 1.0, 1.06], lift: [.0, .006, .022], sat: 1.05 },
};
export const WEATHER = {
  clear: { cloud: .22, rain: 0, fog: .6, wind: .32, dim: 1, name: 'Clear skies' }, cloudy: { cloud: .62, rain: 0, fog: .9, wind: .5, dim: .86, name: 'Overcast' }, windy: { cloud: .5, rain: 0, fog: .5, wind: 1.15, dim: .95, name: 'High wind' },
  drizzle: { cloud: .85, rain: .4, fog: 1.3, wind: .5, dim: .66, name: 'Light rain' }, rain: { cloud: 1, rain: .8, fog: 2.4, wind: .8, dim: .6, name: 'Heavy rain' }, storm: { cloud: 1.05, rain: 1, fog: 2.6, wind: 1.5, dim: .48, name: 'Thunderstorm' }, fog: { cloud: .6, rain: 0, fog: 10, wind: .15, dim: .7, name: 'Sea fog' }, dust: { cloud: .35, rain: 0, fog: 2.2, wind: 1.0, dim: .9, name: 'Blowing dust' },
};
export class Sky {
  constructor(post) { this.post = post; this.w = { ...WEATHER.clear }; this.weather = 'clear'; this.next = 70; this.flash = 0; this.night = 0; this.blood = 0; this.onThunder = null; this.v = {}; }
  setWeather(k) { this.weather = k; this.next = rr(70, 150); }
  // phase: day|sunset|night|dawn, t in 0..1 within the phase
  update(dt, phase, t, boss) {
    let a, b, k, ang; if (phase === 'day') { if (t < .1) [a, b, k] = ['dawn', 'day', t / .1]; else if (t < .72) [a, b, k] = ['day', 'day', 0]; else [a, b, k] = ['day', 'gold', (t - .72) / .28]; ang = lerp(.16, .86, t); }
    else if (phase === 'sunset') { if (t < .55) [a, b, k] = ['gold', 'sunset', t / .55]; else[a, b, k] = ['sunset', 'dusk', (t - .55) / .45]; ang = lerp(.86, .985, t); } else if (phase === 'night') { [a, b, k] = t < .06 ? ['dusk', 'night', t / .06] : ['night', 'night', 0]; ang = lerp(.18, .82, t); } else { [a, b, k] = t < .32 ? ['night', 'first', t / .32] : ['first', 'dawn', Math.min(1, (t - .32) / .5)]; ang = t < .35 ? .84 : lerp(.02, .16, (t - .35) / .65); }
    k = k * k * (3 - 2 * k); const A = K[a], B = K[b], m = (p, q) => p.map((x, i) => lerp(x, q[i], k)), W = WEATHER[this.weather], w = this.w; for (const q of ['cloud', 'rain', 'fog', 'wind', 'dim']) w[q] = damp(w[q], W[q], .25, dt);
    if (phase !== 'menu') { this.next -= dt; if (this.next < 0) { const n = phase === 'night'; this.setWeather(weighted(n ? [['clear', 4], ['cloudy', 2], ['fog', 1.6], ['rain', 1.4], ['storm', 1.8], ['drizzle', 1]] : [['clear', 6], ['cloudy', 2.4], ['windy', 1.6], ['drizzle', 1.4], ['rain', 1], ['storm', .5], ['fog', .8], ['dust', .7]])); } }
    const night = this.night = phase === 'night' ? 1 : phase === 'sunset' ? smooth(.45, 1, t) : phase === 'dawn' ? 1 - smooth(.2, .8, t) : 0; const el = Math.sin(ang * Math.PI), az = ang * Math.PI + .5, moon = phase === 'night' || (phase === 'dawn' && t < .35) || (phase === 'sunset' && t > .97);
    const dir = U.uSunDir.value.set(-Math.cos(ang * Math.PI) * .9, Math.max(el * 1.05, .1) + .06, .42 + .1 * Math.sin(az)).normalize(); let si = lerp(A.si, B.si, k) * w.dim; if (phase === 'sunset') si *= 1 - smooth(.9, 1, t) * .9; if (phase === 'night') si *= smooth(0, .05, t) * (1 - smooth(.95, 1, t)); if (phase === 'dawn') si *= t < .35 ? .02 : smooth(.35, .6, t);
    const sc = m(A.sun, B.sun); U.uSunCol.value.fromArray(sc).multiplyScalar(si * 1.05); const am = lerp(A.am, B.am, k), dg = lerp(1, w.dim, .55), gr = (1 - w.dim) * .8; const grey = c => { const l = c[0] * .3 + c[1] * .5 + c[2] * .2; return c.map(x => lerp(x, l, gr) * am * dg); };
    U.uSky.value.fromArray(grey(m(A.sky, B.sky))); U.uHor.value.fromArray(grey(m(A.hor, B.hor))); U.uGnd.value.fromArray(m(A.gnd, B.gnd)).multiplyScalar(am * .55 * dg); U.uSunDisc.value.fromArray(sc).multiplyScalar(moon ? .06 : si * .22); U.uStars.value = night * clamp(1.4 - w.cloud); U.uMoonDir.value.copy(moon ? dir : new THREE.Vector3(0, -1, 0));
    if (this.blood > 0) { const q = this.blood; U.uSunCol.value.lerp(new THREE.Vector3(.62, .16, .2), q * .7 * night); U.uSky.value.lerp(new THREE.Vector3(.05, .012, .03), q * .6 * night); U.uHor.value.lerp(new THREE.Vector3(.16, .03, .05), q * .6 * night); }
    U.uCloud.value = w.cloud; U.uRain.value = smooth(.1, .6, w.rain); U.uWet.value = damp(U.uWet.value, w.rain > .15 ? 1 : 0, w.rain > .15 ? .12 : .035, dt); { const wa = .45 + Math.sin(U.uTime.value * .011) * .5 + Math.sin(U.uTime.value * .0037 + 2) * .6, W = U.uWind.value, D = U.uDrift.value, v = (2.2 + w.wind * 6.5) * dt; W.set(Math.cos(wa), Math.sin(wa), w.wind, 0); D.x += W.x * v; D.y += W.y * v; D.z += dt * (.6 + w.wind); D.w += dt * (2.1 + w.wind * 2.6); }
    if (this.weather === 'storm' && w.rain > .6 && R() < dt * .16) { this.flash = 1; this.onThunder?.(); } if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 2.6); U.uFlash.value = this.flash > .72 || (this.flash > .4 && this.flash < .55) ? 1 : this.flash * .35; } else U.uFlash.value = 0;
    const P = this.post; P.exposure = lerp(A.ex, B.ex, k) * lerp(1, 1.04, 1 - night) * lerp(1, 1.4, (1 - w.dim) * (1 - night)); P.fogCol.fromArray(grey(m(A.fog, B.fog))); if (this.blood > 0) P.fogCol.lerp(new THREE.Vector3(.12, .02, .035), this.blood * .6 * night); P.tint.fromArray(m(A.tint, B.tint)); P.lift.fromArray(m(A.lift, B.lift)); P.sat = lerp(A.sat, B.sat, k) * lerp(1, .88, gr);
    P.fogD = .0016 * w.fog + night * .0022; P.fogH = (.006 + night * .014) * w.fog + (phase === 'dawn' || (phase === 'day' && t < .12) ? .02 : 0); P.shaft = (.002 + .003 * (1 - clamp(dir.y))) * (1 - night * .3) * clamp(1.5 - w.cloud) + (night * .012); P.glowV = .02 - night * .002 + w.fog * .006; P.vig = .3 + night * .25; P.bloom = .22 + night * .22; P.contrast = 1.46 - night * .18;
  }
}
