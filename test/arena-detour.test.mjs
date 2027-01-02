/* test/arena-detour.test.mjs — regression tests for blocked melee units taking a
   detour around allies / dropped flags instead of idling forever (3.1.4 fix).
   - reproduces a seeded 3v3 where a Long Swordsman was boxed behind an ally and
     never acted before the fix; now it moves and attacks by round 3.
   - scans seeded 2v2/3v3 battles: every unit alive at the end of a non-final round
     must have acted that round (event with unit = it, or an attack event whose
     fx.by = it for parried/dodged/blocked hits). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeSetup, runSeededTeam, checkResult, mulberry32, randomSetup, eventProblems
} from './helpers/probe.mjs';

test('3.28 blocked unit detours around its ally and reaches the enemy', () => {
  const rand = mulberry32(0xA11CE);
  const A = Array.from({ length: 3 }, () => randomSetup(rand));
  const B = Array.from({ length: 3 }, () => randomSetup(rand));
  const res = runSeededTeam(0x500003, A, B);
  checkResult(res, { label: 'detour repro' });
  assert.deepEqual(eventProblems(res), [], 'structural invariants hold');

  /* a2 (Long Swordsman) sat behind a1 at (7,5)/(7,6) and produced no events in
     rounds 3-6 before the fix; now it detours and attacks in round 3 */
  const a2r3 = res.events.filter((e) => e.r === 3 && (e.unit === 'a2' || (e.fx && e.fx.by === 'a2')));
  assert.ok(a2r3.some((e) => ['move', 'basic', 'crit', 'skill'].includes(e.k)),
    `a2 should act in round 3, got ${JSON.stringify(a2r3.map((e) => e.k))}`);
  assert.ok(a2r3.some((e) => ['basic', 'crit', 'skill'].includes(e.k)),
    'a2 should reach an enemy and attack in round 3');
  /* it actually changed tiles across its turns */
  const posBefore = res.events.filter((e) => e.r < 3).pop().pos.a2;
  const posAfter = res.events.filter((e) => e.r === 3).pop().pos.a2;
  const before = res.events.find((e) => e.r === 2 && e.unit === 'a2');
  assert.ok(before && before.k === 'move', 'a2 moves in round 2');
  assert.ok(posBefore && posAfter, 'a2 position tracked');
  assert.notDeepEqual(posAfter, before.pos.a2, 'a2 changes tiles when detouring');
});

test('3.28 no living unit silently idles while enemies are out of range', () => {
  let battles = 0;
  for (let i = 0; i < 12; i++) {
    const rand = mulberry32(0xA11CE + i);
    for (const mode of [2, 3]) {
      const A = Array.from({ length: mode }, () => randomSetup(rand));
      const B = Array.from({ length: mode }, () => randomSetup(rand));
      const res = runSeededTeam(0x500000 + i * 10 + mode, A, B);
      battles++;
      checkResult(res, { label: `detour fuzz #${i} ${mode}v${mode}` });
      const problems = eventProblems(res);
      assert.deepEqual(problems, [], `detour fuzz #${i} ${mode}v${mode}: ${problems.join(' | ')}`);
      const keys = Object.keys(res.units);
      for (let r = 1; r < res.rounds; r++) {
        const evs = res.events.filter((e) => e.r === r);
        if (!evs.length) continue;
        const last = evs[evs.length - 1];
        for (const k of keys) {
          if (last.units[k].hp <= 0) continue; /* died before its turn */
          const acted = evs.some((e) => e.unit === k || (e.fx && e.fx.by === k));
          assert.ok(acted, `seed ${0x500000 + i * 10 + mode} r${r}: ${k} stayed idle while alive (pos ${JSON.stringify(evs[0].pos[k])})`);
        }
      }
    }
  }
  assert.equal(battles, 24, 'ran 12 seeds x 2v2/3v3');
});

test('3.28 detour respects movement budget and never steps onto blocked tiles', () => {
  /* in the repro battle, every recorded move path is adjacent and avoids the
     static deadlock flag, living units and dropped flags */
  const rand = mulberry32(0xA11CE);
  randomSetup(rand); randomSetup(rand); randomSetup(rand); randomSetup(rand);
  const A = Array.from({ length: 3 }, () => randomSetup(rand));
  const B = Array.from({ length: 3 }, () => randomSetup(rand));
  const res = runSeededTeam(0x500000 + 3, A, B);
  let checked = 0;
  for (const e of res.events) {
    if (e.k !== 'move' || !Array.isArray(e.path)) continue;
    const f = res.fighters[e.unit];
    assert.ok(e.path.length <= f.move, `${e.unit} r${e.r} moved ${e.path.length} > move ${f.move}`);
    let prev = null;
    /* find position before this move from the previous event snapshot */
    const idx = res.events.indexOf(e);
    const before = idx > 0 ? res.events[idx - 1] : null;
    prev = before ? before.pos[e.unit] : null;
    for (const p of e.path) {
      assert.ok(p.r >= 1 && p.r <= 11 && p.c >= 1 && p.c <= 11, 'path on board');
      assert.ok(!(p.r === 6 && p.c === 6), 'path avoids the deadlock flag');
      for (const fl of e.flags) assert.ok(!(p.r === fl.r && p.c === fl.c), 'path avoids dropped flags');
      for (const k of Object.keys(e.units)) {
        if (k === e.unit || e.units[k].hp <= 0) continue;
        assert.ok(!(p.r === e.pos[k].r && p.c === e.pos[k].c), `path walks over living unit ${k}`);
      }
      if (prev) assert.equal(Math.abs(p.r - prev.r) + Math.abs(p.c - prev.c), 1, 'each step is 4-directional');
      prev = p;
      checked++;
    }
  }
  assert.ok(checked >= 10, `checked move steps (${checked})`);
});
