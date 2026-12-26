// The code and the server speak English; every other language is a complete catalog, and no Spanish is left outside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'vite';
import es from '../src/i18n/es.js';
import { speaker, lang, say as english, ts as same } from '../src/i18n.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const inside = (dir, ext) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((f) => ext.test(f)).map((f) => path.join(dir, f));
const visit = (n, fn, parent) => {
  if (!n || typeof n.type !== 'string') return;
  fn(n, parent);
  for (const k in n) for (const x of [n[k]].flat()) if (x && typeof x === 'object') visit(x, fn, n);
};
const { say, tc, tn, ts } = speaker(es);
const holes = (s) => [...new Set(s.match(/\{\w+\}/g))].sort().join();

// ---------- the page ----------
function used() {
  const keys = new Set();
  for (const f of inside('src', /\.js$/)) {
    if (f.includes('i18n')) continue;
    visit(parseAst(read(f)), (n) => {
      if (n.type !== 'CallExpression' || !['say', 'tn', 'tc'].includes(n.callee.name)) return;
      const text = (a) => { assert.equal(typeof a?.value, 'string', `${f}: ${n.callee.name}() needs its text written there, not a variable`); return a.value; };
      if (n.callee.name === 'say') keys.add(text(n.arguments[0]));
      if (n.callee.name === 'tc') keys.add(`${text(n.arguments[0])}|${text(n.arguments[1])}`);
      if (n.callee.name === 'tn') { keys.add(text(n.arguments[1])); keys.add(text(n.arguments[2])); }
    });
  }
  return keys;
}

test('every text of the page is in the catalog, and none is left over', () => {
  const keys = used();
  assert.ok(keys.size > 300, `only ${keys.size} texts found`);
  assert.deepEqual([...keys].filter((k) => !(k in es.ui)), [], 'missing');
  assert.deepEqual(Object.keys(es.ui).filter((k) => !keys.has(k)), [], 'left over');
});

test('each translation keeps the holes, the paths and the tags of its text, and is one', () => {
  const kept = (s) => [holes(s), ...(s.match(/~\/[\w./-]+[\w/]|<[^>]+>/g) || []).sort()].join(' ');
  for (const [en, to] of [...Object.entries(es.ui), ...Object.entries(es.server)]) {
    assert.equal(kept(to), kept(en), en);
    if (!/commits?$|^No$/.test(en)) /* the same word in both */ assert.notEqual(to, en);
  }
});

// ---------- nothing on screen skips the catalog ----------
const pages = () => inside('src', /\.js$/).filter((f) => !/i18n|lineup|worldtest/.test(f)); // those two are development pages, only in English
const within = (n, up, names) => up.some((p) => p.type === 'CallExpression' && names.includes(p.callee.name));
function climb(n, fn, up = []) {
  if (!n || typeof n.type !== 'string') return;
  fn(n, up);
  for (const k in n) for (const x of [n[k]].flat()) if (x && typeof x === 'object') climb(x, fn, [n, ...up]);
}
// names, keys, units and paths: the same in every language
const SAME = /^(\/[\w./-]+|RSC|RSC City|RSC HQ|Claude Code|Codex|Skills|MCPs|JavaScript|Code|Esc|Enter|Café|CAFÉ|COMBO x?|K\.O\.|km\/h|demo)$/;
const looseText = (src) => {
  const out = [];
  climb(parseAst(src), (n, up) => {
    if (within(n, up, ['say', 'tn', 'tc', 'ts', 'Error', 'icon', 'ic', '$', 'api', 'floatTag'])) return;
    const add = (s) => { s = s.replace(/&\w+;/g, ' ').trim(); if (/\p{L}{3,}/u.test(s) && !SAME.test(s)) out.push(s); };
    // a template counts whole, with a gap where each value goes: the text can come after an icon or a number
    const html = n.type === 'TemplateLiteral' ? n.quasis.map((q) => q.value.cooked).join('\0') : n.type === 'Literal' && typeof n.value === 'string' ? n.value : null;
    if (html == null) return;
    const words = (x) => x.split('\0').forEach(add);
    if (/<\/?[a-z][^>]*>/.test(html) && !/#include|void main/.test(html)) {
      for (const m of html.matchAll(/\b(?:title|placeholder|aria-label|alt)="([^"]+)/g)) words(m[1]);
      html.split(/<[^>]*>/).forEach(words); // what is left between tags
      return;
    }
    // el.title = '…', el.innerHTML = '…', toast('…'), hint('…')
    const p = up[0], shown = up.find((x) => x.type === 'AssignmentExpression' || x.type === 'CallExpression' || /Function|Statement/.test(x.type));
    if (!/\s|^[A-Z]/.test(html) || /[<{]/.test(html) || p?.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator) || p?.type === 'MemberExpression') return;
    if (shown?.type === 'AssignmentExpression' && ['title', 'textContent', 'innerText', 'innerHTML', 'placeholder', 'ariaLabel'].includes(shown.left.property?.name) && !up.includes(shown.left)) words(html);
    if (shown?.type === 'CallExpression' && /^(toast|hint|banner|addScore|fillText|setAttribute)$/.test(shown.callee.property?.name || shown.callee.name)) words(html);
  });
  return out;
};
test('no text of the page skips say()', () => {
  assert.deepEqual(looseText("el.title = 'Reload now'; el.innerHTML = `<b>${a}</b><p>Some text</p><i title=\"A tip\"></i>`; ui.toast('All saved', 'done')"), ['Reload now', 'A tip', 'Some text', 'All saved'], 'the check sees them');
  assert.deepEqual(looseText("el.innerHTML = `<button>${icon('x')} Reload all</button><b>${n} sessions</b><p><b>${n}</b> cars parked</p>`; b.innerHTML = 'Nothing to see'; g.fillText('No game', 0, 0)"), ['Reload all', 'sessions', 'cars parked', 'Nothing to see', 'No game'], 'also after a value');
  assert.deepEqual(looseText("el.title = say('Reload now'); el.innerHTML = `<b class=\"some\">${say('x')}</b>`; ui.toast(say('All saved'), 'done')"), [], 'and lets the good ones through');
  assert.deepEqual(pages().flatMap((f) => looseText(read(f)).map((x) => `${f}: ${x}`)), []);
});

const FROM_SERVER = ['activity', 'held', 'error', 'source'];
const bare = (src) => {
  const out = [];
  climb(parseAst(src), (n, up) => {
    if (n.type !== 'MemberExpression' || !FROM_SERVER.includes(n.property.name) || within(n, up, ['ts'])) return;
    const p = up[0];
    if (p.type === 'AssignmentExpression' && p.left === n || p.type === 'UnaryExpression' || p.type === 'Property' && p.key.name === n.property.name) return; // written, asked or handed over
    if (['ConditionalExpression', 'IfStatement'].includes(p.type) && p.test === n || p.type === 'LogicalExpression' && p.operator === '&&' && p.left === n || p.type === 'BinaryExpression' || p.type === 'MemberExpression' || p.type === 'CallExpression' && p.callee === n) return;
    if (/^(e|err|console)$/.test(n.object.name)) return; // the browser's own errors
    out.push(src.slice(n.start, n.end));
  });
  return out;
};
test('what comes from the server goes through ts()', () => {
  assert.deepEqual(bare('esc(k.error); x.t = ts(a.activity); y = a.activity'), ['k.error', 'a.activity'], 'the check sees them');
  assert.deepEqual(bare('if (k.error) f(); k.error && f()'), [], 'asking is not showing');
  for (const f of pages().filter((x) => !x.endsWith('demo.js'))) assert.deepEqual(bare(read(f)), [], f);
  // the chat: here `text` can be the server's or somebody's, so each place is named
  for (const place of ['ts(ev.text))}</span>', 'clipTxt(ts(ev.text)', 'ts(o.label)', 'esc(ts(text))']) assert.ok(read('src/modals.js').includes(place), place);
  assert.ok(read('src/chatlog.js').includes('esc(ts(s.text))'), 'the steps');
  assert.ok(read('src/ui.js').includes('esc(s.nick)'), 'the name of a subagent shows next to what it does');
  for (const f of pages()) assert.doesNotMatch(read(f), /'(es|en)-[A-Z]{2}'/, `${f}: numbers, dictation and voice follow the language chosen`);
});

// ---------- choosing the language ----------
let times = 0;
async function browser({ search = '', saved = {}, language = 'es-ES' } = {}) {
  const store = new Map(Object.entries(saved)), page = { documentElement: {} }, at = { search, href: `http://localhost:4317/${search}` };
  const old = {}; const fake = { document: page, location: at, window: { location: at }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }, navigator: { language, languages: [language] } };
  for (const k in fake) { old[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true }); }
  try { const m = await import(`../src/i18n.js?${times++}`); return { lang: m.lang, page, say: m.say, choose: (id) => { m.setLang(id); return { store, href: at.href }; }, restore }; } catch (e) { restore(); throw e; }
  function restore() { for (const k in old) if (old[k]) Object.defineProperty(globalThis, k, old[k]); else delete globalThis[k]; }
}
test('the language: English by default even in a Spanish browser, the address first, and the choice is remembered', async () => {
  for (const [setup, want] of [[{}, 'en'], [{ saved: { 'rsc-lang': 'es' } }, 'es'], [{ search: '?lang=en', saved: { 'rsc-lang': 'es' } }, 'en'], [{ search: '?lang=es' }, 'es'], [{ search: '?lang=xx', saved: { 'rsc-lang': 'yy' } }, 'en']]) {
    const b = await browser(setup); b.restore();
    assert.equal(b.lang, want, JSON.stringify(setup));
    assert.equal(b.page.documentElement.lang, want);
    assert.equal(b.say('Delete'), want === 'es' ? 'Borrar' : 'Delete');
  }
  const b = await browser({ search: '?demo&lang=en' });
  try {
    const { store, href } = b.choose('es');
    assert.equal(store.get('rsc-lang'), 'es');
    assert.ok(!href.includes('lang='), 'the address no longer overrules the choice');
  } finally { b.restore(); }
});

test('English unless you choose another one', () => {
  assert.equal(lang, 'en');
  assert.equal(english('{n} notes', { n: 3 }), '3 notes');
  assert.equal(same('Reading a.js'), 'Reading a.js');
  // saved by an earlier version, when the server spoke Spanish
  assert.equal(same(es.server['Left halfway']), 'Left halfway');
  assert.equal(same(es.server['Could not start {tool}: {text}'].replace('{tool}', 'codex').replace('{text}', 'spawn ENOENT')), 'Could not start codex: spawn ENOENT');
});

test('say, tc and tn', () => {
  assert.equal(say('{name} is on it', { name: '{name} $& $1' }), '{name} $& $1 se pone con ello'); // what goes in a hole is not read again
  assert.equal(say('not there'), 'not there');
  assert.equal(say('constructor'), 'constructor');
  assert.equal(tc('f', 'Worker'), 'Obrera');
  assert.equal(say('Worker'), 'Obrero');
  assert.deepEqual([0, 1, 2].map((n) => tn(n, '{n} agent', '{n} agents')), ['0 agentes', '1 agente', '2 agentes']);
});

// ---------- the server ----------
test('what the server says is recognised, with what it carries inside', () => {
  for (const [en, to] of [
    ['Reading a.js', 'Leyendo a.js'], ['Searching for “x (y)”', 'Buscando «x (y)»'], ['Searching the web: vite 8', 'Buscando en internet: vite 8'],
    ['Using query-docs (context7)', 'Usando query-docs (context7)'], ['Its subagent: Editing b.css', 'Su subagente: Editando b.css'], ['3 subagents working', '3 subagentes trabajando'],
    ['Its subagent Nova: Reading a.js', 'Su subagente Nova: Leyendo a.js'], ['Reading Final report.pdf', 'Leyendo Final report.pdf'],
    ['Finished: Reading is done', 'Ha terminado: Reading is done'], ['Asked you a question', 'Te ha hecho una pregunta'], ['Could not start codex: spawn ENOENT', 'No se pudo lanzar codex: spawn ENOENT'],
    // written by an agent or a person: as it is
    ['Reading the whole config first', 'Reading the whole config first'], ['Reading the config before I touch app.js', 'Reading the config before I touch app.js'], ['I finished', 'I finished'], ['toString', 'toString'],
  ]) assert.equal(ts(en), to);
  assert.equal(ts(undefined), undefined);
  assert.doesNotThrow(() => ts('Its subagent: '.repeat(20_000)));
});

test('every text of the server is in the catalog, and none is left over', () => {
  const said = new Set();
  const text = (n) => {
    if (n?.type === 'Literal' && typeof n.value === 'string') said.add(n.value);
    if (n?.type === 'TemplateLiteral') said.add(n.quasis.map((q) => q.value.cooked).join('{}'));
    if (n?.type === 'ConditionalExpression') { text(n.consequent); text(n.alternate); }
    if (n?.type === 'LogicalExpression') { text(n.left); text(n.right); }
    if (n?.type === 'CallExpression' && n.callee.name === 'clean') text(n.arguments[0]);
  };
  const FIELDS = ['activity', 'error', 'label', 'source', 'held'];
  for (const f of ['agents', 'api', 'attach', 'brain', 'collect', 'history', 'live', 'tasks', 'update', 'windows']) visit(parseAst(read(`server/${f}.mjs`)), (n) => {
    if (n.type === 'Property' && FIELDS.includes(n.key.name)) text(n.value);
    if (n.type === 'AssignmentExpression' && FIELDS.includes(n.left.property?.name || n.left.name)) text(n.right);
    if (n.type === 'VariableDeclarator' && FIELDS.includes(n.id.name)) text(n.init);
    if (n.type === 'NewExpression' && n.callee.name === 'Error') text(n.arguments[0]);
    if (n.type === 'CallExpression' && ['hold', 'settle'].includes(n.callee.name)) text(n.arguments[2]);
    if (n.type === 'CallExpression' && n.callee.name === 'skillsIn') text(n.arguments[1]);
    if (n.type === 'CallExpression' && n.callee.name === 'plain') text(n.arguments[2]);
    if (n.type === 'ObjectExpression' && n.properties.some((p) => p.key?.name === 'type' && ['error', 'tool'].includes(p.value.value))) text(n.properties.find((p) => p.key?.name === 'text')?.value);
    if (n.type === 'FunctionDeclaration' && /^describe/.test(n.id.name)) visit(n.body, (x) => { if (x.type === 'ReturnStatement') text(x.argument); });
  });
  const shape = (k) => k.replace(/\{\w*\}/g, '{}');
  const known = new Set(Object.keys(es.server).map(shape));
  // the same in both languages, or never on screen (the browser shows them when the page itself does not load)
  const OUT = ['Auto', 'Auto (workspace-write)', 'Terminal: {}', 'Terminal: ', 'Error', 'Malformed address', /^(Fable|Opus|Sonnet|Haiku) [\d.]+$/, /^npx /];
  const mine = [...said].filter((s) => /\p{L}/u.test(s) && !OUT.some((o) => (o instanceof RegExp ? o.test(s) : o === s)));
  assert.ok(mine.length > 50, `only ${mine.length} texts found`);
  assert.deepEqual(mine.filter((s) => !known.has(shape(s))), [], 'missing');
  const JOINED = ['project · system', 'user · system', 'Finished: {}', 'Asked you a question: {}']; // built from two pieces
  assert.deepEqual([...known].filter((k) => !said.has(k) && !JOINED.includes(k)), [], 'left over');
});

// ---------- no Spanish anywhere else ----------
const SPANISH = /[¿¡«»ñ]|(?<!\p{L})(que|una|pero|porque|desde|cuando|también|está|más|aquí|todo el|agentes?|proyectos?|ciudad|sede|tablón|látigo|páramo|papelera|abrir|cerrar|borrar)(?!\p{L})/iu;
const spanish = (text) => text.split('\n').filter((l) => SPANISH.test(l));

test('Spanish only lives in its catalog and in its README', () => {
  assert.ok(spanish(read('src/i18n/es.js')).length > 100, 'the check sees Spanish');
  assert.deepEqual(spanish('Off to the café, by the façade · 3 lines … “quoted” — naïve'), [], 'and lets English through');
  const files = [...inside('src', /\.(js|css|md)$/), ...inside('server', /\.mjs$/), ...inside('test', /\.mjs$/), 'index.html', 'lineup.html', 'world.html', 'package.json', 'vite.config.js', '.github/workflows/ci.yml', 'README.md', 'CHANGELOG.md', 'site/index.html', 'site/llms.txt', 'site/assets/site.css', 'site/assets/site.js'];
  const ALLOWED = [/id: 'es', name: 'Español'/, /hreflang="es" lang="es">Español</, /README\.es\.md/, /\.rsc-city\/papelera|'papelera'|'borrado'/]; // its own name, its README and the trash of earlier versions
  for (const f of files) {
    if (/i18n\/\w+\.js$|i18n\.test\.mjs$/.test(f)) continue;
    assert.deepEqual(spanish(f === 'package.json' ? read(f).replace(/"es": \[[^\]]*\]/, '') : read(f)).filter((l) => !ALLOWED.some((a) => a.test(l)) && !(f.endsWith('server.test.mjs') && /mañana|the ñ/.test(l))), [], f);
  }
});
