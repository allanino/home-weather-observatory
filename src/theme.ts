export type ThemePreference = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'theme_preference';
const LIGHT_THEME_COLOR = '#edf1f5';
const DARK_THEME_COLOR = '#101925';

function isValidThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemePreference(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function getResolvedTheme(preference: ThemePreference = getThemePreference()): 'light' | 'dark' {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function updateThemeColorMeta(preference: ThemePreference): void {
  const lightMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="light"]');
  const darkMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="dark"]');
  if (lightMeta) {
    lightMeta.content = preference === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  }
  if (darkMeta) {
    darkMeta.content = preference === 'light' ? LIGHT_THEME_COLOR : DARK_THEME_COLOR;
  }
}

export function applyTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'light' || preference === 'dark') {
    document.documentElement.dataset.theme = preference;
  } else {
    delete document.documentElement.dataset.theme;
  }

  updateThemeColorMeta(preference);
  return getResolvedTheme(preference);
}

export function setThemePreference(preference: ThemePreference): 'light' | 'dark' {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
  return applyTheme(preference);
}

export function watchSystemTheme(onChange: (resolved: 'light' | 'dark') => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = () => {
    if (getThemePreference() === 'system') {
      onChange(media.matches ? 'dark' : 'light');
    }
  };
  media.addEventListener('change', handler);
  return () => media.removeEventListener('change', handler);
}
