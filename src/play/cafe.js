// You at a table of the café with your agents: you drink, you toast, they tell you what they are up to (it comes from their
// session, nothing is sent to them) and you can challenge them to a match.
import * as THREE from 'three';
import { say } from '../i18n.js';

const TALK = 5.2, HUSH = 4.6; // a new line every so often, and how long it stays
const short = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
// what an agent can truthfully say: a = { title, status, project, team (agents in it), todo (tasks waiting) }
export function smallTalk(a) {
  const out = [], title = short(a.title, 70);
  if (title && a.status === 'done') out.push(say('I finished “{title}”. Have a look when you can.', { title }));
  if (title && a.status === 'idle') out.push(say('The last thing I had was “{title}”.', { title }));
  if (a.project && a.team > 1) out.push(say('There are {n} of us in {p}.', { n: a.team, p: a.project }));
  if (a.project && a.team === 1) out.push(say('In {p} I am on my own.', { p: a.project }));
  if (a.todo === 1) out.push(say('There is one task waiting on the board of {p}.', { p: a.project }));
  if (a.todo > 1) out.push(say('There are {n} tasks waiting on the board of {p}.', { n: a.todo, p: a.project }));
  if (a.status === 'done' || a.status === 'idle') out.push(say('I have nothing on. Do you have something for me?'), say('Shall we go to the court?'));
  return out;
}

export function createCafe({ hud, sound, view, getPerson, getCrew, about, onDrink }) {
  let seat = null, talkT = 0, sipT = 0, alone = 0, turn = 0, last = null, said = null, wave = 0;
  const said_ = new Map(); // agent → how many lines it has said
  const table = new THREE.Vector3(), head = new THREE.Vector3();
  const mates = () => getCrew()?.you.mates() || [];

  // who is already sitting at the table of that chair
  const company = (s) => (getCrew()?.you.mates(s) || []).map((m) => m.id);
  // the free chair you would take from here: where there is company, better
  function seatNear(pos, seats) {
    let hit = null, bd = Infinity;
    for (const s of seats) {
      if (s.takenBy || Math.abs(s.pos.y - pos.y) > 1) continue;
      const d = Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
      if (d > 2.3) continue;
      const k = d - (company(s).length ? 1.2 : 0);
      if (k < bd) { bd = k; hit = s; }
    }
    return hit;
  }

  function sit(s) {
    const crew = getCrew();
    if (!crew || s.takenBy) return false;
    seat = s;
    const p = getPerson();
    p.root.position.copy(s.pos); p.root.rotation.set(0, s.yaw, 0);
    p.setAir(false); p.setPose('sit', 'idle');
    p.moveYaw = null; p.aiming = false;
    head.copy(s.pos).setY(s.pos.y + 1.6);
    table.copy(s.look).setY(s.pos.y + 1.05);
    crew.you.sit(s, head);
    crew.onClink = () => sound.clink();
    talkT = 1.6; alone = 2; sipT = 0; last = null; said = null; said_.clear();
    // over your shoulder, with the table in front
    Object.assign(view, { yaw: s.yaw + Math.PI + 0.55, pitch: 0.3, dist: 4.6 });
    hud.seated(true);
    return true;
  }
  function stand() {
    if (!seat) return;
    const crew = getCrew(), p = getPerson();
    crew?.you.stand();
    if (crew) crew.onClink = null;
    seat = null; p.hands = null; p.lookTarget = null;
    p.setPose('stand');
    hud.seated(false);
  }

  function drink() {
    if (sipT > 0) return;
    if (!getCrew().you.gesture('sip', getPerson(), seat)) return;
    sipT = 2.7; wave = 1.3; // when the cup is at the mouth
  }
  function toast() {
    const list = mates(), crew = getCrew();
    if (sipT > 0 || !list.length) return;
    if (!crew.you.gesture('toast', getPerson(), seat)) return;
    sipT = 2;
    for (const m of list) { crew.you.gesture('toast', m.person, m.spot); crew.speak(m.id, say('Cheers!')); }
    said = list.map((m) => m.id); talkT = TALK;
  }
  // who `Enter` talks to: the last one who said something, or the first one at the table
  const partner = () => { const l = mates(); return l.find((m) => m.id === last) || l[0] || null; };
  // the whole table to the court; returns how many
  function challenge() {
    const crew = getCrew(), ids = mates().map((m) => m.id);
    for (const id of ids) crew.speak(id, '');
    return crew.you.toCourt(ids);
  }

  function update(dt, t, nameOf) {
    const crew = getCrew(), p = getPerson(), list = mates();
    sipT = Math.max(0, sipT - dt);
    if (wave > 0 && (wave -= dt) <= 0) onDrink();
    // at an empty table, somebody comes over
    if (!list.length) { if ((alone -= dt) <= 0) { alone = 9; crew.you.company(); } } else alone = 4;
    talkT -= dt;
    if (said && talkT < TALK - HUSH) { for (const id of said) crew.speak(id, ''); said = null; }
    if (talkT <= 0) {
      talkT = TALK;
      const m = list[turn++ % (list.length || 1)];
      if (m) {
        const lines = smallTalk(about(m.id) || {}), n = said_.get(m.id) || 0;
        said_.set(m.id, n + 1);
        last = m.id;
        if (lines.length) { crew.speak(m.id, lines[n % lines.length]); said = [m.id]; }
      }
    }
    const who = list.find((m) => m.id === said?.[0]) || list[0];
    p.lookTarget = who ? who.person.root.position : null;
    p.update(dt, t);
    const a = partner(), acts = [['E', say('drink')]];
    if (list.length) acts.push(['R', say('toast')]);
    if (a) acts.push(['Enter', say('talk to {name}', { name: nameOf(a.id) })], ['B', say('to the court!')]);
    acts.push(['F', say('stand up')]);
    hud.actions(acts);
  }

  return { seatNear, company, sit, stand, drink, toast, challenge, partner, update, table, get on() { return !!seat; }, get seat() { return seat; }, get mates() { return mates(); } };
}
