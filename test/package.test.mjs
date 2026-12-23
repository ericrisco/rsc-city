// What gets published to npm: `npx rsc-city` has to work with only this.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(fs.readFileSync(`${root}/package.json`, 'utf8'));

test('the package carries the server and the built page, and installs nothing else', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const files = JSON.parse(r.stdout)[0].files.map((f) => f.path);
  const needed = [...fs.readdirSync(`${root}/server`).map((f) => `server/${f}`), 'dist/index.html', 'dist/licenses.md', 'LICENSE', pkg.bin['rsc-city']];
  assert.deepEqual(needed.filter((f) => !files.includes(f)), []);
  assert.ok(files.some((f) => /^dist\/models\/humans\/.+\.glb$/.test(f)));
  assert.deepEqual(files.filter((f) => /^(site|test|src|docs|\.)/.test(f)), [], 'nothing more');
  assert.deepEqual([pkg.dependencies, pkg.optionalDependencies, pkg.peerDependencies], [undefined, undefined, undefined]);
  assert.match(pkg.scripts.prepack, /vite build/); // publishing never carries an old page
});
