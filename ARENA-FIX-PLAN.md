# Battle Arena — Phased Fix Plan (working checklist)

Source: 7-auditor swarm audit (2026-07-xx). Decisions D1–D12 resolved as "defaults" by the user.
Release cadence (D10): one release per phase (`3.0.30` = Phase 1, `3.0.31` = Phase 2, …).
Every phase: `npm test` + `npm run check` green, version bump -> push -> verify live -> update `NTA-WIKI-HANDOFF.md`.

## Phase 0 — Baseline & test safety net
- [x] Commit unversioned tooling/docs baseline (`8f11dfb`)
- [x] `test/helpers/probe.mjs` — seeded runners, random loadouts, `eventProblems()`
- [x] `test/arena-invariants.test.mjs` — seeded fuzz 1v1/2v2 + mirrors, structural invariants
- [x] This checklist

## Phase 1 — Lifecycle, death handling & turn timing  (released 3.0.30)
- [x] 1.1 Round-start DoT revive: stop `roundStart` when `hp <= 0`; `heal/grantShield/gainRage` no-op on dead
- [x] 1.2 Ghost HP: integral HP; `vis()` never shows 0 for a living unit
- [x] 1.3 Dead attacker guard in `attackOnce` + `checkDeaths()` after thorns
- [x] 1.4 Turn-based decrement for `inspire`, `silence`, `healCutTurns`, `dodgeTurns` (end of owner's turn)
- [x] 1.5 Timed shield lasts 3 rounds (cast r4 -> fades r7)
- [x] 1.6 Battle Axe / Copper Shield trigger at HP-loss time (`afterHpLoss`) and not on corpses
- [x] 1.7 `Draw` passive parsed (valueless passives)
- [x] 1.8 Apply HP change before `log()` for exec / Spiked Mace / Sunfire; `checkDeaths()` first
- [x] 1.9 Destruction true damage calls `checkDeaths()`
- [x] 1.10 `IDLE_1V1`: drop Sunfire Armor + Army Flag; keep Jade Pendant / Qiankun / Spiked Mace
- [x] 1.11 Regression tests: `test/arena-lifecycle.test.mjs`

## Phase 2 — Movement, tiles & targeting  (released 3.0.31)
- [x] 2.1 Collide rewrite (origin snapshot, no diagonal fallback, <=2 legal steps, hit only on path, no out-of-range fallback)
- [x] 2.2 Anchor knockback: exactly 1 tile away, blocked = no move
- [x] 2.3 Equestrian Archery: drift-back only on real move; chase budget <=4; no false edge log
- [x] 2.4 Hourglass second action requires target in reach
- [x] 2.5 "Swinging around the deadlock flag" only on real detour
- [x] 2.6 `landNear` failure (Charge/Leap/Dance) fizzles cleanly (no hit from range, no rage spent)
- [x] 2.7 Remove unreachable Unbridled Dance >6 `isSkill:false` fallback
- [x] 2.8 Stab diagonal kept (D9) — document in handoff
- [x] 2.9 Regression tests: `test/arena-movement.test.mjs` + fuzz invariants (no out-of-range basic hits, paths legal)

## Phase 3A — Damage math & accounting  (released 3.0.32)
- [x] 3.1 `dmgBy` = actual HP damage; separate `absorbed` total in breakdown ("Shielded")
- [x] 3.2 Hit FX float uses actual HP loss; shows absorbed separately
- [x] 3.3 Flying Guillotine credits `dmgDealt` + fx
- [x] 3.4 `isRanged` from base troop range/class (Meteor Hammer / Dagger-axe fix)
- [x] 3.5 Cleave uses `f.cleave` and halves at reach > 1
- [x] 3.6 Cavalry Suffer random 42–58 after multipliers
- [x] 3.7 Silver Serpent Whip: skills excluded; random nearest target in reach on basic attacks
- [x] 3.8 Lethal Umbrella: no RNG roll during preview (roll once at battle start)

## Phase 3B — Items & exclusives  (released 3.0.33)
- [x] 3.9 Circle Blade: +7% leech per damage taken (cap 60%), consume on next attack, +30% at >=30%
- [x] 3.10 Lamellar Cuirass: cap 23, cap whole hit incl. procs, deferred 50%/100% excess drain per turn
- [x] 3.11 Ring of Burning Heart: own burn state, clear intensity, 60% ATK splash within 1 tile for 3 rounds
- [x] 3.12 Prairie Fire (Bow of Fire): minimal 2v2 fire spread (D8); list idle in 1v1
- [x] 3.13 Exclusive gating in 2v2: Lancer Project bonus, Dagger-axe Disarm AoE; audit `f.exclusive` checks
- [x] 3.14 Wood Shield: ally gets `amt` once
- [x] 3.15 Leap Slash: lowest absolute HP
- [x] 3.16 Jade Pendant: 10-round expiry for shield + skill guard
- [x] 3.17 Blinding Pendant: shared `onTrueDamageTaken` from DoTs/procs too
- [x] 3.18 Leech Sword: total overflow shield cap 36; remove 80% leech clamp (D4)
- [x] 3.19 Mirror Armor: cap midpoint 12.5 stacks, +10% HP at 8 stacks
- [x] 3.20 Longyuan Sword: roll after first attack of every round incl. round 1
- [x] 3.21 Golden Axe: gate on own shield only; don't consume roll when blocked
- [x] 3.22 Shields absorb all damage (Mace/Billhook/Hook/Spiked/Sunfire); Mace uses pre-hit HP
- [x] 3.23 Steady Attack: kill during first 3 charges banks a kill charge
- [x] 3.24 Army Flag: one per tile, max multiplier (no stacking), accurate note
- [x] 3.25 Dual Axe refund `floor(rageMax * 0.5)`
- [x] 3.26 Two-handed Sword bleed heal: Whirlwind only, own side, within 2 tiles
- [x] 3.27 Latent: Heavy Shield `max(1, ...)`, `simulateTeamSeries` divisor, timeout HP% normalised per team size
- [x] 3.28 Poison 1-layer expiry (D2)
- [x] 3.29 Fire Arrow first tick at x1 then ramp (D5)
- [x] 3.30 Table-driven effect tests: `test/arena-effects.test.mjs` (42 commons, 26 exclusives, durations)

## Phase 4 — UI & visual fixes  (released 3.0.34)
- [x] 4.1 Board grid columns (`minmax(0,1fr) minmax(240px,340px)`)
- [x] 4.2 Team classes (`tok--a tok--a0`, `ar-card--a1/b1`)
- [x] 4.3 `vis()` + status chips: active-only burn/bleed, add disarm/stance/heal-cut/dodge/parry/inspire/reload/block
- [x] 4.4 `pulse()`/`flash()` timer hygiene (per-node timers + animationend)
- [x] 4.5 Non-attack `skill` logs carry fx so no phantom strikes (Dance parry, Earthshaker rage, Collide shatter/stance)
- [x] 4.6 Rapid Fire one projectile per hit; projectile removal on animationend; cancel hop/proj timers on skip/cancel
- [x] 4.7 Speed change reschedules current step + walk pace
- [x] 4.8 Keyboard: ignore `e.repeat`; Space not hijacked from focused buttons/links
- [x] 4.9 `app.js` arena nav highlight
- [x] 4.10 Share links preserve empty effect slots
- [x] 4.11 Cards: rage 0 when rageMax 0; in-place DOM updates (bar transitions)
- [x] 4.12 Series busy guard + cancel; yield between runs
- [x] 4.13 Destruction float uses splash amount; `.flt--dot`; remove/define `.bt__grid--team`, `.bt-banner--draw`
- [x] 4.14 a11y: unique labels per slot, inert tiles hidden, focus restored on mode toggle, sr-bar aria
- [x] 4.15 Browser verification pass (1440/1024/768/390, 1v1 + 2v2, controls, share link)

## Phase 5 — Hardening, docs & final release  (released 3.0.35)
- [x] 5.1 Permanent invariant tests (dead actors, ghost HP, reach, dmg accounting, durations)
- [x] 5.2 Consolidated effect regression suite
- [x] 5.3 `scripts/check.mjs`: verify `?v=` module imports resolve + battle exports used by views exist
- [x] 5.4 Docs: `NTA-WIKI-HANDOFF.md`, README badge, `changelog.js`, footer
- [x] 5.5 Final release: bump, push, poll Actions, verify live (HTML cache reload), clean localStorage

## Decisions (defaults accepted)
- D1 dodged/parried/blocked basic attack still gives attacker Rage
- D2 poison expires instead of ticking 1 forever
- D3 breakdown counts actual HP lost + separate "Shielded" line
- D4 shields absorb all damage; 80% leech clamp removed
- D5 Fire Arrow ticks x1 -> x2 -> x3 -> x2
- D6 ~~Army Flag stays untargetable (one per tile, max only)~~ **superseded in 3.1.1**: dropped Army Flag is a real 2–4 HP object that blocks movement and can be destroyed by any attack incl. AoE (1 HP per hit), one per tile
- D7 Whip: skills excluded + random nearest target in reach (and it overrides the basic-attack target lock); no value in 1v1? — unchanged
- D8 Prairie Fire: minimal 2v2 fire spread
- D9 Stab diagonal kept
- D10 one release per phase
- D11 Dual Axe refund floor
- D12 Mirror Armor cap midpoint (12.5 stacks)

## Post-plan Arena rules (releases 3.1.0–3.1.7)
- **3v3 + Red/Blue:** modes 1v1/2v2/3v3; Red (left, team `a`) acts before Blue (right, team `b`); all user-facing West/East strings renamed; share links `m=1|2|3` with `a2/a3/...` slots and `roll=low|max`.
- **Stacked start:** every mode starts with all Red units stacked on (6,1) and all Blue units stacked on (6,11); they stay stacked until each moves out on its turn, then normal one-unit-per-tile/no-passing rules apply.
- **Movement:** march follows the nearest enemy (not the lock); blocked units take a BFS detour around living units/dropped flags/deadlock flag (path planned across turns within movement budget).
- **Turn order:** inside each team **Shieldman 1 → Cavalry 2 → Spearman 3 → Bowman 4** (slot order within a class); Red team block first, then Blue team block (used for round-start effects and turns).
- **Target priority:** among enemies inside attack range, pick the one that would act first by the same class ranking (then slot order), not lowest HP%/nearest.
- **Target lock:** basic attacks stay on the locked enemy while alive and in range; if the lock is out of range the unit follows the nearest enemy, attacks the in-range priority enemy and locks onto it. Silver Serpent Whip basics override the lock (random nearest in reach). Active skills use their own targeting: Project = farthest within 5, Leap Slash = lowest absolute HP within 5, Charge = furthest within 5, Whirling Axe = random within 4, Poison Arrow = random in ATK range (Torment prefers non-paralyzed), Fire Arrow = first-to-act priority within 7 but skips the same/burning enemy (already burning or previous Fire Arrow target) while another enemy is in range, repeating only when it is the only target left in range, Equestrian Archery = nearest, Scatter = primary target (lock/priority) + up to 2 extras within 6 (Longbow: 4 extras; extras don't change lock), Stab/Disarm/Guardian Sword/Chop/Collide/Rapid Fire/default = primary target. A skill's targeted enemy becomes the new lock even if dodged/parried; AoE without a primary leaves the lock unchanged.
- **Army Flag object:** drops with `[2-4] HP` (Low 2 / Average 3 / Max 4), blocks movement, aura ±20% within 2 tiles only while alive, any attack incl. AoE removes 1 HP; events/results expose `flags` snapshots; UI flag token with HP bar.
- **Equipment rolls:** one per-matchup Low / Average (default) / Max selector; all `[lo-hi]` hp/atk stat lines (commons + exclusives) and common effect ranges derived from equipment.json; fixed numbers and exclusive passive/active formulas stay fixed; Average byte-identical; share param `roll`.
- **Max stacks:** Sword&Shield Soldier gets an explicit Max stacks (100) toggle beside the 0–100 input (931 HP / 58 ATK at 100 stacks); share links `as/as2/as3=100`.
