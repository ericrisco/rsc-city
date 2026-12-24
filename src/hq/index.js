// The HQ: a wide open-plan hall with one zone per project, café, terrace and basketball court.
// Here the building goes up and the paths people walk are worked out. Who goes where
// is decided by src/crew.js.
import * as THREE from 'three';
import { T } from '../theme.js';
import { SPACE, mat, rng, hash, pick, tween, ease, neon } from '../kit.js';
import { Baker, boxGeo, icoGeo, coneGeo, bakeTree } from '../themes/urban/parts.js';
import { mergeStatic } from '../merge.js';
import { freeCpu } from '../gpu.js';
import { layoutHQ, planOf, layoutKey, BAND, HALL, CAFE_W, COL, ROW0, ROW_STEP, COURT } from './layout.js';
import { hqStyle, floorMaterial, textMaterial } from './style.js';
import { screenMaterial, syncSubScreens } from './desks.js';
import { createCourt } from './court.js';
import { createPark, PARK } from '../skate/park.js';
import { drawPark } from '../skate/draw.js';
import { createCraft, RESTING } from '../fly/craft.js';
import { specOf } from '../fly/flight.js';
import { nameOf } from '../copies.js';
import { drawPad, TOP as PAD_TOP } from '../fly/pad.js';

export const FLOOR_Y = 0.34;
const GROUND_Y = 0.26;
const WALL_H = 4.3, WALL_T = 0.26;
// walls that end up in front as the camera turns: they go down so you can see inside
export const FRONT = [['+x', '+z'], ['+x', '-z'], ['-x', '-z'], ['-x', '+z']];

const css = (n) => '#' + new THREE.Color(n).getHexString();

const islandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false }), islandEdge = new THREE.MeshBasicMaterial({ vertexColors: true });
export function createHQ(projects, city) {
  const L = layoutHQ(planOf(projects));
  const S = hqStyle();
  const byId = new Map(projects.map((p) => [p.id, p]));
  const r = rng(4242);
  const C = city.campus;
  const ox = (C.minX + C.maxX) / 2 - (COURT.gap + COURT.W) / 2;
  const oz = C.minZ + 4.2 + Math.max(L.D, COURT.L) / 2;
  const group = new THREE.Group();
  group.name = 'hq';
  group.position.set(ox, 0, oz);
  const fixed = new THREE.Group(); // everything that does not move: merged into a few meshes
  group.add(fixed);
  const w = (x, z, y = FLOOR_Y) => new THREE.Vector3(ox + x, y, oz + z);
  const colliders = [];
  // box that gets in the way in play mode (centre and half sides, local)
  const solid = (x, z, hx, hz, h) => colliders.push({ minX: ox + x - hx, maxX: ox + x + hx, minZ: oz + z - hz, maxZ: oz + z + hz, h: FLOOR_Y + h, hq: true });
  const { W, D } = L;
  const X0 = -W / 2, X1 = W / 2, Z0 = -D / 2, Z1 = D / 2;
  const F = FLOOR_Y;

  const b = new Baker(); // opaque, colour per vertex
  const gl = new Baker(); // glass
  const lights = new Map(); // colour → Baker for what glows
  const glow = (w_, h, d, color, x, y, z) => {
    if (!S.glow) { b.box(w_, h, d, color, x, y, z); return; }
    if (!lights.has(color)) lights.set(color, new Baker());
    lights.get(color).box(w_, h, d, color, x, y, z);
  };
  const lampBk = new Baker();

  // ---------- campus ground ----------
  const cw = C.maxX - C.minX, cd = C.maxZ - C.minZ;
  const gx = (C.minX + C.maxX) / 2 - ox, gz = (C.minZ + C.maxZ) / 2 - oz; // centre of the campus, local
  const edgeS = C.maxZ - oz, edgeN = C.minZ - oz, edgeW = C.minX - ox, edgeE = C.maxX - ox;
  b.box(cw, 0.24, cd, S.paveB, gx, 0.12, gz);
  b.box(cw - 0.3, 0.262, cd - 0.3, S.pave, gx, 0.131, gz);
  const lawn = (x0, x1, z0, z1) => { if (x1 - x0 > 1 && z1 - z0 > 1) b.box(x1 - x0, 0.03, z1 - z0, S.lawn, (x0 + x1) / 2, 0.268, (z0 + z1) / 2); };
  const hallX = L.hallX, spine = L.mainSpine;
  const front = Z1 + 2.6; // walkway along the facade
  // the skatepark: in front, between the facade and the street, to the left of the way to the door
  const parkX = Math.max(edgeW + 2 + PARK.W / 2, hallX - 5 - PARK.W / 2), parkZ = edgeS - 3.4 - PARK.D / 2, parkY = GROUND_Y + 0.05;
  lawn(edgeW + 2.2, hallX - 4.4, front, edgeS - 2.2);
  lawn(X1 + 4.2, edgeE - 2.2, Math.max(COURT.L / 2 + 2.2, front), edgeS - 2.2);
  lawn(edgeW + 2.2, X0 - 1.6, edgeN + 2.2, front);

  // ---------- floor ----------
  b.box(W + 0.9, F - 0.03, D + 0.9, S.base, 0, (F - 0.03) / 2, 0);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), floorMaterial(W, D));
  floor.position.y = F;
  floor.receiveShadow = true;
  fixed.add(floor);
  for (const s of L.spines) {
    b.box(L.officeW, 0.02, HALL - 0.5, S.hall, X0 + L.officeW / 2, F + 0.004, s);
    for (const k of [-1, 1]) glow(L.officeW, 0.025, 0.06, S.glow ? SPACE.cyan : S.trim, X0 + L.officeW / 2, F + 0.008, s + k * (HALL / 2 - 0.25));
  }
  b.box(3, 0.02, D - 0.6, S.hall, hallX, F + 0.006, 0);

  // ---------- walls: by side, so the front ones can go down ----------
  const glassMat = new THREE.MeshStandardMaterial({ color: T.glass.color, transparent: true, opacity: T.glass.opacity, roughness: 0.05, metalness: 0.3, emissive: T.glass.emissive, emissiveIntensity: 0.25, depthWrite: false });
  const walls = {};
  const accentW = S.glow ? SPACE.cyan : S.trim;
  // wall section of the active style (the same facade the old offices had)
  const stretch = (side, a, c) => {
    if (c - a < 0.4) return;
    const seg = T.officeWall(c - a, { OFFICE_H: WALL_H, WALL_T, accent: accentW, facade: S.facade, glassMat, r });
    const m = (a + c) / 2;
    if (side[1] === 'z') seg.position.set(m, 0, side[0] === '+' ? Z1 : Z0);
    else { seg.rotation.y = Math.PI / 2; seg.position.set(side[0] === '+' ? X1 : X0, 0, m); }
    walls[side].add(seg);
    if (side[1] === 'z') solid(m, side[0] === '+' ? Z1 : Z0, (c - a) / 2, WALL_T / 2, WALL_H);
    else solid(side[0] === '+' ? X1 : X0, m, WALL_T / 2, (c - a) / 2, WALL_H);
  };
  for (const k of ['+x', '-x', '+z', '-z']) { walls[k] = new THREE.Group(); walls[k].position.y = F - 0.02; group.add(walls[k]); }
  const DOOR = 1.7; // half the gap of a door
  stretch('-z', X0, X1); stretch('-x', Z0, Z1);
  stretch('+z', X0, hallX - DOOR); stretch('+z', hallX + DOOR, X1);
  stretch('+x', Z0, spine - DOOR); stretch('+x', spine + DOOR, Z1);

  // sliding glass doors: they open when someone gets close
  const doors = [];
  const tall = []; // frames and signs: they disappear with the lowered wall (squashed they would look ugly)
  const mkDoor = (side, x, z) => {
    const g = new THREE.Group();
    const bk = new Baker();
    for (const s of [-1, 1]) bk.box(0.22, WALL_H, 0.4, S.trim, s * DOOR, WALL_H / 2, 0);
    bk.box(DOOR * 2 + 0.22, WALL_H - 3.0, 0.4, S.trim, 0, 3.0 + (WALL_H - 3.0) / 2, 0);
    g.add(bk.mesh());
    const leaves = [-1, 1].map((s) => {
      const m = new THREE.Mesh(boxGeo(DOOR - 0.12, 2.9, 0.07), glassMat);
      m.position.set(s * DOOR / 2, 1.45, 0);
      g.add(m);
      return m;
    });
    g.position.set(x, 0, z);
    if (side[1] === 'x') g.rotation.y = Math.PI / 2;
    walls[side].add(g);
    tall.push([side, g]);
    doors.push({ leaves, open: 0, x: ox + x, z: oz + z });
  };
  mkDoor('+z', hallX, Z1);
  mkDoor('+x', X1, spine);

  // ---------- paths ----------
  // Every place (desk, chair, court, exit) has `out`: the points from it to the aisle `s`
  // it opens onto. Going from one place to another = leaving through one and entering through the other.
  const sp = (x, s) => { const p = w(x, L.spines[s]); p.lane = 'z'; return p; };
  const hall = (z) => { const p = w(hallX, z); p.lane = 'x'; return p; };
  const mainS = L.spines.length - 1;
  function route(a, c, jit = 0) {
    // each one walks in its own lane, so they do not queue along the same line
    return [...a.out, ...join(a, c), ...[...c.out].reverse()].map((p) => { const q = p.clone(); if (p.lane) q[p.lane] += jit; return q; });
  }
  function join(a, c) {
    return a.s === c.s ? [] : [hall(L.spines[a.s]), hall(L.spines[c.s])];
  }
  // removes "there and back" detours along the same straight line
  function simplify(pts) {
    const same = (p, q, k) => Math.abs(p[k] - q[k]) < 0.05;
    for (let i = 1; i < pts.length;) {
      const a = pts[i - 1], p = pts[i], c = pts[i + 1];
      if (same(a, p, 'x') && same(a, p, 'z')) { pts.splice(i, 1); i = Math.max(1, i - 1); continue; }
      if (c && ((same(a, p, 'x') && same(p, c, 'x')) || (same(a, p, 'z') && same(p, c, 'z')))) { pts.splice(i, 1); i = Math.max(1, i - 1); continue; }
      i++;
    }
    return pts;
  }

  // ---------- project zones ----------
  const zones = new Map();
  // the work board of a zone: a canvas painted by src/tasks.js, on both sides
  const workBoard = (x, z, id) => {
    b.box(2.76, 1.66, 0.08, S.trim, x, F + 1.62, z);
    for (const k of [-1, 1]) { b.box(0.07, 1.6, 0.07, S.trim, x + k * 1.2, F + 0.8, z); b.box(0.08, 0.05, 0.5, S.trim, x + k * 1.2, F + 0.03, z); }
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 576;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const material = new THREE.MeshBasicMaterial({ map: tex, color: 0xdddddd });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.56), material); m.position.set(x, F + 1.62, z + s * 0.05); if (s < 0) m.rotation.y = Math.PI; m.userData.boardOf = id; group.add(m); }
    solid(x, z, 1.38, 0.2, 2.4);
    return { canvas, tex, key: '', at: w(x, z) };
  };
  const spinners = []; // holograms of the brains
  const accents = T.accents || SPACE.accents;
  const base = new THREE.Color(), tint = new THREE.Color();
  const plant = (x, z, big = false) => {
    b.cyl(0.27, 0.2, 0.5, 8, S.pot, x, F + 0.25, z);
    for (let i = 0; i < (big ? 5 : 3); i++) b.add(icoGeo(big ? 0.42 : 0.3, 0), pick(S.leaf, r), x + (r() - 0.5) * 0.35, F + 0.68 + i * 0.26, z + (r() - 0.5) * 0.35);
    solid(x, z, 0.28, 0.28, 1.4);
  };
  const stool = (x, z, h = 0.46) => { b.cyl(0.22, 0.2, 0.07, 10, S.chair, x, F + h, z); b.cyl(0.04, 0.04, h, 5, S.metal, x, F + h / 2, z); b.cyl(0.2, 0.2, 0.03, 10, S.metal, x, F + 0.015, z); };
  const sofa = (x, z, len, ry, col) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const bx = (bw, h, d, y, lx, lz, cc) => { const [px, pz] = P(lx, lz); b.box(bw, h, d, cc, px, F + y, pz, 0, ry); };
    bx(len, 0.4, 0.9, 0.24, 0, 0, col); bx(len, 0.55, 0.24, 0.62, 0, -0.36, col);
    for (const k of [-1, 1]) bx(0.22, 0.55, 0.9, 0.34, k * (len / 2), 0, col);
    for (let i = 0; i < Math.round(len / 0.9); i++) bx(0.82, 0.1, 0.62, 0.47, -len / 2 + 0.52 + i * ((len - 0.2) / Math.round(len / 0.9)), 0.1, S.carpetTo);
    const q = Math.abs(s) > 0.7; solid(x, z, q ? 0.5 : len / 2, q ? len / 2 : 0.5, 0.9);
  };
  const meeting = (x, z, len) => {
    b.box(len, 0.08, 1.3, S.wood, x, F + 0.75, z);
    for (const k of [-1, 1]) b.box(0.1, 0.72, 0.9, S.leg, x + k * (len / 2 - 0.4), F + 0.36, z);
    for (let i = 0; i < Math.floor(len / 0.9); i++) for (const k of [-1, 1]) stool(x - len / 2 + 0.5 + i * 0.9, z + k * 1.0);
    b.box(0.5, 0.02, 0.35, S.dark, x - 0.4, F + 0.8, z - 0.2); b.box(0.4, 0.02, 0.3, 0xffffff, x + 0.5, F + 0.8, z + 0.2);
    solid(x, z, len / 2, 0.65, 0.8);
  };
  const rack = (x, z, dir, i) => { // server cabinet with status lights
    b.box(0.85, 2.0, 0.7, S.dark, x, F + 1.0, z);
    for (let k = 0; k < 6; k++) {
      b.box(0.72, 0.2, 0.03, S.leg === 0xe3e7ee ? 0x3a4252 : S.leg, x, F + 0.35 + k * 0.28, z - dir * 0.36);
      const col = [0x34d399, 0x38e1ff, 0xfacc15][(i + k) % 3];
      lampBk.box(0.05, 0.05, 0.02, col, x - 0.26 + ((i * 3 + k * 5) % 4) * 0.12, F + 0.37 + k * 0.28, z - dir * 0.385);
    }
    solid(x, z, 0.43, 0.36, 2.0);
  };
  const board = (x, z, dir) => { // whiteboard with coloured notes
    b.box(2.3, 1.3, 0.08, S.facade, x, F + 1.45, z); b.box(2.16, 1.16, 0.09, 0xffffff, x, F + 1.45, z - dir * 0.01);
    for (const k of [-1, 1]) b.box(0.07, 1.6, 0.4, S.leg, x + k * 1.0, F + 0.8, z);
    for (let i = 0; i < 9; i++) b.box(0.24, 0.24, 0.02, pick([0xfacc15, 0xf472b6, 0x60a5fa, 0x4ade80], r), x - 0.8 + (i % 5) * 0.4 + r() * 0.06, F + 1.75 - Math.floor(i / 5) * 0.45, z - dir * 0.065);
    solid(x, z, 1.15, 0.2, 1.9);
  };

  let ai = 0;
  for (const zn of L.zones) {
    if (zn.common) { commonArea(zn); continue; }
    const project = byId.get(zn.id);
    const accent = accents[ai++ % accents.length];
    const zw = zn.x1 - zn.x0, dir = zn.dir;
    const V = (v) => zn.edge + dir * v; // distance from the door → z
    const mx = (zn.x0 + zn.x1) / 2, mz = (zn.z0 + zn.z1) / 2;
    const zr = rng(hash(zn.id));
    // carpet in the project's colour
    base.set(accent).lerp(tint.set(S.carpetTo), S.carpet);
    b.box(zw - 0.3, 0.03, zn.depth - 0.3, base.getHex(), mx, F + 0.012, mz);
    b.box(1.5, 0.034, zn.depth - 1.2, base.clone().multiplyScalar(0.86).getHex(), zn.laneX, F + 0.014, V(zn.depth / 2 - 0.45)); // lane

    // low glass partitions, with a trim in the project's colour: open but separate
    const rail = (x0, x1, z0, z1) => {
      const lx = Math.abs(x1 - x0), lz = Math.abs(z1 - z0), len = Math.max(lx, lz);
      if (len < 0.3) return;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, along = lx > lz;
      const bx = (h, t, col, y) => b.box(along ? len : t, h, along ? t : len, col, cx, F + y, cz);
      bx(0.42, 0.12, S.facade, 0.21);
      gl.box(along ? len : 0.05, 0.62, along ? 0.05 : len, 0xffffff, cx, F + 0.73, cz);
      glow(along ? len : 0.09, 0.06, along ? 0.09 : len, accent, cx, F + 1.07, cz);
      solid(cx, cz, along ? len / 2 : 0.08, along ? 0.08 : len / 2, 1.1);
    };
    const i = 0.1, near = V(i), far = V(zn.depth - i), gate = 0.85;
    rail(zn.x0 + i, zn.laneX - gate, near, near); rail(zn.laneX + gate, zn.x1 - i, near, near);
    if (Math.abs(zn.x0 - X0) > 0.1) rail(zn.x0 + i, zn.x0 + i, near, far);
    rail(zn.x1 - i, zn.x1 - i, near, far);
    if (!zn.outer) rail(zn.x0 + i, zn.x1 - i, far, far);

    // entrance portal with the name
    const name = project.name;
    for (const k of [-1, 1]) b.box(0.12, 2.75, 0.12, S.trim, zn.laneX + k * gate, F + 1.37, near);
    glow(gate * 2 + 0.12, 0.06, 0.14, accent, zn.laneX, F + 2.72, near);
    const tm = textMaterial(name, { bg: '#141924', bar: css(accent), px: 88, max: 900 });
    const sh = 0.62, sw = Math.min(5.2, sh * tm.ratio), shh = sw / tm.ratio;
    const sx = Math.max(zn.x0 + sw / 2 + 0.1, Math.min(zn.x1 - sw / 2 - 0.1, zn.laneX + (zn.laneRight ? -1 : 1) * (sw / 2 - gate)));
    b.box(sw + 0.1, shh + 0.1, 0.08, S.trim, sx, F + 3.1, near);
    b.box(0.08, 3.1, 0.08, S.trim, sx + (zn.laneRight ? -1 : 1) * (sw / 2 - 0.1), F + 1.55, near);
    for (const k of [0, Math.PI]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, shh), tm.mat);
      m.position.set(sx, F + 3.1, near + (k ? -0.05 : 0.05));
      m.rotation.y = k;
      fixed.add(m);
    }
    // and large on the floor of the aisle
    if (zn.front) {
      const ft = textMaterial(name, { fg: S.text, px: 110, max: 1400 });
      const fw = Math.min(zw - 1, 1.45 * ft.ratio), m = new THREE.Mesh(new THREE.PlaneGeometry(fw, fw / ft.ratio).rotateX(-Math.PI / 2), ft.mat);
      m.position.set(mx, F + 0.03, zn.edge - dir * (dir > 0 ? 2.0 : 1.1));
      fixed.add(m);
    }

    // --- desks facing each other ---
    const desks = [];
    const side = zn.laneRight ? -1 : 1;
    const deskX = (c) => zn.laneX + side * (0.95 + COL / 2 + 0.05 + c * COL);
    let left = zn.desks, colsUsed = 0;
    for (let c = 0; left > 0; c++) for (let row = 0; row < zn.rows; row++) for (const f of [1, -1]) {
      if (left-- <= 0) continue;
      colsUsed = c + 1;
      const x = deskX(c), vc = ROW0 + row * ROW_STEP, z = V(vc) + f * 0.42;
      const yaw = f === 1 ? Math.PI : 0; // f = 1: the person is at +z and looks towards -z
      // in desk space the person is at -z looking at +z
      const P = (lx, lz) => [x + (f === 1 ? -lx : lx), z + (f === 1 ? -lz : lz)];
      const bx = (bw, h, d, col, lx, y, lz) => { const [px, pz] = P(lx, lz); b.box(bw, h, d, col, px, F + y, pz); };
      bx(1.72, 0.07, 0.82, S.desk, 0, 0.75, 0);
      for (const k of [-1, 1]) bx(0.07, 0.72, 0.7, S.leg, k * 0.8, 0.36, 0);
      { const [px, pz] = P(0, -0.42); glow(1.72, 0.03, 0.03, accent, px, F + 0.73, pz); }
      bx(0.55, 0.02, 0.18, S.dark, -0.05, 0.8, -0.14); bx(0.1, 0.03, 0.15, S.dark, 0.38, 0.8, -0.14); // keyboard and mouse
      bx(0.06, 0.3, 0.05, S.leg, 0, 0.93, 0.25); bx(0.34, 0.02, 0.2, S.leg, 0, 0.795, 0.25);
      bx(0.86, 0.54, 0.05, S.dark, 0, 1.28, 0.245);
      const deco = zr();
      if (deco < 0.35) { const [px, pz] = P(0.66, 0.1); b.cyl(0.05, 0.045, 0.11, 8, pick([0xffffff, 0xe07a5f, 0x3d5a80], zr), px, F + 0.85, pz); }
      else if (deco < 0.6) { const [px, pz] = P(-0.68, 0.2); b.cyl(0.08, 0.06, 0.12, 6, S.pot, px, F + 0.84, pz); b.add(icoGeo(0.12, 0), pick(S.leaf, zr), px, F + 0.98, pz); }
      else if (deco < 0.8) bx(0.3, 0.09, 0.22, pick([0xd1495b, 0x30638e, 0xedae49], zr), -0.62, 0.83, 0.05);
      // chair
      bx(0.56, 0.09, 0.52, S.chair, 0, 0.45, -0.85); bx(0.54, 0.62, 0.08, S.chair, 0, 0.82, -1.12);
      { const [px, pz] = P(0, -0.85); b.cyl(0.04, 0.04, 0.4, 6, S.metal, px, F + 0.23, pz); b.cyl(0.3, 0.3, 0.04, 5, S.metal, px, F + 0.03, pz); }
      solid(x, z, 0.86, 0.41, 0.8);

      const g = new THREE.Group(); // what changes: the screen and the subagent screens
      g.position.set(x, F, z); g.rotation.y = yaw;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.46), screenMaterial('idle'));
      screen.position.set(0, 1.28, 0.215); screen.rotation.y = Math.PI;
      g.add(screen);
      group.add(g);
      const [seatX, seatZ] = P(0, -0.8);
      const aisle = V(vc) + f * 2.1;
      const aisleV = (aisle - zn.edge) * dir;
      desks.push({
        projectId: zn.id, x, z, yaw, side: P, seat: w(seatX, seatZ), takenBy: null, subs: [],
        place: { s: zn.spine, out: [w(seatX, aisle), w(zn.laneX, V(Math.max(0.7, aisleV))), sp(zn.laneX, zn.spine)] },
        setStatus(st) { screen.material = screenMaterial(st); },
        setSubs(list) { syncSubScreens(this, g, list, accent); },
      });
    }
    // --- the space left in the zone gets furnished ---
    const endX = deskX(colsUsed - 1) + side * (COL / 2 + 0.3);
    const farX = side > 0 ? zn.x1 - 0.5 : zn.x0 + 0.5;
    const free = Math.abs(farX - endX), backV = zn.depth - 0.75;
    if (free > 3.2) {
      // corners of about 5 m: meeting, sofas, whiteboard, standing desk. None repeats next to itself
      const n = Math.max(1, Math.round(free / 5.4)), sw = free / n;
      const lounge = (x, v) => { sofa(x, V(v + 1.1), Math.min(3.4, sw - 0.8), dir > 0 ? Math.PI : 0, pick(S.soft, zr)); b.cyl(0.5, 0.5, 0.06, 14, S.wood, x, F + 0.42, V(v - 0.4)); b.cyl(0.05, 0.05, 0.4, 6, S.leg, x, F + 0.2, V(v - 0.4)); solid(x, V(v - 0.4), 0.4, 0.4, 0.5); };
      const table = (x, v) => meeting(x, V(v), Math.min(4.2, sw - 0.9));
      const kanban = (x, v) => { board(x, V(v + 0.7), dir); for (const k of [-0.9, 0, 0.9]) stool(x + k, V(v - 0.9)); };
      const shelf = (x, v) => { // shelves with books and boxes
        const len = Math.min(3.2, sw - 1);
        for (const y of [0.05, 0.65, 1.25, 1.85]) b.box(len, 0.05, 0.42, S.wood, x, F + y, V(v));
        for (const k of [-1, 0, 1]) b.box(0.05, 1.85, 0.42, S.wood, x + (k * len) / 2, F + 0.95, V(v));
        for (const y of [0.08, 0.68, 1.28]) for (let q = -len / 2 + 0.2; q < len / 2 - 0.2; q += 0.14 + zr() * 0.12) if (zr() < 0.75) b.box(0.09, 0.3 + zr() * 0.16, 0.28, pick([0xd1495b, 0x30638e, 0xedae49, 0x5f8f7a, 0xf4f1e8], zr), x + q, F + y + 0.2, V(v));
        solid(x, V(v), len / 2, 0.22, 1.9);
      };
      const kinds = [table, lounge, kanban, shelf];
      const start = Math.floor(zr() * kinds.length);
      for (let k = 0; k < n; k++) {
        const x = endX + side * sw * (k + 0.5);
        kinds[(start + k) % 4](x, ROW0);
        if (zn.rows === 2) kinds[(start + k + 2) % 4](x, ROW0 + ROW_STEP);
        if (k) plant(endX + side * sw * k, V(ROW0 + (zn.rows === 2 ? ROW_STEP / 2 : 1.6)), true);
      }
    } else if (free > 1) { const x = (endX + farX) / 2; plant(x, V(1.0), true); if (zn.rows === 2) plant(x, V(6.4), true); }
    if (zn.rows === 2) {
      // at the back, one server cabinet per 60,000 lines
      const n = Math.min(8, Math.floor((zw - 7.6) / 0.95), Math.max(1, Math.round(zn.loc / 60_000)));
      for (let k = 0; k < n; k++) rack(farX - side * (3.15 + k * 0.95), V(backV), dir, k);
      plant(zn.laneX - side * 0.2, V(backV + 0.1), true);
    } else plant(farX, V(zn.depth - 0.6));

    const workboard = zn.rows === 2 ? workBoard(farX - side * 1.2, V(backV + 0.1), zn.id) : workBoard(zn.laneX + side * 3.0, V(zn.depth - 0.42), zn.id);
    // the brain: a plinth with a hologram; one click and you go down to the graph room
    if (zn.brain) {
      const bxp = zn.rows === 2 ? zn.laneX + side * 1.9 : farX - side * 0.75, bz = zn.rows === 2 ? V(backV - 0.2) : V(ROW0 + 1.7);
      b.cyl(0.5, 0.62, 0.5, 8, S.dark, bxp, F + 0.25, bz);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 5, 28), neon(SPACE.violet, 2));
      ring.rotation.x = Math.PI / 2; ring.position.set(bxp, F + 0.52, bz);
      const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(SPACE.violet).multiplyScalar(1.8), wireframe: true, toneMapped: false }));
      holo.position.set(bxp, F + 1.3, bz);
      const core = new THREE.Mesh(icoGeo(0.18, 1), neon(SPACE.magenta, 1.8));
      core.position.copy(holo.position);
      holo.userData.brainOf = core.userData.brainOf = zn.id;
      group.add(ring, holo, core);
      spinners.push(holo);
      solid(bxp, bz, 0.55, 0.55, 1.8);
    }
    // ring of light marking the zone you are looking at
    const halo = new THREE.Group();
    for (const [hw, hd, hx, hz] of [[zw, 0.12, mx, zn.z0], [zw, 0.12, mx, zn.z1], [0.12, zn.depth, zn.x0, mz], [0.12, zn.depth, zn.x1, mz]]) {
      const m = new THREE.Mesh(boxGeo(hw, 0.05, hd), neon(accent, 2)); m.position.set(hx, F + 0.05, hz); halo.add(m);
    }
    halo.visible = false;
    group.add(halo);
    zones.set(zn.id, {
      id: zn.id, project, accent, desks, halo, board: workboard, showCopies: copyIslands(desks),
      x: ox + mx, z: oz + mz, w: zw, d: zn.depth, 
      minX: ox + zn.x0, maxX: ox + zn.x1, minZ: oz + zn.z0, maxZ: oz + zn.z1,
    });
  }

  // the working copies: a mat of its colour under the desks of each one, with its edge, and a sign with its branch
  function copyIslands(desks) {
    let drawn = '', now = null;
    return (groups) => {
      const key = groups.map((g) => `${g.color}${nameOf(g.copy)}:${[...g.desks].sort((a, c) => a - c)}`).join('|');
      if (key === drawn) return;
      drawn = key;
      if (now) { group.remove(now); now.traverse((o) => { if (o.isMesh) o.geometry.dispose(); if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } }); now = null; }
      if (!groups.length) return;
      now = new THREE.Group();
      const mats = new Baker(), edges = new Baker(), owner = new Map(groups.flatMap((g) => g.desks.map((d) => [d, g])));
      for (const g of groups) {
        const cells = g.desks.map((d) => { const k = desks[d], [cx, cz] = k.side(0, -0.62); return { x: cx, z: cz, d }; }), HW = COL / 2, HD = 1.04;
        for (const c of cells) {
          mats.box(COL, 0.03, HD * 2, g.color, c.x, F + 0.03, c.z);
          // an edge only where the next desk is not of the same copy
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = c.x + dx * COL, nz = c.z + dz * HD * 2;
            if (cells.some((o) => Math.abs(o.x - nx) < 0.5 && Math.abs(o.z - nz) < 0.7)) continue;
            edges.box(dx ? 0.09 : COL + 0.09, 0.09, dx ? HD * 2 + 0.09 : 0.09, g.color, c.x + dx * HW, F + 0.06, c.z + dz * HD);
          }
        }
        if (!cells.length) continue;
        // the sign, over the desk in the middle: it always faces you
        const mx = cells.reduce((s, c) => s + c.x, 0) / cells.length, mz = cells.reduce((s, c) => s + c.z, 0) / cells.length;
        const at = desks[cells.reduce((m, c) => (Math.hypot(c.x - mx, c.z - mz) < Math.hypot(m.x - mx, m.z - mz) ? c : m)).d], [px, pz] = at.side(0.8, 0.36);
        const full = nameOf(g.copy), t = textMaterial(full.length > 30 ? full.slice(0, 29) + '…' : full, { bg: '#141924', bar: g.color, px: 80, max: 1100 }), h = 0.46;
        const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.mat.map, toneMapped: false }));
        t.mat.dispose();
        sign.scale.set(h * t.ratio, h, 1); sign.position.set(px, F + 2.62, pz);
        edges.box(0.05, 2.4, 0.05, g.color, px, F + 1.2, pz);
        now.add(sign);
      }
      if (owner.size) now.add(mats.mesh(islandMat, false), edges.mesh(islandEdge, false));
      group.add(now);
    };
  }

  // the end of a row no project fills: common room with a long table, sofas and plants
  function commonArea({ x0, x1, z0, z1, dir, edge }) {
    const cx = (x0 + x1) / 2, V = (v) => edge + dir * v, zw = x1 - x0;
    b.box(zw - 0.6, 0.03, BAND - 0.6, S.hall, cx, F + 0.012, (z0 + z1) / 2);
    if (zw > 4.5) {
      meeting(cx, V(3), Math.min(7, zw - 2));
      sofa(cx, V(BAND - 1.2), Math.min(4.5, zw - 1.4), dir > 0 ? Math.PI : 0, S.soft[1]);
      b.box(Math.min(2.6, zw - 2), 0.35, 0.9, S.wood, cx, F + 0.2, V(BAND - 3));
      if (zw > 8) board(cx + zw / 2 - 1.8, V(6.8), dir);
    }
    for (const x of [x0 + 0.7, x1 - 0.7]) plant(x, V(BAND - 0.7), true);
  }

  // ---------- café ----------
  const seats = [], orders = [], cups = [];
  const cupGeo = new THREE.CylinderGeometry(0.07, 0.055, 0.14, 8);
  const CX = L.cafeX;
  {
    b.box(CAFE_W - 3.4, 0.03, D - 0.8, new THREE.Color(S.wood).lerp(new THREE.Color(S.carpetTo), 0.35).getHex(), CX + 3 + (CAFE_W - 3.4) / 2, F + 0.012, 0);
    b.box(CAFE_W - 3.2, 0.034, 2.6, S.hall, CX + 3 + (CAFE_W - 3.2) / 2, F + 0.014, spine);
    const lanes = [CX + 3.1, CX + 7.3, CX + 11.5];
    const clear = (z, m) => L.spines.every((s) => Math.abs(z - s) > m);
    const seat = (x, z, yaw, lane, tx, tz, y = F) => {
      const cup = new THREE.Mesh(cupGeo, mat(0xffffff));
      cup.position.set(x + (tx - x) * 0.62, y + 0.83, z + (tz - z) * 0.62); cup.visible = false;
      group.add(cup); cups.push(cup);
      const s = { pos: w(x, z), yaw, look: w(tx, tz, y + 1.5), cup, takenBy: null, kind: 'cafe', place: { s: mainS, out: [w(lane, z), w(lane, spine), sp(hallX, mainS)] } };
      seats.push(s);
      return s;
    };
    const chair = (x, z, yaw, col) => {
      const s = Math.sin(yaw), c = Math.cos(yaw);
      b.box(0.5, 0.06, 0.48, col, x, F + 0.46, z, 0, yaw); b.box(0.5, 0.5, 0.06, col, x - s * 0.25, F + 0.76, z - c * 0.25, 0, yaw);
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) b.box(0.04, 0.46, 0.04, S.leg, x + lx * c + lz * s, F + 0.23, z - lx * s + lz * c);
    };
    for (let k = 0; ; k++) {
      const dz = 3.9 + k * 4.2;
      if (dz + 1.6 > D / 2 + Math.abs(spine)) break;
      for (const sgn of [-1, 1]) for (const c of [0, 1]) {
        const x = CX + 5.2 + c * 4.2, z = spine + sgn * dz;
        if (Math.abs(z) + 1.6 > D / 2 || !clear(z, 2.6)) continue;
        b.cyl(0.62, 0.62, 0.06, 18, S.wood, x, F + 0.76, z); b.cyl(0.06, 0.06, 0.74, 6, S.leg, x, F + 0.38, z); b.cyl(0.34, 0.36, 0.04, 12, S.leg, x, F + 0.02, z);
        solid(x, z, 0.5, 0.5, 0.8);
        // hanging lamp over each table
        b.cyl(0.015, 0.015, 1.2, 4, S.dark, x, F + 3.5, z); b.add(coneGeo(0.34, 0.3, 12), S.trim, x, F + 2.85, z); lampBk.cyl(0.2, 0.2, 0.05, 12, S.lamp, x, F + 2.7, z);
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          if ((k + c) % 2 && sx * sz > 0) continue; // some tables for four and others for two
          const px = x + sx * 0.82, pz = z + sz * 0.82, yaw = Math.atan2(-sx, -sz);
          chair(px, pz, yaw, pick(S.soft, r));
          seat(px, pz, yaw, lanes[sx < 0 ? c : c + 1], x, z);
        }
      }
    }
    // bar with a coffee machine, pastries and menu
    const bx = X1 - 2.9, z0 = Z0 + 1.2, z1 = spine - 3.0, bl = z1 - z0, bz = (z0 + z1) / 2;
    b.box(0.85, 1.05, bl, S.woodDark, bx, F + 0.52, bz); b.box(1.05, 0.08, bl + 0.2, S.counter, bx, F + 1.09, bz);
    for (let k = 0; k < Math.floor(bl / 0.5); k++) b.box(0.04, 0.86, 0.36, S.wood, bx - 0.44, F + 0.5, z0 + 0.3 + k * 0.5);
    glow(0.05, 0.05, bl, S.glow ? SPACE.orange : S.trim, bx - 0.5, F + 1.0, bz);
    solid(bx, bz, 0.55, bl / 2 + 0.1, 1.1);
    b.box(0.6, 1.0, bl, S.woodDark, X1 - 0.6, F + 0.5, bz); b.box(0.66, 0.06, bl, S.counter, X1 - 0.6, F + 1.02, bz);
    for (const y of [1.9, 2.5]) { b.box(0.36, 0.05, bl - 1, S.wood, X1 - 0.4, F + y, bz); for (let k = 0; k < Math.floor(bl / 0.42) - 2; k++) if (r() < 0.8) b.cyl(0.07, 0.07, 0.2 + r() * 0.18, 7, pick([0xffffff, 0xe07a5f, 0x81b29a, 0xf2cc8f, S.metal], r), X1 - 0.4, F + y + 0.15, z0 + 0.8 + k * 0.42); }
    // coffee machine
    b.box(0.6, 0.62, 1.2, S.metal, X1 - 0.65, F + 1.36, bz); b.box(0.5, 0.1, 1.26, 0xd1495b, X1 - 0.65, F + 1.72, bz);
    for (const k of [-1, 1]) { b.box(0.16, 0.08, 0.1, S.dark, X1 - 1.0, F + 1.3, bz + k * 0.3); lampBk.box(0.02, 0.05, 0.05, 0xff8a3d, X1 - 0.96, F + 1.55, bz + k * 0.45); }
    // display case with pastries
    gl.box(0.7, 0.42, 1.8, 0xffffff, bx, F + 1.34, z1 - 1.2);
    for (let k = 0; k < 9; k++) b.add(icoGeo(0.11, 0), pick([0xd9974a, 0xb87333, 0xf2c6a0, 0x7a4e35], r), bx - 0.15 + (k % 3) * 0.16, F + 1.22, z1 - 1.85 + Math.floor(k / 3) * 0.55 + r() * 0.1);
    for (let k = 0; k < Math.max(1, Math.floor(bl / 1.6)); k++) {
      const z = z0 + 0.9 + k * 1.6;
      if (z > z1 - 2.4) break;
      stool(bx - 1.0, z, 0.52);
      const st = seat(bx - 1.0, z, Math.PI / 2, lanes[2], bx + 0.3, z);
      st.cup.position.set(bx - 0.25, F + 1.2, z);
    }
    for (const dz of [0.5, 1.4, 2.3]) orders.push({ pos: w(bx - 0.95, z1 - dz), yaw: Math.PI / 2, takenBy: null, place: { s: mainS, out: [w(lanes[2], z1 - dz), w(lanes[2], spine), sp(hallX, mainS)] } });
    const menu = textMaterial('CAFÉ', { bg: '#1d2430', fg: '#ffe9c4', px: 120 });
    const mm = new THREE.Mesh(new THREE.PlaneGeometry(1.1 * menu.ratio, 1.1), menu.mat);
    mm.rotation.y = -Math.PI / 2; mm.position.set(X1 - 0.3, F + 3.35, bz);
    fixed.add(mm);
    // sofa corner
    const lz = (spine + 2.6 + Z1) / 2, lx = X1 - 2.5;
    b.cyl(2.5, 2.5, 0.035, 32, S.soft[0], lx - 0.1, F + 0.025, lz);
    sofa(X1 - 0.9, lz, 3.6, -Math.PI / 2, S.soft[1]);
    sofa(lx - 0.1, lz + 2.4, 2.4, Math.PI, S.soft[2]);
    b.cyl(0.65, 0.65, 0.07, 18, S.wood, lx - 0.2, F + 0.42, lz); b.cyl(0.3, 0.3, 0.4, 10, S.leg, lx - 0.2, F + 0.2, lz);
    for (const k of [-1.1, 0, 1.1]) { const st = seat(X1 - 0.95, lz + k, -Math.PI / 2, lanes[2], lx - 0.2, lz); st.place.out.unshift(w(lx + 0.75, lz + k), w(lx + 0.75, lz - 1.6), w(lanes[2], lz - 1.6)); st.place.out.splice(3, 1); st.cup.position.y = F + 0.52; st.cup.position.x = lx + 0.15; st.cup.position.z = lz + k * 0.35; }
    for (const [x, z] of [[X1 - 0.8, Z1 - 0.8], [CX + 3.3, Z0 + 0.8], [CX + 3.3, Z1 - 0.8], [X1 - 0.8, spine + 2.2]]) plant(x, z, true);
  }

  // ---------- outside: terrace, sign, bikes, trees ----------
  const doorOut = w(hallX, Z1 + 1.4, GROUND_Y);
  const gatePt = new THREE.Vector3(ox + hallX, GROUND_Y, C.maxZ - 0.4);
  const exit = { s: mainS, out: [gatePt, doorOut, w(hallX, Z1 - 0.8), sp(hallX, mainS)] };
  for (let k = 0; k < 3; k++) {
    const x = hallX + 5 + k * 3.7, z = Z1 + 4.6;
    if (x + 1.4 > X1 + 3) break;
    b.cyl(0.55, 0.55, 0.06, 14, S.wood, x, 1.0, z); b.cyl(0.05, 0.05, 3.0, 6, S.leg, x, 1.7, z); b.add(coneGeo(1.7, 0.6, 8), pick(S.soft, r), x, 3.2, z);
    for (const s of [-1, 1]) {
      const px = x + s * 0.95;
      b.box(0.5, 0.06, 0.5, S.chair, px, 0.72, z); b.box(0.06, 0.5, 0.5, S.chair, px + s * 0.25, 1.0, z); b.cyl(0.04, 0.04, 0.46, 5, S.metal, px, 0.49, z);
      const cup = new THREE.Mesh(cupGeo, mat(0xffffff)); cup.position.set(x + s * 0.3, 1.1, z); cup.visible = false; group.add(cup);
      seats.push({ pos: w(px, z, GROUND_Y), yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2, look: w(x, z, 1.8), cup, takenBy: null, kind: 'cafe', place: { s: mainS, out: [w(px, Z1 + 2.9, GROUND_Y), w(hallX, Z1 + 2.9, GROUND_Y), w(hallX, Z1 - 0.8), sp(hallX, mainS)] } });
    }
    colliders.push({ minX: ox + x - 0.5, maxX: ox + x + 0.5, minZ: oz + z - 0.5, maxZ: oz + z + 0.5, h: 3 });
  }
  {
    // HQ sign over the entrance
    const t = textMaterial('RSC HQ', { fg: '#ffffff', bg: '#11151f', px: 150, pad: 70 });
    const h = 1.5, m = new THREE.Mesh(new THREE.PlaneGeometry(h * t.ratio, h), t.mat);
    m.position.set(hallX, WALL_H + 0.95, 0.12);
    const bk = new Baker();
    bk.box(h * t.ratio + 0.2, h + 0.2, 0.2, S.trim, hallX, WALL_H + 0.95, 0);
    const g = new THREE.Group(); g.add(bk.mesh(), m); g.position.z = Z1;
    walls['+z'].add(g);
    tall.push(['+z', g]);
    // bike rack
    const bz = Z1 + 3.4;
    for (let k = 0; k < 6; k++) { const x = hallX - 6 - k * 0.9; b.box(0.05, 0.8, 0.05, S.metal, x, 0.66, bz - 0.3); b.box(0.05, 0.8, 0.05, S.metal, x, 0.66, bz + 0.3); b.box(0.05, 0.05, 0.65, S.metal, x, 1.06, bz); }
    // garden trees and hedges along the facade
    for (let x = edgeW + 4; x < hallX - 6; x += 6.5) if (x < parkX - PARK.W / 2 - 2 || x > parkX + PARK.W / 2 + 2) bakeTree(b, r, x + r() * 2, 0.27, edgeS - 4 - r() * 1.5, 0.9 + r() * 0.3);
    for (let x = X1 + 7; x < edgeE - 3; x += 5) if (edgeS - COURT.L / 2 > 6) bakeTree(b, r, x, 0.27, edgeS - 4, 0.9 + r() * 0.2);
    for (let x = X0 + 1.5; x < hallX - 4; x += 2.6) { b.box(1.9, 0.5, 0.7, S.pot, x, 0.5, Z1 + 1.0); for (let k = 0; k < 3; k++) b.add(icoGeo(0.36, 0), pick(S.leaf, r), x - 0.6 + k * 0.6, 0.95, Z1 + 1.0); }
    if (X0 - edgeW > 5) for (let z = edgeN + 5; z < Z1; z += 7) bakeTree(b, r, (X0 + edgeW) / 2 - 0.4, 0.27, z, 1);
  }

  // small square between the building and the court: benches and planters
  for (const z of [-D / 2 + 3, -D / 4, D / 4, D / 2 - 3]) {
    if (Math.abs(z - spine) < 3) continue;
    const x = X1 + 1.5;
    b.box(0.55, 0.08, 2.4, S.wood, x, 0.72, z); b.box(0.08, 0.45, 2.4, S.wood, x - 0.26, 1.0, z);
    for (const k of [-1, 1]) { b.box(0.5, 0.42, 0.1, S.trim, x, 0.48, z + k); b.box(1.0, 0.55, 1.0, S.pot, x, 0.53, z + k * 2.1); bakeTree(b, r, x, 0.78, z + k * 2.1, 0.5); }
    colliders.push({ minX: ox + x - 0.5, maxX: ox + x + 0.5, minZ: oz + z - 2.6, maxZ: oz + z + 2.6, h: 1.2 });
  }

  // ---------- court ----------
  const courtX = X1 + COURT.gap + COURT.W / 2;
  const court = createCourt({ S, W: COURT.W, L: COURT.L, r });
  court.group.position.set(courtX, 0, 0);
  group.add(court.group);
  court.setOrigin(ox + courtX, oz);
  const tx = X1 + COURT.gap / 2;
  const courtPlace = { s: mainS, out: [w(courtX - COURT.W / 2 + 1.4, 0, GROUND_Y), w(tx, 0, GROUND_Y), w(tx, spine, GROUND_Y), w(X1 - 0.8, spine), sp(hallX, mainS)] };
  for (const c of court.colliders) colliders.push({ minX: ox + courtX + c[0] - c[2], maxX: ox + courtX + c[0] + c[2], minZ: oz + c[1] - c[3], maxZ: oz + c[1] + c[3], h: c[4] });

  // ---------- skatepark ----------
  const park = createPark(), parkView = drawPark(park, S);
  parkView.group.position.set(parkX, parkY, parkZ);
  group.add(parkView.group);
  const skate = {
    park, x: ox + parkX, z: oz + parkZ, w: PARK.W, d: PARK.D, y: parkY,
    minX: ox + parkX - PARK.W / 2, maxX: ox + parkX + PARK.W / 2, minZ: oz + parkZ - PARK.D / 2, maxZ: oz + parkZ + PARK.D / 2,
    walls: park.walls.map(([x0, x1, z0, z1]) => ({ minX: ox + parkX + x0, maxX: ox + parkX + x1, minZ: oz + parkZ + z0, maxZ: oz + parkZ + z1 })), // for vehicles
    top: parkY + Math.max(...park.pieces.map((p) => Math.max(p.lip?.H || 0, p.H || 0, p.y0 || 0, p.y1 || 0))),
    // how high the ground is there, for whoever walks; null outside
    height: (x, z) => (park.inside(x - ox - parkX, z - oz - parkZ) ? parkY + park.height(x - ox - parkX, z - oz - parkZ) : null),
  };
  // the way in, by the corner next to the path to the door
  const inX = parkX + PARK.W / 2 + 1.6, inZ = parkZ + 0.5;
  const skatePlace = { s: mainS, out: [w(inX, inZ, GROUND_Y), w(hallX, inZ, GROUND_Y), doorOut, w(hallX, Z1 - 0.8), sp(hallX, mainS)] };

  // ---------- the pad: on the lawn between the court and the street ----------
  const lawnZ = Math.max(COURT.L / 2 + 2.2, front), padR = Math.max(5, Math.min(7.6, (edgeE - X1 - 6.4) / 2 - 1, (edgeS - 7 - lawnZ) / 2));
  const padX = (X1 + 4.2 + edgeE - 2.2) / 2, padZ = (lawnZ + edgeS - 6.4) / 2;
  for (const [x, z, hx, hz, h] of drawPad({ b, lamp: (...a) => lampBk.box(...a), S, style: T.id, r, x: padX, y: GROUND_Y, z: padZ, R: padR })) colliders.push({ minX: ox + x - hx, maxX: ox + x + hx, minZ: oz + z - hz, maxZ: oz + z + hz, h: GROUND_Y + h });
  { const x0 = hallX + 2.2, x1 = padX - padR + 0.2; b.box(x1 - x0, 0.034, 2.2, S.pave, (x0 + x1) / 2, 0.27, padZ); } // the way there from the path to the door
  const spec = specOf(T.id), craft = createCraft(spec.kind);
  const pad = {
    spec, craft, x: ox + padX, z: oz + padZ, y: GROUND_Y + PAD_TOP, r: padR, w: padR * 2, d: padR * 2, yaw: 0.35,
    minX: ox + padX - padR, maxX: ox + padX + padR, minZ: oz + padZ - padR, maxZ: oz + padZ + padR,
    // how high the ground is there for whoever walks; null outside
    height: (x, z) => (Math.hypot(x - ox - padX, z - oz - padZ) < padR ? GROUND_Y + PAD_TOP : null),
    // back to its place
    home() { craft.live = false; craft.g.visible = true; craft.g.scale.setScalar(1); group.add(craft.g); craft.g.position.set(padX, GROUND_Y + PAD_TOP, padZ); craft.g.rotation.set(0, pad.yaw, 0, 'YXZ'); },
  };
  pad.home();

  // ---------- bake ----------
  fixed.add(b.mesh());
  if (gl.parts.length) { const m = gl.mesh(glassMat, false); m.geometry.deleteAttribute('color'); fixed.add(m); }
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  for (const bk of lights.values()) fixed.add(bk.mesh(glowMat, false));
  if (lampBk.parts.length) fixed.add(lampBk.mesh(glowMat, false));
  mergeStatic(fixed);
  for (const wl of Object.values(walls)) mergeWall(wl);
  function mergeWall(g) {
    for (const [, d] of tall) d.traverse((o) => { o.userData.keep = true; });
    mergeStatic(g);
  }
  freeCpu(fixed);

  // ---------- retractable roof: two halves that slide to the sides ----------
  const roof = new THREE.Group();
  roof.position.y = F + WALL_H;
  group.add(roof);
  const NP = 6, pw = (W + 1.2) / (NP * 2);
  const panels = [];
  for (const s of [-1, 1]) for (let k = 0; k < NP; k++) {
    const bk = new Baker(), gb = new Baker();
    bk.box(pw - 0.05, 0.28, 1.2, S.roof, 0, 0.14, -(D + 1.2) / 2 + 0.6); bk.box(pw - 0.05, 0.28, 1.2, S.roof, 0, 0.14, (D + 1.2) / 2 - 0.6);
    const n = Math.max(3, Math.round(D / 5)), cell = (D - 1.2) / n;
    for (let i = 0; i < n; i++) {
      const z = -(D - 1.2) / 2 + cell * (i + 0.5), sky = (i + k) % 2 === 0;
      if (sky) { bk.box(pw - 0.05, 0.28, 0.4, S.roof, 0, 0.14, z - cell / 2 + 0.2); bk.box(pw - 0.05, 0.28, 0.4, S.roof, 0, 0.14, z + cell / 2 - 0.2); gb.box(pw - 0.2, 0.1, cell - 0.7, 0xffffff, 0, 0.18, z); }
      else { bk.box(pw - 0.05, 0.28, cell, S.roof, 0, 0.14, z); if (r() < 0.45) { bk.box(1.5, 0.8, 1.3, S.metal, 0, 0.68, z); bk.cyl(0.45, 0.45, 0.06, 12, S.dark, 0, 1.1, z); } else if (r() < 0.5) bk.box(pw * 0.7, 0.07, cell * 0.6, 0x1e3a5f, 0, 0.6, z, -0.3); }
    }
    bk.box(0.12, 0.36, D + 1.2, S.roofTrim, s * (pw / 2 - 0.06), 0.18, 0);
    const p = new THREE.Group();
    p.add(bk.mesh(), gb.mesh(glassMat, false));
    p.userData.closed = s * (pw * (k + 0.5));
    p.userData.open = s * ((W + 1.2) / 2 + pw * 0.02);
    p.userData.k = k;
    roof.add(p); panels.push(p);
  }
  let roofOpen = 0, roofTw = null;
  const applyRoof = () => {
    for (const p of panels) {
      const e = roofOpen;
      p.position.x = p.userData.closed + (p.userData.open - p.userData.closed) * e;
      p.position.y = p.userData.k * 0.02 * e;
      p.scale.x = Math.max(0.001, 1 - e);
    }
    roof.visible = roofOpen < 0.995;
  };
  applyRoof();
  function setRoof(open, dur = 1.6) {
    roofTw?.cancel();
    const from = roofOpen, to = open ? 1 : 0;
    if (!dur) { roofOpen = to; applyRoof(); return; }
    roofTw = tween(dur, (e) => { roofOpen = from + (to - from) * e; applyRoof(); }, { easing: ease.inOut });
  }
  // front walls down (azIndex 0-3) or all of them whole (null: play mode)
  let wallTw = null;
  const cut = { '+x': 1, '-x': 1, '+z': 1, '-z': 1 };
  function setCut(k, dur = 0.7) {
    const want = Object.fromEntries(Object.keys(cut).map((key) => [key, k != null && FRONT[k].includes(key) ? 0.2 : 1]));
    const from = { ...cut };
    wallTw?.cancel();
    const step = (e) => { for (const key of Object.keys(cut)) { cut[key] = from[key] + (want[key] - from[key]) * e; walls[key].scale.y = cut[key]; } for (const [side, g] of tall) g.visible = cut[side] > 0.7; };
    if (!dur) step(1); else wallTw = tween(dur, step, { easing: ease.inOut });
  }

  // indoor lights: only at night. By day they are off: each light makes every material and the start-up more expensive
  const bulbs = [[X0 + W * 0.2, spine], [X0 + W * 0.52, L.spines[0]], [X1 - CAFE_W / 2, spine], [courtX, 0]].map(([x, z], i) => {
    const l = new THREE.PointLight(S.lamp, 0, i === 3 ? 34 : 46, 1.3);
    l.visible = false;
    l.position.set(x, i === 3 ? 9 : F + 5.5, z);
    group.add(l);
    return l;
  });

  const bounds = { minX: ox + X0, maxX: ox + X1, minZ: oz + Z0, maxZ: oz + Z1 };
  const inside = (x, z) => x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ;
  function update(dt, t, people) {
    for (const h of spinners) { h.rotation.y += dt * 0.7; h.rotation.x += dt * 0.22; }
    for (const d of doors) {
      let near = false;
      for (const p of people) if (Math.abs(p.x - d.x) < 2.6 && Math.abs(p.z - d.z) < 2.6) { near = true; break; }
      d.open += ((near ? 1 : 0) - d.open) * Math.min(1, dt * 7);
      d.leaves[0].position.x = -DOOR / 2 - d.open * (DOOR - 0.25); d.leaves[1].position.x = DOOR / 2 + d.open * (DOOR - 0.25);
    }
    court.update(dt, t);
    parkView.update(dt);
    if (!craft.live) craft.update(dt, t, RESTING);
  }

  return {
    key: layoutKey(planOf(projects)), group, zones, colliders, seats, orders, court, bounds, inside, update, route, simplify,
    exit, courtPlace, skate, skatePlace, pad, gatePt, doorOut, glassMat, H: F + WALL_H,
    spawn: w(hallX + 1.2, Z1 + 5, GROUND_Y),
    barista: { pos: w(X1 - 1.7, (Z0 + 1.2 + spine - 3.0) / 2 + 1.2), yaw: -Math.PI / 2 },
    cafe: { x: ox + X1 - CAFE_W / 2, z: oz + spine, w: CAFE_W, d: Math.min(D, 2 * BAND + HALL), minX: ox + CX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ },
    courtArea: { x: ox + courtX, z: oz, w: COURT.W, d: COURT.L, minX: ox + courtX - COURT.W / 2, maxX: ox + courtX + COURT.W / 2, minZ: oz - COURT.L / 2, maxZ: oz + COURT.L / 2 },
    campus: C,
    // what has to fit in the overview: the building, the court and most of the skatepark
    frame: { minX: bounds.minX - 1, maxX: ox + courtX + COURT.W / 2 + 1, minZ: oz - Math.max(D, COURT.L) / 2 - 1, maxZ: oz + parkZ + PARK.D / 2 - 6 },
    setRoof, setCut,
    zoneAt(x, z) { for (const zn of zones.values()) if (x > zn.minX && x < zn.maxX && z > zn.minZ && z < zn.maxZ) return zn; return null; },
    setNight(k) { bulbs.forEach((l, i) => { l.visible = k > 0.02; l.intensity = k * (i === 3 ? 30 : 24); }); },
  };
}
