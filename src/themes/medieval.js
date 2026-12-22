// Estilo «Medieval»: una villa amurallada a la hora dorada. Calles empedradas, antorchas,
// casas de entramado con tejado de paja, torres del homenaje de piedra con almenas, carros
// tirados por caballos, mercado, pozo, molino de viento y un foso alrededor de la muralla.
import * as THREE from 'three';
import { mat, at, pick, neon, rng } from '../kit.js';
import { Baker, bakedMat, boxGeo, cylGeo, icoGeo, coneGeo, inst } from './urban/parts.js';
import { createSky } from './urban/sky.js';
import { prismGeo } from './urban.js';

const LOT = 22, ROAD = 6;
const M = {
  grass: 0x8fb35a, grassDark: 0x7a9e4c, meadow: 0x7fa452, dirt: 0xb08a5a, dirtDark: 0x8a6a44,
  stone: [0xb9ae9c, 0xa89e8c, 0xc6bba6, 0x9c9282], stoneDark: 0x7d7366, mortar: 0x8a8070,
  plaster: [0xf0e4c8, 0xe9dcc0, 0xf3ead6, 0xe5d3b0], timber: 0x5a3b24, wood: 0x8a5a34, woodLight: 0xb07a46,
  thatch: [0xc9a25a, 0xbf9650, 0xd1ad66], slate: 0x5d6168, tile: [0xa8553a, 0x9a4b33],
  water: 0x4f8fa8, leaf: [0x5f8f3e, 0x6e9e45, 0x557f38, 0x7aa64c], trunk: 0x6b4a2e, iron: 0x3a3632,
  fire: 0xff9a3c, cloth: [0xb3392f, 0x2f5f9e, 0xd9a72c, 0x3f7f4a, 0x7a3f8f, 0xe0d6c0],
  accents: [0xb3392f, 0x2f5f9e, 0xd9a72c, 0x3f7f4a, 0x7a3f8f, 0xc8642a, 0x2a7f7f, 0x9e2f5f],
};

// ---------- texturas ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let cobbleT = null, wallT = null;
function cobbles() {
  return (cobbleT ||= canvasTex(256, (g, s) => {
    const r = rng(7);
    g.fillStyle = '#6e665b';
    g.fillRect(0, 0, s, s);
    const n = 10, q = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 150 + Math.floor(r() * 50);
      g.fillStyle = `rgb(${v},${v - 8},${v - 20})`;
      const ox = (y % 2) * q / 2;
      g.beginPath();
      g.ellipse(x * q + ox + q / 2 + (r() - 0.5) * 3, y * q + q / 2 + (r() - 0.5) * 3, q * 0.42, q * 0.38, r(), 0, Math.PI * 2);
      g.fill();
    }
  }));
}
function wallTex() {
  return (wallT ||= canvasTex(256, (g, s) => {
    const r = rng(3);
    g.fillStyle = '#a49a8a';
    g.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows;
    for (let y = 0; y < rows; y++) {
      let x = -(y % 2) * 20;
      while (x < s) {
        const w = 28 + r() * 30, v = 212 + Math.floor(r() * 36);
        g.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
        g.fillRect(x + 2, y * h + 2, w - 3, h - 3);
        x += w;
      }
    }
  }));
}
const cobbleMat = (rep) => { const t = cobbles().clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); };
const stoneWallMat = (rx, ry, color = 0xffffff) => { const t = wallTex().clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: t, color, roughness: 0.95 }); };

// ---------- piezas ----------
function bakeTree(b, r, x, y, z, s = 1) {
  if (r() < 0.7) {
    const th = (1 + r() * 0.5) * s;
    b.cyl(0.16 * s, 0.24 * s, th, 6, M.trunk, x, y + th / 2, z);
    const leaf = pick(M.leaf, r);
    for (let k = 0; k < 3; k++) {
      const rad = (0.8 + r() * 0.35) * s;
      b.add(icoGeo(1, 0), leaf, x + (r() - 0.5) * 0.9 * s, y + th + rad * 0.6 + k * 0.35 * s, z + (r() - 0.5) * 0.9 * s, 0, r() * 3, 0, rad, rad * 0.85, rad);
    }
  } else {
    b.cyl(0.12 * s, 0.16 * s, 0.6 * s, 5, M.trunk, x, y + 0.3 * s, z);
    for (let k = 0; k < 3; k++) b.add(coneGeo((1.2 - k * 0.3) * s, 1.4 * s, 7), 0x3f6b3a, x, y + (1.1 + k * 0.8) * s, z, 0, r() * 3);
  }
}
function bakeBarrel(b, x, y, z, s = 1) {
  b.cyl(0.34 * s, 0.3 * s, 0.85 * s, 8, M.wood, x, y + 0.42 * s, z);
  for (const k of [0.15, 0.7]) b.cyl(0.35 * s, 0.35 * s, 0.06 * s, 8, M.iron, x, y + k * s, z);
}
function bakeCrate(b, x, y, z, s = 1, ry = 0) {
  b.box(0.8 * s, 0.7 * s, 0.8 * s, M.woodLight, x, y + 0.35 * s, z, 0, ry);
  b.box(0.84 * s, 0.08 * s, 0.84 * s, M.timber, x, y + 0.7 * s, z, 0, ry);
}
function bakeHay(b, x, y, z, s = 1) {
  b.cyl(0.6 * s, 0.6 * s, 1.0 * s, 10, 0xd8b45a, x, y + 0.6 * s, z, 0, 0, Math.PI / 2);
}
function bakeStall(b, r, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const cloth = pick(M.cloth, r);
  let [px, pz] = P(0, 0);
  b.box(2.6, 0.9, 1.2, M.wood, px, 0.45, pz, 0, ry);
  for (const [lx, lz] of [[-1.2, -0.5], [1.2, -0.5], [-1.2, 0.5], [1.2, 0.5]]) { [px, pz] = P(lx, lz); b.box(0.1, 2.2, 0.1, M.timber, px, 1.1, pz, 0, ry); }
  // toldo a rayas
  for (let i = 0; i < 5; i++) { [px, pz] = P(-1.2 + i * 0.6, 0.15); b.box(0.6, 0.06, 1.8, i % 2 ? 0xf2ead8 : cloth, px, 2.25, pz, -0.25, ry); }
  for (let i = 0; i < 4; i++) { [px, pz] = P(-0.9 + i * 0.6, 0); b.add(icoGeo(0.18, 0), pick([0xd94a2f, 0xe8b33a, 0x6e9e45, 0x9e5a8f], r), px, 1.0, pz); }
}

function torch(group, x, z, flames) {
  const b = new Baker();
  b.cyl(0.07, 0.1, 2.6, 5, M.timber, 0, 1.3, 0);
  b.cyl(0.18, 0.12, 0.3, 6, M.iron, 0, 2.7, 0);
  for (let k = 0; k < 4; k++) b.box(0.03, 0.4, 0.03, M.iron, Math.cos(k * 1.57) * 0.17, 2.95, Math.sin(k * 1.57) * 0.17);
  b.cyl(0.24, 0.28, 0.25, 6, M.stoneDark, 0, 0.12, 0);
  const g = new THREE.Group();
  g.add(b.mesh());
  g.position.set(x, 0.26, z);
  group.add(g);
  flames.push([x, 0.26 + 3.05, z]); // las llamas van todas en una malla instanciada (ver lamps)
  return g;
}

// ---------- caballo con jinete (el vehículo del estilo medieval) ----------
// Mira a +z. Las patas, el cuello y la cola se mueven (galope según la distancia recorrida).
// userData.seat = dónde se sienta quien lo monta · userData.driver = el jinete del tráfico (se oculta al montarlo)
// userData.mount = dónde van las armas.
const HG = {};
const hgeo = (k, make) => (HG[k] ||= make());
function horseLegMesh(coat, sock, hoof, front) {
  const key = `${coat}_${sock}_${front}`;
  const geo = hgeo('leg' + key, () => {
    const b = new Baker();
    // muslo ancho arriba, caña fina, menudillo, casco
    b.add(icoGeo(1, 1), coat, 0, -0.12, front ? 0.02 : -0.04, 0, 0, 0, 0.12, 0.26, front ? 0.15 : 0.19);
    b.box(0.1, 0.34, 0.11, coat, 0, -0.46, front ? 0.03 : -0.07, front ? 0 : 0.12);
    b.box(0.085, 0.3, 0.09, sock, 0, -0.77, front ? 0.04 : -0.02);
    b.box(0.12, 0.08, 0.1, sock, 0, -0.93, front ? 0.05 : 0.0);
    b.box(0.13, 0.07, 0.15, hoof, 0, -1.0, front ? 0.07 : 0.02);
    return b.geometry();
  });
  const m = new THREE.Mesh(geo, bakedMat());
  m.castShadow = true;
  return m;
}

function horseRider(r) {
  const g = new THREE.Group();
  const coat = pick([0x6b4226, 0x3a2a1e, 0x8a6a4a, 0xd8cfc0, 0x4a3a30, 0x9a5a32, 0x1d1714, 0xb08a5a], r);
  const mane = pick([0x1c1612, 0x2a1e16, 0xe8e0d0, 0x5a3a22], r);
  const sock = r() < 0.45 ? 0xeee6d8 : coat;
  const hoof = 0x2a221c;
  const cloth = pick(M.cloth, r);
  const leather = 0x4a2e1a;
  const H = 1.35; // altura del lomo
  // --- cuerpo (fijo) ---
  const b = new Baker();
  b.add(icoGeo(1, 1), coat, 0, H - 0.1, 0.05, 0, 0, 0, 0.34, 0.36, 0.82); // tronco
  b.add(icoGeo(1, 1), coat, 0, H - 0.04, 0.55, 0, 0, 0, 0.32, 0.38, 0.36); // pecho
  b.add(icoGeo(1, 1), coat, 0, H - 0.02, -0.5, 0, 0, 0, 0.33, 0.34, 0.34); // grupa
  b.add(icoGeo(1, 1), coat, 0, H - 0.32, 0.05, 0, 0, 0, 0.27, 0.16, 0.62); // vientre
  // gualdrapa (manta con el color del jinete), silla y estribos
  b.box(0.76, 0.05, 0.7, cloth, 0, H + 0.24, -0.02);
  for (const sd of [-1, 1]) {
    b.box(0.04, 0.34, 0.7, cloth, sd * 0.37, H + 0.06, -0.02, 0, 0, sd * 0.12);
    b.box(0.045, 0.05, 0.7, 0xe8c25a, sd * 0.4, H - 0.12, -0.02); // ribete dorado
    b.box(0.02, 0.42, 0.02, leather, sd * 0.33, H - 0.02, 0.05);
    b.box(0.09, 0.03, 0.06, 0x9aa0a6, sd * 0.33, H - 0.24, 0.05); // estribo
  }
  b.box(0.42, 0.1, 0.5, leather, 0, H + 0.31, -0.02);
  b.box(0.36, 0.14, 0.08, leather, 0, H + 0.4, 0.2); // perilla
  b.box(0.38, 0.12, 0.08, leather, 0, H + 0.38, -0.25); // borrén
  g.add(b.mesh());
  // --- cuello y cabeza (cabecean al galopar) ---
  const neck = new THREE.Group();
  neck.position.set(0, H + 0.12, 0.66);
  const nb = new Baker();
  nb.box(0.24, 0.7, 0.34, coat, 0, 0.3, 0.14, -0.55);
  nb.box(0.06, 0.74, 0.18, mane, 0, 0.36, 0.0, -0.55); // crin
  nb.box(0.24, 0.26, 0.36, coat, 0, 0.66, 0.42, 0.2); // cabeza
  nb.box(0.2, 0.2, 0.3, coat, 0, 0.55, 0.66, 0.42); // hocico
  nb.box(0.17, 0.06, 0.07, 0x15100c, 0, 0.5, 0.82); // morro
  for (const sd of [-1, 1]) {
    nb.box(0.06, 0.16, 0.06, coat, sd * 0.08, 0.86, 0.34, -0.2, 0, sd * 0.2); // orejas
    nb.box(0.03, 0.06, 0.06, 0x0e0b09, sd * 0.125, 0.7, 0.5); // ojos
    nb.box(0.02, 0.03, 0.4, leather, sd * 0.125, 0.6, 0.55, 0.3); // brida
  }
  nb.box(0.08, 0.1, 0.16, mane, 0, 0.82, 0.42); // flequillo
  nb.add(new THREE.TorusGeometry(0.08, 0.015, 4, 8), 0x9aa0a6, 0, 0.5, 0.74, 0, Math.PI / 2); // bocado
  const neckMesh = nb.mesh();
  neck.add(neckMesh);
  g.add(neck);
  // --- cola ---
  const tail = new THREE.Group();
  tail.position.set(0, H + 0.06, -0.82);
  const tb = new Baker();
  tb.box(0.1, 0.36, 0.1, mane, 0, -0.1, -0.1, 0.6);
  tb.box(0.14, 0.5, 0.12, mane, 0, -0.42, -0.2, 0.25);
  tail.add(tb.mesh());
  g.add(tail);
  // --- patas ---
  const legs = [];
  for (const [lx, lz, front, ph] of [[-0.17, 0.52, 1, 0], [0.17, 0.52, 1, 0.5], [-0.17, -0.46, 0, Math.PI], [0.17, -0.46, 0, Math.PI + 0.5]]) {
    const leg = horseLegMesh(coat, sock, hoof, front);
    leg.position.set(lx, H - 0.05, lz);
    g.add(leg);
    legs.push([leg, ph, front]);
  }
  // --- jinete del tráfico (caballero, guardia o campesino) ---
  const rider = new THREE.Group();
  const rb = new Baker();
  const kind = r();
  const tunic = kind < 0.35 ? 0x9aa3ad : pick([0x6b5a3a, 0x7a3a2a, 0x3a5a6a, 0x5a6a3a, cloth], r);
  const skin = pick([0xe0b090, 0xc68c64, 0x8d5a3b, 0xf0c8a8], r);
  const y0 = H + 0.36;
  rb.box(0.38, 0.5, 0.24, tunic, 0, y0 + 0.3, -0.02); // torso
  rb.box(0.42, 0.12, 0.28, kind < 0.35 ? 0x6b7280 : leather, 0, y0 + 0.06, -0.02); // cinturón
  for (const sd of [-1, 1]) {
    rb.box(0.14, 0.14, 0.42, 0x3a3028, sd * 0.16, y0 + 0.02, 0.12); // muslo
    rb.box(0.12, 0.42, 0.13, 0x3a3028, sd * 0.3, y0 - 0.2, 0.3, 0, 0, sd * 0.12); // pierna a cada lado
    rb.box(0.13, 0.1, 0.22, 0x2a1e16, sd * 0.33, y0 - 0.44, 0.35); // bota
    rb.box(0.11, 0.34, 0.11, tunic, sd * 0.24, y0 + 0.32, 0.12, -0.9); // brazos a las riendas
    rb.add(icoGeo(0.06, 0), skin, sd * 0.18, y0 + 0.22, 0.32);
  }
  rb.add(icoGeo(0.16, 1), skin, 0, y0 + 0.7, -0.02);
  if (kind < 0.35) {
    // caballero: yelmo y capa
    rb.cyl(0.18, 0.17, 0.24, 8, 0x9aa3ad, 0, y0 + 0.74, -0.02);
    rb.box(0.2, 0.03, 0.02, 0x1a1a1a, 0, y0 + 0.74, 0.16);
    rb.box(0.44, 0.62, 0.04, cloth, 0, y0 + 0.24, -0.18, -0.12);
  } else if (kind < 0.6) {
    rb.cyl(0.26, 0.26, 0.03, 10, 0x6a5232, 0, y0 + 0.83, -0.02); // sombrero
    rb.cyl(0.14, 0.16, 0.14, 8, 0x6a5232, 0, y0 + 0.9, -0.02);
  } else {
    rb.add(icoGeo(0.17, 1), pick([0x2a1e16, 0x5a3a22, 0xd8b070], r), 0, y0 + 0.78, -0.06); // pelo
  }
  for (const sd of [-1, 1]) rb.box(0.015, 0.015, 0.8, leather, sd * 0.13, y0 + 0.24, 0.7, 0.3); // riendas
  rider.add(rb.mesh());
  g.add(rider);
  // donde se sienta quien lo monta, y donde van las armas
  const seat = new THREE.Object3D();
  seat.position.set(0, H + 0.38, -0.05);
  g.add(seat);
  const mount = new THREE.Object3D();
  mount.position.set(0, H + 0.1, 0.62);
  g.add(mount);
  g.userData.seat = seat;
  g.userData.driver = rider;
  g.userData.mount = mount;
  // galope: paso lento al ir despacio, galope (pares cruzados) a toda velocidad
  let gait = 0, last = 0;
  g.userData.tick = (dist, dt = 1 / 60) => {
    const v = dist / Math.max(1e-3, dt);
    last += (Math.min(1, v / 14) - last) * 0.15;
    gait += dist * (2.2 + last * 0.8);
    const amp = 0.28 + last * 0.42;
    for (const [leg, ph, front] of legs) leg.rotation.x = Math.sin(gait + ph) * amp * (front ? 1 : 0.9);
    const bob = Math.abs(Math.sin(gait)) * 0.08 * last;
    neck.rotation.x = Math.sin(gait * 2) * 0.08 * last - 0.04;
    tail.rotation.x = 0.2 + last * 0.5 + Math.sin(gait * 2) * 0.1;
    g.children[0].position.y = bob;
    rider.position.y = bob * 1.4;
    seat.position.y = H + 0.38 + bob * 1.4;
  };
  return g;
}

// ---------- instalaciones ----------
function createFacility(lot, r, idx, animated) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const b = new Baker();
  const kind = idx % 4;
  if (kind === 0) {
    // plaza del mercado con pozo
    g.add(at(new THREE.Mesh(boxGeo(18.6, 0.05, 18.6), cobbleMat([5, 5])), 0, 0.025, 0));
    b.cyl(1.4, 1.5, 0.9, 12, M.stone[0], 0, 0.45, 0);
    b.cyl(1.15, 1.15, 0.92, 12, 0x2a3a44, 0, 0.47, 0);
    for (const s of [-1, 1]) b.box(0.15, 2.2, 0.15, M.timber, s * 1.1, 1.5, 0);
    b.box(2.5, 0.15, 0.15, M.timber, 0, 2.5, 0);
    b.add(prismGeo(), M.tile[0], 0, 2.95, 0, -Math.PI / 2, 0, Math.PI / 2, 1.0, 2.9, 0.9);
    b.cyl(0.18, 0.18, 0.3, 6, M.wood, 0.3, 1.5, 0);
    for (const [x, z, ry] of [[-5.5, -5.5, 0.3], [5.5, -5.5, -0.3], [-5.5, 5, Math.PI - 0.2], [5.5, 5, Math.PI + 0.2], [0, -7, 0], [-7.2, 0, Math.PI / 2]]) bakeStall(b, r, x, z, ry);
    for (let i = 0; i < 10; i++) { const x = (r() - 0.5) * 16, z = (r() - 0.5) * 16; if (Math.hypot(x, z) < 2.5) continue; (r() < 0.5 ? bakeBarrel : bakeCrate)(b, x, 0, z, 0.9); }
  } else if (kind === 1) {
    // prado del pueblo con mayo de cintas que gira
    b.box(18.6, 0.06, 18.6, M.meadow, 0, 0.03, 0);
    b.cyl(0.14, 0.2, 7, 6, M.woodLight, 0, 3.5, 0);
    b.cyl(0.5, 0.3, 0.3, 8, 0x4f7f3a, 0, 7.0, 0);
    const top = new THREE.Group();
    top.position.y = 6.8;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(boxGeo(0.06, 0.02, 4.6), mat(pick(M.cloth, r)));
      rib.position.set(Math.cos(a) * 2.1, -3.0, Math.sin(a) * 2.1);
      rib.rotation.set(0, -a + Math.PI / 2, 0);
      rib.rotation.order = 'YXZ';
      rib.rotation.x = 1.0;
      top.add(rib);
    }
    g.add(top);
    animated.push((dt) => { top.rotation.y += dt * 0.5; });
    for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2, d = 5 + r() * 3.5; bakeTree(b, r, Math.cos(a) * d, 0, Math.sin(a) * d, 0.8 + r() * 0.5); }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; b.box(1.8, 0.45, 0.5, M.wood, Math.cos(a) * 3.6, 0.3, Math.sin(a) * 3.6, 0, -a + Math.PI / 2); }
    for (let i = 0; i < 30; i++) b.add(icoGeo(0.12, 0), pick([0xf2d64b, 0xffffff, 0xd94a6a, 0x9e7ad9], r), (r() - 0.5) * 17, 0.12, (r() - 0.5) * 17);
  } else if (kind === 2) {
    // molino de viento entre campos de trigo
    for (let i = 0; i < 6; i++) b.box(17, 0.35, 1.6, i % 2 ? 0xd9b85a : 0xc9a24a, 0, 0.17, -8 + i * 1.75 + 5.5);
    b.cyl(2.4, 3.0, 7, 8, M.plaster[0], -3, 3.5, -4);
    b.add(coneGeo(2.9, 2.6, 8), M.thatch[0], -3, 8.3, -4);
    b.box(1.0, 1.8, 0.2, M.timber, -3, 0.9, -1.1);
    const sails = new THREE.Group();
    sails.position.set(-3, 6.6, -1.0);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.z = (k * Math.PI) / 2;
      arm.add(at(new THREE.Mesh(boxGeo(0.14, 5.4, 0.14), mat(M.timber)), 0, 2.7, 0));
      arm.add(at(new THREE.Mesh(boxGeo(1.2, 4.2, 0.05), mat(0xeee3c8, { side: THREE.DoubleSide })), 0.65, 3.0, 0));
      sails.add(arm);
    }
    g.add(sails);
    animated.push((dt) => { sails.rotation.z -= dt * 0.7; });
    for (let i = 0; i < 5; i++) bakeHay(b, 3 + (r() - 0.5) * 8, 0.3, -6 + r() * 3, 0.9);
    bakeTree(b, r, 7.5, 0, -7.5, 1.2);
  } else {
    // patio de armas: dianas, maniquí de entrenamiento y armería
    b.box(18.6, 0.05, 18.6, M.dirt, 0, 0.025, 0);
    for (let i = 0; i < 3; i++) {
      const x = -5 + i * 5, z = -7;
      b.box(0.1, 1.6, 0.1, M.timber, x - 0.4, 0.8, z - 0.2, 0.2);
      b.box(0.1, 1.6, 0.1, M.timber, x + 0.4, 0.8, z - 0.2, 0.2);
      b.cyl(0.8, 0.8, 0.15, 14, 0xf2ead8, x, 1.5, z, Math.PI / 2 - 0.2);
      b.cyl(0.55, 0.55, 0.16, 14, 0xb3392f, x, 1.5, z + 0.01, Math.PI / 2 - 0.2);
      b.cyl(0.25, 0.25, 0.17, 12, 0xf2d64b, x, 1.5, z + 0.02, Math.PI / 2 - 0.2);
      bakeHay(b, x, 0, z - 1.1, 0.8);
    }
    b.box(5, 2.6, 3.4, M.stone[1], 5.5, 1.3, 5.5);
    b.add(prismGeo(), M.slate, 5.5, 2.6 + 0.4, 5.5, -Math.PI / 2, 0, Math.PI / 2, 2.1, 5.4, 1.2);
    b.box(1.2, 1.8, 0.1, M.timber, 5.5, 0.9, 3.78);
    for (let i = 0; i < 5; i++) b.box(0.06, 1.8, 0.06, 0xcfd2d6, 2.6 + i * 0.25, 0.9, 7.6, 0.1);
    const dummy = new THREE.Group();
    dummy.position.set(-4, 0, 3);
    const db = new Baker();
    db.box(0.15, 2.2, 0.15, M.timber, 0, 1.1, 0);
    db.box(1.6, 0.15, 0.15, M.timber, 0, 1.7, 0);
    db.cyl(0.35, 0.3, 0.9, 8, 0xd8b45a, 0, 1.6, 0);
    db.add(icoGeo(0.28, 0), 0xd8b45a, 0, 2.3, 0);
    db.box(0.6, 0.6, 0.1, M.cloth[1], 0.8, 1.6, 0.1);
    dummy.add(db.mesh());
    g.add(dummy);
    animated.push((dt, t) => { dummy.rotation.y = Math.sin(t * 0.8) * 1.2; });
    for (let i = 0; i < 6; i++) bakeBarrel(b, -7.5 + (i % 3) * 0.75, 0, 6.5 + Math.floor(i / 3) * 0.75);
  }
  if (b.parts.length) g.add(b.mesh());
  return g;
}

export default {
  id: 'medieval',
  name: 'Medieval',
  icon: 'castle',
  css: 'linear-gradient(180deg, #f0a866 0%, #f6cf98 40%, #d9d2c0 75%, #a9bccb 100%)',
  lights: { hemi: [0xffe6c2, 0x5a4a30, 1.25], rim: [0xffa860, 0.55], sun: [0xffd8a6, 2.8], exposure: 1.0 },
  bloom: [0.55, 0.5, 0.9],
  fog: null,
  backdrop: () => createSky(),
  vehicleY: 0.05,
  hover: false,
  vehicleSpeed: 6,
  accents: M.accents,

  ground(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    // meseta con muralla de piedra por los lados
    const top = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.2, sd), [
      stoneWallMat(sd / 8, 0.3), stoneWallMat(sd / 8, 0.3), mat(M.grass), mat(M.stoneDark), stoneWallMat(sw / 8, 0.3), stoneWallMat(sw / 8, 0.3),
    ]);
    top.position.y = -0.6;
    top.receiveShadow = true;
    group.add(top);
    const H = 5;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.6, H, sd + 0.6), [
      stoneWallMat(sd / 8, H / 6), stoneWallMat(sd / 8, H / 6), mat(M.stoneDark), mat(M.stoneDark), stoneWallMat(sw / 8, H / 6), stoneWallMat(sw / 8, H / 6),
    ]);
    wall.position.y = -1.2 - H / 2;
    group.add(wall);
    // almenas bajas en el borde
    const merlons = [];
    // almenas sobre el parapeto de la muralla (ver boundary)
    for (let x = -sw / 2 + 0.6; x <= sw / 2 - 0.6; x += 1.6) merlons.push([x, 1.65, sd / 2 - 0.25], [x, 1.65, -sd / 2 + 0.25]);
    for (let z = -sd / 2 + 0.6; z <= sd / 2 - 0.6; z += 1.6) merlons.push([sw / 2 - 0.25, 1.65, z], [-sw / 2 + 0.25, 1.65, z]);
    // las que tapan una calle que sale al mundo van aparte: en el modo juego se esconden (exitGate)
    const xs = [], zs = [];
    for (let k = 0; k <= ctx.n; k++) xs.push(ctx.roadX(k));
    for (let k = 0; k <= ctx.m; k++) zs.push(ctx.roadZ(k));
    const onExit = ([x, , z]) => (Math.abs(Math.abs(z) - sd / 2) < 1 && xs.some((c) => Math.abs(c - x) < 3.9)) || (Math.abs(Math.abs(x) - sw / 2) < 1 && zs.some((c) => Math.abs(c - z) < 3.9));
    const merlonMat = mat(M.stone[2]);
    group.add(inst(boxGeo(0.8, 0.7, 0.8), merlonMat, merlons.filter((p) => !onExit(p))));
    const gateMerlons = inst(boxGeo(0.8, 0.7, 0.8), merlonMat, merlons.filter(onExit));
    gateMerlons.userData.exitGate = true;
    group.add(gateMerlons);
    // torres redondas en las esquinas con banderas
    const flags = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const b = new Baker();
      const x = sx * (sw / 2), z = sz * (sd / 2);
      b.cyl(3.0, 3.4, H + 6, 12, M.stone[0], x, -6.2 + (H + 6) / 2, z);
      b.cyl(3.3, 3.3, 0.4, 12, M.stoneDark, x, 0.0, z);
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; b.box(0.8, 0.8, 0.6, M.stone[2], x + Math.cos(a) * 3.0, 0.6, z + Math.sin(a) * 3.0, 0, -a); }
      b.add(coneGeo(3.5, 4.5, 12), M.slate, x, 3.4, z);
      b.cyl(0.05, 0.05, 2.4, 4, M.iron, x, 6.6, z);
      group.add(b.mesh());
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8, 6, 1).translate(0.7, 0, 0), new THREE.MeshStandardMaterial({ color: pick(M.cloth, r), side: THREE.DoubleSide, flatShading: true }));
      f.position.set(x, 7.4, z);
      group.add(f);
      flags.push({ f, base: f.geometry.attributes.position.array.slice(), ph: sx + sz });
    }
    animated.push((dt, t) => {
      for (const o of flags) {
        const p = o.f.geometry.attributes.position.array;
        for (let v = 0; v < p.length; v += 3) p[v + 2] = Math.sin(o.base[v] * 3 - t * 5 + o.ph) * 0.15 * o.base[v];
        o.f.geometry.attributes.position.needsUpdate = true;
      }
    });
    // puerta principal con puente levadizo (lado +z)
    const gb = new Baker();
    gb.box(6, 7.4, 2.4, M.stone[1], 0, -2.6, sd / 2 + 0.9);
    for (let k = 0; k < 4; k++) gb.box(0.9, 0.9, 0.9, M.stone[2], -2.3 + k * 1.53, 1.5, sd / 2 + 1.6);
    gb.box(2.6, 3.4, 0.3, 0x2a1e16, 0, -4.4, sd / 2 + 2.1);
    gb.box(2.8, 0.18, 7, M.wood, 0, -6.0, sd / 2 + 5.6, -0.05);
    for (const s of [-1, 1]) gb.cyl(0.03, 0.03, 7.2, 4, M.iron, s * 1.3, -3.0, sd / 2 + 4.6, -0.75);
    group.add(gb.mesh());
    // foso y prado
    const moat = new THREE.Mesh(new THREE.BoxGeometry(sw + 12, 0.3, sd + 12), new THREE.MeshStandardMaterial({ color: M.water, roughness: 0.15, metalness: 0.15 }));
    moat.position.y = -6.6;
    group.add(moat);
    const R = Math.max(sw, sd) * 1.5;
    const meadow = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshStandardMaterial({ color: M.meadow, roughness: 1, transparent: true, alphaMap: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, '#fff'); grd.addColorStop(0.7, '#fff'); grd.addColorStop(1, '#000'); g.fillStyle = grd; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })(), depthWrite: false }));
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -6.9;
    meadow.renderOrder = -1;
    group.add(meadow);
    // bosque alrededor
    const fb = new Baker();
    for (let i = 0; i < 160; i++) {
      const a = r() * Math.PI * 2, d = Math.max(sw, sd) * (0.62 + r() * 0.7);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < sw / 2 + 9 && Math.abs(z) < sd / 2 + 9) continue;
      if (Math.abs(x) < 6 && z > 0) continue; // camino de la puerta
      bakeTree(fb, r, x, -6.9, z, 1.2 + r() * 0.9);
    }
    // camino de tierra desde la puerta
    fb.box(3.2, 0.05, Math.max(sw, sd) * 0.9, M.dirt, 0, -6.86, sd / 2 + 8 + Math.max(sw, sd) * 0.45);
    group.add(fb.mesh());
    // bandada de pájaros
    const birds = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const bm = new THREE.Mesh(boxGeo(0.9, 0.05, 0.25), mat(0x2a2522));
      bm.position.set((i % 3) * 1.6 - (i > 2 ? 0.8 : 0), Math.floor(i / 3) * 0.3, -Math.floor(i / 3) * 1.4);
      birds.add(bm);
    }
    group.add(birds);
    const span = Math.max(sw, sd) * 0.8;
    animated.push((dt, t) => {
      const a = t * 0.04;
      birds.position.set(Math.cos(a) * span, 36, Math.sin(a) * span);
      birds.rotation.y = -a;
      birds.children.forEach((c, i) => { c.rotation.x = Math.sin(t * 9 + i) * 0.5; });
    });
  },

  // borde: parapeto de la muralla (con sus almenas encima, ver ground), torres de vigía a media
  // muralla con antorcha y barcas que dan vueltas por el foso. No se puede salir.
  boundary(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    const H = 1.3, T = 0.9;
    const pm = (len) => stoneWallMat(len / 4, H / 2.5);
    for (const [w, d, x, z] of [[sw, T, 0, sd / 2 - T / 2], [sw, T, 0, -sd / 2 + T / 2], [T, sd - 2 * T, sw / 2 - T / 2, 0], [T, sd - 2 * T, -sw / 2 + T / 2, 0]]) {
      const m = new THREE.Mesh(boxGeo(w, H, d), pm(Math.max(w, d)));
      m.position.set(x, H / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
    }
    // torres de vigía cuadradas a lo largo de la muralla
    const b = new Baker();
    const flames = [];
    const towersAt = [];
    const stepX = sw / Math.max(2, Math.round(sw / 70)), stepZ = sd / Math.max(2, Math.round(sd / 70));
    for (let x = -sw / 2 + stepX; x < sw / 2 - 1; x += stepX) towersAt.push([x, sd / 2], [x, -sd / 2]);
    for (let z = -sd / 2 + stepZ; z < sd / 2 - 1; z += stepZ) towersAt.push([sw / 2, z], [-sw / 2, z]);
    for (const [x, z] of towersAt) {
      if (Math.abs(x) < 8 && z > 0) continue; // la puerta principal
      b.box(4.2, 12, 4.2, M.stone[1], x, 0.0, z);
      b.box(4.6, 0.4, 4.6, M.stoneDark, x, 6.2, z);
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
        b.box(0.8, 0.8, 0.5, M.stone[2], x + (k - 1.5) * 1.15, 6.8, z + s * 2.05);
        b.box(0.5, 0.8, 0.8, M.stone[2], x + s * 2.05, 6.8, z + (k - 1.5) * 1.15);
      }
      b.box(0.4, 1.0, 0.1, 0x2a1e16, x, 4.4, z + (z > 0 ? -2.12 : 2.12));
      flames.push([x, 7.6, z]);
      ctx.obstacles?.push({ minX: x - 2.2, maxX: x + 2.2, minZ: z - 2.2, maxZ: z + 2.2, h: 7.2 });
    }
    group.add(b.mesh());
    const im = new THREE.InstancedMesh(coneGeo(0.35, 1.0, 6), neon(M.fire, 3), Math.max(1, flames.length));
    const o = new THREE.Object3D();
    const flick = (t) => flames.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.scale.set(1, 1 + Math.sin(t * 11 + i) * 0.2, 1); o.rotation.y = t + i; o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    flick(0); im.computeBoundingSphere(); group.add(im);
    // barcas por el foso
    const boats = [];
    for (let i = 0; i < 5; i++) {
      const bb = new Baker();
      bb.box(1.2, 0.4, 3.2, M.wood, 0, 0.2, 0); bb.box(1.0, 0.1, 2.8, M.timber, 0, 0.42, 0);
      bb.add(coneGeo(0.6, 0.9, 4), M.wood, 0, 0.2, 1.9, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.5);
      bb.box(0.6, 0.6, 0.4, pick(M.cloth, r), 0, 0.75, -0.4);
      for (const s of [-1, 1]) bb.box(0.06, 0.06, 1.8, M.woodLight, s * 0.9, 0.5, 0.2, 0.3, s * 0.5);
      const g = new THREE.Group(); g.add(bb.mesh()); group.add(g);
      boats.push({ g, s: r() * 4, sp: (0.006 + r() * 0.004) * (i % 2 ? 1 : -1) });
    }
    // el foso es el anillo entre la muralla y su orilla: se recorre como un rectángulo
    const mx = sw / 2 + 3.2, mz = sd / 2 + 3.2, per = 4 * (mx + mz);
    let fr = 0;
    animated.push((dt, t) => {
      if (++fr % 2 === 0) { flick(t); im.instanceMatrix.needsUpdate = true; }
      for (const o2 of boats) {
        o2.s = (o2.s + o2.sp * dt * 60 / per * 40 + 4) % 4;
        const k = o2.s % 1, side = Math.floor(o2.s);
        const p = side === 0 ? [-mx + 2 * mx * k, mz] : side === 1 ? [mx, mz - 2 * mz * k] : side === 2 ? [mx - 2 * mx * k, -mz] : [-mx, -mz + 2 * mz * k];
        const yaw = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][side] + (o2.sp < 0 ? Math.PI : 0);
        o2.g.position.set(p[0], -6.45 + Math.sin(t * 1.5 + o2.s * 9) * 0.05, p[1]);
        o2.g.rotation.y = yaw;
      }
    });
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    for (let k = 0; k <= n; k++) group.add(at(new THREE.Mesh(boxGeo(ROAD, 0.1, D + ROAD), cobbleMat([ROAD / 3, (D + ROAD) / 3])), roadX(k), 0.05, 0));
    for (let k = 0; k <= m; k++) group.add(at(new THREE.Mesh(boxGeo(W + ROAD, 0.1, ROAD), cobbleMat([(W + ROAD) / 3, ROAD / 3])), 0, 0.051, roadZ(k)));
    group.children.forEach((o) => { if (o.isMesh) o.receiveShadow = true; });
    // regueras centrales
    const gut = [];
    for (let k = 0; k <= n; k++) gut.push([roadX(k), 0.104, 0, 0, 1, 1, D + ROAD]);
    for (let k = 0; k <= m; k++) gut.push([0, 0.105, roadZ(k), Math.PI / 2, 1, 1, W + ROAD]);
    group.add(inst(boxGeo(0.35, 0.02, 1), mat(0x5a544a), gut));
  },

  lot(ctx, x, z, residential) {
    const g = ctx.group;
    g.add(at(new THREE.Mesh(boxGeo(LOT + 0.02, 0.24, LOT + 0.02), stoneWallMat(LOT / 6, 0.12)), x, 0.12, z));
    const inner = new THREE.Mesh(boxGeo(LOT - 1.2, 0.265, LOT - 1.2), mat(residential ? M.grassDark : M.grass));
    inner.position.set(x, 0.1325, z);
    inner.receiveShadow = true;
    g.add(inner);
  },

  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ, animated } = ctx;
    const lamps = [], flames = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.6, z = roadZ(b) + ROAD / 2 + 0.6;
      if (x > W / 2 || z > D / 2) continue;
      lamps.push(torch(group, x, z, flames));
    }
    // todas las llamas en una sola malla instanciada que parpadea
    const im = new THREE.InstancedMesh(coneGeo(0.15, 0.5, 6), neon(M.fire, 3), Math.max(1, flames.length));
    im.count = flames.length;
    const o = new THREE.Object3D();
    let fr = 0;
    const flick = (t) => flames.forEach(([x, y, z], i) => {
      const k = 1 + Math.sin(t * 13 + i * 1.7) * 0.15 + Math.sin(t * 23 + i) * 0.1;
      o.position.set(x, y, z); o.rotation.set(0, t * 2 + i, 0); o.scale.set(1, k, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    flick(0);
    im.computeBoundingSphere();
    group.add(im);
    animated.push((dt, t) => { if (++fr % 2 === 0) { flick(t); im.instanceMatrix.needsUpdate = true; } });
    return lamps;
  },

  // cabaña de entramado con tejado de paja
  house(r) {
    const g = new THREE.Group();
    const b = new Baker();
    const plaster = pick(M.plaster, r), thatch = pick(M.thatch, r);
    const w = 4.6, d = 3.8, h = 2.6;
    b.box(w + 0.3, 0.4, d + 0.3, M.stone[1], 0, 0.2, 0);
    b.box(w, h, d, plaster, 0, 0.4 + h / 2, 0);
    // vigas del entramado
    for (const s of [-1, 1]) {
      for (const x of [-w / 2, -w / 6, w / 6, w / 2]) b.box(0.16, h, 0.06, M.timber, x * 0.98, 0.4 + h / 2, s * (d / 2 + 0.03));
      b.box(w, 0.16, 0.06, M.timber, 0, 0.4 + h * 0.5, s * (d / 2 + 0.03));
      b.box(w, 0.16, 0.06, M.timber, 0, 0.4 + h - 0.08, s * (d / 2 + 0.03));
      b.box(0.1, h * 0.55, 0.06, M.timber, s * w / 3, 0.4 + h * 0.75, d / 2 + 0.03, 0, 0, s * 0.7);
      for (const z of [-d / 2, 0, d / 2]) b.box(0.06, h, 0.16, M.timber, s * (w / 2 + 0.03), 0.4 + h / 2, z * 0.98);
    }
    // tejado de paja grueso
    const pitch = 0.78, half = d / 2 + 0.5, slab = half / Math.cos(pitch);
    for (const s of [-1, 1]) b.box(w + 0.7, 0.45, slab, thatch, 0, 0.4 + h + Math.sin(pitch) * slab / 2 - 0.05, s * (half / 2), s * pitch);
    const Hr = Math.tan(pitch) * d / 2;
    b.add(prismGeo(), plaster, 0, 0.4 + h + Hr / 3, 0, -Math.PI / 2, 0, Math.PI / 2, d / 2 / 0.866, w, Hr / 1.5);
    b.box(w + 0.75, 0.3, 0.5, 0xa8823e, 0, 0.4 + h + Math.tan(pitch) * half - 0.1, 0);
    b.box(0.7, 2.2, 0.7, M.stone[3], -w / 3, 0.4 + h + 1.2, -0.5);
    // puerta, escalón, banco, leña y huerto
    b.box(1.0, 1.85, 0.12, M.wood, 0, 0.4 + 0.92, d / 2 + 0.05);
    b.box(1.2, 0.08, 0.14, M.timber, 0, 0.4 + 1.9, d / 2 + 0.06);
    b.box(1.4, 0.2, 0.7, M.stone[0], 0, 0.3, d / 2 + 0.4);
    b.box(1.0, 0.04, 1.6, M.dirt, 0, 0.27, d / 2 + 1.6);
    for (let i = 0; i < 3; i++) b.cyl(0.12, 0.12, 1.2, 6, M.woodLight, w / 2 + 0.35, 0.55 + i * 0.22, -0.4 + (i % 2) * 0.2, 0, 0, Math.PI / 2);
    for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) b.box(0.08, 0.55, 0.08, M.timber, i * 0.55, 0.45, d / 2 + 2.4);
    for (const s of [-1, 1]) b.box(2.4, 0.06, 0.05, M.timber, s * 1.95, 0.6, d / 2 + 2.4);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) b.add(icoGeo(0.2, 0), i === 1 ? 0xd94a2f : 0x6e9e45, -w / 2 + 0.4 + k * 0.4, 0.4, d / 2 + 1.0 + i * 0.45);
    if (r() < 0.6) bakeTree(b, r, w / 2 + 0.8, 0.2, -d / 2 - 0.3, 0.75);
    g.add(b.mesh());
    const winMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.5, emissive: 0xffb057, emissiveIntensity: 0 });
    for (const [x, z, ry] of [[-1.4, d / 2 + 0.06, 0], [1.4, d / 2 + 0.06, 0], [-1.1, -d / 2 - 0.06, Math.PI], [1.1, -d / 2 - 0.06, Math.PI], [w / 2 + 0.06, 0.6, Math.PI / 2]]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.65), winMat);
      win.position.set(x, 1.85, z);
      win.rotation.y = ry;
      g.add(win);
    }
    return { group: g, winMat, residents: new Set() };
  },

  vehicle: (r) => horseRider(r),
  facility: createFacility,
  tree: (r, s = 1) => { const b = new Baker(); bakeTree(b, r, 0, 0, 0, s); const g = new THREE.Group(); g.add(b.mesh()); return g; },

  decorateLot(group, lot, W, r) {
    const g = new THREE.Group();
    g.position.set(lot.x, 0.26, lot.z);
    const b = new Baker();
    const free = (LOT - 1.2) / 2;
    const pathLen = free - W / 2;
    if (pathLen > 0.2) {
      const p = new THREE.Mesh(boxGeo(2.4, 0.04, pathLen + 0.6), cobbleMat([1, (pathLen + 0.6) / 3]));
      p.position.set(0, 0.02, W / 2 + (pathLen + 0.6) / 2);
      g.add(p);
    }
    if (pathLen >= 1.6) {
      const o = W / 2 + pathLen / 2;
      for (let i = 0; i < 10; i++) {
        const side = Math.floor(r() * 4);
        const t = (r() - 0.5) * (LOT - 4);
        const x = side < 2 ? t : (side === 2 ? -o : o);
        const z = side >= 2 ? t : (side === 0 ? -o : o);
        if (side === 1 && x > -2.4 && x < Math.max(3.7, W / 2 - 1.8) + 2.2) continue; // ni en la entrada ni tapando el cartel
        const k = r(), s = Math.min(1, pathLen / 3);
        if (k < 0.4) bakeTree(b, r, x, 0, z, 0.9 * s + 0.2);
        else if (k < 0.6) bakeBarrel(b, x, 0, z, s);
        else if (k < 0.8) bakeCrate(b, x, 0, z, s, r());
        else bakeHay(b, x, 0, z, s);
      }
      // poste para atar caballos junto a la entrada
      b.box(0.12, 1.0, 0.12, M.timber, -2.2, 0.5, W / 2 + 1.2);
      b.box(0.12, 1.0, 0.12, M.timber, -3.8, 0.5, W / 2 + 1.2);
      b.box(1.8, 0.1, 0.1, M.timber, -3.0, 0.95, W / 2 + 1.2);
    }
    if (b.parts.length) g.add(b.mesh());
    group.add(g);
    return g;
  },

  // torre del homenaje de piedra
  tower({ shell, W, floors, accent, r, FLOOR_H }) {
    const facade = pick(M.stone, r);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 0.5, emissive: 0xffb057, emissiveIntensity: 0.45 });
    const wm = stoneWallMat(W / 5, FLOOR_H / 3, facade);
    const b = new Baker();
    b.box(W + 1.0, 0.3, W + 1.0, M.stoneDark, 0, 0.15, 0);
    for (let f = 0; f < floors; f++) {
      const y0 = 0.3 + f * FLOOR_H;
      shell.add(at(new THREE.Mesh(boxGeo(W, FLOOR_H, W), wm), 0, y0 + FLOOR_H / 2, 0));
      if (f % 2 === 1 || f === floors - 1) b.box(W + 0.24, 0.18, W + 0.24, M.stoneDark, 0, y0 + FLOOR_H, 0);
      if (f > 0) {
        // saeteras con luz cálida
        const nW = Math.max(2, Math.floor(W / 2.4)), step = W / nW;
        for (let i = 0; i < nW; i++) {
          const p = -W / 2 + step * (i + 0.5);
          for (const [x, z, ry] of [[p, W / 2 + 0.02, 0], [p, -W / 2 - 0.02, Math.PI], [W / 2 + 0.02, p, Math.PI / 2], [-W / 2 - 0.02, p, -Math.PI / 2]]) {
            const s = new THREE.Mesh(new THREE.PlaneGeometry(0.42, FLOOR_H * 0.5), winMat);
            s.position.set(x, y0 + FLOOR_H * 0.5, z);
            s.rotation.y = ry;
            shell.add(s);
          }
        }
      }
    }
    const shellH = floors * FLOOR_H;
    if (floors > 0) {
      // contrafuertes en las esquinas
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.9, shellH, 0.9, M.stoneDark, sx * (W / 2), 0.3 + shellH / 2, sz * (W / 2));
      // portalón en arco
      b.box(2.2, 2.0, 0.14, M.wood, 0, 0.3 + 1.0, W / 2 + 0.06);
      b.cyl(1.1, 1.1, 0.14, 12, M.wood, 0, 0.3 + 2.0, W / 2 + 0.06, Math.PI / 2);
      b.cyl(1.35, 1.35, 0.2, 12, M.stoneDark, 0, 0.3 + 2.0, W / 2 + 0.03, Math.PI / 2);
      for (const s of [-1, 1]) b.box(0.3, 2.0, 0.24, M.stoneDark, s * 1.25, 0.3 + 1.0, W / 2 + 0.08);
      // estandarte del color del proyecto y antorchas en la puerta
      const banH = Math.min(shellH - 1, 5);
      if (banH > 1.5) {
        b.box(1.6, banH, 0.05, accent, 0, 0.3 + shellH - banH / 2 - 0.4, W / 2 + 0.06);
        b.box(1.8, 0.1, 0.12, M.timber, 0, 0.3 + shellH - 0.35, W / 2 + 0.1);
        b.add(coneGeo(0.8, 0.7, 3), accent, 0, 0.3 + shellH - banH - 0.6, W / 2 + 0.06, Math.PI, 0, 0, 1, 1, 0.06);
        b.add(icoGeo(0.35, 0), 0xf2d64b, 0, 0.3 + shellH - banH / 2 - 0.2, W / 2 + 0.1);
      }
      for (const s of [-1, 1]) b.box(0.1, 0.5, 0.3, M.iron, s * 1.7, 0.3 + 2.0, W / 2 + 0.25);
    }
    if (b.parts.length) shell.add(b.mesh());
    if (floors > 0) for (const s of [-1, 1]) {
      const f = new THREE.Mesh(coneGeo(0.12, 0.4, 5), neon(M.fire, 3));
      f.position.set(s * 1.7, 0.3 + 2.5, W / 2 + 0.3);
      shell.add(f);
    }
    return { facade, lit: [winMat] };
  },

  glass: { color: 0xd9b46a, opacity: 0.3, emissive: 0x6a4a1a },
  officeWall(len, { OFFICE_H, WALL_T, facade, glassMat }) {
    const g = new THREE.Group();
    const low = 1.0, top = 0.5;
    g.add(at(new THREE.Mesh(boxGeo(len, low, WALL_T), stoneWallMat(len / 5, 0.3, facade)), 0, low / 2, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 1.4));
    for (let i = 1; i < nMul; i++) g.add(at(new THREE.Mesh(boxGeo(0.16, OFFICE_H - low - top, 0.16), mat(M.timber)), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(new THREE.Mesh(boxGeo(len, 0.08, 0.1), mat(M.iron)), 0, glass.position.y, 0));
    g.add(at(new THREE.Mesh(boxGeo(len, top, WALL_T + 0.04), mat(M.timber)), 0, OFFICE_H - top / 2, 0));
    return g;
  },

  // la tapa es el adarve: losas, almenas, trampilla y mástil con la bandera del proyecto
  roof(lid, { W, r, accent }) {
    const b = new Baker();
    b.box(W + 0.3, 0.4, W + 0.3, M.stoneDark, 0, 0.2, 0);
    b.box(W - 0.4, 0.04, W - 0.4, 0x9c9282, 0, 0.42, 0);
    const n = Math.max(3, Math.round(W / 1.5));
    for (let i = 0; i < n; i++) {
      const p = -W / 2 + (W / (n - 1)) * i;
      for (const [x, z] of [[p, W / 2], [p, -W / 2], [W / 2, p], [-W / 2, p]]) b.box(0.75, 0.9, 0.75, M.stone[2], x, 0.85, z);
    }
    for (const [x, z] of [[0, W / 2], [0, -W / 2], [W / 2, 0], [-W / 2, 0]]) b.box(x ? 0.4 : W + 0.3, 0.35, x ? W + 0.3 : 0.4, M.stone[2], x, 0.55, z);
    b.box(1.4, 0.12, 1.4, M.wood, W / 4, 0.48, W / 4);
    b.box(1.5, 0.06, 0.12, M.iron, W / 4, 0.56, W / 4);
    if (r() < 0.6) { bakeBarrel(b, -W / 4, 0.42, W / 4, 0.8); bakeCrate(b, -W / 4 + 0.9, 0.42, W / 4 + 0.2, 0.7); }
    // mástil y bandera
    b.cyl(0.07, 0.09, 4.5, 6, M.timber, W / 4, 2.65, -W / 4);
    b.box(1.8, 1.1, 0.05, accent, W / 4 + 0.95, 4.3, -W / 4);
    b.add(icoGeo(0.14, 0), 0xf2d64b, W / 4, 4.95, -W / 4);
    lid.add(b.mesh());
    return new THREE.Vector3(-W / 2 + 0.9, 1.6, W / 2 - 0.9);
  },
};
