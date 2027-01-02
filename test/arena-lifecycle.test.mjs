/* test/arena-lifecycle.test.mjs — Phase 1 regression tests:
   death handling, integral HP, dead-attacker guard, turn-based durations,
   shield expiry, Battle Axe / Copper Shield timing, Draw, destruction/flag,
   IDLE_1V1 cleanup, and D1 (Rage on a dodged basic attack).
   1.11–1.13: 2027-01-02 audit fixes E2/E3/E4 (thorns-killed attacker applies no skill
   riders; roundStart stops after a lethal DoT; creditDot triggers afterHpLoss at the
   HP-loss moment, logged after the tick line so the crossing stays visible).
   Plan: ARENA-FIX-PLAN.md (Phase 1). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  battle, seed, makeSetup, runSeeded1v1, runSeededTeam, TROOPS, EXCLUSIVES,
  eventProblems, eventsMatching, mulberry32, randomSetup
} from './helpers/probe.mjs';

const D = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const unitKeys = (res) => Object.keys(res.units);
const intSnapshots = (res) => res.events.every((e) => unitKeys(res).every((k) => {
  const u = e.units[k];
  return u && Number.isInteger(u.hp) && u.hp >= 0;
}));
/* units whose previous snapshot was 0 HP must not take an attack action afterwards
   (status/summary logs such as "is stunned by the bash" are not attacks) */
function deadActorEvents(res) {
  const bad = [];
  for (let i = 1; i < res.events.length; i++) {
    const e = res.events[i], p = res.events[i - 1];
    const isAttack = e.k === 'basic' || e.k === 'crit' || (e.k === 'skill' && e.fx && e.fx.type === 'hit');
    if (!e.unit || !isAttack) continue;
    if (p.units[e.unit] && p.units[e.unit].hp === 0) bad.push(`#${i} r${e.r} ${e.unit} ${e.text.slice(0, 80)}`);
  }
  return bad;
}
function healOnDeadEvents(res) {
  const bad = [];
  for (let i = 1; i < res.events.length; i++) {
    const e = res.events[i], p = res.events[i - 1];
    if (e.k !== 'heal') continue;
    if (p.units[e.unit] && p.units[e.unit].hp === 0) bad.push(`#${i} r${e.r} ${e.unit} ${e.text.slice(0, 80)}`);
  }
  return bad;
}

test('1.1 round-start DoT deaths never revive or get healed', () => {
  const a = makeSetup('long-swordsman', { exclusive: 'Two-handed Sword', effects: ['Helmet of Calmness', 'Battle Axe', 'Cureblade', 'Pure Gold Shield'] });
  const b = makeSetup('bow-cavalry', { exclusive: 'Recurve Bow', effects: ['Circle Blade', 'Helmet of Calmness', 'Thousand Tempered Blade', 'Pure Gold Shield'] });
  const res = runSeeded1v1(12446404, a, b);
  assert.deepEqual(eventProblems(res), []);
  assert.equal(intSnapshots(res), true);
  assert.deepEqual(deadActorEvents(res), []);
  assert.deepEqual(healOnDeadEvents(res), []);
});

test('1.2 HP is integral and ghost units never act', () => {
  const a = makeSetup('modao-soldier', { exclusive: 'Modao Saber', effects: ['Lamellar Cuirass', 'Time Flag', 'Dual Axe', 'Circle Blade'] });
  const b = makeSetup('twin-spearman', { exclusive: 'Double Halberds', effects: ['Hourglass', 'Leech Sword', 'Hook Swords', 'Darts'] });
  const res = runSeeded1v1(103101234, a, b);
  assert.equal(intSnapshots(res), true, 'pinned seed has non-integer HP');
  assert.deepEqual(deadActorEvents(res), []);

  const rand = mulberry32(0x51F7);
  for (let i = 0; i < 60; i++) {
    const A = randomSetup(rand), B = randomSetup(rand);
    const r = runSeeded1v1(0x710000 + i, A, B);
    assert.deepEqual(eventProblems(r), [], `fuzz#${i}`);
    assert.equal(intSnapshots(r), true, `fuzz#${i} non-integer HP ${JSON.stringify({ A, B })}`);
    assert.deepEqual(deadActorEvents(r), [], `fuzz#${i} dead actor ${JSON.stringify({ A, B })}`);
  }
});

test('1.3 a dead attacker stops multi-hit skills (thorns) and never attacks after death', () => {
  const a = makeSetup('long-swordsman', { exclusive: 'Two-handed Sword', effects: ['Lethal Umbrella', 'DMG Reflection Armor', 'Hook Swords', 'Army Flag'] });
  const b = makeSetup('crossbowman', { exclusive: 'Crossbow', effects: ['Meteor Hammer', 'Mace', '', ''] });
  /* seed-scan (RNG-order independent): find a battle where thorns kill the attacker */
  const lethalIn = (r) => r.events.some((e) => e.fx && e.fx.type === 'dot' && e.fx.label === 'THORNS' && e.units[e.fx.on].hp <= 0);
  let picked = null, pickedSeed = 0;
  for (let s = 1; s <= 200 && !picked; s++) {
    const r = runSeeded1v1(s, a, b);
    if (lethalIn(r)) { picked = r; pickedSeed = s; }
  }
  assert.ok(picked, 'no lethal thorns proc found in 200 seeds for the thorns setup');
  const res = picked;
  assert.deepEqual(deadActorEvents(res), [], `lethal thorns seed ${pickedSeed}`);
  /* every lethal thorns proc: the dead attacker has no later attack hit event */
  res.events.forEach((e, i) => {
    if (!(e.fx && e.fx.type === 'dot' && e.fx.label === 'THORNS')) return;
    const victim = e.fx.on;
    if (e.units[victim].hp <= 0) {
      const later = res.events.slice(i + 1).filter((x) => x.unit === victim && (x.k === 'basic' || x.k === 'crit' || (x.k === 'skill' && x.fx && x.fx.type === 'hit')));
      assert.equal(later.length, 0, `seed ${pickedSeed}: lethal thorns at #${i} r${e.r}: dead ${victim} attacked later: ${later.map((x) => x.text.slice(0, 60)).join(' | ')}`);
    }
  });

  const rand = mulberry32(0x7A0C);
  for (let i = 0; i < 120; i++) {
    const A = randomSetup(rand);
    const B = { ...randomSetup(rand), effects: ['DMG Reflection Armor', '', '', ''] };
    const r = runSeeded1v1(0x720000 + i, A, B);
    assert.deepEqual(deadActorEvents(r), [], `thorns fuzz#${i} ${JSON.stringify({ A, B })}`);
  }
});

test('1.5 timed shields last exactly 3 rounds (cast R -> fades at start of R+3)', () => {
  const res = runSeeded1v1(1, makeSetup('saber-shield-soldier', { exclusive: 'Wood Shield' }), makeSetup('heavy-shield-soldier'));
  const casts = eventsMatching(res, /raises a shield/).filter((e) => e.unit === 'a0').map((e) => e.r);
  const fades = eventsMatching(res, /shield fades after 3 rounds/).filter((e) => e.unit === 'a0').map((e) => e.r);
  assert.ok(casts.length >= 2 && fades.length >= 2, `expected several shield cycles, got casts ${casts} fades ${fades}`);
  for (let i = 0; i < fades.length; i++) {
    assert.equal(fades[i], casts[i] + 3, `cast r${casts[i]} should fade at r${casts[i] + 3}, faded at r${fades[i]}`);
  }
});

test('1.4 Inspire buffs the caster for the next 3 attacks, then expires', () => {
  const res = runSeeded1v1(3, makeSetup('hunter'), makeSetup('heavy-shield-soldier'));
  const casts = eventsMatching(res, /Hunter Inspires itself/).map((e) => e.r);
  assert.ok(casts.length >= 3, `expected several Inspire casts, got ${casts}`);
  const attacks = res.events.filter((e) => e.unit === 'a0' && ['basic', 'crit'].includes(e.k));
  casts.forEach((R, ci) => {
    const nextCast = casts[ci + 1] ?? Infinity;
    const next = attacks.filter((e) => e.r > R && e.r < nextCast).slice(0, 4);
    assert.ok(next.length >= 3, `not enough attacks after Inspire in round ${R}`);
    for (let k = 0; k < 3; k++) {
      assert.equal(next[k].units.a0.atk, 14, `Inspire r${R}: attack ${k + 1} at r${next[k].r} should be buffed (ATK 14)`);
    }
    if (next.length === 4) assert.equal(next[3].units.a0.atk, 12, `Inspire r${R}: 4th attack at r${next[3].r} should be back to base ATK 12`);
  });
});

test('1.4 Earthshaker silence blocks exactly 2 victim turns on both sides', () => {
  for (const [label, a, b] of [
    ['Red Hammer', makeSetup('hammer-shield-soldier'), makeSetup('long-swordsman')],
    ['Blue Hammer', makeSetup('long-swordsman'), makeSetup('hammer-shield-soldier')]
  ]) {
    let checked = 0;
    for (let sd = 1; sd <= 40 && checked < 2; sd++) {
      const res = runSeeded1v1(sd, a, b);
      const i = res.events.findIndex((e) => /is silenced for 2 rounds/.test(e.text));
      if (i < 0) continue;
      const victim = res.events[i].fx.on;
      const own = [];
      for (let j = i + 1; j < res.events.length; j++) {
        const e = res.events[j];
        if (e.unit === victim && ['basic', 'crit', 'skill'].includes(e.k)) own.push({ j, e, prev: res.events[j - 1] });
      }
      assert.ok(own.length >= 3, `${label} seed ${sd}: victim has fewer than 3 turns after silence`);
      for (let k = 0; k < 2; k++) {
        const { e, prev } = own[k];
        assert.notEqual(e.k, 'skill', `${label} seed ${sd}: silenced victim cast a skill at r${e.r} (turn ${k + 1})`);
        assert.equal(e.units[victim].rage, prev.units[victim].rage, `${label} seed ${sd}: silenced victim gained Rage at r${e.r} (turn ${k + 1})`);
      }
      const third = own[2];
      assert.ok(third.e.k === 'skill' || third.e.units[victim].rage > third.prev.units[victim].rage, `${label} seed ${sd}: victim still blocked on its 3rd turn (r${third.e.r})`);
      checked++;
    }
    assert.ok(checked >= 2, `${label}: no Earthshaker silence found in 40 seeds`);
  }
});

test('1.7 Draw makes Improved Crossbowman reload between shots', () => {
  const res = runSeeded1v1(1, makeSetup('improved-crossbowman'), makeSetup('heavy-shield-soldier'));
  assert.equal(res.fighters.a0.drawReload, true);
  const attacks = res.events.filter((e) => e.unit === 'a0' && ['basic', 'crit'].includes(e.k)).map((e) => e.r);
  const reloads = eventsMatching(res, /spends the round reloading \(Draw\)/).filter((e) => e.unit === 'a0').map((e) => e.r);
  assert.ok(attacks.length >= 4, `expected several shots, got ${attacks}`);
  for (let k = 1; k < attacks.length; k++) assert.ok(attacks[k] >= attacks[k - 1] + 2, `shots in consecutive rounds ${attacks[k - 1]}, ${attacks[k]}`);
  for (const r of attacks) if (r < res.rounds) assert.ok(reloads.includes(r + 1), `no reload note in round ${r + 1} after shot in r${r}`);
});

test('1.6 Battle Axe surges in the same round HP crosses 50%', () => {
  let qualifying = 0;
  for (let sd = 1; sd <= 120; sd++) {
    const res = runSeeded1v1(sd * 31337,
      makeSetup('broadsword-cavalry', { effects: ['Crescent Blade', 'Crit Blade', 'Darts', ''] }),
      makeSetup('long-swordsman', { effects: ['Battle Axe', '', '', ''] }));
    const ci = res.events.findIndex((e) => e.units.b0.hp <= e.units.b0.hpMax * 0.5 && e.units.b0.hp > 0);
    if (ci < 0) continue;
    qualifying++;
    const cross = res.events[ci];
    const surge = res.events.find((e) => /surges/.test(e.text));
    assert.ok(surge, `seed ${sd}: no Battle Axe surge logged`);
    assert.equal(surge.r, cross.r, `seed ${sd}: surge r${surge.r} but HP crossed in r${cross.r}`);
    assert.ok(res.events.indexOf(surge) >= ci, `seed ${sd}: surge logged before crossing`);
  }
  assert.ok(qualifying >= 50, `expected >= 50 qualifying battles, got ${qualifying}`);
});

test('1.6 Copper Shield flares in the same round HP crosses 50%', () => {
  let qualifying = 0;
  for (let sd = 1; sd <= 120; sd++) {
    const res = runSeeded1v1(sd * 777,
      makeSetup('broadsword-cavalry', { effects: ['Crescent Blade', 'Crit Blade', 'Darts', ''] }),
      makeSetup('long-swordsman', { effects: ['Copper Shield', '', '', ''] }));
    const ci = res.events.findIndex((e) => e.units.b0.hp <= e.units.b0.hpMax * 0.5 && e.units.b0.hp > 0);
    if (ci < 0) continue;
    qualifying++;
    const cross = res.events[ci];
    const cop = res.events.find((e) => /Copper Shield flares/.test(e.text));
    assert.ok(cop, `seed ${sd}: no Copper Shield flare logged`);
    assert.equal(cop.r, cross.r, `seed ${sd}: flare r${cop.r} but HP crossed in r${cross.r}`);
    assert.ok(res.events.indexOf(cop) >= ci, `seed ${sd}: flare logged before crossing`);
  }
  assert.ok(qualifying >= 50, `expected >= 50 qualifying battles, got ${qualifying}`);
});

test('1.9 Destruction kills drop the Army Flag before the Destruction log', () => {
  const dest = EXCLUSIVES.find((x) => x.fxName === 'Destruction');
  assert.ok(dest, 'Destruction exclusive missing from data');
  const res = runSeeded1v1(1,
    makeSetup('toxibowman', { exclusive: dest.name, effects: ['Crit Blade', 'Leech Sword', 'Dual Axe', 'Longyuan Sword'] }),
    makeSetup('improved-crossbowman', { effects: ['Army Flag', '', '', ''] }));
  const di = res.events.findIndex((e) => /Destruction adds/.test(e.text));
  assert.ok(di >= 0, 'no Destruction event');
  assert.equal(res.events[di].units.b0.hp, 0, 'seed 1: Destruction should kill the target');
  const fi = res.events.findIndex((e) => /the dropped Army Flag/.test(e.text));
  assert.ok(fi >= 0, 'no Army Flag drop logged');
  assert.equal(res.events[fi].r, res.events[di].r, 'flag drop should be in the same round as the Destruction kill');
  assert.ok(fi < di, 'flag drop should be logged before the Destruction log');
});

test('1.10 IDLE_1V1 lists only truly idle 1v1 effects', () => {
  assert.deepEqual(Object.keys(battle.IDLE_1V1).sort(), ['Jade Pendant', 'Qiankun Saber', 'Spiked Mace']);
  assert.equal('Army Flag' in battle.IDLE_1V1, false);
  assert.equal('Sunfire Armor' in battle.IDLE_1V1, false);
});

test('D1 a basic attack still builds Rage when dodged', () => {
  let seen = 0;
  for (let sd = 1; sd <= 60; sd++) {
    const res = runSeeded1v1(sd,
      makeSetup('longspearman'),
      makeSetup('hunter', { effects: ['Dodge Boots', '', '', ''] }));
    res.events.forEach((e, i) => {
      if (!(e.fx && e.fx.type === 'dodge' && e.fx.by === 'a0' && /dodges the attack\./.test(e.text))) return;
      if (i === 0) return;
      const prev = res.events[i - 1];
      seen++;
      assert.equal(e.units.a0.rage, Math.min(e.units.a0.rageMax, prev.units.a0.rage + 2),
        `seed ${sd} r${e.r}: dodged basic attack should still give +2 Rage (prev ${prev.units.a0.rage}, now ${e.units.a0.rage})`);
    });
  }
  assert.ok(seen >= 1, 'no dodged basic attack found in 60 seeds');
});

test('1.11 a thorns-killed attacker applies no skill riders (poison, Destruction)', () => {
  /* audit E2: attackOnce used to return true when thorns killed the attacker, so castSkill
     kept applying riders from a 0-HP unit. Pre-fix: 8 of these 40 seeds logged poison +
     "Destruction adds N true damage" from the dead Toxibowman (seeds 3,4,5,7,10,20,27,34). */
  const dest = EXCLUSIVES.find((x) => x.fxName === 'Destruction');
  assert.ok(dest, 'Destruction exclusive missing from data');
  let lethal = 0, deadRiderEvents = 0;
  for (let s = 1; s <= 40; s++) {
    const res = runSeeded1v1(s,
      makeSetup('toxibowman', { exclusive: dest.name }),
      makeSetup('heavy-shield-soldier', { effects: ['DMG Reflection Armor', '', '', ''] }));
    const i = res.events.findIndex((e) => e.fx && e.fx.type === 'dot' && e.fx.label === 'THORNS' && e.fx.on === 'a0' && e.units.a0.hp === 0);
    if (i < 0) continue;
    lethal++;
    /* after the attacker dies it may only ever be the unit of a note log (e.g. its Army Flag
       dropping); any basic/crit/skill/proc/dot/status/buff/heal from it is a dead actor */
    const bad = res.events.slice(i + 1).filter((e) => e.unit === 'a0' && e.k !== 'note');
    deadRiderEvents += bad.length;
    assert.deepEqual(bad.map((e) => e.k), [], `seed ${s}: thorns killed a0 at #${i} r${res.events[i].r} but the dead unit still acted: ${bad.map((e) => e.text.slice(0, 60)).join(' | ')}`);
  }
  assert.ok(lethal >= 2, `expected at least 2 lethal-thorns battles in 40 seeds, got ${lethal}`);
  assert.equal(deadRiderEvents, 0, 'no dead-attacker rider events expected');
});

test('1.12 roundStart stops after a lethal DoT — no corpse ticks, no corpse-fed Two-handed Sword heal', () => {
  /* audit E3: poison could kill a unit and the burn/bleed/heart blocks still ticked on the
     corpse; the Two-handed Sword heal drank 40% of a bleed tick that dealt 0.
     Pre-fix: lineup a had 5 corpse-dot battles in seeds 1..30; lineup b had 4 in seeds 1..70. */
  const lineups = [
    ['toxi/fire vs hunters', 30, (s) => runSeededTeam(s,
      [makeSetup('toxibowman'), makeSetup('toxibowman'), makeSetup('fire-bowman')],
      [makeSetup('hunter'), makeSetup('hunter'), makeSetup('hunter')])],
    ['Two-handed Sword vs tanks', 70, (s) => runSeededTeam(s,
      [makeSetup('long-swordsman', { exclusive: 'Two-handed Sword' }), makeSetup('toxibowman'), makeSetup('toxibowman')],
      [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')])]
  ];
  let lethalPoison = 0, healsChecked = 0;
  for (const [name, seeds, run] of lineups) {
    for (let s = 1; s <= seeds; s++) {
      const res = run(s);
      /* no DoT event may target a unit that was already at 0 HP in the previous snapshot */
      for (let i = 1; i < res.events.length; i++) {
        const e = res.events[i], p = res.events[i - 1];
        if (e.k !== 'dot' || !e.fx || e.fx.type !== 'dot') continue;
        const on = Array.isArray(e.fx.on) ? e.fx.on : [e.fx.on];
        for (const k of on) {
          assert.equal(p.units[k] && p.units[k].hp === 0, false,
            `${name} seed ${s} r${e.r}: DoT ticked on dead ${k}: ${e.text.slice(0, 80)}`);
        }
      }
      /* every Two-handed Sword heal must be backed by a real (dealt) bleed tick on a living victim */
      for (let i = 0; i < res.events.length; i++) {
        const e = res.events[i];
        if (!/Two-handed Sword drinks/.test(e.text || '')) continue;
        healsChecked++;
        let backed = false;
        for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
          const d = res.events[j];
          if (d.k !== 'dot' || !d.fx || d.fx.label !== 'BLEED' || d.r !== e.r) continue;
          const vic = Array.isArray(d.fx.on) ? d.fx.on[0] : d.fx.on;
          if (j > 0 && res.events[j - 1].units[vic] && res.events[j - 1].units[vic].hp > 0) backed = true;
        }
        assert.ok(backed, `${name} seed ${s} r${e.r}: Two-handed Sword heal not backed by a real bleed tick: ${e.text.slice(0, 80)}`);
      }
      /* non-vacuous: the scans still contain lethal poison ticks (9/30 and 5/70 when calibrated) */
      const lp = res.events.some((e, i) => i > 0 && e.fx && e.fx.label === 'POISON'
        && res.events[i - 1].units[e.fx.on] && res.events[i - 1].units[e.fx.on].hp > 0
        && e.units[e.fx.on] && e.units[e.fx.on].hp === 0);
      if (lp) lethalPoison++;
    }
  }
  assert.ok(lethalPoison >= 5, `expected at least 5 lethal-poison battles across the scans, got ${lethalPoison}`);
  assert.ok(healsChecked >= 100, `expected at least 100 Two-handed Sword heals across the scans, got ${healsChecked}`);
});

test('1.13 Copper Shield / Battle Axe flare at the DoT HP-loss moment, logged after the tick', () => {
  /* audit E4: creditDot never called afterHpLoss, so a DoT tick crossing 50% did not flare
     Copper Shield until after ALL later DoTs (pre-fix: bleed damage landed between the
     crossing poison tick and the flare — 3 violations in lineup a, 40 in lineup b). */
  const FLARE = /Copper Shield (save|flares)|surges — Battle Axe/;
  const scans = [
    ['poison crossing', ['b0'], 40,
      () => [makeSetup('toxibowman'), makeSetup('toxibowman'), makeSetup('long-swordsman')],
      () => [makeSetup('heavy-shield-soldier', { effects: ['Copper Shield', '', '', ''] }), makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]],
    ['Prairie Fire crossing', ['a0', 'a1'], 40,
      () => [makeSetup('heavy-shield-soldier', { effects: ['Copper Shield', 'Battle Axe', '', ''] }), makeSetup('heavy-shield-soldier', { effects: ['Copper Shield', 'Battle Axe', '', ''] }), makeSetup('heavy-shield-soldier')],
      () => [makeSetup('fire-bowman', { exclusive: 'Bow of Fire' }), makeSetup('fire-bowman'), makeSetup('heavy-shield-soldier')]]
  ];
  for (const [name, watched, seeds, A, B] of scans) {
    let dotCross = 0, attackCross = 0, flares = 0;
    for (let s = 1; s <= seeds; s++) {
      const res = runSeededTeam(s, A(), B());
      flares += res.events.filter((e) => watched.includes(e.unit) && FLARE.test(e.text || '')).length;
      for (const u of watched) {
        const flareIdx = res.events.findIndex((e) => e.unit === u && FLARE.test(e.text || ''));
        for (let i = 1; i < res.events.length; i++) {
          if (flareIdx >= 0 && i >= flareIdx) break; /* one-time saves: only the first crossing matters */
          const e = res.events[i], p = res.events[i - 1];
          const cu = e.units[u], pu = p.units[u];
          if (!cu || !pu || pu.hp <= pu.hpMax * 0.5 || cu.hp > cu.hpMax * 0.5 || cu.hp === 0) continue;
          if (FLARE.test(e.text || '')) continue;
          if (e.k === 'dot') dotCross++; else attackCross++;
          /* nothing may reduce the unit's HP between the crossing and its flare sequence */
          let firstDrop = -1;
          for (let j = i + 1; j < res.events.length; j++) {
            if (res.events[j].unit === u && FLARE.test(res.events[j].text || '')) break;
            const ju = res.events[j].units[u], jp = res.events[j - 1].units[u];
            if (ju && jp && ju.hp < jp.hp) { firstDrop = j; break; }
          }
          assert.equal(firstDrop, -1, `${name} seed ${s} r${e.r}: ${u} crossed 50% at #${i} (${e.k}) but took more damage at #${firstDrop} before the Copper Shield/Battle Axe flare`);
        }
      }
    }
    assert.ok(dotCross >= 3, `${name}: expected at least 3 DoT crossings, got ${dotCross}`);
    assert.ok(attackCross >= 3, `${name}: expected at least 3 attack crossings, got ${attackCross}`);
    assert.ok(flares >= 3, `${name}: expected at least 3 flare events, got ${flares}`);
  }
});

test('1.14 Shield cast keeps Jade Pendant expiry; shield components fade on their own timers (E8)', () => {
  /* pre-fix: Wood Shield's 3-round cast replaced the shared expiry, so the Jade Pendant
     10-round shield on a0 never faded on its own and the r8 fade took the wrong shield. */
  const res = runSeededTeam(1,
    [makeSetup('saber-shield-soldier'), makeSetup('heavy-shield-soldier', { effects: ['Jade Pendant', '', '', ''] })],
    [makeSetup('heavy-shield-soldier'), makeSetup('heavy-shield-soldier')]);
  assert.deepEqual(eventProblems(res), []);
  const fades = res.events.filter((e) => e.unit === 'a0' && /shield fades after/.test(e.text));
  const shortFade = fades.find((e) => e.r === 8 && /after 3 rounds/.test(e.text));
  assert.ok(shortFade, 'a0 3-round shield fade expected at r8');
  assert.equal(shortFade.units.a0.shield, 48, 'Jade Pendant 10-round shield remains after the 3-round shield fades');
  const longFade = fades.find((e) => e.r === 10 && /after 10 rounds/.test(e.text));
  assert.ok(longFade, 'a0 Jade Pendant 10-round shield fade expected at r10');
  assert.equal(longFade.units.a0.shield, 0, 'all shields gone after the 10-round fade');
});

test('1.15 Spear dodge lasts 3 full rounds after the casting round (E9)', () => {
  const res = runSeeded1v1(1, makeSetup('longspearman', { exclusive: 'Spear' }), makeSetup('heavy-shield-soldier'));
  assert.deepEqual(eventProblems(res), []);
  const buff = res.events.find((e) => e.unit === 'a0' && /gains 15% Dodge for 3 rounds/.test(e.text));
  assert.ok(buff, 'Spear dodge buff expected');
  assert.equal(buff.r, 4);
  assert.equal(buff.units.a0.dodgeTurns, 3);
  /* the rest of the casting round must not count as one of the 3 rounds */
  for (const e of res.events.filter((x) => x.r === 4 && x.unit !== 'a0')) {
    assert.equal(e.units.a0.dodgeTurns, 3, `r4 snapshot after the cast still shows 3 dodge rounds (${e.text.slice(0, 40)})`);
  }
  for (const rr of [5, 6]) {
    const evs = res.events.filter((e) => e.r === rr);
    assert.equal(evs[evs.length - 1].units.a0.dodgePct, 15, `round ${rr} should still have Spear dodge`);
  }
  const r7 = res.events.filter((e) => e.r === 7);
  assert.equal(r7[r7.length - 1].units.a0.dodgePct, 0, 'dodge expires by round 7');
});

test('1.16 Draw reload cannot be bypassed by an Hourglass second action (E12)', () => {
  const res = runSeeded1v1(1, makeSetup('improved-crossbowman', { effects: ['Hourglass', '', '', ''] }), makeSetup('heavy-shield-soldier'));
  assert.deepEqual(eventProblems(res), []);
  const procs = res.events.filter((e) => e.unit === 'a0' && /Hourglass grants a second action/.test(e.text));
  assert.equal(procs.length, 0, 'a Draw shooter that just fired must reload instead of taking an Hourglass shot');
  const hitsR2 = res.events.filter((e) => e.r === 2 && e.fx && e.fx.type === 'hit' && e.fx.by === 'a0');
  assert.equal(hitsR2.length, 1, 'only one shot in round 2');
  assert.ok(res.events.some((e) => e.r === 3 && e.unit === 'a0' && /reloading \(Draw\)/.test(e.text)));
  assert.ok(res.events.some((e) => e.r === 4 && e.fx && e.fx.type === 'hit' && e.fx.by === 'a0'), 'shoots again after reloading');
});

test('1.17 Equestrian Archery fizzles and keeps Rage when no landing tile exists (E20)', () => {
  const res = runSeededTeam(1,
    [makeSetup('bow-cavalry'), makeSetup('bow-cavalry'), makeSetup('bow-cavalry')],
    [makeSetup('longbowman'), makeSetup('crossbowman'), makeSetup('heavy-shield-soldier')]);
  assert.deepEqual(eventProblems(res), []);
  const r9 = res.events.filter((e) => e.unit === 'a0' && e.r === 9);
  assert.ok(r9.some((e) => /Equestrian Archery finds no lane/.test(e.text)), 'blocked Equestrian charge logs a note');
  assert.ok(!r9.some((e) => e.fx && e.fx.skill === 'Equestrian Archery'), 'no Equestrian shots when the charge is blocked');
  const r8Last = res.events.filter((e) => e.r === 8).pop();
  const r9Last = r9[r9.length - 1];
  assert.equal(r8Last.units.a0.rage, r8Last.units.a0.rageMax);
  assert.equal(r9Last.units.a0.rage, r8Last.units.a0.rage, 'Rage must be kept when the charge is blocked');
});

test('1.18 Shield Stance and stun timers both tick in the same lost round (E21)', () => {
  const res = runSeeded1v1(1, makeSetup('heavy-shield-soldier', { exclusive: 'Heavy Shield' }), makeSetup('toxibowman', { exclusive: 'Toxibow · Torment' }));
  assert.deepEqual(eventProblems(res), []);
  const r8 = res.events.filter((e) => e.unit === 'a0' && e.r === 8);
  assert.ok(r8.some((e) => e.k === 'stun' && /is stunned/.test(e.text)), 'a0 is stunned in r8');
  const stance = r8.find((e) => e.k === 'stance' && /holds Shield Stance/.test(e.text));
  assert.ok(stance, 'Shield Stance must still decrement during the stunned round');
  assert.equal(stance.units.a0.stance, 0);
  assert.ok(!res.events.some((e) => e.unit === 'a0' && e.r === 9 && e.k === 'stance'), 'stance already expired in r8');
});

test('1.19 Inspire consumed by a cast-round Hourglass attack lasts 3 attacks total (E22)', () => {
  const res = runSeeded1v1(2, makeSetup('hunter', { effects: ['Hourglass', '', '', ''] }), makeSetup('heavy-shield-soldier'));
  assert.deepEqual(eventProblems(res), []);
  assert.ok(res.events.some((e) => e.unit === 'a0' && e.r === 11 && /Hunter Inspires itself/.test(e.text)));
  assert.ok(res.events.some((e) => e.unit === 'a0' && e.r === 11 && /Hourglass grants a second action/.test(e.text)), 'cast-round Hourglass proc expected');
  const hitR11 = res.events.find((e) => e.unit === 'a0' && e.r === 11 && e.fx && e.fx.type === 'hit');
  assert.ok(hitR11);
  assert.equal(hitR11.units.a0.inspire, 3, 'cast-round Hourglass attack gets the full Inspire buff');
  const hitR12 = res.events.find((e) => e.unit === 'a0' && e.r === 12 && e.fx && e.fx.type === 'hit');
  assert.ok(hitR12);
  assert.equal(hitR12.units.a0.inspire, 2, 'cast-round Hourglass attack consumed one Inspire round');
  const hitR14 = res.events.find((e) => e.unit === 'a0' && e.r === 14 && e.fx && e.fx.type === 'hit');
  assert.ok(hitR14);
  assert.equal(hitR14.units.a0.inspire, 0, 'Inspire expired after 3 attacks');
  assert.equal(hitR14.units.a0.atk, 15, 'ATK back to base');
  const inspiredHits = res.events.filter((e) => e.r >= 11 && e.r <= 14 && e.unit === 'a0' && e.fx && e.fx.type === 'hit' && e.units.a0.inspire > 0);
  assert.equal(inspiredHits.length, 3, 'exactly 3 inspired attacks in the r11-r14 window');
});

test('1.20 Charge / Leap Slash / Unbridled Dance never land beyond their move bound (E23)', () => {
  const A = [{"troop":"hammer-shield-soldier","exclusive":"Iron Hammer","effects":["Billhook","Pure Gold Shield","Leech Sword",""],"stacks":0},{"troop":"heavy-cavalry","exclusive":"Sledge Hammer","effects":["Helmet of Calmness","Golden Axe","",""],"stacks":0},{"troop":"lancer","exclusive":"Lance","effects":["Rattan Shield","Spiked Mace","Bloodrage Belt","Dodge Boots"],"stacks":0}];
  const B = [{"troop":"saber-shield-soldier","exclusive":"","effects":["Leech Sword","Obsidian Armor","Rattan Shield",""],"stacks":0},{"troop":"crossbowman","exclusive":"","effects":["Copper Shield","Lethal Umbrella","Rattan Shield","Leech Sword"],"stacks":0},{"troop":"spear-shield-soldier","exclusive":"Long Spear","effects":["Helmet of Calmness","Sunfire Armor","Time Flag",""],"stacks":0}];
  const res = runSeededTeam(64 * 99991 + 1, A, B);
  assert.deepEqual(eventProblems(res), []);
  const LIMITS = { Charge: 5, 'Leap Slash': 5, 'Unbridled Dance': 4 };
  for (let i = 1; i < res.events.length; i++) {
    const e = res.events[i], p = res.events[i - 1];
    if (!(e.fx && LIMITS[e.fx.skill] && e.fx.by)) continue;
    const mv = D(p.pos[e.fx.by], e.pos[e.fx.by]);
    assert.ok(mv <= LIMITS[e.fx.skill], `r${e.r} ${e.fx.by} ${e.fx.skill} moved ${mv} tiles (max ${LIMITS[e.fx.skill]})`);
  }
  /* audit repro: b2's r5 Charge would have to land 6 tiles away, so it is blocked instead */
  assert.ok(res.events.some((e) => e.unit === 'b2' && e.r === 5 && /Charge finds no lane — the charge is blocked/.test(e.text)), 'blocked charge note at r5');
  assert.ok(!res.events.some((e) => e.r === 5 && e.fx && e.fx.skill === 'Charge' && e.fx.by === 'b2'), 'b2 does not charge 6 tiles at r5');
  /* positive: Charge still executes when a legal landing tile is within 5 tiles */
  const ok = runSeeded1v1(1, makeSetup('spear-shield-soldier', { exclusive: 'Long Spear' }), makeSetup('heavy-shield-soldier'));
  assert.ok(ok.events.some((e) => e.fx && e.fx.skill === 'Charge' && e.fx.type === 'hit'), 'Charge still lands when in range');
});

test('1.21 series HP% averages divide by the built team size when an invalid slot is dropped (E27)', () => {
  const A = makeSetup('long-swordsman'), B = makeSetup('heavy-shield-soldier');
  seed(123);
  const badA = battle.simulateTeamSeries([A, { troop: 'nope' }], [B], 3, 'avg');
  seed(123);
  const cleanA = battle.simulateTeamSeries([A], [B], 3, 'avg');
  assert.ok(badA && cleanA);
  assert.equal(badA.hpA, cleanA.hpA);
  assert.ok(Math.abs(cleanA.hpA - 2.080327868852459) < 1e-12);
  assert.equal(badA.hpB, cleanA.hpB);
  seed(123);
  const badB = battle.simulateTeamSeries([A], [B, { troop: 'nope' }], 3, 'avg');
  seed(123);
  const cleanB = battle.simulateTeamSeries([A], [B], 3, 'avg');
  assert.equal(badB.hpB, cleanB.hpB);
  assert.equal(badB.a, cleanB.a);
});
