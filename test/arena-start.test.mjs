/* test/arena-start.test.mjs — regression tests for the stacked start placement
   (all Red on (6,1), all Blue on (6,11), staying stacked until each moves out)
   and the Shieldman-first turn order inside each team (Red block, then Blue). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeSetup, runSeededTeam, checkResult, eventProblems, TROOPS
} from './helpers/probe.mjs';

test('3.29 teams start stacked on their edge tile and stay stacked until each moves out', () => {
  for (const mode of [2, 3]) {
    const A = Array.from({ length: mode }, () => makeSetup('longspearman'));
    const B = Array.from({ length: mode }, () => makeSetup('longspearman'));
    const res = runSeededTeam(101, A, B);
    checkResult(res, { label: `${mode}v${mode} stacked start` });
    assert.deepEqual(eventProblems(res), [], `${mode}v${mode}: invariants`);
    const start = res.events[0];
    for (let i = 0; i < mode; i++) {
      assert.deepEqual(start.pos['a' + i], { r: 6, c: 1 }, `${mode}v${mode}: a${i} starts on (6,1)`);
      assert.deepEqual(start.pos['b' + i], { r: 6, c: 11 }, `${mode}v${mode}: b${i} starts on (6,11)`);
    }
    /* round 1 move events: a0 moves out first; a1/a2 remain stacked at (6,1) */
    const r1moves = res.events.filter((e) => e.r === 1 && e.k === 'move');
    assert.deepEqual(r1moves.map((e) => e.unit), Array.from({ length: mode }, (_, i) => 'a' + i).concat(Array.from({ length: mode }, (_, i) => 'b' + i)),
      `${mode}v${mode}: slot order without Shieldmen`);
    if (mode === 3) {
      const a0Move = res.events.find((e) => e.r === 1 && e.unit === 'a0' && e.k === 'move');
      assert.ok(a0Move, 'a0 moved in round 1');
      assert.deepEqual(a0Move.pos.a1, { r: 6, c: 1 }, 'a1 still stacked on (6,1) after a0 moves');
      assert.deepEqual(a0Move.pos.a2, { r: 6, c: 1 }, 'a2 still stacked on (6,1) after a0 moves');
      const a1Move = res.events.find((e) => e.r === 1 && e.unit === 'a1' && e.k === 'move');
      assert.ok(a1Move, 'a1 moved in round 1');
      assert.deepEqual(a1Move.pos.a2, { r: 6, c: 1 }, 'a2 still stacked on (6,1) after a1 moves');
      assert.ok(a1Move.pos.a0.r !== 6 || a1Move.pos.a0.c !== 1, 'a0 left the start tile');
    }
    /* once out, living units only ever share a tile on their own start tile */
    for (const e of res.events) {
      const counts = new Map();
      for (const [k, u] of Object.entries(e.units)) {
        if (u.hp <= 0) continue;
        const tile = `${e.pos[k].r},${e.pos[k].c}`;
        counts.set(tile, (counts.get(tile) || 0) + 1);
      }
      for (const [tile, n] of counts) {
        if (n > 1) assert.ok(tile === '6,1' || tile === '6,11', `shared tile ${tile} must be a start tile`);
      }
    }
  }
});

test('3.29 Shieldman → Cavalry → Spearman → Bowman inside each team; Red block then Blue block', () => {
  /* only Shieldman-class troops count as Shieldman tanks */
  for (const id of ['saber-shield-soldier', 'heavy-shield-soldier', 'spear-shield-soldier', 'hammer-shield-soldier', 'sword-shield-soldier', 'axe-shield-soldier']) {
    const t = TROOPS.find((x) => x.id === id);
    assert.ok(t && t.cls === 'Shieldman', `${id} is Shieldman class`);
  }
  const A = [
    makeSetup('longspearman'),          /* a0 Spearman */
    makeSetup('lancer'),                /* a1 Spearman */
    makeSetup('heavy-shield-soldier')   /* a2 Shieldman */
  ];
  const B = [
    makeSetup('longspearman'),          /* b0 Spearman */
    makeSetup('hammer-shield-soldier'), /* b1 Shieldman */
    makeSetup('sword-cavalry')          /* b2 Cavalry */
  ];
  const res = runSeededTeam(202, A, B);
  checkResult(res, { label: 'tank-first order' });
  assert.deepEqual(eventProblems(res), [], 'invariants');
  const order = res.events.filter((e) => e.r === 1 && e.k === 'move').map((e) => e.unit);
  assert.deepEqual(order, ['a2', 'a0', 'a1', 'b1', 'b2', 'b0'],
    `Red Shieldman → Spearman → Spearman, then Blue Shieldman → Cavalry → Spearman; got ${JSON.stringify(order)}`);
});

test('3.29 class ranking orders all four classes: Shieldman, Cavalry, Spearman, Bowman', () => {
  const A = [
    makeSetup('longbowman'),            /* a0 Bowman */
    makeSetup('sword-cavalry'),         /* a1 Cavalry */
    makeSetup('longspearman')           /* a2 Spearman */
  ];
  const B = [
    makeSetup('heavy-shield-soldier'),  /* b0 Shieldman */
    makeSetup('longbowman'),            /* b1 Bowman */
    makeSetup('heavy-cavalry')          /* b2 Cavalry */
  ];
  const res = runSeededTeam(404, A, B);
  checkResult(res, { label: 'four-class order' });
  const order = res.events.filter((e) => e.r === 1 && e.k === 'move').map((e) => e.unit);
  assert.deepEqual(order, ['a1', 'a2', 'a0', 'b0', 'b2', 'b1'],
    `Red Cavalry → Spearman → Bowman, then Blue Shieldman → Cavalry → Bowman; got ${JSON.stringify(order)}`);
});

test('3.29 multiple Shieldmen keep slot order before the rest of their team', () => {
  const A = [
    makeSetup('saber-shield-soldier'),  /* a0 tank */
    makeSetup('longspearman'),          /* a1 ally */
    makeSetup('sword-shield-soldier')   /* a2 tank */
  ];
  const B = [
    makeSetup('longspearman'),          /* b0 ally */
    makeSetup('axe-shield-soldier'),    /* b1 tank */
    makeSetup('heavy-shield-soldier')   /* b2 tank */
  ];
  const res = runSeededTeam(303, A, B);
  checkResult(res, { label: 'multiple tanks order' });
  const order = res.events.filter((e) => e.r === 1 && e.k === 'move').map((e) => e.unit);
  assert.deepEqual(order, ['a0', 'a2', 'a1', 'b1', 'b2', 'b0'],
    `tanks in slot order first, then allies in slot order; got ${JSON.stringify(order)}`);
});
