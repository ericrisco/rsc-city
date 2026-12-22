// Estilo «Puerto espacial»: plataforma flotante, carriles de luz, lanzaderas,
// cápsulas habitacionales, cúpulas, plataformas de aterrizaje y anillo orbital.
// Es el estilo de referencia: los demás implementan las mismas funciones (ver themes/README.md).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, SPACE, mat, box, cyl, at, pick, neon, neonBox, neonFrame, deckMat } from '../kit.js';
import { createBackdrop } from '../space.js';
import { inst } from './urban/parts.js';

const LOT = 22, ROAD = 6;

export default {
  id: 'space',
  name: 'Puerto espacial',
  icon: 'orbit',
  // --- escena ---
  css: 'radial-gradient(120% 90% at 60% 30%, #141a3a, #03040b)',
  lights: { hemi: [0xb8c8ff, 0x2a1d4a, 1.1], rim: [0x5ad1ff, 0.9], sun: [0xfff0dc, 2.6], exposure: 1.0 },
  bloom: [0.6, 0.5, 0.95], // neón vivo sin quemar los faros ni el suelo
  fog: null,
  backdrop: createBackdrop,
  // vehículos: altura sobre el suelo y si flotan (se mecen y se inclinan en las curvas)
  vehicleY: 1.9,
  hover: true,
  accents: SPACE.accents,

  ground(ctx) {
    const { group, W, D, r, animated } = ctx;
    // --- plataforma ---
    const margin = 7;
    const sw = W + margin * 2, sd = D + margin * 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.2, sd), [
      mat(SPACE.deckEdge), mat(SPACE.deckEdge), deckMat(SPACE.deck, sw / 7), mat(SPACE.hullDeep), mat(SPACE.deckEdge), mat(SPACE.deckEdge),
    ]);
    top.position.y = -0.6;
    top.receiveShadow = true;
    group.add(top);
    // bordes de luz alrededor de la cubierta
    const edge = (len, x, z, ry, y, col, k) => { const e = neonBox(len, 0.12, 0.12, col, k); e.position.set(x, y, z); e.rotation.y = ry; group.add(e); };
    for (const [y, col, k] of [[0.02, SPACE.cyan, 2.2], [-1.05, SPACE.orange, 1.6]]) {
      edge(sw, 0, sd / 2 + 0.02, 0, y, col, k); edge(sw, 0, -sd / 2 - 0.02, 0, y, col, k);
      edge(sd, sw / 2 + 0.02, 0, Math.PI / 2, y, col, k); edge(sd, -sw / 2 - 0.02, 0, Math.PI / 2, y, col, k);
    }

    // casco inferior escalonado con detalles
    const layers = [[sw - 1.5, 2.6, sd - 1.5, -2.5, 0x232935], [sw - 9, 3.2, sd - 9, -5.4, 0x1c212b], [sw * 0.45, 4.5, sd * 0.45, -9.2, 0x161a22]];
    for (const [w, h, d, y, c] of layers) {
      const l = box(w, h, d, c, { metalness: 0.5, roughness: 0.5 });
      l.position.y = y;
      group.add(l);
    }
    // rejillas de luz y tuberías en los costados del casco
    const l1w = sw - 1.5, l1d = sd - 1.5;
    for (let i = 0; i < 44; i++) {
      const side = i % 4;
      const t = (r() - 0.5) * 0.9;
      const along = side < 2 ? t * l1w : t * l1d;
      const x = side < 2 ? along : (side === 2 ? -1 : 1) * (l1w / 2 + 0.05);
      const z = side >= 2 ? along : (side === 0 ? -1 : 1) * (l1d / 2 + 0.05);
      const kind = r();
      let g;
      if (kind < 0.45) g = neonBox(side < 2 ? 1.6 : 0.1, 0.18, side < 2 ? 0.1 : 1.6, r() < 0.7 ? SPACE.cyan : SPACE.orange, 1.8);
      else if (kind < 0.75) g = box(side < 2 ? 2.4 : 0.6, 0.9, side < 2 ? 0.6 : 2.4, 0x3a4252, { metalness: 0.6 });
      else { g = cyl(0.22, 0.22, 3 + r() * 4, 8, 0x4b5565, { metalness: 0.7 }); g.rotation.z = side < 2 ? Math.PI / 2 : 0; g.rotation.x = side < 2 ? 0 : Math.PI / 2; }
      g.position.set(x, -2.2 - r() * 1.4, z);
      group.add(g);
    }
    // motores bajo la plataforma
    const engineGlow = [];
    for (const [ex, ez] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      const e = cyl(2.2, 1.6, 2.2, 16, 0x2a303c, { metalness: 0.7 });
      e.position.set(ex * sw, -12.4, ez * sd);
      group.add(e);
      const g = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), neon(SPACE.cyan, 3));
      g.rotation.x = Math.PI / 2;
      g.position.set(ex * sw, -13.55, ez * sd);
      group.add(g);
      engineGlow.push(g);
    }
    animated.push((dt, t) => { const k = 2.6 + Math.sin(t * 7) * 0.4; for (const g of engineGlow) g.material.color.setRGB(0.22 * k, 0.88 * k, 1 * k); });

    // anillo orbital alrededor del puerto (gira despacio)
    const ringR = Math.max(sw, sd) * 0.8;
    const ring = new THREE.Group();
    ring.position.y = -3.5;
    ring.rotation.x = 0.08;
    const torus = new THREE.Mesh(new THREE.TorusGeometry(ringR, 1.1, 10, 160), mat(SPACE.hull, { metalness: 0.4, roughness: 0.4 }));
    torus.rotation.x = Math.PI / 2;
    torus.castShadow = true;
    ring.add(torus);
    const ringLight = new THREE.Mesh(new THREE.TorusGeometry(ringR - 1.15, 0.12, 6, 160), neon(SPACE.cyan, 2.4));
    ringLight.rotation.x = Math.PI / 2;
    ring.add(ringLight);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const pod = box(3.2, 1.6, 2.2, i % 4 === 0 ? SPACE.hullDark : SPACE.hull, { metalness: 0.4 });
      pod.position.set(Math.cos(a) * ringR, 0, Math.sin(a) * ringR);
      pod.rotation.y = -a;
      ring.add(pod);
      const lt = neonBox(0.12, 0.3, 1.6, i % 4 === 0 ? SPACE.orange : SPACE.cyan, 2.5);
      lt.position.set(Math.cos(a) * (ringR + 1.65), 0, Math.sin(a) * (ringR + 1.65));
      lt.rotation.y = -a;
      ring.add(lt);
    }
    group.add(ring);
    animated.push((dt) => { ring.rotation.y += dt * 0.03; });
    // naves grandes que cruzan el cielo
    const flyers = [];
    for (let i = 0; i < 2; i++) {
      const ship = createFreighter(i);
      group.add(ship);
      flyers.push({ mesh: ship, t: i * 0.5, speed: 0.025 + i * 0.01, axis: i, alt: 34 + i * 12 });
    }
    const span = Math.max(sw, sd) * 1.6;
    animated.push((dt) => {
      for (const f of flyers) {
        f.t = (f.t + dt * f.speed) % 1;
        const s = (f.t - 0.5) * span;
        if (f.axis === 0) { f.mesh.position.set(s, f.alt, -sd * 0.15); f.mesh.rotation.y = Math.PI / 2; }
        else { f.mesh.position.set(sw * 0.2, f.alt, -s); f.mesh.rotation.y = Math.PI; }
      }
    });
  },

  // borde: campo de fuerza alrededor de la plataforma (emisores en las esquinas y cada pocos
  // metros, cortina de luz que ondula) y naves que atracan en los muelles del borde. No se sale.
  boundary(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    const H = 6;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, 'rgba(56,225,255,0)'); grd.addColorStop(0.75, 'rgba(56,225,255,0.35)'); grd.addColorStop(1, 'rgba(120,240,255,0.9)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 128);
    g.fillStyle = 'rgba(180,250,255,0.55)';
    for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 64, 1);
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 1, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const fieldMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
    const mats = [];
    for (const [len, x, z, ry] of [[sw, 0, sd / 2 - 0.4, 0], [sw, 0, -sd / 2 + 0.4, 0], [sd, sw / 2 - 0.4, 0, Math.PI / 2], [sd, -sw / 2 + 0.4, 0, Math.PI / 2]]) {
      const m2 = fieldMat.clone();
      m2.map = tex.clone(); m2.map.needsUpdate = true; m2.map.repeat.set(len / 6, 1);
      mats.push(m2);
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(len, H), m2);
      wall.position.set(x, 0.2 + H / 2, z);
      wall.rotation.y = ry;
      wall.renderOrder = 2;
      group.add(wall);
    }
    // emisores
    const posts = [];
    for (let x = -sw / 2 + 0.4; x <= sw / 2 - 0.4 + 0.01; x += 14) posts.push([x, sd / 2 - 0.4], [x, -sd / 2 + 0.4]);
    for (let z = -sd / 2 + 14.4; z < sd / 2 - 7; z += 14) posts.push([sw / 2 - 0.4, z], [-sw / 2 + 0.4, z]);
    group.add(inst(new THREE.CylinderGeometry(0.22, 0.32, 1.6, 8), mat(0x3a4252, { metalness: 0.6, roughness: 0.35 }), posts.map(([x, z]) => [x, 0.8, z])));
    const tipIm = inst(new THREE.OctahedronGeometry(0.28, 0), neon(SPACE.cyan, 3), posts.map(([x, z]) => [x, 1.85, z]));
    group.add(tipIm);
    group.add(inst(new THREE.BoxGeometry(0.12, 0.12, 1), neon(SPACE.cyan, 2.6), [[0, H + 0.2, sd / 2 - 0.4, 0, 1, 1, sw], [0, H + 0.2, -sd / 2 + 0.4, 0, 1, 1, sw], [sw / 2 - 0.4, H + 0.2, 0, Math.PI / 2, 1, 1, sd], [-sw / 2 + 0.4, H + 0.2, 0, Math.PI / 2, 1, 1, sd]]));
    // muelles en el borde con lanzaderas que llegan, se posan y se van
    const docks = [];
    const nD = Math.max(3, Math.round(sw / 60));
    for (let k = 0; k < nD; k++) {
      const x = (k - (nD - 1) / 2) * (sw / nD);
      const pad = box(9, 0.5, 9, 0x2b313d, { metalness: 0.5, roughness: 0.45 });
      pad.position.set(x, -0.3, sd / 2 + 6.5);
      group.add(pad);
      group.add(at(neonFrame(8.6, 8.6, SPACE.orange, 2), x, -0.03, sd / 2 + 6.5));
      group.add(at(box(1.6, 0.4, 3, 0x3a4252, { metalness: 0.5 }), x, -0.35, sd / 2 + 1.6));
      const ship = createShuttle(pick(SPACE.accents, r), r);
      ship.scale.setScalar(1.3);
      group.add(ship);
      docks.push({ ship, x, z: sd / 2 + 6.5, ph: r() * 40 });
    }
    animated.push((dt, t) => {
      for (const m2 of mats) m2.map.offset.x = (m2.map.offset.x + dt * 0.02) % 1;
      fieldMat.opacity = 0.5 + Math.sin(t * 2) * 0.08;
      for (const m2 of mats) m2.opacity = 0.42 + Math.sin(t * 1.7) * 0.1;
      for (const d of docks) {
        // ciclo de 40 s: posada, despega, se aleja, vuelve y se posa
        const k = ((t + d.ph) % 40) / 40;
        const up = k < 0.45 ? 0 : k < 0.55 ? (k - 0.45) / 0.1 : k < 0.85 ? 1 : 1 - (k - 0.85) / 0.15;
        const away = k < 0.55 ? 0 : k < 0.7 ? (k - 0.55) / 0.15 : k < 0.8 ? 1 : k < 0.85 ? 1 - (k - 0.8) / 0.05 : 0;
        d.ship.position.set(d.x, 0.3 + up * 14 + Math.sin(t * 2 + d.ph) * 0.08, d.z + away * 60);
        d.ship.rotation.y = Math.PI;
      }
    });
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ, lotX, lotZ } = ctx;
    // --- carriles de luz ---
    const laneMat = mat(SPACE.lane, { roughness: 0.35, metalness: 0.5 });
    const laneEdges = [];
    for (let k = 0; k <= n; k++) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.1, D + ROAD), laneMat);
      g.position.set(roadX(k), 0.05, 0);
      g.receiveShadow = true;
      group.add(g);
      for (const s of [-1, 1]) laneEdges.push([roadX(k) + s * (ROAD / 2 - 0.15), 0, D + ROAD, 0]);
    }
    for (let k = 0; k <= m; k++) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(W + ROAD, 0.1, ROAD), laneMat);
      g.position.set(0, 0.051, roadZ(k));
      g.receiveShadow = true;
      group.add(g);
      for (const s of [-1, 1]) laneEdges.push([0, roadZ(k) + s * (ROAD / 2 - 0.15), W + ROAD, Math.PI / 2]);
    }
    for (const [x, z, len, ry] of laneEdges) {
      const e = neonBox(0.08, 0.03, len, SPACE.cyan, 0.9);
      e.position.set(x, 0.115, z);
      e.rotation.y = ry;
      group.add(e);
    }
    const tmp = new THREE.Object3D();
    const instanced = (geo, material, items, y) => {
      const im = new THREE.InstancedMesh(geo, material, items.length);
      items.forEach(([x, z, ry], i) => { tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
      group.add(im);
      return im;
    };
    const dashes = [];
    for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([roadX(k), lotZ(j) + s, 0]);
    for (let k = 0; k <= m; k++) for (let i = 0; i < n; i++) for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([lotX(i) + s, roadZ(k), Math.PI / 2]);
    instanced(new THREE.BoxGeometry(0.16, 0.02, 1.2), neon(SPACE.cyan, 1.6), dashes, 0.12);
    // cruces: chevrons de luz
    const chev = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a), z = roadZ(b);
      for (const [dx, dz, ry] of [[0, -ROAD / 2 - 1.2, 0], [0, ROAD / 2 + 1.2, 0], [-ROAD / 2 - 1.2, 0, Math.PI / 2], [ROAD / 2 + 1.2, 0, Math.PI / 2]]) {
        if (Math.abs(x + dx) > W / 2 + ROAD / 2 || Math.abs(z + dz) > D / 2 + ROAD / 2) continue;
        for (let s = -2; s <= 2; s++) chev.push([x + dx + (ry ? 0 : s), z + dz + (ry ? s : 0), ry]);
      }
    }
    instanced(new THREE.BoxGeometry(0.35, 0.02, 1.6), mat(0x3b4556), chev, 0.11);
  },

  lot(ctx, x, z, residential) {
    ctx.group.add(at(box(LOT + 0.01, 0.22, LOT + 0.01, SPACE.deckEdge, { metalness: 0.5, roughness: 0.45 }), x, 0.11, z));
    const pad = new THREE.Mesh(new THREE.BoxGeometry(LOT - 1.6, 0.26, LOT - 1.6), deckMat(residential ? 0x323a48 : SPACE.deckLight, 3));
    pad.position.set(x, 0.13, z);
    pad.receiveShadow = true;
    ctx.group.add(pad);
  },

  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    const lamps = [];
    // balizas de luz en las esquinas
    const bulbMat = neon(SPACE.orange, 2.4);
    for (let a = 0; a <= n; a++) {
      for (let b = 0; b <= m; b++) {
        const x = roadX(a) + ROAD / 2 + 0.5, z = roadZ(b) + ROAD / 2 + 0.5;
        if (x > W / 2 || z > D / 2) continue;
        const lamp = new THREE.Group();
        lamp.add(at(cyl(0.1, 0.16, 2.6, 6, SPACE.metal, { metalness: 0.7 }), 0, 1.3, 0));
        const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), (a + b) % 2 ? bulbMat : neon(SPACE.cyan, 2.4));
        cap.position.y = 2.75;
        lamp.add(cap);
        lamp.position.set(x, 0.22, z);
        group.add(lamp);
        lamps.push(lamp);
      }
    }
    return lamps;
  },

  house: createPod,
  vehicle: (r) => createShuttle(pick(SPACE.accents, r), r),
  facility: createFacility,
  decorateLot,
  tree: createTree,

  // --- torre de un proyecto: plantas macizas (shell) ---
  tower({ shell, W, floors, accent, FLOOR_H }) {
    const facade = SPACE.hull;
    const metal = { metalness: 0.35, roughness: 0.42 };
    const winMat = new THREE.MeshStandardMaterial({ color: 0x0b1422, roughness: 0.15, metalness: 0.4, emissive: 0x7fdcff, emissiveIntensity: 0.55 });
    shell.add(at(box(W + 0.6, 0.3, W + 0.6, 0x2b313d, metal), 0, 0.15, 0));
    shell.add(at(neonFrame(W + 0.64, W + 0.64, accent, 1.8), 0, 0.3, 0));
    for (let f = 0; f < floors; f++) {
      const y0 = 0.3 + f * FLOOR_H;
      shell.add(at(box(W, FLOOR_H, W, facade, metal), 0, y0 + FLOOR_H / 2, 0));
      shell.add(at(box(W + 0.2, 0.16, W + 0.2, 0x2b313d, metal), 0, y0 + FLOOR_H, 0));
      if (f % 2 === 1 || f === floors - 1) shell.add(at(neonFrame(W + 0.24, W + 0.24, accent, 1.5, 0.05), 0, y0 + FLOOR_H + 0.1, 0));
      windowRing(shell, W, y0 + FLOOR_H * 0.55, FLOOR_H * 0.32, winMat, f === 0);
    }
    const shellH = floors * FLOOR_H;
    if (floors > 0) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) shell.add(at(box(0.7, shellH + 0.2, 0.7, 0x3a4252, metal), sx * (W / 2), 0.3 + shellH / 2, sz * (W / 2)));
      shell.add(at(box(2.0, 2.2, 0.14, 0x1a1f29, metal), 0, 0.3 + 1.1, W / 2 + 0.05));
      shell.add(at(neonBox(2.3, 0.08, 0.1, accent, 2.4), 0, 0.3 + 2.28, W / 2 + 0.1));
      shell.add(at(neonBox(0.08, 2.2, 0.1, accent, 2.4), -1.12, 0.3 + 1.1, W / 2 + 0.1));
      shell.add(at(neonBox(0.08, 2.2, 0.1, accent, 2.4), 1.12, 0.3 + 1.1, W / 2 + 0.1));
      shell.add(at(box(3.0, 0.14, 1.4, 0x2b313d, metal), 0, 0.3 + 2.5, W / 2 + 0.65));
    }
    // facade: color de las paredes de la oficina · lit: materiales que brillan
    return { facade, lit: [winMat] };
  },

  // pared de la oficina (se baja al abrir la tapa): zócalo, cristal y dintel
  glass: { color: 0x7fd8ff, opacity: 0.22, emissive: 0x1b6c8a },
  officeWall(len, { OFFICE_H, WALL_T, accent, facade, glassMat }) {
    const metal = { metalness: 0.35, roughness: 0.42 };
    const g = new THREE.Group();
    const low = 0.95, top = 0.45;
    g.add(at(box(len, low, WALL_T, facade, metal), 0, low / 2, 0));
    g.add(at(neonBox(len - 0.1, 0.05, WALL_T + 0.04, accent, 1.6), 0, low, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 2));
    for (let i = 1; i < nMul; i++) g.add(at(box(0.14, OFFICE_H - low - top, 0.18, 0x3a4252, metal), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(box(len, top, WALL_T, facade, metal), 0, OFFICE_H - top / 2, 0));
    return g;
  },

  // tapa: el tejado que se abre. Devuelve dónde va la baliza de estado (local a la tapa).
  roof(lid, { W, r, accent }) {
    const roofCol = 0x3a4252;
    const metal = { metalness: 0.35, roughness: 0.42 };
    lid.add(at(box(W + 0.3, 0.36, W + 0.3, roofCol), 0, 0.18, 0));
    const rim = 0.25;
    lid.add(at(box(W + 0.3, rim, 0.18, roofCol), 0, 0.36 + rim / 2, W / 2 + 0.06));
    lid.add(at(box(W + 0.3, rim, 0.18, roofCol), 0, 0.36 + rim / 2, -W / 2 - 0.06));
    lid.add(at(box(0.18, rim, W + 0.3, roofCol), W / 2 + 0.06, 0.36 + rim / 2, 0));
    lid.add(at(box(0.18, rim, W + 0.3, roofCol), -W / 2 - 0.06, 0.36 + rim / 2, 0));
    lid.add(at(box(W - 0.6, 0.05, W - 0.6, 0x2b313d, metal), 0, 0.385, 0));
    const padR = Math.min(W * 0.28, 3.4);
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(padR, 0.07, 4, 40), neon(accent, 2));
    padRing.rotation.x = Math.PI / 2;
    padRing.position.set(-W * 0.12, 0.43, -W * 0.12);
    lid.add(padRing);
    lid.add(at(box(0.4, 0.02, padR * 1.1, SPACE.warn), -W * 0.12 - padR * 0.3, 0.42, -W * 0.12),
      at(box(0.4, 0.02, padR * 1.1, SPACE.warn), -W * 0.12 + padR * 0.3, 0.42, -W * 0.12),
      at(box(padR * 0.6, 0.02, 0.4, SPACE.warn), -W * 0.12, 0.42, -W * 0.12));
    const nAC = 1 + Math.floor(r() * 3);
    for (let i = 0; i < nAC; i++) {
      const ac = at(box(1.2, 0.7, 1.0, SPACE.hull, metal), W / 2 - 1.5 - r() * 1.5, 0.75, -W / 2 + 1.5 + i * 1.6);
      lid.add(ac);
      lid.add(at(cyl(0.32, 0.32, 0.05, 10, 0x6b7280), ac.position.x, 1.12, ac.position.z));
    }
    if (r() < 0.6) {
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 6, 0, Math.PI * 2, 0, Math.PI / 3), mat(SPACE.hull, { side: THREE.DoubleSide, metalness: 0.3 }));
      bowl.rotation.x = Math.PI * 0.75;
      bowl.position.set(W / 4, 1.7, W / 4);
      lid.add(at(cyl(0.12, 0.2, 1.3, 6, 0x3a4252), W / 4, 1.0, W / 4), bowl);
    }
    lid.add(at(neonFrame(W + 0.34, W + 0.34, accent, 1.6, 0.05), 0, 0.02, 0));
    return new THREE.Vector3(-W / 2 + 0.9, 1.15, W / 2 - 0.9);
  },
};

// ventanas en las cuatro caras de una planta (deja el hueco de la puerta en la planta baja)
export function windowRing(shell, W, wy, wh, winMat, groundFloor) {
  const nWin = Math.max(2, Math.floor(W / 2.2));
  const step = W / nWin;
  for (let i = 0; i < nWin; i++) {
    const p = -W / 2 + step * (i + 0.5);
    if (groundFloor && Math.abs(p) < 1.4) continue;
    const ww = step * 0.7;
    const a = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.08), winMat); a.position.set(p, wy, W / 2 + 0.02);
    const b = a.clone(); b.position.z = -W / 2 - 0.02;
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, wh, ww), winMat); c.position.set(W / 2 + 0.02, wy, p);
    const d = c.clone(); d.position.x = -W / 2 - 0.02;
    shell.add(a, b, c, d);
  }
}

// --- cápsula habitacional (la «casa» del agente) ---
function createPod(r) {
  const g = new THREE.Group();
  const accent = pick(SPACE.accents, r);
  g.add(at(cyl(2.9, 3.1, 0.35, 6, SPACE.deckEdge, { metalness: 0.5 }), 0, 0.17, 0));
  const body = cyl(2.5, 2.7, 2.6, 6, SPACE.hull, { metalness: 0.25, roughness: 0.45 });
  body.position.y = 1.65;
  g.add(body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(SPACE.hullDark, { metalness: 0.4 }));
  dome.position.y = 2.95;
  dome.castShadow = true;
  g.add(dome);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(2.56, 2.56, 0.16, 6, 1, true), neon(accent, 1.8));
  band.position.y = 2.6;
  g.add(band);
  // puerta y ventana redonda que se enciende cuando el agente está en casa
  g.add(at(box(1.1, 1.8, 0.2, 0x2a303c), 0, 1.25, 2.38));
  const door = neonBox(1.25, 0.06, 0.06, accent, 2); door.position.set(0, 2.2, 2.45); g.add(door);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x0f1a2a, emissive: 0xffc56b, emissiveIntensity: 0, roughness: 0.2 });
  for (const a of [0.9, -0.9]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), winMat);
    w.position.set(Math.sin(a) * 2.5, 1.9, Math.cos(a) * 2.5);
    w.rotation.y = a;
    g.add(w);
  }
  const ant = cyl(0.04, 0.04, 1.4, 4, SPACE.metal);
  ant.position.set(0.8, 4.4, 0);
  g.add(ant);
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), neon(SPACE.orange, 3));
  tip.position.set(0.8, 5.15, 0);
  g.add(tip);
  return { group: g, winMat, residents: new Set() };
}

// --- lanzadera: coche volador aerodinámico (mira a +z) ---
const SHIP = {};
const shipGeo = (k, make) => (SHIP[k] ||= make());
function createShuttle(accent, r) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const dark = r() < 0.3;
  const hullC = dark ? 0x2b313d : pick([SPACE.hull, 0xe8edf5, 0xdfe6f0], r);
  const trimC = dark ? 0x9aa6b8 : 0x3a4252;
  const hull = mat(hullC, { metalness: 0.45, roughness: 0.32 });
  const trim = mat(trimC, { metalness: 0.6, roughness: 0.35 });
  // fuselaje: cápsula alargada y aplanada
  const fus = new THREE.Mesh(shipGeo('fus', () => new THREE.CapsuleGeometry(0.5, 2.0, 4, 12)), hull);
  fus.rotation.x = Math.PI / 2;
  fus.scale.set(1.45, 1, 0.62);
  fus.castShadow = true;
  body.add(fus);
  // quilla y franja lateral del color del puerto
  body.add(at(new THREE.Mesh(shipGeo('keel', () => new THREE.BoxGeometry(0.5, 0.16, 2.4)), trim), 0, -0.3, -0.1));
  for (const s of [-1, 1]) {
    const stripe = neonBox(0.04, 0.06, 2.3, accent, 2.2);
    stripe.position.set(s * 0.72, 0.02, -0.05);
    body.add(stripe);
  }
  // cabina de cristal con piloto
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1626, metalness: 0.9, roughness: 0.05, emissive: accent, emissiveIntensity: 0.12, transparent: true, opacity: 0.85 });
  const canopy = new THREE.Mesh(shipGeo('can', () => new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)), glass);
  canopy.scale.set(1.05, 0.72, 1.6);
  canopy.position.set(0, 0.18, 0.35);
  body.add(canopy);
  const pilot = new THREE.Mesh(shipGeo('pil', () => new THREE.IcosahedronGeometry(0.15, 1)), mat(pick([0xf5d0b5, 0xc98e6a, 0x7a4e35], r)));
  pilot.position.set(0, 0.36, 0.2);
  body.add(pilot);
  body.add(at(new THREE.Mesh(shipGeo('helm', () => new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat(accent)), 0, 0.38, 0.18));
  // morro con faros
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(shipGeo('hl', () => new THREE.BoxGeometry(0.28, 0.06, 0.06)), neon(0xeaf6ff, 3));
    l.position.set(s * 0.36, -0.02, 1.47);
    l.rotation.y = -s * 0.35;
    body.add(l);
  }
  // góndolas laterales con motor
  for (const s of [-1, 1]) {
    const pylon = new THREE.Mesh(shipGeo('pyl', () => new THREE.BoxGeometry(0.5, 0.08, 0.7)), hull);
    pylon.position.set(s * 0.85, -0.12, -0.6);
    pylon.rotation.z = s * 0.25;
    body.add(pylon);
    const pod = new THREE.Mesh(shipGeo('pod', () => new THREE.CapsuleGeometry(0.22, 1.0, 3, 10)), trim);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(s * 1.1, -0.2, -0.55);
    pod.castShadow = true;
    body.add(pod);
    const intake = new THREE.Mesh(shipGeo('int', () => new THREE.TorusGeometry(0.18, 0.04, 5, 14)), hull);
    intake.position.set(s * 1.1, -0.2, 0.18);
    body.add(intake);
    const eng = new THREE.Mesh(shipGeo('eng', () => new THREE.CircleGeometry(0.17, 16)), neon(accent, 4));
    eng.position.set(s * 1.1, -0.2, -1.3);
    eng.rotation.y = Math.PI;
    body.add(eng);
    const core = new THREE.Mesh(shipGeo('core', () => new THREE.CircleGeometry(0.08, 12)), neon(0xffffff, 4));
    core.position.set(s * 1.1, -0.2, -1.31);
    core.rotation.y = Math.PI;
    body.add(core);
    // aleta de cola inclinada
    const fin = new THREE.Mesh(shipGeo('fin', () => new THREE.BoxGeometry(0.07, 0.42, 0.8)), hull);
    fin.position.set(s * 0.32, 0.38, -1.05);
    fin.rotation.set(-0.2, 0, -s * 0.3);
    body.add(fin);
    const tip = neonBox(0.06, 0.06, 0.3, accent, 2.6);
    tip.position.set(s * 0.42, 0.6, -1.18);
    body.add(tip);
  }
  // luz de cola y resplandor bajo el vehículo
  const tail = new THREE.Mesh(shipGeo('tail', () => new THREE.BoxGeometry(0.7, 0.06, 0.05)), neon(0xff3b5c, 2.6));
  tail.position.set(0, 0.0, -1.42);
  body.add(tail);
  const under = new THREE.Mesh(shipGeo('und', () => new THREE.PlaneGeometry(1.6, 2.6)), neon(accent, 0.9, 0.45));
  under.rotation.x = Math.PI / 2;
  under.position.y = -0.4;
  body.add(under);
  mergeByMaterial(body);
  return g;
}

// junta las piezas fijas que comparten material en una sola malla: la lanzadera pasa de 25 a ~11
// draw calls (con 20-30 en el tráfico se nota, y el doble con las sombras)
function mergeByMaterial(group) {
  group.updateMatrix();
  const byMat = new Map();
  for (const o of [...group.children]) {
    if (!o.isMesh || o.children.length) continue;
    o.updateMatrix();
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  }
  for (const [material, list] of byMat) {
    if (list.length < 2) continue;
    const geos = list.map((o) => {
      const gg = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
      for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal') gg.deleteAttribute(k);
      return gg;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((gg) => gg.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, material);
    m.castShadow = list.some((o) => o.castShadow);
    m.userData.ownGeo = true;
    for (const o of list) group.remove(o);
    group.add(m);
  }
}

// --- carguero que cruza el cielo ---
function createFreighter(i) {
  const g = new THREE.Group();
  const c = i ? SPACE.hullDark : SPACE.hull;
  g.add(at(box(4, 2.2, 16, c, { metalness: 0.4 }), 0, 0, 0));
  g.add(at(box(6, 1.2, 5, 0x3a4252, { metalness: 0.5 }), 0, -0.6, -3));
  g.add(at(box(2.4, 1.2, 3, SPACE.glassDark), 0, 1.2, 6));
  for (let k = 0; k < 4; k++) g.add(at(box(2.6, 1.6, 2.4, [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f][k]), 0, 1.7, -4 + k * 2.6));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), neon(i ? SPACE.orange : SPACE.cyan, 3.5));
    e.position.set(s * 1.2, 0, -8.05);
    e.rotation.y = Math.PI;
    g.add(e);
  }
  g.add(at(neonBox(4.05, 0.1, 14, i ? SPACE.orange : SPACE.cyan, 1.6), 0, -0.4, 0));
  g.traverse((o) => { o.castShadow = false; });
  return g;
}

export function createTree(r, scale = 1) {
  const g = new THREE.Group();
  const trunkH = 0.7 + r() * 0.5;
  g.add(at(cyl(0.1, 0.14, trunkH, 5, COLORS.trunk), 0, trunkH / 2, 0));
  const leafMat = mat(pick(COLORS.leaf, r));
  const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75 + r() * 0.25, 0), leafMat);
  blob.position.y = trunkH + 0.55;
  blob.castShadow = true;
  g.add(blob);
  g.scale.setScalar(scale * (0.85 + r() * 0.4));
  g.rotation.y = r() * Math.PI;
  return g;
}

// jardinera hidropónica con luz
function planter(r) {
  const g = new THREE.Group();
  g.add(at(box(1.8, 0.5, 1.8, 0x3a4252, { metalness: 0.5 }), 0, 0.25, 0));
  const rim = neonBox(1.84, 0.05, 1.84, SPACE.teal, 1.4);
  rim.position.y = 0.5;
  g.add(rim);
  const t = createTree(r, 0.9);
  t.position.y = 0.5;
  g.add(t);
  return g;
}

// instalaciones en los módulos sin proyecto
function createFacility(lot, r, idx, animated) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const kind = idx % 4;
  if (kind === 0) {
    // plataforma de aterrizaje con una nave que despega y vuelve
    g.add(at(cyl(8.2, 8.2, 0.12, 8, 0x2b313d, { metalness: 0.5 }), 0, 0.06, 0));
    const ringL = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.08, 4, 48), neon(SPACE.warn, 1.8));
    ringL.rotation.x = Math.PI / 2;
    ringL.position.y = 0.14;
    g.add(ringL);
    // la «H»
    g.add(at(box(0.6, 0.02, 4.4, SPACE.warn), -1.4, 0.13, 0), at(box(0.6, 0.02, 4.4, SPACE.warn), 1.4, 0.13, 0), at(box(2.4, 0.02, 0.6, SPACE.warn), 0, 0.13, 0));
    const lights = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), neon(SPACE.warn, 3));
      l.position.set(Math.cos(a) * 8.4, 0.3, Math.sin(a) * 8.4);
      g.add(l);
      lights.push(l);
    }
    const ship = createShuttle(SPACE.cyan, r);
    ship.scale.setScalar(2.2);
    g.add(ship);
    const phase = r() * 30;
    animated.push((dt, t) => {
      const k = ((t + phase) % 30) / 30; // ciclo de 30 s: posada, despega, vuelve
      let y = 1.1;
      if (k > 0.45 && k < 0.95) { const u = (k - 0.45) / 0.5; y = 1.1 + Math.sin(u * Math.PI) * 26; }
      ship.position.y = y;
      ship.rotation.y = k * Math.PI * 0.6;
      lights.forEach((l, i) => { l.visible = Math.floor(t * 4 + i) % 8 < 4 || k < 0.45; });
    });
  } else if (kind === 1) {
    // cúpula hidropónica
    g.add(at(cyl(7.4, 7.6, 0.4, 24, 0x3a4252, { metalness: 0.5 }), 0, 0.2, 0));
    g.add(at(cyl(7, 7, 0.08, 24, 0x5a8f4e), 0, 0.42, 0));
    for (let i = 0; i < 12; i++) {
      const a = r() * Math.PI * 2, rad = r() * 5.6;
      const t = createTree(r, 1.15);
      t.position.set(Math.cos(a) * rad, 0.44, Math.sin(a) * rad);
      g.add(t);
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false }));
    dome.position.y = 0.4;
    g.add(dome);
    const frame = new THREE.Mesh(new THREE.SphereGeometry(7.22, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fdcff, wireframe: true, transparent: true, opacity: 0.35 }));
    frame.position.y = 0.4;
    g.add(frame);
    const grow = new THREE.Mesh(new THREE.TorusGeometry(7.3, 0.1, 4, 64), neon(SPACE.magenta, 2));
    grow.rotation.x = Math.PI / 2;
    grow.position.y = 0.45;
    g.add(grow);
  } else if (kind === 2) {
    // antena de comunicaciones y paneles solares
    const dish = new THREE.Group();
    dish.add(at(cyl(0.5, 0.9, 4.5, 8, SPACE.hullDark, { metalness: 0.6 }), 0, 2.25, 0));
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), mat(SPACE.hull, { side: THREE.DoubleSide, metalness: 0.3 }));
    bowl.rotation.x = Math.PI * 0.7;
    bowl.position.set(0, 5.2, 0);
    bowl.castShadow = true;
    dish.add(bowl);
    const feed = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), neon(SPACE.cyan, 3));
    feed.position.set(0, 6.1, 1.6);
    dish.add(feed);
    dish.position.set(-4, 0, -3);
    g.add(dish);
    animated.push((dt) => { dish.rotation.y += dt * 0.25; });
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Group();
      panel.add(at(cyl(0.08, 0.08, 1.4, 4, SPACE.metal), 0, 0.7, 0));
      const pv = box(4.2, 0.1, 2.2, 0x1e3a8a, { metalness: 0.8, roughness: 0.2 });
      pv.position.y = 1.45;
      pv.rotation.x = -0.45;
      panel.add(pv);
      panel.add(at(neonBox(4.24, 0.03, 0.05, SPACE.cyan, 1.2), 0, 1.5, 1.0));
      panel.position.set(4.2, 0, -5 + i * 3.6);
      g.add(panel);
    }
  } else {
    // tanques de combustible y reactor pequeño
    for (const [x, z] of [[-4.5, -4], [-4.5, 1], [-0.5, -4]]) {
      const tank = cyl(1.8, 1.8, 5, 12, SPACE.hull, { metalness: 0.4 });
      tank.position.set(x, 2.5, z);
      g.add(tank);
      g.add(at(new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(SPACE.hull, { metalness: 0.4 })), x, 5, z));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.83, 1.83, 0.2, 12, 1, true), neon(SPACE.orange, 1.8));
      band.position.set(x, 3.4, z);
      g.add(band);
    }
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), neon(SPACE.cyan, 2.2));
    core.position.set(4, 2.4, 3);
    g.add(core);
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), new THREE.MeshBasicMaterial({ color: 0x9aa3b2, wireframe: true }));
    cage.position.copy(core.position);
    g.add(cage, at(cyl(2.4, 2.6, 0.6, 8, 0x3a4252, { metalness: 0.6 }), 4, 0.3, 3));
    animated.push((dt, t) => { core.rotation.y += dt; cage.rotation.y -= dt * 0.4; core.scale.setScalar(1 + Math.sin(t * 3) * 0.06); });
  }
  // jardineras y cajas alrededor
  for (let i = 0; i < 3; i++) {
    const p = planter(r);
    p.position.set((r() - 0.5) * 16, 0, 8.4 * (r() < 0.5 ? -1 : 1));
    if (kind !== 1) g.add(p);
  }
  return g;
}

// detalles alrededor de una torre: pasarela de entrada con luz, jardineras y cajas
export function decorateLot(group, lot, W, r) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const free = (LOT - 1.6) / 2;
  const pathLen = free - W / 2;
  if (pathLen > 0.2) {
    g.add(at(box(2.4, 0.04, pathLen, 0x4a5363, { metalness: 0.5 }), 0, 0.02, W / 2 + pathLen / 2));
    for (const s of [-1, 1]) g.add(at(neonBox(0.08, 0.04, pathLen, SPACE.cyan, 1.4), s * 1.25, 0.05, W / 2 + pathLen / 2));
  }
  if (free - W / 2 < 1.6) { group.add(g); return g; }
  const o = W / 2 + (free - W / 2) / 2;
  for (let i = 0; i < 8; i++) {
    const side = Math.floor(r() * 4);
    const t = (r() - 0.5) * (LOT - 4);
    const x = side < 2 ? t : (side === 2 ? -o : o);
    const z = side >= 2 ? t : (side === 0 ? -o : o);
    if (side === 1 && x > -2.4 && x < Math.max(3.7, W / 2 - 1.8) + 2.2) continue; // ni en la entrada ni tapando el cartel
    let item;
    if (r() < 0.55) item = planter(r);
    else {
      item = new THREE.Group();
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const c = box(1, 0.8, 1, pick([0x5b6577, 0xd8dde5, 0x8a5a3c], r), { metalness: 0.3 });
        c.position.set(k * 1.05 - 0.5, 0.4, (r() - 0.5) * 0.3);
        item.add(c);
      }
      if (r() < 0.5) item.add(at(box(1, 0.8, 1, SPACE.warn), 0, 1.2, 0));
    }
    item.scale.setScalar(Math.min(1, (free - W / 2) / 3));
    item.position.set(x, 0, z);
    g.add(item);
  }
  group.add(g);
  return g;
}
