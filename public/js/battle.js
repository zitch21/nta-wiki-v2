/* battle.js · 1v1/2v2/3v3 arena — a card-battle simulator driven by the real codex data.
   Everything runs at Lv.6: HP/ATK from troops.json, actives use their Lv.6
   vals, rage is [start, max]. Equipment stats are the midpoint of each roll.
   The fight plays out on the 11×11 field with Manhattan tile distances (same
   as the tactics board): the Red fighter (left, A) always acts first, then
   the Blue fighter (right, B). Each marches on its Movement tiles (4-dir,
   same row as much as possible, detouring around the deadlock flag at (6,6))
   until the enemy is inside its attack range or its active's strike range.
   1v1 simplifications (stated in the UI): multi-target/AoE collapses to the
   single target and ally effects sit idle. */

import { db, state, esc, findTroop, findExclusive, allCommon } from './core.js?v=3.1.12';
import { potState, seasonTotals } from './potential.js?v=3.1.12';
import { effectCategory } from './advisor.js?v=3.1.12';

/* ---------- helpers ---------- */
const rng = Math.random;
const roll = (chance) => rng() < chance;
const mid = (s) => { const m = String(s || '').match(/(\d+)-(\d+)/); return m ? Math.round((+m[1] + +m[2]) / 2) : null; };
const normRoll = (m) => (m === 'low' || m === 'max') ? m : 'avg';
const numRoll = (r, mode) => mode === 'low' ? r[0] : mode === 'max' ? r[1] : (r[0] + r[1]) / 2; /* unrounded midpoint (percent fractions keep .225/.125/.075/.025/.175) */
const intRoll = (r, mode) => mode === 'low' ? r[0] : mode === 'max' ? r[1] : Math.round((r[0] + r[1]) / 2);
const pctRoll = (r, mode) => numRoll(r, mode) / 100;
const bracketsOf = (s) => [...String(s || '').matchAll(/\[(\d+)-(\d+)\]/g)].map((m) => [+m[1], +m[2]]);
const statRoll = (s, mode) => { const b = bracketsOf(s)[0]; return b ? intRoll(b, mode) : (Number(s) || 0); };
const pctMid = (s) => { const n = mid(s); return n === null ? (parseFloat(s) || 0) / 100 : n / 100; };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const R = (n) => Math.max(0, Math.round(n));

/* ---------- the 11×11 field ---------- */
/* the deadlock flag holds the very middle tile — nobody steps on it.
   Distances are Manhattan (|Δr|+|Δc|), exactly like the tactics board. */
const FLAG = { r: 6, c: 6 };
const dist = (p, q) => Math.abs(p.r - q.r) + Math.abs(p.c - q.c);
const onBoard = (p) => p.r >= 1 && p.r <= 11 && p.c >= 1 && p.c <= 11;
const onFlag = (p) => p.r === FLAG.r && p.c === FLAG.c;
const legalTile = (p, oPos) => onBoard(p) && !onFlag(p) && !(oPos && p.r === oPos.r && p.c === oPos.c);
const DIRS4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];

/* BFS step counts from every legal tile to the nearest target tile (flag blocked).
   Accepts one position or an array (multi-source). */
function distField(target, blocked) {
  const d = {};
  const key = (p) => p.r + ',' + p.c;
  const q = [];
  for (const t of (Array.isArray(target) ? target : [target])) {
    if (!t) continue;
    d[key(t)] = 0;
    q.push({ r: t.r, c: t.c });
  }
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    for (const [dr, dc] of DIRS4) {
      const np = { r: cur.r + dr, c: cur.c + dc };
      if (!onBoard(np) || onFlag(np)) continue;
      if (blocked && (Array.isArray(blocked) ? blocked.some((b) => np.r === b.r && np.c === b.c) : (np.r === blocked.r && np.c === blocked.c))) continue;
      const k = key(np);
      if (d[k] !== undefined) continue;
      d[k] = d[key(cur)] + 1;
      q.push(np);
    }
  }
  return d;
}

/* effects that cannot do their job in a 1v1 arena (shown in the setup note) */
export const IDLE_1V1 = {
  'Jade Pendant': 'shields allies, not you',
  'Qiankun Saber': 'splash hits enemies around the target — none here',
  'Spiked Mace': 'kill-nova needs other enemies'
};

/* ------------------------------------------------------------
   Fighter construction (Lv.6)
   ------------------------------------------------------------ */
export function buildFighter(setup, preview = false, rollMode = 'avg') {
  const mode = normRoll(rollMode);
  const t = findTroop(setup.troop);
  if (!t) return null;
  const lv = t.levels['6'];
  const atkRange = lv.atk ? String(lv.atk).split('-').map(Number) : null;

  const f = {
    side: setup.side, troop: t, cls: t.cls, rollMode: mode,
    name: t.name,
    hpMax: lv.hp, hp: lv.hp,
    atkBase: lv.atkAvg, atkCur: lv.atkAvg, atkAvgTroop: lv.atkAvg,
    atkRoll: atkRange && atkRange.length === 2 ? atkRange : null, /* Modao's Erratic swing */
    rageStart: t.rage[0] || 0, rageMax: t.rage[1] || 0,
    rage: t.rage[0] || 0,
    reach: t.atkRange,
    move: t.moveRange,
    exclusive: null, effects: [...(setup.effects || [])].filter(Boolean),
    stacks: setup.stacks || 0,
    /* runtime state */
    shield: 0, timedShield: 0, timedShields: [], shieldExp: 0, shieldExpRounds: 0, skillBlockExp: 0,
    poison: 0, burn: 0, burnDmg: 0, heart: 0, heartDmg: 0, heartSrc: null, bleed: 0, bleedDmg: 0,
    stun: 0, silence: 0, stance: 0, stanceDr: 0, reload: false,
    disarm: 0, inspire: 0, inspireSetRound: -1, inspireAttackRound: -1, block: 0, parry: 0, chopStacks: 0, chopTarget: null,
    dodgeBuff: 0, dodgeTurns: 0, dodgeSetRound: -1, guardStacks: 0, steadyLeft: 0, steadyKill: false,
    healCut: 0, healCutTurns: 0, mirrorSet: null, whipHit: null,
    battleAxeOn: false, copperUsed: false, circleLeech: 0, circleBonus: false,
    longyuanStacks: 0, guillotineAtk: 0, firstStrikeDone: false, silverUsed: false,
    rageFrozen: false, obsidianPhase: 1, dexDodge: 0,
    lamellarDebt: 0, leechShield: 0, goldenShield: 0, mirrorHpBoost: false, longyuanRound: 0,
    dmgDealt: 0, absorbed: 0, dmgBy: { basic: 0, crit: 0, true: 0, poison: 0, burn: 0, bleed: 0, thorns: 0, proc: 0, lamellar: 0 }, newTarget: true
  };

  /* counter passives (e.g. Counter Cavalry) */
  const counter = t.skills.find((s) => s.type === 'passive' && /^Counter /.test(s.name));
  f.counterCls = counter ? sClassOf(counter.name) : null;

  /* per-troop passives */
  for (const s of (t.skills || [])) {
    if (s.type !== 'passive') continue;
    if (s.name === 'Draw') { f.drawReload = true; continue; }
    if (!s.vals) continue;
    const v6 = s.vals.map((v) => v[1]);
    if (s.name === 'Erratic Attack') { const rr = String(v6[0]).split('-').map(Number); f.erratic = { lo: rr[0] || 0, hi: rr.length > 1 ? rr[1] : (rr[0] || 0), pierce: pctMid(v6[1]) }; }
    if (s.name === 'Cavalry Suffer') { const cm = String(v6[0]).match(/(\d+)\s*-\s*(\d+)/); f.cavalrySuffer = cm ? { lo: +cm[1], hi: +cm[2] } : null; }
    if (s.name === 'Anchor') { f.anchorPct = pctMid(v6[0]); }
    if (s.name === 'Shattered Armor') { f.shattered = pctMid(v6[0]); }
    if (s.name === 'Cleave') { f.cleave = pctMid(v6[0]); }
    if (s.name === 'Shield Bash') { f.bash = { mult: pctMid(v6[0]), stun: pctMid(v6[1]) }; }
    if (s.name === 'Trainee Warrior') { f.hpMax += 5 * f.stacks; f.hp += 5 * f.stacks; f.atkBase += 0.5 * f.stacks; }
  }
  f.active = (t.skills || []).find((s) => s.type === 'active') || null;
  f.parryChance = f.troop.name === 'Twin Spearman' ? pctMid((f.active && f.active.vals ? f.active.vals[0][1] : '50%')) : 0;

  /* exclusive arm: stats + signature */
  if (setup.exclusive) {
    const ex = findExclusive(setup.exclusive);
    if (ex && ex.cls === t.name) {
      f.exclusive = ex;
      f.hpMax += statRoll(ex.hp, mode); f.hp += statRoll(ex.hp, mode);
      f.atkBase += statRoll(ex.atk, mode);
      if (ex.fxName === 'Meteor' || /ATK Range \+1/.test(ex.effect)) { /* handled by Meteor Hammer common below */ }
      if (ex.fxName === 'Dexterity') f.dexDodge = 0.30;
      if (ex.fxName === 'Steady Attack') f.steadyLeft = 3;
      if (ex.fxName === 'Enhancement' && f.bash) f.bash.stun = Math.min(1, f.bash.stun + 0.20);
    }
  }

  /* common effects: stat rolls + the sim table */
  f.sim = {};
  for (const name of f.effects) {
    const it = allCommon().find((c) => c.name === name);
    if (!it) continue;
    if (it.hp) { const h = statRoll(it.hp, mode); f.hpMax += h; f.hp += h; }
    if (it.atk) f.atkBase += statRoll(it.atk, mode);
    f.sim[name] = true;
    const rr = bracketsOf(it.effect);
    if (name === 'Crit Blade') { f.critChance = pctRoll(rr[0], mode); f.critMult = pctRoll(rr[1], mode); }
    else if (name === 'Cureblade') f.curebladeHeal = numRoll(rr[0], mode);
    else if (name === 'Meteor Hammer') f.meteorIgnore = pctRoll(rr[0], mode);
    else if (name === 'Dual Axe') f.dualChance = pctRoll(rr[0], mode);
    else if (name === 'Crescent Blade') f.crescentBonus = 1 + pctRoll(rr[0], mode);
    else if (name === 'Longyuan Sword') f.longyuanBonus = 1 + pctRoll(rr[0], mode);
    else if (name === 'Chainmail') f.chainChance = pctRoll(rr[0], mode);
    else if (name === 'Wine Gourd') f.winePct = pctRoll(rr[0], mode);
    else if (name === 'DMG Reflection Armor') f.reflectChance = pctRoll(rr[0], mode);
    else if (name === 'Copper Shield') f.copperPct = pctRoll(rr[0], mode);
    else if (name === 'Golden Axe') f.goldenChance = pctRoll(rr[0], mode);
    else if (name === 'Iron Shield') f.ironDr = pctRoll(rr[0], mode);
    else if (name === 'Leech Sword') f.leechPct = pctRoll(rr[0], mode);
    else if (name === 'Circle Blade') f.circlePct = pctRoll(rr[0], mode);
    else if (name === 'Obsidian Armor') f.obsidianDr = pctRoll(rr[0], mode);
    else if (name === 'Darts') f.dartsPct = pctRoll(rr[0], mode);
    else if (name === 'Rattan Shield') f.rattanDr = pctRoll(rr[0], mode);
    else if (name === 'Mace') f.macePct = pctRoll(rr[0], mode);
    else if (name === 'Qiankun Saber') f.qiankunPct = pctRoll(rr[0], mode);
    else if (name === 'Sunfire Armor') f.sunfireChance = pctRoll(rr[0], mode);
    else if (name === 'Helmet of Calmness') f.helmetPct = pctRoll(rr[0], mode);
    else if (name === 'Pure Gold Shield') f.pureGoldAmp = 1 + pctRoll(rr[0], mode);
    else if (name === 'Silver Serpent Whip') f.whipBonus = 1 + pctRoll(rr[0], mode);
    else if (name === 'Lamellar Cuirass') f.lamellarCap = intRoll(rr[0], mode);
    else if (name === 'Hook Swords') f.hookChance = pctRoll(rr[0], mode);
    else if (name === 'Mirror Armor') { f.mirrorStacks = numRoll(rr[0], mode); f.mirrorCap = 0.04 * f.mirrorStacks; }
    else if (name === 'Battle Axe') f.battleAxeLeech = pctRoll(rr[0], mode);
    else if (name === 'Jade Pendant') f.jadePct = pctRoll(rr[0], mode);
    else if (name === 'Lethal Umbrella') f.umbrellaPct = pctRoll(rr[0], mode);
    else if (name === 'Ring of Burning Heart') f.burningPct = pctRoll(rr[0], mode);
    else if (name === 'Billhook') f.billhookPct = numRoll(rr[0], mode) * 0.06;
    else if (name === 'Bloodrage Belt') f.bloodrageChance = pctRoll(rr[0], mode);
    else if (name === 'Spiked Mace') f.spikedPct = pctRoll(rr[0], mode);
    else if (name === 'Dodge Boots') f.dodgeChance = pctRoll(rr[0], mode);
    else if (name === 'Flying Guillotine') f.guillotinePct = pctRoll(rr[0], mode);
    else if (name === 'Hourglass') f.hourglassChance = pctRoll(rr[0], mode);
    else if (name === 'Blinding Pendant') f.blindingChance = pctRoll(rr[0], mode);
    else if (name === 'Darksteel Staff') f.darksteelPct = pctRoll(rr[0], mode);
  }
  if (f.sim['Meteor Hammer']) f.reach += 1;
  if (f.sim['Helmet of Calmness']) { const h = Math.round(f.hpMax * f.helmetPct); f.hpMax += h; f.hp += h; }
  if (f.sim['Lethal Umbrella']) { f.umbrellaDouble = preview ? 'dr' : (roll(0.5) ? 'atk' : 'dr'); }
  if (f.sim['Time Flag']) {
    const s = seasonTotals('Time Flag');
    if (s.route === 'atk') { f.atkBase += s.chosen; } else { const h = s.chosen; f.hpMax += h; f.hp += h; }
  }
  if (f.sim['Radiant Plate Armor']) {
    const st = potState['Radiant Plate Armor'] || { hp: 0, dr: 0 };
    f.hpMax = Math.round(f.hpMax * (1 + (st.hp || 0) / 100)); f.hp = f.hpMax;
    f.radiantDr = (st.dr || 0) / 100;
  }
  if (f.sim['Thousand Tempered Blade']) {
    const st = potState['Thousand Tempered Blade'] || { atk: 0, leech: 0 };
    f.atkBase = Math.round(f.atkBase * (1 + (st.atk || 0) / 100));
    f.thousandLeech = (st.leech || 0) / 100;
  }
  f.hp = Math.min(f.hp, f.hpMax);
  f.atkCur = f.atkBase;
  if (f.sim['Longyuan Sword']) f.atkCur = f.atkBase = Math.round(f.atkBase * f.longyuanBonus);
  if (f.sim['Lethal Umbrella']) { const up = f.umbrellaPct; f.atkCur = f.atkBase = Math.round(f.atkBase * (f.umbrellaDouble === 'atk' ? 1 + 2 * up : 1 + up)); }
  return f;
}

/* passive name → countered class. Names read "Counter Cavalry / Counter Spearman /
   Counter Bowman / Counter Shield Soldier" — the Shield one must land on "Shieldman". */
const sClassOf = (name) => {
  const m = String(name || '').match(/^Counter\s+(.+)$/);
  if (!m) return null;
  const word = m[1].replace(/\s+Soldier$/i, '').trim().toLowerCase();
  if (word === 'shield' || word === 'shieldman') return 'Shieldman';
  if (word === 'spearman') return 'Spearman';
  if (word === 'bowman') return 'Bowman';
  if (word === 'cavalry') return 'Cavalry';
  return null;
};
/* bow units count as ranged even when a weapon buffs a melee unit's reach (Meteor Hammer, Dagger-axe) */
const isRanged = (f) => f.cls === 'Bowman' || f.troop.id === 'bow-cavalry';

/* attack motions for the arena's animations */
const SKILL_MOTION = {
  'Stab': 'thrust', 'Project': 'spear', 'Disarm': 'slash', 'Whirlwind': 'ring', 'Unbridled Dance': 'spin',
  'Scatter': 'arrow', 'Rapid Fire': 'bolt', 'Poison Arrow': 'poison', 'Fire Arrow': 'fire',
  'Shield': 'buff', 'Shield Stance': 'buff', 'Inspire': 'buff',
  'Charge': 'dash', 'Earthshaker': 'ring', 'Guardian Sword': 'slash', 'Whirling Axe': 'axe',
  'Leap Slash': 'dash', 'Sweep': 'ring', 'Chop': 'slash', 'Collide': 'dash', 'Equestrian Archery': 'arrow'
};
const RANGED_KIND = { 'crossbowman': 'bolt', 'improved-crossbowman': 'bolt', 'toxibowman': 'poison', 'fire-bowman': 'fire' };
const basicMotion = (f) => ((f.cls === 'Bowman' || f.troop.id === 'bow-cavalry') ? (RANGED_KIND[f.troop.id] || 'arrow') : 'slash');

/* live snapshot for the UI */
const vis = (f) => ({
  name: f.name, hp: R(f.hp), hpMax: R(f.hpMax), rage: R(f.rage), rageMax: R(f.rageMax),
  shield: R(f.shield), poison: R(f.poison),
  burn: f.burn > 0 ? R(f.burnDmg) : 0, burnRounds: f.burn, burnIntensity: f.burn > 0 ? (f.burnIntensity || 0) : 0,
  bleed: f.bleed > 0 ? R(f.bleedDmg) : 0, bleedRounds: f.bleed,
  heart: f.heart > 0 ? R(f.heartDmg) : 0, heartRounds: f.heart,
  stun: f.stun, silence: f.silence, disarm: f.disarm, stance: f.stance, healCut: f.healCutTurns,
  dodgePct: f.dodgeTurns ? Math.round((f.dodgeBuff || 0) * 100) : 0, dodgeTurns: f.dodgeTurns,
  parry: f.parry, inspire: f.inspire, block: f.block, reload: !!f.reload, atk: Math.round(f.atkCur)
});

/* ------------------------------------------------------------
   The battle
   ------------------------------------------------------------ */
/* ------------------------------------------------------------
   The team battle engine (1v1, 2v2 and 3v3).
   Teams: Red = 'a' (units a0[, a1[, a2]]), Blue = 'b' (units b0[, b1[, b2]]).
   Placement: each team starts stacked on its edge tile — Red (6,1), Blue (6,11).
   Turn order: Red team first, then Blue team; inside each team Shieldman
   (tank) soldiers act first, then the remaining allies (slot order within each group).
   ------------------------------------------------------------ */
const clamp01 = (n) => Math.max(0, Math.min(1, n));

export function simulateTeamBattle(setupsA, setupsB, rollMode = 'avg') {
  const mode = normRoll(rollMode);
  const mk = (s, team, i) => {
    const f = buildFighter({ ...s, side: team }, false, mode);
    if (!f) return null;
    f.team = team; f.unit = team + i; f.idx = i;
    f.hitOnce = {}; f.skillBlock = 0;
    return f;
  };
  const A = setupsA.filter(Boolean).map((s, i) => mk(s, 'a', i)).filter(Boolean);
  const B = setupsB.filter(Boolean).map((s, i) => mk(s, 'b', i)).filter(Boolean);
  if (!A.length || !B.length) return null;
  const every = () => [...A, ...B];
  const aliveIn = (team) => (team === 'a' ? A : B).filter((u) => u.hp > 0);
  const enemiesOf = (f) => (f.team === 'a' ? B : A).filter((u) => u.hp > 0);
  const alliesOf = (f) => (f.team === 'a' ? A : B).filter((u) => u !== f && u.hp > 0);

  /* placement: every team starts stacked on its own edge tile — Red (6,1), Blue (6,11);
     the stack stays together until each unit moves out on its turn */
  A.forEach((f) => { f.pos = { r: 6, c: 1 }; });
  B.forEach((f) => { f.pos = { r: 6, c: 11 }; });
  const flags = []; /* dropped Army Flags: { id, pos: {r,c}, team, hp, hpMax } */
  let flagSeq = 0;
  const flagSnap = () => flags.map((fl) => ({ id: fl.id, r: fl.pos.r, c: fl.pos.c, team: fl.team, hp: R(fl.hp), hpMax: R(fl.hpMax) }));
  const flagAt = (p) => flags.find((fl) => fl.hp > 0 && fl.pos.r === p.r && fl.pos.c === p.c) || null;
  const enemyFlags = (f) => flags.filter((fl) => fl.hp > 0 && fl.team !== f.team);
  /* dropped-flag HP comes from the Army Flag item text: "drops an Army Flag with [lo-hi] HP" */
  const flagHpRange = () => { const it = allCommon().find((c) => c.name === 'Army Flag'); const m = /(\d+)\s*-\s*(\d+)\s*\]?\s*HP/.exec((it && it.effect) || ''); return m ? { lo: +m[1], hi: +m[2] } : { lo: 2, hi: 4 }; };
  const rollFlagHp = () => { const r = flagHpRange(); return Math.max(1, intRoll([r.lo, r.hi], mode)); };

  const ev = [];
  let round = 0;
  const posAll = () => { const o = {}; for (const u of every()) o[u.unit] = { ...u.pos }; return o; };
  const snapAll = () => { const o = {}; for (const u of every()) o[u.unit] = vis(u); return o; };
  const gap = () => {
    let m = Infinity;
    for (const x of aliveIn('a')) for (const y of aliveIn('b')) m = Math.min(m, dist(x.pos, y.pos));
    return m === Infinity ? null : m;
  };
  const log = (f, k, text, extra) => ev.push({
    r: round, side: f ? f.team : null, unit: f ? f.unit : null, k, text,
    units: snapAll(), pos: posAll(), d: gap(), flags: flagSnap(), ...(extra || {})
  });

  const names = (team) => (team === 'a' ? A : B).map((u) => u.name).join(' & ');
  log(null, 'start', `Red edge: ${names('a')}. Blue edge: ${names('b')} — ${gap()} tiles apart, the deadlock flag owns the centre tile. The Red team acts first.`);

  /* Jade Pendant: at the start, shield the closest allies and block one active-skill hit each.
     Two pendants stack guards (E16): add one charge and keep the later expiry. */
  for (const f of every()) {
    if (!f.sim['Jade Pendant']) continue;
    const allies = alliesOf(f).sort((x, y) => dist(x.pos, f.pos) - dist(y.pos, f.pos)).slice(0, 3);
    for (const al of allies) {
      grantShield(al, f.hpMax * (f.jadePct ?? 0.075), 10);
      al.skillBlock = (al.skillBlock || 0) + 1;
      al.skillBlockExp = Math.max(al.skillBlockExp || 0, 10);
    }
    if (allies.length) log(f, 'buff', `${f.name}'s Jade Pendant shields ${allies.map((u) => u.name).join(', ')} and guards them against one active skill.`, { fx: { type: 'shield', on: allies.map((u) => u.unit), amt: 0, label: 'JADE GUARD' } });
  }

  /* ---------- shared helpers ---------- */
  /* timed shields are tracked per grant as { amt, exp, rounds, freeze } components so a
     later Shield cast never overwrites Jade Pendant's 10-round expiry (E8). Each component
     lives in f.timedShields; f.timedShield is kept as the derived total for snapshots. */
  function syncTimedShield(f) {
    f.timedShield = f.timedShields.reduce((s, c) => s + c.amt, 0);
    if (f.rageFrozen && (f.shield <= 0 || !f.timedShields.some((c) => c.freeze && c.amt > 0))) f.rageFrozen = false;
  }
  function grantShield(f, amount, exp, opts) {
    if (f.hp <= 0) return 0;
    const amt = R(amount * (f.sim['Pure Gold Shield'] ? (f.pureGoldAmp || 1.35) : 1));
    f.shield += amt;
    if (exp) {
      f.timedShields.push({ amt, exp: round + exp, rounds: exp, freeze: !!(opts && opts.freeze) });
      syncTimedShield(f);
    }
    /* Rage freeze belongs to the Shield SKILL cast only ("while self has this Shield") —
       never to other shield sources (Jade Pendant, Pure Gold, Darksteel, Golden Axe…).
       castSkill sets f.rageFrozen = true at cast time; depletion/expiry clears it. */
    return amt;
  }
  /* absorb `amount` from the unit's shield pool; timed components are consumed oldest-first */
  function absorbShield(f, amount) {
    if (!(f.shield > 0) || !(amount > 0)) return 0;
    const absorbed = Math.min(f.shield, amount);
    f.shield -= absorbed;
    let left = absorbed;
    f.timedShields.sort((a, b) => a.exp - b.exp);
    for (const c of f.timedShields) {
      if (left <= 0) break;
      const take = Math.min(c.amt, left);
      c.amt -= take; left -= take;
    }
    f.timedShields = f.timedShields.filter((c) => c.amt > 0);
    if (f.goldenShield > 0) f.goldenShield = Math.max(0, f.goldenShield - absorbed);
    syncTimedShield(f);
    return absorbed;
  }
  function heal(f, amount, why, silent) {
    if (f.hp <= 0) return 0;
    if (f.healCut > 0) amount *= (1 - f.healCut);
    const amt = R(amount);
    const before = f.hp;
    f.hp = Math.min(f.hpMax, f.hp + amt);
    if (!silent && f.hp > before) log(f, 'heal', `${f.name} recovers ${R(f.hp - before)} HP (${why}).`, { fx: { type: 'heal', on: f.unit, amt: R(f.hp - before) } });
    return f.hp - before;
  }
  function gainRage(f, n) {
    if (f.hp <= 0) return;
    if (f.rageMax === 0 || f.rageFrozen || f.silence > 0 || f.stance > 0) return;
    f.rage = Math.min(f.rageMax, f.rage + n);
  }
  /* first-to-act priority: Shieldman 1 > Cavalry 2 > Spearman 3 > Bowman 4; lower slot first */
  const CLASS_RANK = { Shieldman: 1, Cavalry: 2, Spearman: 3, Bowman: 4 };
  const priorityCompare = (x, y) => ((CLASS_RANK[x.cls] || 9) - (CLASS_RANK[y.cls] || 9)) || ((x.idx || 0) - (y.idx || 0));
  const priorityTarget = (list) => list.slice().sort(priorityCompare)[0] || null;
  /* target lock: the enemy a unit targeted/attacked; basic attacks stick to it while it is alive and in range */
  const targetLocks = new Map(); /* attacker unit id -> locked enemy unit id */
  const lockedEnemy = (f) => {
    const id = targetLocks.get(f.unit);
    if (!id) return null;
    const o = enemiesOf(f).find((u) => u.unit === id && u.hp > 0);
    if (!o) { targetLocks.delete(f.unit); return null; }
    return o;
  };
  const lockOn = (f, o) => {
    if (!f || !o || o.hp <= 0) return;
    if (!lockedEnemy(f)) targetLocks.set(f.unit, o.unit);
  };
  const lockTo = (f, o) => { if (f && o && o.hp > 0) targetLocks.set(f.unit, o.unit); };
  const nearestEnemy = (f) => enemiesOf(f).sort((x, y) => (dist(x.pos, f.pos) - dist(y.pos, f.pos)) || (x.hp - y.hp))[0] || null;
  /* primary target: live lock if inside range, else first-to-act enemy inside range, else nearest */
  const primaryTarget = (f, range = f.reach) => {
    const lock = lockedEnemy(f);
    if (lock && dist(lock.pos, f.pos) <= range) return lock;
    const inR = enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= range);
    if (inR.length) return priorityTarget(inR);
    return nearestEnemy(f);
  };
  /* Silver Serpent Whip overrides basic targeting: random among nearest enemies in ATK Range */
  const basicTarget = (f) => {
    if (f.sim['Silver Serpent Whip']) {
      const inR = enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= f.reach);
      if (inR.length) {
        const md = Math.min(...inR.map((u) => dist(u.pos, f.pos)));
        const pool = inR.filter((u) => dist(u.pos, f.pos) === md);
        return pool[Math.floor(rng() * pool.length)];
      }
    }
    return primaryTarget(f, f.reach);
  };
  /* E14: "lowest HP" allies use absolute HP, matching Leap Slash's locked rule (3.1.10) */
  const lowestHpAlly = (f, range) => alliesOf(f).filter((u) => !range || dist(u.pos, f.pos) <= range).sort((x, y) => (x.hp - y.hp) || (x.hpMax - y.hpMax) || (x.idx - y.idx))[0] || null;
  /* E14: active positive buff families on a unit, counted for Inspire's "ally with the lowest buffs".
     Each buff family counts once (stack counters are one buff type, not one per stack). */
  function buffCount(u) {
    let n = 0;
    if (u.inspire > 0) n++;
    if (u.shield > 0 || u.goldenShield > 0) n++;
    if (u.dodgeBuff > 0 && u.dodgeTurns > 0) n++;
    if (u.stance > 0) n++;
    if (u.block > 0) n++;
    if (u.parry > 0) n++;
    if (u.skillBlock > 0) n++;
    if (u.battleAxeOn) n++;
    if (u.guardStacks > 0) n++;
    if (u.steadyLeft > 0 || u.steadyKill) n++;
    if (u.longyuanStacks > 0) n++;
    if (u.circleLeech > 0) n++;
    return n;
  }
  /* skills target only within their own grid range — never via primaryTarget's nearest-enemy fallback (E19) */
  const skillTarget = (f, range) => {
    const lock = lockedEnemy(f);
    if (lock && dist(lock.pos, f.pos) <= range) return lock;
    const inR = enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= range);
    return inR.length ? priorityTarget(inR) : null;
  };
  const flagMult = (f) => {
    let m = 1;
    const near = flags.filter((fl) => fl.hp > 0 && dist(fl.pos, f.pos) <= 2);
    if (near.some((fl) => fl.team === f.team)) m *= 1.2;
    if (near.some((fl) => fl.team !== f.team)) m *= 0.8;
    return m;
  };
  const occupied = (p, except) => every().some((u) => u !== except && u.hp > 0 && u.pos.r === p.r && u.pos.c === p.c);
  const legalTile = (p, mover) => onBoard(p) && !onFlag(p) && !occupied(p, mover) && !flagAt(p);
  function landNear(f, target, d, maxMove = Infinity) {
    const cands = [];
    for (let dr = -d; dr <= d; dr++) {
      const rem = d - Math.abs(dr);
      for (const dc of rem === 0 ? [0] : [-rem, rem]) cands.push({ r: target.pos.r + dr, c: target.pos.c + dc });
    }
    /* E23: never land beyond the dash/charge move bound (no teleporting around obstacles) */
    const legal = cands.filter((p) => legalTile(p, f) && dist(p, f.pos) <= maxMove);
    if (!legal.length) return f.pos;
    const sideCmp = (p) => (f.side === 'a' ? p.c - f.pos.c : f.pos.c - p.c);
    legal.sort((x, y) => (dist(x, f.pos) - dist(y, f.pos)) || (Math.abs(x.r - f.pos.r) - Math.abs(y.r - f.pos.r)) || sideCmp(x) - sideCmp(y));
    return legal[0];
  }
  /* Detour around blockers: BFS over legal tiles (living units, dropped flags and the
     deadlock flag all block) to the closest tile within `wanted` of any living enemy. */
  function detourPath(f, wanted) {
    const key = (p) => p.r + ',' + p.c;
    const start = { r: f.pos.r, c: f.pos.c };
    const prev = new Map([[key(start), null]]);
    const q = [start];
    const goals = enemiesOf(f);
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      if ((cur.r !== start.r || cur.c !== start.c) && goals.some((e) => dist(cur, e.pos) <= wanted)) {
        const steps = [];
        let p = cur;
        while (p && !(p.r === start.r && p.c === start.c)) { steps.unshift({ r: p.r, c: p.c }); p = prev.get(key(p)); }
        return steps;
      }
      for (const [dr, dc] of DIRS4) {
        const np = { r: cur.r + dr, c: cur.c + dc };
        const k = key(np);
        if (prev.has(k) || !legalTile(np, f)) continue;
        prev.set(k, cur);
        q.push(np);
      }
    }
    return null;
  }
  const marchPlans = new Map(); /* unit -> remaining detour steps (survives across turns) */
  function march(f, budget, wanted) {
    const field = distField(enemiesOf(f).map((u) => u.pos), flags.map((fl) => fl.pos));
    const key = (p) => p.r + ',' + p.c;
    let moved = 0;
    const startC = f.pos.c, startR = f.pos.r;
    const path = [];
    let plan = marchPlans.get(f.unit) || null;
    while (moved < budget && nearestEnemy(f) && dist(f.pos, nearestEnemy(f).pos) > wanted) {
      if (plan && plan.length) {
        const nxt = plan[0];
        if (legalTile(nxt, f) && dist(nxt, f.pos) === 1) {
          plan.shift();
          f.pos = { r: nxt.r, c: nxt.c }; moved++;
          path.push({ r: nxt.r, c: nxt.c });
          continue;
        }
        plan = null; /* stale/blocked detour: recompute from the current tile */
      }
      const curD = field[key(f.pos)];
      let best = null, bestScore = null;
      if (curD !== undefined) {
        for (const [dr, dc] of DIRS4) {
          const cand = { r: f.pos.r + dr, c: f.pos.c + dc };
          if (!legalTile(cand, f)) continue;
          const cd = field[key(cand)];
          if (cd === undefined || cd >= curD) continue;
          const sameRow = cand.r === f.pos.r ? 0 : 1;
          const toward = f.side === 'a' ? 11 - cand.c : cand.c;
          const score = [cd, sameRow, toward];
          if (!bestScore || score[0] < bestScore[0] || (score[0] === bestScore[0] && (score[1] < bestScore[1] || (score[1] === bestScore[1] && score[2] < bestScore[2])))) {
            best = cand; bestScore = score;
          }
        }
      }
      if (!best) {
        /* no legal step toward the enemy: route around allies / dropped flags instead of idling */
        const detour = detourPath(f, wanted);
        if (!detour || !detour.length) break;
        plan = detour;
        continue;
      }
      f.pos = best; moved++;
      path.push({ r: best.r, c: best.c });
    }
    if (plan && plan.length) marchPlans.set(f.unit, plan); else marchPlans.delete(f.unit);
    if (!moved) return null;
    const manhattan = Math.abs(f.pos.r - startR) + Math.abs(f.pos.c - startC);
    const nearFlag = path.some((p) => Math.abs(p.r - FLAG.r) + Math.abs(p.c - FLAG.c) === 1);
    const detoured = path.length > manhattan || nearFlag;
    return { text: ` — ${moved} tile${moved === 1 ? '' : 's'}${detoured ? ', swinging around the deadlock flag' : ''}`, path };
  }
  function dropFlag(o) {
    if (!o.sim['Army Flag']) return;
    if (flagAt(o.pos)) {
      log(o, 'note', `${o.name} falls — the dropped Army Flag cannot stack here; only one Army Flag can occupy a location.`);
      return;
    }
    const hp = rollFlagHp();
    const fl = { id: 'f' + (++flagSeq), pos: { ...o.pos }, team: o.team, hp, hpMax: hp };
    flags.push(fl);
    log(o, 'note', `${o.name} falls — the dropped Army Flag has ${hp} HP and swings damage \u00b120% for everyone within 2 tiles.`, { fx: { type: 'flagdrop', flag: { id: fl.id, r: fl.pos.r, c: fl.pos.c, team: fl.team, hp: fl.hp, hpMax: fl.hpMax } } });
  }
  const checkDeaths = () => {
    for (const u of every()) if (u.hp <= 0 && !u.flagDropped) { u.flagDropped = true; dropFlag(u); }
  };

  /* current ATK from base, ramps and timed buffs/debuffs */
  function recalcAtk(f) {
    let mult = 1;
    if (f.disarm > 0) mult *= 0.20;
    if (f.inspire > 0) mult *= 1.15;
    /* E11: flat ATK bonuses (Guillotine stacks, Battle Axe +18) sit inside the multipliers,
       so Disarm -80% and Inspire +15% apply to the full ATK total */
    const flat = (f.guillotineAtk || 0) + (f.battleAxeOn ? 18 : 0);
    f.atkCur = Math.max(1, Math.round((f.atkBase * (1 + 0.01 * (f.longyuanStacks || 0)) + flat) * mult));
  }
  /* Longyuan Sword: roll once per round, after the unit's first action (incl. round 1) */
  function longyuanProc(f) {
    if (!f.sim['Longyuan Sword'] || f.longyuanRound === round) return;
    f.longyuanRound = round;
    if (roll(0.30)) { f.longyuanStacks++; recalcAtk(f); }
  }
  /* credit damage-over-time to whoever applied it — shields absorb it, HP loss capped at remaining HP.
     deferAfterHpLoss: roundStart ticks log the tick line first, then trigger the half-HP
     comebacks, so the event stream shows the HP crossing before the save (1.6). */
  function creditDot(unit, type, amount, victim, deferAfterHpLoss = false) {
    const src = every().find((u) => u.unit === unit);
    if (!(victim.hp > 0) || !(amount > 0)) return 0;
    let left = R(amount), absorbed = 0;
    if (victim.shield > 0) {
      absorbed = absorbShield(victim, left); left -= absorbed;
    }
    const dealt = Math.min(left, Math.max(0, victim.hp));
    victim.hp -= left;
    if (src) { src.dmgDealt += dealt; src.dmgBy[type] += dealt; src.absorbed += absorbed; }
    /* 1.6: half-HP comebacks (Battle Axe / Copper Shield) trigger at EVERY HP-loss site —
       DoT ticks included, at the moment of the loss, not after the rest of roundStart */
    if (dealt > 0 && !deferAfterHpLoss) afterHpLoss(victim);
    return dealt;
  }
  /* Blinding Pendant: any true damage dealt to the wearer may stun its source */
  function blindingCheck(victim, source) {
    if (!source || source.hp <= 0 || !victim.sim['Blinding Pendant']) return;
    if (roll(victim.blindingChance ?? 0.225)) {
      source.stun = Math.max(source.stun, 1);
      log(victim, 'proc', `${victim.name}'s Blinding Pendant stuns ${source.name} for a round.`, { fx: { type: 'status', on: source.unit, label: 'STUN' } });
    }
  }

  /* half-HP come-back effects (Battle Axe, Copper Shield): fires on every HP-loss source, never on corpses */
  function afterHpLoss(o) {
    if (o.hp <= 0) return;
    if (o.sim['Battle Axe'] && !o.battleAxeOn && o.hp <= o.hpMax * 0.5) {
      o.battleAxeOn = true; recalcAtk(o);
      log(o, 'buff', `${o.name} surges — Battle Axe grants +18 ATK and +${R(o.battleAxeLeech * 100)}% leech at half HP.`, { fx: { type: 'buff', on: o.unit, label: 'ATK SURGE' } });
    }
    /* E26: data says "drops below 50%" — strict boundary */
    if (o.sim['Copper Shield'] && !o.copperUsed && o.hp < o.hpMax * 0.5) {
      o.copperUsed = true;
      grantShield(o, o.hpMax * (o.copperPct ?? 0.10));
      heal(o, o.hpMax * 0.30, 'Copper Shield save');
      log(o, 'buff', `${o.name}'s Copper Shield flares — ${R(o.copperPct * 100)}% shield and 30% HP restored.`, { fx: { type: 'shield', on: o.unit, amt: R(o.hpMax * (o.copperPct ?? 0.10)) } });
    }
  }

  /* secondary damage (procs, riders, splashes, DoTs): shields absorb it, credits actual HP loss, no overkill */
  function procDamage(src, target, amount, type, isTrueDmg) {
    if (!(target.hp > 0) || !(amount > 0)) return 0;
    let left = R(amount), absorbed = 0;
    if (target.shield > 0) {
      absorbed = absorbShield(target, left); left -= absorbed;
    }
    const dealt = Math.min(left, Math.max(0, target.hp));
    target.hp -= left;
    target.hp = Math.min(target.hp, target.hpMax);
    if (src) { src.dmgDealt += dealt; src.dmgBy[type] += dealt; src.absorbed += absorbed; }
    /* E7: a kill by a proc (Mace, Billhook, Hook Swords, Qiankun splash…) banks Steady Attack's max-roll charge */
    if (target.hp <= 0 && src && src.team !== target.team && src.exclusive && src.exclusive.fxName === 'Steady Attack') src.steadyKill = true;
    if (dealt > 0) { afterHpLoss(target); if (isTrueDmg) blindingCheck(target, src); }
    return dealt;
  }

  /* dropped Army Flags are objects: each damaging hit/instance removes exactly 1 HP —
     no dodge/parry/block/shields/DR/statuses, no damage credit on f.dmgDealt/dmgBy */
  function hitFlag(f, fl, { kind = 'basic', label = '' } = {}) {
    if (!fl || fl.hp <= 0 || fl.team === f.team || f.hp <= 0) return false;
    if (kind === 'basic') gainRage(f, 2 + (f.sim['Dual Axe'] ? 1 : 0));
    fl.hp = Math.max(0, fl.hp - 1);
    const dead = fl.hp <= 0;
    const pos = { r: fl.pos.r, c: fl.pos.c };
    const id = fl.id;
    if (dead) { const i = flags.indexOf(fl); if (i >= 0) flags.splice(i, 1); } /* remove before logging so the hit snapshot excludes it */
    const prefix = kind === 'basic' ? `${f.name} attacks` : `${f.name}'s ${label} ${kind === 'proc' ? 'splashes' : 'strikes'}`;
    const text = dead ? `${prefix} the Army Flag — the Army Flag is destroyed!` : `${prefix} the Army Flag — ${fl.hp}/${fl.hpMax} HP left.`;
    log(f, kind, text, { fx: { type: 'flaghit', on: id, by: f.unit, pos, dmg: 1, hp: fl.hp, hpMax: fl.hpMax, killed: dead, label: label || null, kind } });
    if (dead) log(f, 'note', `${f.name} destroys the Army Flag at (${pos.r},${pos.c}) — its \u00b120% aura ends.`, { fx: { type: 'flagbreak', on: id, by: f.unit, pos } });
    return true;
  }

  /* ---------- damage pipeline ---------- */
  /* returns true when the attack connects, false when parried, blocked or dodged */
  function attackOnce(f, o, mult, { isSkill = false, extraTrue = 0, label = '' } = {}) {
    if (f.hp <= 0 || o.hp <= 0) return false;
    lockOn(f, o); /* first enemy attacked is locked until it dies */
    if (!isSkill) gainRage(f, 2 + (f.sim['Dual Axe'] ? 1 : 0)); /* D1: rage builds even when dodged/parried/blocked */
    if (f.inspire > 0) f.inspireAttackRound = round; /* E22: cast-round Hourglass attack uses one Inspire round */
    const dd = dist(f.pos, o.pos);

    /* E15: dodge is decided first, so a miss never consumes parry/Charge block/Jade guard */
    const dex = Math.max(0, (o.dexDodge || 0) - 0.10 * Math.max(0, dd - 1));
    const dodge = (f.sim['Meteor Hammer'] ? (1 - (f.meteorIgnore ?? 0.50)) : 1) * ((o.sim['Dodge Boots'] ? (o.dodgeChance ?? 0.225) : 0) + (o.dodgeBuff || 0) + dex);
    if (roll(dodge)) { log(o, 'miss', `${o.name} dodges the ${label || 'attack'}.`, { fx: { type: 'dodge', on: o.unit, by: f.unit } }); return false; }
    if (!isSkill && o.parry > 0 && roll(o.parryChance)) { log(o, 'proc', `${o.name} parries the ${label || 'attack'}.`, { fx: { type: 'parry', on: o.unit, by: f.unit } }); return false; }
    if (o.block > 0) { o.block--; log(o, 'proc', `${o.name} blocks the ${label || 'attack'} completely — the charge's guard negates it.`, { fx: { type: 'block', on: o.unit, by: f.unit } }); return false; }
    if (isSkill && o.skillBlock > 0 && !(o.skillBlockExp && round >= o.skillBlockExp)) { o.skillBlock--; log(o, 'proc', `${o.name}'s Jade Pendant guard absorbs the active skill.`, { fx: { type: 'guard', on: o.unit, by: f.unit } }); return false; }

    const steadyUseCharge = f.steadyLeft > 0;
    const steadyUseKill = !steadyUseCharge && f.steadyKill;
    const steady = !!(f.exclusive && f.exclusive.fxName === 'Steady Attack' && f.atkRoll && (steadyUseCharge || steadyUseKill));
    if (steady) { if (steadyUseCharge) f.steadyLeft--; else f.steadyKill = false; }
    let base = f.atkCur;
    /* random-swing troops: roll the range, then carry over flat ATK bonuses and buffs/debuffs */
    const range = f.atkRoll || (f.erratic ? [f.erratic.lo, f.erratic.hi] : null);
    if (range) {
      const raw = steady ? range[1] : range[0] + rng() * (range[1] - range[0]);
      base = Math.max(1, R((raw + f.atkBase - f.atkAvgTroop) * (f.atkCur / f.atkBase)));
    }
    const cleaveProc = f.cleave ? roll(0.50) : false;
    let dmg = base * mult;

    const notes = [];
    if (steady) notes.push('Steady Attack: max roll');
    if (f.guardStacks > 0) { dmg *= 1 + 0.03 * f.guardStacks; notes.push(`Guardian stacks +${Math.round(f.guardStacks * 3)}%`); f.guardStacks = 0; }
    if (f.counterCls === o.cls) { dmg *= 1.4; notes.push('Counter +40%'); }
    if (o.counterCls === f.cls) { dmg *= 0.60; notes.push(`${o.name}'s Counter guard: attacker ATK \u221240%`); }
    if (f.anchorPct) { dmg *= 1 + f.anchorPct * dd; notes.push(`Anchor +${R(f.anchorPct * dd * 100)}% at ${dd} tiles`); }
    if (f.exclusive && f.exclusive.fxName === 'Guerrilla' && !isRanged(o)) { dmg *= 1.2; notes.push('Guerrilla +20% vs melee'); }
    const fm = flagMult(f);
    if (fm !== 1) { dmg *= fm; notes.push(`Army Flag \u00d7${fm === 1.2 ? '1.2' : fm === 0.8 ? '0.8' : Math.round(fm * 100) / 100}`); }
    if (!isSkill && f.sim['Silver Serpent Whip']) { f.whipHit = f.whipHit || {}; if (!f.whipHit[o.unit]) { dmg *= (f.whipBonus || 1.35); f.whipHit[o.unit] = true; notes.push(`new target +${R(((f.whipBonus || 1.35) - 1) * 100)}%`); } }
    let darksteelNominal = 0;
    if (f.sim['Darksteel Staff'] && !f.hitOnce[o.unit]) {
      const tr = Math.round(o.hpMax * (f.darksteelPct ?? 0.175));
      extraTrue += tr; darksteelNominal = tr;
      notes.push(`Darksteel first strike +${tr} true`);
      f.hitOnce[o.unit] = true;
    }
    if (f.cleave && f.exclusive && f.exclusive.fxName === 'Cleave' && !cleaveProc) { dmg *= 1.3; notes.push('Cleave fork: no proc → +30%'); }
    if (f.shattered && o.shield > 0) { dmg *= 1 + f.shattered; notes.push('Shattered Armor vs shield'); }
    if (f.sim['Crescent Blade']) dmg *= (f.crescentBonus || 1.35);
    const circleRamp = f.sim['Circle Blade'] && f.circleLeech >= 0.30;
    if (circleRamp) { dmg *= 1.3; notes.push('Circle Blade ramped +30%'); }
    if (f.cavalrySuffer && o.cls === 'Cavalry') {
      const cs = f.cavalrySuffer.lo + rng() * (f.cavalrySuffer.hi - f.cavalrySuffer.lo);
      dmg += cs;
      notes.push(`Cavalry Suffer +${R(cs)}`);
    }

    let crit = false;
    if (f.sim['Crit Blade'] && roll(f.critChance)) { dmg *= f.critMult; crit = true; }

    let trueDmg = extraTrue + (f.sim['Darts'] ? dmg * (f.dartsPct ?? 0.35) : 0);
    let atkDmg = dmg - (f.sim['Darts'] ? dmg * (f.dartsPct ?? 0.35) : 0);

    let dr = 0;
    if (o.sim['Iron Shield'] && !isRanged(f)) dr += (o.ironDr ?? 0.225) * (o.hp < o.hpMax * 0.5 ? 2 : 1);
    if (o.sim['Rattan Shield'] && isRanged(f)) dr += (o.rattanDr ?? 0.45) * (o.hp < o.hpMax * 0.5 ? 0.5 : 1);
    if (o.sim['Obsidian Armor']) dr += o.obsidianPhase === 1 ? (o.obsidianDr ?? 0.60) : 0;
    if (o.sim['Mirror Armor']) {
      o.mirrorSet = o.mirrorSet || {}; o.mirrorSet[f.unit] = 1;
      const mStacks = Object.keys(o.mirrorSet).length;
      if (mStacks >= 8 && !o.mirrorHpBoost) { const gain = Math.round(o.hpMax * 0.10); o.hpMax += gain; o.hp += gain; o.mirrorHpBoost = true; }
      dr += Math.min(o.mirrorCap ?? 0.50, 0.04 * mStacks);
    }
    if (o.sim['Lethal Umbrella']) dr += (o.umbrellaPct ?? 0.10) * (o.umbrellaDouble === 'dr' ? 2 : 1);
    if (o.radiantDr) dr += o.radiantDr;
    if (o.stance > 0) dr += o.stanceDr;
    let pierce = 0;
    if (f.erratic) pierce += f.erratic.pierce;
    if (f.counterCls === o.cls) pierce += 0.20;
    if (f.sim['Crescent Blade']) pierce += 0.20;
    dr = clamp01(dr * (1 - pierce));
    atkDmg *= (1 - dr);
    if (o.sim['Chainmail']) {
      atkDmg = Math.max(0, atkDmg - 5);
      const rollsN = 1 + Math.floor(o.hpMax / 50);
      let shaved = 0;
      for (let k = 0; k < rollsN; k++) if (roll(o.chainChance ?? 0.125)) shaved++;
      if (shaved) { atkDmg = Math.max(0, atkDmg - shaved); notes.push(`Chainmail shaves ${shaved} more`); }
    }
    if (o.sim['Obsidian Armor'] && o.obsidianPhase === 2) { atkDmg *= 1.5; trueDmg *= 1.5; }
    if (o.sim['Crescent Blade']) { atkDmg *= 2; trueDmg *= 2; }

    /* crowd helper + Spiked Mace kill nova — shared by normal kills and Flying Guillotine executions (E7) */
    const around = (p, n) => enemiesOf(f).filter((u) => u.hp > 0 && u !== o && dist(u.pos, p) <= n);
    const spikedMaceKill = () => {
      if (!(o.hp <= 0 && f.sim['Spiked Mace'])) return;
      const nova = around(o.pos, 2).slice(0, 8);
      const fnova = enemyFlags(f).filter((fl) => dist(fl.pos, o.pos) <= 2);
      if (nova.length) {
        const nvAmt = R(f.atkCur * (f.spikedPct ?? 0.75));
        for (const u of nova) procDamage(f, u, nvAmt, 'true', true);
        checkDeaths();
        log(f, 'proc', `${f.name}'s Spiked Mace detonates ${o.name}'s death across the pile.`, { fx: { type: 'dot', on: nova.map((u) => u.unit), amt: nvAmt, label: 'SPIKED MACE' } });
      }
      for (const fl of fnova) hitFlag(f, fl, { kind: 'proc', label: 'Spiked Mace' });
    };

    if (f.sim['Flying Guillotine'] && o.hp / o.hpMax < (f.guillotinePct ?? 0.125)) {
      /* E7: execution is a kill — run the full post-kill hook set instead of returning early */
      const exD = R(o.hp);
      o.hp = 0; f.dmgDealt += exD; f.dmgBy.proc += exD; f.guillotineAtk += 1; recalcAtk(f);
      if (f.exclusive && f.exclusive.fxName === 'Steady Attack') f.steadyKill = true;
      if (o.sim['Circle Blade'] && exD > 0) o.circleLeech = Math.min(0.60, (o.circleLeech || 0) + (o.circlePct ?? 0.07));
      if (f.sim['Circle Blade']) { f.circleLeech = 0; f.circleBonus = false; }
      /* E10: Darksteel's first-strike shield is based on the damage actually dealt (here, the execution) */
      if (darksteelNominal > 0) {
        const sh = R(Math.min(darksteelNominal, exD) * 0.4);
        if (sh > 0) grantShield(f, sh);
        notes.push(`Darksteel shield +${sh}`);
      }
      log(f, 'skill', `${f.name} — FLYING GUILLOTINE executes ${o.name} (below ${Math.round((f.guillotinePct ?? 0.125) * 1000) / 10}% HP)!`, { fx: { type: 'exec', on: o.unit, by: f.unit } });
      afterHpLoss(o);
      if (exD > 0 && o.sim['DMG Reflection Armor'] && roll(o.reflectChance ?? 0.30)) {
        const refl = 5 + Math.floor(o.hpMax / 50);
        procDamage(o, f, refl, 'thorns', true);
        log(o, 'proc', `${o.name}'s thorns reflect ${refl} true damage.`, { fx: { type: 'dot', on: f.unit, amt: refl, label: 'THORNS' } });
      }
      spikedMaceKill();
      checkDeaths();
      return f.hp > 0; /* thorns may kill the executor; a dead unit applies no skill riders (1.3) */
    }

    const preHitHp = o.hp;
    const rawAtk = R(Math.max(0, atkDmg));
    const rawTrue = R(Math.max(0, trueDmg));
    /* Lamellar Cuirass: per-hit cap shared by the main hit and its Mace/Billhook/Hook procs; excess is deferred */
    let lamBudget = o.sim['Lamellar Cuirass'] ? (o.lamellarCap || 23) : Infinity;
    let lamExcess = 0;
    const lamHit = (amt) => { if (lamBudget === Infinity) return amt; const kept = Math.max(0, Math.min(amt, lamBudget)); lamBudget -= kept; lamExcess += amt - kept; return kept; };
    let total = lamHit(rawAtk + rawTrue);
    /* split the (capped) hit between the ATK and true components */
    const atkPost = Math.min(rawAtk, total);
    const truePost = total - atkPost;
    const capped = total; /* pre-shield capped hit — the atk/true split ratio stays fixed by it (3.0.32: split AFTER shields, proportionally) */
    let absorbed = 0;
    if (o.shield > 0) {
      absorbed = absorbShield(o, total); total -= absorbed;
      if (absorbed > 0) notes.push(`${R(absorbed)} absorbed by shield`);
    }
    if (absorbed > 0) f.absorbed += absorbed;
    const dealt = Math.min(total, Math.max(0, o.hp)); /* actual HP lost — no overkill credit */
    o.hp -= total;
    o.hp = Math.min(o.hp, o.hpMax);
    let atkDealt = 0, trueDealt = 0;
    if (total > 0) {
      /* split the actual HP loss by the PRE-shield capped components — a shield absorb must
         never push the true share negative or inflate the ATK share past the damage dealt */
      atkDealt = capped > 0 ? Math.round(dealt * (atkPost / capped)) : 0;
      trueDealt = dealt - atkDealt;
      f.dmgDealt += dealt;
      f.dmgBy[crit ? 'crit' : 'basic'] += atkDealt;
      f.dmgBy.true += trueDealt;
      if (o.exclusive && o.exclusive.fxName === 'Guardian Sword') o.guardStacks = (o.guardStacks || 0) + 1;
    }
    if (darksteelNominal > 0) {
      /* E10: 40% of the true damage actually dealt (after Lamellar/shields/overkill), not the nominal roll */
      const dsDealt = rawTrue > 0 ? trueDealt * (darksteelNominal / rawTrue) : 0;
      const sh = R(dsDealt * 0.4);
      if (sh > 0) grantShield(f, sh);
      notes.push(`Darksteel shield +${sh}`);
    }
    if (trueDealt > 0) blindingCheck(o, f);
    if (o.sim['Circle Blade'] && dealt > 0) o.circleLeech = Math.min(0.60, (o.circleLeech || 0) + (o.circlePct ?? 0.07));
    if (o.hp <= 0 && f.exclusive && f.exclusive.fxName === 'Steady Attack') f.steadyKill = true;

    /* on-hit procs */
    if (f.sim['Cureblade'] && total > 0) {
      const cureAmt = (f.curebladeHeal ?? 7) / (f.reach > 2 ? 2 : 1);
      heal(f, cureAmt, 'Cureblade');
      const ally = lowestHpAlly(f, 5);
      if (ally && roll(0.40)) heal(ally, cureAmt, `Cureblade (from ${f.name})`);
    }
    if (f.sim['Golden Axe'] && dealt > 0 && roll(f.goldenChance ?? 0.65)) {
      const want = Math.round(o.hpMax * 0.10);
      const have = Math.max(0, f.goldenShield || 0);
      if (want > have) { const s = grantShield(f, want - have); f.goldenShield = have + s; notes.push(`Golden Axe shield-strike +${s} shield`); }
    }
    if (f.sim['Mace'] && o.hp > 0 && preHitHp > 0) { const bite = lamHit(R(preHitHp * (f.macePct ?? 0.03))); if (bite > 0) { procDamage(f, o, bite, 'proc', false); notes.push(`Mace bites ${bite}`); } }
    if (f.sim['Billhook'] && o.hp > 0) { const bill = lamHit(R(o.atkCur * (f.billhookPct ?? 0.36))); if (bill > 0) { procDamage(f, o, bill, 'proc', false); notes.push(`Billhook +${bill}`); } }
    if (f.sim['Hook Swords'] && o.hp > 0 && roll(f.hookChance ?? 0.25)) {
      const hook = lamHit(R(2 + o.hpMax * (isRanged(f) ? 0.07 : 0.08)));
      if (hook > 0) { procDamage(f, o, hook, 'proc', true); notes.push(`Hook Swords +${hook} true`); }
    }
    if (lamExcess > 0) o.lamellarDebt = (o.lamellarDebt || 0) + lamExcess;
    if (isSkill && o.hp > 0 && f.sim['Ring of Burning Heart'] && roll(0.50)) {
      o.heart = 3; o.heartDmg = R(f.atkCur * (f.burningPct ?? 0.30)); o.heartSrc = f.unit; notes.push('Burning Heart ignites');
    }
    /* crowd procs that need other enemies */
    if (f.sim['Qiankun Saber'] && !isSkill) {
      for (const u of around(o.pos, 1).slice(0, 4)) {
        const sp = R(f.atkCur * (f.qiankunPct ?? 0.45));
        procDamage(f, u, sp, 'true', true);
        notes.push(`Qiankun splashes ${u.name} ${sp} true`);
      }
      for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, o.pos) <= 1)) hitFlag(f, fl, { kind: 'proc', label: 'Qiankun Saber' });
    }
    if (f.cleave && cleaveProc) {
      const clTargets = around(o.pos, 1).slice(0, 4);
      for (const u of clTargets) {
        const cl = R(f.atkCur * (f.cleave || 0.70) * (f.reach > 1 ? 0.5 : 1));
        procDamage(f, u, cl, 'proc', false);
        notes.push(`Cleave hits ${u.name} ${cl}`);
      }
      if (f.exclusive && f.exclusive.fxName === 'Cleave' && clTargets.length) {
        const sh = grantShield(f, 6 * clTargets.length);
        notes.push(`Cleave fork: +${sh} shield`);
      }
      for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, o.pos) <= 1)) hitFlag(f, fl, { kind: 'proc', label: 'Cleave' });
    }

    /* leech */
    let leech = (f.sim['Leech Sword'] ? (f.leechPct ?? 0.30) : 0) + (f.battleAxeOn ? (f.battleAxeLeech ?? 0.20) : 0) + (f.thousandLeech || 0) + f.circleLeech;
    if (leech > 0 && dealt > 0) {
      const drink = dealt * leech;
      const healed = heal(f, drink, 'leech', true);
      /* E17: overflow is the post-heal-cut rounded healing above missing HP — heal-cut loss is not overheal */
      const cutHeal = f.healCut > 0 ? R(drink * (1 - f.healCut)) : R(drink);
      const overflow = Math.max(0, cutHeal - healed);
      if (overflow > 0 && f.sim['Leech Sword']) {
        const room = Math.max(0, 36 - (f.leechShield || 0));
        const sh = Math.min(overflow, room);
        if (sh > 0) { grantShield(f, sh); f.leechShield = (f.leechShield || 0) + sh; }
      }
    }
    if (f.sim['Circle Blade']) { f.circleLeech = 0; f.circleBonus = false; }

    /* rage — basic attacks build Rage; active skills do not give it back */
    if (total > 0) {
      gainRage(o, 1);
      if (o.sim['Bloodrage Belt'] && roll(o.bloodrageChance ?? 0.40)) gainRage(o, 1);
    }

    const kindTxt = isSkill ? 'ACTIVE' : (crit ? 'CRIT' : 'attacks');
    log(f, isSkill ? 'skill' : (crit ? 'crit' : 'basic'),
      `${f.name} ${kindTxt}${label ? ' — ' + label : ''}: ${atkDealt} dmg${trueDealt ? ` + ${trueDealt} true` : ''} → ${o.name} at ${R(Math.max(0, o.hp))}/${R(o.hpMax)} HP${notes.length ? ' (' + notes.join(', ') + ')' : ''}${crit ? ` · crit ×${f.critMult}` : ''}`,
      { fx: { type: 'hit', by: f.unit, on: o.unit, dmg: dealt, absorbed, crit, skill: isSkill ? activeSkill : null, shout: (isSkill && skillShoutPending) ? activeSkill : null, killed: o.hp <= 0, motion: isSkill ? (SKILL_MOTION[activeSkill] || basicMotion(f)) : basicMotion(f) } });
    if (isSkill) skillShoutPending = false;
    afterHpLoss(o);
    if (total > 0 && o.sim['DMG Reflection Armor'] && roll(o.reflectChance ?? 0.30)) {
      const refl = 5 + Math.floor(o.hpMax / 50);
      procDamage(o, f, refl, 'thorns', true);
      log(o, 'proc', `${o.name}'s thorns reflect ${refl} true damage.`, { fx: { type: 'dot', on: f.unit, amt: refl, label: 'THORNS' } });
    }
    if (f.hp <= 0) { checkDeaths(); return false; } /* 1.3: thorns killed the attacker — report a non-landed hit so NO skill rider (poison/burn/bleed/procs) is applied by a dead unit */

    /* Improved Crossbow exclusive: knock the target back a tile at max range */
    if (!isSkill && f.exclusive && f.exclusive.fxName === 'Anchor' && dd === f.reach && o.stance <= 0 && o.hp > 0) {
      const away = f.side === 'a' ? 1 : -1;
      const np = { r: o.pos.r, c: o.pos.c + away };
      if (onBoard(np) && !onFlag(np) && !occupied(np, o) && !flagAt(np)) {
        o.pos.c = np.c;
        log(f, 'move', `${f.name}'s Anchor knocks ${o.name} back a tile.`, { fx: { type: 'text', on: o.unit, label: 'KNOCKED BACK' } });
      }
    }

    /* Spiked Mace: kill nova */
    spikedMaceKill();
    checkDeaths();
    return true;
  }

  /* ---------- actives (Lv.6 vals, real strike ranges, team targeting) ---------- */
  let activeSkill = null; /* name of the skill currently being cast (set by castSkill) */
  let skillShoutPending = false; /* the skill-name callout fires once per cast */
  /* true when the skill's dash/charge has no legal landing -> fizzle without spending rage.
     Target picks MUST mirror the switch cases below — keep in sync. */
  function skillLaneBlocked(f) {
    const sk = f.active; if (!sk) return false;
    const in5 = () => enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= 5);
    switch (sk.name) {
      case 'Charge': { const c = in5(); if (!c.length) return true;
        const t = c.sort((x, y) => dist(y.pos, f.pos) - dist(x.pos, f.pos))[0];
        return dist(landNear(f, t, 1, 5), t.pos) > 1; }
      case 'Leap Slash': { const c = in5(); if (!c.length) return true;
        const t = c.sort((x, y) => x.hp - y.hp)[0];
        return dist(landNear(f, t, 1, 5), t.pos) > 1; }
      case 'Unbridled Dance': { const t = skillTarget(f, skillReach(f)); if (!t) return true;
        const d = Math.min(2, Math.max(1, dist(f.pos, t.pos) - 1));
        return dist(landNear(f, t, d, 4), t.pos) > 2; }
      case 'Collide': { const t = skillTarget(f, skillReach(f)); return !t || dist(t.pos, f.pos) > 2; }
      case 'Equestrian Archery': {
        /* E20: data — if no open adjacent tiles are available, the skill will not activate (Rage kept) */
        return !DIRS4.some(([dr, dc]) => legalTile({ r: f.pos.r + dr, c: f.pos.c + dc }, f));
      }
      default: return false;
    }
  }
  function castSkill(f) {
    const sk = f.active;
    const v = sk.vals ? sk.vals.map((x) => x[1]) : [];
    const P = (i) => pctMid(v[i]);
    const name = sk.name;
    if (skillLaneBlocked(f)) return 'fizzle';
    activeSkill = name;
    skillShoutPending = true;
    f.rage = 0;
    if (f.sim['Dual Axe'] && roll(f.dualChance ?? 0.35)) f.rage = Math.floor(f.rageMax * 0.5);
    if (f.sim['Bloodrage Belt']) heal(f, f.hpMax * 0.04 + f.atkCur * 0.40, 'Bloodrage Belt');

    const inRange = (n) => enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= n);
    const nearest = () => nearestEnemy(f);

    switch (name) {
      case 'Stab': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        const dr = Math.sign(t.pos.r - f.pos.r), dc = Math.sign(t.pos.c - f.pos.c);
        const len = (sk.grid.length || 2) + (f.exclusive && f.exclusive.fxName === 'Stab' ? 1 : 0);
        const line = [];
        for (let i = 1; i <= len; i++) line.push({ r: f.pos.r + dr * i, c: f.pos.c + dc * i });
        const hits = inRange(99).filter((u) => line.some((p) => p.r === u.pos.r && p.c === u.pos.c)).slice(0, 4);
        let cnt = 0;
        for (const u of (hits.length ? hits : [t])) if (attackOnce(f, u, 1.5, { isSkill: true, label: 'Stab' })) cnt++;
        for (const fl of enemyFlags(f).filter((fl) => line.some((p) => p.r === fl.pos.r && p.c === fl.pos.c))) hitFlag(f, fl, { kind: 'skill', label: 'Stab' });
        heal(f, (f.hpMax - f.hp) * 0.30, 'Stab heals 30% of lost HP');
        if (f.exclusive && f.exclusive.fxName === 'Stab' && cnt > 0) {
          /* E9: lasts 3 rounds — don't decrement during the casting round (set-round guard) */
          f.dodgeBuff = Math.min(0.60, 0.15 * cnt); f.dodgeTurns = 3; f.dodgeSetRound = round;
          log(f, 'buff', `${f.name} gains ${Math.round(f.dodgeBuff * 100)}% Dodge for 3 rounds (${cnt} target${cnt === 1 ? '' : 's'} hit).`, { fx: { type: 'buff', on: f.unit, label: 'DODGE +' + Math.round(f.dodgeBuff * 100) + '%' } });
        }
        break;
      }
      case 'Project': {
        const cand = inRange(5);
        if (!cand.length) break;
        const t = cand.sort((x, y) => dist(y.pos, f.pos) - dist(x.pos, f.pos))[0];
        lockTo(f, t);
        /* E28: data — (allied soldier count × own level), capped at 40 (engine runs Lv.6) */
        const allies = alliesOf(f).length;
        const bonus = f.exclusive && f.exclusive.fxName === 'Project' ? Math.min(40, allies * 6) : 0;
        attackOnce(f, t, 1.2, { isSkill: true, label: `Project${bonus ? ` (+${bonus} from ${allies} all${allies === 1 ? 'y' : 'ies'} nearby)` : ''}`, extraTrue: bonus });
        break;
      }
      case 'Disarm': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        const hits = (f.exclusive && f.exclusive.fxName === 'Disarm') ? [t, ...enemiesOf(f).filter((u) => u !== t && dist(u.pos, t.pos) <= 1)].slice(0, 4) : [t];
        for (const u of hits) {
          const landed = attackOnce(f, u, 1.25, { isSkill: true, label: 'Disarm' });
          if (landed && u.hp > 0) { u.disarm = 3; recalcAtk(u); log(f, 'skill', `${f.name}'s Disarm guts ${u.name}'s ATK by 80% for 3 rounds.`, { fx: { type: 'status', on: u.unit, label: 'DISARM' } }); }
        }
        if (f.exclusive && f.exclusive.fxName === 'Disarm') {
          for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, t.pos) <= 1)) hitFlag(f, fl, { kind: 'skill', label: 'Disarm' });
        }
        break;
      }
      case 'Whirlwind': {
        const hits = inRange(2).slice(0, 12);
        const fhits = enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= 2);
        if (!hits.length && !fhits.length) break;
        const bled = [];
        for (const u of hits) {
          const landed = attackOnce(f, u, 0.70, { isSkill: true, label: 'Whirlwind' });
          if (landed && u.hp > 0) { u.bleed = 3; u.bleedDmg = R(f.atkCur * 0.70); u.bleedHealSide = f.side; u.bleedSrc = f.unit; bled.push(u); }
        }
        for (const fl of fhits) hitFlag(f, fl, { kind: 'skill', label: 'Whirlwind' });
        if (bled.length) log(f, 'skill', `${f.name}'s Whirlwind bleeds ${bled.map((u) => u.name).join(' and ')} for ${R(f.atkCur * 0.70)} true per round (3 rounds).`, { fx: { type: 'status', on: bled.map((u) => u.unit), label: 'BLEED' } });
        break;
      }
      case 'Unbridled Dance': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        f.pos = landNear(f, t, Math.min(2, Math.max(1, dist(f.pos, t.pos) - 1)), 4);
        const hits = enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= 2).slice(0, 8);
        for (const u of hits) {
          attackOnce(f, u, 0.35, { isSkill: true, label: 'Unbridled Dance · stage 1' });
          attackOnce(f, u, 0.35, { isSkill: true, label: 'Unbridled Dance · stage 2' });
        }
        for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= 2)) hitFlag(f, fl, { kind: 'skill', label: 'Unbridled Dance' });
        f.parry = f.exclusive && f.exclusive.fxName === 'Unbridled Dance' ? 2 : 1;
        log(f, 'skill', `${f.name} dashes into the pile and dances clear — ${f.parry} round(s) of parry.`, { fx: { type: 'text', on: f.unit, label: `PARRY ${f.parry}` } });
        break;
      }
      case 'Scatter': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        const extras = f.exclusive && f.exclusive.fxName === 'Scatter' ? 4 : 2;
        const others = enemiesOf(f).filter((u) => u !== t && dist(u.pos, f.pos) <= 6).slice(0, extras);
        attackOnce(f, t, 1.0, { isSkill: true, label: 'Scatter' });
        for (const u of others) attackOnce(f, u, 1.0, { isSkill: true, label: `Scatter · extra arrow → ${u.name}` });
        for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= 6)) hitFlag(f, fl, { kind: 'skill', label: 'Scatter' });
        break;
      }
      case 'Rapid Fire': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        attackOnce(f, t, 1.0, { isSkill: true, label: 'Rapid Fire · 1st bolt' });
        attackOnce(f, t, 0.70, { isSkill: true, label: 'Rapid Fire · 2nd bolt' });
        attackOnce(f, t, 0.70, { isSkill: true, label: 'Rapid Fire · 3rd bolt' });
        break;
      }
      case 'Poison Arrow': {
        const cand = inRange(skillReach(f)); if (!cand.length) break;
        let pool = cand;
        if (f.exclusive && f.exclusive.fxName === 'Torment') { const fresh = cand.filter((u) => !(u.stun > 0)); if (fresh.length) pool = fresh; }
        const t = pool[Math.floor(rng() * pool.length)];
        lockTo(f, t);
        const landed = attackOnce(f, t, 1.0, { isSkill: true, label: 'Poison Arrow' });
        /* a dodged arrow carries no riders: no poison, no Agony, no Torment */
        if (landed && t.hp > 0) {
          t.poison += 6; t.poisonSrc = f.unit;
          if (f.exclusive && f.exclusive.fxName === 'Agony') { t.poison += R(f.atkCur); t.healCut = 0.90; t.healCutTurns = 3; }
          log(f, 'skill', `${t.name} is poisoned — ${f.exclusive && f.exclusive.fxName === 'Agony' ? (6 + R(f.atkCur)) : 6} layers, halving after each trigger.`, { fx: { type: 'status', on: t.unit, label: 'POISON' } });
        }
        if (landed && t.hp > 0 && f.exclusive && f.exclusive.fxName === 'Torment' && roll(0.72)) {
          t.stun = Math.max(t.stun, 1);
          log(f, 'skill', `${f.name}'s Torment paralyzes ${t.name} for a round!`, { fx: { type: 'status', on: t.unit, label: 'PARALYZED' } });
        }
        if (landed && t.hp > 0 && f.exclusive && f.exclusive.fxName === 'Agony') {
          log(f, 'skill', `${t.name}'s healing is cut by 90% for 3 rounds.`, { fx: { type: 'status', on: t.unit, label: 'HEAL CUT' } });
        }
        if (landed && f.exclusive && f.exclusive.fxName === 'Destruction') {
          const ex = R(f.atkCur * 1.5);
          if (t.hp > 0) procDamage(f, t, ex, 'true', true);
          const spl = R(ex * 0.5);
          const nearby = enemiesOf(f).filter((u) => u !== t && u.hp > 0 && u.poison > 0 && dist(u.pos, t.pos) <= 2).slice(0, 4);
          for (const u of nearby) procDamage(f, u, spl, 'true', true);
          for (const fl of enemyFlags(f).filter((fl) => dist(fl.pos, t.pos) <= 2)) hitFlag(f, fl, { kind: 'skill', label: 'Destruction' });
          checkDeaths();
          log(f, 'skill', `${f.name}'s Destruction adds ${ex} true damage${nearby.length ? ` and splashes ${spl} onto ${nearby.map((u) => u.name).join(', ')}` : ''}.`, { fx: { type: 'dot', on: [t.unit, ...nearby.map((u) => u.unit)], amt: ex, label: 'DESTRUCTION', groups: [{ on: t.unit, amt: ex }, ...(nearby.length ? [{ on: nearby.map((u) => u.unit), amt: spl }] : [])] } });
        }
        break;
      }
      case 'Inspire': {
        f.inspire = 3; f.inspireSetRound = round; recalcAtk(f);
        const nAllies = f.exclusive && f.exclusive.fxName === 'Inspire' ? 2 : 1;
        /* E14: data says "the ally with the lowest buffs within attack range" (Weaponry excluded) */
        const allies = alliesOf(f)
          .filter((u) => dist(u.pos, f.pos) <= f.reach && !/weaponry/i.test(u.cls || ''))
          .sort((a, b) => (buffCount(a) - buffCount(b)) || (a.hp - b.hp) || (a.idx - b.idx))
          .slice(0, nAllies);
        for (const al of allies) { al.inspire = 3; al.inspireSetRound = round; recalcAtk(al); }
        const on = [f.unit, ...allies.map((u) => u.unit)];
        log(f, 'skill', allies.length ? `${f.name} Inspires itself and ${allies.map((a) => a.name).join(' and ')} — ATK +15% for 3 rounds.` : `${f.name} Inspires itself — ATK +15% for 3 rounds.`, { fx: { type: 'buff', on, label: 'INSPIRE' } });
        break;
      }
      case 'Fire Arrow': {
        const cand = inRange(7); if (!cand.length) break;
        /* avoid re-targeting the same enemy (already burning or last Fire Arrow target)
           while another enemy is in range; only repeat if nobody else is available */
        const fresh = cand.filter((u) => !(u.burn > 0) && u.unit !== f.lastFireArrow);
        const t = priorityTarget(fresh.length ? fresh : cand);
        f.lastFireArrow = t.unit;
        lockTo(f, t);
        const landed = attackOnce(f, t, 0.80, { isSkill: true, label: 'Fire Arrow' });
        if (landed && t.hp > 0) { t.burn = 4; t.burnIntensity = 1; t.burnPeak = false; t.burnDmg = R(f.atkCur * 0.80); t.burnSrc = f.unit; }
        break;
      }
      case 'Shield': {
        const amt = 80 + (f.exclusive && f.exclusive.fxName === 'Shield' ? Math.round(f.hpMax * 0.05) : 0);
        grantShield(f, amt, 3, { freeze: true }); f.rageFrozen = true;
        const ally = lowestHpAlly(f, 5);
        if (ally) { grantShield(ally, amt, 3); log(f, 'skill', `${f.name} raises shields on itself and ${ally.name} for 3 rounds — rage frozen while its own holds.`, { fx: { type: 'shield', on: [f.unit, ally.unit], amt: R(f.shield) } }); }
        else log(f, 'skill', `${f.name} raises a shield for 3 rounds — rage frozen while it holds.`, { fx: { type: 'shield', on: f.unit, amt: R(f.shield) } });
        break;
      }
      case 'Shield Stance': {
        const nearFoes = enemiesOf(f).filter((u) => dist(u.pos, f.pos) <= 1).length;
        f.stance = 3; f.stanceDr = 0.55 + (f.exclusive && f.exclusive.fxName === 'Shield Stance' ? 0.05 * nearFoes : 0);
        log(f, 'skill', `${f.name} locks into Shield Stance — damage taken −${R(f.stanceDr * 100)}%, but cannot act or build rage for 3 rounds.`, { fx: { type: 'buff', on: f.unit, label: 'STANCE' } });
        break;
      }
      case 'Charge': {
        const cand = inRange(5); if (!cand.length) break;
        const t = cand.sort((x, y) => dist(y.pos, f.pos) - dist(x.pos, f.pos))[0];
        lockTo(f, t);
        f.block = 1;
        f.pos = landNear(f, t, 1, 5);
        /* E24: Long Spear's 5%-max-HP extra is part of the hit accounting/fx (true damage) */
        const extra = f.exclusive && f.exclusive.fxName === 'Charge' ? R(f.hpMax * 0.05) : 0;
        attackOnce(f, t, 1.25, { isSkill: true, label: `Charge${extra ? ` (+${extra} from Long Spear)` : ''}`, extraTrue: extra });
        log(f, 'move', `${f.name} charges in — braced: the next incoming attack will be blocked.`, { fx: { type: 'buff', on: f.unit, label: 'BRACE' } });
        break;
      }
      case 'Earthshaker': {
        const hits = inRange(2).slice(0, 12);
        const fhits = enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= 2);
        for (const u of hits) {
          const landed = attackOnce(f, u, 0.70, { isSkill: true, label: 'Earthshaker' });
          if (landed && u.hp > 0) { u.silence = 2; log(f, 'skill', `${u.name} is silenced for 2 rounds.`, { fx: { type: 'status', on: u.unit, label: 'SILENCE' } }); }
        }
        for (const fl of fhits) hitFlag(f, fl, { kind: 'skill', label: 'Earthshaker' });
        if (f.exclusive && f.exclusive.fxName === 'Earthshaker') for (const al of alliesOf(f).filter((u) => u.rage < u.rageMax / 2 && dist(u.pos, f.pos) <= 2)) {
          gainRage(al, 1);
          log(f, 'skill', `${f.name}'s Earthshaker refills ${al.name}'s Rage.`, { fx: { type: 'buff', on: al.unit, label: 'RAGE +1' } });
        }
        if (!hits.length && !fhits.length) log(f, 'note', `${f.name}'s Earthshaker finds no one in reach.`);
        break;
      }
      case 'Guardian Sword': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        const before = t.hp;
        attackOnce(f, t, 1.25, { isSkill: true, label: 'Guardian Sword' });
        /* actual HP lost — raw t.hp goes negative on a lethal hit, so clamp before the delta
           (overkill must never inflate the 80%-of-DMG shield) */
        const dealt = Math.max(0, before - Math.max(0, t.hp));
        if (dealt > 0) {
          grantShield(f, dealt * 0.80, 3);
          log(f, 'skill', `${f.name}'s Guardian Sword grants a shield worth 80% of the damage dealt.`, { fx: { type: 'shield', on: f.unit, amt: R(f.shield) } });
        }
        break;
      }
      case 'Whirling Axe': {
        const cand = inRange(4); if (!cand.length) break;
        let t = cand[Math.floor(rng() * cand.length)];
        lockTo(f, t);
        if (dist(t.pos, f.pos) <= 1 && f.bash) {
          const landed = attackOnce(f, t, f.bash.mult, { isSkill: true, label: 'Shield Bash' });
          if (landed && roll(f.bash.stun) && t.hp > 0) { t.stun = Math.max(t.stun, 1); log(f, 'skill', `${t.name} is stunned by the bash.`, { fx: { type: 'status', on: t.unit, label: 'STUN' } }); }
        } else {
          attackOnce(f, t, 1.0, { isSkill: true, label: 'Whirling Axe' });
          const bounces = f.exclusive && f.exclusive.fxName === 'Enhancement' ? 3 : 1;
          const hitSet = new Set([t.unit]);
          let prev = t;
          for (let b = 0; b < bounces; b++) {
            const nxt = enemiesOf(f).filter((u) => !hitSet.has(u.unit) && dist(u.pos, prev.pos) <= 3).sort((a, c) => dist(a.pos, prev.pos) - dist(c.pos, prev.pos))[0];
            if (!nxt) break;
            hitSet.add(nxt.unit);
            attackOnce(f, nxt, 1.0, { isSkill: true, label: 'Whirling Axe · bounce' });
            prev = nxt;
          }
        }
        break;
      }
      case 'Leap Slash': {
        const cand = inRange(5); if (!cand.length) break;
        const t = cand.sort((x, y) => x.hp - y.hp)[0];
        lockTo(f, t);
        f.pos = landNear(f, t, 1, 5);
        const lost = t.hpMax - t.hp;
        const extra = R(lost * 0.10);
        /* E24: 10%-of-lost-HP bonus is included in the hit's accounting/fx (true damage) */
        const landed = attackOnce(f, t, 1.25, { isSkill: true, label: `Leap Slash (+${extra} from 10% of lost HP)`, extraTrue: extra });
        /* E25: the 85% chain slash is a Leap Slash hit too — within 5 tiles, with its own 10% lost-HP bonus */
        if (landed && f.hp > 0 && f.exclusive && f.exclusive.fxName === 'Leap Slash' && t.hp <= 0 && roll(0.85)) {
          const nxt = enemiesOf(f).filter((u) => u !== t && u.hp > 0 && dist(u.pos, f.pos) <= 5).sort((a, b) => dist(a.pos, f.pos) - dist(b.pos, f.pos))[0];
          if (nxt) {
            const land2 = landNear(f, nxt, 1, 5);
            if (dist(land2, nxt.pos) <= 1) {
              f.pos = land2;
              const extra2 = R((nxt.hpMax - nxt.hp) * 0.10);
              attackOnce(f, nxt, 1.25, { isSkill: true, label: `Leap Slash · 85% chain slash (+${extra2} from 10% of lost HP)`, extraTrue: extra2 });
            }
          }
        }
        break;
      }
      case 'Sweep': {
        const hits = inRange(3).slice(0, 20);
        const fhits = enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= 3);
        const before = f.dmgDealt;
        for (const u of hits) attackOnce(f, u, dist(u.pos, f.pos) <= 1 ? 0.91 : 0.70, { isSkill: true, label: 'Sweep' });
        const dealt = f.dmgDealt - before;
        for (const fl of fhits) hitFlag(f, fl, { kind: 'skill', label: 'Sweep' });
        if (hits.length && dealt > 0 && f.exclusive && f.exclusive.fxName === 'Sweep') heal(f, dealt * 0.20, 'Halberd sweep leech (20%)');
        if (!hits.length && !fhits.length) log(f, 'note', `${f.name}'s Sweep finds no one in reach.`);
        break;
      }
      case 'Chop': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        if (f.chopTarget && f.chopTarget !== t.unit) {
          if (f.exclusive && f.exclusive.fxName === 'Chop') f.chopStacks = Math.round(f.chopStacks * 50) / 100;
          else f.chopStacks = 0;
        }
        f.chopTarget = t.unit;
        const stacks = f.chopStacks + 0.30;
        const landed = attackOnce(f, t, 1.0, { isSkill: true, label: `Chop (+${R(f.atkCur * stacks)} stacking true)`, extraTrue: R(f.atkCur * stacks) });
        if (landed) f.chopStacks = stacks; /* a dodged Chop adds no stack */
        break;
      }
      case 'Collide': {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        /* one cardinal axis toward the target: same column -> vertical, same row -> horizontal, diagonal -> larger |delta| (tie: horizontal) */
        const dR = t.pos.r - f.pos.r, dC = t.pos.c - f.pos.c;
        const dir = (dR === 0 && dC === 0) ? { r: 0, c: f.side === 'a' ? 1 : -1 }
          : (Math.abs(dC) >= Math.abs(dR) ? { r: 0, c: Math.sign(dC) } : { r: Math.sign(dR), c: 0 });
        const origin = { ...f.pos };
        const hits = [];
        for (let i = 1; i <= 2; i++) {
          const p = { r: origin.r + dir.r * i, c: origin.c + dir.c * i };
          const u = enemiesOf(f).find((x) => x.hp > 0 && x.pos.r === p.r && x.pos.c === p.c);
          if (u) hits.push(u);
          const fl = flagAt(p);
          if (fl && fl.team !== f.team) hitFlag(f, fl, { kind: 'skill', label: 'Collide' }); /* own flag just blocks, no damage */
          if (!legalTile(p, f)) break; /* off-board / flag / any living unit's tile stops the charge */
          f.pos = p;
        }
        for (const u of hits) {
          const landed = attackOnce(f, u, 1.0, { isSkill: true, label: 'Collide (breaks shields and stances)' });
          if (!landed) continue; /* a dodged Collide neither shatters, breaks nor stuns */
          if (u.shield > 0) { u.shield = 0; u.timedShield = 0; u.timedShields = []; u.shieldExp = 0; u.shieldExpRounds = 0; u.goldenShield = 0; u.rageFrozen = false; log(f, 'skill', `${f.name}'s Collide shatters ${u.name}'s shield.`, { fx: { type: 'status', on: u.unit, label: 'SHIELD BROKEN' } }); }
          if (u.stance > 0) { u.stance = 0; u.stanceDr = 0; log(f, 'skill', `${f.name}'s Collide breaks ${u.name}'s Shield Stance.`, { fx: { type: 'status', on: u.unit, label: 'STANCE BROKEN' } }); }
          if (f.exclusive && f.exclusive.fxName === 'Collider' && u.hp > 0) { u.stun = Math.max(u.stun, 1); log(f, 'skill', `${u.name} is stunned by the collision.`, { fx: { type: 'status', on: u.unit, label: 'STUN' } }); }
        }
        if (!hits.length) log(f, 'note', `${f.name}'s Collide plows into open ground — no one in the lane.`);
        break;
      }
      case 'Equestrian Archery': {
        let fired = 0;
        const sr = skillReach(f); /* E19: skills stay at their grid range (4), even with Meteor Hammer */
        let budget = Math.min(4, f.move);
        for (let i = 0; i < 4; i++) {
          const t0 = nearestEnemy(f);
          if (t0 && dist(t0.pos, f.pos) > sr && budget > 0) {
            const mv = march(f, 1, sr);
            if (mv) { budget--; log(f, 'move', `${f.name} rides forward${mv.text}.`, { path: mv.path }); } else budget = 0;
          }
          const t = nearestEnemy(f);
          if (!t || dist(t.pos, f.pos) > sr) break;
          lockTo(f, t);
          attackOnce(f, t, i === 0 ? 1.0 : 0.80, { isSkill: true, label: `Equestrian Archery · shot ${i + 1}` });
          fired++;
          const away = f.side === 'a' ? -1 : 1;
          const cand = { r: f.pos.r, c: f.pos.c + away };
          if (legalTile(cand, f) && nearestEnemy(f) && dist(cand, nearestEnemy(f).pos) <= sr) {
            f.pos = cand;
            log(f, 'move', `${f.name} drifts back a tile while nocking the next arrow.`);
          }
        }
        if (!fired) log(f, 'note', `${f.name} cannot bring Equestrian Archery to bear.`);
        break;
      }
      default: {
        const t = skillTarget(f, skillReach(f)); if (!t) break;
        lockTo(f, t);
        attackOnce(f, t, 1.0, { isSkill: true, label: name });
      }
    }
    activeSkill = null;
  }

  function skillReach(f) {
    const sk = f.active;
    if (!sk) return 0;
    const g = sk.grid || {};
    if (sk.name === 'Unbridled Dance') return (g.dash || 4) + (g.radius || 2);
    if (sk.name === 'Stab') return (g.length || 2) + (f.exclusive && f.exclusive.fxName === 'Stab' ? 1 : 0);
    if (g.range) return g.range;
    if (g.length) return g.length;
    if (g.radius) return g.radius;
    return f.reach;
  }

  /* flag targeting: when no enemy is in range, a unit may strike an enemy Army Flag instead */
  const NO_FLAG_SKILL = new Set(['Inspire', 'Shield', 'Shield Stance', 'Charge', 'Leap Slash', 'Collide', 'Equestrian Archery', 'Unbridled Dance']);
  const bestFlag = (f, range) => enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) <= range)
    .sort((a, b) => (dist(a.pos, f.pos) - dist(b.pos, f.pos)) || (a.hp - b.hp))[0] || null;
  const flagFallback = (f, canSkill) => {
    const useSkill = canSkill && f.active && !NO_FLAG_SKILL.has(f.active.name);
    const fl = bestFlag(f, useSkill ? skillReach(f) : f.reach);
    if (!fl) return false;
    if (useSkill && dist(fl.pos, f.pos) > f.reach) {
      activeSkill = f.active.name;
      skillShoutPending = true;
      f.rage = 0;
      if (f.sim['Dual Axe'] && roll(f.dualChance ?? 0.35)) f.rage = Math.floor(f.rageMax * 0.5);
      if (f.sim['Bloodrage Belt']) heal(f, f.hpMax * 0.04 + f.atkCur * 0.40, 'Bloodrage Belt');
      hitFlag(f, fl, { kind: 'skill', label: f.active.name });
      activeSkill = null;
      skillShoutPending = false;
      if (f.drawReload) f.reload = true;
      return true;
    }
    if (dist(fl.pos, f.pos) <= f.reach) {
      hitFlag(f, fl, { kind: 'basic' });
      if (f.drawReload) f.reload = true;
      return true;
    }
    return false;
  };

  /* ---------- per-unit turn ---------- */
  function turn(f) {
    if (f.hp <= 0) return;
    if (f.parry > 0) f.parry--; /* parry holds until the owner's next turn */
    /* E21: stun and Shield Stance tick independently so a stun never extends the stance */
    const wasStunned = f.stun > 0;
    if (wasStunned) { f.stun--; log(f, 'stun', `${f.name} is stunned — loses the round.`); }
    const wasStance = f.stance > 0;
    if (wasStance) { f.stance--; log(f, 'stance', `${f.name} holds Shield Stance (−${R(f.stanceDr * 100)}% damage).`); if (f.stance === 0) f.stanceDr = 0; }
    if (wasStunned || wasStance) return;
    if (f.drawReload && f.reload) { f.reload = false; log(f, 'note', `${f.name} spends the round reloading (Draw).`); return; }

    const canSkill = f.rageMax > 0 && f.rage >= f.rageMax && f.silence <= 0 && f.active;
    /* E19: while casting, close to the skill's own grid range — not a longer Meteor-Hammer reach */
    const wanted = canSkill ? skillReach(f) : f.reach;
    const near = nearestEnemy(f);
    if (near && dist(near.pos, f.pos) > wanted) {
      const mv = march(f, f.move, wanted);
      if (mv) log(f, 'move', `${f.name} marches${mv.text}.`, { path: mv.path });
      const near2 = nearestEnemy(f);
      if (near2 && dist(near2.pos, f.pos) > f.reach && dist(near2.pos, f.pos) > wanted) {
        if (flagFallback(f, canSkill)) longyuanProc(f);
        return;
      }
    }
    const near3 = nearestEnemy(f);
    if (near3 && dist(near3.pos, f.pos) > f.reach && !canSkill) {
      if (flagFallback(f, false)) longyuanProc(f);
      return;
    }

    if (canSkill) {
      if (castSkill(f) === 'fizzle') {
        log(f, 'note', `${f.name}'s ${f.active.name} finds no lane — the charge is blocked.`);
        const ft = basicTarget(f);
        if (ft && dist(ft.pos, f.pos) <= f.reach) { lockTo(f, ft); attackOnce(f, ft, 1.0, { isSkill: false }); if (f.drawReload) f.reload = true; }
        else flagFallback(f, false);
      }
    } else {
      const t = basicTarget(f);
      if (t && dist(t.pos, f.pos) <= f.reach) { lockTo(f, t); attackOnce(f, t, 1.0, { isSkill: false }); }
      else flagFallback(f, false);
      if (f.drawReload) f.reload = true;
    }
    longyuanProc(f); /* Longyuan Sword: 30% chance of +1% ATK after the first action each round (incl. round 1) */
    /* E12: a Draw user who already shot this round must reload — Hourglass cannot bypass it */
    if (f.hp > 0 && f.sim['Hourglass'] && !(f.drawReload && f.reload) && roll(f.hourglassChance ?? 0.15)) {
      log(f, 'proc', `${f.name}'s Hourglass grants a second action!`);
      const t = basicTarget(f);
      if (t && dist(t.pos, f.pos) <= f.reach) { lockTo(f, t); attackOnce(f, t, 1.0, { isSkill: false }); if (f.drawReload) f.reload = true; }
      else flagFallback(f, false);
    }
  }

  /* ---------- round start per unit ---------- */
  function roundStart(f) {
    if (f.hp <= 0) return;
    if (f.poison > 0) {
      const d = f.poison; const pd = creditDot(f.poisonSrc, 'poison', d, f, true);
      f.poison = f.poison <= 1 ? 0 : Math.ceil(f.poison / 2);
      if (pd > 0) blindingCheck(f, every().find((u) => u.unit === f.poisonSrc));
      log(f, 'dot', `${f.name} takes ${d} poison damage (${f.poison} layers left after halving).`, { fx: { type: 'dot', on: f.unit, amt: d, label: 'POISON' } });
      if (pd > 0) afterHpLoss(f); /* 1.6 at the HP-loss moment — logged after the tick so the crossing is visible */
    }
    /* 1.1: a lethal DoT ends roundStart at once — no later DoT block (burn/bleed/heart) may
       tick, log, advance intensity, run Prairie Fire or heal a Two-handed Sword off a corpse */
    if (f.hp <= 0) { checkDeaths(); return; }
    if (f.burnDmg > 0 && f.burn > 0) {
      /* Fire Arrow (D5): tick with the CURRENT intensity, then upgrade/degrade for the next tick: x1 -> x2 -> x3 -> x2 */
      const dmg = f.burnDmg * (f.burnIntensity || 1);
      const bd = creditDot(f.burnSrc, 'burn', dmg, f, true);
      if (bd > 0) blindingCheck(f, every().find((u) => u.unit === f.burnSrc));
      if (f.burnIntensity) {
        f.burnIntensity = f.burnPeak ? Math.max(1, f.burnIntensity - 1) : Math.min(3, f.burnIntensity + 1);
        if (f.burnIntensity === 3) f.burnPeak = true;
      }
      f.burn--;
      log(f, 'dot', `${f.name} burns for ${R(dmg)} true damage${f.burnIntensity ? ` (Intensity ×${f.burnIntensity})` : ''} — ${f.burn} round(s) left.`, { fx: { type: 'dot', on: f.unit, amt: R(dmg), label: 'BURN' } });
      if (bd > 0) afterHpLoss(f); /* 1.6 at the HP-loss moment — logged after the tick so the crossing is visible */
      const pf = every().find((u) => u.unit === f.burnSrc);
      if (pf && pf.hp > 0 && pf.exclusive && pf.exclusive.fxName === 'Prairie Fire') {
        for (const al of alliesOf(pf).filter((u) => dist(u.pos, pf.pos) <= 2)) {
          for (const pu of enemiesOf(al).filter((x) => x !== f && x.hp > 0 && x.burn > 0 && x.burnSrc === al.unit).slice(0, 2)) {
            const pd = pu.burnDmg * (pu.burnIntensity || 1);
            const pdm = creditDot(al.unit, 'burn', pd, pu, true);
            log(al, 'dot', `${al.name}'s fire is roused by Prairie Fire — ${pu.name} burns for ${R(pd)} true damage.`, { fx: { type: 'dot', on: pu.unit, amt: R(pd), label: 'PRAIRIE FIRE' } });
            if (pdm > 0) { blindingCheck(pu, al); afterHpLoss(pu); }
          }
        }
      }
    }
    if (f.hp <= 0) { checkDeaths(); return; }
    if (f.bleedDmg > 0 && f.bleed > 0) {
      const bld = creditDot(f.bleedSrc, 'bleed', f.bleedDmg, f, true);
      if (bld > 0) blindingCheck(f, every().find((u) => u.unit === f.bleedSrc));
      f.bleed--;
      log(f, 'dot', `${f.name} bleeds for ${R(f.bleedDmg)} true damage — ${f.bleed} round(s) left.`, { fx: { type: 'dot', on: f.unit, amt: R(f.bleedDmg), label: 'BLEED' } });
      if (bld > 0) afterHpLoss(f); /* 1.6 at the HP-loss moment — logged after the tick so the crossing is visible */
      const healer = every().find((u) => u.unit === f.bleedSrc && u.hp > 0 && u.exclusive && u.exclusive.fxName === 'Whirlwind' && dist(u.pos, f.pos) <= 2);
      if (healer && bld > 0) heal(healer, f.bleedDmg * 0.40, 'Two-handed Sword drinks 40% of the bleed'); /* only a real (dealt) tick feeds the heal */
    }
    if (f.hp <= 0) { checkDeaths(); return; }
    if (f.heart > 0 && f.heartDmg > 0) {
      const hd = creditDot(f.heartSrc, 'burn', f.heartDmg, f, true);
      f.heart--;
      log(f, 'dot', `${f.name} takes ${f.heartDmg} Burning Heart damage${f.heart ? ` — ${f.heart} round(s) left` : ''}.`, { fx: { type: 'dot', on: f.unit, amt: f.heartDmg, label: 'BURNING HEART' } });
      if (hd > 0) afterHpLoss(f); /* 1.6 at the HP-loss moment — logged after the tick so the crossing is visible */
      if (hd > 0) {
        const hsrc = every().find((u) => u.unit === f.heartSrc);
        /* a dead Burning Heart source must not keep splashing (or be credited damage) */
        if (hsrc && hsrc.hp > 0) {
          blindingCheck(f, hsrc);
          const splDmg = R(hsrc.atkCur * 0.60);
          const adj = enemiesOf(hsrc).filter((u) => u !== f && u.hp > 0 && dist(u.pos, f.pos) <= 1).slice(0, 4);
          const fadj = enemyFlags(hsrc).filter((fl) => dist(fl.pos, f.pos) <= 1);
          if (splDmg > 0 && (adj.length || fadj.length)) {
            for (const u of adj) procDamage(hsrc, u, splDmg, 'true', true);
            for (const fl of fadj) hitFlag(hsrc, fl, { kind: 'proc', label: 'Burning Heart' });
            if (adj.length) log(hsrc, 'dot', `${hsrc.name}'s Burning Heart splashes ${splDmg} true damage onto ${adj.map((u) => u.name).join(', ')}.`, { fx: { type: 'dot', on: adj.map((u) => u.unit), amt: splDmg, label: 'BURNING HEART' } });
          }
        }
      }
    }
    if (f.hp <= 0) { checkDeaths(); return; }
    if (f.lamellarDebt > 0 && f.hp > 0) {
      /* Lamellar Cuirass: deferred excess drains here (all at once when <= 2x cap, else half per round) */
      const lcap = f.lamellarCap || 23;
      const take = f.lamellarDebt <= lcap * 2 ? f.lamellarDebt : Math.ceil(f.lamellarDebt * 0.5);
      f.lamellarDebt -= take;
      f.hp -= take;
      /* E29: the deferred excess is HP removed — credit it to the wearer's own Lamellar bucket
         so teams[t].dmg === sum(dmgBy) stays exact */
      const lamActual = Math.min(take, Math.max(0, f.hp + take));
      if (lamActual > 0) { f.dmgDealt += lamActual; f.dmgBy.lamellar += lamActual; }
      log(f, 'dot', `${f.name} takes ${take} damage from Lamellar Cuirass excess${f.lamellarDebt > 0 ? ` (${f.lamellarDebt} more next round)` : ''}.`, { fx: { type: 'dot', on: f.unit, amt: take, label: 'LAMELLAR' } });
      if (f.hp <= 0) { checkDeaths(); return; }
    }
    afterHpLoss(f);
    /* E8: each timed shield component expires on its own schedule (oldest grants fade first) */
    if (f.timedShields.length) {
      const expired = f.timedShields.filter((c) => round >= c.exp);
      if (expired.length) {
        for (const c of expired) {
          if (c.amt > 0) {
            f.shield = Math.max(0, f.shield - c.amt);
            log(f, 'note', `${f.name}'s shield fades after ${c.rounds || 3} rounds.`);
          }
        }
        f.timedShields = f.timedShields.filter((c) => round < c.exp);
        syncTimedShield(f);
      }
    }
    if (f.skillBlock > 0 && f.skillBlockExp && round >= f.skillBlockExp) { f.skillBlock = 0; f.skillBlockExp = 0; }
    if (f.sim['Wine Gourd']) heal(f, f.hpMax * (f.winePct ?? 0.025), 'Wine Gourd');
    if (f.sim['Sunfire Armor'] && roll(f.sunfireChance ?? 0.35)) {
      const adj = enemiesOf(f).filter((u) => dist(u.pos, f.pos) === 1).slice(0, 4);
      const fadj = enemyFlags(f).filter((fl) => dist(fl.pos, f.pos) === 1);
      if (adj.length || fadj.length) {
        const d = R(f.hpMax * 0.04);
        for (const u of adj) procDamage(f, u, d, 'proc', true);
        for (const fl of fadj) hitFlag(f, fl, { kind: 'proc', label: 'Sunfire Armor' });
        checkDeaths();
        if (adj.length) log(f, 'dot', `${f.name}'s Sunfire Armor scorches ${adj.map((u) => u.name).join(' and ')} for ${d} true damage.`, { fx: { type: 'dot', on: adj.map((u) => u.unit), amt: d, label: 'SCORCH' } });
      }
    }
    if (f.sim['Pure Gold Shield'] && round > 0 && round % 3 === 0) grantShield(f, f.hpMax * 0.04);
    if (f.sim['Helmet of Calmness'] && round > 0 && round % 5 === 0) {
      heal(f, (f.hpMax - f.hp) * 0.20, 'Helmet of Calmness (20% of lost HP)');
      for (const al of alliesOf(f).filter((u) => dist(u.pos, f.pos) <= 1).slice(0, 4)) {
        heal(al, (al.hpMax - al.hp) * 0.20, `Helmet of Calmness (from ${f.name})`);
      }
    }
    if (f.sim['Obsidian Armor'] && round === 6) { f.obsidianPhase = 2; log(f, 'note', `${f.name}'s Obsidian Armor wears off — damage taken +50% from now on.`); }
    recalcAtk(f);
    checkDeaths();
  }

  /* ---------- main loop ---------- */
  /* turn order inside each team: Shieldman 1 > Cavalry 2 > Spearman 3 > Bowman 4,
     slot order within the same class; Red team block first, then Blue team block */
  const teamOrder = (units) => [...units].sort((x, y) =>
    ((CLASS_RANK[x.cls] || 9) - (CLASS_RANK[y.cls] || 9)) || ((x.idx || 0) - (y.idx || 0)));
  const order = () => [...teamOrder(A), ...teamOrder(B)];
  while (round < 40 && aliveIn('a').length && aliveIn('b').length) {
    round++;
    for (const f of order()) roundStart(f);
    if (!aliveIn('a').length || !aliveIn('b').length) break;
    for (const f of order()) {
      if (f.hp > 0) turn(f);
      if (f.disarm > 0) { f.disarm--; recalcAtk(f); } /* Disarm lasts 3 of the target's own turns */
      /* E22: an attack made in the cast round (Hourglass) consumes one Inspire round */
      if (f.inspire > 0 && (f.inspireSetRound !== round || f.inspireAttackRound === round)) { f.inspire--; if (f.inspire === 0) recalcAtk(f); }
      if (f.silence > 0) f.silence--;
      if (f.healCutTurns > 0) { f.healCutTurns--; if (f.healCutTurns === 0) f.healCut = 0; }
      /* E9: Spear's dodge lasts 3 rounds — don't decrement in the round the buff was applied */
      if (f.dodgeTurns > 0 && f.dodgeSetRound !== round) { f.dodgeTurns--; if (f.dodgeTurns === 0) f.dodgeBuff = 0; }
      if (!aliveIn('a').length || !aliveIn('b').length) break;
    }
  }

  let winner;
  if (!aliveIn('a').length && !aliveIn('b').length) winner = 'draw';
  else if (!aliveIn('b').length) winner = 'a';
  else if (!aliveIn('a').length) winner = 'b';
  else {
    const pct = (team) => aliveIn(team).reduce((s, u) => s + u.hp / u.hpMax, 0) / Math.max(1, (team === 'a' ? A : B).length);
    winner = pct('a') > pct('b') ? 'a' : pct('b') > pct('a') ? 'b' : 'draw';
  }

  const teamOut = (team) => {
    const units = team === 'a' ? A : B;
    const dmgBy = { basic: 0, crit: 0, true: 0, poison: 0, burn: 0, bleed: 0, thorns: 0, proc: 0, lamellar: 0 };
    let dmg = 0, absorbed = 0;
    for (const u of units) { dmg += u.dmgDealt; absorbed += u.absorbed || 0; for (const k in dmgBy) dmgBy[k] += u.dmgBy[k]; }
    return { dmg: R(dmg), dmgBy, absorbed: R(absorbed) };
  };
  const wSide = winner === 'a' ? 'a' : winner === 'b' ? 'b' : null;
  const survivors = wSide ? aliveIn(wSide).map((u) => `${u.name} (${R(u.hp)}/${R(u.hpMax)} HP)`).join(' · ') : '';
  log(null, 'end', winner === 'draw'
    ? `Draw after ${round} rounds.`
    : `${wSide === 'a' ? 'Red' : 'Blue'} team wins after ${round} rounds — survivors: ${survivors}. Damage: red ${teamOut('a').dmg} · blue ${teamOut('b').dmg}.`);

  return {
    units: snapAll(), fighters: { ...Object.fromEntries(every().map((u) => [u.unit, u])) },
    events: ev, winner, rounds: round,
    teams: { a: teamOut('a'), b: teamOut('b') },
    teamSizes: { a: A.length, b: B.length },
    survivors: wSide ? aliveIn(wSide).map((u) => u.name) : [],
    flags: flagSnap()
  };
}

/* 1v1 wrapper: keeps the Versus quick-sim dialog's legacy shape (a/b fields) */
export function simulateBattle(setupA, setupB, rollMode = 'avg') {
  const res = simulateTeamBattle([setupA], [setupB], rollMode);
  if (!res) return null;
  for (const e of res.events) {
    e.a = e.units.a0; e.b = e.units.b0;
    e.pa = e.pos.a0; e.pb = e.pos.b0;
  }
  res.a = res.units.a0; res.b = res.units.b0;
  res.setupA = res.fighters.a0; res.setupB = res.fighters.b0;
  res.dmgA = res.teams.a.dmg; res.dmgB = res.teams.b.dmg;
  res.dmgByA = res.teams.a.dmgBy; res.dmgByB = res.teams.b.dmgBy;
  res.absorbedA = res.teams.a.absorbed; res.absorbedB = res.teams.b.absorbed;
  return res;
}

/* win-rate series for teams */
export function simulateTeamSeries(setupsA, setupsB, runs, rollMode = 'avg') {
  const stats = { runs: 0, a: 0, b: 0, draw: 0, rounds: 0, hpA: 0, hpB: 0 };
  for (let i = 0; i < runs; i++) {
    const res = simulateTeamBattle(setupsA, setupsB, rollMode);
    if (!res) return null;
    stats.runs++;
    if (res.winner === 'a') stats.a++;
    else if (res.winner === 'b') stats.b++;
    else stats.draw++;
    stats.rounds += res.rounds;
    /* E27: divide by the built team size (invalid/unknown troop slots are dropped by the battle) */
    const cntA = Math.max(1, res.teamSizes ? res.teamSizes.a : setupsA.filter(Boolean).length);
    const cntB = Math.max(1, res.teamSizes ? res.teamSizes.b : setupsB.filter(Boolean).length);
    const pct = (team) => Object.entries(res.units).filter(([k]) => k[0] === team).reduce((s, [, u]) => s + u.hp / u.hpMax, 0) / (team === 'a' ? cntA : cntB);
    stats.hpA += pct('a'); stats.hpB += pct('b');
  }
  return stats;
}

/* 1v1 series (Versus dialog legacy) */
export function simulateSeries(setupA, setupB, runs, rollMode = 'avg') {
  return simulateTeamSeries([setupA], [setupB], runs, rollMode);
}

/* ------------------------------------------------------------
   Shared setup UI — used by the Versus quick-sim dialog and
   the full Arena view, so both stay in sync.
   ------------------------------------------------------------ */
export function battleDefaults() {
  return {
    a: { troop: state.compare[0] || (db.troops.troops[0] && db.troops.troops[0].id), exclusive: '', effects: ['', '', '', ''], stacks: 0 },
    b: { troop: state.compare[1] || (db.troops.troops[1] && db.troops.troops[1].id), exclusive: '', effects: ['', '', '', ''], stacks: 0 }
  };
}

export function battleTroopOptions(sel) {
  const groups = [...new Set(db.troops.troops.map((t) => t.cls))];
  return groups.map((cls) => `<optgroup label="${esc(cls)}">${db.troops.troops.filter((t) => t.cls === cls).map((t) =>
    `<option value="${t.id}"${sel === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
}

export function battleExclusiveOptions(side) {
  const t = findTroop(side.troop);
  const arms = db.equip.exclusive.flatMap((g) => g.items).filter((x) => t && x.cls === t.name);
  return `<option value="">\u2014 No Exclusive \u2014</option>` + arms.map((x) =>
    `<option value="${esc(x.name)}"${side.exclusive === x.name ? ' selected' : ''}>${esc(x.name)} \u00b7 ${esc(x.fxName)}</option>`).join('');
}

export function battleEffectOptions(side, slot) {
  const taken = side.effects.filter((_, i) => i !== slot);
  const list = allCommon();
  const groups = [['dmg', 'For damage'], ['sur', 'For survival']].map(([cat, label]) =>
    `<optgroup label="${label}">${list.filter((it) => effectCategory(it.name) === cat).map((it) =>
      `<option value="${esc(it.name)}"${side.effects[slot] === it.name ? ' selected' : ''}${taken.includes(it.name) ? ' disabled' : ''}>${esc(it.name)} \u00b7 Lv.${it.lv}</option>`).join('')}</optgroup>`).join('');
  return `<option value="">\u2014 Empty \u2014</option>${groups}`;
}

export function battleSideHtml(key, bt, showIdle = true, rollMode = 'avg') {
  const sideLabel = `Fighter ${key[0].toUpperCase()}${key[1] ? ' ' + (Number(key[1]) + 1) : ''}`;
  const side = bt[key];
  const t = findTroop(side.troop);
  const f = buildFighter({ ...side, side: key }, true, rollMode);
  const labels = side.exclusive ? ['Innate 1', 'Innate 2', 'Smelted 1', 'Smelted 2'] : ['Common 1', 'Common 2', 'Common 3', 'Common 4'];
  const stacksMax = (side.stacks || 0) >= 100;
  const stacksRow = t && t.name === 'Sword&Shield Soldier' ? `
      <div class="bt__stacks">
        <label class="bt__stacks__field"><span>Trainee Warrior stacks</span>
          <input type="number" min="0" max="100" step="10" value="${side.stacks || 0}" data-bt="${key}:stacks">
        </label>
        <label class="bt__stacks__max"><input type="checkbox" data-bt="${key}:stacksMax"${stacksMax ? ' checked' : ''}><span>Max stacks (100)</span></label>
        <small>+0.5 ATK / +5 HP each</small>
      </div>` : '';
  const idle = side.effects.filter((n) => n && IDLE_1V1[n]);
  return `<section class="bt__side bt__side--${key[0]}">
      <label class="sr-only" for="bt-troop-${key}">${sideLabel} troop</label>
      <select class="select" id="bt-troop-${key}" data-bt="${key}:troop">${battleTroopOptions(side.troop)}</select>
      <label class="sr-only" for="bt-ex-${key}">${sideLabel} exclusive arm</label>
      <select class="select" id="bt-ex-${key}" data-bt="${key}:exclusive">${battleExclusiveOptions(side)}</select>
      <div class="bt__fx">
        ${labels.map((lb, i) => `
          <label><span>${lb}</span>
            <select class="select" data-bt="${key}:fx:${i}">${battleEffectOptions(side, i)}</select>
          </label>`).join('')}
      </div>
      ${stacksRow}
      <p class="bt__stats">${f ? `<b>${esc(f.name)}</b> \u00b7 HP <b>${R(f.hpMax)}</b> \u00b7 ATK <b>${R(f.atkCur)}</b>${f.atkRoll ? ` (rolls ${f.atkRoll[0]}\u2013${f.atkRoll[1]})` : ''} \u00b7 Rage <b>${f.rageMax ? f.rageStart + '/' + f.rageMax : 'none'}</b> \u00b7 reach <b>${f.reach}</b>${f.exclusive ? ` \u00b7 <span class="tag tag--ghost">${esc(f.exclusive.fxName)}</span>` : ''}` : 'Pick a troop.'}</p>
      ${(showIdle && idle.length) ? `<p class="bt__idle">Idle in 1v1: ${idle.map(esc).join(', ')}</p>` : ''}
    </section>`;
}

export function battleSetupHtml(bt) {
  return `<div class="bt__grid">
      ${battleSideHtml('a', bt)}
      <div class="bt__vs" aria-hidden="true">VS</div>
      ${battleSideHtml('b', bt)}
    </div>
    <div class="bt__runrow">
      <button type="button" class="btn" data-bt-run>\u2694 Simulate battle</button>
      <span class="muted small">Lv.6 stats, rage bars and actives \u00b7 investment items read your armory calculator settings</span>
    </div>`;
}

/* applies a setup change from a [data-bt] element; mutates bt */
export function applyBattleChange(bt, el) {
  const [key, prop, idx] = el.dataset.bt.split(':');
  const side = bt[key];
  if (!side) return;
  if (prop === 'troop') {
    side.troop = el.value;
    const t = findTroop(side.troop);
    const arms = db.equip.exclusive.flatMap((g) => g.items).filter((x) => t && x.cls === t.name);
    if (!arms.some((x) => x.name === side.exclusive)) side.exclusive = '';
    side.stacks = 0;
  } else if (prop === 'exclusive') {
    side.exclusive = el.value;
  } else if (prop === 'fx') {
    side.effects[Number(idx)] = el.value;
  } else if (prop === 'stacks') {
    side.stacks = Math.max(0, Math.min(100, Number(el.value) || 0));
  } else if (prop === 'stacksMax') {
    side.stacks = el.checked ? 100 : 0;
  }
}
