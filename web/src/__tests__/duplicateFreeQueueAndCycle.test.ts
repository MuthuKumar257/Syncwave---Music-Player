import { describe, it, expect, beforeEach, vi } from 'vitest';
import { computeNextSong, usePlayerStore } from '../store/usePlayerStore';
import { Song } from '../types';

vi.mock('../audio/WebAudioPlayer', () => ({
  webAudioPlayer: {
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(),
    resume: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    subscribe: vi.fn(),
    setTrackEndedCallback: vi.fn(),
    unlockAudio: vi.fn(),
    hasActiveAudio: vi.fn().mockReturnValue(false),
    setPlaybackRate: vi.fn()
  }
}));

const songs: Song[] = Array.from({ length: 5 }, (_, idx) => ({
  id: `small_${idx + 1}`,
  title: `Small Song ${idx + 1}`,
  artist: `Artist ${idx + 1}`,
  album: `Album ${idx + 1}`,
  durationMs: 210000,
  uri: `https://cdn.example.com/small_${idx + 1}.mp3`,
  source: 'OPEN_AUDIO',
  language: 'Tamil',
  createdAt: '2026-01-01T00:00:00.000Z'
}));

describe('Web Duplicate-Free Queue, Cycle Shuffle & Small Library Exhaustion Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePlayerStore.setState({
      currentSong: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      queue: [],
      queueIndex: -1,
      sessionPlayedSongIds: [],
      isShuffle: false,
      repeatMode: 'OFF',
      isGeneratingQueue: false,
      isLibraryExhausted: false,
      exhaustionMessage: null
    });
  });

  it('1. Deduplicates queue passed into setQueue and prevents duplicate addToQueue entries', () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true, tracks: [], libraryExhausted: true })
    } as any);

    const duplicatedInput = [songs[0], songs[1], songs[0], songs[2], songs[1]];
    usePlayerStore.getState().setQueue(duplicatedInput, 0);

    const state = usePlayerStore.getState();
    expect(state.queue.map((s) => s.id)).toEqual(['small_1', 'small_2', 'small_3']);

    // Adding an already queued song is ignored
    state.addToQueue(songs[1]);
    expect(usePlayerStore.getState().queue).toHaveLength(3);
  });

  it('2. Preserves sessionPlayedSongIds across individual playSong selections', () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true, tracks: [] })
    } as any);

    const store = usePlayerStore.getState();
    store.playSong(songs[0]);
    store.playSong(songs[1]);
    store.playSong(songs[2]);

    const played = usePlayerStore.getState().sessionPlayedSongIds;
    expect(played).toEqual(['small_1', 'small_2', 'small_3']);
  });

  it('3. Does not wrap shuffled queue in repeatMode OFF and shuffles upcoming songs without repetition', () => {
    usePlayerStore.setState({
      currentSong: songs[0],
      queue: [...songs],
      queueIndex: 0,
      isShuffle: true,
      repeatMode: 'OFF'
    });

    // At end of shuffled queue with repeat OFF, next is null (never loops back to index 0)
    expect(computeNextSong(songs, 4, songs[4], true, 'OFF')).toBeNull();
    // With repeat ALL, wraps cleanly
    expect(computeNextSong(songs, 4, songs[4], true, 'ALL')?.id).toBe('small_1');

    // Toggling shuffle off -> on preserves exact unique track set while keeping current song at queueIndex
    usePlayerStore.setState({ isShuffle: false });
    usePlayerStore.getState().toggleShuffle();
    const q = usePlayerStore.getState().queue;
    expect(q[0].id).toBe('small_1');
    expect(new Set(q.map((s) => s.id)).size).toBe(5);
  });

  it('4. Small library exhaustion sets isLibraryExhausted without repeating songs and startFreshCycle resets cleanly', async () => {
    let resetCalled = false;
    global.fetch = vi.fn().mockImplementation((url: string, init?: any) => {
      if (url.includes('/api/recommendations/auto-queue/reset-cycle')) {
        resetCalled = true;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      }
      if (url.includes('/api/recommendations/auto-queue')) {
        const body = init?.body ? JSON.parse(init.body) : {};
        if (body.allowCycleReset) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                success: true,
                tracks: [songs[1], songs[2]],
                libraryExhausted: false,
                cycleReset: true
              })
          });
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              tracks: [],
              libraryExhausted: true,
              totalEligibleCount: 5,
              remainingUnplayedCount: 0,
              message: 'Listening cycle completed. Start a fresh cycle to replay eligible songs.'
            })
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as any;

    usePlayerStore.setState({
      currentSong: songs[4],
      queue: [...songs],
      queueIndex: 4,
      sessionPlayedSongIds: songs.map((s) => s.id),
      isPlaying: true
    });

    usePlayerStore.getState().playNext();
    await new Promise((r) => setTimeout(r, 40));

    const exhaustedState = usePlayerStore.getState();
    expect(exhaustedState.queue).toHaveLength(5);
    expect(exhaustedState.isLibraryExhausted).toBe(true);
    expect(exhaustedState.exhaustionMessage).toContain('cycle');
    expect(exhaustedState.isPlaying).toBe(false);

    // User clicks Start Fresh Cycle
    await exhaustedState.startFreshCycle();
    const resetState = usePlayerStore.getState();
    expect(resetCalled).toBe(true);
    expect(resetState.isLibraryExhausted).toBe(false);
    expect(resetState.sessionPlayedSongIds).toEqual(['small_5']);
  });

  it('5. Deduplicates concurrent fetchMoreRecommendations requests into one API call', async () => {
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/recommendations/auto-queue')) {
        callCount++;
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                ok: true,
                json: () =>
                  Promise.resolve({
                    success: true,
                    tracks: [songs[1], songs[2]]
                  })
              }),
            25
          )
        );
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as any;

    usePlayerStore.setState({
      currentSong: songs[0],
      queue: [songs[0]],
      queueIndex: 0,
      sessionPlayedSongIds: ['small_1']
    });

    await Promise.all([
      usePlayerStore.getState().fetchMoreRecommendations(),
      usePlayerStore.getState().fetchMoreRecommendations()
    ]);

    expect(callCount).toBe(1);
    expect(usePlayerStore.getState().queue.map((s) => s.id)).toEqual(['small_1', 'small_2', 'small_3']);
  });
});
