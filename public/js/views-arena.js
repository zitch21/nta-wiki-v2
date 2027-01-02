/* views-arena.js · Battle Arena — the full 11×11 field view with live
   marching tokens, attack flashes, strike lines and floating statuses.
   Supports 1v1, 2v2 and 3v3 team battles (ally effects live).
   Phase 1 extras: pause/resume, keyboard controls, win-rate series,
   share links, damage-source breakdown, copy summary. */
import { db, state, esc, toast, troopPic, findTroop, findExclusive, allCommon } from './core.js?v=3.1.12';
import { simulateTeamBattle, simulateTeamSeries, battleSideHtml, battleSetupHtml, applyBattleChange, battleDefaults } from './battle.js?v=3.1.12';

/* must match the CSS: .arena__board cells (fluid — positions come from tile offsets) */
const R = (n) => Math.max(0, Math.round(n));
const CATS = [['basic', 'Basic'], ['crit', 'Crit'], ['true', 'True'], ['poison', 'Poison'], ['burn', 'Burn'], ['bleed', 'Bleed'], ['thorns', 'Thorns'], ['proc', 'Procs'], ['lamellar', 'Lamellar']];

/* ---------- state: { mode: 1|2|3, roll: 'low'|'avg'|'max', a: [side, side, side], b: [side, side, side] } ---------- */
let btState = null;
let autoRun = false;

const blankSide = (troopId) => ({ troop: troopId, exclusive: '', effects: ['', '', '', ''], stacks: 0 });
function teamDefaults() {
  const base = battleDefaults();
  const ids = db.troops.troops.map((t) => t.id);
  const next = (id) => ids[(ids.indexOf(id) + 1) % ids.length] || ids[0];
  const a1 = next(base.a.troop), a2 = next(a1);
  const b1 = next(base.b.troop), b2 = next(b1);
  return {
    mode: 1,
    roll: 'avg',
    a: [base.a, blankSide(a1), blankSide(a2)],
    b: [base.b, blankSide(b1), blankSide(b2)]
  };
}

/* ---------- share links: #/arena?m=3&roll=low|max&a=…&ax=…&af=…&as=…&a2=…&a3=…&b=…&b3=… (roll omitted for Average) ---------- */
export function applyArenaParams(params) {
  if (!params || !(params.has('a') || params.has('b'))) return;
  if (!btState) btState = teamDefaults();
  const m = Number(params.get('m'));
  btState.mode = m === 2 || m === 3 ? m : 1;
  const r = params.get('roll');
  btState.roll = r === 'low' || r === 'max' ? r : 'avg';
  const validFx = (v) => allCommon().some((i) => i.name === v) ? v : '';
  const read = (key, xk, fk, sk, idx) => {
    const s = btState[key][idx];
    const suf = idx === 0 ? '' : String(idx + 1);
    if (params.has(key + suf)) {
      const t = findTroop(params.get(key + suf));
      if (t) s.troop = t.id;
      /* a link fully describes this fighter: missing gear means empty slots */
      s.exclusive = ''; s.effects = ['', '', '', '']; s.stacks = 0;
    }
    const xName = params.get(xk + suf);
    if (xName !== null && xName !== undefined && params.has(xk + suf)) {
      const ex = findExclusive(xName);
      const t = findTroop(s.troop);
      s.exclusive = ex && t && ex.cls === t.name ? ex.name : '';
    }
    if (params.has(fk + suf)) {
      const names = (params.get(fk + suf) || '').split(',').map((x) => x.trim());
      s.effects = [0, 1, 2, 3].map((i) => validFx(names[i] || ''));
    }
    if (params.has(sk + suf)) s.stacks = Math.max(0, Math.min(100, Number(params.get(sk + suf)) || 0));
  };
  for (let idx = 0; idx < 3; idx++) {
    read('a', 'ax', 'af', 'as', idx);
    read('b', 'bx', 'bf', 'bs', idx);
  }
  autoRun = true;
}

export function arenaHash() {
  const enc = encodeURIComponent;
  const parts = [];
  if (btState.mode > 1) parts.push('m=' + btState.mode);
  if (btState.roll === 'low' || btState.roll === 'max') parts.push('roll=' + btState.roll);
  const unit = (key, xk, fk, sk, s, idx) => {
    const suf = idx === 0 ? '' : String(idx + 1);
    parts.push(`${key}${suf}=${enc(s.troop)}`);
    if (s.exclusive) parts.push(`${xk}${suf}=${enc(s.exclusive)}`);
    if (s.effects.some(Boolean)) parts.push(`${fk}${suf}=${s.effects.map((x) => enc(x || '')).join(',')}`);
    if (s.stacks) parts.push(`${sk}${suf}=${s.stacks}`);
  };
  for (const key of ['a', 'b']) {
    const xk = key === 'a' ? 'ax' : 'bx', fk = key === 'a' ? 'af' : 'bf', sk = key === 'a' ? 'as' : 'bs';
    for (let idx = 0; idx < btState.mode; idx++) unit(key, xk, fk, sk, btState[key][idx], idx);
  }
  return `#/arena${parts.length ? '?' + parts.join('&') : ''}`;
}

/* ---------- view ---------- */
export function viewArena() {
  document.title = 'Battle Arena \u00b7 NTA Wiki Field Codex';
  return `
    <div id="arena-page">
      <header class="page-head">
        <div class="page-head__top"><span class="kicker">Chapter 05 \u00b7 The battle arena</span><span class="seal" aria-hidden="true">战</span></div>
        <h1>Battle arena</h1>
        <p class="page-head__lead">The full field, tile by tile: equip your fighters, place them on opposite edges of the 11\u00d711 board and watch them march, flank the deadlock flag, burn rage and trade blows \u2014 1v1 duels, 2v2 pairs or 3v3 team battles with ally effects live. Space pauses, R re-runs, S skips, \u2190/\u2192 set the speed.</p>
      </header>
      <div id="arena-root"></div>
    </div>`;
}

/* ---------- setup ---------- */
function setupHtml(bt) {
  const mode = bt.mode;
  const rollMode = bt.roll === 'low' || bt.roll === 'max' ? bt.roll : 'avg';
  const panel = (key, idx) => battleSideHtml(key, { [key]: bt[key[0]][idx] }, mode === 1, rollMode);
  const teamCol = (key) => mode === 1 ? panel(key + '0', 0)
    : `<div class="bt__teamcol">${Array.from({ length: mode }, (_, idx) => panel(key + idx, idx)).join('')}</div>`;
  return `<div class="bt__mode">
      <span class="kicker">Battle size</span>
      <span class="bt__speed">
        <button type="button" class="chip" data-ar-mode="1" aria-pressed="${mode === 1}">1v1 duel</button>
        <button type="button" class="chip" data-ar-mode="2" aria-pressed="${mode === 2}">2v2 team battle</button>
        <button type="button" class="chip" data-ar-mode="3" aria-pressed="${mode === 3}">3v3 team battle</button>
      </span>
    </div>
    <div class="bt__mode">
      <span class="kicker">Equipment rolls</span>
      <span class="bt__speed">
        <button type="button" class="chip" data-ar-roll="low" aria-pressed="${rollMode === 'low'}">Low</button>
        <button type="button" class="chip" data-ar-roll="avg" aria-pressed="${rollMode === 'avg'}">Average</button>
        <button type="button" class="chip" data-ar-roll="max" aria-pressed="${rollMode === 'max'}">Max</button>
      </span>
      <span class="muted small">${rollMode === 'low' ? 'lowest rolls on every item' : rollMode === 'max' ? 'highest rolls on every item' : 'midpoint rolls (default)'}</span>
    </div>
    <div class="bt__grid ${mode > 1 ? 'bt__grid--team' : ''}">
      ${teamCol('a')}
      <div class="bt__vs" aria-hidden="true">VS</div>
      ${teamCol('b')}
    </div>
    <div class="bt__runrow">
      <button type="button" class="btn" data-bt-run>\u2694 Simulate battle</button>
      <button type="button" class="chip" data-ar-link>Copy link to this matchup</button>
      <span class="muted small">${mode > 1 ? `the Red ${mode === 2 ? 'pair' : 'trio'} acts first, slot by slot, then the Blue ${mode === 2 ? 'pair' : 'trio'} \u00b7 ally effects are live` : 'Red acts first \u00b7 Lv.6 stats, rage bars and actives \u00b7 investment items read your armory calculator settings'}</span>
    </div>`;
}

/* ---------- board pieces ---------- */
function boardHtml() {
  let html = '';
  for (let r = 1; r <= 11; r++) for (let c = 1; c <= 11; c++) {
    const flag = r === 6 && c === 6;
    html += `<button type="button" class="tile${(r + c) % 2 ? ' tile--alt' : ''}${flag ? ' ar-flag' : ''}" data-r="${r}" data-c="${c}" tabindex="-1" aria-hidden="true" aria-label="tile ${r},${c}">${flag ? '旗' : ''}</button>`;
  }
  return html;
}

function tokenHtml(unit, snap, troop) {
  const hpPct = snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0;
  const ragePct = snap.rageMax ? snap.rage / snap.rageMax * 100 : 0;
  return `<div class="tok tok--${unit[0]} tok--${unit}" id="tok-${unit}">
      <div class="tok__body">
        ${troopPic(troop, troop.name)}
        <div class="tok__st" id="tok-st-${unit}"></div>
        <div class="tok__rage"><i style="width:${ragePct}%"></i></div>
        <div class="tok__hp"><i style="width:${hpPct}%"></i></div>
      </div>
    </div>`;
}

function statusChips(snap) {
  return [
    snap.shield ? `<span class="tag tag--jade">SHIELD ${snap.shield}</span>` : '',
    snap.poison ? `<span class="tag tag--ghost">POISON ${snap.poison}</span>` : '',
    snap.burn ? `<span class="tag tag--red">BURN ${snap.burn}${snap.burnIntensity ? `\u00d7${snap.burnIntensity}` : ''}</span>` : '',
    snap.bleed ? `<span class="tag tag--red">BLEED ${snap.bleed}</span>` : '',
    snap.heart ? `<span class="tag tag--red">BURNING HEART ${snap.heart}</span>` : '',
    snap.stun ? `<span class="tag tag--red">STUN ${snap.stun}</span>` : '',
    snap.silence ? `<span class="tag tag--ghost">SIL ${snap.silence}</span>` : '',
    snap.disarm ? `<span class="tag tag--ghost">DISARM ${snap.disarm}</span>` : '',
    snap.stance ? `<span class="tag tag--jade">STANCE ${snap.stance}</span>` : '',
    snap.healCut ? `<span class="tag tag--red">HEAL CUT ${snap.healCut}</span>` : '',
    snap.dodgePct ? `<span class="tag tag--jade">DODGE ${snap.dodgePct}%</span>` : '',
    snap.parry ? `<span class="tag tag--jade">PARRY ${snap.parry}</span>` : '',
    snap.inspire ? `<span class="tag tag--jade">ATK+ ${snap.inspire}</span>` : '',
    snap.block ? `<span class="tag tag--jade">BRACE</span>` : '',
    snap.reload ? `<span class="tag tag--ghost">RELOAD</span>` : ''
  ].filter(Boolean).slice(0, 5).join('');
}

function fighterCardHtml(unit, snap) {
  const team = unit[0];
  const hpPct = snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0;
  const ragePct = snap.rageMax ? snap.rage / snap.rageMax * 100 : 0;
  return `<div class="ar-card ar-card--${team} ar-card--${unit}${snap.hp <= 0 ? ' ar-card--dead' : ''}" data-card="${unit}">
      <b>${esc(snap.name)}</b>
      <div class="ar-card__bar"><i style="width:${hpPct}%"></i></div>
      <small class="ar-card__info">${snap.hp}/${snap.hpMax} HP \u00b7 ATK ${snap.atk} \u00b7 ${snap.rageMax ? `rage ${snap.rage}/${snap.rageMax}` : 'no active'}</small>
      <div class="ar-card__bar ar-card__bar--rage"><i style="width:${ragePct}%"></i></div>
    </div>`;
}

function breakdownHtml(res) {
  const block = (team, label) => {
    const by = res.teams[team].dmgBy;
    const total = res.teams[team].dmg;
    const absorbed = R(res.teams[team].absorbed || 0);
    const rows = CATS.map(([k, catLabel]) => {
      const v = R(by[k] || 0);
      if (!v) return '';
      return `<div class="brk__row"><span>${catLabel}</span><div class="brk__bar"><i style="width:${total ? v / total * 100 : 0}%"></i></div><b>${v}</b></div>`;
    }).join('');
    return `<div class="brk__col brk__col--${team}">
        <b>${esc(label)}</b>
        ${rows || '<p class="muted small" style="margin:4px 0 0">no damage dealt</p>'}
        ${absorbed ? `<div class="brk__row brk__row--absorbed"><span>Shielded</span><div class="brk__bar"></div><b>${absorbed}</b></div>` : ''}
        <p class="brk__total">${R(total)} total damage</p>
      </div>`;
  };
  const redTeam = Object.entries(res.units).filter(([k]) => k[0] === 'a').map(([, u]) => u.name).join(' & ');
  const blueTeam = Object.entries(res.units).filter(([k]) => k[0] === 'b').map(([, u]) => u.name).join(' & ');
  return `<span class="kicker">Damage sources</span>
    <div class="brk__grid">
      ${block('a', `Red — ${redTeam}`)}
      ${block('b', `Blue — ${blueTeam}`)}
    </div>`;
}

function seriesHtml(st, res) {
  const pA = st.a / st.runs * 100, pB = st.b / st.runs * 100, pD = st.draw / st.runs * 100;
  return `<div class="sr-bar" role="img" aria-label="Red ${R(pA)} percent, Blue ${R(pB)} percent${st.draw ? `, draws ${R(pD)} percent` : ''}">
        <i class="sr-a" style="width:${pA}%"></i><i class="sr-b" style="width:${pB}%"></i>
      </div>
      <p><b>Red</b> ${R(pA)}% \u00b7 <b>Blue</b> ${R(pB)}%${st.draw ? ` \u00b7 draws ${R(pD)}%` : ''}</p>
      <p class="muted small">${st.runs} runs \u00b7 avg ${(Math.round(st.rounds / st.runs * 10) / 10)} rounds \u00b7 avg surviving HP ${R(st.hpA / st.runs * 100)}% / ${R(st.hpB / st.runs * 100)}%</p>`;
}

function arenaHtml(res) {
  const unitKeys = Object.keys(res.units);
  const tokens = unitKeys.map((u) => tokenHtml(u, res.units[u], res.fighters[u].troop)).join('');
  const cards = unitKeys.map((u) => fighterCardHtml(u, res.units[u])).join('');
  return `<div class="arena__stage">
      <div class="arena__boardwrap">
        <div class="arena__board" id="arena-board">${boardHtml()}</div>
        <div class="arena__fx" id="arena-fx" aria-hidden="true">${tokens}</div>
      </div>
      <aside class="arena__side">
        <div class="arena__round"><b id="ar-round">\u2014</b><small>round</small><span id="ar-dist" class="muted small">10 tiles apart</span></div>
        ${cards}
        <div class="bt__controls">
          <span class="bt__speed">
            <button type="button" class="chip" data-ar-speed="1" aria-pressed="true">\u00d71</button>
            <button type="button" class="chip" data-ar-speed="2" aria-pressed="false">\u00d72</button>
            <button type="button" class="chip" data-ar-speed="4" aria-pressed="false">\u00d74</button>
          </span>
          <button type="button" class="chip" data-ar-pause aria-pressed="false">\u2016 Pause</button>
          <button type="button" class="chip" data-ar-skip>Skip to end</button>
          <button type="button" class="chip" data-ar-again>Re-run (new rolls)</button>
          <button type="button" class="chip" data-ar-summary>Copy summary</button>
          <button type="button" class="chip" data-ar-link>Copy link</button>
          <button type="button" class="chip" data-ar-setup>New matchup</button>
        </div>
        <div class="ar-series">
          <span class="kicker">Win rate \u00b7 same loadouts, fresh rolls</span>
          <span class="bt__speed">
            <button type="button" class="chip" data-ar-series="20">\u00d720</button>
            <button type="button" class="chip" data-ar-series="50">\u00d750</button>
            <button type="button" class="chip" data-ar-series="100">\u00d7100</button>
          </span>
          <div id="ar-series" class="ar-series__out" aria-live="polite"></div>
        </div>
        <div class="bt-banner" id="ar-banner" hidden></div>
      </aside>
    </div>
    <ol class="bt-log" id="ar-log"></ol>
    <div id="ar-brk" class="brk" hidden></div>`;
}

/* ---------- clipboard ---------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

/* ---------- init + playback ---------- */
let keyRemover = null;
const removeKeys = () => { if (keyRemover) { keyRemover(); keyRemover = null; } };
let stopPlayback = null;
export function stopArena() { if (stopPlayback) stopPlayback(); stopPlayback = null; removeKeys(); }

export function initArena(root) {
  const page = root.querySelector('#arena-page');
  if (!page) return;
  const body = page.querySelector('#arena-root');
  if (!btState) btState = teamDefaults();
  let arCancel = null;
  stopPlayback = () => { if (arCancel) arCancel(); };

  const shareUrl = () => location.href.split('#')[0] + arenaHash();

  const renderSetup = (focusKey) => {
    if (arCancel) arCancel();
    removeKeys();
    autoRun = false;
    body.dataset.phase = 'setup';
    try { history.replaceState(null, '', arenaHash()); } catch { /* sandboxed */ }
    body.innerHTML = setupHtml(btState);
    if (focusKey) {
      const el = body.querySelector(focusKey.startsWith('[') ? focusKey : `[data-bt="${focusKey}"]`);
      if (el) el.focus();
    }
  };

  function start() {
    if (arCancel) arCancel();
    removeKeys();
    const res = simulateTeamBattle(btState.a.slice(0, btState.mode), btState.b.slice(0, btState.mode), btState.roll || 'avg');
    if (!res) { toast('Pick troops first'); return; }
    play(res);
  }

  function play(res) {
    const handle = { t: null };
    arCancel = () => { clearTimeout(handle.t); clearLater(); clearClassTimers(); removeKeys(); arCancel = null; };
    body.dataset.phase = 'battle';
    body.innerHTML = arenaHtml(res);
    const board = body.querySelector('#arena-board');
    const fx = body.querySelector('#arena-fx');
    const log = body.querySelector('#ar-log');
    const banner = body.querySelector('#ar-banner');
    const brk = body.querySelector('#ar-brk');
    const seriesOut = body.querySelector('#ar-series');
    const unitKeys = Object.keys(res.units);
    let i = 0, speed = 1, paused = false, ended = false;
    const animTimers = new Set();
    const later = (fn, ms) => { const id = setTimeout(() => { animTimers.delete(id); fn(); }, ms); animTimers.add(id); return id; };
    const clearLater = () => { for (const id of animTimers) clearTimeout(id); animTimers.clear(); };
    const classTimers = new Map();
    const laterClass = (key, el, cls, ms) => {
      clearTimeout(classTimers.get(key));
      classTimers.set(key, setTimeout(() => { el.classList.remove(cls); classTimers.delete(key); }, ms));
    };
    const clearClassTimers = () => { for (const id of classTimers.values()) clearTimeout(id); classTimers.clear(); };

    /* ---- board helpers: responsive — read positions straight off the tiles, relative to the token layer ---- */
    const fmtDist = (d) => d == null ? '\u2014' : `${d} tile${d === 1 ? '' : 's'} apart`;
    const tileAt = (p) => board.querySelector(`[data-r="${p.r}"][data-c="${p.c}"]`);
    const xy = (p) => {
      const t = tileAt(p);
      if (!t) return null;
      const r = t.getBoundingClientRect();
      const f = fx.getBoundingClientRect();
      return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height };
    };
    const tileXY = (p) => {
      const o = xy(p);
      return o ? `translate(${o.x}px, ${o.y}px)` : '';
    };
    const bfsPath = (from, to) => {
      const key = (p) => p.r + ',' + p.c;
      const prev = { [key(from)]: null };
      const q = [{ r: from.r, c: from.c }];
      for (let i2 = 0; i2 < q.length; i2++) {
        const cur = q[i2];
        if (cur.r === to.r && cur.c === to.c) break;
        for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const np = { r: cur.r + dr, c: cur.c + dc };
          if (np.r < 1 || np.r > 11 || np.c < 1 || np.c > 11) continue;
          if (np.r === 6 && np.c === 6) continue;
          const k = key(np);
          if (k in prev) continue;
          prev[k] = cur;
          q.push(np);
        }
      }
      const out = [];
      let cur = { r: to.r, c: to.c };
      while (cur && !(cur.r === from.r && cur.c === from.c)) {
        out.unshift(cur);
        cur = prev[key(cur)];
      }
      return out;
    };
    const lastPos = {};
    const animGen = {};
    for (const u of unitKeys) { lastPos[u] = { ...res.events[0].pos[u] }; animGen[u] = 0; }
    const walkTok = (unit, ev) => {
      const to = ev.pos[unit];
      const from = lastPos[unit];
      if (from.r === to.r && from.c === to.c) {
        const tok0 = body.querySelector(`#tok-${unit}`);
        if (tok0 && !tok0.style.transform) tok0.style.transform = tileXY(to);
        return;
      }
      const steps = (ev.k === 'move' && ev.unit === unit && Array.isArray(ev.path) && ev.path.length)
        ? ev.path : bfsPath(from, to);
      lastPos[unit] = { ...to };
      const tok = body.querySelector(`#tok-${unit}`);
      if (!tok) return;
      const gen = ++animGen[unit];
      let k = 0;
      const hop = () => {
        if (gen !== animGen[unit]) return;
        if (k >= steps.length) return;
        tok.style.transform = tileXY(steps[k++]);
        if (k < steps.length) later(hop, Math.max(55, 140 / speed));
      };
      hop();
    };
    const paintTok = (unit, ev) => {
      const snap = ev.units[unit];
      walkTok(unit, ev);
      const dead = snap.hp <= 0;
      const st = body.querySelector(`#tok-st-${unit}`);
      if (st) st.innerHTML = dead ? '' : statusChips(snap);
      const tok = body.querySelector(`#tok-${unit}`);
      if (tok) {
        tok.classList.toggle('is-dead', dead);
        const hp = tok.querySelector('.tok__hp i');
        if (hp) hp.style.width = (snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0) + '%';
        const rage = tok.querySelector('.tok__rage i');
        if (rage) rage.style.width = (snap.rageMax ? snap.rage / snap.rageMax * 100 : 0) + '%';
      }
      const card = body.querySelector(`[data-card="${unit}"]`);
      if (card) {
        card.classList.toggle('ar-card--dead', dead);
        const bars = card.querySelectorAll('.ar-card__bar i');
        if (bars[0]) bars[0].style.width = (snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0) + '%';
        if (bars[1]) bars[1].style.width = (snap.rageMax ? snap.rage / snap.rageMax * 100 : 0) + '%';
        const info = card.querySelector('.ar-card__info');
        if (info) info.textContent = `${snap.hp}/${snap.hpMax} HP \u00b7 ATK ${snap.atk} \u00b7 ${snap.rageMax ? `rage ${snap.rage}/${snap.rageMax}` : 'no active'}`;
      }
    };
    const flash = (p, cls) => {
      const tile = board.querySelector(`[data-r="${p.r}"][data-c="${p.c}"]`);
      if (!tile) return;
      tile.classList.remove(cls);
      void tile.offsetWidth;
      tile.classList.add(cls);
      laterClass('tile|' + p.r + ',' + p.c + '|' + cls, tile, cls, 600);
    };
    const strike = (from, to, skill) => {
      const a = xy(from), b2 = xy(to);
      if (!a || !b2) return;
      const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2;
      const x2 = b2.x + b2.w / 2, y2 = b2.y + b2.h / 2;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < a.w) return;
      const el = document.createElement('i');
      el.className = 'strike' + (skill ? ' strike--skill' : '');
      el.style.left = x1 + 'px'; el.style.top = y1 + 'px';
      el.style.width = len + 'px';
      el.style.transform = `rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`;
      fx.appendChild(el);
      later(() => el.remove(), 550);
    };

    /* ---------- action indicators (floating text + token reactions) ---------- */
    const floatText = (units, text, kind, lift) => {
      const list = Array.isArray(units) ? units : [units];
      let n = 0;
      for (const u of list) {
        const p = lastPos[u];
        if (!p) continue;
        const o = xy(p);
        if (!o) continue;
        const el = document.createElement('span');
        el.className = 'flt flt--' + kind;
        el.textContent = text;
        el.style.left = (o.x + o.w / 2 + (list.length > 1 ? (n % 2 ? 1 : -1) * o.w * 0.22 : 0)) + 'px';
        el.style.top = (o.y + o.h * 0.12 - (lift || 0)) + 'px';
        if (n) el.style.animationDelay = (n * 60) + 'ms';
        fx.appendChild(el);
        const kill = later(() => el.remove(), 1100 + n * 60);
        el.addEventListener('animationend', () => { clearTimeout(kill); el.remove(); }, { once: true });
        n++;
      }
    };
    const floatAt = (pos, text, kind, lift) => {
      const o = xy(pos);
      if (!o) return;
      const el = document.createElement('span');
      el.className = 'flt flt--' + kind;
      el.textContent = text;
      el.style.left = (o.x + o.w / 2) + 'px';
      el.style.top = (o.y + o.h * 0.12 - (lift || 0)) + 'px';
      fx.appendChild(el);
      const kill = later(() => el.remove(), 1100);
      el.addEventListener('animationend', () => { clearTimeout(kill); el.remove(); }, { once: true });
    };
    /* dropped Army Flag tokens: the per-event `flags` snapshot is authoritative */
    const flagTokens = new Map(); /* id -> { el, hpMax, pos } */
    const paintFlags = (ev) => {
      const list = Array.isArray(ev.flags) ? ev.flags : [];
      const live = new Set(list.map((x) => x.id));
      for (const [id, ft] of [...flagTokens]) {
        if (!live.has(id)) { ft.el.remove(); flagTokens.delete(id); }
      }
      for (const fl of list) {
        let ft = flagTokens.get(fl.id);
        if (!ft) {
          const el = document.createElement('div');
          el.className = `tok tok--flag tok--flag-${fl.team}`;
          el.id = 'flag-' + fl.id;
          el.dataset.flagId = fl.id;
          el.dataset.team = fl.team;
          el.innerHTML = `<div class="tok__body"><span class="tok__flag" aria-hidden="true">\u65d7</span><div class="tok__hp"><i></i></div></div>`;
          fx.appendChild(el);
          ft = { el, hpMax: fl.hpMax || 0, pos: { r: fl.r, c: fl.c } };
          flagTokens.set(fl.id, ft);
        }
        ft.hpMax = fl.hpMax || ft.hpMax || 1;
        ft.pos = { r: fl.r, c: fl.c };
        ft.el.style.transform = tileXY(ft.pos);
        ft.el.title = `Army Flag (${fl.team === 'a' ? 'Red' : 'Blue'}) \u2014 ${fl.hp}/${fl.hpMax} HP`;
        const bar = ft.el.querySelector('.tok__hp i');
        if (bar) bar.style.width = Math.max(0, Math.min(100, (fl.hp / ft.hpMax) * 100)) + '%';
      }
    };
    const tokEl = (u) => body.querySelector('#tok-' + u);
    const pulse = (u, cls, ms) => {
      const tok = tokEl(u);
      if (!tok) return;
      tok.classList.remove(cls);
      void tok.offsetWidth; /* restart the animation */
      tok.classList.add(cls);
      laterClass(u + '|' + cls, tok, cls, ms);
    };
    const lunge = (by, toPos, ev) => {
      const tok = tokEl(by);
      if (!tok) return;
      const from = ev.pos[by];
      const a = xy(from), b = xy(toPos);
      if (!a || !b) return;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) return;
      const reach = Math.min(a.w * 0.4, len * 0.55);
      tok.style.setProperty('--lx', ((dx / len) * reach).toFixed(1) + 'px');
      tok.style.setProperty('--ly', ((dy / len) * reach).toFixed(1) + 'px');
      pulse(by, 'is-lunge', 300);
    };
    /* ---- skill motion helpers ---- */
    const tileMid = (pos) => { const o = xy(pos); return o ? { x: o.x + o.w / 2, y: o.y + o.h / 2, w: o.w } : null; };
    /* projectile from one tile centre to another (arrow / bolt / poison / fire / spear / axe) */
    const projFx = (fromPos, toPos, kind) => {
      const a = tileMid(fromPos), b = tileMid(toPos);
      if (!a || !b) return;
      const el = document.createElement('span');
      el.className = 'proj proj--' + kind;
      el.style.left = a.x + 'px'; el.style.top = a.y + 'px';
      el.style.setProperty('--dx', (b.x - a.x).toFixed(1) + 'px');
      el.style.setProperty('--dy', (b.y - a.y).toFixed(1) + 'px');
      el.style.setProperty('--ang', (Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI).toFixed(1) + 'deg');
      fx.appendChild(el);
      later(() => el.remove(), 360);
    };
    /* melee slash arc on the target tile */
    const slashFx = (pos, skill) => {
      const o = xy(pos); if (!o) return;
      const el = document.createElement('span');
      el.className = 'slashfx' + (skill ? ' slashfx--skill' : '');
      el.style.left = (o.x + o.w * 0.5) + 'px';
      el.style.top = (o.y + o.h * 0.5) + 'px';
      el.style.setProperty('--sw', (o.w * 0.9).toFixed(1) + 'px');
      fx.appendChild(el);
      later(() => el.remove(), 360);
    };
    /* expanding ring centred on a tile (Whirlwind / Earthshaker / Sweep / Dance) */
    const ringFx = (pos, radius, cls) => {
      const a = tileMid(pos); if (!a) return;
      const size = a.w * (2 * radius + 1) * 0.92;
      const el = document.createElement('span');
      el.className = 'ringfx' + (cls ? ' ' + cls : '');
      el.style.left = a.x + 'px'; el.style.top = a.y + 'px';
      el.style.width = size.toFixed(1) + 'px'; el.style.height = size.toFixed(1) + 'px';
      el.style.marginLeft = (-size / 2).toFixed(1) + 'px'; el.style.marginTop = (-size / 2).toFixed(1) + 'px';
      fx.appendChild(el);
      later(() => el.remove(), 520);
    };
    const RING_RADIUS = { Whirlwind: 2, Earthshaker: 2, Sweep: 3, 'Unbridled Dance': 2 };
    const PROJ_MOTION = { arrow: true, bolt: true, poison: true, fire: true, spear: true, axe: true };
    const applyFx = (ev) => {
      const f = ev.fx;
      if (!f) return;
      const by = f.by || null;
      const onList = Array.isArray(f.on) ? f.on : (f.on ? [f.on] : []);
      switch (f.type) {
        case 'hit': {
          const motion = f.motion || 'slash';
          if (by) flash(ev.pos[by], 'tile--cast');
          if (PROJ_MOTION[motion] && by && f.on) projFx(ev.pos[by], ev.pos[f.on], motion, 0);
          else if (motion === 'ring' || motion === 'spin') {
            if (f.shout || !f.skill) {
              ringFx(ev.pos[by], RING_RADIUS[f.skill] || 2, motion === 'spin' ? 'ringfx--spin' : '');
              if (motion === 'spin') pulse(by, 'is-spin', 420);
            }
            if (by && f.on) strike(ev.pos[by], ev.pos[f.on], true);
          } else if (motion === 'dash') {
            if (by && f.on) { strike(ev.pos[by], ev.pos[f.on], true); lunge(by, ev.pos[f.on], ev); }
          } else {
            /* melee slash / thrust */
            if (by && f.on) { lunge(by, ev.pos[f.on], ev); strike(ev.pos[by], ev.pos[f.on], !!f.skill); }
            if (f.on) slashFx(ev.pos[f.on], !!f.skill);
          }
          for (const u of onList) {
            const p = ev.pos[u];
            if (p) flash(p, 'tile--impact');
            pulse(u, 'is-struck', 240);
          }
          if (f.shout && by) floatText(by, String(f.shout).toUpperCase() + '!', 'skill', 30);
          if (f.dmg > 0) floatText(f.on, (f.crit ? 'CRIT ' : '') + '\u2212' + f.dmg, f.crit ? 'crit' : (f.skill ? 'skilldmg' : 'dmg'), f.shout ? 6 : 0);
          if (f.absorbed > 0) floatText(f.on, '\u2212' + f.absorbed + ' SHIELDED', 'shield', f.dmg > 0 ? 20 : 0);
          if (f.killed) later(() => floatText(f.on, 'KO', 'ko'), 140);
          break;
        }
        case 'dodge': {
          if (by && f.on) lunge(by, ev.pos[f.on], ev);
          pulse(f.on, 'is-dodge', 320);
          floatText(f.on, 'DODGE!', 'dodge');
          break;
        }
        case 'parry': {
          if (by && f.on) lunge(by, ev.pos[f.on], ev);
          pulse(f.on, 'is-dodge', 300);
          floatText(f.on, 'PARRY!', 'parry');
          break;
        }
        case 'block': {
          if (by && f.on) lunge(by, ev.pos[f.on], ev);
          pulse(f.on, 'is-struck', 240);
          floatText(f.on, 'BLOCK!', 'block');
          break;
        }
        case 'guard': {
          pulse(f.on, 'is-struck', 240);
          floatText(f.on, 'GUARDED', 'guard');
          break;
        }
        case 'exec': {
          if (by && f.on) { lunge(by, ev.pos[f.on], ev); strike(ev.pos[by], ev.pos[f.on], true); }
          pulse(f.on, 'is-struck', 300);
          floatText(f.on, 'EXECUTED!', 'ko');
          break;
        }
        case 'heal': {
          pulse(onList[0], 'is-healed', 400);
          floatText(f.on, '+' + f.amt, 'heal');
          break;
        }
        case 'dot': {
          const kind = { POISON: 'dotpoison', BURN: 'dotburn', BLEED: 'dotbleed', SCORCH: 'dotburn', THORNS: 'dotthorn' }[f.label] || 'dot';
          for (const u of onList) {
            const p = ev.pos[u];
            if (p) flash(p, 'tile--impact');
            pulse(u, 'is-struck', 220);
          }
          const groups = Array.isArray(f.groups) && f.groups.length ? f.groups : [{ on: f.on, amt: f.amt }];
          for (const g of groups) floatText(g.on, `${f.label} \u2212${g.amt}`, kind);
          break;
        }
        case 'status': {
          for (const u of onList) pulse(u, 'is-struck', 240);
          floatText(f.on, f.label, 'status', 4);
          break;
        }
        case 'buff': {
          for (const u of onList) pulse(u, 'is-buffed', 500);
          floatText(f.on, f.label, 'buff', 4);
          break;
        }
        case 'shield': {
          for (const u of onList) pulse(u, 'is-buffed', 500);
          floatText(f.on, f.amt ? `+${f.amt} SHIELD` : (f.label || 'SHIELD'), 'shield', 4);
          break;
        }
        case 'flagdrop': {
          const p = f.flag;
          flash(p, 'tile--impact');
          floatAt(p, 'ARMY FLAG', 'status', 6);
          break;
        }
        case 'flaghit': {
          flash(f.pos, 'tile--impact');
          floatAt(f.pos, f.killed ? 'FLAG DESTROYED' : '\u22121 FLAG', f.killed ? 'ko' : 'dmg', 6);
          break;
        }
        case 'flagbreak': {
          flash(f.pos, 'tile--impact');
          floatAt(f.pos, 'FLAG DOWN', 'ko', 26);
          break;
        }
        default: {
          if (f.label) floatText(f.on || f.by, f.label, 'status', 4);
        }
      }
    };
    const line = (ev) => {
      const li = document.createElement('li');
      li.className = `bt-log__item bt-log__item--${ev.side || 'n'} k-${ev.k}`;
      li.innerHTML = `<span class="bt-log__r">${ev.r || '\u2022'}</span> ${esc(ev.text)}`;
      log.appendChild(li);
      log.scrollTop = log.scrollHeight;
    };
    const showBanner = () => {
      const w = res.winner;
      banner.hidden = false;
      banner.className = `bt-banner bt-banner--${w}`;
      banner.innerHTML = w === 'draw'
        ? `<b>DRAW</b> \u00b7 ${res.rounds} rounds \u00b7 red ${res.teams.a.dmg} vs blue ${res.teams.b.dmg} damage`
        : `<b>${w === 'a' ? 'RED' : 'BLUE'} WINS</b> \u00b7 ${res.rounds} rounds \u00b7 survivors: ${esc(res.survivors.join(', '))} \u00b7 ${res.teams.a.dmg} vs ${res.teams.b.dmg} damage dealt`;
    };
    const showBreakdown = () => { brk.innerHTML = breakdownHtml(res); brk.hidden = false; };

    /* ---- pause / resume ---- */
    const pauseBtn = body.querySelector('[data-ar-pause]');
    const setPauseBtn = () => {
      pauseBtn.textContent = paused ? '\u25b6 Resume' : '\u2016 Pause';
      pauseBtn.setAttribute('aria-pressed', String(paused));
    };
    const togglePause = () => {
      if (ended || i >= res.events.length) return;
      paused = !paused;
      if (paused) clearTimeout(handle.t);
      else step();
      setPauseBtn();
    };
    pauseBtn.addEventListener('click', togglePause);

    /* ---- speed ---- */
    const setSpeed = (v) => {
      speed = v;
      body.querySelectorAll('[data-ar-speed]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.arSpeed) === v)));
      if (!paused && !ended && i > 0 && i < res.events.length) {
        clearTimeout(handle.t);
        handle.t = setTimeout(step, Math.max(60, 900 / speed));
      }
    };
    body.querySelectorAll('[data-ar-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.arSpeed))));

    /* ---- playback ---- */
    const step = () => {
      if (i >= res.events.length || paused) return;
      const ev = res.events[i++];
      for (const u of unitKeys) paintTok(u, ev);
      { const rd = body.querySelector('#ar-round'); if (rd && ev.r > 0) rd.textContent = ev.r; }
      { const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = fmtDist(ev.d); }
      paintFlags(ev);
      if (ev.fx) {
        applyFx(ev);
      } else if ((ev.k === 'basic' || ev.k === 'crit') && ev.unit) {
        /* fallback for events without structured fx metadata */
        const atk = ev.pos[ev.unit];
        for (const u of unitKeys) {
          if (u[0] === ev.unit[0] || u === ev.unit) continue;
          const tgt = ev.pos[u];
          flash(atk, 'tile--cast');
          flash(tgt, 'tile--impact');
          strike(atk, tgt, ev.k === 'skill');
        }
      } else if (ev.k === 'dot' && ev.unit) {
        flash(ev.pos[ev.unit], 'tile--impact');
      }
      line(ev);
      if (ev.k === 'end') { ended = true; clearTimeout(handle.t); showBanner(); showBreakdown(); return; }
      handle.t = setTimeout(step, 900 / speed);
    };

    const doSkip = () => {
      clearTimeout(handle.t);
      clearLater();
      clearClassTimers();
      ended = true; paused = false;
      const last = res.events[res.events.length - 1];
      while (i < res.events.length) line(res.events[i++]);
      for (const u of unitKeys) {
        animGen[u]++;
        lastPos[u] = { ...last.pos[u] };
        paintTok(u, last);
        const tok = body.querySelector(`#tok-${u}`);
        if (tok) tok.style.transform = tileXY(last.pos[u]);
      }
      for (const ft of flagTokens.values()) ft.el.remove();
      flagTokens.clear();
      paintFlags(last);
      showBanner();
      showBreakdown();
      const rd = body.querySelector('#ar-round'); if (rd) rd.textContent = res.rounds;
      const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = fmtDist(last.d);
      setPauseBtn();
    };
    body.querySelector('[data-ar-skip]').addEventListener('click', doSkip);

    /* ---- win-rate series ---- */
    let seriesBusy = false;
    body.querySelectorAll('[data-ar-series]').forEach((btn) => btn.addEventListener('click', async () => {
      if (seriesBusy) return;
      seriesBusy = true;
      const n = Number(btn.dataset.arSeries);
      const btns = [...body.querySelectorAll('[data-ar-series]')];
      btns.forEach((b) => { b.disabled = true; });
      seriesOut.textContent = `running ${n} battles\u2026`;
      await new Promise((r2) => setTimeout(r2, 30));
      try {
        const st = simulateTeamSeries(btState.a.slice(0, btState.mode), btState.b.slice(0, btState.mode), n, btState.roll || 'avg');
        if (seriesOut.isConnected) {
          if (!st) seriesOut.textContent = 'Pick troops first.';
          else seriesOut.innerHTML = seriesHtml(st, res);
        }
      } finally {
        seriesBusy = false;
        btns.forEach((b) => { b.disabled = false; });
      }
    }));

    /* ---- copy summary / link ---- */
    const summaryText = () => {
      const cat = (by) => CATS.filter(([k]) => by[k]).map(([k, l]) => `${l} ${R(by[k])}`).join(', ');
      const load = (s) => {
        const t = findTroop(s.troop);
        return `${t ? t.name : '?'}${s.exclusive ? ` + ${s.exclusive}` : ''}${s.effects.filter(Boolean).length ? ` [${s.effects.filter(Boolean).join(', ')}]` : ''}${s.stacks ? ` (${s.stacks} Trainee stacks)` : ''}`;
      };
      const redTeam = btState.a.slice(0, btState.mode).map(load).join(' & ');
      const blueTeam = btState.b.slice(0, btState.mode).map(load).join(' & ');
      const label = btState.mode === 2 ? '2v2' : btState.mode === 3 ? '3v3' : '1v1';
      const roll = btState.roll === 'low' || btState.roll === 'max' ? btState.roll : 'avg';
      return [
        `NTA Battle Arena (${label}${roll !== 'avg' ? ` \u00b7 ${roll === 'low' ? 'Low' : 'Max'} rolls` : ''}) \u2014 ${redTeam} vs ${blueTeam}`,
        res.winner === 'draw' ? `Result: DRAW \u00b7 ${res.rounds} rounds` : `Result: ${res.winner === 'a' ? 'Red' : 'Blue'} (${res.survivors.join(', ')}) wins \u00b7 ${res.rounds} rounds`,
        `Damage: Red ${res.teams.a.dmg} (${cat(res.teams.a.dmgBy) || 'none'})${res.teams.a.absorbed ? ` \u00b7 shielded ${R(res.teams.a.absorbed)}` : ''} \u00b7 Blue ${res.teams.b.dmg} (${cat(res.teams.b.dmgBy) || 'none'})${res.teams.b.absorbed ? ` \u00b7 shielded ${R(res.teams.b.absorbed)}` : ''}`,
        shareUrl()
      ].join('\n');
    };
    body.querySelector('[data-ar-summary]').addEventListener('click', async () => {
      const ok = await copyText(summaryText());
      toast(ok ? 'Battle summary copied to clipboard' : 'Copy failed \u2014 select the log text manually');
    });
    body.querySelector('[data-ar-link]').addEventListener('click', async () => {
      const ok = await copyText(shareUrl());
      toast(ok ? 'Matchup link copied to clipboard' : 'Copy failed \u2014 copy the address bar instead');
    });

    body.querySelector('[data-ar-again]').addEventListener('click', () => start());
    body.querySelector('[data-ar-setup]').addEventListener('click', () => renderSetup());

    /* ---- keyboard ---- */
    const onKey = (e) => {
      if (body.dataset.phase !== 'battle') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; /* leave browser shortcuts alone */
      if (e.repeat) return;
      const tgt = e.target instanceof Element ? e.target : null;
      if (tgt && tgt.closest('input, select, textarea')) return;
      if (e.code === 'Space') {
        if (tgt && tgt.closest('button, a, [role="button"]')) return; /* let the focused control handle Space */
        e.preventDefault(); togglePause();
      }
      else if (e.code === 'KeyR') { e.preventDefault(); start(); }
      else if (e.code === 'KeyS') { e.preventDefault(); doSkip(); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); setSpeed(Math.min(4, speed * 2)); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); setSpeed(Math.max(1, Math.round(speed / 2))); }
    };
    document.addEventListener('keydown', onKey);
    keyRemover = () => document.removeEventListener('keydown', onKey);

    /* responsive board: re-place tokens when the viewport changes the tile size */
    const onResize = () => {
      for (const u of unitKeys) {
        const tok = body.querySelector(`#tok-${u}`);
        if (tok) tok.style.transform = tileXY(lastPos[u]);
      }
      for (const ft of flagTokens.values()) ft.el.style.transform = tileXY(ft.pos);
    };
    window.addEventListener('resize', onResize);
    const prevRemover = keyRemover;
    keyRemover = () => { prevRemover(); window.removeEventListener('resize', onResize); };

    paintFlags(res.events[0]);
    step();
  }

  body.addEventListener('change', (e) => {
    const el = e.target.closest('[data-bt]');
    if (!el || body.dataset.phase !== 'setup') return;
    const key = el.dataset.bt.split(':')[0]; /* a0 / a1 / b0 / b1 */
    const side = btState[key[0]][Number(key[1])];
    if (side) applyBattleChange({ [key]: side }, el);
    renderSetup(el.dataset.bt);
  });
  body.addEventListener('click', (e) => {
    if (body.dataset.phase !== 'setup') return;
    if (e.target.closest('[data-bt-run]')) { start(); return; }
    const rollBtn = e.target.closest('[data-ar-roll]');
    if (rollBtn) {
      const r = rollBtn.dataset.arRoll;
      btState.roll = r === 'low' || r === 'max' ? r : 'avg';
      renderSetup(`[data-ar-roll="${btState.roll}"]`);
      return;
    }
    const mode = e.target.closest('[data-ar-mode]');
    if (mode) {
      btState.mode = Number(mode.dataset.arMode);
      renderSetup(`[data-ar-mode="${btState.mode}"]`);
      return;
    }
    if (e.target.closest('[data-ar-link]')) {
      copyText(shareUrl()).then((ok) => toast(ok ? 'Matchup link copied to clipboard' : 'Copy failed'));
    }
  });

  const shouldRun = autoRun;
  renderSetup();
  if (shouldRun) start();
}
