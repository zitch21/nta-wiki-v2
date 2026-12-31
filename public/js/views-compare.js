/* views-compare.js · Versus table: two or three troops side by side + the 1v1 battle arena */
import {
  db, state, esc, pad2, findTroop, bar, pips, troopPic, skillText, persistCompare, toast, allCommon
} from './core.js?v=3.0.9';
import { effectCategory } from './advisor.js?v=3.0.9';
import { buildFighter, simulateBattle, IDLE_1V1 } from './battle.js?v=3.0.9';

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
      <button type="button" class="btn btn--dark btn--sm" data-battle>\u2694 Battle simulation</button>
      <a class="chip" href="#/troops">Browse dossiers</a>
    </div>
    <div id="vs-root">${versusHtml()}</div>
    <p class="vs-hint">Skill values are shown for Lv.6; switch a dossier to Lv.1 to read the base numbers. <b>Highest</b> flags compare only the selected fighters, and only when two or more are on the table.</p>

    <dialog id="battle-dialog" class="battle" aria-labelledby="battle-title">
      <div class="battle__head">
        <div>
          <span class="kicker">The arena \u00b7 1v1 \u00b7 Lv.6</span>
          <h2 id="battle-title">Battle simulation</h2>
        </div>
        <button type="button" class="settings__close" data-bt-close aria-label="Close battle simulation">\u2715</button>
      </div>
      <p class="battle__lead">Equip both fighters \u2014 their own Exclusive arm plus four Common effects, four Commons with no Exclusive, or bare steel \u2014 then let them fight it out. They are placed on opposite edges of an 11-tile lane and march until one is inside attack range: reach, move and skill strike ranges all matter, and the live distance feeds Anchor, Dexterity and adjacency effects. Live HP and rage, active-skill calls, and the full battle log. Multi-target skills collapse to the single target; ally effects sit idle.</p>
      <div class="battle__body" id="bt-body"></div>
    </dialog>`;
}

/* ============================================================
   BATTLE SIMULATION · setup, run + playback
   ============================================================ */
let bt = null;
let btCancel = null;
const btDefault = () => ({
  a: { troop: state.compare[0] || (db.troops.troops[0] && db.troops.troops[0].id), exclusive: '', effects: ['', '', '', ''], stacks: 0 },
  b: { troop: state.compare[1] || (db.troops.troops[1] && db.troops.troops[1].id), exclusive: '', effects: ['', '', '', ''], stacks: 0 }
});

function btTroopOptions(sel) {
  const groups = [...new Set(db.troops.troops.map((t) => t.cls))];
  return groups.map((cls) => `<optgroup label="${esc(cls)}">${db.troops.troops.filter((t) => t.cls === cls).map((t) =>
    `<option value="${t.id}"${sel === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
}

function btExclusiveOptions(side) {
  const t = findTroop(side.troop);
  const arms = db.equip.exclusive.flatMap((g) => g.items).filter((x) => t && x.cls === t.name);
  return `<option value="">\u2014 No Exclusive \u2014</option>` + arms.map((x) =>
    `<option value="${esc(x.name)}"${side.exclusive === x.name ? ' selected' : ''}>${esc(x.name)} \u00b7 ${esc(x.fxName)}</option>`).join('');
}

function btEffectOptions(side, slot) {
  const taken = side.effects.filter((_, i) => i !== slot);
  const list = allCommon();
  const groups = [['dmg', 'For damage'], ['sur', 'For survival']].map(([cat, label]) =>
    `<optgroup label="${label}">${list.filter((it) => effectCategory(it.name) === cat).map((it) =>
      `<option value="${esc(it.name)}"${side.effects[slot] === it.name ? ' selected' : ''}${taken.includes(it.name) ? ' disabled' : ''}>${esc(it.name)} \u00b7 Lv.${it.lv}</option>`).join('')}</optgroup>`).join('');
  return `<option value="">\u2014 Empty \u2014</option>${groups}`;
}

function btSideHtml(key) {
  const side = bt[key];
  const t = findTroop(side.troop);
  const f = buildFighter({ ...side, side: key });
  const hasEx = !!side.exclusive;
  const labels = hasEx ? ['Innate 1', 'Innate 2', 'Smelted 1', 'Smelted 2'] : ['Common 1', 'Common 2', 'Common 3', 'Common 4'];
  const stacksRow = t && t.name === 'Sword&Shield Soldier' ? `
      <label class="bt__stacks"><span>Trainee Warrior stacks</span>
        <input type="number" min="0" max="100" step="10" value="${side.stacks || 0}" data-bt="${key}:stacks">
        <small>+0.5 ATK / +5 HP each</small>
      </label>` : '';
  const idle = side.effects.filter((n) => n && IDLE_1V1[n]);
  return `<section class="bt__side bt__side--${key}">
      <label class="sr-only" for="bt-troop-${key}">Fighter ${key === 'a' ? 'A' : 'B'} troop</label>
      <select class="select" id="bt-troop-${key}" data-bt="${key}:troop">${btTroopOptions(side.troop)}</select>
      <label class="sr-only" for="bt-ex-${key}">Exclusive arm</label>
      <select class="select" id="bt-ex-${key}" data-bt="${key}:exclusive">${btExclusiveOptions(side)}</select>
      <div class="bt__fx">
        ${labels.map((lb, i) => `
          <label><span>${lb}</span>
            <select class="select" data-bt="${key}:fx:${i}">${btEffectOptions(side, i)}</select>
          </label>`).join('')}
      </div>
      ${stacksRow}
      <p class="bt__stats">${f ? `<b>${esc(f.name)}</b> \u00b7 HP <b>${R(f.hpMax)}</b> \u00b7 ATK <b>${R(f.atkCur)}</b>${f.atkRoll ? ` (rolls ${f.atkRoll[0]}\u2013${f.atkRoll[1]})` : ''} \u00b7 Rage <b>${f.rageMax ? f.rageStart + '/' + f.rageMax : 'none'}</b> \u00b7 reach <b>${f.reach}</b>${f.exclusive ? ` \u00b7 <span class="tag tag--ghost">${esc(f.exclusive.fxName)}</span>` : ''}` : ''}</p>
      ${idle.length ? `<p class="bt__idle">Idle in 1v1: ${idle.map(esc).join(', ')}</p>` : ''}
    </section>`;
}

function btSetupHtml() {
  return `<div class="bt__grid">
      ${btSideHtml('a')}
      <div class="bt__vs" aria-hidden="true">VS</div>
      ${btSideHtml('b')}
    </div>
    <div class="bt__runrow">
      <button type="button" class="btn" data-bt-run>\u2694 Simulate battle</button>
      <span class="muted small">Lv.6 stats, rage bars and actives \u00b7 investment items read your armory calculator settings</span>
    </div>`;
}

const R = (n) => Math.max(0, Math.round(n));

/* ---------- playback ---------- */
function btCardHtml(snap, side) {
  const hpPct = snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0;
  const pips = snap.rageMax
    ? `<span class="pips">${Array.from({ length: Math.min(snap.rageMax, 16) }, (_, i) =>
        `<i class="${i < snap.rage ? 'on' : ''}"></i>`).join('')}</span>`
    : '<span class="muted small">no active</span>';
  const chips = [
    snap.shield ? `<span class="tag tag--jade">SHIELD ${snap.shield}</span>` : '',
    snap.poison ? `<span class="tag tag--ghost">POISON ${snap.poison}</span>` : '',
    snap.burn ? `<span class="tag tag--red">BURN ${snap.burn}</span>` : '',
    snap.bleed ? `<span class="tag tag--red">BLEED ${snap.bleed}</span>` : '',
    snap.stun ? `<span class="tag tag--red">STUN ${snap.stun}</span>` : '',
    snap.silence ? `<span class="tag tag--ghost">SILENCED ${snap.silence}</span>` : ''
  ].filter(Boolean).join('');
  return `<div class="bt-card" id="bt-card-${side}">
      <b class="bt-card__name">${esc(snap.name)}</b>
      <div class="bt-card__hp"><i style="width:${hpPct}%"></i></div>
      <p class="bt-card__hptext">${snap.hp} / ${snap.hpMax} HP \u00b7 ATK ${snap.atk}</p>
      <div class="bt-card__rage">${pips}</div>
      <div class="bt-card__chips">${chips || '<span class="muted small">no statuses</span>'}</div>
    </div>`;
}

function btRunHtml(res) {
  return `<div class="bt__arena">
      ${btCardHtml(res.events[0].a, 'a')}
      <div class="bt__mid"><b id="bt-round">\u2014</b><small>round</small><span id="bt-dist" class="muted small">10 tiles apart</span></div>
      ${btCardHtml(res.events[0].b, 'b')}
    </div>
    <div class="bt__lower">
      <div class="bt-map" id="bt-map" aria-label="Battle field"></div>
      <div class="bt__right">
        <div class="bt__controls">
          <span class="bt__speed">
            <button type="button" class="chip" data-bt-speed="1" aria-pressed="true">\u00d71</button>
            <button type="button" class="chip" data-bt-speed="2" aria-pressed="false">\u00d72</button>
            <button type="button" class="chip" data-bt-speed="4" aria-pressed="false">\u00d74</button>
          </span>
          <button type="button" class="chip" data-bt-skip>Skip to end</button>
          <button type="button" class="chip" data-bt-again>Re-run (new rolls)</button>
          <button type="button" class="chip" data-bt-setup>Change setup</button>
        </div>
        <div class="bt-banner" id="bt-banner" hidden></div>
        <ol class="bt-log" id="bt-log"></ol>
      </div>
    </div>`;
}

function btStartPlayback(page, res) {
  if (btCancel) btCancel();
  const handle = { t: null };
  btCancel = () => { clearTimeout(handle.t); btCancel = null; };
  const body = page.querySelector('#bt-body');
  body.innerHTML = btRunHtml(res);
  const log = page.querySelector('#bt-log');
  const banner = page.querySelector('#bt-banner');
  let i = 0, speed = 1;

  const paintCard = (side, snap, flash) => {
    const old = page.querySelector(`#bt-card-${side}`);
    if (old) old.outerHTML = btCardHtml(snap, side);
    if (flash) {
      const card = page.querySelector(`#bt-card-${side}`);
      if (card) { card.classList.add('is-cast'); setTimeout(() => card.classList.remove('is-cast'), 650); }
    }
  };
  const paintMap = (ev) => {
    const map = page.querySelector('#bt-map');
    if (!map) return;
    let html = '';
    for (let r = 1; r <= 11; r++) for (let c = 1; c <= 11; c++) {
      const alt = (r + c) % 2 ? ' alt' : '';
      const flag = r === 6 && c === 6;
      const tok = ev.pa.r === r && ev.pa.c === c ? '<span class="bt-token bt-token--a">A</span>'
        : ev.pb.r === r && ev.pb.c === c ? '<span class="bt-token bt-token--b">B</span>' : '';
      html += `<i class="${alt.trim()}${flag ? ' flag' : ''}">${flag ? '旗' : ''}${tok}</i>`;
    }
    map.innerHTML = html;
  };
  const line = (ev) => {
    const li = document.createElement('li');
    li.className = `bt-log__item bt-log__item--${ev.side || 'n'} k-${ev.k}`;
    li.innerHTML = `<span class="bt-log__r">${ev.r || '\u2022'}</span> ${esc(ev.text)}`;
    log.appendChild(li);
    log.scrollTop = log.scrollHeight;
  };
  const showBanner = (ev) => {
    const w = res.winner;
    banner.hidden = false;
    banner.className = `bt-banner bt-banner--${w}`;
    banner.innerHTML = w === 'draw'
      ? `<b>DRAW</b> \u00b7 ${res.rounds} rounds \u00b7 ${res.dmgA} vs ${res.dmgB} damage`
      : `<b>${esc((w === 'a' ? res.events[0].a : res.events[0].b).name)} WINS</b> \u00b7 ${res.rounds} rounds \u00b7 ${R(w === 'a' ? ev.a.hp : ev.b.hp)} HP left \u00b7 ${res.dmgA} vs ${res.dmgB} damage dealt`;
  };
  const step = () => {
    if (i >= res.events.length) return;
    const ev = res.events[i++];
    paintCard('a', ev.a, ev.side === 'a' && (ev.k === 'skill' || ev.k === 'crit'));
    paintCard('b', ev.b, ev.side === 'b' && (ev.k === 'skill' || ev.k === 'crit'));
    paintMap(ev);
    if (ev.r > 0) { const rd = page.querySelector('#bt-round'); if (rd) rd.textContent = ev.r; }
    { const dist = page.querySelector('#bt-dist'); if (dist) dist.textContent = `${ev.d} tile${ev.d === 1 ? '' : 's'} apart`; }
    line(ev);
    if (ev.k === 'end') { btCancel && btCancel(); showBanner(ev); return; }
    handle.t = setTimeout(step, 900 / speed);
  };
  page.querySelector('[data-bt-skip]').addEventListener('click', () => {
    if (btCancel) btCancel();
    const last = res.events[res.events.length - 1];
    while (i < res.events.length) line(res.events[i++]);
    paintCard('a', last.a);
    paintCard('b', last.b);
    paintMap(last);
    showBanner(last);
    const rd = page.querySelector('#bt-round'); if (rd) rd.textContent = res.rounds;
    const dist = page.querySelector('#bt-dist'); if (dist) dist.textContent = `${last.d} tile${last.d === 1 ? '' : 's'} apart`;
  });
  page.querySelectorAll('[data-bt-speed]').forEach((b) => b.addEventListener('click', () => {
    speed = Number(b.dataset.btSpeed);
    page.querySelectorAll('[data-bt-speed]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  page.querySelector('[data-bt-again]').addEventListener('click', () => btRun(page));
  page.querySelector('[data-bt-setup]').addEventListener('click', () => {
    if (btCancel) btCancel();
    body.innerHTML = btSetupHtml();
  });
  step();
}

function btRun(page) {
  const res = simulateBattle(bt.a, bt.b);
  if (!res) { toast('Pick two troops first'); return; }
  btStartPlayback(page, res);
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

  /* ---------- battle simulation ---------- */
  const dlg = root.querySelector('#battle-dialog');
  const btBtn = root.querySelector('[data-battle]');
  const body = root.querySelector('#bt-body');
  if (!dlg || !body) return;

  const repaintSetup = (focusKey) => {
    body.innerHTML = btSetupHtml();
    if (focusKey) {
      const el = body.querySelector(`[data-bt="${focusKey}"]`);
      if (el) el.focus();
    }
  };
  const openBattle = () => {
    if (btCancel) btCancel();
    if (!bt) bt = btDefault();
    repaintSetup();
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute('open', '');
    document.body.classList.add('builds-open');
  };
  const closeBattle = () => {
    if (btCancel) btCancel();
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
    document.body.classList.remove('builds-open');
    if (btBtn) btBtn.focus({ preventScroll: true });
  };

  if (btBtn) btBtn.addEventListener('click', openBattle);
  dlg.addEventListener('close', () => document.body.classList.remove('builds-open'));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeBattle(); });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-bt-close],[data-bt-run],[data-bt-setup-top]');
    if (!t) return;
    if (t.dataset.btClose !== undefined) closeBattle();
    else if (t.dataset.btRun !== undefined) btRun(root);
  });
  root.addEventListener('change', (e) => {
    const el = e.target.closest('[data-bt]');
    if (!el || !dlg.open) return;
    const [key, prop, idx] = el.dataset.bt.split(':');
    const side = bt[key];
    if (!side) return;
    if (prop === 'troop') {
      side.troop = el.value;
      const t = findTroop(side.troop);
      const arms = db.equip.exclusive.flatMap((g) => g.items).filter((x) => t && x.cls === t.name);
      if (!arms.some((x) => x.name === side.exclusive)) side.exclusive = '';
      side.stacks = 0;
    } else if (prop === 'exclusive') {
      side.exclusive = el.value;
    } else if (prop === 'fx') {
      side.effects[Number(idx)] = el.value;
    } else if (prop === 'stacks') {
      side.stacks = clamp(Number(el.value) || 0, 0, 100);
    }
    repaintSetup(el.dataset.bt);
  });
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
