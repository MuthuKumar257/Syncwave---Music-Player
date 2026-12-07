import { describe, it, expect, beforeEach, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_THEME_MODE,
  DarkColors,
  LightColors,
  THEME_MODES,
  THEME_STORAGE_KEY,
  getThemeColors,
  normalizeThemeMode
} from '../theme/tokens';
import { useThemeStore } from '../store/useThemeStore';
import { clearAllUserData } from '../utils/userDataCleanup';

describe('SyncWave Strict Two-Theme & Liquid Glass System (Mobile)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await AsyncStorage.clear();
    useThemeStore.setState({
      mode: DEFAULT_THEME_MODE,
      colors: LightColors,
      isHydrated: false
    });
  });

  it('enforces strictly two themes (light & dark) and defaults first-time users to Light Mode', async () => {
    expect(THEME_MODES).toEqual(['light', 'dark']);
    expect(DEFAULT_THEME_MODE).toBe('light');

    expect(normalizeThemeMode(undefined)).toBe('light');
    expect(normalizeThemeMode('system')).toBe('light');
    expect(normalizeThemeMode('amoled')).toBe('light');
    expect(normalizeThemeMode('custom-blue')).toBe('light');
    expect(normalizeThemeMode('dark')).toBe('dark');

    const hydrated = await useThemeStore.getState().hydrateTheme();
    expect(hydrated).toBe('light');
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().colors).toEqual(LightColors);
    expect(useThemeStore.getState().isHydrated).toBe(true);
  });

  it('provides iOS-style translucent Liquid Glass tokens for Light and Dark modes', () => {
    expect(LightColors.statusBarStyle).toBe('dark-content');
    expect(LightColors.glassPanel).toContain('rgba(');
    expect(LightColors.glassCard).toContain('rgba(');
    expect(LightColors.textPrimary).toBe('#111318');
    expect(LightColors.background).toBe('#F3F5F8');

    expect(DarkColors.statusBarStyle).toBe('light-content');
    expect(DarkColors.glassPanel).toContain('rgba(');
    expect(DarkColors.glassCard).toContain('rgba(');
    expect(DarkColors.background).toBe('#0B0C0E');

    expect(getThemeColors('light')).toBe(LightColors);
    expect(getThemeColors('dark')).toBe(DarkColors);
  });

  it('persists selected theme across toggle, app restart hydration, and full user data cleanup', async () => {
    // User switches to Dark Mode in Settings
    await useThemeStore.getState().setTheme('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().colors).toEqual(DarkColors);
    expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    // Simulate logout / complete user data cleanup
    await clearAllUserData({ notifyBackend: false, deleteDownloadedFiles: false });

    // Theme key MUST survive logout / reset
    expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    // Simulate cold app restart
    useThemeStore.setState({
      mode: DEFAULT_THEME_MODE,
      colors: LightColors,
      isHydrated: false
    });
    const modeAfterRestart = await useThemeStore.getState().hydrateTheme();
    expect(modeAfterRestart).toBe('dark');
    expect(useThemeStore.getState().colors).toEqual(DarkColors);

    // Toggle back to Light Mode
    await useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });
});
