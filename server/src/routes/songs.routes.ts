import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { syncStore, SongMetadata } from '../db/store';
import { requireAuth, optionalAuth, AuthenticatedRequest } from '../middleware/auth';
import { RecommendationEngineService } from '../services/recommendation/recommendationEngine.service';
import { SupabaseLibraryService } from '../services/library/supabaseLibrary.service';
import { SupabasePreferencesService } from '../services/preferences/supabasePreferences.service';
import {
  normalizeLanguageList,
  isSongLanguageEligible
} from '../utils/languageEligibility';
import {
  StreamResolverService,
  inferAudioMimeAndCodec,
  isAuthorizedPlayableAudioUrl
} from '../services/audio/streamResolver.service';

const router = Router();

const songSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  artist: z.string().default('Unknown Artist'),
  album: z.string().default('Unknown Album'),
  durationMs: z.number().default(0),
  artworkUrl: z.string().optional(),
  source: z.enum(['LOCAL', 'DOWNLOADED', 'SPOTIFY', 'YOUTUBE']).default('LOCAL'),
  externalUrl: z.string().optional()
});

/**
 * Helper to ensure the master catalog is fully ingested and merged with store songs
 */
function getAllMasterSongs(): SongMetadata[] {
  let storeSongs = syncStore.getSongs();
  if (storeSongs.length <= 3) {
    RecommendationEngineService.seedMasterCatalogIntoStore();
    storeSongs = syncStore.getSongs();
  }

  // Deduplicate and ensure all master catalog songs are included with valid language metadata
  // Exclude deleted/unavailable tracks
  const deletedIds = syncStore.getDeletedSongIds();
  const songMap = new Map<string, SongMetadata>();
  for (const s of storeSongs) {
    if (s && s.id && !deletedIds.has(s.id)) {
      const validLang = s.language || (s as any).languages?.[0] || 'Tamil';
      songMap.set(s.id, {
        ...s,
        language: validLang,
        languages: [validLang]
      });
    }
  }

  const masterCatalog = RecommendationEngineService.getMasterCatalog();
  for (const t of masterCatalog) {
    if (!songMap.has(t.id) && !deletedIds.has(t.id)) {
      songMap.set(t.id, {
        id: t.id,
        title: t.title,
        artist: t.singers && t.singers.length > 0 ? t.singers.join(', ') : (t.artist || 'Unknown Artist'),
        album: t.movieName || t.album || 'Soundtrack',
        durationMs: t.durationMs || 240000,
        artworkUrl: t.artworkUrl,
        source: (t.sourcePlatform === 'YOUTUBE' ? 'YOUTUBE' : t.sourcePlatform === 'SPOTIFY' ? 'SPOTIFY' : 'LOCAL') as any,
        externalUrl: t.sourceUrl || '',
        language: t.language,
        languages: t.language ? [t.language] : [],
        composer: t.composer,
        movieName: t.movieName,
        movie: t.movieName,
        mood: t.mood,
        genre: t.genre,
        singers: t.singers,
        videoId: t.videoId,
        fullAudioUrl: t.fullAudioUrl,
        previewUrl: t.previewUrl,
        isPlayableDirectly: t.isPlayableDirectly,
        releaseYear: t.releaseYear,
        createdAt: new Date().toISOString()
      });
    }
  }

  return Array.from(songMap.values());
}

/**
 * GET /api/songs
 * Reliable base song feed with normalized language filtering, search, pagination, and safe diagnostics.
 */
router.get('/', optionalAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthenticatedRequest).userId;
  const safeUserId = userId ? `${userId.slice(0, 8)}...` : 'guest_user';
  const removedForUser = userId ? await SupabaseLibraryService.getRemovedSongIds(userId) : new Set<string>();
  const allSongs = getAllMasterSongs().filter((s) => !removedForUser.has(s.id));

  // Determine language filter
  const langQuery = (req.query.language as string) || (req.query.languages as string) || (req.headers['x-user-languages'] as string) || '';
  let activeLanguages: string[] = [];

  if (langQuery && langQuery !== 'ALL') {
    activeLanguages = normalizeLanguageList(langQuery.split(',').map((l) => l.trim()));
  } else if (req.headers['x-user-languages']) {
    activeLanguages = normalizeLanguageList((req.headers['x-user-languages'] as string).split(',').map((l) => l.trim()));
  } else if (userId) {
    if (!syncStore.hasUserPreferences(userId)) {
      await SupabasePreferencesService.getUserPreferences(userId).catch(() => {});
    }
    const prefs = syncStore.getUserPreferences(userId);
    if (prefs.preferredLanguages && prefs.preferredLanguages.length > 0) {
      activeLanguages = normalizeLanguageList(prefs.preferredLanguages);
    }
  }

  // Filter by language
  let filtered = allSongs;
  if (activeLanguages.length > 0) {
    filtered = allSongs.filter((s) => isSongLanguageEligible(s, activeLanguages));
  }

  // Optional search query
  const query = ((req.query.q || req.query.search) as string)?.toLowerCase().trim();
  if (query) {
    filtered = filtered.filter(
      (s) =>
        s.title.toLowerCase().includes(query) ||
        s.artist.toLowerCase().includes(query) ||
        (s.composer && s.composer.toLowerCase().includes(query)) ||
        (s.movieName && s.movieName.toLowerCase().includes(query)) ||
        (s.album && s.album.toLowerCase().includes(query))
    );
  }

  // Optional category filter
  const category = (req.query.category as string)?.toLowerCase();
  if (category === 'trending') {
    filtered = filtered.filter((s) => (s.releaseYear || 2020) >= 2021);
  } else if (category === 'recent' || category === 'recently_added') {
    filtered = filtered.filter((s) => (s.releaseYear || 2020) >= 2022);
  }

  const totalMatched = filtered.length;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const paginated = filtered.slice(offset, offset + limit);

  // Safe development diagnostics (zero tokens or secrets)
  const diagnostics = {
    userId: safeUserId,
    selectedLanguages: activeLanguages,
    supabaseStatus: process.env.SUPABASE_URL ? 'CONNECTED' : 'IN_MEMORY_STORE',
    availableSongs: allSongs.length,
    languageMatched: totalMatched,
    responseCount: paginated.length,
    timestamp: new Date().toISOString()
  };

  console.log(
    `[HomeDiagnostics:Songs] User: ${diagnostics.userId}, Languages: [${diagnostics.selectedLanguages.join(
      ', '
    )}], Available: ${diagnostics.availableSongs}, Matched: ${diagnostics.languageMatched}, Returned: ${
      diagnostics.responseCount
    }`
  );

  res.json({
    success: true,
    count: paginated.length,
    totalAvailable: totalMatched,
    data: paginated,
    diagnostics
  });
});

/**
 * GET /api/songs/home-base (or /api/songs/base-feed)
 * High-reliability independent base Home feed providing separate sections:
 * - Recommended (Base)
 * - Trending in Your Languages
 * - Recently Added
 * - Popular Songs
 * - All Available Catalogue Songs
 */
const handleHomeBaseFeed = async (req: Request, res: Response): Promise<void> => {
  const userId = (req as AuthenticatedRequest).userId;
  const safeUserId = userId ? `${userId.slice(0, 8)}...` : 'guest_user';
  const removedForUser = userId ? await SupabaseLibraryService.getRemovedSongIds(userId) : new Set<string>();
  const allSongs = getAllMasterSongs().filter((s) => !removedForUser.has(s.id));

  // Language resolution
  const langQuery = (req.query.language as string) || (req.query.languages as string) || (req.headers['x-user-languages'] as string) || '';
  let activeLanguages: string[] = [];

  if (langQuery && langQuery !== 'ALL') {
    activeLanguages = normalizeLanguageList(langQuery.split(',').map((l) => l.trim()));
  } else if (req.headers['x-user-languages']) {
    activeLanguages = normalizeLanguageList((req.headers['x-user-languages'] as string).split(',').map((l) => l.trim()));
  } else if (userId) {
    if (!syncStore.hasUserPreferences(userId)) {
      await SupabasePreferencesService.getUserPreferences(userId).catch(() => {});
    }
    const prefs = syncStore.getUserPreferences(userId);
    if (prefs.preferredLanguages && prefs.preferredLanguages.length > 0) {
      activeLanguages = normalizeLanguageList(prefs.preferredLanguages);
    }
  }

  // Filter songs matching active languages, or all songs if no languages chosen
  const matchingSongsRaw =
    activeLanguages.length > 0
      ? allSongs.filter((s) => isSongLanguageEligible(s, activeLanguages))
      : allSongs;

  // Deduplicate display sections by canonical identity (title+creator / videoId) while keeping full allAvailable
  const dedupSection = (list: SongMetadata[]): SongMetadata[] => {
    const seenIds = new Set<string>();
    const seenVideoIds = new Set<string>();
    const seenTitles = new Set<string>();
    const out: SongMetadata[] = [];
    for (const s of list) {
      if (!s?.id || seenIds.has(s.id)) continue;
      const vid = (s.videoId || '').trim();
      const normTitle = (s.title || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
      const creator = (s.composer || s.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const canonical = `${normTitle}::${creator}`;
      if (vid && seenVideoIds.has(vid)) continue;
      if (normTitle && seenTitles.has(canonical)) continue;
      seenIds.add(s.id);
      if (vid) seenVideoIds.add(vid);
      if (normTitle) seenTitles.add(canonical);
      out.push(s);
    }
    return out;
  };

  const uniqueMatching = dedupSection(matchingSongsRaw);

  // Separate sections
  const trending = uniqueMatching
    .filter((s) => (s.releaseYear || 2020) >= 2021)
    .slice(0, 16);

  const recentlyAdded = uniqueMatching
    .filter((s) => (s.releaseYear || 2020) >= 2022)
    .slice(0, 16);

  const popularSongs = uniqueMatching
    .slice()
    .sort((a, b) => (b.releaseYear || 2020) - (a.releaseYear || 2020))
    .slice(0, 16);

  const recommendedBase = uniqueMatching.slice(0, 16);

  const diagnostics = {
    userId: safeUserId,
    selectedLanguages: activeLanguages,
    supabaseStatus: process.env.SUPABASE_URL ? 'CONNECTED' : 'IN_MEMORY_STORE',
    availableSongs: allSongs.length,
    languageMatched: matchingSongsRaw.length,
    responseCount: matchingSongsRaw.length,
    timestamp: new Date().toISOString()
  };

  console.log(
    `[HomeDiagnostics:BaseFeed] User: ${diagnostics.userId}, Languages: [${diagnostics.selectedLanguages.join(
      ', '
    )}], Matched: ${matchingSongsRaw.length}, Trending: ${trending.length}, Popular: ${popularSongs.length}`
  );

  res.json({
    success: true,
    data: {
      recommended: recommendedBase,
      trending: trending.length > 0 ? trending : uniqueMatching.slice(0, 12),
      recentlyAdded: recentlyAdded.length > 0 ? recentlyAdded : uniqueMatching.slice(0, 12),
      popularSongs: popularSongs.length > 0 ? popularSongs : uniqueMatching.slice(0, 12),
      allAvailable: matchingSongsRaw,
      languages: activeLanguages,
      requiresLanguageSelection: activeLanguages.length === 0
    },
    diagnostics
  });
};

router.get('/home-base', optionalAuth, handleHomeBaseFeed);
router.get('/base-feed', optionalAuth, handleHomeBaseFeed);

router.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const result = songSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.errors });
    return;
  }

  // Enforce local-device-only policy: downloaded tracks must stay on local device storage
  if (result.data.source === 'DOWNLOADED' || result.data.id.startsWith('local_')) {
    res.status(400).json({
      success: false,
      message: 'Downloaded and local tracks are stored strictly on the local device and are not synced to Supabase/cloud.'
    });
    return;
  }

  const songData: SongMetadata = {
    ...result.data,
    createdAt: new Date().toISOString()
  };

  const saved = syncStore.saveSong(songData);
  const userId = (req as AuthenticatedRequest).userId!;
  await SupabaseLibraryService.restoreSongToUserLibrary(userId, saved.id).catch(() => {});
  res.status(201).json({ success: true, data: saved });
});

/**
 * GET /api/songs/library/removed
 * Return song IDs removed from the authenticated user's personal library
 */
router.get('/library/removed', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const removedSet = await SupabaseLibraryService.getRemovedSongIds(req.userId!);
    res.json({ success: true, data: Array.from(removedSet) });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to load removed library songs'
    });
  }
});

/**
 * DELETE /api/songs/library/:id
 * Remove a song ONLY from the authenticated user's personal library.
 * Preserves global song record, playlists, favorites, and listening stats.
 */
router.delete('/library/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const songId = (req.params.id || '').trim();
  if (!songId) {
    res.status(400).json({ success: false, message: 'Invalid song ID' });
    return;
  }

  try {
    const result = await SupabaseLibraryService.removeSongFromUserLibrary(userId, songId);
    RecommendationEngineService.invalidateUserCache(userId);
    res.json({
      success: true,
      message: 'Song removed from your library',
      id: songId,
      removedFromLibrary: true,
      totalRemovedCount: result.totalRemovedCount
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to remove song from library'
    });
  }
});

/**
 * POST /api/songs/library/remove
 * Alias for removing a song from the authenticated user's library
 */
router.post('/library/remove', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.userId!;
  const songId = typeof req.body?.songId === 'string' ? req.body.songId.trim() : '';
  if (!songId) {
    res.status(400).json({ success: false, message: 'songId is required' });
    return;
  }

  try {
    const result = await SupabaseLibraryService.removeSongFromUserLibrary(userId, songId);
    RecommendationEngineService.invalidateUserCache(userId);
    res.json({
      success: true,
      message: 'Song removed from your library',
      id: songId,
      removedFromLibrary: true,
      totalRemovedCount: result.totalRemovedCount
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to remove song from library'
    });
  }
});

const audioSourceRegistrationSchema = z.object({
  storageBucket: z.string().trim().min(1).max(120).optional(),
  storagePath: z.string().trim().min(1).max(500).optional(),
  directAudioUrl: z.string().trim().url().optional(),
  mimeType: z.string().trim().min(3).max(80).optional(),
  codec: z.string().trim().min(2).max(20).optional(),
  durationMs: z.number().nonnegative().default(0),
  licenseType: z.string().trim().min(2).max(64).default('LICENSED')
});

/**
 * HEAD & GET /api/songs/:id/stream
 * Streams authorized in-app audio with HTTP Range (206 Partial Content) support for seeking.
 * Never loads full audio files into server memory and never exposes private Supabase credentials.
 */
router.head('/:id/stream', async (req: Request, res: Response): Promise<void> => {
  const songId = (req.params.id || '').trim();
  if (!songId) {
    res.status(400).end();
    return;
  }
  const target = await StreamResolverService.resolvePlayableStream({ songId });
  if (!target) {
    res.status(404).end();
    return;
  }
  await StreamResolverService.pipeAudioStream(req, res, target, 'HEAD');
});

router.get('/:id/stream', async (req: Request, res: Response): Promise<void> => {
  const songId = (req.params.id || '').trim();
  if (!songId) {
    res.status(400).json({ success: false, message: 'Invalid song ID' });
    return;
  }
  const title = typeof req.query.title === 'string' ? req.query.title : undefined;
  const artist = typeof req.query.artist === 'string' ? req.query.artist : undefined;
  const target = await StreamResolverService.resolvePlayableStream({ songId, title, artist });
  if (!target) {
    res.status(404).json({
      success: false,
      code: 'AUDIO_STREAM_UNAVAILABLE',
      message: 'No authorized audio stream is available for in-app playback of this track.'
    });
    return;
  }
  await StreamResolverService.pipeAudioStream(req, res, target, 'GET');
});

/**
 * POST /api/songs/:id/audio-source
 * Registers an authorized audio storage reference (Supabase Storage path or licensed HTTPS URL).
 */
router.post('/:id/audio-source', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const songId = (req.params.id || '').trim();
  const parsed = audioSourceRegistrationSchema.safeParse(req.body || {});
  if (!songId || !parsed.success) {
    res.status(400).json({ success: false, message: 'Invalid audio source payload' });
    return;
  }
  const { storageBucket, storagePath, directAudioUrl, mimeType, codec, durationMs, licenseType } = parsed.data;
  if (!storagePath && !directAudioUrl) {
    res.status(400).json({ success: false, message: 'storagePath or directAudioUrl is required' });
    return;
  }
  if (directAudioUrl && !isAuthorizedPlayableAudioUrl(directAudioUrl)) {
    res.status(422).json({
      success: false,
      message: 'Only authorized direct HTTPS audio files are permitted; third-party webpage or preview URLs are rejected.'
    });
    return;
  }

  const inferred = inferAudioMimeAndCodec(storagePath || directAudioUrl || '', mimeType || '');
  const { record, storedInSupabase } = await StreamResolverService.upsertSupabaseAudioSource({
    songId,
    storageBucket,
    storagePath,
    directAudioUrl,
    mimeType: mimeType || inferred.mimeType,
    codec: codec || inferred.codec,
    durationMs,
    licenseType,
    isAuthorized: true
  });

  res.status(201).json({
    success: true,
    storedInSupabase,
    songId: record.songId,
    streamUrl: StreamResolverService.buildInternalStreamPath(songId),
    mimeType: record.mimeType,
    codec: record.codec
  });
});

router.get('/:id', (req: Request, res: Response): void => {
  const songId = req.params.id?.trim();
  if (!songId) {
    res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid song ID provided' });
    return;
  }

  const song = syncStore.getSongById(songId);
  if (song) {
    const cleanId = encodeURIComponent(song.id);
    const shareUrl = `https://syncwave.app/song/${cleanId}`;
    const shareMessage = `Listen to ${song.title} by ${song.artist} on SyncWave.\n\nListen here: ${shareUrl}`;
    res.json({
      success: true,
      data: {
        ...song,
        shareUrl,
        shareMessage
      }
    });
    return;
  }

  // Fallback to recommendation master catalog
  const catalogTrack = RecommendationEngineService.findTrackById(songId);
  if (catalogTrack) {
    const cleanId = encodeURIComponent(catalogTrack.id);
    const shareUrl = `https://syncwave.app/song/${cleanId}`;
    const shareMessage = `Listen to ${catalogTrack.title} by ${catalogTrack.artist} on SyncWave.\n\nListen here: ${shareUrl}`;
    res.json({
      success: true,
      data: {
        ...catalogTrack,
        shareUrl,
        shareMessage
      }
    });
    return;
  }

  res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Song not found or unavailable' });
});

router.delete('/:id', optionalAuth, (req: AuthenticatedRequest, res: Response): void => {
  if (!req.userId) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return;
  }
  const songId = req.params.id;
  const deleted = syncStore.deleteSong(songId);
  RecommendationEngineService.invalidateUserCache();
  res.json({
    success: true,
    message: deleted ? 'Song deleted successfully' : 'Song removed from library',
    id: songId
  });
});

router.get('/:id/stats', optionalAuth, (req: Request, res: Response): void => {
  const userId = (req as AuthenticatedRequest).userId || (req.headers['x-user-id'] as string) || 'guest_default_user';
  const songId = req.params.id;
  const userStats = syncStore.getUserSongStats(userId);
  const songStat = userStats.find((s) => s.songId === songId);
  const isFavorite = syncStore.isFavorite(userId, songId);

  if (!songStat) {
    const song = syncStore.getSongById(songId);
    res.json({
      success: true,
      stats: {
        songId,
        songName: song?.title || 'Unknown Song',
        playCount: 0,
        replayCount: 0,
        totalListeningDurationMs: 0,
        averageListeningDurationMs: 0,
        completionPercentage: 0,
        completedCount: 0,
        skipCount: 0,
        lastPlayedAt: null,
        isFavorite
      }
    });
    return;
  }

  res.json({
    success: true,
    stats: {
      ...songStat,
      isFavorite: isFavorite || songStat.isFavorite
    }
  });
});

export default router;

