import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';
import { syncStore } from '../src/db/store';
import { JWT_SECRET } from '../src/middleware/auth';
import { RecommendationEngineService } from '../src/services/recommendation/recommendationEngine.service';
import { SupabaseHistoryService } from '../src/services/history/supabaseHistory.service';

describe('SyncWave — Personalized Behavior Recommendation Engine (Multi-User)', () => {
  const userA = 'behav_user_tamil_a';
  const userB = 'behav_user_telugu_b';
  const userC = 'behav_user_restart_c';

  const tokenA = jwt.sign({ userId: userA, email: 'usera@syncwave.app' }, JWT_SECRET);
  const tokenB = jwt.sign({ userId: userB, email: 'userb@syncwave.app' }, JWT_SECRET);
  const tokenC = jwt.sign({ userId: userC, email: 'userc@syncwave.app' }, JWT_SECRET);

  beforeEach(() => {
    vi.restoreAllMocks();
    syncStore.resetUserPreferences(userA);
    syncStore.resetUserPreferences(userB);
    syncStore.resetUserPreferences(userC);
    RecommendationEngineService.invalidateUserCache();
  });

  it('produces completely distinct recommendations for User A (Tamil/Anirudh) vs User B (Telugu/DSP)', async () => {
    syncStore.updateUserPreferences(userA, {
      preferredLanguages: ['Tamil'],
      favouriteArtists: ['Anirudh Ravichander'],
      favouriteComposers: ['Anirudh Ravichander'],
      hasCompletedOnboarding: true,
    });
    syncStore.updateUserPreferences(userB, {
      preferredLanguages: ['Telugu'],
      favouriteArtists: ['Devi Sri Prasad'],
      favouriteComposers: ['Devi Sri Prasad'],
      hasCompletedOnboarding: true,
    });

    // User A completes and replays Tamil Energetic/Motivation track from Leo
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_leo_1',
        songName: 'Naa Ready',
        movieOrAlbum: 'Leo',
        musicDirector: 'Anirudh Ravichander',
        singers: ['Vijay', 'Anirudh Ravichander'],
        language: 'Tamil',
        playCount: 2,
        replayCount: 2,
        completed: true,
        totalListeningDurationMs: 240000,
      });

    // User B completes and likes Telugu Romantic track from Pushpa / Ala Vaikunthapurramuloo
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        songId: 'track_pushpa__the_rise_1',
        songName: 'Srivalli',
        movieOrAlbum: 'Pushpa: The Rise',
        musicDirector: 'Devi Sri Prasad',
        singers: ['Sid Sriram'],
        language: 'Telugu',
        playCount: 2,
        replayCount: 1,
        completed: true,
        isFavorite: true,
        totalListeningDurationMs: 220000,
      });

    const [resA, resB] = await Promise.all([
      request(app).get('/api/recommendations').set('Authorization', `Bearer ${tokenA}`),
      request(app).get('/api/recommendations').set('Authorization', `Bearer ${tokenB}`),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    const feedA = resA.body.data;
    const feedB = resB.body.data;

    // Strict language boundaries for both users
    expect(feedA.madeForYou.every((t: any) => (t.language || '').toLowerCase() === 'tamil')).toBe(true);
    expect(feedB.madeForYou.every((t: any) => (t.language || '').toLowerCase() === 'telugu')).toBe(true);

    // Zero overlap between Tamil and Telugu madeForYou / similarSongs / discoverNewMusic
    const idsA = new Set(feedA.madeForYou.map((t: any) => t.id));
    const idsB = new Set(feedB.madeForYou.map((t: any) => t.id));
    expect(feedB.madeForYou.some((t: any) => idsA.has(t.id))).toBe(false);
    expect(feedA.madeForYou.some((t: any) => idsB.has(t.id))).toBe(false);

    // Distinct Your Listening Mood profiles
    expect(feedA.yourListeningMood).toBeDefined();
    expect(feedB.yourListeningMood).toBeDefined();
    expect(feedA.yourListeningMood.tracks.length).toBeGreaterThan(0);
    expect(feedB.yourListeningMood.tracks.length).toBeGreaterThan(0);
    expect(feedA.yourListeningMood.mood).not.toBe(feedB.yourListeningMood.mood);
  });

  it('weights completed/replayed songs above accidental short plays and excludes heavily skipped songs', async () => {
    syncStore.updateUserPreferences(userA, {
      preferredLanguages: ['Tamil'],
      hasCompletedOnboarding: true,
    });

    // Accidental short play (<15s, not completed)
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_roja_1',
        songName: 'Chinna Chinna Aasai',
        movieOrAlbum: 'Roja',
        musicDirector: 'A.R. Rahman',
        singers: ['Minmini'],
        language: 'Tamil',
        playCount: 1,
        totalListeningDurationMs: 8000,
      });

    // Heavily skipped song (3 skips, 0 completions)
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_leo_2',
        songName: 'Badass',
        movieOrAlbum: 'Leo',
        musicDirector: 'Anirudh Ravichander',
        singers: ['Anirudh Ravichander'],
        language: 'Tamil',
        skipCount: 3,
      });

    // Completed & replayed song from Vaaranam Aayiram
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_vaaranam_aayiram_1',
        songName: 'Nenjukkul Peidhidum',
        movieOrAlbum: 'Vaaranam Aayiram',
        musicDirector: 'Harris Jayaraj',
        singers: ['Hariharan'],
        language: 'Tamil',
        playCount: 2,
        replayCount: 2,
        completed: true,
        isFavorite: true,
        totalListeningDurationMs: 260000,
      });

    const res = await request(app).get('/api/recommendations').set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    const feed = res.body.data;

    // Heavily skipped track excluded from personalized discovery / similar / mood / becauseYouListenedTo
    expect(feed.similarSongs.some((t: any) => t.id === 'track_leo_2')).toBe(false);
    expect(feed.discoverNewMusic.some((t: any) => t.id === 'track_leo_2')).toBe(false);
    expect(feed.yourListeningMood.tracks.some((t: any) => t.id === 'track_leo_2')).toBe(false);
    expect(feed.becauseYouListenedTo.tracks.some((t: any) => t.id === 'track_leo_2')).toBe(false);

    // Completed Vaaranam Aayiram track scores above short accidental Roja track in Made for You
    const vaaranamIdx = feed.madeForYou.findIndex((t: any) => t.id === 'track_vaaranam_aayiram_1');
    const rojaIdx = feed.madeForYou.findIndex((t: any) => t.id === 'track_roja_1');
    expect(vaaranamIdx).toBeGreaterThanOrEqual(0);
    if (rojaIdx >= 0) {
      expect(vaaranamIdx).toBeLessThan(rojaIdx);
    }
  });

  it('tracks Continue Listening for unfinished tracks and removes them once completed, while prioritizing fresh artist picks', async () => {
    syncStore.updateUserPreferences(userA, {
      preferredLanguages: ['Tamil'],
      favouriteArtists: ['Harris Jayaraj'],
      favouriteComposers: ['Harris Jayaraj'],
      hasCompletedOnboarding: true,
    });

    // Unfinished track (>15s listened, 0 completions, 0 skips)
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_vaaranam_aayiram_2',
        songName: 'Mundhinam Paarthenae',
        movieOrAlbum: 'Vaaranam Aayiram',
        musicDirector: 'Harris Jayaraj',
        singers: ['Naresh Iyer'],
        language: 'Tamil',
        playCount: 1,
        totalListeningDurationMs: 45000,
      });

    // Heavily played track by favourite artist
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_vaaranam_aayiram_1',
        songName: 'Nenjukkul Peidhidum',
        movieOrAlbum: 'Vaaranam Aayiram',
        musicDirector: 'Harris Jayaraj',
        singers: ['Hariharan'],
        language: 'Tamil',
        playCount: 5,
        replayCount: 3,
        completedCount: 5,
        totalListeningDurationMs: 600000,
      });

    const firstRes = await request(app).get('/api/recommendations').set('Authorization', `Bearer ${tokenA}`);
    expect(firstRes.status).toBe(200);
    const firstFeed = firstRes.body.data;

    // Unfinished track appears in Continue Listening; completed track does not
    expect(firstFeed.continueListening.some((t: any) => t.id === 'track_vaaranam_aayiram_2')).toBe(true);
    expect(firstFeed.continueListening.some((t: any) => t.id === 'track_vaaranam_aayiram_1')).toBe(false);

    // Your Favourite Artists prioritizes NEW / LESS PLAYED songs ahead of 5-time replayed track
    const favArtistIds = firstFeed.basedOnFavouriteArtists.map((t: any) => t.id);
    expect(new Set(favArtistIds).size).toBe(favArtistIds.length);
    const heavilyPlayedPos = favArtistIds.indexOf('track_vaaranam_aayiram_1');
    const unplayedIdx = favArtistIds.findIndex(
      (id: string) => id !== 'track_vaaranam_aayiram_1' && id !== 'track_vaaranam_aayiram_2'
    );
    if (heavilyPlayedPos >= 0 && unplayedIdx >= 0) {
      expect(unplayedIdx).toBeLessThan(heavilyPlayedPos);
    }

    // Complete Mundhinam Paarthenae -> cache auto-invalidates and removes it from Continue Listening
    await request(app)
      .post('/api/recommendations/listening-stat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songId: 'track_vaaranam_aayiram_2',
        songName: 'Mundhinam Paarthenae',
        completed: true,
        totalListeningDurationMs: 210000,
      });

    const secondRes = await request(app).get('/api/recommendations').set('Authorization', `Bearer ${tokenA}`);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.continueListening.some((t: any) => t.id === 'track_vaaranam_aayiram_2')).toBe(false);
  });

  it('prevents duplicate songs within every section and rotates recommendations cleanly across pull-to-refresh seeds', async () => {
    syncStore.updateUserPreferences(userA, {
      preferredLanguages: ['Tamil', 'Hindi'],
      hasCompletedOnboarding: true,
    });

    await request(app)
      .post('/api/favorites/track_aashiqui_2_1')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'ADD' });

    const r1 = await request(app)
      .get('/api/recommendations?seed=refresh_alpha')
      .set('Authorization', `Bearer ${tokenA}`);
    const r2 = await request(app)
      .get('/api/recommendations?seed=refresh_beta')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const d1 = r1.body.data;
    const d2 = r2.body.data;

    for (const section of [
      d1.madeForYou,
      d1.becauseYouListenedTo?.tracks || [],
      d1.basedOnFavouriteArtists,
      d1.similarSongs,
      d1.discoverNewMusic,
      d1.continueListening,
      d1.yourListeningMood?.tracks || [],
    ]) {
      const ids = section.map((t: any) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
    }

    // Discover New Music rotates ordering between distinct refresh seeds
    const disc1 = d1.discoverNewMusic.map((t: any) => t.id).join(',');
    const disc2 = d2.discoverNewMusic.map((t: any) => t.id).join(',');
    expect(disc1).not.toBe(disc2);
  });

  it('hydrates behavior stats and Continue Listening from Supabase play_history & listening_events even when in-memory stats are empty', async () => {
    syncStore.updateUserPreferences(userC, {
      preferredLanguages: ['Tamil'],
      hasCompletedOnboarding: true,
    });

    // Empty in-memory stats (simulates cold boot / server restart)
    vi.spyOn(syncStore, 'getUserSongStats').mockReturnValue([]);

    vi.spyOn(SupabaseHistoryService, 'getUserPlayHistory').mockResolvedValue({
      source: 'SUPABASE',
      history: [
        {
          id: 1,
          userId: userC,
          songId: 'track_vaaranam_aayiram_1',
          songTitle: 'Nenjukkul Peidhidum',
          artistName: 'Harris Jayaraj',
          playedAt: new Date(Date.now() - 60000).toISOString(),
          durationListenedMs: 250000,
          completed: true,
          clientPlatform: 'WEB',
        },
        {
          id: 2,
          userId: userC,
          songId: 'track_roja_2',
          songTitle: 'Kaadhal Rojave',
          artistName: 'A.R. Rahman',
          playedAt: new Date().toISOString(),
          durationListenedMs: 55000,
          completed: false,
          clientPlatform: 'ANDROID',
        },
      ],
    });

    vi.spyOn(SupabaseHistoryService, 'getUserListeningEvents').mockResolvedValue([
      {
        id: 10,
        userId: userC,
        songId: 'track_vaaranam_aayiram_1',
        songTitle: 'Nenjukkul Peidhidum',
        artistName: 'Harris Jayaraj',
        language: 'Tamil',
        eventType: 'REPLAY',
        durationPlayedSec: 250,
        totalDurationSec: 260,
        clientPlatform: 'WEB',
        timestamp: new Date(Date.now() - 50000).toISOString(),
      },
    ]);

    const feed = await RecommendationEngineService.getPersonalizedFeed(userC);
    expect(feed.continueListening.some((t) => t.id === 'track_roja_2')).toBe(true);
    expect(feed.continueListening.some((t) => t.id === 'track_vaaranam_aayiram_1')).toBe(false);
    expect(feed.becauseYouListenedTo.tracks.length).toBeGreaterThan(0);
    expect(feed.yourListeningMood?.tracks.length).toBeGreaterThan(0);
  });
});
