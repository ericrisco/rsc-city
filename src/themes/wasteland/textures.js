// Textures of the "Wasteland" painted on canvas only once (cached): cracked earth, broken
// asphalt with piled-up sand, rusty corrugated sheet, planks and riveted plates.
import * as THREE from 'three';
import { rng } from '../../kit.js';

const cache = new Map();
function canvasTex(key, w, h, draw, { wrap = true, srgb = true } = {}) {
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (key) cache.set(key, t);
  return t;
}
export function repeated(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}
function speckle(g, w, h, r, n, cols, size = [1, 3]) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[Math.floor(r() * cols.length)];
    const s = size[0] + r() * (size[1] - size[0]);
    g.fillRect(r() * w, r() * h, s, s);
  }
}
// network of cracks (polygons of dry mud): a grid with jitter, each point joined to its neighbours
function cracks(g, w, h, r, cell, color, width) {
  const nx = Math.round(w / cell), ny = Math.round(h / cell);
  const P = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const edge = i === 0 || j === 0 || i === nx || j === ny;
    // the edges repeat those of the opposite side: the texture can be repeated without seams
    const ii = i % nx, jj = j % ny;
    const rr = rng(1000 + ii * 31 + jj * 977 + cell);
    const jx = (rr() - 0.5) * cell * 0.7, jy = (rr() - 0.5) * cell * 0.7;
    P.push([i * cell + (edge && (i === 0 || i === nx) ? 0 : jx), j * cell + (edge && (j === 0 || j === ny) ? 0 : jy)]);
  }
  const at = (i, j) => P[j * (nx + 1) + i];
  g.strokeStyle = color;
  g.lineCap = 'round';
  const seg = (a, b) => {
    g.lineWidth = width * (0.6 + r() * 0.8);
    g.beginPath();
    g.moveTo(a[0], a[1]);
    const mx = (a[0] + b[0]) / 2 + (r() - 0.5) * cell * 0.25, my = (a[1] + b[1]) / 2 + (r() - 0.5) * cell * 0.25;
    g.quadraticCurveTo(mx, my, b[0], b[1]);
    g.stroke();
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    if (i < nx) seg(at(i, j), at(i + 1, j));
    if (j < ny) seg(at(i, j), at(i, j + 1));
    if (i < nx && j < ny && r() < 0.35) seg(at(i, j), at(i + 1, j + 1));
  }
}

// neutral grain with soft cracks (multiplies the vertex colour of the terrain)
export function groundTex() {
  return canvasTex('wl-ground', 512, 512, (g, w, h) => {
    const r = rng(17);
    const img = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 222 + Math.floor(r() * 33); img.data.set([v, v, v, 255], i * 4); }
    g.putImageData(img, 0, 0);
    cracks(g, w, h, r, 64, 'rgba(90,60,40,.16)', 2);
    speckle(g, w, h, r, 700, ['rgba(80,50,30,.25)', 'rgba(255,245,225,.35)'], [1, 3]);
  }, { srgb: false });
}

// cracked mud (lots and salt flats)
export function crackedTex(base = '#c9976a', line = 'rgba(70,40,22,.55)', key = 'mud') {
  return canvasTex('wl-cracked-' + key, 512, 512, (g, w, h) => {
    const r = rng(23);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 3000, ['rgba(0,0,0,.06)', 'rgba(255,240,210,.12)'], [1, 4]);
    // slightly lighter plates in the middle
    for (let i = 0; i < 40; i++) {
      const x = r() * w, y = r() * h, rad = 20 + r() * 50;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,240,210,.12)'); grd.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    cracks(g, w, h, r, 64, line, 3);
    cracks(g, w, h, r, 128, line, 4.5);
  });
}

// old asphalt: toasted grey, cracks, patches, a faded yellow line and sand on the edges
// (v = length of the street; 6 m wide, 24 m per tile)
export function roadTex() {
  return canvasTex('wl-road', 128, 512, (g, w, h) => {
    const r = rng(41);
    g.fillStyle = '#5a534b';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 4200, ['rgba(0,0,0,.18)', 'rgba(255,240,220,.10)', 'rgba(120,100,80,.25)'], [1, 2.5]);
    const S = w / 6;
    // darker repair patches
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(30,28,26,${0.25 + r() * 0.2})`; g.fillRect(r() * w * 0.7, r() * h, 12 + r() * 30, 18 + r() * 50); }
    // lengthwise and crocodile-skin cracks
    g.strokeStyle = 'rgba(25,20,16,.55)';
    for (let i = 0; i < 9; i++) {
      g.lineWidth = 1 + r() * 1.5;
      let x = r() * w, y = r() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 18; y += 8 + r() * 16; g.lineTo(x, y); }
      g.stroke();
    }
    // dashed yellow centre line, faded and worn away
    for (let y = 0; y < h; y += 64) {
      if (r() < 0.2) continue;
      g.fillStyle = `rgba(214,170,70,${0.45 + r() * 0.3})`;
      g.fillRect(w / 2 - 2, y + 4, 4, 34 - r() * 10);
    }
    // sand piled up on the sides (irregular edge)
    for (const side of [0, 1]) {
      for (let y = 0; y < h; y += 2) {
        const amp = 0.55 + 0.45 * Math.sin(y * 0.021 + side * 2) * Math.sin(y * 0.007 + 1 + side);
        const wd = (0.25 + amp * 0.75) * S + r() * 3;
        const grd = g.createLinearGradient(side ? w : 0, 0, side ? w - wd : wd, 0);
        grd.addColorStop(0, 'rgba(214,168,110,.95)');
        grd.addColorStop(0.7, 'rgba(214,168,110,.6)');
        grd.addColorStop(1, 'rgba(214,168,110,0)');
        g.fillStyle = grd;
        g.fillRect(side ? w - wd : 0, y, wd, 2);
      }
    }
    // wheel tracks in the sand
    g.fillStyle = 'rgba(40,30,22,.12)';
    for (const lane of [-1.4, 1.4]) for (const wh of [-0.75, 0.75]) g.fillRect(w / 2 + (lane + wh) * S - 3, 0, 6, h);
  });
}

// crossing: broken asphalt with tongues of sand coming in from a corner
export function crossTex() {
  return canvasTex('wl-cross', 256, 256, (g, w, h) => {
    const r = rng(43);
    g.fillStyle = '#5a534b';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 7000, ['rgba(0,0,0,.18)', 'rgba(255,240,220,.10)', 'rgba(120,100,80,.25)'], [1, 2.5]);
    cracks(g, w, h, r, 64, 'rgba(25,20,16,.45)', 1.6);
    for (const [cx, cy] of [[0, 0], [w, h], [w, 0]]) {
      const rad = 50 + r() * 60;
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grd.addColorStop(0, 'rgba(214,168,110,.95)'); grd.addColorStop(0.6, 'rgba(214,168,110,.55)'); grd.addColorStop(1, 'rgba(214,168,110,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
    // rusty manhole cover
    g.fillStyle = '#5e3a24';
    g.beginPath(); g.arc(w * 0.62, h * 0.4, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.stroke();
  });
}

// corrugated sheet: vertical waves, rust streaks and rivets (white = tinted with a colour)
export function corrugatedTex() {
  return canvasTex('wl-corr', 256, 256, (g, w, h) => {
    const r = rng(61);
    for (let x = 0; x < w; x++) {
      const v = 200 + Math.round(Math.sin((x / w) * Math.PI * 2 * 16) * 38);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, 0, 1, h);
    }
    // overlapping plates (two per tile) with joints
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(0, h / 2 - 2, w, 3);
    g.fillRect(0, 0, w, 2);
    // rust in stains and streaks
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h, rad = 6 + r() * 26;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(150,62,20,.55)'); grd.addColorStop(1, 'rgba(150,62,20,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 30; i++) {
      const x = r() * w, y = r() * h, len = 20 + r() * 70;
      const grd = g.createLinearGradient(0, y, 0, y + len);
      grd.addColorStop(0, 'rgba(120,48,16,.5)'); grd.addColorStop(1, 'rgba(120,48,16,0)');
      g.fillStyle = grd; g.fillRect(x, y, 2 + r() * 3, len);
    }
    g.fillStyle = 'rgba(30,20,15,.6)';
    for (let x = 6; x < w; x += 16) { g.fillRect(x, 6, 2, 2); g.fillRect(x, h / 2 + 4, 2, 2); }
  });
}

// container: wide vertical ribs, frame and flaking paint (white = tinted)
export function containerTex() {
  return canvasTex('wl-cont', 256, 128, (g, w, h) => {
    const r = rng(67);
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 0, 4, h); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 8, 0, 3, h); }
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    for (let i = 0; i < 18; i++) {
      const x = r() * w, y = r() * h, rad = 5 + r() * 18;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(120,52,20,.7)'); grd.addColorStop(1, 'rgba(120,52,20,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 16; i++) {
      const x = r() * w, y = h * 0.1 + r() * h * 0.3, len = 20 + r() * 60;
      const grd = g.createLinearGradient(0, y, 0, y + len);
      grd.addColorStop(0, 'rgba(110,44,16,.45)'); grd.addColorStop(1, 'rgba(110,44,16,0)');
      g.fillStyle = grd; g.fillRect(x, y, 2, len);
    }
  });
}

// worn wooden planks (boardwalk pavements)
export function plankTex() {
  return canvasTex('wl-plank', 256, 256, (g, w, h) => {
    const r = rng(71);
    const n = 8, s = h / n;
    for (let i = 0; i < n; i++) {
      const v = 150 + Math.floor(r() * 50);
      g.fillStyle = `rgb(${v},${Math.round(v * 0.78)},${Math.round(v * 0.55)})`;
      g.fillRect(0, i * s, w, s);
      g.fillStyle = 'rgba(60,40,24,.25)';
      for (let k = 0; k < 6; k++) g.fillRect(0, i * s + 3 + r() * (s - 6), w, 1);
      g.fillStyle = 'rgba(30,20,12,.7)';
      g.fillRect(0, i * s, w, 2);
      const cut = r() * w;
      g.fillRect(cut, i * s, 2, s);
      g.fillStyle = 'rgba(40,30,20,.8)';
      for (const x of [cut - 8, cut + 8]) { g.fillRect(x, i * s + 6, 2, 2); g.fillRect(x, i * s + s - 8, 2, 2); }
    }
    speckle(g, w, h, r, 500, ['rgba(214,168,110,.35)'], [1, 3]);
  });
}

// riveted scrap plates in different shades (pavements and yards)
export function plateTex() {
  return canvasTex('wl-plate', 256, 256, (g, w, h) => {
    const r = rng(73);
    g.fillStyle = '#6a645c';
    g.fillRect(0, 0, w, h);
    const tones = ['#8a837a', '#7a6e62', '#93887a', '#6e6a62', '#8a6a52', '#7e7a70'];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const ox = (r() - 0.5) * 6, oy = (r() - 0.5) * 6;
      g.fillStyle = tones[Math.floor(r() * tones.length)];
      g.fillRect(x * 64 + 2 + ox, y * 64 + 2 + oy, 62, 62);
      // anti-slip pattern on some
      if (r() < 0.35) { g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 0; k < 8; k++) for (let q = 0; q < 8; q++) g.fillRect(x * 64 + 6 + k * 7 + ox, y * 64 + 6 + q * 7 + oy + (k % 2) * 3, 4, 1.5); }
      const grd = g.createRadialGradient(x * 64 + 32, y * 64 + 32, 4, x * 64 + 32, y * 64 + 32, 46);
      grd.addColorStop(0, 'rgba(150,62,20,0)'); grd.addColorStop(1, `rgba(150,62,20,${0.15 + r() * 0.35})`);
      g.fillStyle = grd; g.fillRect(x * 64, y * 64, 64, 64);
      g.fillStyle = 'rgba(25,20,15,.7)';
      for (const [dx, dy] of [[6, 6], [56, 6], [6, 56], [56, 56]]) g.fillRect(x * 64 + dx + ox, y * 64 + dy + oy, 3, 3);
    }
    speckle(g, w, h, r, 900, ['rgba(214,168,110,.45)', 'rgba(0,0,0,.15)'], [1, 3]);
  });
}

// radial halo (sun, fire, dust columns)
export function glowTex(key, stops, size = 256) {
  return canvasTex('wl-glow:' + key, size, size, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    for (const [o, c] of stops) grd.addColorStop(o, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  }, { wrap: false });
}

// irregular, elongated dust cloud
export function dustTex() {
  return canvasTex('wl-dust', 256, 128, (g, w, h) => {
    const r = rng(79);
    for (let i = 0; i < 34; i++) {
      let x = w * (0.1 + r() * 0.8), y = h * (0.3 + r() * 0.4), rad = 16 + r() * 44;
      x = Math.min(w - rad, Math.max(rad, x)); y = Math.min(h - rad, Math.max(rad, y)); // whole: a cut puff shows its edge in the sky
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,255,255,.2)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }, { wrap: false });
}
