// Gestures at a table of the café: a sip and a toast. The cup goes from the table to the hand and back.
import * as THREE from 'three';

const SIP = 2.6, TOAST = 1.9;
const smooth = (a, b, x) => { const e = Math.max(0, Math.min(1, (x - a) / (b - a))); return e * e * (3 - 2 * e); };
// how the hand moves in each gesture: 0 = the cup on the table, 1 = at the mouth (or up, in a toast)
export const lift = (kind, t) => (kind === 'sip' ? smooth(0.45, 1.05, t) - smooth(1.75, 2.3, t) : smooth(0.3, 0.75, t) - smooth(1.25, 1.75, t));

export function createTable() {
  const doing = new Map(); // seat → { person, kind, t, home, hand, … }
  const _head = new THREE.Vector3(), _base = new THREE.Vector3();
  function start(kind, person, seat) {
    if (!seat.cup || doing.get(seat)?.kind === 'toast' || (kind === 'sip' && doing.has(seat))) return false;
    end(seat); // a toast interrupts a sip
    doing.set(seat, { person, kind, t: 0, home: seat.cup.position.clone(), hand: new THREE.Vector3(), hands: { R: null, L: null }, clinked: false });
    return true;
  }
  function end(seat) {
    const d = doing.get(seat);
    if (!d) return;
    seat.cup.position.copy(d.home); seat.cup.rotation.set(0, 0, 0);
    d.person.hands = null;
    doing.delete(seat);
  }
  // onClink: the cups meet
  function update(dt, onClink) {
    for (const [seat, d] of doing) {
      d.t += dt;
      if (d.t >= (d.kind === 'sip' ? SIP : TOAST) || d.person.dead) { end(seat); continue; }
      const root = d.person.root, yaw = root.rotation.y, s = Math.sin(yaw), c = Math.cos(yaw), k = lift(d.kind, d.t);
      seat.cup.parent.getWorldPosition(_base);
      const hx = _base.x + d.home.x, hy = _base.y + d.home.y, hz = _base.z + d.home.z;
      if (d.person.headG) d.person.headG.getWorldPosition(_head); else _head.copy(root.position).setY(root.position.y + 1.6);
      // at the mouth, or in front and high to meet the others
      if (d.kind === 'sip') _head.set(_head.x + s * 0.24, _head.y + 0.05, _head.z + c * 0.24); else _head.set(root.position.x + s * 0.62 - c * 0.12, _head.y - 0.16, root.position.z + c * 0.62 + s * 0.12);
      d.hand.set(hx + (_head.x - hx) * k, hy + (_head.y - hy) * k, hz + (_head.z - hz) * k);
      d.hands.R = d.hand; d.person.hands = d.hands;
      // the cup leaves the table when the hand has reached it
      const held = d.t > 0.3;
      if (held) seat.cup.position.set(d.hand.x - _base.x + s * 0.06, d.hand.y - _base.y, d.hand.z - _base.z + c * 0.06);
      // tilted towards the mouth
      const tilt = d.kind === 'sip' ? smooth(1.0, 1.3, d.t) - smooth(1.6, 1.85, d.t) : 0;
      seat.cup.rotation.set(-tilt * 0.9 * c, 0, tilt * 0.9 * s);
      if (d.kind === 'toast' && !d.clinked && d.t > 0.8) { d.clinked = true; onClink?.(seat); }
    }
  }
  return { start, end, update, busy: (seat) => doing.has(seat), clear() { for (const s of [...doing.keys()]) end(s); } };
}
