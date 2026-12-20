// Junta muchas piezas pequeñas en una malla por material (menos llamadas de dibujo).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Batch {
  constructor() { this.parts = new Map(); }
  // geo se clona; rot = [rx, ry, rz], scale = número o [sx, sy, sz]
  add(geo, material, x = 0, y = 0, z = 0, rot = null, scale = null) {
    const g = (geo.index ? geo : geo).clone();
    _p.set(x, y, z);
    _q.setFromEuler(rot ? _e.set(rot[0] || 0, rot[1] || 0, rot[2] || 0) : _e.set(0, 0, 0));
    if (scale == null) _s.set(1, 1, 1); else if (typeof scale === 'number') _s.setScalar(scale); else _s.set(...scale);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
    return this;
  }
  // geometría ya transformada a mano
  addRaw(g, material) {
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
  }
  build(parent, { cast = true, receive = true, noShadow = [] } = {}) {
    const out = [];
    for (const [material, list] of this.parts) {
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, material);
      const glows = material.isMeshBasicMaterial || material.transparent || noShadow.includes(material);
      mesh.castShadow = cast && !glows;
      mesh.receiveShadow = receive && !material.isMeshBasicMaterial;
      parent.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

// geometrías compartidas (se clonan al añadirlas al lote)
const geoCache = new Map();
export function G(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
export const BOX = () => G('box', () => new THREE.BoxGeometry(1, 1, 1));
