import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';
import { syncStore } from '../src/db/store';
import { JWT_SECRET } from '../src/middleware/auth';
import { RecommendationEngineService } from '../src/services/recommendation/recommendationEngine.service';

function makeToken(userId: string, email: string): string {
  return jwt.sign({ userId, email }, JWT_SECRET, { expiresIn: '1h' });
}

describe('SyncWave – Permanent Duplicate-Free Recommendations, Cycle Queue & Exhaustion Suite (Backend)', () => {
  const ts = Date.now();
  const userMain = `user_nodup_main_${ts}`;
  const userSmallLib = `user_nodup_small_${ts}`;
  const userMultiArtist = `user_nodup_multi_${ts}`;

  const tokenMain = makeToken(userMain, 'nodup_main@syncwave.app');
  const tokenSmallLib = makeToken(userSmallLib, 'nodup_small@syncwave.app');
  const tokenMultiArtist = makeToken(userMultiArtist, 'nodup_multi@syncwave.app');

  beforeEach(() => {
    syncStore.resetUserPreferences(userMain);
    syncStore.clearUserPlayHistory(userMain);
    syncStore.updateUserPreferences(userMain, {
      preferredLanguages: ['Tamil'],
      favouriteArtists: ['Anirudh Ravichander', 'Hariharan'],
      favouriteComposers: ['Harris Jayaraj', 'A. R. Rahman'],
      hasCompletedOnboarding: true
    });

    // Marathi currently has 4 curated tracks in the catalog (small library test)
    syncStore.resetUserPreferences(userSmallLib);
    syncStore.clearUserPlayHistory(userSmallLib);
    syncStore.updateUserPreferences(userSmallLib, {
      preferredLanguages: ['Marathi'],
      favouriteComposers: ['Ajay-Atul'],
      hasCompletedOnboarding: true
    });

    syncStore.resetUserPreferences(userMultiArtist);
    syncStore.clearUserPlayHistory(userMultiArtist);
    syncStore.updateUserPreferences(userMultiArtist, {
      preferredLanguages: ['Tamil', 'Hindi', 'Telugu'],
      favouriteArtists: ['Arijit Singh', 'Sid Sriram', 'Anirudh Ravichander'],
      favouriteComposers: ['Pritam', 'A. R. Rahman', 'M. M. Keeravani'],
      hasCompletedOnboarding: true
    });

    RecommendationEngineService.invalidateUserCache();
  });

  it('1. Recommendations contain zero duplicate IDs or canonical title duplicates across sections', async () => {
    const res = await request(app)
      .get('/api/recommendations')
      .set('Authorization', `Bearer ${tokenMain}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    const assertUnique = (tracks: any[], label: string) => {
      const seenIds = new Set<string>();
      const seenVids = new Set<string>();
      for (const t of tracks) {
        expect(seenIds.has(t.id), `Duplicate ID ${t.id} in ${label}`).toBe(false);
        seenIds.add(t.id);
        if (t.videoId) {
          expect(seenVids.has(t.videoId), `Duplicate videoId ${t.videoId} in ${label}`).toBe(false);
          seenVids.add(t.videoId);
        }
      }
    };

    assertUnique(data.madeForYou, 'madeForYou');
    assertUnique(data.trendingInLanguages, 'trendingInLanguages');
    assertUnique(data.popularSongs, 'popularSongs');
    assertUnique(data.similarSongs, 'similarSongs');
    assertUnique(data.discoverNewMusic, 'discoverNewMusic');
    assertUnique(data.songsYouMayLike, 'songsYouMayLike');

    // En Kannu Kulla and En Kannukulla must not appear together as duplicate tracks
    const allMadeForYouTitles = data.madeForYou.map((t: any) =>
      String(t.title).toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    const kannuCount = allMadeForYouTitles.filter((t: string) => t === 'enkannukulla').length;
    expect(kannuCount).toBeLessThanOrEqual(1);

    // songsYouMayLike does not repeat madeForYou tracks when unfeatured tracks exist
    const madeIds = new Set(data.madeForYou.map((t: any) => t.id));
    const overlap = data.songsYouMayLike.filter((t: any) => madeIds.has(t.id));
    expect(overlap.length).toBe(0);
  });

  it('2. Playback history deduplicates start-of-play and completion events into one record and excludes played tracks from subsequent auto-queue', async () => {
    const firstBatchRes = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send({ songId: 'track_vaaranam_aayiram_1', language: 'Tamil', limit: 5 });

    expect(firstBatchRes.status).toBe(200);
    const firstTracks = firstBatchRes.body.tracks;
    expect(firstTracks.length).toBe(5);

    const playedTrack = firstTracks[0];

    // Simulate 5s start-of-play followed by completion event
    await request(app)
      .post('/api/history')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send({
        songId: playedTrack.id,
        songTitle: playedTrack.title,
        artistName: playedTrack.artist,
        language: playedTrack.language,
        durationListenedMs: 6000,
        completed: false,
        clientPlatform: 'WEB'
      });

    await request(app)
      .post('/api/history')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send({
        songId: playedTrack.id,
        songTitle: playedTrack.title,
        artistName: playedTrack.artist,
        language: playedTrack.language,
        durationListenedMs: 220000,
        completed: true,
        clientPlatform: 'WEB'
      });

    // Only ONE merged history entry should exist for that play
    const historyRes = await request(app)
      .get('/api/history')
      .set('Authorization', `Bearer ${tokenMain}`);
    const matchingEntries = historyRes.body.data.filter((h: any) => h.songId === playedTrack.id);
    expect(matchingEntries.length).toBe(1);
    expect(matchingEntries[0].completed).toBe(true);
    expect(matchingEntries[0].durationListenedMs).toBe(220000);

    // Calling auto-queue again must exclude already-played track even without excludeIds
    const secondBatchRes = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send({ songId: 'track_vaaranam_aayiram_1', language: 'Tamil', limit: 25 });

    expect(secondBatchRes.status).toBe(200);
    const secondIds = secondBatchRes.body.tracks.map((t: any) => t.id);
    expect(secondIds).not.toContain(playedTrack.id);
    expect(secondIds).not.toContain('track_vaaranam_aayiram_1');
  });

  it('3. Small library (Marathi = 4 songs) never pads queue to 20 entries by repeating songs, reports exhaustion, and resets only cleanly on request', async () => {
    // Play song 1 of 4
    const res1 = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenSmallLib}`)
      .send({ songId: 'track_sairat_1', language: 'Marathi', limit: 20 });

    expect(res1.status).toBe(200);
    expect(res1.body.libraryExhausted).toBe(false);
    // Should only return the 3 remaining unique tracks, NOT 20 repeated entries
    expect(res1.body.tracks.length).toBe(3);
    const uniqueIds = new Set(res1.body.tracks.map((t: any) => t.id));
    expect(uniqueIds.size).toBe(3);
    expect(uniqueIds.has('track_sairat_1')).toBe(false);

    // Simulate playing all remaining 3 tracks
    for (const tr of res1.body.tracks) {
      await request(app)
        .post('/api/history')
        .set('Authorization', `Bearer ${tokenSmallLib}`)
        .send({
          songId: tr.id,
          songTitle: tr.title,
          artistName: tr.artist,
          language: 'Marathi',
          durationListenedMs: 180000,
          completed: true,
          clientPlatform: 'WEB'
        });
    }

    // Requesting auto-queue now reports exhaustion instead of repeating played songs
    const exhaustedRes = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenSmallLib}`)
      .send({ songId: 'track_sairat_1', language: 'Marathi', limit: 20 });

    expect(exhaustedRes.status).toBe(200);
    expect(exhaustedRes.body.tracks).toEqual([]);
    expect(exhaustedRes.body.libraryExhausted).toBe(true);
    expect(exhaustedRes.body.message).toMatch(/cycle|eligible/i);

    // Explicit cycle reset allows a fresh shuffled cycle without duplicating within the batch
    const resetRes = await request(app)
      .post('/api/recommendations/auto-queue/reset-cycle')
      .set('Authorization', `Bearer ${tokenSmallLib}`)
      .send({ keepSongIds: ['track_sairat_1'] });
    expect(resetRes.status).toBe(200);

    // After resetting cycle + clearing history for fresh cycle via allowCycleReset
    const freshRes = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenSmallLib}`)
      .send({ songId: 'track_sairat_1', language: 'Marathi', limit: 20, allowCycleReset: true, isShuffle: true });

    expect(freshRes.status).toBe(200);
    expect(freshRes.body.tracks.length).toBe(3);
    expect(freshRes.body.cycleReset).toBe(true);
    expect(new Set(freshRes.body.tracks.map((t: any) => t.id)).size).toBe(3);
  });

  it('4. Multi-language & multi-artist queue prevents consecutive artist/album repetition and deduplicates concurrent requests', async () => {
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/recommendations/auto-queue')
        .set('Authorization', `Bearer ${tokenMultiArtist}`)
        .send({ songId: 'track_leo_1', limit: 15, isShuffle: true }),
      request(app)
        .post('/api/recommendations/auto-queue')
        .set('Authorization', `Bearer ${tokenMultiArtist}`)
        .send({ songId: 'track_leo_1', limit: 15, isShuffle: true })
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.tracks.length).toBeGreaterThan(5);
    // Concurrent identical requests share in-flight result cleanly
    expect(r1.body.tracks.map((t: any) => t.id)).toEqual(r2.body.tracks.map((t: any) => t.id));

    // Check no two consecutive tracks share same composer when multiple composers are present
    const tracks = r1.body.tracks;
    for (let i = 1; i < tracks.length; i++) {
      expect(tracks[i].composer || tracks[i].artist).not.toBe(
        tracks[i - 1].composer || tracks[i - 1].artist
      );
    }
  });

  it('5. Persisted playback session saves and restores current song, queue, position, and shuffle state across restart', async () => {
    const payload = {
      currentSong: { id: 'track_leo_1', title: 'Badass', artist: 'Anirudh Ravichander' },
      queue: [
        { id: 'track_leo_1', title: 'Badass', artist: 'Anirudh Ravichander' },
        { id: 'track_roja_1', title: 'Chinna Chinna Aasai', artist: 'A. R. Rahman' }
      ],
      queueIndex: 0,
      playbackPositionSec: 94.5,
      isShuffle: true,
      repeatMode: 'OFF',
      playedCycleIds: ['track_leo_1', 'track_vaaranam_aayiram_1']
    };

    const putRes = await request(app)
      .put('/api/playback-session/persisted')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send(payload);

    expect(putRes.status).toBe(200);
    expect(putRes.body.success).toBe(true);

    const getRes = await request(app)
      .get('/api/playback-session/persisted')
      .set('Authorization', `Bearer ${tokenMain}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.session.currentSong.id).toBe('track_leo_1');
    expect(getRes.body.session.queue).toHaveLength(2);
    expect(getRes.body.session.playbackPositionSec).toBe(94.5);
    expect(getRes.body.session.isShuffle).toBe(true);
    expect(getRes.body.session.playedCycleIds).toContain('track_vaaranam_aayiram_1');
  });

  it('6. Deleted or unavailable songs never appear in recommendations or auto-queue', async () => {
    const tempSong = syncStore.saveSong({
      id: `temp_deleted_${ts}`,
      title: 'Deleted Song Check',
      artist: 'Test Artist',
      album: 'Test Album',
      durationMs: 200000,
      source: 'YOUTUBE',
      videoId: 'dQw4w9WgXcQ',
      language: 'Tamil',
      isPlayableDirectly: true,
      createdAt: new Date().toISOString()
    });

    await request(app)
      .delete(`/api/songs/${tempSong.id}`)
      .set('Authorization', `Bearer ${tokenMain}`);

    const recRes = await request(app)
      .get('/api/recommendations')
      .set('Authorization', `Bearer ${tokenMain}`);
    const queueRes = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenMain}`)
      .send({ language: 'Tamil', limit: 30 });

    const allRecIds = [
      ...recRes.body.data.madeForYou.map((t: any) => t.id),
      ...queueRes.body.tracks.map((t: any) => t.id)
    ];
    expect(allRecIds).not.toContain(tempSong.id);
  });
});
