// Sample HQ that changes by itself: for trying it out and for recording.
import { say } from './i18n.js';
const PROJECTS = [
  ['invoicely', 5, 6], ['booking-app', 4, 4], ['payments-api', 3, 3], ['company-web', 3, 2],
  ['sales-dashboard', 2, 3], ['price-scraper', 2, 1], ['blog', 1, 1], ['infra-terraform', 1, 2],
];
const TASKS = [
  say('Fix the Google login'), say('Move the database to Postgres'), say('Cart tests'), say('New pricing page'),
  say('Refactor the invoices module'), say('Deploy to production'), say('Webhooks endpoint'), say('Speed up slow queries'),
  say('Onboarding screen'), say('Export to PDF'), say('Image cache'), say('Review the API security'),
];
const ACTS = [
  'Editing auth.ts', 'Reading schema.prisma', say('Running the tests'), 'Searching for “useCart”', 'Writing invoice.service.ts',
  'Terminal: npm run build', 'Checking the result', 'Thinking…', 'Editing PricingPage.tsx', 'Reading docker-compose.yml',
];
const TAGS = ['Frontend', 'Backend', 'Tests', say('Design'), 'Infra', 'Docs', say('Data'), say('Review'), ''];
// [what it shows, what it says]
const ASK = [
  [`Asked you a question: ${say('shall I delete the old table?')}`, say('The new table has all 48,210 rows and the counts match. Shall I delete the old table?')],
  ['Needs your permission', ''],
  [`Asked you a question: ${say('Stripe or Adyen?')}`, say('Both cover what you need. Stripe is faster to set up; Adyen charges less from your volume on. Stripe or Adyen?')],
];
const DONE = [say('It is ready and the tests pass. I have left the change in a branch for you to look at.'), say('Done. It now takes 180 ms instead of 2.4 s, and I added a test so that it does not slow down again.'), say('I found the cause: two requests were writing at the same time. It is fixed, and I tried it with 500 at once.')];

export const held = new Set(); // the agents who are with you, playing or having a coffee: nobody gives them work

// [the project, its agents, the copy they work in]
const COPIES = [[0, [1, 4], 'feat/google-login'], [0, [2], 'fix/invoice-tax'], [1, [2, 3], 'feat/calendar']];
export function startDemo(onState) {
  let seed = 42;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const now0 = Date.now();
  const projects = PROJECTS.map(([name, tier, n], pi) => ({
    id: '/demo/' + name, name, path: '~/projects/' + name, tier, sessions: 4 + tier * 7, commits: tier * 12,
    loc: Math.round(800 * Math.pow(4.2, tier)),
    brain: pi < 3 || name === 'blog' ? { notes: 160 } : null,
    lastActivity: now0,
    agents: Array.from({ length: n }, (_, i) => ({
      id: `${name}-${i}`, provider: ((n) => (n < 0.62 ? 'claude' : n < 0.86 ? 'codex' : 'antigravity'))(r()), title: pick(TASKS), prompt: '', tag: pick(TAGS),
      branch: 'main', model: '', status: pi === 0 && i === 1 ? 'help' : pick(['working', 'working', 'working', 'done', 'idle']),
      activity: pick(ACTS), startedAt: now0 - i * 1000, lastActivity: now0 - r() * 600_000, idleMs: 0,
      subagents: [], nextChange: now0 + 4000 + r() * 12000,
    })),
    tasks: pi < 4 ? Array.from({ length: 3 - (pi % 2) }, (_, i) => ({ id: `${name}-t${i}`, text: pick(TASKS), tag: pick(TAGS), state: i === 2 ? 'done' : 'todo', createdAt: now0 - 9e5, doneAt: now0 - 6e5 })) : [],
  }));

  for (const [p, who, branch] of COPIES) for (const i of who) { const name = branch.replace('/', '-'), a = projects[p].agents[i]; Object.assign(a, { branch, copy: { id: `${projects[p].id}/.worktrees/${name}`, name, branch } }); }

  // "New agent" in the demo: it comes in through the door and sits down
  addEventListener('rsc-demo-agent', ({ detail: d }) => {
    const p = projects.find((x) => x.id === d.project), now = Date.now();
    p?.agents.push({ id: d.id, provider: 'claude', title: pick(TASKS), prompt: '', tag: d.tag, branch: 'main', model: '', status: 'working', activity: 'Reading your message', startedAt: now, lastActivity: now, idleMs: 0, subagents: [], nextChange: now + 15000 });
    tick();
  });

  // the demo's board: the same actions as server/tasks.mjs, but without real agents
  addEventListener('rsc-demo-task', ({ detail: d }) => {
    const p = projects.find((x) => x.id === d.project), now = Date.now(), task = p.tasks.find((x) => x.id === d.id);
    if (d.action === 'add') p.tasks.push({ id: crypto.randomUUID(), text: d.text, tag: d.tag, state: 'todo', createdAt: now });
    if (d.action === 'edit') task.text = d.text.trim();
    if (d.action === 'delete') p.tasks = p.tasks.filter((x) => x !== task);
    if (d.action === 'move') { delete task.queuedAt; task.state = d.state; task.doneAt = now; if (d.state === 'todo') delete task.agentId; }
    if (d.action === 'start') {
      let a = p.agents.find((x) => x.id === d.agentId);
      if (a && (a.status === 'working' || a.status === 'help')) { Object.assign(task, { state: 'queued', agentId: a.id, queuedAt: now }); return tick(); }
      if (!a) p.agents.push(a = { id: crypto.randomUUID(), provider: d.provider, tag: task.tag, prompt: '', branch: 'main', model: '', startedAt: now, subagents: [] });
      begin(a, task, now);
    }
    tick();
  });
  function begin(a, task, now) {
    Object.assign(a, { status: 'working', title: task.text, activity: 'Reading your message', lastActivity: now, idleMs: 0, nextChange: now + 12000 });
    Object.assign(task, { state: 'doing', agentId: a.id, startedAt: now });
    delete task.queuedAt;
  }

  function tick() {
    const now = Date.now();
    for (const p of projects) {
      for (const a of p.agents) {
        if (held.has(a.id)) { a.nextChange = now + 8000; continue; }
        if (a.status === 'working' && r() < 0.5) a.activity = pick(ACTS);
        if (now < a.nextChange) continue;
        a.nextChange = now + 6000 + r() * 16000;
        const roll = r();
        if (a.status === 'home') { if (roll < 0.35) { a.status = 'working'; a.title = pick(TASKS); } continue; }
        if (a.status === 'working') {
          if (roll < 0.35) { a.status = 'done'; a.activity = 'Finished: ' + a.title; a.said = pick(DONE); }
          else if (roll < 0.5) { a.status = 'help'; [a.activity, a.said] = pick(ASK); }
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
      for (const task of p.tasks) if (task.state === 'doing' && p.agents.find((a) => a.id === task.agentId)?.status === 'done') { task.state = 'done'; task.doneAt = now; }
      for (const task of p.tasks.filter((x) => x.state === 'queued').sort((a, b) => a.queuedAt - b.queuedAt)) { const a = p.agents.find((x) => x.id === task.agentId); if (a?.status === 'done' && now - a.lastActivity > 1500) begin(a, task, now); }
    }
    onState({ now, projects: structuredClone(projects) });
  }
  tick();
  setInterval(tick, 2000);
}
