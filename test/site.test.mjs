// The website: both languages say the same, what it asks to run exists, and every file it names is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const at = (f) => new URL(`../${f}`, import.meta.url);
const read = (f) => fs.readFileSync(at(f), 'utf8');
const en = read('site/index.html'), es = read('site/es/index.html'), agents = read('site/llms.txt');
const all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
const RUNS = /<code[^>]*>([^<]+)<\/code>/g;

test('the Spanish page has the same pieces as the English one', () => {
  const shape = (html) => all(html.slice(html.indexOf('<body')), /<(\/?[a-z][a-z0-9]*)/g).join(' ');
  assert.equal(shape(es), shape(en));
  assert.deepEqual(all(es, RUNS), all(en, RUNS), 'and the same commands');
  assert.deepEqual(all(es, / id="([^"]+)"/g), all(en, / id="([^"]+)"/g));
});

test('every file and every section the pages name exists', () => {
  for (const [f, html, dir] of [['en', en, 'site/'], ['es', es, 'site/es/']]) {
    const names = all(html, /(?:src|href|poster)="((?!https?:)[^"]+)"/g).filter((n) => !/demo\//.test(n)); // the demo is built when publishing
    assert.ok(names.length > 20);
    for (const n of names) {
      if (n.startsWith('#')) assert.ok(html.includes(` id="${n.slice(1)}"`), `${f} ${n}`);
      else assert.ok(fs.existsSync(new URL(n, at(dir))), `${f} ${n}`);
    }
    for (const id of all(html, /data-copy="([^"]+)"/g)) assert.ok(html.includes(` id="${id}"`), id);
  }
});

test('what the pages and llms.txt tell an agent to run is what this version understands', () => {
  const help = read('server/index.mjs'), { name, engines } = JSON.parse(read('package.json'));
  for (const text of [en, es, agents]) {
    assert.ok(text.includes(`npx -y ${name}@latest --no-open`));
    for (const flag of all(text, /(?<=[ `>])(--[a-z][a-z-]+)(?![\w:])/g)) assert.ok(help.includes(`'${flag}'`), flag);
  }
  assert.equal(engines.node, '>=18');
  for (const text of [en, es, agents]) assert.match(text, /18/);
  assert.match(help, /RSC_CITY_PORT \|\| 4317/);
  assert.match(help, /already open/);
});
