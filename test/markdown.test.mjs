// The text of an agent or a note cannot run anything in the page: the token is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdown } from '../src/markdown.js';

// the only tags it may write, with their only attributes
const ALLOWED = /<\/?(?:p|b|i|code|pre|ul|ol|li|h[2-5]|blockquote|br|hr|table|tr|td|th|div|a)>|<div class="tbl">|<a class="wl" data-wl="[^"]*">|<a href="https?:\/\/[^"]*" target="_blank" rel="noopener noreferrer">/g;
const safe = (src) => assert.doesNotMatch(markdown(src).replace(ALLOWED, ''), /</, JSON.stringify(src));

test('a crafted link does not break out of its attribute', () => {
  for (const src of [
    '[[[x]]](https://e/contenteditable/autofocus/onfocus=alert(1)//)',
    '[[a|[b](https://e/onfocus=alert)]]', '[[a](x.md)](https://e/onfocus=x//)', '[`[[x]]`](https://e/"onfocus=x)',
    '[x](https://e/"onmouseover="alert(1))', '[x](javascript:alert(1))', '<img src=x onerror=alert(1)>', '```\n<script>\n```',
    '\u00000\u0000 [[x]]', '[x](https://e/[[y]])', '[x](https://e/`y`)',
  ]) safe(src);
});

test('not even with thousands of mixtures', () => {
  const bits = ['[', ']', '[[', ']]', '(', ')', '](', 'https://e/', 'x.md', '|', '#', '`', '```\n', '**', '*', '"', "'", '<', '>', '&', ' onfocus=x ', '\u0000', '0', '\n', '- ', '> ', '| ', 'a'];
  let seed = 7;
  const r = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 30_000; i++) safe(Array.from({ length: 3 + r(16) }, () => bits[r(bits.length)]).join(''));
});

test('a huge note made in bad faith does not freeze the tab', () => {
  // never closing what they open: with a rule that reads on to the end from each one, they take minutes
  for (const bit of ['[[a#', '[[a|', '[[a', '[a](', '[a', '`a', '**a', '*a ', '```', '| a ']) {
    const t = performance.now();
    markdown(bit.repeat(100_000));
    assert.ok(performance.now() - t < 3000, bit);
  }
});

test('normal text still looks right', () => {
  const is = (src, html) => assert.equal(markdown(src), html);
  is('**a** and *b* with `c`', '<p><b>a</b> and <i>b</i> with <code>c</code></p>');
  is('[**web**](https://e.com/a?b=1&c=2)', '<p><a href="https://e.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer"><b>web</b></a></p>');
  is('[`x.js`](https://e.com)', '<p><a href="https://e.com" target="_blank" rel="noopener noreferrer"><code>x.js</code></a></p>');
  is('[[note#part|My note]] and [other](wiki/other.md#x)', '<p><a class="wl" data-wl="note">My note</a> and <a class="wl" data-wl="wiki/other">other</a></p>');
  is("[[l'Hospitalet]]", '<p><a class="wl" data-wl="l&apos;Hospitalet">l&apos;Hospitalet</a></p>');
  is('```js\nif (a < b) {}\n```', '<pre><code>if (a &lt; b) {}</code></pre>');
  is('# T\n- a\n- b', '<h2>T</h2>\n<ul><li>a</li><li>b</li></ul>');
});
