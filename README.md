# NTA Wiki · Field Codex

[![Live site](https://img.shields.io/badge/Live-zitch21.github.io%2Fnta-wiki--v2-2ea44f?logo=githubpages&logoColor=white)](https://zitch21.github.io/nta-wiki-v2/)
[![Version](https://img.shields.io/badge/version-3.1.12-blue)](https://github.com/zitch21/nta-wiki-v2/releases)
[![Node](https://img.shields.io/badge/node-%3E%3D16-339933?logo=nodedotjs&logoColor=white)](package.json)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](package.json)
[![Vanilla JS](https://img.shields.io/badge/vanilla-JS-f7df1e?logo=javascript&logoColor=black)](public/js)

A fan-made **field codex for Ninety Thousand Acres** — all 24 troops, the full armory, a build advisor, a Versus table and a 1v1 / 2v2 / 3v3 battle arena fought on the 11×11 board.

Plain HTML, CSS and ES modules. No build step, no framework, no dependencies.

**▶ Live site: https://zitch21.github.io/nta-wiki-v2/**

---

## Table of contents

- [Features](#features)
- [Routes](#routes)
- [The Battle Arena](#the-battle-arena)
- [The Quartermaster](#the-quartermaster)
- [Customize settings](#customize-settings)
- [Run it locally](#run-it-locally)
- [Editing the content](#editing-the-content)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Credits & license](#credits--license)

---

## Features

- **24 troops across 4 lines** — Spearman · Bowman · Shieldman · Cavalry, with Lv.1 / Lv.6 stats, skills, rage bars, costs and the counter cycle cheat-sheet (Spearman → Cavalry → Shieldman → Bowman → Spearman).
- **Interactive 11×11 tactics board** on every troop dossier — test Move reach, Attack range and each Active skill's footprint.
- **Skill damage calculator + training ledger** on every dossier — target DR / HP inputs and per-skill output; recruit & Lv.6 step costs for any quantity.
- **Armory** — 42 Common effects by Smithy tier and 26 Exclusive arms by line, with potential calculators for Radiant Plate Armor, Thousand Tempered Blade and the Time Flag, plus an effect-compare table.
- **Forge Bench** — build a five-effect Exclusive loadout (2 innate + 2 smelted), roll the 8-effect pool, and let the **Quartermaster** advisor grade the build live. Export via share link or save locally.
- **Battle Arena** — 1v1, 2v2 or 3v3 on the 11×11 board with the deadlock flag, marching tokens, actives, statuses, a win-rate series, shareable matchup links and a damage-source breakdown.
- **Versus table** — compare 2–3 troops side by side with live bars, or jump straight into a quick battle.
- **Customize** — six themes and six type pairings, remembered per device.
- **Works everywhere** — keyboard-friendly, responsive down to phones, fully static.

## Routes

| Route | Page |
| --- | --- |
| `#/` | Cover — the game logo, the four lines at a glance, pinned troops and the desks |
| `#/troops` | The muster — 24 troop cards, class filters, level toggle, sortable ledger, counter cheat-sheet |
| `#/troops/:id` | Troop dossier — stats, skills, tactics board, skill calculator, training ledger |
| `#/equipment/common` | Common armory — 42 effects by Smithy tier, inspector, potential calculators, compare effects |
| `#/equipment/exclusive` | Exclusive armory — 26 signature arms grouped by line |
| `#/forge` | Forge Bench — loadout builder, Quartermaster advisor, Best builds, saved loadouts |
| `#/compare` | Versus table — compare troops + quick battle dialog |
| `#/arena` | Battle Arena — the full 11×11 field, 1v1, 2v2 or 3v3 |

**Global extras:** `/` focuses search, `↑` `↓` navigate results, `Esc` closes · pin favourite troops · save forge loadouts (`nta2:loadouts`) · share both forge and arena links · footer version opens the **What's new** changelog.

## The Battle Arena

The arena simulates the game's combat from the same data the wiki documents — Lv.6 stats, rage bars, actives at their Lv.6 values and the real strike ranges from the tactics grids.

- **The board** — an 11×11 field with the **deadlock flag on the centre tile** (nobody steps on it). Both teams start **stacked on their own edge tile** — Red on `(6,1)`, Blue on `(6,11)` — 10 tiles apart, and stay stacked until each unit moves out on its turn (after leaving, one unit per tile and no passing through units/flags).
- **Turn order & target priority** — the **Red side (left) acts first**, then the Blue side (right). Inside each team the class ranking is **Shieldman (1) → Cavalry (2) → Spearman (3) → Bowman (4)**, slot order within the same class. The same ranking picks the first-to-act target among enemies inside attack range (e.g. a Shieldman in range is hit before a Bowman even if the Bowman is closer; if the Shieldman is out of range, the in-range Bowman is hit). Internal team ids stay `a` (Red) and `b` (Blue).
- **Army Flag** — when its holder falls, an Army Flag drops on that tile with **[2-4] HP** (Average roll 3; each hit removes 1 HP). The flag tile blocks movement, its ±20% damage aura (allies +20%, enemies −20% within 2 tiles) works only while it lives, only one flag can occupy a tile, and any attack — basic, skill or AoE — can destroy it.
- **Movement** — each unit marches its **Movement tiles** (4-directional steps, Manhattan distance exactly like the tactics board), keeping to its lane and routing around the flag until the enemy is inside its attack range or its active's strike range. Tokens walk tile-by-tile in N/E/S/W steps.
- **1v1, 2v2 or 3v3** — ally effects are live with teammates in 2v2 and 3v3 (up to two allies): Army Flag auras, Jade Pendant guards, Inspire, escort shields, Cureblade / Helmet ally heals, Earthshaker Rage, formation-scaled Project, Prairie Fire. Crowd effects (Qiankun splash, Cleave, Spiked Mace kill-novas, Sunfire scorch) hit real packs with focus-fire targeting.
- **~35 Common effects modelled** — crit, true damage (Darts), leech, shields, poison, burn, bleed, execute, stun, silence, dodge, thorns, hit caps, statuses; investment items read your armory calculator (Time Flag route, Radiant Plate / Thousand Tempered recasts; check the Sword&Shield Soldier's Trainee stacks 0–100 — with a **Max stacks (100)** toggle that jumps straight to +50 ATK / +500 HP).
- **Equipment rolls** — choose **Low / Average (default) / Max** for the whole matchup. Every `[lo-hi]` stat line (commons + exclusives) and every common effect range in the Armory data is derived from the item text per mode; fixed numbers and exclusive passive/active formulas stay fixed. Share links carry `roll=low|max` (Average is omitted).
- **Battle rules** — basic attacks build Rage (+2; Dual Axe +3); active skills do not give Rage back. A dodged attack carries no riders: no poison, burn, bleed, silence, Disarm, stun, shield/stance shatter, Chop stack or Spear Dodge stack. **Target lock:** basic attacks stay on the last enemy targeted while it is alive and in range (if the locked enemy is out of range the unit follows the nearest enemy, attacks the in-range priority enemy and locks onto it). **Active skills override the lock and use their own targeting rules** — Project farthest within 5, Leap Slash lowest absolute HP within 5, Charge furthest within 5, Whirling Axe random within 4, Poison Arrow random in ATK Range (Torment prefers non-paralyzed), Fire Arrow first-to-act priority within 7 but skips the same/burning enemy while another target is in range (repeats only when it is the only one in range), Equestrian Archery nearest, Scatter = primary (locked/priority) target + up to 2 extra enemies within 6 tiles (3 total; Longbow exclusive: 4 extras). A skill's targeted enemy becomes the new lock even if the attack is dodged/parried; extra/AoE targets do not change it. **Silver Serpent Whip** overrides basic targeting with random nearest-in-reach.
- **Watching it** — speed ×1 / ×2 / ×4, pause/resume (`Space`), skip (`S`), re-run (`R`), `←` `→` speed, strike lines and impact flashes, skill animations (flying arrows/bolts/poison/fireballs/projectiles, slash arcs, expanding rings, spins), **floating action text** (damage numbers, CRIT, DODGE!, skill names, heals, statuses), live HP/rage bars, **floating status chips**, round counter and live distance, full battle log.
- **After the battle** — winner banner with survivors, **damage-source breakdown**, **win-rate series** (×20 / ×50 / ×100 runs with fresh rolls), **copy summary**, and a **share link** that restores all loadouts and auto-runs.
- **Honest simplifications** (stated in the dialog): multi-target skills striking one target where no other enemies exist, and ally-only effects sitting idle in 1v1.

## The Quartermaster

The Forge Bench's side panel is a built-in advisor — not a cloud AI. `public/js/advisor.js` is a hand-authored rulebook covering every Common effect and Exclusive signature, written from the real effect text.

- **Doctrine & three roads** — every Exclusive arm gets a strategic identity plus three authored build paths that follow the arm's job: damage arms get pure damage/tempo kits, support arms keep their guard/banner roads. Each road shows a live n/4 match badge and a **Forge this road** button.
- **Best builds** — the arm's own three roads, one click each. The pool itself is filed under **For damage** / **For survival**.
- **Fit-check grades** — once an arm is selected, every pool card shows the Quartermaster's letter grade (S–D) for that effect *on that arm*.
- **Four axes, graded S–F** — max damage, 1v1 burst, solo survival, crowd survival — plus a verdict archetype, per-pick reads, danger warnings and next-pick suggestions.
- **Investment-aware** — Radiant Plate, Thousand Tempered Blade and the Time Flag are graded from the actual state you set on the slot (recasts paid / flag route + level + seasons), shared with the armory calculators.

Tuning the rulebook means editing `COMMON_META` / `WEAPON_META`, `WEAPON_ROADS` and `CAT_OVERRIDE` / `effectCategory` in `advisor.js`.

## Customize settings

Click **Customize** in the top bar. Changes apply instantly and are remembered per device (`localStorage: nta2:settings`), synced live across open tabs.

| Theme id | Name | Look |
| --- | --- | --- |
| `codex` | Field Codex | default — ink wood, parchment, gold leaf |
| `ivory` | Ivory Ledger | light parchment, ink text, honey-gold accents |
| `slate` | Iron Slate | dark blue-steel with warm gold |
| `jade` | Jade Dispatch | deep forest green with brass |
| `plum` | Midnight Plum | violet dusk with amber |
| `mist` | Sea Fog | light mist with teal accents |

| Font id | Name | Pairing |
| --- | --- | --- |
| `codex` | Field Codex | Pixelify Sans · Spectral |
| `editorial` | Editorial | Playfair Display · Lora |
| `humanist` | Field Manual | Oswald · Inter |
| `terminal` | Dispatch Terminal | Courier Prime |
| `classic` | Classic Book | Cinzel · EB Garamond |
| `rounded` | Modern Rounded | Fredoka · Nunito Sans |

To add a theme: define its palette under `:root[data-theme="id"]` in `public/css/themes.css`, then add an entry to `THEMES` in `public/js/settings.js`. Font pairings follow the same pattern with `:root[data-fonts="id"]` and `FONTS`.

## Run it locally

Requires [Node.js](https://nodejs.org/) 16 or newer.

```bash
npm start
```

Then open **http://localhost:3001** (set `PORT` to use another port, e.g. `3000`).

## Editing the content

All wiki content lives in `public/data/`. Refresh the browser after saving a file.

- **`troops.json`** — the 24 troops: stats, costs and skills. Skill text uses `{0}`, `{1}` placeholders; `vals` holds the `[Lv.1, Lv.6]` value for each one. Active skills may carry a `grid` object describing how the Tactics board draws them (`line`, `range`, `self-aoe`, `target-aoe`, `dash-aoe`).
- **`equipment.json`** — Common equipment grouped by Smithy level, Exclusive equipment grouped by line, and the crafting rules. Roll ranges are written like `[20-50]` and display as a highlighted `20–50`.

**Add a new troop:** copy an entry in `troops.json`, change the `id` (used in the URL), and fill in stats and skill `vals`. It appears in the roster, search, Versus table and tactics board automatically. Troop and item images are optional — missing images fall back to pixel-style placeholders.

**Add artwork:** save square PNG/JPG/WebP files into `public/img/troops/<slug>.png` or `public/img/equipment/<slug>.png`. The expected filenames are listed in `public/img/IMAGE-NAMES.txt`; the slug is the lowercase item name with apostrophes removed and non-alphanumerics turned into `-`.

## Project structure

```
server.js                   zero-dependency static server (no-cache headers)
public/
  index.html                header, nav, search, #app, footer, changelog dialog
  css/
    base.css                design tokens, reset, topbar, typography
    components.css          buttons, panels, cards, tables, armory, forge, arena, dialogs
    pages.css               cover, roster, dossier, tactics, responsive rules
    themes.css              theme palettes ([data-theme]) and font pairings ([data-fonts])
    settings.css            Customize button + appearance dialog
  js/
    core.js                 state + localStorage, data loading, formatting, shared markup
    settings.js             themes/fonts registry, persistence, cross-tab sync, dialog
    advisor.js              the Quartermaster: rulebook, scoring, verdicts, ratings
    tactics.js              11×11 tactics board renderer + interaction
    battle.js               battle engine: 11×11 field, 1v1 + 2v2 + 3v3, effects, series
    changelog.js            release notes ("What's new" dialog)
    views-troops.js         home, roster, dossier (+ calculator + training ledger)
    views-armory.js         common / exclusive armory + inspector
    views-forge.js          forge bench, saved loadouts, share links
    views-compare.js        versus table + quick battle dialog
    views-arena.js          battle arena view
    app.js                  hash router, global events, search, boot
  data/
    troops.json             all 24 troops
    equipment.json          all 68 equipment effects + rules
  img/
    troops/ · equipment/    artwork (optional, placeholders fall back)
.github/workflows/pages.yml deploys public/ to GitHub Pages on push
```

## Deployment

The site is published with GitHub Pages from the `public/` folder by `.github/workflows/pages.yml`:

- **Live:** https://zitch21.github.io/nta-wiki-v2/
- **Branch:** `v2-field-codex` — every push redeploys automatically.
- Static files are cached by GitHub Pages for ~10 minutes, so every asset link carries a `?v=` tag (the `css`/`js` links in `index.html`, the `import` lines in `public/js/`, the data fetches in `core.js` and image URLs via `IMG_V`). **On each release, bump `?v=` everywhere** so visitors get the new files right away — `npm run bump <new-version>` does this automatically (it syncs the `?v=` tags, `IMG_V`, the footer version chip and `package.json`; add `--dry-run` to preview). Run `npm run check` to verify version/data/image consistency and `npm test` for the data + battle-engine smoke tests before pushing.
- If the Pages deploy step fails with "Deployment failed, try again later" (GitHub's transient hiccup), push an empty commit to start a fresh run.

## Credits & license

- **Ninety Thousand Acres** and all game names, art and numbers belong to their respective owners. This is an unofficial fan reference; numbers come from in-game screens and may change with updates.
- Built with plain JavaScript, HTML and CSS — no dependencies.
- License: [MIT](package.json) (code only).
