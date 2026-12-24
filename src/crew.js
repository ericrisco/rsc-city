// The agents inside the HQ: who is at their desk, who goes to the café or the court when not
// working, who runs back when an order arrives and who goes home because you send them.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from './person.js';
import { STATUS_LABEL } from './kit.js';
import { groupsOf, movers, seatPlan, nameOf } from './copies.js';
import { icon } from './icons.js';
import { agentName } from './ui.js';
import { tagChip } from './tags.js';
import { say, ts } from './i18n.js';
import { createTable } from './hq/table.js';
import { createRide } from './skate/ride.js';
import { createSkater } from './skate/draw.js';
import { createPilot, PLACES, ENTRY } from './skate/pilot.js';

const SCALE = 1.25;
const DONE_AT_DESK_MS = 3 * 60_000; // when done, it waits at its desk with its hand up; then, a break
const WALK = 2.3, RUN = 5.6;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const PLACE = { desk: say('At its desk'), cafe: say('At the café'), court: say('On the court'), skate: say('Skating'), home: say('At home') };

// getHQ(), getCity(): the current HQ and city · called(id): you called it a moment ago
// held: ids of the agents who are with you (in the demo, nobody gives them work meanwhile)
export function createCrew({ scene, getHQ, getCity, onAgent, called, demo, held = new Set() }) {
  const people = new Map(); // agentId → record { id, person, agent, goal, spot, moving, … }
  let barista = null;
  const table = createTable(); // sips and toasts
  let match = false, yourSeat = null, yourPlace = null; // you are playing · where you are sitting, and where your head is
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- floating label: name (click = its chat), what it does and what it is doing ----------
  function makeLabel(rec) {
    const el = document.createElement('div');
    el.className = 'aanchor';
    const inner = document.createElement('button');
    inner.className = 'alabel';
    inner.addEventListener('pointerenter', () => { rec.over = true; });
    inner.addEventListener('pointerleave', () => { rec.over = false; });
    inner.addEventListener('pointerdown', (e) => e.stopPropagation()); // otherwise the camera captures the pointer and the click never arrives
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
    const doing = a.status === 'working' ? short(ts(a.activity), 30) : a.status === 'help' || a.status === 'done' ? STATUS_LABEL[a.status] : placeText(rec);
    const html = `${mark}<em>${esc(agentName(a.id))}</em>${tags ? tagChip(a.tag) : ''}${a.copy ? `<s class="cpy" style="--k:${rec.color || '#fff'}" title="${esc(nameOf(a.copy))}">${icon('branch', { size: 13 })}</s>` : ''}${full ? `<span>${esc(doing)}</span>` : ''}${subs ? `<u title="${say('Subagents: one more screen each')}">${icon('screen', { size: 11 })} ${subs}</u>` : ''}`;
    if (rec.html !== html) { rec.html = html; rec.pill.innerHTML = html; rec.size = null; rec.pill.title = `${agentName(a.id)}${a.tag ? ' · ' + a.tag : ''}: ${doing}. ${say('Click to open its chat')}`; }
    const cls = `alabel ${a.status}${full ? ' full' : ''}${tags ? '' : ' mini'}`;
    if (rec.cls !== cls) { rec.cls = cls; rec.pill.className = cls; rec.size = null; }
  }
  function placeText(rec) {
    if (rec.goal === 'home') return rec.moving ? say('Going home') : PLACE.home;
    if (rec.moving) return { desk: say('Back to its desk'), cafe: say('Off to the café'), court: say('Off to the court'), skate: say('Off to skate') }[rec.goal];
    return PLACE[rec.goal];
  }

  // ---------- places ----------
  function release(rec) {
    const s = rec.spot;
    if (s) { if (s.cup) table.end(s); s.takenBy = null; if (s.cup) s.cup.visible = false; if (s.setStatus) { s.setStatus('idle'); s.setSubs([]); } }
    rec.spot = null;
    speak(rec.id, ''); // what it was saying stays at the table
    getHQ().court.leave(rec.id);
    offBoard(rec);
  }
  // ---------- on the skatepark ----------
  const skaters = () => [...people.values()].filter((p) => p.goal === 'skate');
  function onBoard(rec) {
    const s = getHQ().skate, taken = new Set(skaters().map((p) => p.skate?.lane)), lane = [...Array(PLACES).keys()].find((k) => !taken.has(k));
    if (lane == null) return false;
    const ride = createRide(s.park), body = createSkater(rec.person, { size: SCALE, floor: s.y, ox: s.x, oz: s.z, look: 1 + lane + rec.id.length });
    ride.place(ENTRY.x, ENTRY.z, ENTRY.yaw);
    getCity().group.add(body.board);
    rec.skate = { lane, ride, body, pilot: createPilot(ride, lane) };
    return true;
  }
  function offBoard(rec) {
    if (!rec.skate) return;
    rec.skate.body.off(); rec.skate = null;
    rec.person.setPose('stand');
    const at = rec.person.root.position, y = getHQ().skate.height(at.x, at.z);
    if (y != null) at.y = y; // it may have been in the air
  }
  // the working copies: in a zone with more than one, everybody has their desk, next to those of their copy
  const plans = new Map(); // project → Map agent → { desk, copy }
  function arrange(projects, frozen) {
    for (const pr of projects) {
      const zone = getHQ().zones.get(pr.id), here = pr.agents.filter((a) => a.status !== 'home'), groups = groupsOf(here);
      if (!zone) continue;
      if (!groups.some((g) => g.copy)) { plans.delete(pr.id); zone.showCopies([]); continue; }
      const was = plans.get(pr.id) || new Map(here.flatMap((a) => { const r = people.get(a.id); return r?.goal === 'desk' && r.spot ? [[a.id, { desk: zone.desks.indexOf(r.spot), copy: a.copy?.id || '' }]] : []; }));
      const plan = seatPlan(zone.desks.length, here, was);
      plans.set(pr.id, plan);
      zone.showCopies(groups.filter((g) => g.copy).map((g) => ({ ...g, desks: g.agents.flatMap((a) => (plan.has(a.id) ? [plan.get(a.id).desk] : [])) })));
      for (const g of groups) for (const a of g.agents) { const r = people.get(a.id); if (r) r.color = g.color; }
      // whoever changes desk leaves theirs first: another one may be waiting for it
      const moves = movers(here.flatMap((a) => {
        const rec = people.get(a.id), to = plan.get(a.id)?.desk;
        return !rec || to == null || frozen.has(a.id) || rec.goal !== 'desk' || !rec.spot || zone.desks[to] === rec.spot ? [] : [[a.id, zone.desks[to].takenBy]];
      }));
      for (const id of moves) { const rec = people.get(id); release(rec); rec.reseat = true; }
    }
  }
  function freeDesk(rec) {
    const zone = getHQ().zones.get(rec.projectId);
    if (!zone) return null;
    // its usual desk if still free; otherwise, the first free one in the zone
    const mine = zone.desks[plans.get(rec.projectId)?.get(rec.id)?.desk ?? rec.deskNo];
    if (mine && !mine.takenBy) return mine;
    return zone.desks.find((d) => !d.takenBy && !d.reserved) || zone.desks.find((d) => !d.takenBy) || null;
  }
  function freeSeat() {
    const free = getHQ().seats.filter((s) => !s.takenBy);
    if (!free.length) return null;
    // sometimes, a table where someone already sits: chatting is better in company
    const taken = getHQ().seats.filter((s) => s.takenBy);
    if (taken.length && Math.random() < 0.65) {
      const t = taken[Math.floor(Math.random() * taken.length)];
      const near = free.filter((s) => s.look.distanceTo(t.look) < 0.6);
      if (near.length) return near[Math.floor(Math.random() * near.length)];
    }
    return free[Math.floor(Math.random() * free.length)];
  }

  // what it should do
  function wants(rec) {
    const a = rec.agent;
    if (a.status === 'home') return 'home';
    if (a.status === 'working' || a.status === 'help' || called(a.id)) return 'desk';
    if (a.status === 'done' && (a.idleMs ?? 0) < DONE_AT_DESK_MS && !(demo && rec.doneFor > 9)) return 'desk';
    return 'break';
  }
  function pickBreak(not) {
    const c = getHQ().court;
    if (not !== 'skate' && skaters().length < PLACES && Math.random() < (skaters().length ? 0.3 : 0.45)) return 'skate';
    const going = [...people.values()].filter((p) => p.goal === 'court').length;
    if (not !== 'court' && going + (match ? 1 : 0) < 6 && !c.full && (going === 1 || Math.random() < 0.6)) return 'court';
    return 'cafe';
  }

  const poseFor = (a) => (a.status === 'working' ? 'typing' : a.status === 'help' || a.status === 'done' ? 'hand' : 'idle');

  // ---------- moving ----------
  // leaves from where it is (or turns back if it was on its way) and goes to `goal`
  // seat: that one and no other · hurry: running
  function go(rec, goal, { instant = false, seat = null, hurry = false } = {}) {
    const hq = getHQ();
    const from = rec.moving ? null : rec.at;
    const wasHome = rec.goal === 'home' && !rec.moving;
    release(rec);
    rec.hurry = hurry;
    let spot = seat;
    if (goal === 'desk') { spot = freeDesk(rec); if (!spot) goal = 'cafe'; }
    if (goal === 'cafe' && !spot) { spot = freeSeat(); if (!spot) goal = hq.court.full ? 'cafe' : 'court'; }
    if (spot) spot.takenBy = rec.id;
    rec.goal = goal; rec.spot = spot; rec.until = 0;
    const place = goal === 'court' ? hq.courtPlace : goal === 'skate' ? hq.skatePlace : goal === 'home' ? hq.exit : spot?.place || hq.exit;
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
    // to the café, almost always passing by the bar first
    const order = goal === 'cafe' && spot && !seat && !wasHome && Math.random() < 0.6 ? hq.orders.find((o) => !o.takenBy) : null;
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
  // path from where it is now to the place `to`
  function legs(rec, from, to) {
    const hq = getHQ(), here = rec.person.root.position.clone();
    if (from) return hq.simplify([here, ...hq.route(from, to, rec.jit)]);
    // it was walking: it retraces its steps to where it started and, from there, to the new place (no detours)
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
    const urgent = rec.hurry || (rec.goal === 'desk' && (rec.agent.status === 'working' || called(rec.id)));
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
      if (!hq.court.join(rec.id, agentName(rec.id), p)) { go(rec, 'cafe'); return; } // there is no room for one more
      rec.until = rnd(60, 130);
    } else if (rec.goal === 'skate') {
      if (!p.root.parent) getCity().group.add(p.root);
      if (!onBoard(rec)) { go(rec, 'cafe'); return; } // the park is full
      rec.until = rnd(70, 150);
    } else if (rec.goal === 'cafe') {
      if (s) {
        p.root.position.copy(s.pos); p.root.rotation.y = s.yaw;
        p.setPose('sit', 'idle'); s.cup.visible = true;
        p.lookTarget = null;
      }
      rec.until = rnd(45, 110); rec.sipIn = rnd(3, 12);
    } else if (s) {
      p.root.position.copy(s.seat); p.root.rotation.y = s.yaw;
      p.setPose('sit', poseFor(rec.agent));
      rec.deskNo = hq.zones.get(rec.projectId).desks.indexOf(s);
      s.setStatus(['working', 'help', 'done'].includes(rec.agent.status) ? rec.agent.status : 'idle');
      s.setSubs(rec.agent.subagents || []);
    }
  }

  // its house: one of the nearest to the HQ
  function houseFor(id) {
    const list = getCity().houses;
    let h = 7;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return list[h % list.length];
  }

  // ---------- the data says how each one is ----------
  function sync(projects, { first = false, frozen = new Set() } = {}) {
    const seen = new Set();
    arrange(projects, frozen);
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
      const onBreak = rec.goal === 'cafe' || rec.goal === 'court' || rec.goal === 'skate';
      if (isNew) {
        if (first || want === 'home') go(rec, want === 'break' ? pickBreak() : want, { instant: true });
        else { rec.person.root.position.copy(getHQ().exit.out[0]); go(rec, want === 'break' ? pickBreak() : want); } // a new one comes in through the door
      } else if (want === 'break' ? !onBreak : (rec.goal !== want || rec.reseat) && !(want === 'desk' && rec.noDesk)) go(rec, want === 'break' ? pickBreak() : want);
      rec.reseat = false;
      rec.noDesk = want === 'desk' && rec.goal !== 'desk'; // no desks left: it works from the café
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

  // the HQ (or the city) was rebuilt: everyone to a new place, without walking
  function resettle() {
    barista = null; table.clear(); plans.clear();
    for (const rec of people.values()) {
      const p = rec.person;
      p.root.parent?.remove(p.root);
      offBoard(rec); p.setAir(false); p.path = null;
      rec.spot = null; rec.moving = false; rec.order = null; rec.wait = null;
      const want = rec.goal === 'cafe' || rec.goal === 'court' || rec.goal === 'skate' ? rec.goal : wants(rec) === 'break' ? pickBreak() : wants(rec);
      rec.goal = null; rec.at = getHQ().exit;
      getCity().group.add(p.root);
      go(rec, want, { instant: true });
    }
  }

  // ---------- you, among them ----------
  const near = (a, b) => a.distanceTo(b) < 0.6;
  const free = (rec) => !rec.person.dead && rec.agent.status !== 'home' && wants(rec) === 'break';
  // who plays with you: the ones on the court and, if they are few, the ones resting in the café and then the ones skating
  function callPlayers({ even = true } = {}) {
    const on = [...people.values()].filter((p) => p.goal === 'court' && !p.person.dead);
    const rest = [...people.values()].filter((p) => (p.goal === 'cafe' || p.goal === 'skate') && free(p)).sort((a, b) => (a.goal === 'skate') - (b.goal === 'skate'));
    for (const p of on.sort((a, b) => b.moving - a.moving).splice(0, Math.max(0, on.length - 5))) go(p, 'cafe'); // six and you do not fit: first the ones still on their way
    let n = on.length;
    while ((n < 3 || (even && n < 5 && n % 2 === 0)) && rest.length) { go(rest.shift(), 'court', { hurry: true }); n++; }
    return n;
  }
  const mates = (seat) => [...people.values()].filter((p) => p.goal === 'cafe' && !p.moving && p.spot && near(p.spot.look, seat.look));
  let callT = 0;
  const you = {
    // the match: from here until stopMatch nobody gets tired of playing; whoever gets work does leave
    startMatch() { match = true; callT = 0; return callPlayers(); },
    stopMatch() { match = false; },
    get coming() { return [...people.values()].filter((p) => p.goal === 'court' && p.moving).length; },
    // the table: `at` is your head, which they look at
    sit(seat, at) { seat.takenBy = 'you'; seat.cup.visible = true; yourSeat = seat; yourPlace = at; },
    stand() { if (!yourSeat) return; table.end(yourSeat); yourSeat.cup.visible = false; yourSeat.takenBy = null; yourSeat = null; yourPlace = null; for (const p of people.values()) speak(p.id, ''); },
    mates: (seat = yourSeat) => (seat ? mates(seat).filter((p) => !p.person.dead) : []), // the ones already sitting there
    // somebody who was sitting elsewhere comes to your table
    company() {
      const seat = yourSeat && getHQ().seats.find((s) => !s.takenBy && near(s.look, yourSeat.look));
      const rec = seat && [...people.values()].find((p) => p.goal === 'cafe' && !p.moving && p.spot && !near(p.spot.look, yourSeat.look) && free(p));
      if (rec) go(rec, 'cafe', { seat });
      return rec ? rec.id : null;
    },
    gesture: (kind, person, seat) => table.start(kind, person, seat),
    // whoever is free goes to the court; returns how many
    toCourt(ids) { const list = ids.map((id) => people.get(id)).filter((rec) => rec && free(rec) && rec.goal !== 'court'); for (const rec of list) go(rec, 'court', { hurry: true }); return list.length; },
  };
  // what somebody says, over their head
  function speak(id, text) {
    const rec = people.get(id);
    if (!rec || (rec.said || '') === text) return;
    rec.said = text;
    rec.bubble ||= rec.label.element.insertBefore(Object.assign(document.createElement('p'), { className: 'asay' }), rec.pill);
    rec.bubble.textContent = text;
    rec.bubble.classList.toggle('on', !!text);
  }
  let onClink = null;

  // ---------- every frame ----------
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
    if (match && (callT += dt) > 4) { callT = 0; callPlayers({ even: false }); }
    held.clear();
    table.update(dt, (seat) => onClink?.(seat));
    for (const rec of people.values()) {
      const p = rec.person;
      if (rec.goal === 'home' && !rec.moving) continue;
      if (rec.skate && p.dead && rec.skate.ride.mode !== 'bail') offBoard(rec); // somebody got it, and not a ramp
      if (frozen.has(rec.id)) { p.update(dt, t); continue; }
      if (rec.agent.status === 'done') rec.doneFor += dt;
      if (rec.moving && p.path && rec.route) {
        // where it has passed, in case it has to turn back
        const gone = rec.route.length - p.path.length;
        for (let i = rec.passed?.route === rec.route ? rec.passed.n : 0; i < gone; i++) rec.done.push(rec.route[i].clone());
        rec.passed = { route: rec.route, n: gone };
      }
      if (rec.wait && (rec.wait.t -= dt) <= 0) { const f = rec.wait.then; rec.wait = null; f(); }
      // it fell and got up again: back to the game
      if (rec.goal === 'court' && !rec.moving && !p.dead && !hq.court.game.has(rec.id) && !hq.court.join(rec.id, agentName(rec.id), p)) go(rec, 'cafe');
      if (rec.goal === 'skate' && !rec.moving && !p.dead && !rec.skate) go(rec, 'skate');
      const withYou = (match && rec.goal === 'court') || (yourSeat && rec.goal === 'cafe' && rec.spot && near(rec.spot.look, yourSeat.look));
      if (withYou) held.add(rec.id);
      if (rec.goal === 'cafe' && !rec.moving && rec.spot && !p.dead && (rec.sipIn -= dt) <= 0) { rec.sipIn = rnd(9, 26); table.start('sip', p, rec.spot); }
      if (withYou) { if (rec.goal === 'cafe') p.lookTarget = yourPlace; } else if (!rec.moving && (rec.goal === 'cafe' || rec.goal === 'court' || rec.goal === 'skate')) {
        // it rests for a while in each place
        if ((rec.until -= dt) <= 0) { if (wants(rec) === 'break') go(rec, pickBreak(Math.random() < 0.8 ? rec.goal : null)); else rec.until = 20; }
        else if (rec.goal === 'cafe' && rec.spot && chat) {
          const mates = [...people.values()].filter((q) => q !== rec && q.goal === 'cafe' && !q.moving && q.spot && q.spot.look.distanceTo(rec.spot.look) < 0.6);
          if (mates.length) { p.lookTarget = mates[0].person.root.position.clone().setY(1.6); if (Math.random() < 0.3) p.playOnce?.('dance', { upper: true }); } else p.lookTarget = null;
        }
      }
      if (rec.goal !== 'cafe' || rec.moving) p.lookTarget = null;
      if (rec.skate) { const { ride, pilot, body } = rec.skate; ride.step(Math.min(dt, 0.05), pilot.step(dt)); ride.pushing = ride.speed < 8 && !ride.crouch; body.update(ride, dt, t); continue; }
      p.update(dt, t);
      // it leaves the park on foot, over whatever there is
      if (rec.moving) { const y = hq.skate.height(p.root.position.x, p.root.position.z); if (y != null) p.root.position.y = y; }
    }
  }

  // ---------- labels: what shows, and keeping them apart ----------
  // view: { camera, open: id of the open zone, hidden, eye: position in play mode }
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
    // bottom to top: the one that covers another moves up until there is room (with a thread to its owner)
    list.sort((a, b) => b.y - a.y || a.x - b.x);
    // the zone signs do not move: the names get out of their way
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
    people, sync, resettle, update, updateLabels, remove, you, speak,
    set onClink(fn) { onClink = fn; },
    where: (id) => { const r = people.get(id); return r ? placeText(r) : ''; },
    // positions of those who are in the building (for the doors)
    get spots() { return [...people.values()].filter((r) => r.moving).map((r) => r.person.root.position); },
    onCourt: () => [...people.values()].filter((r) => r.goal === 'court' && !r.moving).length,
    onSkate: () => [...people.values()].filter((r) => r.skate).length,
    inCafe: () => [...people.values()].filter((r) => r.goal === 'cafe' && !r.moving).length,
  };
}
