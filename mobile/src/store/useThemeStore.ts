import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_THEME_MODE,
  DarkColors,
  LightColors,
  THEME_STORAGE_KEY,
  ThemeColors,
  ThemeMode,
  getThemeColors,
  normalizeThemeMode
} from '../theme/tokens';

interface MobileThemeState {
  mode: ThemeMode;
  colors: ThemeColors;
  isHydrated: boolean;
  hydrateTheme: () => Promise<ThemeMode>;
  setTheme: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

export const useThemeStore = create<MobileThemeState>((set, get) => ({
  mode: DEFAULT_THEME_MODE,
  colors: LightColors,
  isHydrated: false,

  hydrateTheme: async () => {
    try {
      const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      const mode = stored ? normalizeThemeMode(stored) : DEFAULT_THEME_MODE;
      set({
        mode,
        colors: mode === 'dark' ? DarkColors : LightColors,
        isHydrated: true
      });
      return mode;
    } catch {
      set({
        mode: DEFAULT_THEME_MODE,
        colors: LightColors,
        isHydrated: true
      });
      return DEFAULT_THEME_MODE;
    }
  },

  setTheme: async (nextMode) => {
    const mode = normalizeThemeMode(nextMode);
    set({
      mode,
      colors: getThemeColors(mode),
      isHydrated: true
    });
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Non-fatal persistence failure
    }
  },

  toggleTheme: async () => {
    const nextMode: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    await get().setTheme(nextMode);
  }
}));

export function useTheme() {
  const mode = useThemeStore((s) => s.mode);
  const colors = useThemeStore((s) => s.colors);
  const setTheme = useThemeStore((s) => s.setTheme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  return {
    mode,
    isDark: mode === 'dark',
    colors,
    setTheme,
    toggleTheme
  };
}
