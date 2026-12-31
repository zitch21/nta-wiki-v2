/* potential.js · shared state for the investment items.
   Radiant Plate Armor and Thousand Tempered Blade grow by +1% per smithy
   recast (one shared budget of 50); the Time Flag pays out per season.
   The armory calculator and the Forge slot editors both read/write this
   one state, persisted in localStorage so it survives reloads.
   Axes below = how one recast point on that path moves the advisor's
   internal scales (dm/bu/ao/d1/dN/he/ut). */

export const POTENTIAL = {
  'Radiant Plate Armor': {
    cap: 50,
    parts: [
      { key: 'hp', label: 'Max HP', unit: '%' },
      { key: 'dr', label: 'DMG Reduction', unit: '%' }
    ],
    axes: {
      hp: { d1: .024, dN: .024 },
      dr: { d1: .06, dN: .052 }
    },
    note: 'Each recast adds +1% to one of the two, up to 50 \u2014 split freely. The smithy, not the battle, decides what this piece becomes.'
  },
  'Thousand Tempered Blade': {
    cap: 50,
    parts: [
      { key: 'atk', label: 'ATK', unit: '%' },
      { key: 'leech', label: 'Leech', unit: '%' }
    ],
    axes: {
      atk: { dm: .056 },
      leech: { he: .024 }
    },
    note: 'Each recast adds +1% to one of the two, up to 50 \u2014 a fresh blade starts at zero and grows all campaign long.'
  },
  'Time Flag': {
    seasonal: true,
    routes: [
      { key: 'hp', label: 'HP route' },
      { key: 'atk', label: 'ATK route' }
    ],
    note: 'The type is rolled at random when the flag is crafted \u2014 but rerolls let you aim for the one you want, so pick your route here. It then compounds across the four seasons of the campaign, and does nothing inside a single battle.'
  }
};

export const POT_BOUNDS = { level: [1, 6], seasons: [1, 4] };

const KEY = 'nta2:potential';
const DEFAULTS = {
  'Radiant Plate Armor': { hp: 50, dr: 0 },
  'Thousand Tempered Blade': { atk: 50, leech: 0 },
  'Time Flag': { level: 6, seasons: 4, route: 'hp' }
};

function readStored() {
  const out = {};
  for (const [name, def] of Object.entries(POTENTIAL)) {
    out[name] = { ...DEFAULTS[name] };
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      const saved = raw && typeof raw === 'object' ? raw[name] : null;
      if (saved && typeof saved === 'object') {
        for (const p of def.parts || []) {
          const v = Number(saved[p.key]);
          if (Number.isFinite(v)) out[name][p.key] = Math.max(0, Math.min(def.cap, Math.round(v)));
        }
        for (const k of Object.keys(POT_BOUNDS)) {
          const v = Number(saved[k]);
          if (Number.isFinite(v)) out[name][k] = Math.max(POT_BOUNDS[k][0], Math.min(POT_BOUNDS[k][1], Math.round(v)));
        }
        if (def.routes && def.routes.some((r) => r.key === saved.route)) out[name].route = saved.route;
      }
    } catch { /* storage blocked: defaults */ }
  }
  return out;
}

export const potState = readStored();

export function savePotential() {
  try { localStorage.setItem(KEY, JSON.stringify(potState)); } catch { /* private mode */ }
}

export function bumpPot(name, key, delta) {
  const st = potState[name];
  const def = POTENTIAL[name];
  if (!st || !def) return;
  const bounds = POT_BOUNDS[key] || [0, def.cap || 50];
  st[key] = Math.max(bounds[0], Math.min(bounds[1], (st[key] || 0) + delta));
  /* recast splits share one budget */
  if (def.parts) {
    const sum = def.parts.reduce((s, p) => s + (st[p.key] || 0), 0);
    if (sum > def.cap) st[key] -= sum - def.cap;
  }
  savePotential();
}

/* current recasts paid on a recast item */
export function potUsed(name) {
  const def = POTENTIAL[name];
  const st = potState[name];
  return def && def.parts ? def.parts.reduce((s, p) => s + (st[p.key] || 0), 0) : 0;
}

/* choose the rolled type on a seasonal item (rerolls make it a choice) */
export function setPotRoute(name, route) {
  const st = potState[name];
  const def = POTENTIAL[name];
  if (st && def && def.routes && def.routes.some((r) => r.key === route)) {
    st.route = route;
    savePotential();
  }
}

/* Time Flag maths at the currently set level / seasons / route */
export function seasonTotals(name) {
  const st = potState[name] || DEFAULTS[name];
  const level = st.level || 1;
  const seasons = st.seasons || 0;
  const route = st.route === 'atk' ? 'atk' : 'hp';
  return {
    level, seasons, route,
    hpPer: (3 + level) * 10,
    atkPer: 3 + level,
    hp: (3 + level) * 10 * seasons,
    atk: (3 + level) * seasons,
    chosen: route === 'hp' ? (3 + level) * 10 * seasons : (3 + level) * seasons,
    chosenPer: route === 'hp' ? (3 + level) * 10 : 3 + level
  };
}
