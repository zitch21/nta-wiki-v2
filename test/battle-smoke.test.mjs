/* test/battle-smoke.test.mjs — headless battle smoke tests + invariants.
   Deterministic: helpers/arena.mjs seeds Math.random with mulberry32 before
   battle.js binds `const rng = Math.random`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  battle, core, TROOPS, COMMON, EXCLUSIVES,
  seed, makeSetup, runBattle, checkResult
} from './helpers/arena.mjs';

const elapsed = () => performance.now();
let totalBattles = 0;
let totalMs = 0;

function runChecked(setupA, setupB, label) {
  const t0 = elapsed();
  const res = runBattle(setupA, setupB);
  totalMs += elapsed() - t0;
  totalBattles++;
  checkResult(res, { label });
  /* top-level 1v1 aliases exist and mirror units */
  assert.equal(res.a.name, res.units.a0.name, `${label}: res.a mirrors units.a0`);
  assert.equal(res.b.name, res.units.b0.name, `${label}: res.b mirrors units.b0`);
  assert.ok(res.events.length > 0, `${label}: events recorded`);
  assert.equal(res.events[res.events.length - 1].k, 'end', `${label}: last event is end`);
  return res;
}

test('1v1 smoke: all 24 troops in mirror matches (4 reps each)', () => {
  const t0 = elapsed();
  seed(0xC0FFEE);
  let n = 0;
  for (const troop of TROOPS) {
    for (let rep = 0; rep < 4; rep++) {
      seed(0x1000 + n);
      const setup = makeSetup(troop.id);
      runChecked(setup, makeSetup(troop.id), `mirror ${troop.id} rep ${rep}`);
      n++;
    }
  }
  assert.equal(n, 24 * 4);
  console.log(`[battle-smoke] mirrors: ${n} battles in ${(elapsed() - t0).toFixed(0)} ms`);
});

test('1v1 smoke: every troop with its exclusive arm (3 reps each)', () => {
  const t0 = elapsed();
  let n = 0;
  for (const troop of TROOPS) {
    const ex = EXCLUSIVES.find((x) => x.cls === troop.name);
    assert.ok(ex, `${troop.name} has an exclusive arm`);
    for (let rep = 0; rep < 3; rep++) {
      seed(0x2000 + n);
      const setup = makeSetup(troop.id, { exclusive: ex.name });
      runChecked(setup, makeSetup(troop.id, { exclusive: ex.name }), `exclusive ${troop.id} (${ex.name}) rep ${rep}`);
      n++;
    }
  }
  assert.equal(n, 24 * 3);
  console.log(`[battle-smoke] exclusives: ${n} battles in ${(elapsed() - t0).toFixed(0)} ms`);
});

test('1v1 smoke: cross-troop pairings with common equipment effects', () => {
  const t0 = elapsed();
  const names = COMMON.map((c) => c.name);
  assert.equal(names.length, 42, 'expected 42 common effects in data');
  let n = 0;
  /* every common item appears on some fighter (rotating 4 slots per side) */
  for (let i = 0; i < TROOPS.length; i++) {
    const a = TROOPS[i];
    const b = TROOPS[(i * 5 + 7) % TROOPS.length];
    const effA = [0, 1, 2, 3].map((k) => names[(i * 3 + k) % names.length]);
    const effB = [0, 1, 2, 3].map((k) => names[(i * 7 + 11 + k) % names.length]);
    for (let rep = 0; rep < 2; rep++) {
      seed(0x3000 + n);
      runChecked(
        makeSetup(a.id, { effects: effA }),
        makeSetup(b.id, { effects: effB }),
        `common ${a.id} vs ${b.id} rep ${rep}`
      );
      n++;
    }
  }
  /* plus one dedicated bout per common item, all four slots filled with it */
  for (let j = 0; j < names.length; j++) {
    const a = TROOPS[j % TROOPS.length];
    const b = TROOPS[(j * 11 + 3) % TROOPS.length];
    seed(0x4000 + j);
    runChecked(
      makeSetup(a.id, { effects: [names[j], '', '', ''] }),
      makeSetup(b.id, { effects: ['', '', '', ''] }),
      `single common ${names[j]}`
    );
    n++;
  }
  console.log(`[battle-smoke] common-effects: ${n} battles in ${(elapsed() - t0).toFixed(0)} ms`);
});

test('battle smoke: 2v2 team battles terminate cleanly', () => {
  const t0 = elapsed();
  let n = 0;
  for (let i = 0; i < TROOPS.length; i++) {
    const a0 = TROOPS[i], a1 = TROOPS[(i + 5) % TROOPS.length];
    const b0 = TROOPS[(i + 11) % TROOPS.length], b1 = TROOPS[(i + 17) % TROOPS.length];
    seed(0x5000 + i);
    const res = battle.simulateTeamBattle(
      [makeSetup(a0.id), makeSetup(a1.id)],
      [makeSetup(b0.id), makeSetup(b1.id)]
    );
    totalBattles++;
    checkResult(res, { label: `2v2 #${i}` });
    assert.deepEqual(Object.keys(res.units).sort(), ['a0', 'a1', 'b0', 'b1'], `2v2 #${i}: four units`);
    assert.deepEqual(
      res.events[0].pos,
      { a0: { r: 6, c: 1 }, a1: { r: 6, c: 1 }, b0: { r: 6, c: 11 }, b1: { r: 6, c: 11 } },
      `2v2 #${i}: teams start stacked on their edge tiles`
    );
    n++;
  }
  console.log(`[battle-smoke] 2v2: ${n} battles in ${(elapsed() - t0).toFixed(0)} ms`);
});

test('battle smoke: 3v3 team battles terminate cleanly', () => {
  const t0 = elapsed();
  const expectedStart = { a0: { r: 6, c: 1 }, a1: { r: 6, c: 1 }, a2: { r: 6, c: 1 }, b0: { r: 6, c: 11 }, b1: { r: 6, c: 11 }, b2: { r: 6, c: 11 } };
  let n = 0;
  for (let i = 0; i < 24; i++) {
    const a0 = TROOPS[i % TROOPS.length];
    const a1 = TROOPS[(i + 5) % TROOPS.length];
    const a2 = TROOPS[(i + 11) % TROOPS.length];
    const b0 = TROOPS[(i + 17) % TROOPS.length];
    const b1 = TROOPS[(i + 23) % TROOPS.length];
    const b2 = TROOPS[(i + 7) % TROOPS.length];
    seed(0x7000 + i);
    const res = battle.simulateTeamBattle(
      [makeSetup(a0.id), makeSetup(a1.id), makeSetup(a2.id)],
      [makeSetup(b0.id), makeSetup(b1.id), makeSetup(b2.id)]
    );
    totalBattles++;
    checkResult(res, { label: `3v3 #${i}` });
    assert.deepEqual(Object.keys(res.units).sort(), ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'], `3v3 #${i}: six units`);
    const start = res.events[0];
    assert.equal(start.k, 'start', `3v3 #${i}: first event is start`);
    assert.deepEqual(start.pos, expectedStart, `3v3 #${i}: start placement`);
    const startTiles = new Set(Object.values(start.pos).map((p) => `${p.r},${p.c}`));
    assert.equal(startTiles.size, 2, `3v3 #${i}: teams start stacked on two edge tiles`);
    assert.match(
      start.text,
      /^Red edge: .*\. Blue edge: .* — 10 tiles apart, the deadlock flag owns the centre tile\. The Red team acts first\.$/,
      `3v3 #${i}: start event wording`
    );
    const lastText = res.events[res.events.length - 1].text;
    assert.match(lastText, /^(Red team wins|Blue team wins|Draw after)/, `3v3 #${i}: end event wording`);
    if (res.winner !== 'draw') {
      assert.match(lastText, /Damage: red \d+ · blue \d+\.$/, `3v3 #${i}: end event damage suffix`);
    }
    for (const e of res.events) {
      assert.ok(!/\b(west|east)\b/i.test(e.text), `3v3 #${i}: old side wording in event: ${e.text}`);
    }
    n++;
  }
  /* 1v1 placement stays in the middle row */
  seed(0xD1CE);
  const duel = runBattle(makeSetup('longspearman'), makeSetup('hunter'));
  assert.deepEqual(duel.events[0].pos, { a0: { r: 6, c: 1 }, b0: { r: 6, c: 11 } }, '1v1 start placement unchanged');
  console.log(`[battle-smoke] 3v3: ${n} battles in ${(elapsed() - t0).toFixed(0)} ms`);
});

test('series helper reports consistent totals', () => {
  seed(0x6000);
  const a = makeSetup(TROOPS[0].id);
  const b = makeSetup(TROOPS[1].id);
  const runs = 20;
  const t0 = elapsed();
  const stats = battle.simulateSeries(a, b, runs);
  totalMs += elapsed() - t0;
  totalBattles += runs;
  assert.ok(stats, 'series returned stats');
  assert.equal(stats.runs, runs, 'ran the requested number of fights');
  assert.equal(stats.a + stats.b + stats.draw, runs, 'outcomes sum to runs');
  assert.ok(stats.rounds > 0, 'rounds accumulated');
  console.log(`[battle-smoke] series: ${runs} battles; total so far ${totalBattles} battles, sim time ${totalMs.toFixed(0)} ms`);
});

test('result summary', () => {
  console.log(`[battle-smoke] TOTAL: ${totalBattles} battles simulated, engine time ${totalMs.toFixed(0)} ms`);
  assert.ok(totalBattles >= 300, `ran a meaningful number of battles (${totalBattles})`);
});
