/* changelog.js · release notes for the "What's new" dialog (D4).
   Newest first. Keep entries tight — one line per shipped thing. */

export const RELEASES = [
  {
    v: '3.1.12', label: 'Arena engine audit fixes (Phase 2 medium/low round)',
    notes: [
      'Timer and charge fixes: shield layers fade on their own timers (3-round casts keep Jade Pendant\u2019s 10-round shield); Spear dodge lasts 3 full rounds; Shield Stance ticks during a stun; Inspire\u2019s cast-round Hourglass attack counts as one of its 3 attacks; Charge / Leap Slash / Unbridled Dance never land beyond their move caps; Equestrian Archery fizzles and keeps Rage when no landing tile is within 4',
      'Damage and proc fixes: Flying Guillotine execution banks Steady Attack\u2019s max roll and runs Spiked Mace\u2019s nova; Darksteel Staff shields 40% of true damage actually dealt (after Lamellar); Battle Axe +18 ATK is added before ATK multipliers; Leech Sword overflowing under heal-cut no longer creates shield; Long Spear Charge (+5% max HP) and Great Sword Leap Slash / chain (+10% lost HP) deal and log their bonus true damage; Copper Shield only triggers strictly below 50%; Lamellar Cuirass drain is credited to its own dmgBy bucket (and shown as Lamellar in the damage breakdown); Hourglass cannot bypass Draw reload',
      'Targeting and gear fixes: Saber&Shield and Cureblade ally picks use absolute HP; Inspire picks the ally with fewest active buffs (excluding Weaponry classes); active skills stay at their grid range despite Meteor Hammer; a dodged hit no longer consumes Charge block; Golden Axe shield-strike budget resets after Collide shatters the shield; Jade Pendant guard reaches every ally within 3 tiles; Lancer Project counts all living allies per data; series HP% averages divide by the built team size',
      'Tests: 126 passing (26 new E7\u2013E29 regressions in the damage, effects and lifecycle suites, all red-green verified against the pre-fix engine)'
    ]
  },
  {
    v: '3.1.11', label: 'Arena engine audit fixes (Phase 1 high-severity round)',
    notes: [
      'Shield-absorbed hits split dmgBy atk/true by the pre-shield capped total \u2014 no negative true damage or inflated ATK shares',
      'Dead units stay dead mid-action: a thorns-killed attacker applies no skill riders (poison/Destruction/Leap Slash chain), and a lethal round-start DoT stops the rest of roundStart (no corpse burn/bleed/heart ticks, no Prairie Fire, no Two-handed Sword heal off a corpse)',
      'Burning Heart no longer splashes from a dead holder; DoT ticks now trigger Battle Axe / Copper Shield half-HP comebacks at the moment HP crosses 50%',
      'Wood Shield only freezes Rage for its own Shield skill (Jade Pendant/ally shields no longer do); Guardian Sword shields 80% of actual damage dealt, never overkill',
      'Tests: 100 passing (new E1\u2013E6/E13 regressions in the damage, effects and lifecycle suites, all red-green verified against the pre-fix engine)'
    ]
  },
  {
    v: '3.1.10', label: 'Leap Slash: lowest-HP targeting restored',
    notes: [
      'Corrected 3.1.9: Sword Cavalry\u2019s Leap Slash targets the enemy with the lowest absolute HP within 5 tiles again (both cast and lane pre-check); the lock still moves to that Leap Slash target even if the leap is dodged',
      'Tests: 92 passing with Leap Slash lowest-HP regressions restored in both the effects and target-lock suites'
    ]
  },
  {
    v: '3.1.9', label: 'Leap Slash targets the farthest enemy in range',
    notes: [
      'Sword Cavalry\u2019s Leap Slash now always leaps to the farthest enemy within 5 tiles (was lowest HP) in both its cast and lane pre-check, and the target lock moves to that enemy even if the leap is dodged',
      'Tests: 92 passing with the Leap Slash farthest-target regressions updated (and the dodge-lock check still verified)'
    ]
  },
  {
    v: '3.1.8', label: 'Fire Arrow spreads to a new target',
    notes: [
      'Fire Arrow no longer re-targets the same enemy (already burning or the previous Fire Arrow target) while another enemy is within 7 tiles \u2014 it follows first-to-act target priority among the other in-range enemies and only repeats the same target when it is the only one left in range',
      'Restored Prairie Fire: two Fire Bowmen now burn different enemies again so the Bow of Fire holder can rouse its ally\u2019s fire; tests: 92 passing with Fire Arrow target-avoidance, solo-repeat and Prairie Fire trigger regressions'
    ]
  },
  {
    v: '3.1.7', label: 'Arena class order, target priority & skill locks',
    notes: [
      'Turn order inside each team now follows the class ranking Shieldman 1 \u2192 Cavalry 2 \u2192 Spearman 3 \u2192 Bowman 4 (slot order within a class); Red team block acts first, then Blue',
      'Basic target priority is the first-to-act enemy inside attack range (same class ranking, then slot order) instead of lowest HP%; a unit keeps its basic-attack lock while the locked enemy is alive and in range \u2014 if the lock is out of range it follows the nearest enemy, attacks the in-range priority enemy and locks onto it',
      'Active skills override the basic lock and use their own targeting rules: Project = farthest within 5, Leap Slash = lowest absolute HP within 5, Charge = furthest within 5, Whirling Axe = random within 4, Poison Arrow = random in ATK range (Torment priority), Fire Arrow = first-to-act priority within 7, Equestrian Archery = nearest, Scatter = locked/primary enemy + up to 2 extras within 6 (3 targets; Longbow makes it 4 extras). Skill-targeted enemies become the new lock even on a dodge/parry; extra/AoE targets do not change it. Silver Serpent Whip basics override the lock with random nearest-in-reach',
      'Tests: 91 passing (new full class-order, target-priority and Project/Leap/Scatter lock-override regressions; Whip, Leap Slash and Fire Arrow tests restored to their skill rules)'
    ]
  },
  {
    v: '3.1.6', label: 'Arena target lock',
    notes: [
      'Target lock: the first enemy a unit attacks becomes its locked target and it keeps attacking and moving toward that enemy until it dies \u2014 basics, single-target skills and march/detour all respect the lock (a dodged/parried/blocked attack still counts as engaging that target)',
      'AoE skills still hit every enemy in their area; skill-specific picks apply only when unlocked (Silver Serpent Whip random nearest first target, Leap Slash lowest absolute HP, Project furthest, Poison Arrow/Torment priority, Fire Arrow nearest) and the lock clears automatically when its target dies',
      'Tests: 89 passing with new target-lock regressions (basic-only locks and switches after death, Poison Arrow locked skills, no switching to a weaker living enemy) plus retuned Whip / Leap Slash / Prairie Fire tests'
    ]
  },
  {
    v: '3.1.5', label: 'Arena stacked start + Shieldman-first order',
    notes: [
      'All fighters on a team now begin stacked on their own edge tile \u2014 Red (6,1), Blue (6,11) \u2014 in 1v1, 2v2 and 3v3; stacked units stay together until each moves out on its turn, then normal one-unit-per-tile and no-passing rules apply (if an Army Flag drops under the stack they can still leave; other units cannot enter)',
      'Turn order inside each round: Shieldman (tank) soldiers take their full action first in their team, then the remaining allies, with slot order kept inside both groups; Red team block acts first, then the Blue team block (multiple Shieldmen act in slot order)',
      'Tests: 86 passing with new stacked-start and tank-first regressions (placement/unstacking snapshots, Red tank \u2192 Red allies \u2192 Blue tank \u2192 Blue allies move order, multiple-tank slot order, stacked-tile flag exception in invariants) and retuned seeded setups'
    ]
  },
  {
    v: '3.1.4', label: 'Arena movement: blocked units detour',
    notes: [
      'Fixed units idling forever when the direct path toward the enemy was blocked by an ally, a dropped Army Flag or the deadlock flag \u2014 march now falls back to a BFS detour around blockers and follows it across turns until an enemy is in reach (or the active skill\u2019s range)',
      'Detour steps respect the movement budget, never enter living units, dropped flags, the deadlock flag or off-board tiles, and are recalculated if a planned step becomes blocked; tests: 83 passing with seeded detour regressions (the reproduced unit now moves and attacks in round 3, zero silent idle units across seeded 2v2/3v3 battles, path legality)'
    ]
  },
  {
    v: '3.1.3', label: 'Sword&Shield Soldier max-stacks toggle',
    notes: [
      'Sword&Shield Soldier setup (Arena 1v1/2v2/3v3 and the Versus compare dialog) gains an explicit "Max stacks (100)" checkbox beside the Trainee Warrior 0-100 stacks input \u2014 checking it sets 100 stacks (931 HP / 58 ATK on a bare Lv.6 Sword&Shield Soldier, +500 HP / +50 ATK over base), unchecking resets to 0, and the number input stays in sync',
      'Share links carry max stacks as as/as2/as3=100 and bs/bs2/bs3=100; displayed setup stats and battle stats show the same numbers; tests: 80 passing with max-stacks markup/stat checks, per-slot applyBattleChange checks, 2v2/3v3 combat stats and share-link round trips'
    ]
  },
  {
    v: '3.1.2', label: 'Equipment roll modes: Low / Average / Max',
    notes: [
      'Arena setup now has an Equipment rolls selector \u2014 Low, Average (default midpoint) or Max \u2014 applied to every fighter on both sides in 1v1, 2v2 and 3v3; share links carry roll=low|max (Average omitted) and the setup preview updates immediately',
      'Every [lo-hi] range in equipment.json is now read per mode: common hp/atk stat lines and every effect range (Crit Blade 20%/150% \u2192 30%/165% \u2192 40%/180%, Dodge Boots 10/22.5/35%, Iron Shield/Rattan/Lamellar/Leech Sword, Lethal Umbrella, Mirror Armor, Silver Serpent Whip, Battle Axe, Hook Swords, Billhook, Army Flag [2-4] HP = 2/3/4, etc.) plus exclusive hp/atk stat lines; fixed non-bracket numbers and exclusive passive/active formulas stay fixed',
      'Average reproduces the previous midpoint behaviour exactly (verified against a 124-battle seeded fingerprint); win-rate series, playback, copy summary and flag HP all use the selected mode; tests: 77 passing with per-item Low/Average/Max checks, stat-line tables for all 42 commons + 26 exclusives, behaviour checks (Crit Blade log, Iron Shield DR, Army Flag HP) and share-link/preview round trips'
    ]
  },
  {
    v: '3.1.1', label: 'Army Flag dropped object with HP bar',
    notes: [
      'Army Flag now drops as a real object on the fallen holder\u2019s tile with its own HP bar: [2-4] HP from the item roll (Average 3 in this phase), one flag per tile, removed at 0 HP, and its \u00b120% 2-tile damage aura applies only while alive',
      'Dropped Army Flag tiles block movement \u2014 marches, charges, leaps, dances, Collide, Equestrian drift and Anchor knockback all route around or stop at the flag',
      'Any attack can strike a flag: basic attacks and single-target skill fallbacks when no enemy is in range, plus AoE from Whirlwind, Sweep, Earthshaker, Scatter, Unbridled Dance, Stab, Disarm, Collide, Destruction, Qiankun Saber, Cleave, Spiked Mace, Sunfire Armor and Burning Heart; each damaging hit removes exactly 1 HP and flag damage never inflates team damage totals',
      'Arena UI renders dropped flags as team-coloured flag tokens with live HP bars (ARMY FLAG / \u22121 FLAG / FLAG DOWN floats, removed on destruction, re-placed on resize/skip); battle events and results expose a flags snapshot; tests: 72 passing with new flag invariants (snapshots, blocking, 1 HP per hit, living-aura multiplier, 1v1/2v2/3v3)'
    ]
  },
  {
    v: '3.1.0', label: 'Arena 3v3 + Red/Blue teams',
    notes: [
      'Battle Arena now supports 3v3 alongside 1v1 and 2v2 \u2014 three fighters per side (a0/a1/a2 vs b0/b1/b2), legal three-row starting formations, slot-by-slot Red-then-Blue turn order, ally effects reaching both teammates (Jade Pendant, Inspire, Shield, Cureblade, Helmet of Calmness, Earthshaker, Lance Project, Prairie Fire), team-size-normalised win rates and HP%, 3v3 win-rate series, breakdown, copy summary and share links (m=3 plus a3/ax3/af3/as3 and b3/bx3/bf3/bs3 third-slot params); seeded 3v3 fuzz keeps every structural invariant',
      'Team labels renamed West/East \u2192 Red/Blue in every mode (Red = left/a, Blue = right/b): battle log start and end lines, victory banner (RED WINS / BLUE WINS), breakdown headers, win-rate series labels and aria-labels, copy summary, setup hints, Versus dialog lead and README; internal a/b ids unchanged',
      'Tests: 67 passing (new 3v3 turn order, 3v3 fuzz + smoke, Jade Pendant and Inspire two-ally checks, m=3 share-link round trip, Red/Blue wording guard)'
    ]
  },
  {
    v: '3.0.35', label: 'Arena audit wrap-up',
    notes: [
      'Battle Arena audit complete: Phases 1\u20134 fixed lifecycle, movement, damage math, items, exclusives and the arena UI \u2014 60 automated tests (invariant fuzz + per-phase regressions) now guard every fix, and the site check script validates that all local module imports resolve and every imported helper is exported'
    ]
  },
  {
    v: '3.0.34', label: 'Arena UI & visuals fixes',
    notes: [
      'Arena layout fixed: the 11\u00d711 board now takes the main column on desktop/tablet \u2014 it had collapsed to ~250 px wide beside a huge side panel; tiles and tokens scale with the board and the layout stacks below 900 px',
      'Arena visuals: first-slot tokens and fighter cards now show their team colours (a0/b0 were unstyled); status tags clear when effects end, and now also show BURNING HEART, DISARM, STANCE, HEAL CUT, DODGE, PARRY, INSPIRE, BRACE and RELOAD; cards update in place so HP/rage bars animate, and passive-only fighters no longer show a full Rage bar',
      'Arena animations: repeated hits or casts on the same tile/token no longer cut each other short at \u00d72/\u00d74; Rapid Fire looses one bolt per hit; projectiles vanish when they land; stale walk/projectile/float timers are cancelled by Skip, Re-run or leaving the page; speed changes apply immediately; non-attack skill events (Unbridled Dance parry, Earthshaker Rage refill, Collide shatter/stance break) no longer flash fake strike lines; Destruction splash labels show the splash amount',
      'Arena controls: holding R/S/Space/arrows no longer auto-repeats, and Space on a focused button presses that button instead of pausing; win-rate series buttons disable while running and ignore extra clicks; keyboard focus returns to the 1v1/2v2 toggle after switching',
      'Share links keep empty gear slots in their original position (an effect in slot 2 stays in slot 2); the Arena page highlights its own nav item; screen readers get per-fighter labels (Fighter A 1 / A 2), skip the 121 decorative board tiles, and hear draws in the win-rate bar'
    ]
  },
  {
    v: '3.0.33', label: 'Arena items & exclusives fixes',
    notes: [
      'Shields now absorb every damage source (Mace, Billhook, Hook Swords, Spiked Mace, Sunfire, Destruction, thorns, poison/burn/bleed), and every hit only credits the HP it actually removed',
      'Fixed items: Circle Blade now works (+7% leech per hit taken, cap 60%, applied to the next attack with +30% damage at 30%+); Lamellar Cuirass caps each hit at 23 including its on-hit procs and drains the excess over following turns; Golden Axe can proc while shielded without stacking past its own shield; Leech Sword\u2019s overflow shield is capped at 36 total; Blinding Pendant triggers on burn, bleed, poison and proc true damage; Longyuan Sword rolls after the first action of every round (including round 1); Steady Attack banks its post-kill max-roll attack separately; Dual Axe refunds floor(50%) on odd rage bars; Mirror Armor caps at 50% and grants +10% Max HP at 8 stacks',
      'Fixed: Ring of Burning Heart keeps its own burn (no longer shares Fire Arrow\u2019s) and splashes 60% ATK onto up to 4 enemies within 1 tile; Bow of Fire\u2019s Prairie Fire triggers nearby allies\u2019 fires in 2v2; Fire Arrow burns now tick \u00d71 \u2192 \u00d72 \u2192 \u00d73 \u2192 \u00d72; poison layers now expire instead of ticking 1 damage forever',
      'Fixed: exclusive-only bonuses now require the arm in 2v2 \u2014 Lance\u2019s ally bonus on Project, Dagger-axe\u2019s 4-target Disarm, Double Halberds\u2019 +1 parry round, Wood Shield\u2019s +5% (also no longer doubled on the ally), Long Spear\u2019s Charge bonus, Iron Hammer\u2019s ally Rage, Longbow\u2019s extra arrows, Sledge Hammer\u2019s Collide stun, Recurve Bow\u2019s Guerrilla vs melee (Dagger-axe counts as melee)',
      'Fixed: Leap Slash picks the enemy with the lowest HP (not lowest %); Jade Pendant\u2019s shield and skill guard expire after 10 rounds; Army Flag drops once per tile and same-team flags no longer stack; Two-handed Sword only heals from its own Whirlwind bleed within 2 tiles; Heavy Shield\u2019s stance bonus counts actual adjacent enemies',
      'Fixed: win-rate series and round-40 HP% tie-breaks normalise by team size'
    ]
  },
  {
    v: '3.0.32', label: 'Arena damage accounting & math fixes',
    notes: [
      'Damage breakdown now counts only damage actually removed from HP (after shields and caps, no overkill), so the category bars always add up to the total \u2014 damage absorbed by shields appears as its own \u201cShielded\u201d row, in the copied summary, and floats as \u201c\u2212N SHIELDED\u201d in the arena',
      '\u201cRanged\u201d now follows the unit type: Meteor Hammer no longer turns melee troops into ranged units for Iron Shield, Rattan Shield, Hook Swords or Recurve Bow\u2019s Guerrilla bonus; Dagger-axe Soldier counts as melee',
      'Fixed Modao Soldier\u2019s Cavalry Suffer: it now rolls 42\u201358 per hit instead of a flat +50, applied after damage multipliers',
      'Fixed Axe Cavalry\u2019s Cleave: uses the Lv.6 value and is halved when the owner\u2019s ATK Range is more than 1 tile',
      'Fixed Silver Serpent Whip: the +35% new-target bonus only applies to basic attacks (never active skills), and basic attacks now pick randomly among the nearest enemies in ATK Range',
      'Fixed Lethal Umbrella\u2019s setup preview: it no longer re-rolls its random 50/50 double on every render (it shows the guaranteed +10% ATK; the battle still rolls +10% ATK / \u221210% DMG taken or doubles one of them)'
    ]
  },
  {
    v: '3.0.31', label: 'Arena movement & targeting fixes',
    notes: [
      'Fixed Collide (Heavy Cavalry): it now charges exactly 2 tiles in a straight cardinal line toward the target and hits only enemies in that lane \u2014 before it slid 3\u20135 tiles diagonally, skipped tiles and could strike from up to 5 tiles away; Sledge Hammer\u2019s stun now requires the exclusive itself',
      'Fixed Anchor knockback (Improved Crossbow): pushes the target exactly 1 tile and simply stops if the tile behind is blocked \u2014 it no longer jumps over other units or the flag',
      'Fixed Equestrian Archery: chases at most 4 tiles, stops when boxed in, and no longer logs a \u201cdrifts back\u201d when already at the board edge',
      'Fixed Hourglass: the second action only attacks an enemy inside the unit\u2019s reach (no more out-of-range basic attacks after a knockback or charge)',
      'Fixed Charge, Leap Slash and Unbridled Dance: if there is no legal landing tile next to the target the skill fizzles without spending Rage and the unit falls back to a basic attack; Leap Slash\u2019s kill-chain slash only hits within reach',
      'Fixed the \u201cswinging around the deadlock flag\u201d note: it now only appears on marches that actually detour around the centre tile'
    ]
  },
  {
    v: '3.0.30', label: 'Arena lifecycle & timing fixes',
    notes: [
      'Fixed: units killed by poison, burn or bleed at round start could be healed back to life by Wine Gourd, Helmet of Calmness or Copper Shield \u2014 dead units now stay dead and can no longer trigger Sunfire or other effects',
      'Fixed: fractional HP showed a living unit at 0 HP (it still moved and attacked); HP is now whole numbers and 0 HP always means dead',
      'Fixed: a caster killed by damage reflection mid-skill kept firing the rest of a multi-hit skill (Rapid Fire, Scatter, Whirlwind, Unbridled Dance\u2026)',
      'Fixed: Battle Axe and Copper Shield now trigger the moment HP crosses 50% (they waited until the next round, or never fired); timed shields from Shield and Guardian Sword last 3 rounds again (they lasted 4)',
      'Fixed: Inspire now buffs the caster\u2019s next 3 attacks (was 2); Earthshaker\u2019s silence lasts 2 turns for both teams; Agony\u2019s heal cut and the Spear dodge buff last their full 3 turns regardless of side',
      'Fixed: Improved Crossbowman\u2019s Draw passive never activated (it attacked every round with no reload); a dodged or parried basic attack now still builds the attacker\u2019s Rage',
      'Fixed: Army Flag now drops when Destruction or Sunfire kills; Flying Guillotine executions are credited in the damage total; Spiked Mace and Sunfire events show the damage on the event that caused it; removed Sunfire Armor and Army Flag from the \u201cIdle in 1v1\u201d note'
    ]
  },
  {
    v: '3.0.29', label: 'Bug-fix sweep',
    notes: [
      'Fixed an Arena freeze: the Improved Crossbowman\u2019s Anchor knockback looped forever in 2v2 when the tile behind the target was occupied',
      'Rules: active skills no longer give Rage back (only basic attacks build Rage, so a Crossbowman can\u2019t Rapid Fire every turn), and a dodged attack now avoids its riders \u2014 no poison, burn, bleed, silence, Disarm, Shield Bash stun, Collide shatter/stance break/stun, Chop stack or Spear Dodge stack',
      'Fixed: Modao Soldier\u2019s random swing keeps ATK bonuses and buffs/debuffs; poison, burn and bleed damage is credited to the attacker; Inspire is applied once (\u00d71.15); dodge is rolled before one-time effects (Steady Attack, Darksteel Staff, Silver Serpent Whip, Guardian stacks) so a miss doesn\u2019t consume them',
      'Fixed: Disarm lasts 3 of the target\u2019s own turns and applies at once; parry lasts until the owner\u2019s next turn; Leap Slash / Charge / Destruction bonuses need a hit; Fire Arrow resets its burn buildup; timed skill shields expire without wiping other shields; slot-2 fighters show as Fighter A/B',
      'Site fixes: the skill damage calculator follows the selected level; class chips work after a \u201cBrowse the \u2026 line\u201d link; leaving the Arena stops playback and releases Space/arrow keys (Ctrl+R reloads); share links leave unnamed gear empty and drop to 1v1 unless m=2; Back from Forge/Compare dialogs no longer locks scrolling; fixed stray \\u2019 / \\u2715 escapes in the footer and release-notes dialog'
    ]
  },
  {
    v: '3.0.28', label: 'Skill animations & audit',
    notes: [
      'Skill animations in the Arena: arrows, bolts, poison arrows, fireballs and Lancer projectiles fly across the board; Rapid Fire looses three bolts; Whirling Axe spins to its target; melee skills draw a slash arc; Whirlwind, Sweep, Earthshaker and Unbridled Dance show an expanding ring (and the dancer spins)',
      'Exclusive effects completed: Spear Dodge stacks, Modao Saber Steady Attack max rolls, Guardian Sword +3% stacks, Axe&Shield extra bounces & +20% bash stun, Toxibow Torment / Agony / Destruction, Hunter\u2019s Bow +1 Inspire target, Great Sword kill-chain, Halberd sweep leech, Guandao stack reserve, Mountain Splitting Axe Cleave fork',
      'Fixed: Iron Shield base is 22.5% (45% below half), Lethal Umbrella +10% always / +20% doubled, Mirror Armor stacks per attacker, Silver Serpent Whip pays per new target, Leech Sword excess-shield cap 36 (level \u00d7 6)'
    ]
  },
  {
    v: '3.0.27', label: 'Action indicators',
    notes: [
      'Floating battle indicators in the Arena — damage numbers, CRIT, DODGE!, PARRY!, BLOCK!, GUARDED, EXECUTED!, KO, heals and shields, plus status callouts (POISON, BURN, BLEED, STUN, SILENCE, DISARM, INSPIRE, STANCE) and the active skill\u2019s name when it fires',
      'Attack animations — the attacker lunges toward the target, the struck token recoils, dodgers sidestep, and healers/buffers pulse gold',
      'The arena\u2019s combat animations now run even when the OS asks for reduced motion (site-wide reduced-motion shrinks animations to .001ms; the arena overrides that so hits and dodges stay visible)'
    ]
  },
  {
    v: '3.0.26', label: 'The polish pass',
    notes: [
      'Fixed arena token placement after the responsive board change — tokens sit exactly inside their tiles at any screen size',
      'Fixed the Cavalry counter — "Counter Shield Soldier" now resolves to Shieldmen (+40% & pierce, or \u221240% guard)',
      'Fallen units are now faded grayscale bodies beneath the living, so a corpse can never hide a fighter on the same tile',
      'Distance readout shows \u2014 instead of "0 tiles apart" once a team is wiped; the Versus mini-map always shows the living token',
      'Responsive 11\u00d711 arena board (no horizontal scroll on phones) and the "What\u2019s new" release-notes dialog (footer version button)'
    ]
  },
  {
    v: '3.0.22', label: 'The armory & data pack',
    notes: [
      'Compare effects — pick 2\u20133 Common effects side by side with damage/survival pays and the quartermaster\u2019s read (Common Armory)',
      'Forge fit-check — every pool card now shows the Quartermaster\u2019s S\u2013D grade for the selected arm before you spend the slot',
      'Counter cheat-sheet — the 4\u00d74 who-eats-whom matrix and a 24-troop quick reference on the muster',
      'Skill damage calculator on every dossier — target DR / HP inputs, per-skill output at codex values',
      'Training ledger on every dossier — recruit + Lv.6 step crops/scrolls/time for any quantity, plus upkeep'
    ]
  },
  {
    v: '3.0.21', label: 'Team battles',
    notes: [
      '2v2 team battles in the Arena — one engine for 1v1 and 2v2, Red team acts first',
      'Ally effects finally live: Army Flag auras, Jade Pendant escort guards, Inspire, escort shields, Cureblade/Helmet ally healing, formation-scaled Project',
      'Crowd effects hit real packs: Qiankun splash, Axe Cavalry\u2019s Cleave, Spiked Mace kill-novas, Sunfire scorch',
      'Focus-fire targeting — units strike the weakest enemy in reach, so attackers converge like real formations',
      'Team banners with survivors, team damage breakdown, team win-rate series, share links for all four loadouts'
    ]
  },
  {
    v: '3.0.15', label: 'The arena power pack',
    notes: [
      'Pause/resume (Space) plus keyboard controls — R re-run, S skip, \u2190/\u2192 speed',
      'Win-rate series — run a matchup \u00d720/50/100 with fresh rolls and get win %, avg rounds, avg HP left',
      'Shareable matchup links that restore both kits and auto-run the battle',
      'Damage-source breakdown after every battle — basic/crit/true/poison/burn/bleed/thorns/procs per side',
      'One-click copy summary for sharing results'
    ]
  },
  {
    v: '3.0.12', label: 'The field, honestly',
    notes: [
      'Battle Arena view — the full 11\u00d711 board with the deadlock flag on the centre tile',
      'Manhattan tile distances matching the tactics board; the Red fighter always acts first, then the Blue',
      'BFS marching by Movement tiles, staying in lane and swinging around the deadlock flag',
      'Tokens walk tile-by-tile in N/E/S/W steps only — no diagonal glides',
      'Troop artwork on the tokens, floating status chips, strike lines and impact flashes'
    ]
  },
  {
    v: '3.0.6', label: 'The battle simulator',
    notes: [
      'Battle simulation — equip both fighters (exclusive + commons, bare commons, or bare steel) and fight it out at Lv.6',
      'All 24 actives at their codex Lv.6 values, rage bars, ~35 effect rules, the full battle log'
    ]
  },
  {
    v: '3.0.5', label: 'Roads from the real data',
    notes: [
      'Best builds rebuilt from the real troop data — leech/sustain for frontline and cavalry, damage-first for ranged',
      'Sword&Shield Soldier\u2019s Trainee Warrior passive now spells out the full 100-stack potential (+50 ATK / +500 HP)',
      'Forge pool filed under Damage / Survival with red/jade accents for faster picking'
    ]
  },
  {
    v: '3.0.0', label: 'Field Codex v2',
    notes: [
      'All 24 troops across the four lines — dossiers with the interactive 11\u00d711 tactics board',
      'The armory (42 Commons + 26 Exclusives) with investment-item potential calculators',
      'The Forge Bench with the Quartermaster advisor, and the Versus table'
    ]
  }
];
