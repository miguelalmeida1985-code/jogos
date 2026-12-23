// Everything carried in the hands: one glTF with a named mesh per weapon, all sharing one baked material.
import * as THREE from 'three';
import { M } from './rigs.js';
import { skinMat } from './skin.js';

const none = new THREE.BufferGeometry(); none.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); none.computeBoundingBox();
/** geometry of a weapon: grip at the origin, barrel or blade along +z, cutting edge up */
export const wgeo = k => M.weapons?.geo[k] || none;
const mats = {};
export function armsMat(studio) { const s = Object.values(M.weapons.mats)[0]; return mats[studio ? 1 : 0] ||= skinMat({ base: s.map, normal: s.normalMap, orm: s.roughnessMap, emit: s.emissiveMap, rigid: 1, studio, emitK: 5 }); }
