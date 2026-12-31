/* advisor.js · The Quartermaster — an offline rulebook that rates forge builds.
   Not a cloud AI: every number and sentence below is hand-authored from the
   real effect text in data/equipment.json (rolls, HP/ATK, class synergies in
   data/troops.json). It scores four axes the smiths actually care about —
   maximum damage, 1v1 burst, solo survivability and crowd survivability —
   then writes a verdict, per-effect reads, warnings and next-pick advice. */

import { db, esc, bar, allCommon, findExclusive } from './core.js';

/* ------------------------------------------------------------
   The rulebook.
   a = axis contributions: dm max/sustained damage · bu single-target burst ·
   ao damage vs many · d1 defense vs one · dN defense vs many ·
   he healing/shields · ut utility & tempo (rage, control, actions).
   t = short tags shown on pool cards. q = danger tag.
   r = the quartermaster's read of the effect.
   ------------------------------------------------------------ */
const COMMON_META = {
  'Cureblade': { a: { he: 2.2, d1: .8 }, t: ['sustain'], r: 'Heals a little on every effective hit and sometimes patches the weakest ally nearby \u2014 long fights favour you.' },
  'Crit Blade': { a: { bu: 3.2, dm: 1.2 }, t: ['crit'], r: 'A [20-40]% chance of a [150-180]% crit \u2014 the cheapest burst in the smithy.' },
  'Meteor Hammer': { a: { dm: .8, bu: .8, ut: .8 }, t: ['reach'], r: '+1 ATK Range and [30-70]% Dodge piercing \u2014 pokes from safety and catches evasive duelists.' },
  'Dual Axe': { a: { ut: 3, bu: 1.2 }, t: ['rage'], r: 'Every attack banks 1 extra Rage, and skills may refund 50% more \u2014 the active fires sooner.' },
  'Crescent Blade': { a: { dm: 3.8, bu: 1.8, d1: -3, dN: -3 }, t: ['glass'], q: true, r: 'Deals [20-50]% more damage but takes 100% more \u2014 a true glass blade.' },
  'Longyuan Sword': { a: { dm: 2.8, bu: .6 }, t: ['ramp'], r: 'ATK +[10-20]% up front, then +1% after the first attack each round with no stack cap.' },

  'Chainmail': { a: { d1: 2.4, dN: 2.2 }, t: ['armor'], r: 'Flat \u22125 damage on every hit taken, and the roll grows with your max HP pool.' },
  'Wine Gourd': { a: { he: 1.8, dN: .6 }, t: ['sustain'], r: '[1-4]% of max HP back at the start of every round \u2014 slow but relentless.' },
  'DMG Reflection Armor': { a: { dN: 1.8, d1: 1, dm: .6 }, t: ['thorns'], r: 'Reflects true damage when struck \u2014 scales with your HP and punishes swarms that mob you.' },
  'Copper Shield': { a: { d1: 2.4, dN: 1.8, he: .8 }, t: ['panic save'], r: 'A one-time save at half HP: a [5-15]% max-HP shield plus a 30% HP restore.' },
  'Golden Axe': { a: { d1: 1.4, he: 1.2 }, t: ['sustain'], r: 'A [50-80]% chance to shield-strike on every hit \u2014 offense that pays into defense.' },
  'Iron Shield': { a: { d1: 3.4, dN: 1.6 }, t: ['armor', 'melee only'], r: 'Melee damage \u2212[10-35]%, doubled below half HP \u2014 the standard anvil, but arrows ignore it.' },

  'Leech Sword': { a: { he: 2.8, dm: .4 }, t: ['sustain'], r: 'Leeches [10-50]% of damage dealt; overflow above your limit becomes shield.' },
  'Circle Blade': { a: { he: 2.2, dm: 1 }, t: ['sustain'], r: 'Leech ramps as you take hits, and the +30% hit when it peaks rewards trading.' },
  'Obsidian Armor': { a: { d1: 2.6, dN: 2.6 }, t: ['tempo armor'], q: true, r: '[40-80]% damage reduction for the first 5 rounds, then +50% taken for the rest \u2014 win fast.' },
  'Radiant Plate Armor': { a: { d1: .4 }, t: ['needs recasts'], q: true, r: 'Empty as forged: each smithy recast adds +1% max HP or +1% damage reduction, up to 50.' },
  'Thousand Tempered Blade': { a: { dm: .4 }, t: ['needs recasts'], q: true, r: 'Empty as forged: each recast adds +1% ATK or +1% Leech, up to 50 \u2014 a long-term project.' },

  'Darts': { a: { dm: 2.8, bu: 1 }, t: ['true dmg'], r: '[20-50]% of your damage becomes true damage \u2014 cuts straight through armor and shields.' },
  'Rattan Shield': { a: { d1: 3.2, dN: 1.4 }, t: ['cover', 'ranged only'], r: 'Ranged damage \u2212[30-60]%, halved below half HP \u2014 melee still stings you.' },
  'Mace': { a: { dm: 1.8, bu: .8 }, t: ['anti-tank'], r: 'Bites for [1-5]% of the target\u2019s current HP \u2014 loves fat, healthy foes, hates the nearly dead.' },
  'Army Flag': { a: { ut: 1, dN: .6 }, t: ['team', 'on death'], q: true, r: 'Only matters once you fall: the dropped flag swings ally and enemy damage by 20% within 2 tiles.' },
  'Qiankun Saber': { a: { ao: 3.4, dm: 1.6, bu: .8 }, t: ['aoe'], r: 'Basic attacks splash [30-60]% ATK true damage onto up to 4 enemies huddled by the target.' },
  'Sunfire Armor': { a: { ao: 1.8, dN: .4 }, t: ['aoe'], r: 'Each round may scorch up to 4 adjacent enemies for true damage equal to 4% of your max HP.' },
  'Helmet of Calmness': { a: { d1: 1.8, dN: 1.8, he: 1.4 }, t: ['bulwark'], r: 'Max HP +[10-20]%, and a 20% HP restore for you and up to 4 allies every 5 rounds.' },
  'Pure Gold Shield': { a: { d1: 1.8, dN: 1.8, he: 1 }, t: ['shields'], r: 'A 4% max-HP shield every 3 rounds that also amplifies every other shield by [20-50]%.' },
  'Silver Serpent Whip': { a: { dm: 1.4, bu: .8 }, t: ['skirmish'], r: 'Auto-targets the nearest enemy, and fresh targets eat +[20-50]% damage.' },

  'Lamellar Cuirass': { a: { d1: 3.8, dN: 3.4 }, t: ['anvil'], r: 'Caps any single hit at [15-30] damage \u2014 nothing one-shots you; chip damage still does.' },
  'Hook Swords': { a: { bu: 2.2, dm: 1.6 }, t: ['duelist'], r: 'A [15-35]% chance of a true-damage hook that scales with the target\u2019s max HP.' },
  'Mirror Armor': { a: { dN: 3, d1: 1.4 }, t: ['crowd wall'], r: 'Stacks 4% damage reduction per different attacker, up to [10-15] stacks \u2014 born for focus fire.' },
  'Battle Axe': { a: { dm: 2, he: 1.4 }, t: ['comeback'], r: 'The first drop to half HP grants +3\u00d7level ATK and +[10-30]% Leech \u2014 a second wind, once.' },
  'Jade Pendant': { a: { dN: 1.8, ut: .6 }, t: ['escort'], r: 'Shields your 3 nearest allies and eats one active skill hit \u2014 squad armor, not personal armor.' },
  'Lethal Umbrella': { a: { dm: 1.6, d1: 1.4, dN: .8 }, t: ['all-round'], r: 'ATK +[5-15]%, damage taken \u2212[5-15]%, and one of the two is doubled at random.' },
  'Ring of Burning Heart': { a: { dm: 1.8, ao: 2.4, bu: .8 }, t: ['burn', 'aoe'], r: 'Skills may ignite Burning Heart: [20-40]% ATK true damage per round, splashing to poisoned neighbours.' },
  'Billhook': { a: { dm: 1.4, bu: .6 }, t: ['anti-tank'], r: 'Extra damage equal to ([4-8]\u00d7level)% of the target\u2019s ATK \u2014 skewers heavy hitters.' },
  'Bloodrage Belt': { a: { he: 1.8, ut: 2.2 }, t: ['rage', 'sustain'], r: 'The first skill each turn heals 4% HP + 40% ATK; taking hits may refund extra Rage.' },
  'Spiked Mace': { a: { ao: 3.2, bu: .8 }, t: ['sweeper'], r: 'Kills detonate ([50-100]% ATK) true damage on up to 8 enemies within 2 tiles.' },

  'Dodge Boots': { a: { d1: 3.4, dN: 2.8 }, t: ['dodge'], r: 'A [10-35]% chance to dodge everything \u2014 unreliable, but it rolls every single hit.' },
  'Flying Guillotine': { a: { bu: 3, dm: 1.4, ao: .4 }, t: ['executioner'], r: 'Slays targets under [5-20]% HP and stacks ATK forever \u2014 snowballs through weak lines.' },
  'Time Flag': { a: { dm: .8 }, t: ['seasonal'], q: true, r: 'Season-by-season farming: +(3+level)\u00d710 HP or +(3+level) ATK \u2014 strategic-map value, not battle value.' },
  'Hourglass': { a: { ut: 2.8, bu: .8, dm: .6 }, t: ['tempo'], r: 'A [5-25]% chance to act 2 rounds \u2014 an extra action multiplies every other effect on this bench.' },
  'Blinding Pendant': { a: { d1: 1.4, dN: 1.4, ut: .8 }, t: ['control'], r: 'True damage taken may stun the attacker for a round \u2014 chip and true-damage meta hates you.' },
  'Darksteel Staff': { a: { dm: 1.8, bu: 1.4, he: 1 }, t: ['skirmish'], r: 'First hit on each new target: +([10-25]% max HP) true damage and a shield worth 40% of it.' }
};

const WEAPON_META = {
  'Spear': { a: { dm: 1.2, d1: .8 }, t: ['reach'], r: 'Stab reaches 1 tile deeper, and every target hit banks 15% Dodge \u2014 safety through reach.' },
  'Lance': { a: { dm: 2.2 }, t: ['formation'], r: 'Project scales with nearby allies (cap 40\u00d7level) \u2014 strongest inside a formation, weakest alone.' },
  'Dagger-axe': { a: { ao: 1, ut: 1, dN: .6 }, t: ['control'], r: 'Disarm strips up to 4 enemies around the target \u2014 control before damage.' },
  'Modao Saber': { a: { bu: 2.2, dm: 1.4 }, t: ['opener'], r: 'Erratic Attack rolls wild damage; Steady Attack forces the max roll on the first 3 swings and after every kill.' },
  'Two-handed Sword': { a: { ao: 1.6, he: 1.2 }, t: ['bleed'], r: 'Whirlwind bleeds up to 12 targets and feeds you 40% of the bleed as HP.' },
  'Double Halberds': { a: { ao: 1.2, d1: 1.2 }, t: ['parry'], r: 'The dance ends with +1 round of parry \u2014 a tempo skirmisher\u2019s weapon.' },
  'Wood Shield': { a: { d1: 1.4, dN: 1 }, t: ['guardian'], r: 'Every shield you grant grows by 5% of your max HP.' },
  'Heavy Shield': { a: { dN: 2.4 }, t: ['anvil'], r: '\u22125% damage taken per enemy around you \u2014 the middle of the melee is home.' },
  'Long Spear': { a: { dm: 1.4, d1: .4 }, t: ['charge'], r: 'Charge adds 5% of your max HP as damage \u2014 tanky troops hit harder than they look.' },
  'Iron Hammer': { a: { ut: 1.8 }, t: ['banner'], r: 'Earthshaker refills Rage for nearby allies below half \u2014 a banner, not a blade.' },
  'Sword&Shield': { a: { dm: 1, d1: .6 }, t: ['guardian'], r: 'Every hit taken out of your turn charges the next swing by +3%.' },
  'Axe&Shield': { a: { ao: 1.4, ut: .6 }, t: ['control'], r: 'Whirling Axe bounces +2 more and Shield Bash stuns 20% more often.' },
  'Longbow': { a: { ao: 2.4 }, t: ['volley'], r: 'Scatter turns the extra attack into 4 arrows \u2014 rain, not duels.' },
  'Crossbow': { a: { d1: 1.4 }, t: ['skirmish'], r: '30% dodge against attacks that fades with distance \u2014 keeps range, keeps safe.' },
  'Toxibow \u00b7 Torment': { a: { ut: 1.8, dN: .8 }, t: ['poison', 'control'], r: 'Poison Arrow may paralyze \u2014 a locked-down enemy deals zero.' },
  'Toxibow \u00b7 Agony': { a: { dm: 1.6, bu: .8 }, t: ['poison'], r: 'Agony stacks poison with 100% ATK and cuts the target\u2019s healing \u2014 anti-sustain.' },
  'Toxibow \u00b7 Destruction': { a: { dm: 1.8, ao: 1.8 }, t: ['poison', 'aoe'], r: 'Destruction adds true damage to the arrow and splashes half across the poisoned line.' },
  'Hunter\'s Bow': { a: { ao: 1 }, t: ['volley'], r: 'Inspire reaches +1 more target \u2014 team damage, quietly.' },
  'Improved Crossbow': { a: { ut: 1.2, d1: .6 }, t: ['control'], r: 'Anchor knocks the target back a tile at max range \u2014 buys breathing room.' },
  'Bow of Fire': { a: { ao: 1.4, dm: .6 }, t: ['fire'], r: 'Prairie Fire chains your flame to allies\u2019 fire \u2014 a coordinated line, not a lone archer.' },
  'Great Sword': { a: { bu: 2, dm: 1 }, t: ['momentum'], r: 'Leap Slash kills have an 85% chance to chain into another slash \u2014 momentum on the charge.' },
  'Halberd': { a: { he: 1.4, ao: .8 }, t: ['sweep'], r: 'Sweep leeches 20% \u2014 cavalry that refills mid-charge.' },
  'Guandao': { a: { dm: 1.6, ao: .4 }, t: ['momentum'], r: 'Chop keeps 50% of its stacked damage when you switch targets \u2014 no ramp is ever wasted.' },
  'Sledge Hammer': { a: { ao: 1.2, ut: 1.2 }, t: ['control'], r: 'Collider stuns up to 4 knocked-up enemies \u2014 crowd control on hooves.' },
  'Recurve Bow': { a: { dm: 1.2, d1: .4 }, t: ['skirmish'], r: 'Guerrilla hits melee chasers for +20% ATK \u2014 punishes anyone who closes in.' },
  'Mountain Splitting Axe': { a: { dm: 1.6, he: .8 }, t: ['cleave'], r: 'Cleave either pays 6 shield per target hit, or deals +30% damage \u2014 value either way.' }
};

/* ---------- axes & grades ---------- */
const AXES = [
  ['dm', 'Max damage'],
  ['bu', 'Burst \u00b7 1v1'],
  ['t1', 'Survive solo'],
  ['tN', 'Survive crowd']
];
const KEYS = ['dm', 'bu', 'ao', 'd1', 'dN', 'he', 'ut'];

function gradeOf(n) {
  if (n >= 8) return ['S', 's'];
  if (n >= 6) return ['A', 'a'];
  if (n >= 4) return ['B', 'b'];
  if (n >= 2.5) return ['C', 'c'];
  if (n >= 1) return ['D', 'c'];
  return ['F', 'f'];
}
const norm10 = (v) => Math.max(0, Math.min(10, v));

/* how much one effect moves each displayed axis */
function deltas(meta) {
  const a = meta ? meta.a : {};
  return {
    dm: (a.dm || 0) + (a.ao || 0) * 0.35,
    bu: (a.bu || 0) + (a.ut || 0) * 0.2,
    t1: (a.d1 || 0) + (a.he || 0) * 0.5,
    tN: (a.dN || 0) + (a.he || 0) * 0.35 + (a.ut || 0) * 0.1
  };
}
const power = (meta) => meta ? KEYS.reduce((s, k) => s + Math.max(0, meta.a[k] || 0), 0) : 0;
const byName = (name) => allCommon().find((it) => it.name === name);

/* ---------- the score ---------- */
export function scoreBuild(f) {
  const w = findExclusive(f.weapon);
  const picks = [...(f.innates || []), ...(f.smelts || [])].map(byName).filter(Boolean);
  const sum = { dm: 0, bu: 0, ao: 0, d1: 0, dN: 0, he: 0, ut: 0 };
  const add = (meta) => { if (meta) KEYS.forEach((k) => { sum[k] += meta.a[k] || 0; }); };
  add(w ? WEAPON_META[w.name] : null);
  picks.forEach((p) => add(COMMON_META[p.name]));
  return {
    w, picks, sum,
    disp: {
      dm: norm10(sum.dm + sum.ao * 0.35),
      bu: norm10(sum.bu + sum.ut * 0.2),
      t1: norm10(sum.d1 + sum.he * 0.5),
      tN: norm10(sum.dN + sum.he * 0.35 + sum.ut * 0.1)
    }
  };
}

/* ---------- the verdict ---------- */
const ARCHETYPES = {
  executioner: 'Executioner',
  duelist: 'Duelist',
  glass: 'Glass blade',
  bruiser: 'Sustain bruiser',
  anvil: 'The anvil',
  breaker: 'Line breaker',
  tempo: 'Tempo engine',
  sergeant: 'Line sergeant',
  skirmisher: 'Skirmisher',
  shieldline: 'Shield line'
};
const ARCH_LEADS = {
  executioner: 'Front-loaded and lethal \u2014 this kit exists to delete one target before the second exchange.',
  duelist: 'Tuned for the 1v1: enough damage to threaten and just enough guard to win long trades.',
  glass: 'All edge, no shield. It kills first or it dies first \u2014 there is no third ending.',
  bruiser: 'Hits and heals in the same breath \u2014 it wants long, grindy fights it can out-last.',
  anvil: 'Built to be hit. Park it where the damage lands and let the line behind it do the killing.',
  breaker: 'Scales with enemy count \u2014 point it at the thickest crowd on the field.',
  tempo: 'Wins on action economy: more Rage and more rounds than the enemy plan allows.',
  sergeant: 'Balanced kit \u2014 it can hold the line and still punch back.',
  skirmisher: 'Mobile, poke-first kit \u2014 it wins by choosing which trades happen at all.',
  shieldline: 'Defensive front-liner \u2014 survives crowds comfortably, closes out kills slowly.'
};

function verdictOf(s) {
  const { disp, sum, picks, w } = s;
  if (!w) return null;
  if (!picks.length) {
    return { id: 'bare', title: 'Bare signature', lead: WEAPON_META[w.name] ? WEAPON_META[w.name].r : 'Add four Common effects to hear the full verdict.' };
  }
  const kill = disp.dm + disp.bu;
  const wall = disp.t1 + disp.tN;
  const names = picks.map((p) => p.name);
  const crescent = names.includes('Crescent Blade');
  let id;
  if (sum.ao >= 7) id = 'breaker';
  else if (kill >= 11 && wall <= 6) id = disp.bu >= 6 ? 'executioner' : (crescent ? 'glass' : 'duelist');
  else if (kill >= 8 && wall <= 4) id = crescent ? 'glass' : 'duelist';
  else if (wall >= 9 && kill <= 7) id = 'anvil';
  else if (sum.he >= 3.5 && kill >= 7) id = 'bruiser';
  else if (sum.ut >= 4.5) id = 'tempo';
  else if (kill >= 7 && wall >= 7) id = 'sergeant';
  else if (wall >= 7) id = 'shieldline';
  else id = kill >= wall ? 'skirmisher' : 'shieldline';
  return { id, title: ARCHETYPES[id], lead: ARCH_LEADS[id] };
}

/* ---------- tips ---------- */
function tipsOf(s) {
  const { picks, disp, sum, w } = s;
  const tips = [];
  const names = picks.map((p) => p.name);
  const has = (n) => names.includes(n);
  const push = (pr, danger, text) => tips.push({ pr, danger, text });

  if (has('Crescent Blade') && disp.t1 < 4) push(1, true, 'Crescent Blade doubles the damage you take, and this bench barely mitigates \u2014 one bad trade ends you.');
  if (disp.dm + disp.bu >= 12 && disp.t1 + disp.tN <= 5) push(2, true, 'Full glass cannon: the first mistake ends the duel. One slot of guard (Iron Shield, Dodge Boots) buys insurance.');
  if (has('Obsidian Armor')) push(3, true, 'Obsidian Armor\u2019s protection stops after round 5, then turns against you \u2014 this build wants short fights.');
  if (has('Iron Shield') && !has('Rattan Shield')) push(4, false, 'Iron Shield only blunts melee \u2014 ranged companies will still sting at full price.');
  if (has('Rattan Shield') && !has('Iron Shield')) push(4, false, 'Rattan Shield only stops ranged \u2014 melee attackers walk straight through it.');
  if (has('Iron Shield') && has('Rattan Shield')) push(4, false, 'Melee and ranged damage are both covered \u2014 few matchups can pick a clean angle on you.');
  if (has('Lamellar Cuirass')) push(4, false, 'The Cuirass caps big hits but pays for them as chip damage over turns \u2014 a heal nearby keeps the ledger balanced.');
  if (names.filter((n) => (COMMON_META[n] || {}).a && (COMMON_META[n].a.he || 0) >= 1.5).length >= 3 && disp.dm + disp.bu < 8) {
    push(4, false, 'Three healing sources \u2014 you will out-last nearly anything, but the offense is thin for it.');
  }
  if ((has('Radiant Plate Armor') || has('Thousand Tempered Blade'))) push(5, false, 'A recast effect is nearly empty as forged \u2014 budget up to 50 smithy recasts before judging it.');
  if (has('Army Flag')) push(5, false, 'The Flag only plants when you die \u2014 it strengthens the army, not this unit.');
  if (has('Time Flag')) push(6, false, 'Time Flag pays out season by season on the strategic map, not inside battles.');
  if (has('Hourglass')) push(5, false, 'Every extra round from the Hourglass multiplies your damage, your actives and your healing alike.');

  /* real class data: rage cost of the mapped troop's active */
  const troop = w ? db.troops.troops.find((t) => t.name === w.cls) : null;
  const active = troop && troop.skills.find((sk) => sk.type === 'active');
  if (troop && active && troop.rage[1]) {
    const gens = names.filter((n) => n === 'Dual Axe' || n === 'Bloodrage Belt');
    if (gens.length) push(5, false, `${active.name} costs ${troop.rage[0]}/${troop.rage[1]} Rage \u2014 ${gens.join(' + ')} brings the signature online sooner.`);
    else push(6, false, `${active.name} costs ${troop.rage[0]}/${troop.rage[1]} Rage and this build has no Rage engine \u2014 Dual Axe or Bloodrage Belt would speed it up.`);
  }

  const trueDmg = names.filter((n) => ['Darts', 'Hook Swords', 'Qiankun Saber', 'Ring of Burning Heart', 'Spiked Mace', 'Darksteel Staff', 'Sunfire Armor', 'Flying Guillotine'].includes(n));
  if (trueDmg.length >= 2) push(5, false, `Two sources of true damage \u2014 armor lines and damage reduction mean little against this kit.`);
  if (sum.ao >= 6) push(5, false, 'Built for crowds: fields, sieges and chokepoints are where this kit earns its keep.');
  if (disp.t1 + disp.tN >= 12 && disp.dm + disp.bu <= 5) push(4, false, 'You will out-last almost anything on the field \u2014 the cost is that kills come slowly.');

  return tips.sort((a, b) => a.pr - b.pr).slice(0, 4);
}

/* ---------- next recruits ---------- */
const REASON = { dm: 'max damage', bu: 'adds burst', t1: 'hardens duels', tN: 'holds crowds', all: 'all-round value' };

function recruitsOf(f, s) {
  if (!s.w || s.picks.length >= 4) return null;
  const mine = f.target === 'innate' ? f.innates : f.smelts;
  if (mine.length >= 2) return { full: true, label: f.target };
  const picked = new Set([...f.innates, ...f.smelts]);
  const offer = f.pool8 && f.target === 'innate' ? f.pool8 : allCommon().map((i) => i.name);
  const cands = offer.map(byName).filter((it) => it && !picked.has(it.name));
  if (!cands.length) return { full: false, label: f.target, list: [] };

  /* aim at the weakest displayed axis; a balanced build just takes raw power */
  const weakest = AXES.reduce((lo, [k]) => (s.disp[k] < s.disp[lo] ? k : lo), 'dm');
  const balanced = AXES.every(([k]) => s.disp[k] >= 6);
  const scored = cands.map((it) => {
    const meta = COMMON_META[it.name] || { a: {} };
    const d = deltas(meta);
    const aim = balanced ? power(meta) : d[weakest] * 2 + power(meta) * 0.3;
    const top = Object.entries(d).sort((x, y) => y[1] - x[1])[0];
    const reason = balanced || top[1] < 0.8 ? REASON.all : REASON[top[0]];
    return { name: it.name, aim, reason };
  }).sort((a, b) => b.aim - a.aim).slice(0, 3);
  return { full: false, label: f.target, weakest: balanced ? null : weakest, list: scored };
}

/* ---------- per-pick grades ---------- */
/* single effects max out around 4 points on one axis, so they grade on a tighter scale */
function pickGrade(n) {
  if (n >= 3.2) return ['S', 's'];
  if (n >= 2.4) return ['A', 'a'];
  if (n >= 1.6) return ['B', 'b'];
  if (n >= 0.9) return ['C', 'c'];
  return ['D', 'c'];
}

function pickGrades(picks) {
  return picks.map((p) => {
    const d = deltas(COMMON_META[p.name]);
    const top = Object.entries(d).sort((x, y) => y[1] - x[1])[0][1];
    const [letter, cls] = pickGrade(Math.max(0, top));
    return { name: p.name, letter, cls };
  });
}

/* ---------- markup helpers ---------- */
export function effectTagChips(name) {
  const meta = COMMON_META[name];
  if (!meta || !meta.t.length) return '';
  return `<span class="pool__tags">${meta.t.slice(0, 2).map((t) =>
    `<span class="tag ${meta.q ? 'tag--red' : 'tag--ghost'}">${esc(t)}</span>`).join('')}</span>`;
}

export function weaponRead(name) {
  const meta = WEAPON_META[name];
  return meta ? `<p class="advisor__sigread"><b>Quartermaster:</b> ${esc(meta.r)}</p>` : '';
}

/* ---------- the card ---------- */
export function advisorHtml(f) {
  const s = scoreBuild(f);
  if (!s.w) {
    return `<div class="advisor">
        <div class="advisor__head"><span class="seal seal--sm" aria-hidden="true">\u5e08</span>
          <div><span class="kicker">Quartermaster</span><h3>Waiting on the arm</h3></div>
        </div>
        <p class="advisor__lead">Pick an Exclusive arm above \u2014 the Quartermaster reads its signature, then rates every effect you forge around it: max damage, 1v1 burst, solo survival and crowd survival.</p>
        <p class="advisor__note">Offline rulebook \u00b7 reads the codex, not the cloud</p>
      </div>`;
  }

  const verdict = verdictOf(s);
  const tips = tipsOf(s);
  const rec = recruitsOf(f, s);
  const grades = pickGrades(s.picks);
  const peak = AXES.reduce((hi, [k]) => (s.disp[k] > s.disp[hi] ? k : hi), 'dm');
  const gap = AXES.reduce((lo, [k]) => (s.disp[k] < s.disp[lo] ? k : lo), 'dm');
  const axisLabel = (k) => AXES.find(([id]) => id === k)[1];

  const reads = s.picks.length ? `
    <ul class="advisor__reads">
      ${grades.map((g) => {
        const meta = COMMON_META[g.name] || {};
        return `<li><b>${esc(g.name)} <span class="axis__grade axis__grade--${g.cls}" title="Contribution grade in this build">${g.letter}</span></b>${esc(meta.r || 'No notes on file for this effect.')}</li>`;
      }).join('')}
    </ul>` : '';

  const tipList = tips.length ? `
    <ul class="advisor__tips">
      ${tips.map((t) => `<li${t.danger ? ' class="tip--danger"' : ''}>${esc(t.text)}</li>`).join('')}
    </ul>` : '';

  const recruits = rec && rec.full
    ? `<p class="advisor__hint">${rec.label === 'innate'
        ? 'Innate slots are full \u2014 flip to Smelted above for two more picks.'
        : 'Smelted slots are full \u2014 flip to Innate above, or remove a piece.'}</p>`
    : rec ? `
      <div class="advisor__rec">
        <span class="kicker">Next recruits \u00b7 ${rec.label === 'innate' ? 'innate slots' : 'smelted slots'}${rec.weakest ? ` \u00b7 aims at ${axisLabel(rec.weakest).toLowerCase()}` : ''}</span>
        ${rec.list.length ? `<div class="advisor__recbtns">${rec.list.map((c) =>
          `<button type="button" class="chip" data-add="${esc(c.name)}">${esc(c.name)} <small>${esc(c.reason)}</small></button>`).join('')}</div>` : '<p class="muted small" style="margin:6px 0 0">Nothing left to offer from this pool.</p>'}
      </div>` : '<p class="advisor__note" style="margin-top:10px">Bench full \u2014 swap pieces to re-tune the verdict.</p>';

  return `<div class="advisor">
      <div class="advisor__head"><span class="seal seal--sm" aria-hidden="true">\u5e08</span>
        <div><span class="kicker">Quartermaster\u2019s verdict</span><h3>${esc(verdict.title)}</h3></div>
      </div>
      <p class="advisor__lead">${esc(verdict.lead)}</p>
      <div class="advisor__axes">
        ${AXES.map(([k, label]) => {
          const n = s.disp[k];
          const [letter, cls] = gradeOf(n);
          return `<div class="axis"><b>${label}</b>${bar(n, 10)}<span class="axis__grade axis__grade--${cls}" title="${label}: ${Math.round(n * 10) / 10}/10">${letter}</span></div>`;
        }).join('')}
      </div>
      <p class="advisor__peak">Peak: <b>${axisLabel(peak)}</b> \u00b7 Gap: <b>${axisLabel(gap)}</b></p>
      ${reads}${tipList}${recruits}
      <p class="advisor__note">Offline rulebook \u00b7 rates the bench from codex data</p>
    </div>`;
}
