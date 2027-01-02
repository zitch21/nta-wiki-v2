/* test/arena-lock.test.mjs — regression tests for target locking (3.1.6):
   once a unit attacks an enemy it stays locked on that target until the target
   dies, then switches to the next one. Covers basic-only fighters and
   single-target actives (Poison Arrow). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeSetup, runSeededTeam, checkResult, eventProblems
} from './helpers/probe.mjs';

const ATTACK_TYPES = new Set(['hit', 'dodge', 'parry', 'block', 'guard']);

/* Track per-attacker locks from attack events. Returns counters and asserts that
   no attacker hits a different enemy while its locked target is still alive. */
function checkLocks(res, attackers, label, counts) {
  const lock = {};
  let prev = null;
  for (const e of res.events) {
    const fx = e.fx;
    if (fx && fx.by && attackers.includes(fx.by) && ATTACK_TYPES.has(fx.type) && typeof fx.on === 'string') {
      const who = fx.by, target = fx.on;
      if (lock[who] && prev) {
        if (prev.units[lock[who]].hp > 0) {
          assert.equal(target, lock[who],
            `${label} r${e.r}: ${who} switched from living locked target ${lock[who]} to ${target}`);
          counts.locked = (counts.locked || 0) + 1;
          if (fx.skill) counts.lockedSkill = (counts.lockedSkill || 0) + 1;
          else counts.lockedBasic = (counts.lockedBasic || 0) + 1;
        } else {
          counts.switches = (counts.switches || 0) + 1;
          lock[who] = target;
        }
      } else if (!lock[who]) {
        lock[who] = target;
        counts.first = (counts.first || 0) + 1;
      } else {
        /* no previous snapshot (first event): keep current lock */
        if (target !== lock[who]) lock[who] = target;
      }
      counts.hits = (counts.hits || 0) + 1;
      if (fx.skill) counts.skill = (counts.skill || 0) + 1;
      else counts.basic = (counts.basic || 0) + 1;
    }
    prev = e;
  }
}

test('3.30 basic attackers lock onto the first enemy hit until it dies', () => {
  const counts = {};
  for (let s = 1; s <= 20; s++) {
    const res = runSeededTeam(s,
      [makeSetup('improved-crossbowman'), makeSetup('improved-crossbowman'), makeSetup('improved-crossbowman')],
      [makeSetup('longspearman'), makeSetup('longspearman'), makeSetup('longspearman')]);
    checkResult(res, { label: `lock basics seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    checkLocks(res, ['a0', 'a1', 'a2'], `basics seed ${s}`, counts);
  }
  assert.ok((counts.hits || 0) >= 60, `expected many basic attacks, got ${counts.hits}`);
  assert.ok((counts.lockedBasic || 0) >= 40, `expected repeated hits on locked targets, got ${counts.lockedBasic}`);
  assert.ok((counts.switches || 0) >= 3, `expected target switches after deaths, got ${counts.switches}`);
});

test('3.30 single-target skills stay on the locked target too', () => {
  const counts = {};
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s,
      [makeSetup('toxibowman'), makeSetup('toxibowman'), makeSetup('toxibowman')],
      [makeSetup('modao-soldier'), makeSetup('modao-soldier'), makeSetup('modao-soldier')]);
    checkResult(res, { label: `lock poison seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    checkLocks(res, ['a0', 'a1', 'a2'], `poison seed ${s}`, counts);
  }
  assert.ok((counts.basic || 0) >= 30, `expected basic attacks, got ${counts.basic}`);
  assert.ok((counts.skill || 0) >= 10, `expected Poison Arrow casts, got ${counts.skill}`);
  assert.ok((counts.lockedSkill || 0) >= 5, `expected locked skill casts, got ${counts.lockedSkill}`);
  assert.ok((counts.lockedBasic || 0) >= 20, `expected locked basic attacks, got ${counts.lockedBasic}`);
  assert.ok((counts.switches || 0) >= 2, `expected switches after deaths, got ${counts.switches}`);
});

test('3.30 locked units never switch to another living enemy even when it is weaker', () => {
  /* Two enemies: the unlocked focus rule would pick the weakest in reach; once a unit
     hits one, every later attack must remain on that one until it dies. */
  const counts = {};
  for (let s = 1; s <= 15; s++) {
    const res = runSeededTeam(s,
      [makeSetup('improved-crossbowman'), makeSetup('longspearman')],
      [makeSetup('longbowman'), makeSetup('longspearman')]);
    checkResult(res, { label: `lock weakest seed ${s}` });
    checkLocks(res, ['a0', 'a1'], `weakest seed ${s}`, counts);
  }
  assert.ok((counts.locked || 0) >= 20, `expected locked repeat attacks, got ${counts.locked}`);
  assert.ok((counts.switches || 0) >= 2, `expected switches after deaths, got ${counts.switches}`);
});
