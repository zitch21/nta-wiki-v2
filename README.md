# NTA Wiki v2 · Field Codex

Fan wiki for Ninety Thousand Acres, redesigned as a pixel military field codex: ink-and-wood panels, parchment notes, gold highlights, red seal stamps and a Sun Tzu motto on the cover plate.
Node.js static server with plain HTML, CSS and ES modules. No dependencies, no build step.

This is the v2 working copy cloned from `../nta-wiki` (v1). The original is left untouched.

## Live site

Published with GitHub Pages from the `public/` folder by `.github/workflows/pages.yml`:

**https://zitch21.github.io/nta-wiki-v2/**

Repo: https://github.com/zitch21/nta-wiki-v2 (branch `v2-field-codex`). Any push to that branch redeploys the site; the workflow can also be run by hand from the Actions tab.

GitHub Pages caches files for about ten minutes, so every asset link in the project carries a `?v=` tag (`index.html` links, the `import` lines in `public/js/`, and the two data fetches in `core.js`). **When you release an update, bump the tag everywhere** (search for `?v=` in `public/`) — a fresh tag makes every visitor's browser pull the new files immediately instead of serving the stale ones for the rest of the cache window.

## Run it

```
cd "C:\Users\emman\OneDrive\Desktop\NTA wiki\nta-wiki-v2"
npm start
```

Then open http://localhost:3001 (set `PORT` to use another port, e.g. `3000` to match v1).

## What is in v2

| Route | What it does |
| --- | --- |
| `#/` | Cover with the game logo plate, the four class lines at a glance, pinned troops and the desks. |
| `#/troops` | The muster: **24 troops across four lines** (Spearman, Bowman, Shieldman, Cavalry) with class filters, Lv.1 / Lv.6 toggle, Pin to muster and a sortable stat ledger. |
| `#/troops/:id` | Troop dossier with level toggle and an interactive 11×11 **Tactics board**: test Move reach, Attack range and Active Skill footprints (`line`, `range`, `self-aoe`, `target-aoe` or `dash-aoe` grids). Every arm's troop links back from the armory. |
| `#/equipment/common` | Common armory: 42 effects by Smithy tier, type filters, text filter, grid or full list, inspector with the forge hand-off. Investment items (Radiant Plate Armor, Thousand Tempered Blade, Time Flag) get a **potential calculator** in the inspector \u2014 dial the 50 recasts or the four seasons and see exactly what they become. |
| `#/equipment/exclusive` | Exclusive armory: 26 signature arms grouped by line, with crafting/smelting rules and a "Forge this arm" link \u2014 plus a "Troop dossier" link now that all four lines are documented. |
| `#/forge` | **Forge Bench**: pick an Exclusive arm, roll 8 random Common effects (or browse all 42), assign 2 innate + 2 smelted effects, save loadouts in this browser and copy a share link. The **Quartermaster** advisor card rates the build live as you pick, and **Best builds** loads curated presets — the arm's three roads plus ten situational standards. |
| `#/compare` | **Versus table**: compare 2\u20133 troops from any line side by side (try `#/compare?a=longbowman&b=heavy-shield-soldier&c=sword-cavalry`) \u2014 class-grouped pickers, bars scaled to the strongest fighter on the table, highlighted peaks and shuffle matchups. |

Global extras:

- **Search** across troops, both armories, skills and desks with grouped results. Press `/` to focus, `↑`/`↓` to move through results, `Enter` to open, `Esc` to close.
- **Pin to muster**: star troops on any roster card; pinned cards collect on the home page. Stored in `localStorage` (`nta2:favorites`).
- **Saved forge loadouts** (`nta2:loadouts`), **shareable forge links** (`#/forge?w=Spear&i=Iron%20Shield,Crit%20Blade&s=Cureblade,Bloodrage%20Belt`), and a persistent **Versus pick** (`nta2:compare`).
- **Customize settings** (the button at the top right): switch the whole site between six background themes and six typeface pairings; see below.
- **The Quartermaster** (Forge Bench): an offline advisor that rates your weapon build on four axes, flags danger picks and suggests the next effect to recruit; see below.
- Hover/focus-visible states, keyboard usable controls and a narrow-screen layout (horizontal scroll inside tables and the Versus grid instead of the page).

## Customize settings

Click **Customize settings** in the top bar (visible as *Customize* on narrow screens) to open the appearance dialog. Changes apply instantly, and are remembered on the device in `localStorage` under `nta2:settings` (`{ "theme": "...", "fonts": "..." }`). The choice is applied before first paint by a tiny inline script in `index.html`, so reloads don't flash the default look, and a `storage` listener keeps every open tab in sync live — switch the theme in one tab and the others follow.

Themes (palette only, same layout):

| id | Name | Look |
| --- | --- | --- |
| `codex` | Field Codex | default: ink wood, parchment, gold leaf |
| `ivory` | Ivory Ledger | light parchment, ink text, honey-gold accents |
| `slate` | Iron Slate | dark blue-steel with warm gold |
| `jade` | Jade Dispatch | deep forest green with brass |
| `plum` | Midnight Plum | violet dusk with amber |
| `mist` | Sea Fog | light mist with teal accents |

Type pairings (display font + body font, loaded lazily from Google Fonts when chosen; the dialog loads all six for its previews):

| id | Name | Fonts |
| --- | --- | --- |
| `codex` | Field Codex | Pixelify Sans · Spectral |
| `editorial` | Editorial | Playfair Display · Lora |
| `humanist` | Field Manual | Oswald · Inter |
| `terminal` | Dispatch Terminal | Courier Prime |
| `classic` | Classic Book | Cinzel · EB Garamond |
| `rounded` | Modern Rounded | Fredoka · Nunito Sans |

**Restore defaults** in the dialog resets both to `codex`. To add a theme, define its palette under `:root[data-theme="id"]` in `public/css/themes.css` (semantic tokens only — the defaults live in `base.css :root`), add an entry to `THEMES` in `public/js/settings.js` (name, subtitle, swatch preview colours, browser chrome colour). The early script in `index.html` copies whatever id is stored, so it needs no edit; `settings.js` validates ids against the registry. New type pairings follow the same pattern with `:root[data-fonts="id"]` and `FONTS` (also add a Google Fonts request URL to the `FONTS` entry, or leave it out for a system stack).

## The Quartermaster

The Forge Bench's side card is a built-in advisor — not a cloud AI. `public/js/advisor.js` is a hand-authored rulebook covering all 42 Common effects and all 26 Exclusive signatures, written from the real effect text (rolls, HP/ATK, class data). As you pick, it re-rates the bench instantly:

- **Doctrine & three roads:** every Exclusive arm gets a strategic identity ("why it works", from its real stats and signature) plus three authored build paths — e.g. the Modao Saber's *Anti-tank shredder* (Crit Blade + Darts + Longyuan Sword + Qiankun Saber), *Execution snowball* and *Trading duelist*. Each road explains its own reasoning, shows a live n/4 match badge against your bench, and has a **Forge this road** button that loads the whole 2+2 loadout in one click.
- **Best builds book:** the **Best builds** button next to the forge roll opens the Quartermaster's book of presets — the arm's three roads plus ten situational standards that work on any arm (The Executioner, The Anvil, Crowd shredder, The Leech, Anti-tank kit, Glass nuke, Rage engine, Duelist standard, Elusive ghost, First Exclusive). Each loads the full 2+2 loadout in one click, with fit warnings (the Rage engine is flagged on arms with no active skill) and a budget option built purely from Smithy Lv.1 Commons for the day the Exclusive bench opens at Lv.10.
- **Why this works:** once your bench overlaps a road by 2+ effects, the card explains the build in the road's own terms and names the missing pieces.
- **Four axes, graded S–F:** maximum damage, burst vs a single enemy, survivability against one enemy and survivability against a crowd. Contributions can be negative — Crescent Blade raises damage and tanks your survival grades.
- **A verdict archetype:** Executioner, Duelist, Glass blade, Sustain bruiser, The anvil, Line breaker, Tempo engine, Line sergeant, Skirmisher or Shield line, with a line on how the kit wants to be played.
- **Per-pick grades and reads:** every chosen effect gets a letter and a one-line quartermaster's note; the signature arm gets its read under Step 1. Investment items are honest about their state \u2014 when Radiant Plate Armor, Thousand Tempered Blade or the Time Flag sit on your bench, a small stat editor appears right on the slot: set the recasts paid, or the flag's granted type (rerolls make it a choice), level and seasons passed, and the grades, reads and verdict re-rate for what the piece actually is. The Time Flag is graded as the permanent stats it banks \u2014 a maxed flag (+36 ATK or +360 HP at Lv.6) is measured against the arm's own Lv.6 troop, so on a Modao Saber it reads as roughly +100% of the swing and grades like the late-game monster it is. The same numbers drive the armory's potential calculator and persist on the device.
- **Warnings and tips:** dangers first (glass-cannon builds, Obsidian Armor's round-5 cliff, Iron Shield's ranged blind spot, recast-only items), then synergies — including the troop's real Rage cost when the arm maps to one of the six spearmen (e.g. "Unbridled Dance costs 5/8 Rage").
- **Next recruits:** with open slots it names the best three effects from the current pool (the rolled 8, if you rolled) aimed at the build's weakest axis — click a chip to slot one in.

Tuning the rulebook means editing the numbers in `COMMON_META` / `WEAPON_META`, the strategy in `WEAPON_ROADS` and the presets in `SITUATION_PRESETS` — the axis letters, verdict archetypes, tips, doctrine, roads and the Best builds book all derive from those.

- **Context-aware ratings:** some effects are graded against the arm holding them. Meteor Hammer is the flagship \u2014 on a Dagger-axe it reads as reach 2\u21923 and grades like the backline sniper it becomes behind a tank screen, and its reach pays into survivability too ("distance is armor": solo protection at full value, crowd protection at 40%, flankers being the catch), while on crowd arms like the Two-handed Sword it is flagged as a wasted slot because Whirlwind wants bodies around it, not distance from them.

## Edit the content

All wiki content is in `public/data/`:

- `troops.json`: all 24 troops across the four lines. Troop stats, costs and skills. Skill text uses `{0}`, `{1}` placeholders; `vals` holds the `[Lv.1, Lv.6]` value for each one. Active skills also carry a `grid` object describing how the Tactics board draws them (`line`, `range`, `self-aoe`, `target-aoe` or `dash-aoe`). Each class shares one passive \u2014 new-class shared passives carry their `text` inline on the skill; Spearman entries fall back to the top-level `sharedPassive`.
- `equipment.json`: Common equipment grouped by Smithy level, Exclusive equipment grouped by line, and the crafting rules.
  Roll ranges are written like `[20-50]` and display as a highlighted `20–50`.

Refresh the browser after saving a file.

## Project shape

```
server.js               zero-dependency static server (no-cache headers)
public/index.html       header, nav, search, #app, footer
public/css/base.css     semantic tokens (default Field Codex palette), reset, topbar, search, typography
public/css/components.css  buttons, panels, cards, tables, armory, inspector, forge, versus
public/css/pages.css    cover, roster, dossier, tactics, responsive rules
public/css/themes.css   theme palettes ([data-theme]) and font pairings ([data-fonts])
public/css/settings.css Customize button + appearance dialog
public/js/core.js       state + localStorage, data loading, formatting, shared markup
public/js/settings.js   themes/fonts registry, persistence, cross-tab sync, dialog logic
public/js/advisor.js    the Quartermaster: rulebook, axis scoring, verdicts, tips, recruits
public/js/tactics.js    11×11 tactics board renderer + interaction
public/js/views-troops.js  home, roster, dossier
public/js/views-armory.js  common/exclusive armory + inspector
public/js/views-forge.js   forge bench, saved loadouts, share links
public/js/views-compare.js versus table
public/js/app.js        hash router, global events, search, boot
.github/workflows/pages.yml   deploys public/ to GitHub Pages on push
```

## Add a new troop

Copy one entry in `troops.json`, change the `id` (used in the URL), and fill in the stats and skill `vals`. It appears in the roster, search, Versus table and Tactics board automatically; add a `grid` object if its Active skill should draw a footprint. Troop and item images are optional — missing images fall back to pixel-style placeholders.
