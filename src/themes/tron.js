// "Tron grid" style: a black world drawn with light. Streets are lanes of cyan and orange, the ground is a
// grid, buildings are dark glass towers with a neon ring on every floor, agents' houses are program cubes,
// the vehicles are light cycles and the edge of the city is a force field. Night all the time.
import * as THREE from 'three';
import { mat, neon, neonBox, neonFrame, rng, pick, at } from '../kit.js';
import { boxGeo, cylGeo, icoGeo, inst } from './urban/parts.js';
import { say } from '../i18n.js';

const LOT = 22, ROAD = 6;
const CYAN = 0x38e1ff, ORANGE = 0xff8a1f, MAGENTA = 0xff2e9a;
const LANES = [CYAN, ORANGE, MAGENTA];
const VOID = 0x03070d, PANEL = 0x0a1422, PILLAR = 0x1a2433;

// grid texture for the ground: one dark tile with a faint line on its edges
let gridTex = null;
function gridTexture() {
  if (gridTex) return gridTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#05090f';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#0f5e74';
  g.lineWidth = 4;
  g.strokeRect(0, 0, 256, 256);
  gridTex = new THREE.CanvasTexture(c);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.colorSpace = THREE.SRGBColorSpace;
  gridTex.anisotropy = 8;
  return gridTex;
}
function gridMat(repeat) {
  const t = gridTexture().clone();
  t.needsUpdate = true;
  t.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ map: t, emissive: 0x0b3442, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.8, metalness: 0.1 });
}
let _grid = null;

// Tron sky: a striped sun over the horizon and a field of stars
function createTronSky() {
  const group = new THREE.Group();
  group.position.z = -4500;
  const r = rng(42);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#ffe36b');
  grd.addColorStop(0.55, '#ff8a1f');
  grd.addColorStop(1, '#ff2e9a');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(128, 128, 120, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'destination-out'; // the horizontal cuts of the sun
  for (let y = 150; y < 256; y += 14) g.fillRect(0, y, 256, 3 + (y - 150) / 30);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  sun.position.set(0, 60, 0);
  sun.scale.set(260, 260, 1);
  group.add(sun);
  const pos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    pos[i * 3] = (r() - 0.5) * 1120;
    pos[i * 3 + 1] = r() * 380 - 60;
    pos[i * 3 + 2] = 0;
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  group.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0x9fe9ff, size: 1.8, transparent: true, opacity: 0.8, depthWrite: false, fog: false })));
  return { group, clouds: [], bands: [], update() {} };
}

export default {
  id: 'tron',
  name: say('Tron grid'),
  icon: 'zap',
  css: 'radial-gradient(ellipse at 50% 110%, #07283a 0%, #02060c 55%, #000 100%)',
  lights: { hemi: [0x3a6a8a, 0x02060a, 0.3], rim: [CYAN, 0.6], sun: [0x88ccff, 0.5], exposure: 0.8 },
  bloom: [0.9, 0.45, 0.55], // high threshold: only the neon (intensity above 1) glows, the dark things do not
  fog: [VOID, 260, 900],
  backdrop: createTronSky,
  vehicleY: 0.12,
  hover: false,
  vehicleSpeed: 12,
  accents: [CYAN, ORANGE, MAGENTA, 0x7cff6b, 0xffe14d, 0x9b8cff, 0x4dffd2, 0xff5c7a],

  ground(ctx) {
    const { group, sw, sd } = ctx;
    // the grid island: a dark slab with the grid on top and a neon rim
    _grid ||= gridMat(sw / LOT);
    const slab = new THREE.Mesh(boxGeo(sw, 1.2, sd), [mat(VOID), mat(VOID), _grid, mat(VOID), mat(VOID), mat(VOID)]);
    slab.position.y = -0.6;
    slab.receiveShadow = true;
    group.add(slab);
    const rim = neonFrame(sw, sd, CYAN, 1.5, 0.22);
    rim.position.y = 0.02;
    group.add(rim);
    // the void around it: a dark floor that the fog swallows
    const void_ = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), mat(VOID));
    void_.rotation.x = -Math.PI / 2;
    void_.position.y = -3;
    group.add(void_);
  },

  // edge of the city: a force field, a transparent wall with a neon crest. There is no way out.
  boundary(ctx) {
    const { group, sw, sd, obstacles } = ctx;
    const hx = sw / 2, hz = sd / 2, H = 6;
    const field = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, fog: false });
    for (const [w, d, x, z] of [[sw, 0.3, 0, hz], [sw, 0.3, 0, -hz], [0.3, sd, hx, 0], [0.3, sd, -hx, 0]]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(w, d), H), field);
      wall.position.set(x, H / 2, z);
      if (w < d) wall.rotation.y = Math.PI / 2;
      group.add(wall);
      const crest = neonBox(w, 0.14, d, CYAN, 2.2);
      crest.position.set(x, H, z);
      group.add(crest);
      // play mode: the field stops the cars and the people
      obstacles.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h: H });
    }
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ, lotX, lotZ } = ctx;
    const asphalt = mat(0x070c15, { roughness: 0.35, metalness: 0.3 });
    for (let k = 0; k <= n; k++) group.add(at(new THREE.Mesh(boxGeo(ROAD, 0.1, D + ROAD), asphalt), roadX(k), 0.05, 0));
    for (let k = 0; k <= m; k++) group.add(at(new THREE.Mesh(boxGeo(W + ROAD, 0.1, ROAD), asphalt), 0, 0.051, roadZ(k)));
    // cyan light lanes on the edges, orange dashes down the middle
    const edges = [], dashes = [];
    for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) {
      for (const s of [-1, 1]) edges.push([roadX(k) + s * (ROAD / 2 - 0.3), 0.112, lotZ(j), 0, 1, 1, LOT - 5]);
      for (let s = -LOT / 2 + 3.4; s <= LOT / 2 - 3.4; s += 2.6) dashes.push([roadX(k), 0.113, lotZ(j) + s, 0]);
    }
    for (let k = 0; k <= m; k++) for (let i = 0; i < n; i++) {
      for (const s of [-1, 1]) edges.push([lotX(i), 0.112, roadZ(k) + s * (ROAD / 2 - 0.3), Math.PI / 2, 1, 1, LOT - 5]);
      for (let s = -LOT / 2 + 3.4; s <= LOT / 2 - 3.4; s += 2.6) dashes.push([lotX(i) + s, 0.113, roadZ(k), Math.PI / 2]);
    }
    group.add(inst(boxGeo(0.12, 0.02, 1), neon(CYAN, 1.8), edges));
    group.add(inst(boxGeo(0.16, 0.02, 1.3), neon(ORANGE, 1.6), dashes));
  },

  lot(ctx, x, z, residential) {
    const g = ctx.group;
    const pad = new THREE.Mesh(boxGeo(LOT - 0.3, 0.26, LOT - 0.3), mat(PANEL));
    pad.position.set(x, 0.13, z);
    pad.receiveShadow = true;
    g.add(pad);
    const frame = neonFrame(LOT - 0.3, LOT - 0.3, residential ? ORANGE : CYAN, 0.9, 0.07);
    frame.position.set(x, 0.27, z);
    g.add(frame);
  },

  // light pillars at the corners, with a glowing cap. The crossings the campus swallowed have none.
  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    const poles = [], caps = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.55, z = roadZ(b) + ROAD / 2 + 0.55;
      if (x > W / 2 || z > D / 2 || ctx.skipNode?.(a, b)) continue;
      poles.push([x, 0.26 + 1.6, z]);
      caps.push([x, 0.26 + 3.3, z, Math.PI / 4]);
    }
    group.add(inst(cylGeo(0.07, 0.09, 3.2, 6), mat(PILLAR), poles));
    group.add(inst(boxGeo(0.5, 0.18, 0.5), neon(CYAN, 2.4), caps));
    return [];
  },

  // an agent's house: a program cube with neon frames at the roof and the floor
  house(r) {
    const g = new THREE.Group();
    const color = pick(LANES, r);
    const w = 4.6, d = 4.0, h = 2.6;
    const body = new THREE.Mesh(boxGeo(w, h, d), mat(PANEL));
    body.position.y = 0.3 + h / 2;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    for (const y of [0.3, 0.3 + h]) {
      const f = neonFrame(w + 0.2, d + 0.2, color, 1.8, 0.08);
      f.position.y = y;
      g.add(f);
    }
    // door on the +z side
    const door = neonBox(1.0, 1.9, 0.1, color, 1.1);
    door.position.set(0, 0.3 + 0.95, d / 2 + 0.06);
    g.add(door);
    // antenna with a beacon
    const pole = new THREE.Mesh(cylGeo(0.05, 0.05, 1.6, 6), mat(PILLAR));
    pole.position.set(w / 3, 0.3 + h + 0.8, -d / 3);
    g.add(pole);
    const beacon = new THREE.Mesh(icoGeo(0.16, 0), neon(color, 3));
    beacon.position.set(w / 3, 0.3 + h + 1.7, -d / 3);
    g.add(beacon);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x06121c, roughness: 0.2, metalness: 0.4, emissive: color, emissiveIntensity: 0 });
    for (const [x, z, ry] of [[-1.3, d / 2 + 0.02, 0], [1.3, d / 2 + 0.02, 0], [-1.2, -d / 2 - 0.02, Math.PI], [1.2, -d / 2 - 0.02, Math.PI], [w / 2 + 0.02, 0, Math.PI / 2], [-w / 2 - 0.02, 0, -Math.PI / 2]]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.85), winMat);
      win.position.set(x, 1.6, z);
      win.rotation.y = ry;
      g.add(win);
    }
    return { group: g, winMat, residents: new Set() };
  },

  // a light cycle, facing +z: a dark body with two neon wheels and a light stripe on each side
  vehicle(r) {
    const g = new THREE.Group();
    const color = pick(LANES, r);
    const body = new THREE.Mesh(boxGeo(0.8, 0.5, 2.6), mat(0x0b121c));
    body.position.set(0, 0.6, 0.1);
    g.add(body);
    const fairing = new THREE.Mesh(boxGeo(0.9, 0.35, 1.4), mat(PANEL));
    fairing.position.set(0, 0.98, -0.25);
    g.add(fairing);
    for (const s of [-1, 1]) {
      const stripe = neonBox(0.08, 0.12, 2.8, color, 2.4);
      stripe.position.set(s * 0.42, 0.7, 0.1);
      g.add(stripe);
    }
    for (const z of [1.1, -1.0]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 24), neon(color, 2.0));
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(0, 0.62, z);
      g.add(wheel);
    }
    return g;
  },

  // the data pool: a glowing disc with rings and a crystal that turns above it
  facility(lot, r, idx, animated) {
    const g = new THREE.Group();
    const color = pick(LANES, r);
    const disc = new THREE.Mesh(cylGeo(7, 7, 0.4, 48), mat(PANEL));
    disc.position.y = 0.2;
    g.add(disc);
    for (const [R, y] of [[6.4, 0.45], [3.6, 0.5]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.12, 8, 64), neon(color, 2.2));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    const core = new THREE.Mesh(icoGeo(1.2, 0), neon(color, 1.6));
    core.position.y = 2.6;
    g.add(core);
    animated.push((dt, t) => {
      core.rotation.y = t * 0.8;
      core.position.y = 2.6 + Math.sin(t * 1.5) * 0.25;
    });
    return g;
  },

  // a tree of light: a dark trunk and a wireframe crown
  tree(r, s = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(cylGeo(0.12, 0.18, 1.8, 6), mat(PILLAR));
    trunk.position.y = 0.9;
    g.add(trunk);
    const crown = new THREE.LineSegments(new THREE.WireframeGeometry(icoGeo(1.4, 1)), new THREE.LineBasicMaterial({ color: pick(LANES, r) }));
    crown.position.y = 2.6;
    g.add(crown);
    g.scale.setScalar(s);
    return g;
  },

  // dark glass floors with a neon ring on each floor line and a window band on every face
  tower({ shell, W, floors, r, FLOOR_H }) {
    const body = mat(0x070d18, { metalness: 0.6, roughness: 0.3 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0x0a2a3a, roughness: 0.15, metalness: 0.6, emissive: CYAN, emissiveIntensity: 0.12 });
    const H = floors * FLOOR_H;
    if (floors > 0) shell.add(at(new THREE.Mesh(boxGeo(W, H, W), body), 0, 0.3 + H / 2, 0));
    const bands = [], rings = [];
    const e = W / 2 + 0.03;
    for (let f = 0; f < floors; f++) {
      const y = 0.3 + f * FLOOR_H;
      const mid = y + FLOOR_H * 0.5;
      if (f > 0) {
        bands.push([0, mid, e, 0, W - 0.6, FLOOR_H * 0.5, 0.06], [0, mid, -e, 0, W - 0.6, FLOOR_H * 0.5, 0.06]);
        bands.push([e, mid, 0, 0, 0.06, FLOOR_H * 0.5, W - 0.6], [-e, mid, 0, 0, 0.06, FLOOR_H * 0.5, W - 0.6]);
      }
      const ry = y + FLOOR_H;
      const k = W / 2 + 0.04;
      rings.push([0, ry, k, 0, W + 0.1, 0.07, 0.07], [0, ry, -k, 0, W + 0.1, 0.07, 0.07], [k, ry, 0, 0, 0.07, 0.07, W + 0.1], [-k, ry, 0, 0, 0.07, 0.07, W + 0.1]);
    }
    if (bands.length) shell.add(inst(boxGeo(1, 1, 1), winMat, bands));
    if (rings.length) shell.add(inst(boxGeo(1, 1, 1), neon(pick(LANES, r), 1.6), rings));
    return { facade: body, lit: [winMat] };
  },

  glass: { color: 0x66e6ff, opacity: 0.16, emissive: 0x00404f },

  // a stretch of the HQ facade: glass between two neon crests, with thin dark posts
  officeWall(len, { OFFICE_H, WALL_T, glassMat }) {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(boxGeo(len, OFFICE_H - 0.4, 0.06), glassMat);
    glass.position.y = 0.2 + (OFFICE_H - 0.4) / 2;
    g.add(glass);
    for (const y of [0.2, OFFICE_H]) g.add(at(neonBox(len, 0.12, WALL_T, CYAN, 1.8), 0, y, 0));
    const nPost = Math.max(2, Math.floor(len / 1.8));
    const posts = [];
    for (let i = 0; i <= nPost; i++) posts.push([-len / 2 + (len / nPost) * i, OFFICE_H / 2, 0]);
    g.add(inst(boxGeo(0.1, OFFICE_H, 0.14), mat(PILLAR), posts));
    return g;
  },

  // rooftop: a dark deck with a neon rim, an antenna with a beacon and a couple of machines
  roof(lid, { W, r }) {
    const deck = new THREE.Mesh(boxGeo(W + 0.3, 0.36, W + 0.3), mat(PANEL));
    deck.position.y = 0.18;
    deck.receiveShadow = true;
    lid.add(deck);
    const rim = neonFrame(W + 0.3, W + 0.3, CYAN, 1.4, 0.08);
    rim.position.y = 0.4;
    lid.add(rim);
    const pole = new THREE.Mesh(cylGeo(0.05, 0.05, 2.2, 6), mat(PILLAR));
    pole.position.set(W / 3, 1.46, -W / 3);
    lid.add(pole);
    const beacon = new THREE.Mesh(icoGeo(0.18, 0), neon(ORANGE, 3));
    beacon.position.set(W / 3, 2.6, -W / 3);
    lid.add(beacon);
    if (r() < 0.6) {
      const unit = new THREE.Mesh(boxGeo(2, 1.2, 2), mat(PILLAR));
      unit.position.set(-W / 4, 0.96, W / 4);
      lid.add(unit);
    }
    return new THREE.Vector3(-W / 2 + 0.9, 1.25, W / 2 - 0.9);
  },
};
