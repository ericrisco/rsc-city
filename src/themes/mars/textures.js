// Textures painted on canvas only once (cached): regolith grain, composite panels,
// lots with plates, roadway with wheel tracks, solar cells, signs and halos.
import * as THREE from 'three';
import { rng } from '../../kit.js';

const cache = new Map();
function canvasTex(key, w, h, draw, { wrap = true, srgb = true, aniso = 8 } = {}) {
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (key) cache.set(key, t);
  return t;
}

// texture with another repeat (shares the image)
export function repeated(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
function speckle(g, w, h, r, n, cols, size = [1, 3]) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    const s = size[0] + r() * (size[1] - size[0]);
    g.fillRect(r() * w, r() * h, s, s);
  }
}

// grey grain (multiplies the vertex colour of the terrain)
export function grainTex() {
  return canvasTex('grain', 256, 256, (g, w, h) => {
    const r = rng(11);
    const img = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 214 + Math.floor(r() * 41);
      img.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    speckle(g, w, h, r, 260, ['rgba(60,30,20,.35)', 'rgba(255,240,220,.35)'], [1, 3]);
  }, { srgb: false });
}

// composite panel: two panels per tile (4 m), joints, rivets and some dust at the bottom
export function panelTex() {
  return canvasTex('panel', 256, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = '#f4f2ee';
    g.fillRect(0, 0, w, h);
    for (let p = 0; p < 2; p++) {
      const v = 236 + Math.floor(r() * 14);
      g.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
      g.fillRect(p * 128 + 3, 3, 122, h - 6);
    }
    // Martian dust rising from the bottom
    const grd = g.createLinearGradient(0, h, 0, h * 0.45);
    grd.addColorStop(0, 'rgba(170,90,50,.32)');
    grd.addColorStop(1, 'rgba(170,90,50,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,36,34,.55)';
    g.lineWidth = 2.5;
    for (const x of [1, 128, 255]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.strokeStyle = 'rgba(40,36,34,.28)';
    g.lineWidth = 1.5;
    for (const y of [h * 0.5]) for (let p = 0; p < 2; p++) { g.beginPath(); g.moveTo(p * 128 + 8, y); g.lineTo(p * 128 + 120, y); g.stroke(); }
    g.fillStyle = 'rgba(40,36,34,.5)';
    for (let p = 0; p < 2; p++) for (const y of [10, 64, 118, 138, 192, 246]) for (const x of [9, 119]) g.fillRect(p * 128 + x - 1, y - 1, 3, 3);
    // small stencil marks
    g.fillStyle = 'rgba(224,98,42,.85)';
    g.fillRect(18, 24, 18, 4);
    g.fillStyle = 'rgba(40,36,34,.45)';
    g.fillRect(146, 24, 26, 3); g.fillRect(146, 30, 14, 3);
  });
}

// generic metal plate (lids, paths)
export function plateTex() {
  return canvasTex('plate', 128, 128, (g, w, h) => {
    const r = rng(17);
    g.fillStyle = '#d6d4d0';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const v = 196 + Math.floor(r() * 30);
      g.fillStyle = `rgb(${v},${v - 1},${v - 4})`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      g.fillStyle = 'rgba(0,0,0,.35)';
      for (const [dx, dy] of [[5, 5], [57, 5], [5, 57], [57, 57]]) g.fillRect(x * 64 + dx, y * 64 + dy, 3, 3);
      // anti-slip ridges
      g.strokeStyle = 'rgba(0,0,0,.12)';
      g.lineWidth = 2;
      for (let k = 0; k < 6; k++) { g.beginPath(); const a = x * 64 + 10 + k * 8, b = y * 64 + 12 + (k % 2) * 20; g.moveTo(a, b); g.lineTo(a + 6, b + 6); g.stroke(); }
    }
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 2;
    for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
  });
}

function regolithBase(g, w, h, r, base = '#9b5434') {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, r, w * h / 30, ['rgba(70,25,10,.22)', 'rgba(230,150,100,.20)', 'rgba(120,50,25,.25)'], [1, 3]);
  // soft stains
  for (let i = 0; i < 18; i++) {
    const x = r() * w, y = r() * h, rad = 20 + r() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.5;
    grd.addColorStop(0, dark ? 'rgba(90,35,15,.18)' : 'rgba(225,150,100,.16)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

function plates(g, x0, y0, cols, rows, size, r) {
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = 128 + Math.floor(r() * 26);
    const px = x0 + x * size, py = y0 + y * size;
    g.fillStyle = `rgb(${v + 6},${v},${v - 6})`;
    g.fillRect(px + 1, py + 1, size - 2, size - 2);
    // rust and dust on the edges
    g.fillStyle = 'rgba(160,80,40,.22)';
    if (r() < 0.6) g.fillRect(px + 1, py + size - 6, size - 2, 5);
    g.fillStyle = 'rgba(255,255,255,.08)';
    g.fillRect(px + 2, py + 2, size - 4, 3);
    g.fillStyle = 'rgba(20,15,12,.55)';
    for (const [dx, dy] of [[4, 4], [size - 6, 4], [4, size - 6], [size - 6, size - 6]]) g.fillRect(px + dx, py + dy, 2, 2);
  }
  g.strokeStyle = 'rgba(25,18,14,.6)';
  g.lineWidth = 1.5;
  for (let x = 0; x <= cols; x++) { g.beginPath(); g.moveTo(x0 + x * size, y0); g.lineTo(x0 + x * size, y0 + rows * size); g.stroke(); }
  for (let y = 0; y <= rows; y++) { g.beginPath(); g.moveTo(x0, y0 + y * size); g.lineTo(x0 + cols * size, y0 + y * size); g.stroke(); }
}

function hazard(g, x, y, w, h, s = 10) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#e8b62c'; g.fillRect(x, y, w, h);
  g.fillStyle = '#2a2420';
  for (let k = -h - w; k < w + h; k += s * 2) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + s, y + h); g.lineTo(x + k + s + h, y); g.lineTo(x + k + h, y); g.fill(); }
  g.restore();
}

// levelled lot: compacted regolith + metal plates (canvas y = +z, canvas x = +x)
export function padTex(residential) {
  return canvasTex('pad' + residential, 512, 512, (g, w, h) => {
    const r = rng(residential ? 23 : 31);
    regolithBase(g, w, h, r, residential ? '#a65c3b' : '#9c5536');
    const S = w / 21.2; // px per metre
    const P = (m) => w / 2 + m * S;
    if (!residential) {
      const size = Math.round(1.8 * S);
      const n = 10, x0 = w / 2 - (n * size) / 2;
      plates(g, x0, x0, n, n, size, r);
      g.strokeStyle = '#e0622a'; g.lineWidth = 3;
      g.strokeRect(x0 - 6, x0 - 6, n * size + 12, n * size + 12);
      // corner arrows
      g.fillStyle = '#e8b62c';
      for (const [cx, cy, a] of [[18, 18, 0], [w - 18, 18, 1], [w - 18, h - 18, 2], [18, h - 18, 3]]) {
        g.save(); g.translate(cx, cy); g.rotate(a * Math.PI / 2);
        g.beginPath(); g.moveTo(-10, -10); g.lineTo(14, -10); g.lineTo(-10, 14); g.fill(); g.restore();
      }
    } else {
      // round slabs under the houses and walkways to the streets
      for (const [x, z] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
        g.fillStyle = 'rgba(70,30,18,.35)';
        g.beginPath(); g.arc(P(x), P(z), 3.4 * S, 0, Math.PI * 2); g.fill();
        g.save();
        g.beginPath(); g.arc(P(x), P(z), 3.1 * S, 0, Math.PI * 2); g.clip();
        plates(g, P(x) - 3.2 * S, P(z) - 3.2 * S, 4, 4, Math.round(1.6 * S), r);
        g.restore();
        g.strokeStyle = '#e0622a'; g.lineWidth = 2;
        g.beginPath(); g.arc(P(x), P(z), 3.15 * S, 0, Math.PI * 2); g.stroke();
        const zEnd = z < 0 ? -10.6 : 10.6;
        const z0 = z < 0 ? z - 3.4 : z + 3.4;
        const top = Math.min(P(z0), P(zEnd)), len = Math.abs(P(zEnd) - P(z0));
        g.fillStyle = 'rgba(70,30,18,.35)';
        g.fillRect(P(x) - 0.9 * S, top, 1.8 * S, len);
        const step = 0.9 * S;
        for (let k = 0; k < len; k += step) {
          const v = 130 + Math.floor(r() * 25);
          g.fillStyle = `rgb(${v + 6},${v},${v - 6})`;
          g.fillRect(P(x) - 0.75 * S, top + k + 2, 1.5 * S, step - 4);
        }
      }
      // gravel and stones of a Martian zen garden in the middle
      speckle(g, w, h, r, 500, ['rgba(60,25,12,.5)', 'rgba(200,130,90,.5)'], [2, 4]);
    }
  });
}

// roadway: compacted regolith with four wheel tracks along it (v = length of the street)
export function roadTex() {
  return canvasTex('road', 128, 512, (g, w, h) => {
    const r = rng(41);
    regolithBase(g, w, h, r, '#7a3f28');
    const S = w / 6;
    // edges of loose earth
    for (const side of [0, 1]) {
      const grd = g.createLinearGradient(side ? w : 0, 0, side ? w - 0.7 * S : 0.7 * S, 0);
      grd.addColorStop(0, 'rgba(190,110,70,.55)');
      grd.addColorStop(1, 'rgba(190,110,70,0)');
      g.fillStyle = grd;
      g.fillRect(side ? w - 0.7 * S : 0, 0, 0.7 * S, h);
    }
    // wheel tracks: lane at ±1.4 m from the axis, wheels at ±0.78 m from the lane
    for (const lane of [-1.4, 1.4]) for (const wh of [-0.78, 0.78]) {
      const cx = w / 2 + (lane + wh) * S;
      const tw = 0.36 * S;
      g.fillStyle = 'rgba(55,22,12,.42)';
      g.fillRect(cx - tw / 2, 0, tw, h);
      g.fillStyle = 'rgba(40,15,8,.30)';
      for (let y = 0; y < h; y += 6) { g.fillRect(cx - tw / 2, y, tw * 0.45, 3); g.fillRect(cx + tw * 0.05, y + 3, tw * 0.45, 3); }
      g.fillStyle = 'rgba(210,140,95,.25)';
      g.fillRect(cx - tw / 2 - 2, 0, 2, h); g.fillRect(cx + tw / 2, 0, 2, h);
    }
    // axis: a line of pebbles
    g.fillStyle = 'rgba(200,130,85,.35)';
    for (let y = 0; y < h; y += 14) g.fillRect(w / 2 - 1, y, 2, 7);
  });
}

// crossing: wheel tracks in both directions and a metal cover
export function crossTex() {
  return canvasTex('cross', 256, 256, (g, w, h) => {
    const r = rng(43);
    regolithBase(g, w, h, r, '#7a3f28');
    const S = w / 6;
    for (const rot of [0, 1]) {
      g.save();
      if (rot) { g.translate(w / 2, h / 2); g.rotate(Math.PI / 2); g.translate(-w / 2, -h / 2); }
      for (const lane of [-1.4, 1.4]) for (const wh of [-0.78, 0.78]) {
        const cx = w / 2 + (lane + wh) * S;
        g.fillStyle = 'rgba(55,22,12,.28)';
        g.fillRect(cx - 0.18 * S, 0, 0.36 * S, h);
      }
      g.restore();
    }
    // turning curves
    g.strokeStyle = 'rgba(55,22,12,.25)';
    g.lineWidth = 0.36 * S;
    for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) { g.beginPath(); g.arc(cx, cy, 1.6 * S, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = '#6d6b69';
    g.beginPath(); g.arc(w / 2, h / 2, 0.55 * S, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2b2522'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2;
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(w / 2 - 0.4 * S, h / 2 + k * 8); g.lineTo(w / 2 + 0.4 * S, h / 2 + k * 8); g.stroke(); }
  });
}

// landing pad: danger ring, engine burn and marks
export function landingTex() {
  return canvasTex('landing', 512, 512, (g, w, h) => {
    const r = rng(51);
    g.fillStyle = '#8e8984';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 4000, ['rgba(0,0,0,.12)', 'rgba(255,255,255,.08)'], [1, 3]);
    // joints between slabs
    g.strokeStyle = 'rgba(30,25,22,.35)'; g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    // red dust towards the edge
    let grd = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.5);
    grd.addColorStop(0, 'rgba(170,80,45,0)'); grd.addColorStop(1, 'rgba(170,80,45,.55)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // burn in the middle
    grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.22);
    grd.addColorStop(0, 'rgba(20,14,12,.85)'); grd.addColorStop(0.6, 'rgba(40,24,18,.45)'); grd.addColorStop(1, 'rgba(40,24,18,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // danger ring
    g.save();
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2); g.arc(w / 2, h / 2, w * 0.40, 0, Math.PI * 2, true); g.clip();
    hazard(g, 0, 0, w, h, 16);
    g.restore();
    g.strokeStyle = '#f2efe8'; g.lineWidth = 6;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, Math.PI * 2); g.stroke();
    // alignment marks
    g.fillStyle = '#f2efe8';
    for (let a = 0; a < 4; a++) {
      g.save(); g.translate(w / 2, h / 2); g.rotate(a * Math.PI / 2);
      g.beginPath(); g.moveTo(-10, -w * 0.36); g.lineTo(10, -w * 0.36); g.lineTo(0, -w * 0.31); g.fill();
      g.restore();
    }
  }, { wrap: false });
}

// solar cells (repeatable)
export function solarTex() {
  return canvasTex('solar', 128, 128, (g, w, h) => {
    g.fillStyle = '#0e1730';
    g.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const grd = g.createLinearGradient(x * s, y * s, x * s + s, y * s + s);
      grd.addColorStop(0, '#2a4a8c'); grd.addColorStop(1, '#162a5c');
      g.fillStyle = grd;
      g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      g.fillStyle = 'rgba(200,220,255,.18)';
      g.fillRect(x * s + 2, y * s + s / 2, s - 4, 1);
      g.fillRect(x * s + s / 2, y * s + 2, 1, s - 4);
    }
  });
}

// stencilled sign with the name of the project (not cached)
export function labelTex(text, accent) {
  return canvasTex(null, 512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = hex(accent);
    g.fillRect(8, 22, 14, 84);
    g.fillStyle = '#2b2a2c';
    g.font = '700 58px "Arial Narrow", "Roboto Condensed", system-ui, sans-serif';
    g.textBaseline = 'middle';
    let t = text.toUpperCase();
    while (g.measureText(t).width > w - 60 && t.length > 3) t = t.slice(0, -1);
    g.fillText(t, 38, 66);
  }, { wrap: false });
}

// radial halo (sky sprites, dust columns, steam clouds)
export function glowTex(key, stops, size = 256) {
  return canvasTex('glow:' + key, size, size, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    for (const [o, c] of stops) grd.addColorStop(o, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  }, { wrap: false });
}

// irregular dust cloud texture
export function dustCloudTex() {
  return canvasTex('dustcloud', 256, 128, (g, w, h) => {
    const r = rng(77);
    for (let i = 0; i < 26; i++) {
      let x = w * (0.15 + r() * 0.7), y = h * (0.35 + r() * 0.3), rad = 18 + r() * 40;
      x = Math.min(w - rad, Math.max(rad, x)); y = Math.min(h - rad, Math.max(rad, y)); // whole: a cut puff shows its edge in the sky
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,255,255,.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }, { wrap: false });
}
