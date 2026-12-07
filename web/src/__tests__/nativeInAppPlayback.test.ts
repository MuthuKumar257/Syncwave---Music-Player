import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageBacking = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageBacking.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storageBacking.set(key, String(value));
  },
  removeItem: (key: string) => {
    storageBacking.delete(key);
  },
  clear: () => {
    storageBacking.clear();
  }
};
vi.stubGlobal('localStorage', localStorageMock);

import { usePlayerStore } from '../store/usePlayerStore';
import { Song } from '../types';

const openSpy = vi.fn();
if (typeof window !== 'undefined') {
  vi.stubGlobal('open', openSpy);
}

describe('SyncWave Web Native In-App Playback & Zero External Redirection', () => {
  beforeEach(() => {
    storageBacking.clear();
    openSpy.mockClear();
    vi.restoreAllMocks();
    usePlayerStore.setState({
      currentSong: null,
      isPlaying: false,
      isBuffering: false,
      playbackError: null,
      currentTime: 0,
      duration: 0,
      volume: 0.85,
      playbackSpeed: 1.0,
      isMuted: false,
      isShuffle: false,
      repeatMode: 'OFF',
      queue: [],
      queueIndex: -1,
      activeAudioVideoId: null,
      isAudioStreamMode: false,
      youtubeControlSignal: null,
    });
  });

  it('plays catalog tracks inside SyncWave via /api/search/resolve-audio without launching YouTube or opening external browsers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        audioUrl: '/api/songs/track_inapp_1/stream',
        isFullSong: true,
        isPreview: false,
        durationMs: 265000
      })
    } as any);

    const songWithLegacyVideoMeta: Song = {
      id: 'track_inapp_1',
      title: 'Munbe Vaa',
      artist: 'A. R. Rahman, Shreya Ghoshal',
      album: 'Sillunu Oru Kaadhal',
      durationMs: 265000,
      source: 'YOUTUBE',
      videoId: 'abc12345678',
      externalUrl: 'https://www.youtube.com/watch?v=abc12345678',
      createdAt: new Date().toISOString()
    };

    usePlayerStore.getState().playSong(songWithLegacyVideoMeta);

    // Must never activate external YouTube iframe mode or window.open
    expect(usePlayerStore.getState().activeAudioVideoId).toBeNull();
    expect(usePlayerStore.getState().isAudioStreamMode).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    // Let async backend audio resolution settle
    await new Promise((r) => setTimeout(r, 20));

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/search/resolve-audio?songId=track_inapp_1')
    );
    expect(usePlayerStore.getState().activeAudioVideoId).toBeNull();
    expect(usePlayerStore.getState().isAudioStreamMode).toBe(false);
    expect(usePlayerStore.getState().currentSong?.uri).toBe('/api/songs/track_inapp_1/stream');
    expect(usePlayerStore.getState().playbackError).toBeNull();
  });

  it('supports volume, mute, playback speed clamping, shuffle, repeat modes, and duplicate-free queue actions in-app', () => {
    const s1: Song = {
      id: 's_1',
      title: 'Song One',
      artist: 'Artist A',
      album: 'Album A',
      durationMs: 210000,
      uri: '/api/songs/s_1/stream',
      source: 'LOCAL',
      createdAt: new Date().toISOString()
    };
    const s2: Song = {
      id: 's_2',
      title: 'Song Two',
      artist: 'Artist B',
      album: 'Album B',
      durationMs: 220000,
      uri: '/api/songs/s_2/stream',
      source: 'LOCAL',
      createdAt: new Date().toISOString()
    };

    const store = usePlayerStore.getState();
    store.setQueue([s1], 0);
    store.playNextInQueue(s2);
    store.addToQueue(s2); // duplicate prevented

    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual(['s_1', 's_2']);

    store.setVolume(0.6);
    expect(usePlayerStore.getState().volume).toBe(0.6);
    expect(usePlayerStore.getState().isMuted).toBe(false);

    store.toggleMute();
    expect(usePlayerStore.getState().isMuted).toBe(true);

    store.setPlaybackSpeed(2.5);
    expect(usePlayerStore.getState().playbackSpeed).toBe(2.0);
    store.setPlaybackSpeed(0.25);
    expect(usePlayerStore.getState().playbackSpeed).toBe(0.5);

    store.toggleRepeat();
    expect(usePlayerStore.getState().repeatMode).toBe('ALL');
    store.toggleRepeat();
    expect(usePlayerStore.getState().repeatMode).toBe('ONE');
    store.toggleRepeat();
    expect(usePlayerStore.getState().repeatMode).toBe('OFF');
  });

  it('surfaces a clean in-app playbackError when backend has no authorized audio stream', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ success: false })
    } as any);

    const unavailableTrack: Song = {
      id: 'unavail_1',
      title: 'Unavailable Stream',
      artist: 'Unknown',
      album: 'None',
      durationMs: 180000,
      externalUrl: 'https://open.spotify.com/track/xyz',
      source: 'SPOTIFY',
      createdAt: new Date().toISOString()
    };

    usePlayerStore.getState().playSong(unavailableTrack);
    await new Promise((r) => setTimeout(r, 20));

    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(usePlayerStore.getState().playbackError).toContain('No authorized audio stream');
    expect(openSpy).not.toHaveBeenCalled();
  });
});
