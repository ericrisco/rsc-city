// The notice that a program is missing: what it is for, how to install it and a button to look again. It opens over the chat or the board.
import { icon } from './icons.js';
import { say } from './i18n.js';
import { logo } from './providers.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let open = null;
// missing: { command, guide } from the server. look(): asks again and gives what is still missing, or null. found(): it is there now
export function askInstall(missing, { look, found, toast } = {}) {
  if (open) return;
  const d = open = document.createElement('dialog');
  d.className = 'install';
  d.setAttribute('aria-labelledby', 'install-title');
  const line = (code) => `<div class="cmd"><code>${esc(code)}</code><button class="btn" data-copy="${esc(code)}">${say('Copy')}</button></div>`;
  d.innerHTML = `<header><img src="${logo('antigravity')}" alt=""><h3 id="install-title">${say('A program is missing: {name}', { name: 'agy' })}</h3></header>
    <p>${say('To talk to Antigravity from the city you need its terminal program, and it is not on this computer. Without it you can still see its agents.')}</p>
    <ol><li>${say('Open a terminal and paste this:')}${line(missing.command)}</li><li>${say('Open it once and sign in with your account:')}${line('agy')}</li><li>${say('Come back here and press “Look again”.')}</li></ol>
    <p class="still" role="status"></p>
    <footer><a href="${esc(missing.guide)}" target="_blank" rel="noopener noreferrer">${say('Official guide')}</a><button class="btn" data-a="close">${say('Not now')}</button><button class="btn main" data-a="look">${icon('update', { size: 16 })} ${say('Look again')}</button></footer>`;
  d.addEventListener('keydown', (e) => e.stopPropagation()); // Esc closes this and not the chat underneath
  d.addEventListener('close', () => { d.remove(); open = null; });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (e.target === d || b?.dataset.a === 'close') return d.close();
    if (b?.dataset.copy) {
      try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = say('Copied'); } catch { getSelection().selectAllChildren(b.previousElementSibling); }
    } else if (b?.dataset.a === 'look') {
      b.disabled = true;
      let still = missing;
      try { still = await look(); } catch { /* the city does not answer: as if it was not there */ }
      if (!d.open) return; // you closed it meanwhile
      b.disabled = false;
      if (still) { d.querySelector('.still').textContent = say('It is not there yet. If you have just installed it, wait for it to finish.'); return; }
      d.close();
      toast?.(say('Found it. You can now talk to Antigravity.'), 'done');
      found?.();
    }
  });
  document.body.append(d);
  d.showModal();
  d.querySelector('[data-copy]').focus();
}
