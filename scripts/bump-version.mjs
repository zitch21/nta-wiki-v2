#!/usr/bin/env node
/* Bump the site version across package.json, public/index.html and public/js/*.js.
   Zero dependencies (node: builtins only).
   Usage: node scripts/bump-version.mjs <newVersion> [--dry-run]
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^\d+\.\d+\.\d+$/;
const TAG_RE = /\?v=([A-Za-z0-9._-]+)/g;
const CHIP_RE = /(<button\b[^>]*\bdata-changelog\b[^>]*>\s*v)([^<\s]+)(\s*<\/button>)/g;
const IMG_V_RE = /(const\s+IMG_V\s*=\s*['"])([^'"]*)(['"])/;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function usage(stream = process.stdout) {
  stream.write('Usage: node scripts/bump-version.mjs <newVersion> [--dry-run]\n');
}

function die(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

/* ---------- args ---------- */
const argv = process.argv.slice(2);
let dryRun = false;
let newVersion = null;
for (const arg of argv) {
  if (arg === '--dry-run') dryRun = true;
  else if (arg === '-h' || arg === '--help') { usage(); process.exit(0); }
  else if (arg.startsWith('-')) die(`unknown option "${arg}"`);
  else if (newVersion === null) newVersion = arg;
  else die(`unexpected extra argument "${arg}"`);
}
if (!newVersion) { usage(process.stderr); die('missing <newVersion>'); }
if (!SEMVER.test(newVersion)) die(`invalid version "${newVersion}" (expected x.y.z, e.g. 3.0.30)`);

/* ---------- collect files ---------- */
const pkgPath = path.join(ROOT, 'package.json');
const indexPath = path.join(ROOT, 'public', 'index.html');
const jsDir = path.join(ROOT, 'public', 'js');
const corePath = path.join(jsDir, 'core.js');

if (!fs.existsSync(pkgPath)) die('package.json not found');
if (!fs.existsSync(indexPath)) die('public/index.html not found');
if (!fs.existsSync(jsDir)) die('public/js directory not found');

const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort()
  .map((f) => path.join(jsDir, f));
const targetFiles = [indexPath, ...jsFiles];

/* ---------- current version ---------- */
let pkgRaw;
let pkg;
try {
  pkgRaw = fs.readFileSync(pkgPath, 'utf8');
  pkg = JSON.parse(pkgRaw);
} catch (e) {
  die(`cannot read/parse package.json: ${e.message}`);
}
const oldVersion = pkg.version;
if (typeof oldVersion !== 'string' || !SEMVER.test(oldVersion)) {
  die(`package.json version "${oldVersion}" is not x.y.z`);
}

/* ---------- pre-flight consistency checks ---------- */
const originals = new Map();
const mismatches = [];
let tagTotal = 0;

for (const file of targetFiles) {
  const text = fs.readFileSync(file, 'utf8');
  originals.set(file, text);
  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(line))) {
      tagTotal++;
      const tag = m[1];
      if (tag !== oldVersion) {
        mismatches.push(`${rel(file)}:${idx + 1} has ?v=${tag} (package.json says ${oldVersion})`);
      }
    }
  });
}

/* IMG_V whose value does not start with '?v=' would not be caught by the ?v= scan. */
let imgVCoveredByTagScan = false;
if (fs.existsSync(corePath)) {
  const core = originals.get(corePath);
  const m = core.match(IMG_V_RE);
  if (m) {
    imgVCoveredByTagScan = m[2].startsWith('?v=');
    if (!imgVCoveredByTagScan) {
      const raw = m[2];
      const tag = raw.startsWith('?v=') ? raw.slice(3) : raw;
      if (tag !== oldVersion) {
        mismatches.push(`${rel(corePath)} IMG_V is "${raw}" (package.json says ${oldVersion})`);
      }
    }
  }
}

/* Footer version chip in index.html. */
const indexText = originals.get(indexPath);
const chipMatches = [...indexText.matchAll(CHIP_RE)];
if (chipMatches.length === 0) {
  mismatches.push(`${rel(indexPath)} footer version chip (button[data-changelog]) not found`);
} else {
  for (const cm of chipMatches) {
    if (cm[2] !== oldVersion) {
      mismatches.push(`${rel(indexPath)} footer chip shows v${cm[2]} (package.json says ${oldVersion})`);
    }
  }
}

if (mismatches.length) {
  console.error(`ERROR: version sources disagree with package.json (${oldVersion}):`);
  for (const line of mismatches) console.error(`  - ${line}`);
  process.exit(1);
}

/* ---------- no-op ---------- */
if (newVersion === oldVersion) {
  const prefix = dryRun ? 'DRY RUN: ' : '';
  console.log(`${prefix}version is already ${oldVersion}; validated ${tagTotal} ?v= tag(s), IMG_V and footer chip — nothing to change.`);
  process.exit(0);
}

/* ---------- plan replacements ---------- */
const tagReplaceRe = new RegExp(`\\?v=${esc(oldVersion)}(?![A-Za-z0-9._-])`, 'g');
const chipReplaceRe = new RegExp(
  `(<button\\b[^>]*\\bdata-changelog\\b[^>]*>\\s*v)${esc(oldVersion)}(\\s*</button>)`, 'g');
const imgVPlainRe = new RegExp(
  `(const\\s+IMG_V\\s*=\\s*['"])${esc(oldVersion)}(['"])`, 'g');
const pkgVersionRe = /("version"\s*:\s*")([^"]*)(")/;

const plans = [];
let totalReplacements = 0;

for (const file of targetFiles) {
  const original = originals.get(file);
  let content = original;
  let count = 0;
  const notes = [];

  const isIndex = file === indexPath;
  const isCore = file === corePath;

  if (isIndex) {
    let chipCount = 0;
    content = content.replace(chipReplaceRe, (_, a, b) => { chipCount++; return `${a}${newVersion}${b}`; });
    count += chipCount;
    if (chipCount) notes.push(`footer chip: ${chipCount}`);
  }

  if (isCore && fs.existsSync(corePath)) {
    const m = original.match(IMG_V_RE);
    if (m && !m[2].startsWith('?v=')) {
      let imgCount = 0;
      content = content.replace(imgVPlainRe, (_, a, b) => { imgCount++; return `${a}${newVersion}${b}`; });
      count += imgCount;
      if (imgCount) notes.push(`IMG_V: ${imgCount}`);
    }
  }

  let tagCount = 0;
  content = content.replace(tagReplaceRe, () => { tagCount++; return `?v=${newVersion}`; });
  count += tagCount;
  if (tagCount) {
    let note = `?v= tags: ${tagCount}`;
    if (isCore) {
      const m = original.match(IMG_V_RE);
      if (m && m[2] === `?v=${oldVersion}`) note += ' (incl. IMG_V)';
    }
    notes.push(note);
  }

  if (content !== original) {
    plans.push({ file, content, count, notes });
    totalReplacements += count;
  }
}

/* package.json version field */
const pkgMatch = pkgRaw.match(pkgVersionRe);
if (!pkgMatch) die('could not locate "version" field in package.json');
if (pkgMatch[2] !== oldVersion) die(`package.json "version" is "${pkgMatch[2]}" but parsed version is "${oldVersion}"`);
const newPkgRaw = pkgRaw.replace(pkgVersionRe, (_, a, b, c) => `${a}${newVersion}${c}`);
if (newPkgRaw !== pkgRaw) {
  plans.push({ file: pkgPath, content: newPkgRaw, count: 1, notes: ['version field: 1'] });
  totalReplacements += 1;
}

/* ---------- apply / report ---------- */
if (dryRun) {
  console.log(`DRY RUN — planned version bump ${oldVersion} -> ${newVersion} (no files written)`);
} else {
  console.log(`Version bump ${oldVersion} -> ${newVersion}`);
}

if (plans.length === 0) {
  console.log('No files would change.');
  process.exit(0);
}

for (const plan of plans) {
  const noteStr = plan.notes.length ? ` (${plan.notes.join('; ')})` : '';
  console.log(`  ${dryRun ? 'would update' : 'updated'} ${rel(plan.file)}: ${plan.count} replacement(s)${noteStr}`);
  if (!dryRun) fs.writeFileSync(plan.file, plan.content, 'utf8');
}
console.log(`Summary: ${plans.length} file(s) ${dryRun ? 'would change' : 'changed'}, ${totalReplacements} replacement(s)${dryRun ? ' planned' : ''}.`);
