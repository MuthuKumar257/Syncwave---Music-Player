import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { syncStore } from '../src/db/store';

describe('Playlist Management, Persistence & Ownership Security (Server)', () => {
  let tokenA = '';
  let userAId = '';
  let tokenB = '';
  let userBId = '';
  let playlistId = '';

  const songA = {
    id: 'pl_test_song_a',
    title: 'Munbe Vaa',
    artist: 'Shreya Ghoshal, Naresh Iyer',
    album: 'Sillunu Oru Kaadhal',
    durationMs: 360000,
    artworkUrl: 'https://example.com/munbe-vaa.jpg',
    source: 'YOUTUBE',
    externalUrl: 'https://youtube.com/watch?v=testA'
  };

  const songB = {
    id: 'pl_test_song_b',
    title: 'Vaseegara',
    artist: 'Bombay Jayashri',
    album: 'Minnale',
    durationMs: 300000,
    artworkUrl: 'https://example.com/vaseegara.jpg',
    source: 'YOUTUBE',
    externalUrl: 'https://youtube.com/watch?v=testB'
  };

  const songC = {
    id: 'pl_test_song_c',
    title: 'Kannathil Muthamittal',
    artist: 'Chinmayi',
    album: 'Kannathil Muthamittal',
    durationMs: 325000,
    artworkUrl: 'https://example.com/kannathil.jpg',
    source: 'YOUTUBE',
    externalUrl: 'https://youtube.com/watch?v=testC'
  };

  beforeAll(async () => {
    const ts = Date.now();
    const resA = await request(app).post('/api/auth/register').send({
      email: `pl_owner_a_${ts}@syncwave.io`,
      password: 'Password123!',
      displayName: 'Owner A'
    });
    expect(resA.status).toBe(201);
    tokenA = resA.body.token;
    userAId = resA.body.user.id;

    const resB = await request(app).post('/api/auth/register').send({
      email: `pl_other_b_${ts}@syncwave.io`,
      password: 'Password123!',
      displayName: 'Other B'
    });
    expect(resB.status).toBe(201);
    tokenB = resB.body.token;
    userBId = resB.body.user.id;
  });

  it('creates a playlist with metadata, cover, description and verifies listing', async () => {
    const createRes = await request(app)
      .post('/api/playlists')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Late Night Rain',
        description: 'Soothing midnight Tamil classics',
        artworkUrl: 'https://example.com/rain-cover.jpg'
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data.name).toBe('Late Night Rain');
    expect(createRes.body.data.description).toBe('Soothing midnight Tamil classics');
    expect(createRes.body.data.artworkUrl).toBe('https://example.com/rain-cover.jpg');
    expect(createRes.body.data.userId).toBe(userAId);
    playlistId = createRes.body.data.id;

    const listRes = await request(app)
      .get('/api/playlists')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((p: any) => p.id === playlistId)).toBe(true);
  });

  it('adds multiple songs without duplicates and returns full song details & duration', async () => {
    const batchRes = await request(app)
      .post(`/api/playlists/${playlistId}/songs/batch`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        songs: [songA, songB, songC, songA] // duplicate songA ignored
      });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.success).toBe(true);
    expect(batchRes.body.data.songIds).toEqual([songA.id, songB.id, songC.id]);
    expect(batchRes.body.data.songCount).toBe(3);
    expect(batchRes.body.data.totalDurationMs).toBe(985000);
    expect(batchRes.body.data.songs.map((s: any) => s.title)).toEqual([
      'Munbe Vaa',
      'Vaseegara',
      'Kannathil Muthamittal'
    ]);
  });

  it('updates name, description, cover artwork, and reorders songs cleanly', async () => {
    const editRes = await request(app)
      .put(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Midnight Monsoon',
        description: 'Updated timeless melodies',
        artworkUrl: 'https://example.com/monsoon-cover.jpg',
        songIds: [songC.id, songA.id, songB.id]
      });

    expect(editRes.status).toBe(200);
    expect(editRes.body.data.name).toBe('Midnight Monsoon');
    expect(editRes.body.data.description).toBe('Updated timeless melodies');
    expect(editRes.body.data.artworkUrl).toBe('https://example.com/monsoon-cover.jpg');
    expect(editRes.body.data.songIds).toEqual([songC.id, songA.id, songB.id]);

    const reorderRes = await request(app)
      .put(`/api/playlists/${playlistId}/reorder`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fromIndex: 0, toIndex: 2 });

    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.data.songIds).toEqual([songA.id, songB.id, songC.id]);
  });

  it('removes a song from the playlist without deleting the song from the songs store', async () => {
    const delSongRes = await request(app)
      .delete(`/api/playlists/${playlistId}/songs/${songB.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(delSongRes.status).toBe(200);
    expect(delSongRes.body.data.songIds).toEqual([songA.id, songC.id]);

    // Original song metadata remains intact in songs catalog/store
    expect(syncStore.getSongById(songB.id)).toBeDefined();
    expect(syncStore.getSongById(songB.id)?.title).toBe('Vaseegara');
  });

  it('prevents another user (User B) from reading, editing, modifying songs, or deleting User A playlist', async () => {
    const listB = await request(app)
      .get('/api/playlists')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data.some((p: any) => p.id === playlistId)).toBe(false);

    const getB = await request(app)
      .get(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(getB.status).toBe(404);

    const putB = await request(app)
      .put(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hacked Title' });
    expect(putB.status).toBe(404);

    const addB = await request(app)
      .post(`/api/playlists/${playlistId}/songs`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ songId: songB.id });
    expect(addB.status).toBe(404);

    const delSongB = await request(app)
      .delete(`/api/playlists/${playlistId}/songs/${songA.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(delSongB.status).toBe(404);

    const deleteB = await request(app)
      .delete(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(deleteB.status).toBe(404);

    // Owner A playlist remains completely untouched
    const getA = await request(app)
      .get(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getA.status).toBe(200);
    expect(getA.body.data.name).toBe('Midnight Monsoon');
    expect(getA.body.data.userId).toBe(userAId);
    expect(userBId).not.toBe(userAId);
  });

  it('adds all playlist songs to Liked Songs via batch endpoint without duplicates and preserves user isolation', async () => {
    const favRes1 = await request(app)
      .post('/api/favorites/batch')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ songs: [songA, songC, songA] });

    expect(favRes1.status).toBe(200);
    expect(favRes1.body.success).toBe(true);
    expect(favRes1.body.addedCount).toBe(2);
    expect(favRes1.body.addedIds).toEqual([songA.id, songC.id]);

    // Repeating the batch call must prevent duplicate favorites
    const favRes2 = await request(app)
      .post('/api/favorites/batch')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ songs: [songA, songC] });

    expect(favRes2.status).toBe(200);
    expect(favRes2.body.addedCount).toBe(0);
    expect(favRes2.body.skippedCount).toBe(2);

    const listFavA = await request(app)
      .get('/api/favorites')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listFavA.status).toBe(200);
    expect(listFavA.body.data).toContain(songA.id);
    expect(listFavA.body.data).toContain(songC.id);

    // User B does not receive User A favorites
    const listFavB = await request(app)
      .get('/api/favorites')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listFavB.status).toBe(200);
    expect(listFavB.body.data).not.toContain(songA.id);
  });

  it('deletes the playlist for owner A and confirms it returns 404 afterwards', async () => {
    const deleteA = await request(app)
      .delete(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleteA.status).toBe(200);

    const checkDeleted = await request(app)
      .get(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(checkDeleted.status).toBe(404);
  });
});
