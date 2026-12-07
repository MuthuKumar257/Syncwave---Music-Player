import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../navigation/types';
import { usePlayerStore } from '../../store/usePlayerStore';
import { TrackCard } from '../../components/cards/TrackCard';
import { MiniPlayer } from '../../components/player/MiniPlayer';
import { ThemeColors } from '../../theme/tokens';
import { getGlassCardStyle, getGlassShadow } from '../../theme/glass';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useBottomBarOffset, useResponsiveMetrics } from '../../utils/responsive';

type MovieDetailRouteProp = RouteProp<RootStackParamList, 'MovieDetail'>;

export const MovieDetailScreen: React.FC = () => {
  const route = useRoute<MovieDetailRouteProp>();
  const navigation = useNavigation();
  const styles = useThemedStyles(createStyles);
  const { movie } = route.params;
  const { playTrack } = usePlayerStore();
  const bottomOffset = useBottomBarOffset({ isTabScreen: false });
  const { isSmallPhone } = useResponsiveMetrics();

  const handlePlayAll = () => {
    if (movie.tracks.length > 0) {
      playTrack(movie.tracks[0], movie.tracks);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={styles.backButton}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {movie.movieName}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Album Artwork & Metadata Header */}
        <View style={styles.heroSection}>
          <Image
            source={{ uri: movie.artworkUrl || 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=600' }}
            style={[styles.artwork, isSmallPhone && { width: 96, height: 96 }]}
          />
          <View style={styles.heroDetails}>
            <Text style={styles.movieName}>{movie.movieName}</Text>
            <Text style={styles.composer}>Composed by {movie.composer}</Text>
            <View style={styles.tagRow}>
              <Text style={styles.tag}>{movie.language}</Text>
              {movie.releaseYear ? <Text style={styles.tag}>{movie.releaseYear}</Text> : null}
              <Text style={styles.tag}>{movie.totalTracks} Tracks</Text>
            </View>

            <TouchableOpacity style={styles.playAllButton} onPress={handlePlayAll} activeOpacity={0.8}>
              <Text style={styles.playAllText}>▶ Play All Soundtrack</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tracks List */}
        <View style={styles.tracksSection}>
          <Text style={styles.sectionTitle}>Soundtrack Tracks</Text>
          {movie.tracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              size="row"
              onPress={() => playTrack(track, movie.tracks)}
            />
          ))}
        </View>

        <View style={{ height: bottomOffset }} />
      </ScrollView>

      {/* Persistent Mini Player */}
      <MiniPlayer onPress={() => (navigation as any).navigate('FullPlayer')} />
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
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  backButton: {
    ...Typography.body2,
    color: colors.accent
  },
  headerTitle: {
    ...Typography.title,
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center' as const
  },
  headerSpacer: {
    width: 40
  },
  content: {
    padding: Spacing.xl,
    paddingBottom: 80
  },
  heroSection: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginBottom: Spacing.xxl
  },
  artwork: {
    width: 120,
    height: 120,
    borderRadius: Radius.card,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline
  },
  heroDetails: {
    flex: 1,
    marginLeft: Spacing.lg
  },
  movieName: {
    ...Typography.h2,
    color: colors.textPrimary
  },
  composer: {
    ...Typography.body2,
    color: colors.textTertiary,
    marginTop: 4
  },
  tagRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    marginTop: Spacing.sm
  },
  tag: {
    ...Typography.monoSmall,
    color: colors.textSecondary,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.tag,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginRight: Spacing.xs,
    marginBottom: 4
  },
  playAllButton: {
    backgroundColor: colors.accent,
    borderRadius: Radius.control,
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
    alignSelf: 'flex-start' as const,
    marginTop: Spacing.md,
    ...getGlassShadow(colors, false)
  },
  playAllText: {
    ...Typography.caption,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  tracksSection: {},
  sectionTitle: {
    ...Typography.bodyMedium,
    color: colors.textPrimary,
    marginBottom: Spacing.md
  },
  footerSpacing: {
    height: 60
  }
});
