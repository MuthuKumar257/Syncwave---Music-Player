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

export interface ThemeColors {
  mode: ThemeMode;
  statusBarStyle: 'dark-content' | 'light-content';
  background: string;
  backgroundSecondary: string;
  surface: string;
  surfaceRaised: string;
  surfaceElevated: string;
  surfaceHover: string;
  surfaceDeepest: string;
  glassPanel: string;
  glassCard: string;
  glassChrome: string;
  glassHighlight: string;
  scrim: string;

  // Borders
  hairline: string;
  hairlineLight: string;

  // Text Roles
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;

  // Restrained Brand Accent
  accent: string;
  accentHover: string;
  accentContrast: string;
  accentMuted: string;
  primary: string;
  primaryContrast: string;

  // Semantic
  error: string;
  success: string;
  info: string;

  // Shadows
  shadowColor: string;

  // Platform badges
  spotify: string;
  youtube: string;
  apple: string;
}

export const LightColors: ThemeColors = {
  mode: 'light',
  statusBarStyle: 'dark-content',
  background: '#F3F5F8',
  backgroundSecondary: '#E9EDF4',
  surface: 'rgba(255, 255, 255, 0.84)',
  surfaceRaised: 'rgba(255, 255, 255, 0.94)',
  surfaceElevated: 'rgba(248, 250, 252, 0.92)',
  surfaceHover: 'rgba(241, 245, 249, 0.96)',
  surfaceDeepest: '#E8ECF2',
  glassPanel: 'rgba(255, 255, 255, 0.78)',
  glassCard: 'rgba(255, 255, 255, 0.74)',
  glassChrome: 'rgba(247, 249, 252, 0.90)',
  glassHighlight: 'rgba(255, 255, 255, 0.95)',
  scrim: 'rgba(15, 23, 42, 0.30)',

  hairline: 'rgba(15, 23, 42, 0.09)',
  hairlineLight: 'rgba(15, 23, 42, 0.16)',

  textPrimary: '#111318',
  textSecondary: '#4B5563',
  textTertiary: '#6B7280',

  accent: '#D97706',
  accentHover: '#B45309',
  accentContrast: '#FFFFFF',
  accentMuted: 'rgba(217, 119, 6, 0.12)',
  primary: '#111318',
  primaryContrast: '#FFFFFF',

  error: '#DC2626',
  success: '#059669',
  info: '#2563EB',

  shadowColor: 'rgba(15, 23, 42, 0.12)',

  spotify: '#1DB954',
  youtube: '#FF0000',
  apple: '#FA243C'
};

export const DarkColors: ThemeColors = {
  mode: 'dark',
  statusBarStyle: 'light-content',
  background: '#0B0C0E',
  backgroundSecondary: '#111318',
  surface: 'rgba(26, 28, 34, 0.82)',
  surfaceRaised: 'rgba(36, 39, 48, 0.90)',
  surfaceElevated: 'rgba(31, 34, 41, 0.88)',
  surfaceHover: 'rgba(46, 50, 60, 0.92)',
  surfaceDeepest: '#07080A',
  glassPanel: 'rgba(24, 26, 32, 0.78)',
  glassCard: 'rgba(28, 31, 38, 0.74)',
  glassChrome: 'rgba(16, 18, 22, 0.90)',
  glassHighlight: 'rgba(255, 255, 255, 0.14)',
  scrim: 'rgba(0, 0, 0, 0.64)',

  hairline: 'rgba(255, 255, 255, 0.10)',
  hairlineLight: 'rgba(255, 255, 255, 0.18)',

  textPrimary: '#F4F5F7',
  textSecondary: '#A8ADB8',
  textTertiary: '#7E8492',

  accent: '#F59E0B',
  accentHover: '#D97706',
  accentContrast: '#0B0C0E',
  accentMuted: 'rgba(245, 158, 11, 0.16)',
  primary: '#F4F5F7',
  primaryContrast: '#0B0C0E',

  error: '#F87171',
  success: '#34D399',
  info: '#60A5FA',

  shadowColor: 'rgba(0, 0, 0, 0.50)',

  spotify: '#1DB954',
  youtube: '#FF0000',
  apple: '#FA243C'
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DarkColors : LightColors;
}
