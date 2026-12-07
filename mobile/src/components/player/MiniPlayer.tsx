import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  useWindowDimensions
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useDownloadStore } from '../../store/useDownloadStore';
import { usePlaybackSessionStore } from '../../store/usePlaybackSessionStore';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { getGlassPanelStyle, getGlassShadow } from '../../theme/glass';
import { Radius, Spacing } from '../../theme/spacing';
import { SleepTimerModal } from './SleepTimerModal';
import { MoonIcon, QueueIcon, DeviceIcon, DownloadIcon } from '../common/Icon';

interface MiniPlayerProps {
  onPress: () => void;
  onOpenQueue?: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({ onPress, onOpenQueue }) => {
  const {
    currentTrack,
    isPlaying,
    position,
    duration,
    togglePlayPause,
    playNext,
    playPrevious,
    isMiniPlayerVisible,
    setSleepTimerModalVisible,
    sleepTimerRemainingSec,
    setQueueSheetVisible
  } = usePlayerStore();

  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  const [imageError, setImageError] = useState(false);
  const isSmallScreen = windowWidth < 360;
  const isStandardScreen = windowWidth >= 360 && windowWidth < 414;
  const isLargeScreen = windowWidth >= 414;

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isFavorite, toggleFavorite } = useLibraryStore();
  const { isAuthenticated } = useAuthStore();
  const { downloadTrack, isDownloaded, getDownloadStatus } = useDownloadStore();
  const { isRemoteMode, devices, activeDeviceId, setDevicePickerVisible } =
    usePlaybackSessionStore();

  if ((!isMiniPlayerVisible || !currentTrack) && !isRemoteMode) return null;

  const trackId = currentTrack?.id || '';
  const isFav = trackId ? isFavorite(trackId) : false;
  const isDown = trackId ? isDownloaded(trackId) : false;
  const downloadStatus = trackId ? getDownloadStatus(trackId) : 'IDLE';
  const isDownloading = downloadStatus === 'DOWNLOADING';

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;

  const handleToggleFavorite = async () => {
    if (!currentTrack) return;
    if (!isAuthenticated) {
      Alert.alert(
        'Sign in to Save Favorites',
        'Save your favorite songs and access them across all your devices by signing in to SyncWave.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Sign In',
            onPress: async () => {
              try {
                await AsyncStorage.setItem('@syncwave_pending_fav_track', JSON.stringify(currentTrack));
              } catch {}
              try {
                navigation.navigate('Login');
              } catch {}
            }
          }
        ]
      );
      return;
    }

    const added = await toggleFavorite(currentTrack);
    Alert.alert(
      added ? 'Added to Favorites' : 'Removed from Favorites',
      added
        ? `"${currentTrack.title}" added to your favorites.`
        : `"${currentTrack.title}" removed from your favorites.`
    );
  };

  const handleDownload = async () => {
    if (!currentTrack || isDown || isDownloading) return;
    const ok = await downloadTrack(currentTrack);
    if (ok) {
      Alert.alert('Downloaded', `"${currentTrack.title}" saved for offline listening.`);
    }
  };

  const handleOpenQueue = () => {
    if (onOpenQueue) {
      onOpenQueue();
    } else {
      setQueueSheetVisible(true);
    }
  };

  return (
    <View style={styles.outerContainer}>
      {/* 1. Thin Horizontal Progress Indicator (Full Width) */}
      <View style={styles.progressBarRail}>
        <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
      </View>

      {/* 2. Compact Player Controls Row */}
      <View style={styles.controlsRow}>
        {/* Left: Small Song Thumbnail & Title */}
        <TouchableOpacity
          style={styles.songMetadataArea}
          onPress={onPress}
          activeOpacity={0.8}
        >
          <Image
            source={{
              uri:
                !imageError && currentTrack?.artworkUrl
                  ? currentTrack.artworkUrl
                  : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500'
            }}
            onError={() => setImageError(true)}
            style={styles.thumbnail}
          />
          <View style={styles.textContainer}>
            <Text style={styles.songTitle} numberOfLines={1}>
              {currentTrack?.title || 'Remote Session'}
            </Text>
            <Text style={styles.songArtist} numberOfLines={1}>
              {isRemoteMode
                ? 'Connected to Device'
                : currentTrack?.composer || currentTrack?.artist || 'SyncWave'}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Right: Horizontally Aligned Compact Controls */}
        <View style={styles.buttonsGroup}>
          {/* Download Button (large screens only) */}
          {isLargeScreen && (
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={handleDownload}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Download track"
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : isDown ? (
                <Text style={styles.downloadedIcon}>✓</Text>
              ) : (
                <DownloadIcon size={14} color={colors.textTertiary} strokeWidth={1.5} />
              )}
            </TouchableOpacity>
          )}

          {/* Favourite Button (all screens) */}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={handleToggleFavorite}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityLabel={isFav ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Text style={[styles.heartIcon, isFav && styles.heartActive]}>
              {isFav ? '♥' : '♡'}
            </Text>
          </TouchableOpacity>

          {/* Previous Song (standard & large screens) */}
          {!isSmallScreen && (
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={playPrevious}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Previous track"
            >
              <Text style={styles.iconText}>⏮</Text>
            </TouchableOpacity>
          )}

          {/* Play / Pause Button (Prominent on all screens) */}
          <TouchableOpacity
            style={styles.playPauseBtn}
            onPress={togglePlayPause}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Text style={styles.playPauseIcon}>{isPlaying ? '❚❚' : '▶'}</Text>
          </TouchableOpacity>

          {/* Next Song (all screens) */}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={playNext}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityLabel="Next track"
          >
            <Text style={styles.iconText}>⏭</Text>
          </TouchableOpacity>

          {/* Sleep Timer (large screens only) */}
          {isLargeScreen && (
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setSleepTimerModalVisible(true)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Sleep timer"
            >
              <MoonIcon
                size={14}
                color={sleepTimerRemainingSec > 0 ? colors.accent : colors.textTertiary}
                strokeWidth={sleepTimerRemainingSec > 0 ? 2 : 1.5}
              />
            </TouchableOpacity>
          )}

          {/* Queue Button (standard & large screens) */}
          {!isSmallScreen && (
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={handleOpenQueue}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Playback queue"
            >
              <QueueIcon size={14} color={colors.textTertiary} strokeWidth={1.5} />
            </TouchableOpacity>
          )}

          {/* Device / Audio Output (large screens only) */}
          {isLargeScreen && (
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setDevicePickerVisible(true)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityLabel="Audio output devices"
            >
              <DeviceIcon
                size={14}
                color={isRemoteMode ? colors.accent : colors.textTertiary}
                strokeWidth={isRemoteMode ? 2 : 1.5}
              />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Sleep Timer Modal */}
      <SleepTimerModal />
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    outerContainer: {
      ...getGlassPanelStyle(colors),
      marginHorizontal: Spacing.sm,
      marginBottom: Spacing.xs,
      borderRadius: Radius.card,
      overflow: 'hidden',
      zIndex: 90
    },
    progressBarRail: {
      width: '100%',
      height: 2,
      backgroundColor: colors.hairline
    },
    progressBarFill: {
      height: '100%',
      backgroundColor: colors.accent
    },
    controlsRow: {
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.sm
    },
    songMetadataArea: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      marginRight: Spacing.xs
    },
    thumbnail: {
      width: 32,
      height: 32,
      borderRadius: Radius.control,
      backgroundColor: colors.surfaceHover
    },
    textContainer: {
      flex: 1,
      marginLeft: 8,
      justifyContent: 'center'
    },
    songTitle: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textPrimary
    },
    songArtist: {
      fontSize: 10,
      color: colors.textTertiary,
      marginTop: 1
    },
    buttonsGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2
    },
    iconBtn: {
      width: 28,
      height: 36,
      justifyContent: 'center',
      alignItems: 'center'
    },
    iconText: {
      fontSize: 13,
      color: colors.textSecondary
    },
    activeAccentIcon: {
      color: colors.accent
    },
    heartIcon: {
      fontSize: 15,
      color: colors.textSecondary
    },
    heartActive: {
      color: colors.error
    },
    downloadedIcon: {
      fontSize: 13,
      color: colors.success,
      fontWeight: '700'
    },
    playPauseBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.accent,
      justifyContent: 'center',
      alignItems: 'center',
      marginHorizontal: 1,
      ...getGlassShadow(colors, false)
    },
    playPauseIcon: {
      fontSize: 11,
      color: colors.accentContrast,
      fontWeight: '800',
      marginLeft: 1
    }
  });
