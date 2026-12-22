// Sótano de un proyecto RSC: el cerebro (vault de Obsidian) como grafo holográfico.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { at, box, cyl, mat, hash, neonFrame, SPACE } from './kit.js';

export const BASEMENT_H = 4.6;
const FOLDER_COLORS = [0xa78bfa, 0x60a5fa, 0x34d399, 0xfbbf24, 0xf472b6, 0x22d3ee, 0xfb923c, 0xc084fc, 0x4ade80, 0xf87171];
const DAY = 24 * 3600_000;

// unlit: los nodos brillan en la sala oscura
const glow = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, toneMapped: false });

// lo grande que tiene que ser la sala para que el cerebro se vea bien: cada nota necesita ~1,4 m² de
// planta para no amontonarse (el grafo ocupa un disco de radio 0,36 × el ancho de la sala)
export function basementSize(W, notes = 0) {
  const r = Math.sqrt(Math.max(0, notes) * 1.4 / Math.PI);
  return Math.min(120, Math.max(W, r / 0.36 + 2));
}

export function createBasement(W, notes = 0) {
  const group = new THREE.Group();
  const inner = basementSize(W, notes);
  const half = inner / 2;
  const soil = 2.2; // grosor de tierra alrededor
  // más ancha → algo más alta (el grafo es 3D) y nodos algo más gordos, para que se lean de lejos
  const H = Math.max(BASEMENT_H, Math.min(16, inner * 0.3));
  const nodeK = Math.min(3, Math.max(1, Math.pow(inner / 16, 0.7)));

  // bloque de tierra con la sala recortada (sin techo: se mira desde arriba)
  // casco de la estación alrededor del núcleo
  const earth = 0x262c38, earthDark = 0x1a1f29, grass = SPACE.deckLight;
  const outer = inner + soil * 2;
  group.add(at(box(outer, 1.2, outer, earthDark), 0, -H - 0.6, 0)); // suelo de tierra
  const sideWalls = {};
  let i0 = 0;
  const mkSoil = (w, d, x, z, key) => {
    // el origen está abajo: al recortar, la tierra baja (no sube)
    const g = new THREE.Group();
    g.add(at(box(w, H, d, earth), 0, H / 2, 0));
    g.add(at(box(w, 0.35, d, grass), 0, H + 0.175, 0));
    for (let i = 0; i < 3; i++) g.add(at(box(w + 0.02, 0.12, d + 0.02, earthDark), 0, H - 1 - i * 1.2, 0));
    g.add(at(neonFrame(w + 0.04, d + 0.04, i0++ % 2 ? SPACE.cyan : SPACE.violet, 1.6), 0, H - 2.2, 0));
    g.position.set(x, -H, z);
    group.add(g);
    sideWalls[key] = g;
  };
  mkSoil(outer, soil, 0, -half - soil / 2, '-z');
  mkSoil(outer, soil, 0, half + soil / 2, '+z');
  mkSoil(soil, inner, -half - soil / 2, 0, '-x');
  mkSoil(soil, inner, half + soil / 2, 0, '+x');

  // fondo propio: al bajar al sótano el cielo del estilo (azul, nubes, sol) desaparece tras una
  // cúpula oscura con degradado (abajo casi negro, arriba violeta), para que la sala no flote en el día
  {
    const g = new THREE.SphereGeometry(140, 32, 16);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    const lo = new THREE.Color(0x07080f), hi = new THREE.Color(0x231a4a), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const k = THREE.MathUtils.smoothstep(pos.getY(i) / 140, -0.6, 0.9);
      c.copy(lo).lerp(hi, k);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
    dome.renderOrder = -5;
    dome.frustumCulled = false;
    dome.raycast = () => {};
    group.add(dome);
  }

  // la sala
  const room = new THREE.Group();
  room.position.y = -H;
  group.add(room);
  room.add(at(box(inner, 0.1, inner, 0x161827), 0, 0.05, 0));
  // rejilla del suelo
  const grid = new THREE.GridHelper(inner - 0.4, Math.round(inner), 0x7c3aed, 0x2e2a52);
  grid.position.y = 0.11;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  room.add(grid);
  // muros de hormigón interiores con tira LED
  const wallMat = mat(0x3b3f52);
  const ledMat = glow(0x8b5cf6);
  const walls = {};
  const mkWall = (len, key, x, z, ry) => {
    const g = new THREE.Group();
    g.add(at(box(len, H, 0.2, wallMat), 0, H / 2, 0));
    const led = new THREE.Mesh(new THREE.BoxGeometry(len - 0.4, 0.06, 0.04), ledMat);
    led.position.set(0, H - 0.5, 0.12);
    g.add(led);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    room.add(g);
    walls[key] = g;
  };
  mkWall(inner, '-z', 0, -half + 0.1, 0);
  mkWall(inner, '+z', 0, half - 0.1, Math.PI);
  mkWall(inner, '-x', -half + 0.1, 0, Math.PI / 2);
  mkWall(inner, '+x', half - 0.1, 0, -Math.PI / 2);

  // racks de servidores en las esquinas del fondo con lucecitas
  const blink = [];
  for (const [x, z] of [[-half + 0.7, -half + 0.6], [-half + 1.6, -half + 0.6], [half - 0.7, -half + 0.6], [half - 1.6, -half + 0.6]]) {
    const r = new THREE.Group();
    r.add(at(box(0.8, 2.2, 0.7, 0x1f2233), 0, 1.1, 0));
    for (let i = 0; i < 7; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), glow(i % 3 ? 0x22c55e : 0x8b5cf6));
      l.position.set(-0.25 + (i % 2) * 0.15, 0.4 + i * 0.25, 0.36);
      r.add(l);
      blink.push(l);
    }
    r.position.set(x, 0, z);
    room.add(r);
  }
  // proyector central
  room.add(at(cyl(1.3, 1.5, 0.3, 24, 0x2a2d40), 0, 0.15, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.05, 8, 48), glow(0xa78bfa));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.32;
  room.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(inner * 0.36, 1.1, H - 0.6, 32, 1, true), glow(0x8b5cf6, 0.06));
  beam.material.side = THREE.DoubleSide;
  beam.material.depthWrite = false;
  beam.position.y = 0.3 + (H - 0.6) / 2;
  room.add(beam);
  // luz morada para dar ambiente
  const light = new THREE.PointLight(0x8b5cf6, 30, inner * 1.5, 1.6);
  light.position.set(0, H * 0.7, 0);
  room.add(light);

  // --- grafo ---
  const graphG = new THREE.Group();
  graphG.position.y = 0.6 + (H - 1.2) / 2;
  room.add(graphG);
  let graph = null;
  const radius = inner * 0.36;

  function setGraph(data) {
    while (graphG.children.length) {
      const c = graphG.children.pop();
      c.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
    }
    const notes = data.notes;
    const idx = new Map(notes.map((n, i) => [n.id, i]));
    const links = data.links.map(([a, b]) => [idx.get(a), idx.get(b)]).filter(([a, b]) => a != null && b != null);
    const folders = [...new Set(notes.map((n) => n.folder))];
    const N = notes.length;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const h = hash(notes[i].id);
      pos[i * 3] = ((h & 1023) / 1023 - 0.5) * 2;
      pos[i * 3 + 1] = (((h >> 10) & 1023) / 1023 - 0.5) * 2;
      pos[i * 3 + 2] = (((h >> 20) & 1023) / 1023 - 0.5) * 2;
    }
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const nodes = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), N);
    nodes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const now = Date.now();
    const color = new THREE.Color();
    const sizes = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const n = notes[i];
      const fresh = now - n.mtime < DAY;
      // colores de la vista de grafo de Obsidian: gris lavanda, centros morados, recientes en blanco
      color.setHex(fresh ? 0xffffff : n.degree >= 30 ? 0x8b5cf6 : n.degree >= 8 ? 0xa78bfa : 0xc9c6e6);
      nodes.setColorAt(i, color);
      sizes[i] = (0.055 + Math.min(0.2, Math.sqrt(n.degree) * 0.035)) * nodeK;
    }
    graphG.add(nodes);
    const lineGeo = new THREE.BufferGeometry();
    const linePos = new Float32Array(links.length * 6);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x9d96c9, transparent: true, opacity: 0.22, toneMapped: false, depthWrite: false }));
    graphG.add(lines);
    // etiquetas de las notas más conectadas
    const top = notes.map((n, i) => [n.degree, i]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, i]) => i);
    const tags = top.map((i) => {
      const el = document.createElement('div');
      el.className = 'ntag';
      el.textContent = notes[i].title;
      const o = new CSS2DObject(el);
      o.center.set(0.5, 1.4);
      graphG.add(o);
      return [i, o];
    });
    graph = { notes, links, N, pos, vel, nodes, lines, linePos, sizes, tags, iter: 0, scale: 1, folders };
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let hovered = -1;

  // un paso de la simulación de fuerzas (repulsión + muelles + gravedad al centro)
  function step() {
    const { N, pos, vel, links } = graph;
    const k = 0.012, rep = 0.0018, grav = 0.012;
    for (let i = 0; i < N; i++) {
      let fx = -pos[i * 3] * grav, fy = -pos[i * 3 + 1] * grav * 1.6, fz = -pos[i * 3 + 2] * grav;
      for (let j = 0; j < N; j++) {
        if (i === j) continue;
        const dx = pos[i * 3] - pos[j * 3], dy = pos[i * 3 + 1] - pos[j * 3 + 1], dz = pos[i * 3 + 2] - pos[j * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz + 0.01;
        const f = rep / d2;
        fx += dx * f; fy += dy * f; fz += dz * f;
      }
      vel[i * 3] = (vel[i * 3] + fx) * 0.82;
      vel[i * 3 + 1] = (vel[i * 3 + 1] + fy) * 0.82;
      vel[i * 3 + 2] = (vel[i * 3 + 2] + fz) * 0.82;
    }
    for (const [a, b] of links) {
      const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const f = (d - 0.12) * k / d;
      vel[a * 3] += dx * f; vel[a * 3 + 1] += dy * f; vel[a * 3 + 2] += dz * f;
      vel[b * 3] -= dx * f; vel[b * 3 + 1] -= dy * f; vel[b * 3 + 2] -= dz * f;
    }
    for (let i = 0; i < N * 3; i++) pos[i] += vel[i];
    graph.iter++;
  }

  function draw(t) {
    const { N, pos, nodes, sizes, linePos, links, lines, tags } = graph;
    // encajar el grafo en el haz del proyector
    let maxR = 0.001, maxY = 0.001;
    for (let i = 0; i < N; i++) {
      maxR = Math.max(maxR, Math.hypot(pos[i * 3], pos[i * 3 + 2]));
      maxY = Math.max(maxY, Math.abs(pos[i * 3 + 1]));
    }
    // a lo ancho llena el haz del proyector; a lo alto, lo que quepa (se aplana como una galaxia)
    const s = radius / maxR;
    graph.scale += (s - graph.scale) * 0.1;
    const S = graph.scale, SY = Math.min(S, (H - 1.6) / 2 / maxY);
    const now = Date.now();
    for (let i = 0; i < N; i++) {
      v.set(pos[i * 3] * S, pos[i * 3 + 1] * SY, pos[i * 3 + 2] * S);
      const fresh = now - graph.notes[i].mtime < DAY;
      const r = sizes[i] * (i === hovered ? 2.2 : 1) * (fresh ? 1.3 + Math.sin(t * 5 + i) * 0.3 : 1);
      m4.compose(v, q, sc.set(r, r, r));
      nodes.setMatrixAt(i, m4);
    }
    nodes.instanceMatrix.needsUpdate = true;
    links.forEach(([a, b], k) => {
      linePos[k * 6] = pos[a * 3] * S; linePos[k * 6 + 1] = pos[a * 3 + 1] * SY; linePos[k * 6 + 2] = pos[a * 3 + 2] * S;
      linePos[k * 6 + 3] = pos[b * 3] * S; linePos[k * 6 + 4] = pos[b * 3 + 1] * SY; linePos[k * 6 + 5] = pos[b * 3 + 2] * S;
    });
    lines.geometry.attributes.position.needsUpdate = true;
    lines.geometry.computeBoundingSphere();
    nodes.computeBoundingSphere();
    for (const [i, o] of tags) o.position.set(pos[i * 3] * S, pos[i * 3 + 1] * SY + sizes[i], pos[i * 3 + 2] * S);
  }

  const basement = {
    group, walls, sideWalls, inner, H, hasGraph: () => !!graph,
    setGraph,
    setCut(frontKeys, a) {
      for (const [k, w] of Object.entries(walls)) w.scale.y = frontKeys.includes(k) ? 1 - a * 0.8 : 1;
      for (const [k, w] of Object.entries(sideWalls)) w.scale.y = frontKeys.includes(k) ? 1 - a * 0.82 : 1;
    },
    update(dt, t) {
      ring.rotation.z += dt * 0.6;
      beam.material.opacity = 0.05 + Math.sin(t * 2) * 0.015;
      blink.forEach((l, i) => { l.visible = Math.sin(t * (2 + (i % 5)) + i) > -0.3; });
      if (!graph) return;
      const steps = graph.iter < 400 ? (graph.N > 400 ? 1 : 3) : 0;
      for (let i = 0; i < steps; i++) step();
      graphG.rotation.y += dt * 0.12;
      draw(t);
    },
    // nota bajo el ratón
    pick(raycaster) {
      if (!graph) return null;
      const hits = raycaster.intersectObject(graph.nodes);
      const i = hits.length ? hits[0].instanceId : -1;
      hovered = i;
      return i >= 0 ? { ...graph.notes[i], links: graph.links.filter(([a, b]) => a === i || b === i).length } : null;
    },
    stats() {
      if (!graph) return null;
      const fresh = graph.notes.filter((n) => Date.now() - n.mtime < DAY).length;
      const top = graph.notes.map((n, i) => [n.degree, i]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([d, i]) => ({ title: graph.notes[i].title, degree: d }));
      return { notes: graph.N, links: graph.links.length, folders: graph.folders.filter(Boolean).length, fresh, top };
    },
    dispose() {
      group.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
    },
  };
  return basement;
}
