/* test/arena-rolls.test.mjs — Phase 3 (release 3.1.2) regression tests for
   equipment roll modes Low/Average/Max:
   - every bracketed common effect range derives its Low/Average/Max field from
     equipment.json;
   - every bracketed stat line (commons + exclusives) varies by mode, fixed
     stat lines do not;
   - Average stays the default and matches explicit 'avg', while Low/Max change
     battles and series results;
   - roll mode changes in-battle behaviour (Crit Blade log, Iron Shield DR,
     Army Flag HP);
   - roll mode round-trips through the arena share link and setup preview. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  battle, makeSetup, seed, TROOPS, COMMON, EXCLUSIVES
} from './helpers/probe.mjs';
import { PUBLIC_DIR } from './helpers/arena.mjs';

const MODES = ['low', 'avg', 'max'];
const close = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9;
const rrOf = (text) => [...String(text || '').matchAll(/\[(\d+)-(\d+)\]/g)].map((m) => [+m[1], +m[2]]);
const num = (r, mode) => (mode === 'low' ? r[0] : mode === 'max' ? r[1] : (r[0] + r[1]) / 2);
const pct = (r, mode) => num(r, mode) / 100;
const int = (r, mode) => (mode === 'low' ? r[0] : mode === 'max' ? r[1] : Math.round((r[0] + r[1]) / 2));
const statInt = (s, mode) => {
  const rr = rrOf(s);
  return rr.length ? int(rr[0], mode) : (Number(s) || 0);
};
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* name -> expected fighter fields derived from that item's effect brackets.
   Army Flag sets no fighter field (its [2-4] HP is read by the battle engine). */
const EFFECT_FIELDS = {
  'Crit Blade': { critChance: (rr, m) => pct(rr[0], m), critMult: (rr, m) => pct(rr[1], m) },
  'Cureblade': { curebladeHeal: (rr, m) => num(rr[0], m), exact: ['curebladeHeal'] },
  'Meteor Hammer': { meteorIgnore: (rr, m) => pct(rr[0], m) },
  'Dual Axe': { dualChance: (rr, m) => pct(rr[0], m) },
  'Crescent Blade': { crescentBonus: (rr, m) => 1 + pct(rr[0], m) },
  'Longyuan Sword': { longyuanBonus: (rr, m) => 1 + pct(rr[0], m) },
  'Chainmail': { chainChance: (rr, m) => pct(rr[0], m) },
  'Wine Gourd': { winePct: (rr, m) => pct(rr[0], m) },
  'DMG Reflection Armor': { reflectChance: (rr, m) => pct(rr[0], m) },
  'Copper Shield': { copperPct: (rr, m) => pct(rr[0], m) },
  'Golden Axe': { goldenChance: (rr, m) => pct(rr[0], m) },
  'Iron Shield': { ironDr: (rr, m) => pct(rr[0], m) },
  'Leech Sword': { leechPct: (rr, m) => pct(rr[0], m) },
  'Circle Blade': { circlePct: (rr, m) => pct(rr[0], m) },
  'Obsidian Armor': { obsidianDr: (rr, m) => pct(rr[0], m) },
  'Darts': { dartsPct: (rr, m) => pct(rr[0], m) },
  'Rattan Shield': { rattanDr: (rr, m) => pct(rr[0], m) },
  'Mace': { macePct: (rr, m) => pct(rr[0], m) },
  'Army Flag': {},
  'Qiankun Saber': { qiankunPct: (rr, m) => pct(rr[0], m) },
  'Sunfire Armor': { sunfireChance: (rr, m) => pct(rr[0], m) },
  'Helmet of Calmness': { helmetPct: (rr, m) => pct(rr[0], m) },
  'Pure Gold Shield': { pureGoldAmp: (rr, m) => 1 + pct(rr[0], m) },
  'Silver Serpent Whip': { whipBonus: (rr, m) => 1 + pct(rr[0], m) },
  'Lamellar Cuirass': { lamellarCap: (rr, m) => int(rr[0], m), exact: ['lamellarCap'] },
  'Hook Swords': { hookChance: (rr, m) => pct(rr[0], m) },
  'Mirror Armor': {
    mirrorStacks: (rr, m) => num(rr[0], m),
    mirrorCap: (rr, m) => 0.04 * num(rr[0], m),
    exact: ['mirrorStacks']
  },
  'Battle Axe': { battleAxeLeech: (rr, m) => pct(rr[0], m) },
  'Jade Pendant': { jadePct: (rr, m) => pct(rr[0], m) },
  'Lethal Umbrella': { umbrellaPct: (rr, m) => pct(rr[0], m) },
  'Ring of Burning Heart': { burningPct: (rr, m) => pct(rr[0], m) },
  'Billhook': { billhookPct: (rr, m) => num(rr[0], m) * 0.06 },
  'Bloodrage Belt': { bloodrageChance: (rr, m) => pct(rr[0], m) },
  'Spiked Mace': { spikedPct: (rr, m) => pct(rr[0], m) },
  'Dodge Boots': { dodgeChance: (rr, m) => pct(rr[0], m) },
  'Flying Guillotine': { guillotinePct: (rr, m) => pct(rr[0], m) },
  'Hourglass': { hourglassChance: (rr, m) => pct(rr[0], m) },
  'Blinding Pendant': { blindingChance: (rr, m) => pct(rr[0], m) },
  'Darksteel Staff': { darksteelPct: (rr, m) => pct(rr[0], m) }
};

const barePreview = (troop, mode) =>
  battle.buildFighter({ troop, exclusive: '', effects: ['', '', '', ''], stacks: 0 }, true, mode);
const effectPreview = (name, mode) =>
  battle.buildFighter({ troop: 'longspearman', exclusive: '', effects: [name, '', '', ''], stacks: 0 }, true, mode);

test('3.26 every common effect range derives Low/Average/Max from equipment.json', () => {
  const ranged = COMMON.filter((it) => /\[(\d+)-(\d+)\]/.test(it.effect || ''));
  assert.equal(ranged.length, 39, '39 common items carry bracketed effect ranges');
  assert.deepEqual(
    ranged.map((it) => it.name).sort(),
    Object.keys(EFFECT_FIELDS).sort(),
    'mapping covers every common item with a bracketed effect range'
  );

  for (const item of ranged) {
    const spec = EFFECT_FIELDS[item.name];
    const rr = rrOf(item.effect);
    for (const mode of MODES) {
      const f = effectPreview(item.name, mode);
      assert.ok(f, `${item.name} ${mode}: fighter built`);
      assert.equal(f.rollMode, mode, `${item.name}: rollMode is ${mode}`);
      assert.equal(f.sim[item.name], true, `${item.name}: sim table marks the effect`);
      for (const [field, expectedFn] of Object.entries(spec)) {
        if (field === 'exact') continue;
        const expected = expectedFn(rr, mode);
        const actual = f[field];
        if ((spec.exact || []).includes(field)) {
          assert.equal(actual, expected, `${item.name} ${mode}: ${field}`);
        } else {
          assert.ok(close(actual, expected),
            `${item.name} ${mode}: ${field} expected ${expected}, got ${actual}`);
        }
      }
    }
  }

  /* explicit spot checks from the verified release values */
  const spots = [
    ['Crit Blade', 'critChance', [0.2, 0.3, 0.4]],
    ['Crit Blade', 'critMult', [1.5, 1.65, 1.8]],
    ['Dodge Boots', 'dodgeChance', [0.10, 0.225, 0.35]],
    ['Iron Shield', 'ironDr', [0.10, 0.225, 0.35]],
    ['Rattan Shield', 'rattanDr', [0.30, 0.45, 0.60]],
    ['Leech Sword', 'leechPct', [0.10, 0.30, 0.50]],
    ['Lamellar Cuirass', 'lamellarCap', [15, 23, 30]],
    ['Mirror Armor', 'mirrorCap', [0.40, 0.50, 0.60]],
    ['Battle Axe', 'battleAxeLeech', [0.10, 0.20, 0.30]],
    ['Hook Swords', 'hookChance', [0.15, 0.25, 0.35]],
    ['Silver Serpent Whip', 'whipBonus', [1.20, 1.35, 1.50]],
    ['Pure Gold Shield', 'pureGoldAmp', [1.20, 1.35, 1.50]],
    ['Billhook', 'billhookPct', [0.24, 0.36, 0.48]]
  ];
  for (const [name, field, [lo, av, hi]] of spots) {
    const expected = { low: lo, avg: av, max: hi };
    const exact = field === 'lamellarCap';
    for (const mode of MODES) {
      const f = effectPreview(name, mode);
      if (exact) assert.equal(f[field], expected[mode], `${name} ${mode}: ${field}`);
      else assert.ok(close(f[field], expected[mode]),
        `${name} ${mode}: ${field} expected ${expected[mode]}, got ${f[field]}`);
    }
  }
});

test('3.26 every equipment stat line (42 commons + 26 exclusives) varies Low/Average/Max', () => {
  /* ---- commons: bracketed hp/atk lines ---- */
  const statRanged = COMMON.filter((it) => /\d+-\d+/.test(it.hp || '') || /\d+-\d+/.test(it.atk || ''));
  assert.ok(statRanged.length > 30, `expected > 30 ranged-stat commons, got ${statRanged.length}`);
  let visited = 0;
  for (const item of statRanged) {
    const rrFx = rrOf(item.effect);
    visited++;
    for (const mode of MODES) {
      const base = barePreview('longspearman', mode);
      const f = effectPreview(item.name, mode);
      let expHp = base.hpMax;
      let expAtk = base.atkCur;
      if (item.hp) expHp += statInt(item.hp, mode);
      if (item.name === 'Helmet of Calmness') {
        const h1 = expHp;
        expHp = h1 + Math.round(h1 * pct(rrFx[0], mode));
      }
      if (item.atk) expAtk += statInt(item.atk, mode);
      if (item.name === 'Longyuan Sword' || item.name === 'Lethal Umbrella') {
        expAtk = Math.round(expAtk * (1 + pct(rrFx[0], mode)));
      }
      assert.equal(f.hpMax, expHp, `${item.name} ${mode}: hpMax`);
      assert.equal(f.atkCur, expAtk, `${item.name} ${mode}: atkCur`);
      assert.equal(f.hp, f.hpMax, `${item.name} ${mode}: hp equals hpMax`);
      assert.equal(f.rollMode, mode, `${item.name}: rollMode is ${mode}`);
    }
  }
  assert.equal(visited, statRanged.length, 'every ranged-stat common visited');
  assert.equal(visited, 39, '39 commons have bracketed hp or atk (plus 3 fixed = 42)');

  /* ---- exclusives: all 26 have bracketed hp/atk lines ---- */
  assert.equal(EXCLUSIVES.length, 26, '26 exclusives in data');
  const exAdd = new Map();
  for (const ex of EXCLUSIVES) {
    const troop = TROOPS.find((t) => t.name === ex.cls);
    assert.ok(troop, `exclusive ${ex.name}: troop for class ${ex.cls}`);
    assert.ok(/\d+-\d+/.test(ex.hp || '') && /\d+-\d+/.test(ex.atk || ''),
      `exclusive ${ex.name}: ranged hp/atk`);
    const perMode = {};
    for (const mode of MODES) {
      const base = barePreview(troop.id, mode);
      const f = battle.buildFighter(
        { troop: troop.id, exclusive: ex.name, effects: ['', '', '', ''], stacks: 0 }, true, mode);
      const addHp = statInt(ex.hp, mode);
      const addAtk = statInt(ex.atk, mode);
      const expHp = base.hpMax + addHp;
      const expAtk = base.atkCur + addAtk;
      assert.equal(f.hpMax, expHp, `${ex.name} ${mode}: hpMax`);
      assert.equal(f.atkCur, expAtk, `${ex.name} ${mode}: atkCur`);
      assert.equal(f.hp, f.hpMax, `${ex.name} ${mode}: hp equals hpMax`);
      assert.equal(f.rollMode, mode, `${ex.name}: rollMode is ${mode}`);
      perMode[mode] = { hp: addHp, atk: addAtk, fullHp: f.hpMax, fullAtk: f.atkCur };
    }
    exAdd.set(ex.name, perMode);
    assert.ok(perMode.low.hp <= perMode.avg.hp && perMode.avg.hp <= perMode.max.hp,
      `${ex.name}: hp low <= avg <= max`);
    assert.ok(perMode.low.atk <= perMode.avg.atk && perMode.avg.atk <= perMode.max.atk,
      `${ex.name}: atk low <= avg <= max`);
    const [hlo, hhi] = rrOf(ex.hp)[0];
    const [alo, ahi] = rrOf(ex.atk)[0];
    assert.equal(perMode.avg.hp, Math.round((hlo + hhi) / 2), `${ex.name}: avg hp midpoint`);
    assert.equal(perMode.avg.atk, Math.round((alo + ahi) / 2), `${ex.name}: avg atk midpoint`);
  }
  assert.deepEqual(
    { low: exAdd.get('Longbow').low.hp, avg: exAdd.get('Longbow').avg.hp, max: exAdd.get('Longbow').max.hp },
    { low: 10, avg: 15, max: 20 }, 'Longbow hp [10-20] -> 10/15/20'
  );
  assert.deepEqual(
    { low: exAdd.get('Lance').low.atk, avg: exAdd.get('Lance').avg.atk, max: exAdd.get('Lance').max.atk },
    { low: 4, avg: 9, max: 13 }, 'Lance atk [4-13] -> 4/9/13'
  );
  const toxi = EXCLUSIVES.find((x) => x.cls === 'Toxibowman');
  const toxAdd = exAdd.get(toxi.name);
  assert.deepEqual([toxAdd.low.hp, toxAdd.avg.hp, toxAdd.max.hp], [10, 15, 20], 'Toxibowman hp 10/15/20');
  assert.deepEqual([toxAdd.low.atk, toxAdd.avg.atk, toxAdd.max.atk], [2, 5, 8], 'Toxibowman atk 2/5/8');

  /* ---- fixed non-bracket commons never vary with mode ---- */
  for (const name of ['Radiant Plate Armor', 'Thousand Tempered Blade', 'Time Flag']) {
    const item = COMMON.find((c) => c.name === name);
    assert.ok(item, `fixed common ${name} exists`);
    assert.ok(!/\d+-\d+/.test(item.hp || '') && !/\d+-\d+/.test(item.atk || ''),
      `${name} has fixed hp/atk`);
    const built = MODES.map((mode) => effectPreview(name, mode));
    for (let i = 1; i < built.length; i++) {
      assert.equal(built[i].hpMax, built[0].hpMax, `${name}: hpMax identical across modes`);
      assert.equal(built[i].atkCur, built[0].atkCur, `${name}: atkCur identical across modes`);
    }
    assert.equal(built[0].rollMode, 'low');
    assert.equal(built[1].rollMode, 'avg');
    assert.equal(built[2].rollMode, 'max');
  }
});

test('3.26 Average is the default and matches explicit avg; Low/Max change battles', () => {
  /* buildFighter defaults */
  const setups = [
    { troop: 'longspearman', exclusive: '', effects: ['Crit Blade', 'Iron Shield', 'Dodge Boots', 'Leech Sword'], stacks: 0 },
    { troop: 'longspearman', exclusive: 'Spear', effects: ['Crit Blade', 'Iron Shield', 'Dodge Boots', 'Leech Sword'], stacks: 0 }
  ];
  for (const s of setups) {
    const def = battle.buildFighter({ ...s }, true);
    const avg = battle.buildFighter({ ...s }, true, 'avg');
    const bogus = battle.buildFighter({ ...s }, true, 'bogus');
    assert.ok(sameJson(def, avg), `default buildFighter equals explicit avg (exclusive "${s.exclusive}")`);
    assert.ok(sameJson(def, bogus), `unknown mode equals avg (exclusive "${s.exclusive}")`);
    assert.equal(def.rollMode, 'avg');
    assert.equal(bogus.rollMode, 'avg');
  }

  /* fixed 3v3 setup across seeds */
  const A = [
    makeSetup('longspearman', { exclusive: 'Spear', effects: ['Crit Blade', 'Iron Shield', 'Dodge Boots', 'Leech Sword'] }),
    makeSetup('long-swordsman', { effects: ['Iron Shield', 'Rattan Shield', '', ''] }),
    makeSetup('longbowman', { effects: ['Crit Blade', 'Dodge Boots', '', ''] })
  ];
  const B = [
    makeSetup('heavy-cavalry', { effects: ['Iron Shield', 'Leech Sword', '', ''] }),
    makeSetup('sword-shield-soldier', { effects: ['Rattan Shield', 'Leech Sword', '', ''] }),
    makeSetup('hunter', { effects: ['Crit Blade', 'Dodge Boots', '', ''] })
  ];
  const s = 7;
  seed(s);
  const rDef = battle.simulateTeamBattle(A, B);
  seed(s);
  const rAvg = battle.simulateTeamBattle(A, B, 'avg');
  assert.ok(sameJson(rDef, rAvg), 'simulateTeamBattle default equals explicit avg');
  seed(s);
  const rLow = battle.simulateTeamBattle(A, B, 'low');
  seed(s);
  const rMax = battle.simulateTeamBattle(A, B, 'max');
  assert.ok(!sameJson(rLow, rMax), 'simulateTeamBattle low differs from max');

  /* 1v1 duel: Crit Blade / Iron Shield */
  const duelA = makeSetup('longspearman', { effects: ['Crit Blade', 'Iron Shield', '', ''] });
  const duelB = makeSetup('longspearman', { effects: ['Crit Blade', 'Iron Shield', 'Dodge Boots', ''] });
  seed(3);
  const dLow = battle.simulateBattle(duelA, duelB, 'low');
  seed(3);
  const dMax = battle.simulateBattle(duelA, duelB, 'max');
  assert.ok(!sameJson(dLow, dMax), 'simulateBattle low differs from max');
  seed(3);
  const dDef = battle.simulateBattle(duelA, duelB);
  seed(3);
  const dAvg = battle.simulateBattle(duelA, duelB, 'avg');
  assert.ok(sameJson(dDef, dAvg), 'simulateBattle default equals explicit avg');

  /* team series: default = avg, max differs from low */
  seed(s);
  const serDef = battle.simulateTeamSeries(A, B, 5);
  seed(s);
  const serAvg = battle.simulateTeamSeries(A, B, 5, 'avg');
  assert.ok(sameJson(serDef, serAvg), 'simulateTeamSeries default equals explicit avg');
  seed(s);
  const serLow = battle.simulateTeamSeries(A, B, 5, 'low');
  seed(s);
  const serMax = battle.simulateTeamSeries(A, B, 5, 'max');
  assert.ok(!sameJson(serLow, serMax), 'simulateTeamSeries low differs from max');
});

test('3.26 roll mode changes in-battle behaviour (Crit Blade log, Iron Shield DR, Army Flag HP)', () => {
  /* ---- Crit Blade log: crit multiplier shows up in the hit text ---- */
  const critSetup = () => makeSetup('longspearman', { effects: ['Crit Blade', '', '', ''] });
  const mult = { low: '1.5', avg: '1.65', max: '1.8' };
  for (const mode of MODES) {
    let found = null;
    for (let sd = 1; sd <= 80 && !found; sd++) {
      seed(sd);
      const res = battle.simulateBattle(critSetup(), critSetup(), mode);
      const crit = res.events.find((e) => e.fx && e.fx.type === 'hit' && e.fx.crit);
      if (crit) found = { seed: sd, e: crit };
    }
    assert.ok(found, `crit event found in seeds 1..80 for ${mode}`);
    const needle = `crit \u00d7${mult[mode]}`;
    assert.ok(found.e.text.includes(needle),
      `${mode} (seed ${found.seed}): crit text "${found.e.text}" includes "${needle}"`);
  }

  /* ---- Iron Shield DR: first A0 basic hit is reduced by 10% / 22.5% / 35% ---- */
  const dr = { low: 0.10, avg: 0.225, max: 0.35 };
  const dmgExpected = { low: 27, avg: 23, max: 20 };
  const bare = makeSetup('longspearman');
  const shielded = makeSetup('longspearman', { effects: ['Iron Shield', '', '', ''] });
  for (const mode of MODES) {
    let checked = 0;
    for (let sd = 1; sd <= 5; sd++) {
      seed(sd);
      const res = battle.simulateBattle(bare, shielded, mode);
      const hit = res.events.find((e) => e.fx && e.fx.by === 'a0' && e.fx.type === 'hit');
      assert.ok(hit, `${mode} seed ${sd}: first a0 hit exists`);
      assert.equal(hit.fx.dmg, Math.round(30 * (1 - dr[mode])),
        `${mode} seed ${sd}: a0 hit dmg vs Iron Shield`);
      assert.equal(hit.fx.dmg, dmgExpected[mode], `${mode} seed ${sd}: expected ${dmgExpected[mode]} dmg`);
      assert.ok(hit.text.includes(`${dmgExpected[mode]} dmg`),
        `${mode} seed ${sd}: hit text "${hit.text}" shows ${dmgExpected[mode]} dmg`);
      checked++;
    }
    assert.equal(checked, 5, `${mode}: all 5 seeds checked`);
  }

  /* ---- Army Flag HP: drops 2 / 3 / 4 HP by mode ---- */
  const A3 = () => [
    makeSetup('long-swordsman'),
    makeSetup('long-swordsman'),
    makeSetup('long-swordsman')
  ];
  const B3 = () => [0, 1, 2].map(() => makeSetup('longbowman', { effects: ['Army Flag', '', '', ''] }));
  const flagHp = { low: 2, avg: 3, max: 4 };
  for (const mode of MODES) {
    const expected = flagHp[mode];
    let drops = 0;
    for (let sd = 1; sd <= 3; sd++) {
      seed(sd);
      const res = battle.simulateTeamBattle(A3(), B3(), mode);
      for (const e of res.events) {
        for (const fl of e.flags) {
          assert.equal(fl.hpMax, expected,
            `${mode} seed ${sd} r${e.r}: flag ${fl.id} hpMax is ${expected}, got ${fl.hpMax}`);
        }
        if (!(e.fx && e.fx.type === 'flagdrop')) continue;
        drops++;
        assert.equal(e.fx.flag.hp, expected, `${mode} seed ${sd}: fx.flag.hp`);
        assert.equal(e.fx.flag.hpMax, expected, `${mode} seed ${sd}: fx.flag.hpMax`);
        assert.ok(e.text.includes(`has ${expected} HP`),
          `${mode} seed ${sd}: flag drop text "${e.text}" includes "has ${expected} HP"`);
      }
    }
    assert.ok(drops >= 3, `${mode}: expected >= 3 flag drops across seeds 1..3, got ${drops}`);
  }
});

test('3.26 roll mode share link + setup preview (battleSideHtml)', async () => {
  const mod = await import(pathToFileURL(path.join(PUBLIC_DIR, 'js', 'views-arena.js')).href);
  assert.equal(typeof mod.applyArenaParams, 'function', 'applyArenaParams exported');
  assert.equal(typeof mod.arenaHash, 'function', 'arenaHash exported');

  const base = {
    m: '3',
    a: 'longspearman', a2: 'lancer', a3: 'hunter',
    b: 'longspearman', b2: 'lancer', b3: 'hunter'
  };

  mod.applyArenaParams(new URLSearchParams({ ...base, roll: 'max' }));
  const hMax = mod.arenaHash();
  assert.ok(hMax.startsWith('#/arena?'), `hash starts with #/arena?: ${hMax}`);
  assert.ok(hMax.includes('m=3'), `max hash includes m=3: ${hMax}`);
  assert.ok(hMax.includes('roll=max'), `max hash includes roll=max: ${hMax}`);
  assert.equal(new URLSearchParams(hMax.split('?')[1]).get('roll'), 'max');

  mod.applyArenaParams(new URLSearchParams({ ...base }));
  const hOmitted = mod.arenaHash();
  assert.ok(hOmitted.includes('m=3'), `omitted hash includes m=3: ${hOmitted}`);
  assert.ok(!hOmitted.includes('roll='), `omitted roll hash has no roll=: ${hOmitted}`);

  mod.applyArenaParams(new URLSearchParams({ ...base, roll: 'low' }));
  const hLow = mod.arenaHash();
  assert.ok(hLow.includes('roll=low'), `low hash includes roll=low: ${hLow}`);
  assert.equal(new URLSearchParams(hLow.split('?')[1]).get('roll'), 'low');

  mod.applyArenaParams(new URLSearchParams({ ...base, roll: 'bogus' }));
  const hBogus = mod.arenaHash();
  assert.ok(!hBogus.includes('roll='), `bogus roll hash has no roll=: ${hBogus}`);

  /* setup preview numbers vary with rollMode */
  const side = { troop: 'longspearman', exclusive: '', effects: ['Iron Shield', 'Crit Blade', '', ''], stacks: 0 };
  const expectedNums = {
    low: { hp: 416, atk: 32 },
    avg: { hp: 441, atk: 36 },
    max: { hp: 466, atk: 40 }
  };
  const html = {};
  for (const mode of MODES) {
    html[mode] = battle.battleSideHtml('a0', { a0: { ...side, effects: [...side.effects] } }, true, mode);
    const f = battle.buildFighter({ ...side, side: 'a0' }, true, mode);
    const hp = Math.max(0, Math.round(f.hpMax));
    const atk = Math.max(0, Math.round(f.atkCur));
    assert.equal(hp, expectedNums[mode].hp, `${mode}: preview HP from buildFighter`);
    assert.equal(atk, expectedNums[mode].atk, `${mode}: preview ATK from buildFighter`);
    assert.ok(html[mode].includes(`HP <b>${expectedNums[mode].hp}</b>`),
      `${mode}: preview shows HP <b>${expectedNums[mode].hp}</b>`);
    assert.ok(html[mode].includes(`ATK <b>${expectedNums[mode].atk}</b>`),
      `${mode}: preview shows ATK <b>${expectedNums[mode].atk}</b>`);
  }
  assert.notEqual(html.low, html.avg, 'low preview differs from avg');
  assert.notEqual(html.avg, html.max, 'avg preview differs from max');
  assert.notEqual(html.low, html.max, 'low preview differs from max');
});
