// The website: both languages say the same, what it asks to run exists, and every file it names is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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

test('search engines and screen readers can read both pages', () => {
  for (const html of [en, es]) {
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1]);
    assert.deepEqual([data['@context'], data['@type'], data.offers['@type'], data.author['@type']], ['https://schema.org', 'SoftwareApplication', 'Offer', 'Person']);
    assert.match(html, /<a class="btn star"[^>]* aria-label="[^"]+"/); // on a phone it is only an icon
  }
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
  const { name, engines, homepage } = JSON.parse(read('package.json'));
  const help = spawnSync(process.execPath, [fileURLToPath(at('server/index.mjs')), '--help'], { encoding: 'utf8' }).stdout;
  assert.equal(engines.node, '>=18');
  for (const [text, node, copied] of [[en, /18 or later/, true], [es, /18 o \S+/, true], [agents, /Node\.js 18 or later/, false]]) {
    const runs = copied ? all(text, RUNS) : all(text, /`([^`\n]+)`/g);
    const ours = runs.filter((c) => c.startsWith('npx') || c.startsWith('--'));
    assert.ok(ours.includes(`npx -y ${name}@latest --no-open`));
    for (const c of ours) {
      if (c.startsWith('npx')) assert.match(c, new RegExp(`^npx (-y )?${name}(@latest)?( --[a-z-]+( [\\w.]+)?)*$`));
      for (const flag of c.match(/--[a-z-]+/g) || []) assert.ok(flag === '--help' || help.includes(`  ${flag} `), flag);
    }
    assert.match(text, node);
    assert.ok(help.includes('4317 by default') && text.includes('localhost:4317'));
    assert.deepEqual([...new Set(all(text, /localhost:(\d+)/g))], ['4317']);
    if (!copied) continue;
    assert.equal(text.match(/id="command">([^<]+)</)[1], `npx ${name}`);
    assert.ok(text.match(/id="message">([^<]+)</)[1].includes(`${homepage}llms.txt`));
  }
});

test('the tour has a picture and a real style behind each button', () => {
  const styles = all(en, /<button type="button" data-style="([^"]+)"/g);
  assert.equal(styles.length, 4);
  assert.deepEqual(all(es, /<button type="button" data-style="([^"]+)"/g), styles);
  for (const s of styles) {
    assert.ok(fs.existsSync(at(`site/assets/tour-${s}.webp`)), s);
    assert.ok(fs.existsSync(at(`src/themes/${s}.js`)), s);
  }
});

test('the demo of the site works inside a folder, and both pages lead to it', () => {
  const r = spawnSync('npm', ['run', 'site'], { cwd: fileURLToPath(at('.')), encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(r.status, 0, r.stderr);
  const built = ['index.html', ...fs.readdirSync(at('site/demo/assets')).filter((f) => f.endsWith('.js')).map((f) => `assets/${f}`)].map((f) => read(`site/demo/${f}`)).join('\n');
  assert.deepEqual(built.match(/["'`]\/(assets|logos|models)\/[^"'`]*/g), null, 'no address from the root');
  for (const [html, dir, lang] of [[en, 'site/', 'en'], [es, 'site/es/', 'es']]) {
    const links = all(html, /href="([^"]*demo\/[^"]*)"/g);
    assert.equal(links.length, 2);
    for (const l of links) { assert.ok(fs.existsSync(new URL(l.split('?')[0] + 'index.html', at(dir))), l); assert.ok(l.endsWith(`lang=${lang}`)); }
  }
});

test('a release publishes the version and then the site; by hand, only the site', () => {
  // without comments, which GitHub ignores: a commented-out step does not count and a remark breaks nothing
  const y = read('.github/workflows/release.yml').replace(/(^|\s)#.*$/gm, '$1').replace(/[ \t]+$/gm, '');
  const jobs = Object.fromEntries(y.slice(y.indexOf('\njobs:')).split(/\n(?= {2}[\w-]+:)/).slice(1).map((j) => [j.match(/^ {2}([\w-]+):/)[1], j]));
  assert.match(y, /\non:\n {2}release:\n {4}types: \[published\]\n {2}workflow_dispatch:\npermissions: \{ contents: read \}\n/);
  assert.deepEqual(Object.keys(jobs), ['build', 'npm', 'site']);
  assert.deepEqual(all(y, /\bconcurrency: (.+)/g), ['{ group: release, cancel-in-progress: false, queue: max }'], 'in order, and a version that waits is never cancelled');
  // whatever runs next to id-token can publish: the dependencies and the tests run without it
  assert.deepEqual(Object.keys(jobs).filter((j) => /permissions:/.test(jobs[j])), ['npm', 'site']);
  assert.deepEqual(all(jobs.npm + '\n' + jobs.site, /\brun: (.+)/g), ['npx -y npm@11.21.3 publish ./package/*.tgz --access public']);
  assert.match(jobs.npm, /with: \{ name: package, path: package \}/, 'npx would run an npm that came in the package');
  assert.match(jobs.npm, /\n {4}needs: build\n/);
  assert.match(jobs.npm, /\n {4}if: github\.event_name == 'release'\n/);
  assert.match(jobs.npm, /\n {4}environment: npm\n/);
  for (const c of ['npm ci', 'npm test', 'npm run site', `test "$GITHUB_REF_NAME" = "v$(node -p "require('./package.json').version")"`]) assert.ok(jobs.build.includes(`run: ${c}\n`), c);
  assert.deepEqual(all(jobs.build, /\bif: (.+)/g), ["github.event_name == 'release'"]);
  assert.doesNotMatch(y, /continue-on-error|\bsecrets\b|NODE_AUTH_TOKEN/);
  assert.deepEqual(all(y, /uses: (\S+)/g).filter((u) => !/@[0-9a-f]{40}$/.test(u)), [], 'actions by their exact commit');
});

test('nobody says any more that the city connects to nothing: it asks npm for its latest version, and how to turn it off', () => {
  for (const [f, text] of Object.entries({ en, es, agents, readme: read('README.md'), readmeEs: read('README.es.md') })) {
    assert.match(text, /--no-updates/, f);
    assert.doesNotMatch(text, /sends nothing anywhere|no manda nada a ning|Sends: nothing\./, f);
  }
});
