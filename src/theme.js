// Estilos de la ciudad. Se elige con ?style=… o desde el selector (se guarda en el navegador).
import space from './themes/space.js';
import urban from './themes/urban.js';
import medieval from './themes/medieval.js';
import mars from './themes/mars.js';

export const THEMES = [space, urban, medieval, mars];

function pickTheme() {
  const q = new URLSearchParams(location.search).get('style');
  const saved = localStorage.getItem('rsc-style');
  return THEMES.find((t) => t.id === q) || THEMES.find((t) => t.id === saved) || space;
}

// el estilo activo (fijo durante la sesión: cambiarlo recarga la página)
export const T = pickTheme();

export function setTheme(id) {
  localStorage.setItem('rsc-style', id);
  const url = new URL(location.href);
  url.searchParams.delete('style');
  location.href = url.toString();
}
