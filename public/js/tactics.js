/* tactics.js · interactive 11x11 range board for a troop dossier */
import { esc } from './core.js?v=3.0.13';

const SIZE = 11;
const HOME = { r: 5, c: 5 };
const DIRS = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };
const DIR_LABEL = { N: 'north', E: 'east', S: 'south', W: 'west' };
const COLS = 'ABCDEFGHIJK';

const dist = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
const inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
const coord = (p) => `${COLS[p.c]}${p.r + 1}`;

export const activeSkill = (t) => t.skills.find((s) => s.type === 'active' && s.grid) || null;

export function tacticsHtml(t) {
  const sk = activeSkill(t);
  return `
    <section class="panel panel__pad" aria-labelledby="tac-title">
      <div class="sec-head">
        <div><span class="kicker">Simulator · 11 × 11 tiles</span><h2 id="tac-title">Tactics board</h2></div>
        <p class="muted small">Move the unit, test reach, aim the skill. Orthogonal tiles only.</p>
      </div>
      <div class="tactics" data-tactics="${t.id}">
        <div class="tactics__board-wrap">
          <div class="board" role="grid" aria-label="11 by 11 tactics grid for ${esc(t.name)}"></div>
          <div class="tactics__readout"><span class="tac-read" aria-live="polite"></span><span>Manhattan range · tiles</span></div>
        </div>
        <div class="tactics__side">
          <div class="tactics__modes" role="group" aria-label="Board overlay">
            <button type="button" class="chip" data-mode="move" aria-pressed="true">Move <small>${t.moveRange} tiles</small></button>
            <button type="button" class="chip" data-mode="attack" aria-pressed="false">Attack <small>${t.atkRange} tile${t.atkRange === 1 ? '' : 's'}</small></button>
            <button type="button" class="chip" data-mode="skill" aria-pressed="false" ${sk ? '' : 'disabled title="This troop has no Active skill"'}>${sk ? esc(sk.name) : 'No Active'} <small>${sk ? 'Skill' : 'Passive'}</small></button>
          </div>
          <p class="tactics__prompt" aria-live="polite"></p>
          <div class="tactics__facing" hidden>
            <span>Face</span>
            <button type="button" class="chip" data-dir="N" aria-label="Face north">\u2191</button>
            <button type="button" class="chip" data-dir="E" aria-label="Face east">\u2192</button>
            <button type="button" class="chip" data-dir="S" aria-label="Face south">\u2193</button>
            <button type="button" class="chip" data-dir="W" aria-label="Face west">\u2190</button>
          </div>
          <ul class="legend-list">
            <li><i class="sw sw--unit"></i>Your unit</li>
            <li><i class="sw sw--move"></i>Can march here</li>
            <li><i class="sw sw--atk"></i>Basic attack</li>
            <li><i class="sw sw--skill"></i>Skill area</li>
            <li><i class="sw sw--target"></i>Marked target</li>
            <li><i class="sw sw--ghost"></i>Dash destination</li>
          </ul>
          <button type="button" class="chip tactics__reset" data-reset>Reset board</button>
        </div>
      </div>
    </section>`;
}

export function initTactics(root, t) {
  const wrap = root.querySelector('.tactics');
  if (!wrap) return;
  const board = wrap.querySelector('.board');
  const prompt = wrap.querySelector('.tactics__prompt');
  const facingWrap = wrap.querySelector('.tactics__facing');
  const readEl = wrap.querySelector('.tac-read');
  const sk = activeSkill(t);
  const grid = sk ? sk.grid : null;

  const st = { unit: { ...HOME }, mode: 'move', facing: 'E', target: null, ghost: null };

  function reachSet(n, min = 1) {
    const out = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const d = dist(st.unit, { r, c });
      if (d >= min && d <= n) out.push({ r, c });
    }
    return out;
  }

  function lineTiles() {
    const [dr, dc] = DIRS[st.facing];
    const out = [];
    for (let i = 1; i <= grid.length; i++) {
      const r = st.unit.r + dr * i, c = st.unit.c + dc * i;
      if (inBoard(r, c)) out.push({ r, c });
    }
    return out;
  }

  function promptHtml() {
    const skillName = sk ? `<b>${esc(sk.name)}</b>` : '';
    if (st.mode === 'move') {
      return `<b>Move.</b> Click a green tile within <b>${t.moveRange}</b> tiles to march. The unit starts at <b>${coord(HOME)}</b>.`;
    }
    if (st.mode === 'attack') {
      return `<b>Basic attack.</b> Red tiles sit within <b>${t.atkRange}</b> tile${t.atkRange === 1 ? '' : 's'}. Click one to mark a target.`;
    }
    if (!sk) return 'This troop has no Active skill.';
    switch (grid.kind) {
      case 'line':
        return `<b>${esc(sk.name)}.</b> Facing <b>${DIR_LABEL[st.facing]}</b>. Strikes <b>${grid.length}</b> tiles in a line, up to <b>${grid.targets}</b> targets. Use the facing buttons.`;
      case 'range':
        return `<b>${esc(sk.name)}.</b> Gold tiles are within <b>${grid.range}</b> tiles. Click one to mark the farthest target${st.target ? ` \u2014 <b>${coord(st.target)}</b>, ${dist(st.unit, st.target)} tiles out` : ''}.`;
      case 'self-aoe':
        return `<b>${esc(sk.name)}.</b> Centred on the unit: every tile within <b>${grid.radius}</b> tiles is hit, up to <b>${grid.targets}</b> targets.`;
      case 'target-aoe':
        return `<b>${esc(sk.name)}.</b> Click a target within <b>${grid.range}</b> tiles; up to <b>${grid.targets}</b> enemies within <b>${grid.radius}</b> tile around it are hit.${st.target ? ` Target at <b>${coord(st.target)}</b>.` : ''}`;
      case 'dash-aoe':
        return `<b>${esc(sk.name)}.</b> Click a tile within <b>${grid.dash}</b> tiles to dash there. The dance hits every tile within <b>${grid.radius}</b> tiles of it, up to <b>${grid.targets}</b> targets.${st.ghost ? ` Dashing to <b>${coord(st.ghost)}</b>.` : ''}`;
      default:
        return skillName;
    }
  }

  function tileState(r, c) {
    const p = { r, c };
    const dUnit = dist(st.unit, p);
    let cls = (r + c) % 2 ? ' tile--alt' : '';
    let pick = false;
    const role = [];
    const isUnit = dUnit === 0;

    if (st.mode === 'move') {
      if (!isUnit && dUnit <= t.moveRange) { cls += ' tile--move tile--pick'; pick = true; role.push('reachable'); }
    } else if (st.mode === 'attack') {
      const inReach = dUnit >= 1 && dUnit <= t.atkRange;
      if (st.target && st.target.r === r && st.target.c === c) { cls += ' tile--target'; role.push('marked target'); }
      else if (inReach) { cls += ' tile--atk tile--pick'; pick = true; role.push('in attack range'); }
    } else if (sk) {
      if (grid.kind === 'line') {
        if (lineTiles().some((q) => q.r === r && q.c === c)) { cls += ' tile--skill'; role.push('skill line'); }
      } else if (grid.kind === 'range' || grid.kind === 'target-aoe') {
        const inReach = dUnit >= 1 && dUnit <= grid.range;
        if (grid.kind === 'range' && st.target && st.target.r === r && st.target.c === c) { cls += ' tile--target'; role.push('marked target'); }
        else if (grid.kind === 'target-aoe' && st.target && st.target.r === r && st.target.c === c) { cls += ' tile--target'; role.push('marked target'); }
        else if (grid.kind === 'target-aoe' && st.target && dist(st.target, p) >= 1 && dist(st.target, p) <= grid.radius) { cls += ' tile--skill'; role.push('disarmed area'); }
        else if (inReach) { cls += ' tile--skill tile--pick'; pick = true; role.push(grid.kind === 'range' ? 'in skill range' : 'can be targeted'); }
      } else if (grid.kind === 'self-aoe') {
        if (dUnit >= 1 && dUnit <= grid.radius) { cls += ' tile--skill'; role.push('skill area'); }
      } else if (grid.kind === 'dash-aoe') {
        if (st.ghost && st.ghost.r === r && st.ghost.c === c) { cls += ' tile--ghost'; role.push('dash destination'); }
        else if (st.ghost && dist(st.ghost, p) >= 1 && dist(st.ghost, p) <= grid.radius) { cls += ' tile--skill'; role.push('dance area'); }
        else if (!st.ghost && dUnit >= 1 && dUnit <= grid.dash) { cls += ' tile--skill tile--pick'; pick = true; role.push('can dash here'); }
        else if (st.ghost && dUnit >= 1 && dUnit <= grid.dash) { cls += ' tile--path'; role.push('dash range'); }
      }
    }
    if (isUnit) { cls += ' tile--unit'; role.push('your unit'); }
    return { cls, pick, role: role.join(', ') || 'empty tile', isUnit };
  }

  function readout() {
    const modeName = st.mode === 'skill' ? (sk ? sk.name : 'Skill') : st.mode === 'attack' ? 'Attack' : 'Move';
    let extra = '';
    if (st.mode === 'move') extra = `Reach ${t.moveRange}`;
    else if (st.mode === 'attack') extra = st.target ? `Target ${coord(st.target)}` : `Range ${t.atkRange}`;
    else if (sk) {
      if (grid.kind === 'line') extra = `Facing ${st.facing}`;
      else if (grid.kind === 'range') extra = st.target ? `Target ${coord(st.target)} · ${dist(st.unit, st.target)} tiles` : `Range ${grid.range}`;
      else if (grid.kind === 'self-aoe') extra = `Radius ${grid.radius}`;
      else if (grid.kind === 'target-aoe') extra = st.target ? `Target ${coord(st.target)}` : `Range ${grid.range}`;
      else if (grid.kind === 'dash-aoe') extra = st.ghost ? `Dash ${coord(st.ghost)} · radius ${grid.radius}` : `Dash ${grid.dash}`;
    }
    readEl.innerHTML = `Unit <b>${coord(st.unit)}</b> · Mode <b>${esc(modeName)}</b> · <b>${extra}</b>`;
  }

  function render() {
    let html = '<span class="board__lab"></span>';
    for (let c = 0; c < SIZE; c++) html += `<span class="board__lab" aria-hidden="true">${COLS[c]}</span>`;
    for (let r = 0; r < SIZE; r++) {
      html += `<span class="board__lab" aria-hidden="true">${r + 1}</span>`;
      for (let c = 0; c < SIZE; c++) {
        const s = tileState(r, c);
        html += `<button type="button" class="tile${s.cls}" tabindex="-1" data-r="${r}" data-c="${c}" data-pick="${s.pick ? '1' : '0'}" aria-label="${coord({ r, c })}: ${s.role}"></button>`;
      }
    }
    board.innerHTML = html;
    prompt.innerHTML = promptHtml();
    facingWrap.hidden = !(st.mode === 'skill' && sk && grid.kind === 'line');
    facingWrap.querySelectorAll('[data-dir]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dir === st.facing)));
    wrap.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode)));
    readout();
  }

  wrap.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn && !modeBtn.disabled) {
      st.mode = modeBtn.dataset.mode;
      st.target = null; st.ghost = null;
      render();
      return;
    }
    const dirBtn = e.target.closest('[data-dir]');
    if (dirBtn) { st.facing = dirBtn.dataset.dir; render(); return; }
    if (e.target.closest('[data-reset]')) {
      st.unit = { ...HOME }; st.mode = 'move'; st.facing = 'E'; st.target = null; st.ghost = null;
      render();
      return;
    }
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const p = { r: Number(tile.dataset.r), c: Number(tile.dataset.c) };
    if (tile.dataset.pick !== '1') {
      tile.classList.remove('tile--shake');
      void tile.offsetWidth;
      tile.classList.add('tile--shake');
      return;
    }
    if (st.mode === 'move') {
      st.unit = p; st.target = null; st.ghost = null;
    } else if (st.mode === 'attack') {
      st.target = p;
    } else if (sk) {
      if (grid.kind === 'range' || grid.kind === 'target-aoe') st.target = p;
      else if (grid.kind === 'dash-aoe') st.ghost = p;
    }
    render();
  });

  render();
}
