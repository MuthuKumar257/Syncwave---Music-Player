import { describe, it, expect, beforeEach, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLibraryStore } from '../store/useLibraryStore';
import { useLocalMusicStore } from '../store/useLocalMusicStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useRecommendationStore } from '../store/useRecommendationStore';
import { apiClient } from '../api/client';

describe('Remove from Library Functionality, Persistence & Isolation (Mobile)', () => {
  const USER_A = 'mobile_lib_user_a';
  const USER_B = 'mobile_lib_user_b';

  beforeEach(async () => {
    vi.restoreAllMocks();
    await AsyncStorage.clear();

    const defaultTracks = [
      {
        id: 'local_sample_1',
        title: 'Morning Acoustic Breeze',
        artist: 'SyncWave Local Session',
        movieName: 'Local Storage',
        album: 'Internal Audio',
        durationMs: 245000,
        sourcePlatform: 'LOCAL' as const,
        sourceUrl: '',
        isPlayableDirectly: true,
        language: 'Instrumental'
      },
      {
        id: 'local_sample_2',
        title: 'Late Night Focus Beats',
        artist: 'Lofi Chords',
        movieName: 'Local Storage',
        album: 'Internal Audio',
        durationMs: 198000,
        sourcePlatform: 'LOCAL' as const,
        sourceUrl: '',
        isPlayableDirectly: true,
        language: 'Instrumental'
      }
    ];

    useLocalMusicStore.setState({
      allDeviceTracks: defaultTracks,
      localTracks: defaultTracks
    });

    useLibraryStore.setState({
      favorites: [],
      favoriteTracks: [],
      playlists: [],
      removedSongIds: [],
      removingSongIds: [],
      libraryError: null,
      currentUserId: USER_A,
      isInitialized: true
    });

    usePlayerStore.setState({
      currentTrack: null,
      queue: [],
      queueIndex: -1,
      isPlaying: false
    });

    useRecommendationStore.setState({
      baseCatalogue: [...defaultTracks],
      feed: {
        greeting: 'Hello',
        timeContext: { title: 'Mix', description: '' },
        madeForYou: [...defaultTracks],
        basedOnHistory: [],
        recentlyPlayed: [],
        trendingInLanguages: [],
        newReleases: [],
        recentlyAdded: [],
        popularSongs: [],
        moodMixes: [],
        languageSections: [],
        recommendedForYou: [...defaultTracks],
        discoverNewMusic: []
      } as any
    });
  });

  it('verifies server response, removes multiple songs from library & recommendations, preserves playlists/favorites, keeps active track playing, and persists restart', async () => {
    const t1 = useLocalMusicStore.getState().localTracks[0];
    const t2 = useLocalMusicStore.getState().localTracks[1];

    vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: { success: true, addedCount: 1, skippedCount: 0, data: { id: 'pl_mock' } }
    } as any);

    // Add t1 to playlist and favorites beforehand
    const pl = await useLibraryStore.getState().createPlaylist('Mobile Mix', [t1, t2]);
    await useLibraryStore.getState().addTracksToFavorites([t1]);

    // Queue t1 playing and t2 upcoming
    await usePlayerStore.getState().playTrack(t1, [t1, t2]);

    const deleteSpy = vi.spyOn(apiClient, 'delete').mockResolvedValue({
      data: { success: true, id: t1.id, removedFromLibrary: true }
    } as any);
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { success: true, data: [t1.id, t2.id] }
    } as any);

    // Remove both songs
    const r1 = await useLibraryStore.getState().removeSongFromLibrary(t1);
    const r2 = await useLibraryStore.getState().removeSongFromLibrary(t2);
    expect(r1).toBe(true);
    expect(r2).toBe(true);
    expect(deleteSpy).toHaveBeenCalledTimes(2);

    // 1. Library tracks updated immediately (count drops to 0)
    expect(useLocalMusicStore.getState().localTracks).toHaveLength(0);

    // 2. Library-based recommendations exclude removed tracks
    expect(useRecommendationStore.getState().baseCatalogue).toHaveLength(0);
    expect(useRecommendationStore.getState().feed?.recommendedForYou).toHaveLength(0);

    // 3. Currently playing t1 stays playing; upcoming t2 removed from queue
    expect(usePlayerStore.getState().currentTrack?.id).toBe(t1.id);
    expect(usePlayerStore.getState().queue.map((q) => q.id)).toEqual([t1.id]);

    // 4. Playlist entries & favorite records remain untouched
    const savedPl = useLibraryStore.getState().getPlaylistById(pl.id);
    expect(savedPl?.trackIds).toEqual([t1.id, t2.id]);
    expect(useLibraryStore.getState().favorites).toContain(t1.id);

    // 5. App restart restores USER_A removed state cleanly
    useLocalMusicStore.setState({
      localTracks: [...useLocalMusicStore.getState().allDeviceTracks]
    });
    useLibraryStore.setState({ removedSongIds: [], isInitialized: false, currentUserId: null });
    await useLibraryStore.getState().initialize(USER_A);

    expect(useLibraryStore.getState().removedSongIds).toContain(t1.id);
    expect(useLibraryStore.getState().removedSongIds).toContain(t2.id);
    expect(useLocalMusicStore.getState().localTracks).toHaveLength(0);

    // 6. Switching to USER_B keeps USER_B's library completely unaffected
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { success: true, data: [] } } as any);
    await useLibraryStore.getState().switchUser(USER_B);
    expect(useLocalMusicStore.getState().localTracks).toHaveLength(2);
  });

  it('prevents duplicate concurrent calls and keeps song in library when backend/Supabase returns an error', async () => {
    const t1 = useLocalMusicStore.getState().localTracks[0];

    vi.spyOn(apiClient, 'delete').mockRejectedValueOnce(new Error('Network offline'));

    await expect(useLibraryStore.getState().removeSongFromLibrary(t1)).rejects.toThrow(
      'Network offline'
    );
    expect(useLocalMusicStore.getState().localTracks.some((t) => t.id === t1.id)).toBe(true);
    expect(useLibraryStore.getState().libraryError).toBe('Network offline');

    let calls = 0;
    vi.spyOn(apiClient, 'delete').mockImplementation(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { data: { success: true, id: t1.id } } as any;
    });

    const [a, b] = await Promise.all([
      useLibraryStore.getState().removeSongFromLibrary(t1),
      useLibraryStore.getState().removeSongFromLibrary(t1)
    ]);
    expect(calls).toBe(1);
    expect([a, b]).toEqual([true, false]);
  });
});
