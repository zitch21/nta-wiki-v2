/* advisor.js · The Quartermaster — an offline rulebook that rates forge builds.
   Not a cloud AI: every number and sentence below is hand-authored from the
   real effect text in data/equipment.json (rolls, HP/ATK, class synergies in
   data/troops.json). It scores four axes the smiths actually care about —
   maximum damage, 1v1 burst, solo survivability and crowd survivability —
   then writes a verdict, per-effect reads, warnings and next-pick advice. */

import { db, esc, bar, allCommon, findExclusive } from './core.js?v=2.10.0';
import { POTENTIAL, potState, potUsed, seasonTotals } from './potential.js?v=2.10.0';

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
  'Meteor Hammer': { a: { dm: 1.2, bu: .8, ut: 1, d1: .6 }, t: ['reach'], r: 'ATK Range +1 and [30-70]% Dodge piercing. Behind a tank screen the extra tile is offense and defense at once \u2014 you hit, they cannot answer.' },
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
  'Radiant Plate Armor': { a: {}, t: ['needs 50 recasts'], q: true, r: 'Empty as forged \u2014 each smithy recast adds +1% to Max HP or DMG Reduction, up to 50. The smithy, not the battle, decides what this plate becomes.' },
  'Thousand Tempered Blade': { a: {}, t: ['needs 50 recasts'], q: true, r: 'Empty as forged \u2014 each recast adds +1% to ATK or Leech, up to 50. A long-term project that grows all campaign long.' },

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
  'Time Flag': { a: {}, t: ['seasonal', 'late game'], q: true, r: 'One random type is granted when the flag is crafted, rerollable to the one you want: +(3+level)\u00d710 HP or +(3+level) ATK per season, across the four seasons. No in-battle trigger \u2014 but the stats it banks are permanent, carried into every battle, and a maxed flag outscales whole equipment slots late game.' },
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

/* ------------------------------------------------------------
   Doctrine & roads. For every Exclusive arm: why it works
   (identity, from the real stats/signature) and three authored
   build roads — each a full 2+2 loadout with its reasoning.
   ------------------------------------------------------------ */
const WEAPON_ROADS = {
  'Spear': {
    why: 'Longspearman balance \u2014 396 HP at Lv.6, a 4/6 Rage bar and Stab, a 2-tile line that hits up to 4 targets and refunds 30% of lost HP. This is a mid-line poker that heals itself for doing its job.',
    paths: [
      { name: 'Line thresher', fx: ['Dual Axe', 'Crit Blade', 'Qiankun Saber', 'Spiked Mace'], why: 'Stab costs only 4 of 6 Rage, so Dual Axe turns it into a near-constant 4-target cleave; Qiankun and the Mace make every kill detonate on the neighbours Stab just lined up.' },
      { name: 'Reach duelist', fx: ['Meteor Hammer', 'Hook Swords', 'Iron Shield', 'Wine Gourd'], why: 'Meteor\u2019s +1 ATK Range starts Stab a tile deeper and pries open dodge-stackers; Hook Swords bite % max HP, and the shield-plus-gourd pair keeps you trading at the front.' },
      { name: 'Formation anvil', fx: ['Iron Shield', 'Lamellar Cuirass', 'Helmet of Calmness', 'Pure Gold Shield'], why: 'Stack the guard kit, stand where the melee is thickest and let Stab\u2019s heal-on-cast top you up \u2014 a front line that refuses to fold.' }
    ]
  },
  'Lance': {
    why: 'The hardest average swing of the six spearman classes (37 ATK at Lv.6), and Project fires 5 tiles deep, gaining damage with every allied soldier standing near (cap 40\u00d7level). It is back-row artillery that grows with a full formation.',
    paths: [
      { name: 'Back-row cannon', fx: ['Darts', 'Crit Blade', 'Longyuan Sword', 'Meteor Hammer'], why: 'Turn the biggest average ATK into true damage no target can reduce, then let Longyuan compound it \u2014 Project picks the back line apart from outside most counterattack range.' },
      { name: 'Rage battery', fx: ['Dual Axe', 'Bloodrage Belt', 'Crit Blade', 'Darts'], why: 'Project only costs 4 of 8 Rage, so a rage engine nearly doubles how often the formation-scaled shot fires \u2014 and the belt\u2019s heal keeps the battery alive while it cycles.' },
      { name: 'Skirmish survivor', fx: ['Rattan Shield', 'Dodge Boots', 'Hook Swords', 'Wine Gourd'], why: 'A stationed gunner draws arrows \u2014 Rattan and Dodge Boots answer them, while Hook Swords keep the lance relevant when the line finally comes to you.' }
    ]
  },
  'Dagger-axe': {
    why: 'Reach 2 on 2 move makes it the scalpel of the front rank, and Disarm guts the ATK of up to 4 enemies around the target by 30\u201380% for 3 rounds. It wins fights before damage is even dealt.',
    paths: [
      { name: 'ATK shredder', fx: ['Billhook', 'Mace', 'Crit Blade', 'Darts'], why: 'Disarm already steals their ATK \u2014 Billhook then charges you for it and Mace bites current HP. Crit and true damage make the disarmed fold twice as fast.' },
      { name: 'Anvil poker', fx: ['Iron Shield', 'Lamellar Cuirass', 'Qiankun Saber', 'Wine Gourd'], why: 'Play the reach-2 wall: blunt whatever closes, and let Qiankun splash every guarded poke onto the enemies Disarm just huddled together.' },
      { name: 'Tempo disarm', fx: ['Dual Axe', 'Battle Axe', 'Hook Swords', 'Leech Sword'], why: 'Disarm at 5/8 Rage cycles hard with an engine behind it; Battle Axe catches the half-HP slump, and the leech turns each poke into recovery.' }
    ]
  },
  'Modao Saber': {
    why: 'The rack\u2019s biggest ATK roll [4-15] riding a Lv.6 swing of 9\u201358 \u2014 the widest spread in the codex. Erratic Attack already ignores 30% DMG Reduction, and Steady Attack force-maxes the first 3 swings and every swing after a kill. One warning: no active skill, so rage and on-cast effects (Dual Axe, Bloodrage Belt, Ring of Burning Heart) are dead weight here.',
    paths: [
      { name: 'Anti-tank shredder', fx: ['Crit Blade', 'Darts', 'Longyuan Sword', 'Qiankun Saber'], why: 'Crits multiply the force-maxed swings, Darts converts them into true damage no DMG Reduction can touch, Longyuan compounds ATK% without limit, and Qiankun\u2019s true-damage splash punishes the escorts huddled beside the tank.' },
      { name: 'Execution snowball', fx: ['Flying Guillotine', 'Battle Axe', 'Spiked Mace', 'Leech Sword'], why: 'Steady Attack re-maxes your swing after every kill \u2014 Guillotine executes the survivors, the Mace novas their neighbours, and Leech turns each 58-damage cleave into health. One kill becomes three.' },
      { name: 'Trading duelist', fx: ['Hook Swords', 'Iron Shield', 'Cureblade', 'Longyuan Sword'], why: 'The versatile line trooper: Hook Swords answer big-HP tanks, Iron Shield blunts the counter-swings, Cureblade keeps the poke war going, and Longyuan rewards every round you stay standing.' }
    ]
  },
  'Two-handed Sword': {
    why: 'The heaviest body on the line (610 HP at Lv.6) carrying the six\u2019s only true AoE: Whirlwind hits up to 12 targets within 2 tiles and bleeds each for 45\u201370% ATK per round. The 6/10 Rage bar is slow \u2014 Whirlwind has to land at the right moment.',
    paths: [
      { name: 'Eye of the storm', fx: ['Obsidian Armor', 'Dual Axe', 'Spiked Mace', 'Qiankun Saber'], why: 'Obsidian\u2019s 5-round DR window is timed exactly for the dive; the rage engine pulls Whirlwind in early, and the Mace-plus-Qiankun pair makes each kill inside the storm chain into the next.' },
      { name: 'Bleed engine', fx: ['Ring of Burning Heart', 'Battle Axe', 'Crit Blade', 'Leech Sword'], why: 'Whirlwind is a skill hit, so Burning Heart ignites the whole crowd on top of the bleed; Battle Axe catches the half-HP moment and Leech drinks the chaos.' },
      { name: 'Unkillable wheel', fx: ['Lamellar Cuirass', 'Helmet of Calmness', 'Pure Gold Shield', 'Wine Gourd'], why: 'Stack the bulwark kit and simply out-live everything: capped hits, % HP shields, squad healing \u2014 Whirlwind still bleeds the field while you refuse to die.' }
    ]
  },
  'Double Halberds': {
    why: 'A dive bomber: Unbridled Dance teleports 4 tiles into the thickest crowd, deals two 35% stages to up to 8 targets, and parries basic attacks \u2014 with the signature, for 2 rounds. It trades safety for placement.',
    paths: [
      { name: 'Dive bomber', fx: ['Obsidian Armor', 'Spiked Mace', 'Qiankun Saber', 'Dual Axe'], why: 'Obsidian\u2019s early DR covers the landing, the Mace and Qiankun turn each kill in the pile into a nova, and the rage engine brings the next dance sooner.' },
      { name: 'Ghost dancer', fx: ['Dodge Boots', 'Iron Shield', 'Crit Blade', 'Leech Sword'], why: 'Parry plus Dodge Boots makes basic attacks a coin flip against you \u2014 crit the packed crowd mid-dance and leech back whatever lands.' },
      { name: 'Rage blender', fx: ['Dual Axe', 'Bloodrage Belt', 'Crit Blade', 'Spiked Mace'], why: 'The dance costs 5/8 Rage \u2014 feed it with both engines and the crowd never gets a round without a dance in it.' }
    ]
  },
  'Wood Shield': {
    why: 'Not a killer \u2014 a multiplier for everyone beside it. Every shield it grants grows by 5% of its own max HP, so this is the escort piece of the Shield line: the longer it stands, the harder the whole formation is to kill.',
    paths: [
      { name: 'Escort bulwark', fx: ['Pure Gold Shield', 'Helmet of Calmness', 'Jade Pendant', 'Iron Shield'], why: 'Amplify the amplifier: Pure Gold boosts every shield you throw, the Helmet heals the squad on schedule, and Jade Pendant extends the cover to the three nearest allies.' },
      { name: 'Counter-puncher', fx: ['Battle Axe', 'DMG Reflection Armor', 'Crit Blade', 'Wine Gourd'], why: 'Guard units get hit \u2014 Reflection and Battle Axe make the attacker regret it, Crit Blade gives the counter real teeth, and the Gourd refills the tank between rounds.' },
      { name: 'Formation anchor', fx: ['Lamellar Cuirass', 'Iron Shield', 'Helmet of Calmness', 'Wine Gourd'], why: 'The immovable version: capped single hits, halved melee, squad healing \u2014 nothing gets past the anchor to the soft ranks behind it.' }
    ]
  },
  'Heavy Shield': {
    why: 'Shield Stance cuts damage taken by 5% per enemy around it \u2014 this arm is mathematically strongest in the worst possible place. The middle of the melee is home; open fields waste it.',
    paths: [
      { name: 'Hedgehog', fx: ['DMG Reflection Armor', 'Lamellar Cuirass', 'Sunfire Armor', 'Pure Gold Shield'], why: 'Every enemy in reach eats thorns and round-start scorch \u2014 the crowd that powers your stance pays rent for standing there.' },
      { name: 'Crowd wall', fx: ['Mirror Armor', 'Iron Shield', 'Helmet of Calmness', 'Wine Gourd'], why: 'Mirror Armor stacks 4% DR per different attacker \u2014 the focus fire that should melt you is exactly what makes you harder to melt.' },
      { name: 'Thorn king', fx: ['Spiked Mace', 'DMG Reflection Armor', 'Chainmail', 'Leech Sword'], why: 'The meaner wall: Chainmail\u2019s rolls and Reflection\u2019s thorns both scale with your stacked max HP, kills nova the pile, and Leech keeps the crown on.' }
    ]
  },
  'Long Spear': {
    why: 'Charge converts 5% of your own max HP into damage \u2014 the tankier you build it, the harder it hits. HP is not defense on this arm; it is ammunition.',
    paths: [
      { name: 'HP engine', fx: ['Helmet of Calmness', 'Chainmail', 'DMG Reflection Armor', 'Wine Gourd'], why: 'Every 50 max HP feeds Chainmail\u2019s stacks and Reflection\u2019s thorns, while the Helmet\u2019s +[10-20]% HP raises both the wall and the Charge that scales off it.' },
      { name: 'Charging bruiser', fx: ['Crit Blade', 'Longyuan Sword', 'Iron Shield', 'Leech Sword'], why: 'The aggressive read: stack crits and ATK% so the HP-backed Charge lands like a hammer \u2014 with just enough guard and leech to keep charging.' },
      { name: 'Escort tank', fx: ['Jade Pendant', 'Pure Gold Shield', 'Lamellar Cuirass', 'Helmet of Calmness'], why: 'The support version: shield the three nearest allies, eat an active skill, cap the big hits \u2014 and still swing a HP-backed Charge into whatever tests you.' }
    ]
  },
  'Iron Hammer': {
    why: 'A banner, not a blade: Earthshaker refills Rage for every nearby ally below half. This arm wins battles by making everyone else\u2019s active fire sooner \u2014 protect the banner and it protects the army.',
    paths: [
      { name: 'Banner engine', fx: ['Dual Axe', 'Bloodrage Belt', 'Iron Shield', 'Helmet of Calmness'], why: 'Keep the drummer alive and beating: guard up front, both rage pieces humming, and the Helmet\u2019s squad heal holding the formation together.' },
      { name: 'Bulwark standard', fx: ['Lamellar Cuirass', 'Pure Gold Shield', 'Rattan Shield', 'Wine Gourd'], why: 'The unkillable flagpole \u2014 capped hits, stacking shields, cover from both damage types. Armies rally longer behind a banner that will not fall.' },
      { name: 'Chip war', fx: ['Sunfire Armor', 'DMG Reflection Armor', 'Chainmail', 'Helmet of Calmness'], why: 'A front-line irritant: scorch the crowd each round, thorn their attacks, and let % HP scaling quietly win the war of attrition.' }
    ]
  },
  'Sword&Shield': {
    why: 'Guardian Sword turns patience into a weapon \u2014 every hit taken out of your turn charges the next swing +3%. It is built to be attacked, and it keeps score.',
    paths: [
      { name: 'Counter-pest', fx: ['Iron Shield', 'Blinding Pendant', 'Battle Axe', 'Leech Sword'], why: 'Blunt the melee swarm, stun whoever chips with true damage, and cash the +3% stacks through Battle Axe\u2019s half-HP surge and steady leech.' },
      { name: 'Patient blade', fx: ['Longyuan Sword', 'Crit Blade', 'Lamellar Cuirass', 'Wine Gourd'], why: 'The compounding duelist: Longyuan\u2019s uncapped ATK% grows with every patient round, crits cash it in, and the Cuirass keeps you alive to compound.' },
      { name: 'Line guardian', fx: ['Helmet of Calmness', 'Jade Pendant', 'Chainmail', 'Crit Blade'], why: 'The squad version: heal the line, shield the three nearest, stack thorns off your HP pool \u2014 and still hit back harder than a guard should.' }
    ]
  },
  'Axe&Shield': {
    why: 'The control build of the Shield line: Whirling Axe bounces +2 more and Shield Bash stuns 20% more often. It does not out-damage \u2014 it out-tempos, locking targets for the line behind it.',
    paths: [
      { name: 'Stun carousel', fx: ['Spiked Mace', 'Qiankun Saber', 'Dual Axe', 'Crit Blade'], why: 'Stunned clusters are easy clusters: every bounce feeds the Mace\u2019s kill-nova and Qiankun\u2019s splash, and the rage engine keeps the carousel spinning.' },
      { name: 'Guardian blender', fx: ['Iron Shield', 'Leech Sword', 'Battle Axe', 'Helmet of Calmness'], why: 'The front-line mixer: halve the melee, leech through the brawl, surge at half HP and patch the squad every 5 rounds.' },
      { name: 'Thorn spinner', fx: ['DMG Reflection Armor', 'Chainmail', 'Mace', 'Wine Gourd'], why: 'The defensive twist \u2014 % current HP bites, thorns answer every swing taken, and the Gourd refills between stun cycles.' }
    ]
  },
  'Longbow': {
    why: 'Scatter turns the extra attack into 4 arrows \u2014 output multiplied by targets, not stats. It is volume, not precision: point it at the densest part of the field.',
    paths: [
      { name: 'Rain engine', fx: ['Qiankun Saber', 'Crit Blade', 'Darts', 'Longyuan Sword'], why: 'Four arrows a volley, each true-damage boosted and crit-capable, splashing onto the neighbours \u2014 density is the only target worth aiming at.' },
      { name: 'Volley battery', fx: ['Dual Axe', 'Hourglass', 'Crit Blade', 'Darts'], why: 'Tempo is damage on this arm: extra actions and faster cycles mean more Scatter volleys \u2014 every double round, the field eats 8 arrows.' },
      { name: 'Kite survivor', fx: ['Dodge Boots', 'Rattan Shield', 'Meteor Hammer', 'Wine Gourd'], why: 'The self-preserving gunner: harder to hit, harder to catch at +1 range, healed between volleys \u2014 survive long enough and the rain wins alone.' }
    ]
  },
  'Crossbow': {
    why: 'Dexterity gives a 30% dodge that thins with every tile an attacker closes \u2014 this arm wins by managing distance, then punishing whoever misjudges it.',
    paths: [
      { name: 'Duel sniper', fx: ['Crit Blade', 'Darts', 'Hook Swords', 'Iron Shield'], why: 'True-damage bolts and % max HP hooks that ignore armor \u2014 with a shield waiting for the moment someone finally closes the gap.' },
      { name: 'Elusive gunner', fx: ['Dodge Boots', 'Rattan Shield', 'Meteor Hammer', 'Wine Gourd'], why: 'Stack the miss chance from both damage types and extend the range \u2014 most chasers die tired before landing a second hit.' },
      { name: 'Executioner perch', fx: ['Flying Guillotine', 'Longyuan Sword', 'Darts', 'Rattan Shield'], why: 'Pick the wounded from across the field: Guillotine executes the ones your volleys already cut, and Longyuan compounds the whole barrage.' }
    ]
  },
  'Toxibow \u00b7 Torment': {
    why: 'Torment rolls a (12\u00d7level)% chance to paralyze on every Poison Arrow \u2014 a locked-down enemy deals exactly zero. This is the control bow: value measured in enemy turns stolen, not raw damage.',
    paths: [
      { name: 'Lockdown battery', fx: ['Dual Axe', 'Hourglass', 'Blinding Pendant', 'Rattan Shield'], why: 'More arrows, more paralysis dice \u2014 the rage engine and double actions multiply the turns you steal, while Blinding stuns whoever chips you back.' },
      { name: 'Venom bunker', fx: ['Rattan Shield', 'Lamellar Cuirass', 'Helmet of Calmness', 'Wine Gourd'], why: 'The safe controller: hold range behind cover and capped hits, healing through chip while the poison does your talking.' },
      { name: 'Poison sniper', fx: ['Crit Blade', 'Darts', 'Hook Swords', 'Rattan Shield'], why: 'The meaner arrow: crits and true damage ride each shot, Hook Swords bite the tanks that shrug poison \u2014 control plus real kill pressure.' }
    ]
  },
  'Toxibow \u00b7 Agony': {
    why: 'Agony doubles down on attrition: poison stacks worth 100% ATK and a (15\u00d7level)% cut to the target\u2019s healing for 3 turns. It is anti-sustain \u2014 made to out-last healers, second winds and stall tactics.',
    paths: [
      { name: 'Anti-sustain executioner', fx: ['Flying Guillotine', 'Darts', 'Crit Blade', 'Longyuan Sword'], why: 'Cut the healing, then execute what cannot recover \u2014 Guillotine reaps the targets your poison has already starved past the [5-20]% line.' },
      { name: 'Venom blender', fx: ['Ring of Burning Heart', 'Mace', 'Crit Blade', 'Wine Gourd'], why: 'Burning Heart rides the skill hit for splash true damage while Mace bites the current HP your poison drains \u2014 stacks on stacks while you sip HP.' },
      { name: 'Poison wall', fx: ['Rattan Shield', 'Chainmail', 'Helmet of Calmness', 'Jade Pendant'], why: 'The line-holding version: attrition needs time, so cover the archer, heal the squad and let the healing cut win the long war.' }
    ]
  },
  'Toxibow \u00b7 Destruction': {
    why: 'Destruction is the crowd bow: +[25\u00d7level]% ATK true damage on the arrow, splashing 50% onto up to 4 poisoned enemies within 2 tiles. Its damage scales with how packed the enemy line is.',
    paths: [
      { name: 'Plague spreader', fx: ['Ring of Burning Heart', 'Spiked Mace', 'Qiankun Saber', 'Dual Axe'], why: 'Splash on splash: Burning Heart and Qiankun push true damage through the poisoned cluster, kills nova the pile, and the rage engine keeps the arrows coming.' },
      { name: 'Poison cannon', fx: ['Crit Blade', 'Darts', 'Longyuan Sword', 'Rattan Shield'], why: 'The single-target read: crit and true-damage the prime target so the 50% splash that follows is worth twice as much.' },
      { name: 'Safe harass', fx: ['Rattan Shield', 'Dodge Boots', 'Hook Swords', 'Wine Gourd'], why: 'Outlast the answer: covered from range, hard to pin, Hook Swords keeping tanks honest while the plague compounds behind your safety.' }
    ]
  },
  'Hunter\'s Bow': {
    why: 'Inspire reaches +1 more target \u2014 quiet, team-widening value. This arm is strongest inside a firing line: every ally inspired is damage you did without ever drawing a counterattack.',
    paths: [
      { name: 'Cheerleader sniper', fx: ['Helmet of Calmness', 'Jade Pendant', 'Pure Gold Shield', 'Wine Gourd'], why: 'The pure support read: stay alive, shield the three nearest, heal the squad on schedule \u2014 your aura does the killing; you just have to exist.' },
      { name: 'Hunting party', fx: ['Qiankun Saber', 'Crit Blade', 'Darts', 'Longyuan Sword'], why: 'The contributor\u2019s version: the inspired line softens them, your true-damage crits finish them, and splash covers the crowd your aura widened.' },
      { name: 'Lone hunter', fx: ['Crit Blade', 'Hook Swords', 'Rattan Shield', 'Dodge Boots'], why: 'The independent archer: cover, evasion and % max HP hooks mean you never need the formation to carry you.' }
    ]
  },
  'Improved Crossbow': {
    why: 'Anchor knocks the target back a tile at max range \u2014 spacing as a weapon. It denies melee tempo, resets charges and shoves attackers out of their own reach, all from safety.',
    paths: [
      { name: 'Puppeteer', fx: ['Blinding Pendant', 'Iron Shield', 'Hook Swords', 'Rattan Shield'], why: 'Control stacking: knock them back, stun the ones who chip through, blunt the melee \u2014 enemies spend whole turns walking back to square one.' },
      { name: 'Burst marksman', fx: ['Crit Blade', 'Darts', 'Flying Guillotine', 'Longyuan Sword'], why: 'While they walk, you shoot: crit true-damage bolts and an execute for anyone the knocks already softened \u2014 spacing becomes kill pressure.' },
      { name: 'Fortress', fx: ['Lamellar Cuirass', 'Rattan Shield', 'Helmet of Calmness', 'Wine Gourd'], why: 'The immovable gun: covered from both damage types and healed on schedule \u2014 plant it on a choke and let the anchor do the rest.' }
    ]
  },
  'Bow of Fire': {
    why: 'Prairie Fire chains your flame to every adjacent ally\u2019s \u2014 an arm that multiplies with formation density. A lone fire archer is a spark; a line of them is a wildfire.',
    paths: [
      { name: 'Fire brigade', fx: ['Ring of Burning Heart', 'Qiankun Saber', 'Crit Blade', 'Dual Axe'], why: 'Burn the whole rank: Burning Heart rides the skill hit for splash true damage, Qiankun spreads it wider, and the rage engine keeps the flames rolling.' },
      { name: 'Pyre camper', fx: ['Sunfire Armor', 'Rattan Shield', 'Helmet of Calmness', 'Wine Gourd'], why: 'The defensive pyre: scorched neighbours every round, cover from arrows, squad healing \u2014 stand in your own fire and dare them to enter it.' },
      { name: 'Wildfire', fx: ['Spiked Mace', 'Crit Blade', 'Darts', 'Longyuan Sword'], why: 'The aggressive spread: every kill novas the burning cluster \u2014 fire that earns fire, crit-boosted and armor-piercing.' }
    ]
  },
  'Great Sword': {
    why: 'Leap Slash kills grant an 85% chance of another slash \u2014 the only cavalry signature that snowballs off its own kills. It wants a target it can certainly kill first; momentum does the rest.',
    paths: [
      { name: 'Blender charge', fx: ['Spiked Mace', 'Flying Guillotine', 'Crit Blade', 'Battle Axe'], why: 'Guarantee the first kill: Guillotine executes, the Mace novas that kill\u2019s neighbours, Battle Axe surges the half-HP moment \u2014 every death feeds another Leap.' },
      { name: 'Charge survivor', fx: ['Leech Sword', 'Iron Shield', 'Obsidian Armor', 'Dual Axe'], why: 'The safe charger: early DR covers the dive, leech drinks the brawl, and the rage engine brings Leap Slash back around sooner.' },
      { name: 'Shock duelist', fx: ['Hook Swords', 'Crit Blade', 'Lamellar Cuirass', 'Wine Gourd'], why: 'The single-target read: % max HP hooks and crits melt the one target that matters while the Cuirass and Gourd keep the duel one-sided.' }
    ]
  },
  'Halberd': {
    why: 'Sweep leeches 20% of a multi-target hit \u2014 cavalry that refills mid-charge instead of after it. Its value scales per target engaged, not per kill: ride through crowds, not around them.',
    paths: [
      { name: 'Vampiric cavalry', fx: ['Leech Sword', 'Battle Axe', 'Circle Blade', 'Wine Gourd'], why: 'Stack every leech in the book: Sweep\u2019s own 20%, the sword\u2019s [10-50]%, Circle\u2019s ramping pool and Battle Axe\u2019s half-HP surge \u2014 a rider that finishes battles fuller than it started.' },
      { name: 'Shock trooper', fx: ['Crit Blade', 'Darts', 'Longyuan Sword', 'Iron Shield'], why: 'The damage-first read: crits and true damage ride the sweep, ATK% compounds behind it \u2014 with just enough guard to survive the counter-charge.' },
      { name: 'Rally rider', fx: ['Dual Axe', 'Helmet of Calmness', 'Chainmail', 'Pure Gold Shield'], why: 'The line-support rider: feed your own cycle, heal the squad, stack thorns and shields \u2014 cavalry that makes the whole column harder to stop.' }
    ]
  },
  'Guandao': {
    why: 'Tied for the biggest ATK roll on the rack [4-15], and Chop keeps 50% of its stacked damage when you switch targets \u2014 momentum that never resets. This is the snowball cavalry.',
    paths: [
      { name: 'Momentum engine', fx: ['Longyuan Sword', 'Crit Blade', 'Darts', 'Leech Sword'], why: 'Feed the stack: Longyuan\u2019s uncapped ATK% and true-damage crits grow every round, and Chop\u2019s 50% carryover means switching targets costs you almost nothing.' },
      { name: 'Line cleaver', fx: ['Qiankun Saber', 'Spiked Mace', 'Battle Axe', 'Dual Axe'], why: 'The crowd version: splash true damage, kill novas to spread it, a half-HP surge and a rage engine \u2014 ride down the line and leave nothing stacked behind you.' },
      { name: 'Duel rider', fx: ['Hook Swords', 'Crit Blade', 'Iron Shield', 'Wine Gourd'], why: 'The versatile read: % max HP hooks for tanks, crits for squishies, guard and a gourd for the long trade \u2014 no matchup where the Guandao feels useless.' }
    ]
  },
  'Sledge Hammer': {
    why: 'Collider stuns up to 4 knocked-up targets \u2014 crowd control delivered at cavalry speed. It does not need to kill what it hits; it needs the line behind it to arrive on time.',
    paths: [
      { name: 'Stun squad', fx: ['Blinding Pendant', 'Spiked Mace', 'Qiankun Saber', 'Crit Blade'], why: 'Lock the pile, then break it: stun the chippers, nova the stunned, splash the rest \u2014 a charge that ends with four enemies doing nothing at all.' },
      { name: 'Heavy lancer', fx: ['Lamellar Cuirass', 'Iron Shield', 'Battle Axe', 'Leech Sword'], why: 'The brute version: capped hits and halved melee keep you standing in the pile \u2014 Battle Axe and Leech then cash the brawl into a second wind.' },
      { name: 'Crowd crusher', fx: ['Mirror Armor', 'DMG Reflection Armor', 'Mace', 'Helmet of Calmness'], why: 'For the times you get mobbed instead: Mirror stacks DR per attacker, thorns answer every swing, and Mace bites the biggest body in the pile.' }
    ]
  },
  'Recurve Bow': {
    why: 'Guerrilla adds +20% ATK against melee targets \u2014 an anti-chaser weapon. Its whole game is being the archer that melee cavalry regrets charging.',
    paths: [
      { name: 'Melee punisher', fx: ['Meteor Hammer', 'Crit Blade', 'Hook Swords', 'Rattan Shield'], why: '+1 range to start punishing earlier, crits to multiply the +20% bonus, hooks for whoever still closes \u2014 and Rattan for the arrows that answer your insolence.' },
      { name: 'Kite storm', fx: ['Dodge Boots', 'Rattan Shield', 'Darts', 'Wine Gourd'], why: 'Untouchable by design: dodge what closes, cover what shoots, convert everything into true damage and out-last the chase.' },
      { name: 'Duel archer', fx: ['Crit Blade', 'Flying Guillotine', 'Iron Shield', 'Longyuan Sword'], why: 'The front-line archer: execute the wounded who reach you, guard the melee you cannot avoid, and compound ATK for the long duel.' }
    ]
  },
  'Mountain Splitting Axe': {
    why: 'Cleave either pays 6 shield per target hit or deals +30% damage \u2014 an arm with a fork built into it, rewarding whoever reads the battle and commits to one side.',
    paths: [
      { name: 'Avalanche', fx: ['Crit Blade', 'Darts', 'Longyuan Sword', 'Leech Sword'], why: 'Commit to damage: +30% cleaves become crit-fueled true-damage walls, Longyuan compounds the snowball, and Leech drinks what the mountain breaks.' },
      { name: 'Juggernaut', fx: ['Battle Axe', 'Iron Shield', 'Pure Gold Shield', 'Wine Gourd'], why: 'Commit to staying: shields per target hit, halved melee, amplified shield stacking and a second wind \u2014 the rider that simply does not come off.' },
      { name: 'Crowd splitter', fx: ['Qiankun Saber', 'Spiked Mace', 'Dual Axe', 'Crit Blade'], why: 'The melee-density read: splash the cluster Cleave hits, nova the kills, cycle faster with the rage engine \u2014 crowd cavalry for packed fields.' }
    ]
  }
};

/* fetch a road by weapon name + index, for the Forge-this-road button */
export function roadFor(weapon, idx) {
  const roads = weapon && WEAPON_ROADS[weapon];
  return roads && roads.paths[Number(idx)] ? { name: roads.paths[Number(idx)].name, fx: [...roads.paths[Number(idx)].fx] } : null;
}

/* ------------------------------------------------------------
   Situational standards: complete loadouts that work on any
   arm, filed by the situation they answer.
   ------------------------------------------------------------ */
export const SITUATION_PRESETS = [
  { name: 'The Executioner', for: 'deleting one target fast', fx: ['Flying Guillotine', 'Crit Blade', 'Darts', 'Hook Swords'], why: 'True damage and crits strip armor and HP alike \u2014 Guillotine executes whatever survives the opening exchange.' },
  { name: 'The Anvil', for: 'holding a chokepoint', fx: ['Lamellar Cuirass', 'Iron Shield', 'Helmet of Calmness', 'Pure Gold Shield'], why: 'Capped hits, halved melee, stacking shields and squad healing \u2014 the line does not move.' },
  { name: 'Crowd shredder', for: 'sieges and packed fields', fx: ['Qiankun Saber', 'Spiked Mace', 'Ring of Burning Heart', 'Sunfire Armor'], why: 'Splash, kill novas, burning hearts and round-start scorch \u2014 value multiplied by every extra enemy standing there.' },
  { name: 'The Leech', for: 'long, grindy fights', fx: ['Leech Sword', 'Circle Blade', 'Bloodrage Belt', 'Wine Gourd'], why: 'Every attack drinks and every round refills \u2014 out-last anything that cannot burst you down first.' },
  { name: 'Anti-tank kit', for: 'high-HP, high-DR lines', fx: ['Hook Swords', 'Mace', 'Billhook', 'Darts'], why: 'Percent-HP bites and true damage ignore everything a tank stacks \u2014 the wall is just a target.' },
  { name: 'Glass nuke', for: 'when the first strike must kill', fx: ['Crescent Blade', 'Crit Blade', 'Longyuan Sword', 'Darts'], why: 'Maximum damage, doubled incoming damage \u2014 win in three exchanges or die in two. Bring a healer or a plan.' },
  { name: 'Rage engine', for: 'signature skills that win fights', fx: ['Dual Axe', 'Bloodrage Belt', 'Hourglass', 'Battle Axe'], why: 'Faster actives and double turns \u2014 built for arms whose active skill is the whole point.', avoidNoActive: true },
  { name: 'Duelist standard', for: 'unknown matchups', fx: ['Hook Swords', 'Crit Blade', 'Iron Shield', 'Wine Gourd'], why: 'Burst, anti-tank hooks and just enough guard \u2014 the safe answer when you cannot scout the enemy first.' },
  { name: 'Elusive ghost', for: 'surviving focus fire', fx: ['Dodge Boots', 'Mirror Armor', 'Blinding Pendant', 'Iron Shield'], why: 'Dodge, stacking DR per attacker and stun-backs \u2014 let them waste their turns on you while the line works.' },
  { name: 'First Exclusive', for: 'the day the forge opens', fx: ['Cureblade', 'Crit Blade', 'Meteor Hammer', 'Longyuan Sword'], why: 'The Exclusive bench itself unlocks at Smithy Lv.10 \u2014 but every effect here is a Lv.1 Common, the cheapest pieces to stock while your armory is still young. Plan it early, forge it the day the bench opens.', note: 'all Smithy Lv.1 effects \u00b7 budget plan' }
];

/* one preset by key: 'road:<i>' for the arm's roads, 'std:<i>' for situational standards */
export function presetFor(weapon, key) {
  const [kind, idx] = String(key).split(':');
  if (kind === 'road') {
    const r = roadFor(weapon, Number(idx));
    return r ? { ...r, kind } : null;
  }
  const p = SITUATION_PRESETS[Number(idx)];
  return p ? { name: p.name, fx: [...p.fx], kind: 'std' } : null;
}

/* the Best Builds dialog body: arm roads + situational standards */
export function buildsHtml(f) {
  const w = findExclusive(f.weapon);
  const roads = w && WEAPON_ROADS[w.name];
  const match = roadMatchOf(f, w);
  const troop = w ? db.troops.troops.find((t) => t.name === w.cls) : null;
  const noActive = troop ? !troop.skills.some((sk) => sk.type === 'active') : false;

  const fxTags = (names) => `<div class="road__fx">${names.map((n) =>
    `<span class="tag ${COMMON_META[n] && COMMON_META[n].q ? 'tag--red' : 'tag--ghost'}">${esc(n)}</span>`).join('')}</div>`;

  const roadRows = roads ? match.roads.paths.map((p, i) => {
    const m = match.scored[i];
    return `<div class="build">
        <div class="build__head"><b>${esc(p.name)}</b><span class="road__match${m.hits === 4 ? ' road__match--on' : ''}">${m.hits}/4${m.hits === 4 ? ' \u00b7 forged' : ''}</span><small>road for ${esc(w.name)}</small></div>
        <p>${esc(p.why)}</p>
        ${fxTags(p.fx)}
        <button type="button" class="btn btn--dark btn--sm build__load" data-preset="road:${i}">Load build</button>
      </div>`;
  }).join('') : `<p class="muted small" style="margin:4px 0 0">Pick an Exclusive arm first to unlock its three roads \u2014 the standards below work on any arm.</p>`;

  const stdRows = SITUATION_PRESETS.map((p, i) => {
    const fit = p.avoidNoActive && noActive
      ? '<span class="tag tag--red">poor fit \u00b7 this arm has no active skill</span>' : '';
    const note = p.note ? `<span class="tag tag--jade">${esc(p.note)}</span>` : '';
    return `<div class="build">
        <div class="build__head"><b>${esc(p.name)}</b>${note}${fit}<small>for ${esc(p.for)}</small></div>
        <p>${esc(p.why)}</p>
        ${fxTags(p.fx)}
        <button type="button" class="btn btn--dark btn--sm build__load" data-preset="std:${i}">Load build</button>
      </div>`;
  }).join('');

  return `
    <div class="builds__group">
      <h3 class="kicker builds__label">${w ? 'Roads for ' + esc(w.name) : 'Arm roads'}</h3>
      ${roadRows}
    </div>
    <div class="builds__group">
      <h3 class="kicker builds__label">Situational standards \u00b7 any arm</h3>
      ${stdRows}
    </div>`;
}

/* ---------- axes & grades ---------- */

/* how close the current bench is to each road */
function roadMatchOf(f, w) {
  const roads = w && WEAPON_ROADS[w.name];
  if (!roads || !f.innates || !f.smelts) return { roads: null, best: null };
  const have = new Set([...f.innates, ...f.smelts].filter(Boolean));
  const scored = roads.paths.map((p) => {
    const hits = p.fx.filter((n) => have.has(n)).length;
    return { path: p, hits, missing: p.fx.filter((n) => !have.has(n)) };
  });
  const best = scored.reduce((a, b) => (b.hits > a.hits ? b : a), { hits: 0, path: null, missing: [] });
  return { roads, scored, best: best.hits > 0 ? best : null };
}

/* ---------- axes & grades ---------- */
const AXES = [
  ['dm', 'Max damage'],
  ['bu', 'Burst \u00b7 1v1'],
  ['t1', 'Survive solo'],
  ['tN', 'Survive crowd']
];
const KEYS = ['dm', 'bu', 'ao', 'd1', 'dN', 'he', 'ut'];

/* Meteor Hammer is graded in the arm's context: behind a tank screen,
   +1 range converts a mid-reach unit into a protected backline damage
   dealer — and distance is armor, so it pays into survivability too.
   d1 = how much the reach protects this arm against a single enemy. */
const METEOR_CONTEXT = {
  'Dagger-axe': { mult: 2.2, d1: 3.0, why: 'reach 2\u21923 turns the scalpel into a backline sniper \u2014 behind the tanks it trades punches with bowmen and wins them.', tip: [3, false, 'Meteor Hammer on a Dagger-axe is the pro play: reach 3 from behind the tank screen snipes like a bowman, and the Dodge pierce deletes evasive duelists.'] },
  'Lance': { mult: 1.6, d1: 2.6, why: 'basic pokes gain a tile of safety behind the tanks while Project already owns the far field.' },
  'Spear': { mult: 1.7, d1: 2.4, why: 'Stab starts a tile deeper and pokes from behind the line \u2014 the pierce opens dodge-stackers for the whole formation.' },
  'Modao Saber': { mult: 1.7, d1: 2.4, why: 'the rack\u2019s biggest swings gain a tile of safety \u2014 force-maxed opening pokes from behind the tanks, out of basic-answer range.' },
  'Sword&Shield': { mult: 1.5, d1: 2.2, why: 'reach 1\u21922 lets the counter-guard poke from behind allies instead of standing inside the mess.' },
  'Long Spear': { mult: 1.5, d1: 2.2, why: 'the Charge tank pokes at 2 tiles \u2014 bruiser damage while staying out of basic-answer range.' },
  'Axe&Shield': { mult: 1.4, d1: 2.0, why: 'the stun blender reaches a tile deeper and drags fewer counterattacks home.' },
  'Recurve Bow': { mult: .8, d1: 1.2, why: 'the kiting archer stretches chases by one more tile; the pierce answers dodge builds.' },
  'Longbow': { mult: .7, d1: 1.2, why: 'the bow already outranges the field \u2014 the Dodge pierce is the real cargo here.' },
  'Crossbow': { mult: .7, d1: 1.2, why: 'the bow already outranges the field \u2014 the Dodge pierce is the real cargo here.' },
  'Toxibow \u00b7 Torment': { mult: .7, d1: 1.2, why: 'poison already flies far \u2014 the pierce is what this slot is really buying.' },
  'Toxibow \u00b7 Agony': { mult: .7, d1: 1.2, why: 'poison already flies far \u2014 the pierce is what this slot is really buying.' },
  'Toxibow \u00b7 Destruction': { mult: .7, d1: 1.2, why: 'poison already flies far \u2014 the pierce is what this slot is really buying.' },
  'Hunter\'s Bow': { mult: .7, d1: 1.2, why: 'the bow already outranges the field \u2014 the pierce is the real cargo here.' },
  'Improved Crossbow': { mult: .7, d1: 1.2, why: 'the bow already outranges the field \u2014 the pierce is the real cargo here.' },
  'Bow of Fire': { mult: .7, d1: 1.2, why: 'the bow already outranges the field \u2014 the pierce is the real cargo here.' },
  'Wood Shield': { mult: .9, d1: .6, why: 'guards stand in front by design \u2014 the screen does not screen them, but the pierce still lands.' },
  'Iron Hammer': { mult: .9, d1: .6, why: 'the banner lives mid-line; the pierce still helps its escorting pokes.' },
  'Two-handed Sword': { mult: .4, d1: .2, why: 'Whirlwind is a self-AoE \u2014 it wants bodies around it, not distance from them. Spend the slot on crowds or sustain.', tip: [3, true, 'Meteor Hammer is wasted here: Whirlwind shines inside the crowd, not at range from it. A crowd or sustain effect earns this slot better.'] },
  'Double Halberds': { mult: .4, d1: .2, why: 'the dance dashes into the thickest pile \u2014 reach never matters to it.', tip: [3, true, 'Meteor Hammer is wasted here \u2014 the dance closes its own distance. Spend the slot on the pile it lands in.'] },
  'Great Sword': { mult: .5, d1: .2, why: 'Leap Slash closes the distance itself \u2014 the extra tile is gone before it matters.' },
  'Halberd': { mult: .5, d1: .2, why: 'the sweep rides the charge in; reach does not follow it.' },
  'Guandao': { mult: .5, d1: .2, why: 'Chop happens inside the melee pile \u2014 reach is not its currency.' },
  'Sledge Hammer': { mult: .5, d1: .2, why: 'Collider works on knocked-up neighbours \u2014 it must be inside the pile to matter.' },
  'Mountain Splitting Axe': { mult: .5, d1: .2, why: 'Cleave wants adjacent crowds, not distance from them.' },
  'Heavy Shield': { mult: .8, d1: .4, why: 'its stance wants enemies adjacent \u2014 reach is nearly wasted, the pierce is not.' }
};

/* investment items are graded from the stats you set on their forge slot /
   the armory calculator (potential.js), not from a fixed assumption */
function effectMeta(name, w) {
  const meta = COMMON_META[name];
  if (!meta) return { a: {}, r: 'No notes on file for this effect.', t: [], q: false };
  const def = POTENTIAL[name];
  const st = def ? potState[name] : null;
  if (name === 'Meteor Hammer' && w && METEOR_CONTEXT[w.name]) {
    /* reach is worth what the arm does with it: backline sniper or crowd diver */
    const ctx = METEOR_CONTEXT[w.name];
    const a = {};
    KEYS.forEach((k) => { a[k] = (meta.a[k] || 0) * ctx.mult; });
    if (ctx.d1 !== undefined) {
      /* distance is armor: the screen keeps single enemies off you, and
         mostly blunts crowds too (flankers still exist, hence 0.4x) */
      a.d1 = ctx.d1;
      a.dN = Math.max(a.dN || 0, ctx.d1 * 0.4);
    }
    return {
      ...meta, a,
      r: `${meta.r} On the ${w.name}: ${ctx.why}${ctx.d1 >= 1.8 ? ' Distance is armor \u2014 while the screen holds, most enemies never reach a swing.' : ''}`
    };
  }
  if (!def || !st) return meta;
  if (def.seasonal) {
    /* the flag pays out as permanent stats: grade the banked totals against
       the arm's own Lv.6 troop (or a typical trooper when unmapped) */
    const s = seasonTotals(name);
    const isHp = s.route === 'hp';
    const troop = w ? db.troops.troops.find((t) => t.name === w.cls) : null;
    const baseAtk = troop ? (troop.levels['6'].atkAvg || 30) : 30;
    const baseHp = troop ? (troop.levels['6'].hp || 350) : 350;
    const a = {};
    if (isHp) {
      const p = Math.min(1.6, s.chosen / baseHp);
      a.d1 = p * 2.4; a.dN = p * 2.2; a.he = p * .4;
    } else {
      const p = Math.min(1.6, s.chosen / baseAtk);
      a.dm = p * 3; a.bu = p * 1.6;
    }
    const pct = isHp ? Math.round(s.chosen / baseHp * 100) : Math.round(s.chosen / baseAtk * 100);
    return {
      ...meta, a,
      r: `${meta.r} Your flag: ${isHp ? 'HP' : 'ATK'} route, Lv.${s.level} after ${s.seasons} season${s.seasons === 1 ? '' : 's'} \u2014 +${s.chosen} ${isHp ? 'HP' : 'ATK'}${troop ? ` (about ${pct}% of this arm\u2019s Lv.6 baseline)` : ''} carried into every battle.`
    };
  }
  const a = {};
  def.parts.forEach((p) => {
    const per = def.axes[p.key] || {};
    KEYS.forEach((k) => { a[k] = (a[k] || 0) + (st[p.key] || 0) * (per[k] || 0); });
  });
  const used = potUsed(name);
  const detail = def.parts.map((p) => `+${st[p.key] || 0}% ${p.label}`).join(' \u00b7 ');
  const status = used >= def.cap ? 'full potential' : used === 0 ? 'empty as forged' : `${used}/${def.cap} recasts paid`;
  return { ...meta, a, r: `${meta.r} Your piece: ${detail} \u2014 ${status}.` };
}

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
  picks.forEach((p) => add(effectMeta(p.name, w)));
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

  if (has('Meteor Hammer') && w && METEOR_CONTEXT[w.name] && METEOR_CONTEXT[w.name].tip) {
    const [pr, danger, text] = METEOR_CONTEXT[w.name].tip;
    push(pr, danger, text);
  }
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
  for (const n of ['Radiant Plate Armor', 'Thousand Tempered Blade']) {
    if (!has(n)) continue;
    const used = potUsed(n);
    push(5, false, used >= POTENTIAL[n].cap
      ? `${n} is at full potential \u2014 graded accordingly.`
      : `${n} has ${used}/${POTENTIAL[n].cap} recasts paid \u2014 graded for what it is now, not its ceiling. Edit its stats right on the slot.`);
  }
  if (has('Time Flag')) {
    const s = seasonTotals('Time Flag');
    const isHp = s.route === 'hp';
    const troop = w ? db.troops.troops.find((t) => t.name === w.cls) : null;
    const mult = troop ? (isHp ? s.hp / (troop.levels['6'].hp || 350) : s.atk / (troop.levels['6'].atkAvg || 30)) : null;
    push(4, false, `The Flag banks permanent stats, not battle triggers: +${isHp ? s.hp : s.atk} ${isHp ? 'HP' : 'ATK'} after ${s.seasons} season${s.seasons === 1 ? '' : 's'}${mult ? ` \u2014 roughly ${Math.round(mult * 100)}% of this arm\u2019s Lv.6 baseline, carried into every battle` : ''}. Late game that outscales whole combat slots; at one season it is still finding its feet.`);
    if (!isHp && s.seasons > 0 && names.some((n) => ['Crit Blade', 'Longyuan Sword', 'Darts', 'Crescent Blade', 'Mace', 'Hook Swords', 'Qiankun Saber'].includes(n))) {
      push(4, false, `Flat ATK from the Flag multiplies through every % effect on this bench \u2014 crits, ATK ramps and true-damage conversions all scale with those +${s.atk} points.`);
    }
  }
  if (has('Army Flag')) push(5, false, 'The Flag only plants when you die \u2014 it strengthens the army, not this unit.');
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
    const meta = effectMeta(it.name, s.w);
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

function pickGrades(picks, w) {
  return picks.map((p) => {
    const d = deltas(effectMeta(p.name, w));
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
  const grades = pickGrades(s.picks, s.w);
  const peak = AXES.reduce((hi, [k]) => (s.disp[k] > s.disp[hi] ? k : hi), 'dm');
  const gap = AXES.reduce((lo, [k]) => (s.disp[k] < s.disp[lo] ? k : lo), 'dm');
  const axisLabel = (k) => AXES.find(([id]) => id === k)[1];

  /* doctrine & roads */
  const match = roadMatchOf(f, s.w);
  const whyPara = match.best && match.best.hits >= 2 ? `
    <p class="advisor__why"><b>Why this works \u00b7 ${esc(match.best.path.name)} road (${match.best.hits}/4):</b> ${esc(match.best.path.why)}${
      match.best.missing.length
        ? ` Missing piece${match.best.missing.length > 1 ? 's' : ''}: <b>${match.best.missing.map(esc).join(', ')}</b>.`
        : ' The road is forged.'
    }</p>` : '';
  const roadsBlock = match.roads ? `
    <details class="advisor__roads">
      <summary>The arm\u2019s doctrine \u00b7 three roads <small>${match.roads.paths.length} build paths</small></summary>
      <p class="advisor__doctrine">${esc(match.roads.why)}</p>
      ${match.roads.paths.map((p, i) => {
        const m = match.scored[i];
        return `<div class="road">
          <div class="road__head"><b>${esc(p.name)}</b><span class="road__match${m.hits === 4 ? ' road__match--on' : ''}">${m.hits}/4${m.hits === 4 ? ' \u00b7 forged' : ''}</span></div>
          <p>${esc(p.why)}</p>
          <div class="road__fx">${p.fx.map((n) => `<span class="tag ${COMMON_META[n] && COMMON_META[n].q ? 'tag--red' : 'tag--ghost'}">${esc(n)}</span>`).join('')}</div>
          <button type="button" class="btn btn--dark btn--sm road__go" data-road="${i}">Forge this road</button>
        </div>`;
      }).join('')}
    </details>` : '';

  const reads = s.picks.length ? `
    <ul class="advisor__reads">
      ${grades.map((g) => {
        const meta = effectMeta(g.name, s.w);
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
      ${whyPara}
      <div class="advisor__axes">
        ${AXES.map(([k, label]) => {
          const n = s.disp[k];
          const [letter, cls] = gradeOf(n);
          return `<div class="axis"><b>${label}</b>${bar(n, 10)}<span class="axis__grade axis__grade--${cls}" title="${label}: ${Math.round(n * 10) / 10}/10">${letter}</span></div>`;
        }).join('')}
      </div>
      <p class="advisor__peak">Peak: <b>${axisLabel(peak)}</b> \u00b7 Gap: <b>${axisLabel(gap)}</b></p>
      ${roadsBlock}
      ${reads}${tipList}${recruits}
      <p class="advisor__note">Offline rulebook \u00b7 rates the bench from codex data</p>
    </div>`;
}
