import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  TextInput,
  Image
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useLocalMusicStore } from '../../store/useLocalMusicStore';
import { MobilePlaylist, useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useDownloadStore } from '../../store/useDownloadStore';
import { useAuthStore } from '../../store/useAuthStore';
import { TrackCard } from '../../components/cards/TrackCard';
import { PlaylistOptionsMenuModal } from '../../components/common/PlaylistOptionsMenuModal';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { getGlassCardStyle, getGlassInputStyle, getGlassPanelStyle, getGlassShadow } from '../../theme/glass';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useBottomBarOffset, useResponsiveMetrics } from '../../utils/responsive';

export const LibraryScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { localTracks, isScanning, scanMessage, scanLocalTracks, clearMessage } = useLocalMusicStore();
  const {
    playlists,
    favoriteTracks,
    createPlaylist,
    deletePlaylist,
    initialize: initLibrary,
    syncFavorites,
    syncPlaylists
  } = useLibraryStore();
  const { downloadedTracks, initialize: initDownloads } = useDownloadStore();
  const { playTrack } = usePlayerStore();
  const { isAuthenticated, user } = useAuthStore();
  const bottomOffset = useBottomBarOffset();
  const { isSmallPhone } = useResponsiveMetrics();

  const [activeTab, setActiveTab] = useState<'LOCAL' | 'PLAYLISTS' | 'FAVORITES' | 'DOWNLOADS'>('LOCAL');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [menuPlaylist, setMenuPlaylist] = useState<MobilePlaylist | null>(null);

  useEffect(() => {
    if (isAuthenticated && user?.id) {
      void initLibrary(user.id);
      void syncFavorites();
      void syncPlaylists();
    } else if (!isAuthenticated) {
      void initLibrary(null);
    }
    void initDownloads();
  }, [isAuthenticated, user?.id, initLibrary, syncFavorites, syncPlaylists, initDownloads]);

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId);

  const handleCreatePlaylist = async () => {
    const trimmed = newPlaylistTitle.trim();
    if (!trimmed) {
      Alert.alert('Playlist Name', 'Please enter a name for the playlist.');
      return;
    }
    const created = await createPlaylist(trimmed, newPlaylistDesc.trim());
    setNewPlaylistTitle('');
    setNewPlaylistDesc('');
    setIsCreatingPlaylist(false);
    navigation.navigate('PlaylistDetail', { playlistId: created.id });
  };

  const handleDeletePlaylist = (playlistId: string, name: string) => {
    Alert.alert(
      'Delete Playlist',
      `Are you sure you want to delete "${name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deletePlaylist(playlistId);
            if (selectedPlaylistId === playlistId) {
              setSelectedPlaylistId(null);
            }
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Your Library</Text>
        <Text style={styles.subtitle}>Imported local audio, playlists, and favorited songs</Text>

        {/* Tab Selector */}
        <View style={styles.tabBar}>
          {(['LOCAL', 'PLAYLISTS', 'FAVORITES', 'DOWNLOADS'] as const).map((tab) => {
            const isSelected = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabButton,
                  isSmallPhone && { paddingHorizontal: 2, paddingVertical: 6 },
                  isSelected && styles.activeTabButton
                ]}
                onPress={() => {
                  setActiveTab(tab);
                  setSelectedPlaylistId(null);
                }}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabText,
                    isSmallPhone && { fontSize: 11 },
                    isSelected && styles.activeTabText
                  ]}
                >
                  {tab === 'LOCAL'
                    ? isSmallPhone
                      ? `Device (${localTracks.length})`
                      : `Device (${localTracks.length})`
                    : tab === 'PLAYLISTS'
                      ? isAuthenticated
                        ? isSmallPhone
                          ? `Playlists (${playlists.length})`
                          : `Playlists (${playlists.length})`
                        : 'Playlists'
                      : tab === 'FAVORITES'
                        ? isAuthenticated
                          ? isSmallPhone
                            ? `Favs (${favoriteTracks.length})`
                            : `Favorites (${favoriteTracks.length})`
                          : 'Favorites'
                        : isAuthenticated
                          ? isSmallPhone
                            ? `Offline (${downloadedTracks.length})`
                            : `Downloads (${downloadedTracks.length})`
                          : 'Downloads'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {activeTab === 'LOCAL' ? (
          <View>
            {/* Scan Device Button */}
            <TouchableOpacity
              style={styles.scanButton}
              onPress={scanLocalTracks}
              disabled={isScanning}
              activeOpacity={0.8}
            >
              {isScanning ? (
                <ActivityIndicator color={colors.accentContrast} size="small" />
              ) : (
                <Text style={styles.scanButtonText}>Scan Storage For Audio Files</Text>
              )}
            </TouchableOpacity>

            {scanMessage ? (
              <View style={styles.messageBox}>
                <Text style={styles.messageText}>{scanMessage}</Text>
                <TouchableOpacity onPress={clearMessage}>
                  <Text style={styles.dismissText}>✕</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Text style={styles.listHeader}>Local Tracks on Device ({localTracks.length})</Text>

            {localTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                size="row"
                context="library"
                onPress={() => playTrack(track, localTracks)}
              />
            ))}
          </View>
        ) : activeTab === 'PLAYLISTS' ? (
          !isAuthenticated ? (
            <View style={styles.guestPromptCard}>
              <View style={styles.guestPromptIconCircle}>
                <Text style={styles.guestPromptIconText}>≡＋</Text>
              </View>
              <Text style={styles.guestPromptTitle}>Sign in for Playlists</Text>
              <Text style={styles.guestPromptSubtitle}>
                Create custom playlists, save tracks, and organize your music library across all your devices.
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
          <View>
            {/* Create Playlist Inline Row */}
            {isCreatingPlaylist ? (
              <View style={styles.createPlaylistCard}>
                <TextInput
                  style={styles.createInput}
                  placeholder="Playlist name..."
                  placeholderTextColor={colors.textTertiary}
                  value={newPlaylistTitle}
                  onChangeText={setNewPlaylistTitle}
                  autoFocus
                />
                <TextInput
                  style={[styles.createInput, { marginTop: Spacing.xs }]}
                  placeholder="Description (optional)..."
                  placeholderTextColor={colors.textTertiary}
                  value={newPlaylistDesc}
                  onChangeText={setNewPlaylistDesc}
                />
                <View style={styles.createActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      setIsCreatingPlaylist(false);
                      setNewPlaylistTitle('');
                      setNewPlaylistDesc('');
                    }}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.confirmBtn} onPress={handleCreatePlaylist}>
                    <Text style={styles.confirmBtnText}>Create</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.createPlaylistTrigger}
                onPress={() => setIsCreatingPlaylist(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.createPlaylistTriggerIcon}>＋</Text>
                <Text style={styles.createPlaylistTriggerText}>Create New Playlist</Text>
              </TouchableOpacity>
            )}

            {/* Playlists Grid */}
            {playlists.length > 0 ? (
              <View style={styles.playlistsGrid}>
                {playlists.map((pl) => (
                  <TouchableOpacity
                    key={pl.id}
                    style={styles.playlistCard}
                    onPress={() => navigation.navigate('PlaylistDetail', { playlistId: pl.id })}
                    onLongPress={() => handleDeletePlaylist(pl.id, pl.name)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.playlistCardHeader}>
                      {pl.artworkUrl || pl.tracks[0]?.artworkUrl ? (
                        <Image
                          source={{ uri: pl.artworkUrl || pl.tracks[0]?.artworkUrl }}
                          style={styles.playlistCardArtwork}
                        />
                      ) : (
                        <View style={styles.playlistCardIcon}>
                          <Text style={styles.playlistCardIconText}>♪</Text>
                        </View>
                      )}
                      <TouchableOpacity
                        onPress={() => setMenuPlaylist(pl)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel={`More options for ${pl.name}`}
                      >
                        <Text style={styles.deletePlaylistText}>⋮</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.playlistCardName} numberOfLines={1}>
                      {pl.name}
                    </Text>
                    <Text style={styles.playlistCardDesc} numberOfLines={1}>
                      {pl.description ? pl.description : 'Personal playlist'}
                    </Text>
                    <Text style={styles.playlistCardCount} numberOfLines={1}>
                      {pl.tracks?.length || pl.trackIds?.length || 0} song{(pl.tracks?.length || pl.trackIds?.length || 0) === 1 ? '' : 's'}
                      {pl.createdAt ? ` • ${new Date(pl.createdAt).toLocaleDateString()}` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No Playlists Yet</Text>
                <Text style={styles.emptySubtitle}>
                  Create your first playlist to organize songs, create moods, and schedule your daily listening routines.
                </Text>
                <TouchableOpacity
                  style={[styles.confirmBtn, { alignSelf: 'center', marginTop: Spacing.sm }]}
                  onPress={() => setIsCreatingPlaylist(true)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.confirmBtnText}>＋ Create Playlist</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          )
        ) : activeTab === 'FAVORITES' ? (
          !isAuthenticated ? (
            <View style={styles.guestPromptCard}>
              <View style={styles.guestPromptIconCircle}>
                <Text style={styles.guestPromptIconText}>♥</Text>
              </View>
              <Text style={styles.guestPromptTitle}>Sign in for Favorites</Text>
              <Text style={styles.guestPromptSubtitle}>
                Save your favorite tracks and access them anytime by signing in to your SyncWave account.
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
          <View>
            {favoriteTracks.length > 0 && (
              <View style={styles.favoritesHeader}>
                <Text style={styles.listHeader}>Favorites ({favoriteTracks.length})</Text>
                <View style={styles.headerActionRow}>
                  <TouchableOpacity
                    style={styles.shuffleBtn}
                    onPress={() => {
                      const shuffled = [...favoriteTracks].sort(() => Math.random() - 0.5);
                      playTrack(shuffled[0], shuffled);
                    }}
                  >
                    <Text style={styles.shuffleBtnText}>Shuffle</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.playAllBtn}
                    onPress={() => playTrack(favoriteTracks[0], favoriteTracks)}
                  >
                    <Text style={styles.playAllBtnText}>▶ Play All</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {favoriteTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                size="row"
                context="liked"
                onPress={() => playTrack(track, favoriteTracks)}
              />
            ))}

            {favoriteTracks.length === 0 && (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No Favorite Songs Yet</Text>
                <Text style={styles.emptySubtitle}>
                  Tap the heart icon (♡) on any song across Home, Discover, or Now Playing to save your favorites here.
                </Text>
                <TouchableOpacity
                  style={styles.discoverBtn}
                  onPress={() => {
                    try {
                      (navigation as any).navigate('DiscoverTab');
                    } catch {
                      (navigation as any).navigate('MainTabs', { screen: 'DiscoverTab' });
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.discoverBtnText}>Add Songs / Discover Music</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          )
        ) : (
          !isAuthenticated ? (
            <View style={styles.guestPromptCard}>
              <View style={styles.guestPromptIconCircle}>
                <Text style={styles.guestPromptIconText}>⬇️</Text>
              </View>
              <Text style={styles.guestPromptTitle}>Sign in for Offline Downloads</Text>
              <Text style={styles.guestPromptSubtitle}>
                Download songs and listen anywhere without internet after signing in to your account.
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
          <View>
            {downloadedTracks.length > 0 && (
              <View style={styles.favoritesHeader}>
                <Text style={styles.listHeader}>Offline Downloads ({downloadedTracks.length})</Text>
                <TouchableOpacity
                  style={styles.playAllBtn}
                  onPress={() => playTrack(downloadedTracks[0], downloadedTracks)}
                >
                  <Text style={styles.playAllBtnText}>▶ Play All</Text>
                </TouchableOpacity>
              </View>
            )}

            {downloadedTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                size="row"
                context="download"
                onPress={() => playTrack(track, downloadedTracks)}
              />
            ))}

            {downloadedTracks.length === 0 && (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No Downloaded Songs</Text>
                <Text style={styles.emptySubtitle}>
                  Download songs from search, recommendations, or playlists to listen offline.
                </Text>
              </View>
            )}
          </View>
          )
        )}

        <View style={{ height: bottomOffset }} />
      </ScrollView>

      <PlaylistOptionsMenuModal
        visible={Boolean(menuPlaylist)}
        playlist={menuPlaylist}
        onClose={() => setMenuPlaylist(null)}
        onRequireAuth={() => navigation.navigate('Login')}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  title: {
    ...Typography.h1,
    color: colors.textPrimary
  },
  subtitle: {
    ...Typography.caption,
    color: colors.textTertiary,
    marginTop: 2
  },
  tabBar: {
    flexDirection: 'row' as const,
    marginTop: Spacing.md,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.control,
    padding: 3,
  },
  tabButton: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center' as const,
    borderRadius: Radius.control - 2
  },
  activeTabButton: {
    backgroundColor: colors.accentMuted
  },
  tabText: {
    ...Typography.body2,
    color: colors.textTertiary
  },
  activeTabText: {
    color: colors.accent,
    fontWeight: '600' as const
  },
  content: {
    padding: Spacing.xl,
    paddingBottom: 80
  },
  scanButton: {
    backgroundColor: colors.accent,
    borderRadius: Radius.control,
    paddingVertical: Spacing.md,
    alignItems: 'center' as const,
    marginBottom: Spacing.md,
    ...getGlassShadow(colors, false)
  },
  scanButtonText: {
    ...Typography.bodyMedium,
    fontWeight: '600' as const,
    color: colors.accentContrast
  },
  messageBox: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.control,
    padding: Spacing.md,
    marginBottom: Spacing.md
  },
  messageText: {
    ...Typography.caption,
    color: colors.textSecondary,
    flex: 1
  },
  dismissText: {
    fontSize: 12,
    color: colors.textTertiary,
    marginLeft: Spacing.sm
  },
  listHeader: {
    ...Typography.bodyMedium,
    color: colors.textPrimary,
    marginBottom: Spacing.md
  },
  emptyState: {
    paddingVertical: 60,
    alignItems: 'center' as const
  },
  emptyTitle: {
    ...Typography.title,
    color: colors.textSecondary
  },
  emptySubtitle: {
    ...Typography.body2,
    color: colors.textTertiary,
    textAlign: 'center' as const,
    marginTop: Spacing.xs,
    paddingHorizontal: Spacing.xl
  },
  footerSpacing: {
    height: 60
  },
  backToPlaylistsBtn: {
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm
  },
  backToPlaylistsText: {
    ...Typography.body2,
    color: colors.accent,
    fontWeight: '600' as const
  },
  playlistDetailHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    marginBottom: Spacing.md
  },
  playlistDetailTitle: {
    ...Typography.h2,
    color: colors.textPrimary
  },
  playlistDetailMeta: {
    ...Typography.caption,
    color: colors.textTertiary,
    marginTop: 2
  },
  playAllBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.control,
    ...getGlassShadow(colors, false)
  },
  playAllBtnText: {
    ...Typography.caption,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  createPlaylistCard: {
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.md,
    marginBottom: Spacing.lg
  },
  createInput: {
    ...getGlassInputStyle(colors),
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: colors.textPrimary,
    fontSize: 14,
  },
  createActions: {
    flexDirection: 'row' as const,
    justifyContent: 'flex-end' as const,
    gap: Spacing.sm,
    marginTop: Spacing.sm
  },
  cancelBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6
  },
  cancelBtnText: {
    ...Typography.caption,
    color: colors.textTertiary
  },
  confirmBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.control,
    ...getGlassShadow(colors, false)
  },
  confirmBtnText: {
    ...Typography.caption,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  createPlaylistTrigger: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    ...getGlassCardStyle(colors),
    borderStyle: 'dashed' as const,
    borderRadius: Radius.card,
    padding: Spacing.md,
    marginBottom: Spacing.md
  },
  createPlaylistTriggerIcon: {
    fontSize: 18,
    color: colors.accent,
    marginRight: Spacing.sm,
    fontWeight: '700' as const
  },
  createPlaylistTriggerText: {
    ...Typography.body2,
    fontWeight: '600' as const,
    color: colors.accent
  },
  playlistsGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: Spacing.md
  },
  playlistCard: {
    width: '47%' as const,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.card,
    padding: Spacing.md
  },
  playlistCardHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    marginBottom: Spacing.sm
  },
  playlistCardArtwork: {
    width: 34,
    height: 34,
    borderRadius: Radius.control,
    backgroundColor: colors.surfaceRaised
  },
  playlistCardIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.control,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center' as const,
    justifyContent: 'center' as const
  },
  playlistCardIconText: {
    fontSize: 14,
    color: colors.textSecondary
  },
  deletePlaylistText: {
    fontSize: 14,
    color: colors.textTertiary,
    padding: 4
  },
  playlistCardName: {
    ...Typography.bodyMedium,
    fontWeight: '600' as const,
    color: colors.textPrimary
  },
  playlistCardDesc: {
    ...Typography.caption,
    color: colors.textSecondary,
    marginTop: 2
  },
  playlistCardCount: {
    ...Typography.caption,
    color: colors.textTertiary,
    marginTop: 2
  },
  favoritesHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: Spacing.md
  },
  headerActionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.sm
  },
  shuffleBtn: {
    ...getGlassCardStyle(colors),
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.control
  },
  shuffleBtnText: {
    ...Typography.caption,
    fontWeight: '600' as const,
    color: colors.textPrimary
  },
  discoverBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.control,
    marginTop: Spacing.lg,
    ...getGlassShadow(colors, false)
  },
  discoverBtnText: {
    ...Typography.caption,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  guestPromptCard: {
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.xl,
    alignItems: 'center' as const,
    marginTop: Spacing.lg
  },
  guestPromptIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceRaised,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    marginBottom: Spacing.md
  },
  guestPromptIconText: {
    fontSize: 24,
    color: colors.accent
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
  }
});
