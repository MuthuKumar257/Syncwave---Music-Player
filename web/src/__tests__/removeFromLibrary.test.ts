import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Song, Playlist } from '../types';

const songsBacking = new Map<string, Song>();
const playlistsBacking = new Map<string, Playlist>();
const favoritesSet = new Set<string>();
const metaBacking = new Map<string, unknown>();
const storageBacking = new Map<string, string>();

const localStorageMock = {
  getItem: (key: string) => (storageBacking.has(key) ? storageBacking.get(key)! : null),
  setItem: (key: string, val: string) => storageBacking.set(key, String(val)),
  removeItem: (key: string) => storageBacking.delete(key),
  clear: () => storageBacking.clear()
};
vi.stubGlobal('localStorage', localStorageMock);

vi.mock('../audio/WebAudioPlayer', () => ({
  webAudioPlayer: {
    getAudioElement: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(),
    resume: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    subscribe: vi.fn(),
    setTrackEndedCallback: vi.fn(),
    unlockAudio: vi.fn(),
    syncStateWithHardware: vi.fn()
  }
}));

const { deleteSongDbSpy } = vi.hoisted(() => ({
  deleteSongDbSpy: vi.fn(async (id: string) => {
    songsBacking.delete(id);
  })
}));

vi.mock('../db/indexedDb', () => ({
  localDb: {
    saveSong: vi.fn(async (song: Song) => {
      songsBacking.set(song.id, { ...song });
    }),
    getAllSongs: vi.fn(async () => Array.from(songsBacking.values())),
    deleteSong: deleteSongDbSpy,
    savePlaylist: vi.fn(async (pl: Playlist) => {
      playlistsBacking.set(pl.id, { ...pl });
    }),
    getAllPlaylists: vi.fn(async () => Array.from(playlistsBacking.values())),
    deletePlaylist: vi.fn(async (id: string) => {
      playlistsBacking.delete(id);
    }),
    getFavorites: vi.fn(async () => Array.from(favoritesSet)),
    toggleFavorite: vi.fn(async (id: string) => {
      if (favoritesSet.has(id)) {
        favoritesSet.delete(id);
        return false;
      }
      favoritesSet.add(id);
      return true;
    }),
    getAllMusicFolders: vi.fn(async () => []),
    getMeta: vi.fn(async (key: string) => metaBacking.get(key)),
    setMeta: vi.fn(async (key: string, val: unknown) => {
      metaBacking.set(key, val);
    }),
    getAllDownloadTasks: vi.fn(async () => [])
  }
}));

import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useRecommendationStore } from '../store/useRecommendationStore';

const makeSong = (id: string, title: string): Song => ({
  id,
  title,
  artist: 'Test Artist',
  album: 'Test Album',
  durationMs: 220000,
  uri: `https://example.com/${id}.mp3`,
  source: 'DOWNLOADED',
  originType: 'DOWNLOADED',
  localFileName: `${id}.m4a`,
  createdAt: new Date().toISOString()
});

describe('Remove from Library Functionality & Data Protection (Web)', () => {
  const s1 = makeSong('lib_web_1', 'Ennai Kollathey');
  const s2 = makeSong('lib_web_2', 'Po Indru Neeyaga');
  const s3 = makeSong('lib_web_3', 'Kanmani Anbodu');

  beforeEach(() => {
    vi.clearAllMocks();
    songsBacking.clear();
    playlistsBacking.clear();
    favoritesSet.clear();
    metaBacking.clear();
    localStorageMock.clear();

    songsBacking.set(s1.id, s1);
    songsBacking.set(s2.id, s2);
    songsBacking.set(s3.id, s3);

    favoritesSet.add(s1.id);
    playlistsBacking.set('pl_keep_1', {
      id: 'pl_keep_1',
      userId: 'guest_user',
      name: 'Keep Playlist Intact',
      songIds: [s1.id, s2.id],
      songs: [s1, s2],
      songCount: 2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    useLibraryStore.setState({
      songs: [s1, s2, s3],
      rawSongCount: 3,
      playlists: [playlistsBacking.get('pl_keep_1')!],
      favorites: [s1.id],
      removedLibrarySongIds: [],
      removingSongIds: [],
      libraryError: null,
      isLoading: false
    });

    useRecommendationStore.setState({
      hiddenTrackIds: new Set(),
      baseSections: {
        recommended: [
          {
            id: s1.id,
            title: s1.title,
            artist: s1.artist,
            durationMs: s1.durationMs,
            artworkUrl: '',
            sourcePlatform: 'OPEN_AUDIO',
            sourceUrl: '',
            versionType: 'ORIGINAL',
            isPlayableDirectly: true
          },
          {
            id: s3.id,
            title: s3.title,
            artist: s3.artist,
            durationMs: s3.durationMs,
            artworkUrl: '',
            sourcePlatform: 'OPEN_AUDIO',
            sourceUrl: '',
            versionType: 'ORIGINAL',
            isPlayableDirectly: true
          }
        ],
        trending: [],
        recentlyAdded: [],
        popularSongs: [],
        allAvailable: []
      }
    });
  });

  it('removes one or multiple songs immediately, updates counts, preserves playlists/favorites/downloaded files, and persists across restart', async () => {
    // Queue s1 as currently playing and s2 as upcoming
    usePlayerStore.setState({
      currentSong: s1,
      queue: [s1, s2, s3],
      queueIndex: 0,
      isPlaying: true
    });

    // Remove s1 (currently playing) and s2 (upcoming)
    const ok1 = await useLibraryStore.getState().removeSongFromLibrary(s1.id);
    const ok2 = await useLibraryStore.getState().removeSongFromLibrary(s2.id);
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);

    // 1. UI list and count updated immediately
    expect(useLibraryStore.getState().songs.map((s) => s.id)).toEqual([s3.id]);
    expect(useLibraryStore.getState().rawSongCount).toBe(1);

    // 2. Removed from library-based recommendations immediately
    expect(useRecommendationStore.getState().hiddenTrackIds.has(s1.id)).toBe(true);
    expect(
      useRecommendationStore.getState().baseSections?.recommended.some((t) => t.id === s1.id)
    ).toBe(false);

    // 3. Playback handling: active playing song s1 allowed to finish; upcoming s2 removed from queue
    expect(usePlayerStore.getState().currentSong?.id).toBe(s1.id);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual([s1.id, s3.id]);

    // 4. Original DB/IndexedDB song record & OPFS download NOT deleted; playlists & favorites intact!
    expect(deleteSongDbSpy).not.toHaveBeenCalled();
    expect(songsBacking.has(s1.id)).toBe(true);
    expect(useLibraryStore.getState().playlists[0].songIds).toEqual([s1.id, s2.id]);
    expect(useLibraryStore.getState().favorites).toContain(s1.id);

    // 5. Simulate app restart and confirm removed songs stay excluded from library
    useLibraryStore.setState({ songs: [], rawSongCount: 0, removedLibrarySongIds: [] });
    await useLibraryStore.getState().loadLibrary();
    expect(useLibraryStore.getState().songs.map((s) => s.id)).toEqual([s3.id]);
    expect(useLibraryStore.getState().removedLibrarySongIds).toEqual([s1.id, s2.id]);
  });

  it('prevents duplicate concurrent removal requests and verifies server response before updating state on authenticated accounts', async () => {
    localStorageMock.setItem('syncwave_token', 'tok_user_1');
    localStorageMock.setItem('syncwave_user', JSON.stringify({ id: 'user_1', email: 'a@syncwave.io', displayName: 'A' }));

    // Simulate backend returning 500 error first -> song MUST NOT be removed locally
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ success: false, message: 'Supabase RLS failure' })
      }))
    );

    await expect(useLibraryStore.getState().removeSongFromLibrary(s1.id)).rejects.toThrow(
      'Supabase RLS failure'
    );
    expect(useLibraryStore.getState().songs.some((s) => s.id === s1.id)).toBe(true);
    expect(useLibraryStore.getState().libraryError).toBe('Supabase RLS failure');

    // Now return 200 success and test concurrent duplicate guard
    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: any) => {
        if (init?.method === 'DELETE' && url.includes(`/api/songs/library/${s1.id}`)) {
          fetchCount += 1;
          await new Promise((r) => setTimeout(r, 25));
          return {
            ok: true,
            json: async () => ({ success: true, id: s1.id, removedFromLibrary: true })
          };
        }
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      })
    );

    const [r1, r2] = await Promise.all([
      useLibraryStore.getState().removeSongFromLibrary(s1.id),
      useLibraryStore.getState().removeSongFromLibrary(s1.id)
    ]);
    expect(fetchCount).toBe(1);
    expect([r1, r2]).toEqual([true, false]);
    expect(useLibraryStore.getState().songs.some((s) => s.id === s1.id)).toBe(false);

    // Cross-user isolation: switch to User B -> User B still sees s1 in library!
    localStorageMock.setItem('syncwave_token', 'tok_user_2');
    localStorageMock.setItem('syncwave_user', JSON.stringify({ id: 'user_2', email: 'b@syncwave.io', displayName: 'B' }));
    await useLibraryStore.getState().loadLibrary();
    expect(useLibraryStore.getState().songs.some((s) => s.id === s1.id)).toBe(true);

    vi.unstubAllGlobals();
  });
});
