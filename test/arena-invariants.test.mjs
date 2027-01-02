/* test/arena-invariants.test.mjs — seeded fuzz over random 1v1 / 2v2 loadouts.
   Asserts structural invariants that must hold for EVERY battle (see
   test/helpers/probe.mjs eventProblems + checkResult). Behaviour-specific
   regression tests live in test/arena-*.test.mjs and get added per fix phase.

   Phased plan: ARENA-FIX-PLAN.md (repo root). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  battle, makeSetup, checkResult, TROOPS,
  mulberry32, randomSetup, runSeeded1v1, runSeededTeam, eventProblems
} from './helpers/probe.mjs';

const FUZZ_1V1 = 200;
const FUZZ_2V2 = 120;
const FUZZ_3V3 = 80;

test('fuzz 1v1: random loadouts keep every structural invariant', () => {
  const rand = mulberry32(0xA11CE);
  let battles = 0;
  let events = 0;
  for (let i = 0; i < FUZZ_1V1; i++) {
    const a = randomSetup(rand);
    const b = randomSetup(rand);
    const res = runSeeded1v1(0x100000 + i, a, b);
    checkResult(res, { label: `fuzz1v1#${i}` });
    const problems = eventProblems(res);
    assert.deepEqual(problems, [], `fuzz1v1#${i} ${JSON.stringify({ a, b })}: ${problems.join(' | ')}`);
    battles++;
    events += res.events.length;
  }
  assert.equal(battles, FUZZ_1V1);
  console.log(`[arena-invariants] 1v1 fuzz: ${battles} battles, ${events} events, 0 violations`);
});

test('fuzz 2v2: random loadouts keep every structural invariant', () => {
  const rand = mulberry32(0xB0B);
  let battles = 0;
  let events = 0;
  for (let i = 0; i < FUZZ_2V2; i++) {
    const A = [randomSetup(rand), randomSetup(rand)];
    const B = [randomSetup(rand), randomSetup(rand)];
    const res = runSeededTeam(0x200000 + i, A, B);
    checkResult(res, { label: `fuzz2v2#${i}` });
    const problems = eventProblems(res);
    assert.deepEqual(problems, [], `fuzz2v2#${i} ${JSON.stringify({ A, B })}: ${problems.join(' | ')}`);
    battles++;
    events += res.events.length;
  }
  assert.equal(battles, FUZZ_2V2);
  console.log(`[arena-invariants] 2v2 fuzz: ${battles} battles, ${events} events, 0 violations`);
});

test('fuzz 3v3: random loadouts keep every structural invariant', () => {
  const rand = mulberry32(0xC0C0A);
  let battles = 0;
  let events = 0;
  for (let i = 0; i < FUZZ_3V3; i++) {
    const A = [randomSetup(rand), randomSetup(rand), randomSetup(rand)];
    const B = [randomSetup(rand), randomSetup(rand), randomSetup(rand)];
    const res = runSeededTeam(0x400000 + i, A, B);
    assert.deepEqual(Object.keys(res.units).sort(), ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'], `fuzz3v3#${i}: six units`);
    checkResult(res, { label: `fuzz3v3#${i}` });
    const problems = eventProblems(res);
    assert.deepEqual(problems, [], `fuzz3v3#${i} ${JSON.stringify({ A, B })}: ${problems.join(' | ')}`);
    battles++;
    events += res.events.length;
  }
  assert.equal(battles, FUZZ_3V3);
  console.log(`[arena-invariants] 3v3 fuzz: ${battles} battles, ${events} events, 0 violations`);
});

test('fuzz: bare mirror matches for every troop stay stable', () => {
  let events = 0;
  for (const troop of TROOPS) {
    const res = runSeeded1v1(0x300000 + events, makeSetup(troop.id), makeSetup(troop.id));
    checkResult(res, { label: `mirror ${troop.id}` });
    const problems = eventProblems(res);
    assert.deepEqual(problems, [], `mirror ${troop.id}: ${problems.join(' | ')}`);
    events += res.events.length;
  }
  console.log(`[arena-invariants] mirrors: 24 battles, ${events} events, 0 violations`);
});
