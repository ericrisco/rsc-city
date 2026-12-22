// Sede de ejemplo que cambia sola: sirve para probar y para grabar.
const PROJECTS = [
  ['facturalia', 5, 6], ['app-reservas', 4, 4], ['api-pagos', 3, 3], ['web-corporativa', 3, 2],
  ['dashboard-ventas', 2, 3], ['scraper-precios', 2, 1], ['blog', 1, 1], ['infra-terraform', 1, 2],
];
const TASKS = [
  'Arreglar el login con Google', 'Migrar la base de datos a Postgres', 'Tests del carrito', 'Nueva página de precios',
  'Refactor del módulo de facturas', 'Subir a producción', 'Endpoint de webhooks', 'Optimizar consultas lentas',
  'Pantalla de onboarding', 'Exportar a PDF', 'Cache de imágenes', 'Revisar seguridad de la API',
];
const ACTS = [
  'Editando auth.ts', 'Leyendo schema.prisma', 'Ejecutando los tests', 'Buscando «useCart»', 'Escribiendo invoice.service.ts',
  'Terminal: npm run build', 'Revisando el resultado', 'Pensando…', 'Editando PricingPage.tsx', 'Leyendo docker-compose.yml',
];
const TAGS = ['Frontend', 'Backend', 'Tests', 'Diseño', 'Infra', 'Docs', 'Datos', 'Revisión', ''];
const ASK = ['Te ha hecho una pregunta: ¿borro la tabla antigua?', 'Necesita tu permiso', 'Te ha hecho una pregunta: ¿Stripe o Redsys?'];

export function startDemo(onState) {
  let seed = 42;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const now0 = Date.now();
  const projects = PROJECTS.map(([name, tier, n], pi) => ({
    id: '/demo/' + name, name, path: '~/proyectos/' + name, tier, sessions: 4 + tier * 7, commits: tier * 12,
    loc: Math.round(800 * Math.pow(4.2, tier)),
    brain: pi < 3 || name === 'blog' ? { notes: 160 } : null,
    lastActivity: now0,
    agents: Array.from({ length: n }, (_, i) => ({
      id: `${name}-${i}`, provider: r() < 0.7 ? 'claude' : 'codex', title: pick(TASKS), prompt: '', tag: pick(TAGS),
      branch: 'main', model: '', status: pi === 0 && i === 1 ? 'help' : pick(['working', 'working', 'working', 'done', 'idle']),
      activity: pick(ACTS), startedAt: now0 - i * 1000, lastActivity: now0 - r() * 600_000, idleMs: 0,
      subagents: [], nextChange: now0 + 4000 + r() * 12000,
    })),
  }));

  // «Nuevo agente» en la demo: aparece por la puerta y se sienta
  addEventListener('rsc-demo-agent', ({ detail: d }) => {
    const p = projects.find((x) => x.id === d.project), now = Date.now();
    p?.agents.push({ id: d.id, provider: 'claude', title: pick(TASKS), prompt: '', tag: d.tag, branch: 'main', model: '', status: 'working', activity: 'Leyendo tu mensaje', startedAt: now, lastActivity: now, idleMs: 0, subagents: [], nextChange: now + 15000 });
    tick();
  });

  function tick() {
    const now = Date.now();
    for (const p of projects) {
      for (const a of p.agents) {
        if (a.status === 'working' && r() < 0.5) a.activity = pick(ACTS);
        if (now < a.nextChange) continue;
        a.nextChange = now + 6000 + r() * 16000;
        const roll = r();
        if (a.status === 'home') { if (roll < 0.35) { a.status = 'working'; a.title = pick(TASKS); } continue; }
        if (a.status === 'working') {
          if (roll < 0.35) { a.status = 'done'; a.activity = 'Ha terminado: ' + a.title; }
          else if (roll < 0.5) { a.status = 'help'; a.activity = pick(ASK); }
          else if (roll < 0.62 && !a.subagents.length) a.subagents = Array.from({ length: 1 + Math.floor(r() * 5) }, () => ({ id: 'sub' + Math.floor(r() * 1e6), activity: pick(ACTS) }));
          else a.subagents = [];
        } else if (a.status === 'help' || a.status === 'idle') {
          a.status = 'working'; a.activity = pick(ACTS);
        } else if (a.status === 'done') {
          if (roll < 0.7) { a.status = 'working'; a.title = pick(TASKS); a.activity = pick(ACTS); } else a.status = 'idle';
        }
        a.lastActivity = now;
      }
      for (const a of p.agents) {
        a.idleMs = a.status === 'done' ? 0 : now - a.lastActivity;
        if (a.status !== 'working') a.subagents = [];
      }
    }
    onState({ now, projects: structuredClone(projects) });
  }
  tick();
  setInterval(tick, 2000);
}
