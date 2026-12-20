import { useEffect } from 'react';
import { useSettings } from '../stores/settingsStore';

/** Applies the theme class to <html>. `forceDark` is used by the editor workspace. */
export function useApplyTheme(forceDark = false) {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = forceDark || theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme, forceDark]);
}
