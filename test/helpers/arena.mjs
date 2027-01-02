/* test/helpers/arena.mjs — minimal headless bootstrap for the browser battle engine.
   Only test/ is touched; public/ is read as-is.

   What the engine needs in Node:
   - core.js:152 calls `document.addEventListener('error', ...)` at module top level.
     A one-method `document` stub is enough; the handler is never invoked.
   - core.js:171 `loadData()` uses fetch(), which we bypass by writing the JSON files
     straight into `db.troops` / `db.equip` (the same object loadData mutates).
   - battle.js:12 imports './core.js?v=3.0.29' (query string), so the test must import
     core.js with the *same* versioned URL to share the `db` object instance.
   - battle.js:17 binds `const rng = Math.random` at module load, so overriding
     Math.random *before* importing battle.js makes every battle deterministic. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = path.join(PUBLIC_DIR, 'data');

/* ---------- deterministic PRNG (mulberry32), installed before battle.js loads ---------- */
let prngState = 0;
function nextRandom() {
  prngState = (prngState + 0x6D2B79F5) >>> 0;
  let t = prngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function seed(n) { prngState = n >>> 0; }
Math.random = nextRandom;

/* ---------- browser-global shim (core.js:152) ---------- */
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    addEventListener() {},
    getElementById() { return null; }
  };
}

/* ---------- load data ---------- */
export const troopsData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'troops.json'), 'utf8'));
export const equipData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'equipment.json'), 'utf8'));

/* ---------- import core (matching battle.js's ?v= query) then battle ---------- */
const jsDir = path.join(PUBLIC_DIR, 'js');
const battleUrl = pathToFileURL(path.join(jsDir, 'battle.js')).href;
const battleSrc = fs.readFileSync(path.join(jsDir, 'battle.js'), 'utf8');
const coreSpec = battleSrc.match(/from\s+['"](\.\/core\.js[^'"]*)['"]/);
if (!coreSpec) throw new Error('battle.js no longer imports ./core.js; update test/helpers/arena.mjs');

export const core = await import(new URL(coreSpec[1], battleUrl).href);
export const battle = await import(battleUrl);

/* populate db exactly like loadData() would */
core.db.troops = troopsData;
core.db.equip = equipData;

export const TROOPS = troopsData.troops;
export const COMMON = core.allCommon();
export const EXCLUSIVES = core.allExclusive();

/* ---------- setup builders ---------- */
export function makeSetup(troopId, { exclusive = '', effects = ['', '', '', ''], stacks = 0 } = {}) {
  return { troop: troopId, exclusive, effects: [...effects], stacks };
}

/* 1v1 wrapper -> simulateBattle (battle.js:1000) */
export function runBattle(setupA, setupB) {
  return battle.simulateBattle(setupA, setupB);
}

/* ---------- invariants shared by smoke tests ---------- */
export function checkResult(res, { label = 'battle' } = {}) {
  if (!res) throw new Error(`${label}: simulateBattle returned null`);
  const fail = (msg) => { throw new Error(`${label}: ${msg}`); };
  if (!['a', 'b', 'draw'].includes(res.winner)) fail(`invalid winner ${JSON.stringify(res.winner)}`);
  if (!(Number.isInteger(res.rounds) && res.rounds >= 1 && res.rounds <= 40)) fail(`rounds out of range: ${res.rounds}`);

  const units = res.units || {};
  const keys = Object.keys(units);
  for (const team of ['a', 'b']) {
    if (!keys.some((k) => k[0] === team)) fail(`no units for team ${team}`);
  }
  for (const [key, u] of Object.entries(units)) {
    for (const field of ['hp', 'hpMax', 'rage', 'rageMax']) {
      if (!Number.isFinite(u[field])) fail(`${key}.${field} not finite: ${u[field]}`);
    }
    if (u.hp < 0) fail(`${key} final HP negative: ${u.hp}`);
    if (u.hpMax <= 0) fail(`${key} hpMax <= 0: ${u.hpMax}`);
    if (u.hp > u.hpMax) fail(`${key} hp > hpMax: ${u.hp}/${u.hpMax}`);
    if (u.rage < 0) fail(`${key} rage negative: ${u.rage}`);
    if (u.rageMax < 0) fail(`${key} rageMax negative: ${u.rageMax}`);
    if (u.rage > u.rageMax) fail(`${key} rage > rageMax: ${u.rage}/${u.rageMax}`);
  }

  /* winner side must have a living unit; a wiped team's units sit at 0 */
  if (res.winner === 'a' || res.winner === 'b') {
    const side = Object.entries(units).filter(([k]) => k[0] === res.winner);
    if (!side.some(([, u]) => u.hp > 0)) fail(`winner ${res.winner} has no unit with hp > 0`);
    if (!Array.isArray(res.survivors) || res.survivors.length === 0) fail(`winner ${res.winner} has no survivors listed`);
  }
  for (const [key, f] of Object.entries(res.fighters || {})) {
    if (!(f.rage >= 0 && f.rage <= f.rageMax)) fail(`${key} raw rage out of bounds: ${f.rage}/${f.rageMax}`);
    if (!(f.hpMax > 0)) fail(`${key} raw hpMax invalid: ${f.hpMax}`);
  }
}
