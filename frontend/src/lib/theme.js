const STORAGE_KEY = 'techverse-theme';
export const THEME_CHANGE_EVENT = 'techverse:theme-change';

export function readStoredTheme() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* storage unavailable: fall back to dark */ }
  return 'dark';
}

// Called once in main.jsx before the first render so the page never flashes the wrong theme.
export function applyInitialTheme() {
  document.documentElement.dataset.theme = readStoredTheme();
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { window.localStorage.setItem(STORAGE_KEY, theme); } catch { /* not persisted */ }
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
}
