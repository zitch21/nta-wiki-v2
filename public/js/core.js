/* core.js · data loading, state, pixel art, small shared widgets */

export const db = { troops: null, equip: null };

const K = { fav: 'nta2:favorites', loads: 'nta2:loadouts', compare: 'nta2:compare' };
const read = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const state = {
  troopLevel: '6',
  rosterLevel: '6',
  rosterCls: 'all',
  troopSort: { key: 'name', dir: 'asc' },
  commonLevel: 'all',
  commonType: 'all',
  exclusiveLine: 'all',
  filter: '',
  view: 'grid',
  selected: { common: null, exclusive: null },
  sheetOpen: false,
  compare: read(K.compare, ['longspearman', 'lancer', null]),
  favorites: read(K.fav, []),
  loadouts: read(K.loads, []),
  forge: { weapon: null, innates: [], smelts: [], pool8: null, target: 'innate', filter: '' }
};

export const persistFavorites = () => write(K.fav, state.favorites);
export const persistCompare = () => write(K.compare, state.compare);
export const persistLoadouts = () => write(K.loads, state.loadouts);

/* ---------- text helpers ---------- */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const pad2 = (n) => String(n).padStart(2, '0');
export const fileSlug = (s) => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const num = (n) => Number(n).toLocaleString('en-US');

/* roll ranges like [20-50] become a gold dotted 20–50 */
export function fmt(text) {
  return esc(text).replace(/\[(\d+)-(\d+)\]/g, (_, a, b) =>
    `<span class="rng" title="Rolls between ${a} and ${b} when the item is made">${a}–${b}</span>`);
}

/* ---------- pixel art ---------- */
const MAPS = {
  gate: [
    '.......##.......', '......####......', '.....######.....', '....########....',
    '...##########...', '..############..', '.##############.', '.#.##..##..##.#.',
    '.##############.', '.#............#.', '.#..##....##..#.', '.#............#.',
    '.##############.', '................', '................', '................'
  ],
  troop: [
    '.......##.......', '......####......', '......####......', '.....######.....',
    '.....##..##.....', '......####......', '......####......', '.......##.......',
    '.......##.......', '.......##.......', '.......##.......', '.......##.......',
    '.......##.......', '......####......', '.....######.....', '................'
  ],
  weapon: [
    '.......##.......', '......####......', '......####......', '......####......',
    '......####......', '......####......', '......####......', '......####......',
    '...##########...', '......####......', '......####......', '......####......',
    '......####......', '......####......', '......####......', '................'
  ],
  armor: [
    '..############..', '..############..', '..###......###..', '..###......###..',
    '..###......###..', '..###......###..', '..###......###..', '..###......###..',
    '...###....###...', '...###....###...', '....###..###....', '.....######.....',
    '......####......', '.......##.......', '................', '................'
  ],
  spear: [
    '................', '.............#..', '............###.', '...........####.',
    '..........####..', '..........###...', '.........##.....', '........##......',
    '.......##.......', '......##........', '.....##.........', '....##..........',
    '...##...........', '..##............', '.##.............', '................'
  ],
  bow: [
    '................', '........##......', '.......#..#.....', '......#...#.....',
    '.....#....#.....', '....#.....#.....', '...#......#.....', '..#.......#.....',
    '..#############.', '..#.......#..#..', '...#......#.....', '....#.....#.....',
    '.....#....#.....', '......#...#.....', '.......#..#.....', '........##......'
  ],
  shield: [
    '................', '..############..', '.##############.', '.##..........##.',
    '.##..........##.', '.##..........##.', '.##..........##.', '.##..........##.',
    '.##..........##.', '.##..........##.', '..##........##..', '..###......###..',
    '...###....###...', '....########....', '......####......', '................'
  ],
  cavalry: [
    '................', '......#..#......', '.....######.....', '.....#######....',
    '....########....', '....####.####...', '....########....', '....#########...',
    '....##########..', '....###########.', '....###########.', '...#######.##...',
    '...########.....', '..#########.....', '..##########....', '................'
  ],
  anvil: [
    '................', '................', '...##########...', '...##########...',
    '....########....', '.....######.....', '......####......', '......####......',
    '.....######.....', '....########....', '...##########...', '...##########...',
    '....########....', '................', '................', '................'
  ],
  versus: [
    '................', '..##........##..', '..###......###..', '...###....###...',
    '....###..###....', '.....######.....', '......####......', '......####......',
    '.....######.....', '....###..###....', '...###....###...', '..###......###..',
    '..##........##..', '................', '................', '................'
  ],
  scroll: [
    '................', '..############..', '..#..........#..', '..#.########.#..',
    '..#..........#..', '..#.########.#..', '..#..........#..', '..#.########.#..',
    '..#..........#..', '..#.########.#..', '..#..........#..', '..#.########.#..',
    '..#..........#..', '..############..', '................', '................'
  ]
};

export function pixelIcon(name, cls = '') {
  const rows = MAPS[name] || MAPS.troop;
  let rects = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] === '#') {
        let w = 1;
        while (row[x + w] === '#') w++;
        rects += `<rect x="${x}" y="${y}" width="${w}" height="1"/>`;
        x += w;
      } else x++;
    }
  });
  return `<span class="icon-pixel ${cls}" aria-hidden="true"><svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="currentColor">${rects}</svg></span>`;
}

const PH = (name) => `<svg class="pic__ph" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${
  (() => {
    let r = '';
    (MAPS[name] || MAPS.troop).forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') r += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    });
    return r;
  })()
}</svg>`;

const EXTS = ['png', 'jpg', 'jpeg', 'webp'];
const IMG_V = '?v=3.0.29';

/* A placeholder sits underneath; the real picture covers it when the file exists. */
function pic(folder, name, icon, alt) {
  const base = `img/${folder}/${fileSlug(name)}`;
  return `<span class="pic">${PH(icon)}<img src="${base}.${EXTS[0]}${IMG_V}" data-base="${base}" data-ext="0" alt="${esc(alt || '')}" loading="lazy"></span>`;
}

document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.base) return;
  const next = Number(img.dataset.ext) + 1;
  if (next < EXTS.length) { img.dataset.ext = String(next); img.src = `${img.dataset.base}.${EXTS[next]}${IMG_V}`; }
  else img.remove();
}, true);

export const troopPic = (t, alt = '') => pic('troops', t.name, 'troop', alt);
export function itemIcon(it) {
  if (it.atk && !it.hp) return 'weapon';
  if (it.atk && it.hp) return 'weapon';
  if (it.hp && /Shield|Armor|Cuirass|Boots/i.test(it.name)) return 'armor';
  if (it.hp) return 'armor';
  return 'weapon';
}
export const itemPic = (it) => pic('equipment', it.name, itemIcon(it), '');

/* ---------- data helpers ---------- */
export async function loadData() {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [t, e] = await Promise.all([get('data/troops.json?v=3.0.29'), get('data/equipment.json?v=3.0.29')]);
  db.troops = t; db.equip = e;
}

export const allCommon = () => db.equip.common.flatMap((g) => g.items.map((it) => ({
  ...it,
  group: `Smithy Lv.${g.lv}`,
  lv: String(g.lv),
  kind: it.hp && it.atk ? 'hybrid' : it.atk ? 'weapon' : 'armor'
})));
export const allExclusive = () => db.equip.exclusive.flatMap((g) => g.items.map((it) => ({ ...it, group: g.line })));

export const findTroop = (id) => db.troops.troops.find((t) => t.id === id) || null;
export const findExclusive = (name) => allExclusive().find((w) => w.name === name) || null;
export const levelKeys = (t) => Object.keys(t.levels).sort((a, b) => Number(a) - Number(b));
export const skillCol = (lv) => (Number(lv) >= 6 ? 1 : 0);

export function maxAt(level, cls) {
  const pool = cls ? db.troops.troops.filter((t) => t.cls === cls) : db.troops.troops;
  const list = pool.map((t) => t.levels[level] || t.levels['6']);
  return { hp: Math.max(...list.map((l) => l.hp)), atk: Math.max(...list.map((l) => l.atkAvg)) };
}

/* ---------- widgets ---------- */
export function bar(value, max, cls = '') {
  const pct = Math.max(4, Math.round((value / max) * 100));
  return `<div class="bar ${cls}" role="img" aria-label="${value} out of ${max}"><i style="width:${pct}%"></i></div>`;
}

export const statRow = (label, val, n, max, cls = '') =>
  `<div class="stat-row"><b>${label}</b>${bar(n, max, cls)}<output>${esc(val)}</output></div>`;

export function pips(rage, showText = true) {
  const [start, max] = rage;
  if (!max) return `<span class="muted">Passive only</span>`;
  let cells = '';
  for (let i = 0; i < max; i++) cells += `<i class="${i < start ? 'on' : ''}"></i>`;
  return `<span class="pips" role="img" aria-label="Starts with ${start} of ${max} Rage">${cells}</span>${showText ? `<span>${start}/${max} Rage</span>` : ''}`;
}

/* skill text with Lv.1 / Lv.6 values swapped in */
export function skillText(sk, lv) {
  if (sk.shared) return esc(sk.text || (db.troops.sharedPassive ? db.troops.sharedPassive.text : ''));
  const col = skillCol(lv);
  return esc(sk.text).replace(/\{(\d+)\}/g, (_, i) => `<span class="val">${esc(sk.vals[+i][col])}</span>`);
}

export function skillTag(t, sk) {
  return sk.type === 'active'
    ? `<span class="tag tag--active">Active · ${t.rage[1]} Rage</span>`
    : `<span class="tag tag--passive">Passive</span>`;
}

/* ---------- toast ---------- */
let toastTimer = null;
export function toast(msg) {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = msg;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 2200);
}

/* ---------- dossier card (home + troops) ---------- */
export function troopCard(t, i) {
  const lv = state.rosterLevel;
  const l = t.levels[lv] || t.levels['6'];
  const m = maxAt(lv, t.cls);
  const active = t.skills.find((s) => s.type === 'active');
  const pinned = state.favorites.includes(t.id);
  return `
    <article class="dossier" data-troop="${t.id}">
      <a class="dossier__link" href="#/troops/${t.id}" aria-label="Open the ${esc(t.name)} dossier">
        <div class="dossier__art">${troopPic(t)}<span class="dossier__no">No. ${pad2(i + 1)}</span></div>
        <div class="dossier__body">
          <div class="dossier__meta">
            <span class="tag tag--ghost">${esc(t.cls)} · Lv.${esc(lv)}</span>
            <span class="dossier__skill">${active ? esc(active.name) : 'No active'}</span>
          </div>
          <h3>${esc(t.name)}</h3>
          <p class="rage">${pips(t.rage)}</p>
          ${statRow('HP', l.hp, l.hp, m.hp)}
          ${statRow('ATK', l.atk, l.atkAvg, m.atk, 'bar--atk')}
        </div>
      </a>
      <div class="dossier__foot">
        <span class="tag tag--ghost" title="Cost coefficient">Cost ${t.coef}%</span>
        <a class="mini" href="#/compare?a=${t.id}" title="Open ${esc(t.name)} in Versus">Versus</a>
        <button type="button" class="mini mini--pin" data-pin="${t.id}" aria-pressed="${pinned}" aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(t.name)}">${pinned ? 'Pinned' : 'Pin'}</button>
      </div>
    </article>`;
}
