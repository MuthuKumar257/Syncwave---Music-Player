import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TextInput,
  Image,
  Alert,
  ActivityIndicator
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { MobilePlaylist, useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useAuthStore } from '../../store/useAuthStore';
import { PlaylistOptionsMenuModal } from '../../components/common/PlaylistOptionsMenuModal';
import { Colors } from '../../theme/colors';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useBottomBarOffset } from '../../utils/responsive';

export const PlaylistsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isAuthenticated, user } = useAuthStore();
  const {
    playlists,
    createPlaylist,
    deletePlaylist,
    initialize: initLibrary,
    syncPlaylists
  } = useLibraryStore();
  const { playTrack } = usePlayerStore();
  const bottomOffset = useBottomBarOffset();

  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [menuPlaylist, setMenuPlaylist] = useState<MobilePlaylist | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        await initLibrary();
        if (isAuthenticated && user?.id) {
          await syncPlaylists();
        }
      } catch (err: any) {
        if (active) setLoadError(err?.message || 'Unable to load playlists.');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, initLibrary, syncPlaylists]);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (pl) =>
        pl.name.toLowerCase().includes(q) ||
        (pl.description || '').toLowerCase().includes(q)
    );
  }, [playlists, searchQuery]);

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      Alert.alert('Playlist Name', 'Please enter a name for the playlist.');
      return;
    }
    if (playlists.some((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      Alert.alert('Duplicate Name', `A playlist named "${trimmed}" already exists.`);
      return;
    }
    const created = await createPlaylist(trimmed, newDesc.trim() || undefined);
    setNewName('');
    setNewDesc('');
    setIsCreating(false);
    navigation.navigate('PlaylistDetail', { playlistId: created.id });
  };

  const handlePlayAll = (pl: MobilePlaylist, shuffle = false) => {
    if (!pl.tracks || pl.tracks.length === 0) {
      Alert.alert('Empty Playlist', 'Add songs to this playlist to start playback.');
      return;
    }
    if (shuffle) {
      const shuffled = [...pl.tracks];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      void playTrack(shuffled[0], shuffled);
      return;
    }
    void playTrack(pl.tracks[0], pl.tracks);
  };

  const confirmDelete = (pl: MobilePlaylist) => {
    Alert.alert(
      'Delete Playlist',
      `Delete "${pl.name}"? Songs in your library remain untouched.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deletePlaylist(pl.id);
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Your Playlists</Text>
            <Text style={styles.subtitle}>
              {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}
            </Text>
          </View>
          {isAuthenticated && (
            <TouchableOpacity
              style={styles.createBtn}
              onPress={() => setIsCreating((v) => !v)}
              activeOpacity={0.8}
            >
              <Text style={styles.createBtnText}>+ Create</Text>
            </TouchableOpacity>
          )}
        </View>

        {isAuthenticated && (
          <TextInput
            style={styles.searchInput}
            placeholder="Search playlists..."
            placeholderTextColor={Colors.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        )}
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomOffset }]}>
        {!isAuthenticated ? (
          <View style={styles.guestCard}>
            <Text style={styles.guestTitle}>Sign in for Playlists</Text>
            <Text style={styles.guestSubtitle}>
              Create custom playlists, organize songs, and sync them across desktop and mobile.
            </Text>
            <View style={styles.guestActions}>
              <TouchableOpacity
                style={styles.guestPrimaryBtn}
                onPress={() => navigation.navigate('Login')}
              >
                <Text style={styles.guestPrimaryText}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.guestSecondaryBtn}
                onPress={() => navigation.navigate('SignUp')}
              >
                <Text style={styles.guestSecondaryText}>Create Account</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View>
            {isCreating && (
              <View style={styles.createForm}>
                <TextInput
                  style={styles.formInput}
                  placeholder="Playlist name..."
                  placeholderTextColor={Colors.textTertiary}
                  value={newName}
                  onChangeText={setNewName}
                  autoFocus
                />
                <TextInput
                  style={[styles.formInput, { marginTop: Spacing.xs }]}
                  placeholder="Description (optional)..."
                  placeholderTextColor={Colors.textTertiary}
                  value={newDesc}
                  onChangeText={setNewDesc}
                />
                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      setIsCreating(false);
                      setNewName('');
                      setNewDesc('');
                    }}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.confirmBtn} onPress={handleCreate}>
                    <Text style={styles.confirmBtnText}>Create</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {loadError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{loadError}</Text>
                <TouchableOpacity onPress={() => void syncPlaylists()}>
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {isLoading && playlists.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={Colors.accent} />
                <Text style={styles.loadingText}>Loading playlists...</Text>
              </View>
            ) : filteredPlaylists.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>
                  {searchQuery.trim() ? 'No matching playlists' : 'No Playlists Yet'}
                </Text>
                <Text style={styles.emptySubtitle}>
                  {searchQuery.trim()
                    ? 'Try another search term.'
                    : 'Tap "+ Create" to start organizing your favorite songs.'}
                </Text>
              </View>
            ) : (
              <View style={styles.grid}>
                {filteredPlaylists.map((pl) => {
                  const songTotal = pl.tracks?.length || pl.trackIds?.length || 0;
                  const updatedStr = (pl.updatedAt || pl.createdAt)
                    ? new Date(pl.updatedAt || pl.createdAt).toLocaleDateString()
                    : '';
                  const coverUri = pl.artworkUrl || pl.tracks?.[0]?.artworkUrl;
                  return (
                    <TouchableOpacity
                      key={pl.id}
                      style={styles.card}
                      onPress={() => navigation.navigate('PlaylistDetail', { playlistId: pl.id })}
                      onLongPress={() => confirmDelete(pl)}
                      activeOpacity={0.75}
                    >
                      <View style={styles.cardTop}>
                        {coverUri ? (
                          <Image source={{ uri: coverUri }} style={styles.artwork} />
                        ) : (
                          <View style={styles.artworkPlaceholder}>
                            <Text style={styles.artworkGlyph}>♪</Text>
                          </View>
                        )}
                        <TouchableOpacity
                          onPress={() => setMenuPlaylist(pl)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel={`More options for ${pl.name}`}
                        >
                          <Text style={styles.menuDots}>⋮</Text>
                        </TouchableOpacity>
                      </View>

                      <Text style={styles.cardName} numberOfLines={1}>
                        {pl.name}
                      </Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {songTotal} song{songTotal === 1 ? '' : 's'}
                        {updatedStr ? ` • Updated ${updatedStr}` : ''}
                      </Text>

                      <View style={styles.cardActions}>
                        <TouchableOpacity
                          style={styles.playPill}
                          onPress={() => handlePlayAll(pl, false)}
                        >
                          <Text style={styles.playPillText}>▶ Play</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.shufflePill}
                          onPress={() => handlePlayAll(pl, true)}
                        >
                          <Text style={styles.shufflePillText}>Shuffle</Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <PlaylistOptionsMenuModal
        visible={Boolean(menuPlaylist)}
        playlist={menuPlaylist}
        onClose={() => setMenuPlaylist(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.hairline
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: 2
  },
  createBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.control
  },
  createBtnText: {
    ...Typography.caption,
    color: '#000',
    fontWeight: '700'
  },
  searchInput: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    color: Colors.textPrimary,
    fontSize: 13
  },
  scrollContent: {
    padding: Spacing.lg
  },
  guestCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    alignItems: 'center'
  },
  guestTitle: {
    ...Typography.h3,
    color: Colors.textPrimary
  },
  guestSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.xs
  },
  guestActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md
  },
  guestPrimaryBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.control
  },
  guestPrimaryText: {
    ...Typography.caption,
    color: '#000',
    fontWeight: '700'
  },
  guestSecondaryBtn: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.hairline,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.control
  },
  guestSecondaryText: {
    ...Typography.caption,
    color: Colors.textPrimary
  },
  createForm: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md
  },
  formInput: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: 14
  },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    marginTop: Spacing.sm
  },
  cancelBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2
  },
  cancelBtnText: {
    ...Typography.caption,
    color: Colors.textSecondary
  },
  confirmBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.control
  },
  confirmBtnText: {
    ...Typography.caption,
    color: '#000',
    fontWeight: '700'
  },
  errorBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
    borderRadius: Radius.control,
    padding: Spacing.md,
    marginBottom: Spacing.md
  },
  errorText: {
    ...Typography.caption,
    color: '#EF4444',
    flex: 1
  },
  retryText: {
    ...Typography.caption,
    color: Colors.accent,
    fontWeight: '600',
    marginLeft: Spacing.sm
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs
  },
  loadingText: {
    ...Typography.caption,
    color: Colors.textSecondary
  },
  emptyBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.md,
    padding: Spacing.xl,
    alignItems: 'center'
  },
  emptyTitle: {
    ...Typography.h3,
    color: Colors.textPrimary
  },
  emptySubtitle: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.xs
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  card: {
    width: '48%',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.md,
    padding: Spacing.md
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm
  },
  artwork: {
    width: 48,
    height: 48,
    borderRadius: Radius.control
  },
  artworkPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: Radius.control,
    backgroundColor: Colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center'
  },
  artworkGlyph: {
    color: Colors.accent,
    fontSize: 18
  },
  menuDots: {
    color: Colors.textSecondary,
    fontSize: 18,
    paddingHorizontal: 4
  },
  cardName: {
    ...Typography.body,
    fontWeight: '600',
    color: Colors.textPrimary
  },
  cardMeta: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: 2
  },
  cardActions: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: Spacing.sm
  },
  playPill: {
    flex: 1,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.control,
    paddingVertical: 6,
    alignItems: 'center'
  },
  playPillText: {
    ...Typography.caption,
    color: Colors.textPrimary,
    fontWeight: '600'
  },
  shufflePill: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.hairline,
    borderRadius: Radius.control,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center'
  },
  shufflePillText: {
    fontSize: 12
  }
});
