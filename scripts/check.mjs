#!/usr/bin/env node
/* Project checks: version consistency, data sanity, image presence.
   Zero dependencies (node: builtins only). Exits non-zero on any failure.
   Usage: node scripts/check.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^\d+\.\d+\.\d+$/;
const TAG_RE = /\?v=([A-Za-z0-9._-]+)/g;
const CHIP_RE = /<button\b[^>]*\bdata-changelog\b[^>]*>\s*v([^<\s]+)\s*<\/button>/g;
const IMG_V_RE = /const\s+IMG_V\s*=\s*(['"])([^'"]*)\1/;
const EXTS = ['png', 'jpg', 'jpeg', 'webp'];

const EXPECT_TROOPS = 24;
const EXPECT_COMMON_GROUPS = 6;
const EXPECT_COMMON_ITEMS = 42;
const EXPECT_EXCLUSIVE_GROUPS = 3;
const EXPECT_EXCLUSIVE_ITEMS = 26;

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const slug = (s) => String(s).toLowerCase()
  .replace(/['\u2019]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

let failures = 0;
const pass = (msg) => console.log(`PASS ${msg}`);
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };

/* ---------- version consistency ---------- */
function checkVersions() {
  const pkgPath = path.join(ROOT, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (e) {
    fail(`version: cannot read/parse package.json (${e.message})`);
    return;
  }
  const version = pkg.version;
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    fail(`version: package.json version "${version}" is not x.y.z`);
    return;
  }
  pass(`version: package.json version is ${version}`);

  const indexPath = path.join(ROOT, 'public', 'index.html');
  const jsDir = path.join(ROOT, 'public', 'js');
  if (!fs.existsSync(indexPath)) {
    fail(`version: ${rel(indexPath)} not found`);
    return;
  }
  if (!fs.existsSync(jsDir)) {
    fail(`version: ${rel(jsDir)} not found`);
    return;
  }
  const files = [indexPath, ...fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort()
    .map((f) => path.join(jsDir, f))];

  let tagTotal = 0;
  let filesWithTags = 0;
  const mismatches = [];
  const contents = new Map();

  for (const file of files) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (e) {
      fail(`version: cannot read ${rel(file)} (${e.message})`);
      continue;
    }
    contents.set(file, text);
    let fileTags = 0;
    text.split(/\r?\n/).forEach((line, idx) => {
      TAG_RE.lastIndex = 0;
      let m;
      while ((m = TAG_RE.exec(line))) {
        fileTags++;
        tagTotal++;
        if (m[1] !== version) {
          mismatches.push(`${rel(file)}:${idx + 1} has ?v=${m[1]} (expected ${version})`);
        }
      }
    });
    if (fileTags > 0) filesWithTags++;
  }

  if (tagTotal === 0) {
    fail('version: no ?v= tags found in index.html or public/js/*.js');
  } else if (mismatches.length) {
    for (const line of mismatches) fail(`version: ?v= tag mismatch: ${line}`);
    fail(`version: ${mismatches.length} of ${tagTotal} ?v= tag(s) do not match ${version}`);
  } else {
    pass(`version: all ${tagTotal} ?v= tags across ${filesWithTags} file(s) match ${version}`);
  }

  /* IMG_V in core.js (only if present) */
  const corePath = path.join(jsDir, 'core.js');
  const coreText = contents.get(corePath) ?? (fs.existsSync(corePath) ? fs.readFileSync(corePath, 'utf8') : null);
  if (coreText === null) {
    fail(`version: ${rel(corePath)} not found`);
  } else {
    const m = coreText.match(IMG_V_RE);
    if (!m) {
      pass('version: IMG_V not present in public/js/core.js (skipped)');
    } else {
      const raw = m[2];
      const value = raw.startsWith('?v=') ? raw.slice(3) : raw;
      if (value === version) pass(`version: IMG_V (${raw}) matches ${version}`);
      else fail(`version: IMG_V is "${raw}" (expected ${version})`);
    }
  }

  /* Footer version chip */
  const indexText = contents.get(indexPath);
  if (indexText !== undefined) {
    const chips = [...indexText.matchAll(CHIP_RE)].map((m) => m[1]);
    if (chips.length === 0) {
      fail('version: footer version chip (button[data-changelog]) not found in public/index.html');
    } else {
      const bad = chips.filter((c) => c !== version);
      if (bad.length) fail(`version: footer version chip shows ${bad.join(', ')} (expected ${version})`);
      else pass(`version: footer version chip (v${chips[0]}) matches ${version}`);
    }
  }
}

/* ---------- data sanity ---------- */
let troopList = null;
let equipData = null;

function checkTroops() {
  const file = path.join(ROOT, 'public', 'data', 'troops.json');
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`data: cannot read/parse public/data/troops.json (${e.message})`);
    return;
  }
  const list = Array.isArray(data) ? data : data.troops;
  if (!Array.isArray(list)) {
    fail('data: troops.json has no "troops" array');
    return;
  }
  troopList = list;
  if (list.length === EXPECT_TROOPS) pass(`data: troops.json has ${EXPECT_TROOPS} troops`);
  else fail(`data: troops.json has ${list.length} troops (expected ${EXPECT_TROOPS})`);

  const missingIds = list.filter((t) => !t || typeof t.id !== 'string' || !t.id.trim()).length;
  if (missingIds) fail(`data: ${missingIds} troop(s) have a missing/empty id`);
  else pass('data: every troop has a non-empty id');

  const ids = list.map((t) => t && t.id);
  const seen = new Set();
  const dups = new Set();
  for (const id of ids) {
    if (seen.has(id)) dups.add(id);
    seen.add(id);
  }
  if (dups.size) fail(`data: duplicate troop ids: ${[...dups].join(', ')}`);
  else pass('data: all troop ids are unique');

  const badNames = list.filter((t) => !t || typeof t.name !== 'string' || !t.name.trim()).length;
  if (badNames) fail(`data: ${badNames} troop(s) have a missing/empty name`);
  else pass('data: every troop has a non-empty name');
}

function checkEquipment() {
  const file = path.join(ROOT, 'public', 'data', 'equipment.json');
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`data: cannot read/parse public/data/equipment.json (${e.message})`);
    return;
  }
  equipData = data;

  const topKeys = data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : [];
  const hasShape = ['mechanics', 'common', 'exclusive'].every((k) => k in data);
  if (hasShape) pass(`data: equipment.json top-level keys: ${topKeys.join(', ')}`);
  else fail(`data: equipment.json missing top-level key(s); found: ${topKeys.join(', ')}`);

  if (data.mechanics && typeof data.mechanics === 'object') pass('data: equipment.json mechanics object present');
  else fail('data: equipment.json mechanics is missing or not an object');

  if (!Array.isArray(data.common) || !Array.isArray(data.exclusive)) {
    fail('data: equipment.json common/exclusive must both be arrays');
    return;
  }

  const groupOk = (groups) => groups.every((g) => g && typeof g === 'object' && Array.isArray(g.items));
  if (!groupOk(data.common) || !groupOk(data.exclusive)) {
    fail('data: every common/exclusive group must have an items array');
  } else {
    pass('data: equipment.json groups all have items arrays');
  }

  const commonItems = data.common.reduce((n, g) => n + (Array.isArray(g.items) ? g.items.length : 0), 0);
  const exclusiveItems = data.exclusive.reduce((n, g) => n + (Array.isArray(g.items) ? g.items.length : 0), 0);

  if (data.common.length === EXPECT_COMMON_GROUPS && commonItems === EXPECT_COMMON_ITEMS) {
    pass(`data: equipment.json common has ${data.common.length} groups / ${commonItems} items`);
  } else {
    fail(`data: equipment.json common has ${data.common.length} groups / ${commonItems} items ` +
      `(expected ${EXPECT_COMMON_GROUPS} / ${EXPECT_COMMON_ITEMS})`);
  }
  if (data.exclusive.length === EXPECT_EXCLUSIVE_GROUPS && exclusiveItems === EXPECT_EXCLUSIVE_ITEMS) {
    pass(`data: equipment.json exclusive has ${data.exclusive.length} groups / ${exclusiveItems} items`);
  } else {
    fail(`data: equipment.json exclusive has ${data.exclusive.length} groups / ${exclusiveItems} items ` +
      `(expected ${EXPECT_EXCLUSIVE_GROUPS} / ${EXPECT_EXCLUSIVE_ITEMS})`);
  }

  const all = [
    ...data.common.flatMap((g) => (Array.isArray(g.items) ? g.items : [])),
    ...data.exclusive.flatMap((g) => (Array.isArray(g.items) ? g.items : []))
  ];
  const badNames = all.filter((it) => !it || typeof it.name !== 'string' || !it.name.trim()).length;
  if (badNames) fail(`data: ${badNames} equipment item(s) have a missing/empty name`);
  else pass(`data: every equipment item has a non-empty name (${all.length} items)`);
}

/* ---------- images ---------- */
function checkImages() {
  if (!troopList && !equipData) {
    fail('images: skipped because both data files failed to load');
    return;
  }

  const existsIn = (folder, name) => {
    const base = path.join(ROOT, 'public', 'img', folder, slug(name));
    return EXTS.some((ext) => fs.existsSync(`${base}.${ext}`));
  };

  if (troopList) {
    const missing = [];
    const seen = new Map();
    const dups = [];
    for (const t of troopList) {
      const name = t && t.name;
      if (typeof name !== 'string' || !name.trim()) { missing.push('<missing name>'); continue; }
      const s = slug(name);
      if (seen.has(s) && seen.get(s) !== name) dups.push(`${s} (${seen.get(s)} / ${name})`);
      else seen.set(s, name);
      if (!existsIn('troops', name)) missing.push(`public/img/troops/${s}.{${EXTS.join(',')}} (from "${name}")`);
    }
    if (dups.length) fail(`images: duplicate troop slug(s): ${dups.join('; ')}`);
    if (missing.length) {
      fail(`images: ${missing.length} troop image(s) missing`);
      for (const m of missing) fail(`images: missing ${m}`);
    } else {
      pass(`images: all ${troopList.length} troop images found in public/img/troops/`);
    }
  }

  if (equipData && Array.isArray(equipData.common) && Array.isArray(equipData.exclusive)) {
    const items = [
      ...equipData.common.flatMap((g) => (Array.isArray(g.items) ? g.items : [])),
      ...equipData.exclusive.flatMap((g) => (Array.isArray(g.items) ? g.items : []))
    ];
    const missing = [];
    const seen = new Map();
    const dups = [];
    for (const it of items) {
      const name = it && it.name;
      if (typeof name !== 'string' || !name.trim()) { missing.push('<missing name>'); continue; }
      const s = slug(name);
      if (seen.has(s) && seen.get(s) !== name) dups.push(`${s} (${seen.get(s)} / ${name})`);
      else seen.set(s, name);
      if (!existsIn('equipment', name)) missing.push(`public/img/equipment/${s}.{${EXTS.join(',')}} (from "${name}")`);
    }
    if (dups.length) fail(`images: duplicate equipment slug(s): ${dups.join('; ')}`);
    if (missing.length) {
      fail(`images: ${missing.length} equipment image(s) missing`);
      for (const m of missing) fail(`images: missing ${m}`);
    } else {
      pass(`images: all ${items.length} equipment images found in public/img/equipment/`);
    }
  } else if (equipData) {
    fail('images: skipped equipment images because equipment.json common/exclusive arrays are invalid');
  }
}

/* ---------- module imports / exports ---------- */
function checkModules() {
  const jsDir = path.join(ROOT, 'public', 'js');
  const indexPath = path.join(ROOT, 'public', 'index.html');
  if (!fs.existsSync(jsDir)) { fail('modules: public/js not found'); return; }
  if (!fs.existsSync(indexPath)) { fail('modules: public/index.html not found'); return; }
  const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const sources = new Map(files.map((f) => [f, fs.readFileSync(path.join(jsDir, f), 'utf8')]));
  const exportedNames = (src) => {
    const names = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
    for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
      for (const part of m[1].split(',')) {
        const t = part.trim();
        if (!t) continue;
        const asM = t.match(/\bas\s+([A-Za-z_$][\w$]*)$/);
        names.add(asM ? asM[1] : t);
      }
    }
    return names;
  };
  let importCount = 0, problems = 0;
  for (const [file, src] of sources) {
    for (const m of src.matchAll(/import\s*(?:\{([^}]*)\}|([A-Za-z_$][\w$]*))?\s*from\s*['"](\.\/[^'"]+)['"]/g)) {
      const spec = m[3];
      const target = spec.replace(/\?.*$/, '').replace(/^\.\//, '');
      if (!sources.has(target)) { fail(`modules: ${file} imports missing file ${spec}`); problems++; continue; }
      importCount++;
      if (m[1]) {
        const ex = exportedNames(sources.get(target));
        for (const part of m[1].split(',')) {
          const t = part.trim();
          if (!t) continue;
          const orig = t.split(/\s+as\s+/)[0].trim();
          if (!ex.has(orig)) { fail(`modules: ${file} imports ${orig} from ${spec} but ${target} does not export it`); problems++; }
        }
      }
    }
  }
  const indexText = fs.readFileSync(indexPath, 'utf8');
  for (const m of indexText.matchAll(/(?:src|href)="((?:js|css)\/[^"?#]+)(?:\?[^"]*)?"/g)) {
    if (!fs.existsSync(path.join(ROOT, 'public', m[1]))) { fail(`modules: index.html references missing ${m[1]}`); problems++; }
  }
  if (!problems) pass(`modules: ${importCount} local import(s) resolve; every imported name is exported; index.html assets exist`);
}

/* ---------- run ---------- */
checkVersions();
checkTroops();
checkEquipment();
checkImages();
checkModules();

if (failures > 0) {
  console.log(`\nRESULT: FAIL (${failures} failed check(s))`);
  process.exit(1);
}
console.log('\nRESULT: PASS (all checks passed)');
