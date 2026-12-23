// What an agent has just told you, in a few lines: the question if it asks one, the beginning if it has finished.
// It is read in a notification, so the marks of Markdown, the code blocks and the tables go.
const MAX = 260;
const READ = 6000; // letters it looks at: it runs on every read of every session, and some messages are huge
const flat = (s) => s.replace(/\s+/g, ' ').trim();

export function gist(text, asks = false) {
  const whole = String(text || '');
  let near = asks ? whole.slice(-READ) : whole.slice(0, READ);
  // cut in the middle of a code block: what comes before its end is code
  if (asks && whole.length > READ && near.split('```').length % 2 === 0) near = near.slice(near.indexOf('```') + 3);
  const plain = near
    .replace(/```[\s\S]*?(?:```|$)/g, '\n\n')
    .replace(/!?\[([^\]\n]{0,300})\]\([^)\n]{0,600}\)/g, '$1')
    .split('\n')
    .filter((l) => !/^\s*(\|.*|[-*_=]{3,}|<\/?[a-z][^>]*>)\s*$/i.test(l))
    .map((l) => l.replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/, '').replace(/\*\*|`/g, ''))
    .join('\n');
  const parts = plain.split(/\n\s*\n/).map(flat).filter(Boolean);
  if (!parts.length) return '';
  if (asks) {
    const last = parts.at(-1);
    if (last.length <= MAX) return last;
    const q = last.split(/(?<=[.!?…？])\s+/).at(-1); // too long: at least the question. A dot inside a name or a number ends nothing
    return q.length <= MAX ? q : '…' + q.slice(1 - MAX);
  }
  let out = parts[0];
  if (out.length < 60 && parts[1]) out += (/[.:;!?…]$/.test(out) ? ' ' : '. ') + parts[1]; // "Done." says little
  return out.length <= MAX ? out : out.slice(0, MAX - 1).trimEnd() + '…';
}
