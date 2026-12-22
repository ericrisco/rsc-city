// Agentes en la calle (modo juego): cada agente baja a la puerta de su torre y hace
// corrillo con su nombre encima. Se les puede matar con cualquier arma o atropellándolos;
// al caer, play.js se pausa y main.js pregunta si de verdad lo eliminamos.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from '../person.js';

export function createStreetAgents({ scene, r, getAgents, getBuildings, onKilled }) {
  const list = []; // { id, agent, person, label, home, target, wait, state: 'idle'|'fly'|'down'|'gone', vel, spin, t }
  const _v = new THREE.Vector3();

  function doorOf(e) { return new THREE.Vector3(e.lot.x, 0.26, e.lot.z + e.b.W / 2 + 0.9); }

  function spawn() {
    clear();
    const blds = getBuildings();
    const agents = getAgents();
    const byProject = new Map();
    for (const a of agents) { if (!byProject.has(a.projectId)) byProject.set(a.projectId, []); byProject.get(a.projectId).push(a); }
    for (const [pid, group] of byProject) {
      const e = blds.get(pid);
      if (!e || !e.lot || !e.b) continue;
      const door = doorOf(e);
      group.forEach((a, i) => {
        const person = createPerson(a.id, a.provider, {});
        const ang = (i / Math.max(1, group.length)) * Math.PI * 2 + r() * 0.5;
        const rad = 0.9 + r() * 1.1;
        // en la acera, delante de la puerta (sin bajar a la calzada)
        // a la izquierda de la puerta: a la derecha está el cartel del proyecto
        const home = door.clone().add(new THREE.Vector3(-1.2 + Math.cos(ang) * rad * 1.2, 0, 0.3 + Math.sin(ang) * rad * 0.35));
        person.root.position.copy(home);
        person.root.scale.setScalar(1.25);
        person.root.rotation.y = Math.atan2(door.x - home.x, door.z + 0.3 - home.z);
        person.setPose('stand');
        scene.add(person.root);
        const el = document.createElement('div');
        el.className = 'agentname';
        el.textContent = a.name;
        const label = new CSS2DObject(el);
        label.position.set(0, 2.25, 0);
        person.root.add(label);
        list.push({ id: a.id, agent: a, person, label, home, target: null, wait: 1 + r() * 4, state: 'idle', vel: new THREE.Vector3(), spin: new THREE.Vector3(), t: 0, door });
      });
    }
  }

  function removeOne(s) {
    s.label.element.remove();
    s.person.root.remove(s.label);
    s.person.root.parent?.remove(s.person.root);
    s.state = 'gone';
  }
  function clear() { for (const s of list) removeOne(s); list.length = 0; }

  // le alcanza algo: cae muerto y sale despedido un poco
  function kill(s, vel) {
    if (s.state !== 'idle') return false;
    s.state = 'fly'; s.t = 0;
    s.vel.copy(vel || _v.set(0, 4, 0));
    s.spin.set((r() - 0.5) * 6, 0, (r() - 0.5) * 6);
    s.person.die?.();
    return true;
  }

  function update(dt, t) {
    for (const s of list) {
      if (s.state === 'gone') continue;
      const p = s.person.root.position;
      if (s.state === 'idle') {
        // corrillo: de vez en cuando dan unos pasos cerca de la puerta y vuelven
        if (s.target) {
          const dx = s.target.x - p.x, dz = s.target.z - p.z, d = Math.hypot(dx, dz);
          if (d < 0.15) { s.target = null; s.wait = 2 + r() * 5; s.person.setPose('stand'); }
          else {
            const sp = Math.min(d, 1.4 * dt);
            p.x += (dx / d) * sp; p.z += (dz / d) * sp;
            s.person.root.rotation.y = Math.atan2(dx, dz);
            s.person.setPose('walk');
          }
        } else if ((s.wait -= dt) <= 0) {
          const a = r() * Math.PI * 2, rr = r() * 1.6;
          s.target = s.home.clone().add(new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr * 0.3));
          s.target.x = Math.min(s.target.x, s.door.x + 1.2);
        }
      } else if (s.state === 'fly') {
        s.t += dt;
        s.vel.y -= 22 * dt;
        p.addScaledVector(s.vel, dt);
        s.person.root.rotation.x += s.spin.x * dt; s.person.root.rotation.z += s.spin.z * dt;
        if (p.y <= 0.26 && s.vel.y < 0) {
          p.y = 0.26; s.vel.set(0, 0, 0);
          s.person.root.rotation.x = 0; s.person.root.rotation.z = 0;
          s.state = 'down'; s.t = 0;
        }
      } else if (s.state === 'down') {
        s.t += dt;
        if (s.t > 0.9 && !s.asked) { s.asked = true; onKilled?.(s); }
      }
      s.person.update(dt, t);
    }
  }

  // tras la pregunta: eliminado → desaparece; perdonado → se levanta
  function resolve(s, deleted) {
    s.asked = false;
    if (deleted) { removeOne(s); return; }
    s.person.restore?.();
    s.person.root.rotation.set(0, s.person.root.rotation.y, 0);
    s.person.root.position.copy(s.home);
    s.person.setPose('stand');
    s.state = 'idle'; s.wait = 2;
  }

  // mientras estás dentro de su empresa, los de esa torre no están en la calle
  function hideProject(pid, hide) {
    for (const s of list) if (s.agent.projectId === pid && s.state !== 'gone') { s.person.root.visible = !hide; s.hidden = hide; }
  }

  return {
    spawn, clear, update, kill, resolve, hideProject,
    get targets() { return list.filter((s) => s.state === 'idle' && !s.hidden); },
  };
}
