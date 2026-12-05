import { create } from 'zustand';
import { Song, Playlist, MusicFolderEntry, SongOriginType, DownloadTask } from '../types';
import { localDb } from '../db/indexedDb';
import {
  isSupportedAudioFile,
  extractFileFormat,
  extractAudioMetadata,
  isDirectoryPickerSupported,
  pickMusicDirectoryHandle,
  queryDirectoryPermission,
  requestDirectoryPermission,
  scanDirectoryHandleRecursive,
  saveAudioToOpfsSongsFolder,
  deleteOpfsSongFile,
  scanOpfsSongsFolder,
  buildSongDedupeKey,
  deduplicateLibrarySongs,
  ScannedHandleEntry
} from '../services/localLibrarySync';
import {
  checkTrackFullDownloadAvailability,
  downloadWithResumeAndVerify,
  measureAudioBlobDurationMs,
  validateAudioBlobIntegrity,
  validateDownloadDuration
} from '../services/fullDownloadService';
import { usePlayerStore } from './usePlayerStore';
import { useRecommendationStore } from './useRecommendationStore';

const downloadControllers = new Map<string, AbortController>();

function readWebAuthContext(): { token: string | null; userId: string } {
  if (typeof localStorage === 'undefined') {
    return { token: null, userId: 'guest_user' };
  }
  const token = localStorage.getItem('syncwave_token');
  let userId = 'guest_user';
  try {
    const rawUser = localStorage.getItem('syncwave_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed?.id) userId = String(parsed.id);
    }
  } catch {
    // Ignore malformed user json
  }
  return { token, userId: token ? userId : 'guest_user' };
}

function getRemovedLibraryMetaKey(userId: string): string {
  return `removed_library_songs_${userId || 'guest_user'}`;
}

async function readRemovedLibrarySongIds(userId: string): Promise<string[]> {
  const key = getRemovedLibraryMetaKey(userId);
  const out = new Set<string>();
  try {
    if (typeof localDb.getMeta === 'function') {
      const metaVal = await localDb.getMeta<string[]>(key);
      if (Array.isArray(metaVal)) {
        metaVal.forEach((id) => typeof id === 'string' && out.add(id));
      }
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`syncwave_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => typeof id === 'string' && out.add(id));
        }
      }
    }
  } catch {}
  return Array.from(out);
}

async function persistRemovedLibrarySongIds(userId: string, ids: string[]): Promise<void> {
  const key = getRemovedLibraryMetaKey(userId);
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  try {
    if (typeof localDb.setMeta === 'function') {
      await localDb.setMeta(key, uniqueIds);
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`syncwave_${key}`, JSON.stringify(uniqueIds));
    }
  } catch {}
}

function normalizeServerSong(raw: any): Song {
  return {
    id: raw.id,
    title: raw.title || 'Untitled Track',
    artist:
      Array.isArray(raw.singers) && raw.singers.length > 0
        ? raw.singers.join(', ')
        : raw.artist || raw.composer || 'Unknown Artist',
    album: raw.movieName || raw.album || 'SyncWave',
    durationMs: Number(raw.durationMs) || 0,
    artworkUrl: raw.artworkUrl || undefined,
    uri: raw.uri || raw.fullAudioUrl || raw.previewUrl || undefined,
    source: raw.source || raw.sourcePlatform || 'OPEN_AUDIO',
    externalUrl: raw.externalUrl || raw.sourceUrl || undefined,
    composer: raw.composer || undefined,
    language: raw.language || undefined,
    genre: raw.genre || undefined,
    mood: raw.mood || undefined,
    videoId: raw.videoId || (typeof raw.id === 'string' && raw.id.startsWith('yt_') ? raw.id.replace('yt_', '') : undefined),
    createdAt: raw.createdAt || new Date().toISOString()
  };
}

function mapServerPlaylistToWeb(raw: any, fallbackUserId: string): Playlist {
  const songs: Song[] = Array.isArray(raw.songs) ? raw.songs.map(normalizeServerSong) : [];
  const songIds: string[] = Array.isArray(raw.songIds)
    ? raw.songIds
    : songs.map((s) => s.id);
  return {
    id: raw.id,
    userId: raw.userId || fallbackUserId,
    name: raw.name || 'Untitled Playlist',
    description: raw.description || '',
    artworkUrl: raw.artworkUrl || undefined,
    songIds,
    songs,
    songCount: typeof raw.songCount === 'number' ? raw.songCount : songIds.length,
    totalDurationMs:
      typeof raw.totalDurationMs === 'number'
        ? raw.totalDurationMs
        : songs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
    isFavorite: Boolean(raw.isFavorite),
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString()
  };
}

function buildSafeAudioFilename(title: string, artist: string, mimeTypeOrFormat: string): string {
  const cleanTitle = (title || 'SyncWave_Track').replace(/[<>:"/\\|?*]+/g, '').trim();
  const cleanArtist = (artist || 'Artist').replace(/[<>:"/\\|?*]+/g, '').trim();
  const lower = mimeTypeOrFormat.toLowerCase();
  const ext =
    lower.includes('flac')
      ? 'flac'
      : lower.includes('alac')
        ? 'alac'
        : lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')
          ? 'm4a'
          : lower.includes('mpeg') || lower.includes('mp3')
            ? 'mp3'
            : lower.includes('ogg')
              ? 'ogg'
              : lower.includes('opus')
                ? 'opus'
                : lower.includes('wav')
                  ? 'wav'
                  : 'mp3';
  return `${cleanTitle} - ${cleanArtist}.${ext}`;
}

async function persistBlobToSongsFolderAndDevice(
  blob: Blob,
  filename: string,
  triggerDiskDownload: boolean
): Promise<void> {
  // 1. Always persist into the app-designated offline OPFS `Songs` directory
  await saveAudioToOpfsSongsFolder(blob, filename);

  // 2. Also trigger save into device Downloads folder when requested
  if (triggerDiskDownload && typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      // Safe fallback in headless environments
    }
  }
}

async function buildSongFromScannedFile(
  entry: ScannedHandleEntry,
  folderId: string,
  folderName: string,
  originType: SongOriginType,
  existingId?: string,
  storeBlob = false
): Promise<Song> {
  const meta = await extractAudioMetadata(entry.file);
  const stableSlug = `${folderId}_${entry.relativePath}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    id: existingId || `folder_${stableSlug}`,
    title: meta.title,
    artist: meta.artist,
    album: meta.album || folderName || 'Local Music Folder',
    durationMs: meta.durationMs || 180000,
    blob: storeBlob ? entry.file : undefined,
    fileHandle: entry.fileHandle,
    artworkUrl: meta.artworkUrl,
    source: originType === 'DOWNLOADED' ? 'DOWNLOADED' : 'LOCAL',
    originType,
    fileFormat: meta.fileFormat,
    folderId,
    folderName,
    relativePath: entry.relativePath,
    lastModified: entry.file.lastModified,
    fileSize: entry.file.size,
    isLocal: true,
    storageLocation: 'LOCAL_DEVICE',
    localFileName: entry.file.name,
    createdAt: new Date().toISOString()
  };
}

let isSyncInFlight = false;
let lastSyncTimestamp = 0;

interface LibraryState {
  songs: Song[];
  rawSongCount: number;
  playlists: Playlist[];
  favorites: string[];
  musicFolders: MusicFolderEntry[];
  downloadTasks: DownloadTask[];
  downloadError: string | null;
  defaultFolderPromptDismissed: boolean;
  sourceFilter: 'ALL' | SongOriginType;
  searchQuery: string;
  isLoading: boolean;
  isSyncing: boolean;
  isSyncingPlaylists: boolean;
  playlistError: string | null;
  libraryError: string | null;
  removedLibrarySongIds: string[];
  removingSongIds: string[];
  lastSyncSummary: string | null;

  // Actions
  loadLibrary: () => Promise<void>;
  syncPlaylists: () => Promise<void>;
  fetchPlaylistDetails: (playlistId: string) => Promise<Playlist | null>;
  syncLibrary: (options?: { force?: boolean; quiet?: boolean }) => Promise<void>;
  addLocalFiles: (files: FileList | File[]) => Promise<void>;
  selectMusicFolder: (options?: { makeDefault?: boolean }) => Promise<'ADDED' | 'CANCELLED' | 'FALLBACK_REQUIRED'>;
  importFallbackFolderFiles: (files: FileList | File[], makeDefault?: boolean) => Promise<void>;
  setDefaultMusicFolder: (folderId: string) => Promise<void>;
  removeMusicFolder: (folderId: string) => Promise<void>;
  reauthorizeMusicFolder: (folderId: string) => Promise<void>;
  dismissDefaultFolderPrompt: () => Promise<void>;
  setSourceFilter: (filter: 'ALL' | SongOriginType) => void;
  removeSongFromLibrary: (id: string) => Promise<boolean>;
  deleteSong: (id: string) => Promise<void>;
  createPlaylist: (name: string, description?: string, artworkUrl?: string, initialSongs?: Song[]) => Promise<Playlist>;
  updatePlaylist: (
    playlistId: string,
    updates: { name?: string; description?: string; artworkUrl?: string; songIds?: string[]; songs?: Song[] }
  ) => Promise<Playlist | null>;
  renamePlaylist: (playlistId: string, newName: string) => Promise<void>;
  reorderPlaylistSongs: (playlistId: string, fromIndexOrSongIds: number | string[], toIndex?: number) => Promise<void>;
  addSongToPlaylist: (playlistId: string, songOrId: string | Song) => Promise<void>;
  addTracksToPlaylist: (playlistId: string, songs: Song[]) => Promise<number>;
  removeSongFromPlaylist: (playlistId: string, songId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  getPlaylistById: (playlistId: string) => Playlist | undefined;
  getPlaylistSongs: (playlistId: string) => Song[];
  clearPlaylistError: () => void;
  downloadOnlineTrackToLocal: (track: any) => Promise<Song>;
  pauseDownload: (taskId: string) => Promise<void>;
  resumeDownload: (taskId: string) => Promise<Song | null>;
  cancelDownload: (taskId: string) => Promise<void>;
  clearDownloadError: () => void;
  saveSongFileToDevice: (song: Song) => Promise<void>;
  isDownloaded: (trackId: string, title?: string) => boolean;
  toggleFavorite: (songId: string) => Promise<boolean>;
  addTracksToFavorites: (songs: Song[]) => Promise<{ addedCount: number; skippedCount: number }>;
  setSearchQuery: (query: string) => void;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  songs: [],
  rawSongCount: 0,
  playlists: [],
  favorites: [],
  musicFolders: [],
  downloadTasks: [],
  downloadError: null,
  defaultFolderPromptDismissed: true,
  sourceFilter: 'ALL',
  searchQuery: '',
  isLoading: false,
  isSyncing: false,
  isSyncingPlaylists: false,
  playlistError: null,
  libraryError: null,
  removedLibrarySongIds: [],
  removingSongIds: [],
  lastSyncSummary: null,

  loadLibrary: async () => {
    set({ isLoading: true });
    try {
      const { token, userId } = readWebAuthContext();
      const [rawSongs, allStoredPlaylists, favorites, storedFolders, promptDismissed, storedTasks, localRemovedIds] = await Promise.all([
        localDb.getAllSongs(),
        localDb.getAllPlaylists(),
        localDb.getFavorites(),
        localDb.getAllMusicFolders(),
        typeof localDb.getMeta === 'function' ? localDb.getMeta<boolean>('defaultFolderPromptDismissed') : Promise.resolve(undefined),
        typeof localDb.getAllDownloadTasks === 'function' ? localDb.getAllDownloadTasks() : Promise.resolve([]),
        readRemovedLibrarySongIds(userId)
      ]);

      let mergedRemovedIds = new Set<string>(localRemovedIds);
      if (token) {
        try {
          const res = await fetch('/api/songs/library/removed', {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const json = await res.json();
            if (json.success && Array.isArray(json.data)) {
              for (const rid of json.data) {
                if (typeof rid === 'string') mergedRemovedIds.add(rid);
              }
              await persistRemovedLibrarySongIds(userId, Array.from(mergedRemovedIds));
            }
          }
        } catch {}
      }

      const scopedPlaylists = allStoredPlaylists.filter((p) => {
        const owner = p.userId || 'guest_user';
        return owner === userId;
      });

      // Normalize any interrupted in-flight downloads from a previous reload so user can resume cleanly
      const normalizedTasks = storedTasks.map((t) =>
        t.status === 'downloading' || t.status === 'verifying'
          ? { ...t, status: 'failed' as const, error: t.error || 'Download interrupted. Tap Resume to continue.' }
          : t
      );

      // Normalize legacy local songs with originType & fileFormat
      const normalizedSongs = rawSongs.map((s) => ({
        ...s,
        originType:
          s.originType ||
          (s.source === 'DOWNLOADED' ? 'DOWNLOADED' : s.folderId ? 'FOLDER' : 'DEVICE'),
        fileFormat:
          s.fileFormat ||
          extractFileFormat(s.localFileName || s.uri || s.title, s.blob?.type || '')
      }));

      // Refresh permission statuses of saved handles without throwing
      const refreshedFolders: MusicFolderEntry[] = await Promise.all(
        storedFolders.map(async (f) => ({
          ...f,
          permissionState: f.handle ? await queryDirectoryPermission(f.handle) : f.permissionState
        }))
      );

      const dedupedAll = deduplicateLibrarySongs(normalizedSongs);
      const removedArr = Array.from(mergedRemovedIds);
      const visibleSongs = dedupedAll.filter((s) => !mergedRemovedIds.has(s.id));
      for (const removedId of removedArr) {
        useRecommendationStore.getState().removeTrackFromRecommendations(removedId);
      }

      set({
        songs: visibleSongs,
        rawSongCount: visibleSongs.length,
        playlists: scopedPlaylists,
        favorites,
        musicFolders: refreshedFolders,
        downloadTasks: normalizedTasks,
        removedLibrarySongIds: removedArr,
        defaultFolderPromptDismissed: Boolean(promptDismissed) || refreshedFolders.length > 0,
        isLoading: false
      });

      if (token) {
        await get().syncPlaylists();
      }

      // Automatically sync granted folders & OPFS Songs directory in background
      void get().syncLibrary({ quiet: true });
    } catch (e) {
      console.error('Failed to load library:', e);
      set({ isLoading: false });
    }
  },

  syncLibrary: async (options = {}) => {
    const now = Date.now();
    if (isSyncInFlight) return;
    if (!options.force && now - lastSyncTimestamp < 8000) return;

    isSyncInFlight = true;
    lastSyncTimestamp = now;
    if (!options.quiet) set({ isSyncing: true });

    try {
      const [dbSongs, storedFolders] = await Promise.all([
        localDb.getAllSongs(),
        localDb.getAllMusicFolders()
      ]);

      let added = 0;
      let removed = 0;
      const updatedFolders: MusicFolderEntry[] = [];

      // 1. Sync user-selected FileSystemDirectoryHandle folders
      for (const folder of storedFolders) {
        if (!folder.handle) {
          updatedFolders.push(folder);
          continue;
        }

        const perm = await queryDirectoryPermission(folder.handle);
        if (perm !== 'granted') {
          updatedFolders.push({ ...folder, permissionState: perm });
          continue;
        }

        const scanned = await scanDirectoryHandleRecursive(folder.handle);
        const existingInFolder = dbSongs.filter((s) => s.folderId === folder.id);
        const matchedExistingIds = new Set<string>();

        for (const entry of scanned) {
          const samePath = existingInFolder.find(
            (s) =>
              s.relativePath === entry.relativePath &&
              s.fileSize === entry.file.size &&
              s.lastModified === entry.file.lastModified
          );
          if (samePath) {
            matchedExistingIds.add(samePath.id);
            continue;
          }

          // Detect moved/renamed file within the folder
          const movedFile = existingInFolder.find(
            (s) =>
              !matchedExistingIds.has(s.id) &&
              s.localFileName === entry.file.name &&
              s.fileSize === entry.file.size &&
              s.lastModified === entry.file.lastModified
          );

          const built = await buildSongFromScannedFile(
            entry,
            folder.id,
            folder.name,
            'FOLDER',
            movedFile?.id
          );
          await localDb.saveSong(built);
          matchedExistingIds.add(built.id);
          if (!movedFile) added += 1;
        }

        // Remove songs deleted from the folder
        for (const oldSong of existingInFolder) {
          if (!matchedExistingIds.has(oldSong.id)) {
            await localDb.deleteSong(oldSong.id);
            removed += 1;
          }
        }

        updatedFolders.push({
          ...folder,
          permissionState: 'granted',
          lastScannedAt: new Date().toISOString(),
          trackCount: scanned.length
        });
      }

      for (const f of updatedFolders) {
        await localDb.saveMusicFolder(f);
      }

      // 2. Sync app-designated OPFS `Songs` folder (offline downloads)
      const opfsEntries = await scanOpfsSongsFolder();
      const refreshedAfterFolders = await localDb.getAllSongs();
      const opfsSongsInDb = refreshedAfterFolders.filter(
        (s) => s.folderId === 'opfs_songs_dir'
      );
      const matchedOpfsIds = new Set<string>();

      for (const entry of opfsEntries) {
        const existingMatch = refreshedAfterFolders.find(
          (s) =>
            (s.folderId === 'opfs_songs_dir' && s.localFileName === entry.file.name) ||
            (s.source === 'DOWNLOADED' && s.localFileName === entry.file.name)
        );
        if (existingMatch) {
          matchedOpfsIds.add(existingMatch.id);
          continue;
        }
        const opfsSong = await buildSongFromScannedFile(
          entry,
          'opfs_songs_dir',
          'Songs',
          'DOWNLOADED',
          undefined,
          true
        );
        await localDb.saveSong(opfsSong);
        matchedOpfsIds.add(opfsSong.id);
        added += 1;
      }

      for (const staleOpfs of opfsSongsInDb) {
        if (!matchedOpfsIds.has(staleOpfs.id)) {
          await localDb.deleteSong(staleOpfs.id);
          removed += 1;
        }
      }

      // Reload & deduplicate
      const finalDbSongs = await localDb.getAllSongs();
      const normalized = finalDbSongs.map((s) => ({
        ...s,
        originType:
          s.originType ||
          (s.source === 'DOWNLOADED' ? 'DOWNLOADED' : s.folderId ? 'FOLDER' : 'DEVICE'),
        fileFormat:
          s.fileFormat ||
          extractFileFormat(s.localFileName || s.uri || s.title, s.blob?.type || '')
      }));
      const removedSet = new Set(get().removedLibrarySongIds);
      const deduped = deduplicateLibrarySongs(normalized).filter((s) => !removedSet.has(s.id));

      const summaryParts: string[] = [];
      if (added > 0) summaryParts.push(`+${added} added`);
      if (removed > 0) summaryParts.push(`-${removed} removed`);

      set({
        songs: deduped,
        rawSongCount: deduped.length,
        musicFolders: updatedFolders,
        isSyncing: false,
        lastSyncSummary:
          summaryParts.length > 0
            ? `Synced (${summaryParts.join(', ')})`
            : options.quiet
              ? get().lastSyncSummary
              : 'Library up to date'
      });
    } catch (err) {
      console.error('Library sync failed:', err);
      set({ isSyncing: false });
    } finally {
      isSyncInFlight = false;
    }
  },

  addLocalFiles: async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => isSupportedAudioFile(f.name, f.type));
    if (fileArray.length === 0) return;

    const existingSongs = await localDb.getAllSongs();
    const existingKeys = new Set(existingSongs.map((s) => buildSongDedupeKey(s)));

    for (const file of fileArray) {
      const meta = await extractAudioMetadata(file);
      const candidate: Song = {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        title: meta.title,
        artist: meta.artist,
        album: meta.album || 'Device Library',
        durationMs: meta.durationMs || 180000,
        blob: file,
        artworkUrl: meta.artworkUrl,
        source: 'LOCAL',
        originType: 'DEVICE',
        fileFormat: meta.fileFormat,
        folderName: 'Device Library',
        fileSize: file.size,
        lastModified: file.lastModified,
        isLocal: true,
        storageLocation: 'LOCAL_DEVICE',
        localFileName: file.name,
        createdAt: new Date().toISOString()
      };

      const key = buildSongDedupeKey(candidate);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      await localDb.saveSong(candidate);
    }

    await get().loadLibrary();
  },

  selectMusicFolder: async (options = {}) => {
    if (!isDirectoryPickerSupported()) {
      return 'FALLBACK_REQUIRED';
    }
    try {
      const dirHandle = await pickMusicDirectoryHandle();
      if (!dirHandle) return 'CANCELLED';

      const existing = await localDb.getAllMusicFolders();
      // Reuse existing entry if user picked the same handle
      let targetFolder: MusicFolderEntry | undefined;
      for (const f of existing) {
        if (f.handle && typeof f.handle.isSameEntry === 'function') {
          try {
            if (await f.handle.isSameEntry(dirHandle)) {
              targetFolder = f;
              break;
            }
          } catch {
            // Ignore comparison failure
          }
        }
      }

      const makeDefault = options.makeDefault ?? existing.length === 0;
      const folderId = targetFolder?.id || `dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      if (makeDefault) {
        for (const f of existing) {
          if (f.id !== folderId && f.isDefault) {
            await localDb.saveMusicFolder({ ...f, isDefault: false });
          }
        }
      }

      const folderEntry: MusicFolderEntry = {
        id: folderId,
        name: dirHandle.name || 'Music Folder',
        isDefault: makeDefault || Boolean(targetFolder?.isDefault),
        handle: dirHandle,
        permissionState: 'granted',
        addedAt: targetFolder?.addedAt || new Date().toISOString(),
        lastScannedAt: new Date().toISOString(),
        trackCount: targetFolder?.trackCount || 0
      };

      await localDb.saveMusicFolder(folderEntry);
      await localDb.setMeta('defaultFolderPromptDismissed', true);
      set({ defaultFolderPromptDismissed: true });

      await get().syncLibrary({ force: true });
      return 'ADDED';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'CANCELLED';
      console.error('Failed selecting folder:', err);
      return 'CANCELLED';
    }
  },

  importFallbackFolderFiles: async (files: FileList | File[], makeDefault?: boolean) => {
    const fileArray = Array.from(files).filter((f) => isSupportedAudioFile(f.name, f.type));
    if (fileArray.length === 0) return;

    const firstRel = (fileArray[0] as any).webkitRelativePath || '';
    const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Selected Music Folder';
    const folderId = `fallback_${folderName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

    const existing = await localDb.getAllMusicFolders();
    const shouldBeDefault = makeDefault ?? existing.length === 0;
    if (shouldBeDefault) {
      for (const f of existing) {
        if (f.id !== folderId && f.isDefault) {
          await localDb.saveMusicFolder({ ...f, isDefault: false });
        }
      }
    }

    const existingSongs = await localDb.getAllSongs();
    const existingKeys = new Set(existingSongs.map((s) => buildSongDedupeKey(s)));
    let importedCount = 0;

    for (const file of fileArray) {
      const relPath = (file as any).webkitRelativePath || file.name;
      const meta = await extractAudioMetadata(file);
      const song: Song = {
        id: `folder_${folderId}_${relPath.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        title: meta.title,
        artist: meta.artist,
        album: meta.album || folderName,
        durationMs: meta.durationMs || 180000,
        blob: file,
        artworkUrl: meta.artworkUrl,
        source: 'LOCAL',
        originType: 'FOLDER',
        fileFormat: meta.fileFormat,
        folderId,
        folderName,
        relativePath: relPath,
        lastModified: file.lastModified,
        fileSize: file.size,
        isLocal: true,
        storageLocation: 'LOCAL_DEVICE',
        localFileName: file.name,
        createdAt: new Date().toISOString()
      };
      const key = buildSongDedupeKey(song);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      await localDb.saveSong(song);
      importedCount += 1;
    }

    await localDb.saveMusicFolder({
      id: folderId,
      name: folderName,
      isDefault: shouldBeDefault,
      permissionState: 'fallback',
      addedAt: new Date().toISOString(),
      lastScannedAt: new Date().toISOString(),
      trackCount: importedCount
    });
    await localDb.setMeta('defaultFolderPromptDismissed', true);
    set({ defaultFolderPromptDismissed: true, lastSyncSummary: `Imported ${importedCount} tracks from ${folderName}` });
    await get().loadLibrary();
  },

  setDefaultMusicFolder: async (folderId: string) => {
    const folders = await localDb.getAllMusicFolders();
    for (const f of folders) {
      await localDb.saveMusicFolder({ ...f, isDefault: f.id === folderId });
    }
    const updated = folders.map((f) => ({ ...f, isDefault: f.id === folderId }));
    set({ musicFolders: updated });
  },

  removeMusicFolder: async (folderId: string) => {
    const songs = await localDb.getAllSongs();
    for (const s of songs) {
      if (s.folderId === folderId) {
        await localDb.deleteSong(s.id);
      }
    }
    await localDb.deleteMusicFolder(folderId);
    await get().loadLibrary();
  },

  reauthorizeMusicFolder: async (folderId: string) => {
    const folders = await localDb.getAllMusicFolders();
    const folder = folders.find((f) => f.id === folderId);
    if (!folder?.handle) return;
    const perm = await requestDirectoryPermission(folder.handle);
    await localDb.saveMusicFolder({ ...folder, permissionState: perm });
    if (perm === 'granted') {
      await get().syncLibrary({ force: true });
    } else {
      set({
        musicFolders: folders.map((f) => (f.id === folderId ? { ...f, permissionState: perm } : f))
      });
    }
  },

  dismissDefaultFolderPrompt: async () => {
    await localDb.setMeta('defaultFolderPromptDismissed', true);
    set({ defaultFolderPromptDismissed: true });
  },

  setSourceFilter: (sourceFilter) => set({ sourceFilter }),

  removeSongFromLibrary: async (id: string) => {
    if (!id) return false;
    if (get().removingSongIds.includes(id)) {
      return false;
    }

    const { token, userId } = readWebAuthContext();
    set((state) => ({
      removingSongIds: [...state.removingSongIds, id],
      libraryError: null
    }));

    try {
      // 1. If authenticated, persist user-specific library removal to backend / Supabase first and verify response
      if (token) {
        const res = await fetch(`/api/songs/library/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const msg = errBody?.message || `Failed to remove song from library (${res.status})`;
          set({ libraryError: msg });
          throw new Error(msg);
        }
        const json = await res.json();
        if (!json?.success) {
          const msg = json?.message || 'Library removal rejected by server';
          set({ libraryError: msg });
          throw new Error(msg);
        }
      }

      // 2. Persist user-specific removal locally (never deletes global DB songs, downloaded files, playlists, favorites, or history)
      const nextRemoved = Array.from(new Set([...get().removedLibrarySongIds, id]));
      await persistRemovedLibrarySongIds(userId, nextRemoved);

      // 3. Immediately update UI library songs & count
      set((state) => {
        const remaining = state.songs.filter((s) => s.id !== id);
        return {
          songs: remaining,
          rawSongCount: remaining.length,
          removedLibrarySongIds: nextRemoved,
          libraryError: null
        };
      });

      // 4. Remove from upcoming queue (active playing track finishes smoothly) & recommendations
      try {
        usePlayerStore.getState().removeUpcomingSongFromQueue(id);
      } catch {}
      try {
        useRecommendationStore.getState().removeTrackFromRecommendations(id);
      } catch {}

      return true;
    } finally {
      set((state) => ({
        removingSongIds: state.removingSongIds.filter((x) => x !== id)
      }));
    }
  },

  deleteSong: async (id: string) => {
    const existing = get().songs.find((s) => s.id === id);
    if (existing) {
      // Explicit downloaded audio file deletion (when requested via Downloads)
      if (existing.localFileName || existing.folderId === 'opfs_songs_dir' || existing.source === 'DOWNLOADED') {
        const fname = existing.localFileName || `${existing.id}.m4a`;
        await deleteOpfsSongFile(fname);
      }
      const { token } = readWebAuthContext();
      if (token) {
        try {
          await fetch(`/api/songs/library/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` }
          });
        } catch {}
      }
    }

    await localDb.deleteSong(id);

    try {
      usePlayerStore.getState().removeUpcomingSongFromQueue(id);
    } catch {}
    try {
      useRecommendationStore.getState().removeTrackFromRecommendations(id);
    } catch {}

    await get().loadLibrary();
  },

  syncPlaylists: async () => {
    const { token, userId } = readWebAuthContext();
    if (!token) return;

    set({ isSyncingPlaylists: true, playlistError: null });
    try {
      const res = await fetch('/api/playlists', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        throw new Error(`Failed to load playlists (${res.status})`);
      }
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const cloudPlaylists = json.data.map((row: any) => mapServerPlaylistToWeb(row, userId));
        const allStored = await localDb.getAllPlaylists();
        const existingLocalById = new Map(allStored.map((p) => [p.id, p]));

        for (const oldPl of allStored) {
          if ((oldPl.userId || 'guest_user') === userId && !cloudPlaylists.some((cp: Playlist) => cp.id === oldPl.id)) {
            await localDb.deletePlaylist(oldPl.id);
          }
        }
        const mergedPlaylists: Playlist[] = [];
        for (const cp of cloudPlaylists) {
          const prevLocal = existingLocalById.get(cp.id);
          const mergedSongs = (cp.songIds || []).map((id: string) => {
            const fromCloud = cp.songs?.find((s: Song) => s.id === id);
            const fromLocal = prevLocal?.songs?.find((s: Song) => s.id === id);
            if (fromCloud && fromCloud.artist !== 'Unknown Artist') return fromCloud;
            return fromLocal || fromCloud;
          }).filter(Boolean) as Song[];

          const merged: Playlist = {
            ...cp,
            songs: mergedSongs,
            songCount: cp.songIds.length
          };
          await localDb.savePlaylist(merged);
          mergedPlaylists.push(merged);
        }

        set({ playlists: mergedPlaylists, isSyncingPlaylists: false, playlistError: null });
        return;
      }
    } catch (err: any) {
      set({
        isSyncingPlaylists: false,
        playlistError: err?.message || 'Unable to sync playlists right now.'
      });
      return;
    }
    set({ isSyncingPlaylists: false });
  },

  fetchPlaylistDetails: async (playlistId: string) => {
    const { token, userId } = readWebAuthContext();
    const localExisting = get().playlists.find((p) => p.id === playlistId) || null;

    if (!token) {
      return localExisting;
    }

    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 404) {
        await localDb.deletePlaylist(playlistId);
        set((state) => ({
          playlists: state.playlists.filter((p) => p.id !== playlistId),
          playlistError: null
        }));
        return null;
      }
      if (!res.ok) {
        throw new Error(`Failed to fetch playlist (${res.status})`);
      }
      const json = await res.json();
      if (json.success && json.data) {
        const mapped = mapServerPlaylistToWeb(json.data, userId);
        const mergedSongs = mapped.songIds.map((id) => {
          const fromCloud = mapped.songs?.find((s) => s.id === id);
          const fromLocal = localExisting?.songs?.find((s) => s.id === id) || get().songs.find((s) => s.id === id);
          if (fromCloud && fromCloud.artist !== 'Unknown Artist') return fromCloud;
          return fromLocal || fromCloud;
        }).filter(Boolean) as Song[];

        const finalPl: Playlist = {
          ...mapped,
          songs: mergedSongs,
          songCount: mapped.songIds.length
        };
        await localDb.savePlaylist(finalPl);
        set((state) => ({
          playlists: state.playlists.some((p) => p.id === finalPl.id)
            ? state.playlists.map((p) => (p.id === finalPl.id ? finalPl : p))
            : [finalPl, ...state.playlists],
          playlistError: null
        }));
        return finalPl;
      }
    } catch (err: any) {
      set({ playlistError: err?.message || 'Failed to refresh playlist details.' });
    }
    return localExisting;
  },

  createPlaylist: async (name: string, description?: string, artworkUrl?: string, initialSongs?: Song[]) => {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Playlist name is required.');
    }

    const { token, userId } = readWebAuthContext();
    const initialList = Array.isArray(initialSongs) ? initialSongs : [];
    const dedupedSongs: Song[] = [];
    const seenIds = new Set<string>();
    for (const s of initialList) {
      if (s?.id && !seenIds.has(s.id)) {
        seenIds.add(s.id);
        dedupedSongs.push(s);
      }
    }

    const now = new Date().toISOString();
    const localPlaylist: Playlist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      name: trimmed,
      description: description?.trim() || '',
      artworkUrl: artworkUrl?.trim() || undefined,
      songIds: dedupedSongs.map((s) => s.id),
      songs: dedupedSongs,
      songCount: dedupedSongs.length,
      totalDurationMs: dedupedSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      createdAt: now,
      updatedAt: now
    };

    if (token) {
      const res = await fetch('/api/playlists', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: localPlaylist.name,
          description: localPlaylist.description,
          artworkUrl: localPlaylist.artworkUrl,
          songIds: localPlaylist.songIds,
          songs: dedupedSongs
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to create playlist (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
      const json = await res.json();
      if (json.success && json.data) {
        const synced = mapServerPlaylistToWeb(json.data, userId);
        const withLocalSongs: Playlist = {
          ...synced,
          songs: dedupedSongs.length > 0 ? dedupedSongs : synced.songs
        };
        await localDb.savePlaylist(withLocalSongs);
        set((state) => ({
          playlists: [withLocalSongs, ...state.playlists],
          playlistError: null
        }));
        return withLocalSongs;
      }
    }

    await localDb.savePlaylist(localPlaylist);
    set((state) => ({
      playlists: [localPlaylist, ...state.playlists],
      playlistError: null
    }));
    return localPlaylist;
  },

  updatePlaylist: async (
    playlistId: string,
    updates: { name?: string; description?: string; artworkUrl?: string; songIds?: string[]; songs?: Song[] }
  ) => {
    const existing = get().playlists.find((p) => p.id === playlistId);
    if (!existing) return null;

    const { token, userId } = readWebAuthContext();
    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    if (!nextName) {
      throw new Error('Playlist name cannot be empty.');
    }

    const candidateSongPool = [
      ...(updates.songs || []),
      ...(existing.songs || []),
      ...get().songs
    ];
    const songById = new Map(candidateSongPool.map((s) => [s.id, s]));

    const nextSongIds = Array.isArray(updates.songIds)
      ? Array.from(new Set(updates.songIds.filter(Boolean)))
      : existing.songIds;
    const nextSongs = nextSongIds.map((id) => songById.get(id)).filter(Boolean) as Song[];

    const updatedLocal: Playlist = {
      ...existing,
      userId: existing.userId || userId,
      name: nextName,
      description: updates.description !== undefined ? updates.description : existing.description,
      artworkUrl: updates.artworkUrl !== undefined ? (updates.artworkUrl || undefined) : existing.artworkUrl,
      songIds: nextSongIds,
      songs: nextSongs,
      songCount: nextSongIds.length,
      totalDurationMs: nextSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      updatedAt: new Date().toISOString()
    };

    if (token) {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: updatedLocal.name,
          description: updatedLocal.description ?? '',
          artworkUrl: updatedLocal.artworkUrl ?? null,
          songIds: updates.songIds !== undefined ? nextSongIds : undefined,
          songs: updates.songs
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to save playlist changes (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
      const json = await res.json();
      if (json.success && json.data) {
        const cloudMapped = mapServerPlaylistToWeb(json.data, userId);
        const merged: Playlist = {
          ...cloudMapped,
          songs: nextSongs.length > 0 ? nextSongs : cloudMapped.songs
        };
        await localDb.savePlaylist(merged);
        set((state) => ({
          playlists: state.playlists.map((p) => (p.id === playlistId ? merged : p)),
          playlistError: null
        }));
        return merged;
      }
    }

    await localDb.savePlaylist(updatedLocal);
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === playlistId ? updatedLocal : p)),
      playlistError: null
    }));
    return updatedLocal;
  },

  renamePlaylist: async (playlistId: string, newName: string) => {
    await get().updatePlaylist(playlistId, { name: newName });
  },

  reorderPlaylistSongs: async (
    playlistId: string,
    fromIndexOrSongIds: number | string[],
    toIndex?: number
  ) => {
    const playlist = get().playlists.find((p) => p.id === playlistId);
    if (!playlist) return;

    let nextSongIds: string[];
    if (Array.isArray(fromIndexOrSongIds)) {
      nextSongIds = Array.from(new Set(fromIndexOrSongIds.filter(Boolean)));
    } else if (typeof fromIndexOrSongIds === 'number' && typeof toIndex === 'number') {
      if (
        fromIndexOrSongIds < 0 ||
        fromIndexOrSongIds >= playlist.songIds.length ||
        toIndex < 0 ||
        toIndex >= playlist.songIds.length
      ) {
        return;
      }
      nextSongIds = [...playlist.songIds];
      const [movedId] = nextSongIds.splice(fromIndexOrSongIds, 1);
      nextSongIds.splice(toIndex, 0, movedId);
    } else {
      return;
    }

    await get().updatePlaylist(playlistId, { songIds: nextSongIds });
  },

  addSongToPlaylist: async (playlistId: string, songOrId: string | Song) => {
    const songObj =
      typeof songOrId === 'string'
        ? get().songs.find((s) => s.id === songOrId)
        : songOrId;
    const songId = typeof songOrId === 'string' ? songOrId : songOrId.id;
    const playlist = get().playlists.find((p) => p.id === playlistId);
    if (!playlist || !songId) return;
    if (playlist.songIds.includes(songId)) return;

    const { token } = readWebAuthContext();
    if (token) {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}/songs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          songId,
          song: songObj
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to add song (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
    }

    const nextIds = [...playlist.songIds, songId];
    const nextSongs = [
      ...(playlist.songs || []),
      ...(songObj ? [songObj] : [])
    ];
    const updated: Playlist = {
      ...playlist,
      songIds: nextIds,
      songs: nextSongs,
      songCount: nextIds.length,
      totalDurationMs: nextSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      updatedAt: new Date().toISOString()
    };
    await localDb.savePlaylist(updated);
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
      playlistError: null
    }));
  },

  addTracksToPlaylist: async (playlistId: string, songsToAdd: Song[]) => {
    const playlist = get().playlists.find((p) => p.id === playlistId);
    if (!playlist || !Array.isArray(songsToAdd) || songsToAdd.length === 0) return 0;

    const existingSet = new Set(playlist.songIds);
    const uniqueNew = songsToAdd.filter((s) => {
      if (!s?.id || existingSet.has(s.id)) return false;
      existingSet.add(s.id);
      return true;
    });

    if (uniqueNew.length === 0) return 0;

    const { token } = readWebAuthContext();
    if (token) {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}/songs/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ songs: uniqueNew })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to add songs (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
    }

    const nextIds = [...playlist.songIds, ...uniqueNew.map((s) => s.id)];
    const nextSongs = [...(playlist.songs || []), ...uniqueNew];
    const updated: Playlist = {
      ...playlist,
      songIds: nextIds,
      songs: nextSongs,
      songCount: nextIds.length,
      totalDurationMs: nextSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      updatedAt: new Date().toISOString()
    };
    await localDb.savePlaylist(updated);
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
      playlistError: null
    }));
    return uniqueNew.length;
  },

  removeSongFromPlaylist: async (playlistId: string, songId: string) => {
    const playlist = get().playlists.find((p) => p.id === playlistId);
    if (!playlist) return;

    const { token } = readWebAuthContext();
    if (token) {
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(playlistId)}/songs/${encodeURIComponent(songId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to remove song (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
    }

    const nextIds = playlist.songIds.filter((id) => id !== songId);
    const nextSongs = (playlist.songs || []).filter((s) => s.id !== songId);
    const updated: Playlist = {
      ...playlist,
      songIds: nextIds,
      songs: nextSongs,
      songCount: nextIds.length,
      totalDurationMs: nextSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      updatedAt: new Date().toISOString()
    };
    await localDb.savePlaylist(updated);
    set((state) => ({
      playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
      playlistError: null
    }));
  },

  deletePlaylist: async (playlistId: string) => {
    const { token } = readWebAuthContext();
    if (token) {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok && res.status !== 404) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.message || `Failed to delete playlist (${res.status})`;
        set({ playlistError: msg });
        throw new Error(msg);
      }
    }

    await localDb.deletePlaylist(playlistId);
    set((state) => ({
      playlists: state.playlists.filter((p) => p.id !== playlistId),
      playlistError: null
    }));
  },

  getPlaylistById: (playlistId: string) => {
    return get().playlists.find((p) => p.id === playlistId);
  },

  getPlaylistSongs: (playlistId: string) => {
    const playlist = get().playlists.find((p) => p.id === playlistId);
    if (!playlist) return [];
    const librarySongs = get().songs;
    const queueSongs = usePlayerStore.getState().queue || [];
    const currentSong = usePlayerStore.getState().currentSong;

    return (playlist.songIds || [])
      .map((id) => {
        return (
          librarySongs.find((s) => s.id === id) ||
          playlist.songs?.find((s) => s.id === id) ||
          queueSongs.find((s) => s.id === id) ||
          (currentSong?.id === id ? currentSong : undefined)
        );
      })
      .filter((s): s is Song => Boolean(s));
  },

  clearPlaylistError: () => set({ playlistError: null }),

  isDownloaded: (trackId: string, title?: string) => {
    const { songs } = get();
    const normTitle = title?.toLowerCase().trim();
    return songs.some(
      (s) =>
        (s.originType === 'DOWNLOADED' || s.source === 'DOWNLOADED') &&
        (s.id === trackId ||
          s.id === `local_dl_${trackId}` ||
          (normTitle ? s.title.toLowerCase().trim() === normTitle : s.title.toLowerCase() === trackId.toLowerCase()))
    );
  },

  clearDownloadError: () => set({ downloadError: null }),

  pauseDownload: async (taskId: string) => {
    const controller = downloadControllers.get(taskId);
    if (controller) {
      controller.abort('PAUSED_BY_USER');
      downloadControllers.delete(taskId);
    }
    const existing = await localDb.getDownloadTaskById(taskId);
    if (existing) {
      const updated: DownloadTask = {
        ...existing,
        status: 'paused',
        error: undefined,
        updatedAt: new Date().toISOString()
      };
      await localDb.saveDownloadTask(updated);
      set((s) => ({
        downloadTasks: s.downloadTasks.map((t) => (t.id === taskId ? updated : t))
      }));
    }
  },

  cancelDownload: async (taskId: string) => {
    const controller = downloadControllers.get(taskId);
    if (controller) {
      controller.abort('CANCELLED_BY_USER');
      downloadControllers.delete(taskId);
    }
    await localDb.deleteDownloadTask(taskId);
    set((s) => ({
      downloadTasks: s.downloadTasks.filter((t) => t.id !== taskId)
    }));
  },

  resumeDownload: async (taskId: string) => {
    const existing = await localDb.getDownloadTaskById(taskId);
    if (!existing) return null;

    set({ downloadError: null });
    const controller = new AbortController();
    downloadControllers.set(taskId, controller);

    const upsertTask = async (t: DownloadTask) => {
      await localDb.saveDownloadTask(t);
      set((s) => ({
        downloadTasks: s.downloadTasks.some((x) => x.id === t.id)
          ? s.downloadTasks.map((x) => (x.id === t.id ? t : x))
          : [...s.downloadTasks, t]
      }));
    };

    try {
      const verified = await downloadWithResumeAndVerify({
        task: existing,
        signal: controller.signal,
        onTaskUpdate: upsertTask
      });
      downloadControllers.delete(taskId);

      await persistBlobToSongsFolderAndDevice(verified.blob, existing.fileName, true);
      const localSong: Song = {
        id: existing.id,
        title: existing.title,
        artist: existing.artist,
        album: existing.album,
        durationMs: verified.actualDurationMs,
        artworkUrl: existing.artworkUrl,
        blob: verified.blob,
        source: 'DOWNLOADED',
        originType: 'DOWNLOADED',
        fileFormat: verified.fileFormat,
        folderName: 'Songs',
        externalUrl: existing.externalUrl,
        fileSize: verified.blob.size,
        isLocal: true,
        storageLocation: 'LOCAL_DEVICE',
        localFileName: existing.fileName,
        verifiedFullLength: true,
        createdAt: new Date().toISOString()
      };

      await localDb.saveSong(localSong);
      await localDb.deleteDownloadTask(taskId);
      set((s) => ({
        downloadTasks: s.downloadTasks.filter((t) => t.id !== taskId)
      }));
      await get().loadLibrary();
      return localSong;
    } catch (err: any) {
      downloadControllers.delete(taskId);
      const latest = await localDb.getDownloadTaskById(taskId);
      const wasPaused = controller.signal.aborted && controller.signal.reason === 'PAUSED_BY_USER';
      const wasCancelled = controller.signal.aborted && controller.signal.reason === 'CANCELLED_BY_USER';
      if (wasCancelled) return null;

      if (latest) {
        const failedTask: DownloadTask = {
          ...latest,
          status: wasPaused ? 'paused' : 'failed',
          error: wasPaused ? undefined : (err?.message || 'Download interrupted. Tap Resume to continue.'),
          updatedAt: new Date().toISOString()
        };
        await upsertTask(failedTask);
      }
      if (!wasPaused) {
        set({ downloadError: err?.message || 'Download interrupted or failed verification.' });
      }
      throw err;
    }
  },

  downloadOnlineTrackToLocal: async (track: any) => {
    set({ downloadError: null });

    // Prevent duplicate downloaded entry
    const existingList = await localDb.getAllSongs();
    const downloadId = track.id.startsWith('local_') ? track.id : `local_dl_${track.id}`;
    const alreadySaved = existingList.find(
      (s) =>
        s.id === downloadId ||
        ((s.source === 'DOWNLOADED' || s.originType === 'DOWNLOADED') &&
          s.title.toLowerCase() === String(track.title || '').toLowerCase() &&
          s.artist.toLowerCase() === String(track.artist || '').toLowerCase())
    );
    if (alreadySaved) {
      return alreadySaved;
    }

    // Case 1: Caller already provided a complete local Blob (never generate synthetic WAV placeholders)
    if (track.blob instanceof Blob) {
      const integrity = await validateAudioBlobIntegrity(track.blob);
      if (!integrity.valid) {
        const msg = integrity.reason || 'Audio file failed integrity check.';
        set({ downloadError: msg });
        throw new Error(msg);
      }
      const actualDurationMs = await measureAudioBlobDurationMs(track.blob);
      if (actualDurationMs > 0) {
        const durCheck = validateDownloadDuration(actualDurationMs, track.durationMs);
        if (!durCheck.valid) {
          const msg = durCheck.reason || 'Downloaded audio duration check failed.';
          set({ downloadError: msg });
          throw new Error(msg);
        }
      }
      const fileName = buildSafeAudioFilename(track.title, track.artist, track.blob.type || 'audio/mpeg');
      const fileFormat = extractFileFormat(fileName, track.blob.type || '');
      await persistBlobToSongsFolderAndDevice(track.blob, fileName, true);
      const localSong: Song = {
        id: downloadId,
        title: track.title,
        artist: track.artist,
        album: track.album || track.movieName || 'Downloaded Songs',
        durationMs: actualDurationMs > 0 ? actualDurationMs : track.durationMs,
        artworkUrl: track.artworkUrl,
        blob: track.blob,
        source: 'DOWNLOADED',
        originType: 'DOWNLOADED',
        fileFormat,
        folderName: 'Songs',
        externalUrl: track.sourceUrl || track.externalUrl,
        videoId: track.videoId,
        fileSize: track.blob.size,
        isLocal: true,
        storageLocation: 'LOCAL_DEVICE',
        localFileName: fileName,
        verifiedFullLength: true,
        createdAt: new Date().toISOString()
      };
      await localDb.saveSong(localSong);
      await get().loadLibrary();
      return localSong;
    }

    // Case 2: Verify full-song download availability (reject previews / stream-only sources)
    const availability = await checkTrackFullDownloadAvailability(track);
    if (!availability.downloadable || !availability.audioUrl) {
      const reason =
        availability.reason ||
        'This source only provides a preview or streaming playback; full-song download is not available.';
      set({ downloadError: reason });
      throw new Error(reason);
    }

    const mimeType = availability.mimeType || 'audio/mpeg';
    const fileFormat = availability.fileFormat || extractFileFormat(availability.audioUrl, mimeType);
    const fileName = buildSafeAudioFilename(track.title, track.artist, `${mimeType} ${fileFormat}`);

    // Reuse any existing partial task if one was interrupted earlier for this song
    const priorTask = await localDb.getDownloadTaskById(downloadId);
    const task: DownloadTask = priorTask && priorTask.downloadUrl === availability.audioUrl
      ? { ...priorTask, status: 'queued', error: undefined, updatedAt: new Date().toISOString() }
      : {
          id: downloadId,
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album || track.movieName || 'Downloaded Songs',
          artworkUrl: track.artworkUrl,
          sourcePlatform: track.sourcePlatform || track.source || 'OPEN_AUDIO',
          externalUrl: track.sourceUrl || track.externalUrl,
          downloadUrl: availability.audioUrl,
          mimeType,
          fileFormat,
          fileName,
          expectedDurationMs: availability.expectedDurationMs || track.durationMs || 0,
          expectedBytes: availability.contentLength,
          bytesReceived: 0,
          supportsRange: Boolean(availability.supportsRange),
          chunks: [],
          status: 'queued',
          updatedAt: new Date().toISOString()
        };

    await localDb.saveDownloadTask(task);
    set((s) => ({
      downloadTasks: s.downloadTasks.some((t) => t.id === task.id)
        ? s.downloadTasks.map((t) => (t.id === task.id ? task : t))
        : [...s.downloadTasks, task]
    }));

    const completedSong = await get().resumeDownload(task.id);
    if (!completedSong) {
      throw new Error('Download was cancelled before completion.');
    }
    return completedSong;
  },

  saveSongFileToDevice: async (song: Song) => {
    let blob = song.blob;
    if (!blob && song.fileHandle && typeof song.fileHandle.getFile === 'function') {
      try {
        blob = await song.fileHandle.getFile();
      } catch {
        // Ignore
      }
    }
    if (!blob) {
      // Attempt verified full-song download rather than generating a fake WAV placeholder
      await get().downloadOnlineTrackToLocal(song);
      return;
    }
    const fileName =
      song.localFileName || buildSafeAudioFilename(song.title, song.artist, blob.type || song.fileFormat || 'audio/mpeg');
    await persistBlobToSongsFolderAndDevice(blob, fileName, true);
  },

  toggleFavorite: async (songId: string) => {
    const isFav = await localDb.toggleFavorite(songId);
    const { favorites, songs } = get();
    if (isFav) {
      set({ favorites: Array.from(new Set([...favorites, songId])) });
    } else {
      set({ favorites: favorites.filter((id) => id !== songId) });
    }

    const { token } = readWebAuthContext();
    if (token) {
      const songMeta = songs.find((s) => s.id === songId);
      try {
        await fetch(`/api/favorites/${encodeURIComponent(songId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            action: isFav ? 'ADD' : 'REMOVE',
            track: songMeta
          })
        });
        useRecommendationStore.getState().fetchFeed?.(undefined, { silent: true }).catch(() => {});
      } catch {
        // Keep local toggle responsive if offline
      }
    }
    return isFav;
  },

  addTracksToFavorites: async (tracks: Song[]) => {
    if (!Array.isArray(tracks) || tracks.length === 0) {
      return { addedCount: 0, skippedCount: 0 };
    }

    const dedupedTracks: Song[] = [];
    const seen = new Set<string>();
    for (const t of tracks) {
      if (t?.id && !seen.has(t.id)) {
        seen.add(t.id);
        dedupedTracks.push(t);
      }
    }

    const { token } = readWebAuthContext();
    const existingLocalSet = new Set(get().favorites);
    const newTracks = dedupedTracks.filter((t) => !existingLocalSet.has(t.id));

    if (token) {
      const res = await fetch('/api/favorites/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ songs: dedupedTracks })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.message || `Failed to save liked songs (${res.status})`);
      }
      const data = await res.json();
      const dbFavs = new Set(await localDb.getFavorites());
      for (const t of dedupedTracks) {
        if (!dbFavs.has(t.id)) {
          await localDb.toggleFavorite(t.id);
        }
      }
      const merged = Array.from(new Set([...get().favorites, ...dedupedTracks.map((t) => t.id)]));
      set({ favorites: merged });
      return {
        addedCount: typeof data.addedCount === 'number' ? data.addedCount : newTracks.length,
        skippedCount: typeof data.skippedCount === 'number' ? data.skippedCount : dedupedTracks.length - newTracks.length
      };
    }

    const dbFavs = new Set(await localDb.getFavorites());
    for (const t of newTracks) {
      if (!dbFavs.has(t.id)) {
        await localDb.toggleFavorite(t.id);
      }
    }
    const merged = Array.from(new Set([...get().favorites, ...newTracks.map((t) => t.id)]));
    set({ favorites: merged });
    return {
      addedCount: newTracks.length,
      skippedCount: dedupedTracks.length - newTracks.length
    };
  },

  setSearchQuery: (query: string) => set({ searchQuery: query })
}));
