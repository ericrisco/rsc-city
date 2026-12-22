// Languages. The source text is always English; every other language is a catalog in i18n/<lang>.js, keyed by that text.
// Chosen with ?lang=… or the buttons under the title (kept in the browser). Changing it reloads the page, like the style.
import es from './i18n/es.js';

const CATALOGS = { es };
export const LANGS = [{ id: 'en', name: 'English', locale: 'en-US' }, { id: 'es', name: 'Español', locale: 'es-ES' }];
const inPage = typeof document !== 'undefined'; // the tests load this in Node

function pickLang() {
  const known = (id) => LANGS.some((l) => l.id === id);
  const q = inPage && new URLSearchParams(location.search).get('lang');
  if (known(q)) return q;
  const saved = inPage && localStorage.getItem('rsc-lang');
  return known(saved) ? saved : 'en';
}
export const lang = pickLang();
export const locale = LANGS.find((l) => l.id === lang).locale;
if (inPage) document.documentElement.lang = lang;

export function setLang(id) {
  localStorage.setItem('rsc-lang', id);
  const url = new URL(window.location.href);
  url.searchParams.delete('lang');
  window.location.href = url.toString();
}

export const num = (n) => Number(n || 0).toLocaleString(locale);
const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? vars[k] : m)) : s);

// a language's own functions, so the tests can try them all without a browser
export function speaker(catalog) {
  const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : null);
  // say('{n} notes', { n: 3 })
  const say = (en, vars) => fill(own(catalog?.ui, en) ?? en, vars);
  // the same English word with two translations: tc('f', 'Worker') looks up 'f|Worker'
  const tc = (context, en) => own(catalog?.ui, `${context}|${en}`) ?? en;
  const tn = (n, one, many) => say(n === 1 ? one : many, { n: num(n) });

  // The server speaks English: here its texts are recognised, with their file, tool or reason inside.
  // What an agent or a person wrote matches nothing and stays as it is (a file: one word, or up to four that end in an extension).
  const PIECE = { n: '\\d+', file: '\\S*|\\S+(?: \\S+){1,3}\\.\\w{1,8}', nick: '[^:]+', tool: '\\S+', server: '\\S+' };
  const patterns = Object.entries(catalog?.server || {}).filter(([k]) => k.includes('{')).map(([k, to]) => {
    const names = [];
    const re = k.split(/\{(\w+)\}/).map((x, i) => (i % 2 ? (names.push(x), `(${PIECE[x] || '[\\s\\S]*'})`) : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
    return { re: new RegExp(`^${re}$`), names, to };
  });
  function ts(text, inner) {
    if (!catalog || typeof text !== 'string') return text;
    const exact = own(catalog.server, text);
    if (exact != null) return exact;
    for (const { re, names, to } of patterns) {
      const m = text.match(re);
      if (m) return fill(to, Object.fromEntries(names.map((k, i) => [k, k === 'activity' && !inner ? ts(m[i + 1], true) : m[i + 1]])));
    }
    return text;
  }
  return { say, tc, tn, ts: (text) => ts(text) };
}
// The server used to speak Spanish, and the reason a card failed is saved with it: in English those are read backwards.
const SAVED = Object.entries(es.server).filter(([en]) => !en.includes('{') || en.startsWith('Could not start'));
export const { say, tc, tn, ts } = speaker(CATALOGS[lang] || { server: Object.fromEntries(SAVED.map(([en, old]) => [old, en])) });
