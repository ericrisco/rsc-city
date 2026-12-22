// Both READMEs: their images and links exist, and each one leads to the other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const at = (f) => new URL(`../${f}`, import.meta.url);
for (const [f, other] of [['README.md', 'README.es.md'], ['README.es.md', 'README.md']]) {
  test(f, () => {
    const text = fs.readFileSync(at(f), 'utf8');
    const links = [...text.matchAll(/(?:src="|href="|\]\()((?!https?:|mailto:|#)[^")]+)/g)].map((m) => m[1]);
    assert.ok(links.filter((l) => l.endsWith('.webp')).length >= 15);
    assert.deepEqual(links.filter((l) => !fs.existsSync(at(l))), []);
    assert.ok(links.includes(other));
  });
}
