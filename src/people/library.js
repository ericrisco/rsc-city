// Biblioteca de personajes: carga una vez los modelos (GLB con esqueleto) y las animaciones de
// cada familia de families.js, mide cada modelo (alto, cadera, pecho, cabeza, color de la ropa)
// y los clona con su esqueleto para cada persona. Geometría y materiales compartidos.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAMILIES, MODELS, PROPS, ROLE_MODELS, POOLS, AGENT_POOLS } from './families.js';

export { MODELS, FAMILIES, ROLE_MODELS, POOLS, AGENT_POOLS };
export const MODEL_IDS = Object.keys(MODELS);

const lib = { ready: false, models: {}, props: {}, weapons: {}, mats: new Map() };
let loading = null;
export const peopleReady = () => lib.ready;

const clean = (n) => THREE.PropertyBinding.sanitizeNodeName(n || '');
// busca un hueso por nombre (con el saneado de three: «UpperLeg.L» → «UpperLegL»)
export function findBone(scene, name) {
  if (!name) return null;
  const n = clean(name);
  let hit = null;
  scene.traverse((o) => { if (!hit && o.isBone && o.name === n) hit = o; });
  if (!hit) { const l = n.toLowerCase(); scene.traverse((o) => { if (!hit && o.isBone && o.name.toLowerCase() === l) hit = o; }); }
  return hit;
}

function tuneMaterial(m) {
  m = m.clone();
  m.roughness = 0.82;
  m.metalness = 0;
  if (m.map) { m.map.colorSpace = THREE.SRGBColorSpace; m.map.magFilter = THREE.NearestFilter; m.map.minFilter = THREE.NearestFilter; m.map.generateMipmaps = false; }
  return m;
}

// ---- medidas de un modelo en reposo (unidades del archivo) ----
const _p = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
function paletteReader(map) {
  const img = map?.image;
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const at = (u, v) => {
    const x = Math.min(c.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * c.width)));
    const y = Math.min(c.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * c.height)));
    const i = (y * c.width + x) * 4;
    return (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
  };
  return { canvas: c, at };
}
function measure(id, scene, fam) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene, true);
  const h = box.max.y - box.min.y || 1;
  const pos = (name) => { const b = findBone(scene, name); return b ? b.getWorldPosition(new THREE.Vector3()) : null; };
  const hipP = pos(fam.bones.legL), chestP = pos(fam.bones.chest), headP = pos(fam.bones.head);
  // pecho (para el logo) y cara (gafas): vértices delante en una franja de altura
  const bodies = [], heads = [];
  scene.traverse((o) => { if (!o.isSkinnedMesh) return; const n = o.name + ' ' + (o.parent?.name || ''); if (/_Head\b/.test(n)) heads.push(o); else if (/_Body\b/.test(n)) bodies.push(o); });
  const front = (meshes, y0, y1, xMax) => {
    let zf = -Infinity, zb = Infinity, xr = 0, top = -Infinity;
    for (const m of meshes) {
      const a = m.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        m.getVertexPosition(i, _p).applyMatrix4(m.matrixWorld); // con piel: gltfpack mete la descuantización en el bind
        top = Math.max(top, _p.y);
        if (_p.y < y0 || _p.y > y1) continue;
        xr = Math.max(xr, Math.abs(_p.x));
        if (Math.abs(_p.x) > xMax) continue;
        zf = Math.max(zf, _p.z); zb = Math.min(zb, _p.z);
      }
    }
    return { zf, zb, xr, top };
  };
  const cy = chestP ? chestP.y + h * 0.05 : box.min.y + h * 0.7;
  const chest = front(bodies, cy - h * 0.015, cy + h * 0.015, h * 0.05);
  const hy0 = headP ? headP.y : box.min.y + h * 0.85;
  const headAll = front(heads, hy0, box.max.y, h);
  const eyeY = hy0 + 0.116; // los ojos, a altura fija sobre el hueso (los sombreros no cuentan)
  const face = front(heads, eyeY - h * 0.01, eyeY + h * 0.01, h * 0.03);

  // color de la ropa de arriba: el más repetido en el torso que no sea la piel (la piel = manos)
  let shirt = MODELS[id].shirt ?? null;
  let palette = null;
  for (const m of bodies) {
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    palette ||= paletteReader(mat.map);
  }
  if (shirt == null && palette) {
    const skin = new Map(), torso = new Map();
    for (const m of bodies) {
      const geo = m.geometry, uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      if (!uv || !si) continue;
      const names = m.skeleton.bones.map((b) => b.name);
      for (let i = 0; i < uv.count; i++) {
        let best = 0;
        for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, best)) best = j;
        const bn = names[si.getComponent(i, best)] || '';
        const col = palette.at(uv.getX(i), uv.getY(i));
        if (/Wrist|Index|Middle|Ring|Pinky|Thumb/.test(bn)) skin.set(col, (skin.get(col) || 0) + 1);
        else if (/Chest|Torso|Abdomen/.test(bn)) torso.set(col, (torso.get(col) || 0) + 1);
      }
    }
    const skinC = [...skin].sort((a, b) => b[1] - a[1])[0]?.[0];
    const top = [...torso].filter(([c]) => c !== skinC).sort((a, b) => b[1] - a[1])[0];
    shirt = top ? top[0] : null;
  }
  return {
    height: h, floor: box.min.y, hip: hipP ? hipP.y - box.min.y : h * 0.5,
    chest: { y: cy - box.min.y, z: chest.zf, back: chest.zb, x: chest.xr },
    face: { y: eyeY - box.min.y, z: face.zf, w: Math.min(face.xr * 2, 0.24) },
    shirt, palette,
  };
}

// carga todo una vez (idempotente). Resuelve cuando ya se pueden crear personas.
export function loadPeople() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loading = (async () => {
    const famClips = {};
    await Promise.all(Object.values(FAMILIES).map(async (fam) => {
      if (!fam.animFile) return;
      const g = await loader.loadAsync(fam.base + fam.animFile);
      famClips[fam.id] = g.animations;
      // tramos en bucle sacados de un clip (p. ej. el saludo solo con la mano arriba)
      for (const [name, [src, t0, t1]] of Object.entries(fam.subclips || {})) {
        const c = g.animations.find((a) => a.name === src);
        if (c) famClips[fam.id].push(THREE.AnimationUtils.subclip(c, name, Math.round(t0 * 30), Math.round(t1 * 30), 30));
      }
    }));
    const ids = Object.keys(MODELS);
    const gltfs = await Promise.all(ids.map((id) => {
      const fam = FAMILIES[MODELS[id].family];
      return loader.loadAsync(fam.base + fam.file(id));
    }));
    ids.forEach((id, i) => {
      const fam = FAMILIES[MODELS[id].family];
      const scene = gltfs[i].scene;
      // armas del paquete: guardadas como objeto (con su agarre en la mano) y fuera del personaje
      scene.traverse((o) => {
        if (fam.hideNodes && fam.hideNodes.test(o.name)) o.visible = false;
      });
      const matMap = new Map();
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const one = (m) => { if (!matMap.has(m)) matMap.set(m, tuneMaterial(m)); return matMap.get(m); };
        o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
        o.castShadow = true;
        o.receiveShadow = false;
      });
      const meta = measure(id, scene, fam);
      // esfera de recorte holgada: cubre cualquier postura (sentado, tumbado, brazos arriba)
      const sphere = new THREE.Sphere(new THREE.Vector3(0, meta.floor + meta.height * 0.5, 0), meta.height * 0.9);
      scene.traverse((o) => { if (o.isSkinnedMesh) { o.boundingSphere = sphere; o.frustumCulled = true; } });
      const clips = {};
      for (const c of famClips[fam.id] || gltfs[i].animations) clips[c.name] = c;
      lib.models[id] = { scene, clips, fam, sphere, ...meta };
    });
    // armas del paquete (espada y pistola), con la posición en la mano que traen sus archivos
    for (const fam of Object.values(FAMILIES)) {
      for (const [kind, w] of Object.entries(fam.weapons || {})) {
        if (lib.weapons[kind]) continue;
        const srcId = w.file.replace('.glb', '');
        const src = lib.models[srcId]?.scene;
        const node = src?.getObjectByName(w.node);
        if (!node) continue;
        const proto = node.clone(true);
        proto.visible = true;
        proto.traverse((o) => { o.visible = true; if (o.isMesh) o.castShadow = true; });
        lib.weapons[kind] = { proto, parent: node.parent?.name };
      }
    }
    // menos piezas por persona: fuera las armas escondidas y una sola malla por material
    for (const id of ids) {
      const m = lib.models[id];
      const hidden = [];
      m.scene.traverse((o) => { if (o !== m.scene && !o.visible) hidden.push(o); });
      for (const o of hidden) o.parent?.remove(o);
      mergeSkinned(m.scene, m.sphere);
    }
    await Promise.all(Object.entries(PROPS).map(async ([k, p]) => {
      try {
        const g = await loader.loadAsync(p.file);
        g.scene.traverse((o) => { if (o.isMesh) { o.material = tuneMaterial(o.material); o.castShadow = true; } });
        lib.props[k] = g.scene;
      } catch (e) { console.warn('Objeto no cargado:', k, e); }
    }));
    lib.ready = true;
  })();
  return loading;
}

// copia sin cuantizar (cada pieza del paquete viene cuantizada a su manera y así no se pueden juntar)
function plainGeometry(g, mat) {
  const out = new THREE.BufferGeometry();
  out.setIndex(Array.from(g.index.array));
  for (const [k, a] of Object.entries(g.attributes)) {
    if (k === 'color' && !mat.vertexColors) continue;
    const n = a.count * a.itemSize;
    const arr = k === 'skinIndex' ? new Uint16Array(n) : new Float32Array(n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return out;
}

// junta las mallas con piel que comparten material y esqueleto (el paquete trae ~11 por personaje):
// de ~16 llamadas de dibujo por persona a 1-2, y un solo esqueleto que actualizar
function mergeSkinned(scene, sphere) {
  const groups = new Map();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh || Array.isArray(o.material) || !o.geometry.index) return;
    const g = o.geometry = plainGeometry(o.geometry, o.material);
    const sig = Object.keys(g.attributes).sort().join('|');
    const key = `${o.material.uuid}|${o.skeleton.bones[0]?.uuid}:${o.skeleton.bones.length}|${sig}|${Object.keys(g.morphAttributes).length}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let n = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const first = list[0];
    if (list.some((o) => !o.bindMatrix.equals(first.bindMatrix) || o.skeleton.bones.some((b, i) => b !== first.skeleton.bones[i]))) continue;
    // gltfpack mete la descuantización de cada pieza en sus matrices inversas: inv(ref)·propia = D, igual
    // para todos los huesos. Con los vértices pasados por D, todas las piezas usan el esqueleto de la primera
    const refInv = first.skeleton.boneInverses;
    const toRef = (o) => {
      const inv = o.skeleton.boneInverses;
      if (inv === refInv) return null;
      const D = new THREE.Matrix4().copy(refInv[0]).invert().multiply(inv[0]);
      for (let i = 0; i < inv.length; i++) {
        _m4.multiplyMatrices(refInv[i], D);
        for (let k = 0; k < 16; k++) if (Math.abs(_m4.elements[k] - inv[i].elements[k]) > 1e-4 * (1 + Math.abs(inv[i].elements[k]))) return false;
      }
      return D;
    };
    const Ds = list.map(toRef);
    if (Ds.includes(false)) continue;
    list.forEach((o, i) => { if (Ds[i]) o.geometry.attributes.position.applyMatrix4(Ds[i]); });
    first.updateWorldMatrix(true, false);
    if (list.some((o) => { o.updateWorldMatrix(true, false); return !o.matrixWorld.equals(first.matrixWorld); })) continue;
    const geo = mergeGeometries(list.map((o) => o.geometry), false);
    if (!geo) continue;
    const mesh = new THREE.SkinnedMesh(geo, first.material);
    mesh.name = `merged_${n++}`;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.boundingSphere = sphere;
    mesh.frustumCulled = true;
    first.parent.add(mesh);
    mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale);
    mesh.bind(first.skeleton, first.bindMatrix);
    for (const o of list) o.parent.remove(o);
  }
}

export function assertReady() {
  if (!lib.ready) throw new Error('createPerson: llama antes a await loadPeople()');
}

// copia de un personaje con su propio esqueleto (geometría y materiales compartidos)
export function cloneModel(id) {
  const m = lib.models[id] || lib.models[ROLE_MODELS.fallback] || Object.values(lib.models)[0];
  const scene = SkeletonUtils.clone(m.scene);
  const meshes = [], allBones = [];
  scene.traverse((o) => {
    if (o.isBone) allBones.push(o);
    if (o.isSkinnedMesh) { meshes.push(o); o.boundingSphere = m.sphere || o.boundingSphere; }
  });
  // las mallas del mismo personaje comparten huesos: un esqueleto para todas (se calcula una vez por fotograma)
  const sk = meshes[0]?.skeleton;
  for (const o of meshes) if (o.skeleton !== sk && o.skeleton.bones.length === sk.bones.length && o.skeleton.bones.every((b, i) => b === sk.bones[i]) && o.skeleton.boneInverses.every((m, i) => m.equals(sk.boneInverses[i]))) o.skeleton = sk;
  const bones = {};
  for (const [k, name] of Object.entries(m.fam.bones)) bones[k] = findBone(scene, name);
  const chains = {};
  for (const [k, [a, b]] of Object.entries(m.fam.chains || {})) {
    const A = findBone(scene, a), Bc = b ? findBone(scene, b) : null;
    if (A) chains[k] = [A, Bc && Bc.parent === A ? Bc : null];
  }
  // pies con IK: [espinilla, pie, largo de la espinilla en el mundo del archivo]
  const feet = [];
  scene.updateMatrixWorld(true);
  for (const [a, b] of m.fam.ikFeet || []) {
    const A = findBone(scene, a), F = findBone(scene, b);
    if (A && F) feet.push([A, F, A.getWorldPosition(new THREE.Vector3()).distanceTo(F.getWorldPosition(new THREE.Vector3()))]);
  }
  return { scene, bones, chains, feet, allBones, meshes, clips: m.clips, fam: m.fam, meta: m };
}

export function cloneProp(kind) {
  const p = lib.props[kind];
  return p ? p.clone() : null;
}
export const propInfo = (kind) => PROPS[kind];
// arma del paquete: un clon y el nombre del hueso del que cuelga
export function cloneWeapon(kind) {
  const w = lib.weapons[kind];
  return w ? { obj: w.proto.clone(true), parent: w.parent } : null;
}

// material con la ropa de arriba teñida: copia la paleta del modelo y repinta ese color
export function tintedMaterial(modelId, base, color) {
  const m = lib.models[modelId];
  if (color == null || !m || m.shirt == null || !m.palette || !base.map) return base;
  const hex = typeof color === 'number' ? color : parseInt(String(color).replace('#', ''), 16);
  const key = `${modelId}:${base.uuid}:${hex}`;
  if (lib.mats.has(key)) return lib.mats.get(key);
  let tex = lib.mats.get(`${modelId}:tex:${hex}`);
  if (!tex) {
    const src = m.palette.canvas;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    const sr = (m.shirt >> 16) & 255, sg = (m.shirt >> 8) & 255, sb = m.shirt & 255;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === sr && d[i + 1] === sg && d[i + 2] === sb) { d[i] = (hex >> 16) & 255; d[i + 1] = (hex >> 8) & 255; d[i + 2] = hex & 255; }
    }
    g.putImageData(im, 0, 0);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = base.map.flipY;
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    lib.mats.set(`${modelId}:tex:${hex}`, tex);
  }
  const out = base.clone();
  out.map = tex;
  lib.mats.set(key, out);
  return out;
}
