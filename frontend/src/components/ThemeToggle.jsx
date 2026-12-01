import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { readStoredTheme, setTheme, THEME_CHANGE_EVENT } from '../lib/theme.js';

function ThemeToggle({ className = '' }) {
  const [theme, setThemeState] = useState(() => document.documentElement.dataset.theme || readStoredTheme());

  useEffect(() => {
    const sync = (event) => setThemeState(event.detail);
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className={`theme-toggle ${className}`.trim()} onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
      <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  );
}

export default ThemeToggle;
