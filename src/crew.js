// Los agentes dentro de la sede: quién está en su mesa, quién se va al café o a la cancha cuando no
// trabaja, quién vuelve corriendo cuando le llega un encargo y quién se va a casa porque se lo mandas.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from './person.js';
import { STATUS_LABEL } from './kit.js';
import { icon } from './icons.js';
import { agentName } from './ui.js';
import { tagChip } from './tags.js';

const SCALE = 1.25;
const DONE_AT_DESK_MS = 3 * 60_000; // al terminar espera en su mesa con la mano levantada; luego, descanso
const WALK = 2.3, RUN = 5.6;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (s, n) => { s = String(s || '').replace(/^Ha terminado: /, ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const PLACE = { desk: 'En su mesa', cafe: 'En el café', court: 'En la cancha', home: 'En casa' };

// getHQ(), getCity(): la sede y la ciudad de ahora · called(id): le has llamado hace poco
export function createCrew({ scene, getHQ, getCity, onAgent, called, demo }) {
  const people = new Map(); // agentId → ficha { id, person, agent, goal, spot, moving, … }
  let barista = null;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- etiqueta flotante: nombre (clic = su chat), a qué se dedica y qué hace ----------
  function makeLabel(rec) {
    const el = document.createElement('div');
    el.className = 'aanchor';
    const inner = document.createElement('button');
    inner.className = 'alabel';
    inner.addEventListener('pointerenter', () => { rec.over = true; });
    inner.addEventListener('pointerleave', () => { rec.over = false; });
    inner.addEventListener('pointerdown', (e) => e.stopPropagation()); // si no, la cámara captura el puntero y el clic no llega
    inner.addEventListener('click', (e) => { e.stopPropagation(); onAgent(rec.id); });
    el.appendChild(inner);
    const obj = new CSS2DObject(el);
    obj.position.set(0, 2.05, 0);
    obj.center.set(0.5, 1);
    rec.person.root.add(obj);
    rec.label = obj; rec.pill = inner;
  }
  function drawLabel(rec, full, tags) {
    const a = rec.agent;
    const mark = { help: '<b>!</b>', done: '<b>✓</b>' }[a.status] || '<i></i>';
    const subs = a.subagents?.length || 0;
    const doing = a.status === 'working' ? short(a.activity, 30) : a.status === 'help' || a.status === 'done' ? STATUS_LABEL[a.status] : placeText(rec);
    const html = `${mark}<em>${esc(agentName(a.id))}</em>${tags ? tagChip(a.tag) : ''}${full ? `<span>${esc(doing)}</span>` : ''}${subs ? `<u title="Subagentes: una pantalla más cada uno">${icon('screen', { size: 11 })} ${subs}</u>` : ''}`;
    if (rec.html !== html) { rec.html = html; rec.pill.innerHTML = html; rec.size = null; rec.pill.title = `${agentName(a.id)}${a.tag ? ' · ' + a.tag : ''}: ${doing}. Clic para abrir su chat`; }
    const cls = `alabel ${a.status}${full ? ' full' : ''}${tags ? '' : ' mini'}`;
    if (rec.cls !== cls) { rec.cls = cls; rec.pill.className = cls; rec.size = null; }
  }
  function placeText(rec) {
    if (rec.goal === 'home') return rec.moving ? 'Se va a casa' : PLACE.home;
    if (rec.moving) return { desk: 'Vuelve a su mesa', cafe: 'Va al café', court: 'Va a la cancha' }[rec.goal];
    return PLACE[rec.goal];
  }

  // ---------- sitios ----------
  function release(rec) {
    const s = rec.spot;
    if (s) { s.takenBy = null; if (s.cup) s.cup.visible = false; if (s.setStatus) { s.setStatus('idle'); s.setSubs([]); } }
    rec.spot = null;
    getHQ().court.leave(rec.id);
  }
  function freeDesk(rec) {
    const zone = getHQ().zones.get(rec.projectId);
    if (!zone) return null;
    // su mesa de siempre, si sigue libre; si no, la primera libre de la zona
    const mine = zone.desks[rec.deskNo];
    if (mine && !mine.takenBy) return mine;
    return zone.desks.find((d) => !d.takenBy && !d.reserved) || zone.desks.find((d) => !d.takenBy) || null;
  }
  function freeSeat() {
    const free = getHQ().seats.filter((s) => !s.takenBy);
    if (!free.length) return null;
    // a veces, a la mesa donde ya hay alguien: se charla mejor acompañado
    const taken = getHQ().seats.filter((s) => s.takenBy);
    if (taken.length && Math.random() < 0.65) {
      const t = taken[Math.floor(Math.random() * taken.length)];
      const near = free.filter((s) => s.look.distanceTo(t.look) < 0.6);
      if (near.length) return near[Math.floor(Math.random() * near.length)];
    }
    return free[Math.floor(Math.random() * free.length)];
  }

  // qué le toca hacer
  function wants(rec) {
    const a = rec.agent;
    if (a.status === 'home') return 'home';
    if (a.status === 'working' || a.status === 'help' || called(a.id)) return 'desk';
    if (a.status === 'done' && (a.idleMs ?? 0) < DONE_AT_DESK_MS && !(demo && rec.doneFor > 9)) return 'desk';
    return 'break';
  }
  function pickBreak(not) {
    const c = getHQ().court;
    const going = [...people.values()].filter((p) => p.goal === 'court').length;
    if (not !== 'court' && going < 6 && !c.full && (going === 1 || Math.random() < 0.6)) return 'court';
    return 'cafe';
  }

  const poseFor = (a) => (a.status === 'working' ? 'typing' : a.status === 'help' || a.status === 'done' ? 'hand' : 'idle');

  // ---------- moverse ----------
  // sale de donde está (o da la vuelta si iba de camino) y va a `goal`
  function go(rec, goal, { instant = false } = {}) {
    const hq = getHQ();
    const from = rec.moving ? null : rec.at;
    const wasHome = rec.goal === 'home' && !rec.moving;
    release(rec);
    let spot = null;
    if (goal === 'desk') { spot = freeDesk(rec); if (!spot) goal = 'cafe'; }
    if (goal === 'cafe') { spot = freeSeat(); if (!spot) goal = hq.court.full ? 'cafe' : 'court'; }
    if (spot) spot.takenBy = rec.id;
    rec.goal = goal; rec.spot = spot; rec.until = 0;
    const place = goal === 'court' ? hq.courtPlace : goal === 'home' ? hq.exit : spot?.place || hq.exit;
    const p = rec.person;
    if (instant) { arrive(rec, place); return; }

    let pts;
    if (goal === 'home') pts = [...legs(rec, from, hq.exit), ...getCity().homeRoute(hq.gatePt, houseFor(rec.id))];
    else if (wasHome) {
      const house = houseFor(rec.id);
      house.residents.delete(rec.id);
      const street = getCity().homeRoute(hq.gatePt, house).reverse();
      p.root.position.copy(street[0]);
      getCity().group.add(p.root);
      pts = [...street, ...hq.route(hq.exit, place, rec.jit)];
    } else pts = legs(rec, from, place);
    // al café, casi siempre pasando antes por la barra
    const order = goal === 'cafe' && spot && !wasHome && Math.random() < 0.6 ? hq.orders.find((o) => !o.takenBy) : null;
    if (order) {
      order.takenBy = rec.id;
      walk(rec, [...legs(rec, from, order.place), order.pos], () => {
        p.root.rotation.y = order.yaw; p.setPose('stand');
        rec.wait = { t: rnd(2, 4), then: () => {
          order.takenBy = null;
          walk(rec, [...hq.simplify([p.root.position.clone(), ...hq.route(order.place, place, rec.jit)]), spot.pos], () => arrive(rec, place));
        } };
      }, order);
      return;
    }
    if (spot) pts.push(spot.pos || spot.seat);
    walk(rec, pts, () => arrive(rec, place));
  }
  // camino desde donde está ahora hasta el lugar `to`
  function legs(rec, from, to) {
    const hq = getHQ(), here = rec.person.root.position.clone();
    if (from) return hq.simplify([here, ...hq.route(from, to, rec.jit)]);
    // iba andando: deshace lo andado hasta su punto de partida y, de ahí, al sitio nuevo (sin rodeos)
    const back = [...(rec.done || [])].reverse();
    return hq.simplify([here, ...back, ...hq.route(rec.origin || hq.exit, to, rec.jit)]);
  }
  function walk(rec, pts, then, order = null) {
    const p = rec.person;
    if (rec.order && rec.order !== order && rec.order.takenBy === rec.id) rec.order.takenBy = null;
    rec.order = order;
    if (!rec.moving) { rec.origin = rec.at || getHQ().exit; rec.done = []; }
    rec.moving = true; rec.wait = null;
    rec.route = pts;
    const urgent = rec.goal === 'desk' && (rec.agent.status === 'working' || called(rec.id));
    p.walkSpeed = (urgent ? RUN : WALK) * rec.pace;
    p.walkTo(pts, then);
    p.setPose(urgent ? 'run' : 'walk');
  }
  function arrive(rec, place) {
    const p = rec.person, hq = getHQ();
    rec.moving = false; rec.at = place; rec.wait = null; rec.route = null;
    p.path = null;
    if (rec.goal === 'home') {
      p.root.visible = false;
      houseFor(rec.id).residents.add(rec.id);
      return;
    }
    p.root.visible = true;
    const s = rec.spot;
    if (rec.goal === 'court') {
      if (!p.root.parent) getCity().group.add(p.root);
      const o = place.out[0];
      if (Math.abs(p.root.position.x - o.x) + Math.abs(p.root.position.z - o.z) > 3) p.root.position.set(o.x + rnd(0, 6), o.y, o.z + rnd(-6, 6));
      hq.court.join(rec.id, agentName(rec.id), p);
      rec.until = rnd(60, 130);
    } else if (rec.goal === 'cafe') {
      if (s) {
        p.root.position.copy(s.pos); p.root.rotation.y = s.yaw;
        p.setPose('sit', 'idle'); s.cup.visible = true;
        p.lookTarget = null;
      }
      rec.until = rnd(45, 110);
    } else if (s) {
      p.root.position.copy(s.seat); p.root.rotation.y = s.yaw;
      p.setPose('sit', poseFor(rec.agent));
      rec.deskNo = hq.zones.get(rec.projectId).desks.indexOf(s);
      s.setStatus(['working', 'help', 'done'].includes(rec.agent.status) ? rec.agent.status : 'idle');
      s.setSubs(rec.agent.subagents || []);
    }
  }

  // su casa: una de las más cercanas a la sede
  function houseFor(id) {
    const list = getCity().houses;
    let h = 7;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return list[h % list.length];
  }

  // ---------- los datos dicen cómo está cada uno ----------
  function sync(projects, { first = false, frozen = new Set() } = {}) {
    const seen = new Set();
    for (const pr of projects) for (const a of pr.agents) {
      seen.add(a.id);
      let rec = people.get(a.id);
      const isNew = !rec;
      if (!rec) {
        const person = createPerson(a.id, a.provider);
        person.root.scale.setScalar(SCALE);
        person.root.userData.agentId = a.id;
        rec = { id: a.id, person, projectId: pr.id, agent: a, goal: null, at: getHQ().exit, spot: null, moving: false, jit: rnd(-0.9, 0.9), pace: rnd(0.9, 1.12), deskNo: -1, doneFor: 0, until: 0 };
        makeLabel(rec);
        people.set(a.id, rec);
        getCity().group.add(person.root);
      }
      const before = rec.agent.status;
      rec.agent = a; rec.projectId = pr.id;
      if (a.status !== 'done') rec.doneFor = 0;
      if (frozen.has(a.id)) continue;
      const want = wants(rec);
      const onBreak = rec.goal === 'cafe' || rec.goal === 'court';
      if (isNew) {
        if (first || want === 'home') go(rec, want === 'break' ? pickBreak() : want, { instant: true });
        else { rec.person.root.position.copy(getHQ().exit.out[0]); go(rec, want === 'break' ? pickBreak() : want); } // uno nuevo entra por la puerta
      } else if (want === 'break' ? !onBreak : rec.goal !== want && !(want === 'desk' && rec.noDesk)) go(rec, want === 'break' ? pickBreak() : want);
      rec.noDesk = want === 'desk' && rec.goal !== 'desk'; // no quedaban mesas: trabaja desde el café
      if (rec.goal === 'desk' && !rec.moving && rec.spot) {
        rec.person.setPose('sit', poseFor(a));
        rec.spot.setStatus(['working', 'help', 'done'].includes(a.status) ? a.status : 'idle');
        rec.spot.setSubs(a.subagents || []);
      }
      rec.changed = before !== a.status;
    }
    for (const rec of [...people.values()]) if (!seen.has(rec.id)) remove(rec);
  }
  function remove(rec) {
    release(rec);
    if (rec.order?.takenBy === rec.id) rec.order.takenBy = null;
    for (const h of getCity().houses) h.residents.delete(rec.id);
    rec.label.element.remove();
    rec.person.root.parent?.remove(rec.person.root);
    people.delete(rec.id);
  }

  // la sede (o la ciudad) se ha rehecho: todos a un sitio nuevo, sin paseos
  function resettle() {
    barista = null;
    for (const rec of people.values()) {
      const p = rec.person;
      p.root.parent?.remove(p.root);
      p.setAir(false); p.path = null;
      rec.spot = null; rec.moving = false; rec.order = null; rec.wait = null;
      const want = rec.goal === 'cafe' || rec.goal === 'court' ? rec.goal : wants(rec) === 'break' ? pickBreak() : wants(rec);
      rec.goal = null; rec.at = getHQ().exit;
      getCity().group.add(p.root);
      go(rec, want, { instant: true });
    }
  }

  // ---------- cada fotograma ----------
  const _w = new THREE.Vector3();
  let chatT = 0;
  function update(dt, t, frozen) {
    const hq = getHQ();
    if (!hq) return;
    if (!barista) {
      barista = createPerson('barista', 'claude', { shirt: 0x3f7f4a, logo: false });
      barista.root.scale.setScalar(SCALE);
      barista.root.position.copy(hq.barista.pos); barista.root.rotation.y = hq.barista.yaw;
      barista.setPose('stand');
      hq.group.parent.add(barista.root);
      hq.staff = barista.root;
    }
    barista.update(dt, t);
    chatT -= dt;
    const chat = chatT <= 0;
    if (chat) chatT = 3.5;
    for (const rec of people.values()) {
      const p = rec.person;
      if (rec.goal === 'home' && !rec.moving) continue;
      if (frozen.has(rec.id)) { p.update(dt, t); continue; }
      if (rec.agent.status === 'done') rec.doneFor += dt;
      if (rec.moving && p.path && rec.route) {
        // por dónde ha pasado, por si tiene que dar media vuelta
        const gone = rec.route.length - p.path.length;
        for (let i = rec.passed?.route === rec.route ? rec.passed.n : 0; i < gone; i++) rec.done.push(rec.route[i].clone());
        rec.passed = { route: rec.route, n: gone };
      }
      if (rec.wait && (rec.wait.t -= dt) <= 0) { const f = rec.wait.then; rec.wait = null; f(); }
      if (!rec.moving && (rec.goal === 'cafe' || rec.goal === 'court')) {
        // descansa un rato en cada sitio
        if ((rec.until -= dt) <= 0) { if (wants(rec) === 'break') go(rec, pickBreak(Math.random() < 0.8 ? rec.goal : null)); else rec.until = 20; }
        else if (rec.goal === 'cafe' && rec.spot && chat) {
          const mates = [...people.values()].filter((q) => q !== rec && q.goal === 'cafe' && !q.moving && q.spot && q.spot.look.distanceTo(rec.spot.look) < 0.6);
          if (mates.length) { p.lookTarget = mates[0].person.root.position.clone().setY(1.6); if (Math.random() < 0.3) p.playOnce?.('dance', { upper: true }); } else p.lookTarget = null;
        }
      }
      if (rec.goal !== 'cafe' || rec.moving) p.lookTarget = null;
      p.update(dt, t);
    }
  }

  // ---------- etiquetas: qué se ve y que no se pisen ----------
  // view: { camera, open: id de la zona abierta, hidden, eye: posición en el modo juego }
  let labT = 0;
  function updateLabels(dt, { camera, open, hidden, eye, hover, tags = true, signs = [] }) {
    if ((labT -= dt) > 0) return;
    labT = 0.08;
    const list = [];
    for (const rec of people.values()) {
      let show = !hidden && rec.person.root.visible && !(rec.goal === 'home' && !rec.moving);
      const full = open === rec.projectId || hover === rec.id || rec.over;
      rec.person.root.getWorldPosition(_w);
      if (show && eye) show = _w.distanceTo(eye) < 26;
      else if (show && open && open !== rec.projectId) show = false;
      rec.label.visible = show;
      if (!show) continue;
      drawLabel(rec, full, tags || full);
      _w.y += 2.05 * SCALE;
      _w.project(camera);
      if (_w.z > 1) continue;
      rec.size ||= [rec.pill.offsetWidth || 90, rec.pill.offsetHeight || 22];
      list.push({ rec, x: (_w.x * 0.5 + 0.5) * innerWidth, y: (-_w.y * 0.5 + 0.5) * innerHeight, w: rec.size[0], h: rec.size[1] });
    }
    // de abajo arriba: la que pisa a otra sube hasta dejar hueco (con un hilo hasta su dueño)
    list.sort((a, b) => b.y - a.y || a.x - b.x);
    // los carteles de las zonas no se mueven: los nombres se apartan de ellos
    const placed = [];
    for (const s of signs) {
      if (!s.visible) continue;
      s.getWorldPosition(_w).project(camera);
      const e = s.element;
      if (e.offsetWidth) placed.push({ x: (_w.x * 0.5 + 0.5) * innerWidth, y: (-_w.y * 0.5 + 0.5) * innerHeight, w: e.offsetWidth, h: e.offsetHeight });
    }
    for (const l of list) {
      let y = l.y;
      for (let k = 0; k < 14; k++) {
        const hit = placed.find((q) => Math.abs(q.x - l.x) < (q.w + l.w) / 2 + 3 && y > q.y - q.h - 2 && y - l.h - 2 < q.y);
        if (!hit) break;
        y = hit.y - hit.h - 3;
      }
      placed.push({ x: l.x, y, w: l.w, h: l.h });
      const lift = Math.round(l.y - y);
      if (l.rec.lift !== lift) { l.rec.lift = lift; l.rec.label.element.style.setProperty('--lift', lift + 'px'); }
    }
  }

  return {
    people, sync, resettle, update, updateLabels, remove,
    where: (id) => { const r = people.get(id); return r ? placeText(r) : ''; },
    // las posiciones de los que están en el edificio (para las puertas)
    get spots() { return [...people.values()].filter((r) => r.moving).map((r) => r.person.root.position); },
    onCourt: () => [...people.values()].filter((r) => r.goal === 'court' && !r.moving).length,
    inCafe: () => [...people.values()].filter((r) => r.goal === 'cafe' && !r.moving).length,
  };
}
