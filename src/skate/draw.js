// What you see of the skatepark: ramps, rails, murals, the board and how a body stands on it. The shapes come from park.js.
import * as THREE from 'three';
import { SPACE, mat, neon, rng } from '../kit.js';
import { Baker, bakeTree } from '../themes/urban/parts.js';
import { PARK } from './park.js';

const PAINT = ['#ff3d5a', '#ffb627', '#19d3c5', '#7b5cff', '#ff7a1a', '#2f9bff', '#f4f1ea'];
const css = (n) => '#' + new THREE.Color(n).getHexString();

// a sheet between two curves: f(u, v) → [x, y, z], with u and v from 0 to 1
function sheet(nu, nv, f) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const curveY = (lip, e) => lip.R - Math.sqrt(Math.max(0, lip.R * lip.R - e * e));

const isDark = (S) => S.glow && new THREE.Color(S.pave).getHSL({}).l < 0.4;

// ---------- murals ----------
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const splat = (g, r, x, y, s, color) => { g.fillStyle = color; for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = s * Math.sqrt(r()) * (i < 6 ? 0.4 : 1.2); g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s * (i < 6 ? 0.45 : 0.06 + r() * 0.12), 0, 7); g.fill(); } for (let i = 0; i < 4; i++) { const px = x + (r() - 0.5) * s; g.fillRect(px, y, 3 + r() * 5, s * (0.8 + r() * 1.6)); } };
function letters(g, text, x, y, px, fill, r) {
  g.save(); g.translate(x, y); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = `italic 900 ${px}px "Arial Black", Impact, Inter, system-ui, sans-serif`;
  const w = [...text].map((c) => g.measureText(c).width * 0.9), total = w.reduce((a, b) => a + b, 0);
  let at = -total / 2;
  [...text].forEach((c, i) => {
    g.save(); g.translate(at + w[i] / 2, (i % 2 ? 1 : -1) * px * 0.05); g.rotate((r() - 0.5) * 0.16);
    g.lineWidth = px * 0.24; g.strokeStyle = '#10121c'; g.strokeText(c, px * 0.05, px * 0.06);
    g.lineWidth = px * 0.12; g.strokeStyle = '#fff'; g.strokeText(c, 0, 0);
    const k = g.createLinearGradient(0, -px / 2, 0, px / 2); k.addColorStop(0, fill[0]); k.addColorStop(1, fill[1]); g.fillStyle = k; g.fillText(c, 0, 0);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-w[i] * 0.22, -px * 0.27, w[i] * 0.26, px * 0.05);
    g.restore(); at += w[i];
  });
  g.restore();
}
function wallMural(S, r) {
  return canvas(2048, 512, (g, w, h) => {
    g.fillStyle = css(isDark(S) ? 0x232b3d : 0xd9d2c4); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) splat(g, r, r() * w, r() * h * 0.7, 40 + r() * 70, PAINT[i % PAINT.length]);
    g.lineWidth = 26; for (let i = 0; i < 5; i++) { g.strokeStyle = PAINT[i]; g.beginPath(); g.moveTo(0, h * 0.86 - i * 26); g.bezierCurveTo(w * 0.3, h * (0.4 - i * 0.05), w * 0.6, h * (1.2 - i * 0.05), w, h * 0.62 - i * 26); g.stroke(); }
    letters(g, 'RSC CITY', w / 2, h * 0.47, 270, ['#ffd23f', '#ff3d5a'], r);
    letters(g, 'SKATE', w * 0.09, h * 0.3, 92, ['#19d3c5', '#2f9bff'], r); letters(g, 'NO BUGS', w * 0.9, h * 0.72, 84, ['#c9a7ff', '#7b5cff'], r);
  });
}
function bowlPaint(S) { // seen from above: rings
  return canvas(512, 512, (g, w) => {
    const c = w / 2;
    for (const [k, col] of [[1, isDark(S) ? '#2a3350' : '#e9e2d3'], [0.86, '#ff3d5a'], [0.78, '#ffb627'], [0.7, '#19d3c5'], [0.62, isDark(S) ? '#1d2438' : '#f4efe4']]) { g.fillStyle = col; g.beginPath(); g.arc(c, c, c * k, 0, 7); g.fill(); }
    letters(g, 'RSC', c, c, 120, ['#ffd23f', '#ff7a1a'], rng(5));
  });
}

// ---------- the park ----------
export function drawPark(park, S) {
  const group = new THREE.Group(); group.name = 'skatepark';
  const r = rng(77), b = new Baker(), metal = new Baker(), glow = new Baker();
  const dark = isDark(S), sand = S.glow && !dark; // at night, metal; on Mars, sand
  const ramp = dark ? 0x46516a : sand ? 0xd8b596 : 0xcbc3b4, side = dark ? 0x2c3447 : sand ? 0x8a5a42 : 0x8f8779, deck = dark ? 0x59647e : sand ? 0xe07a45 : 0xb58a5c, floor = dark ? 0x343d50 : sand ? 0xbf9478 : 0xbfb8aa, steel = S.glow ? 0xcfe9ff : 0xd5dae0;
  const { W, D } = PARK;
  b.box(W, 0.06, D, floor, 0, -0.03, 0);
  for (let x = -W / 2 + 5.5; x < W / 2 - 1; x += 5.5) b.box(0.035, 0.004, D, side, x, 0.002, 0); // joints of the concrete
  for (let z = -D / 2 + 5; z < D / 2 - 1; z += 5) b.box(W, 0.004, 0.035, side, 0, 0.002, z);
  const decals = [];
  const paint = (geo, map, offset = 2) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -offset, polygonOffsetUnits: -offset })); m.receiveShadow = true; decals.push(m); group.add(m); };

  for (const q of park.pieces) {
    if (q.kind === 'quarter') {
      const { lip } = q, N = 14, h = lip.half, at = (s, d, y) => { const p = lip.at(s, d); return [p.x, y, p.z]; };
      const flip = lip.ox + lip.oz < 0 ? 1 : 1;
      b.add(sheet(1, N, (u, v) => at((u * 2 - 1) * h * flip, (v - 1) * lip.L, curveY(lip, v * lip.L))), ramp);
      // its sides, its back and its deck
      for (const k of [-1, 1]) {
        const cut = sheet(N, 1, (u, v) => at(k * h, (u - 1) * lip.L, v * curveY(lip, u * lip.L)));
        b.add(cut, side); b.add(cut.clone().scale(1, 1, 1), side);
      }
      const D0 = Math.max(0.05, lip.deck), c = lip.at(0, D0 / 2), wide = lip.oz ? h * 2 : D0, long = lip.oz ? D0 : h * 2;
      b.box(wide, lip.H, long, side, c.x, lip.H / 2, c.z); b.box(wide + 0.02, 0.07, long + 0.02, deck, c.x, lip.H - 0.03, c.z);
      if (q.lip.tag === 'wall' || q.lip.tag === 'east') { // railing at the back of the deck
        const e = lip.at(0, lip.deck - 0.05);
        b.box(0.07, 0.07, h * 2, side, e.x, lip.H + 1.05, e.z); b.box(0.05, 0.05, h * 2, side, e.x, lip.H + 0.55, e.z);
        for (let s = -h; s <= h + 0.01; s += h / 4) { const p = lip.at(s, lip.deck - 0.05); b.box(0.07, 1.05, 0.07, side, p.x, lip.H + 0.52, p.z); }
      }
      if (q.lip.tag === 'wall') paint(sheet(2, N, (u, v) => at((u * 2 - 1) * h * 0.98, (v - 1) * lip.L * 0.97, curveY(lip, (0.03 + v * 0.97) * lip.L) + 0.004)), wallMural(S, r));
    } else if (q.kind === 'bowl') {
      const { lip } = q, N = 12, M = 48, R0 = lip.r - lip.L, x = lip.x, z = lip.z;
      const g = sheet(M, N, (u, v) => { const a = -u * Math.PI * 2, rr = R0 + v * lip.L; return [x + Math.cos(a) * rr, curveY(lip, v * lip.L), z + Math.sin(a) * rr]; });
      b.add(g, ramp);
      const floorG = new THREE.CircleGeometry(R0, 40).rotateX(-Math.PI / 2); paint(floorG.translate(x, 0.012, z), bowlPaint(S));
      for (const [col, k] of [[PAINT[0], 0.45], [PAINT[1], 0.6], [PAINT[2], 0.75]]) b.add(sheet(M, 2, (u, v) => { const a = -u * Math.PI * 2, e = (k + v * 0.1) * lip.L, rr = R0 + e - 0.012; return [x + Math.cos(a) * rr, curveY(lip, e) + 0.006, z + Math.sin(a) * rr]; }), new THREE.Color(col).getHex());
      // the deck: a square with a round hole, and its outer walls
      const sh = new THREE.Shape([[-q.hx, -q.hz], [q.hx, -q.hz], [q.hx, q.hz], [-q.hx, q.hz]].map(([a, c]) => new THREE.Vector2(a, c)));
      const hole = new THREE.Path(); hole.absarc(0, 0, lip.r, 0, Math.PI * 2, true); sh.holes.push(hole);
      const top = new THREE.ShapeGeometry(sh, 40).rotateX(-Math.PI / 2); b.add(top, deck, x, lip.H, z);
      for (const k of [-1, 1]) { b.box(q.hx * 2, lip.H - 0.02, 0.06, side, x, lip.H / 2 - 0.01, z + k * (q.hz - 0.03)); b.box(0.06, lip.H - 0.02, q.hz * 2, side, x + k * (q.hx - 0.03), lip.H / 2 - 0.01, z); }
      b.box(0.07, 0.07, q.hz * 2, side, x + q.hx - 0.05, lip.H + 1.05, z); b.box(q.hx * 2, 0.07, 0.07, side, x, lip.H + 1.05, z + q.hz - 0.05);
      for (let k = 0; k <= 8; k++) { b.box(0.07, 1.05, 0.07, side, x + q.hx - 0.05, lip.H + 0.52, z - q.hz + (k / 8) * q.hz * 2); b.box(0.07, 1.05, 0.07, side, x - q.hx + (k / 8) * q.hx * 2, lip.H + 0.52, z + q.hz - 0.05); }
    } else if (q.kind === 'funbox') {
      const X = q.tx + q.rx, Z = q.tz + q.rz, y = q.H, P = (x, h, z) => [q.x + x, h, q.z + z];
      const quad = (a, c, d, e, col) => b.add(sheet(1, 1, (u, v) => a.map((_, i) => (a[i] * (1 - v) + c[i] * v) * (1 - u) + (e[i] * (1 - v) + d[i] * v) * u)), col);
      for (const k of [-1, 1]) {
        quad(P(k * X, 0, k * Z), P(k * q.tx, y, k * q.tz), P(k * q.tx, y, -k * q.tz), P(k * X, 0, -k * Z), k > 0 ? new THREE.Color(PAINT[5]).getHex() : new THREE.Color(PAINT[0]).getHex());
        quad(P(-k * X, 0, k * Z), P(-k * q.tx, y, k * q.tz), P(k * q.tx, y, k * q.tz), P(k * X, 0, k * Z), ramp);
      }
      b.box(q.tx * 2, 0.06, q.tz * 2, deck, q.x, y - 0.028, q.z);
    } else if (q.kind === 'slope') {
      const at = (x, k) => q.y0 + ((x - q.x0) / (q.x1 - q.x0)) * (q.y1 - q.y0) * k;
      b.add(sheet(1, 1, (u, v) => { const x = q.x0 + u * (q.x1 - q.x0); return [x, at(x, 1), q.z1 - v * (q.z1 - q.z0)]; }), ramp);
      for (const z of [q.z0, q.z1]) { const g = sheet(1, 1, (u, v) => { const x = q.x0 + u * (q.x1 - q.x0); return [x, at(x, v), z]; }); b.add(g, side); }
    } else if (q.kind === 'stairs') {
      const n = q.stairs, w = (q.x1 - q.x0) / n;
      for (let i = 0; i < n; i++) { const h = q.y0 * (1 - (i + 0.5) / n); b.box(w, h, q.z1 - q.z0, i % 2 ? ramp : side, q.x0 + w * (i + 0.5), h / 2, (q.z0 + q.z1) / 2); b.box(0.05, 0.03, q.z1 - q.z0, 0xffb627, q.x0 + w * (i + 1) - 0.03, h, (q.z0 + q.z1) / 2); }
    } else {
      const w = q.x1 - q.x0, d = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
      b.box(w, q.H, d, q.look === 'ledge' ? 0x2f6f7a : side, cx, q.H / 2, cz); b.box(w, 0.05, d, q.look === 'platform' ? floor : deck, cx, q.H - 0.022, cz);
    }
  }
  // ---------- rails and copings ----------
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), quat = new THREE.Quaternion(), e = new THREE.Euler();
  for (const l of park.rails) for (const s of l.segs) {
    const R = l.look === 'rail' ? 0.055 : l.look === 'coping' ? 0.05 : 0.035;
    dir.set(s.dx, s.dy, s.dz); quat.setFromUnitVectors(up, dir); e.setFromQuaternion(quat, 'YXZ');
    metal.cyl(R, R, s.l + 0.04, 8, l.look === 'rail' ? (S.glow ? SPACE.cyan : 0xffb627) : steel, s.a.x + s.dx * s.l / 2, s.a.y + s.dy * s.l / 2 - (l.look === 'rail' ? 0.03 : 0.02), s.a.z + s.dz * s.l / 2, e.x, e.y, e.z);
    if (l.look !== 'rail') continue;
    for (const k of s.l > 3 ? [0.04, 0.5, 0.96] : [0.5]) { const x = s.a.x + s.dx * s.l * k, z = s.a.z + s.dz * s.l * k, y = s.a.y + s.dy * s.l * k, g = park.ground(x, z).y; metal.cyl(0.04, 0.04, y - g, 6, steel, x, (y + g) / 2 - 0.03, z); }
  }
  // ---------- around: lights, banners, speakers and somebody's things ----------
  for (const [x, z] of [[-W / 2 + 1, -D / 2 - 0.9], [2, D / 2 + 0.7], [W / 2 - 0.5, -D / 2 - 0.9], [-W / 2 + 1, D / 2 + 0.7]]) { b.cyl(0.09, 0.13, 8, 8, side, x, 4, z); b.box(1.9, 0.5, 0.25, side, x, 8, z - Math.sign(z) * 0.2); glow.box(1.7, 0.36, 0.06, S.lamp, x, 7.98, z - Math.sign(z) * 0.36); }
  const flags = [];
  for (let i = 0; i < 4; i++) { const x = -15 + i * 6; b.cyl(0.035, 0.035, 4.2, 6, steel, x, 2.1, D / 2 + 0.5); const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.6, 4, 6).translate(0.45, 0, 0), new THREE.MeshStandardMaterial({ color: PAINT[i], side: THREE.DoubleSide, roughness: 0.9 })); f.position.set(x, 2.8, D / 2 + 0.5); f.castShadow = true; flags.push(f); group.add(f); }
  b.box(0.9, 1.5, 0.7, 0x1b1e28, 4.6, 0.75, D / 2 - 0.1); for (const y of [0.45, 1.05]) b.cyl(0.26, 0.26, 0.05, 16, 0x3b4152, 4.6, y, D / 2 - 0.47, Math.PI / 2);
  for (const [x, c] of [[-2.4, 0xd98c5f], [-1.2, 0x3d5a80]]) { b.box(0.45, 0.5, 0.3, c, x, 0.27, D / 2 - 0.35); b.box(0.35, 0.2, 0.08, side, x, 0.22, D / 2 - 0.54); }
  for (let x = 6; x < W / 2; x += 5.5) bakeTree(b, r, x, 0, D / 2 + 1.4, 0.7);

  const main = b.mesh(undefined, true); main.material = main.material.clone(); main.material.side = THREE.DoubleSide; main.material.roughness = 0.85; // the ramps are sheets: both faces show
  group.add(main, metal.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.28 })), glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }), false));
  let t = 0;
  return { group, update(dt) { t += dt; flags.forEach((f, i) => { f.rotation.y = -0.5 + Math.sin(t * 1.4 + i) * 0.22; f.scale.x = 0.93 + Math.sin(t * 3.1 + i * 2) * 0.05; }); } };
}

// ---------- the board ----------
const DECKS = [['#ff3d5a', '#ffd23f'], ['#19d3c5', '#7b5cff'], ['#ff7a1a', '#10121c'], ['#2f9bff', '#f4f1ea'], ['#7b5cff', '#ffb627'], ['#10121c', '#19d3c5']];
const boardParts = new Map();
export function createBoard(n = 0) {
  const k = Math.abs(n) % DECKS.length;
  if (!boardParts.has(k)) {
    const b = new Baker(), wood = 0xc79a63, w = 0.24;
    // +Z is the nose. The deck, with both ends up
    b.box(w, 0.018, 0.6, wood, 0, 0.098, 0); b.box(w, 0.018, 0.17, wood, 0, 0.121, 0.375, -0.32); b.box(w, 0.018, 0.17, wood, 0, 0.121, -0.375, 0.32);
    for (const s of [-1, 1]) b.cyl(w / 2, w / 2, 0.018, 14, wood, 0, 0.1475, s * 0.453, -s * 0.32);
    b.box(w - 0.01, 0.006, 0.6, 0x1c1e26, 0, 0.109, 0); b.box(w - 0.01, 0.006, 0.17, 0x1c1e26, 0, 0.132, 0.378, -0.32); b.box(w - 0.01, 0.006, 0.17, 0x1c1e26, 0, 0.132, -0.378, 0.32);
    for (const s of [-1, 1]) { b.box(0.07, 0.03, 0.09, 0x9aa3b2, 0, 0.075, s * 0.24); b.cyl(0.012, 0.012, 0.23, 6, 0xc3c8ce, 0, 0.05, s * 0.24, 0, 0, Math.PI / 2); for (const x of [-1, 1]) b.cyl(0.034, 0.034, 0.045, 12, 0xf4f1ea, x * 0.1, 0.034, s * 0.24, 0, 0, Math.PI / 2); }
    const art = canvas(128, 320, (g, W, H) => { const [a, c] = DECKS[k]; g.fillStyle = a; g.fillRect(0, 0, W, H); g.fillStyle = c; g.beginPath(); g.moveTo(0, H * 0.72); g.lineTo(W, H * 0.38); g.lineTo(W, H * 0.6); g.lineTo(0, H * 0.94); g.fill(); g.save(); g.translate(W / 2, H * 0.42); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 96px "Arial Black", Impact, sans-serif'; g.lineWidth = 12; g.strokeStyle = '#10121c'; g.strokeText('RSC', 0, 0); g.fillStyle = '#fff'; g.fillText('RSC', 0, 0); g.restore(); });
    boardParts.set(k, { geo: b.geometry(), art: new THREE.MeshStandardMaterial({ map: art, roughness: 0.5 }), under: new THREE.PlaneGeometry(w - 0.012, 0.6).rotateX(Math.PI / 2) });
  }
  const q = boardParts.get(k), g = new THREE.Group(), m = new THREE.Mesh(q.geo, WOOD), u = new THREE.Mesh(q.under, q.art);
  m.castShadow = true; u.position.y = 0.0885; g.add(m, u);
  return g;
}
const WOOD = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

// ---------- a body on a board ----------
const DECK_Y = 0.115, SOLE = 0.075; // the top of the board · from the sole to the ankle
const wave = (k) => Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
const soft = (k) => k * k * (3 - 2 * k);
export function createSkater(person, { size = 1.25, look = 0, floor = 0, ox = 0, oz = 0 } = {}) {
  const board = createBoard(look), M = new THREE.Matrix4(), F = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), q = new THREE.Quaternion(), tw = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const foot = { L: new THREE.Vector3(), R: new THREE.Vector3() }, hand = { R: new THREE.Vector3(), L: new THREE.Vector3(), both: { R: null, L: null } };
  board.scale.setScalar(size);
  const deck = { L: foot.L, R: foot.R, low: 0.12, lean: 0, twist: 0, look: 0, arms: null };
  let low = 0.12, lift = 0, tuck = 0, lean = 0, push = 0, face = 1, wob = 0, fallen = false, nose = 0, spread = 0.4, up = 0;
  const armsOut = (aim, T) => {
    const a = spread, s = Math.sin(T * 5) * 0.05 + wob * 0.5;
    aim('uarmL', 0.85, -0.75 + a + s, 0.12, 1); aim('uarmR', -0.85, -0.75 + a - s, 0.12, 1);
    aim('farmL', 0.8, -0.35 + a * 0.9 + s, 0.45, 1); aim('farmR', -0.8, -0.35 + a * 0.9 - s, 0.45, 1);
  };
  deck.arms = armsOut;
  return {
    board,
    // R: the ride. Places the board and the body where it says
    update(R, dt, t) {
      const root = person.root, k = (n) => Math.min(1, dt * n);
      root.visible = true;
      if (R.mode === 'bail') {
        if (!fallen) { fallen = true; person.board = null; person.hands = null; root.rotation.set(0, Math.atan2(R.v.x, R.v.z), 0); person.die(); }
        root.position.set(ox + R.p.x, floor + R.p.y, oz + R.p.z);
        // the board goes on by itself
        board.position.x += (R.v.x * 1.3 + Math.cos(root.rotation.y) * 1.2) * dt; board.position.z += (R.v.z * 1.3 - Math.sin(root.rotation.y) * 1.2) * dt;
        board.position.y = Math.max(floor + R.p.y * 0.6, board.position.y - dt * 2.5); board.rotateZ(dt * 6 * Math.max(0, 1 - R.down));
        person.update(dt, t);
        return;
      }
      if (fallen) { fallen = false; person.restore(); }
      person.setPose('stand');
      F.set(R.f.x, R.f.y, R.f.z); N.set(R.n.x, R.n.y, R.n.z);
      const g = R.grind, m = R.manual, tr = R.trick, gr = R.grab, air = R.mode === 'air';
      // base of the board: nose forward, and up out of the ground
      X.crossVectors(N, F).normalize(); M.makeBasis(X, N, F); q.setFromRotationMatrix(M);
      up += ((air ? 0.05 : 0) - up) * k(10);
      board.position.set(ox + R.p.x, floor + R.p.y, oz + R.p.z).addScaledVector(N, up);
      // the board is lifted by one end in a manual, a nosegrind…
      const tip = m ? (m.way > 0 ? -0.3 : 0.3) - m.bal * 0.12 : g ? { nose: 0.24, fiveO: -0.24, tail: -0.16, smith: 0.16, feeble: -0.16 }[g.id] || 0 : R.crouch && !air ? 0 : air && R.flew < 0.22 && !R.vert ? -0.5 * wave(R.flew / 0.22) : 0;
      nose += (tip - nose) * k(16);
      const roll = g ? g.bal * 0.28 : 0; wob += ((g ? g.bal : m ? m.bal : 0) - wob) * k(12);
      board.quaternion.copy(q).multiply(tw.setFromAxisAngle(X.set(1, 0, 0), nose)).multiply(tw.setFromAxisAngle(X.set(0, 0, 1), roll));
      if (Math.abs(nose) > 0.02 && !air) board.position.addScaledVector(N, Math.abs(Math.sin(nose)) * 0.24 * size);
      // a flip: the board turns under your feet, which move aside
      let e = 0;
      if (tr) {
        const p = Math.min(1, tr.t / (tr.dur * 0.86)); e = wave(p);
        const s = soft(p), one = R.stance;
        board.quaternion.multiply(tw.setFromAxisAngle(X.set(0, 1, 0), s * tr.yaw * Math.PI * 2 * one)).multiply(tw.setFromAxisAngle(X.set(0, 0, 1), s * tr.roll * Math.PI * 2)).multiply(tw.setFromAxisAngle(X.set(1, 0, 0), -s * tr.pitch * Math.PI * 2));
        board.position.addScaledVector(N, -0.05 * e);
      }
      // the body: sideways, over the middle
      face += (R.stance - face) * k(9);
      const turn = (Math.PI / 2) * (face >= 0 ? 1 : 1) * face + (Math.abs(face) < 0.999 ? 0 : 0);
      root.position.set(ox + R.p.x, floor + R.p.y, oz + R.p.z).addScaledVector(N, up);
      root.quaternion.copy(q).multiply(tw.setFromAxisAngle(X.set(0, 1, 0), turn));
      if (g || m) root.quaternion.multiply(tw.setFromAxisAngle(X.set(1, 0, 0), (g ? g.bal : 0) * 0.3 * face)).multiply(tw.setFromAxisAngle(X.set(0, 0, 1), (m ? -m.bal * 0.22 : 0) * face));
      root.scale.setScalar(size);
      const steep = 1 - Math.max(0, N.y), slow = R.mode === 'ground' && !m && N.y > 0.97 && R.pushing;
      push = slow ? push + dt * 1.5 : 0;
      const kick = slow ? push % 1 : 0, pushing = slow && kick < 0.62;
      low += ((R.crouch ? 0.2 + 0.24 * R.crouch : gr ? 0.4 : tr ? 0.24 : air ? 0.22 : g ? 0.26 : m ? 0.2 : 0.1 + steep * 0.18) - low) * k(R.crouch ? 9 : 14);
      tuck += ((tr ? 0.17 : 0) - tuck) * k(20);
      lift += ((air && !tr ? 0.02 : 0) - lift) * k(10);
      lean += ((R.crouch ? 0.5 : gr ? 0.75 : tr ? 0.3 : 0.16 + steep * 0.15) - lean) * k(10);
      spread += ((gr ? 0.55 : air ? 0.75 : g || m ? 0.8 : R.crouch ? 0.15 : 0.3) - spread) * k(8);
      // feet on the bolts (left foot in front when riding regular)
      const f = face >= 0 ? 1 : -1, wide = tr?.id === 'christ' ? 0 : 0.21;
      const at = (v, z, y, x = 0) => { v.set(x, DECK_Y + SOLE + y, z).multiplyScalar(size); v.applyQuaternion(tr ? q : board.quaternion).add(board.position); };
      at(foot.L, f * wide, tuck * e * 1.1 + lift, tr ? f * 0.06 * e : 0); at(foot.R, -f * (wide + 0.03), tuck * e + lift + (air && !tr && R.flew < 0.25 ? 0.05 : 0), 0);
      if (pushing) { const p = kick / 0.62, back = foot.R; back.set(-f * 0.24, SOLE + 0.02 + wave(p) * (p < 0.5 ? 0 : 0.16) + (p < 0.5 ? 0 : 0.03), 0.25 - p * 0.75).multiplyScalar(size).applyQuaternion(q).add(board.position); low = Math.max(low, 0.17); }
      deck.low = low; deck.lean = lean; deck.twist = -0.55 * face * (R.crouch ? 1.1 : 1) - wob * 0.2; deck.look = -0.75 * face;
      person.board = deck;
      // hands: to the board in a grab
      let H = null;
      if (gr || tr?.id === 'nine') {
        const [z, x, side] = { indy: [0, 1, 'R'], melon: [0, -1, 'L'], nosegrab: [0.42, 0.2, 'L'], tailgrab: [-0.42, 0.2, 'R'], japan: [0.2, 1, 'L'], method: [0.05, -1, 'L'], stalefish: [-0.12, -1, 'R'], benihana: [-0.4, 0.6, 'R'] }[gr?.id || 'indy'];
        const h = hand[side]; h.set(x * 0.13 * f, DECK_Y - 0.01, z).multiplyScalar(size).applyQuaternion(board.quaternion).add(board.position);
        hand.both.R = side === 'R' ? h : null; hand.both.L = side === 'L' ? h : null; H = hand.both;
      }
      person.hands = H;
      person.update(dt, t);
    },
    // off the board: you carry nothing
    off() { board.parent?.remove(board); person.board = null; person.hands = null; if (fallen) person.restore(); fallen = false; person.root.rotation.set(0, person.root.rotation.y, 0); },
  };
}
export const letterMesh = (text, color) => {
  const tex = canvas(256, 256, (g, w) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 210px "Arial Black", Impact, sans-serif'; g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#10121c'; g.strokeText(text, w / 2, w / 2 + 8); g.fillStyle = color; g.fillText(text, w / 2, w / 2 + 8); });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, toneMapped: false }));
};
export const discMesh = () => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 28), neon(0xffc23d, 1.6)); m.rotation.x = Math.PI / 2; const h = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 18), mat(0x10121c)); h.rotation.x = Math.PI / 2; g.add(m, h); return g; };
