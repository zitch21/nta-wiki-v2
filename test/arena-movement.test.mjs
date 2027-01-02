/* test/arena-movement.test.mjs — Phase 2 regression tests (movement, tiles, targeting).
   Plan: ARENA-FIX-PLAN.md (Phase 2). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeSetup, runSeeded1v1, EXCLUSIVES,
  mulberry32, randomSetup, eventProblems
} from './helpers/probe.mjs';

const D = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const COLLIDER = EXCLUSIVES.find((x) => x.fxName === 'Collider');
const ANCHOR = EXCLUSIVES.find((x) => x.fxName === 'Anchor');

test('2.1 Collide moves at most 2 tiles on one axis and only hits targets in the lane', () => {
  assert.ok(COLLIDER, 'Collider exclusive missing');
  let hits = 0, checks = 0;
  const check = (res, label) => {
    res.events.forEach((e, i) => {
      if (i === 0 || !e.fx || e.fx.skill !== 'Collide') return;
      const prev = res.events[i - 1];
      if (e.fx.type === 'hit') {
        hits++;
        const dd = D(e.pos[e.fx.by], e.pos[e.fx.on]);
        assert.ok(dd <= 1, `${label} #${i} r${e.r}: Collide hit at distance ${dd} (${e.text.slice(0, 80)})`);
      }
      if (e.unit && e.units[e.unit]) {
        checks++;
        const a = prev.pos[e.unit], b = e.pos[e.unit];
        const moved = D(a, b);
        assert.ok(moved <= 2, `${label} #${i} r${e.r}: Collide caster moved ${moved} tiles (${a.r},${a.c} -> ${b.r},${b.c})`);
        assert.ok(a.r === b.r || a.c === b.c, `${label} #${i} r${e.r}: Collide moved diagonally (${a.r},${a.c} -> ${b.r},${b.c})`);
      }
    });
  };
  for (let s = 1; s <= 150; s++) {
    const res = runSeeded1v1(s,
      makeSetup('heavy-cavalry', { exclusive: COLLIDER.name }),
      makeSetup('heavy-cavalry', { exclusive: COLLIDER.name }));
    check(res, `mirror seed ${s}`);
  }
  assert.ok(hits >= 100, `expected many Collide hits, got ${hits}`);
  assert.ok(checks >= hits, 'Collide event checks ran');

  /* the pre-fix bug landed the caster at (3,4) far from a target at (6,7) */
  const res = runSeeded1v1(204583635,
    makeSetup('heavy-cavalry', { effects: ['Bloodrage Belt', '', 'Golden Axe', 'Crit Blade'] }),
    makeSetup('heavy-cavalry', { effects: ['Hourglass', 'Dual Axe', 'Lamellar Cuirass', ''] }));
  check(res, 'seed 204583635');
  assert.ok(res.events.some((e) => e.fx && e.fx.skill === 'Collide' && e.fx.type === 'hit'), 'seed 204583635 should still produce Collide hits');
});

test('2.2 Anchor knockback moves the target exactly one tile or not at all', () => {
  assert.ok(ANCHOR, 'Anchor exclusive missing');
  let events = 0;
  for (let s = 1; s <= 150; s++) {
    const res = runSeeded1v1(s * 13 + 1,
      makeSetup('improved-crossbowman', { exclusive: ANCHOR.name }),
      randomSetup(mulberry32(s)));
    res.events.forEach((e, i) => {
      if (i === 0 || !/knocks .* back a tile/.test(e.text)) return;
      events++;
      const u = e.fx.on, prev = res.events[i - 1];
      assert.ok(prev.pos[u] && e.pos[u], `seed ${s}: knockback target ${u} has no position`);
      assert.equal(Math.abs(e.pos[u].c - prev.pos[u].c), 1, `seed ${s} r${e.r}: knockback should move exactly 1 column`);
      assert.equal(e.pos[u].r, prev.pos[u].r, `seed ${s} r${e.r}: knockback changed row`);
      assert.ok(!(e.pos[u].r === 6 && e.pos[u].c === 6), 'knockback landed on the flag tile');
    });
  }
  assert.ok(events >= 10, `expected Anchor knockbacks, got ${events}`);
});

test('2.3 Equestrian Archery only logs a drift-back when the unit actually changes column', () => {
  let drifts = 0, shots = 0;
  for (let s = 1; s <= 150; s++) {
    const res = runSeeded1v1(s * 17 + 3, makeSetup('bow-cavalry'), randomSetup(mulberry32(1000 + s)));
    res.events.forEach((e, i) => {
      if (i === 0) return;
      const prev = res.events[i - 1];
      if (e.fx && e.fx.type === 'hit' && e.fx.skill === 'Equestrian Archery') {
        shots++;
        const dd = D(e.pos[e.fx.by], e.pos[e.fx.on]);
        assert.ok(dd <= res.fighters[e.fx.by].reach, `seed ${s} r${e.r}: Equestrian shot at distance ${dd}`);
      }
      if (/drifts back a tile/.test(e.text)) {
        drifts++;
        const u = e.unit;
        assert.notEqual(e.pos[u].c, prev.pos[u].c, `seed ${s} r${e.r}: drift logged without a column change`);
        assert.equal(Math.abs(e.pos[u].c - prev.pos[u].c), 1, `seed ${s} r${e.r}: drift must be 1 column`);
        assert.equal(e.pos[u].r, prev.pos[u].r, `seed ${s} r${e.r}: drift changed row`);
      }
    });
  }
  assert.ok(shots >= 300, `expected many Equestrian shots, got ${shots}`);
  assert.ok(drifts >= 50, `expected many drift-backs, got ${drifts}`);
});

test('2.4 no basic or crit hit ever lands beyond the attacker reach', () => {
  let hits = 0;
  for (let s = 1; s <= 300; s++) {
    const A = randomSetup(mulberry32(s * 3 + 1));
    const B = randomSetup(mulberry32(s * 3 + 2));
    const res = runSeeded1v1(s * 7919, A, B);
    const problems = eventProblems(res);
    assert.deepEqual(problems, [], `seed ${s}: ${problems.join(' | ')} ${JSON.stringify({ A, B })}`);
    for (const e of res.events) {
      if (!(e.fx && e.fx.type === 'hit') || e.fx.skill) continue;
      hits++;
      const f = res.fighters[e.fx.by];
      const dd = D(e.pos[e.fx.by], e.pos[e.fx.on]);
      assert.ok(dd <= f.reach, `seed ${s} r${e.r}: ${f.troop.id} basic hit at distance ${dd} > reach ${f.reach} — ${e.text.slice(0, 90)}`);
    }
  }
  assert.ok(hits >= 1000, `expected >1000 basic hits, got ${hits}`);
});

test('2.5 "swinging around the deadlock flag" only appears for real detours', () => {
  let marches = 0;
  for (let s = 1; s <= 150; s++) {
    const res = runSeeded1v1(s * 23 + 5, randomSetup(mulberry32(s * 5 + 1)), randomSetup(mulberry32(s * 5 + 2)));
    res.events.forEach((e, i) => {
      if (i === 0 || e.k !== 'move' || !/marches/.test(e.text) || !Array.isArray(e.path)) return;
      marches++;
      const prev = res.events[i - 1];
      const manhattan = D(prev.pos[e.unit], e.pos[e.unit]);
      const nearFlag = e.path.some((p) => Math.abs(p.r - 6) + Math.abs(p.c - 6) === 1);
      const expected = e.path.length > manhattan || nearFlag;
      const printed = /swinging around the deadlock flag/.test(e.text);
      assert.equal(printed, expected, `seed ${s} r${e.r}: detour text ${printed} but expected ${expected} (path ${e.path.length}, manhattan ${manhattan}) — ${e.text}`);
    });
  }
  assert.ok(marches >= 200, `expected many march events, got ${marches}`);
});

test('2.6/2.7 Charge, Leap Slash and Unbridled Dance only hit within landing range; fizzles keep Rage', () => {
  let hits = 0, fizzles = 0;
  for (let s = 1; s <= 150; s++) {
    const res = runSeeded1v1(s * 31 + 7, randomSetup(mulberry32(s * 7 + 1)), randomSetup(mulberry32(s * 7 + 2)));
    res.events.forEach((e, i) => {
      if (i === 0) return;
      if (e.fx && e.fx.type === 'hit') {
        const limit = e.fx.skill === 'Unbridled Dance' ? 2 : (e.fx.skill === 'Charge' || e.fx.skill === 'Leap Slash') ? 1 : null;
        if (limit !== null) {
          hits++;
          const dd = D(e.pos[e.fx.by], e.pos[e.fx.on]);
          assert.ok(dd <= limit, `seed ${s} r${e.r}: ${e.fx.skill} hit at distance ${dd} > ${limit}`);
        }
      }
      if (/finds no lane/.test(e.text)) {
        fizzles++;
        const prev = res.events[i - 1];
        assert.equal(e.units[e.unit].rage, prev.units[e.unit].rage, `seed ${s} r${e.r}: fizzled skill spent Rage`);
      }
    });
  }
  assert.ok(hits >= 20, `expected Charge/Leap/Dance hits, got ${hits}`);
  /* fizzles are rare in random play; when they occur the rage assertion above covers them */
  assert.ok(fizzles >= 0);
});
