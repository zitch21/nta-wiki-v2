/* views-troops.js · home cover, roster, troop dossier */
import {
  db, state, esc, pad2, pixelIcon, allCommon, allExclusive, maxAt, statRow, pips, troopCard,
  troopPic, itemPic, skillText, skillCol, levelKeys
} from './core.js?v=3.0.11';
import { tacticsHtml, activeSkill } from './tactics.js?v=3.0.11';

/* ============================================================
   HOME
   ============================================================ */
export function viewHome() {
  document.title = 'NTA Wiki · Field Codex | Ninety Thousand Acres';
  const c = allCommon().length, x = allExclusive().length;
  const troops = db.troops.troops;
  const pinned = troops.filter((t) => state.favorites.includes(t.id));
  const lvl = state.rosterLevel;

  const pinnedBlock = pinned.length ? `
    <section class="section" aria-labelledby="pin-title" style="margin-top:38px">
      <div class="section__head">
        <div><span class="kicker">Saved on this device</span><h2 id="pin-title">Pinned for the march</h2></div>
        <a class="btn btn--dark btn--sm" href="#/compare">Open Versus \u2192</a>
      </div>
      <div class="lineup lineup--pinned">${pinned.map((t) => troopCard(t, troops.indexOf(t))).join('')}</div>
    </section>` : '';

  return `
    <section class="cover" aria-labelledby="cover-title">
      <div class="cover__copy">
        <span class="kicker">Vol. II \u00b7 The Four Lines Edition</span>
        <h1 class="cover__title" id="cover-title">Know the <em>line</em> before you march.</h1>
        <p class="cover__lead">A field codex for <b>Ninety Thousand Acres</b>: all 24 troops across the four lines \u2014 stats, skills and tile reach \u2014 plus the armory, a five-effect forge bench and a versus table. No account, no fluff. Just the ledger.</p>
        <div class="cover__cta">
          <a class="btn" href="#/troops">Open the muster <span aria-hidden="true">\u2192</span></a>
          <a class="btn btn--ghost" href="#/forge">Forge a weapon</a>
        </div>
        <dl class="cover__tally">
          <div><dt>${troops.length}</dt><dd>Troops \u00b7 4 lines</dd></div>
          <div><dt>${c}</dt><dd>Common effects</dd></div>
          <div><dt>${x}</dt><dd>Exclusive arms</dd></div>
        </dl>
      </div>
      <aside class="cover__plate panel panel--paper brackets" aria-label="Ninety Thousand Acres logo and motto">
        <span class="seal seal--lg cover__seal" aria-hidden="true">册</span>
        <img class="cover__logo" src="img/logo.jpg" alt="Ninety Thousand Acres">
        <div class="cover__motto">
          <p lang="zh">\u300c\u77e5\u5df1\u77e5\u5f7c\uff0c\u767e\u6218\u4e0d\u6b86\u300d</p>
          <span>Know yourself, know your enemy \u2014 a hundred battles, no peril. \u00b7 Sun Tzu</span>
        </div>
      </aside>
    </section>

    ${pinnedBlock}

    <section class="section" aria-labelledby="line-title">
      <div class="section__head">
        <div><span class="kicker">The roster</span><h2 id="line-title">The four lines</h2></div>
        <a class="btn btn--dark btn--sm" href="#/troops">Full roster \u2192</a>
      </div>
      <div class="desks">
        ${[
          ['Spearman', 'spear', '\u5175', 'Six spears from the cheap Lancer to the 610-HP Long Swordsman \u2014 all sharing Counter Cavalry.'],
          ['Bowman', 'bow', '\u5f13', 'Six archers, reach 3\u20135 tiles \u2014 from the poison-needle Toxibowman to the hard-hitting Improved Crossbowman.'],
          ['Shieldman', 'shield', '\u76fe', 'Six walls, up to 895 HP \u2014 the screen that bowmen hide behind and cavalry crashes into.'],
          ['Cavalry', 'cavalry', '\u9a0e', 'Six riders, 4-tile charges \u2014 from the 53-ATK Broadsword to the colliding Heavy Cavalry.']
        ].map(([cls, icon, seal, blurb]) => `
          <article class="desk panel">
            <div class="desk__top"><span class="desk__ico">${pixelIcon(icon)}</span><span class="seal seal--sm" aria-hidden="true">${seal}</span></div>
            <h3>${cls} \u00b7 ${troops.filter((t) => t.cls === cls).length}</h3>
            <p>${blurb}</p>
            <a class="desk__go" href="#/troops?cls=${encodeURIComponent(cls)}">Browse the ${cls} line</a>
          </article>`).join('')}
      </div>
    </section>

    <section class="section" aria-labelledby="desk-title">
      <div class="section__head">
        <div><span class="kicker">Three desks</span><h2 id="desk-title">Where to go next</h2></div>
      </div>
      <div class="desks">
        <article class="desk panel">
          <div class="desk__top"><span class="desk__ico">${pixelIcon('armor')}</span><span class="seal seal--sm" aria-hidden="true">器</span></div>
          <h3>The Armory</h3>
          <p>${c} Common effects sorted by Smithy level and ${x} Exclusive weapons grouped by line \u2014 with the crafting rules behind a five-effect build.</p>
          <a class="desk__go" href="#/equipment/common">Browse the armory</a>
        </article>
        <article class="desk panel">
          <div class="desk__top"><span class="desk__ico">${pixelIcon('anvil')}</span><span class="seal seal--sm" aria-hidden="true">炉</span></div>
          <h3>The Forge Bench</h3>
          <p>Roll eight random effects, pick two innate, smelt two more and keep the finished loadout for your next march.</p>
          <a class="desk__go" href="#/forge">Start forging</a>
        </article>
        <article class="desk panel">
          <div class="desk__top"><span class="desk__ico">${pixelIcon('versus')}</span><span class="seal seal--sm" aria-hidden="true">较</span></div>
          <h3>The Versus Table</h3>
          <p>Put two or three troops side by side at Lv.1 and Lv.6 and see where the numbers actually diverge.</p>
          <a class="desk__go" href="#/compare">Compare troops</a>
        </article>
      </div>
    </section>

    <section class="section" aria-labelledby="ledger-title">
      <div class="ledger panel panel--paper">
        <span class="kicker">Marginalia</span>
        <h2 id="ledger-title">How to read the ledger</h2>
        <div class="ledger__grid">
          <div class="ledger__item"><b>01 \u00b7 Gold dotted ranges</b><p>Numbers like <span class="rng">20\u201350</span> are rolled when an item is made. Anything outside the dotted span is fixed.</p></div>
          <div class="ledger__item"><b>02 \u00b7 Rage blocks</b><p>Filled blocks are the Rage a unit starts with. Once the bar is full, its next attack becomes the Active Skill. Some troops run on passives alone.</p></div>
          <div class="ledger__item"><b>03 \u00b7 Smithy tiers</b><p>Common gear unlocks at Smithy Lv.1, 3, 5, 7, 12 and 14. Exclusive weapons wait for Lv.10 and carry one signature effect plus four Common effects.</p></div>
        </div>
        <p class="ledger__note">Training costs are paid step by step: a Lv.6 figure is the cost of that single step, not a running total.</p>
      </div>
    </section>`;
}

/* ============================================================
   TROOPS · roster
   ============================================================ */
function sortValue(t, key) {
  return {
    cls: t.cls, name: t.name.toLowerCase(), hp1: t.levels['1'].hp, hp6: t.levels['6'].hp, atk6: t.levels['6'].atkAvg,
    rage: t.rage[1], atkRange: t.atkRange, moveRange: t.moveRange, coef: t.coef
  }[key];
}

const CLASSES = () => [...new Set(db.troops.troops.map((t) => t.cls))];
const classShared = (cls) => {
  const t = db.troops.troops.find((x) => x.cls === cls);
  const sk = t && t.skills.find((s) => s.shared);
  return sk ? sk.name : 'a shared passive';
};

export function troopTable() {
  const { key, dir } = state.troopSort;
  const rows = [...db.troops.troops].sort((a, b) => {
    const x = sortValue(a, key), y = sortValue(b, key);
    const c = x < y ? -1 : x > y ? 1 : 0;
    return dir === 'asc' ? c : -c;
  });
  const cols = [['cls', 'Class'], ['name', 'Troop'], ['hp1', 'HP Lv.1'], ['hp6', 'HP Lv.6'], ['atk6', 'ATK Lv.6'],
    ['rage', 'Rage'], ['atkRange', 'Atk range'], ['moveRange', 'Move'], ['coef', 'Cost coef.']];
  const head = cols.map(([k, label], i) => {
    const sort = key === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${i > 1 ? 'num' : ''}" aria-sort="${sort}"><button type="button" data-sort="${k}">${label}</button></th>`;
  }).join('');
  const body = rows.map((t) => {
    const idx = db.troops.troops.indexOf(t);
    return `
      <tr>
        <td>${esc(t.cls)}</td>
        <td><a class="rowlink" href="#/troops/${t.id}">${troopPic(t)}<span class="tidx">${pad2(idx + 1)}</span>${esc(t.name)}</a></td>
        <td class="num">${t.levels['1'].hp}</td>
        <td class="num">${t.levels['6'].hp}</td>
        <td class="num">${esc(t.levels['6'].atk)}</td>
        <td class="num">${t.rage[1] ? t.rage[0] + '/' + t.rage[1] : '\u2014'}</td>
        <td class="num">${t.atkRange}</td>
        <td class="num">${t.moveRange}</td>
        <td class="num">${t.coef}%</td>
      </tr>`;
  }).join('');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function viewTroops(params) {
  document.title = 'Troops · NTA Wiki Field Codex';
  if (params && params.has('cls')) {
    const cls = params.get('cls');
    state.rosterCls = CLASSES().includes(cls) ? cls : 'all';
  }
  const lvl = state.rosterLevel;
  const cls = state.rosterCls;
  const all = db.troops.troops;
  const shown = cls === 'all' ? all : all.filter((t) => t.cls === cls);
  const clsChips = ['all', ...CLASSES()].map((k) =>
    `<button type="button" class="chip" data-cls="${esc(k)}" aria-pressed="${cls === k}">${k === 'all' ? 'All lines' : esc(k)} <small>${k === 'all' ? all.length : all.filter((t) => t.cls === k).length}</small></button>`).join('');
  return `
    <header class="page-head">
      <div class="page-head__top"><span class="kicker">Chapter 01 \u00b7 The muster</span><span class="seal" aria-hidden="true">兵</span></div>
      <h1>The muster \u00b7 ${cls === 'all' ? 'four lines' : esc(cls) + ' line'}</h1>
      <p class="page-head__lead">${cls === 'all'
        ? 'Twenty-four troops across the four lines. Filter by class, toggle the level to rescale the cards \u2014 bars compare against the peak of that class at the chosen level.'
        : `Six ${esc(cls.toLowerCase())} troops, all sharing <b>${esc(classShared(cls))}</b>. Toggle the level to rescale the cards; bars compare against the class peak at that level.`}</p>
    </header>
    <div class="sec-head">
      <div class="row-gap">
        <div class="chips" role="group" aria-label="Class filter">${clsChips}</div>
        <div class="levels" role="group" aria-label="Roster stats level">
          <button type="button" class="chip" data-roster-lvl="1" aria-pressed="${lvl === '1'}">Lv.1 stats</button>
          <button type="button" class="chip" data-roster-lvl="6" aria-pressed="${lvl === '6'}">Lv.6 stats</button>
        </div>
      </div>
      <a class="btn btn--dark btn--sm" href="#/compare">Open Versus \u2192</a>
    </div>
    <div class="lineup${shown.length > 6 ? ' lineup--pinned' : ''}">${shown.map((t) => troopCard(t, all.indexOf(t))).join('')}</div>

    <section class="section" aria-labelledby="cmp-title">
      <div class="section__head">
        <div><span class="kicker">Ledger view</span><h2 id="cmp-title">Side by side</h2></div>
        <p>Pick a column heading to sort \u2014 the ledger lists every line together. Cost is the Cost Coefficient \u2014 lower means cheaper recruits, training and crops.</p>
      </div>
      <div id="troop-table">${troopTable()}</div>
    </section>`;
}

/* ============================================================
   TROOP DOSSIER
   ============================================================ */
function skillHtml(t, sk, lv) {
  const tag = sk.type === 'active'
    ? `<span class="tag tag--active">Active \u00b7 at ${t.rage[1]} Rage</span>`
    : '<span class="tag tag--passive">Passive</span>';
  return `<article class="skill${sk.type === 'active' ? ' skill--active' : ''}${sk.shared ? ' skill--shared' : ''}">
      <h3>${esc(sk.name)} ${tag}</h3>
      <p>${skillText(sk, lv)}</p>
    </article>`;
}

export function viewTroop(id) {
  const list = db.troops.troops;
  const i = list.findIndex((t) => t.id === id);
  if (i < 0) return viewMissing('That troop is not in the codex.', '#/troops', 'Back to the muster');
  const t = list[i];
  const keys = levelKeys(t);
  const lv = keys.includes(state.troopLevel) ? state.troopLevel : (keys.includes('6') ? '6' : keys[keys.length - 1]);
  const cur = t.levels[lv];
  const m = maxAt(lv, t.cls);
  const n = list.length;
  const prev = list[(i + n - 1) % n];
  const next = list[(i + 1) % n];
  const weapon = allExclusive().find((w) => w.cls === t.name);
  const active = activeSkill(t);
  const pinned = state.favorites.includes(t.id);
  const col = skillCol(lv);
  const hpPct = Math.round((cur.hp / m.hp) * 100);
  const atkSmall = String(cur.atk).includes('-') ? 'Random roll per hit' : 'Per basic attack';
  document.title = `${t.name} · NTA Wiki Field Codex`;

  const levelChips = keys.map((k) => `<button type="button" class="chip" data-lvl="${k}" aria-pressed="${k === lv}">Lv.${k}</button>`).join('');

  const levelRows = keys.map((k) => {
    const l = t.levels[k];
    return `<tr><th scope="row">Lv.${k}</th><td class="num">${l.hp}</td><td class="num">${esc(l.atk)}</td><td>${l.cost ? esc(l.cost) : '<span class="muted">Not listed</span>'}</td></tr>`;
  }).join('');

  return `
    <a class="crumb" href="#/troops">\u2190 Back to the muster</a>
    <header class="dossier-head">
      <div class="dossier-head__art">${troopPic(t, t.name)}</div>
      <div class="dossier-head__id">
        <span class="kicker">Dossier No. ${pad2(i + 1)} \u00b7 ${esc(t.cls)} class</span>
        <h1>${esc(t.name)}</h1>
        <p class="dossier-head__tag">${active ? `${esc(active.name)} \u00b7 ${t.rage[0]}/${t.rage[1]} Rage` : 'Passive-only \u00b7 no Active skill'}</p>
        <div class="levels" role="group" aria-label="Choose level">${levelChips}</div>
      </div>
      <div class="dossier-head__actions">
        <button type="button" class="btn btn--dark btn--sm" data-pin="${t.id}" aria-pressed="${pinned}">${pinned ? 'Pinned \u2713' : 'Pin to muster'}</button>
        <a class="btn btn--ghost btn--sm" href="#/compare?a=${t.id}">Versus</a>
        ${weapon ? `<a class="btn btn--ghost btn--sm" href="#/forge?w=${encodeURIComponent(weapon.name)}">Forge ${esc(weapon.name)}</a>` : ''}
      </div>
    </header>

    <div class="detail">
      <aside class="detail__aside">
        <section class="record panel" aria-labelledby="rec-title">
          <span class="kicker">Service record</span>
          <h2 id="rec-title">At a glance</h2>
          <dl class="facts">
            <div><dt>Class</dt><dd>${esc(t.cls)}</dd></div>
            <div><dt>Rage</dt><dd>${t.rage[1] ? `${t.rage[0]} / ${t.rage[1]}` : 'None'}</dd></div>
            <div><dt>Attack range</dt><dd>${t.atkRange} tile${t.atkRange === 1 ? '' : 's'}</dd></div>
            <div><dt>Move range</dt><dd>${t.moveRange} tiles</dd></div>
            <div><dt>Crop upkeep</dt><dd>\u2212${Math.abs(t.crop)}/h</dd></div>
            <div><dt>March speed</dt><dd>${t.speed} tiles/h</dd></div>
            <div><dt>Cost coef.</dt><dd>${t.coef}%</dd></div>
          </dl>
        </section>
        ${weapon ? `
        <a class="weapon" href="#/equipment/exclusive/${encodeURIComponent(weapon.name)}">
          <span class="slot__art">${itemPic(weapon)}</span>
          <span><b>${esc(weapon.name)}</b><small>Exclusive arm \u00b7 ${esc(weapon.fxName)}</small></span>
        </a>` : ''}
      </aside>

      <div class="detail__main">
        <section class="panel panel__pad" aria-labelledby="stats-title">
          <div class="sec-head">
            <div><span class="kicker">Stats \u00b7 Lv.${esc(lv)}</span><h2 id="stats-title">On the field</h2></div>
            <span class="muted small" style="margin-top:0">Bars compare with the class peak at Lv.${esc(lv)}</span>
          </div>
          <div class="tiles">
            <div class="tile-stat"><b>HP</b><strong>${cur.hp}</strong><small>${hpPct}% of class peak</small></div>
            <div class="tile-stat tile-stat--red"><b>ATK</b><strong>${esc(cur.atk)}</strong><small>${atkSmall}</small></div>
            <div class="tile-stat"><b>Rage</b><strong>${t.rage[1] ? `${t.rage[0]}/${t.rage[1]}` : '\u2014'}</strong><small>${t.rage[1] ? 'Initial / max' : 'Passive only'}</small></div>
            <div class="tile-stat"><b>Cost coef.</b><strong>${t.coef}%</strong><small>Recruit &amp; training multiplier</small></div>
          </div>
          ${statRow('HP', cur.hp, cur.hp, m.hp)}
          ${statRow('ATK', cur.atk, cur.atkAvg, m.atk, 'bar--atk')}
          ${cur.cost
            ? `<p class="costline"><b>Cost record</b>${esc(cur.cost)}</p>`
            : `<p class="costline"><b>Cost record</b>No recruit or training figure recorded for Lv.${esc(lv)}.</p>`}
        </section>

        <section class="panel panel__pad" aria-labelledby="skills-title">
          <div class="sec-head">
            <div><span class="kicker">Kit</span><h2 id="skills-title">Skills</h2></div>
            <span class="tag tag--ghost">Values shown for Lv.${col ? '6' : '1'}</span>
          </div>
          ${t.skills.map((s) => skillHtml(t, s, lv)).join('')}
        </section>

        ${tacticsHtml(t)}

        <section aria-labelledby="lv-title">
          <div class="sec-head">
            <div><span class="kicker">Growth</span><h2 id="lv-title">Known levels</h2></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th scope="col">Level</th><th scope="col" class="num">HP</th><th scope="col" class="num">ATK</th><th scope="col">Cost</th></tr></thead>
              <tbody>${levelRows}</tbody>
            </table>
          </div>
          <p class="muted small">Training costs are paid per level step, so the Lv.6 figure is that single step, not a running total.</p>
        </section>
      </div>
    </div>

    <nav class="pager" aria-label="Other troops">
      <a class="btn btn--dark" href="#/troops/${prev.id}">\u2190 ${esc(prev.name)}</a>
      <a class="btn btn--dark" href="#/troops/${next.id}">${esc(next.name)} \u2192</a>
    </nav>`;
}

export function viewMissing(msg, href, label) {
  document.title = 'Not found · NTA Wiki Field Codex';
  return `
    <header class="page-head">
      <div class="page-head__top"><span class="kicker">Lost scroll</span><span class="seal" aria-hidden="true">無</span></div>
      <h1>Page not found</h1>
      <p class="page-head__lead">${esc(msg)}</p>
    </header>
    <a class="btn" href="${href}">${esc(label)}</a>`;
}
