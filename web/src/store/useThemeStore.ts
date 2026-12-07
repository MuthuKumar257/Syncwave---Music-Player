import { create } from 'zustand';
import {
  DEFAULT_THEME_MODE,
  THEME_STORAGE_KEY,
  ThemeMode,
  getThemeTokens,
  normalizeThemeMode
} from '../theme/tokens';

function readStoredTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return DEFAULT_THEME_MODE;
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved) return normalizeThemeMode(saved);
  } catch {
    // Ignore storage read issues
  }
  return DEFAULT_THEME_MODE;
}

function persistTheme(mode: ThemeMode): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota issues
  }
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tokens = getThemeTokens(mode);

  root.setAttribute('data-theme', mode);
  root.classList.remove('light', 'dark');
  root.classList.add(mode);
  root.style.colorScheme = mode;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens.metaThemeColor);
  }
}

interface ThemeState {
  mode: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  hydrateTheme: () => ThemeMode;
}

const initialMode = readStoredTheme();
applyThemeToDocument(initialMode);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,

  setTheme: (nextMode) => {
    const mode = normalizeThemeMode(nextMode);
    persistTheme(mode);
    applyThemeToDocument(mode);
    set({ mode });
  },

  toggleTheme: () => {
    const nextMode: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    get().setTheme(nextMode);
  },

  hydrateTheme: () => {
    const mode = readStoredTheme();
    applyThemeToDocument(mode);
    set({ mode });
    return mode;
  }
}));
