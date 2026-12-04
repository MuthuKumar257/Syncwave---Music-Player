import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Song, Playlist } from '../types';

const playlistsBacking = new Map<string, Playlist>();
const songsBacking = new Map<string, Song>();
const favoritesSet = new Set<string>();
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

vi.mock('../db/indexedDb', () => ({
  localDb: {
    savePlaylist: vi.fn(async (pl: Playlist) => {
      playlistsBacking.set(pl.id, { ...pl });
    }),
    getAllPlaylists: vi.fn(async () => Array.from(playlistsBacking.values())),
    deletePlaylist: vi.fn(async (id: string) => {
      playlistsBacking.delete(id);
    }),
    saveSong: vi.fn(async (song: Song) => {
      songsBacking.set(song.id, { ...song });
    }),
    getAllSongs: vi.fn(async () => Array.from(songsBacking.values())),
    deleteSong: vi.fn(async (id: string) => {
      songsBacking.delete(id);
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
    getMeta: vi.fn(async () => undefined),
    getAllDownloadTasks: vi.fn(async () => [])
  }
}));

import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';

const track1: Song = {
  id: 'web_song_1',
  title: 'Naan Pizhai',
  artist: 'Anirudh Ravichander, Ravi G',
  album: 'Kaathuvaakula Rendu Kaadhal',
  durationMs: 245000,
  artworkUrl: 'https://example.com/1.jpg',
  uri: 'https://example.com/1.mp3',
  source: 'LOCAL',
  originType: 'DEVICE',
  createdAt: new Date().toISOString()
};

const track2: Song = {
  id: 'web_song_2',
  title: 'Thalli Pogathey',
  artist: 'A. R. Rahman, Sid Sriram',
  album: 'Achcham Yenbadhu Madamaiyada',
  durationMs: 265000,
  artworkUrl: 'https://example.com/2.jpg',
  uri: 'https://example.com/2.mp3',
  source: 'YOUTUBE',
  createdAt: new Date().toISOString()
};

const track3: Song = {
  id: 'web_song_3',
  title: 'Uyire',
  artist: 'Hariharan',
  album: 'Bombay',
  durationMs: 390000,
  artworkUrl: 'https://example.com/3.jpg',
  uri: 'https://example.com/3.mp3',
  source: 'LOCAL',
  originType: 'DOWNLOADED',
  createdAt: new Date().toISOString()
};

describe('Playlist Management, Persistence & User Isolation (Web)', () => {
  beforeEach(async () => {
    playlistsBacking.clear();
    songsBacking.clear();
    favoritesSet.clear();
    localStorageMock.clear();

    songsBacking.set(track1.id, track1);
    songsBacking.set(track3.id, track3);

    useLibraryStore.setState({
      songs: [track1, track3],
      playlists: [],
      favorites: [],
      isLoading: false,
      playlistError: null
    });
  });

  it('starts with an empty playlist list (no seeded dummy playlists) and creates a custom playlist', async () => {
    await useLibraryStore.getState().loadLibrary();
    expect(useLibraryStore.getState().playlists).toHaveLength(0);

    const created = await useLibraryStore
      .getState()
      .createPlaylist('Evening Drive', 'Coastal highway tracks', 'https://example.com/cover.jpg');

    expect(created.name).toBe('Evening Drive');
    expect(created.description).toBe('Coastal highway tracks');
    expect(created.artworkUrl).toBe('https://example.com/cover.jpg');
    expect(useLibraryStore.getState().playlists).toHaveLength(1);
  });

  it('adds multiple songs, removes songs without deleting from library, reorders songs, edits details, and persists across reload', async () => {
    const pl = await useLibraryStore.getState().createPlaylist('Roadtrip Mix', 'Original description');

    const addedCount = await useLibraryStore.getState().addTracksToPlaylist(pl.id, [
      track1,
      track2,
      track3,
      track1 // duplicate should be ignored
    ]);
    expect(addedCount).toBe(3);

    let resolved = useLibraryStore.getState().getPlaylistSongs(pl.id);
    expect(resolved.map((s) => s.id)).toEqual(['web_song_1', 'web_song_2', 'web_song_3']);

    // Reorder: move track3 (index 2) to index 0
    await useLibraryStore.getState().reorderPlaylistSongs(pl.id, 2, 0);
    resolved = useLibraryStore.getState().getPlaylistSongs(pl.id);
    expect(resolved.map((s) => s.id)).toEqual(['web_song_3', 'web_song_1', 'web_song_2']);

    // Remove track1 from playlist and verify library songs still include track1
    await useLibraryStore.getState().removeSongFromPlaylist(pl.id, 'web_song_1');
    resolved = useLibraryStore.getState().getPlaylistSongs(pl.id);
    expect(resolved.map((s) => s.id)).toEqual(['web_song_3', 'web_song_2']);
    expect(useLibraryStore.getState().songs.some((s) => s.id === 'web_song_1')).toBe(true);

    // Edit playlist name, description, and cover
    await useLibraryStore.getState().updatePlaylist(pl.id, {
      name: 'Sunset Cruise',
      description: 'Updated chill melodies',
      artworkUrl: 'https://example.com/sunset.jpg'
    });

    // Simulate page reload / app restart by wiping store memory and reloading from IndexedDB
    useLibraryStore.setState({ songs: [], playlists: [], favorites: [] });
    await useLibraryStore.getState().loadLibrary();

    const reloadedPl = useLibraryStore.getState().getPlaylistById(pl.id);
    expect(reloadedPl).toBeDefined();
    expect(reloadedPl?.name).toBe('Sunset Cruise');
    expect(reloadedPl?.description).toBe('Updated chill melodies');
    expect(reloadedPl?.artworkUrl).toBe('https://example.com/sunset.jpg');
    expect(reloadedPl?.songIds).toEqual(['web_song_3', 'web_song_2']);
  });

  it('isolates playlists across authenticated accounts and deletes cleanly', async () => {
    localStorageMock.setItem('syncwave_token', 'tok_user_1');
    localStorageMock.setItem('syncwave_user', JSON.stringify({ id: 'user_1', email: 'a@test.io', displayName: 'A' }));

    // Stub fetch for authenticated user A
    const fetchMock = vi.fn(async (url: string, init?: any) => {
      if (url === '/api/playlists' && (!init || !init.method || init.method === 'GET')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: Array.from(playlistsBacking.values()).filter((p) => p.userId === 'user_1')
          })
        } as any;
      }
      if (url === '/api/playlists' && init?.method === 'POST') {
        const body = JSON.parse(init.body);
        const created: Playlist = {
          id: 'srv_pl_user1',
          userId: 'user_1',
          name: body.name,
          description: body.description || '',
          artworkUrl: body.artworkUrl,
          songIds: body.songIds || [],
          songs: body.songs || [],
          songCount: (body.songIds || []).length,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        return {
          ok: true,
          json: async () => ({ success: true, data: created })
        } as any;
      }
      if (url.startsWith('/api/playlists/') && init?.method === 'DELETE') {
        return { ok: true, json: async () => ({ success: true }) } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    });
    vi.stubGlobal('fetch', fetchMock);

    const createdA = await useLibraryStore.getState().createPlaylist('User 1 Secret Playlist');
    expect(useLibraryStore.getState().playlists.some((p) => p.id === createdA.id)).toBe(true);

    // Switch to guest user
    localStorageMock.removeItem('syncwave_token');
    localStorageMock.removeItem('syncwave_user');
    await useLibraryStore.getState().loadLibrary();
    expect(useLibraryStore.getState().playlists.some((p) => p.id === createdA.id)).toBe(false);

    // Switch back to user 1 and delete
    localStorageMock.setItem('syncwave_token', 'tok_user_1');
    localStorageMock.setItem('syncwave_user', JSON.stringify({ id: 'user_1', email: 'a@test.io', displayName: 'A' }));
    await useLibraryStore.getState().loadLibrary();
    expect(useLibraryStore.getState().playlists.some((p) => p.id === createdA.id)).toBe(true);

    await useLibraryStore.getState().deletePlaylist(createdA.id);
    expect(useLibraryStore.getState().playlists.some((p) => p.id === createdA.id)).toBe(false);

    vi.unstubAllGlobals();
  });

  it('executes all 5 playlist three-dot menu operations: Play Now, Play Next, Add to Queue, Add to Liked Songs, and no duplicates', async () => {
    const player = usePlayerStore.getState();
    const library = useLibraryStore.getState();

    // Seed an existing queue with track1 playing
    player.setQueue([track1], 0);
    expect(usePlayerStore.getState().currentSong?.id).toBe(track1.id);

    // 2. Play Next: insert [track2, track3, track1] after current track1 (track1 not duplicated; order [track2, track3] preserved)
    const insertedNext = usePlayerStore.getState().playTracksNextInQueue([track2, track3, track1]);
    expect(insertedNext).toBe(2);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual([
      track1.id,
      track2.id,
      track3.id
    ]);

    // 3. Add to Queue: reset queue to [track1] then append [track1, track2, track3] without removing current or creating duplicates
    usePlayerStore.getState().setQueue([track1], 0);
    const addedQueue = usePlayerStore.getState().addTracksToQueue([track1, track2, track3]);
    expect(addedQueue).toBe(2);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual([
      track1.id,
      track2.id,
      track3.id
    ]);

    // 1. Play Now: replaces current queue with [track3, track2] starting from track3
    usePlayerStore.getState().setQueue([track3, track2], 0);
    expect(usePlayerStore.getState().currentSong?.id).toBe(track3.id);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual([track3.id, track2.id]);

    // 4. Add to Liked Songs: adds all unique songs cleanly without duplicates
    const firstFav = await library.addTracksToFavorites([track1, track2, track1]);
    expect(firstFav.addedCount).toBe(2);
    expect(useLibraryStore.getState().favorites).toEqual([track1.id, track2.id]);

    const secondFav = await useLibraryStore.getState().addTracksToFavorites([track2, track3]);
    expect(secondFav.addedCount).toBe(1);
    expect(secondFav.skippedCount).toBe(1);
    expect(useLibraryStore.getState().favorites).toEqual([track1.id, track2.id, track3.id]);
  });
});
