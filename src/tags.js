// Agent tags: what each one works on. Set when creating it and changed with a click.
import { icon } from './icons.js';
import { say } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TAG_MAX = 28;
const IDEAS = ['Frontend', 'Backend', 'Tests', say('Design'), say('Data'), 'Infra', say('Review'), 'Docs'];

// the same text always gets the same colour
export function tagHue(tag) {
  let h = 7;
  for (const c of String(tag).toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h * 47) % 360;
}
export const tagChip = (tag) => (tag ? `<span class="tagc" style="--h:${tagHue(tag)}">${esc(tag)}</span>` : '');

// the ones you already use first; then, ideas
let used = [];
export function setUsedTags(list) { used = [...new Set(list.filter(Boolean))]; }
export const tagIdeas = () => [...new Set([...used, ...IDEAS])].slice(0, 12);

// field + suggestions (used in the new agent window and in the edit one)
export function tagField(value = '') {
  return `<input class="taginput" maxlength="${TAG_MAX}" value="${esc(value)}" placeholder="${say('E.g. Frontend, Tests, Docs…')}" aria-label="${say('Tag')}">
    <div class="tagideas">${tagIdeas().map((t) => `<button type="button" data-tag="${esc(t)}">${tagChip(t)}</button>`).join('')}</div>`;
}
export function wireTagField(root, onPick) {
  const input = root.querySelector('.taginput');
  root.querySelector('.tagideas').addEventListener('click', (e) => { const b = e.target.closest('button[data-tag]'); if (b) { input.value = b.dataset.tag; onPick?.(b.dataset.tag); input.focus(); } });
  return input;
}

// small window next to the button that opens it. onSave(tag) saves ('' removes it)
let open = null;
export function closeTagEditor() { if (!open) return false; open(); return true; }
export function openTagEditor(anchor, { name, value = '', onSave }) {
  closeTagEditor();
  const box = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'tagpop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', say('Tag for {name}', { name }));
  el.innerHTML = `<h5>${icon('tag', { size: 13 })} ${say('What does {name} work on?', { name: esc(name) })}</h5>${tagField(value)}
    <div class="tagbtns">${value ? `<button class="mini rm">${say('Remove')}</button>` : ''}<button class="mini ok">${say('Save')}</button></div>`;
  document.body.appendChild(el);
  el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, box.left)) + 'px';
  el.style.top = (box.bottom + el.offsetHeight + 12 > innerHeight ? Math.max(12, box.top - el.offsetHeight - 8) : box.bottom + 8) + 'px';
  const away = (e) => { if (!el.contains(e.target)) close(); };
  const close = () => { open = null; removeEventListener('pointerdown', away, true); el.remove(); };
  open = close;
  addEventListener('pointerdown', away, true);
  const save = (v) => { close(); onSave(String(v).trim().slice(0, TAG_MAX)); };
  const input = wireTagField(el, save);
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') save(input.value); if (e.key === 'Escape') close(); });
  el.querySelector('.ok').addEventListener('click', () => save(input.value));
  el.querySelector('.rm')?.addEventListener('click', () => save(''));
  input.focus(); input.select();
}
