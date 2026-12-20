// Un edificio por proyecto. Plantas macizas abajo, la oficina arriba
// y una tapa con bisagra que se abre como la de una caja.
import * as THREE from 'three';
import { COLORS, mat, box, cyl, at, rng, hash, pick, tween, ease } from './kit.js';

export const FLOOR_H = 2.6;
export const OFFICE_H = 3.0;
const WALL_T = 0.22;

// texturas de pantalla compartidas por estado
const screenMats = {};
function screenMaterial(status) {
  if (screenMats[status]) return screenMats[status];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  const col = '#' + COLORS.status[status].toString(16).padStart(6, '0');
  g.fillStyle = '#121826';
  g.fillRect(0, 0, 128, 80);
  if (status === 'working') {
    const r = rng(7);
    const cols = ['#7dd3fc', '#c4b5fd', '#86efac', '#fda4af', '#fde68a'];
    for (let y = 8; y < 76; y += 8) {
      let x = 8 + Math.floor(r() * 3) * 8;
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const w = 10 + r() * 30;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(x, y, w, 4);
        x += w + 6;
      }
    }
  } else if (status === 'help' || status === 'done') {
    g.fillStyle = col;
    g.beginPath(); g.arc(64, 40, 24, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 34px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(status === 'help' ? '!' : '✓', 64, 42);
  } else {
    g.fillStyle = '#1f2a3d';
    g.fillRect(0, 0, 128, 80);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  screenMats[status] = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return screenMats[status];
}

// hinge: borde de la tapa que hace de bisagra según el giro de cámara (0..3)
const HINGE = ['-z', '-x', '+z', '+x'];
export const FRONT = [['+x', '+z'], ['+x', '-z'], ['-x', '-z'], ['-x', '+z']];

// Una mesa por agente, en parejas enfrentadas. El ancho del edificio sale de ahí;
// la altura, de las líneas de código.
const COL_W = 1.75, PAIR_D = 3.6;
function deskGrid(agentCount) {
  const pairs = Math.ceil(agentCount / 2);
  const cols = pairs ? Math.ceil(Math.sqrt(pairs * (PAIR_D / COL_W))) : 0;
  const rows = pairs ? Math.ceil(pairs / cols) : 0;
  return { pairs, cols, rows };
}
export function buildingSize(agentCount) {
  const { cols, rows } = deskGrid(agentCount);
  const inner = Math.max(10, 3.7 + cols * COL_W + 0.8, 2.6 + rows * PAIR_D + 0.6);
  return Math.min(20, inner + 0.44);
}

export function createBuilding(project, agentCount) {
  const r = rng(hash(project.id));
  const W = buildingSize(agentCount);
  const floors = project.floors ?? project.tier - 1; // plantas macizas = tamaño del código
  const facade = pick(COLORS.facades, r);
  const roofCol = pick(COLORS.roofs, r);
  const group = new THREE.Group();
  group.userData.projectId = project.id;

  // --- plantas macizas con ventanas ---
  const shell = new THREE.Group();
  group.add(shell);
  const windowsLit = [];
  const winMat = new THREE.MeshStandardMaterial({ color: COLORS.glass, flatShading: true, roughness: 0.2, metalness: 0.1, emissive: 0xffd58a, emissiveIntensity: 0 });
  windowsLit.push(winMat);
  const base = at(box(W + 0.4, 0.3, W + 0.4, 0xd8d2c6), 0, 0.15, 0);
  shell.add(base);
  for (let f = 0; f < floors; f++) {
    const y0 = 0.3 + f * FLOOR_H;
    shell.add(at(box(W, FLOOR_H, W, facade), 0, y0 + FLOOR_H / 2, 0));
    shell.add(at(box(W + 0.16, 0.14, W + 0.16, 0xfaf7f0), 0, y0 + FLOOR_H, 0));
    // ventanas en las cuatro caras
    const nWin = Math.max(2, Math.floor(W / 2.2));
    const step = W / nWin;
    for (let i = 0; i < nWin; i++) {
      const p = -W / 2 + step * (i + 0.5);
      const wy = y0 + FLOOR_H * 0.55;
      if (f === 0 && Math.abs(p) < 1.4) continue; // hueco de la puerta
      const ww = step * 0.62, wh = FLOOR_H * 0.48;
      const a = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.08), winMat); a.position.set(p, wy, W / 2 + 0.02);
      const b = a.clone(); b.position.z = -W / 2 - 0.02;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, wh, ww), winMat); c.position.set(W / 2 + 0.02, wy, p);
      const d = c.clone(); d.position.x = -W / 2 - 0.02;
      shell.add(a, b, c, d);
    }
  }
  // puerta de entrada (cara +z)
  const doorY = 0.3;
  if (floors > 0) {
    shell.add(at(box(1.8, 2.1, 0.12, 0x5b6b7f), 0, doorY + 1.05, W / 2 + 0.04));
    shell.add(at(box(2.6, 0.14, 1.2, roofCol), 0, doorY + 2.3, W / 2 + 0.55));
  }

  // --- planta de oficina ---
  const officeY = 0.3 + floors * FLOOR_H;
  const office = new THREE.Group();
  office.position.y = officeY;
  group.add(office);
  office.add(at(box(W, 0.12, W, COLORS.floor), 0, 0.06, 0));

  // paredes: cada una es un grupo que se puede bajar (corte tipo maqueta)
  const walls = {};
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe3f5, transparent: true, opacity: 0.45, roughness: 0.1, emissive: 0xffd58a, emissiveIntensity: 0 });
  windowsLit.push(glassMat);
  const mkWall = (len) => {
    const g = new THREE.Group();
    const low = 0.95, top = 0.45;
    g.add(at(box(len, low, WALL_T, facade), 0, low / 2, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 2));
    for (let i = 1; i < nMul; i++) g.add(at(box(0.12, OFFICE_H - low - top, 0.16, 0xfaf7f0), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(box(len, top, WALL_T, facade), 0, OFFICE_H - top / 2, 0));
    return g;
  };
  walls['+z'] = mkWall(W); walls['+z'].position.set(0, 0.12, W / 2 - WALL_T / 2);
  walls['-z'] = mkWall(W); walls['-z'].position.set(0, 0.12, -W / 2 + WALL_T / 2);
  walls['+x'] = mkWall(W); walls['+x'].rotation.y = Math.PI / 2; walls['+x'].position.set(W / 2 - WALL_T / 2, 0.12, 0);
  walls['-x'] = mkWall(W); walls['-x'].rotation.y = Math.PI / 2; walls['-x'].position.set(-W / 2 + WALL_T / 2, 0.12, 0);
  for (const w of Object.values(walls)) office.add(w);

  // --- interior ---
  const interior = new THREE.Group();
  interior.position.y = 0.12;
  office.add(interior);
  const inner = W - 2 * WALL_T;
  const half = inner / 2;

  // alfombra de la zona de trabajo
  const loungeW = 3.4;
  const deskX0 = -half + loungeW + 0.3, deskX1 = half - 0.4;
  const deskZ0 = -half + 2.2, deskZ1 = half - 0.4;
  interior.add(at(box(deskX1 - deskX0 + 0.4, 0.03, deskZ1 - deskZ0 + 0.3, COLORS.carpet), (deskX0 + deskX1) / 2, 0.015, (deskZ0 + deskZ1) / 2));

  // ascensor en la pared del fondo
  const elevX = (deskX0 + deskX1) / 2;
  interior.add(at(box(1.8, 2.3, 0.1, 0xd9dde3), elevX, 1.15, -half + 0.06));
  interior.add(at(box(0.7, 2.0, 0.06, COLORS.metal, { metalness: 0.5, roughness: 0.35 }), elevX - 0.37, 1.0, -half + 0.13));
  interior.add(at(box(0.7, 2.0, 0.06, COLORS.metal, { metalness: 0.5, roughness: 0.35 }), elevX + 0.37, 1.0, -half + 0.13));
  interior.add(at(box(0.5, 0.18, 0.05, 0x22c55e, { emissive: 0x22c55e, emissiveIntensity: 0.8 }), elevX, 2.2, -half + 0.14));
  const elevatorPoint = new THREE.Vector3(elevX, 0, -half + 0.9);

  // rincón del café (fondo izquierda)
  const cx = -half + 0.45;
  interior.add(at(box(0.8, 0.95, 2.6, COLORS.white), cx, 0.475, -half + 1.6));
  interior.add(at(box(0.84, 0.06, 2.64, COLORS.woodDark), cx, 0.98, -half + 1.6));
  interior.add(at(box(0.45, 0.55, 0.4, COLORS.dark), cx, 1.28, -half + 0.75)); // cafetera
  interior.add(at(box(0.3, 0.06, 0.2, 0xd97757, { emissive: 0xd97757, emissiveIntensity: 0.6 }), cx + 0.2, 1.4, -half + 0.75));
  for (let i = 0; i < 3; i++) interior.add(at(cyl(0.06, 0.05, 0.12, 8, COLORS.white), cx, 1.07, -half + 1.4 + i * 0.25));
  interior.add(at(box(0.6, 1.8, 0.6, 0xe5e7eb), cx + 0.05, 0.9, -half + 3.3)); // nevera
  // mesa alta y taburetes
  interior.add(at(cyl(0.45, 0.45, 0.06, 10, COLORS.wood), cx + 1.6, 1.05, -half + 1.6));
  interior.add(at(cyl(0.06, 0.06, 1.02, 6, COLORS.dark), cx + 1.6, 0.52, -half + 1.6));
  for (const a of [0, 2.1, 4.2]) interior.add(at(cyl(0.18, 0.18, 0.7, 8, roofCol), cx + 1.6 + Math.cos(a) * 0.7, 0.35, -half + 1.6 + Math.sin(a) * 0.7));
  const coffeePoint = new THREE.Vector3(cx + 0.9, 0, -half + 2.4);

  // zona de descanso (delante izquierda): alfombra, sofá y mesita
  const lz = half - 2.0;
  interior.add(at(box(2.8, 0.03, 2.6, 0xf2cc8f), -half + 1.75, 0.02, lz));
  const sofa = new THREE.Group();
  sofa.add(at(box(2.2, 0.42, 0.85, 0x5c7aa6), 0, 0.21, 0));
  sofa.add(at(box(2.2, 0.55, 0.25, 0x4f6b95), 0, 0.6, -0.32));
  sofa.add(at(box(0.25, 0.6, 0.85, 0x4f6b95), -1.0, 0.4, 0));
  sofa.add(at(box(0.25, 0.6, 0.85, 0x4f6b95), 1.0, 0.4, 0));
  sofa.rotation.y = Math.PI / 2;
  sofa.position.set(-half + 0.55, 0, lz);
  interior.add(sofa);
  interior.add(at(box(0.9, 0.35, 1.3, COLORS.wood), -half + 1.9, 0.175, lz));
  interior.add(at(cyl(0.12, 0.1, 0.14, 8, 0x81b29a), -half + 1.9, 0.42, lz + 0.3));

  // pizarra en la pared izquierda
  interior.add(at(box(0.06, 1.1, 2.0, COLORS.white), -half + 0.04, 1.55, lz - 0.4 - 1.6 > -half + 3.5 ? lz - 2.0 : lz));

  // plantas en las esquinas
  const plant = (x, z, big) => {
    const g = new THREE.Group();
    g.add(at(cyl(0.22, 0.17, 0.4, 8, 0xc4704f), 0, 0.2, 0));
    const n = big ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(big ? 0.34 : 0.26, 0), mat(pick(COLORS.leaf, r)));
      leaf.position.set((r() - 0.5) * 0.3, 0.6 + i * 0.22, (r() - 0.5) * 0.3);
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(x, 0, z);
    interior.add(g);
  };
  plant(half - 0.45, -half + 0.45, true);
  plant(half - 0.45, half - 0.45, false);
  plant(-half + 0.45, half - 0.45, true);
  plant(elevX + 1.3, -half + 0.45, false);

  // --- mesas: parejas enfrentadas ---
  const desks = [];
  const grid = deskGrid(agentCount);
  const colW = COL_W, pairD = PAIR_D;
  const nCols = Math.max(1, Math.min(grid.cols || 1, Math.floor((deskX1 - deskX0) / colW)));
  const nPairs = Math.max(1, Math.floor((deskZ1 - deskZ0) / pairD));
  const offX = deskX0 + ((deskX1 - deskX0) - nCols * colW) / 2 + colW / 2;
  const offZ = deskZ0 + ((deskZ1 - deskZ0) - nPairs * pairD) / 2 + pairD / 2;
  const slots = [];
  for (let p = 0; p < nPairs; p++) for (let c = 0; c < nCols; c++) slots.push({ x: offX + c * colW, zc: offZ + p * pairD });
  const midX = (deskX0 + deskX1) / 2, midZ = (deskZ0 + deskZ1) / 2;
  slots.sort((a, b) => Math.hypot(a.x - midX, (a.zc - midZ) * 0.8) - Math.hypot(b.x - midX, (b.zc - midZ) * 0.8));
  const used = slots.slice(0, grid.pairs);
  let remaining = agentCount;
  for (const { x, zc } of used) {
    {
      for (const f of [1, -1]) {
        if (remaining-- <= 0) break;
        const deskZ = zc + f * 0.42; // f=1: la persona mira hacia -z
        const g = new THREE.Group();
        g.position.set(x, 0, deskZ);
        g.rotation.y = f === 1 ? Math.PI : 0;
        // en local la persona está en -z mirando +z
        g.add(at(box(1.5, 0.06, 0.8, COLORS.wood), 0, 0.75, 0));
        g.add(at(box(0.06, 0.72, 0.7, COLORS.woodDark), -0.7, 0.36, 0));
        g.add(at(box(0.06, 0.72, 0.7, COLORS.woodDark), 0.7, 0.36, 0));
        g.add(at(box(0.5, 0.02, 0.18, 0xe5e7eb), 0, 0.79, -0.12));
        g.add(at(box(0.06, 0.3, 0.06, COLORS.dark), 0, 0.93, 0.22));
        g.add(at(box(0.8, 0.48, 0.05, COLORS.dark), 0, 1.28, 0.24));
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.4), screenMaterial('idle'));
        screen.position.set(0, 1.28, 0.21);
        screen.rotation.y = Math.PI;
        g.add(screen);
        if (r() < 0.5) g.add(at(cyl(0.05, 0.045, 0.1, 8, pick([0xffffff, 0xe07a5f, 0x3d5a80], r)), 0.5, 0.83, -0.05));
        // silla
        const chair = new THREE.Group();
        chair.add(at(box(0.55, 0.08, 0.5, 0x374151), 0, 0.45, 0));
        chair.add(at(box(0.55, 0.6, 0.08, 0x374151), 0, 0.8, -0.27));
        chair.add(at(cyl(0.04, 0.04, 0.4, 6, COLORS.metal), 0, 0.22, 0));
        chair.add(at(cyl(0.3, 0.3, 0.04, 5, COLORS.dark), 0, 0.03, 0));
        chair.position.set(0, 0, -0.85);
        g.add(chair);
        interior.add(g);
        const seat = new THREE.Vector3(0, 0, -0.8).applyMatrix4(new THREE.Matrix4().makeRotationY(g.rotation.y)).add(g.position);
        const aisle = seat.clone().add(new THREE.Vector3(0, 0, -0.9 * (f === 1 ? -1 : 1)));
        desks.push({ seat, yaw: g.rotation.y, aisle, screen, chair, takenBy: null, setStatus(s) { screen.material = screenMaterial(s); } });
      }
    }
  }
  const freeSlot = slots.slice(grid.pairs).find((sl) => sl.zc > midZ) || slots.slice(grid.pairs)[0];
  if (freeSlot) {
    const mt = new THREE.Group();
    mt.add(at(box(2.6, 0.08, 1.3, COLORS.white), 0, 0.74, 0));
    mt.add(at(cyl(0.12, 0.2, 0.72, 6, COLORS.dark), 0, 0.36, 0));
    for (const [dx, dz] of [[-0.8, -0.9], [0.8, -0.9], [-0.8, 0.9], [0.8, 0.9]]) mt.add(at(cyl(0.25, 0.25, 0.45, 8, roofCol), dx, 0.225, dz));
    mt.position.set(freeSlot.x, 0, freeSlot.zc);
    interior.add(mt);
  }
  // ordenar mesas: primero las cercanas al ascensor
  const cMid = new THREE.Vector3(midX, 0, midZ);
  desks.sort((a, b) => a.seat.distanceTo(cMid) - b.seat.distanceTo(cMid));
  interior.visible = false;

  // --- tapa ---
  const lidPivot = new THREE.Group();
  lidPivot.position.y = officeY + 0.12 + OFFICE_H;
  group.add(lidPivot);
  const lid = new THREE.Group();
  lidPivot.add(lid);
  lid.add(at(box(W + 0.3, 0.36, W + 0.3, roofCol), 0, 0.18, 0));
  const rim = 0.25;
  lid.add(at(box(W + 0.3, rim, 0.18, roofCol), 0, 0.36 + rim / 2, W / 2 + 0.06));
  lid.add(at(box(W + 0.3, rim, 0.18, roofCol), 0, 0.36 + rim / 2, -W / 2 - 0.06));
  lid.add(at(box(0.18, rim, W + 0.3, roofCol), W / 2 + 0.06, 0.36 + rim / 2, 0));
  lid.add(at(box(0.18, rim, W + 0.3, roofCol), -W / 2 - 0.06, 0.36 + rim / 2, 0));
  lid.add(at(box(W - 0.6, 0.05, W - 0.6, 0x9aa0a8), 0, 0.385, 0));
  // cosas del tejado
  const nAC = 1 + Math.floor(r() * 3);
  for (let i = 0; i < nAC; i++) {
    const ac = at(box(1.2, 0.7, 1.0, 0xd1d5db), -W / 2 + 1.5 + r() * (W - 3), 0.75, -W / 2 + 1.5 + r() * (W / 2 - 1.5));
    lid.add(ac);
    lid.add(at(cyl(0.32, 0.32, 0.05, 10, 0x6b7280), ac.position.x, 1.12, ac.position.z));
  }
  if (r() < 0.6) {
    const tank = at(cyl(0.7, 0.7, 1.3, 10, 0xb08968), W / 4, 1.05, W / 4);
    lid.add(tank);
    lid.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.4, 10), mat(0x8d6e63)), W / 4, 1.9, W / 4));
  }
  // baliza: el color dice el estado del edificio
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x3b82f6, emissiveIntensity: 1.2 });
  const beacon = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), beaconMat);
  beacon.position.set(-W / 2 + 0.9, 1.15, W / 2 - 0.9);
  lid.add(at(cyl(0.05, 0.05, 0.8, 6, COLORS.metal), beacon.position.x, 0.75, beacon.position.z), beacon);

  const height = officeY + 0.12 + OFFICE_H + 0.6;

  // --- abrir / cerrar ---
  let openAmt = 0;
  let hingeKey = '-z';
  let anim = null;

  function setHinge(k) {
    hingeKey = HINGE[k];
    const h = (W + 0.3) / 2;
    const off = { '-z': [0, -h], '+z': [0, h], '-x': [-h, 0], '+x': [h, 0] }[hingeKey];
    lidPivot.position.x = off[0];
    lidPivot.position.z = off[1];
    lid.position.set(-off[0], 0, -off[1]);
  }

  function applyOpen(a, frontKeys) {
    const ang = a * 1.8;
    lidPivot.rotation.set(0, 0, 0);
    if (hingeKey === '-z') lidPivot.rotation.x = -ang;
    if (hingeKey === '+z') lidPivot.rotation.x = ang;
    if (hingeKey === '-x') lidPivot.rotation.z = ang;
    if (hingeKey === '+x') lidPivot.rotation.z = -ang;
    lidPivot.position.y = officeY + 0.12 + OFFICE_H + Math.sin(a * Math.PI) * 0.4;
    for (const [k, w] of Object.entries(walls)) {
      const cut = frontKeys.includes(k);
      w.scale.y = cut ? 1 - a * 0.68 : 1;
    }
  }

  const building = {
    project, group, W, height, desks, interior, elevatorPoint, coffeePoint, officeY,
    door: new THREE.Vector3(0, 0, W / 2 + 0.9),
    beaconMat, windowsLit, isOpen: false,
    open(k, onDone) {
      anim?.cancel();
      setHinge(k);
      const front = FRONT[k];
      interior.visible = true;
      building.isOpen = true;
      const from = openAmt;
      anim = tween(0.9, (e) => { openAmt = from + (1 - from) * e; applyOpen(openAmt, front); }, { easing: ease.inOut, onDone });
      building._front = front;
    },
    close(onDone) {
      anim?.cancel();
      const front = building._front || FRONT[0];
      const from = openAmt;
      building.isOpen = false;
      anim = tween(0.7, (e) => { openAmt = from * (1 - e); applyOpen(openAmt, front); }, {
        easing: ease.inOut,
        onDone: () => { interior.visible = false; onDone?.(); },
      });
    },
    setNight(n) {
      for (const m of windowsLit) m.emissiveIntensity = n * (m === glassMat ? 0.35 : 0.9);
    },
    // posición de un punto local del interior en coordenadas del mundo
    toWorld(v) {
      return v.clone().add(new THREE.Vector3(0, officeY + 0.12, 0)).applyMatrix4(group.matrixWorld);
    },
  };
  return building;
}
