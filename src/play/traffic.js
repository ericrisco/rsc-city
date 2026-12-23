// While you play, the drivers look ahead: they brake for you, for people, for the car in front and at the crossings,
// they pull over for a siren, and they hurry away from the shots.
import { bodyDist, dims } from './bodies.js';

const LOOK = 15;
export function createTraffic({ getCity, getPeople, getUnits, getYou, getSiren, horn }) {
  // free metres in front of a car
  function ahead(car) {
    const m = car.mesh, p = m.position, fx = Math.sin(m.rotation.y), fz = Math.cos(m.rotation.y), { hl, hw } = dims(m);
    let free = Infinity, who = null;
    const see = (x, z, wide, long, what) => {
      const dx = x - p.x, dz = z - p.z, along = dx * fx + dz * fz;
      if (along < 0.3 || along > LOOK + hl || Math.abs(dx * fz - dz * fx) > hw + wide) return;
      const f = Math.max(0, along - hl - long - 1.1);
      if (f < free) { free = f; who = what; }
    };
    const you = getYou();
    if (you && !you.inCar) {
      see(you.pos.x, you.pos.z, 0.75, 0.6, 'you');
      // next to the door: they slow down to see what you want
      if (free > 0.7 && Math.abs(you.pos.x - p.x) < 5 && Math.abs(you.pos.z - p.z) < 5 && bodyDist(m, you.pos.x, you.pos.z) < 2.2) { free = 0.7; who = 'door'; }
    }
    for (const q of getPeople()) see(q.x, q.z, 0.35, 0.5, 'someone');
    for (const u of getUnits()) see(u.mesh.position.x, u.mesh.position.z, 1.1, 1.8, 'police');
    const mine = getCity().cars, me = mine.indexOf(car);
    for (let i = 0; i < mine.length; i++) {
      const o = mine[i];
      if (o === car) continue;
      const q = o.mesh.position;
      if (Math.abs(q.x - p.x) > LOOK + 4 || Math.abs(q.z - p.z) > LOOK + 4) continue;
      const same = Math.sin(o.mesh.rotation.y) * fx + Math.cos(o.mesh.rotation.y) * fz;
      const still = o.driven || o.wrecked || o.stunned > 0;
      if (still || same > 0.6) see(q.x, q.z, dims(o.mesh).hw - 0.2, dims(o.mesh).hl, o.driven ? 'you' : 'car');
      // at a crossing somebody goes first; nobody waits for ever
      else if (Math.abs(same) < 0.6 && i < me && (car.waiting || 0) < 2.5) see(q.x, q.z, 1.2, 1.5, 'crossing');
    }
    const s = getSiren();
    if (s && Math.hypot(s.x - p.x, s.z - p.z) < 24 && free > 0) { free = 0; who = 'siren'; }
    if (who === 'you' && free < 1.5 && car.waiting > 1.2 && !(car.honked > 0)) { car.honked = 4; horn(p); }
    return { free, who };
  }
  return { ahead };
}
