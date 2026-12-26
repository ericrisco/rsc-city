// Files in the chat: the ones you are about to send, with a button, dropped or pasted, and the ones of the messages already there.
import { icon } from './icons.js';
import { say, num } from './i18n.js';

export const MAX_FILES = 10, MAX_BYTES = 50 * 1024 * 1024;
export const isPicture = (name) => /\.(png|jpe?g|gif|webp)$/i.test(name || '');
export const sizeOf = (n) => (n < 1024 ? `${num(n)} B` : n < 1024 * 1024 ? `${num(Math.round(n / 1024))} KB` : `${num(Math.round(n / 1024 / 102.4) / 10)} MB`);
// Office copies a picture of what you copy next to its text: there you want the text
export const pastes = (types) => types.includes('Files') && !(types.includes('text/plain') && types.includes('text/html'));
// a picture you paste has no name of its own
export const nameOf = (file, n = 1) => file.name || `${say('Image')} ${n}.${{ 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[file.type] || 'png'}`;
// what fits of the new ones, and why the others do not
export function fits(have, files) {
  const ok = files.filter((f) => f.size <= MAX_BYTES), room = Math.max(0, MAX_FILES - have);
  return { take: ok.slice(0, room), why: ok.length < files.length ? say('That file is too big: 50 MB at most') : ok.length > room ? say('Ten files at most in each message') : '' };
}

const make = (tag, cls, html = '') => { const d = document.createElement(tag); d.className = cls; d.innerHTML = html; return d; };
const button = (cls, title, name) => { const b = make('button', cls, icon(name, { size: 16 })); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); return b; };

// the ones waiting to go. shelf: where they are shown · zone: where you can drop them
export function fileShelf({ shelf, zone, input, pick, chooser, warn }) {
  let list = []; // { file, name, url, id }: id, once the city has it
  let over = 0;
  function draw() {
    shelf.hidden = !list.length;
    shelf.replaceChildren(...list.map((x) => {
      const d = make('div', 'cfile', isPicture(x.name) ? '' : icon('file', { size: 22 }));
      if (isPicture(x.name)) { const i = new Image(); i.src = x.url; i.alt = ''; d.append(i); }
      const t = make('span', 't'), b = document.createElement('b'), s = document.createElement('small');
      b.textContent = b.title = x.name; s.textContent = sizeOf(x.file.size); t.append(b, s);
      const out = button('drop', say('Take out {name}', { name: x.name }), 'x');
      out.addEventListener('click', () => { URL.revokeObjectURL(x.url); list = list.filter((y) => y !== x); draw(); input.focus(); });
      d.append(t, out);
      return d;
    }));
  }
  function add(files) {
    const { take, why } = fits(list.length, files);
    for (const file of take) { const name = nameOf(file, list.length + 1); list.push({ file, name, url: URL.createObjectURL(file) }); }
    if (why) warn(why);
    draw();
    input.focus();
  }
  pick.addEventListener('click', () => chooser.click());
  chooser.addEventListener('change', () => { add([...chooser.files]); chooser.value = ''; });
  input.addEventListener('paste', (e) => {
    if (!pastes([...e.clipboardData.types]) || !e.clipboardData.files.length) return;
    e.preventDefault();
    add([...e.clipboardData.files]);
  });
  // anywhere on the screen: outside the chat, the browser would open the file and the city would go
  const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const mark = (n) => { over = n; zone.classList.toggle('dropping', over > 0); };
  zone.addEventListener('dragenter', (e) => { if (has(e)) { e.preventDefault(); mark(over + 1); } });
  zone.addEventListener('dragleave', (e) => { if (has(e)) mark(Math.max(0, over - 1)); });
  zone.addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  zone.addEventListener('drop', (e) => {
    if (!has(e)) return;
    e.preventDefault();
    mark(0);
    const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file'), folder = items.some((i) => i.webkitGetAsEntry?.()?.isDirectory);
    const files = items.filter((i) => !i.webkitGetAsEntry?.()?.isDirectory).map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) add(files);
    if (folder) warn(say('A folder cannot be attached: write its path in the message'));
  });
  return {
    get count() { return list.length; },
    take() { const l = list; list = []; draw(); return l; },
    put(l) { list = l; draw(); },
  };
}

// Takes them to the city: post(file, signal) → { id, name }. It waits for all of them, so that the ones that did get there are not taken twice
export async function takeAll(files, post, signal) {
  const all = await Promise.allSettled(files.filter((x) => !x.id).map(async (x) => {
    try { Object.assign(x, await post(x, signal)); } catch (e) {
      throw e instanceof TypeError ? new Error(say('{name} could not be read. Attach it again', { name: x.name })) : e; // moved or changed since you chose it
    }
  }));
  signal.throwIfAborted();
  const bad = all.find((r) => r.status === 'rejected');
  if (bad) throw bad.reason;
}
// is this message of the log the one you sent?
const ids = (files) => (files || []).map((f) => f.id || '?').join();
export const isMine = (x, it) => x.role === 'user' && x.text.trim() === it.text && ids(x.files) === ids(it.files);

// ---------- the ones of a message ----------
const seen = new Map(); // id → the address of what has already been brought, while the chat is open
export const remember = (id, url) => { if (id && url) seen.set(id, url); };
export function forgetAll() { for (const u of seen.values()) URL.revokeObjectURL(u); seen.clear(); }

// bring(file) → its content. A picture is seen; anything else is saved when you click
export function filesIn(files, bring, onSize) {
  const box = make('div', 'files');
  const get = async (f) => { if (!f.url && !seen.has(f.id)) remember(f.id, URL.createObjectURL(await bring(f))); return f.url || seen.get(f.id); };
  const saveIt = (f, url) => { const a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); };
  for (const f of files) {
    const b = make('button', 'mfile', icon('file', { size: 18 })), t = document.createElement('span');
    b.type = 'button'; b.title = say('Save {name}', { name: f.name }); t.textContent = f.name; b.append(t);
    const gone = () => { b.disabled = true; b.title = say('That file is no longer there'); };
    b.addEventListener('click', async () => { try { saveIt(f, await get(f)); } catch { gone(); } });
    box.append(b);
    if (isPicture(f.name)) get(f).then((url) => {
      const i = new Image();
      i.alt = f.name;
      i.addEventListener('load', () => { b.classList.add('pic'); b.replaceChildren(i); onSize?.(); }); // if it is not really a picture, its name stays
      i.src = url;
    }).catch(gone);
  }
  return box;
}
