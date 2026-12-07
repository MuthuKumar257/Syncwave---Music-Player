import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Linking } from 'react-native';
import TrackPlayer, { Event } from 'react-native-track-player';
import { PlaybackService } from '../audio/trackPlayerService';
import { isWebpageUrl, normalizeStreamUrlForNative, resolveAudioUrl } from '../audio/audioManager';
import { usePlayerStore } from '../store/usePlayerStore';
import { apiClient } from '../api/client';
import { Track } from '../api/types';

const EXPECTED_NATIVE_BASE_URL = 'https://syncwave-music-player.onrender.com';

describe('SyncWave Mobile Native In-App TrackPlayer Playback & Interruption Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePlayerStore.setState({
      currentTrack: null,
      isPlaying: false,
      playbackStatus: 'IDLE',
      playbackError: null,
      position: 0,
      duration: 0,
      volume: 1.0,
      playbackSpeed: 1.0,
      queue: [],
      queueIndex: -1,
      isShuffle: false,
      repeatMode: 'OFF',
    });
  });

  it('strictly blocks third-party webpage URLs and resolves relative /api stream URLs to absolute URLs for ExoPlayer', async () => {
    expect(isWebpageUrl('https://www.youtube.com/watch?v=123')).toBe(true);
    expect(isWebpageUrl('https://open.spotify.com/track/abc')).toBe(true);
    expect(isWebpageUrl('https://music.apple.com/song/123')).toBe(true);
    expect(isWebpageUrl('https://www.jiosaavn.com/song/xyz')).toBe(true);

    expect(normalizeStreamUrlForNative('/api/songs/s_01/stream')).toBe(
      `${EXPECTED_NATIVE_BASE_URL}/api/songs/s_01/stream`
    );

    const youtubeMetaTrack: Track = {
      id: 'track_vaaranam_1',
      title: 'Nenjukkul Peidhidum',
      artist: 'Harris Jayaraj',
      durationMs: 372000,
      sourcePlatform: 'YOUTUBE',
      sourceUrl: 'https://www.youtube.com/watch?v=FzLpP8VBC6E',
      language: 'Tamil',
      isPlayableDirectly: true
    };

    // Backend returns 404: mobile MUST NOT pass youtube.com URL to TrackPlayer or call Linking.openURL
    vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('404'));
    const resolved = await resolveAudioUrl(youtubeMetaTrack);
    expect(resolved).toBeUndefined();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('plays backend stream natively via /api/songs/:id/stream and preserves playbackSpeed and volume', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: {
        success: true,
        audioUrl: '/api/songs/track_stream_1/stream',
        isFullSong: true,
        isPreview: false,
        durationMs: 280000
      }
    } as any);

    const track: Track = {
      id: 'track_stream_1',
      title: 'Adiye',
      artist: 'A. R. Rahman',
      durationMs: 280000,
      sourcePlatform: 'YOUTUBE',
      sourceUrl: 'https://www.youtube.com/watch?v=sample',
      language: 'Tamil',
      isPlayableDirectly: true
    };

    await usePlayerStore.getState().setPlaybackSpeed(1.25);
    await usePlayerStore.getState().setVolume(0.75);
    await usePlayerStore.getState().playTrack(track, [track]);

    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(TrackPlayer.add).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'track_stream_1',
          url: `${EXPECTED_NATIVE_BASE_URL}/api/songs/track_stream_1/stream`,
          duration: 280
        })
      ])
    );
    expect(TrackPlayer.play).toHaveBeenCalled();
    expect(TrackPlayer.setRate).toHaveBeenCalledWith(1.25);
    expect(TrackPlayer.setVolume).toHaveBeenCalledWith(0.75);
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('registers lock-screen remote controls and handles audio interruption/focus events cleanly', async () => {
    const handlers = new Map<string, Function>();
    (TrackPlayer.addEventListener as any).mockImplementation((event: string, cb: Function) => {
      handlers.set(event, cb);
      return { remove: vi.fn() };
    });
    (Event as any).RemoteDuck = 'remote-duck';

    await PlaybackService();

    expect(handlers.has(Event.RemotePlay)).toBe(true);
    expect(handlers.has(Event.RemotePause)).toBe(true);
    expect(handlers.has(Event.RemoteNext)).toBe(true);
    expect(handlers.has(Event.RemotePrevious)).toBe(true);
    expect(handlers.has(Event.RemoteSeek)).toBe(true);
    expect(handlers.has('remote-duck')).toBe(true);

    // Simulate active playback interrupted temporarily (e.g. notification / incoming call)
    usePlayerStore.setState({ isPlaying: true });
    handlers.get('remote-duck')?.({ paused: true, permanent: false });
    await new Promise((r) => setTimeout(r, 10));
    expect(usePlayerStore.getState().isPlaying).toBe(false);

    // Simulate interruption ending -> resumes automatically
    handlers.get('remote-duck')?.({ paused: false, permanent: false });
    await new Promise((r) => setTimeout(r, 10));
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });
});
