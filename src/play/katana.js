// Katana del modo juego: el arma, la estela del tajo y el corte en dos (estilo dibujo: chispas, sin sangre).
import * as THREE from 'three';
import { neon } from '../kit.js';

export function makeKatana() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.9, roughness: 0.18 });
  const wrap = new THREE.MeshStandardMaterial({ color: 0x1b1b24, roughness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 });
  // empuñadura (tsuka) con el trenzado en rombos
  const tsuka = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.42, 8), wrap);
  tsuka.position.y = 0.0;
  g.add(tsuka);
  for (let i = 0; i < 5; i++) {
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.7 }));
    d.scale.set(1, 1.4, 0.5);
    d.position.set(0, -0.16 + i * 0.08, 0.036);
    g.add(d);
  }
  const kashira = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.04, 8), gold);
  kashira.position.y = -0.23;
  g.add(kashira);
  // guarda (tsuba) y collar (habaki)
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 10), gold);
  tsuba.position.y = 0.225;
  g.add(tsuba);
  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.03), gold);
  habaki.position.y = 0.27;
  g.add(habaki);
  // hoja curvada: varios tramos que se inclinan un poco
  const blade = new THREE.Group();
  const SEG = 6, L = 1.05;
  for (let i = 0; i < SEG; i++) {
    const t0 = i / SEG;
    const w = 0.052 * (1 - t0 * 0.25);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.014, L / SEG + 0.01, w), steel);
    seg.position.set(0, 0.3 + (t0 + 0.5 / SEG) * L, -Math.pow(t0, 2) * 0.09);
    seg.rotation.x = t0 * 0.18;
    blade.add(seg);
    // filo que brilla (con el bloom se ve la línea de luz)
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.006, L / SEG + 0.01, 0.008), neon(0xbfeaff, 1.6));
    edge.position.set(0, seg.position.y, seg.position.z + w / 2);
    edge.rotation.x = seg.rotation.x;
    blade.add(edge);
  }
  // punta
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 4), steel);
  tip.position.set(0, 0.3 + L + 0.05, -0.1);
  tip.rotation.x = 0.2;
  blade.add(tip);
  g.add(blade);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// estela del tajo: un arco de luz que se desvanece
const trailGeo = new THREE.RingGeometry(1.2, 2.5, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
export function slashTrail(scene, pos, yaw, fx) {
  const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcff4ff).multiplyScalar(2.2), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  m.rotation.set(-Math.PI / 2, 0, yaw - Math.PI / 2);
  m.position.copy(pos);
  m.position.y += 1.25;
  scene.add(m);
  fx.push({ trail: m, life: 0.22, max: 0.22 });
}

// partir a alguien en dos: usa person.split() si existe; si no, sale volando entero
export function cutPerson(scene, person, dir, r) {
  const v = (up, side) => new THREE.Vector3(dir.x * 3 + (r() - 0.5) * 3 + side.x, up, dir.z * 3 + (r() - 0.5) * 3 + side.z);
  const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(2);
  if (person.split) {
    const { upper, lower } = person.split();
    return [
      { o: upper, v: v(9 + r() * 3, side), s: new THREE.Vector3((r() - 0.5) * 12, 0, (r() - 0.5) * 12) },
      { o: lower, v: v(2.5, side.clone().multiplyScalar(-0.3)), s: new THREE.Vector3((r() - 0.5) * 3, 0, (r() - 0.5) * 6) },
    ];
  }
  return [{ o: person.root, v: v(9, side), s: new THREE.Vector3((r() - 0.5) * 14, 0, (r() - 0.5) * 14) }];
}
