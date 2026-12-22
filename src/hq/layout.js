// El plano de la sede: reparte la nave en zonas (una por proyecto, según lo grande que es) a los
// lados de un pasillo, con el café en un extremo. Solo cuentas: aquí no se dibuja nada.
// Coordenadas locales: el centro de la nave es (0, 0); +x hacia el café y la cancha, +z hacia la calle.

export const BAND = 12; // fondo de una fila de zonas
export const HALL = 4.6; // ancho del pasillo
export const CAFE_W = 17;
const LANE = 1.9; // carril libre dentro de la zona, de la puerta a las mesas
export const COL = 1.95; // ancho de una mesa
export const ROW0 = 2.95, ROW_STEP = 4.2; // filas de mesas enfrentadas, desde la puerta hacia dentro
const HALF = BAND / 2;
const ALLEY = 1.7; // pasillito hacia las zonas pequeñas del fondo
const MAX_W = 104;

// mesas de un proyecto: una por agente, alguna libre y más cuanto más código tiene
export function desksFor(p) {
  const n = Math.max(p.agents + 1, 2 + Math.min(6, Math.floor((p.loc || 0) / 60_000)));
  return Math.min(48, n + (n % 2));
}
// metros cuadrados: crece con la raíz de las líneas (el doble de código no es el doble de zona)
export const areaFor = (loc) => 44 + 0.22 * Math.sqrt(loc || 0);

const minWidth = (desks, perCol, extra) => LANE + Math.ceil(desks / perCol) * COL + extra;

// projects: [{ id, loc, agents, brain }] → { W, D, officeW, spines, zones, hallX, cafe }
export function layoutHQ(projects) {
  const items = projects.map((p) => {
    const desks = desksFor(p), area = areaFor(p.loc);
    return { ...p, desks, area, full: area / BAND >= 9.2 || desks > 8 };
  }).sort((a, b) => b.area - a.area || a.id.localeCompare(b.id));

  // columnas: una zona grande a todo el fondo, o dos pequeñas una detrás de otra
  const cols = [];
  const small = [];
  const fullW = (p) => Math.max(minWidth(p.desks, 4, 1.0), 8, p.area / BAND);
  const halfW = (p) => Math.max(minWidth(p.desks, 2, p.brain ? 2.6 : 1.2), 7.6, p.area / HALF);
  for (const p of items) if (p.full) cols.push({ w: fullW(p), zones: [p] }); else small.push(p);
  for (let i = 0; i < small.length; i += 2) {
    const a = small[i], b = small[i + 1];
    if (b) cols.push({ w: Math.max(halfW(a) + ALLEY, halfW(b)), zones: [a, b] });
    else cols.push({ w: fullW(a), zones: [a] });
  }
  cols.sort((a, b) => b.w - a.w);

  const total = cols.reduce((s, c) => s + c.w, 0);
  const pairs = total / 2 > MAX_W - CAFE_W ? 2 : 1;
  const bands = Array.from({ length: pairs * 2 }, () => ({ w: 0, cols: [] }));
  for (const c of cols) { const b = bands.reduce((m, x) => (x.w < m.w - 0.01 ? x : m)); b.cols.push(c); b.w += c.w; }
  const officeW = Math.max(26, ...bands.map((b) => b.w));
  const W = officeW + CAFE_W, D = pairs * (2 * BAND + HALL) + 0.6;
  const spines = pairs === 1 ? [0] : [-(BAND + HALL / 2), BAND + HALL / 2];
  const x0 = -W / 2;

  const zones = [];
  bands.forEach((band, i) => {
    const s = Math.floor(i / 2), dir = i % 2 ? 1 : -1; // hacia dónde se aleja la zona del pasillo
    const edge = spines[s] + (dir * HALL) / 2;
    // ninguna zona se estira más de un 35 %: lo que sobra al final de la fila es una zona común
    const k = band.w ? Math.min(1.35, officeW / band.w) : 1;
    let x = x0;
    for (const c of band.cols) {
      const w = c.w * k, xe = x + w;
      const mk = (p, a, b, v0, depth, laneRight) => {
        const zA = edge + dir * v0, zB = edge + dir * (v0 + depth);
        zones.push({
          id: p.id, desks: p.desks, brain: !!p.brain, loc: p.loc || 0, spine: s, dir, edge: zA, depth, laneRight,
          x0: a, x1: b, z0: Math.min(zA, zB), z1: Math.max(zA, zB),
          laneX: laneRight ? b - LANE / 2 : a + LANE / 2, front: v0 === 0, rows: depth > HALF ? 2 : 1,
          outer: v0 + depth > BAND - 0.1 && (pairs === 1 || (s === 0) === (dir < 0)), // su fondo es una pared de la calle
        });
      };
      if (c.zones.length === 1) mk(c.zones[0], x, xe, 0, BAND, false);
      else { mk(c.zones[0], x, xe - ALLEY, 0, HALF, false); mk(c.zones[1], x, xe, HALF, HALF, true); }
      x = xe;
    }
    if (x0 + officeW - x > 3) zones.push({ common: true, x0: x, x1: x0 + officeW, z0: Math.min(edge, edge + dir * BAND), z1: Math.max(edge, edge + dir * BAND), dir, edge });
  });
  const cx = W / 2 - CAFE_W;
  return { W, D, officeW, spines, zones, pairs, cafeX: cx, hallX: cx + 1.5, mainSpine: spines.at(-1) };
}

// cuántos solares ocupa el campus (nave + cancha + jardín) en la rejilla de la ciudad
export const COURT = { W: 16, L: 27, gap: 6.5 };
export function campusCells(L, P, ROAD) {
  const w = L.W + COURT.gap + COURT.W + 9, d = Math.max(L.D, COURT.L) + 14.5;
  return { n: Math.max(3, Math.ceil((w + ROAD) / P)), m: Math.max(2, Math.ceil((d + ROAD) / P)) };
}

// firma del plano: si no cambia, no hay que rehacer nada (el código se redondea para no rehacer por cada línea)
export function layoutKey(projects) {
  return projects.map((p) => `${p.id}:${desksFor(p)}:${Math.round(areaFor(p.loc) / 12)}:${p.brain ? 1 : 0}`).sort().join('|');
}
