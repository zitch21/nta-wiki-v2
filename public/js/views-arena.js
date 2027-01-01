/* views-arena.js · Battle Arena — the full 11×11 field view with live
   marching tokens, attack flashes, strike lines and floating statuses.
   Phase 1 extras: pause/resume, keyboard controls, win-rate series,
   share links, damage-source breakdown, copy summary. */
import { db, state, esc, toast, troopPic, findTroop, findExclusive, allCommon } from './core.js?v=3.0.15';
import { simulateBattle, simulateSeries, battleDefaults, battleSetupHtml, applyBattleChange } from './battle.js?v=3.0.15';

/* must match the CSS: .arena__board cells */
const CELL = 44, GAP = 2;
const R = (n) => Math.max(0, Math.round(n));
const CATS = [['basic', 'Basic'], ['crit', 'Crit'], ['true', 'True'], ['poison', 'Poison'], ['burn', 'Burn'], ['bleed', 'Bleed'], ['thorns', 'Thorns'], ['proc', 'Procs']];

/* ---------- share links: #/arena?a=<troop>&ax=<exclusive>&af=<fx,list>&as=<stacks>&b=… ---------- */
let btState = null;
let autoRun = false;

export function applyArenaParams(params) {
  if (!params || !(params.has('a') || params.has('b'))) return;
  if (!btState) btState = battleDefaults();
  const validFx = (v) => allCommon().some((i) => i.name === v) ? v : '';
  const side = (key, xk, fk, sk) => {
    const s = btState[key];
    if (params.has(key)) {
      const t = findTroop(params.get(key));
      if (t) s.troop = t.id;
    }
    if (params.has(xk)) {
      const ex = findExclusive(params.get(xk));
      const t = findTroop(s.troop);
      s.exclusive = ex && t && ex.cls === t.name ? ex.name : '';
    }
    if (params.has(fk)) {
      const names = (params.get(fk) || '').split(',').map((x) => x.trim());
      s.effects = [0, 1, 2, 3].map((i) => validFx(names[i] || ''));
    }
    if (params.has(sk)) s.stacks = Math.max(0, Math.min(100, Number(params.get(sk)) || 0));
  };
  side('a', 'ax', 'af', 'as');
  side('b', 'bx', 'bf', 'bs');
  autoRun = true;
}

function arenaHash() {
  const enc = encodeURIComponent;
  const parts = [];
  const push = (key, s, xk, fk, sk) => {
    parts.push(`${key}=${enc(s.troop)}`);
    if (s.exclusive) parts.push(`${xk}=${enc(s.exclusive)}`);
    const fx = s.effects.filter(Boolean);
    if (fx.length) parts.push(`${fk}=${fx.map(enc).join(',')}`);
    if (s.stacks) parts.push(`${sk}=${s.stacks}`);
  };
  push('a', btState.a, 'ax', 'af', 'as');
  push('b', btState.b, 'bx', 'bf', 'bs');
  return `#/arena?${parts.join('&')}`;
}

/* ---------- view ---------- */
export function viewArena() {
  document.title = 'Battle Arena \u00b7 NTA Wiki Field Codex';
  return `
    <div id="arena-page">
      <header class="page-head">
        <div class="page-head__top"><span class="kicker">Chapter 05 \u00b7 The battle arena</span><span class="seal" aria-hidden="true">战</span></div>
        <h1>Battle arena</h1>
        <p class="page-head__lead">The full field, tile by tile: equip two fighters, place them on opposite edges of the 11\u00d711 board and watch them march, flank the deadlock flag, burn rage and trade blows \u2014 live positions, live statuses, full log. Space pauses, R re-runs, S skips, \u2190/\u2192 set the speed.</p>
      </header>
      <div id="arena-root"></div>
    </div>`;
}

/* ---------- board pieces ---------- */
function boardHtml() {
  let html = '';
  for (let r = 1; r <= 11; r++) for (let c = 1; c <= 11; c++) {
    const flag = r === 6 && c === 6;
    html += `<button type="button" class="tile${(r + c) % 2 ? ' tile--alt' : ''}${flag ? ' ar-flag' : ''}" data-r="${r}" data-c="${c}" tabindex="-1" aria-label="tile ${r},${c}">${flag ? '旗' : ''}</button>`;
  }
  return html;
}

function tokenHtml(side, snap, troop) {
  const hpPct = snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0;
  const ragePct = snap.rageMax ? snap.rage / snap.rageMax * 100 : 0;
  return `<div class="tok tok--${side}" id="tok-${side}">
      ${troopPic(troop, troop.name)}
      <div class="tok__st" id="tok-st-${side}"></div>
      <div class="tok__rage"><i style="width:${ragePct}%"></i></div>
      <div class="tok__hp"><i style="width:${hpPct}%"></i></div>
    </div>`;
}

function statusChips(snap) {
  return [
    snap.shield ? `<span class="tag tag--jade">SHIELD ${snap.shield}</span>` : '',
    snap.poison ? `<span class="tag tag--ghost">POISON ${snap.poison}</span>` : '',
    snap.burn ? `<span class="tag tag--red">BURN ${snap.burn}</span>` : '',
    snap.bleed ? `<span class="tag tag--red">BLEED ${snap.bleed}</span>` : '',
    snap.stun ? `<span class="tag tag--red">STUN ${snap.stun}</span>` : '',
    snap.silence ? `<span class="tag tag--ghost">SIL ${snap.silence}</span>` : ''
  ].filter(Boolean).join('');
}

function fighterCardHtml(snap, side) {
  const hpPct = snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0;
  const ragePct = snap.rageMax ? snap.rage / snap.rageMax * 100 : 100;
  return `<div class="ar-card ar-card--${side}">
      <b>${esc(snap.name)}</b>
      <div class="ar-card__bar"><i style="width:${hpPct}%"></i></div>
      <small>${snap.hp}/${snap.hpMax} HP \u00b7 ATK ${snap.atk} \u00b7 ${snap.rageMax ? `rage ${snap.rage}/${snap.rageMax}` : 'no active'}</small>
      <div class="ar-card__bar ar-card__bar--rage"><i style="width:${ragePct}%"></i></div>
    </div>`;
}

function breakdownHtml(res) {
  const block = (by, name, side, total) => {
    const rows = CATS.map(([k, label]) => {
      const v = R(by[k] || 0);
      if (!v) return '';
      return `<div class="brk__row"><span>${label}</span><div class="brk__bar"><i style="width:${total ? v / total * 100 : 0}%"></i></div><b>${v}</b></div>`;
    }).join('');
    return `<div class="brk__col brk__col--${side}">
        <b>${esc(name)}</b>
        ${rows || '<p class="muted small" style="margin:4px 0 0">no damage dealt</p>'}
        <p class="brk__total">${R(total)} total damage</p>
      </div>`;
  };
  const tA = Object.values(res.dmgByA).reduce((x, y) => x + y, 0);
  const tB = Object.values(res.dmgByB).reduce((x, y) => x + y, 0);
  return `<span class="kicker">Damage sources</span>
    <div class="brk__grid">
      ${block(res.dmgByA, res.events[0].a.name, 'a', tA)}
      ${block(res.dmgByB, res.events[0].b.name, 'b', tB)}
    </div>`;
}

function seriesHtml(st, res) {
  const pA = st.a / st.runs * 100, pB = st.b / st.runs * 100, pD = st.draw / st.runs * 100;
  return `<div class="sr-bar" role="img" aria-label="${res.events[0].a.name} ${R(pA)} percent wins, ${res.events[0].b.name} ${R(pB)} percent">
        <i class="sr-a" style="width:${pA}%"></i><i class="sr-b" style="width:${pB}%"></i>
      </div>
      <p><b>${esc(res.events[0].a.name)}</b> ${R(pA)}% \u00b7 <b>${esc(res.events[0].b.name)}</b> ${R(pB)}%${st.draw ? ` \u00b7 draws ${R(pD)}%` : ''}</p>
      <p class="muted small">${st.runs} runs \u00b7 avg ${(Math.round(st.rounds / st.runs * 10) / 10)} rounds \u00b7 avg HP left ${R(st.hpA / st.runs * 100)}% / ${R(st.hpB / st.runs * 100)}%</p>`;
}

function arenaHtml(res) {
  return `<div class="arena__stage">
      <div class="arena__boardwrap">
        <div class="arena__board" id="arena-board">${boardHtml()}</div>
        <div class="arena__fx" id="arena-fx" aria-hidden="true">
          ${tokenHtml('a', res.events[0].a, res.setupA.troop)}
          ${tokenHtml('b', res.events[0].b, res.setupB.troop)}
        </div>
      </div>
      <aside class="arena__side">
        <div class="arena__round"><b id="ar-round">\u2014</b><small>round</small><span id="ar-dist" class="muted small">10 tiles apart</span></div>
        ${fighterCardHtml(res.events[0].a, 'a')}
        ${fighterCardHtml(res.events[0].b, 'b')}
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

export function initArena(root) {
  const page = root.querySelector('#arena-page');
  if (!page) return;
  const body = page.querySelector('#arena-root');
  if (!btState) btState = battleDefaults();
  let arCancel = null;

  const shareUrl = () => location.href.split('#')[0] + arenaHash();

  const renderSetup = (focusKey) => {
    if (arCancel) arCancel();
    removeKeys();
    autoRun = false;
    body.dataset.phase = 'setup';
    try { history.replaceState(null, '', arenaHash()); } catch { /* sandboxed */ }
    body.innerHTML = battleSetupHtml(btState) + `
      <div class="bt__runrow">
        <button type="button" class="chip" data-ar-link>Copy link to this matchup</button>
        <span class="muted small">the link encodes both fighters and their equipment</span>
      </div>`;
    if (focusKey) {
      const el = body.querySelector(`[data-bt="${focusKey}"]`);
      if (el) el.focus();
    }
  };

  function start() {
    if (arCancel) arCancel();
    removeKeys();
    const res = simulateBattle(btState.a, btState.b);
    if (!res) { toast('Pick two troops first'); return; }
    play(res);
  }

  function play(res) {
    const handle = { t: null };
    arCancel = () => { clearTimeout(handle.t); removeKeys(); arCancel = null; };
    body.dataset.phase = 'battle';
    body.innerHTML = arenaHtml(res);
    const board = body.querySelector('#arena-board');
    const fx = body.querySelector('#arena-fx');
    const log = body.querySelector('#ar-log');
    const banner = body.querySelector('#ar-banner');
    const brk = body.querySelector('#ar-brk');
    const seriesOut = body.querySelector('#ar-series');
    let i = 0, speed = 1, paused = false, ended = false;

    /* ---- board helpers ---- */
    const tileXY = (p) => `translate(${(p.c - 1) * (CELL + GAP)}px, ${(p.r - 1) * (CELL + GAP)}px)`;
    const placeTok = (side, pos) => {
      const tok = body.querySelector(`#tok-${side}`);
      if (tok) tok.style.transform = tileXY(pos);
    };
    /* 4-directional path between two tiles (N/E/S/W steps only), routing around the deadlock flag */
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
    const lastPos = { a: { ...res.events[0].pa }, b: { ...res.events[0].pb } };
    const animGen = { a: 0, b: 0 };
    /* move a token tile-by-tile: N/E/S/W steps only — never a diagonal glide */
    const walkTok = (side, ev) => {
      const to = side === 'a' ? ev.pa : ev.pb;
      const from = lastPos[side];
      if (from.r === to.r && from.c === to.c) {
        const tok0 = body.querySelector(`#tok-${side}`);
        if (tok0 && !tok0.style.transform) tok0.style.transform = tileXY(to);
        return;
      }
      const steps = (ev.k === 'move' && ev.side === side && Array.isArray(ev.path) && ev.path.length)
        ? ev.path : bfsPath(from, to);
      lastPos[side] = { ...to };
      const tok = body.querySelector(`#tok-${side}`);
      if (!tok) return;
      const gen = ++animGen[side];
      const stepMs = Math.max(55, 140 / speed);
      let k = 0;
      const hop = () => {
        if (gen !== animGen[side]) return;
        if (k >= steps.length) return;
        tok.style.transform = tileXY(steps[k++]);
        if (k < steps.length) setTimeout(hop, stepMs);
      };
      hop();
    };
    const paintTok = (side, ev) => {
      const snap = side === 'a' ? ev.a : ev.b;
      walkTok(side, ev);
      const st = body.querySelector(`#tok-st-${side}`);
      if (st) st.innerHTML = statusChips(snap);
      const tok = body.querySelector(`#tok-${side}`);
      if (tok) {
        const hp = tok.querySelector('.tok__hp i');
        if (hp) hp.style.width = (snap.hpMax ? Math.max(0, snap.hp / snap.hpMax * 100) : 0) + '%';
        const rage = tok.querySelector('.tok__rage i');
        if (rage) rage.style.width = (snap.rageMax ? snap.rage / snap.rageMax * 100 : 0) + '%';
      }
      const card = body.querySelector(`.ar-card--${side}`);
      if (card) card.outerHTML = fighterCardHtml(snap, side);
    };
    const flash = (p, cls) => {
      const tile = board.querySelector(`[data-r="${p.r}"][data-c="${p.c}"]`);
      if (!tile) return;
      tile.classList.add(cls);
      setTimeout(() => tile.classList.remove(cls), 600);
    };
    const strike = (from, to, skill) => {
      const x1 = (from.c - 1) * (CELL + GAP) + CELL / 2, y1 = (from.r - 1) * (CELL + GAP) + CELL / 2;
      const x2 = (to.c - 1) * (CELL + GAP) + CELL / 2, y2 = (to.r - 1) * (CELL + GAP) + CELL / 2;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < CELL) return;
      const el = document.createElement('i');
      el.className = 'strike' + (skill ? ' strike--skill' : '');
      el.style.left = x1 + 'px'; el.style.top = y1 + 'px';
      el.style.width = len + 'px';
      el.style.transform = `rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`;
      fx.appendChild(el);
      setTimeout(() => el.remove(), 550);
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
    };
    body.querySelectorAll('[data-ar-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.arSpeed))));

    /* ---- playback ---- */
    const step = () => {
      if (i >= res.events.length || paused) return;
      const ev = res.events[i++];
      paintTok('a', ev);
      paintTok('b', ev);
      { const rd = body.querySelector('#ar-round'); if (rd && ev.r > 0) rd.textContent = ev.r; }
      { const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = `${ev.d} tile${ev.d === 1 ? '' : 's'} apart`; }
      if (['basic', 'crit', 'skill'].includes(ev.k)) {
        const atk = ev.side === 'a' ? ev.pa : ev.pb;
        const tgt = ev.side === 'a' ? ev.pb : ev.pa;
        flash(atk, 'tile--cast');
        flash(tgt, 'tile--impact');
        strike(atk, tgt, ev.k === 'skill');
      } else if (ev.k === 'dot') {
        flash(ev.side === 'a' ? ev.pb : ev.pa, 'tile--impact');
      }
      line(ev);
      if (ev.k === 'end') { ended = true; clearTimeout(handle.t); showBanner(ev); showBreakdown(); return; }
      handle.t = setTimeout(step, 900 / speed);
    };

    const doSkip = () => {
      clearTimeout(handle.t);
      ended = true; paused = false;
      const last = res.events[res.events.length - 1];
      while (i < res.events.length) line(res.events[i++]);
      animGen.a++; animGen.b++;
      lastPos.a = { ...last.pa }; lastPos.b = { ...last.pb };
      paintTok('a', last); paintTok('b', last);
      placeTok('a', last.pa); placeTok('b', last.pb);
      showBanner(last);
      showBreakdown();
      const rd = body.querySelector('#ar-round'); if (rd) rd.textContent = res.rounds;
      const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = `${last.d} tile${last.d === 1 ? '' : 's'} apart`;
      setPauseBtn();
    };
    body.querySelector('[data-ar-skip]').addEventListener('click', doSkip);

    /* ---- win-rate series ---- */
    body.querySelectorAll('[data-ar-series]').forEach((btn) => btn.addEventListener('click', async () => {
      const n = Number(btn.dataset.arSeries);
      seriesOut.textContent = `running ${n} battles\u2026`;
      await new Promise((r2) => setTimeout(r2, 30));
      const st = simulateSeries(btState.a, btState.b, n);
      if (!st) { seriesOut.textContent = 'Pick two troops first.'; return; }
      seriesOut.innerHTML = seriesHtml(st, res);
    }));

    /* ---- copy summary / link ---- */
    const summaryText = () => {
      const cat = (by) => CATS.filter(([k]) => by[k]).map(([k, l]) => `${l} ${R(by[k])}`).join(', ');
      const load = (s) => {
        const t = findTroop(s.troop);
        return `${t ? t.name : '?'}${s.exclusive ? ` + ${s.exclusive}` : ''}${s.effects.filter(Boolean).length ? ` [${s.effects.filter(Boolean).join(', ')}]` : ''}${s.stacks ? ` (${s.stacks} Trainee stacks)` : ''}`;
      };
      const w = res.winner;
      return [
        `NTA Battle Arena \u2014 ${res.events[0].a.name} vs ${res.events[0].b.name}`,
        w === 'draw' ? `Result: DRAW \u00b7 ${res.rounds} rounds` : `Result: ${(w === 'a' ? res.events[0].a : res.events[0].b).name} wins \u00b7 ${res.rounds} rounds`,
        `Damage: ${res.events[0].a.name} ${res.dmgA} (${cat(res.dmgByA) || 'none'}) \u00b7 ${res.events[0].b.name} ${res.dmgB} (${cat(res.dmgByB) || 'none'})`,
        `A: ${load(btState.a)}`,
        `B: ${load(btState.b)}`,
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

    /* ---- keyboard: Space pause/resume · R re-run · S skip · ←/→ speed ---- */
    const onKey = (e) => {
      if (body.dataset.phase !== 'battle') return;
      if (e.target instanceof Element && e.target.closest('input, select, textarea')) return;
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
      else if (e.code === 'KeyR') { e.preventDefault(); start(); }
      else if (e.code === 'KeyS') { e.preventDefault(); doSkip(); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); setSpeed(Math.min(4, speed * 2)); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); setSpeed(Math.max(1, Math.round(speed / 2))); }
    };
    document.addEventListener('keydown', onKey);
    keyRemover = () => document.removeEventListener('keydown', onKey);

    step();
  }

  body.addEventListener('change', (e) => {
    const el = e.target.closest('[data-bt]');
    if (!el || body.dataset.phase !== 'setup') return;
    applyBattleChange(btState, el);
    renderSetup(el.dataset.bt);
  });
  body.addEventListener('click', (e) => {
    if (e.target.closest('[data-bt-run]') && body.dataset.phase === 'setup') start();
    const link = e.target.closest('[data-ar-link]');
    if (link && body.dataset.phase === 'setup') {
      copyText(shareUrl()).then((ok) => toast(ok ? 'Matchup link copied to clipboard' : 'Copy failed'));
    }
  });

  const shouldRun = autoRun;
  renderSetup();
  if (shouldRun) start();
}
