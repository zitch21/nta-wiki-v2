/* test/arena-lock.test.mjs — regression tests for the 3.1.7 target rules:
   - basic attacks follow the target lock if it is alive and in range, otherwise
     first-to-act class priority (Shieldman > Cavalry > Spearman > Bowman, slot order)
   - active skills use their own targeting rules (Project farthest, Leap Slash lowest
     HP, Scatter primary + 2 extras, Fire Arrow priority within 7) and override the lock
   - the lock moves to the enemy targeted by a skill (even if the attack is dodged)
   - Scatter's extra arrows do not change the primary/locked target */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeSetup, runSeededTeam, checkResult, eventProblems
} from './helpers/probe.mjs';

const ATTACK_TYPES = new Set(['hit', 'dodge', 'parry', 'block', 'guard']);
const D = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const RANK = { Shieldman: 1, Cavalry: 2, Spearman: 3, Bowman: 4 };
const byPriority = (res, keys) => keys.slice().sort((x, y) =>
  (RANK[res.fighters[x].cls] - RANK[res.fighters[y].cls]) || (res.fighters[x].idx - res.fighters[y].idx))[0];
const isAttack = (e, by) => !!(e.fx && e.fx.by === by && ATTACK_TYPES.has(e.fx.type) && typeof e.fx.on === 'string');

test('3.30 basic attacks follow the lock while in range, else first-to-act priority', () => {
  let checked = 0, lockedRepeats = 0, priorityPicks = 0;
  for (let s = 1; s <= 20; s++) {
    const res = runSeededTeam(s,
      [makeSetup('improved-crossbowman'), makeSetup('improved-crossbowman'), makeSetup('improved-crossbowman')],
      [makeSetup('longspearman'), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')]);
    checkResult(res, { label: `basic priority seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    const lock = {};
    let prev = null;
    for (const e of res.events) {
      for (const who of ['a0', 'a1', 'a2']) {
        if (!isAttack(e, who) || e.fx.skill) continue;
        const reach = res.fighters[who].reach;
        const my = prev.pos[who];
        const alive = ['b0', 'b1', 'b2'].filter((k) => prev.units[k].hp > 0);
        const lk = lock[who] && prev.units[lock[who]].hp > 0 ? lock[who] : null;
        let expected;
        if (lk && D(prev.pos[lk], my) <= reach) {
          expected = lk;
          lockedRepeats++;
        } else {
          const inR = alive.filter((k) => D(prev.pos[k], my) <= reach);
          expected = inR.length ? byPriority(res, inR) : null;
          if (inR.length >= 2) priorityPicks++;
        }
        if (expected) assert.equal(e.fx.on, expected,
          `seed ${s} r${e.r}: ${who} basic targeted ${e.fx.on}, expected ${expected}`);
        lock[who] = e.fx.on;
        checked++;
      }
      prev = e;
    }
  }
  assert.ok(checked >= 50, `expected many basic attacks, got ${checked}`);
  assert.ok(lockedRepeats >= 20, `expected locked repeat attacks, got ${lockedRepeats}`);
  assert.ok(priorityPicks >= 5, `expected multi-candidate priority picks, got ${priorityPicks}`);
});

test('3.30 Project ignores the lock and hits the farthest enemy within 5 tiles', () => {
  let casts = 0, multi = 0, overrides = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeededTeam(s,
      [makeSetup('lancer'), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')],
      [makeSetup('longspearman'), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')]);
    checkResult(res, { label: `project seed ${s}` });
    let prev = null, lastTarget = null;
    for (const e of res.events) {
      if (isAttack(e, 'a0') && e.fx.skill === 'Project') {
        casts++;
        const cand = ['b0', 'b1', 'b2'].filter((k) => prev.units[k].hp > 0 && D(prev.pos[k], prev.pos.a0) <= 5);
        if (cand.length >= 2) {
          multi++;
          const maxD = Math.max(...cand.map((k) => D(prev.pos[k], prev.pos.a0)));
          assert.equal(D(prev.pos[e.fx.on], prev.pos.a0), maxD,
            `seed ${s} r${e.r}: Project hit ${e.fx.on} at distance ${D(prev.pos[e.fx.on], prev.pos.a0)}, farthest is ${maxD}`);
          if (lastTarget && lastTarget !== e.fx.on && prev.units[lastTarget].hp > 0) overrides++;
        }
      }
      if (isAttack(e, 'a0')) lastTarget = e.fx.on;
      prev = e;
    }
  }
  assert.ok(casts >= 20, `expected Project casts, got ${casts}`);
  assert.ok(multi >= 10, `expected Project casts with 2+ targets in range, got ${multi}`);
  assert.ok(overrides >= 1, `expected Project to override the previous basic target, got ${overrides}`);
});

test('3.30 Leap Slash targets the lowest absolute HP enemy within 5 tiles and moves the lock even if dodged', () => {
  let leaps = 0, dodges = 0, continued = 0, overrides = 0;
  for (let s = 1; s <= 150; s++) {
    const res = runSeededTeam(s,
      [makeSetup('sword-cavalry'), makeSetup('longspearman')],
      [makeSetup('longspearman', { effects: ['Dodge Boots', '', '', ''] }), makeSetup('longbowman')]);
    checkResult(res, { label: `leap lock seed ${s}` });
    let prev = null, lock = null;
    for (let i = 0; i < res.events.length; i++) {
      const e = res.events[i];
      if (isAttack(e, 'a0')) {
        const target = e.fx.on;
        const leapDodge = e.fx.type === 'dodge' && /Leap Slash/.test(e.text);
        if (e.fx.skill === 'Leap Slash' || leapDodge) {
          leaps++;
          const cand = ['b0', 'b1'].filter((k) => prev.units[k].hp > 0 && D(prev.pos[k], prev.pos.a0) <= 5);
          if (cand.length >= 2) {
            const hp = Object.fromEntries(cand.map((k) => [k, prev.units[k].hp]));
            const minHp = Math.min(...cand.map((k) => hp[k]));
            assert.equal(hp[target], minHp,
              `seed ${s} r${e.r}: Leap Slash tried ${target} (${hp[target]} HP), lowest absolute HP is ${minHp}`);
            if (lock && lock !== target && prev.units[lock].hp > 0) overrides++;
          }
          if (leapDodge) {
            dodges++;
            const next = res.events.slice(i + 1).find((f) => isAttack(f, 'a0'));
            if (next && next.fx.on === target) continued++;
          }
        }
        lock = target;
      }
      prev = e;
    }
  }
  assert.ok(leaps >= 20, `expected Leap Slash attempts, got ${leaps}`);
  assert.ok(overrides >= 1, `expected Leap Slash to jump to a different target than the current lock, got ${overrides}`);
  assert.ok(dodges >= 1, `expected dodged Leap Slash attempts, got ${dodges}`);
  assert.equal(continued, dodges, 'after a dodged Leap Slash the unit keeps attacking the attempted target');
});

test('3.30 Scatter keeps its primary target, adds up to 2 extras within 6, and keeps the lock on the primary', () => {
  let batches = 0, extrasSeen = 0, keptLock = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s,
      [makeSetup('longbowman'), makeSetup('longspearman'), makeSetup('heavy-shield-soldier')],
      [makeSetup('longspearman'), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')]);
    checkResult(res, { label: `scatter seed ${s}` });
    let lockA0 = null, prev = null;
    for (let i = 0; i < res.events.length; i++) {
      const e = res.events[i];
      if (isAttack(e, 'a0') && e.fx.skill === 'Scatter' && !/extra arrow/.test(e.text)) {
        batches++;
        const primary = e.fx.on;
        const alive = ['b0', 'b1', 'b2'].filter((k) => prev.units[k].hp > 0);
        const lk = lockA0 && prev.units[lockA0].hp > 0 && D(prev.pos[lockA0], prev.pos.a0) <= 6 ? lockA0 : null;
        const expectedPrimary = lk || byPriority(res, alive.filter((k) => D(prev.pos[k], prev.pos.a0) <= 6));
        assert.equal(primary, expectedPrimary, `seed ${s} r${e.r}: Scatter primary ${primary}, expected ${expectedPrimary}`);
        const extras = [];
        let j = i + 1;
        while (j < res.events.length && res.events[j].fx && res.events[j].fx.by === 'a0' && res.events[j].fx.skill === 'Scatter' && res.events[j].r === e.r) {
          assert.match(res.events[j].text, /extra arrow/, `seed ${s}: second Scatter event should be an extra arrow`);
          extras.push(res.events[j].fx.on);
          j++;
        }
        assert.ok(extras.length <= 2, `seed ${s}: Scatter hit ${extras.length} extras (max 2 without exclusive)`);
        assert.equal(new Set(extras).size, extras.length, `seed ${s}: duplicate Scatter extra target`);
        for (const x of extras) {
          assert.notEqual(x, primary, `seed ${s}: Scatter extra repeated the primary target`);
          assert.ok(alive.includes(x), `seed ${s}: Scatter extra target ${x} was not alive`);
          assert.ok(D(prev.pos[x], prev.pos.a0) <= 6, `seed ${s}: Scatter extra ${x} outside 6 tiles`);
        }
        extrasSeen += extras.length;
        lockA0 = primary;
        /* next basic attack by a0 should continue on the primary if it is still alive and in reach */
        for (let k = j; k < res.events.length; k++) {
          const f = res.events[k];
          if (isAttack(f, 'a0') && !f.fx.skill) {
            const pre = res.events[k - 1];
            if (pre.units[primary].hp > 0 && D(pre.pos[primary], pre.pos.a0) <= res.fighters.a0.reach) {
              assert.equal(f.fx.on, primary, `seed ${s} r${f.r}: basic after Scatter switched off primary ${primary} to ${f.fx.on}`);
              keptLock++;
            }
            break;
          }
        }
        i = j - 1;
      }
      prev = e;
    }
  }
  assert.ok(batches >= 10, `expected Scatter casts, got ${batches}`);
  assert.ok(extrasSeen >= 10, `expected Scatter extras, got ${extrasSeen}`);
  assert.ok(keptLock >= 5, `expected basics to stay on the Scatter primary, got ${keptLock}`);
});
