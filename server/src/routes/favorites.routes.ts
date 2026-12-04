import { Router, Response } from 'express';
import { syncStore } from '../db/store';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { RecommendationEngineService } from '../services/recommendation/recommendationEngine.service';
import { SupabaseFavoritesService } from '../services/favorites/supabaseFavorites.service';
import { SupabaseHistoryService } from '../services/history/supabaseHistory.service';
import { UnifiedTrack } from '../services/search/searchAggregator.service';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/favorites - Fetch authenticated user's favorite song IDs & full metadata
 */
router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const localFavorites = syncStore.getUserFavorites(userId);

  // Sync from Supabase in background or merge
  let cloudFavorites: UnifiedTrack[] = [];
  try {
    cloudFavorites = await SupabaseFavoritesService.getUserFavorites(userId);
  } catch {}

  const cloudFavIds = cloudFavorites.map((s) => s.id);
  // Merge preserving recent order
  const mergedIds = Array.from(new Set([...localFavorites, ...cloudFavIds]));

  const trackMap = new Map<string, UnifiedTrack>();
  for (const cf of cloudFavorites) {
    trackMap.set(cf.id, cf);
  }

  for (const id of localFavorites) {
    if (!trackMap.has(id)) {
      const s = syncStore.getSongById(id) || RecommendationEngineService.findTrackById(id);
      if (s) {
        trackMap.set(id, {
          id: s.id,
          title: s.title,
          artist: s.artist,
          composer: (s as any).composer,
          movieName: (s as any).movieName || (s as any).album,
          artworkUrl: s.artworkUrl || '',
          durationMs: s.durationMs || 240000,
          sourcePlatform: ((s as any).sourcePlatform || (s as any).source || 'OPEN_AUDIO') as any,
          sourceUrl: (s as any).sourceUrl || (s as any).externalUrl || '',
          isPlayableDirectly: true,
          versionType: 'ORIGINAL' as any,
          language: (s as any).language
        });
      }
    }
  }

  // Populate actual song objects in exact merged order
  const songs: UnifiedTrack[] = mergedIds.map((id) => {
    return (
      trackMap.get(id) || {
        id,
        title: id.replace(/_/g, ' '),
        artist: 'Unknown Artist',
        durationMs: 240000,
        artworkUrl: '',
        sourcePlatform: 'OPEN_AUDIO' as any,
        sourceUrl: '',
        isPlayableDirectly: true,
        versionType: 'ORIGINAL' as any
      }
    );
  });

  res.json({
    success: true,
    count: mergedIds.length,
    data: mergedIds,
    songs
  });
});

/**
 * POST /api/favorites/batch - Add multiple tracks to authenticated user's favorites (idempotent, duplicate-free)
 */
router.post('/batch', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const rawTracks = Array.isArray(req.body?.songs)
    ? req.body.songs
    : Array.isArray(req.body?.tracks)
      ? req.body.tracks
      : Array.isArray(req.body?.songIds)
        ? req.body.songIds.map((id: string) => ({ id }))
        : [];

  if (rawTracks.length === 0) {
    res.status(400).json({ success: false, message: 'songs or tracks array is required' });
    return;
  }

  const normalized = rawTracks
    .map((item: any) => {
      if (typeof item === 'string') return { id: item };
      if (!item?.id && !item?.songId && !item?.trackId) return null;
      return {
        id: item.id || item.songId || item.trackId,
        title: item.title || item.name,
        artist:
          Array.isArray(item.singers) && item.singers.length > 0
            ? item.singers.join(', ')
            : item.artist,
        artworkUrl: item.artworkUrl,
        durationMs: item.durationMs || item.duration || 0,
        composer: item.composer,
        movieName: item.movieName || item.album,
        language: item.language
      };
    })
    .filter(Boolean);

  try {
    const result = await SupabaseFavoritesService.addFavoritesBatch(userId, normalized);
    RecommendationEngineService.invalidateUserCache(userId);
    res.json({
      success: true,
      addedCount: result.addedIds.length,
      skippedCount: result.skippedIds.length,
      addedIds: result.addedIds,
      skippedIds: result.skippedIds,
      totalFavorites: result.totalFavorites
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to add playlist songs to Liked Songs'
    });
  }
});

/**
 * POST /api/favorites/:targetId - Toggle or add song to favorites
 */
router.post('/:targetId', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const targetId = req.params.targetId;

  // If client supplied song metadata, persist it to master songs store
  const trackData = req.body?.track || req.body?.song || req.body;
  if (trackData && (trackData.title || trackData.name)) {
    try {
      syncStore.saveSong({
        id: targetId,
        title: trackData.title || trackData.name,
        artist: trackData.artist || 'Unknown Artist',
        album: trackData.album || trackData.movieName,
        durationMs: trackData.durationMs || trackData.duration || 0,
        artworkUrl: trackData.artworkUrl,
        source: trackData.sourcePlatform || trackData.source || 'OPEN_AUDIO',
        externalUrl: trackData.sourceUrl || trackData.externalUrl,
        createdAt: trackData.createdAt || new Date().toISOString()
      });
    } catch {}
  }

  const action = req.body?.action as 'ADD' | 'REMOVE' | undefined;
  let isFavorite: boolean;

  if (action === 'ADD') {
    syncStore.addFavorite(userId, targetId);
    isFavorite = true;
  } else if (action === 'REMOVE') {
    syncStore.removeFavorite(userId, targetId);
    isFavorite = false;
  } else {
    isFavorite = syncStore.toggleFavorite(userId, targetId);
  }

  // Synchronize with Supabase asynchronously
  if (isFavorite) {
    const song = syncStore.getSongById(targetId) || RecommendationEngineService.findTrackById(targetId);
    const meta = {
      title: song?.title || trackData?.title,
      artist: song?.artist || trackData?.artist,
      artworkUrl: song?.artworkUrl || trackData?.artworkUrl,
      durationMs: song?.durationMs || trackData?.durationMs,
      composer: (song as any)?.composer || trackData?.composer,
      movieName: (song as any)?.movieName || (song as any)?.album || trackData?.movieName,
      language: (song as any)?.language || trackData?.language
    };
    void SupabaseFavoritesService.addFavorite(userId, targetId, meta);
    void SupabaseHistoryService.recordListeningEvent({
      userId,
      songId: targetId,
      songTitle: meta.title || targetId,
      artistName: meta.artist || 'Unknown Artist',
      musicDirector: meta.composer,
      language: meta.language,
      eventType: 'LIKE',
      durationPlayedSec: 0,
      totalDurationSec: Math.round((meta.durationMs || 0) / 1000),
      clientPlatform: 'WEB'
    }).catch(() => {});
  } else {
    void SupabaseFavoritesService.removeFavorite(userId, targetId);
  }

  RecommendationEngineService.invalidateUserCache(userId);

  const resolvedSong =
    syncStore.getSongById(targetId) || RecommendationEngineService.findTrackById(targetId);

  res.json({
    success: true,
    targetId,
    isFavorite,
    song: resolvedSong || null
  });
});

/**
 * DELETE /api/favorites/:targetId - Remove song from favorites
 */
router.delete('/:targetId', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const targetId = req.params.targetId;

  syncStore.removeFavorite(userId, targetId);
  void SupabaseFavoritesService.removeFavorite(userId, targetId);
  RecommendationEngineService.invalidateUserCache(userId);

  res.json({
    success: true,
    targetId,
    isFavorite: false
  });
});

export default router;
