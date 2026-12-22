// Estado propio de RSC City (fuera de los registros de los agentes):
// agentes borrados (papelera) y lo que sabemos de cada sesión al hablarle.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export const HOME_DIR = process.env.RSC_CITY_HOME || path.join(os.homedir(), '.rsc-city');
const STATE_FILE = path.join(HOME_DIR, 'state.json');
export const TRASH_DIR = path.join(HOME_DIR, 'papelera');

// token por arranque: sin él, el servidor no ejecuta nada
export const TOKEN = crypto.randomBytes(24).toString('hex');

let state = { hidden: {}, sessions: {}, tags: {}, boards: {} };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch { /* primera vez */ }

// se guarda también mientras un agente responde: si el disco falla, se avisa y se sigue (lo tiene en memoria
// y lo reintenta en el siguiente guardado), pero no se cierra la ciudad
function save() {
  try {
    fs.mkdirSync(HOME_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (err) { console.error(`[rsc-city] no he podido guardar ${STATE_FILE}: ${err.message}`); }
}

export const saveState = save;
// tablones: carpeta del proyecto → tarjetas (los gestiona tasks.mjs)
export const boards = () => state.boards;

export const isHidden = (id) => !!state.hidden[id];
export const hiddenInfo = (id) => state.hidden[id] || null;

export function hide(id, info) {
  state.hidden[id] = { at: Date.now(), ...info };
  save();
}

export function unhide(id) {
  const info = state.hidden[id];
  delete state.hidden[id];
  save();
  return info;
}

export function hiddenList() {
  return Object.entries(state.hidden).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.at - a.at);
}

// datos del evento "init" de cada sesión (modelo, modo, MCPs, skills)
export function rememberSession(id, info) {
  state.sessions[id] = { ...(state.sessions[id] || {}), ...info, at: Date.now() };
  const ids = Object.keys(state.sessions);
  if (ids.length > 300) for (const k of ids.sort((a, b) => state.sessions[a].at - state.sessions[b].at).slice(0, ids.length - 300)) delete state.sessions[k];
  save();
}

export const sessionInfo = (id) => state.sessions[id] || null;

// etiqueta de cada agente: a qué se dedica (la pones tú al crearlo o después)
export const TAG_MAX = 28;
export const tagOf = (id) => state.tags[id] || '';
export function setTag(id, tag) {
  const t = String(tag ?? '').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX);
  if (t) state.tags[id] = t; else delete state.tags[id];
  save();
  return t;
}
