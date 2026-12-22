// Memory: which geometries, materials and textures a piece of the scene uses, how to release them from
// the graphics card and how to drop from RAM the copy of fixed parts that are already uploaded.
import * as THREE from 'three';

const mats = (m) => (Array.isArray(m) ? m : m ? [m] : []);

// everything hanging from root: geometries, materials and their textures
export function gatherResources(root, set = new Set()) {
  root.traverse((o) => {
    if (o.geometry) set.add(o.geometry);
    for (const m of mats(o.material)) {
      set.add(m);
      for (const k in m) { const v = m[k]; if (v && v.isTexture) set.add(v); }
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v && v.isTexture) set.add(v); }
    }
  });
  return set;
}

// releases from the graphics card what is in `gone` and not in `keep`
export function disposeResources(gone, keep = new Set()) {
  let n = 0;
  for (const r of gone) if (!keep.has(r) && r.dispose) { r.dispose(); n++; }
  return n;
}

// releases everything in a tree that will not be used again (and is not shared with what stays in `scene`)
export function disposeTree(root, scene) {
  const gone = gatherResources(root);
  const keep = scene ? gatherResources(scene) : new Set();
  return disposeResources(gone, keep);
}

// Merged parts (userData.merged) never change: once they are on the graphics card,
// the copy of their vertices in RAM is not needed. Their box is kept for clicks and camera culling.
const _box = new THREE.Box3(), _hit = new THREE.Vector3();
function boxRaycast(raycaster, out) {
  _box.copy(this.geometry.boundingBox).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectBox(_box, _hit)) return;
  const distance = raycaster.ray.origin.distanceTo(_hit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  out.push({ distance, point: _hit.clone(), object: this });
}
function drop() { this.bytes = this.array.byteLength; this.array = null; }
export let freedBytes = 0;
export function freeCpu(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.userData.merged || o.userData.cpuFreed) return;
    // wireframe ones: three.js rebuilds their edges from the vertices, they need the copy
    if (mats(o.material).some((m) => m.wireframe)) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    for (const a of [...Object.values(g.attributes), g.index].filter(Boolean)) {
      if (a.isInterleavedBufferAttribute || !a.array) continue;
      freedBytes += a.array.byteLength;
      a.onUpload(drop);
    }
    o.raycast = boxRaycast;
    o.userData.cpuFreed = true;
  });
}

// how much (approx.) what hangs from root takes on the graphics card: vertices + textures
export function gpuBytes(root) {
  const seen = new Set(); let geo = 0, tex = 0;
  root.traverse((o) => {
    const g = o.geometry;
    if (g && !seen.has(g)) {
      seen.add(g);
      for (const a of [...Object.values(g.attributes), g.index].filter(Boolean)) geo += a.array ? a.array.byteLength : a.bytes || (a.data?.array?.byteLength ?? 0);
    }
    if (o.isInstancedMesh && !seen.has(o.instanceMatrix)) { seen.add(o.instanceMatrix); geo += o.instanceMatrix.array.byteLength; }
    for (const m of mats(o.material)) for (const k in m) {
      const t = m[k];
      if (!t || !t.isTexture || seen.has(t)) continue;
      seen.add(t);
      const im = t.image; const w = im?.width || 0, h = im?.height || 0;
      tex += w * h * 4 * (t.generateMipmaps ? 1.33 : 1);
    }
  });
  return { geo, tex };
}
