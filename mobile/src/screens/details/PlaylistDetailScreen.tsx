import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  Share
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { Track } from '../../api/types';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLocalMusicStore } from '../../store/useLocalMusicStore';
import { useRecommendationStore } from '../../store/useRecommendationStore';
import { searchApi } from '../../api/searchApi';
import { TrackCard } from '../../components/cards/TrackCard';
import { MiniPlayer } from '../../components/player/MiniPlayer';
import { PlaylistOptionsMenuModal } from '../../components/common/PlaylistOptionsMenuModal';
import { useTheme } from '../../store/useThemeStore';
import { ThemeColors } from '../../theme/tokens';
import { getGlassCardStyle, getGlassInputStyle, getGlassPanelStyle, getGlassShadow } from '../../theme/glass';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { Typography } from '../../theme/typography';
import { Spacing, Radius } from '../../theme/spacing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomBarOffset } from '../../utils/responsive';

type PlaylistDetailRouteProp = RouteProp<RootStackParamList, 'PlaylistDetail'>;

const ARTWORK_PRESETS = [
  'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=500',
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500',
  'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500',
  'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=500'
];

const STARTER_CATALOGUE_SONGS: Track[] = [
  {
    id: 'tamil_song_1',
    title: 'Nenjukkul Peidhidum',
    artist: 'Hariharan, Harris Jayaraj',
    composer: 'Harris Jayaraj',
    movieName: 'Vaaranam Aayiram',
    durationMs: 372000,
    language: 'Tamil',
    artworkUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  },
  {
    id: 'tamil_song_2',
    title: 'Adiye',
    artist: 'Sid Sriram',
    composer: 'A.R. Rahman',
    movieName: 'Kadal',
    durationMs: 304000,
    language: 'Tamil',
    artworkUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  },
  {
    id: 'hindi_song_1',
    title: 'Kesariya',
    artist: 'Arijit Singh',
    composer: 'Pritam',
    movieName: 'Brahmastra',
    durationMs: 268000,
    language: 'Hindi',
    artworkUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  },
  {
    id: 'tamil_song_3',
    title: 'Arabic Kuthu',
    artist: 'Anirudh Ravichander, Jonita Gandhi',
    composer: 'Anirudh Ravichander',
    movieName: 'Beast',
    durationMs: 279000,
    language: 'Tamil',
    artworkUrl: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  },
  {
    id: 'malayalam_song_1',
    title: 'Aalolam',
    artist: 'Job Kurian',
    composer: 'Sushin Shyam',
    movieName: 'Lovefully Yours Veda',
    durationMs: 236000,
    language: 'Malayalam',
    artworkUrl: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  },
  {
    id: 'telugu_song_1',
    title: 'Inkem Inkem',
    artist: 'Sid Sriram',
    composer: 'Gopi Sundar',
    movieName: 'Geetha Govindam',
    durationMs: 268000,
    language: 'Telugu',
    artworkUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
    sourcePlatform: 'LOCAL',
    sourceUrl: '',
    isPlayableDirectly: true
  }
];

type CatalogueCategory = 'ALL' | 'FAVORITES' | 'DEVICE' | 'RECOMMENDED';

export const PlaylistDetailScreen: React.FC = () => {
  const route = useRoute<PlaylistDetailRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { playlistId } = route.params;

  const {
    playlists,
    updatePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    addTrackToPlaylist,
    addTracksToPlaylist,
    deletePlaylist,
    fetchPlaylistDetails,
    favoriteTracks
  } = useLibraryStore();

  const { playTrack, addTracksToQueue } = usePlayerStore();
  const { localTracks } = useLocalMusicStore();
  const { feed } = useRecommendationStore();
  const bottomOffset = useBottomBarOffset({ isTabScreen: false });
  const insets = useSafeAreaInsets();

  const playlist = playlists.find((p) => p.id === playlistId);
  const [isLoading, setIsLoading] = useState(!playlist);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Fetch playlist details on mount
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      setFetchError(null);
      try {
        await fetchPlaylistDetails(playlistId);
      } catch (err: any) {
        console.warn('[PlaylistDetailScreen] fetch details error:', err);
        if (isMounted) setFetchError(err?.message || 'Unable to load playlist details.');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, [playlistId, fetchPlaylistDetails]);

  // Modals state
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [isRemoveMode, setIsRemoveMode] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState(playlist?.name || '');
  const [editDescription, setEditDescription] = useState(playlist?.description || '');
  const [selectedArtwork, setSelectedArtwork] = useState(playlist?.artworkUrl || ARTWORK_PRESETS[0]);
  const [customArtworkUrl, setCustomArtworkUrl] = useState('');
  const [editDraftTracks, setEditDraftTracks] = useState<Track[]>(playlist?.tracks || []);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Add Songs Modal state
  const [isAddSongsModalOpen, setIsAddSongsModalOpen] = useState(false);
  const [songSearchQuery, setSongSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CatalogueCategory>('ALL');
  const [selectedSongIds, setSelectedSongIds] = useState<string[]>([]);
  const [onlineResults, setOnlineResults] = useState<Track[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Synchronize edit inputs when playlist changes
  useEffect(() => {
    if (playlist) {
      setEditName(playlist.name);
      setEditDescription(playlist.description || '');
      setSelectedArtwork(playlist.artworkUrl || ARTWORK_PRESETS[0]);
    }
  }, [playlist?.id, playlist?.name, playlist?.description, playlist?.artworkUrl]);

  // Total Duration Calculation
  const totalDurationStr = useMemo(() => {
    if (!playlist || playlist.tracks.length === 0) return '0 min';
    const totalMs = playlist.tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0);
    const totalMinutes = Math.floor(totalMs / 60000);
    if (totalMinutes >= 60) {
      const hrs = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;
      return `${hrs} hr ${mins} min${mins === 1 ? '' : 's'}`;
    }
    return `${totalMinutes} min${totalMinutes === 1 ? '' : 's'}`;
  }, [playlist]);

  // Aggregate candidate tracks from favorites, device, and recommendations
  const allAvailableCatalogue = useMemo(() => {
    const feedTracks: Track[] = [];
    if (feed) {
      if (Array.isArray(feed.recommendedForYou)) feedTracks.push(...feed.recommendedForYou);
      if (Array.isArray(feed.recentlyPlayed)) feedTracks.push(...feed.recentlyPlayed);
      if (Array.isArray(feed.trendingInLanguages)) feedTracks.push(...feed.trendingInLanguages);
      if (Array.isArray(feed.newReleases)) feedTracks.push(...feed.newReleases);
      if (Array.isArray(feed.discoverNewMusic)) feedTracks.push(...feed.discoverNewMusic);
    }

    const map = new Map<string, Track>();
    for (const t of STARTER_CATALOGUE_SONGS) map.set(t.id, t);
    for (const t of favoriteTracks) map.set(t.id, t);
    for (const t of localTracks) if (!map.has(t.id)) map.set(t.id, t);
    for (const t of feedTracks) if (!map.has(t.id)) map.set(t.id, t);
    for (const t of onlineResults) if (!map.has(t.id)) map.set(t.id, t);

    return Array.from(map.values());
  }, [favoriteTracks, localTracks, feed, onlineResults]);

  // Debounced search when query changes
  useEffect(() => {
    const q = songSearchQuery.trim();
    if (!isAddSongsModalOpen || q.length < 2) {
      setOnlineResults([]);
      return;
    }

    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }

    searchDebounceRef.current = setTimeout(async () => {
      try {
        setIsSearchingOnline(true);
        const res = await searchApi.searchUniversal(q);
        const tracks = Array.isArray(res?.songs) ? res.songs : [];
        setOnlineResults(tracks);
      } catch {
        // Fallback to local filter
      } finally {
        setIsSearchingOnline(false);
      }
    }, 350);

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [songSearchQuery, isAddSongsModalOpen]);

  // Filter candidate tracks based on category & search query
  const filteredCatalogue = useMemo(() => {
    let list: Track[] = [];

    switch (selectedCategory) {
      case 'FAVORITES':
        list = [...favoriteTracks];
        break;
      case 'DEVICE':
        list = [...localTracks];
        break;
      case 'RECOMMENDED': {
        const feedTracks: Track[] = [];
        if (feed) {
          if (Array.isArray(feed.recommendedForYou)) feedTracks.push(...feed.recommendedForYou);
          if (Array.isArray(feed.recentlyPlayed)) feedTracks.push(...feed.recentlyPlayed);
          if (Array.isArray(feed.trendingInLanguages)) feedTracks.push(...feed.trendingInLanguages);
          if (Array.isArray(feed.newReleases)) feedTracks.push(...feed.newReleases);
          if (Array.isArray(feed.discoverNewMusic)) feedTracks.push(...feed.discoverNewMusic);
        }
        list = feedTracks;
        break;
      }
      case 'ALL':
      default:
        list = allAvailableCatalogue;
        break;
    }

    // Deduplicate
    const uniqueMap = new Map<string, Track>();
    for (const t of list) {
      uniqueMap.set(t.id, t);
    }
    const deduplicated = Array.from(uniqueMap.values());

    const q = songSearchQuery.toLowerCase().trim();
    if (!q) return deduplicated;

    return deduplicated.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.composer && t.composer.toLowerCase().includes(q)) ||
        (t.movieName && t.movieName.toLowerCase().includes(q)) ||
        (t.language && t.language.toLowerCase().includes(q))
    );
  }, [selectedCategory, favoriteTracks, localTracks, feed, allAvailableCatalogue, songSearchQuery]);

  // Set of song IDs already present in this playlist
  const existingSongIdsSet = useMemo(() => {
    return new Set(playlist?.trackIds || []);
  }, [playlist?.trackIds]);

  // Play Entire Playlist
  const handlePlayAll = () => {
    if (!playlist || playlist.tracks.length === 0) return;
    void playTrack(playlist.tracks[0], playlist.tracks);
  };

  // Shuffle Playlist
  const handleShufflePlay = () => {
    if (!playlist || playlist.tracks.length === 0) return;
    const shuffled = [...playlist.tracks].sort(() => Math.random() - 0.5);
    void playTrack(shuffled[0], shuffled);
  };

  // Add All to Queue
  const handleAddAllToQueue = () => {
    if (!playlist || playlist.tracks.length === 0) return;
    addTracksToQueue(playlist.tracks);
    Alert.alert('Queue Updated', `Added ${playlist.tracks.length} song${playlist.tracks.length === 1 ? '' : 's'} to queue.`);
  };

  // Open Edit Modal helper
  const openEditModal = () => {
    if (!playlist) return;
    setEditName(playlist.name);
    setEditDescription(playlist.description || '');
    setSelectedArtwork(playlist.artworkUrl || ARTWORK_PRESETS[0]);
    setCustomArtworkUrl(
      playlist.artworkUrl && !ARTWORK_PRESETS.includes(playlist.artworkUrl)
        ? playlist.artworkUrl
        : ''
    );
    setEditDraftTracks([...playlist.tracks]);
    setIsEditModalOpen(true);
  };

  // Save Edit Changes (Name, Description, Cover, Reorder & Song Removals)
  const handleSaveEdit = async () => {
    if (!playlist) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      Alert.alert('Invalid Name', 'Playlist name cannot be empty.');
      return;
    }
    const finalArtwork = customArtworkUrl.trim() || selectedArtwork;
    setIsSavingEdit(true);
    try {
      await updatePlaylist(playlist.id, {
        name: trimmed,
        description: editDescription.trim(),
        artworkUrl: finalArtwork,
        trackIds: editDraftTracks.map((t) => t.id),
        tracks: editDraftTracks
      });
      setIsEditModalOpen(false);
      Alert.alert('Saved', 'Playlist changes saved successfully.');
    } catch (err: any) {
      Alert.alert('Save Error', err?.message || 'Unable to save playlist changes.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Delete Playlist
  const handleDelete = () => {
    if (!playlist) return;
    setIsOptionsMenuOpen(false);
    Alert.alert(
      'Delete Playlist',
      `Are you sure you want to delete "${playlist.name}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            await deletePlaylist(playlist.id);
            navigation.goBack();
          }
        }
      ]
    );
  };

      {/* Delete Playlist Action continues cleanly */}

  // Toggle selection in Add Songs modal
  const handleToggleSelectSong = (trackId: string) => {
    if (existingSongIdsSet.has(trackId)) return; // Prevent duplicate
    setSelectedSongIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  // Add all selected songs
  const handleAddSelectedSongs = async () => {
    if (!playlist || selectedSongIds.length === 0) return;
    const tracksToAdd = filteredCatalogue.filter((t) => selectedSongIds.includes(t.id));
    if (tracksToAdd.length === 0) return;

    const count = await addTracksToPlaylist(playlist.id, tracksToAdd);
    setSelectedSongIds([]);
    setIsAddSongsModalOpen(false);
    Alert.alert('Songs Added', `Added ${count} song${count === 1 ? '' : 's'} to "${playlist.name}".`);
  };

  // Quick single song add
  const handleQuickAddSong = async (track: Track) => {
    if (!playlist) return;
    const success = await addTrackToPlaylist(playlist.id, track);
    if (success) {
      Alert.alert('Song Added', `"${track.title}" added to "${playlist.name}".`);
    } else {
      Alert.alert('Already Added', `"${track.title}" is already in this playlist.`);
    }
  };

  // Loading state
  if (isLoading && !playlist) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Loading playlist...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Error state
  if (fetchError && !playlist) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Error Loading Playlist</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>⚠️</Text>
          <Text style={styles.emptyTitle}>Could Not Load Playlist</Text>
          <Text style={styles.emptySubtitle}>{fetchError}</Text>
          <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md }}>
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => {
                setIsLoading(true);
                setFetchError(null);
                void fetchPlaylistDetails(playlistId)
                  .catch((err: any) => setFetchError(err?.message || 'Failed to connect'))
                  .finally(() => setIsLoading(false));
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnText}>↻ Retry</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: colors.surfaceRaised }]}
              onPress={() => navigation.goBack()}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnText}>Back to Library</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Not found state
  if (!playlist) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Playlist Not Found</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>Playlist Removed</Text>
          <Text style={styles.emptySubtitle}>This playlist no longer exists in your library.</Text>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnText}>Back to Library</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityLabel="Go Back"
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {playlist.name}
        </Text>
        <View style={styles.headerRightActions}>
          <TouchableOpacity
            onPress={openEditModal}
            style={styles.editBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.editBtnText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setIsOptionsMenuOpen(true)}
            style={styles.moreOptionsBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.moreOptionsText}>⋮</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(bottomOffset, Spacing.xl) }]} showsVerticalScrollIndicator={false}>
        {/* Playlist Hero Banner */}
        <View style={styles.heroSection}>
          <Image
            source={{
              uri:
                playlist.artworkUrl ||
                playlist.tracks[0]?.artworkUrl ||
                'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500'
            }}
            style={styles.heroArtwork}
          />
          <View style={styles.heroDetails}>
            <Text style={styles.playlistTitle}>{playlist.name}</Text>
            {playlist.description ? (
              <Text style={styles.playlistDescription}>{playlist.description}</Text>
            ) : (
              <Text style={styles.playlistDescriptionPlaceholder}>No description added.</Text>
            )}
            <Text style={styles.playlistMeta}>
              {playlist.tracks.length} song{playlist.tracks.length === 1 ? '' : 's'} • {totalDurationStr}
              {playlist.createdAt ? ` • ${new Date(playlist.createdAt).toLocaleDateString()}` : ''}
            </Text>
          </View>
        </View>

        {/* Action Controls Bar */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.primaryPlayBtn, playlist.tracks.length === 0 && styles.disabledBtn]}
            onPress={handlePlayAll}
            disabled={playlist.tracks.length === 0}
            activeOpacity={0.8}
          >
            <Text style={styles.playIcon}>▶</Text>
            <Text style={styles.primaryPlayText}>Play All</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryActionBtn, playlist.tracks.length === 0 && styles.disabledBtn]}
            onPress={handleShufflePlay}
            disabled={playlist.tracks.length === 0}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryActionIcon}>🔀</Text>
            <Text style={styles.secondaryActionText}>Shuffle</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryActionBtn, playlist.tracks.length === 0 && styles.disabledBtn]}
            onPress={handleAddAllToQueue}
            disabled={playlist.tracks.length === 0}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryActionIcon}>＋</Text>
            <Text style={styles.secondaryActionText}>Queue</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.addSongsPillBtn}
            onPress={() => {
              setSelectedSongIds([]);
              setIsAddSongsModalOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.addSongsPillText}>＋ Add Songs</Text>
          </TouchableOpacity>
        </View>

        {/* Song List Header */}
        <View style={styles.listHeaderRow}>
          <Text style={styles.listHeaderTitle}>
            Playlist Songs ({playlist.tracks.length})
          </Text>
          {isRemoveMode ? (
            <TouchableOpacity onPress={() => setIsRemoveMode(false)}>
              <Text style={styles.editBtnText}>Done Removing</Text>
            </TouchableOpacity>
          ) : playlist.tracks.length > 0 ? (
            <Text style={styles.listHeaderSub}>Use ▲ ▼ to reorder</Text>
          ) : null}
        </View>

        {/* Tracks List with Reorder Controls */}
        {playlist.tracks.map((track, index) => (
          <View key={`${track.id}_${index}`} style={styles.trackRowWrapper}>
            <View style={styles.trackCardContainer}>
              <TrackCard
                track={track}
                size="row"
                context="playlist"
                playlistId={playlist.id}
                onPress={() => playTrack(track, playlist.tracks)}
                onPlayPress={() => playTrack(track, playlist.tracks)}
              />
            </View>

            {/* Reorder and Delete controls */}
            <View style={styles.reorderControls}>
              <TouchableOpacity
                onPress={() => void reorderPlaylistTracks(playlist.id, index, index - 1)}
                disabled={index === 0}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={[styles.reorderBtn, index === 0 && styles.reorderBtnDisabled]}
                accessibilityLabel="Move song up"
              >
                <Text style={styles.reorderArrow}>▲</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void reorderPlaylistTracks(playlist.id, index, index + 1)}
                disabled={index === playlist.tracks.length - 1}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={[
                  styles.reorderBtn,
                  index === playlist.tracks.length - 1 && styles.reorderBtnDisabled
                ]}
                accessibilityLabel="Move song down"
              >
                <Text style={styles.reorderArrow}>▼</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void removeTrackFromPlaylist(playlist.id, track.id)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={styles.removeBtn}
                accessibilityLabel="Remove song from playlist"
              >
                <Text style={styles.removeIcon}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {playlist.tracks.length === 0 && (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🎵</Text>
            <Text style={styles.emptyTitle}>This Playlist is Empty</Text>
            <Text style={styles.emptySubtitle}>
              Add songs from your favorites, device storage, or online catalogue to build your custom mix.
            </Text>
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => {
                setSelectedSongIds([]);
                setIsAddSongsModalOpen(true);
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnText}>＋ Add Songs Now</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Delete Playlist Link */}
        <TouchableOpacity style={styles.deleteLink} onPress={handleDelete}>
          <Text style={styles.deleteLinkText}>Delete this playlist</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Playlist Three-Dot Options Menu Modal (Exact 5 Options) */}
      <PlaylistOptionsMenuModal
        visible={isOptionsMenuOpen}
        playlist={playlist}
        onClose={() => setIsOptionsMenuOpen(false)}
        onRequireAuth={() => navigation.navigate('Login')}
      />

      {/* Edit Playlist Modal */}
      <Modal visible={isEditModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <Text style={styles.modalTitle}>Edit Playlist</Text>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Playlist Name</Text>
              <TextInput
                style={styles.modalInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="Playlist name..."
                placeholderTextColor={colors.textTertiary}
              />

              <Text style={styles.fieldLabel}>Description (Optional)</Text>
              <TextInput
                style={[styles.modalInput, { height: 70, textAlignVertical: 'top' }]}
                value={editDescription}
                onChangeText={setEditDescription}
                placeholder="What's the vibe of this playlist?"
                placeholderTextColor={colors.textTertiary}
                multiline
              />

              <Text style={styles.fieldLabel}>Choose Artwork Preset</Text>
              <View style={styles.artworkPresetsRow}>
                {ARTWORK_PRESETS.map((url, i) => (
                  <TouchableOpacity
                    key={i}
                    onPress={() => {
                      setSelectedArtwork(url);
                      setCustomArtworkUrl('');
                    }}
                    style={[
                      styles.presetThumbWrapper,
                      selectedArtwork === url && !customArtworkUrl && styles.presetThumbSelected
                    ]}
                  >
                    <Image source={{ uri: url }} style={styles.presetThumb} />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Or Custom Artwork URL</Text>
              <TextInput
                style={styles.modalInput}
                value={customArtworkUrl}
                onChangeText={setCustomArtworkUrl}
                placeholder="https://example.com/artwork.jpg"
                placeholderTextColor={colors.textTertiary}
              />

              <Text style={styles.fieldLabel}>Songs ({editDraftTracks.length})</Text>
              {editDraftTracks.map((s, idx) => (
                <View key={`${s.id}_${idx}`} style={styles.optionRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.candidateTitle} numberOfLines={1}>{s.title}</Text>
                    <Text style={styles.candidateArtist} numberOfLines={1}>{s.artist}</Text>
                  </View>
                  <View style={styles.reorderControls}>
                    <TouchableOpacity
                      disabled={idx === 0}
                      onPress={() => {
                        const next = [...editDraftTracks];
                        const [moved] = next.splice(idx, 1);
                        next.splice(idx - 1, 0, moved);
                        setEditDraftTracks(next);
                      }}
                      style={[styles.reorderBtn, idx === 0 && styles.reorderBtnDisabled]}
                    >
                      <Text style={styles.reorderArrow}>▲</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={idx === editDraftTracks.length - 1}
                      onPress={() => {
                        const next = [...editDraftTracks];
                        const [moved] = next.splice(idx, 1);
                        next.splice(idx + 1, 0, moved);
                        setEditDraftTracks(next);
                      }}
                      style={[styles.reorderBtn, idx === editDraftTracks.length - 1 && styles.reorderBtnDisabled]}
                    >
                      <Text style={styles.reorderArrow}>▼</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        setEditDraftTracks((prev) => prev.filter((item) => item.id !== s.id))
                      }
                      style={styles.removeBtn}
                    >
                      <Text style={styles.removeIcon}>✕</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </ScrollView>

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setIsEditModalOpen(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, isSavingEdit && styles.disabledBtn]}
                disabled={isSavingEdit}
                onPress={handleSaveEdit}
              >
                <Text style={styles.modalSaveText}>
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Songs Modal with Catalogue Search & Multi-Select */}
      <Modal visible={isAddSongsModalOpen} transparent animationType="slide">
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.addSongsHeader}>
            <View>
              <Text style={styles.modalTitle}>Add Songs to Playlist</Text>
              <Text style={styles.modalSub}>{playlist.name}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setIsAddSongsModalOpen(false)}
              style={styles.closeModalBtn}
            >
              <Text style={styles.closeModalText}>Close</Text>
            </TouchableOpacity>
          </View>

          {/* Search Box */}
          <View style={styles.searchBox}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by title, singer, director, language..."
              placeholderTextColor={colors.textTertiary}
              value={songSearchQuery}
              onChangeText={setSongSearchQuery}
              autoFocus
            />
            {isSearchingOnline && (
              <ActivityIndicator
                size="small"
                color={colors.accent}
                style={styles.searchIndicator}
              />
            )}
          </View>

          {/* Category Filter Chips */}
          <View style={styles.categoriesRow}>
            {(
              [
                { key: 'ALL', label: 'All Songs' },
                { key: 'FAVORITES', label: 'Favorites' },
                { key: 'DEVICE', label: 'Device Storage' },
                { key: 'RECOMMENDED', label: 'Recommended' }
              ] as const
            ).map((cat) => (
              <TouchableOpacity
                key={cat.key}
                style={[
                  styles.categoryChip,
                  selectedCategory === cat.key && styles.categoryChipActive
                ]}
                onPress={() => setSelectedCategory(cat.key)}
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    selectedCategory === cat.key && styles.categoryChipTextActive
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Quick Selection Helpers */}
          <View style={styles.selectionHelpersRow}>
            <Text style={styles.selectionCountText}>
              {selectedSongIds.length} song{selectedSongIds.length === 1 ? '' : 's'} selected
            </Text>
            {selectedSongIds.length > 0 && (
              <TouchableOpacity onPress={() => setSelectedSongIds([])}>
                <Text style={styles.clearSelectionText}>Clear selection</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Candidate Songs ScrollView */}
          <ScrollView contentContainerStyle={styles.addSongsList} showsVerticalScrollIndicator={false}>
            {filteredCatalogue.map((track) => {
              const alreadyInPlaylist = existingSongIdsSet.has(track.id);
              const isSelected = selectedSongIds.includes(track.id);

              return (
                <TouchableOpacity
                  key={track.id}
                  style={[
                    styles.candidateRow,
                    isSelected && styles.candidateRowSelected,
                    alreadyInPlaylist && styles.candidateRowDisabled
                  ]}
                  onPress={() => handleToggleSelectSong(track.id)}
                  activeOpacity={alreadyInPlaylist ? 1 : 0.7}
                >
                  {/* Selection Checkbox */}
                  <View
                    style={[
                      styles.checkbox,
                      isSelected && styles.checkboxActive,
                      alreadyInPlaylist && styles.checkboxDisabled
                    ]}
                  >
                    <Text style={styles.checkboxText}>
                      {alreadyInPlaylist ? '✓' : isSelected ? '✓' : ''}
                    </Text>
                  </View>

                  <Image
                    source={{
                      uri:
                        track.artworkUrl ||
                        'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500'
                    }}
                    style={styles.candidateArtwork}
                  />

                  <View style={styles.candidateMeta}>
                    <Text style={styles.candidateTitle} numberOfLines={1}>
                      {track.title}
                    </Text>
                    <Text style={styles.candidateArtist} numberOfLines={1}>
                      {track.composer || track.artist} {track.movieName ? `• ${track.movieName}` : ''}
                    </Text>
                  </View>

                  {alreadyInPlaylist ? (
                    <View style={styles.addedBadge}>
                      <Text style={styles.addedBadgeText}>In Playlist</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.quickAddBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleQuickAddSong(track);
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.quickAddText}>＋</Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })}

            {filteredCatalogue.length === 0 && (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptySubtitle}>
                  {songSearchQuery.trim()
                    ? `No songs found matching "${songSearchQuery}".`
                    : 'No songs available in this section.'}
                </Text>
              </View>
            )}
          </ScrollView>

          {/* Bottom Action Bar for Multi-select */}
          {selectedSongIds.length > 0 && (
            <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
              <TouchableOpacity
                style={styles.addSelectedBtn}
                onPress={handleAddSelectedSongs}
                activeOpacity={0.8}
              >
                <Text style={styles.addSelectedBtnText}>
                  Add {selectedSongIds.length} Song{selectedSongIds.length === 1 ? '' : 's'} to Playlist
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      {/* Mini Player */}
      <MiniPlayer onPress={() => navigation.navigate('FullPlayer')} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    gap: Spacing.sm
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 14
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  backBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center' as const,
    alignItems: 'center' as const
  },
  backText: {
    color: colors.textPrimary,
    fontSize: 32,
    lineHeight: 34
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center' as const,
    paddingHorizontal: Spacing.sm
  },
  headerRightActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8
  },
  editBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    ...getGlassCardStyle(colors),
  },
  editBtnText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '600' as const
  },
  moreOptionsBtn: {
    width: 32,
    height: 32,
    justifyContent: 'center' as const,
    alignItems: 'center' as const
  },
  moreOptionsText: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700' as const
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: 110
  },
  heroSection: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 16,
    marginBottom: Spacing.lg,
    ...getGlassPanelStyle(colors),
    padding: Spacing.md,
    borderRadius: Radius.panel,
  },
  heroArtwork: {
    width: 90,
    height: 90,
    borderRadius: Radius.md,
    backgroundColor: colors.surfaceRaised
  },
  heroDetails: {
    flex: 1
  },
  playlistTitle: {
    fontSize: 20,
    fontWeight: '700' as const,
    color: colors.textPrimary,
    marginBottom: 4
  },
  playlistDescription: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 6,
    lineHeight: 16
  },
  playlistDescriptionPlaceholder: {
    fontSize: 12,
    color: colors.textTertiary,
    fontStyle: 'italic' as const,
    marginBottom: 6
  },
  playlistMeta: {
    fontSize: 12,
    color: colors.textTertiary,
    fontWeight: '500' as const
  },
  actionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: 8,
    marginBottom: Spacing.lg
  },
  primaryPlayBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.full,
    gap: 6,
    ...getGlassShadow(colors, false)
  },
  playIcon: {
    color: colors.accentContrast,
    fontSize: 13,
    fontWeight: '700' as const
  },
  primaryPlayText: {
    color: colors.accentContrast,
    fontSize: 13,
    fontWeight: '700' as const
  },
  secondaryActionBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    ...getGlassCardStyle(colors),
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    gap: 6
  },
  secondaryActionIcon: {
    fontSize: 13,
    color: colors.textPrimary
  },
  secondaryActionText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600' as const
  },
  addSongsPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: colors.accentMuted,
    borderWidth: 1,
    borderColor: colors.accent
  },
  addSongsPillText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700' as const
  },
  disabledBtn: {
    opacity: 0.5
  },
  listHeaderRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    marginBottom: Spacing.sm
  },
  listHeaderTitle: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: colors.textSecondary,
    letterSpacing: 0.5
  },
  listHeaderSub: {
    fontSize: 11,
    color: colors.textTertiary
  },
  trackRowWrapper: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginBottom: 4
  },
  trackCardContainer: {
    flex: 1
  },
  reorderControls: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingLeft: 6
  },
  reorderBtn: {
    padding: 6,
    borderRadius: Radius.control,
    ...getGlassCardStyle(colors),
  },
  reorderBtnDisabled: {
    opacity: 0.2
  },
  reorderArrow: {
    fontSize: 10,
    color: colors.textSecondary
  },
  removeBtn: {
    padding: 6,
    borderRadius: Radius.control,
    ...getGlassCardStyle(colors),
  },
  removeIcon: {
    fontSize: 11,
    color: colors.error
  },
  emptyContainer: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: Spacing.sm
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: colors.textPrimary,
    marginBottom: 6
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 18,
    marginBottom: Spacing.md
  },
  actionBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radius.full,
    ...getGlassShadow(colors, false)
  },
  actionBtnText: {
    color: colors.accentContrast,
    fontWeight: '700' as const,
    fontSize: 13
  },
  deleteLink: {
    alignSelf: 'center' as const,
    paddingVertical: Spacing.lg,
    marginTop: Spacing.md
  },
  deleteLinkText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '600' as const
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    padding: Spacing.lg
  },
  dismissOverlay: {
    ...StyleSheet.absoluteFillObject
  },
  optionsCard: {
    width: '100%' as const,
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.lg,
  },
  optionsHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.sm
  },
  optionsTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: colors.textPrimary
  },
  optionsSub: {
    fontSize: 12,
    color: colors.textTertiary,
    marginTop: 2
  },
  optionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    gap: 12
  },
  optionIcon: {
    fontSize: 16
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: colors.textPrimary
  },
  optionsCancelBtn: {
    marginTop: Spacing.md,
    paddingVertical: 10,
    alignItems: 'center' as const
  },
  optionsCancelText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600' as const
  },
  modalCard: {
    width: '100%' as const,
    ...getGlassPanelStyle(colors),
    borderRadius: Radius.panel,
    padding: Spacing.lg,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: colors.textPrimary
  },
  modalSub: {
    fontSize: 12,
    color: colors.textTertiary,
    marginTop: 2
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: colors.textSecondary,
    marginBottom: 4,
    marginTop: 8
  },
  modalInput: {
    ...getGlassInputStyle(colors),
    borderRadius: Radius.control,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14
  },
  artworkPresetsRow: {
    flexDirection: 'row' as const,
    gap: 8,
    marginTop: 6,
    marginBottom: Spacing.sm
  },
  presetThumbWrapper: {
    width: 48,
    height: 48,
    borderRadius: Radius.control,
    overflow: 'hidden' as const,
    borderWidth: 2,
    borderColor: 'transparent'
  },
  presetThumbSelected: {
    borderColor: colors.accent
  },
  presetThumb: {
    width: '100%' as const,
    height: '100%' as const
  },
  modalButtonsRow: {
    flexDirection: 'row' as const,
    justifyContent: 'flex-end' as const,
    gap: 12,
    marginTop: Spacing.md
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  modalCancelText: {
    color: colors.textSecondary,
    fontWeight: '600' as const,
    fontSize: 14
  },
  modalSaveBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radius.full,
    ...getGlassShadow(colors, false)
  },
  modalSaveText: {
    color: colors.accentContrast,
    fontWeight: '700' as const,
    fontSize: 14
  },
  modalContainer: {
    flex: 1,
    backgroundColor: colors.background
  },
  addSongsHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  closeModalBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    ...getGlassCardStyle(colors),
    borderRadius: Radius.full,
  },
  closeModalText: {
    color: colors.textSecondary,
    fontWeight: '600' as const,
    fontSize: 12
  },
  searchBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm
  },
  searchInput: {
    flex: 1,
    ...getGlassInputStyle(colors),
    borderRadius: Radius.control,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14
  },
  searchIndicator: {
    position: 'absolute' as const,
    right: 26
  },
  categoriesRow: {
    flexDirection: 'row' as const,
    paddingHorizontal: Spacing.md,
    gap: 8,
    marginBottom: Spacing.sm
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    ...getGlassCardStyle(colors),
  },
  categoryChipActive: {
    backgroundColor: colors.accentMuted,
    borderColor: colors.accent
  },
  categoryChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500' as const
  },
  categoryChipTextActive: {
    color: colors.accent,
    fontWeight: '700' as const
  },
  selectionHelpersRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline
  },
  selectionCountText: {
    fontSize: 12,
    color: colors.textTertiary,
    fontWeight: '500' as const
  },
  clearSelectionText: {
    fontSize: 12,
    color: colors.accent,
    fontWeight: '600' as const
  },
  addSongsList: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 90
  },
  candidateRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline
  },
  candidateRowSelected: {
    backgroundColor: colors.accentMuted
  },
  candidateRowDisabled: {
    opacity: 0.6
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.textTertiary,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    marginRight: 10
  },
  checkboxActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent
  },
  checkboxDisabled: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.hairline
  },
  checkboxText: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: colors.accentContrast
  },
  candidateArtwork: {
    width: 44,
    height: 44,
    borderRadius: Radius.control,
    backgroundColor: colors.surfaceRaised,
    marginRight: 10
  },
  candidateMeta: {
    flex: 1
  },
  candidateTitle: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: colors.textPrimary
  },
  candidateArtist: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2
  },
  addedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: colors.surfaceRaised
  },
  addedBadgeText: {
    fontSize: 11,
    color: colors.textTertiary,
    fontWeight: '600' as const
  },
  quickAddBtn: {
    width: 32,
    height: 32,
    borderRadius: Radius.full,
    backgroundColor: colors.accentMuted,
    borderWidth: 1,
    borderColor: colors.accent,
    justifyContent: 'center' as const,
    alignItems: 'center' as const
  },
  quickAddText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700' as const
  },
  bottomBar: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    backgroundColor: colors.glassChrome
  },
  addSelectedBtn: {
    backgroundColor: colors.accent,
    paddingVertical: 12,
    borderRadius: Radius.full,
    alignItems: 'center' as const,
    ...getGlassShadow(colors, false)
  },
  addSelectedBtnText: {
    color: colors.accentContrast,
    fontSize: 14,
    fontWeight: '700' as const
  }
});
