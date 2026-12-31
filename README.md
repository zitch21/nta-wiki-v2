# NTA Wiki v2 · Field Codex

Fan wiki for Ninety Thousand Acres, redesigned as a pixel military field codex: ink-and-wood panels, parchment notes, gold highlights, red seal stamps and a Sun Tzu motto on the cover plate.
Node.js static server with plain HTML, CSS and ES modules. No dependencies, no build step.

This is the v2 working copy cloned from `../nta-wiki` (v1). The original is left untouched.

## Live site

Published with GitHub Pages from the `public/` folder by `.github/workflows/pages.yml`:

**https://zitch21.github.io/nta-wiki-v2/**

Repo: https://github.com/zitch21/nta-wiki-v2 (branch `v2-field-codex`). Any push to that branch redeploys the site; the workflow can also be run by hand from the Actions tab.

## Run it

```
cd "C:\Users\emman\OneDrive\Desktop\NTA wiki\nta-wiki-v2"
npm start
```

Then open http://localhost:3001 (set `PORT` to use another port, e.g. `3000` to match v1).

## What is in v2

| Route | What it does |
| --- | --- |
| `#/` | Cover with the game logo plate, the spear line at a glance, pinned troops and the desks. |
| `#/troops` | Roster cards (Lv.1 / Lv.6 toggle, Pin to muster) and a sortable stat ledger. |
| `#/troops/:id` | Troop dossier with level toggle and an interactive 11×11 **Tactics board**: test Move reach, Attack range, Active Skill footprints, facing and dash destinations. |
| `#/equipment/common` | Common armory: 42 effects by Smithy tier, type filters, text filter, grid or full list, inspector with the forge hand-off. |
| `#/equipment/exclusive` | Exclusive armory: 26 signature arms grouped by line, with crafting/smelting rules and a "Forge this arm" link. |
| `#/forge` | **Forge Bench**: pick an Exclusive arm, roll 8 random Common effects (or browse all 42), assign 2 innate + 2 smelted effects, save loadouts in this browser and copy a share link. |
| `#/compare` | **Versus table**: compare 2–3 troops side by side (try `#/compare?a=lancer&b=twin-spearman`), highlight the highest HP/ATK, shuffle matchups. |

Global extras:

- **Search** across troops, both armories, skills and desks with grouped results. Press `/` to focus, `↑`/`↓` to move through results, `Enter` to open, `Esc` to close.
- **Pin to muster**: star troops on any roster card; pinned cards collect on the home page. Stored in `localStorage` (`nta2:favorites`).
- **Saved forge loadouts** (`nta2:loadouts`), **shareable forge links** (`#/forge?w=Spear&i=Iron%20Shield,Crit%20Blade&s=Cureblade,Bloodrage%20Belt`), and a persistent **Versus pick** (`nta2:compare`).
- Hover/focus-visible states, keyboard usable controls and a narrow-screen layout (horizontal scroll inside tables and the Versus grid instead of the page).

## Edit the content

All wiki content is in `public/data/`:

- `troops.json`: troop stats, costs and skills. Skill text uses `{0}`, `{1}` placeholders; `vals` holds the `[Lv.1, Lv.6]` value for each one. Active skills also carry a `grid` object describing how the Tactics board draws them (`line`, `range`, `self-aoe`, `target-aoe` or `dash-aoe`).
- `equipment.json`: Common equipment grouped by Smithy level, Exclusive equipment grouped by line, and the crafting rules.
  Roll ranges are written like `[20-50]` and display as a highlighted `20–50`.

Refresh the browser after saving a file.

## Project shape

```
server.js               zero-dependency static server (no-cache headers)
public/index.html       header, nav, search, #app, footer
public/css/base.css     tokens, reset, topbar, search, typography
public/css/components.css  buttons, panels, cards, tables, armory, inspector, forge, versus
public/css/pages.css    cover, roster, dossier, tactics, responsive rules
public/js/core.js       state + localStorage, data loading, formatting, shared markup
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
