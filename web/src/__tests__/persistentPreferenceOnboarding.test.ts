import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageBacking = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => (storageBacking.has(key) ? storageBacking.get(key)! : null),
  setItem: (key: string, val: string) => storageBacking.set(key, String(val)),
  removeItem: (key: string) => storageBacking.delete(key),
  clear: () => storageBacking.clear(),
});

import { useRecommendationStore } from '../store/useRecommendationStore';

describe('Web — Persistent Preference Onboarding & Race Protection (Scenarios 1–10)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    storageBacking.clear();
    useRecommendationStore.getState().resetForLogout();
  });

  it('Scenario 8: Guest mode NEVER auto-opens onboarding even when recommendations return requiresLanguageSelection=true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/recommendations')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                requiresLanguageSelection: true,
                preferredLanguages: [],
                madeForYou: [],
                recommendedForYou: [],
                recentlyPlayed: [],
                trendingInLanguages: [],
                newReleases: [],
                continueListening: [],
                dailyMixes: [],
                becauseYouListenedTo: { basedOn: '', tracks: [] },
                basedOnListeningHistory: { basedOn: '', tracks: [] },
                favouriteMusicDirectors: [],
                favouriteSingers: [],
                discoverNewMusic: [],
                movieSoundtracks: [],
                languageSections: [],
                favouriteArtistPicks: [],
                timeBasedPicks: { contextName: '', description: '', tracks: [] },
                discoverNew: [],
              },
            }),
          } as Response;
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) } as Response;
      })
    );

    await useRecommendationStore.getState().fetchPreferences();
    await useRecommendationStore.getState().fetchFeed();

    expect(useRecommendationStore.getState().isOnboardingOpen).toBe(false);
  });

  it('Scenario 2, 3 & 9: Existing authenticated user restores saved preferences on reload/relogin and NEVER triggers onboarding', async () => {
    storageBacking.set('syncwave_token', 'valid_existing_user_jwt');
    storageBacking.set('syncwave_user', JSON.stringify({ id: 'u_existing_1', email: 'e@syncwave.app' }));

    const fetchSpy = vi.fn(async (url: string) => {
      if (url === '/api/users/me/preferences') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            onboardingCompleted: true,
            preferences: {
              userId: 'u_existing_1',
              preferredLanguages: ['Tamil', 'English'],
              favouriteArtists: ['A.R. Rahman'],
              favouriteComposers: ['A.R. Rahman'],
              favouriteSingers: [],
              favouriteGenres: ['Melody'],
              favouriteMovies: [],
              preferredMoods: ['Romantic'],
              hasCompletedOnboarding: true,
              onboardingCompleted: true,
              personalizationEnabled: true,
              historyEnabled: true,
              updatedAt: new Date().toISOString(),
            },
          }),
        } as Response;
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) } as Response;
    });
    vi.stubGlobal('fetch', fetchSpy);

    // Concurrent calls should deduplicate into one single preference request
    await Promise.all([
      useRecommendationStore.getState().fetchPreferences(),
      useRecommendationStore.getState().fetchPreferences(),
    ]);

    const prefCalls = fetchSpy.mock.calls.filter(([u]) => u === '/api/users/me/preferences');
    expect(prefCalls.length).toBe(1);

    const state = useRecommendationStore.getState();
    expect(state.hasCompletedOnboarding).toBe(true);
    expect(state.isOnboardingOpen).toBe(false);
    expect(state.preferences?.preferredLanguages).toEqual(['Tamil', 'English']);
  });

  it('Scenario 1 & 10: Authenticated new user with onboardingCompleted=false sees onboarding once, saves, and closes cleanly', async () => {
    storageBacking.set('syncwave_token', 'valid_new_user_jwt');
    storageBacking.set('syncwave_user', JSON.stringify({ id: 'u_new_1', email: 'n@syncwave.app' }));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/users/me/preferences' && (!init?.method || init.method === 'GET')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              onboardingCompleted: false,
              preferences: {
                userId: 'u_new_1',
                preferredLanguages: [],
                favouriteArtists: [],
                favouriteComposers: [],
                favouriteGenres: [],
                favouriteMovies: [],
                hasCompletedOnboarding: false,
                onboardingCompleted: false,
                personalizationEnabled: true,
                historyEnabled: true,
                updatedAt: new Date().toISOString(),
              },
            }),
          } as Response;
        }
        if (url === '/api/users/me/preferences' && init?.method === 'PUT') {
          return {
            ok: true,
            json: async () => ({
              success: true,
              onboardingCompleted: true,
              preferences: {
                userId: 'u_new_1',
                preferredLanguages: ['Tamil'],
                favouriteArtists: ['Anirudh Ravichander'],
                favouriteComposers: ['Anirudh Ravichander'],
                favouriteGenres: [],
                favouriteMovies: [],
                hasCompletedOnboarding: true,
                onboardingCompleted: true,
                personalizationEnabled: true,
                historyEnabled: true,
                updatedAt: new Date().toISOString(),
              },
            }),
          } as Response;
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) } as Response;
      })
    );

    await useRecommendationStore.getState().fetchPreferences();
    expect(useRecommendationStore.getState().isOnboardingOpen).toBe(true);
    expect(useRecommendationStore.getState().hasCompletedOnboarding).toBe(false);

    await useRecommendationStore.getState().updatePreferences({
      preferredLanguages: ['Tamil'],
      favouriteArtists: ['Anirudh Ravichander'],
      hasCompletedOnboarding: true,
    });

    expect(useRecommendationStore.getState().hasCompletedOnboarding).toBe(true);
    expect(useRecommendationStore.getState().isOnboardingOpen).toBe(false);
  });

  it('Scenario 7: Temporary DB/network failure (503) does NOT falsely open onboarding', async () => {
    storageBacking.set('syncwave_token', 'valid_retry_jwt');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/users/me/preferences') {
          return { ok: false, status: 503, json: async () => ({ success: false }) } as Response;
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) } as Response;
      })
    );

    await useRecommendationStore.getState().fetchPreferences();

    const state = useRecommendationStore.getState();
    expect(state.preferencesLoadFailed).toBe(true);
    expect(state.isOnboardingOpen).toBe(false);
  });
});
