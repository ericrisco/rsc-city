// RSC City's own state (outside the agents' logs):
// deleted agents (trash) and what we learn about each session when talking to it.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export const HOME_DIR = process.env.RSC_CITY_HOME || path.join(os.homedir(), '.rsc-city');
const STATE_FILE = path.join(HOME_DIR, 'state.json');
export const TRASH_DIR = path.join(HOME_DIR, 'trash');

// one token per start: without it the server runs nothing
export const TOKEN = crypto.randomBytes(24).toString('hex');

let state = { hidden: {}, sessions: {}, tags: {}, boards: {} };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch { /* first time */ }

// it also saves while an agent is answering: if the disk fails, warn and go on (it is still in memory
// and the next save tries again), but do not close the city
let left = false; // a new version has taken over: from then on the file is its own
export function leaveState() { left = true; }
function save() {
  if (left) return;
  try {
    fs.mkdirSync(HOME_DIR, { recursive: true });
    fs.writeFileSync(`${STATE_FILE}.new`, JSON.stringify(state, null, 2), { mode: 0o600 }); // it has the text of your cards: only for you
    fs.renameSync(`${STATE_FILE}.new`, STATE_FILE); // whole or not at all: another city may be reading it
  } catch (err) { console.error(`[rsc-city] could not save ${STATE_FILE}: ${err.message}`); }
}

export const saveState = save;
// does the city ask npm whether there is a new version? Yes, until you turn it off. In a file of its own, read each time:
// another city open at the same time cannot undo it
const NO_UPDATES = path.join(HOME_DIR, 'no-updates');
let off = false; // also here, in case the disk fails
export const asksForUpdates = () => !off && !fs.existsSync(NO_UPDATES);
export function askForUpdates(yes) {
  off = !yes;
  if (yes) { fs.rmSync(NO_UPDATES, { force: true }); return; }
  try {
    fs.mkdirSync(HOME_DIR, { recursive: true });
    fs.writeFileSync(NO_UPDATES, 'The city does not ask npm whether there is a new version. Delete this file to turn it on again.\n');
  } catch (err) { console.error(`[rsc-city] could not save ${NO_UPDATES}: ${err.message}`); }
}

// boards: project folder → cards (tasks.mjs manages them)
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

// data from each session's "init" event (model, mode, MCPs, skills)
export function rememberSession(id, info) {
  state.sessions[id] = { ...(state.sessions[id] || {}), ...info, at: Date.now() };
  const ids = Object.keys(state.sessions);
  if (ids.length > 300) for (const k of ids.sort((a, b) => state.sessions[a].at - state.sessions[b].at).slice(0, ids.length - 300)) delete state.sessions[k];
  save();
}

export const sessionInfo = (id) => state.sessions[id] || null;

// each agent's tag: what it does (you set it when creating it or later)
export const TAG_MAX = 28;
export const tagOf = (id) => state.tags[id] || '';
export function setTag(id, tag) {
  const t = String(tag ?? '').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX);
  if (t) state.tags[id] = t; else delete state.tags[id];
  save();
  return t;
}
