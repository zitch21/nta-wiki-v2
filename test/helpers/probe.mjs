/* test/helpers/probe.mjs — shared helpers for Arena regression tests.
   Builds on helpers/arena.mjs (deterministic Math.random + data loaded into db).

   - mulberry32(seed): local PRNG for generating repeatable random setups without
     touching the engine's Math.random (which helpers/arena.mjs already owns).
   - randomSetup(rand): a valid random fighter loadout (troop, maybe its own
     exclusive arm, 0-4 distinct common effects, Trainee stacks for Sword&Shield).
   - runSeeded1v1(seedVal, setupA, setupB) / runSeededTeam(seedVal, A, B)
     (simulateTeamBattle takes 1, 2 or 3 setups per side: 1v1, 2v2, 3v3).
   - eventProblems(res): structural invariants that must hold for EVERY battle
     (board bounds, flag tile, no shared tile between living units, HP/rage
     bounds at every snapshot, monotonic rounds, single final 'end' event,
     final units equal the end snapshot, dmg total === sum of dmgDealt,
     winner/survivors consistency, and dropped Army Flag snapshots/blocking:
     flags is an array on every event, unique ids and tiles, valid team and
     [2-4] HP bounds, living units never share a flag tile, destroyed flag
     ids never reappear, and res.flags equals the end snapshot).
     Returns an array of human-readable strings.
*/
import {
  battle, core, seed, makeSetup, runBattle, checkResult,
  TROOPS, COMMON, EXCLUSIVES
} from './arena.mjs';

export { battle, core, seed, makeSetup, runBattle, checkResult, TROOPS, COMMON, EXCLUSIVES };

export const UNIT_KEYS = ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'];

/* ---------- deterministic setup generator ---------- */
export function mulberry32(seedVal) {
  let a = seedVal >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TROOP_BY_ID = new Map(TROOPS.map((t) => [t.id, t]));
const ARMS_BY_CLASS = new Map();
for (const ex of EXCLUSIVES) {
  if (!ARMS_BY_CLASS.has(ex.cls)) ARMS_BY_CLASS.set(ex.cls, []);
  ARMS_BY_CLASS.get(ex.cls).push(ex);
}
const COMMON_NAMES = COMMON.map((c) => c.name);

export function randomSetup(rand, { exclusiveChance = 0.6, maxCommon = 4, stacksChance = 0.4 } = {}) {
  const troop = TROOPS[Math.floor(rand() * TROOPS.length)];
  const arms = ARMS_BY_CLASS.get(troop.name) || [];
  const exclusive = arms.length && rand() < exclusiveChance ? arms[Math.floor(rand() * arms.length)].name : '';
  const effects = ['', '', '', ''];
  const n = Math.floor(rand() * (maxCommon + 1));
  const pool = COMMON_NAMES.slice();
  for (let i = 0; i < n; i++) {
    const j = Math.floor(rand() * pool.length);
    effects[i] = pool.splice(j, 1)[0];
  }
  const stacks = troop.id === 'sword-shield-soldier' && rand() < stacksChance ? Math.floor(rand() * 11) * 10 : 0;
  return { troop: troop.id, exclusive, effects, stacks };
}

/* ---------- seeded runners ---------- */
export function runSeeded1v1(seedVal, setupA, setupB) {
  seed(seedVal);
  return runBattle(setupA, setupB);
}

export function runSeededTeam(seedVal, teamA, teamB) {
  seed(seedVal);
  return battle.simulateTeamBattle(teamA, teamB);
}

/* ---------- event log + structural invariants ---------- */
export function eventsMatching(res, re) {
  return res.events.filter((e) => re.test(e.text));
}

export function eventProblems(res) {
  const out = [];
  const add = (msg) => { if (out.length < 25) out.push(msg); };
  if (!res) return ['result is null'];
  if (!Array.isArray(res.events) || res.events.length === 0) return ['no events'];
  const keys = Object.keys(res.units || {});
  const last = res.events[res.events.length - 1];
  let prevR = -1;
  let liveFlagIds = new Set(); /* flag ids present in the previous event */
  const goneFlagIds = new Set(); /* flag ids that disappeared and must never return */

  for (let i = 0; i < res.events.length; i++) {
    const e = res.events[i];
    if (!Number.isInteger(e.r) || e.r < 0 || e.r > 40) add(`#${i}: bad round ${e.r}`);
    if (e.r < prevR) add(`#${i}: round went backwards ${prevR} -> ${e.r}`);
    prevR = e.r;

    /* positions */
    for (const k of keys) {
      const p = e.pos && e.pos[k];
      if (!p) { add(`#${i}: missing pos for ${k}`); continue; }
      if (!(p.r >= 1 && p.r <= 11 && p.c >= 1 && p.c <= 11)) add(`#${i}: ${k} off-board ${p.r},${p.c}`);
      if (p.r === 6 && p.c === 6) add(`#${i}: ${k} on the flag tile`);
    }
    const seen = new Map();
    for (const k of keys) {
      const u = e.units && e.units[k];
      const p = e.pos && e.pos[k];
      if (!u) { add(`#${i}: missing units snapshot for ${k}`); continue; }
      for (const f of ['hp', 'hpMax', 'rage', 'rageMax']) {
        if (!Number.isFinite(u[f])) add(`#${i}: ${k}.${f} not finite (${u[f]})`);
      }
      if (u.hp < 0) add(`#${i}: ${k} snapshot hp negative (${u.hp})`);
      if (u.hpMax <= 0) add(`#${i}: ${k} hpMax <= 0`);
      if (u.hp > u.hpMax) add(`#${i}: ${k} hp ${u.hp} > hpMax ${u.hpMax}`);
      if (u.rage < 0 || u.rage > u.rageMax) add(`#${i}: ${k} rage ${u.rage}/${u.rageMax}`);
      if (u.hp > 0 && p) {
        const key = p.r + ',' + p.c;
        /* units start stacked on their own edge tile (Red 6,1 / Blue 6,11) and stay
           stacked until each moves out; anywhere else one living unit per tile */
        const startKey = k[0] === 'a' ? '6,1' : '6,11';
        if (seen.has(key)) {
          const other = seen.get(key);
          const bothAtOwnStart = key === startKey && key === (other[0] === 'a' ? '6,1' : '6,11');
          if (!bothAtOwnStart) add(`#${i}: living units ${other} and ${k} share tile ${key}`);
        }
        seen.set(key, k);
      }
    }

    /* dropped Army Flag snapshots */
    if (!Array.isArray(e.flags)) {
      add(`#${i}: flags is not an array`);
    } else {
      const flagIds = new Set();
      const flagTiles = new Set();
      for (const fl of e.flags) {
        if (!fl || typeof fl !== 'object') { add(`#${i}: flag entry is not an object`); continue; }
        if (typeof fl.id !== 'string' || !fl.id) add(`#${i}: flag id invalid (${fl.id})`);
        else if (flagIds.has(fl.id)) add(`#${i}: duplicate flag id ${fl.id}`);
        else flagIds.add(fl.id);
        if (!Number.isInteger(fl.r) || fl.r < 1 || fl.r > 11 || !Number.isInteger(fl.c) || fl.c < 1 || fl.c > 11) {
          add(`#${i}: flag ${fl.id} off-board ${fl.r},${fl.c}`);
        } else {
          if (fl.r === 6 && fl.c === 6) add(`#${i}: flag ${fl.id} on the deadlock flag tile`);
          const tile = fl.r + ',' + fl.c;
          if (flagTiles.has(tile)) add(`#${i}: flags share tile ${tile}`);
          flagTiles.add(tile);
        }
        if (fl.team !== 'a' && fl.team !== 'b') add(`#${i}: flag ${fl.id} has bad team ${fl.team}`);
        if (!Number.isInteger(fl.hp) || fl.hp < 1) add(`#${i}: flag ${fl.id} bad hp ${fl.hp}`);
        if (!Number.isInteger(fl.hpMax) || fl.hpMax < 2 || fl.hpMax > 4) add(`#${i}: flag ${fl.id} bad hpMax ${fl.hpMax}`);
        if (Number.isFinite(fl.hp) && Number.isFinite(fl.hpMax) && fl.hp > fl.hpMax) add(`#${i}: flag ${fl.id} hp ${fl.hp} > hpMax ${fl.hpMax}`);
      }
      for (const id of flagIds) if (goneFlagIds.has(id)) add(`#${i}: flag ${id} reappeared after being destroyed`);
      for (const id of liveFlagIds) if (!flagIds.has(id)) goneFlagIds.add(id);
      liveFlagIds = flagIds;
      /* no living unit may stand on a flag tile, except stacked units on their own
         start tile if a flag dropped under them before they moved out */
      for (const k of keys) {
        const u = e.units && e.units[k];
        const p = e.pos && e.pos[k];
        if (!u || !p || !(u.hp > 0)) continue;
        const tile = p.r + ',' + p.c;
        const ownStart = (tile === '6,1' && k[0] === 'a') || (tile === '6,11' && k[0] === 'b');
        if (flagTiles.has(tile) && !ownStart) add(`#${i}: living unit ${k} shares tile ${tile} with a flag`);
      }
    }
  }

  if (last.k !== 'end') add(`last event is "${last.k}", not end`);
  if (res.events.filter((e) => e.k === 'end').length !== 1) add('expected exactly one end event');
  if (!(Number.isInteger(res.rounds) && res.rounds >= 1 && res.rounds <= 40)) add(`bad rounds ${res.rounds}`);

  /* final snapshot === end event snapshot */
  for (const k of keys) {
    const a = res.units[k], b = last.units[k];
    if (!b || JSON.stringify(a) !== JSON.stringify(b)) add(`res.units.${k} differs from end snapshot`);
  }
  if (!Array.isArray(res.flags)) add('res.flags is not an array');
  else if (JSON.stringify(res.flags) !== JSON.stringify(last.flags)) add('res.flags differs from the last event flags snapshot');

  /* damage total === sum of raw dmgDealt === sum of the per-type breakdown */
  for (const t of ['a', 'b']) {
    const raw = keys.filter((k) => k[0] === t).reduce((s, k) => s + res.fighters[k].dmgDealt, 0);
    if (Math.abs(Math.round(raw) - res.teams[t].dmg) > 0.0001) add(`team ${t}: dmg ${res.teams[t].dmg} !== sum dmgDealt ${raw}`);
    const bySum = Object.values(res.teams[t].dmgBy || {}).reduce((s, v) => s + v, 0);
    if (Math.abs(bySum - res.teams[t].dmg) > 0.01) add(`team ${t}: dmg ${res.teams[t].dmg} !== sum dmgBy ${bySum}`);
    if (!(Number.isFinite(res.teams[t].absorbed) && res.teams[t].absorbed >= 0)) add(`team ${t}: absorbed invalid (${res.teams[t].absorbed})`);
  }

  /* winner / survivors consistency */
  const living = (t) => keys.filter((k) => k[0] === t && res.units[k].hp > 0);
  if (res.winner === 'a' || res.winner === 'b') {
    if (!living(res.winner).length) add(`winner ${res.winner} has no living unit`);
    const names = living(res.winner).map((k) => res.units[k].name);
    if (JSON.stringify(res.survivors) !== JSON.stringify(names)) add(`survivors ${JSON.stringify(res.survivors)} != living ${JSON.stringify(names)}`);
    const loser = res.winner === 'a' ? 'b' : 'a';
    /* a winner decided on HP% at the round cap may still face living enemies */
    if (living(loser).length && res.rounds !== 40) add(`loser ${loser} still has a living unit before the round cap`);
  } else {
    if (living('a').length && living('b').length) {
      if (res.rounds !== 40) add('draw with both sides alive before round cap');
    }
  }
  return out;
}
