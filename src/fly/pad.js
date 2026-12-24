// The place it takes off from: a helipad, a deck with lights, the nest of the dragon or a Martian landing pad.
// It is baked with the rest of the ground of the HQ. Returns what gets in the way: [x, z, half x, half z, height].
import * as THREE from 'three';
import { SPACE } from '../kit.js';
import { icoGeo, coneGeo } from '../themes/urban/parts.js';

const HALF = Math.PI / 2;
export const TOP = 0.16; // how much it stands over the ground
const ring = (r0, r1, n = 48, a = 0, L = Math.PI * 2) => new THREE.RingGeometry(r0, r1, n, 1, a, L).rotateX(-HALF);

// b: the baker of the ground · lamp(w, h, d, colour, x, y, z): something that glows · x, y, z: its centre · R: its radius
export function drawPad({ b, lamp, S, style, r, x, y, z, R }) {
  const top = y + TOP, blocks = [];
  const solid = (dx, dz, hx, hz, h) => blocks.push([x + dx, z + dz, hx, hz, h]);
  const flat = (geo, color, h = 0.02) => b.add(geo, color, x, top + h, z);
  const letterH = (color, k = 1) => { for (const s of [-1, 1]) b.box(0.55 * k, 0.02, 3.4 * k, color, x + s * 1.15 * k, top + 0.016, z); b.box(1.9 * k, 0.02, 0.6 * k, color, x, top + 0.016, z); };
  const around = (n, rad, fn, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; fn(Math.sin(a) * rad, Math.cos(a) * rad, a, i); } };

  if (style === 'medieval') {
    // a round of worn stones, a nest of straw, its treasure and two fires
    b.cyl(R, R + 0.25, TOP, 40, 0x8f8676, x, y + TOP / 2, z);
    for (let ringI = 0; ringI < 3; ringI++) { const rad = R - 0.75 - ringI * 1.3, n = Math.round(rad * 2.6); around(n, rad, (dx, dz, a) => b.box(1.12 * (0.8 + r() * 0.3), 0.05 + r() * 0.04, 0.95, [0xa9a08f, 0x9b917f, 0xb6ad9b, 0x867d6d][Math.floor(r() * 4)], x + dx, top + 0.01, z + dz, 0, a + (r() - 0.5) * 0.12)); }
    b.cyl(3.5, 3.7, 0.1, 26, 0xb99a55, x, top + 0.05, z);
    for (let k = 0; k < 90; k++) { const a = r() * 6.28, d = 2.9 + r() * 1.1; b.cyl(0.05, 0.05, 1.5 + r() * 0.9, 4, [0xd8b96a, 0xc4a052, 0xa98540, 0x8a6a34][k % 4], x + Math.sin(a) * d, top + 0.12 + r() * 0.26, z + Math.cos(a) * d, (r() - 0.5) * 0.3, a + (r() - 0.5) * 0.7, HALF + (r() - 0.5) * 0.3); }
    const gx = -R + 1.7, gz = -R * 0.45; // the treasure
    b.box(1.1, 0.55, 0.7, 0x6b4426, x + gx, top + 0.28, z + gz, 0, 0.5); b.box(1.16, 0.08, 0.76, 0xd8a93a, x + gx, top + 0.5, z + gz, 0, 0.5); b.cyl(0.36, 0.36, 1.1, 10, 0x6b4426, x + gx - 0.22, top + 0.78, z + gz - 0.36, 0, 0.5, HALF);
    for (let k = 0; k < 46; k++) { const a = r() * 6.28, d = r() * r() * 1.35; b.cyl(0.1, 0.1, 0.035, 8, k % 3 ? 0xf0c040 : 0xffdf7a, x + gx + 0.55 + Math.sin(a) * d, top + 0.03 + Math.max(0, 0.36 - d * 0.42) * r(), z + gz + 0.6 + Math.cos(a) * d, r() * 0.7, r() * 3); }
    b.add(icoGeo(0.13, 0), 0xe0405a, x + gx + 0.5, top + 0.42, z + gz + 0.6); b.add(icoGeo(0.1, 0), 0x3fae7a, x + gx + 0.95, top + 0.18, z + gz + 0.95);
    solid(gx, gz, 0.75, 0.6, 1.2);
    for (const s of [-1, 1]) { // fires and banners by the way in
      const fx = s * (R - 0.6), fz = R * 0.62; b.cyl(0.1, 0.16, 1.5, 7, 0x3a3632, x + fx, top + 0.75, z + fz); b.cyl(0.42, 0.22, 0.34, 9, 0x3a3632, x + fx, top + 1.6, z + fz);
      lamp(0.3, 0.42, 0.3, 0xff9a3c, x + fx, top + 1.95, z + fz); lamp(0.16, 0.3, 0.16, 0xffe08a, x + fx + 0.05, top + 2.2, z + fz); solid(fx, fz, 0.3, 0.3, 2);
      const px = s * (R - 0.3), pz = -R * 0.72; b.cyl(0.07, 0.09, 4.6, 7, 0x5a3b24, x + px, top + 2.3, z + pz); b.box(1.0, 1.9, 0.05, 0xa93226, x + px - s * 0.55, top + 3.4, z + pz); b.box(1.0, 0.16, 0.06, 0xe8c25a, x + px - s * 0.55, top + 2.55, z + pz); b.add(coneGeo(0.14, 0.4, 6), 0xe8c25a, x + px, top + 4.8, z + pz); solid(px, pz, 0.15, 0.15, 4.6);
    }
    return blocks;
  }

  if (style === 'space' || style === 'mars') {
    const mars = style === 'mars', deck = mars ? 0x8d8f94 : 0x2b313d, line = mars ? 0xe0622a : SPACE.cyan, plate = mars ? 0xd8ccb4 : 0x3a4252, light = mars ? 0xffb070 : SPACE.cyan;
    b.cyl(R, R + 0.35, TOP, 8, deck, x, y + TOP / 2, z, 0, Math.PI / 8); b.cyl(R - 0.5, R - 0.5, 0.02, 8, plate, x, top + 0.004, z, 0, Math.PI / 8);
    flat(ring(R * 0.62, R * 0.62 + 0.22), line); flat(ring(R * 0.3, R * 0.3 + 0.12), line);
    around(4, R * 0.76, (dx, dz, a) => b.add(new THREE.RingGeometry(0.55, 0.85, 3, 1).rotateX(-HALF), line, x + dx, top + 0.02, z + dz, 0, a), Math.PI / 4);
    letterH(mars ? 0xffffff : 0xdff8ff, 0.62);
    around(16, R - 0.28, (dx, dz) => lamp(0.22, 0.1, 0.22, light, x + dx, top + 0.05, z + dz), Math.PI / 16);
    for (const s of [-1, 1]) { const mx = s * (R - 0.2), mz = -(R - 0.2) * 0.92; b.cyl(0.1, 0.16, 5.2, 8, S.trim, x + mx, top + 2.6, z + mz); b.box(0.9, 0.35, 0.3, S.metal, x + mx - s * 0.2, top + 5.1, z + mz, 0, s * -0.6); lamp(0.7, 0.2, 0.06, light, x + mx - s * 0.32, top + 5.08, z + mz + 0.16); solid(mx, mz, 0.18, 0.18, 5.4); }
    const cx = R - 1.1, cz = -R * 0.35; for (let k = 0; k < 3; k++) b.cyl(0.32, 0.32, 1.1, 12, k === 1 ? line : 0xe3e7ee, x + cx + (k % 2) * 0.1, top + 0.55, z + cz + k * 0.74 - 0.7); solid(cx, cz, 0.45, 1.1, 1.2);
    if (mars) { const m = -R + 0.9; b.box(1.1, 0.9, 1.6, 0xebe5d8, x + m, top + 0.45, z - R * 0.3); b.box(1.12, 0.16, 1.62, 0xe0622a, x + m, top + 0.62, z - R * 0.3); solid(m, -R * 0.3, 0.6, 0.85, 1); }
    return blocks;
  }

  // the city: asphalt, white paint, lamps, a windsock and the fuel cart
  b.cyl(R, R + 0.2, TOP, 48, 0x4a515c, x, y + TOP / 2, z); flat(ring(R - 0.55, R - 0.2), 0xffd23f); flat(ring(R * 0.56, R * 0.56 + 0.3), 0xf6f3ec);
  letterH(0xf6f3ec);
  around(20, R - 0.05, (dx, dz) => lamp(0.18, 0.12, 0.18, 0xfff0b0, x + dx, top + 0.05, z + dz));
  const wx = -R + 0.5, wz = -R + 0.9; // windsock
  b.cyl(0.05, 0.08, 4.4, 8, 0xc3c8ce, x + wx, top + 2.2, z + wz); for (let k = 0; k < 5; k++) b.cyl(0.32 - k * 0.045, 0.28 - k * 0.045, 0.42, 10, k % 2 ? 0xf6f3ec : 0xe4572e, x + wx + 0.35 + k * 0.4, top + 4.3 - k * k * 0.035, z + wz, 0, 0, HALF - 0.08 * k); solid(wx, wz, 0.12, 0.12, 4.4);
  const cx = R - 0.7, cz = -R + 1.3; // fuel cart
  b.cyl(0.5, 0.5, 1.7, 14, 0xe4572e, x + cx, top + 0.85, z + cz, HALF); b.box(0.9, 0.12, 2.0, 0x2e333c, x + cx, top + 0.32, z + cz); for (const s of [-1, 1]) for (const k of [-0.6, 0.6]) b.cyl(0.2, 0.2, 0.14, 10, 0x1c1f24, x + cx + s * 0.46, top + 0.2, z + cz + k, 0, 0, HALF); b.box(0.3, 0.5, 0.3, 0xf6f3ec, x + cx, top + 1.5, z + cz + 0.3); solid(cx, cz, 0.55, 1.05, 1.5);
  return blocks;
}
