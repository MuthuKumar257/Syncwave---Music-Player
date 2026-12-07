import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';
import { JWT_SECRET } from '../src/middleware/auth';
import {
  StreamResolverService,
  inferAudioMimeAndCodec,
  isAuthorizedPlayableAudioUrl
} from '../src/services/audio/streamResolver.service';

const makeToken = (userId: string) => jwt.sign({ userId, email: `${userId}@syncwave.app` }, JWT_SECRET, { expiresIn: '1h' });

describe('SyncWave Native In-App Audio Streaming & HTTP Range Support', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects third-party webpage links and preview clips while allowing authorized HTTPS audio', () => {
    expect(isAuthorizedPlayableAudioUrl('https://www.youtube.com/watch?v=szvt1vD0Uug')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('https://open.spotify.com/track/123')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('https://music.apple.com/album/abc')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('https://www.jiosaavn.com/song/xyz')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('https://audio-ssl.itunes.apple.com/itunes-assets/sample.m4a')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('https://p.scdn.co/mp3-preview/abc123')).toBe(false);
    expect(isAuthorizedPlayableAudioUrl('http://127.0.0.1/private.mp3')).toBe(false);

    expect(isAuthorizedPlayableAudioUrl('https://cdn.syncwave.app/catalog/song_001.mp3')).toBe(true);
    expect(isAuthorizedPlayableAudioUrl('https://archive.org/download/cc_audio/track.flac')).toBe(true);
  });

  it('infers accurate MIME types and codecs for audio streaming formats', () => {
    expect(inferAudioMimeAndCodec('https://cdn.syncwave.app/a.mp3')).toEqual({ mimeType: 'audio/mpeg', codec: 'mp3' });
    expect(inferAudioMimeAndCodec('https://cdn.syncwave.app/a.m4a')).toEqual({ mimeType: 'audio/mp4', codec: 'aac' });
    expect(inferAudioMimeAndCodec('https://cdn.syncwave.app/a.flac')).toEqual({ mimeType: 'audio/flac', codec: 'flac' });
    expect(inferAudioMimeAndCodec('https://cdn.syncwave.app/a.ogg')).toEqual({ mimeType: 'audio/ogg', codec: 'vorbis' });
  });

  it('registers authorized audio storage source and keeps upstream storage credentials hidden behind /api/songs/:id/stream', async () => {
    const token = makeToken('usr_audio_reg_1');
    const regRes = await request(app)
      .post('/api/songs/native_track_01/audio-source')
      .set('Authorization', `Bearer ${token}`)
      .send({
        directAudioUrl: 'https://cdn.syncwave.app/audio/native_track_01.m4a',
        durationMs: 245000,
        licenseType: 'SYNCWAVE_LICENSED'
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.streamUrl).toBe('/api/songs/native_track_01/stream');
    expect(regRes.body.mimeType).toBe('audio/mp4');

    const resolveRes = await request(app)
      .get('/api/search/resolve-audio')
      .query({ songId: 'native_track_01', title: 'Native Track' });

    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.success).toBe(true);
    expect(resolveRes.body.audioUrl).toBe('/api/songs/native_track_01/stream');
    expect(resolveRes.body.isFullSong).toBe(true);
    expect(resolveRes.body.isPreview).toBe(false);
    expect(resolveRes.body.supportsRange).toBe(true);
  });

  it('rejects unauthorized external webpage URLs when registering audio sources', async () => {
    const token = makeToken('usr_audio_reg_2');
    const badRes = await request(app)
      .post('/api/songs/native_track_bad/audio-source')
      .set('Authorization', `Bearer ${token}`)
      .send({
        directAudioUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        durationMs: 210000
      });

    expect(badRes.status).toBe(422);
    expect(badRes.body.success).toBe(false);
  });

  it('supports HTTP Range (206 Partial Content) streaming on GET /api/songs/:id/stream', async () => {
    StreamResolverService.registerAudioSource({
      songId: 'range_track_01',
      directAudioUrl: 'https://cdn.syncwave.app/audio/range_track_01.mp3',
      mimeType: 'audio/mpeg',
      codec: 'mp3',
      durationMs: 300000,
      licenseType: 'LICENSED',
      isAuthorized: true
    });

    const sampleChunk = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x01]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(sampleChunk);
          controller.close();
        }
      });
      return new Response(stream, {
        status: 206,
        headers: {
          'content-type': 'audio/mpeg',
          'accept-ranges': 'bytes',
          'content-range': 'bytes 0-7/1024000',
          'content-length': '8'
        }
      });
    });

    const streamRes = await request(app)
      .get('/api/songs/range_track_01/stream')
      .set('Range', 'bytes=0-7');

    expect(streamRes.status).toBe(206);
    expect(streamRes.headers['content-type']).toContain('audio/mpeg');
    expect(streamRes.headers['accept-ranges']).toBe('bytes');
    expect(streamRes.headers['content-range']).toBe('bytes 0-7/1024000');
  });
});
