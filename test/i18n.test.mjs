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

test('each translation keeps the holes of its text', () => {
  for (const [en, to] of [...Object.entries(es.ui), ...Object.entries(es.server)]) assert.equal(holes(to), holes(en), en);
});

test('English unless you choose another one', () => {
  assert.equal(lang, 'en');
  assert.equal(english('{n} notes', { n: 3 }), '3 notes');
  assert.equal(same('Reading a.js'), 'Reading a.js');
  assert.equal(same(es.server['Left halfway']), 'Left halfway'); // saved by an earlier version, when the server spoke Spanish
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
    ['Finished: Reading is done', 'Ha terminado: Reading is done'], ['Asked you a question', 'Te ha hecho una pregunta'], ['Could not start codex: spawn ENOENT', 'No se pudo lanzar codex: spawn ENOENT'],
    // written by an agent or a person: as it is
    ['Reading the whole config first', 'Reading the whole config first'], ['I finished', 'I finished'], ['toString', 'toString'],
  ]) assert.equal(ts(en), to);
  assert.equal(ts(undefined), undefined);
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
  const FIELDS = ['activity', 'error', 'label', 'source'];
  for (const f of ['agents', 'api', 'collect', 'tasks']) visit(parseAst(read(`server/${f}.mjs`)), (n) => {
    if (n.type === 'Property' && FIELDS.includes(n.key.name)) text(n.value);
    if (n.type === 'AssignmentExpression' && FIELDS.includes(n.left.property?.name || n.left.name)) text(n.right);
    if (n.type === 'VariableDeclarator' && FIELDS.includes(n.id.name)) text(n.init);
    if (n.type === 'NewExpression' && n.callee.name === 'Error') text(n.arguments[0]);
    if (n.type === 'CallExpression' && n.callee.name === 'hold') text(n.arguments[2]);
    if (n.type === 'CallExpression' && n.callee.name === 'skillsIn') text(n.arguments[1]);
    if (n.type === 'CallExpression' && n.callee.name === 'plain') text(n.arguments[2]);
    if (n.type === 'ObjectExpression' && n.properties.some((p) => p.key?.name === 'type' && ['error', 'tool'].includes(p.value.value))) text(n.properties.find((p) => p.key?.name === 'text')?.value);
    if (n.type === 'FunctionDeclaration' && /^describe/.test(n.id.name)) visit(n.body, (x) => { if (x.type === 'ReturnStatement') text(x.argument); });
  });
  const shape = (k) => k.replace(/\{\w*\}/g, '{}');
  const known = new Set(Object.keys(es.server).map(shape));
  // the same in both languages, or never on screen (the browser shows them when the page itself does not load)
  const OUT = ['Auto', 'Auto (workspace-write)', 'Terminal: {}', 'Terminal: ', 'Error', 'Malformed address', /^(Fable|Opus|Sonnet|Haiku) [\d.]+$/];
  const mine = [...said].filter((s) => /\p{L}/u.test(s) && !OUT.some((o) => (o instanceof RegExp ? o.test(s) : o === s)));
  assert.ok(mine.length > 50, `only ${mine.length} texts found`);
  assert.deepEqual(mine.filter((s) => !known.has(shape(s))), [], 'missing');
  const JOINED = ['project · system', 'user · system', 'Finished: {}', 'Asked you a question: {}']; // built from two pieces
  assert.deepEqual([...known].filter((k) => !said.has(k) && !JOINED.includes(k)), [], 'left over');
});

// ---------- no Spanish anywhere else ----------
const SPANISH = /[¿¡«»ñ]|(?<!\p{L})(que|los|las|una|pero|porque|desde|cuando|también|está|más|aquí|todo el|agentes?|proyectos?|ciudad|sede|tablón|látigo|páramo|papelera|abrir|cerrar|borrar)(?!\p{L})/iu;
const spanish = (text) => text.split('\n').filter((l) => SPANISH.test(l));

test('Spanish only lives in its catalog and in its README', () => {
  assert.ok(spanish(read('src/i18n/es.js')).length > 100, 'the check sees Spanish');
  assert.deepEqual(spanish('Off to the café, by the façade · 3 lines … “quoted” — naïve'), [], 'and lets English through');
  const files = [...inside('src', /\.(js|css|md)$/), ...inside('server', /\.mjs$/), ...inside('test', /\.mjs$/), 'index.html', 'lineup.html', 'world.html', 'package.json', 'vite.config.js', '.github/workflows/ci.yml', 'README.md'];
  const ALLOWED = [/id: 'es', name: 'Español'/, /README\.es\.md/, /papelera/]; // its own name, its README and the trash of earlier versions
  for (const f of files) {
    if (f.endsWith('i18n/es.js') || f.endsWith('i18n.test.mjs')) continue;
    assert.deepEqual(spanish(read(f)).filter((l) => !ALLOWED.some((a) => a.test(l)) && !(f.endsWith('server.test.mjs') && /mañana|the ñ/.test(l))), [], f);
  }
});
