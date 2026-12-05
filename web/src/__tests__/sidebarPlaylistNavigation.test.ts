import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Playlist, Song } from '../types';

const songsBacking = new Map<string, Song>();
const playlistsBacking = new Map<string, Playlist>();
const favoritesSet = new Set<string>();
const storageBacking = new Map<string, string>();

vi.stubGlobal('localStorage', {
  getItem: (key: string) => (storageBacking.has(key) ? storageBacking.get(key)! : null),
  setItem: (key: string, val: string) => storageBacking.set(key, String(val)),
  removeItem: (key: string) => storageBacking.delete(key),
  clear: () => storageBacking.clear(),
});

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
    syncStateWithHardware: vi.fn(),
  },
}));

vi.mock('../db/indexedDb', () => ({
  localDb: {
    saveSong: vi.fn(async (s: Song) => {
      songsBacking.set(s.id, { ...s });
    }),
    getAllSongs: vi.fn(async () => Array.from(songsBacking.values())),
    deleteSong: vi.fn(async (id: string) => {
      songsBacking.delete(id);
    }),
    savePlaylist: vi.fn(async (pl: Playlist) => {
      playlistsBacking.set(pl.id, { ...pl });
    }),
    getAllPlaylists: vi.fn(async () => Array.from(playlistsBacking.values())),
    deletePlaylist: vi.fn(async (id: string) => {
      playlistsBacking.delete(id);
    }),
    saveMusicFolder: vi.fn(async () => undefined),
    getAllMusicFolders: vi.fn(async () => []),
    deleteMusicFolder: vi.fn(async () => undefined),
    getAllDownloadTasks: vi.fn(async () => []),
    saveDownloadTask: vi.fn(async () => undefined),
    deleteDownloadTask: vi.fn(async () => undefined),
    getFavorites: vi.fn(async () => Array.from(favoritesSet)),
    toggleFavorite: vi.fn(async (id: string) => {
      if (favoritesSet.has(id)) {
        favoritesSet.delete(id);
        return false;
      }
      favoritesSet.add(id);
      return true;
    }),
    getMeta: vi.fn(async () => null),
    setMeta: vi.fn(async () => undefined),
  },
}));

import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';

describe('Web — Sidebar Playlist Navigation, Dedicated Route, CRUD & Playback Continuity', () => {
  const srcRoot = path.resolve(__dirname, '..');

  beforeEach(() => {
    vi.restoreAllMocks();
    songsBacking.clear();
    playlistsBacking.clear();
    favoritesSet.clear();
    storageBacking.clear();
    storageBacking.set('syncwave_token', 'jwt_playlist_nav');
    storageBacking.set('syncwave_user', JSON.stringify({ id: 'user_pl_nav_1', email: 'u@syncwave.app' }));

    useLibraryStore.setState({
      songs: [],
      playlists: [],
      favorites: [],
      playlistError: null,
      isLoading: false,
      isSyncingPlaylists: false,
    });
    usePlayerStore.getState().resetForGuest();
  });

  it('wires clickable Playlists routes in Sidebar, BottomNav, App, PlaylistsView, and PlaylistDetailView', () => {
    const sidebar = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');
    const bottomNav = fs.readFileSync(path.join(srcRoot, 'components/layout/BottomNav.tsx'), 'utf8');
    const appTsx = fs.readFileSync(path.join(srcRoot, 'App.tsx'), 'utf8');
    const playlistsView = fs.readFileSync(path.join(srcRoot, 'views/PlaylistsView.tsx'), 'utf8');

    expect(sidebar).toContain('to="/playlists"');
    expect(sidebar).toContain('to={`/playlist/${encodeURIComponent(pl.id)}`}');
    expect(sidebar).not.toContain('/library?tab=playlists&id=');
    expect(bottomNav).toContain("path: '/playlists'");
    expect(appTsx).toContain('path="/playlists"');
    expect(appTsx).toContain('path="/playlist/:playlistId"');
    expect(playlistsView).toContain('Your Playlists');
    expect(playlistsView).toContain('Create Playlist');
    expect(playlistsView).toContain('Search playlists...');
  });

  it('handles 404 gracefully when refreshing or opening a deleted playlist while keeping playback running', async () => {
    const song1: Song = {
      id: 'song_keep_1',
      title: 'Ava Enna',
      artist: 'Harris Jayaraj',
      album: 'Vaaranam Aayiram',
      durationMs: 220000,
      source: 'OPEN_AUDIO',
      createdAt: new Date().toISOString(),
    };
    const song2: Song = {
      id: 'song_playing_now',
      title: 'Nenjukkul Peidhidum',
      artist: 'Harris Jayaraj',
      album: 'Vaaranam Aayiram',
      durationMs: 260000,
      source: 'OPEN_AUDIO',
      createdAt: new Date().toISOString(),
    };
    songsBacking.set(song1.id, song1);
    songsBacking.set(song2.id, song2);

    const cachedPl: Playlist = {
      id: 'pl_deleted_remote',
      userId: 'user_pl_nav_1',
      name: 'Removed Playlist',
      songIds: [song1.id],
      songs: [song1],
      songCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    playlistsBacking.set(cachedPl.id, cachedPl);
    useLibraryStore.setState({ songs: [song1, song2], playlists: [cachedPl] });

    // Start playing a track and verify navigation/fetch does not stop or clear playback
    usePlayerStore.getState().setQueue([song2, song1], 0);
    expect(usePlayerStore.getState().currentSong?.id).toBe(song2.id);
    expect(usePlayerStore.getState().queue.length).toBe(2);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/playlists/pl_deleted_remote') {
          return { status: 404, ok: false, json: async () => ({ success: false }) } as Response;
        }
        return { status: 200, ok: true, json: async () => ({ success: true }) } as Response;
      })
    );

    const details = await useLibraryStore.getState().fetchPlaylistDetails('pl_deleted_remote');
    expect(details).toBeNull();
    expect(useLibraryStore.getState().playlists.some((p) => p.id === 'pl_deleted_remote')).toBe(false);
    expect(songsBacking.has(song1.id)).toBe(true);
    expect(usePlayerStore.getState().currentSong?.id).toBe(song2.id);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual([song2.id, song1.id]);
  });
});
