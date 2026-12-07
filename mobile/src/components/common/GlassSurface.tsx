import React from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '../../store/useThemeStore';
import { getGlassCardStyle, getGlassPanelStyle, getGlassChromeStyle } from '../../theme/glass';

interface GlassSurfaceProps {
  variant?: 'card' | 'panel' | 'chrome';
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  variant = 'panel',
  style,
  children
}) => {
  const { colors } = useTheme();
  const baseStyle =
    variant === 'card'
      ? getGlassCardStyle(colors)
      : variant === 'chrome'
        ? getGlassChromeStyle(colors)
        : getGlassPanelStyle(colors);

  return <View style={[baseStyle, style]}>{children}</View>;
};
