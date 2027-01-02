/* test/data.test.mjs — static integrity checks for public/data/*.json */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(HERE, '..', 'public', 'data');

const troopsRaw = fs.readFileSync(path.join(DATA_DIR, 'troops.json'), 'utf8');
const equipRaw = fs.readFileSync(path.join(DATA_DIR, 'equipment.json'), 'utf8');
const troopsData = JSON.parse(troopsRaw);
const equipData = JSON.parse(equipRaw);

const STAT_RE = /^(?:\[(\d+)-(\d+)\]|(\d+))$/;

test('troops.json parses: 24 troops, unique ids, 4 classes', () => {
  assert.ok(Array.isArray(troopsData.troops), 'troops array exists');
  const troops = troopsData.troops;
  assert.equal(troops.length, 24, 'exactly 24 troops');

  const ids = troops.map((t) => t.id);
  assert.equal(new Set(ids).size, 24, 'troop ids are unique');
  const names = troops.map((t) => t.name);
  assert.equal(new Set(names).size, 24, 'troop names are unique');

  for (const t of troops) {
    assert.equal(typeof t.id, 'string');
    assert.ok(t.id.length > 0, `troop id non-empty (${t.name})`);
    assert.equal(typeof t.name, 'string');
    assert.ok(t.name.length > 0);
  }

  const classes = [...new Set(troops.map((t) => t.cls))];
  assert.equal(classes.length, 4, `4 classes present, got ${classes.join(', ')}`);
  for (const cls of ['Spearman', 'Bowman', 'Shieldman', 'Cavalry']) {
    assert.ok(classes.includes(cls), `class ${cls} present`);
  }
  for (const cls of classes) {
    const n = troops.filter((t) => t.cls === cls).length;
    assert.ok(n > 0, `class ${cls} has at least one troop`);
  }
});

test('every troop has usable Lv.6 stats, rage, range and skills', () => {
  for (const t of troopsData.troops) {
    const lv = t.levels && t.levels['6'];
    assert.ok(lv, `${t.id}: Lv.6 block exists`);
    assert.ok(Number.isFinite(lv.hp) && lv.hp > 0, `${t.id}: Lv.6 hp > 0`);
    assert.ok(Number.isFinite(lv.atkAvg) && lv.atkAvg > 0, `${t.id}: Lv.6 atkAvg > 0`);

    assert.ok(Array.isArray(t.rage) && t.rage.length === 2, `${t.id}: rage is [start, max]`);
    const [start, max] = t.rage;
    assert.ok(Number.isFinite(start) && Number.isFinite(max), `${t.id}: rage numbers`);
    assert.ok(start >= 0 && start <= max, `${t.id}: 0 <= rage start <= max (${start}/${max})`);

    assert.ok(Number.isFinite(t.atkRange) && t.atkRange >= 1, `${t.id}: atkRange >= 1`);
    assert.ok(Number.isFinite(t.moveRange) && t.moveRange >= 1, `${t.id}: moveRange >= 1`);

    assert.ok(Array.isArray(t.skills) && t.skills.length > 0, `${t.id}: skills present`);
    for (const s of t.skills) {
      assert.ok(['active', 'passive'].includes(s.type), `${t.id}: skill type ${s.type}`);
      assert.equal(typeof s.name, 'string');
      assert.ok(s.name.length > 0);
    }
  }
});

test('equipment.json parses: common and exclusive entries are well formed', () => {
  assert.ok(Array.isArray(equipData.common) && equipData.common.length > 0, 'common groups present');
  assert.ok(Array.isArray(equipData.exclusive) && equipData.exclusive.length > 0, 'exclusive lines present');

  const commonItems = [];
  for (const g of equipData.common) {
    assert.ok(Number.isFinite(Number(g.lv)), `common group has numeric lv (got ${g.lv})`);
    assert.ok(Array.isArray(g.items) && g.items.length > 0, `common group lv ${g.lv} has items`);
    for (const it of g.items) {
      assert.equal(typeof it.name, 'string');
      assert.ok(it.name.length > 0);
      assert.equal(typeof it.effect, 'string');
      assert.ok(it.effect.length > 0, `${it.name}: effect text present`);
      assert.ok(it.hp || it.atk, `${it.name}: has hp or atk`);
      for (const field of ['hp', 'atk']) {
        if (it[field] !== undefined) {
          assert.match(String(it[field]), STAT_RE, `${it.name}.${field} is a valid stat (got ${it[field]})`);
        }
      }
      commonItems.push(it);
    }
  }
  assert.equal(new Set(commonItems.map((i) => i.name)).size, commonItems.length, 'common item names are unique');

  const exclusiveItems = [];
  for (const g of equipData.exclusive) {
    assert.equal(typeof g.line, 'string');
    assert.ok(g.line.length > 0, 'exclusive line has a name');
    assert.ok(Array.isArray(g.items) && g.items.length > 0, `exclusive line "${g.line}" has items`);
    for (const it of g.items) {
      assert.equal(typeof it.name, 'string');
      assert.ok(it.name.length > 0);
      assert.equal(typeof it.cls, 'string');
      assert.ok(it.cls.length > 0, `${it.name}: cls present`);
      assert.equal(typeof it.fxName, 'string');
      assert.ok(it.fxName.length > 0, `${it.name}: fxName present`);
      for (const field of ['hp', 'atk']) {
        if (it[field] !== undefined) {
          assert.match(String(it[field]), STAT_RE, `${it.name}.${field} is a valid stat (got ${it[field]})`);
        }
      }
      exclusiveItems.push(it);
    }
  }
  assert.equal(new Set(exclusiveItems.map((i) => i.name)).size, exclusiveItems.length, 'exclusive item names are unique');
});

test('equipment cross-references resolve against troops', () => {
  const troopNames = new Set(troopsData.troops.map((t) => t.name));
  const exclusiveItems = equipData.exclusive.flatMap((g) => g.items);

  /* every exclusive arm's `cls` points at a real troop name */
  const unresolved = exclusiveItems.filter((it) => !troopNames.has(it.cls));
  assert.deepEqual(unresolved.map((it) => `${it.name} -> ${it.cls}`), [], 'all exclusive cls references resolve');

  /* every troop has at least one exclusive arm */
  const covered = new Set(exclusiveItems.map((it) => it.cls));
  const missing = [...troopNames].filter((n) => !covered.has(n));
  assert.deepEqual(missing, [], 'every troop has at least one exclusive arm');

  /* troops carry no equipment field today; if one is ever added, it must resolve too */
  const equipNames = new Set([
    ...equipData.common.flatMap((g) => g.items.map((i) => i.name)),
    ...exclusiveItems.map((i) => i.name)
  ]);
  for (const t of troopsData.troops) {
    for (const field of ['equipment', 'equip', 'exclusive']) {
      if (t[field] === undefined) continue;
      const refs = Array.isArray(t[field]) ? t[field] : [t[field]];
      for (const ref of refs) {
        assert.ok(equipNames.has(ref), `${t.id}.${field} reference "${ref}" does not resolve to equipment.json`);
      }
    }
  }
});
