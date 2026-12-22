// Merges into a single mesh all the fixed parts that share a material. A 100-storey tower
// goes from thousands of meshes (one per floor, window, moulding…) to a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// "equal" materials (same type, colour, glow, texture…) → just one, so that parts can be merged
// across different buildings that create their own material
const canon = new Map();
const hex = (c) => (c ? c.getHexString() : '-');
function matKey(m) {
  return [m.type, hex(m.color), hex(m.emissive), m.emissiveIntensity ?? '-', m.map?.uuid ?? '-', m.alphaMap?.uuid ?? '-',
    m.vertexColors ? 1 : 0, m.transparent ? 1 : 0, m.opacity, m.roughness ?? '-', m.metalness ?? '-', m.flatShading ? 1 : 0,
    m.side, m.toneMapped ? 1 : 0, m.depthWrite ? 1 : 0].join('|');
}
export function canonMat(m) {
  const k = matKey(m);
  if (!canon.has(k)) canon.set(k, m);
  return canon.get(k);
}

const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();

// root: Object3D. Merges the fixed meshes of its whole subtree (it leaves alone instanced ones, those with several
// materials and those with other things as children). Returns the new meshes.
export function mergeStatic(root, { canonical = false, castShadow = null, receiveShadow = true } = {}) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const groups = new Map();
  const victims = [];
  root.traverse((o) => {
    if (o === root || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.keep) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    const material = canonical ? canonMat(o.material) : o.material;
    const g = o.geometry;
    const names = ['position', 'normal'];
    if (g.attributes.uv && (material.map || material.alphaMap)) names.push('uv');
    if (g.attributes.color && material.vertexColors) names.push('color');
    if (!g.attributes.normal) return;
    const key = material.uuid + '|' + names.join(',');
    if (!groups.has(key)) groups.set(key, { material, names, list: [], shadow: false });
    const e = groups.get(key);
    e.list.push(o);
    e.shadow ||= o.castShadow;
    victims.push(o);
  });
  const out = [];
  for (const { material, names, list, shadow } of groups.values()) {
    const geos = list.map((o) => {
      const src = o.geometry;
      const gg = src.index ? src.toNonIndexed() : src.clone();
      for (const k of Object.keys(gg.attributes)) if (!names.includes(k)) gg.deleteAttribute(k);
      gg.morphAttributes = {};
      _m.multiplyMatrices(_inv, o.matrixWorld);
      gg.applyMatrix4(_m);
      return gg;
    });
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (geos.length > 1) geos.forEach((gg) => gg.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow ?? shadow;
    mesh.receiveShadow = receiveShadow;
    mesh.userData.merged = true;
    out.push(mesh);
  }
  for (const o of victims) o.parent?.remove(o);
  // groups left empty
  const empties = [];
  root.traverse((o) => { if (o !== root && !o.isMesh && o.type === 'Group' && !o.children.length) empties.push(o); });
  for (const o of empties) o.parent?.remove(o);
  for (const m of out) root.add(m);
  return out;
}

// Like mergeStatic, but for something that brings its own animations (fns: the functions (dt, t) it
// registered when created): it tries them a couple of times and leaves out what moves, hides or changes
// shape. The rest (almost everything) is merged.
export function mergeExceptAnimated(root, fns, opts) {
  if (fns.length) {
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const snap = (o) => ({ m: o.matrixWorld.clone(), v: visibleChain(o, root), ver: o.geometry.attributes.position?.version ?? 0 });
    const before = meshes.map(snap);
    for (const [dt, t] of [[0.37, 12.3], [0.21, 3.1]]) for (const fn of fns) { try { fn(dt, t); } catch { /* it must not break */ } }
    root.updateMatrixWorld(true);
    meshes.forEach((o, i) => {
      const a = before[i], b = snap(o);
      if (!a.m.equals(b.m) || a.v !== b.v || a.ver !== b.ver) o.userData.keep = true;
    });
  }
  return mergeStatic(root, opts);
}
function visibleChain(o, root) {
  for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false;
  return true;
}

// Second pass: the already merged meshes (userData.merged) of many different fixed groups
// (districts, streets, edge…) are merged again with each other by material. Only for things that never
// move or go away: the lots that change (parks, tower decoration) go afterwards.
export function consolidate(root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const groups = new Map();
  root.traverse((o) => {
    if (o === root || !o.isMesh || !o.userData.merged || o.userData.keep) return;
    const names = Object.keys(o.geometry.attributes).sort();
    const key = o.material.uuid + '|' + names.join(',') + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let before = 0, after = 0;
  for (const list of groups.values()) {
    before += list.length; after++;
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      const gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      _m.multiplyMatrices(_inv, o.matrixWorld);
      gg.applyMatrix4(_m);
      return gg;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) { after += list.length - 1; continue; }
    merged.computeBoundingSphere();
    const src = list[0];
    const mesh = new THREE.Mesh(merged, src.material);
    mesh.castShadow = src.castShadow;
    mesh.receiveShadow = src.receiveShadow;
    mesh.userData.merged = true;
    for (const o of list) { o.parent?.remove(o); o.geometry.dispose(); }
    root.add(mesh);
  }
  return { before, after };
}
