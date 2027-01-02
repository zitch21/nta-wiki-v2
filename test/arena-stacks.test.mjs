/* test/arena-stacks.test.mjs — Phase 4 (release 3.1.3) regression tests for the
   Sword&Shield Soldier "Max stacks (100)" toggle.
   Covers: Trainee Warrior passive preview (+0.5 ATK / +5 HP per stack, 100 -> 58 ATK / 931 HP),
   the .bt__stacks markup (number input + "Max stacks (100)" checkbox) in every slot and
   in the compare dialog, the checkbox/number/troop change handler (applyBattleChange)
   across a0..a2/b0..b2 and compare keys a/b, live combat stats in 2v2/3v3, and share-link
   round trip of stacks as as/as2/as3/bs/bs2/bs3 with 0..100 clamping. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { battle, makeSetup, runSeededTeam, checkResult } from './helpers/probe.mjs';
import { PUBLIC_DIR } from './helpers/arena.mjs';

const { buildFighter, battleSideHtml, battleSetupHtml, applyBattleChange } = battle;

test('3.27 Max stacks (100) toggle shows ATK 58 / HP +500 in buildFighter and battleSideHtml', async () => {
  const mk = (stacks, key = 'a0') => ({ [key]: { troop: 'sword-shield-soldier', exclusive: '', effects: ['', '', '', ''], stacks } });
  const preview = (stacks) => buildFighter({ troop: 'sword-shield-soldier', exclusive: '', effects: ['', '', '', ''], stacks }, true);

  /* preview stats: base, mid, max */
  const p0 = preview(0);
  assert.deepEqual({ hpMax: p0.hpMax, hp: p0.hp, atkBase: p0.atkBase, atkCur: p0.atkCur }, { hpMax: 431, hp: 431, atkBase: 8, atkCur: 8 }, '0 stacks base stats');
  const p50 = preview(50);
  assert.equal(p50.hpMax, 681, '50 stacks hpMax');
  assert.equal(p50.atkCur, 33, '50 stacks atkCur');
  const p100 = preview(100);
  assert.deepEqual({ hpMax: p100.hpMax, hp: p100.hp, atkBase: p100.atkBase, atkCur: p100.atkCur }, { hpMax: 931, hp: 931, atkBase: 58, atkCur: 58 }, '100 stacks stats');
  assert.equal(p100.stacks, 100, 'stacks recorded on fighter');
  assert.equal(p100.hpMax - p0.hpMax, 500, '100 vs 0 stacks = +500 HP');
  assert.equal(p100.atkCur - p0.atkCur, 50, '100 vs 0 stacks = +50 ATK');
  assert.equal((p100.hpMax - p0.hpMax) / 100, 5, '+5 HP per stack');
  assert.equal((p100.atkCur - p0.atkCur) / 100, 0.5, '+0.5 ATK per stack');

  /* battleSideHtml at 100 stacks: checked toggle + full stacks row + stats */
  const h100 = battleSideHtml('a0', mk(100), true);
  for (const needle of [
    'data-bt="a0:stacksMax" checked',
    'data-bt="a0:stacks"',
    'value="100"',
    'Max stacks (100)',
    'Trainee Warrior stacks',
    'class="bt__stacks__max"',
    'HP <b>931</b>',
    'ATK <b>58</b>',
    '+0.5 ATK / +5 HP each'
  ]) {
    assert.ok(h100.includes(needle), `100-stack markup includes ${needle}`);
  }
  assert.match(h100, /value="100" data-bt="a0:stacks"/, 'number input seeded with 100');

  /* 0 and 50 stacks: checkbox present but unchecked; stats match preview */
  const h0 = battleSideHtml('a0', mk(0), true);
  assert.match(h0, /data-bt="a0:stacksMax"(?! checked)/, '0 stacks checkbox unchecked');
  assert.ok(h0.includes('HP <b>431</b>'), '0 stacks HP');
  assert.ok(h0.includes('ATK <b>8</b>'), '0 stacks ATK');
  const h50 = battleSideHtml('a0', mk(50), true);
  assert.match(h50, /data-bt="a0:stacksMax"(?! checked)/, '50 stacks checkbox unchecked');
  assert.ok(h50.includes('HP <b>681</b>'), '50 stacks HP');
  assert.ok(h50.includes('ATK <b>33</b>'), '50 stacks ATK');
  assert.ok(h50.includes('value="50"'), '50 stacks number input');

  /* 2v2 / 3v3 slots use the same row keyed by slot id */
  const hA2 = battleSideHtml('a2', mk(100, 'a2'), false);
  for (const needle of ['data-bt="a2:stacksMax" checked', 'HP <b>931</b>', 'ATK <b>58</b>']) {
    assert.ok(hA2.includes(needle), `a2 slot includes ${needle}`);
  }
  const hB2 = battleSideHtml('b2', mk(100, 'b2'), false);
  for (const needle of ['data-bt="b2:stacksMax" checked', 'data-bt="b2:stacks"', 'value="100"', 'HP <b>931</b>', 'ATK <b>58</b>']) {
    assert.ok(hB2.includes(needle), `b2 slot includes ${needle}`);
  }

  /* compare dialog markup uses the a/b keys */
  const cmp = battleSetupHtml({ a: mk(100, 'a').a, b: mk(100, 'b').b });
  for (const needle of ['data-bt="a:stacksMax" checked', 'data-bt="b:stacksMax" checked', 'HP <b>931</b>', 'ATK <b>58</b>']) {
    assert.ok(cmp.includes(needle), `compare dialog includes ${needle}`);
  }

  /* non-Sword&Shield troops render no stacks row and ignore stacks */
  const hOther = battleSideHtml('a0', { a0: { troop: 'longspearman', exclusive: '', effects: ['', '', '', ''], stacks: 100 } }, true);
  for (const forbidden of ['stacksMax', 'Trainee Warrior stacks', 'Max stacks']) {
    assert.ok(!hOther.includes(forbidden), `longspearman markup omits ${forbidden}`);
  }
  const o0 = buildFighter({ troop: 'longspearman', exclusive: '', effects: ['', '', '', ''], stacks: 0 }, true);
  const o100 = buildFighter({ troop: 'longspearman', exclusive: '', effects: ['', '', '', ''], stacks: 100 }, true);
  assert.equal(o100.hpMax, o0.hpMax, 'longspearman hpMax unaffected by stacks');
  assert.equal(o100.atkCur, o0.atkCur, 'longspearman atkCur unaffected by stacks');
});

test('3.27 max stacks checkbox drives applyBattleChange for every slot and syncs with the number input', () => {
  const side = () => ({ troop: 'sword-shield-soldier', exclusive: '', effects: ['', '', '', ''], stacks: 20 });

  /* a0..a2 / b0..b2: toggle 20 -> 100 -> 0 -> 100 */
  for (const key of ['a0', 'a1', 'a2', 'b0', 'b1', 'b2']) {
    const s = side();
    const bt = { [key]: s };
    const el = (checked) => ({ dataset: { bt: `${key}:stacksMax` }, checked });
    applyBattleChange(bt, el(true));
    assert.equal(s.stacks, 100, `${key}: checking sets stacks to 100`);
    applyBattleChange(bt, el(false));
    assert.equal(s.stacks, 0, `${key}: unchecking sets stacks to 0`);
    applyBattleChange(bt, el(true));
    assert.equal(s.stacks, 100, `${key}: re-checking sets stacks back to 100`);
  }

  /* compare-dialog keys a / b: only the targeted side changes */
  for (const key of ['a', 'b']) {
    const sideA = side(), sideB = side();
    sideA.stacks = 30; sideB.stacks = 40;
    const bt = { a: sideA, b: sideB };
    applyBattleChange(bt, { dataset: { bt: `${key}:stacksMax` }, checked: true });
    if (key === 'a') {
      assert.equal(bt.a.stacks, 100, 'a side checked to 100');
      assert.equal(bt.b.stacks, 40, 'b side untouched');
    } else {
      assert.equal(bt.b.stacks, 100, 'b side checked to 100');
      assert.equal(bt.a.stacks, 30, 'a side untouched');
    }
  }

  /* number input still clamps to 0..100 */
  const sNum = side();
  const btNum = { a0: sNum };
  applyBattleChange(btNum, { dataset: { bt: 'a0:stacks' }, value: '120' });
  assert.equal(sNum.stacks, 100, '120 clamps to 100');
  applyBattleChange(btNum, { dataset: { bt: 'a0:stacks' }, value: '-5' });
  assert.equal(sNum.stacks, 0, '-5 clamps to 0');
  applyBattleChange(btNum, { dataset: { bt: 'a0:stacks' }, value: '70' });
  assert.equal(sNum.stacks, 70, '70 kept');
  applyBattleChange(btNum, { dataset: { bt: 'a0:stacks' }, value: 'abc' });
  assert.equal(sNum.stacks, 0, 'NaN falls back to 0');

  /* switching troop resets stacks (the max toggle reads the reset value) */
  const sTroop = side();
  sTroop.stacks = 100;
  const btTroop = { a0: sTroop };
  applyBattleChange(btTroop, { dataset: { bt: 'a0:troop' }, value: 'longspearman' });
  assert.equal(sTroop.stacks, 0, 'troop change resets stacks to 0');
  assert.equal(sTroop.troop, 'longspearman', 'troop change applies new troop');
  const hReset = battleSideHtml('a0', btTroop, true);
  assert.ok(!hReset.includes('Trainee Warrior stacks'), 'no stacks row for the new troop');
  assert.ok(!hReset.includes('stacksMax'), 'no max-stacks toggle for the new troop');
  const hBack = battleSideHtml('a0', { a0: { troop: 'sword-shield-soldier', exclusive: '', effects: ['', '', '', ''], stacks: sTroop.stacks } }, true);
  assert.match(hBack, /data-bt="a0:stacksMax"(?! checked)/, 'toggle unchecked after troop reset');
});

test('3.27 max stacks applies in 2v2/3v3 combat and round-trips through share links (as/as2/as3=100)', async () => {
  const ss100 = (id = 'sword-shield-soldier') => makeSetup(id, { stacks: 100 });

  /* 2v2: first event snapshot shows 58 ATK / 931 HP for 100 stacks */
  const res2 = runSeededTeam(1,
    [ss100(), makeSetup('longspearman')],
    [makeSetup('longspearman'), makeSetup('longspearman')]
  );
  checkResult(res2, { label: '2v2 swordsman 100 stacks' });
  const ev2 = res2.events[0];
  assert.equal(ev2.units.a0.atk, 58, '2v2 a0 atk 58 at 100 stacks');
  assert.equal(ev2.units.a0.hp, 931, '2v2 a0 hp 931 at 100 stacks');
  assert.equal(ev2.units.a0.hpMax, 931, '2v2 a0 hpMax 931 at 100 stacks');

  const res2Base = runSeededTeam(1,
    [makeSetup('sword-shield-soldier'), makeSetup('longspearman')],
    [makeSetup('longspearman'), makeSetup('longspearman')]
  );
  checkResult(res2Base, { label: '2v2 swordsman 0 stacks' });
  const ev2b = res2Base.events[0];
  assert.equal(ev2b.units.a0.atk, 8, '2v2 a0 base atk 8');
  assert.equal(ev2b.units.a0.hp, 431, '2v2 a0 base hp 431');
  assert.equal(ev2b.units.a0.hpMax, 431, '2v2 a0 base hpMax 431');
  assert.equal(ev2.units.a0.atk - ev2b.units.a0.atk, 50, 'combat ATK delta +50');
  assert.equal(ev2.units.a0.hpMax - ev2b.units.a0.hpMax, 500, 'combat HP delta +500');

  /* 3v3: slots a1/a2/b1/b2 carry 100 stacks; a0/b0 stay at base stats */
  const base = buildFighter({ troop: 'longspearman', exclusive: '', effects: ['', '', '', ''], stacks: 0 }, false);
  const A3 = [makeSetup('longspearman'), ss100(), ss100()];
  const B3 = [makeSetup('longspearman'), ss100(), ss100()];
  const res3 = runSeededTeam(2, A3, B3);
  checkResult(res3, { label: '3v3 mixed stacks' });
  const ev3 = res3.events[0];
  for (const u of ['a1', 'a2', 'b1', 'b2']) {
    assert.equal(ev3.units[u].atk, 58, '3v3 ' + u + ' atk 58');
    assert.equal(ev3.units[u].hpMax, 931, '3v3 ' + u + ' hpMax 931');
  }
  for (const u of ['a0', 'b0']) {
    assert.equal(ev3.units[u].atk, Math.round(base.atkCur), '3v3 ' + u + ' keeps longspearman atk');
    assert.equal(ev3.units[u].hpMax, Math.round(base.hpMax), '3v3 ' + u + ' keeps longspearman hpMax');
    assert.notEqual(ev3.units[u].hpMax, 931, '3v3 ' + u + ' is not the stacked hpMax');
  }
  assert.equal(res3.fighters.a2.atkBase, 58, 'res.fighters.a2.atkBase 58');
  assert.equal(res3.fighters.b2.hpMax, 931, 'res.fighters.b2.hpMax 931');

  /* share links: as/as2/as3 and bs/bs2/bs3 round trip at 100, omitted at 0, clamped */
  const mod = await import(pathToFileURL(path.join(PUBLIC_DIR, 'js', 'views-arena.js')).href);
  assert.equal(typeof mod.applyArenaParams, 'function', 'applyArenaParams exported');
  assert.equal(typeof mod.arenaHash, 'function', 'arenaHash exported');

  mod.applyArenaParams(new URLSearchParams({
    m: '3',
    a: 'sword-shield-soldier', as: '100',
    a2: 'sword-shield-soldier', as2: '100',
    a3: 'sword-shield-soldier', as3: '100',
    b: 'sword-shield-soldier', bs: '100',
    b2: 'sword-shield-soldier', bs2: '100',
    b3: 'sword-shield-soldier', bs3: '100'
  }));
  const h = mod.arenaHash();
  assert.ok(h.startsWith('#/arena?'), `hash starts with #/arena?: ${h}`);
  const q = new URLSearchParams(h.split('?')[1]);
  assert.equal(q.get('m'), '3', 'mode 3 preserved');
  for (const k of ['as', 'as2', 'as3', 'bs', 'bs2', 'bs3']) {
    assert.equal(q.get(k), '100', `hash keeps ${k}=100`);
  }

  /* 0 stacks is omitted from the hash (a3 present, no as3) */
  mod.applyArenaParams(new URLSearchParams({
    m: '3',
    a: 'longspearman', a2: 'longspearman', a3: 'sword-shield-soldier',
    b: 'longspearman', b2: 'longspearman', b3: 'longspearman'
  }));
  const h0 = mod.arenaHash();
  assert.ok(!/[?&]as3=/.test(h0), `hash omits as3 when 0 stacks: ${h0}`);
  const q0 = new URLSearchParams(h0.split('?')[1]);
  assert.equal(q0.get('a3'), 'sword-shield-soldier', 'a3 troop still serialized');
  assert.equal(q0.get('as3'), null, 'as3 absent for 0 stacks');

  /* clamping: as=999 in a link clamps to 100 and serializes as 100 */
  mod.applyArenaParams(new URLSearchParams({ a: 'sword-shield-soldier', as: '999', b: 'longspearman' }));
  const hClamp = mod.arenaHash();
  const qClamp = new URLSearchParams(hClamp.split('?')[1]);
  assert.equal(qClamp.get('as'), '100', `as=999 clamps to 100: ${hClamp}`);
});
