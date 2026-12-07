import { Platform, ViewStyle } from 'react-native';
import { ThemeColors } from './tokens';
import { Radius } from './spacing';

/**
 * Performance-optimized iPhone-inspired Liquid Glass styles for React Native.
 * Uses translucent fills, crisp hairline borders, subtle depth shadows,
 * and specular highlight edges without heavy software-blur overhead.
 */
type GlassShadowStyle = Pick<
  ViewStyle,
  'shadowColor' | 'shadowOffset' | 'shadowOpacity' | 'shadowRadius' | 'elevation'
>;

export function getGlassShadow(colors: ThemeColors, elevated = false): GlassShadowStyle {
  const isDark = colors.mode === 'dark';
  return Platform.select({
    ios: {
      shadowColor: isDark ? '#000000' : '#0F172A',
      shadowOffset: { width: 0, height: elevated ? 10 : 6 },
      shadowOpacity: isDark ? (elevated ? 0.48 : 0.32) : elevated ? 0.14 : 0.08,
      shadowRadius: elevated ? 22 : 14
    },
    android: {
      elevation: elevated ? 8 : 3
    },
    default: {}
  }) as GlassShadowStyle;
}

export function getGlassCardStyle(colors: ThemeColors): ViewStyle {
  return {
    backgroundColor: colors.glassCard,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderTopColor: colors.glassHighlight,
    borderRadius: Radius.card,
    ...getGlassShadow(colors, false)
  };
}

export function getGlassPanelStyle(colors: ThemeColors): ViewStyle {
  return {
    backgroundColor: colors.glassPanel,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderTopColor: colors.glassHighlight,
    borderRadius: Radius.panel,
    ...getGlassShadow(colors, true)
  };
}

export function getGlassChromeStyle(colors: ThemeColors): ViewStyle {
  return {
    backgroundColor: colors.glassChrome,
    borderColor: colors.hairline,
    borderTopColor: colors.glassHighlight,
    ...getGlassShadow(colors, true)
  };
}

export function getGlassModalStyle(colors: ThemeColors): ViewStyle {
  return {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.hairlineLight,
    borderTopColor: colors.glassHighlight,
    borderRadius: Radius.panel,
    ...getGlassShadow(colors, true)
  };
}

export function getGlassInputStyle(colors: ThemeColors): ViewStyle {
  return {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: Radius.control
  };
}
