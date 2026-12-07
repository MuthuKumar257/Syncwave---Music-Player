import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageBacking = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageBacking.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storageBacking.set(key, String(value));
  },
  removeItem: (key: string) => {
    storageBacking.delete(key);
  },
  clear: () => {
    storageBacking.clear();
  }
};

vi.stubGlobal('localStorage', localStorageMock);

import {
  DEFAULT_THEME_MODE,
  DARK_THEME_TOKENS,
  LIGHT_THEME_TOKENS,
  THEME_MODES,
  THEME_STORAGE_KEY,
  normalizeThemeMode
} from '../theme/tokens';
import { useThemeStore } from '../store/useThemeStore';
import { useAuthStore } from '../store/useAuthStore';

describe('SyncWave Strict Two-Theme & Liquid Glass System (Web)', () => {
  beforeEach(() => {
    storageBacking.clear();
    vi.restoreAllMocks();
    useThemeStore.getState().setTheme('light');
    storageBacking.clear();
  });

  it('supports strictly two modes (light and dark) and defaults first-time users to light', () => {
    expect(THEME_MODES).toEqual(['light', 'dark']);
    expect(DEFAULT_THEME_MODE).toBe('light');

    // Legacy or unsupported preset values normalize strictly to light
    expect(normalizeThemeMode(undefined)).toBe('light');
    expect(normalizeThemeMode('SYSTEM')).toBe('light');
    expect(normalizeThemeMode('amoled')).toBe('light');
    expect(normalizeThemeMode('custom')).toBe('light');
    expect(normalizeThemeMode('DARK')).toBe('dark');
    expect(normalizeThemeMode('light')).toBe('light');

    // Clean storage hydrate yields Light Mode
    expect(useThemeStore.getState().hydrateTheme()).toBe('light');
    expect(useThemeStore.getState().mode).toBe('light');
  });

  it('defines translucent Liquid Glass tokens with readable contrast in both Light and Dark themes', () => {
    expect(LIGHT_THEME_TOKENS.mode).toBe('light');
    expect(LIGHT_THEME_TOKENS.glassPanel).toContain('rgba(');
    expect(LIGHT_THEME_TOKENS.glassCard).toContain('rgba(');
    expect(LIGHT_THEME_TOKENS.textPrimary).toBe('#111318');
    expect(LIGHT_THEME_TOKENS.background).toBe('#F3F5F8');

    expect(DARK_THEME_TOKENS.mode).toBe('dark');
    expect(DARK_THEME_TOKENS.glassPanel).toContain('rgba(');
    expect(DARK_THEME_TOKENS.glassCard).toContain('rgba(');
    expect(DARK_THEME_TOKENS.background).toBe('#0B0C0E');
  });

  it('persists selected theme across toggle, page refresh hydration, and logout', () => {
    useThemeStore.getState().setTheme('dark');
    expect(localStorageMock.getItem(THEME_STORAGE_KEY)).toBe('dark');

    // Simulate reload / re-hydration
    useThemeStore.setState({ mode: 'light' });
    const rehydrated = useThemeStore.getState().hydrateTheme();
    expect(rehydrated).toBe('dark');
    expect(useThemeStore.getState().mode).toBe('dark');

    // Switching via AuthStore updateSettings updates theme store + persists
    useAuthStore.setState({
      token: null,
      user: null,
      isAuthenticated: false,
      settings: {
        crossfadeDurationSeconds: 3,
        themeMode: 'DARK',
        streamingQuality: 'HIGH',
        offlineCacheLimitMb: 1024,
        autoScheduleEnabled: true
      }
    });

    void useAuthStore.getState().updateSettings({ themeMode: 'LIGHT' });
    expect(useThemeStore.getState().mode).toBe('light');
    expect(localStorageMock.getItem(THEME_STORAGE_KEY)).toBe('light');

    // Toggle back to Dark and ensure logout does NOT wipe theme preference
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().mode).toBe('dark');

    useAuthStore.getState().logout();
    expect(localStorageMock.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(useThemeStore.getState().hydrateTheme()).toBe('dark');
  });

  it('preserves explicit local Light Mode preference even if cloud sync returns default isDarkMode', async () => {
    useThemeStore.getState().setTheme('light');
    localStorageMock.setItem('syncwave_token', 'tok_theme_test');
    useAuthStore.setState({ token: 'tok_theme_test', isAuthenticated: true });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        user: {
          id: 'usr_1',
          email: 'user@syncwave.app',
          displayName: 'Listener',
          authProvider: 'EMAIL'
        },
        settings: {
          crossfadeDurationSeconds: 3,
          themeMode: 'DARK',
          streamingQuality: 'HIGH',
          offlineCacheLimitMb: 1024,
          autoScheduleEnabled: true
        }
      })
    } as any);

    await useAuthStore.getState().syncWithCloud();

    expect(localStorageMock.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(useAuthStore.getState().settings?.themeMode).toBe('LIGHT');
    expect(useThemeStore.getState().mode).toBe('light');
  });
});
