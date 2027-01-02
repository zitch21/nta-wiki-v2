/* test/arena-3v3.test.mjs — Phase 1 (release 3.1.0) regression tests for the
   3v3 team battle mode and the West/East -> Red/Blue rename.
   Covers: turn order slot-by-slot (Red a0..a2 then Blue b0..b2), Jade Pendant
   reaching both 3v3 allies, Hunter's Bow (Inspire) reaching two allies,
   share-link round trip with m=3 + third-slot params, and no West/East
   wording left in the touched arena scripts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  battle, makeSetup, runSeededTeam, checkResult, TROOPS, EXCLUSIVES
} from './helpers/probe.mjs';
import { PUBLIC_DIR } from './helpers/arena.mjs';

test('3v3 turn order is slot-by-slot Red then Blue', () => {
  /* All-mirror Longspearmen: every unit is melee and marches 3 tiles in round 1
     at seed 4242, yielding exactly six round-1 move events in act order. */
  const team = () => [makeSetup('longspearman'), makeSetup('longspearman'), makeSetup('longspearman')];
  const res = runSeededTeam(4242, team(), team());
  checkResult(res, { label: '3v3 turn order' });
  assert.equal(Object.keys(res.units).length, 6, 'six units on the field');
  const moves = res.events.filter((e) => e.r === 1 && e.k === 'move').map((e) => e.unit);
  assert.deepEqual(moves, ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'], 'round-1 move events follow slot order Red then Blue');
});

test('3v3 ally effects reach both allies (Jade Pendant)', () => {
  const res = runSeededTeam(77,
    [
      makeSetup('longspearman', { effects: ['Jade Pendant', '', '', ''] }),
      makeSetup('longbowman'),
      makeSetup('long-swordsman')
    ],
    [makeSetup('heavy-cavalry'), makeSetup('heavy-cavalry'), makeSetup('heavy-cavalry')]
  );
  checkResult(res, { label: '3v3 Jade Pendant' });
  const hit = res.events.find((e) => /Jade Pendant shields/.test(e.text));
  assert.ok(hit, 'Jade Pendant buff event recorded');
  assert.ok(hit.units.a1.shield > 0, `a1 shielded (${hit.units.a1.shield})`);
  assert.ok(hit.units.a2.shield > 0, `a2 shielded (${hit.units.a2.shield})`);
  const name1 = hit.units.a1.name, name2 = hit.units.a2.name;
  assert.ok(hit.text.includes(name1), `event names ${name1}: ${hit.text}`);
  assert.ok(hit.text.includes(name2), `event names ${name2}: ${hit.text}`);
});

test('3v3 Inspire exclusive reaches two allies', () => {
  const ex = EXCLUSIVES.find((x) => x.fxName === 'Inspire');
  assert.ok(ex, 'Inspire exclusive exists in data');
  const troop = TROOPS.find((t) => t.name === ex.cls);
  assert.ok(troop, `troop matching ${ex.cls} exists`);
  const A = [
    makeSetup(troop.id, { exclusive: ex.name }),
    makeSetup(troop.id, { exclusive: ex.name }),
    makeSetup(troop.id, { exclusive: ex.name })
  ];
  /* Hunter attacks from range 4: allies start on adjacent rows (distance <= 2)
     so two allies are inside its reach when Inspire is cast. */
  const B = [
    makeSetup('heavy-shield-soldier'),
    makeSetup('heavy-shield-soldier'),
    makeSetup('heavy-shield-soldier')
  ];
  let found = null;
  for (let s = 1; s <= 300 && !found; s++) {
    const res = runSeededTeam(s, A, B);
    const hit = res.events.find((e) => /Inspires itself and .+ and .+ — ATK \+15%/.test(e.text));
    if (hit) found = { seed: s, res, hit };
  }
  assert.ok(found, 'some seed in 1..300 inspires two allies');
  checkResult(found.res, { label: `3v3 Inspire seed ${found.seed}` });
  const on = found.hit.fx && found.hit.fx.on;
  assert.ok(Array.isArray(on) && on.length === 3, `Inspire buff marks caster + two allies: ${JSON.stringify(on)}`);
});

test('3v3 share-link round trip (m=3 + third-slot params)', async () => {
  const mod = await import(pathToFileURL(path.join(PUBLIC_DIR, 'js', 'views-arena.js')).href);
  assert.equal(typeof mod.applyArenaParams, 'function', 'applyArenaParams exported');
  assert.equal(typeof mod.arenaHash, 'function', 'arenaHash exported');

  mod.applyArenaParams(new URLSearchParams({
    m: '3',
    a: 'longspearman', ax: 'Spear', af: 'Crit Blade,,,', as: '10',
    a2: 'lancer', af2: 'Dodge Boots,,,',
    a3: 'longbowman', ax3: 'Longbow', af3: 'Crit Blade,,,', as3: '100',
    b: 'heavy-cavalry',
    b3: 'sword-shield-soldier', bs3: '50'
  }));
  const h3 = mod.arenaHash();
  assert.ok(h3.startsWith('#/arena?'), `hash3 starts with #/arena?: ${h3}`);
  for (const needle of ['m=3', 'a3=', 'b3=', 'as3=100', 'bs3=50', 'ax3=', 'af3=']) {
    assert.ok(h3.includes(needle), `hash3 includes ${needle}: ${h3}`);
  }
  const q = new URLSearchParams(h3.split('?')[1]);
  assert.equal(q.get('m'), '3');
  assert.equal(q.get('a3'), 'longbowman');
  assert.equal(q.get('ax3'), 'Longbow');
  assert.equal(q.get('af3'), 'Crit Blade,,,');
  assert.equal(q.get('as3'), '100');
  assert.equal(q.get('b3'), 'sword-shield-soldier');
  assert.equal(q.get('bs3'), '50');
  assert.equal(q.get('a'), 'longspearman');
  assert.equal(q.get('ax'), 'Spear');
  assert.equal(q.get('a2'), 'lancer');

  /* 1v1: no m=, no second/third-slot params emitted (stale slots are kept but hidden) */
  mod.applyArenaParams(new URLSearchParams({ a: 'longbowman', b: 'hunter' }));
  const h1 = mod.arenaHash();
  assert.ok(h1.startsWith('#/arena?'), `hash1 starts with #/arena?: ${h1}`);
  assert.ok(!h1.includes('m='), `hash1 has no m=: ${h1}`);
  assert.ok(!/(^|[?&])a2=/.test(h1), `hash1 has no a2=: ${h1}`);
  assert.ok(!/(^|[?&])a3=/.test(h1), `hash1 has no a3=: ${h1}`);

  /* 2v2: m=2 with second-slot params, never third-slot params */
  mod.applyArenaParams(new URLSearchParams({
    m: '2', a: 'longbowman', a2: 'hunter', b: 'longspearman', b2: 'lancer'
  }));
  const h2 = mod.arenaHash();
  assert.ok(h2.includes('m=2'), `hash2 includes m=2: ${h2}`);
  assert.ok(h2.includes('a2='), `hash2 includes a2=: ${h2}`);
  assert.ok(h2.includes('b2='), `hash2 includes b2=: ${h2}`);
  assert.ok(!/(^|[?&])a3=/.test(h2), `hash2 has no a3=: ${h2}`);
  assert.ok(!/(^|[?&])b3=/.test(h2), `hash2 has no b3=: ${h2}`);
});

test('arena source has no West/East wording', () => {
  for (const file of ['battle.js', 'views-arena.js', 'views-compare.js']) {
    const src = fs.readFileSync(path.join(PUBLIC_DIR, 'js', file), 'utf8');
    const m = src.match(/\b(west|east)\b/i);
    assert.equal(m, null, `${file} still contains "${m && m[0]}"`);
  }
});
