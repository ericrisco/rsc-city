// City styles. Chosen with ?style=… or from the selector (kept in the browser).
import space from './themes/space.js';
import urban from './themes/urban.js';
import medieval from './themes/medieval.js';
import mars from './themes/mars.js';
import tron from './themes/tron.js';
import friends from './themes/friends.js';

export const THEMES = [space, urban, medieval, mars, tron, friends];

function pickTheme() {
  const q = new URLSearchParams(location.search).get('style');
  const saved = localStorage.getItem('rsc-style');
  return THEMES.find((t) => t.id === q) || THEMES.find((t) => t.id === saved) || space;
}

// the active style (fixed during the session: changing it reloads the page)
export const T = pickTheme();

export function setTheme(id) {
  localStorage.setItem('rsc-style', id);
  const url = new URL(location.href);
  url.searchParams.delete('style');
  location.href = url.toString();
}
