// Texto de los agentes y de las notas → HTML.
import { icon } from './icons.js';

// &apos; y no &#39;: la # se confundiría con la sección de un enlace entre notas
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// ---------- markdown mínimo y seguro (se escapa todo antes de dar formato) ----------
export function markdown(src) {
  const blocks = [];
  // el carácter nulo marca los trozos apartados: si viene en el texto, se quita
  const text = String(src || '').replaceAll('\u0000', '').replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  // Los enlaces y el código ya hechos se apartan: ninguna regla posterior vuelve a mirar dentro. Si una lo hiciera,
  // un texto preparado podría salirse de un atributo y ejecutar código en la página, que tiene el token.
  const keep = (html) => `\u0000${blocks.push(html) - 1}\u0000`;
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[\[([^\]|#[\u0000]+)(?:#[^\]|[]*)?(?:\|([^\][]+))?\]\]/g, (_, t, label) => keep(`<a class="wl" data-wl="${t.trim()}">${label || t}</a>`))
    .replace(/\[([^\][]+)\]\(([^)\s[\u0000]+)\)/g, (_, label, href) => {
      if (/^https?:\/\//.test(href)) return keep(`<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`);
      if (/\.md(#.*)?$/.test(href)) return keep(`<a class="wl" data-wl="${href.replace(/\.md(#.*)?$/, '')}">${label}</a>`);
      return label;
    });
  const out = [];
  let list = null;
  let table = null;
  let quote = null;
  const flush = () => {
    if (quote) { out.push(`<blockquote>${quote.join(' ')}</blockquote>`); quote = null; }
    if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`); list = null; }
    if (table) {
      const rows = table.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r));
      out.push(`<div class="tbl"><table>${rows.map((r, i) => `<tr>${r.replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => `<${i ? 'td' : 'th'}>${inline(c.trim())}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`);
      table = null;
    }
  };
  for (const line of text.split('\n')) {
    let m;
    if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); out.push(line.trim()); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { if (list) flush(); (table ||= []).push(line); continue; }
    if (table) flush();
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flush(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); continue; }
    if ((m = line.match(/^\s*[-*]\s+(?:\[( |x)\]\s+)?(.*)$/))) {
      if (!list || list.tag !== 'ul') { flush(); list = { tag: 'ul', items: [] }; }
      list.items.push((m[1] ? (m[1] === 'x' ? icon('task', { size: 13 }) + ' ' : icon('box', { size: 13 }) + ' ') : '') + inline(m[2]));
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (!list || list.tag !== 'ol') { flush(); list = { tag: 'ol', items: [] }; }
      list.items.push(inline(m[1]));
      continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) { if (list || table) flush(); (quote ||= []).push(m[1].trim() ? inline(m[1]) : '<br>'); continue; }
    flush();
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { out.push('<hr>'); continue; }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  // un enlace puede llevar código dentro de su texto: se devuelve de fuera hacia dentro
  const back = (html) => html.replace(/\u0000(\d+)\u0000/g, (_, i) => back(blocks[i]));
  return back(out.join('\n'));
}
