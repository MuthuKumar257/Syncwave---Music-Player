import { describe, it, expect, beforeEach, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recommendationApi } from '../api/recommendationApi';
import { useRecommendationStore } from '../store/useRecommendationStore';

describe('Mobile — Persistent Preference Onboarding & Outage Protection (Scenarios 1–10)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await AsyncStorage.clear();
    useRecommendationStore.setState({
      feed: null,
      preferences: null,
      hasCompletedOnboarding: false,
      isCheckingPreferences: false,
      preferencesError: null,
      selectedLanguages: [],
      selectedDirectors: [],
      selectedSingers: [],
      selectedGenres: [],
      selectedMoods: [],
    });
  });

  it('Scenario 2, 3, 6 & 9: restores saved Supabase preferences on app reopen/re-login/new device without reopening onboarding', async () => {
    await AsyncStorage.setItem('syncwave_auth_token', 'mobile_jwt_existing');
    await AsyncStorage.setItem('syncwave_user_id', 'user_mobile_existing_1');

    const getPrefsSpy = vi.spyOn(recommendationApi, 'getUserPreferences').mockResolvedValue({
      userId: 'user_mobile_existing_1',
      preferredLanguages: ['Tamil', 'Malayalam'],
      favouriteArtists: ['Harris Jayaraj'],
      favouriteComposers: ['Harris Jayaraj'],
      favouriteSingers: ['Sid Sriram'],
      favouriteGenres: ['Melody'],
      favouriteMovies: [],
      preferredMoods: ['Romantic'],
      hasCompletedOnboarding: true,
      onboardingCompleted: true,
      personalizationEnabled: true,
      historyEnabled: true,
    } as any);
    vi.spyOn(recommendationApi, 'getPersonalizedFeed').mockResolvedValue({
      greeting: 'Welcome',
      timeOfDay: 'EVENING',
      contextTitle: 'Evening',
      contextDescription: 'Mix',
      preferredLanguages: ['Tamil', 'Malayalam'],
      recommendedForYou: [],
      recentlyPlayed: [],
      trendingInLanguages: [],
      newReleases: [],
      continueListening: [],
      basedOnListeningHistory: { basedOn: '', tracks: [] },
      favouriteMusicDirectors: [],
      favouriteSingers: [],
      discoverNewMusic: [],
      movieSoundtracks: [],
    } as any);
    vi.spyOn(recommendationApi, 'getBaseFeed').mockResolvedValue({
      recommended: [],
      trending: [],
      recentlyAdded: [],
      popularSongs: [],
      allAvailable: [],
    });

    await Promise.all([
      useRecommendationStore.getState().initialize(),
      useRecommendationStore.getState().initialize(),
    ]);

    // Single-flight deduplication ensures only one preferences fetch fires
    expect(getPrefsSpy).toHaveBeenCalledTimes(1);
    const state = useRecommendationStore.getState();
    expect(state.hasCompletedOnboarding).toBe(true);
    expect(state.selectedLanguages).toEqual(['Tamil', 'Malayalam']);
    expect(state.selectedDirectors).toEqual(['Harris Jayaraj']);
    expect(state.selectedSingers).toEqual(['Sid Sriram']);
    expect(state.preferencesError).toBeNull();
  });

  it('Scenario 7: Temporary DB/network error sets preferencesError and never forces onboarding over completed state', async () => {
    await AsyncStorage.setItem('syncwave_auth_token', 'mobile_jwt_offline');
    await AsyncStorage.setItem('syncwave_user_id', 'user_mobile_offline_1');
    useRecommendationStore.setState({ hasCompletedOnboarding: true, selectedLanguages: ['Tamil'] });

    vi.spyOn(recommendationApi, 'getUserPreferences').mockRejectedValue(new Error('503 Service Unavailable'));
    vi.spyOn(recommendationApi, 'getPersonalizedFeed').mockResolvedValue({} as any);
    vi.spyOn(recommendationApi, 'getBaseFeed').mockResolvedValue({
      recommended: [],
      trending: [],
      recentlyAdded: [],
      popularSongs: [],
      allAvailable: [],
    });

    await useRecommendationStore.getState().initialize();

    const state = useRecommendationStore.getState();
    expect(state.preferencesError).toBeTruthy();
    expect(state.hasCompletedOnboarding).toBe(true);
    expect(state.isCheckingPreferences).toBe(false);
  });

  it('Scenario 1 & 10: Brand-new authenticated user without completed onboarding keeps hasCompletedOnboarding=false and saves cleanly', async () => {
    await AsyncStorage.setItem('syncwave_auth_token', 'mobile_jwt_new');
    await AsyncStorage.setItem('syncwave_user_id', 'user_mobile_new_1');

    vi.spyOn(recommendationApi, 'getUserPreferences').mockResolvedValue({
      userId: 'user_mobile_new_1',
      preferredLanguages: [],
      favouriteArtists: [],
      favouriteComposers: [],
      favouriteSingers: [],
      favouriteGenres: [],
      favouriteMovies: [],
      preferredMoods: [],
      hasCompletedOnboarding: false,
      onboardingCompleted: false,
      personalizationEnabled: true,
      historyEnabled: true,
    } as any);
    vi.spyOn(recommendationApi, 'getPersonalizedFeed').mockResolvedValue({
      requiresLanguageSelection: true,
      preferredLanguages: [],
    } as any);
    vi.spyOn(recommendationApi, 'getBaseFeed').mockResolvedValue({
      recommended: [],
      trending: [],
      recentlyAdded: [],
      popularSongs: [],
      allAvailable: [],
    });
    const updateSpy = vi.spyOn(recommendationApi, 'updateUserPreferences').mockResolvedValue({} as any);

    await useRecommendationStore.getState().initialize();
    expect(useRecommendationStore.getState().hasCompletedOnboarding).toBe(false);
    expect(useRecommendationStore.getState().preferencesError).toBeNull();

    useRecommendationStore.setState({ selectedLanguages: ['Telugu'], selectedDirectors: ['Devi Sri Prasad'] });
    await useRecommendationStore.getState().savePreferences();

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        preferredLanguages: ['Telugu'],
        favouriteComposers: ['Devi Sri Prasad'],
        hasCompletedOnboarding: true,
      })
    );
    expect(useRecommendationStore.getState().hasCompletedOnboarding).toBe(true);
  });
});
