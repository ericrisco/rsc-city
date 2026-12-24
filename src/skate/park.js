// The skatepark, as numbers: how high the ground is at each point, where the lips of the ramps are and what can be grinded.
// Nothing is drawn here (that is draw.js) and nobody moves (that is ride.js). Local metres: the centre is (0, 0), the street
// is on +z and the building on -z.
export const PARK = { W: 44, D: 30 };

const arcLength = (R, H) => Math.sqrt(R * R - (R - H) * (R - H)); // how far from the lip its curve starts
const NONE = null;
const spot = (y, gx = 0, gz = 0, tag = '', lip = null) => ({ y, gx, gz, tag, lip });

// ---------- pieces ----------
// a straight quarter pipe: its lip goes through (x, z), it faces the opposite of (ox, oz) and measures 2·half along
function quarter({ x, z, ox, oz, half, R, H, deck = 0, tag }) {
  const L = arcLength(R, H), ax = -oz, az = ox;
  const lip = {
    H, R, L, deck, tag, round: false, x, z, ox, oz, half,
    // where a point is with respect to the lip: d > 0 is past it; s, how far along
    of: (px, pz) => ({ d: (px - x) * ox + (pz - z) * oz, s: (px - x) * ax + (pz - z) * az, ox, oz, ax, az }),
    at: (s, d) => ({ x: x + ax * s + ox * d, z: z + az * s + oz * d }),
    holds: (s) => Math.abs(s) <= half,
  };
  return {
    kind: 'quarter', lip, ends: { L, deck },
    at(px, pz) {
      const { d, s } = lip.of(px, pz), e = d + L;
      if (Math.abs(s) > half || e <= 0 || d > deck) return NONE;
      if (d >= 0) return spot(H, 0, 0, tag);
      const c = Math.sqrt(R * R - e * e), g = e / c;
      return spot(R - c, g * ox, g * oz, tag, lip);
    },
  };
}
// a bowl sunk into a raised square: the lip is a circle of radius r
function bowl({ x, z, hx, hz, r, R, H, tag }) {
  const L = arcLength(R, H);
  const lip = {
    H, R, L, deck: 1, tag, round: true, x, z, r, half: Math.PI * r,
    of(px, pz) { const dx = px - x, dz = pz - z, q = Math.hypot(dx, dz) || 1e-6, ox = dx / q, oz = dz / q; return { d: q - r, s: Math.atan2(dz, dx) * r, ox, oz, ax: -oz, az: ox }; },
    at(s, d) { const a = s / r; return { x: x + Math.cos(a) * (r + d), z: z + Math.sin(a) * (r + d) }; },
    holds: () => true,
  };
  return {
    kind: 'bowl', lip, hx, hz,
    at(px, pz) {
      if (Math.abs(px - x) > hx || Math.abs(pz - z) > hz) return NONE;
      const { d, ox, oz } = lip.of(px, pz), e = d + L;
      if (d >= 0) return spot(H, 0, 0, 'deck');
      if (e <= 0) return spot(0, 0, 0, tag);
      const c = Math.sqrt(R * R - e * e), g = e / c;
      return spot(R - c, g * ox, g * oz, tag, lip);
    },
  };
}
// a pyramid with a flat top
function funbox({ x, z, tx, tz, rx, rz, H }) {
  return {
    kind: 'funbox', x, z, tx, tz, rx, rz, H,
    at(px, pz) {
      const dx = px - x, dz = pz - z, kx = (tx + rx - Math.abs(dx)) / rx, kz = (tz + rz - Math.abs(dz)) / rz;
      if (kx <= 0 || kz <= 0) return NONE;
      if (kx >= 1 && kz >= 1) return spot(H, 0, 0, 'boxTop');
      return kx < kz ? spot(H * kx, (-Math.sign(dx) * H) / rx, 0, dx < 0 ? 'boxW' : 'boxE') : spot(H * kz, 0, (-Math.sign(dz) * H) / rz, 'boxSide');
    },
  };
}
// a slope along x, from y0 (at x0) to y1 (at x1). Stairs are one that shakes
function slope({ x0, x1, z0, z1, y0, y1, tag, stairs = 0 }) {
  const g = (y1 - y0) / (x1 - x0);
  return { kind: stairs ? 'stairs' : 'slope', x0, x1, z0, z1, y0, y1, stairs, at: (px, pz) => (px < x0 || px > x1 || pz < z0 || pz > z1 ? NONE : spot(y0 + (px - x0) * g, g, 0, tag)) };
}
const block = ({ x0, x1, z0, z1, H, tag = 'block', look }) => ({ kind: 'block', x0, x1, z0, z1, H, look, at: (px, pz) => (px < x0 || px > x1 || pz < z0 || pz > z1 ? NONE : spot(H, 0, 0, tag)) });

// ---------- this park ----------
export function createPark() {
  const DECK = 2.3, PLAT = 1.2;
  const pieces = [
    quarter({ x: -20.2, z: 0, ox: -1, oz: 0, half: 10.5, R: 3.5, H: 3.15, deck: 1.7, tag: 'wall' }), // the big wall
    quarter({ x: 20.4, z: -7.75, ox: 1, oz: 0, half: 7.25, R: 2.8, H: 2.4, deck: 1.5, tag: 'east' }),
    quarter({ x: -10.15, z: 9, ox: 1, oz: 0, half: 4.6, R: 2.4, H: 1.9, deck: 0.15, tag: 'spineW' }),
    quarter({ x: -9.85, z: 9, ox: -1, oz: 0, half: 4.6, R: 2.4, H: 1.9, deck: 0.15, tag: 'spineE' }),
    bowl({ x: 14.65, z: 8, hx: 7.15, hz: 6.5, r: 5.7, R: 2.5, H: DECK, tag: 'bowl' }),
    quarter({ x: 12.4, z: 1.5, ox: 0, oz: 1, half: 4, R: 2.6, H: DECK, tag: 'hipN' }),
    quarter({ x: 7.5, z: 5.2, ox: 1, oz: 0, half: 3.6, R: 2.6, H: DECK, tag: 'hipW' }),
    slope({ x0: 2, x1: 7.5, z0: 9.6, z1: 14.2, y0: 0, y1: DECK, tag: 'ramp' }), // up to the bowl
    funbox({ x: -3, z: -2, tx: 2.6, tz: 1.9, rx: 3.4, rz: 2.6, H: 1.15 }),
    block({ x0: -5.4, x1: -0.6, z0: -0.95, z1: -0.45, H: 1.55, look: 'ledge' }), // the ledge on top of the box
    slope({ x0: -19, x1: -14, z0: -15, z1: -11.2, y0: 0, y1: PLAT, tag: 'ramp' }),
    block({ x0: -14, x1: 2, z0: -15, z1: -11.2, H: PLAT, tag: 'platform', look: 'platform' }),
    slope({ x0: 2, x1: 5.4, z0: -15, z1: -11.2, y0: PLAT, y1: 0, tag: 'stairs', stairs: 7 }),
    block({ x0: 7, x1: 14, z0: -3.6, z1: -1.8, H: 0.3, look: 'pad' }), // for manuals
    block({ x0: -6, x1: 0.5, z0: 12, z1: 12.5, H: 0.5, look: 'ledge' }),
  ];

  // ---------- what can be grinded: lines of points { x, y, z } ----------
  const rails = [];
  const rail = (look, ...pts) => rails.push({ look, pts: pts.map(([x, y, z]) => ({ x, y, z })), closed: false, lip: null });
  rail('rail', [-10, 0.5, -2], [-5.6, 1.65, -2], [-0.4, 1.65, -2], [4, 0.5, -2]); // the kinked one, over the box
  rail('rail', [6, 0.5, -7], [13.5, 0.5, -7]);
  rail('rail', [1.4, PLAT + 0.62, -13.1], [2.2, PLAT + 0.62, -13.1], [5.9, 0.62, -13.1]); // handrail of the stairs
  rail('edge', [-5.4, 1.55, -0.45], [-0.6, 1.55, -0.45]);
  rail('edge', [-6, 0.5, 12], [0.5, 0.5, 12]);
  rail('edge', [-14, PLAT, -11.2], [2, PLAT, -11.2]);
  rail('edge', [7, 0.3, -1.8], [14, 0.3, -1.8]);
  for (const { lip } of pieces) {
    if (!lip) continue;
    if (lip.round) {
      const n = 48;
      rails.push({ look: 'coping', closed: true, lip, pts: Array.from({ length: n + 1 }, (_, i) => ({ ...lip.at((i / n) * Math.PI * 2 * lip.r, 0), y: lip.H })) });
    } else rails.push({ look: 'coping', closed: false, lip, pts: [-lip.half, lip.half].map((s) => ({ ...lip.at(s, 0), y: lip.H })) });
  }
  for (const r of rails) {
    r.len = 0;
    r.segs = r.pts.slice(1).map((b, i) => { const a = r.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), s = { a, l, from: r.len, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l, dz: (b.z - a.z) / l }; r.len += l; return s; });
  }

  // the ground at a point: of all the pieces, the highest
  const flat = spot(0, 0, 0, 'flat');
  function ground(x, z) {
    let best = flat;
    for (const p of pieces) { const s = p.at(x, z); if (s && (s.y > best.y || (best === flat && s.y >= 0))) best = s; }
    return best;
  }
  // what a car runs into: everything high. [x0, x1, z0, z1]
  const walls = pieces.filter((p) => !['pad', 'ledge'].includes(p.look)).map((p) => {
    if (p.kind === 'bowl') return [p.lip.x - p.hx, p.lip.x + p.hx, p.lip.z - p.hz, p.lip.z + p.hz];
    if (p.kind === 'funbox') return [p.x - p.tx - p.rx * 0.8, p.x + p.tx + p.rx * 0.8, p.z - p.tz - p.rz * 0.8, p.z + p.tz + p.rz * 0.8];
    if (p.kind !== 'quarter') return [p.x0, p.x1, p.z0, p.z1];
    const { lip } = p, a = lip.at(-lip.half, -lip.L * 0.6), b = lip.at(lip.half, lip.deck); // its first palm of curve does not stop a wheel
    return [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)];
  });
  const inside = (x, z, more = 0) => Math.abs(x) <= PARK.W / 2 + more && Math.abs(z) <= PARK.D / 2 + more;

  // a point of a rail, by its length
  function along(rail_, s) {
    const seg = rail_.segs.find((q) => s <= q.from + q.l) || rail_.segs.at(-1), k = s - seg.from;
    return { x: seg.a.x + seg.dx * k, y: seg.a.y + seg.dy * k, z: seg.a.z + seg.dz * k, dx: seg.dx, dy: seg.dy, dz: seg.dz };
  }
  // the nearest rail within reach: `wide` metres to the sides, from `below` under it to `above` over it
  function railNear(x, y, z, wide, below, above) {
    let hit = null, bd = wide;
    for (const r of rails) for (const q of r.segs) {
      const k = Math.max(0, Math.min(q.l, ((x - q.a.x) * q.dx + (z - q.a.z) * q.dz) / Math.max(0.2, q.dx * q.dx + q.dz * q.dz)));
      const d = Math.hypot(q.a.x + q.dx * k - x, q.a.z + q.dz * k - z), dy = y - (q.a.y + q.dy * k);
      if (d < bd && dy > -below && dy < above) { bd = d; hit = { rail: r, s: q.from + k }; }
    }
    return hit;
  }

  // jumps with a name: from where you leave to where you land
  const gaps = [
    { id: 'box', from: ['boxW', 'boxE'], to: ['boxE', 'boxW'], cross: true, pts: 500 },
    { id: 'stairs', from: ['platform'], to: ['flat', 'east'], test: (a, b) => a.z < -11 && b.z < -10.5 && b.x > 5.2, pts: 750 },
    { id: 'spine', from: ['spineW', 'spineE'], to: ['spineE', 'spineW'], cross: true, pts: 1000 },
    { id: 'bowl', from: ['hipN', 'hipW', 'ramp', 'east'], to: ['bowl'], pts: 1500 },
    { id: 'out', from: ['bowl'], to: ['hipN', 'hipW', 'flat', 'east'], pts: 2000 },
  ];
  const gapOf = (a, b) => gaps.find((g) => g.from.includes(a.tag) && g.to.includes(b.tag) && (!g.cross || a.tag !== b.tag) && (!g.test || g.test(a, b))) || null;

  // S-K-A-T-E and the disc: in the places a good line goes through
  const letters = [
    { id: 'S', x: -3, y: 3, z: -2 }, { id: 'K', x: 9.75, y: 1.4, z: -7 }, { id: 'A', x: -10, y: 3.6, z: 9 }, { id: 'T', x: 3.8, y: 2.3, z: -13.1 }, { id: 'E', x: 14.65, y: 1, z: 8 },
  ];
  const disc = { id: 'disc', x: -20.1, y: 7.2, z: 9.3 }; // very high, over the far end of the big wall
  return { ...PARK, pieces, walls, rails, ground, inside, along, railNear, gaps, gapOf, letters, disc, start: { x: 6, z: -0.6, yaw: -Math.PI / 2 }, height: (x, z) => (inside(x, z) ? ground(x, z).y : 0) };
}
