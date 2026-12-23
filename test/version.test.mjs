// One version number everywhere: package.json rules, and CHANGELOG.md says what it brings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const read = (f) => fs.readFileSync(at(f), 'utf8');
const { version } = JSON.parse(read('package.json'));

test('the newest section of the changelog is this version, and says something', () => {
  const [, first, text] = read('CHANGELOG.md').match(/^## v(\S+)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m) || [];
  assert.equal(first, version);
  assert.match(text, /^- /m);
  assert.doesNotMatch(text, /\]\((?!https:)/, 'whole addresses: the same text goes in the GitHub release');
});

test('the lock file has the same version', () => {
  const lock = JSON.parse(read('package-lock.json'));
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version]);
});

test('--version says it, and starts nothing', () => {
  for (const flag of ['--version', '-v']) {
    const r = spawnSync(process.execPath, [at('server/index.mjs'), flag], { encoding: 'utf8', timeout: 5000 });
    assert.deepEqual([r.status, r.stdout], [0, `${version}\n`]);
  }
});

test('the built page shows it', () => {
  const js = fs.readdirSync(at('dist/assets')).filter((f) => f.endsWith('.js')).map((f) => read(`dist/assets/${f}`)).join('\n');
  assert.match(js, /<a class="ver"[^>]*>v\$\{[\w$]+\.version\}<\/a>/);
  assert.match(js, new RegExp(`\\bversion:["'\`]${version.replaceAll('.', '\\.')}["'\`]`));
});
