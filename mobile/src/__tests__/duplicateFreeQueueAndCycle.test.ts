import { describe, it, expect, beforeEach, vi } from 'vitest';
import { computeNextMobileTrack, usePlayerStore } from '../store/usePlayerStore';
import { Track } from '../api/types';
import { recommendationApi } from '../api/recommendationApi';

vi.mock('../audio/audioManager', () => ({
  audioManager: {
    playTrack: vi.fn().mockResolvedValue(undefined),
    togglePlayPause: vi.fn().mockResolvedValue(undefined),
    seekTo: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../api/client', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ data: { success: true, tracks: [], data: {} } }),
    post: vi.fn().mockResolvedValue({ data: { success: true, tracks: [] } }),
    put: vi.fn().mockResolvedValue({ data: { success: true } }),
  },
}));

const smallTracks: Track[] = Array.from({ length: 5 }, (_, idx) => ({
  id: `mob_small_${idx + 1}`,
  title: `Mobile Track ${idx + 1}`,
  artist: `Composer ${idx + 1}`,
  album: `Album ${idx + 1}`,
  composer: `Composer ${idx + 1}`,
  durationMs: 220000,
  sourcePlatform: 'YOUTUBE',
  sourceUrl: `https://youtube.com/watch?v=mob_${idx + 1}`,
  language: 'Tamil',
  isPlayableDirectly: true,
}));

describe('Mobile Duplicate-Free Queue, Cycle Shuffle & Exhaustion Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePlayerStore.setState({
      currentTrack: null,
      isPlaying: false,
      position: 0,
      duration: 0,
      queue: [],
      queueIndex: -1,
      sessionPlayedTrackIds: [],
      isShuffle: false,
      repeatMode: 'OFF',
      isGeneratingQueue: false,
      isLibraryExhausted: false,
      exhaustionMessage: null,
    });
  });

  it('1. Deduplicates setQueue/addTracksToQueue and preserves sessionPlayedTrackIds across single track plays', async () => {
    vi.spyOn(recommendationApi, 'getAutoQueuePlan').mockResolvedValue({
      tracks: [],
      libraryExhausted: true,
    });

    const store = usePlayerStore.getState();
    store.setQueue([smallTracks[0], smallTracks[1], smallTracks[0]]);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['mob_small_1', 'mob_small_2']);

    store.addTracksToQueue([smallTracks[1], smallTracks[2], smallTracks[2]]);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([
      'mob_small_1',
      'mob_small_2',
      'mob_small_3',
    ]);

    await store.playTrack(smallTracks[0]);
    await store.playTrack(smallTracks[3]);
    expect(usePlayerStore.getState().sessionPlayedTrackIds).toEqual(['mob_small_1', 'mob_small_4']);
  });

  it('2. Does not repeat shuffled queue endlessly when repeatMode is OFF', () => {
    expect(computeNextMobileTrack(smallTracks, 4, smallTracks[4], true, 'OFF')).toBeNull();
    expect(computeNextMobileTrack(smallTracks, 4, smallTracks[4], true, 'ALL')?.id).toBe('mob_small_1');
  });

  it('3. Small library exhaustion sets isLibraryExhausted without padding, and startFreshCycle resets cleanly', async () => {
    const planSpy = vi.spyOn(recommendationApi, 'getAutoQueuePlan').mockImplementation(async (params) => {
      if (params.allowCycleReset) {
        return {
          tracks: [smallTracks[0], smallTracks[1]],
          libraryExhausted: false,
          cycleReset: true,
        };
      }
      return {
        tracks: [],
        libraryExhausted: true,
        totalEligibleCount: 5,
        remainingUnplayedCount: 0,
        message: 'You have played all available eligible songs in this cycle.',
      };
    });
    const resetSpy = vi.spyOn(recommendationApi, 'resetAutoQueueCycle').mockResolvedValue(undefined);

    usePlayerStore.setState({
      currentTrack: smallTracks[4],
      queue: [...smallTracks],
      queueIndex: 4,
      sessionPlayedTrackIds: smallTracks.map((t) => t.id),
      isPlaying: true,
    });

    await usePlayerStore.getState().playNext();

    const exhaustedState = usePlayerStore.getState();
    expect(exhaustedState.queue).toHaveLength(5);
    expect(exhaustedState.isLibraryExhausted).toBe(true);
    expect(exhaustedState.isPlaying).toBe(false);

    await exhaustedState.startFreshCycle();
    expect(resetSpy).toHaveBeenCalledWith(['mob_small_5']);
    expect(planSpy).toHaveBeenLastCalledWith(expect.objectContaining({ allowCycleReset: true }));
    expect(usePlayerStore.getState().isLibraryExhausted).toBe(false);
    expect(usePlayerStore.getState().sessionPlayedTrackIds).toEqual(['mob_small_5']);
  });

  it('4. Shares in-flight auto-queue promise across concurrent callers', async () => {
    let calls = 0;
    vi.spyOn(recommendationApi, 'getAutoQueuePlan').mockImplementation(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 25));
      return { tracks: [smallTracks[1], smallTracks[2]], libraryExhausted: false };
    });

    usePlayerStore.setState({
      currentTrack: smallTracks[0],
      queue: [smallTracks[0]],
      queueIndex: 0,
      sessionPlayedTrackIds: ['mob_small_1'],
    });

    await Promise.all([
      usePlayerStore.getState().fetchMoreRecommendations(),
      usePlayerStore.getState().fetchMoreRecommendations(),
    ]);

    expect(calls).toBe(1);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([
      'mob_small_1',
      'mob_small_2',
      'mob_small_3',
    ]);
  });
});
