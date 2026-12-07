import { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { syncStore } from '../../db/store';
import { RecommendationEngineService } from '../recommendation/recommendationEngine.service';
import { OpenAudioProvider, OpenAudioTrack } from '../search/openAudio.provider';
import {
  inferAudioFormatFromUrlOrMime,
  isPreviewOrSampleUrl,
  isSafePublicHttpsUrl,
  isWebpageOnlyUrl
} from '../download/fullAudioResolver.service';

export interface SongAudioSourceRecord {
  songId: string;
  storageBucket?: string;
  storagePath?: string;
  directAudioUrl?: string;
  mimeType: string;
  codec: string;
  durationMs: number;
  licenseType: string;
  isAuthorized: boolean;
  updatedAt: string;
}

export interface ResolvedStreamTarget {
  songId?: string;
  sourceKind: 'SUPABASE_STORAGE' | 'AUTHORIZED_HTTPS';
  storageBucket?: string;
  storagePath?: string;
  upstreamUrl: string;
  clientStreamUrl: string;
  mimeType: string;
  codec: string;
  durationMs: number;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  supportsRange: boolean;
  isFullSong: boolean;
  isPreview: false;
  licenseType: string;
}

const AUDIO_EXTENSION_MIME_MAP: Record<string, { mimeType: string; codec: string }> = {
  MP3: { mimeType: 'audio/mpeg', codec: 'mp3' },
  M4A: { mimeType: 'audio/mp4', codec: 'aac' },
  AAC: { mimeType: 'audio/aac', codec: 'aac' },
  FLAC: { mimeType: 'audio/flac', codec: 'flac' },
  OGG: { mimeType: 'audio/ogg', codec: 'vorbis' },
  OPUS: { mimeType: 'audio/ogg', codec: 'opus' },
  WAV: { mimeType: 'audio/wav', codec: 'pcm' },
  WEBM: { mimeType: 'audio/webm', codec: 'opus' }
};

export function inferAudioMimeAndCodec(urlOrPath: string, contentTypeHeader = ''): { mimeType: string; codec: string } {
  const fmt = inferAudioFormatFromUrlOrMime(urlOrPath, contentTypeHeader);
  return AUDIO_EXTENSION_MIME_MAP[fmt] || { mimeType: 'audio/mpeg', codec: 'mp3' };
}

export function isAuthorizedPlayableAudioUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (isPreviewOrSampleUrl(trimmed)) return false;
  if (isWebpageOnlyUrl(trimmed)) return false;
  if (/jiosaavn\.com|saavn\.com|gaana\.com|wynk\.in/i.test(trimmed)) return false;
  return isSafePublicHttpsUrl(trimmed);
}

const inMemoryAudioSources = new Map<string, SongAudioSourceRecord>();
let warnedMissingAudioTable = false;

function getSupabaseStorageConfig(): { url: string; key: string; defaultBucket: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const rawKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!rawUrl || !rawKey) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    return {
      url: rawUrl,
      key: rawKey,
      defaultBucket: (process.env.SUPABASE_AUDIO_BUCKET || 'syncwave-audio').trim()
    };
  } catch {
    return null;
  }
}

export class StreamResolverService {
  static registerAudioSource(record: Omit<SongAudioSourceRecord, 'updatedAt'>): SongAudioSourceRecord {
    const clean: SongAudioSourceRecord = {
      ...record,
      updatedAt: new Date().toISOString()
    };
    inMemoryAudioSources.set(record.songId, clean);
    return clean;
  }

  static async upsertSupabaseAudioSource(
    record: Omit<SongAudioSourceRecord, 'updatedAt'>
  ): Promise<{ record: SongAudioSourceRecord; storedInSupabase: boolean }> {
    const saved = this.registerAudioSource(record);
    const sb = getSupabaseStorageConfig();
    if (!sb) {
      return { record: saved, storedInSupabase: false };
    }

    try {
      const res = await fetch(`${sb.url}/rest/v1/song_audio_sources?on_conflict=song_id`, {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          song_id: saved.songId,
          storage_bucket: saved.storageBucket || null,
          storage_path: saved.storagePath || null,
          direct_audio_url: saved.directAudioUrl || null,
          mime_type: saved.mimeType,
          codec: saved.codec,
          duration_ms: saved.durationMs,
          license_type: saved.licenseType,
          is_authorized: saved.isAuthorized,
          updated_at: saved.updatedAt
        })
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (text.includes('PGRST205') && !warnedMissingAudioTable) {
          warnedMissingAudioTable = true;
          console.warn('[StreamResolverService] Table song_audio_sources not found in Supabase; keeping in-memory registry.');
        }
        return { record: saved, storedInSupabase: false };
      }

      return { record: saved, storedInSupabase: true };
    } catch {
      return { record: saved, storedInSupabase: false };
    }
  }

  static async lookupStoredAudioSource(songId: string): Promise<SongAudioSourceRecord | null> {
    if (!songId) return null;
    const cached = inMemoryAudioSources.get(songId);
    if (cached && cached.isAuthorized) return cached;

    const sb = getSupabaseStorageConfig();
    if (!sb) return null;

    try {
      const url = `${sb.url}/rest/v1/song_audio_sources?song_id=eq.${encodeURIComponent(songId)}&is_authorized=eq.true&limit=1`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4000),
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`
        }
      });
      if (!res.ok) return null;
      const rows: any[] = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) return null;
      const row = rows[0];
      const rec: SongAudioSourceRecord = {
        songId: String(row.song_id),
        storageBucket: row.storage_bucket || undefined,
        storagePath: row.storage_path || undefined,
        directAudioUrl: row.direct_audio_url || undefined,
        mimeType: row.mime_type || 'audio/mpeg',
        codec: row.codec || 'mp3',
        durationMs: Number(row.duration_ms || 0),
        licenseType: row.license_type || 'LICENSED',
        isAuthorized: Boolean(row.is_authorized),
        updatedAt: row.updated_at || new Date().toISOString()
      };
      inMemoryAudioSources.set(songId, rec);
      return rec;
    } catch {
      return null;
    }
  }

  static buildInternalStreamPath(songId: string): string {
    return `/api/songs/${encodeURIComponent(songId)}/stream`;
  }

  /**
   * Resolves a song by ID or title/artist to an authorized, range-streamable target.
   * Never exposes private Supabase credentials or third-party webpage URLs.
   */
  static async resolvePlayableStream(params: {
    songId?: string;
    title?: string;
    artist?: string;
  }): Promise<ResolvedStreamTarget | null> {
    const cleanSongId = (params.songId || '').trim();
    const cleanTitle = (params.title || '').trim();
    const cleanArtist = (params.artist || '').trim();

    // 1. Check registered / Supabase song_audio_sources record
    if (cleanSongId) {
      const stored = await this.lookupStoredAudioSource(cleanSongId);
      if (stored && stored.isAuthorized) {
        const sb = getSupabaseStorageConfig();
        if (stored.storagePath && sb) {
          const bucket = stored.storageBucket || sb.defaultBucket;
          const encodedPath = stored.storagePath.split('/').map(encodeURIComponent).join('/');
          return {
            songId: cleanSongId,
            sourceKind: 'SUPABASE_STORAGE',
            storageBucket: bucket,
            storagePath: stored.storagePath,
            upstreamUrl: `${sb.url}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodedPath}`,
            clientStreamUrl: this.buildInternalStreamPath(cleanSongId),
            mimeType: stored.mimeType,
            codec: stored.codec,
            durationMs: stored.durationMs || 240000,
            supportsRange: true,
            isFullSong: true,
            isPreview: false,
            licenseType: stored.licenseType || 'LICENSED'
          };
        }

        if (stored.directAudioUrl && isAuthorizedPlayableAudioUrl(stored.directAudioUrl)) {
          const { mimeType, codec } = inferAudioMimeAndCodec(stored.directAudioUrl, stored.mimeType);
          return {
            songId: cleanSongId,
            sourceKind: 'AUTHORIZED_HTTPS',
            upstreamUrl: stored.directAudioUrl,
            clientStreamUrl: this.buildInternalStreamPath(cleanSongId),
            mimeType,
            codec,
            durationMs: stored.durationMs || 240000,
            supportsRange: true,
            isFullSong: true,
            isPreview: false,
            licenseType: stored.licenseType || 'LICENSED'
          };
        }
      }

      // 2. Check syncStore & RecommendationEngineService catalog direct fullAudioUrl
      const storeSong = syncStore.getSongById(cleanSongId);
      if (storeSong?.fullAudioUrl && isAuthorizedPlayableAudioUrl(storeSong.fullAudioUrl)) {
        const { mimeType, codec } = inferAudioMimeAndCodec(storeSong.fullAudioUrl);
        return {
          songId: cleanSongId,
          sourceKind: 'AUTHORIZED_HTTPS',
          upstreamUrl: storeSong.fullAudioUrl,
          clientStreamUrl: this.buildInternalStreamPath(cleanSongId),
          mimeType,
          codec,
          durationMs: storeSong.durationMs || 240000,
          title: storeSong.title,
          artist: storeSong.artist,
          artworkUrl: storeSong.artworkUrl,
          supportsRange: true,
          isFullSong: true,
          isPreview: false,
          licenseType: 'CATALOG_LICENSED'
        };
      }

      const catSong = RecommendationEngineService.findTrackById(cleanSongId);
      if (catSong?.fullAudioUrl && isAuthorizedPlayableAudioUrl(catSong.fullAudioUrl)) {
        const { mimeType, codec } = inferAudioMimeAndCodec(catSong.fullAudioUrl);
        return {
          songId: cleanSongId,
          sourceKind: 'AUTHORIZED_HTTPS',
          upstreamUrl: catSong.fullAudioUrl,
          clientStreamUrl: this.buildInternalStreamPath(cleanSongId),
          mimeType,
          codec,
          durationMs: catSong.durationMs || 240000,
          title: catSong.title,
          artist: catSong.artist,
          artworkUrl: catSong.artworkUrl,
          supportsRange: true,
          isFullSong: true,
          isPreview: false,
          licenseType: 'CATALOG_LICENSED'
        };
      }
    }

    // 3. Open-licensed full-length catalog lookup (Jamendo Creative Commons / Internet Archive)
    const fallbackSong =
      cleanSongId
        ? syncStore.getSongById(cleanSongId) || RecommendationEngineService.findTrackById(cleanSongId)
        : undefined;
    const lookupTitle = cleanTitle || fallbackSong?.title || '';
    const lookupArtist = cleanArtist || fallbackSong?.artist || '';

    if (lookupTitle) {
      const openQuery = lookupArtist ? `${lookupTitle} ${lookupArtist}`.trim() : lookupTitle;
      const openTracks: OpenAudioTrack[] = await OpenAudioProvider.searchTracks(openQuery, 4).catch(() => []);
      const fullMatch =
        openTracks.find(
          (t) =>
            isAuthorizedPlayableAudioUrl(t.fullAudioUrl) &&
            t.durationMs >= 45000 &&
            (t.title.toLowerCase().includes(lookupTitle.toLowerCase()) ||
              lookupTitle.toLowerCase().includes(t.title.toLowerCase()))
        ) ||
        openTracks.find((t) => isAuthorizedPlayableAudioUrl(t.fullAudioUrl) && t.durationMs >= 45000);

      if (fullMatch?.fullAudioUrl) {
        const { mimeType, codec } = inferAudioMimeAndCodec(fullMatch.fullAudioUrl, fullMatch.fileFormat);
        const resolvedId = cleanSongId || fullMatch.id;
        this.registerAudioSource({
          songId: resolvedId,
          directAudioUrl: fullMatch.fullAudioUrl,
          mimeType,
          codec,
          durationMs: fullMatch.durationMs,
          licenseType: fullMatch.license || 'OPEN_LICENSE',
          isAuthorized: true
        });
        return {
          songId: resolvedId,
          sourceKind: 'AUTHORIZED_HTTPS',
          upstreamUrl: fullMatch.fullAudioUrl,
          clientStreamUrl: this.buildInternalStreamPath(resolvedId),
          mimeType,
          codec,
          durationMs: fullMatch.durationMs,
          title: fullMatch.title,
          artist: fullMatch.artist,
          artworkUrl: fullMatch.artworkUrl,
          supportsRange: true,
          isFullSong: true,
          isPreview: false,
          licenseType: fullMatch.license || 'OPEN_LICENSE'
        };
      }
    }

    return null;
  }

  /**
   * Streams audio bytes directly to the HTTP response without buffering full files in memory.
   * Supports HTTP Range requests (206 Partial Content) for smooth seeking on Web and Android.
   */
  static async pipeAudioStream(
    req: Request,
    res: Response,
    target: ResolvedStreamTarget,
    method: 'GET' | 'HEAD' = 'GET'
  ): Promise<void> {
    const upstreamHeaders: Record<string, string> = {};
    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
      upstreamHeaders['Range'] = rangeHeader.trim();
    }

    if (target.sourceKind === 'SUPABASE_STORAGE') {
      const sb = getSupabaseStorageConfig();
      if (!sb) {
        res.status(503).json({ success: false, message: 'Audio storage backend is not configured.' });
        return;
      }
      upstreamHeaders['apikey'] = sb.key;
      upstreamHeaders['Authorization'] = `Bearer ${sb.key}`;
    } else if (!isAuthorizedPlayableAudioUrl(target.upstreamUrl)) {
      res.status(403).json({ success: false, message: 'Audio stream URL is not authorized.' });
      return;
    }

    let currentUrl = target.upstreamUrl;
    let redirectCount = 0;
    const maxRedirects = 3;
    let upstream: globalThis.Response | null = null;

    while (redirectCount <= maxRedirects) {
      if (target.sourceKind !== 'SUPABASE_STORAGE' && !isSafePublicHttpsUrl(currentUrl)) {
        res.status(400).json({ success: false, message: 'Unsafe audio redirect target.' });
        return;
      }

      const attempt = await fetch(currentUrl, {
        method,
        headers: upstreamHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(30000)
      });

      if ([301, 302, 303, 307, 308].includes(attempt.status)) {
        redirectCount++;
        if (redirectCount > maxRedirects) {
          res.status(502).json({ success: false, message: 'Too many redirects from audio storage.' });
          return;
        }
        const location = attempt.headers.get('location');
        if (!location) {
          res.status(502).json({ success: false, message: 'Redirect missing location header.' });
          return;
        }
        currentUrl = new URL(location, currentUrl).href;
        continue;
      }

      upstream = attempt;
      break;
    }

    if (!upstream || (!upstream.ok && upstream.status !== 206)) {
      res.status(upstream?.status || 502).json({
        success: false,
        message: 'Unable to fetch authorized audio stream.'
      });
      return;
    }

    const rawCt = upstream.headers.get('content-type') || '';
    if (rawCt.includes('text/html') || rawCt.includes('application/json')) {
      res.status(422).json({ success: false, message: 'Upstream returned non-audio content.' });
      return;
    }

    const contentType = rawCt.startsWith('audio/') ? rawCt : target.mimeType || 'audio/mpeg';
    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  }
}
