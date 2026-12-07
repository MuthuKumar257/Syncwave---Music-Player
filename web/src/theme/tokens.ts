export type ThemeMode = 'light' | 'dark';

export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark'] as const;
export const DEFAULT_THEME_MODE: ThemeMode = 'light';
export const THEME_STORAGE_KEY = 'syncwave_theme_mode';

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'dark') return 'dark';
    if (normalized === 'light') return 'light';
  }
  return DEFAULT_THEME_MODE;
}

export interface LiquidGlassThemeTokens {
  mode: ThemeMode;
  metaThemeColor: string;
  background: string;
  surfaceDeepest: string;
  surface: string;
  surfaceElevated: string;
  surfaceHover: string;
  glassPanel: string;
  glassPanelFallback: string;
  glassCard: string;
  glassCardFallback: string;
  glassChrome: string;
  glassChromeFallback: string;
  glassHighlight: string;
  hairline: string;
  hairlineStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentContrast: string;
  accentMuted: string;
  primary: string;
  primaryContrast: string;
  scrim: string;
  shadowCard: string;
  shadowFloating: string;
  success: string;
  error: string;
  warning: string;
}

export const LIGHT_THEME_TOKENS: LiquidGlassThemeTokens = {
  mode: 'light',
  metaThemeColor: '#F3F5F8',
  background: '#F3F5F8',
  surfaceDeepest: '#E8ECF2',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FAFC',
  surfaceHover: '#EEF2F7',
  glassPanel: 'rgba(255, 255, 255, 0.72)',
  glassPanelFallback: '#FAFBFD',
  glassCard: 'rgba(255, 255, 255, 0.68)',
  glassCardFallback: '#FFFFFF',
  glassChrome: 'rgba(247, 249, 252, 0.80)',
  glassChromeFallback: '#F4F6FA',
  glassHighlight: 'rgba(255, 255, 255, 0.90)',
  hairline: 'rgba(15, 23, 42, 0.09)',
  hairlineStrong: 'rgba(15, 23, 42, 0.16)',
  textPrimary: '#111318',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  accent: '#D97706',
  accentHover: '#B45309',
  accentContrast: '#FFFFFF',
  accentMuted: 'rgba(217, 119, 6, 0.12)',
  primary: '#111318',
  primaryContrast: '#FFFFFF',
  scrim: 'rgba(15, 23, 42, 0.28)',
  shadowCard: '0 8px 24px -6px rgba(15, 23, 42, 0.08), 0 2px 6px -1px rgba(15, 23, 42, 0.04)',
  shadowFloating: '0 20px 44px -12px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.06)',
  success: '#059669',
  error: '#DC2626',
  warning: '#D97706'
};

export const DARK_THEME_TOKENS: LiquidGlassThemeTokens = {
  mode: 'dark',
  metaThemeColor: '#0B0C0E',
  background: '#0B0C0E',
  surfaceDeepest: '#07080A',
  surface: '#16181D',
  surfaceElevated: '#1F2229',
  surfaceHover: '#282C35',
  glassPanel: 'rgba(24, 26, 32, 0.72)',
  glassPanelFallback: '#16181D',
  glassCard: 'rgba(28, 31, 38, 0.66)',
  glassCardFallback: '#1B1D24',
  glassChrome: 'rgba(16, 18, 22, 0.80)',
  glassChromeFallback: '#121317',
  glassHighlight: 'rgba(255, 255, 255, 0.14)',
  hairline: 'rgba(255, 255, 255, 0.10)',
  hairlineStrong: 'rgba(255, 255, 255, 0.18)',
  textPrimary: '#F4F5F7',
  textSecondary: '#A8ADB8',
  textMuted: '#7E8492',
  accent: '#F59E0B',
  accentHover: '#D97706',
  accentContrast: '#0B0C0E',
  accentMuted: 'rgba(245, 158, 11, 0.16)',
  primary: '#F4F5F7',
  primaryContrast: '#0B0C0E',
  scrim: 'rgba(0, 0, 0, 0.62)',
  shadowCard: '0 10px 28px -8px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.25)',
  shadowFloating: '0 24px 52px -12px rgba(0, 0, 0, 0.68), 0 4px 16px rgba(0, 0, 0, 0.4)',
  success: '#34D399',
  error: '#F87171',
  warning: '#F59E0B'
};

export function getThemeTokens(mode: ThemeMode): LiquidGlassThemeTokens {
  return mode === 'dark' ? DARK_THEME_TOKENS : LIGHT_THEME_TOKENS;
}
