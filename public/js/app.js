/* app.js · router, global events, search, boot */
import {
  db, state, loadData, esc, pixelIcon, findTroop, allCommon, allExclusive, persistFavorites, toast
} from './core.js?v=3.0.32';
import { viewHome, viewTroops, viewTroop, troopTable, viewMissing, initDossierTools } from './views-troops.js?v=3.0.32';
import { viewEquipment, initArmory } from './views-armory.js?v=3.0.32';
import { viewForge, initForge, applyForgeParams } from './views-forge.js?v=3.0.32';
import { viewCompare, initCompare, applyCompareParams, stopCompare } from './views-compare.js?v=3.0.32';
import { viewArena, initArena, applyArenaParams, stopArena } from './views-arena.js?v=3.0.32';
import { initTactics } from './tactics.js?v=3.0.32';
import { initSettings } from './settings.js?v=3.0.32';
import { RELEASES } from './changelog.js?v=3.0.32';

const app = document.getElementById('app');
const searchInput = document.getElementById('q');
const resultsBox = document.getElementById('results');

/* ---------- routing ---------- */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const q = raw.indexOf('?');
  const pathPart = q >= 0 ? raw.slice(0, q) : raw;
  const queryPart = q >= 0 ? raw.slice(q + 1) : '';
  const parts = pathPart.split('/').filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  return { parts, params: new URLSearchParams(queryPart) };
}

function route() {
  if (!db.troops) return;
  const { parts: [section, a, b], params } = parseRoute();
  stopArena(); /* end any running battle and release its keyboard shortcuts */
  stopCompare(); /* end any quick-battle playback in the Versus dialog */
  document.body.classList.remove('builds-open'); /* a dialog left open by Back must not lock scrolling */
  let nav = 'home', html, init = null;

  if (!section) {
    html = viewHome();
  } else if (section === 'troops') {
    nav = 'troops';
    if (a) {
      html = viewTroop(a);
      const troop = findTroop(a);
      if (troop) init = () => { initTactics(app, troop); initDossierTools(app, troop); };
    } else html = viewTroops(params);
  } else if (section === 'equipment') {
    nav = 'equipment';
    const kind = a === 'exclusive' ? 'exclusive' : 'common';
    html = viewEquipment(kind, b);
    init = () => initArmory(app);
  } else if (section === 'forge') {
    nav = 'forge';
    applyForgeParams(params);
    html = viewForge();
    init = () => initForge(app);
  } else if (section === 'compare') {
    nav = 'compare';
    applyCompareParams(params);
    html = viewCompare();
    init = () => initCompare(app);
  } else if (section === 'arena') {
    nav = 'compare';
    applyArenaParams(params);
    html = viewArena();
    init = () => initArena(app);
  } else {
    html = viewMissing('That page does not exist in the codex.', '#/', 'Back to the cover');
  }

  app.innerHTML = html;
  document.querySelectorAll('.nav a').forEach((el) => {
    if (el.dataset.nav === nav) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  if (init) init();
  window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
}

/* re-render the current page without losing the scroll position */
function rerenderAt(y, focusSel) {
  route();
  window.scrollTo(0, y);
  if (focusSel) {
    const el = app.querySelector(focusSel);
    if (el) el.focus({ preventScroll: true });
  }
}

function toggleFavorite(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(id);
  persistFavorites();
  const t = findTroop(id);
  if (t) toast(i >= 0 ? `Unpinned ${t.name}` : `Pinned ${t.name} to the muster`);
  rerenderAt(window.scrollY);
}

/* ---------- global clicks inside the page ---------- */
app.addEventListener('click', (e) => {
  const lvl = e.target.closest('[data-lvl]');
  if (lvl) {
    state.troopLevel = lvl.dataset.lvl;
    rerenderAt(window.scrollY, `[data-lvl="${lvl.dataset.lvl}"]`);
    return;
  }
  const roster = e.target.closest('[data-roster-lvl]');
  if (roster) {
    state.rosterLevel = roster.dataset.rosterLvl;
    rerenderAt(window.scrollY, `[data-roster-lvl="${roster.dataset.rosterLvl}"]`);
    return;
  }
  const cls = e.target.closest('[data-cls]');
  if (cls) {
    state.rosterCls = cls.dataset.cls;
    /* drop a ?cls= from the address, or it would override this click on redraw */
    if (location.hash.includes('?')) history.replaceState(null, '', '#/troops');
    rerenderAt(window.scrollY, `[data-cls="${cls.dataset.cls}"]`);
    return;
  }
  const sort = e.target.closest('[data-sort]');
  if (sort) {
    const s = state.troopSort;
    state.troopSort = { key: sort.dataset.sort, dir: s.key === sort.dataset.sort && s.dir === 'asc' ? 'desc' : 'asc' };
    const box = document.getElementById('troop-table');
    if (box) {
      box.innerHTML = troopTable();
      const btn = box.querySelector(`[data-sort="${sort.dataset.sort}"]`);
      if (btn) btn.focus({ preventScroll: true });
    }
    return;
  }
  const pin = e.target.closest('[data-pin]');
  if (pin) toggleFavorite(pin.dataset.pin);
});

/* ---------- search ---------- */
let INDEX = [];

function buildIndex() {
  const troops = db.troops.troops.map((t) => ({
    group: 'Troops',
    title: t.name,
    sub: `${t.cls} class \u00b7 ${t.skills.find((s) => s.type === 'active')?.name || 'Passive only'}`,
    href: `#/troops/${t.id}`,
    hay: [t.name, t.cls, ...t.skills.map((s) => s.name + ' ' + (s.text || '') + ' ' + (s.vals ? s.vals.flat().join(' ') : ''))].join(' ').toLowerCase()
  }));
  const common = allCommon().map((it) => ({
    group: 'Common equipment',
    title: it.name,
    sub: `${it.group} \u00b7 ${it.kind === 'hybrid' ? 'Hybrid' : it.kind}`,
    href: `#/equipment/common/${encodeURIComponent(it.name)}`,
    hay: [it.name, it.kind, it.effect, ...(it.list || [])].filter(Boolean).join(' ').toLowerCase()
  }));
  const exclusive = allExclusive().map((it) => ({
    group: 'Exclusive equipment',
    title: it.name,
    sub: `${it.fxName} \u00b7 for ${it.cls}`,
    href: `#/equipment/exclusive/${encodeURIComponent(it.name)}`,
    hay: [it.name, it.cls, it.fxName, it.effect].filter(Boolean).join(' ').toLowerCase()
  }));
  const desks = [
    { group: 'Desks', title: 'Forge Bench', sub: 'Build a five-effect Exclusive loadout', href: '#/forge', hay: 'forge roll smelt loadout exclusive weapon build craft' },
    { group: 'Desks', title: 'Versus table', sub: 'Compare two or three troops', href: '#/compare', hay: 'compare versus side by side matchup' },
    { group: 'Desks', title: 'Battle Arena', sub: 'Fight it out on the 11\u00d711 field', href: '#/arena', hay: 'arena battle simulate fight field deadlock flag simulation' },
    { group: 'Desks', title: 'The muster', sub: 'All 24 troop dossiers', href: '#/troops', hay: 'troops roster spearman bowman shieldman cavalry list' }
  ];
  return [...desks, ...troops, ...common, ...exclusive];
}

function closeResults() { resultsBox.hidden = true; resultsBox.innerHTML = ''; }

function runSearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (q.length < 2) return closeResults();
  const hits = INDEX
    .map((x) => ({
      x,
      score: x.title.toLowerCase().startsWith(q) ? 0
        : x.title.toLowerCase().includes(q) ? 1
          : x.hay.includes(q) ? 2 : 9
    }))
    .filter((h) => h.score < 9)
    .sort((a, b) => a.score - b.score)
    .slice(0, 14);
  let group = '';
  resultsBox.innerHTML = hits.length
    ? hits.map(({ x }) => {
      const head = x.group !== group ? `<div class="search__group">${esc((group = x.group))}</div>` : '';
      return `${head}<a class="search__item" href="${x.href}">${esc(x.title)}<small>${esc(x.sub)}</small></a>`;
    }).join('')
    : `<p class="search__empty">Nothing in the codex matches \u201c${esc(searchInput.value.trim())}\u201d.</p>`;
  resultsBox.hidden = false;
}

searchInput.addEventListener('input', runSearch);
searchInput.addEventListener('keydown', (e) => {
  const first = resultsBox.querySelector('a');
  if (e.key === 'Escape') { closeResults(); searchInput.blur(); }
  if (e.key === 'Enter' && first) { e.preventDefault(); location.hash = first.getAttribute('href'); closeResults(); searchInput.value = ''; }
  if (e.key === 'ArrowDown' && first) { e.preventDefault(); first.focus(); }
});
resultsBox.addEventListener('click', (e) => {
  if (e.target.closest('a')) { closeResults(); searchInput.value = ''; }
});
resultsBox.addEventListener('keydown', (e) => {
  const links = [...resultsBox.querySelectorAll('a')];
  const i = links.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' && i < links.length - 1) { e.preventDefault(); links[i + 1].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? links[i - 1] : searchInput).focus(); }
  if (e.key === 'Escape') { closeResults(); searchInput.focus(); }
});
document.addEventListener('click', (e) => { if (!e.target.closest('.search')) closeResults(); });

/* "/" jumps to search from anywhere that is not already a field */
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement;
  const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  if (typing) return;
  e.preventDefault();
  searchInput.focus();
  searchInput.select();
});

/* ---------- boot ---------- */
const brandMark = document.getElementById('brand-mark');
if (brandMark) brandMark.innerHTML = pixelIcon('gate');

/* ---------- changelog dialog (footer version → release notes) ---------- */
const clDlg = document.getElementById('changelog-dialog');
const clBtn = document.querySelector('[data-changelog]');
if (clDlg && clBtn) {
  const body = clDlg.querySelector('#changelog-body');
  body.innerHTML = RELEASES.map((r, i) => `
    <div class="rel${i === 0 ? ' rel--current' : ''}">
      <div class="rel__head"><b>v${r.v}</b><span>${r.label}</span>${i === 0 ? '<span class="tag tag--jade">current</span>' : ''}</div>
      <ul>${r.notes.map((n) => `<li>${n}</li>`).join('')}</ul>
    </div>`).join('');
  clBtn.addEventListener('click', () => {
    if (typeof clDlg.showModal === 'function') { if (!clDlg.open) clDlg.showModal(); }
    else clDlg.setAttribute('open', '');
  });
  clDlg.addEventListener('click', (e) => { if (e.target === clDlg) clDlg.close(); });
  clDlg.querySelectorAll('[data-changelog-close]').forEach((b) => b.addEventListener('click', () => clDlg.close()));
}

/* appearance (theme + fonts): applies before data loads, so no theme flash */
initSettings();

window.addEventListener('hashchange', () => { closeResults(); route(); });

loadData()
  .then(() => {
    INDEX = buildIndex();
    route();
  })
  .catch(() => {
    app.innerHTML = `<header class="page-head"><div class="page-head__top"><span class="kicker">Signal lost</span></div><h1>The codex could not load its data</h1><p class="page-head__lead">Start the site with <code>npm start</code> and open <code>http://localhost:3001</code>.</p></header>`;
  });
