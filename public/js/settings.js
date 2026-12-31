/* settings.js · Customize Settings: themes + type pairings.
   Persisted in localStorage under SETTINGS_KEY, applied to <html data-theme data-fonts>,
   and kept in sync live across open tabs via the `storage` event.
   Keep ids / stacks in sync with css/themes.css and the early script in index.html. */

export const SETTINGS_KEY = 'nta2:settings';
export const DEFAULT_SETTINGS = Object.freeze({ theme: 'codex', fonts: 'codex' });

export const THEMES = [
  {
    id: 'codex', name: 'Field Codex', sub: 'Ink wood \u00b7 gold', chrome: '#17100b',
    swatch: { bg: '#17100b', panel: '#463223', line: '#6e563d', accent: '#f6b71d', text: '#f2e5c4', shadow: '#0b0705', dot: 'rgba(246,183,29,.3)' }
  },
  {
    id: 'ivory', name: 'Ivory Ledger', sub: 'Light \u00b7 honey gold', chrome: '#f2e5c8',
    swatch: { bg: '#efe2c4', panel: '#fdf8ec', line: '#b79c66', accent: '#9a6410', text: '#2a1e14', shadow: '#b9a074', dot: 'rgba(120,85,35,.3)' }
  },
  {
    id: 'slate', name: 'Iron Slate', sub: 'Dark \u00b7 blue steel', chrome: '#121b25',
    swatch: { bg: '#101923', panel: '#263548', line: '#4a6078', accent: '#e9b04c', text: '#eef3f8', shadow: '#05080c', dot: 'rgba(147,197,253,.25)' }
  },
  {
    id: 'jade', name: 'Jade Dispatch', sub: 'Dark \u00b7 forest brass', chrome: '#0f1c17',
    swatch: { bg: '#0e1c16', panel: '#1f3a2e', line: '#3f6b57', accent: '#e3b955', text: '#eef6ef', shadow: '#040a07', dot: 'rgba(111,179,146,.28)' }
  },
  {
    id: 'plum', name: 'Midnight Plum', sub: 'Dark \u00b7 violet amber', chrome: '#1b1324',
    swatch: { bg: '#17111f', panel: '#32263f', line: '#66517a', accent: '#f2b95e', text: '#f4edf8', shadow: '#07050a', dot: 'rgba(242,185,94,.25)' }
  },
  {
    id: 'mist', name: 'Sea Fog', sub: 'Light \u00b7 teal mist', chrome: '#e9f0f2',
    swatch: { bg: '#e3eaee', panel: '#ffffff', line: '#9db2bd', accent: '#0f6f7a', text: '#1e2a30', shadow: '#b9c9d1', dot: 'rgba(40,75,95,.28)' }
  }
];

export const FONTS = [
  {
    id: 'codex', name: 'Field Codex', sub: 'Pixelify Sans \u00b7 Spectral', google: null,
    display: '"Pixelify Sans", "Trebuchet MS", system-ui, sans-serif',
    body: '"Spectral", Georgia, "Times New Roman", serif'
  },
  {
    id: 'editorial', name: 'Editorial', sub: 'Playfair Display \u00b7 Lora',
    google: 'family=Playfair+Display:wght@500;600;700&family=Lora:ital,wght@0,400;0,500;0,600;1,400',
    display: '"Playfair Display", Georgia, "Times New Roman", serif',
    body: '"Lora", Georgia, "Times New Roman", serif'
  },
  {
    id: 'humanist', name: 'Field Manual', sub: 'Oswald \u00b7 Inter',
    google: 'family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600;700',
    display: '"Oswald", "Arial Narrow", "Segoe UI", sans-serif',
    body: '"Inter", "Segoe UI", system-ui, sans-serif'
  },
  {
    id: 'terminal', name: 'Dispatch Terminal', sub: 'Courier Prime',
    google: 'family=Courier+Prime:ital,wght@0,400;0,700;1,400',
    display: '"Courier Prime", ui-monospace, Consolas, monospace',
    body: '"Courier Prime", ui-monospace, Consolas, monospace'
  },
  {
    id: 'classic', name: 'Classic Book', sub: 'Cinzel \u00b7 EB Garamond',
    google: 'family=Cinzel:wght@500;600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400',
    display: '"Cinzel", Georgia, "Times New Roman", serif',
    body: '"EB Garamond", Georgia, "Times New Roman", serif'
  },
  {
    id: 'rounded', name: 'Modern Rounded', sub: 'Fredoka \u00b7 Nunito Sans',
    google: 'family=Fredoka:wght@500;600;700&family=Nunito+Sans:ital,wght@0,400;0,600;0,700;1,400',
    display: '"Fredoka", "Trebuchet MS", system-ui, sans-serif',
    body: '"Nunito Sans", "Segoe UI", system-ui, sans-serif'
  }
];

const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
const fontById = (id) => FONTS.find((f) => f.id === id) || FONTS[0];

/* ---------- persistence ---------- */
function readSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
    return { theme: themeById(raw.theme).id, fonts: fontById(raw.fonts).id };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

let current = readSettings();
let dialog = null;
let statusEl = null;

/* ---------- font loading (lazy: only the chosen set, previews on dialog open) ---------- */
const requestedFonts = { codex: true };

function ensureFont(id) {
  const def = fontById(id);
  if (!def.google || requestedFonts[def.id]) return;
  requestedFonts[def.id] = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${def.google}&display=swap`;
  link.dataset.fontset = def.id;
  document.head.appendChild(link);
}

/* ---------- apply to the document ---------- */
function apply() {
  const root = document.documentElement;
  root.setAttribute('data-theme', current.theme);
  root.setAttribute('data-fonts', current.fonts);
  ensureFont(current.fonts);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', themeById(current.theme).chrome);
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function syncControls(message) {
  if (!dialog) return;
  dialog.querySelectorAll('input[name="nta-theme"]').forEach((input) => { input.checked = input.value === current.theme; });
  dialog.querySelectorAll('input[name="nta-fonts"]').forEach((input) => { input.checked = input.value === current.fonts; });
  const t = themeById(current.theme);
  const f = fontById(current.fonts);
  setStatus(message ? `${message} \u00b7 saved` : `In use: ${t.name} \u00b7 ${f.name}`);
}

function update(patch, message) {
  const next = {
    theme: themeById(patch.theme !== undefined ? patch.theme : current.theme).id,
    fonts: fontById(patch.fonts !== undefined ? patch.fonts : current.fonts).id
  };
  const changed = next.theme !== current.theme || next.fonts !== current.fonts;
  current = next;
  if (changed) writeSettings(current);
  apply();
  syncControls(message);
}

/* pick up changes made in another tab (storage event) or when waking from bfcache */
function pullExternal() {
  const next = readSettings();
  if (next.theme === current.theme && next.fonts === current.fonts) return;
  current = next;
  apply();
  syncControls();
  setStatus(`Synced from another tab \u00b7 ${themeById(next.theme).name} \u00b7 ${fontById(next.fonts).name}`);
}

/* ---------- option markup ---------- */
const cssFont = (stack) => stack.replace(/"/g, "'");

function optionMarkup() {
  const themes = THEMES.map((t) => {
    const s = t.swatch;
    const style = `--s-bg:${s.bg};--s-panel:${s.panel};--s-line:${s.line};--s-accent:${s.accent};--s-text:${s.text};--s-shadow:${s.shadow};--s-dot:${s.dot}`;
    return `
      <label class="theme-opt">
        <input type="radio" name="nta-theme" value="${t.id}">
        <span class="theme-opt__box">
          <span class="theme-opt__swatch" aria-hidden="true" style="${style}"><i class="theme-opt__card"></i><i class="theme-opt__bar"></i><i class="theme-opt__line"></i></span>
          <span class="theme-opt__name">${t.name}<small>${t.sub}</small></span>
        </span>
      </label>`;
  }).join('');

  const fonts = FONTS.map((f) => `
      <label class="font-opt">
        <input type="radio" name="nta-fonts" value="${f.id}">
        <span class="font-opt__box">
          <span class="font-opt__aa" aria-hidden="true" style="font-family:${cssFont(f.display)}">Aa</span>
          <span class="font-opt__text">
            <span class="font-opt__name">${f.name}</span>
            <small>${f.sub}</small>
            <span class="font-opt__sample" aria-hidden="true" style="font-family:${cssFont(f.body)}">Know the line.</span>
          </span>
        </span>
      </label>`).join('');

  return { themes, fonts };
}

/* ---------- boot ---------- */
export function initSettings() {
  dialog = document.getElementById('settings-dialog');
  const openBtn = document.getElementById('settings-open');
  const themeGrid = document.getElementById('theme-grid');
  const fontGrid = document.getElementById('font-grid');
  const resetBtn = document.getElementById('settings-reset');

  current = readSettings();
  apply();

  if (!dialog || !openBtn || !themeGrid || !fontGrid) return;

  statusEl = document.getElementById('settings-status');
  const markup = optionMarkup();
  themeGrid.innerHTML = markup.themes;
  fontGrid.innerHTML = markup.fonts;
  syncControls();

  const open = () => {
    /* previews need every pairing, so pull the rest of the font sets now */
    FONTS.forEach((f) => ensureFont(f.id));
    syncControls();
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    document.body.classList.add('settings-open');
    const checked = dialog.querySelector('input[name="nta-theme"]:checked');
    if (checked) checked.focus({ preventScroll: true });
  };

  const close = () => {
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    document.body.classList.remove('settings-open');
    openBtn.focus({ preventScroll: true });
  };

  openBtn.addEventListener('click', open);

  dialog.addEventListener('close', () => {
    document.body.classList.remove('settings-open');
    openBtn.focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', () => {
    document.body.classList.remove('settings-open');
  });

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close(); /* backdrop click */
    else if (e.target.closest('[data-settings-close]')) close();
  });

  dialog.addEventListener('change', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.checked) return;
    if (input.name === 'nta-theme') update({ theme: input.value }, `Theme: ${themeById(input.value).name}`);
    else if (input.name === 'nta-fonts') update({ fonts: input.value }, `Type: ${fontById(input.value).name}`);
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      update({ ...DEFAULT_SETTINGS }, 'Restored Field Codex defaults');
      const checked = dialog.querySelector('input[name="nta-theme"]:checked');
      if (checked) checked.focus({ preventScroll: true });
    });
  }

  window.addEventListener('storage', (e) => {
    if (e.key === SETTINGS_KEY || e.key === null) pullExternal();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pullExternal();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) pullExternal();
  });
}

/* Handy for the settings dialog / console: read the current selection */
export function getSettings() {
  return { ...current };
}
