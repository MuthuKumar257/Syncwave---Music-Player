import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Image,
  Alert,
  StyleSheet,
  ActivityIndicator
} from 'react-native';
import { Track } from '../../api/types';
import { MobilePlaylist, useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useAuthStore } from '../../store/useAuthStore';
import { sharePlaylist } from '../../utils/shareUtils';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { getGlassModalStyle } from '../../theme/glass';
import { Radius, Spacing } from '../../theme/spacing';

export const PLAYLIST_MENU_OPTIONS = [
  'Play Now',
  'Play Next',
  'Add to Queue',
  'Add to Liked Songs',
  'Share'
] as const;

interface PlaylistOptionsMenuModalProps {
  visible: boolean;
  playlist: MobilePlaylist | null;
  onClose: () => void;
  onRequireAuth?: () => void;
}

export const PlaylistOptionsMenuModal: React.FC<PlaylistOptionsMenuModalProps> = ({
  visible,
  playlist,
  onClose,
  onRequireAuth
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { playTrack, playTracksNextInQueue, addTracksToQueue } = usePlayerStore();
  const { fetchPlaylistDetails, addTracksToFavorites } = useLibraryStore();
  const { isAuthenticated } = useAuthStore();
  const [isBusy, setIsBusy] = useState(false);

  if (!playlist) return null;

  const coverUrl =
    playlist.artworkUrl ||
    playlist.tracks?.[0]?.artworkUrl ||
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500';

  const resolvePlaylistTracks = async (): Promise<Track[]> => {
    if (playlist.tracks && playlist.tracks.length > 0) {
      return playlist.tracks;
    }
    const fetched = await fetchPlaylistDetails(playlist.id);
    return fetched?.tracks || [];
  };

  // 1. Play Now
  const handlePlayNow = async () => {
    setIsBusy(true);
    try {
      const tracks = await resolvePlaylistTracks();
      onClose();
      if (tracks.length === 0) {
        Alert.alert('Empty Playlist', `"${playlist.name}" has no songs to play.`);
        return;
      }
      await playTrack(tracks[0], tracks);
    } catch (err: any) {
      Alert.alert('Playback Error', err?.message || 'Unable to start playlist playback.');
    } finally {
      setIsBusy(false);
    }
  };

  // 2. Play Next
  const handlePlayNext = async () => {
    setIsBusy(true);
    try {
      const tracks = await resolvePlaylistTracks();
      onClose();
      if (tracks.length === 0) {
        Alert.alert('Empty Playlist', `"${playlist.name}" has no songs to queue next.`);
        return;
      }
      const inserted = playTracksNextInQueue(tracks);
      Alert.alert(
        'Play Next',
        inserted > 0
          ? `Playing ${inserted} song${inserted === 1 ? '' : 's'} from "${playlist.name}" next.`
          : 'Playlist songs are already playing or up next.'
      );
    } catch (err: any) {
      Alert.alert('Queue Error', err?.message || 'Unable to queue playlist next.');
    } finally {
      setIsBusy(false);
    }
  };

  // 3. Add to Queue
  const handleAddToQueue = async () => {
    setIsBusy(true);
    try {
      const tracks = await resolvePlaylistTracks();
      onClose();
      if (tracks.length === 0) {
        Alert.alert('Empty Playlist', `"${playlist.name}" has no songs to add to queue.`);
        return;
      }
      const added = addTracksToQueue(tracks);
      Alert.alert(
        'Added to Queue',
        added > 0
          ? `Added ${added} unique song${added === 1 ? '' : 's'} from "${playlist.name}" to queue.`
          : 'All songs in this playlist are already in your queue.'
      );
    } catch (err: any) {
      Alert.alert('Queue Error', err?.message || 'Unable to add playlist to queue.');
    } finally {
      setIsBusy(false);
    }
  };

  // 4. Add to Liked Songs
  const handleAddToLikedSongs = async () => {
    if (!isAuthenticated) {
      onClose();
      if (onRequireAuth) {
        onRequireAuth();
      } else {
        Alert.alert(
          'Sign in Required',
          'Please sign in to save playlist songs to your Liked Songs.'
        );
      }
      return;
    }

    setIsBusy(true);
    try {
      const tracks = await resolvePlaylistTracks();
      onClose();
      if (tracks.length === 0) {
        Alert.alert('Empty Playlist', `"${playlist.name}" has no songs to like.`);
        return;
      }
      const { addedCount, skippedCount } = await addTracksToFavorites(tracks);
      Alert.alert(
        'Liked Songs',
        addedCount > 0
          ? `Added ${addedCount} song${addedCount === 1 ? '' : 's'} to Liked Songs${
              skippedCount > 0 ? ` (${skippedCount} already liked)` : ''
            }.`
          : 'All songs in this playlist are already in your Liked Songs.'
      );
    } catch (err: any) {
      Alert.alert('Favorites Error', err?.message || 'Unable to add playlist songs to Liked Songs.');
    } finally {
      setIsBusy(false);
    }
  };

  // 5. Share
  const handleShare = async () => {
    onClose();
    try {
      await sharePlaylist({
        id: playlist.id,
        name: playlist.name,
        artworkUrl: coverUrl
      });
    } catch (err: any) {
      Alert.alert('Share Error', err?.message || 'Unable to share this playlist.');
    }
  };

  const trackCount = playlist.tracks?.length || playlist.trackIds?.length || 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissOverlay} activeOpacity={1} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.header}>
            <Image source={{ uri: coverUrl }} style={styles.artwork} />
            <View style={styles.headerInfo}>
              <Text style={styles.title} numberOfLines={1}>
                {playlist.name}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {trackCount} song{trackCount === 1 ? '' : 's'}
              </Text>
            </View>
            {isBusy && <ActivityIndicator size="small" color={colors.accent} />}
          </View>

          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => void handlePlayNow()}
            disabled={isBusy}
            activeOpacity={0.7}
          >
            <Text style={styles.optionIcon}>▶</Text>
            <Text style={styles.optionLabel}>Play Now</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => void handlePlayNext()}
            disabled={isBusy}
            activeOpacity={0.7}
          >
            <Text style={styles.optionIcon}>⏭</Text>
            <Text style={styles.optionLabel}>Play Next</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => void handleAddToQueue()}
            disabled={isBusy}
            activeOpacity={0.7}
          >
            <Text style={styles.optionIcon}>＋</Text>
            <Text style={styles.optionLabel}>Add to Queue</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionRow}
            onPress={() => void handleAddToLikedSongs()}
            disabled={isBusy}
            activeOpacity={0.7}
          >
            <Text style={[styles.optionIcon, { color: colors.accent }]}>♥</Text>
            <Text style={styles.optionLabel}>Add to Liked Songs</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.optionRow, styles.lastOptionRow]}
            onPress={() => void handleShare()}
            disabled={isBusy}
            activeOpacity={0.7}
          >
            <Text style={styles.optionIcon}>↗</Text>
            <Text style={styles.optionLabel}>Share</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg
  },
  dismissOverlay: {
    ...StyleSheet.absoluteFillObject
  },
  card: {
    ...getGlassModalStyle(colors),
    width: '100%',
    padding: Spacing.lg
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.xs
  },
  artwork: {
    width: 44,
    height: 44,
    borderRadius: Radius.control,
    backgroundColor: colors.surfaceRaised
  },
  headerInfo: {
    flex: 1
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: colors.textTertiary,
    marginTop: 2
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    gap: 12
  },
  lastOptionRow: {
    borderBottomWidth: 0
  },
  optionIcon: {
    fontSize: 16,
    color: colors.textPrimary,
    width: 22,
    textAlign: 'center'
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary
  },
  cancelBtn: {
    marginTop: Spacing.sm,
    paddingVertical: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.hairline
  },
  cancelText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600'
  }
} as const);
