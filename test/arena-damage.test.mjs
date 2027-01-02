/* test/arena-damage.test.mjs — Phase 3A regression tests (damage math & accounting),
   plus 3.34/3.35 for the 2027-01-02 audit finding E1 (shield-absorbed hits split
   dmgBy atk/true by the pre-shield capped total).
   Plan: ARENA-FIX-PLAN.md (Phase 3A). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  battle, makeSetup, runSeeded1v1, runSeededTeam, EXCLUSIVES, COMMON,
  mulberry32, randomSetup, eventProblems
} from './helpers/probe.mjs';

const D = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const R = (n) => Math.max(0, Math.round(n));
const sumBy = (t) => Object.values(t.dmgBy).reduce((s, v) => s + v, 0);

test('3.1/3.2 damage accounting reconciles and shielded damage is tracked separately', () => {
  /* controlled shield battles: Saber&Shield (Wood Shield) vs Longspearman */
  let absorbedSeen = 0, hitChecks = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeeded1v1(s, makeSetup('longspearman'), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield' }));
    for (const t of ['a', 'b']) {
      assert.equal(res.teams[t].dmg, sumBy(res.teams[t]), `seed ${s} team ${t}: dmg ${res.teams[t].dmg} !== sum(dmgBy) ${sumBy(res.teams[t])}`);
      assert.ok(Number.isInteger(res.teams[t].absorbed) && res.teams[t].absorbed >= 0, `seed ${s} team ${t}: absorbed invalid`);
    }
    res.events.forEach((e, i) => {
      if (i === 0 || !(e.fx && e.fx.type === 'hit')) return;
      if (e.fx.by !== 'a0') return; /* plain Longspearman basic/skill hits: no rider procs */
      const prev = res.events[i - 1];
      const delta = prev.units[e.fx.on].hp - e.units[e.fx.on].hp;
      hitChecks++;
      assert.equal(e.fx.dmg, delta, `seed ${s} r${e.r}: fx.dmg ${e.fx.dmg} != HP delta ${delta} (${e.text.slice(0, 90)})`);
      assert.ok(Number.isInteger(e.fx.absorbed) && e.fx.absorbed >= 0, `seed ${s} r${e.r}: fx.absorbed missing`);
      if (e.fx.absorbed > 0) absorbedSeen++;
    });
  }
  assert.ok(hitChecks >= 100, `expected many hit events, got ${hitChecks}`);
  assert.ok(absorbedSeen >= 1, 'expected at least one hit partially/fully absorbed by shield');

  /* random battles: totals always reconcile */
  const rand = mulberry32(0xAC0);
  let shieldedBattles = 0;
  for (let i = 0; i < 100; i++) {
    const A = randomSetup(rand), B = randomSetup(rand);
    const res = runSeeded1v1(0x810000 + i, A, B);
    for (const t of ['a', 'b']) {
      assert.equal(res.teams[t].dmg, sumBy(res.teams[t]), `fuzz#${i} ${JSON.stringify({ A, B })} team ${t}: dmg ${res.teams[t].dmg} !== sum(dmgBy) ${sumBy(res.teams[t])}`);
    }
    if (res.teams.a.absorbed > 0 || res.teams.b.absorbed > 0) shieldedBattles++;
  }
  assert.ok(shieldedBattles >= 10, `expected random battles with shield absorption, got ${shieldedBattles}`);
});

test('3.3 Flying Guillotine execution is credited in dmgDealt and dmgBy', () => {
  const res = runSeeded1v1(16121856,
    makeSetup('longbowman', { effects: ['Flying Guillotine', 'Crescent Blade', 'Crit Blade', 'Darts'] }),
    makeSetup('longbowman'));
  assert.equal(res.teams.a.dmg, sumBy(res.teams.a));
  assert.ok(res.teams.a.dmgBy.proc > 0, 'proc damage should be credited');
  const exec = res.events.find((e) => /FLYING GUILLOTINE/.test(e.text));
  assert.ok(exec, 'execution event expected');
  assert.equal(exec.fx && exec.fx.type, 'exec');
  assert.equal(exec.units.b0.hp, 0, 'execution snapshot must show the target dead');
});

test('3.4 isRanged follows the unit class, not buffed reach (Meteor Hammer / Dagger-axe)', () => {
  const firstHitInfo = (res, by = 'a0') => {
    const e = res.events.find((x) => x.fx && x.fx.type === 'hit' && x.fx.by === by);
    assert.ok(e, `${by} should land a hit`);
    return { dmg: e.fx.dmg, atk: e.units[by].atk, text: e.text };
  };
  /* first plain basic hit: expected reduced value for Iron Shield is round(atk * (1 - 0.225)) */
  const ironDmg = (atk) => R(atk * (1 - 0.225));
  /* baseline melee hit on a plain Heavy Shield Soldier (full ATK) */
  const plain = firstHitInfo(runSeeded1v1(1, makeSetup('long-swordsman'), makeSetup('heavy-shield-soldier')));
  assert.equal(plain.dmg, plain.atk, `plain hit should deal full ATK (${plain.dmg} vs ${plain.atk})`);
  const iron = firstHitInfo(runSeeded1v1(1, makeSetup('long-swordsman'), makeSetup('heavy-shield-soldier', { effects: ['Iron Shield', '', '', ''] })));
  assert.equal(iron.dmg, ironDmg(iron.atk), `Iron Shield should reduce a melee hit (${iron.dmg} vs expected ${ironDmg(iron.atk)} of ATK ${iron.atk})`);
  const ironMeteor = firstHitInfo(runSeeded1v1(1, makeSetup('long-swordsman', { effects: ['Meteor Hammer', '', '', ''] }), makeSetup('heavy-shield-soldier', { effects: ['Iron Shield', '', '', ''] })));
  assert.equal(ironMeteor.dmg, ironDmg(ironMeteor.atk), `Meteor Hammer must not disable Iron Shield (${ironMeteor.dmg} vs expected ${ironDmg(ironMeteor.atk)} of ATK ${ironMeteor.atk})`);

  const rattan = firstHitInfo(runSeeded1v1(1, makeSetup('long-swordsman'), makeSetup('heavy-shield-soldier', { effects: ['Rattan Shield', '', '', ''] })));
  assert.equal(rattan.dmg, rattan.atk, `Rattan Shield must not reduce a melee hit (${rattan.dmg} vs ATK ${rattan.atk})`);
  const rattanMeteor = firstHitInfo(runSeeded1v1(1, makeSetup('long-swordsman', { effects: ['Meteor Hammer', '', '', ''] }), makeSetup('heavy-shield-soldier', { effects: ['Rattan Shield', '', '', ''] })));
  assert.equal(rattanMeteor.dmg, rattanMeteor.atk, `Meteor Hammer must not turn a melee unit into a ranged one for Rattan Shield (${rattanMeteor.dmg} vs ATK ${rattanMeteor.atk})`);

  /* Dagger-axe Soldier (Spearman, base reach 2) counts as melee */
  const daPlain = firstHitInfo(runSeeded1v1(1, makeSetup('dagger-axe-soldier'), makeSetup('heavy-shield-soldier')));
  const daIron = firstHitInfo(runSeeded1v1(1, makeSetup('dagger-axe-soldier'), makeSetup('heavy-shield-soldier', { effects: ['Iron Shield', '', '', ''] })));
  const daRattan = firstHitInfo(runSeeded1v1(1, makeSetup('dagger-axe-soldier'), makeSetup('heavy-shield-soldier', { effects: ['Rattan Shield', '', '', ''] })));
  assert.equal(daIron.dmg, ironDmg(daIron.atk), `Iron Shield should reduce Dagger-axe hits (${daIron.dmg} vs expected ${ironDmg(daIron.atk)})`);
  assert.equal(daRattan.dmg, daRattan.atk, `Rattan Shield must not reduce Dagger-axe hits (${daRattan.dmg} vs ATK ${daRattan.atk})`);
  assert.equal(daPlain.dmg, daPlain.atk, 'plain Dagger-axe hit deals full ATK');

  /* Hook Swords on a melee unit with Meteor Hammer use the melee ratio (8% of target max HP) */
  let hookChecked = 0;
  for (let s = 1; s <= 80 && hookChecked < 3; s++) {
    const res = runSeeded1v1(s,
      makeSetup('long-swordsman', { effects: ['Hook Swords', 'Meteor Hammer', '', ''] }),
      makeSetup('heavy-shield-soldier'));
    for (const e of res.events) {
      const m = /Hook Swords \+(\d+) true/.exec(e.text);
      if (!m) continue;
      const hpMax = e.units.b0.hpMax;
      assert.equal(+m[1], R(2 + hpMax * 0.08), `seed ${s}: melee Hook Swords should use 8% (got ${m[1]}, hpMax ${hpMax})`);
      hookChecked++;
    }
  }
  assert.ok(hookChecked >= 1, 'no Hook Swords proc found in 80 seeds');

  /* Guerrilla (Recurve Bow) treats Dagger-axe as a melee target */
  let guerrilla = 0;
  for (let s = 1; s <= 30 && !guerrilla; s++) {
    const res = runSeeded1v1(s, makeSetup('bow-cavalry', { exclusive: 'Recurve Bow' }), makeSetup('dagger-axe-soldier'));
    if (res.events.some((e) => e.fx && e.fx.type === 'hit' && e.fx.by === 'a0' && /Guerrilla \+20% vs melee/.test(e.text))) guerrilla++;
  }
  assert.ok(guerrilla >= 1, 'Recurve Bow should count Dagger-axe as a melee target');
});

test('3.5 Cleave uses the Lv.6 value and is halved when the owner ATK Range is more than 1', () => {
  const check = (effects, expectHalf) => {
    let events = 0;
    for (let s = 1; s <= 80 && events < 3; s++) {
      /* 3 enemies + a ranged ally keep the pack adjacent so Cleave splash lands */
      const res = runSeededTeam(s,
        [makeSetup('axe-cavalry', { effects }), makeSetup('longbowman')],
        [makeSetup('long-swordsman'), makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
      for (const e of res.events) {
        if (e.unit !== 'a0') continue;
        const m = /Cleave hits [^]+? (\d+)/.exec(e.text);
        if (!m) continue;
        const atk = e.units.a0.atk;
        const expected = R(atk * 0.7 * (expectHalf ? 0.5 : 1));
        assert.equal(+m[1], expected, `seed ${s} r${e.r}: Cleave ${m[1]} expected ${expected} (atk ${atk}, half=${expectHalf})`);
        events++;
      }
    }
    return events;
  };
  assert.ok(check(['', '', '', ''], false) >= 1, 'no Cleave event without Meteor Hammer in 80 seeds');
  assert.ok(check(['Meteor Hammer', '', '', ''], true) >= 1, 'no Cleave event with Meteor Hammer in 80 seeds');
});

test('3.6 Cavalry Suffer deals a random 42-58 (not a flat 50) and only to Cavalry', () => {
  const seen = new Set();
  for (let s = 1; s <= 12; s++) {
    const res = runSeeded1v1(s, makeSetup('modao-soldier', { exclusive: 'Modao Saber' }), makeSetup('sword-cavalry'));
    for (const e of res.events) {
      if (e.unit !== 'a0') continue;
      const m = /Cavalry Suffer \+(\d+)/.exec(e.text);
      if (!m) continue;
      const n = +m[1];
      assert.ok(n >= 42 && n <= 58, `seed ${s} r${e.r}: Cavalry Suffer roll ${n} outside 42-58`);
      seen.add(n);
    }
  }
  assert.ok(seen.size >= 3, `Cavalry Suffer should vary between hits/seeds, saw ${[...seen].join(',')}`);

  const vsNonCav = runSeeded1v1(1, makeSetup('modao-soldier', { exclusive: 'Modao Saber' }), makeSetup('longspearman'));
  assert.equal(vsNonCav.events.some((e) => /Cavalry Suffer/.test(e.text)), false, 'Cavalry Suffer must not trigger vs non-Cavalry');
});

test('3.7 Silver Serpent Whip: skills never get the new-target bonus; basics pick randomly among nearest in reach (override lock)', () => {
  let skillHits = 0, basicBonus = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeeded1v1(s, makeSetup('toxibowman', { effects: ['Silver Serpent Whip', '', '', ''] }), makeSetup('heavy-shield-soldier'));
    for (const e of res.events) {
      if (!(e.fx && e.fx.type === 'hit' && e.fx.by === 'a0')) continue;
      if (e.fx.skill) {
        skillHits++;
        assert.equal(/new target \+35%/.test(e.text), false, `seed ${s} r${e.r}: Whip bonus applied to skill ${e.fx.skill}`);
      } else if (/new target \+35%/.test(e.text)) basicBonus++;
    }
  }
  assert.ok(skillHits >= 10, `expected skill hits, got ${skillHits}`);
  assert.ok(basicBonus >= 10, `expected basic hits with the new-target bonus, got ${basicBonus}`);

  /* 2v2: every basic target is a nearest in-reach enemy, and across seeds both
     equidistant enemies get chosen (Whip overrides the normal target lock) */
  const targets = new Set();
  let basicHits = 0;
  for (let s = 1; s <= 60; s++) {
    const res = runSeededTeam(s,
      [makeSetup('toxibowman', { effects: ['Silver Serpent Whip', '', '', ''] }), makeSetup('longspearman')],
      [makeSetup('longbowman'), makeSetup('longbowman')]);
    let prev = null;
    for (const e of res.events) {
      if (e.fx && e.fx.type === 'hit' && e.fx.by === 'a0' && !e.fx.skill) {
        basicHits++;
        targets.add(e.fx.on);
        const my = prev.pos.a0;
        const reach = res.fighters.a0.reach;
        const inReach = ['b0', 'b1'].filter((k) => prev.units[k].hp > 0 && D(prev.pos[k], my) <= reach);
        const dists = inReach.map((k) => D(prev.pos[k], my));
        assert.ok(inReach.includes(e.fx.on), `seed ${s} r${e.r}: Whip basic hit a target outside reach`);
        assert.equal(D(prev.pos[e.fx.on], my), Math.min(...dists), `seed ${s} r${e.r}: Whip basic hit a non-nearest enemy`);
      }
      prev = e;
    }
  }
  assert.ok(basicHits >= 30, `expected basic hits in 2v2, got ${basicHits}`);
  assert.deepEqual([...targets].sort(), ['b0', 'b1'], `Whip should randomly choose among equidistant nearest enemies, targets seen: ${[...targets]}`);
});

test('3.8 Lethal Umbrella preview is deterministic (+10% branch) while battle rolls vary', () => {
  const item = COMMON.find((c) => c.name === 'Lethal Umbrella');
  assert.ok(item, 'Lethal Umbrella missing from data');
  const m = /\[(\d+)-(\d+)\]/.exec(item.atk);
  const atkRoll = Math.round((+m[1] + +m[2]) / 2); /* engine uses the midpoint of the stat roll */
  const base = battle.buildFighter({ troop: 'longspearman', side: 'a', exclusive: '', effects: [], stacks: 0 }, true).atkCur;
  const withItem = base + atkRoll;
  const setup = { troop: 'longspearman', side: 'a', exclusive: '', effects: ['Lethal Umbrella', '', '', ''], stacks: 0 };
  const preview = Array.from({ length: 10 }, () => battle.buildFighter({ ...setup }, true).atkCur);
  assert.equal(new Set(preview).size, 1, `preview ATK should be deterministic, got ${[...new Set(preview)]}`);
  const lo = Math.round(withItem * 1.10), hi = Math.round(withItem * 1.20);
  assert.equal(preview[0], lo, 'preview should show the guaranteed +10% ATK branch');
  const rolled = new Set(Array.from({ length: 40 }, () => battle.buildFighter({ ...setup }).atkCur));
  assert.equal(rolled.size, 2, `battle roll should produce the +10% and +20% branches, got ${[...rolled]}`);
  assert.deepEqual([...rolled].sort((a, b) => a - b), [lo, hi]);
});

test('3.34 Shield-absorbed hits split dmgBy atk/true by the pre-shield capped total (E1)', () => {
  /* pre-fix repro: seed 1 r3 logged `30 dmg + -28 true`, fx {dmg:2, absorbed:28}, teams.a.dmgBy.true = -28 */
  const res = runSeeded1v1(1, makeSetup('longspearman'),
    makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield', effects: ['Darksteel Staff', '', '', ''] }));
  assert.ok(res.teams.a.dmgBy.true >= 0, `teams.a.dmgBy.true must not be negative (got ${res.teams.a.dmgBy.true}; pre-fix was -28)`);
  assert.equal(res.teams.a.dmg, sumBy(res.teams.a));

  let absorbedChecked = 0, r3Hit = null;
  res.events.forEach((e, i) => {
    assert.equal(/\+ -\d+ true/.test(e.text), false, `r${e.r}: negative true component in log: ${e.text}`);
    if (!(e.fx && e.fx.type === 'hit' && e.fx.absorbed > 0)) return;
    absorbedChecked++;
    assert.ok(Number.isInteger(e.fx.dmg) && e.fx.dmg >= 0, `r${e.r}: absorbed hit fx.dmg must be >= 0 (got ${e.fx.dmg})`);
    const m = /: (-?\d+) dmg(?: \+ (-?\d+) true)? →/.exec(e.text);
    assert.ok(m, `r${e.r}: unexpected hit text format: ${e.text}`);
    assert.ok(+m[1] >= 0, `r${e.r}: atk component negative: ${e.text}`);
    assert.ok(m[2] === undefined || +m[2] >= 0, `r${e.r}: logged true component negative: ${e.text}`);
    assert.equal(+m[1] + (m[2] !== undefined ? +m[2] : 0), e.fx.dmg, `r${e.r}: logged components must sum to fx.dmg (${e.text})`);
    if (i > 0) {
      const prev = res.events[i - 1];
      const delta = prev.units[e.fx.on].hp - e.units[e.fx.on].hp;
      assert.equal(e.fx.dmg, delta, `r${e.r}: fx.dmg ${e.fx.dmg} != HP delta ${delta} (${e.text.slice(0, 90)})`);
    }
    if (e.r === 3 && e.fx.by === 'a0') r3Hit = e;
  });
  assert.ok(absorbedChecked >= 1, 'expected at least one shield-absorbed hit in the repro battle');
  assert.ok(r3Hit, 'expected the r3 Longspearman hit absorbed by the shield');
});

test('3.35 Shield-heavy seed scan: dmgBy components >= 0, totals reconcile, no negative-true logs', () => {
  const matchups = [
    ['Wood Shield + Darksteel Staff', makeSetup('longspearman'), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield', effects: ['Darksteel Staff', '', '', ''] })],
    ['Wood Shield + Pure Gold Shield', makeSetup('longspearman'), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield', effects: ['Pure Gold Shield', '', '', ''] })],
    ['Wood Shield + Jade Pendant + Darts', makeSetup('longspearman', { effects: ['Darts', '', '', ''] }), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield', effects: ['Jade Pendant', 'Pure Gold Shield', '', ''] })],
    ['Darksteel + Darts attacker', makeSetup('longspearman', { effects: ['Darksteel Staff', 'Darts', '', ''] }), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield', effects: ['Pure Gold Shield', '', '', ''] })],
    ['Jade Pendant + Pure Gold Shield', makeSetup('longspearman'), makeSetup('saber-shield-soldier', { exclusive: 'Jade Pendant', effects: ['Pure Gold Shield', 'Darksteel Staff', '', ''] })]
  ];
  let absorbedHits = 0, shieldedBattles = 0;
  for (const [name, A, B] of matchups) {
    for (let s = 1; s <= 40; s++) {
      const res = runSeeded1v1(s, A, B);
      let absorbedHere = false;
      for (const t of ['a', 'b']) {
        for (const [k, v] of Object.entries(res.teams[t].dmgBy)) {
          assert.ok(Number.isFinite(v) && v >= 0, `${name} seed ${s} team ${t}: dmgBy.${k} = ${v} must be >= 0`);
        }
        assert.equal(res.teams[t].dmg, sumBy(res.teams[t]), `${name} seed ${s} team ${t}: dmg ${res.teams[t].dmg} !== sum(dmgBy) ${sumBy(res.teams[t])}`);
      }
      res.events.forEach((e, i) => {
        assert.equal(/\+ -\d+ true/.test(e.text), false, `${name} seed ${s} r${e.r}: negative true in log: ${e.text}`);
        if (!(e.fx && e.fx.type === 'hit' && e.fx.absorbed > 0)) return;
        absorbedHere = true; absorbedHits++;
        assert.ok(Number.isInteger(e.fx.dmg) && e.fx.dmg >= 0, `${name} seed ${s} r${e.r}: absorbed hit fx.dmg ${e.fx.dmg} must be >= 0`);
        const m = /: (-?\d+) dmg(?: \+ (-?\d+) true)? →/.exec(e.text);
        assert.ok(m, `${name} seed ${s} r${e.r}: unexpected hit text: ${e.text}`);
        assert.ok(+m[1] >= 0, `${name} seed ${s} r${e.r}: atk component negative: ${e.text}`);
        assert.ok(m[2] === undefined || +m[2] >= 0, `${name} seed ${s} r${e.r}: logged true component negative: ${e.text}`);
        assert.equal(+m[1] + (m[2] !== undefined ? +m[2] : 0), e.fx.dmg, `${name} seed ${s} r${e.r}: components must sum to fx.dmg (${e.text})`);
        if (i > 0) {
          const prev = res.events[i - 1];
          const delta = prev.units[e.fx.on].hp - e.units[e.fx.on].hp;
          assert.equal(e.fx.dmg, delta, `${name} seed ${s} r${e.r}: fx.dmg ${e.fx.dmg} != HP delta ${delta} (${e.text.slice(0, 90)})`);
        }
      });
      if (absorbedHere) shieldedBattles++;
    }
  }
  assert.ok(shieldedBattles >= 40, `expected many shielded battles, got ${shieldedBattles}`);
  assert.ok(absorbedHits >= 100, `expected many absorbed hits, got ${absorbedHits}`);
});

test('3A structural: eventProblems holds (incl. dmg === sum dmgBy) across random 1v1 battles', () => {
  const rand = mulberry32(0x3A3A);
  for (let i = 0; i < 60; i++) {
    const A = randomSetup(rand), B = randomSetup(rand);
    const res = runSeeded1v1(0x820000 + i, A, B);
    assert.deepEqual(eventProblems(res), [], `fuzz#${i} ${JSON.stringify({ A, B })}`);
  }
});
