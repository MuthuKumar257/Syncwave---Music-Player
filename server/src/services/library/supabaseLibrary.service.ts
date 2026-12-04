import { syncStore } from '../../db/store';

interface SupabaseCredentials {
  url: string;
  key: string;
}

export class SupabaseLibraryService {
  private static getCredentials(): SupabaseCredentials | null {
    const rawUrl = process.env.SUPABASE_URL || '';
    const rawKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      '';

    const url = rawUrl.trim().replace(/\/+$/, '');
    const key = rawKey.trim();
    if (!url || !key) return null;

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return null;
      return { url, key };
    } catch {
      return null;
    }
  }

  public static isConfigured(): boolean {
    return Boolean(this.getCredentials());
  }

  private static async supabaseRequest<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'DELETE';
      query?: string;
      body?: unknown;
      prefer?: string;
    } = {}
  ): Promise<T | null> {
    const creds = this.getCredentials();
    if (!creds) return null;

    const querySuffix = options.query ? `?${options.query}` : '';
    const url = `${creds.url}/rest/v1/${path}${querySuffix}`;

    const headers: Record<string, string> = {
      apikey: creds.key,
      Authorization: `Bearer ${creds.key}`,
      'Content-Type': 'application/json'
    };

    if (options.prefer) {
      headers['Prefer'] = options.prefer;
    }

    const res = await fetch(url, {
      method: options.method || 'GET',
      signal: AbortSignal.timeout(6000),
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Supabase library error (${res.status}): ${txt}`);
    }

    if (res.status === 204) return null;
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : null;
  }

  /**
   * Fetch all song IDs removed from the authenticated user's personal library
   */
  public static async getRemovedSongIds(userId: string): Promise<Set<string>> {
    if (!userId) return new Set();

    if (this.isConfigured()) {
      try {
        const rows = await this.supabaseRequest<Array<{ song_id: string }>>(
          'user_library_removals',
          {
            method: 'GET',
            query: `user_id=eq.${encodeURIComponent(userId)}&select=song_id`
          }
        );

        if (Array.isArray(rows)) {
          const merged = new Set<string>(syncStore.getUserRemovedLibrarySongs(userId));
          for (const row of rows) {
            if (row?.song_id) {
              merged.add(row.song_id);
              syncStore.removeSongFromUserLibrary(userId, row.song_id);
            }
          }
          return merged;
        }
      } catch (err: any) {
        if (!err?.message?.includes('PGRST205')) {
          console.warn('[SupabaseLibraryService] getRemovedSongIds error:', err?.message || err);
        }
      }
    }

    return syncStore.getUserRemovedLibrarySongs(userId);
  }

  /**
   * Remove a song from ONLY the specified user's library without deleting global songs,
   * playlists, favorites, or listening statistics.
   */
  public static async removeSongFromUserLibrary(
    userId: string,
    songId: string
  ): Promise<{ removed: boolean; totalRemovedCount: number }> {
    if (!userId || !songId) {
      throw new Error('Authenticated userId and songId are required');
    }

    if (this.isConfigured()) {
      try {
        await this.supabaseRequest('user_library_removals', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates',
          body: {
            user_id: userId,
            song_id: songId,
            removed_at: new Date().toISOString()
          }
        });
      } catch (err: any) {
        if (!err?.message?.includes('PGRST205')) {
          throw new Error(err?.message || 'Database error while removing song from library');
        }
      }
    }

    syncStore.removeSongFromUserLibrary(userId, songId);
    const allRemoved = syncStore.getUserRemovedLibrarySongs(userId);
    return {
      removed: true,
      totalRemovedCount: allRemoved.size
    };
  }

  /**
   * Restore a song back into a user's library
   */
  public static async restoreSongToUserLibrary(userId: string, songId: string): Promise<void> {
    if (!userId || !songId) return;

    if (this.isConfigured()) {
      try {
        await this.supabaseRequest('user_library_removals', {
          method: 'DELETE',
          query: `user_id=eq.${encodeURIComponent(userId)}&song_id=eq.${encodeURIComponent(songId)}`
        });
      } catch (err: any) {
        if (!err?.message?.includes('PGRST205')) {
          throw new Error(err?.message || 'Database error while restoring song to library');
        }
      }
    }

    syncStore.restoreSongToUserLibrary(userId, songId);
  }
}
