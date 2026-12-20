// Fondo del espacio: va pegado a la cámara (no se mueve al desplazarte)
// y se escala con el zoom para que siempre ocupe lo mismo en pantalla.
import * as THREE from 'three';
import { rng } from './kit.js';

function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function planetTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const r = rng(7);
  const bands = ['#2b3f8f', '#3654b0', '#4a6bd0', '#7f6bd6', '#5b4aa8', '#2f4aa0', '#6a8ee0', '#3a3f9a'];
  let y = 0;
  while (y < 512) {
    const h = 10 + r() * 46;
    g.fillStyle = bands[Math.floor(r() * bands.length)];
    g.fillRect(0, y, 1024, h);
    y += h;
  }
  // remolinos suaves
  g.globalAlpha = 0.25;
  for (let i = 0; i < 60; i++) {
    g.fillStyle = r() < 0.5 ? '#9fb4ff' : '#1d2a6b';
    g.beginPath();
    g.ellipse(r() * 1024, r() * 512, 20 + r() * 120, 4 + r() * 12, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createBackdrop() {
  const group = new THREE.Group();
  group.position.z = -4500; // muy lejos, detrás de todo
  const r = rng(42);

  // estrellas en tres capas de tamaño
  for (const [count, size, spread] of [[1400, 1.6, 1], [320, 2.8, 1], [60, 4.4, 1]]) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * 900 * spread;
      pos[i * 3 + 1] = (r() - 0.5) * 520 * spread;
      pos[i * 3 + 2] = 0;
      const tint = r();
      const c = tint < 0.15 ? [1, 0.82, 0.7] : tint < 0.3 ? [0.7, 0.85, 1] : [1, 1, 1];
      col.set(c, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    group.add(pts);
  }

  // nebulosas
  const neb = [
    [[0, 'rgba(139,92,246,0.55)'], [0.5, 'rgba(99,60,200,0.18)'], [1, 'rgba(0,0,0,0)'], -260, 120, 520],
    [[0, 'rgba(56,225,255,0.35)'], [0.5, 'rgba(30,120,200,0.12)'], [1, 'rgba(0,0,0,0)'], 260, 160, 440],
    [[0, 'rgba(244,114,182,0.30)'], [0.6, 'rgba(120,40,120,0.08)'], [1, 'rgba(0,0,0,0)'], 120, -40, 380],
  ];
  for (const [a, b, c, x, y, s] of neb) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([a, b, c]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.position.set(x, y, 10);
    sp.scale.set(s, s * 0.7, 1);
    group.add(sp);
  }

  // planeta gigante abajo a la izquierda, con atmósfera y anillos
  const planet = new THREE.Group();
  planet.position.set(-330, -250, 40);
  const body = new THREE.Mesh(new THREE.SphereGeometry(150, 64, 32), new THREE.MeshStandardMaterial({ map: planetTexture(), roughness: 0.9 }));
  body.rotation.z = 0.35;
  planet.add(body);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(160, 64, 32), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    uniforms: { c: { value: new THREE.Color(0x6aa8ff) } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 c; varying vec3 vN; void main(){ float i = pow(0.75 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(c * i * 2.2, i); }',
  }));
  planet.add(atmo);
  const rings = new THREE.Mesh(new THREE.RingGeometry(190, 260, 96), new THREE.MeshBasicMaterial({ color: 0x9fb2ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
  rings.rotation.x = 1.25;
  rings.rotation.y = 0.25;
  planet.add(rings);
  group.add(planet);

  // luna pequeña
  const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 24, 12), new THREE.MeshStandardMaterial({ color: 0xb9b2c9, roughness: 1, flatShading: true }));
  moon.position.set(330, 210, 40);
  group.add(moon);

  let t = 0;
  return {
    group,
    // halfHeight: media altura visible en unidades de mundo (sin zoom)
    update(dt, zoom, halfHeight = 260) {
      t += dt;
      group.scale.setScalar(halfHeight / 260 / zoom);
      body.rotation.y += dt * 0.01;
      moon.rotation.y += dt * 0.05;
    },
  };
}
