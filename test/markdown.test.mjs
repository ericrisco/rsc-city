// El texto de un agente o de una nota no puede ejecutar nada en la página: ahí está el token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdown } from '../src/markdown.js';

// las únicas etiquetas que puede escribir, con sus únicos atributos
const ALLOWED = /<\/?(?:p|b|i|code|pre|ul|ol|li|h[2-5]|blockquote|br|hr|table|tr|td|th|div|a)>|<div class="tbl">|<a class="wl" data-wl="[^"]*">|<a href="https?:\/\/[^"]*" target="_blank" rel="noopener noreferrer">/g;
const safe = (src) => assert.doesNotMatch(markdown(src).replace(ALLOWED, ''), /</, JSON.stringify(src));

test('un enlace trucado no se sale de su atributo', () => {
  for (const src of [
    '[[[x]]](https://e/contenteditable/autofocus/onfocus=alert(1)//)',
    '[[a|[b](https://e/onfocus=alert)]]', '[[a](x.md)](https://e/onfocus=x//)', '[`[[x]]`](https://e/"onfocus=x)',
    '[x](https://e/"onmouseover="alert(1))', '[x](javascript:alert(1))', '<img src=x onerror=alert(1)>', '```\n<script>\n```',
    '\u00000\u0000 [[x]]', '[x](https://e/[[y]])', '[x](https://e/`y`)',
  ]) safe(src);
});

test('ni con miles de mezclas', () => {
  const bits = ['[', ']', '[[', ']]', '(', ')', '](', 'https://e/', 'x.md', '|', '#', '`', '```\n', '**', '*', '"', "'", '<', '>', '&', ' onfocus=x ', '\u0000', '0', '\n', '- ', '> ', '| ', 'a'];
  let seed = 7;
  const r = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 30_000; i++) safe(Array.from({ length: 3 + r(16) }, () => bits[r(bits.length)]).join(''));
});

test('una nota enorme hecha a mala idea no congela la pestaña', () => {
  // sin cerrar nunca lo que abren: con una regla que vuelva a leer hasta el final desde cada uno, tardan minutos
  for (const bit of ['[[a#', '[[a|', '[[a', '[a](', '[a', '`a', '**a', '*a ', '```', '| a ']) {
    const t = performance.now();
    markdown(bit.repeat(100_000));
    assert.ok(performance.now() - t < 3000, bit);
  }
});

test('lo normal se sigue viendo bien', () => {
  const is = (src, html) => assert.equal(markdown(src), html);
  is('**a** y *b* con `c`', '<p><b>a</b> y <i>b</i> con <code>c</code></p>');
  is('[**web**](https://e.com/a?b=1&c=2)', '<p><a href="https://e.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer"><b>web</b></a></p>');
  is('[`x.js`](https://e.com)', '<p><a href="https://e.com" target="_blank" rel="noopener noreferrer"><code>x.js</code></a></p>');
  is('[[nota#parte|Mi nota]] y [otra](wiki/otra.md#x)', '<p><a class="wl" data-wl="nota">Mi nota</a> y <a class="wl" data-wl="wiki/otra">otra</a></p>');
  is("[[l'Hospitalet]]", '<p><a class="wl" data-wl="l&apos;Hospitalet">l&apos;Hospitalet</a></p>');
  is('```js\nif (a < b) {}\n```', '<pre><code>if (a &lt; b) {}</code></pre>');
  is('# T\n- a\n- b', '<h2>T</h2>\n<ul><li>a</li><li>b</li></ul>');
});
