import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageBacking = new Map<string, string>();
const favoritesSet = new Set<string>();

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
    getAllSongs: vi.fn(async () => []),
    getAllPlaylists: vi.fn(async () => []),
    getAllMusicFolders: vi.fn(async () => []),
    getAllDownloadTasks: vi.fn(async () => []),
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

import { useRecommendationStore } from '../store/useRecommendationStore';
import { useLibraryStore } from '../store/useLibraryStore';

describe('Web — Personalized Behavior Recommendation Learning Signals', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    storageBacking.clear();
    favoritesSet.clear();
    storageBacking.set('syncwave_token', 'test_web_jwt');
    useRecommendationStore.getState().resetForLogout();
  });

  it('refreshes feed silently after toggling favorite without flashing loading indicator', async () => {
    const mockFeed = {
      greeting: 'Good Evening',
      timeOfDay: 'EVENING',
      contextTitle: 'Evening Mix',
      contextDescription: 'Personalized',
      preferredLanguages: ['Tamil'],
      madeForYou: [],
      dailyMixes: [],
      becauseYouListenedTo: { basedOn: 'Harris Jayaraj', tracks: [] },
      recentlyPlayed: [],
      trendingInLanguages: [],
      newReleases: [],
      continueListening: [],
      yourListeningMood: { mood: 'Romantic', reason: 'Matches your evening vibe', tracks: [] },
      recommendedForYou: [],
      basedOnListeningHistory: { basedOn: 'Harris Jayaraj', tracks: [] },
      favouriteMusicDirectors: [],
      favouriteSingers: [],
      discoverNewMusic: [],
      movieSoundtracks: [],
      languageSections: [],
      favouriteArtistPicks: [],
      timeBasedPicks: { contextName: 'Evening', description: 'Mix', tracks: [] },
      discoverNew: [],
    };

    const fetchSpy = vi.fn(async (url: string) => {
      if (url.startsWith('/api/favorites/')) {
        return { ok: true, json: async () => ({ success: true, isFavorite: true }) } as Response;
      }
      if (url.startsWith('/api/recommendations')) {
        return { ok: true, json: async () => ({ success: true, data: mockFeed }) } as Response;
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) } as Response;
    });
    vi.stubGlobal('fetch', fetchSpy);

    const added = await useLibraryStore.getState().toggleFavorite('track_vaaranam_aayiram_1');
    expect(added).toBe(true);

    // Allow microtasks for dynamic/silent refresh to flush
    await new Promise((r) => setTimeout(r, 20));

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/favorites/track_vaaranam_aayiram_1',
      expect.objectContaining({ method: 'POST' })
    );
    expect(
      fetchSpy.mock.calls.some(([u]) => typeof u === 'string' && u.startsWith('/api/recommendations'))
    ).toBe(true);
    expect(useRecommendationStore.getState().isLoading).toBe(false);
    expect(useRecommendationStore.getState().feed?.yourListeningMood?.mood).toBe('Romantic');
  });

  it('sends authenticated headers when logging listening events', async () => {
    const fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) } as Response));
    vi.stubGlobal('fetch', fetchSpy);

    await useRecommendationStore.getState().logListeningEvent({
      songId: 'track_roja_1',
      songTitle: 'Chinna Chinna Aasai',
      artistName: 'A.R. Rahman',
      language: 'Tamil',
      eventType: 'COMPLETE',
      durationPlayedSec: 210,
      totalDurationSec: 210,
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/listening-events',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test_web_jwt',
        }),
      })
    );
  });
});
