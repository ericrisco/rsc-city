// The board of a project in columns: what each agent does (shows up by itself) and your cards.
import { agentName } from './ui.js';
import { say, ts } from './i18n.js';

export const COLUMNS = [
  { id: 'todo', label: say('To do'), color: '#94a3b8' },
  { id: 'doing', label: say('In progress'), color: '#3b82f6' },
  { id: 'help', label: say('Needs you'), color: '#ef4444' },
  { id: 'done', label: say('Done'), color: '#22c55e' },
];

const HOLD = { help: say('Waiting for your answer'), idle: say("Stopped: it won't go on by itself"), working: say('Starts when it finishes') };
// the cards waiting for an agent, in order
export const queueOf = (project, agentId) => (project.tasks || []).filter((t) => t.state === 'queued' && t.agentId === agentId).sort((a, b) => a.queuedAt - b.queuedAt);

// → { todo, doing, help, done }: lists of { id, text, tag, agent, note, auto, at, error }
export function boardOf(project) {
  const cols = { todo: [], doing: [], help: [], done: [] };
  const tasks = project.tasks || [];
  const busy = new Set(); // agents that already show up with one of your cards
  for (const task of tasks) {
    const agent = task.agentId ? project.agents.find((a) => a.id === task.agentId) : null;
    const card = { id: task.id, text: task.text, tag: task.tag, agent, error: task.error, at: task.doneAt || task.startedAt || task.createdAt, note: '' };
    if (task.state === 'doing') {
      if (agent) busy.add(agent.id);
      const stuck = agent && (agent.status === 'help' || agent.status === 'idle' || agent.status === 'home');
      // just assigned, the agent still shows as free
      if (stuck && Date.now() - task.startedAt > 15_000) { card.note = agent.status === 'help' ? ts(agent.activity) : say('Stopped halfway'); cols.help.push(card); }
      else { card.note = agent?.status === 'working' ? ts(agent.activity) : say('Starting…'); cols.doing.push(card); }
    } else if (task.state === 'done') {
      // if it has done nothing else since, its current work is this card
      if (agent && agent.status === 'done' && agent.lastActivity <= task.doneAt + 10_000) busy.add(agent.id);
      card.note = task.result || ''; cols.done.push(card);
    } else {
      if (task.state === 'queued') {
        card.queue = queueOf(project, task.agentId).indexOf(task) + 1; card.at = task.queuedAt;
        card.ready = !!agent && agent.status !== 'working' && agent.status !== 'help'; // it can be moved ahead by hand
        card.note = task.held ? say('{why}: it won\'t go on by itself', { why: ts(task.held) }) : card.queue > 1 ? '' : HOLD[agent?.status] || say('Starts in a few seconds');
      }
      cols.todo.push(card);
    }
  }
  for (const a of project.agents) {
    const col = { working: 'doing', help: 'help', done: 'done' }[a.status];
    if (!col || busy.has(a.id)) continue;
    cols[col].push({ id: 'auto:' + a.id, auto: true, text: a.title || a.prompt || say('Untitled'), tag: a.tag, agent: a, at: a.lastActivity, note: ts(String(a.activity || '').replace(/^Finished(: |$)/, '')) });
  }
  cols.done.sort((a, b) => b.at - a.at);
  cols.todo.sort((a, b) => (a.queue || 1e9) - (b.queue || 1e9)); // what already has its turn, on top
  return cols;
}

// the physical board of the zone: the same columns, drawn on a canvas
export function drawBoard(canvas, project) {
  const cols = boardOf(project), g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, cw = W / 4;
  g.fillStyle = '#e9e5da'; g.fillRect(0, 0, W, H);
  const cut = (s, w) => { if (g.measureText(s).width <= w) return s; while (s && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  COLUMNS.forEach((c, i) => {
    const x = i * cw, list = cols[c.id];
    if (i) { g.fillStyle = 'rgba(40, 50, 70, .14)'; g.fillRect(x - 1, 12, 2, H - 24); }
    g.fillStyle = c.color; g.fillRect(x + 10, 12, cw - 20, 34);
    g.fillStyle = '#fff'; g.font = '700 20px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    g.textAlign = 'left'; g.fillText(c.label, x + 18, 30);
    g.textAlign = 'right'; g.fillText(String(list.length), x + cw - 18, 30);
    g.textAlign = 'left';
    list.slice(0, 5).forEach((k, j) => {
      const y = 56 + j * 62;
      g.fillStyle = 'rgba(30, 35, 50, .18)'; g.fillRect(x + 13, y + 3, cw - 22, 54);
      g.fillStyle = k.auto ? '#ffffff' : '#ffe98a'; g.fillRect(x + 10, y, cw - 22, 54);
      g.fillStyle = c.color; g.fillRect(x + 10, y, 5, 54);
      g.fillStyle = '#1f2937'; g.font = '700 17px Inter, system-ui, sans-serif'; g.fillText(cut(k.text.replace(/\s+/g, ' '), cw - 46), x + 22, y + 18);
      g.fillStyle = '#64748b'; g.font = '600 15px Inter, system-ui, sans-serif'; g.fillText(cut((k.queue ? `${say('Queued (#{n}) ·', { n: k.queue })} ` : '') + (k.agent ? agentName(k.agent.id) + (k.agent.tag ? ' · ' + k.agent.tag : '') : k.tag || say('Unassigned')), cw - 46), x + 22, y + 39);
    });
  });
}
// what changes the drawing: if it is the same, it is not repainted
export function boardKey(project) {
  const cols = boardOf(project);
  return COLUMNS.map((c) => cols[c.id].length + cols[c.id].slice(0, 5).map((k) => k.id + k.text + (k.queue || '') + (k.agent?.id || '') + (k.agent?.tag || k.tag || '')).join('|')).join('#');
}
