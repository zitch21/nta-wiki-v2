/* test/arena-flag.test.mjs — Phase 2 (release 3.1.1) regression tests:
   Army Flags as real dropped objects in battle.js.
   Seeded setup: 3v3, A = 3x long-swordsman (Whirlwind AoE) vs
   B = 3x longbowman with Army Flag, which drops flags, hits them and
   destroys them across seeds 1..30. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runSeededTeam, runSeeded1v1, makeSetup, eventProblems, checkResult
} from './helpers/probe.mjs';

const A3 = () => [
  makeSetup('long-swordsman'),
  makeSetup('long-swordsman'),
  makeSetup('long-swordsman')
];
const B3 = () => [
  makeSetup('longbowman', { effects: ['Army Flag', '', '', ''] }),
  makeSetup('longbowman', { effects: ['Army Flag', '', '', ''] }),
  makeSetup('longbowman', { effects: ['Army Flag', '', '', ''] })
];
const flagged = (id) => makeSetup(id, { effects: ['Army Flag', '', '', ''] });
const endFlags = (res) => res.events[res.events.length - 1].flags;

test('3.25 dropped Army Flag has [2-4] HP (avg 3) and exposes snapshots', () => {
  let drops = 0;
  for (let s = 1; s <= 12; s++) {
    const res = runSeededTeam(s, A3(), B3());
    checkResult(res, { label: `3.25 drop seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    assert.deepEqual(res.flags, endFlags(res), `seed ${s}: res.flags equals the last event flags`);

    for (const e of res.events) {
      assert.ok(Array.isArray(e.flags), `seed ${s}: every event has a flags array`);
      const tiles = new Set();
      for (const fl of e.flags) {
        const key = fl.r + ',' + fl.c;
        assert.ok(!tiles.has(key), `seed ${s}: two flags share tile ${key} in r${e.r}`);
        tiles.add(key);
      }
    }

    for (const e of res.events) {
      if (!(e.fx && e.fx.type === 'flagdrop')) continue;
      drops++;
      const m = /the dropped Army Flag has (\d+) HP/.exec(e.text);
      assert.ok(m, `seed ${s}: flag drop text missing HP (${e.text})`);
      assert.equal(Number(m[1]), 3, `seed ${s}: dropped Army Flag HP ${m[1]} != 3`);
      assert.equal(e.fx.flag.hp, 3, `seed ${s}: fx.flag.hp != 3`);
      assert.equal(e.fx.flag.hpMax, 3, `seed ${s}: fx.flag.hpMax != 3`);
      const live = e.flags.find((fl) => fl.id === e.fx.flag.id);
      assert.ok(live, `seed ${s}: dropped flag ${e.fx.flag.id} missing from event flags`);
      assert.equal(live.hp, 3);
      assert.equal(live.hpMax, 3);
      assert.equal(live.team, e.fx.flag.team);
      assert.equal(live.r, e.fx.flag.r);
      assert.equal(live.c, e.fx.flag.c);
      /* the dropper (dead in this event) lies on the flag tile */
      const deadAt = Object.keys(e.units).filter((k) =>
        e.units[k].hp === 0 && e.pos[k].r === live.r && e.pos[k].c === live.c && k[0] === live.team);
      assert.ok(deadAt.length >= 1, `seed ${s}: no dead unit of team ${live.team} at flag tile (${live.r},${live.c})`);
    }
  }
  assert.ok(drops >= 5, `expected >= 5 Army Flag drops in seeds 1..12, got ${drops}`);
});

test('3.25 Army Flag blocks movement on the board', () => {
  let moves = 0;
  let drops = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s, A3(), B3());
    checkResult(res, { label: `3.25 movement seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    const evs = res.events;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      const prev = i > 0 ? evs[i - 1] : null;
      if (e.fx && e.fx.type === 'flagdrop') drops++;
      if (e.k === 'move' && Array.isArray(e.path)) {
        moves++;
        const blocked = new Set();
        for (const fl of e.flags) blocked.add(fl.r + ',' + fl.c);
        if (prev) for (const fl of prev.flags) blocked.add(fl.r + ',' + fl.c);
        for (const p of e.path) {
          assert.ok(!blocked.has(p.r + ',' + p.c),
            `seed ${s} r${e.r}: march path tile (${p.r},${p.c}) is occupied by a flag`);
        }
      }
      if (prev) {
        const prevFlagTiles = new Set();
        for (const fl of prev.flags) prevFlagTiles.add(fl.r + ',' + fl.c);
        for (const k of Object.keys(e.pos)) {
          const a = prev.pos[k];
          const b = e.pos[k];
          if (!a || !b) continue;
          if (a.r === b.r && a.c === b.c) continue;
          const tile = b.r + ',' + b.c;
          assert.ok(!prevFlagTiles.has(tile),
            `seed ${s} r${e.r}: ${k} moved onto flag tile ${tile} (prev flags ${JSON.stringify(prev.flags)})`);
        }
      }
    }
  }
  assert.ok(moves >= 100, `expected >= 100 path move events, got ${moves}`);
  assert.ok(drops >= 20, `expected >= 20 flag drops, got ${drops}`);
});

test('3.25 Army Flag takes 1 HP per hit from basic attacks and AoE, dies at 0', () => {
  let hits = 0;
  let breaks = 0;
  const kinds = new Set();
  /* mixed attackers (Whirlwind skill, Qiankun proc, Sunfire proc) vs durable flagged tanks:
     flags drop mid-fight, get splashed by AoE/procs and basic fallbacks, and are destroyed */
  const flagHitA = () => [
    makeSetup('long-swordsman'),
    makeSetup('long-swordsman', { effects: ['Qiankun Saber', '', '', ''] }),
    makeSetup('hammer-shield-soldier', { effects: ['Sunfire Armor', '', '', ''] })
  ];
  const flagHitB = () => [
    makeSetup('heavy-shield-soldier', { effects: ['Army Flag', '', '', ''] }),
    makeSetup('sword-shield-soldier', { effects: ['Army Flag', '', '', ''] }),
    makeSetup('heavy-shield-soldier', { effects: ['Army Flag', '', '', ''] })
  ];
  for (let s = 1; s <= 20; s++) {
    const res = runSeededTeam(s, flagHitA(), flagHitB());
    checkResult(res, { label: `3.25 flag hit seed ${s}` });
    /* also proves flag damage never inflates teams.*.dmg / dmgBy */
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    const evs = res.events;
    const hitSeen = new Set();
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (!(e.fx && e.fx.type === 'flaghit')) continue;
      hits++;
      const fx = e.fx;
      kinds.add(fx.kind);
      assert.equal(fx.dmg, 1, `seed ${s} r${e.r}: flag hit dmg should be 1`);
      assert.ok(/the Army Flag/.test(e.text), `seed ${s} r${e.r}: flag hit text should mention the Army Flag (${e.text})`);
      const prev = evs[i - 1];
      assert.ok(prev && Array.isArray(prev.flags), `seed ${s}: flaghit #${i} has no previous flags snapshot`);
      const before = prev.flags.find((fl) => fl.id === fx.on);
      assert.ok(before, `seed ${s}: flag ${fx.on} missing from previous snapshot before hit #${i}`);
      if (!hitSeen.has(fx.on)) assert.equal(before.hp, before.hpMax, `seed ${s}: first hit on flag ${fx.on} starts at ${before.hp}/${before.hpMax}`);
      hitSeen.add(fx.on);
      assert.equal(fx.hp, before.hp - 1, `seed ${s}: flag ${fx.on} hp ${fx.hp} != previous ${before.hp} - 1`);
      if (fx.killed) {
        assert.equal(fx.hp, 0, `seed ${s}: killed flag ${fx.on} should end at 0 HP`);
        assert.ok(!e.flags.some((fl) => fl.id === fx.on), `seed ${s}: killed flag ${fx.on} still present in the hit event flags`);
        for (let j = i + 1; j < evs.length; j++) {
          assert.ok(!evs[j].flags.some((fl) => fl.id === fx.on),
            `seed ${s}: killed flag ${fx.on} reappeared in flags at event #${j}`);
        }
      } else {
        const after = e.flags.find((fl) => fl.id === fx.on);
        assert.ok(after, `seed ${s}: surviving flag ${fx.on} missing from hit event flags`);
        assert.equal(after.hp, fx.hp, `seed ${s}: flag ${fx.on} snapshot hp ${after.hp} != fx.hp ${fx.hp}`);
      }
    }
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (!(e.fx && e.fx.type === 'flagbreak')) continue;
      breaks++;
      assert.equal(e.k, 'note', `seed ${s}: flagbreak should be a note event`);
      for (let j = i + 1; j < evs.length; j++) {
        assert.ok(!evs[j].flags.some((fl) => fl.id === e.fx.on),
          `seed ${s}: destroyed flag ${e.fx.on} appears in flags at event #${j} after flagbreak #${i}`);
      }
    }
  }
  assert.ok(hits >= 30, `expected >= 30 flag hits in seeds 1..20, got ${hits}`);
  assert.ok(kinds.has('skill'), `expected skill/AoE flag hits, kinds: ${[...kinds]}`);
  assert.ok(kinds.has('basic'), `expected basic flag hits, kinds: ${[...kinds]}`);
  assert.ok(breaks >= 5, `expected >= 5 flagbreak events, got ${breaks}`);
});

test('3.25 Army Flag aura only applies while the flag is alive', () => {
  let notes = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s, A3(), B3());
    checkResult(res, { label: `3.25 aura seed ${s}` });
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
    for (const e of res.events) {
      const m = /Army Flag \u00d7([0-9.]+)/.exec(e.text);
      if (!m) continue;
      notes++;
      assert.ok(e.unit && e.pos && e.pos[e.unit],
        `seed ${s} r${e.r}: Army Flag note without attacker/position (${e.text})`);
      const p = e.pos[e.unit];
      const team = e.unit[0];
      assert.ok(team === 'a' || team === 'b', `seed ${s}: bad attacker key ${e.unit}`);
      const near = e.flags.filter((fl) => Math.abs(fl.r - p.r) + Math.abs(fl.c - p.c) <= 2);
      let mult = 1;
      if (near.some((fl) => fl.team === team)) mult *= 1.2;
      if (near.some((fl) => fl.team !== team)) mult *= 0.8;
      mult = Math.round(mult * 100) / 100;
      const noteVal = Number(m[1]);
      assert.ok([1.2, 0.8, 0.96].includes(noteVal), `seed ${s}: unexpected Army Flag multiplier \u00d7${m[1]}`);
      assert.equal(noteVal, mult,
        `seed ${s} r${e.r}: note \u00d7${m[1]} but living flags give \u00d7${mult} ` +
        `(attacker ${e.unit} at ${p.r},${p.c}, flags ${JSON.stringify(e.flags)})`);
    }
  }
  assert.ok(notes >= 20, `expected >= 20 Army Flag aura notes in seeds 1..30, got ${notes}`);
});

test('3.25 dropped flag works in 1v1/2v2/3v3', () => {
  /* 1v1: find a seed where the Blue Army Flag holder loses and drops its flag */
  let duel = null;
  for (let s = 1; s <= 20 && !duel; s++) {
    const res = runSeeded1v1(s, makeSetup('longspearman'), flagged('improved-crossbowman'));
    if (res.events.some((e) => e.fx && e.fx.type === 'flagdrop')) duel = { seed: s, res };
  }
  assert.ok(duel, 'no 1v1 seed in 1..20 dropped an Army Flag (longspearman vs flagged improved-crossbowman)');
  checkResult(duel.res, { label: `3.25 1v1 seed ${duel.seed}` });
  assert.deepEqual(eventProblems(duel.res), [], `1v1 seed ${duel.seed}: invariants`);
  const drop = duel.res.events.find((e) => e.fx && e.fx.type === 'flagdrop');
  assert.equal(drop.fx.flag.team, 'b', `1v1 seed ${duel.seed}: expected the Blue holder to drop its flag`);
  assert.ok(Array.isArray(duel.res.flags), '1v1 res.flags is an array');
  const endFlag = duel.res.flags.find((fl) => fl.id === drop.fx.flag.id);
  assert.ok(endFlag, `1v1 seed ${duel.seed}: dropped flag ${drop.fx.flag.id} missing from res.flags at battle end`);
  assert.equal(endFlag.team, drop.fx.flag.team);
  assert.equal(endFlag.r, drop.fx.flag.r);
  assert.equal(endFlag.c, drop.fx.flag.c);
  assert.equal(endFlag.hpMax, drop.fx.flag.hpMax);
  assert.ok(endFlag.hp >= 1 && endFlag.hp <= drop.fx.flag.hp, `1v1 seed ${duel.seed}: end flag hp ${endFlag.hp}`);
  assert.deepEqual(duel.res.flags, endFlags(duel.res), '1v1 res.flags matches the end snapshot');

  /* 2v2: find a seed with a flag drop */
  let duo = null;
  for (let s = 1; s <= 20 && !duo; s++) {
    const res = runSeededTeam(s,
      [makeSetup('long-swordsman'), makeSetup('long-swordsman')],
      [flagged('longbowman'), flagged('longbowman')]);
    if (res.events.some((e) => e.fx && e.fx.type === 'flagdrop')) duo = { seed: s, res };
  }
  assert.ok(duo, 'no 2v2 seed in 1..20 dropped an Army Flag');
  checkResult(duo.res, { label: `3.25 2v2 seed ${duo.seed}` });
  assert.deepEqual(eventProblems(duo.res), [], `2v2 seed ${duo.seed}: invariants`);
  assert.ok(duo.res.flags.length >= 1, `2v2 seed ${duo.seed}: res.flags has dropped flag(s)`);
  assert.deepEqual(duo.res.flags, endFlags(duo.res), '2v2 res.flags matches the end snapshot');

  /* 3v3: the suite's seeded setup */
  const trio = runSeededTeam(1, A3(), B3());
  checkResult(trio, { label: '3.25 3v3 seed 1' });
  assert.deepEqual(eventProblems(trio), [], '3v3 seed 1: invariants');
  assert.ok(trio.events.some((e) => e.fx && e.fx.type === 'flagdrop'), '3v3 seed 1 drops at least one Army Flag');
  assert.deepEqual(trio.flags, endFlags(trio), '3v3 res.flags matches the end snapshot');
});
