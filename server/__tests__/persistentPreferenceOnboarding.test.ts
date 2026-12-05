import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';
import { syncStore } from '../src/db/store';
import { JWT_SECRET } from '../src/middleware/auth';
import { RecommendationEngineService } from '../src/services/recommendation/recommendationEngine.service';
import { SupabasePreferencesService } from '../src/services/preferences/supabasePreferences.service';

describe('SyncWave — Persistent Preference Onboarding & Supabase Storage (Scenarios 1–10)', () => {
  const userUUID = '11111111-2222-3333-4444-555555555555';
  const makeToken = (nonce: number) =>
    jwt.sign({ userId: userUUID, email: 'persist@syncwave.app', jti: `pref_${nonce}_${Date.now()}` }, JWT_SECRET);
  let token = '';

  const originalEnvUrl = process.env.SUPABASE_URL;
  const originalEnvKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalFetch = globalThis.fetch;

  let supabaseRows = new Map<string, any>();

  beforeEach(() => {
    vi.restoreAllMocks();
    supabaseRows = new Map<string, any>();
    token = makeToken(Math.random());
    (syncStore as any).userPreferences.delete(userUUID);
    syncStore.resetUserPreferences('guest_default_user');
    RecommendationEngineService.invalidateUserCache();

    process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/rest/v1/user_music_preferences')) {
        const method = (init?.method || 'GET').toUpperCase();
        if (method === 'GET') {
          const match = url.match(/user_id=eq\.([^&]+)/);
          const reqUid = match ? decodeURIComponent(match[1]) : '';
          const row = supabaseRows.get(reqUid);
          return new Response(JSON.stringify(row ? [row] : []), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (method === 'POST') {
          const body = JSON.parse(String(init?.body || '{}'));
          const existing = supabaseRows.get(body.user_id);
          const storedRow = {
            ...existing,
            ...body,
            created_at: existing?.created_at || new Date().toISOString()
          };
          supabaseRows.set(body.user_id, storedRow);
          return new Response(JSON.stringify([storedRow]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as any;
  });

  afterEach(() => {
    process.env.SUPABASE_URL = originalEnvUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnvKey;
    globalThis.fetch = originalFetch;
  });

  it('Scenario 1 & 10: brand new user reports onboardingCompleted=false, saves once via upsert, then never repeats on refresh/relogin/new device', async () => {
    // Clear any leftover local memory state before first check
    (syncStore as any).userPreferences.delete(userUUID);

    // Step 1: New user has onboardingCompleted=false
    const initialRes = await request(app)
      .get('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`);

    expect(initialRes.status).toBe(200);
    expect(initialRes.body.onboardingCompleted).toBe(false);
    expect(initialRes.body.preferences.preferredLanguages).toEqual([]);

    // Step 2: Complete onboarding via PUT (upserts single row into Supabase)
    const saveRes = await request(app)
      .put('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        preferredLanguages: ['Tamil', 'Hindi'],
        favouriteArtists: ['Anirudh Ravichander', 'Arijit Singh'],
        favouriteComposers: ['Anirudh Ravichander'],
        favouriteSingers: ['Arijit Singh'],
        hasCompletedOnboarding: true
      });

    expect(saveRes.status).toBe(200);
    expect(saveRes.body.storedInSupabase).toBe(true);
    expect(saveRes.body.onboardingCompleted).toBe(true);
    expect(supabaseRows.size).toBe(1);
    expect(supabaseRows.get(userUUID)?.onboarding_completed).toBe(true);

    // Step 3: Logout blacklists old token, does NOT reset Supabase preferences
    await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
    expect(supabaseRows.get(userUUID)?.onboarding_completed).toBe(true);

    // Step 4: Simulate server restart / login from another device (wipe in-memory cache + fresh login token)
    (syncStore as any).userPreferences.delete(userUUID);
    RecommendationEngineService.invalidateUserCache();
    const reloginToken = makeToken(2);

    // Existing user fetches preferences -> hydrated from Supabase cleanly
    const reloadRes = await request(app)
      .get('/api/users/me/preferences')
      .set('Authorization', `Bearer ${reloginToken}`);

    expect(reloadRes.status).toBe(200);
    expect(reloadRes.body.source).toBe('SUPABASE');
    expect(reloadRes.body.onboardingCompleted).toBe(true);
    expect(reloadRes.body.preferences.preferredLanguages).toEqual(['Tamil', 'Hindi']);
    expect(reloadRes.body.preferences.favouriteArtists).toEqual(['Anirudh Ravichander', 'Arijit Singh']);

    // Feed endpoint also hydrates from Supabase without requiring re-selection
    (syncStore as any).userPreferences.delete(userUUID);
    const feedRes = await request(app)
      .get('/api/recommendations')
      .set('Authorization', `Bearer ${reloginToken}`);

    expect(feedRes.status).toBe(200);
    expect(feedRes.body.data.requiresLanguageSelection).toBeUndefined();
    expect(feedRes.body.data.preferredLanguages).toEqual(['Tamil', 'Hindi']);
  });

  it('Scenario 5: updating preferences in Settings persists via upsert without wiping favorites or history', async () => {
    await SupabasePreferencesService.upsertUserPreferences(userUUID, {
      preferredLanguages: ['Tamil'],
      favouriteArtists: ['Harris Jayaraj'],
      hasCompletedOnboarding: true
    });
    syncStore.addFavorite(userUUID, 'track_vaaranam_aayiram_1');

    const updateRes = await request(app)
      .put('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        preferredLanguages: ['Telugu', 'English'],
        favouriteArtists: ['Devi Sri Prasad']
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.onboardingCompleted).toBe(true);
    expect(supabaseRows.get(userUUID)?.preferred_languages).toEqual(['Telugu', 'English']);
    expect(syncStore.getUserFavorites(userUUID)).toContain('track_vaaranam_aayiram_1');
  });

  it('Scenario 7: returns HTTP 503 transientError when Supabase fails so clients do NOT falsely trigger onboarding', async () => {
    (syncStore as any).userPreferences.delete(userUUID);
    globalThis.fetch = vi.fn(async () => new Response('Upstream DB timeout', { status: 503 })) as any;

    const res = await request(app)
      .get('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(503);
    expect(res.body.transientError).toBe(true);
    expect(res.body.success).toBe(false);
  });

  it('Scenario 8: guest mode never reads or overwrites authenticated user preferences in Supabase', async () => {
    await SupabasePreferencesService.upsertUserPreferences(userUUID, {
      preferredLanguages: ['Malayalam'],
      favouriteArtists: ['Sushin Shyam'],
      hasCompletedOnboarding: true
    });

    const guestGet = await request(app).get('/api/users/me/preferences');
    expect(guestGet.status).toBe(200);
    expect(guestGet.body.preferences.userId).toBe('guest_default_user');
    expect(supabaseRows.get(userUUID)?.preferred_languages).toEqual(['Malayalam']);
  });
});
