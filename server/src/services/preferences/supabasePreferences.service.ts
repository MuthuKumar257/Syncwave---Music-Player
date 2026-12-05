import { syncStore, UserMusicPreference } from '../../db/store';

export interface SupabasePreferencesResult {
  preferences: UserMusicPreference | null;
  source: 'SUPABASE' | 'LOCAL_STORE' | 'LOCAL_FALLBACK' | 'GUEST_MEMORY' | 'NEW_USER' | 'UNAVAILABLE';
  transientError: boolean;
}

function isGuestUser(userId?: string): boolean {
  return (
    !userId ||
    userId === 'guest_default_user' ||
    userId === 'guest_user' ||
    userId.startsWith('guest_')
  );
}

/**
 * Persistent preference storage service backed by Supabase `user_music_preferences`
 * with deterministic upsert on `user_id` and resilient error differentiation.
 */
export class SupabasePreferencesService {
  private static getCredentials(): { url: string; key: string } | null {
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

  static isConfigured(): boolean {
    return this.getCredentials() !== null;
  }

  private static mapRowToPreferences(userId: string, row: any): UserMusicPreference {
    const langs: string[] = Array.isArray(row.preferred_languages) ? row.preferred_languages : [];
    const artists: string[] = Array.isArray(row.selected_artists)
      ? row.selected_artists
      : Array.isArray(row.favourite_artists)
        ? row.favourite_artists
        : [];
    const directors: string[] = Array.isArray(row.selected_music_directors)
      ? row.selected_music_directors
      : Array.isArray(row.favourite_composers)
        ? row.favourite_composers
        : [];
    const singers: string[] = Array.isArray(row.favourite_singers) ? row.favourite_singers : [];
    const genres: string[] = Array.isArray(row.favourite_genres) ? row.favourite_genres : [];
    const movies: string[] = Array.isArray(row.favourite_movies) ? row.favourite_movies : [];
    const moods: string[] = Array.isArray(row.preferred_moods) ? row.preferred_moods : [];
    const completed = Boolean(
      row.onboarding_completed !== undefined && row.onboarding_completed !== null
        ? row.onboarding_completed
        : langs.length > 0
    );

    return {
      userId,
      preferredLanguages: langs,
      favouriteArtists: artists,
      favouriteComposers: directors,
      favouriteSingers: singers,
      favouriteGenres: genres,
      favouriteMovies: movies,
      preferredMoods: moods,
      hasCompletedOnboarding: completed,
      onboardingCompleted: completed,
      personalizationEnabled: row.personalization_enabled ?? true,
      historyEnabled: row.history_enabled ?? true,
      createdAt: row.created_at || undefined,
      updatedAt: row.updated_at || new Date().toISOString()
    };
  }

  private static async requestSupabase<T>(
    query: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: unknown;
      prefer?: string;
    } = {}
  ): Promise<T> {
    const creds = this.getCredentials();
    if (!creds) throw new Error('Supabase credentials are not configured');

    const res = await fetch(`${creds.url}/rest/v1/user_music_preferences${query}`, {
      method: options.method || 'GET',
      signal: AbortSignal.timeout(6000),
      headers: {
        apikey: creds.key,
        Authorization: `Bearer ${creds.key}`,
        'Content-Type': 'application/json',
        ...(options.prefer ? { Prefer: options.prefer } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Supabase HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const text = await res.text().catch(() => '');
    if (!text) return undefined as unknown as T;
    return JSON.parse(text) as T;
  }

  /**
   * Fetch user preferences and onboarding status.
   * Differentiates between a genuinely new user and a temporary Supabase outage.
   */
  static async getUserPreferences(userId: string): Promise<SupabasePreferencesResult> {
    if (isGuestUser(userId)) {
      return {
        preferences: syncStore.getUserPreferences(userId),
        source: 'GUEST_MEMORY',
        transientError: false
      };
    }

    const hasLocal = syncStore.hasUserPreferences(userId);
    if (this.isConfigured()) {
      try {
        const rows = await this.requestSupabase<any[]>(
          `?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
        );

        if (Array.isArray(rows) && rows.length > 0) {
          const mapped = this.mapRowToPreferences(userId, rows[0]);
          const hydrated = syncStore.hydrateUserPreferences(userId, mapped);
          return {
            preferences: hydrated,
            source: 'SUPABASE',
            transientError: false
          };
        }

        if (hasLocal) {
          const local = syncStore.getUserPreferences(userId);
          return {
            preferences: local,
            source: 'LOCAL_STORE',
            transientError: false
          };
        }

        return {
          preferences: syncStore.getUserPreferences(userId),
          source: 'NEW_USER',
          transientError: false
        };
      } catch (err: any) {
        console.warn('[SupabasePreferencesService] getUserPreferences error:', err?.message || err);
        if (hasLocal) {
          return {
            preferences: syncStore.getUserPreferences(userId),
            source: 'LOCAL_FALLBACK',
            transientError: true
          };
        }
        return {
          preferences: null,
          source: 'UNAVAILABLE',
          transientError: true
        };
      }
    }

    return {
      preferences: syncStore.getUserPreferences(userId),
      source: 'LOCAL_STORE',
      transientError: false
    };
  }

  /**
   * Upsert user preferences permanently into Supabase (single row per user_id).
   */
  static async upsertUserPreferences(
    userId: string,
    updates: Partial<UserMusicPreference>
  ): Promise<{ preferences: UserMusicPreference; storedInSupabase: boolean }> {
    const updated = syncStore.updateUserPreferences(userId, updates);
    if (isGuestUser(userId) || !this.isConfigured()) {
      return { preferences: updated, storedInSupabase: false };
    }

    const fullPayload = {
      user_id: userId,
      preferred_languages: updated.preferredLanguages,
      favourite_artists: updated.favouriteArtists,
      selected_artists: updated.favouriteArtists,
      favourite_composers: updated.favouriteComposers,
      selected_music_directors: updated.favouriteComposers,
      favourite_singers: updated.favouriteSingers,
      favourite_genres: updated.favouriteGenres,
      favourite_movies: updated.favouriteMovies,
      preferred_moods: updated.preferredMoods || [],
      onboarding_completed: Boolean(updated.hasCompletedOnboarding),
      personalization_enabled: updated.personalizationEnabled,
      history_enabled: updated.historyEnabled,
      updated_at: updated.updatedAt
    };

    try {
      const rows = await this.requestSupabase<any[]>('?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: fullPayload
      });
      if (Array.isArray(rows) && rows.length > 0) {
        const mapped = this.mapRowToPreferences(userId, rows[0]);
        const synced = syncStore.hydrateUserPreferences(userId, mapped);
        return { preferences: synced, storedInSupabase: true };
      }
      return { preferences: updated, storedInSupabase: true };
    } catch (err: any) {
      const msg = String(err?.message || err);
      // Graceful retry with legacy base column set if PostgREST schema lacks extended columns
      if (msg.includes('PGRST204') || msg.includes('42703') || msg.includes('column')) {
        try {
          await this.requestSupabase<any[]>('?on_conflict=user_id', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=representation',
            body: {
              user_id: userId,
              preferred_languages: updated.preferredLanguages,
              favourite_artists: updated.favouriteArtists,
              favourite_genres: updated.favouriteGenres,
              favourite_composers: updated.favouriteComposers,
              favourite_movies: updated.favouriteMovies,
              personalization_enabled: updated.personalizationEnabled,
              history_enabled: updated.historyEnabled,
              updated_at: updated.updatedAt
            }
          });
          return { preferences: updated, storedInSupabase: true };
        } catch (retryErr: any) {
          console.warn('[SupabasePreferencesService] upsert retry error:', retryErr?.message || retryErr);
        }
      } else {
        console.warn('[SupabasePreferencesService] upsert error:', msg);
      }
      return { preferences: updated, storedInSupabase: false };
    }
  }

  /**
   * Explicit user-initiated reset (Settings Reset Personalization — NEVER called on logout).
   */
  static async resetUserPreferences(userId: string): Promise<UserMusicPreference> {
    const reset = syncStore.resetUserPreferences(userId);
    if (isGuestUser(userId) || !this.isConfigured()) {
      return reset;
    }

    try {
      await this.requestSupabase(`?on_conflict=user_id`, {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          user_id: userId,
          preferred_languages: [],
          favourite_artists: [],
          selected_artists: [],
          favourite_composers: [],
          selected_music_directors: [],
          favourite_singers: [],
          favourite_genres: [],
          favourite_movies: [],
          preferred_moods: [],
          onboarding_completed: false,
          personalization_enabled: true,
          history_enabled: true,
          updated_at: reset.updatedAt
        }
      });
    } catch (err: any) {
      console.warn('[SupabasePreferencesService] reset error:', err?.message || err);
    }

    return reset;
  }
}
