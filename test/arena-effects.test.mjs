/* test/arena-effects.test.mjs — Arena regression tests: items & exclusives (Phase 3B) plus
   Phase 1 engine fixes E5 (Wood Shield Rage freeze), E6 (Guardian Sword overkill) and
   E13 (dead Burning Heart source splash).
   Plan: ARENA-FIX-PLAN.md. Scans are bounded; assertions are on post-fix behaviour. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  battle, makeSetup, runSeeded1v1, runSeededTeam, TROOPS, COMMON, EXCLUSIVES,
  eventProblems, eventsMatching
} from './helpers/probe.mjs';

const D = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const R = (n) => Math.max(0, Math.round(n));
const fxName = (name) => EXCLUSIVES.find((x) => x.fxName === name);
const armFor = (fx) => fxName(fx).name;

test('3.28 poison expires instead of ticking 1 layer forever', () => {
  let checked = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeeded1v1(s, makeSetup('toxibowman'), makeSetup('heavy-shield-soldier'));
    const ticks = res.events.filter((e) => /poison damage/.test(e.text));
    for (const e of ticks) {
      const m = /\((\d+) layers left after halving\)/.exec(e.text);
      if (m && +m[1] === 0) {
        /* the stack is spent (0 layers left): any later tick needs a fresh application first */
        const i = res.events.indexOf(e);
        const j = res.events.findIndex((x, k) => k > i && /poison damage/.test(x.text));
        if (j >= 0) {
          const reapplied = res.events.slice(i + 1, j).some((x) => /is poisoned/.test(x.text));
          assert.ok(reapplied, `seed ${s}: poison ticked again after its last layer expired without re-applying (${res.events[j].text.slice(0, 70)})`);
        }
      }
    }
    /* a stack that reaches 0 layers is spent (checked above: any new tick needs a new application) */
    for (const e of ticks) if (/\(0 layers left after halving\)/.test(e.text)) checked++;
  }
  assert.ok(checked >= 1, 'no poison stack ever ticked down to 0 layers in 40 seeds');
});

test('3.29 Fire Arrow burn ticks x1 -> x2 -> x3 -> x2', () => {
  let checked = 0;
  for (let s = 1; s <= 60 && checked < 2; s++) {
    const res = runSeeded1v1(s, makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier'));
    const burns = res.events.filter((e) => e.fx && e.fx.type === 'dot' && e.fx.label === 'BURN' && e.fx.on === 'b0');
    /* split into sequences restarted by each fire arrow hit */
    const seqs = [];
    let cur = null;
    for (const e of res.events) {
      if (e.fx && e.fx.type === 'hit' && e.fx.skill === 'Fire Arrow') { cur = []; seqs.push(cur); continue; }
      if (cur && e.fx && e.fx.type === 'dot' && e.fx.label === 'BURN' && e.fx.on === 'b0') cur.push(e.fx.amt);
    }
    for (const seq of seqs) {
      if (seq.length >= 4) {
        const base = res.events.filter((e) => e.fx && e.fx.type === 'hit' && e.fx.skill === 'Fire Arrow')[0].units.a0.atk;
        const x = seq[0];
        assert.equal(seq[1], R(x * 2), `seed ${s}: tick 2 should be x2 of tick 1 (${seq})`);
        assert.equal(seq[2], R(x * 3), `seed ${s}: tick 3 should be x3 of tick 1 (${seq})`);
        assert.equal(seq[3], R(x * 2), `seed ${s}: tick 4 should be x2 of tick 1 (${seq})`);
        assert.ok(base > 0);
        checked++;
      }
    }
    assert.ok(burns.length >= 0);
  }
  assert.ok(checked >= 1, 'no complete Fire Arrow burn sequence found in 60 seeds');
});

test('3.9 Circle Blade ramps leech on damage taken and gives +30% on the next attack at >=30%', () => {
  /* two Crossbowmen fire Rapid Fire volleys into the wearer: 6 hits between the wearer's turns = +42% leech */
  let ramps = 0;
  for (let s = 1; s <= 20 && ramps < 2; s++) {
    const res = runSeededTeam(s,
      [makeSetup('heavy-shield-soldier', { effects: ['Circle Blade', 'Leech Sword', '', ''] }), makeSetup('longspearman')],
      [makeSetup('crossbowman'), makeSetup('crossbowman')]);
    ramps += res.events.filter((e) => e.fx && e.fx.type === 'hit' && e.fx.by === 'a0' && /Circle Blade ramped \+30%/.test(e.text)).length;
  }
  assert.ok(ramps >= 1, 'no Circle Blade +30% ramp observed across 20 seeds');
});

test('3.10 Lamellar Cuirass caps each hit at 23 and defers the excess', () => {
  let excessLogs = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeeded1v1(s,
      makeSetup('long-swordsman', { effects: ['Crescent Blade', 'Crit Blade', '', ''] }),
      makeSetup('heavy-shield-soldier', { effects: ['Lamellar Cuirass', '', '', ''] }));
    for (const e of res.events) {
      if (e.fx && e.fx.type === 'hit' && e.fx.by === 'a0' && e.fx.on === 'b0') {
        assert.ok(e.fx.dmg <= 23, `seed ${s} r${e.r}: Lamellar hit dealt ${e.fx.dmg} > 23`);
      }
    }
    excessLogs += eventsMatching(res, /Lamellar Cuirass excess/).length;
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
  }
  assert.ok(excessLogs >= 10, `expected deferred excess logs, got ${excessLogs}`);
});

test('3.17 Blinding Pendant triggers on burn true damage', () => {
  let stuns = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeeded1v1(s, makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier', { effects: ['Blinding Pendant', '', '', ''] }));
    stuns += eventsMatching(res, /Blinding Pendant stuns/).length;
  }
  assert.ok(stuns >= 1, 'burn true damage never triggered Blinding Pendant in 40 seeds');
  let plain = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeeded1v1(s, makeSetup('longspearman'), makeSetup('heavy-shield-soldier', { effects: ['Blinding Pendant', '', '', ''] }));
    plain += eventsMatching(res, /Blinding Pendant stuns/).length;
  }
  assert.equal(plain, 0, 'Blinding Pendant should not trigger without true damage');
});

test('3.18 Leech Sword overflow shield is capped at 36 total', () => {
  let maxShield = 0, seen = 0;
  for (let s = 1; s <= 80; s++) {
    const res = runSeeded1v1(s,
      makeSetup('broadsword-cavalry', { effects: ['Leech Sword', 'Crescent Blade', '', ''] }),
      makeSetup('heavy-shield-soldier', { effects: ['Wine Gourd', '', '', ''] }));
    for (const e of res.events) {
      if (e.units && e.units.a0) maxShield = Math.max(maxShield, e.units.a0.shield);
    }
    if (res.events.some((e) => e.units && e.units.a0 && e.units.a0.shield > 0)) seen++;
  }
  assert.ok(maxShield <= 36, `Leech Sword shield exceeded cap 36 (max ${maxShield})`);
  assert.ok(seen >= 1, 'no Leech Sword overflow shield seen');
});

test('3.20 Longyuan Sword rolls after attacks from round 1 (stacks accumulate)', () => {
  let withStacks = 0;
  for (let s = 1; s <= 20; s++) {
    const res = runSeeded1v1(s, makeSetup('longspearman', { effects: ['Longyuan Sword', '', '', ''] }), makeSetup('heavy-shield-soldier'));
    if (res.fighters.a0.longyuanStacks > 0) withStacks++;
  }
  assert.ok(withStacks >= 12, `Longyuan stacks should accumulate in most battles (got ${withStacks}/20)`);
});

test('3.21 Golden Axe procs while shielded but never stacks past its own shield value', () => {
  let procs = 0, maxShield = 0;
  for (let s = 1; s <= 60; s++) {
    const res = runSeeded1v1(s, makeSetup('long-swordsman', { effects: ['Golden Axe', '', '', ''] }), makeSetup('heavy-shield-soldier'));
    procs += eventsMatching(res, /Golden Axe shield-strike/).length;
    const cap = R(res.units.b0.hpMax * 0.10);
    for (const e of res.events) if (e.units && e.units.a0) maxShield = Math.max(maxShield, e.units.a0.shield);
    assert.ok(maxShield <= cap + 1, `seed ${s}: Golden Axe shield ${maxShield} exceeded 10% of target max HP (${cap})`);
  }
  assert.ok(procs >= 1, 'Golden Axe never procced in 60 seeds');
});

test('3.13 Lancer Project and Dagger-axe Disarm bonuses require their exclusive arms', () => {
  /* 2v1: the two Lancers stop side by side 5 tiles from the lone enemy, so the ally is within 2 tiles */
  const noArmRes = runSeededTeam(1, [makeSetup('lancer'), makeSetup('lancer')], [makeSetup('long-swordsman')]);
  const noArmHits = noArmRes.events.filter((e) => e.fx && e.fx.type === 'hit' && e.fx.skill === 'Project' && e.fx.by === 'a0');
  assert.ok(noArmHits.length >= 1, 'no Project casts found');
  for (const e of noArmHits) assert.equal(/Project \(\+/.test(e.text), false, `Project ally bonus without the Lance arm (${e.text.slice(0, 90)})`);

  const armRes = runSeededTeam(1, [makeSetup('lancer', { exclusive: armFor('Project') }), makeSetup('lancer')], [makeSetup('long-swordsman')]);
  const armHits = armRes.events.filter((e) => /Project \(\+6 from 1 ally nearby\)/.test(e.text));
  assert.ok(armHits.length >= 1, 'Lance exclusive never granted the ally Project bonus');

  let disarmCasts = 0, disarmLogs = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s,
      [makeSetup('dagger-axe-soldier'), makeSetup('longspearman')],
      [makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
    for (const e of res.events) {
      if (e.fx && e.fx.type === 'hit' && e.fx.skill === 'Disarm' && e.fx.by === 'a0') disarmCasts++;
    }
    disarmLogs += eventsMatching(res, /Disarm guts/).length;
  }
  assert.ok(disarmCasts >= 1, 'no Disarm casts found');
  assert.ok(disarmLogs <= disarmCasts, `Disarm without the Dagger-axe arm disarmed multiple enemies (${disarmLogs} logs / ${disarmCasts} casts)`);
});

test('3.14 Wood Shield gives the ally the same shield once (no doubled +5%)', () => {
  let checked = 0;
  for (let s = 1; s <= 60 && checked < 2; s++) {
    const res = runSeededTeam(s,
      [makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield' }), makeSetup('longspearman')],
      [makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
    for (const e of res.events) {
      if (e.unit === 'a0' && /raises shields on itself and/.test(e.text)) {
        assert.equal(e.units.a1.shield, e.units.a0.shield, `seed ${s} r${e.r}: ally shield ${e.units.a1.shield} != caster shield ${e.units.a0.shield}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 1, 'no Wood Shield ally cast found in 60 seeds');
});

test('3.15 Leap Slash targets the lowest absolute HP enemy within 5 tiles (override lock)', () => {
  let casts = 0;
  for (let s = 1; s <= 200; s++) {
    const res = runSeededTeam(s,
      [makeSetup('sword-cavalry'), makeSetup('longspearman')],
      [makeSetup('long-swordsman'), makeSetup('longbowman')]);
    res.events.forEach((e, i) => {
      if (i === 0 || !(e.fx && e.fx.type === 'hit' && e.fx.skill === 'Leap Slash' && e.fx.by === 'a0')) return;
      const prev = res.events[i - 1];
      const cand = ['b0', 'b1'].filter((k) => prev.units[k].hp > 0 && D(prev.pos[k], prev.pos.a0) <= 5);
      if (cand.length < 2) return;
      casts++;
      const hp = Object.fromEntries(cand.map((k) => [k, prev.units[k].hp]));
      const minHp = Math.min(...cand.map((k) => hp[k]));
      assert.equal(hp[e.fx.on], minHp,
        `seed ${s} r${e.r}: Leap Slash hit ${e.fx.on} (${hp[e.fx.on]} HP) but lowest absolute HP is ${minHp}`);
    });
  }
  assert.ok(casts >= 5, `expected several Leap Slash casts with two living enemies in range, got ${casts}`);
});

test('3.16 Jade Pendant shield and skill guard expire after 10 rounds', () => {
  let fades = 0;
  for (let s = 1; s <= 12 && fades < 2; s++) {
    /* two durable tanks keep the battle alive past round 10 so the 10-round shield can fade */
    const res = runSeededTeam(s,
      [makeSetup('heavy-shield-soldier', { effects: ['Jade Pendant', '', '', ''] }), makeSetup('improved-crossbowman')],
      [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
    for (const e of res.events) {
      if (/shield fades after 10 rounds/.test(e.text)) {
        fades++;
        assert.equal(e.r, 10, `seed ${s}: Jade Pendant shield should fade at round 10, faded at r${e.r}`);
      }
      if (e.fx && e.fx.type === 'guard' && e.r >= 10) {
        assert.fail(`seed ${s} r${e.r}: Jade Pendant skill guard still active after 10 rounds`);
      }
    }
  }
  assert.ok(fades >= 1, 'no Jade Pendant 10-round expiry seen in 12 seeds');
});

test('3.24 Army Flag does not stack with same-team flags; one per tile, accurate note', () => {
  let notes = 0;
  for (let s = 1; s <= 30; s++) {
    const res = runSeededTeam(s,
      [makeSetup('longbowman', { effects: ['Army Flag', '', '', ''] }), makeSetup('improved-crossbowman', { effects: ['Army Flag', '', '', ''] })],
      [makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
    for (const e of res.events) {
      for (const m of e.text.matchAll(/Army Flag ×([0-9.]+)/g)) {
        notes++;
        assert.ok(['1.2', '0.8', '0.96'].includes(m[1]), `seed ${s}: unexpected Army Flag multiplier ×${m[1]}`);
      }
      const drops = e.text.match(/dropped the Army Flag/g);
      if (drops) assert.equal(drops.length, 1);
    }
  }
  assert.ok(notes >= 1, 'no Army Flag multiplier notes seen');
});

test('3.26 Two-handed Sword bleed heal comes from its own Whirlwind bleed within 2 tiles', () => {
  let heals = 0;
  for (let s = 1; s <= 60; s++) {
    const res = runSeeded1v1(s,
      makeSetup('long-swordsman', { exclusive: 'Two-handed Sword' }),
      makeSetup('longbowman', { effects: ['Wine Gourd', '', '', ''] }));
    res.events.forEach((e, i) => {
      if (!/Two-handed Sword drinks/.test(e.text)) return;
      heals++;
      const prev = res.events[i - 1];
      assert.ok(prev && prev.fx && prev.fx.type === 'dot' && prev.fx.label === 'BLEED', `seed ${s}: Two-handed Sword heal not preceded by its bleed tick`);
      const healer = e.unit, bleeding = prev.fx.on;
      assert.equal(res.fighters[healer].troop.id, 'long-swordsman');
      assert.equal(res.fighters[healer].exclusive && res.fighters[healer].exclusive.fxName, 'Whirlwind');
      assert.ok(D(e.pos[healer], e.pos[bleeding]) <= 2, `seed ${s} r${e.r}: bleed heal from farther than 2 tiles`);
    });
  }
  assert.ok(heals >= 1, 'no Two-handed Sword bleed heal observed in 60 seeds');
});

test('3.25 Dual Axe refunds floor(rageMax/2) for odd rage pools', () => {
  let casts = 0, refunded = 0;
  for (let s = 1; s <= 60; s++) {
    const res = runSeeded1v1(s, makeSetup('saber-shield-soldier', { effects: ['Dual Axe', '', '', ''] }), makeSetup('longspearman'));
    for (const e of res.events) {
      /* Saber&Shield Soldier's only active is Shield (a self-buff, logged as kind 'skill' with a shield fx) */
      if (e.unit === 'a0' && e.k === 'skill' && e.fx && e.fx.type === 'shield') {
        casts++;
        assert.ok(e.units.a0.rage === 0 || e.units.a0.rage === 7, `seed ${s} r${e.r}: Dual Axe refund ${e.units.a0.rage} (expected 0 or floor(15/2)=7)`);
        if (e.units.a0.rage === 7) refunded++;
      }
    }
  }
  assert.ok(casts >= 1, 'no Saber&Shield casts found');
  assert.ok(refunded >= 1, 'no 7-rage Dual Axe refund observed in 60 seeds');
});

test('3.27 Heavy Shield stance bonus only counts actual adjacent enemies (-60% with one)', () => {
  let logs = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeeded1v1(s, makeSetup('heavy-shield-soldier', { exclusive: 'Heavy Shield' }), makeSetup('longspearman'));
    for (const e of res.events) {
      if (/locks into Shield Stance/.test(e.text)) {
        logs++;
        assert.ok(/damage taken\s*[\u2212-]60%/.test(e.text), `seed ${s} r${e.r}: expected -60% stance with one adjacent enemy (${e.text.slice(0, 80)})`);
      }
    }
  }
  assert.ok(logs >= 1, 'no Shield Stance cast found');
});

test('3.11 Ring of Burning Heart ticks on its own and splashes 60% ATK within 1 tile', () => {
  let ticks = 0, splashes = 0;
  for (let s = 1; s <= 80; s++) {
    const res = runSeededTeam(s,
      [makeSetup('long-swordsman', { effects: ['Ring of Burning Heart', '', '', ''] }), makeSetup('longspearman')],
      [makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
    ticks += eventsMatching(res, /Burning Heart damage/).length;
    splashes += eventsMatching(res, /Burning Heart splashes/).length;
    assert.deepEqual(eventProblems(res), [], `seed ${s}: invariants`);
  }
  assert.ok(ticks >= 1, 'no Burning Heart ticks observed');
  assert.ok(splashes >= 1, 'no Burning Heart splash observed');
});

test('3.12 Fire Arrow follows target priority within 7 tiles but skips the same/burning enemy when another target is in range', () => {
  const RANK = { Shieldman: 1, Cavalry: 2, Spearman: 3, Bowman: 4 };
  let casts = 0, repeatsAllowed = 0, avoided = 0;
  for (let s = 1; s <= 20; s++) {
    const res = runSeededTeam(s,
      [makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier'), makeSetup('longspearman')],
      [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
    let prev = null, last = null;
    for (const e of res.events) {
      if (e.fx && e.fx.by === 'a0' && e.fx.skill === 'Fire Arrow' &&
          ['hit', 'dodge', 'parry', 'block', 'guard'].includes(e.fx.type)) {
        const cand = ['b0', 'b1', 'b2'].filter((k) => prev.units[k].hp > 0 && D(prev.pos[k], prev.pos.a0) <= 7);
        const fresh = cand.filter((k) => !(prev.units[k].burn > 0) && k !== last);
        const pool = fresh.length ? fresh : cand;
        const priority = (list) => list.slice().sort((x, y) =>
          (RANK[res.fighters[x].cls] - RANK[res.fighters[y].cls]) || (res.fighters[x].idx - res.fighters[y].idx))[0];
        const expected = priority(pool);
        const rawPriority = priority(cand);
        casts++;
        assert.equal(e.fx.on, expected, `seed ${s} r${e.r}: Fire Arrow targeted ${e.fx.on}, expected ${expected}`);
        if (!fresh.length) repeatsAllowed++;
        if (expected !== rawPriority) avoided++;
        last = e.fx.on;
      }
      prev = e;
    }
  }
  assert.ok(casts >= 10, `expected Fire Arrow casts, got ${casts}`);
  assert.ok(avoided >= 3, `expected Fire Arrow to avoid a burning/same target, got ${avoided}`);
  /* only one enemy in range: Fire Arrow keeps firing at it */
  let soloCasts = 0;
  for (let s = 1; s <= 10; s++) {
    const res = runSeeded1v1(s, makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier'));
    for (const e of res.events) {
      if (e.fx && e.fx.by === 'a0' && e.fx.skill === 'Fire Arrow' &&
          ['hit', 'dodge', 'parry', 'block', 'guard'].includes(e.fx.type)) soloCasts++;
    }
  }
  assert.ok(soloCasts >= 2, `Fire Arrow should still fire at the only enemy in range, got ${soloCasts} casts`);
});

test('3.12 Prairie Fire triggers when two Fire Bowmen burn different enemies', () => {
  let fires = 0;
  for (let s = 1; s <= 6 && !fires; s++) {
    const res = runSeededTeam(s,
      [makeSetup('fire-bowman', { exclusive: 'Bow of Fire' }), makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier')],
      [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
    fires += eventsMatching(res, /Prairie Fire/).length;
  }
  assert.ok(fires >= 1, 'Prairie Fire never triggered across 6 seeds of double Fire Bowman');
});

test('3.23 Steady Attack keeps the post-kill max-roll charge after its first 3 charges', () => {
  let checked = 0;
  for (let s = 1; s <= 300 && checked < 2; s++) {
    const res = runSeededTeam(s,
      [makeSetup('modao-soldier', { exclusive: 'Modao Saber' }), makeSetup('longspearman')],
      [makeSetup('toxibowman'), makeSetup('longbowman')]);
    /* an attack by a0 after a kill should still have the 'Steady Attack: max roll' note past the 3 free charges */
    let a0Hits = 0;
    for (const e of res.events) {
      if (!(e.fx && e.fx.type === 'hit' && e.fx.by === 'a0')) continue;
      a0Hits++;
      if (res.events.indexOf(e) > 0 && a0Hits > 3 && /Steady Attack: max roll/.test(e.text)) { checked++; break; }
    }
  }
  assert.ok(checked >= 1, 'no post-charge Steady Attack max-roll kill charge observed (may require a kill during the first 3 attacks)');
});

test('3.x table: every common item and exclusive fxName is referenced in battle.js', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../public/js/battle.js', import.meta.url), 'utf8');
  for (const c of COMMON) assert.ok(src.includes(`'${c.name}'`), `common item ${c.name} not referenced in battle.js`);
  for (const x of EXCLUSIVES) assert.ok(src.includes(`'${x.fxName}'`), `exclusive fxName ${x.fxName} not referenced in battle.js`);
  assert.equal(TROOPS.length, 24);
});

test('3.x event invariants hold across random 2v2 battles with all changes', () => {
  let battles = 0;
  for (let s = 1; s <= 60; s++) {
    const res = runSeededTeam(s * 37 + 11,
      [makeSetup('long-swordsman', { effects: ['Crescent Blade', 'Ring of Burning Heart', 'Circle Blade', 'Leech Sword'] }), makeSetup('toxibowman', { exclusive: armFor('Agony'), effects: ['Blinding Pendant', '', '', ''] })],
      [makeSetup('heavy-shield-soldier', { effects: ['Lamellar Cuirass', 'Battle Axe', 'Mirror Armor', 'Army Flag'] }), makeSetup('axe-cavalry', { effects: ['Golden Axe', 'Silver Serpent Whip', 'Crit Blade', 'Darts'] })]);
    assert.deepEqual(eventProblems(res), [], `seed ${s} ${res.events.length} events`);
    battles++;
  }
  assert.equal(battles, 60);
});

test('3.31 Wood Shield only freezes Rage for its own Shield skill, not ally shields (Jade Pendant)', () => {
  let incChecked = 0, frozenChecked = 0;
  for (let s = 1; s <= 15; s++) {
    const res = runSeededTeam(s,
      [makeSetup('heavy-shield-soldier', { effects: ['Jade Pendant', '', '', ''] }), makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield' })],
      [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
    const castIdx = res.events.findIndex((e) => e.unit === 'a1' && /raises (shields|a shield)/.test(e.text));
    assert.ok(castIdx >= 0, `seed ${s}: Wood Shield Saber never cast Shield`);
    assert.ok(res.events[castIdx].r <= 10, `seed ${s}: first Shield cast at round ${res.events[castIdx].r} (expected <= 10 — the Jade Pendant ally shield must not freeze Rage)`);
    /* before the cast the Jade Pendant shield (not the Shield skill) is up: basics must build Rage */
    let inc = 0;
    for (let i = 1; i < castIdx; i++) {
      const e = res.events[i], prev = res.events[i - 1];
      if (!(e.k === 'basic' && e.unit === 'a1')) continue;
      if (!(e.units.a1.shield > 0)) continue;
      assert.ok(e.units.a1.rage > prev.units.a1.rage, `seed ${s} r${e.r}: a1 basic while Jade-shielded did not raise Rage (${prev.units.a1.rage} -> ${e.units.a1.rage})`);
      inc++; incChecked++;
    }
    assert.ok(inc >= 1, `seed ${s}: no a1 basic attack while the Jade shield was up before its Shield cast`);
    /* after the cast the skill's own shield still freezes Rage while it holds */
    let expired = false;
    for (let i = castIdx + 1; i < res.events.length; i++) {
      const e = res.events[i], prev = res.events[i - 1];
      if (/shield fades after/.test(e.text)) { expired = true; continue; }
      if (expired) continue;
      if (!(e.k === 'basic' && e.unit === 'a1')) continue;
      if (!(e.units.a1.shield > 0)) continue;
      assert.ok(e.units.a1.rage <= prev.units.a1.rage, `seed ${s} r${e.r}: a1 basic while its own Shield held raised Rage (${prev.units.a1.rage} -> ${e.units.a1.rage})`);
      frozenChecked++;
    }
  }
  assert.ok(incChecked >= 1, 'no Jade-shielded basic Rage gain observed');
  assert.ok(frozenChecked >= 1, 'no post-cast frozen-Rage basic observed');
});

test('3.32 Guardian Sword shields for 80% of damage dealt, never overkill', () => {
  const lineups = [
    ['stacks 100 vs Heavy Shield', makeSetup('sword-shield-soldier', { exclusive: 'Sword&Shield', stacks: 100 }), makeSetup('heavy-shield-soldier')],
    ['Longyuan/Crescent/Crit vs Heavy Shield', makeSetup('sword-shield-soldier', { exclusive: 'Sword&Shield', effects: ['Longyuan Sword', 'Crescent Blade', 'Crit Blade', ''] }), makeSetup('heavy-shield-soldier')]
  ];
  for (const [label, setupA, setupB] of lineups) {
    let checked = 0, kills = 0;
    for (let s = 1; s <= 15; s++) {
      const res = runSeeded1v1(s, setupA, setupB);
      for (let i = 1; i < res.events.length; i++) {
        const e = res.events[i];
        if (!/Guardian Sword grants a shield/.test(e.text)) continue;
        let hit = null;
        for (let j = i - 1; j >= 0; j--) {
          const h = res.events[j];
          if (h.fx && h.fx.type === 'hit' && h.fx.by === e.unit && h.fx.skill === 'Guardian Sword') { hit = h; break; }
          if (h.r < e.r - 1) break;
        }
        assert.ok(hit, `seed ${s} r${e.r}: Guardian Sword shield log without a paired hit [${label}]`);
        const prev = res.events[i - 1];
        const delta = e.units[e.unit].shield - prev.units[e.unit].shield;
        const bound = Math.ceil(hit.fx.dmg * 0.8);
        assert.ok(delta <= bound, `seed ${s} r${e.r}: Guardian Sword shield +${delta} exceeds 80% of ${hit.fx.dmg} dmg dealt (killed=${hit.fx.killed}, max ${bound}) [${label}]`);
        checked++;
        if (hit.fx.killed) kills++;
      }
    }
    assert.ok(checked >= 1, `no Guardian Sword casts found [${label}]`);
    assert.ok(kills >= 1, `no lethal Guardian Sword cast exercised the overkill path [${label}]`);
  }
});

test('3.46 Saber&Shield ally shield targets the lowest absolute HP ally (E14)', () => {
  /* Longbowman 128/128 is the lowest absolute HP ally,
     even though Heavy Shield 833/895 is the lowest HP%. */
  const shield = runSeededTeam(1,
    [makeSetup('saber-shield-soldier'), makeSetup('longbowman'), makeSetup('heavy-shield-soldier')],
    [makeSetup('long-swordsman'), makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
  assert.deepEqual(eventProblems(shield), []);
  const castIdx = shield.events.findIndex((e) => e.unit === 'a0' && /raises shields on itself and/.test(e.text));
  assert.ok(castIdx > 0);
  const cast = shield.events[castIdx], castPre = shield.events[castIdx - 1];
  assert.equal(cast.r, 4);
  assert.match(cast.text, /raises shields on itself and Longbowman for 3 rounds/);
  assert.equal(cast.units.a1.shield - castPre.units.a1.shield, 80, 'Longbowman a1 receives the ally shield');
  assert.equal(cast.units.a2.shield - castPre.units.a2.shield, 0, 'Heavy Shield a2 does not');
});

test('3.47 Cureblade ally heal targets the lowest absolute HP ally (E14)', () => {
  /* at r5 Longbowman has 112/128 HP vs Heavy Shield 771/895: absolute HP picks Longbowman.
     pre-fix HP% picked Heavy Shield (771/895 < 112/128). */
  const cure = runSeededTeam(1,
    [makeSetup('long-swordsman', { effects: ['Cureblade', '', '', ''] }), makeSetup('longbowman'), makeSetup('heavy-shield-soldier')],
    [makeSetup('long-swordsman'), makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
  assert.deepEqual(eventProblems(cure), []);
  const cureR5 = cure.events.filter((e) => e.r === 5 && /Cureblade \(from Long Swordsman\)/.test(e.text));
  assert.equal(cureR5.length, 1);
  assert.match(cureR5[0].text, /^Longbowman recovers 7 HP \(Cureblade \(from Long Swordsman\)\)\.$/);
  const curePre = cure.events[cure.events.indexOf(cureR5[0]) - 1];
  assert.ok(curePre.units.a1.hp < curePre.units.a2.hp, 'Longbowman has the lower absolute HP at r5');
});

test('3.48 Inspire picks the ally with the fewest active buffs, then lowest absolute HP (E14)', () => {
  /* at r7 Heavy Shield (661/895, 1 active stance buff) has the lower HP% while Longbowman
     (99/128, 0 buffs) has the lower absolute HP; data says lowest buffs, so Longbowman is chosen. */
  const insp = runSeededTeam(1,
    [makeSetup('hunter'), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')],
    [makeSetup('long-swordsman'), makeSetup('long-swordsman'), makeSetup('long-swordsman')]);
  assert.deepEqual(eventProblems(insp), []);
  const inspR2 = insp.events.find((e) => e.unit === 'a0' && e.r === 2 && /Hunter Inspires itself and /.test(e.text));
  assert.ok(inspR2);
  assert.match(inspR2.text, /Hunter Inspires itself and Longbowman — ATK \+15% for 3 rounds\./);
  const inspR7Idx = insp.events.findIndex((e) => e.unit === 'a0' && e.r === 7 && /Hunter Inspires itself and /.test(e.text));
  assert.ok(inspR7Idx > 0);
  const inspR7 = insp.events[inspR7Idx], inspPre = insp.events[inspR7Idx - 1];
  assert.match(inspR7.text, /Hunter Inspires itself and Longbowman — ATK \+15% for 3 rounds\./);
  assert.ok(inspPre.units.a1.stance > 0, 'Heavy Shield has an active stance buff');
  assert.equal(inspPre.units.a2.stance, 0);
  assert.ok(inspPre.units.a1.hp > inspPre.units.a2.hp);
  assert.ok(inspPre.units.a1.hp / inspPre.units.a1.hpMax < inspPre.units.a2.hp / inspPre.units.a2.hpMax,
    'the buffed ally has the lower HP% - fewest buffs must win');
});

test('3.49 a dodged attack does not consume Charge block (E15)', () => {
  const res = runSeeded1v1(1,
    makeSetup('spear-shield-soldier', { exclusive: 'Long Spear', effects: ['Dodge Boots', '', '', ''] }),
    makeSetup('heavy-shield-soldier'));
  assert.deepEqual(eventProblems(res), []);
  const dodge17 = res.events.find((e) => e.r === 17 && e.fx && e.fx.type === 'dodge' && e.fx.on === 'a0');
  assert.ok(dodge17, 'a0 dodges the r17 attack');
  assert.equal(dodge17.units.a0.block, 1, 'dodge must not consume the Charge block');
  assert.ok(!res.events.some((e) => e.r === 17 && e.fx && e.fx.type === 'block' && e.fx.on === 'a0'), 'r17 is a dodge, not a block');
  const block18 = res.events.find((e) => e.r === 18 && e.fx && e.fx.type === 'block' && e.fx.on === 'a0');
  assert.ok(block18, 'the block is still spent on the next landed attack (r18)');
  assert.equal(block18.units.a0.block, 0);
});

test('3.50 Jade Pendant guard reaches each ally within 3 tiles (two guards in 3v3) (E16)', () => {
  const res = runSeededTeam(1,
    [makeSetup('heavy-shield-soldier', { effects: ['Jade Pendant', '', '', ''] }), makeSetup('hammer-shield-soldier', { effects: ['Jade Pendant', '', '', ''] }), makeSetup('crossbowman')],
    [makeSetup('longbowman', { effects: ['Dodge Boots', '', '', ''] }), makeSetup('crossbowman'), makeSetup('heavy-shield-soldier')]);
  assert.deepEqual(eventProblems(res), []);
  const guards = res.events.filter((e) => e.fx && e.fx.type === 'guard' && e.fx.on === 'a2');
  assert.equal(guards.length, 2, 'Crossbowman a2 should be guarded twice');
  assert.deepEqual(guards.map((e) => e.r), [3, 8]);
  for (const g of guards) assert.match(g.text, /Jade Pendant guard absorbs the active skill/);
});

test('3.51 Golden Axe shield-strike budget resets after Collide shatters the shield (E18)', () => {
  const res = runSeededTeam(1,
    [makeSetup('heavy-cavalry')],
    [makeSetup('longbowman', { effects: ['Golden Axe', '', '', ''] }), makeSetup('hunter')]);
  assert.deepEqual(eventProblems(res), []);
  const shatterIdx = res.events.findIndex((e) => e.r === 5 && /Collide shatters .* shield/.test(e.text));
  assert.ok(shatterIdx > 0, 'Collide shatters b0 shield in r5');
  assert.equal(res.events[shatterIdx].fx.label, 'SHIELD BROKEN');
  const hitIdx = res.events.findIndex((e, i) => i > shatterIdx && e.r === 5 && e.unit === 'b0' && e.fx && e.fx.type === 'hit' && /Golden Axe shield-strike/.test(e.text));
  assert.ok(hitIdx > 0, 'b0 attacks again in r5 after the shatter');
  const hit = res.events[hitIdx], pre = res.events[hitIdx - 1];
  assert.equal(pre.units.b0.shield, 0);
  assert.match(hit.text, /Golden Axe shield-strike \+78 shield/);
  assert.equal(hit.units.b0.shield - pre.units.b0.shield, 78);
});

test('3.52 active skills stay at their grid range even when Meteor Hammer extends ATK Range (E19)', () => {
  const res = runSeeded1v1(1,
    makeSetup('dagger-axe-soldier', { effects: ['Meteor Hammer', '', '', ''] }),
    makeSetup('improved-crossbowman'));
  assert.deepEqual(eventProblems(res), []);
  const hits = res.events.filter((e) => e.fx && e.fx.skill === 'Disarm' && e.fx.type === 'hit');
  assert.ok(hits.length >= 1, 'Disarm expected');
  for (const h of hits) {
    const d = D(h.pos[h.fx.by], h.pos[h.fx.on]);
    assert.ok(d <= 2, `r${h.r}: Disarm is range 2, cast at distance ${d}`);
  }
  assert.equal(hits[0].r, 5);
  assert.equal(D(hits[0].pos[hits[0].fx.by], hits[0].pos[hits[0].fx.on]), 2);
});

test('3.53 Lancer Project counts all living allies and follows the data bonus (E28)', () => {
  const res = runSeededTeam(1,
    [makeSetup('lancer', { exclusive: 'Lance' }), makeSetup('heavy-shield-soldier'), makeSetup('longbowman')],
    [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
  assert.deepEqual(eventProblems(res), []);
  const proj = res.events.filter((e) => e.fx && e.fx.skill === 'Project' && e.fx.type === 'hit' && e.fx.by === 'a0');
  assert.ok(proj.length >= 5);
  const first = proj[0];
  assert.equal(first.r, 5);
  assert.match(first.text, /Project \(\+12 from 2 allies nearby\): 55 dmg \+ 12 true/);
  assert.equal(first.fx.dmg, 67);
  const pre = res.events[res.events.indexOf(first) - 1];
  assert.equal(pre.units[first.fx.on].hp - first.units[first.fx.on].hp, 67);
  const later = proj.find((e) => e.r === 23);
  assert.ok(later);
  assert.match(later.text, /Project \(\+6 from 1 ally nearby\)/);
  for (const p of proj) {
    const m = /Project \(\+(\d+) from (\d+) all(?:y|ies) nearby\)/.exec(p.text);
    assert.ok(m, `unexpected Project text: ${p.text}`);
    const livingAllies = ['a1', 'a2'].filter((k) => p.units[k] && p.units[k].hp > 0).length;
    assert.equal(+m[2], livingAllies, `r${p.r}: Project ally count equals living allies`);
    assert.equal(+m[1], Math.min(40, 6 * livingAllies), `r${p.r}: Project bonus`);
  }
});

test('3.33 a dead Ring of Burning Heart holder stops splashing', () => {
  let splashes = 0, deadHolders = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeededTeam(s,
      [makeSetup('axe-shield-soldier', { effects: ['Ring of Burning Heart', '', '', ''] }), makeSetup('toxibowman'), makeSetup('toxibowman')],
      [makeSetup('dagger-axe-soldier'), makeSetup('dagger-axe-soldier'), makeSetup('dagger-axe-soldier')]);
    let ignited = false, diedAfterIgnite = false;
    res.events.forEach((e, i) => {
      if (/Burning Heart ignites/.test(e.text) && e.fx && e.fx.by === 'a0') ignited = true;
      if (ignited && e.units.a0.hp <= 0) diedAfterIgnite = true;
      if (/Burning Heart splashes/.test(e.text)) {
        splashes++;
        const prev = res.events[i - 1];
        assert.ok(prev && prev.units[e.unit] && prev.units[e.unit].hp > 0,
          `seed ${s} r${e.r}: ${e.unit} splashed Burning Heart at ${prev && prev.units[e.unit] ? prev.units[e.unit].hp : '?'} HP (${e.text.slice(0, 80)})`);
      }
    });
    if (diedAfterIgnite) deadHolders++;
  }
  assert.ok(deadHolders >= 3, `expected the Burning Heart holder to die after igniting in >= 3 battles, got ${deadHolders}`);
  assert.ok(splashes >= 1, 'no Burning Heart splash observed across 40 seeds');
});
