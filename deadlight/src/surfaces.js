// Photographed surfaces shared by the whole island: two texture arrays (ground and
// everything standing on it), each with colour + height and a tangent normal.
// Flat average colours stand in until the pictures arrive.
import * as THREE from 'three';
import { U } from './shaders.js';

const DIR = 'assets/world/textures/';
// name: mean linear colour, which the shaders divide out when a surface is tinted
export const GROUND = { turf: [.3216, .3366, .0983], earth: [.2014, .1705, .1557], stony: [.1428, .1177, .0915], sand: [.3314, .2583, .1568], rock: [.1854, .1821, .1609], cobble: [.2487, .2662, .2455], gravel: [.1793, .1798, .1715], litter: [.156, .0953, .0498], autumn: [.3103, .1545, .0503], moss: [.2334, .213, .0762] };
export const PROPTEX = { plain: [.5, .5, .5], wood: [.3589, .1656, .0781], bark: [.1547, .1069, .0786], barkpine: [.171, .1375, .113], barkmoss: [.252, .2174, .1402], barkdead: [.1424, .1065, .0876], barkbirch: [.1778, .1513, .1256], stone: [.0896, .0913, .0908], rock: [.1846, .1813, .1601], rust: [.139, .1071, .0999], steel: [.4696, .4649, .4555], cloth: [.415, .415, .415], turf: [.3217, .3366, .0984] };
export const LEAF = { walnut: [.1382, .2002, .0617], autumn: [.4278, .242, .0909], pine: [.0233, .0603, .0219], fern: [.0465, .083, .0127] };
const enc = v => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));

function arrays(names, n, col, nrm, aniso) {
  const mk = (a, f) => { const t = new THREE.DataArrayTexture(a, n, n, names.length); t.format = f; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = n > 8 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = n > 8; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const c = mk(col, THREE.RGBAFormat); c.colorSpace = THREE.SRGBColorSpace; return [c, mk(nrm, THREE.RGFormat)];
}
function flat(set) {
  const k = Object.keys(set), n = 4, a = new Uint8Array(n * n * 4 * k.length), b = new Uint8Array(n * n * 2 * k.length).fill(128);
  k.forEach((q, l) => { for (let i = 0; i < n * n; i++) { const o = (l * n * n + i) * 4; for (let e = 0; e < 3; e++) a[o + e] = enc(set[q][e]); a[o + 3] = 128; } }); return arrays(k, n, a, b, 1);
}
async function picture(url, n) {
  const r = await fetch(DIR + url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
  const c = new OffscreenCanvas(n, n), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); im.close?.(); return x.getImageData(0, 0, n, n).data;
}
async function load(pre, set, n, aniso, done) {
  const k = Object.keys(set), a = new Uint8Array(n * n * 4 * k.length), b = new Uint8Array(n * n * 2 * k.length);
  for (let l = 0; l < k.length; l += 2) await Promise.all([l, l + 1].filter(i => i < k.length).map(async l => { // two at a time keeps the menu smooth
    const [c, m] = await Promise.all([picture(`${pre}_${k[l]}.webp`, n), picture(`${pre}_${k[l]}_n.jpg`, n)]); let o = l * n * n * 4, q = l * n * n * 2;
    for (let i = 0; i < c.length; i += 4) { a[o++] = c[i]; a[o++] = c[i + 1]; a[o++] = c[i + 2]; a[o++] = m[i + 2]; b[q++] = m[i]; b[q++] = m[i + 1]; }
  }));
  done(arrays(k, n, a, b, aniso));
}
const put = (c, n) => t => { U[c].value?.dispose(); U[n].value?.dispose(); [U[c].value, U[n].value] = t; };
export const ready = {}; // resolves when the pictures are in
export function surfaces(quality, gl) {
  put('uGC', 'uGN')(flat(GROUND)); put('uPC', 'uPN')(flat(PROPTEX)); put('uFC', 'uFN')(flat(LEAF)); const an = Math.min(quality === 'low' ? 2 : 8, gl.capabilities.getMaxAnisotropy()), n = quality === 'low' ? 512 : 1024;
  ready.p = Promise.all([load('g', GROUND, n, an, put('uGC', 'uGN')), load('p', PROPTEX, 512, an, put('uPC', 'uPN')), load('f', LEAF, 512, an, put('uFC', 'uFN'))]).catch(e => console.error(e)); return ready.p;
}
// GLSL constants, so that shader and table can never disagree
const f = v => v.toFixed(4), list = s => Object.values(s).map(c => `vec3(${c.map(f)})`).join(',');
export const layerGLSL = (name, set) => `const vec3 ${name}[${Object.keys(set).length}]=vec3[](${list(set)});`;
export const layer = Object.fromEntries([...Object.keys(PROPTEX).map((k, i) => [k, i]), ...Object.keys(LEAF).map((k, i) => ['leaf_' + k, 100 + i])]); // which picture a mesh part wears; 100 and up are leaf cards
