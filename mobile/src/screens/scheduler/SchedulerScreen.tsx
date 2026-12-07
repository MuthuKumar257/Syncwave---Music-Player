import React, { useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Switch
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/useAuthStore';
import { useSchedulerStore } from '../../store/useSchedulerStore';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { getGlassCardStyle, getGlassPanelStyle, getGlassShadow } from '../../theme/glass';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useBottomBarOffset } from '../../utils/responsive';

export const SchedulerScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { isAuthenticated, user } = useAuthStore();
  const { schedules, initialize, toggleSchedule } = useSchedulerStore();
  const bottomOffset = useBottomBarOffset();

  useEffect(() => {
    if (isAuthenticated && user?.id) {
      void initialize(user.id);
    }
  }, [isAuthenticated, user?.id, initialize]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        {navigation.canGoBack() ? (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={styles.backButton}>← Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 48 }} />
        )}
        <Text style={styles.headerTitle}>Music Scheduler</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {!isAuthenticated ? (
          /* =========================================
             GUEST MODE: SHOW LOGIN PROMPT
             ========================================= */
          <View style={styles.guestPromptCard}>
            <View style={styles.guestPromptIconCircle}>
              <Text style={styles.guestPromptIconText}>⏰</Text>
            </View>
            <Text style={styles.guestPromptTitle}>Sign in for Smart Scheduler</Text>
            <Text style={styles.guestPromptSubtitle}>
              Sign in to configure automated music routines, daily alarms, and time-based playback schedules tailored to your routine.
            </Text>
            <View style={styles.guestPromptActions}>
              <TouchableOpacity
                style={styles.guestPromptPrimaryBtn}
                onPress={() => navigation.navigate('Login')}
                activeOpacity={0.8}
              >
                <Text style={styles.guestPromptPrimaryBtnText}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.guestPromptSecondaryBtn}
                onPress={() => navigation.navigate('SignUp')}
                activeOpacity={0.8}
              >
                <Text style={styles.guestPromptSecondaryBtnText}>Create Account</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          /* =========================================
             AUTHENTICATED SCHEDULER VIEW
             ========================================= */
          <View>
            <View style={styles.schedulerActiveCard}>
              <Text style={styles.schedulerSectionTitle}>Active Music Routines</Text>
              <Text style={styles.schedulerSectionSubtitle}>
                Your configured smart transitions will automatically trigger music at exact schedule times.
              </Text>
              {schedules.map((routine) => (
                <View key={routine.id} style={styles.routineItem}>
                  <Text style={styles.routineTime}>{routine.startTime}</Text>
                  <View style={styles.routineMeta}>
                    <Text style={styles.routineTitle}>{routine.name}</Text>
                    <Text style={styles.routineDays}>
                      {routine.repeatType} &bull; {routine.targetName}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void toggleSchedule(routine.id)}
                    style={[styles.activeTag, !routine.isEnabled && styles.inactiveTag]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.activeTagText, !routine.isEnabled && styles.inactiveTagText]}>
                      {routine.isEnabled ? 'Active' : 'Off'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
              {schedules.length === 0 && (
                <View style={{ paddingVertical: Spacing.lg, alignItems: 'center' }}>
                  <Text style={{ color: colors.textTertiary, fontSize: 13 }}>No active routines configured.</Text>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={{ height: bottomOffset }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  backButton: {
    ...Typography.bodyMedium,
    color: colors.accent,
    fontWeight: '600' as const
  },
  headerTitle: {
    ...Typography.h2,
    color: colors.textPrimary
  },
  headerSpacer: {
    width: 48
  },
  content: {
    padding: Spacing.xl,
    paddingBottom: 80
  },
  guestPromptCard: {
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.xl,
    alignItems: 'center' as const,
    marginTop: Spacing.lg
  },
  guestPromptIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceRaised,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    marginBottom: Spacing.md
  },
  guestPromptIconText: {
    fontSize: 28
  },
  guestPromptTitle: {
    ...Typography.h2,
    color: colors.textPrimary,
    textAlign: 'center' as const,
    marginBottom: Spacing.xs
  },
  guestPromptSubtitle: {
    ...Typography.body2,
    color: colors.textSecondary,
    textAlign: 'center' as const,
    marginBottom: Spacing.lg,
    paddingHorizontal: Spacing.md
  },
  guestPromptActions: {
    flexDirection: 'row' as const,
    gap: Spacing.sm
  },
  guestPromptPrimaryBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.control,
    ...getGlassShadow(colors, false)
  },
  guestPromptPrimaryBtnText: {
    ...Typography.caption,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  guestPromptSecondaryBtn: {
    ...getGlassCardStyle(colors),
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.control
  },
  guestPromptSecondaryBtnText: {
    ...Typography.caption,
    fontWeight: '600' as const,
    color: colors.textPrimary
  },
  schedulerActiveCard: {
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.lg,
    marginBottom: Spacing.md
  },
  schedulerSectionTitle: {
    ...Typography.h3,
    color: colors.textPrimary,
    marginBottom: 4
  },
  schedulerSectionSubtitle: {
    ...Typography.caption,
    color: colors.textSecondary,
    marginBottom: Spacing.md
  },
  routineItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.control,
    padding: Spacing.md,
    marginBottom: Spacing.sm
  },
  routineTime: {
    ...Typography.monoSmall,
    color: colors.accent,
    fontWeight: '700' as const,
    width: 80
  },
  routineMeta: {
    flex: 1
  },
  routineTitle: {
    ...Typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: '600' as const
  },
  routineDays: {
    ...Typography.caption,
    color: colors.textTertiary,
    marginTop: 2
  },
  activeTag: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.tag
  },
  activeTagText: {
    ...Typography.monoSmall,
    color: colors.success,
    fontSize: 10,
    fontWeight: '700' as const
  },
  inactiveTag: {
    backgroundColor: colors.surfaceHover
  },
  inactiveTagText: {
    color: colors.textTertiary
  },
  footerSpacing: {
    height: 60
  }
});
