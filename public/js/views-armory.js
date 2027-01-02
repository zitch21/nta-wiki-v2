/* views-armory.js · Common and Exclusive equipment */
import {
  db, state, esc, cap, fileSlug, fmt, allCommon, allExclusive, findTroop, itemPic
} from './core.js?v=3.1.11';
import { POTENTIAL, potState, bumpPot, savePotential, seasonTotals, setPotRoute } from './potential.js?v=3.1.11';
import { effectCategory, effectInfo } from './advisor.js?v=3.1.11';

const currentKind = (page) => (page ? page.dataset.kind : 'common');

function statsHtml(it) {
  const parts = [];
  if (it.hp) parts.push(`<span class="stat"><b>HP</b><span>${fmt(it.hp)}</span></span>`);
  if (it.atk) parts.push(`<span class="stat"><b>ATK</b><span>${fmt(it.atk)}</span></span>`);
  return `<div class="stats">${parts.join('')}</div>`;
}

function effectHtml(it) {
  if (it.fxName) return `<p><strong>${esc(it.fxName)}.</strong> ${fmt(cap(it.effect))}</p>`;
  return `<p>${fmt(it.effect)}</p>${it.list ? `<ul>${it.list.map((l) => `<li>${fmt(l)}</li>`).join('')}</ul>` : ''}`;
}

const subline = (it) => (it.cls ? `For ${it.cls}` : `${it.group} \u00b7 ${it.kind === 'hybrid' ? 'Hybrid' : it.kind === 'weapon' ? 'Weapon' : 'Armor'}`);

/* ---------- investment items: recast & season potential ----------
   The state lives in potential.js so the armory calculator and the
   Forge slot editors stay in sync and persist on this device. */
function potentialHtml(name) {
  const def = POTENTIAL[name];
  const st = potState[name];
  if (!def || !st) return '';
  const stepper = (key, label, text, delta) => `
    <span class="pot-ctrl">
      <button type="button" class="pot-btn" data-pot="${esc(name)}:${key}:${delta}" aria-label="${delta < 0 ? 'Reduce' : 'Add'} ${esc(label)}">\u2212</button>
      <output>${text}</output>
      <button type="button" class="pot-btn" data-pot="${esc(name)}:${key}:1" aria-label="Add ${esc(label)}">+</button>
    </span>`;

  if (def.seasonal) {
    const s = seasonTotals(name);
    const isHp = s.route === 'hp';
    return `<div class="potential" data-potbox="${esc(name)}">
        <span class="kicker">Full potential \u00b7 the four seasons</span>
        <div class="pot-routes" role="group" aria-label="Granted type">
          ${def.routes.map((r) => `<button type="button" class="chip" data-potroute="${esc(name)}:${r.key}" aria-pressed="${s.route === r.key}">${esc(r.label)}</button>`).join('')}
        </div>
        <div class="pot-row"><b>Unit level</b>${stepper('level', 'unit level', 'Lv.' + s.level, -1)}</div>
        <div class="pot-row"><b>Seasons passed</b>${stepper('seasons', 'seasons', s.seasons + ' / 4', -1)}</div>
        <div class="pot-out">
          <div><b>${isHp ? 'HP route' : 'ATK route'}</b><span>+${s.chosen} ${isHp ? 'HP' : 'ATK'} total</span></div>
        </div>
        <p class="pot-note">${esc(def.note)} At level ${s.level} that is <b>+${s.chosenPer} ${isHp ? 'HP' : 'ATK'}</b> per season, paid out all four.</p>
      </div>`;
  }

  const rows = def.parts.map((p) =>
    `<div class="pot-row"><b>${esc(p.label)}</b>${stepper(p.key, p.label, '+' + (st[p.key] || 0) + p.unit, -1)}</div>`).join('');
  const used = def.parts.reduce((s, p) => s + (st[p.key] || 0), 0);
  return `<div class="potential" data-potbox="${esc(name)}">
      <span class="kicker">Full potential \u00b7 smithy recasts</span>
      ${rows}
      <p class="pot-total"><b>${used}/${def.cap} recasts</b> ${used === def.cap ? '\u00b7 full potential' : '\u00b7 ' + (def.cap - used) + ' left'} \u00b7 fresh piece: +0%</p>
      <div class="pot-actions">
        <button type="button" class="chip" data-poteven="${esc(name)}">Even split</button>
        <button type="button" class="chip" data-potmax="${esc(name)}:${def.parts[0].key}">All ${esc(def.parts[0].label)}</button>
        <button type="button" class="chip" data-potmax="${esc(name)}:${def.parts[1].key}">All ${esc(def.parts[1].label)}</button>
      </div>
      <p class="pot-note">${esc(def.note)}</p>
    </div>`;
}

function repaintPotential(page, name) {
  const box = page.querySelector(`[data-potbox="${name}"]`);
  if (box) box.outerHTML = potentialHtml(name);
}

export function filtered(kind) {
  const q = state.filter.trim().toLowerCase();
  let items = kind === 'exclusive' ? allExclusive() : allCommon();
  if (kind === 'exclusive') items = items.filter((it) => state.exclusiveLine === 'all' || it.group === state.exclusiveLine);
  else items = items.filter((it) => (state.commonLevel === 'all' || it.lv === state.commonLevel)
    && (state.commonType === 'all' || it.kind === state.commonType));
  return items.filter((it) => !q || [it.name, it.cls, it.fxName, it.effect, ...(it.list || [])]
    .some((s) => s && s.toLowerCase().includes(q)));
}

export function inspectorHtml(it, kind) {
  if (!it) {
    return `<div class="inspector__top"><span class="kicker">Inspector</span><button type="button" class="chip inspector__close" data-close>Close \u2715</button></div>
      <p class="muted">Nothing to show. Clear the filter or pick another group.</p>`;
  }
  const actions = [];
  if (kind === 'exclusive') {
    const troop = findTroop(fileSlug(it.cls));
    if (troop) actions.push(`<a class="btn btn--sm" href="#/troops/${troop.id}">Troop dossier</a>`);
    actions.push(`<a class="btn btn--ghost btn--sm" href="#/forge?w=${encodeURIComponent(it.name)}">Forge this arm</a>`);
  } else {
    actions.push(`<a class="btn btn--ghost btn--sm" href="#/forge">Use in the Forge</a>`);
  }
  return `
    <div class="inspector__top">
      <span class="kicker">${kind === 'exclusive' ? 'Exclusive arm' : 'Common ' + esc(it.kind)}</span>
      <button type="button" class="chip inspector__close" data-close>Close \u2715</button>
    </div>
    <div class="inspector__art">${itemPic(it)}</div>
    <h2>${esc(it.name)}</h2>
    <p class="inspector__sub">${esc(subline(it))}</p>
    ${statsHtml(it)}
    <div class="fx">${effectHtml(it)}</div>
    ${kind === 'common' && POTENTIAL[it.name] ? potentialHtml(it.name) : ''}
    <div class="inspector__actions">${actions.join('')}</div>`;
}

export function viewEquipment(kind, preselect) {
  document.title = `${kind === 'common' ? 'Common' : 'Exclusive'} armory \u00b7 NTA Wiki Field Codex`;
  if (preselect !== undefined) {
    state.selected[kind] = preselect;
    state.commonLevel = 'all';
    state.commonType = 'all';
    state.exclusiveLine = 'all';
    state.filter = '';
    state.view = 'grid';
    state.sheetOpen = true;
  }
  const commons = allCommon();
  const c = commons.length, x = allExclusive().length;
  const chip = (attr, value, label, on, extra = '') =>
    `<button type="button" class="chip" ${attr}="${esc(value)}" aria-pressed="${on}">${esc(label)}${extra}</button>`;
  const levelChips = kind === 'common'
    ? [chip('data-level', 'all', 'All levels', state.commonLevel === 'all', ` <small>${c}</small>`),
       ...db.equip.common.map((g) => chip('data-level', g.lv, `Lv.${g.lv}`, state.commonLevel === String(g.lv),
         ` <small>${commons.filter((it) => it.lv === String(g.lv)).length}</small>`))]
    : [chip('data-line', 'all', 'All lines', state.exclusiveLine === 'all', ` <small>${x}</small>`),
       ...db.equip.exclusive.map((g) => chip('data-line', g.line, g.line, state.exclusiveLine === g.line,
         ` <small>${g.items.length}</small>`))];
  const typeChips = kind === 'common' ? `
    <div class="chips" role="group" aria-label="Equipment stat type">
      ${[['all', 'All types'], ['weapon', 'Weapons (ATK)'], ['armor', 'Armor (HP)'], ['hybrid', 'Hybrid']]
        .map(([v, label]) => chip('data-type', v, label, state.commonType === v)).join('')}
    </div>` : '';
  const mech = db.equip.mechanics;
  const note = kind === 'exclusive' ? `
    <details class="note">
      <summary>How Exclusive equipment works</summary>
      <ul>${[mech.unlock, mech.crafting, mech.smelting, mech.capacity].map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    </details>` : '';

  return `
    <div id="armory-page" data-kind="${kind}">
      <header class="page-head">
        <div class="page-head__top"><span class="kicker">Chapter 02 \u00b7 The armory</span><span class="seal" aria-hidden="true">器</span></div>
        <h1>${kind === 'common' ? 'Common equipment' : 'Exclusive equipment'}</h1>
        <p class="page-head__lead">${kind === 'common'
          ? 'Forty-two effects rolled across six Smithy tiers. Every piece can be smelted into an Exclusive weapon \u2014 read here to decide which four belong on yours.'
          : 'Twenty-six signature arms across three troop lines. Each unlocks at Smithy Lv.10 and adds one unique effect on top of four Common effects.'}</p>
      </header>
      <nav class="tabs" aria-label="Equipment type">
        <a class="chip" href="#/equipment/common" ${kind === 'common' ? 'aria-current="page"' : ''}>Common <small>${c}</small></a>
        <a class="chip" href="#/equipment/exclusive" ${kind === 'exclusive' ? 'aria-current="page"' : ''}>Exclusive <small>${x}</small></a>
      </nav>
      ${note}
      <div class="chips" role="group" aria-label="${kind === 'common' ? 'Smithy level' : 'Troop line'}">${levelChips.join('')}</div>
      ${typeChips}
      <div class="toolbar">
        <label class="sr-only" for="eq-filter">Filter this list</label>
        <input id="eq-filter" class="field" type="search" placeholder="Filter by name, class or effect text" value="${esc(state.filter)}" autocomplete="off" spellcheck="false">
        <button type="button" class="chip" data-view>${state.view === 'grid' ? 'Show full list' : 'Show grid'}</button>
        ${kind === 'common' ? '<button type="button" class="btn btn--dark btn--sm" data-effcmp>Compare effects</button>' : ''}
        <span class="muted" id="eq-count" aria-live="polite"></span>
      </div>
      <div class="armory${state.view === 'grid' ? '' : ' armory--list'}" id="armory">
        <div id="eq-list"></div>
        <aside class="inspector" id="inspector" aria-live="polite"></aside>
      </div>

      <dialog id="effcmp-dialog" class="builds" aria-labelledby="effcmp-title">
        <div class="builds__head">
          <div>
            <span class="kicker">The quartermaster\u2019s scale</span>
            <h2 id="effcmp-title">Compare effects</h2>
          </div>
          <button type="button" class="settings__close" data-effcmp-close aria-label="Close effect compare">\u2715</button>
        </div>
        <p class="builds__lead">Pick two or three Common effects and weigh them side by side: stats, category, the roll text, the quartermaster\u2019s read and what each pays into \u2014 damage or survival.</p>
        <div class="builds__body" id="effcmp-body"></div>
      </dialog>
    </div>`;
}

export function paintEquipment(page) {
  const root = page || document.getElementById('armory-page');
  if (!root) return;
  const kind = currentKind(root);
  const items = filtered(kind);
  const sel = items.find((it) => it.name === state.selected[kind]) || items[0];
  const groups = [...new Set(items.map((it) => it.group))];
  const grid = state.view === 'grid';

  const html = groups.map((g) => {
    const inGroup = items.filter((it) => it.group === g);
    const body = inGroup.map((it) => grid
      ? `<button type="button" class="slot" data-item="${esc(it.name)}" aria-pressed="${sel && sel.name === it.name}">
           <span class="slot__art">${itemPic(it)}</span><span class="slot__name">${esc(it.name)}</span>
           <span class="slot__meta">${it.atk && it.hp ? 'HP · ATK' : it.atk ? 'ATK' : 'HP'}</span>
         </button>`
      : `<article class="row">
           <span class="slot__art">${itemPic(it)}</span>
           <div>
             <h4>${esc(it.name)}${it.cls ? ` <span class="tag tag--ghost">${esc(it.cls)}</span>` : ''}</h4>
             <p class="muted small" style="margin:2px 0 6px">${esc(subline(it))}</p>
             ${statsHtml(it)}
             <div class="fx" style="border-top:0;padding-top:0;margin-top:6px">${effectHtml(it)}</div>
           </div>
         </article>`).join('');
    return `<section class="group"><div class="group__head"><h3>${esc(g)}</h3><span>${inGroup.length} item${inGroup.length === 1 ? '' : 's'}</span></div><div class="${grid ? 'slots' : 'rows'}">${body}</div></section>`;
  }).join('');

  root.querySelector('#eq-list').innerHTML = html || '<p class="muted">No equipment matches. Clear the filter or pick another group.</p>';
  root.querySelector('#eq-count').textContent = `Showing ${items.length} ${items.length === 1 ? 'item' : 'items'}`;
  root.querySelector('#armory').classList.toggle('armory--list', !grid);
  const box = root.querySelector('#inspector');
  box.hidden = !grid;
  box.innerHTML = inspectorHtml(sel, kind);
  box.classList.toggle('open', state.sheetOpen && !!sel && grid);
  const viewBtn = root.querySelector('[data-view]');
  if (viewBtn) viewBtn.textContent = grid ? 'Show full list' : 'Show grid';
}

export function initArmory(root) {
  const page = root.querySelector('#armory-page');
  if (!page) return;
  paintEquipment(page);

  /* ---------- effect compare (B1) ---------- */
  const cmpDlg = page.querySelector('#effcmp-dialog');
  const cmpBody = page.querySelector('#effcmp-body');
  const cmpBtn = page.querySelector('[data-effcmp]');
  const cmpSel = ['', '', ''];
  const effOptions = (slot) => {
    const taken = cmpSel.filter((v, i) => i !== slot && v);
    const list = allCommon();
    const groups = [['dmg', 'For damage'], ['sur', 'For survival']].map(([cat, label]) =>
      `<optgroup label="${label}">${list.filter((it) => effectCategory(it.name) === cat).map((it) =>
        `<option value="${esc(it.name)}"${cmpSel[slot] === it.name ? ' selected' : ''}${taken.includes(it.name) ? ' disabled' : ''}>${esc(it.name)} \u00b7 Lv.${it.lv}</option>`).join('')}</optgroup>`).join('');
    return `<option value="">\u2014 Empty \u2014</option>${groups}`;
  };
  const cmpRow = (label, cells) => `<div class="cmp__row"><span>${label}</span>${cells.map((c) => `<div>${c || '\u2014'}</div>`).join('')}</div>`;
  const cmpRender = () => {
    const picks = cmpSel.map((n) => allCommon().find((i) => i.name === n)).filter(Boolean);
    const head = cmpRow('', picks.map((it) => `<b>${esc(it.name)}</b>`));
    const rows = picks.length ? [
      cmpRow('Smithy tier', picks.map((it) => `Lv.${it.lv}`)),
      cmpRow('Kind', picks.map((it) => it.kind === 'hybrid' ? 'Hybrid' : cap(it.kind))),
      cmpRow('Filing', picks.map((it) => `<span class="tag ${effectCategory(it.name) === 'dmg' ? 'tag--red' : 'tag--jade'}">${effectCategory(it.name) === 'dmg' ? 'Damage' : 'Survival'}</span>`)),
      cmpRow('Stat rolls', picks.map((it) => `${it.hp ? `HP ${fmt(it.hp)} ` : ''}${it.atk ? `ATK ${fmt(it.atk)}` : ''}`.trim() || '\u2014')),
      cmpRow('Damage pays', picks.map((it) => {
        const s = effectInfo(it.name);
        return `<div class="cmp__bar"><i style="width:${Math.min(100, s.dmgScore / 5.6 * 100)}%"></i></div><small>${s.dmgScore}</small>`;
      })),
      cmpRow('Survival pays', picks.map((it) => {
        const s = effectInfo(it.name);
        return `<div class="cmp__bar cmp__bar--sur"><i style="width:${Math.min(100, s.surScore / 7.2 * 100)}%"></i></div><small>${s.surScore}</small>`;
      })),
      cmpRow('Quartermaster\u2019s read', picks.map((it) => {
        const s = effectInfo(it.name);
        return `<p class="cmp__read">${s.danger ? '<span class="tag tag--red">danger</span> ' : ''}${esc(s.read)}</p>`;
      })),
      cmpRow('Effect text', picks.map((it) => `<p class="cmp__fx">${fmt(it.effect)}</p>`))
    ].join('') : '<p class="muted" style="margin:6px 0 0">Pick at least two effects below.</p>';
    cmpBody.innerHTML = `<div class="cmp__grid cmp__grid--${Math.max(2, picks.length)}">
        ${head}${rows}
      </div>
      <div class="cmp__picks">
        ${[0, 1, 2].map((slot) => `<label><span>${slot === 0 ? 'Effect A' : slot === 1 ? 'Effect B' : 'Effect C (optional)'}</span>
          <select class="select" data-effcmp-sel="${slot}">${effOptions(slot)}</select></label>`).join('')}
      </div>
      <p class="muted small">Damage/Survival bars are the axis points each effect pays into (max \u2248 5.6 / 7.2 in the codex) \u2014 read them as tendency, not verdict. Per-arm letter grades live in the Forge pool.</p>`;
  };
  if (cmpBtn && cmpDlg) {
    cmpBtn.addEventListener('click', () => {
      cmpRender();
      if (typeof cmpDlg.showModal === 'function') { if (!cmpDlg.open) cmpDlg.showModal(); }
      else cmpDlg.setAttribute('open', '');
    });
    cmpDlg.addEventListener('click', (e) => { if (e.target === cmpDlg) cmpDlg.close(); });
    cmpDlg.addEventListener('close', () => { });
    cmpDlg.querySelector('[data-effcmp-close]').addEventListener('click', () => cmpDlg.close());
    cmpDlg.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-effcmp-sel]');
      if (!sel) return;
      cmpSel[Number(sel.dataset.effcmpSel)] = sel.value;
      cmpRender();
    });
  }

  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-level],[data-type],[data-line],[data-item],[data-view],[data-close],[data-pot],[data-poteven],[data-potmax],[data-potroute]');
    if (!t) return;
    const d = t.dataset;
    const kind = currentKind(page);
    if (d.potroute !== undefined) {
      const [name, route] = d.potroute.split(':');
      setPotRoute(name, route);
      repaintPotential(page, name);
    } else if (d.pot !== undefined) {
      const [name, key, delta] = d.pot.split(':');
      bumpPot(name, key, Number(delta));
      repaintPotential(page, name);
    } else if (d.poteven !== undefined) {
      const def = POTENTIAL[d.poteven];
      def.parts.forEach((p) => { potState[d.poteven][p.key] = Math.round(def.cap / def.parts.length); });
      savePotential();
      repaintPotential(page, d.poteven);
    } else if (d.potmax !== undefined) {
      const [name, key] = d.potmax.split(':');
      POTENTIAL[name].parts.forEach((p) => { potState[name][p.key] = p.key === key ? POTENTIAL[name].cap : 0; });
      savePotential();
      repaintPotential(page, name);
    } else if (d.level !== undefined) {
      state.commonLevel = d.level;
      t.parentElement.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === t)));
      paintEquipment(page);
    } else if (d.type !== undefined) {
      state.commonType = d.type;
      t.parentElement.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === t)));
      paintEquipment(page);
    } else if (d.line !== undefined) {
      state.exclusiveLine = d.line;
      t.parentElement.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === t)));
      paintEquipment(page);
    } else if (d.item !== undefined) {
      state.selected[kind] = d.item;
      state.sheetOpen = true;
      page.querySelectorAll('.slot').forEach((s) => s.setAttribute('aria-pressed', String(s === t)));
      const box = page.querySelector('#inspector');
      box.innerHTML = inspectorHtml(itemsByName(kind, d.item), kind);
      box.classList.add('open');
      box.scrollTop = 0;
    } else if (d.view !== undefined) {
      state.view = state.view === 'grid' ? 'list' : 'grid';
      state.sheetOpen = false;
      paintEquipment(page);
    } else if (d.close !== undefined) {
      state.sheetOpen = false;
      page.querySelector('#inspector').classList.remove('open');
    }
  });

  page.addEventListener('input', (e) => {
    if (e.target.id !== 'eq-filter') return;
    state.filter = e.target.value;
    state.sheetOpen = false;
    paintEquipment(page);
  });
}

function itemsByName(kind, name) {
  return (kind === 'exclusive' ? allExclusive() : allCommon()).find((it) => it.name === name);
}
