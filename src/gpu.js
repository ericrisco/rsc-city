// Memoria: qué geometrías, materiales y texturas usa un trozo de escena, cómo soltarlos de la
// tarjeta gráfica y cómo quitar de la RAM la copia de las piezas fijas que ya están subidas.
import * as THREE from 'three';

const mats = (m) => (Array.isArray(m) ? m : m ? [m] : []);

// todo lo que cuelga de root: geometrías, materiales y sus texturas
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

// suelta de la tarjeta gráfica lo que está en `gone` y no en `keep`
export function disposeResources(gone, keep = new Set()) {
  let n = 0;
  for (const r of gone) if (!keep.has(r) && r.dispose) { r.dispose(); n++; }
  return n;
}

// suelta todo lo de un árbol que ya no se va a usar más (y no comparte con lo que queda en `scene`)
export function disposeTree(root, scene) {
  const gone = gatherResources(root);
  const keep = scene ? gatherResources(scene) : new Set();
  return disposeResources(gone, keep);
}

// Las piezas fusionadas (userData.merged) no cambian nunca: cuando ya están en la tarjeta gráfica,
// la copia de sus vértices en la RAM sobra. Se guarda su caja para los clics y el recorte de cámara.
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
    // las de alambre: three.js rehace sus aristas desde los vértices, necesitan la copia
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

// cuánto ocupa (aprox.) en la tarjeta gráfica lo que cuelga de root: vértices + texturas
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
