/* views-arena.js · Battle Arena — the full 11×11 field view with live
   marching tokens, attack flashes, strike lines and floating statuses. */
import { db, state, esc, findTroop, troopPic, toast } from './core.js?v=3.0.12';
import { simulateBattle, battleDefaults, battleSetupHtml, applyBattleChange } from './battle.js?v=3.0.12';

/* must match the CSS: .arena__board cells */
const CELL = 44, GAP = 2;
const R = (n) => Math.max(0, Math.round(n));

/* ---------- view ---------- */
export function viewArena() {
  document.title = 'Battle Arena \u00b7 NTA Wiki Field Codex';
  return `
    <div id="arena-page">
      <header class="page-head">
        <div class="page-head__top"><span class="kicker">Chapter 05 \u00b7 The battle arena</span><span class="seal" aria-hidden="true">战</span></div>
        <h1>Battle arena</h1>
        <p class="page-head__lead">The full field, tile by tile: equip two fighters, place them on opposite edges of the 11\u00d711 board and watch them march, flank the deadlock flag, burn rage and trade blows \u2014 live positions, live statuses, full log.</p>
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
          <button type="button" class="chip" data-ar-skip>Skip to end</button>
          <button type="button" class="chip" data-ar-again>Re-run (new rolls)</button>
          <button type="button" class="chip" data-ar-setup>New matchup</button>
        </div>
        <div class="bt-banner" id="ar-banner" hidden></div>
      </aside>
    </div>
    <ol class="bt-log" id="ar-log"></ol>`;
}

/* ---------- init + playback ---------- */
let btState = null;

export function initArena(root) {
  const page = root.querySelector('#arena-page');
  if (!page) return;
  const body = page.querySelector('#arena-root');
  if (!btState) btState = battleDefaults();
  let arCancel = null;

  const renderSetup = (focusKey) => {
    if (arCancel) arCancel();
    body.innerHTML = battleSetupHtml(btState);
    if (focusKey) {
      const el = body.querySelector(`[data-bt="${focusKey}"]`);
      if (el) el.focus();
    }
  };
  renderSetup();

  body.addEventListener('change', (e) => {
    const el = e.target.closest('[data-bt]');
    if (!el) return;
    applyBattleChange(btState, el);
    renderSetup(el.dataset.bt);
  });
  body.addEventListener('click', (e) => {
    if (e.target.closest('[data-bt-run]')) start();
  });

  function start() {
    if (arCancel) arCancel();
    const res = simulateBattle(btState.a, btState.b);
    if (!res) { toast('Pick two troops first'); return; }
    play(res);
  }

  function play(res) {
    const handle = { t: null };
    arCancel = () => { clearTimeout(handle.t); arCancel = null; };
    body.innerHTML = arenaHtml(res);
    const board = body.querySelector('#arena-board');
    const fx = body.querySelector('#arena-fx');
    const log = body.querySelector('#ar-log');
    const banner = body.querySelector('#ar-banner');
    let i = 0, speed = 1;

    const tileAt = (p) => board.querySelector(`[data-r="${p.r}"][data-c="${p.c}"]`);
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
      for (let i = 0; i < q.length; i++) {
        const cur = q[i];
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
    const walkTok = (side, ev, speed) => {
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
    const paintTok = (side, ev, speed) => {
      const snap = side === 'a' ? ev.a : ev.b;
      walkTok(side, ev, speed);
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
      const tile = tileAt(p);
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

    const step = () => {
      if (i >= res.events.length) return;
      const ev = res.events[i++];
      paintTok('a', ev, speed);
      paintTok('b', ev, speed);
      { const rd = body.querySelector('#ar-round'); if (rd && ev.r > 0) rd.textContent = ev.r; }
      { const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = `${ev.d} tile${ev.d === 1 ? '' : 's'} apart`; }
      /* attack visuals */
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
      if (ev.k === 'end') { arCancel && arCancel(); showBanner(ev); return; }
      handle.t = setTimeout(step, 900 / speed);
    };

    body.querySelector('[data-ar-skip]').addEventListener('click', () => {
      if (arCancel) arCancel();
      const last = res.events[res.events.length - 1];
      while (i < res.events.length) line(res.events[i++]);
      /* snap tokens to their final tiles (cancel any in-flight step animation) */
      animGen.a++; animGen.b++;
      lastPos.a = { ...last.pa }; lastPos.b = { ...last.pb };
      paintTok('a', last, 1); paintTok('b', last, 1);
      placeTok('a', last.pa); placeTok('b', last.pb);
      showBanner(last);
      const rd = body.querySelector('#ar-round'); if (rd) rd.textContent = res.rounds;
      const dist = body.querySelector('#ar-dist'); if (dist) dist.textContent = `${last.d} tile${last.d === 1 ? '' : 's'} apart`;
    });
    body.querySelectorAll('[data-ar-speed]').forEach((b) => b.addEventListener('click', () => {
      speed = Number(b.dataset.arSpeed);
      body.querySelectorAll('[data-ar-speed]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
    body.querySelector('[data-ar-again]').addEventListener('click', () => start());
    body.querySelector('[data-ar-setup]').addEventListener('click', () => renderSetup());
    step();
  }
}
