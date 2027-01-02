/* views-forge.js · Exclusive loadout builder: forge roll, smelt slots, saved builds */
import {
  db, state, esc, cap, fmt, allCommon, allExclusive, findExclusive, itemPic, toast,
  persistLoadouts
} from './core.js?v=3.0.31';
import { advisorHtml, effectTagChips, effectCategory, gradeForArm, weaponRead, roadFor, buildsHtml, presetFor } from './advisor.js?v=3.0.31';
import { POTENTIAL, potState, bumpPot, potUsed, seasonTotals, setPotRoute } from './potential.js?v=3.0.31';

const MAX = 2;
const byName = (name) => allCommon().find((it) => it.name === name);

/* ---------- URL params ?w=…&i=…&s=… ---------- */
export function applyForgeParams(params) {
  const f = state.forge;
  if (!params || !(params.has('w') || params.has('i') || params.has('s'))) return;
  const valid = new Set(allCommon().map((i) => i.name));
  const parseList = (v) => [...new Set((v || '').split(',').map((s) => s.trim()).filter(Boolean))]
    .filter((n) => valid.has(n)).slice(0, MAX);
  if (params.has('w')) {
    const w = findExclusive(params.get('w'));
    f.weapon = w ? w.name : null;
  }
  /* a shared link fully describes the bench: missing lists mean empty slots */
  f.innates = params.has('i') ? parseList(params.get('i')) : [];
  f.smelts = params.has('s') ? parseList(params.get('s')) : [];
  f.pool8 = null;
  f.target = 'innate';
  f.filter = '';
}

export function forgeShareHash() {
  const f = state.forge;
  const parts = [];
  if (f.weapon) parts.push(`w=${encodeURIComponent(f.weapon)}`);
  if (f.innates.length) parts.push(`i=${f.innates.map(encodeURIComponent).join(',')}`);
  if (f.smelts.length) parts.push(`s=${f.smelts.map(encodeURIComponent).join(',')}`);
  return `#/forge${parts.length ? '?' + parts.join('&') : ''}`;
}

/* ---------- view ---------- */
function weaponOptions(selected) {
  const groups = db.equip.exclusive.map((g) => `<optgroup label="${esc(g.line)}">${
    g.items.map((it) => `<option value="${esc(it.name)}"${selected === it.name ? ' selected' : ''}>${esc(it.name)} \u00b7 ${esc(it.cls)}</option>`).join('')
  }</optgroup>`).join('');
  return `<option value="">\u2014 Pick an Exclusive arm \u2014</option>${groups}`;
}

export function viewForge() {
  document.title = 'Forge Bench \u00b7 NTA Wiki Field Codex';
  const f = state.forge;
  return `
    <div id="forge-page">
      <header class="page-head">
        <div class="page-head__top"><span class="kicker">Chapter 03 \u00b7 The forge bench</span><span class="seal" aria-hidden="true">炉</span></div>
        <h1>Forge a five-effect arm</h1>
        <p class="page-head__lead">An Exclusive weapon carries one signature effect plus four Common effects: two innate from the forge roll and two smelted in afterward. Pick the arm, roll the pool, and save the build for your next march.</p>
      </header>
      <div class="forge">
        <div class="forge__steps">
          <section class="step" aria-labelledby="fstep1">
            <div class="step__head"><span class="step__no">1</span><h2 id="fstep1">Choose the signature</h2><span class="kicker">26 arms \u00b7 Lv.10 Smithy</span></div>
            <p>The Exclusive effect is locked in. Everything below it is what you forge around it.</p>
            <label class="sr-only" for="forge-weapon">Exclusive weapon</label>
            <select id="forge-weapon" class="select">${weaponOptions(f.weapon)}</select>
            <div id="forge-sig"></div>
          </section>

          <section class="step" aria-labelledby="fstep2">
            <div class="step__head"><span class="step__no">2</span><h2 id="fstep2">Forge roll &amp; smelt</h2><span class="kicker">4 slots \u00b7 2 + 2</span></div>
            <p>In every battle 8 random Common effects are on offer and 2 become innate. Roll for a pool of 8, or browse all 42. Smelting then adds any 2 more.</p>
            <div class="seg" role="group" aria-label="Choose which slot to fill">
              <button type="button" data-target="innate" aria-pressed="true">Innate <small></small></button>
              <button type="button" data-target="smelt" aria-pressed="false">Smelted <small></small></button>
            </div>
            <div class="fslots" id="forge-slots"></div>
            <hr class="rule">
            <div class="pool-toolbar">
              <button type="button" class="btn btn--sm" data-roll>Roll 8 effects</button>
              <button type="button" class="btn btn--ghost btn--sm" data-builds>Best builds</button>
              <button type="button" class="chip" data-showall hidden>Show all 42</button>
              <label class="sr-only" for="forge-filter">Filter common effects</label>
              <input id="forge-filter" class="field" type="search" placeholder="Filter common effects" value="${esc(f.filter)}" autocomplete="off" spellcheck="false">
            </div>
            <p class="pool__note" id="forge-poolnote"></p>
            <div class="pool" id="forge-pool"></div>
          </section>
        </div>
        <aside class="forge__side">
          <div id="forge-card"></div>
          <div id="forge-advisor"></div>
          <div id="forge-saved"></div>
        </aside>
      </div>

      <dialog id="builds-dialog" class="builds" aria-labelledby="builds-title">
        <div class="builds__head">
          <div>
            <span class="kicker">Quartermaster\u2019s book</span>
            <h2 id="builds-title">Best builds</h2>
          </div>
          <button type="button" class="settings__close" data-builds-close aria-label="Close best builds">\u2715</button>
        </div>
        <p class="builds__lead">Complete loadouts, one click each \u2014 the arm\u2019s own three roads, one per playstyle. Load the road that matches the job this arm does.</p>
        <div class="builds__body" id="builds-body"></div>
        <div class="builds__foot">
          <p class="builds__status" id="builds-status" aria-live="polite"></p>
          <button type="button" class="btn btn--sm" data-builds-close>Done</button>
        </div>
      </dialog>
    </div>`;
}

/* ---------- pieces ---------- */
function sigPreview(w) {
  if (!w) return `<p class="pool__note">Pick an arm above to read its signature effect here.</p>`;
  return `
    <div class="loadcard__sig" style="margin:14px 0 0">
      <b>Signature \u00b7 ${esc(w.fxName)} <span class="tag tag--ghost" style="margin-left:6px">${esc(w.cls)}</span></b>
      <p>${fmt(cap(w.effect))}</p>
      ${weaponRead(w.name)}
    </div>`;
}

/* inline stat editor for investment items sitting on the bench */
function forgePotHtml(name) {
  const def = POTENTIAL[name];
  const st = potState[name];
  if (!def || !st) return '';
  const step = (key, label, text) => `
    <span class="fpot__part">
      <button type="button" class="fpot__btn" data-pot="${esc(name)}:${key}:-1" aria-label="Reduce ${esc(label)}">\u2212</button>
      <b>${text}</b>
      <button type="button" class="fpot__btn" data-pot="${esc(name)}:${key}:1" aria-label="Add ${esc(label)}">+</button>
    </span>`;
  if (def.seasonal) {
    const s = seasonTotals(name);
    const isHp = s.route === 'hp';
    return `<div class="fpot">
        ${def.routes.map((r) => `<button type="button" class="fpot__rt${s.route === r.key ? ' is-on' : ''}" data-potroute="${esc(name)}:${r.key}" aria-pressed="${s.route === r.key}">${r.key === 'hp' ? 'HP' : 'ATK'}</button>`).join('')}
        ${step('level', 'unit level', 'Lv.' + s.level)}
        ${step('seasons', 'seasons', s.seasons + '/4')}
        <span class="fpot__out">+${s.chosen} ${isHp ? 'HP' : 'ATK'} so far</span>
      </div>`;
  }
  const used = potUsed(name);
  return `<div class="fpot">
      ${def.parts.map((p) => step(p.key, p.label, '+' + (st[p.key] || 0) + p.unit)).join('')}
      <span class="fpot__out">${used}/${def.cap} recasts</span>
    </div>`;
}

function slotsHtml(f) {
  const slot = (list, n, kind) => {
    const label = kind === 'gold' ? `Innate ${n + 1}` : `Smelted ${n + 1}`;
    const name = list[n];
    if (!name) {
      return `<div class="fslot fslot--${kind}"><span class="fslot__k">${label}</span><span class="fslot__empty">${kind === 'gold' ? 'Pick from the forge pool' : 'Smelt any Common effect'}</span></div>`;
    }
    const it = byName(name);
    return `<div class="fslot fslot--${kind}">
        <span class="fslot__k">${label}</span>
        <strong>${esc(name)}</strong>
        <small>${esc(it ? it.effect : '')}</small>
        ${POTENTIAL[name] ? forgePotHtml(name) : ''}
        <button type="button" class="fslot__x" data-remove="${kind === 'gold' ? 'innate' : 'smelt'}:${n}" aria-label="Remove ${esc(name)} from ${label}">\u00d7</button>
      </div>`;
  };
  return slot(f.innates, 0, 'gold') + slot(f.innates, 1, 'gold') + slot(f.smelts, 0, 'jade') + slot(f.smelts, 1, 'jade');
}

function poolData(f) {
  const all = allCommon();
  const rolled = f.pool8 && f.target === 'innate';
  let items = rolled ? f.pool8.map(byName).filter(Boolean) : all;
  const q = f.filter.trim().toLowerCase();
  if (q) items = items.filter((it) => [it.name, it.effect, ...(it.list || [])].some((s) => s && s.toLowerCase().includes(q)));
  return { items, rolled };
}

function poolHtml(f, rolled) {
  const card = (it) => {
    const loc = f.innates.includes(it.name) ? 'innate' : f.smelts.includes(it.name) ? 'smelt' : null;
    const idx = loc ? (loc === 'innate' ? f.innates : f.smelts).indexOf(it.name) : -1;
    const cls = loc === 'innate' ? ' is-innate' : loc === 'smelt' ? ' is-smelt' : '';
    const stat = it.atk ? `ATK ${it.atk}` : `HP ${it.hp}`;
    /* fit-check: the Quartermaster's grade for this effect on the selected arm */
    const fit = f.weapon ? gradeForArm(it.name, f.weapon) : null;
    const fitChip = fit ? `<span class="pool__grade axis__grade axis__grade--${fit.cls}" title="Fit on ${esc(f.weapon)}: ${fit.letter} \u00b7 ${fit.axis} (${fit.score}/10)">${fit.letter}</span>` : '';
    return `<button type="button" class="pool__item pool__item--${effectCategory(it.name)}${cls}" data-add="${esc(it.name)}" aria-pressed="${loc !== null}">
        ${loc ? `<span class="pool__badge">${loc === 'innate' ? 'INNATE' : 'SMELT'} ${idx + 1}</span>` : ''}
        <h4>${esc(it.name)} ${fitChip}<small>Lv.${it.lv} \u00b7 ${esc(stat)}</small></h4>
        ${effectTagChips(it.name)}
        <span class="pool__fx">${esc(it.effect)}${it.list ? ' ' + esc(it.list.join(' ')) : ''}</span>
      </button>`;
  };
  const groups = [['dmg', 'For damage', 'kill pressure \u00b7 crit \u00b7 true damage \u00b7 AoE \u00b7 anti-tank \u00b7 tempo'],
    ['sur', 'For survival', 'armor \u00b7 dodge \u00b7 shields \u00b7 healing \u00b7 control']].map(([cat, label, hint]) => {
    const list = poolData(f).items.filter((it) => effectCategory(it.name) === cat);
    if (!list.length) return '';
    return `<h4 class="pool__group"><span class="pool__dot pool__dot--${cat}" aria-hidden="true"></span>${label} <small>${list.length} \u00b7 ${hint}</small></h4>${list.map(card).join('')}`;
  }).join('');
  return groups || '<p class="muted">No Common effect matches that filter.</p>';
}

function poolNote(f, rolled) {
  if (rolled) return `<b>Forge roll:</b> 8 effects on offer, filed under Damage and Survival. Innate picks come from this roll \u2014 smelted picks can be any of the 42.`;
  if (f.pool8 && f.target === 'smelt') return `<b>Smelting:</b> pick from all 42 Common effects, split Damage / Survival. Switch back to Innate to see the 8 rolled.`;
  return `<b>All 42 Common effects.</b> Filed under Damage and Survival \u2014 roll 8 to see what one forge would offer, or pick freely.`;
}

function loadcardHtml(f) {
  const w = findExclusive(f.weapon);
  if (!w) {
    return `<div class="loadcard">
        <span class="kicker">Loadout</span>
        <h2 style="margin-top:8px;font-size:1.45rem">No arm selected</h2>
        <p class="muted" style="margin-top:8px">Step 1 picks the Exclusive weapon whose signature effect anchors the build. Its five slots will appear here.</p>
      </div>`;
  }
  const picks = [...f.innates, ...f.smelts];
  const slots = [['Innate 1', f.innates[0]], ['Innate 2', f.innates[1]], ['Smelted 1', f.smelts[0]], ['Smelted 2', f.smelts[1]]];
  const rows = slots.map(([label, name]) => {
    if (!name) return `<li class="is-empty">${label} \u2014 open slot</li>`;
    const it = byName(name);
    return `<li><b>${esc(name)} <span class="tag tag--ghost" style="vertical-align:middle">${label}</span></b>${fmt(it ? it.effect : '')}${it && it.list ? `<span class="muted"> ${fmt(it.list.join(' / '))}</span>` : ''}</li>`;
  }).join('');
  return `<div class="loadcard">
      <div class="loadcard__top">
        <div class="loadcard__art">${itemPic(w)}</div>
        <div>
          <span class="kicker">Loadout \u00b7 ${1 + picks.length}/5 effects</span>
          <h2>${esc(w.name)}</h2>
          <p class="loadcard__cls">${esc(w.cls)} \u00b7 Exclusive arm</p>
        </div>
      </div>
      <div class="loadcard__sig"><b>Signature \u00b7 ${esc(w.fxName)}</b><p>${fmt(cap(w.effect))}</p></div>
      <ol class="loadcard__list">${rows}</ol>
      <div class="loadcard__stats">
        ${w.hp ? `<span class="stat"><b>HP</b><span>${fmt(w.hp)}</span></span>` : ''}
        ${w.atk ? `<span class="stat"><b>ATK</b><span>${fmt(w.atk)}</span></span>` : ''}
        <span class="stat"><b>SMITHY</b><span>Lv.10</span></span>
      </div>
      <div class="loadcard__actions">
        <button type="button" class="btn btn--sm" data-save>Save loadout</button>
        <button type="button" class="btn btn--ghost btn--sm" data-share>Copy link</button>
        <button type="button" class="btn btn--dark btn--sm" data-clear>Clear bench</button>
      </div>
    </div>`;
}

function savedHtml() {
  const list = state.loadouts;
  const rows = list.length ? list.map((l) => {
    const fx = [...(l.innate || []), ...(l.smelt || [])];
    return `<div class="saved__row">
        <div><b>${esc(l.weapon)}</b><small>${fx.length ? esc(fx.join(' \u00b7 ')) : 'No Common effects yet'}</small></div>
        <button type="button" class="chip" data-load-id="${esc(l.id)}">Load</button>
        <button type="button" class="chip" data-del-id="${esc(l.id)}" aria-label="Delete saved loadout for ${esc(l.weapon)}">\u00d7</button>
      </div>`;
  }).join('') : '<p class="muted" style="margin:0">Nothing saved yet. Finish a build and hit <b>Save loadout</b> \u2014 it stays in this browser.</p>';
  return `<div class="saved">
      <h3>Saved loadouts <span class="count">${list.length ? `\u00b7 ${list.length}` : ''}</span></h3>
      <p>Kept on this device for your next march.</p>
      ${rows}
    </div>`;
}

/* ---------- painting & events ---------- */
/* keep the address bar shareable without triggering a hashchange re-route */
function syncForgeHash() {
  try { history.replaceState(null, '', forgeShareHash()); } catch { /* sandboxed */ }
}

function paintForge(page) {
  const f = state.forge;
  syncForgeHash();
  const select = page.querySelector('#forge-weapon');
  if (select && select.value !== (f.weapon || '')) select.value = f.weapon || '';
  page.querySelector('#forge-sig').innerHTML = sigPreview(findExclusive(f.weapon));
  page.querySelector('#forge-slots').innerHTML = slotsHtml(f);
  page.querySelectorAll('[data-target]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.target === f.target));
    const small = b.querySelector('small');
    if (small) small.textContent = b.dataset.target === 'innate' ? `${f.innates.length}/${MAX}` : `${f.smelts.length}/${MAX}`;
  });
  const { rolled } = poolData(f);
  page.querySelector('#forge-pool').innerHTML = poolHtml(f, rolled);
  page.querySelector('#forge-poolnote').innerHTML = poolNote(f, rolled);
  const showAll = page.querySelector('[data-showall]');
  showAll.hidden = !(f.pool8 && f.target === 'innate');
  page.querySelector('[data-roll]').textContent = f.pool8 ? 'Re-roll 8 effects' : 'Roll 8 effects';
  page.querySelector('#forge-card').innerHTML = loadcardHtml(f);
  page.querySelector('#forge-advisor').innerHTML = advisorHtml(f);
  page.querySelector('#forge-saved').innerHTML = savedHtml();
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

function randomPool() {
  const names = allCommon().map((i) => i.name);
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const pick = new Set(names.slice(0, 8));
  return allCommon().filter((i) => pick.has(i.name)).map((i) => i.name);
}

export function initForge(root) {
  const page = root.querySelector('#forge-page');
  if (!page) return;
  paintForge(page);

  /* ---------- Best builds dialog ---------- */
  const buildsDlg = page.querySelector('#builds-dialog');
  const buildsBody = page.querySelector('#builds-body');
  const buildsStatus = page.querySelector('#builds-status');
  const buildsBtn = page.querySelector('[data-builds]');

  const openBuilds = () => {
    if (!buildsDlg || !buildsBody) return;
    buildsBody.innerHTML = buildsHtml(state.forge);
    buildsStatus.textContent = '';
    if (typeof buildsDlg.showModal === 'function') {
      if (!buildsDlg.open) buildsDlg.showModal();
    } else {
      buildsDlg.setAttribute('open', '');
    }
    document.body.classList.add('builds-open');
  };

  const closeBuilds = () => {
    if (!buildsDlg) return;
    if (typeof buildsDlg.close === 'function' && buildsDlg.open) buildsDlg.close();
    else buildsDlg.removeAttribute('open');
    document.body.classList.remove('builds-open');
    if (buildsBtn) buildsBtn.focus({ preventScroll: true });
  };

  if (buildsDlg) {
    buildsDlg.addEventListener('close', () => {
      document.body.classList.remove('builds-open');
      if (buildsBtn) buildsBtn.focus({ preventScroll: true });
    });
    buildsDlg.addEventListener('click', (e) => {
      if (e.target === buildsDlg) closeBuilds(); /* backdrop click */
    });
  }

  page.addEventListener('change', (e) => {
    if (e.target.id !== 'forge-weapon') return;
    state.forge.weapon = e.target.value || null;
    paintForge(page);
  });

  page.addEventListener('input', (e) => {
    if (e.target.id !== 'forge-filter') return;
    state.forge.filter = e.target.value;
    paintForge(page);
  });

  page.addEventListener('click', async (e) => {
    const f = state.forge;
    const t = e.target.closest('[data-target],[data-roll],[data-showall],[data-add],[data-remove],[data-save],[data-share],[data-clear],[data-load-id],[data-del-id],[data-road],[data-builds],[data-builds-close],[data-preset],[data-pot],[data-potroute]');
    if (!t) return;
    const d = t.dataset;

    if (d.target !== undefined) {
      f.target = d.target;
      paintForge(page);
    } else if (d.roll !== undefined) {
      f.pool8 = randomPool();
      f.target = 'innate';
      const before = f.innates.length;
      f.innates = f.innates.filter((n) => f.pool8.includes(n));
      paintForge(page);
      toast(before !== f.innates.length
        ? 'Rolled 8 effects \u2014 innate picks outside the roll were dropped'
        : 'Rolled 8 effects \u2014 pick 2 innate from the pool');
    } else if (d.showall !== undefined) {
      f.pool8 = null;
      paintForge(page);
    } else if (d.add !== undefined) {
      const name = d.add;
      const target = f.target;
      const mine = target === 'innate' ? f.innates : f.smelts;
      const other = target === 'innate' ? f.smelts : f.innates;
      const at = mine.indexOf(name);
      if (at >= 0) {
        mine.splice(at, 1);
      } else if (other.includes(name)) {
        toast(`${name} is already in the ${target === 'innate' ? 'smelted' : 'innate'} slot`);
        return;
      } else if (mine.length >= MAX) {
        toast(`The ${target === 'innate' ? 'innate' : 'smelted'} slots are full \u2014 remove one first`);
        return;
      } else {
        mine.push(name);
        if (target === 'innate' && mine.length === MAX) {
          f.target = 'smelt';
          toast('Innate pair sealed \u2014 now smelt up to 2 more (or roll again)');
        }
      }
      paintForge(page);
    } else if (d.remove !== undefined) {
      const [kind, n] = d.remove.split(':');
      const arr = kind === 'innate' ? f.innates : f.smelts;
      arr.splice(Number(n), 1);
      f.target = kind;
      paintForge(page);
    } else if (d.save !== undefined) {
      if (!f.weapon) { toast('Pick an Exclusive arm first'); return; }
      state.loadouts.unshift({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        weapon: f.weapon, innate: [...f.innates], smelt: [...f.smelts]
      });
      persistLoadouts();
      paintForge(page);
      toast(`Saved ${f.weapon} loadout`);
    } else if (d.share !== undefined) {
      const link = location.href.split('#')[0] + forgeShareHash();
      const ok = await copyText(link);
      toast(ok ? 'Share link copied to clipboard' : 'Copy failed \u2014 select the address bar to copy the share link');
    } else if (d.clear !== undefined) {
      state.forge = { weapon: f.weapon, innates: [], smelts: [], pool8: null, target: 'innate', filter: '' };
      page.querySelector('#forge-filter').value = '';
      paintForge(page);
      toast('Bench cleared');
    } else if (d.road !== undefined) {
      const path = roadFor(f.weapon, d.road);
      if (!path) { toast('No road on file for this arm'); return; }
      f.innates = path.fx.slice(0, MAX);
      f.smelts = path.fx.slice(MAX);
      f.pool8 = null;
      f.target = 'smelt';
      page.querySelector('#forge-filter').value = '';
      paintForge(page);
      toast(`Forged the ${path.name} road for ${f.weapon}`);
    } else if (d.potroute !== undefined) {
      /* seasonal item: chosen granted type (rerolls make it a choice) */
      const [name, route] = d.potroute.split(':');
      setPotRoute(name, route);
      page.querySelector('#forge-slots').innerHTML = slotsHtml(f);
      page.querySelector('#forge-advisor').innerHTML = advisorHtml(f);
      /* the Time Flag files under Damage or Survival by its route — keep the pool honest */
      const { rolled } = poolData(f);
      page.querySelector('#forge-pool').innerHTML = poolHtml(f, rolled);
      page.querySelector('#forge-poolnote').innerHTML = poolNote(f, rolled);
    } else if (d.pot !== undefined) {
      /* investment item stats edited on the slot: re-paint slots + verdict only */
      const [name, key, delta] = d.pot.split(':');
      bumpPot(name, key, Number(delta));
      page.querySelector('#forge-slots').innerHTML = slotsHtml(f);
      page.querySelector('#forge-advisor').innerHTML = advisorHtml(f);
    } else if (d.builds !== undefined) {
      openBuilds();
    } else if (d.buildsClose !== undefined) {
      closeBuilds();
    } else if (d.preset !== undefined) {
      const p = presetFor(f.weapon, d.preset);
      if (!p) { if (buildsStatus) buildsStatus.textContent = 'That build is not on file.'; return; }
      f.innates = p.fx.slice(0, MAX);
      f.smelts = p.fx.slice(MAX);
      f.pool8 = null;
      f.target = 'smelt';
      page.querySelector('#forge-filter').value = '';
      paintForge(page);
      closeBuilds();
      toast(`Loaded ${p.name} for ${f.weapon || 'the bench'}`);
    } else if (d.loadId !== undefined) {
      const item = state.loadouts.find((l) => l.id === d.loadId);
      if (!item) return;
      const valid = new Set(allCommon().map((i) => i.name));
      state.forge = {
        weapon: findExclusive(item.weapon) ? item.weapon : null,
        innates: (item.innate || []).filter((n) => valid.has(n)).slice(0, MAX),
        smelts: (item.smelt || []).filter((n) => valid.has(n)).slice(0, MAX),
        pool8: null, target: 'innate', filter: ''
      };
      page.querySelector('#forge-filter').value = '';
      paintForge(page);
      toast(`Loaded ${item.weapon}`);
    } else if (d.delId !== undefined) {
      state.loadouts = state.loadouts.filter((l) => l.id !== d.delId);
      persistLoadouts();
      paintForge(page);
      toast('Saved loadout removed');
    }
  });
}
