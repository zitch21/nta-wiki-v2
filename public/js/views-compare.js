/* views-compare.js · Versus table: two or three troops side by side */
import {
  db, state, esc, pad2, findTroop, bar, pips, troopPic, skillText, persistCompare, toast
} from './core.js?v=3.0.1';

const validTroop = (id) => !!findTroop(id);

export function applyCompareParams(params) {
  if (params) {
    ['a', 'b', 'c'].forEach((k, i) => {
      if (params.has(k)) {
        const id = params.get(k);
        if (i === 0 && validTroop(id)) state.compare[0] = id;
        if (i === 1 && validTroop(id)) state.compare[1] = id;
        if (i === 2) state.compare[2] = validTroop(id) ? id : null;
      }
    });
  }
  const seen = new Set();
  state.compare = state.compare.map((id) => {
    if (!id || !validTroop(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  if (!state.compare[0]) state.compare[0] = db.troops.troops[0] ? db.troops.troops[0].id : null;
  if (!state.compare[1]) {
    const other = db.troops.troops.find((t) => t.id !== state.compare[0]);
    state.compare[1] = other ? other.id : null;
  }
  if (state.compare[2] === state.compare[0] || state.compare[2] === state.compare[1]) state.compare[2] = null;
  persistCompare();
}

function compareHash() {
  const keys = ['a', 'b', 'c'];
  const parts = state.compare.map((id, i) => (id ? `${keys[i]}=${encodeURIComponent(id)}` : null)).filter(Boolean);
  return `#/compare${parts.length ? '?' + parts.join('&') : ''}`;
}

/* ---------- pieces ---------- */
const emptyCell = '<div class="vs__cell"><span class="vs__empty">\u2014</span></div>';
const labelCell = (txt) => `<div class="vs__cell vs__label">${txt}</div>`;

function optionsFor(slot) {
  const current = state.compare[slot];
  const used = state.compare.filter((id, i) => i !== slot && id);
  const groups = [...new Set(db.troops.troops.map((t) => t.cls))];
  return `<option value="">\u2014 Empty \u2014</option>` + groups.map((cls) =>
    `<optgroup label="${esc(cls)}">${db.troops.troops.filter((t) => t.cls === cls).map((t) =>
      `<option value="${t.id}"${current === t.id ? ' selected' : ''}${used.includes(t.id) ? ' disabled' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
}

function headCell(t, slot) {
  const idx = t ? db.troops.troops.indexOf(t) : -1;
  return `<div class="vs__cell vs__head">
      <label class="sr-only" for="vs-pick-${slot}">Fighter ${'ABC'[slot]}</label>
      <select class="select" id="vs-pick-${slot}" data-slot="${slot}">${optionsFor(slot)}</select>
      ${t ? `
        <div class="vs__who">${troopPic(t, t.name)}<div><b>${esc(t.name)}</b><small>${esc(t.cls)} \u00b7 No. ${pad2(idx + 1)}</small></div></div>
        <div class="rage">${pips(t.rage)}</div>`
      : `<p class="vs__empty">${slot === 2 ? 'Optional third fighter. Pick one to make it a three-way.' : 'Pick a troop for this column.'}</p>`}
    </div>`;
}

function statCell(t, disp, n, maxN, best, cls = '') {
  if (!t) return emptyCell;
  return `<div class="vs__cell${best ? ' vs__best' : ''}">
      <div class="vs__val">${esc(disp)}${best ? ' <span class="vs__flag">Highest</span>' : ''}</div>
      <div class="vs__bar">${bar(n, maxN, cls)}</div>
    </div>`;
}

function plainCell(t, inner) {
  return t ? `<div class="vs__cell">${typeof inner === 'function' ? inner(t) : inner}</div>` : emptyCell;
}

function skillCell(t, kind) {
  if (!t) return emptyCell;
  if (kind === 'active') {
    const sk = t.skills.find((s) => s.type === 'active');
    return `<div class="vs__cell vs__cell--skill">${sk
      ? `<div class="vs__skill"><b>${esc(sk.name)}</b><p>${skillText(sk, '6')}</p></div>`
      : '<span class="vs__empty">No Active skill \u2014 passive-only unit.</span>'}</div>`;
  }
  const pass = t.skills.filter((s) => s.type === 'passive');
  return `<div class="vs__cell vs__cell--skill">${pass.map((sk, i) =>
    `<div class="vs__skill"${i < pass.length - 1 ? ' style="margin-bottom:10px"' : ''}><b>${esc(sk.name)}</b><p>${skillText(sk, '6')}</p></div>`).join('')}</div>`;
}

export function versusHtml() {
  const fighters = state.compare.map((id) => (id ? findTroop(id) : null));
  const picked = fighters.filter(Boolean);
  /* bars scale to the strongest fighter on the table, so cross-class matchups stay readable */
  const peak = (key, fallback) => picked.length ? Math.max(...picked.map((t) => key(t))) : fallback;
  const m6 = { hp: peak((t) => t.levels['6'].hp, 1), atk: peak((t) => t.levels['6'].atkAvg, 1) };
  const m1 = { hp: peak((t) => t.levels['1'].hp, 1), atk: peak((t) => t.levels['1'].atkAvg, 1) };
  const many = picked.length >= 2;
  const bestHp6 = many ? Math.max(...picked.map((t) => t.levels['6'].hp)) : null;
  const bestAtk6 = many ? Math.max(...picked.map((t) => t.levels['6'].atkAvg)) : null;

  const cells = [];
  cells.push(labelCell('Fighter'));
  fighters.forEach((t, i) => cells.push(headCell(t, i)));

  /* Lv.6 rows */
  cells.push(labelCell('HP \u00b7 Lv.6'));
  fighters.forEach((t) => cells.push(statCell(t, t ? t.levels['6'].hp : '', t ? t.levels['6'].hp : 0, m6.hp,
    !!t && bestHp6 !== null && t.levels['6'].hp === bestHp6)));

  cells.push(labelCell('ATK \u00b7 Lv.6'));
  fighters.forEach((t) => cells.push(statCell(t, t ? (String(t.levels['6'].atk).includes('-') ? `${t.levels['6'].atk} (avg ${t.levels['6'].atkAvg})` : t.levels['6'].atk) : '',
    t ? t.levels['6'].atkAvg : 0, m6.atk, !!t && bestAtk6 !== null && t.levels['6'].atkAvg === bestAtk6, 'bar--atk')));

  /* Lv.1 rows */
  cells.push(labelCell('HP \u00b7 Lv.1'));
  fighters.forEach((t) => cells.push(statCell(t, t ? t.levels['1'].hp : '', t ? t.levels['1'].hp : 0, m1.hp, false)));

  cells.push(labelCell('ATK \u00b7 Lv.1'));
  fighters.forEach((t) => cells.push(statCell(t, t ? t.levels['1'].atk : '', t ? t.levels['1'].atkAvg : 0, m1.atk, false, 'bar--atk')));

  cells.push(labelCell('Rage'));
  fighters.forEach((t) => cells.push(plainCell(t, (x) => `<div class="rage">${pips(x.rage)}</div>`)));

  cells.push(labelCell('Attack range'));
  fighters.forEach((t) => cells.push(plainCell(t, (x) => `<div class="vs__val">${x.atkRange} <small>tile${x.atkRange === 1 ? '' : 's'}</small></div>`)));

  cells.push(labelCell('Move range'));
  fighters.forEach((t) => cells.push(plainCell(t, (x) => `<div class="vs__val">${x.moveRange} <small>tiles</small></div>`)));

  cells.push(labelCell('Cost coef.'));
  fighters.forEach((t) => cells.push(plainCell(t, (x) => `<div class="vs__val">${x.coef}% <small>lower is cheaper</small></div>`)));

  cells.push(labelCell('Active skill<br><small style="font-weight:400;letter-spacing:.04em">Lv.6 values</small>'));
  fighters.forEach((t) => cells.push(skillCell(t, 'active')));

  cells.push(labelCell('Passives<br><small style="font-weight:400;letter-spacing:.04em">Lv.6 values</small>'));
  fighters.forEach((t) => cells.push(skillCell(t, 'passive')));

  return `<div class="vs-scroll"><div class="vs" style="--cols:3" role="table" aria-label="Troop comparison">${cells.join('')}</div></div>`;
}

/* ---------- view ---------- */
export function viewCompare() {
  document.title = 'Versus \u00b7 NTA Wiki Field Codex';
  return `
    <header class="page-head">
      <div class="page-head__top"><span class="kicker">Chapter 04 \u00b7 The versus table</span><span class="seal" aria-hidden="true">较</span></div>
      <h1>Versus</h1>
      <p class="page-head__lead">Put two or three troops side by side \u2014 any line against any line. Bars are scaled to the strongest fighter on the table, so the shapes stay honest even when only one column is filled.</p>
    </header>
    <div class="vs__pick-row">
      <span class="muted small" style="margin:0">Pick a fighter in each column. The third is optional.</span>
      <button type="button" class="chip" data-shuffle>Shuffle matchup</button>
      <a class="chip" href="#/troops">Browse dossiers</a>
    </div>
    <div id="vs-root">${versusHtml()}</div>
    <p class="vs-hint">Skill values are shown for Lv.6; switch a dossier to Lv.1 to read the base numbers. <b>Highest</b> flags compare only the selected fighters, and only when two or more are on the table.</p>`;
}

function syncHash() {
  try { history.replaceState(null, '', compareHash()); } catch { /* file:// or sandboxed */ }
}

export function initCompare(root) {
  const box = root.querySelector('#vs-root');
  if (!box) return;
  const repaint = (focusSlot) => {
    box.innerHTML = versusHtml();
    syncHash();
    if (focusSlot !== undefined) {
      const sel = box.querySelector(`[data-slot="${focusSlot}"]`);
      if (sel) sel.focus();
    }
  };
  box.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-slot]');
    if (!sel) return;
    state.compare[Number(sel.dataset.slot)] = sel.value || null;
    persistCompare();
    repaint(Number(sel.dataset.slot));
  });
  const shuffle = root.querySelector('[data-shuffle]');
  if (shuffle) shuffle.addEventListener('click', () => {
    const ids = db.troops.troops.map((t) => t.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    state.compare = [ids[0], ids[1], ids[2] || null];
    persistCompare();
    repaint();
    toast(`Shuffled: ${state.compare.map((id) => (id ? findTroop(id).name : '')).filter(Boolean).join(' vs ')}`);
  });
}
