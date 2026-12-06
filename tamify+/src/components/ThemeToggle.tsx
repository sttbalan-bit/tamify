import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const KEY = 'tamify_theme';

export type Theme = 'light' | 'dark';

export function getTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', t === 'dark' ? '#0B1020' : '#4F46E5');
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage unavailable (private mode) — theme still applies for this session */
  }
}

/** Light / dark switch. Light is the default; the choice persists. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setLocal] = useState<Theme>('light');
  useEffect(() => setLocal(getTheme()), []);
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      id="btn-theme-toggle"
      type="button"
      onClick={() => {
        setTheme(next);
        setLocal(next);
      }}
      className={`btn btn-ghost btn-sm !px-2 ${className}`}
      title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}
