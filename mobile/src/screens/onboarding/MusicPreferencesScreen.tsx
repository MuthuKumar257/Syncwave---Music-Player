import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useRecommendationStore } from '../../store/useRecommendationStore';
import { ArtistCard } from '../../components/cards/ArtistCard';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { getGlassCardStyle, getGlassChromeStyle, getGlassInputStyle, getGlassShadow } from '../../theme/glass';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsiveMetrics } from '../../utils/responsive';

export const MusicPreferencesScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const {
    selectedLanguages,
    selectedDirectors,
    selectedSingers,
    artistsCatalog,
    isLoadingArtists,
    fetchArtists,
    toggleDirector,
    toggleSinger,
    selectAllDirectors,
    clearAllDirectors,
    selectAllSingers,
    clearAllSingers,
    selectAllArtists,
    clearAllArtists,
    savePreferences,
    skipOnboarding
  } = useRecommendationStore();

  const [activeTab, setActiveTab] = useState<'ALL' | 'DIRECTORS' | 'SINGERS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewAll, setViewAll] = useState(false);
  const insets = useSafeAreaInsets();
  const { isSmallPhone } = useResponsiveMetrics();

  useEffect(() => {
    fetchArtists(selectedLanguages);
  }, [selectedLanguages]);

  // Filter by Tab and Search
  const displayedArtists = useMemo(() => {
    let list = artistsCatalog;

    if (activeTab === 'DIRECTORS') {
      list = list.filter((a) => a.role === 'DIRECTOR');
    } else if (activeTab === 'SINGERS') {
      list = list.filter((a) => a.role === 'SINGER');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.roleTitle && a.roleTitle.toLowerCase().includes(q)) ||
          a.knownFor.some((k) => k.toLowerCase().includes(q)) ||
          a.popularTracks.some((t) => t.toLowerCase().includes(q)) ||
          a.languages.some((l) => l.toLowerCase().includes(q))
      );
    }

    return viewAll || searchQuery ? list : list.slice(0, 16);
  }, [artistsCatalog, activeTab, searchQuery, viewAll]);

  const totalSelectedCount = selectedDirectors.length + selectedSingers.length;

  const handleFinish = async () => {
    await savePreferences();
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('MainTabs');
    }
  };

  const handleSkip = async () => {
    await skipOnboarding();
    navigation.replace('MainTabs');
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.stepBadge}>
          <Text style={styles.stepText}>Step 2 of 2 • Artists Preferences</Text>
        </View>
        <Text style={styles.title}>Artists Preferences</Text>
        <Text style={styles.subtitle}>
          Select your favourite Artists (Music Directors & Singers) on this screen
        </Text>
        <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      {/* Segmented Filter Pills */}
      <View style={[styles.tabContainer, isSmallPhone && { marginHorizontal: Spacing.sm }]}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'ALL' && styles.activeTabButton]}
          onPress={() => setActiveTab('ALL')}
          activeOpacity={0.8}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.tabText,
              isSmallPhone && { fontSize: 11 },
              activeTab === 'ALL' && styles.activeTabText
            ]}
          >
            {isSmallPhone ? 'All' : 'All Artists'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'DIRECTORS' && styles.activeTabButton]}
          onPress={() => setActiveTab('DIRECTORS')}
          activeOpacity={0.8}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.tabText,
              isSmallPhone && { fontSize: 11 },
              activeTab === 'DIRECTORS' && styles.activeTabText
            ]}
          >
            {isSmallPhone ? `Directors (${selectedDirectors.length})` : `Music Directors (${selectedDirectors.length})`}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'SINGERS' && styles.activeTabButton]}
          onPress={() => setActiveTab('SINGERS')}
          activeOpacity={0.8}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.tabText,
              isSmallPhone && { fontSize: 11 },
              activeTab === 'SINGERS' && styles.activeTabText
            ]}
          >
            Singers ({selectedSingers.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search and Bulk Actions Bar */}
      <View style={styles.controlsRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search artists, composers, movies..."
          placeholderTextColor={colors.textTertiary}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <TouchableOpacity
          style={styles.bulkButton}
          onPress={
            activeTab === 'DIRECTORS'
              ? selectAllDirectors
              : activeTab === 'SINGERS'
              ? selectAllSingers
              : selectAllArtists
          }
        >
          <Text style={styles.bulkText}>Select All</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.bulkButton}
          onPress={
            activeTab === 'DIRECTORS'
              ? clearAllDirectors
              : activeTab === 'SINGERS'
              ? clearAllSingers
              : clearAllArtists
          }
        >
          <Text style={styles.bulkTextClear}>Clear</Text>
        </TouchableOpacity>
      </View>

      {/* Counter Badge */}
      <View style={styles.counterRow}>
        <Text style={styles.counterText}>
          Total Selected: {totalSelectedCount} Artists ({selectedDirectors.length} Directors • {selectedSingers.length} Singers)
        </Text>
      </View>

      {/* Artist Grid */}
      {isLoadingArtists ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.accent} size="small" />
          <Text style={styles.loadingText}>Loading curated artist catalog with original photos...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.artistListContent}>
          <View style={styles.artistGrid}>
            {displayedArtists.map((artist) => {
              const isSelected =
                artist.role === 'DIRECTOR'
                  ? selectedDirectors.includes(artist.name)
                  : selectedSingers.includes(artist.name);

              return (
                <View key={artist.id} style={styles.artistItemWrapper}>
                  <ArtistCard
                    artist={artist}
                    isSelected={isSelected}
                    onPress={() =>
                      artist.role === 'DIRECTOR'
                        ? toggleDirector(artist.name)
                        : toggleSinger(artist.name)
                    }
                  />
                </View>
              );
            })}
          </View>

          {/* View All Toggle */}
          {searchQuery.trim().length === 0 && artistsCatalog.length > 16 && (
            <TouchableOpacity
              style={styles.viewAllButton}
              onPress={() => setViewAll(!viewAll)}
            >
              <Text style={styles.viewAllText}>
                {viewAll ? 'Show Less' : `View All (${artistsCatalog.length}) Artists`}
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {/* Fixed Bottom Action Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingBottom: Math.max(insets.bottom, Spacing.md),
            paddingHorizontal: isSmallPhone ? Spacing.sm : Spacing.lg
          }
        ]}
      >
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>← Languages</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.continueButton, isSmallPhone && { paddingHorizontal: Spacing.md }]}
          onPress={handleFinish}
          activeOpacity={0.85}
        >
          <Text style={[styles.continueText, isSmallPhone && { fontSize: 13 }]}>
            {isSmallPhone ? `Continue (${totalSelectedCount})` : `Continue to SyncWave (${totalSelectedCount})`}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    position: 'relative' as const,
    backgroundColor: colors.glassChrome,
  },
  stepBadge: {
    alignSelf: 'flex-start' as const,
    backgroundColor: colors.surfaceRaised,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    marginBottom: Spacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline
  },
  stepText: {
    ...Typography.caption,
    color: colors.accent,
    fontWeight: '600' as const
  },
  title: {
    ...Typography.h2,
    color: colors.textPrimary
  },
  subtitle: {
    ...Typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2
  },
  skipButton: {
    position: 'absolute' as const,
    top: Spacing.md,
    right: Spacing.lg,
    padding: Spacing.xs
  },
  skipText: {
    ...Typography.bodyMedium,
    color: colors.textTertiary
  },
  tabContainer: {
    flexDirection: 'row' as const,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.pill,
    padding: 3,
  },
  tabButton: {
    flex: 1,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const
  },
  activeTabButton: {
    backgroundColor: colors.accentMuted
  },
  tabText: {
    ...Typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '500' as const
  },
  activeTabText: {
    color: colors.accent,
    fontWeight: '700' as const
  },
  controlsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    gap: Spacing.xs
  },
  searchInput: {
    flex: 1,
    height: 38,
    ...getGlassInputStyle(colors),
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.sm,
    color: colors.textPrimary,
    fontSize: 12
  },
  bulkButton: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: Radius.control,
    ...getGlassCardStyle(colors),
  },
  bulkText: {
    ...Typography.caption,
    color: colors.textSecondary,
    fontWeight: '600' as const
  },
  bulkTextClear: {
    ...Typography.caption,
    color: colors.error,
    fontWeight: '600' as const
  },
  counterRow: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs
  },
  counterText: {
    ...Typography.caption,
    color: colors.accent,
    fontWeight: '600' as const
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: Spacing.sm
  },
  loadingText: {
    ...Typography.caption,
    color: colors.textTertiary
  },
  artistListContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 100
  },
  artistGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const
  },
  artistItemWrapper: {
    width: '48%' as const,
    marginBottom: Spacing.xs
  },
  viewAllButton: {
    alignSelf: 'center' as const,
    paddingVertical: Spacing.md,
    marginTop: Spacing.xs
  },
  viewAllText: {
    ...Typography.bodyMedium,
    color: colors.accent,
    fontWeight: '600' as const
  },
  bottomBar: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    ...getGlassChromeStyle(colors),
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md
  },
  backButton: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md
  },
  backText: {
    ...Typography.bodyMedium,
    color: colors.textSecondary
  },
  continueButton: {
    backgroundColor: colors.accent,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    ...getGlassShadow(colors, false)
  },
  continueText: {
    ...Typography.bodyMedium,
    color: colors.accentContrast,
    fontWeight: '700' as const
  }
});
