// The map in the corner: what is around you, turned the way you look. What matters and is further away stays on the edge.
import * as THREE from 'three';
import { GANGS } from './raiders.js';
import { GOODS } from './pickups.js';

const S = 240, C = S / 2;
const css = (n) => '#' + n.toString(16).padStart(6, '0');
const _col = new THREE.Color();

export function drawMinimap(g, { me, yaw, turn, city, hq, world, solids, cars, mine, peds, police, raiders, pickups, pad, giants, area, time, fast }) {
  const range = world ? 170 : 62 + Math.min(34, fast * 1.4), sc = (C - 6) / range; // it opens up with the speed
  const s = Math.sin(turn), c = Math.cos(turn);
  // forward (where the camera looks) goes up
  const at = (x, z) => { const dx = (x - me.x) * sc, dz = (z - me.z) * sc; return [C + dx * c - dz * s, C + dx * s + dz * c]; };
  const near = (x, z, pad = 0) => Math.abs(x - me.x) < range * 1.45 + pad && Math.abs(z - me.z) < range * 1.45 + pad;
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath(); g.arc(C, C, C - 3, 0, Math.PI * 2); g.clip();
  g.fillStyle = 'rgba(12, 17, 33, .9)'; g.fillRect(0, 0, S, S);
  // from here on, in metres
  g.save();
  g.translate(C, C); g.transform(c * sc, s * sc, -s * sc, c * sc, 0, 0); g.translate(-me.x, -me.z);
  const rect = (a, col) => { g.fillStyle = col; g.fillRect(a.minX, a.minZ, a.maxX - a.minX, a.maxZ - a.minZ); };
  if (world) {
    g.strokeStyle = 'rgba(200, 215, 240, .35)';
    for (const r of world.roadsNear(me.x, me.z, range * 1.5)) { g.lineWidth = Math.max(4, r.w || 6); g.beginPath(); g.moveTo(r.ax, r.az); g.lineTo(r.bx, r.bz); g.stroke(); }
  }
  g.fillStyle = 'rgba(120, 140, 180, .16)'; g.fillRect(-city.sw / 2, -city.sd / 2, city.sw, city.sd);
  g.fillStyle = 'rgba(190, 206, 236, .42)';
  for (let a = 0; a <= city.n; a++) g.fillRect(city.roadX(a) - 3, -city.D / 2 - 3, 6, city.D + 6);
  for (let b = 0; b <= city.m; b++) g.fillRect(-city.W / 2 - 3, city.roadZ(b) - 3, city.W + 6, 6);
  if (hq) { rect(hq.campus, 'rgba(20, 28, 52, 1)'); rect(hq.bounds, 'rgba(56, 225, 255, .3)'); rect(hq.courtArea, 'rgba(255, 138, 61, .8)'); rect(hq.cafe, 'rgba(255, 210, 122, .55)'); rect(hq.pad, 'rgba(255, 255, 255, .2)'); for (const z of hq.zones.values()) rect(z, '#' + _col.set(z.accent).getHexString()); }
  for (const b of solids) if (!b.circle && !b.edge && !b.hq && near(b.minX, b.minZ, 30)) rect(b, 'rgba(86, 102, 142, .75)');
  if (area) { g.fillStyle = `rgba(80, 130, 255, ${0.16 + 0.1 * Math.sin(time * 6)})`; g.beginPath(); g.arc(area.x, area.z, area.r, 0, Math.PI * 2); g.fill(); }
  g.restore();

  const dot = (x, z, r, col, edge = false) => {
    let [px, py] = at(x, z);
    const d = Math.hypot(px - C, py - C), max = C - 9;
    if (d > max) { if (!edge) return; px = C + ((px - C) / d) * max; py = C + ((py - C) / d) * max; }
    g.fillStyle = col; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
  };
  for (const k of cars) if (k !== mine && near(k.mesh.position.x, k.mesh.position.z)) dot(k.mesh.position.x, k.mesh.position.z, k.police ? 3.4 : 2.6, k.wrecked ? '#555' : k.police ? '#7fa4ff' : '#aeb8d2');
  for (const p of peds) if (p.state === 'walk') dot(p.person.root.position.x, p.person.root.position.z, 1.7, '#ffd166');
  if (pickups) for (const k of pickups.items) { dot(k.g.position.x, k.g.position.z, 4, '#0b1020'); dot(k.g.position.x, k.g.position.z, 2.8, css(GOODS[k.kind])); }
  if (police) {
    const col = Math.sin(time * 12) > 0 ? '#ff3b4a' : '#3b7bff';
    for (const u of police.units) if (u.mode !== 'wreck') dot(u.mesh.position.x, u.mesh.position.z, 5, col, u.mode === 'chase');
    for (const k of police.cops) if (k.state === 'run') dot(k.pos.x, k.pos.z, 2.8, col);
    if (police.heli) { dot(police.heli.pos.x, police.heli.pos.z, 7, '#0b1020', true); dot(police.heli.pos.x, police.heli.pos.z, 5.5, col, true); }
  }
  if (raiders) {
    for (const u of raiders.cars) dot(u.pos.x, u.pos.z, 4, u.wreck ? '#555' : GANGS[u.g].css);
    for (const m of raiders.men) if (m.state === 'run') dot(m.pos.x, m.pos.z, 2.6, GANGS[m.g].css);
    for (const L of raiders.loot) dot(L.grp.position.x, L.grp.position.z, 3, '#4ade80');
  }
  if (hq) { const b = hq.bounds; dot((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 4.5, '#38e1ff', true); }
  if (pad) { dot(pad.x, pad.z, 7, '#0b1020', true); dot(pad.x, pad.z, 5, '#ffffff', true); } // what you can fly
  for (const k of giants || []) { dot(k.x, k.z, 9, '#0b1020', true); dot(k.x, k.z, 7, k.color, true); }
  // you
  g.translate(C, C); g.rotate(turn - yaw + Math.PI);
  g.fillStyle = '#ff8a3d'; g.strokeStyle = '#0b1020'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.stroke(); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(56, 225, 255, .45)'; g.lineWidth = 3;
  g.beginPath(); g.arc(C, C, C - 3, 0, Math.PI * 2); g.stroke();
}
