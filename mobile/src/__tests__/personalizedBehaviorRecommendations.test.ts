import { describe, it, expect, beforeEach, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { recommendationApi } from '../api/recommendationApi';
import { useLibraryStore } from '../store/useLibraryStore';
import { useRecommendationStore } from '../store/useRecommendationStore';

describe('Mobile — Personalized Behavior Recommendation Learning Signals', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await AsyncStorage.clear();
    useLibraryStore.setState({
      currentUserId: 'mobile_behav_user_1',
      favorites: [],
      favoriteTracks: [],
      playlists: [],
    });
    useRecommendationStore.setState({
      feed: null,
      isLoadingFeed: false,
      selectedLanguages: ['Tamil'],
    });
  });

  it('triggers silent personalized feed refresh on toggleFavorite without showing loading spinner', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: { success: true, isFavorite: true },
    } as any);

    const mockFeed = {
      greeting: 'Hello',
      timeOfDay: 'EVENING' as const,
      contextTitle: 'Evening Vibes',
      contextDescription: 'Curated',
      preferredLanguages: ['Tamil'],
      madeForYou: [],
      recentlyPlayed: [],
      trendingInLanguages: [],
      newReleases: [],
      continueListening: [],
      yourListeningMood: { mood: 'Happy', reason: 'Upbeat listening match', tracks: [] },
      recommendedForYou: [],
      basedOnListeningHistory: { basedOn: 'Anirudh', tracks: [] },
      favouriteMusicDirectors: [],
      favouriteSingers: [],
      discoverNewMusic: [],
      movieSoundtracks: [],
    };
    const getFeedSpy = vi
      .spyOn(recommendationApi, 'getPersonalizedFeed')
      .mockResolvedValue(mockFeed as any);

    const isFav = await useLibraryStore.getState().toggleFavorite({
      id: 'track_leo_1',
      title: 'Naa Ready',
      artist: 'Anirudh Ravichander',
      durationMs: 240000,
      sourcePlatform: 'YOUTUBE',
      sourceUrl: '',
      isPlayableDirectly: true,
      language: 'Tamil',
    });

    expect(isFav).toBe(true);
    await new Promise((r) => setTimeout(r, 20));

    expect(postSpy).toHaveBeenCalledWith(
      '/api/favorites/track_leo_1',
      expect.objectContaining({ action: 'ADD' })
    );
    expect(getFeedSpy).toHaveBeenCalled();
    expect(useRecommendationStore.getState().isLoadingFeed).toBe(false);
    expect(useRecommendationStore.getState().feed?.yourListeningMood?.mood).toBe('Happy');
  });
});
