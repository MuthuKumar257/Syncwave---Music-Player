import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { syncStore } from '../src/db/store';

describe('Safe, User-Specific Remove from Library Suite (Server)', () => {
  let tokenA = '';
  let userAId = '';
  let tokenB = '';
  let userBId = '';

  const songOneId = 'track_vaaranam_aayiram_1';
  const songTwoId = 'track_vaaranam_aayiram_2';
  let playlistAId = '';

  beforeAll(async () => {
    const ts = Date.now();
    const resA = await request(app).post('/api/auth/register').send({
      email: `lib_rm_a_${ts}@syncwave.io`,
      password: 'Password123!',
      displayName: 'Library User A'
    });
    expect(resA.status).toBe(201);
    tokenA = resA.body.token;
    userAId = resA.body.user.id;

    const resB = await request(app).post('/api/auth/register').send({
      email: `lib_rm_b_${ts}@syncwave.io`,
      password: 'Password123!',
      displayName: 'Library User B'
    });
    expect(resB.status).toBe(201);
    tokenB = resB.body.token;
    userBId = resB.body.user.id;

    // Set both users to Tamil preferences
    await request(app)
      .put('/api/users/me/preferences')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ preferredLanguages: ['Tamil'] });
    await request(app)
      .put('/api/users/me/preferences')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ preferredLanguages: ['Tamil'] });

    // Create playlist, favorite, and listening history for User A containing songOneId
    const plRes = await request(app)
      .post('/api/playlists')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Keep Safe Playlist', songIds: [songOneId, songTwoId] });
    playlistAId = plRes.body.data.id;

    await request(app)
      .post(`/api/favorites/${songOneId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'ADD' });

    syncStore.recordPlayHistory({
      userId: userAId,
      songId: songOneId,
      songTitle: 'Mundhinam',
      artistName: 'Harris Jayaraj',
      durationListenedMs: 240000,
      completed: true,
      clientPlatform: 'WEB'
    });
    syncStore.recordSongListening(userAId, {
      songId: songOneId,
      songName: 'Mundhinam',
      language: 'Tamil',
      playCount: 4,
      totalListeningDurationMs: 600000
    });
  });

  it('requires authentication on DELETE /api/songs/library/:id and GET /api/songs/library/removed', async () => {
    const delRes = await request(app).delete(`/api/songs/library/${songOneId}`);
    expect(delRes.status).toBe(401);

    const getRes = await request(app).get('/api/songs/library/removed');
    expect(getRes.status).toBe(401);
  });

  it('removes song from ONLY User A library & recommendations while preserving global song, playlists, favorites, and history', async () => {
    const res = await request(app)
      .delete(`/api/songs/library/${songOneId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.removedFromLibrary).toBe(true);
    expect(res.body.id).toBe(songOneId);

    // Also remove second song via POST /api/songs/library/remove alias
    const res2 = await request(app)
      .post('/api/songs/library/remove')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ songId: songTwoId });
    expect(res2.status).toBe(200);

    // 1. Removed IDs endpoint reflects persistence for User A
    const removedListA = await request(app)
      .get('/api/songs/library/removed')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(removedListA.status).toBe(200);
    expect(removedListA.body.data).toContain(songOneId);
    expect(removedListA.body.data).toContain(songTwoId);

    // 2. Removed songs do not appear in User A's song library feed or recommendations or auto-queue
    const songsA = await request(app)
      .get('/api/songs?limit=100&language=Tamil')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(songsA.status).toBe(200);
    const idsA = (songsA.body.data || []).map((s: any) => s.id);
    expect(idsA).not.toContain(songOneId);
    expect(idsA).not.toContain(songTwoId);

    const recsA = await request(app)
      .get('/api/recommendations?language=Tamil')
      .set('Authorization', `Bearer ${tokenA}`);
    const recIdsA = (recsA.body.data?.recommendedForYou || []).map((s: any) => s.id);
    expect(recIdsA).not.toContain(songOneId);
    expect(recIdsA).not.toContain(songTwoId);

    const autoQueueA = await request(app)
      .post('/api/recommendations/auto-queue')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ language: 'Tamil', limit: 30 });
    const aqIdsA = (autoQueueA.body.tracks || []).map((t: any) => t.id);
    expect(aqIdsA).not.toContain(songOneId);

    // 3. Global song record STILL exists in database/store
    expect(syncStore.getSongById(songOneId)).toBeDefined();

    // 4. User A's playlist, favorite, and listening stats remain completely intact
    const plResA = await request(app)
      .get(`/api/playlists/${playlistAId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(plResA.body.data.songIds).toContain(songOneId);
    expect(plResA.body.data.songIds).toContain(songTwoId);

    const favResA = await request(app)
      .get('/api/favorites')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(favResA.body.data).toContain(songOneId);

    const statResA = await request(app)
      .get(`/api/songs/${songOneId}/stats`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(statResA.status).toBe(200);
    expect(statResA.body.stats.playCount).toBe(4);

    // 5. User B's library and removed list remain completely unaffected
    const removedListB = await request(app)
      .get('/api/songs/library/removed')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(removedListB.status).toBe(200);
    expect(removedListB.body.data).toEqual([]);

    const songsB = await request(app)
      .get('/api/songs?limit=100&language=Tamil')
      .set('Authorization', `Bearer ${tokenB}`);
    const idsB = (songsB.body.data || []).map((s: any) => s.id);
    expect(idsB).toContain(songOneId);
    expect(userBId).not.toBe(userAId);
  });
});
