import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Play,
  ListPlus,
  ListEnd,
  Heart,
  Shuffle,
  Plus,
  MoreVertical,
  Edit3,
  Trash2,
  Image as ImageIcon,
  Share2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Search,
  Check,
  X,
  ListMusic,
  Loader2,
  AlertCircle,
  Upload
} from 'lucide-react';
import { Song } from '../types';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useRecommendationStore } from '../store/useRecommendationStore';
import { ArtworkImage } from '../components/common/ArtworkImage';
import { SongContextMenu } from '../components/common/SongContextMenu';

const COVER_PRESETS = [
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=500&auto=format&fit=crop&q=80'
];

const formatDuration = (ms: number): string => {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours} hr ${mins} min`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const formatTotalDurationText = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours} hr ${mins} min`;
  if (mins > 0) return `${mins} min ${secs} sec`;
  return `${secs} sec`;
};

export const PlaylistDetailView: React.FC = () => {
  const { playlistId } = useParams<{ playlistId: string }>();
  const navigate = useNavigate();

  const {
    playlists,
    songs: librarySongs,
    favorites,
    isLoading: isLibraryLoading,
    playlistError,
    clearPlaylistError,
    fetchPlaylistDetails,
    getPlaylistSongs,
    updatePlaylist,
    addTracksToPlaylist,
    removeSongFromPlaylist,
    reorderPlaylistSongs,
    deletePlaylist,
    addTracksToFavorites
  } = useLibraryStore();

  const {
    currentSong,
    isPlaying,
    setQueue,
    playTracksNextInQueue,
    addTracksToQueue,
    isShuffle,
    toggleShuffle
  } = usePlayerStore();
  const { feed } = useRecommendationStore();

  const [isLoadingDetails, setIsLoadingDetails] = useState(true);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [isRemoveMode, setIsRemoveMode] = useState(false);

  // Drag & Drop State (main list)
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Edit Playlist Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editArtwork, setEditArtwork] = useState('');
  const [editDraftSongs, setEditDraftSongs] = useState<Song[]>([]);
  const [editDragIndex, setEditDragIndex] = useState<number | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [focusCoverSection, setFocusCoverSection] = useState(false);

  // Add Songs Modal State
  const [isAddSongsOpen, setIsAddSongsOpen] = useState(false);
  const [songSearchQuery, setSongSearchQuery] = useState('');
  const [selectedAddIds, setSelectedAddIds] = useState<string[]>([]);
  const [onlineResults, setOnlineResults] = useState<Song[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [isAddingSongs, setIsAddingSongs] = useState(false);

  // Delete Confirmation Modal
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const playlist = useMemo(
    () => playlists.find((p) => p.id === playlistId),
    [playlists, playlistId]
  );

  const playlistSongs = useMemo(
    () => (playlistId ? getPlaylistSongs(playlistId) : []),
    [playlistId, getPlaylistSongs, playlists, librarySongs]
  );

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    window.setTimeout(() => {
      setStatusBanner((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!playlistId) {
        setIsLoadingDetails(false);
        return;
      }
      setIsLoadingDetails(true);
      await fetchPlaylistDetails(playlistId);
      if (active) setIsLoadingDetails(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [playlistId, fetchPlaylistDetails]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOptionsMenuOpen(false);
      }
    };
    if (isOptionsMenuOpen) {
      window.addEventListener('mousedown', handleOutside);
    }
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isOptionsMenuOpen]);

  // Debounced online catalog search for Add Songs modal
  useEffect(() => {
    if (!isAddSongsOpen) return;
    const trimmed = songSearchQuery.trim();
    if (trimmed.length < 2) {
      setOnlineResults([]);
      setIsSearchingOnline(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsSearchingOnline(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&type=song&limit=20`);
        if (res.ok) {
          const data = await res.json();
          const tracks: Song[] = (data.songs || []).map((t: any) => ({
            id: t.id,
            title: t.title,
            artist: Array.isArray(t.singers) && t.singers.length > 0 ? t.singers.join(', ') : t.artist,
            album: t.movieName || t.album || 'Single',
            durationMs: Number(t.durationMs) || 210000,
            artworkUrl: t.artworkUrl,
            uri: t.fullAudioUrl || t.previewUrl,
            source: t.sourcePlatform || 'OPEN_AUDIO',
            externalUrl: t.sourceUrl,
            composer: t.composer,
            language: t.language,
            videoId: t.videoId || (typeof t.id === 'string' && t.id.startsWith('yt_') ? t.id.replace('yt_', '') : undefined),
            createdAt: new Date().toISOString()
          }));
          setOnlineResults(tracks);
        }
      } catch {
        // Offline or local-only mode
      } finally {
        setIsSearchingOnline(false);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [isAddSongsOpen, songSearchQuery]);

  const candidateCatalogue = useMemo(() => {
    const seen = new Set<string>();
    const combined: Song[] = [];
    const feedTracks = [
      ...(feed?.recommendedForYou || []),
      ...(feed?.trendingInLanguages || []),
      ...(feed?.discoverNewMusic || [])
    ].map((t) => ({
      id: t.id,
      title: t.title,
      artist: Array.isArray(t.singers) && t.singers.length > 0 ? t.singers.join(', ') : t.artist,
      album: t.movieName || t.album || 'Single',
      durationMs: Number(t.durationMs) || 210000,
      artworkUrl: t.artworkUrl,
      uri: t.fullAudioUrl || t.previewUrl,
      source: (t.sourcePlatform || 'OPEN_AUDIO') as Song['source'],
      externalUrl: t.sourceUrl,
      composer: t.composer,
      language: t.language,
      videoId: t.videoId,
      createdAt: new Date().toISOString()
    }));

    for (const s of [...librarySongs, ...onlineResults, ...feedTracks]) {
      if (s?.id && !seen.has(s.id)) {
        seen.add(s.id);
        combined.push(s);
      }
    }

    const q = songSearchQuery.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        (s.album && s.album.toLowerCase().includes(q)) ||
        (favorites.includes(s.id) && q === 'favorites')
    );
  }, [librarySongs, onlineResults, feed, songSearchQuery, favorites]);

  const existingPlaylistSongIds = useMemo(
    () => new Set(playlist?.songIds || []),
    [playlist?.songIds]
  );

  const totalDurationMs = useMemo(
    () => playlistSongs.reduce((acc, s) => acc + (s.durationMs || 0), 0),
    [playlistSongs]
  );

  const heroCoverUrl = playlist?.artworkUrl || playlistSongs[0]?.artworkUrl;

  const handlePlayAll = () => {
    setIsOptionsMenuOpen(false);
    if (playlistSongs.length === 0) {
      showStatus('error', 'This playlist has no songs to play.');
      return;
    }
    setQueue(playlistSongs, 0);
    showStatus('success', `Playing "${playlist?.name}" from first song`);
  };

  const handlePlayNextPlaylist = () => {
    setIsOptionsMenuOpen(false);
    if (playlistSongs.length === 0) {
      showStatus('error', 'This playlist has no songs to queue next.');
      return;
    }
    const inserted = playTracksNextInQueue(playlistSongs);
    if (inserted > 0) {
      showStatus('success', `Playing ${inserted} song${inserted === 1 ? '' : 's'} from "${playlist?.name}" next`);
    } else {
      showStatus('success', 'Playlist songs are already playing or next in queue');
    }
  };

  const handleAddPlaylistToQueue = () => {
    setIsOptionsMenuOpen(false);
    if (playlistSongs.length === 0) {
      showStatus('error', 'This playlist has no songs to add to queue.');
      return;
    }
    const added = addTracksToQueue(playlistSongs);
    if (added > 0) {
      showStatus('success', `Added ${added} unique song${added === 1 ? '' : 's'} to queue`);
    } else {
      showStatus('success', 'All playlist songs are already in your queue');
    }
  };

  const handleAddPlaylistToLiked = async () => {
    setIsOptionsMenuOpen(false);
    if (playlistSongs.length === 0) {
      showStatus('error', 'This playlist has no songs to add to Liked Songs.');
      return;
    }
    try {
      const { addedCount, skippedCount } = await addTracksToFavorites(playlistSongs);
      if (addedCount > 0) {
        showStatus(
          'success',
          `Added ${addedCount} song${addedCount === 1 ? '' : 's'} to Liked Songs${
            skippedCount > 0 ? ` (${skippedCount} already liked)` : ''
          }`
        );
      } else {
        showStatus('success', 'All songs in this playlist are already in Liked Songs');
      }
    } catch (err: any) {
      showStatus('error', err?.message || 'Unable to add songs to Liked Songs');
    }
  };

  const handleShufflePlay = () => {
    if (playlistSongs.length === 0) {
      showStatus('error', 'Add songs to this playlist before shuffling.');
      return;
    }
    const shuffled = [...playlistSongs];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (!isShuffle) toggleShuffle();
    setQueue(shuffled, 0);
    setIsOptionsMenuOpen(false);
    showStatus('success', `Shuffling "${playlist?.name}"`);
  };

  const openEditModal = (focusCover = false) => {
    if (!playlist) return;
    setEditName(playlist.name);
    setEditDesc(playlist.description || '');
    setEditArtwork(playlist.artworkUrl || '');
    setEditDraftSongs([...playlistSongs]);
    setFocusCoverSection(focusCover);
    setIsOptionsMenuOpen(false);
    setIsEditModalOpen(true);
  };

  const handleUploadCoverFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showStatus('error', 'Please select a valid image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditArtwork(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlist || !editName.trim()) {
      showStatus('error', 'Playlist name is required.');
      return;
    }
    setIsSavingEdit(true);
    try {
      await updatePlaylist(playlist.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        artworkUrl: editArtwork.trim() || undefined,
        songIds: editDraftSongs.map((s) => s.id),
        songs: editDraftSongs
      });
      setIsEditModalOpen(false);
      showStatus('success', 'Playlist changes saved');
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to save playlist changes');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSharePlaylist = async () => {
    if (!playlist) return;
    setIsOptionsMenuOpen(false);
    const origin = window.location.origin.includes('localhost') ? 'https://syncwave.app' : window.location.origin;
    const shareUrl = `${origin}/playlist/${encodeURIComponent(playlist.id)}`;
    const coverLine = heroCoverUrl ? `\nCover: ${heroCoverUrl}` : '';
    const shareText = `Listen to "${playlist.name}" (${playlistSongs.length} songs) on SyncWave.${coverLine}\n${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: playlist.name, text: shareText, url: shareUrl });
        showStatus('success', `Shared "${playlist.name}"`);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${playlist.name} — ${shareUrl}`);
      showStatus('success', 'Playlist name & shareable link copied to clipboard');
    } catch {
      showStatus('error', 'Unable to share playlist link');
    }
  };

  const handleRemoveSingleSong = async (song: Song) => {
    if (!playlist) return;
    try {
      await removeSongFromPlaylist(playlist.id, song.id);
      showStatus('success', `Removed "${song.title}" from playlist (kept in library)`);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to remove song');
    }
  };

  const handleDropOnSong = async (targetIndex: number) => {
    if (!playlist || dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    try {
      await reorderPlaylistSongs(playlist.id, dragIndex, targetIndex);
      showStatus('success', 'Playlist song order updated');
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to reorder songs');
    } finally {
      setDragIndex(null);
      setDragOverIndex(null);
    }
  };

  const handleConfirmAddSongs = async () => {
    if (!playlist || selectedAddIds.length === 0) return;
    const toAdd = candidateCatalogue.filter((s) => selectedAddIds.includes(s.id));
    setIsAddingSongs(true);
    try {
      const added = await addTracksToPlaylist(playlist.id, toAdd);
      setSelectedAddIds([]);
      setIsAddSongsOpen(false);
      showStatus('success', `Added ${added} song${added === 1 ? '' : 's'} to "${playlist.name}"`);
    } catch (err: any) {
      showStatus('error', err?.message || 'Failed to add songs');
    } finally {
      setIsAddingSongs(false);
    }
  };

  const handleConfirmDeletePlaylist = async () => {
    if (!playlist) return;
    setIsDeleting(true);
    try {
      await deletePlaylist(playlist.id);
      setIsDeleteConfirmOpen(false);
      navigate('/playlists');
    } catch (err: any) {
      setIsDeleting(false);
      showStatus('error', err?.message || 'Failed to delete playlist');
    }
  };

  if (isLoadingDetails || (isLibraryLoading && !playlist)) {
    return (
      <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center gap-3 text-text-muted">
        <Loader2 className="w-7 h-7 animate-spin text-accent" />
        <p className="text-xs">Loading playlist...</p>
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center gap-4">
        <div className="w-14 h-14 rounded-card bg-surface border border-hairline flex items-center justify-center text-text-muted">
          <ListMusic className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-text-primary">Playlist not found</h2>
          <p className="text-xs text-text-muted max-w-sm">
            This playlist may have been deleted or belongs to another account.
          </p>
        </div>
        <button
          onClick={() => navigate('/playlists')}
          className="px-4 py-2 rounded-control bg-primary text-primary-dark text-xs font-medium hover:brightness-110 transition"
        >
          Back to Playlists
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-32 max-w-5xl mx-auto w-full space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/playlists')}
          className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Playlists</span>
        </button>

        {isRemoveMode && (
          <button
            type="button"
            onClick={() => setIsRemoveMode(false)}
            className="px-3 py-1.5 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 transition"
          >
            Done Removing
          </button>
        )}
      </div>

      {/* Feedback & Error Banners */}
      {(statusBanner || playlistError) && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-card border text-xs ${
            statusBanner?.type === 'error' || playlistError
              ? 'bg-semantic-error/10 border-semantic-error/30 text-semantic-error'
              : 'bg-accent/10 border-accent/30 text-accent'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusBanner?.type === 'error' || playlistError ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Check className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{statusBanner?.text || playlistError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusBanner(null);
              clearPlaylistError();
            }}
            className="text-current opacity-75 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Playlist Header Hero */}
      <div className="p-5 sm:p-6 rounded-card bg-surface border border-hairline flex flex-col sm:flex-row gap-5 sm:gap-6 items-start sm:items-end">
        <div
          onClick={() => openEditModal(true)}
          title="Change playlist cover"
          className="w-32 h-32 sm:w-40 sm:h-40 rounded-card bg-surface-elevated border border-hairline overflow-hidden shrink-0 relative group cursor-pointer shadow-subtle"
        >
          <ArtworkImage
            src={heroCoverUrl}
            alt={playlist.name}
            iconClassName="w-10 h-10 text-text-muted"
          />
          <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-white">
            <ImageIcon className="w-5 h-5" />
            <span className="text-[11px] font-medium">Change Cover</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2 w-full">
          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-surface-elevated border border-hairline text-text-muted">
            Playlist
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight break-words">
            {playlist.name}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary break-words">
            {playlist.description ? playlist.description : 'No description added yet.'}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted font-mono pt-1">
            <span>{playlistSongs.length} song{playlistSongs.length === 1 ? '' : 's'}</span>
            <span>&bull;</span>
            <span>{formatTotalDurationText(totalDurationMs)}</span>
            {playlist.createdAt && (
              <>
                <span>&bull;</span>
                <span>Created {new Date(playlist.createdAt).toLocaleDateString()}</span>
              </>
            )}
          </div>

          {/* Primary Action Bar + 3-Dot Playlist Menu */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={playlistSongs.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent text-black text-xs font-bold hover:brightness-110 transition disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={handleShufflePlay}
              disabled={playlistSongs.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-elevated border border-hairline text-xs font-medium text-text-primary hover:bg-white/10 transition disabled:opacity-40"
            >
              <Shuffle className="w-3.5 h-3.5 text-accent" />
              <span>Shuffle</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedAddIds([]);
                setSongSearchQuery('');
                setIsAddSongsOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-elevated border border-accent/40 text-xs font-semibold text-accent hover:bg-accent/10 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Songs</span>
            </button>

            <button
              type="button"
              onClick={() => openEditModal(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-elevated border border-hairline text-xs font-medium text-text-primary hover:bg-white/10 transition"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-elevated border border-hairline text-xs font-medium text-semantic-error hover:bg-semantic-error/10 transition"
              title="Delete playlist"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>

            {/* Three-Dot Playlist Options Menu (Exact 5 Options) */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-label="Playlist options menu"
                onClick={() => setIsOptionsMenuOpen((prev) => !prev)}
                className="w-9 h-9 rounded-full bg-surface-elevated border border-hairline flex items-center justify-center text-text-primary hover:bg-white/10 transition"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {isOptionsMenuOpen && (
                <div
                  role="menu"
                  aria-label="Playlist options"
                  className="absolute right-0 sm:left-0 mt-2 w-56 bg-[#18181b] border border-hairline rounded-card shadow-2xl p-1.5 z-40 space-y-0.5 text-left"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handlePlayAll}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-xs text-text-primary hover:bg-white/10 transition"
                  >
                    <Play className="w-3.5 h-3.5 text-accent" />
                    <span>Play Now</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handlePlayNextPlaylist}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-xs text-text-primary hover:bg-white/10 transition"
                  >
                    <ListPlus className="w-3.5 h-3.5 text-text-muted" />
                    <span>Play Next</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleAddPlaylistToQueue}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-xs text-text-primary hover:bg-white/10 transition"
                  >
                    <ListEnd className="w-3.5 h-3.5 text-text-muted" />
                    <span>Add to Queue</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleAddPlaylistToLiked()}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-xs text-text-primary hover:bg-white/10 transition"
                  >
                    <Heart className="w-3.5 h-3.5 text-accent" />
                    <span>Add to Liked Songs</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSharePlaylist()}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-xs text-text-primary hover:bg-white/10 transition"
                  >
                    <Share2 className="w-3.5 h-3.5 text-text-muted" />
                    <span>Share</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Songs Table / Drag-Reorderable List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Songs ({playlistSongs.length})
          </h2>
          {playlistSongs.length > 1 && (
            <span className="text-[11px] text-text-muted">
              Drag rows or use arrows to reorder
            </span>
          )}
        </div>

        {playlistSongs.length === 0 ? (
          <div className="p-10 rounded-card bg-surface border border-hairline text-center space-y-3">
            <ListMusic className="w-9 h-9 text-text-muted mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-text-primary">This playlist is empty</p>
              <p className="text-xs text-text-muted">
                Add songs from your local library or search the catalog.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedAddIds([]);
                setSongSearchQuery('');
                setIsAddSongsOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Songs</span>
            </button>
          </div>
        ) : (
          <div className="bg-surface border border-hairline rounded-card divide-y divide-hairline overflow-visible">
            {playlistSongs.map((song, idx) => {
              const isCurrentPlaying = currentSong?.id === song.id && isPlaying;
              const isDraggingOver = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

              return (
                <div
                  key={song.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIndex !== idx) setDragOverIndex(idx);
                  }}
                  onDrop={() => void handleDropOnSong(idx)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onClick={() => setQueue(playlistSongs, idx)}
                  className={`flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5 cursor-pointer transition-colors group ${
                    isCurrentPlaying ? 'bg-surface-elevated' : 'hover:bg-surface-elevated/70'
                  } ${isDraggingOver ? 'ring-1 ring-accent bg-accent/5' : ''}`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className="text-text-muted cursor-grab active:cursor-grabbing shrink-0"
                      onClick={(e) => e.stopPropagation()}
                      title="Drag to reorder"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    <span className="w-5 text-right font-mono text-[11px] text-text-muted tabular-nums shrink-0">
                      {idx + 1}
                    </span>

                    <div className="w-10 h-10 rounded-control bg-surface-elevated border border-hairline overflow-hidden shrink-0">
                      <ArtworkImage
                        src={song.artworkUrl}
                        alt={song.title}
                        iconClassName="w-4 h-4 text-text-muted"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs sm:text-sm font-medium truncate ${
                          isCurrentPlaying ? 'text-accent' : 'text-text-primary'
                        }`}
                      >
                        {song.title}
                      </p>
                      <p className="text-[11px] text-text-muted truncate">
                        {song.artist}
                        {song.album ? ` • ${song.album}` : ''}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="hidden sm:inline font-mono text-[11px] text-text-muted tabular-nums mr-1">
                      {formatDuration(song.durationMs)}
                    </span>

                    {isRemoveMode && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveSingleSong(song)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-control bg-semantic-error/15 text-semantic-error text-[11px] font-medium hover:bg-semantic-error/25 transition"
                        title="Remove from this playlist"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}

                    <div className="hidden md:flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void reorderPlaylistSongs(playlist.id, idx, idx - 1)}
                        className="p-1 rounded hover:bg-white/10 text-text-muted hover:text-text-primary disabled:opacity-25"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === playlistSongs.length - 1}
                        onClick={() => void reorderPlaylistSongs(playlist.id, idx, idx + 1)}
                        className="p-1 rounded hover:bg-white/10 text-text-muted hover:text-text-primary disabled:opacity-25"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <SongContextMenu
                      song={song}
                      context="playlist"
                      playlistId={playlist.id}
                      onRemove={() => showStatus('success', `Removed "${song.title}" from playlist`)}
                      buttonSize="sm"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Playlist Modal (Name, Description, Cover, Reorder/Remove Songs, Save/Cancel) */}
      {isEditModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsEditModalOpen(false)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] flex flex-col bg-[#18181b] border border-hairline rounded-card shadow-2xl overflow-hidden text-left"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <h3 className="text-sm font-semibold text-text-primary">
                {focusCoverSection ? 'Edit Playlist Cover & Details' : 'Edit Playlist'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1 rounded-control text-text-muted hover:text-text-primary hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Cover Picker */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-text-secondary">
                  Cover Image
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-control bg-surface border border-hairline overflow-hidden shrink-0">
                    <ArtworkImage src={editArtwork || heroCoverUrl} alt={editName} />
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {COVER_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setEditArtwork(preset)}
                          className={`w-9 h-9 rounded-control overflow-hidden border-2 transition ${
                            editArtwork === preset ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img src={preset} alt="Preset cover" className="w-full h-full object-cover" />
                        </button>
                      ))}
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadCoverFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-surface border border-hairline text-[11px] text-text-primary hover:bg-surface-elevated"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Upload</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editArtwork}
                      onChange={(e) => setEditArtwork(e.target.value)}
                      placeholder="Or paste cover image URL..."
                      className="w-full px-3 py-1.5 rounded-control bg-surface border border-hairline text-xs text-text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </div>

              {/* Playlist Name */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-text-secondary">
                  Playlist Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-control bg-surface border border-hairline text-xs text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Enter playlist name"
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-text-secondary">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-control bg-surface border border-hairline text-xs text-text-primary focus:outline-none focus:border-accent resize-none"
                  placeholder="Describe the mood or theme of this playlist..."
                />
              </div>

              {/* Edit Songs Order & Removal */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-text-secondary">
                    Manage Songs ({editDraftSongs.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditModalOpen(false);
                      setSelectedAddIds([]);
                      setIsAddSongsOpen(true);
                    }}
                    className="text-[11px] text-accent font-medium hover:underline"
                  >
                    + Add more songs
                  </button>
                </div>

                {editDraftSongs.length === 0 ? (
                  <p className="text-[11px] text-text-muted py-3 text-center bg-surface rounded-control border border-hairline">
                    No songs remaining in draft.
                  </p>
                ) : (
                  <div className="max-h-52 overflow-y-auto bg-surface border border-hairline rounded-control divide-y divide-hairline">
                    {editDraftSongs.map((s, idx) => (
                      <div
                        key={s.id}
                        draggable
                        onDragStart={() => setEditDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (editDragIndex === null || editDragIndex === idx) return;
                          const next = [...editDraftSongs];
                          const [moved] = next.splice(editDragIndex, 1);
                          next.splice(idx, 0, moved);
                          setEditDraftSongs(next);
                          setEditDragIndex(null);
                        }}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-elevated"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <GripVertical className="w-3.5 h-3.5 text-text-muted cursor-grab shrink-0" />
                          <span className="truncate text-text-primary font-medium">{s.title}</span>
                          <span className="truncate text-text-muted text-[11px]">• {s.artist}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const next = [...editDraftSongs];
                              const [moved] = next.splice(idx, 1);
                              next.splice(idx - 1, 0, moved);
                              setEditDraftSongs(next);
                            }}
                            className="p-1 text-text-muted hover:text-text-primary disabled:opacity-25"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === editDraftSongs.length - 1}
                            onClick={() => {
                              const next = [...editDraftSongs];
                              const [moved] = next.splice(idx, 1);
                              next.splice(idx + 1, 0, moved);
                              setEditDraftSongs(next);
                            }}
                            className="p-1 text-text-muted hover:text-text-primary disabled:opacity-25"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditDraftSongs((prev) => prev.filter((item) => item.id !== s.id))
                            }
                            className="p-1 text-semantic-error hover:bg-semantic-error/15 rounded"
                            title="Remove from playlist"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-hairline bg-surface">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="px-3.5 py-1.5 rounded-control border border-hairline text-xs text-text-muted hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit || !editName.trim()}
                className="px-4 py-1.5 rounded-control bg-accent text-black text-xs font-bold hover:brightness-110 disabled:opacity-50"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Multiple Songs Modal */}
      {isAddSongsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsAddSongsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85vh] flex flex-col bg-[#18181b] border border-hairline rounded-card shadow-2xl overflow-hidden text-left"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <div>
                <h3 className="text-sm font-semibold text-text-primary">Add Songs to Playlist</h3>
                <p className="text-[11px] text-text-muted">{playlist.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddSongsOpen(false)}
                className="p-1 rounded-control text-text-muted hover:text-text-primary hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-hairline">
              <div className="relative">
                <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={songSearchQuery}
                  onChange={(e) => setSongSearchQuery(e.target.value)}
                  placeholder="Search library or online songs..."
                  className="w-full pl-9 pr-9 py-2 rounded-control bg-surface border border-hairline text-xs text-text-primary focus:outline-none focus:border-accent"
                />
                {isSearchingOnline && (
                  <Loader2 className="w-4 h-4 text-accent animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-hairline/50">
              {candidateCatalogue.map((track) => {
                const alreadyIn = existingPlaylistSongIds.has(track.id);
                const isSelected = selectedAddIds.includes(track.id);
                return (
                  <div
                    key={track.id}
                    onClick={() => {
                      if (alreadyIn) return;
                      setSelectedAddIds((prev) =>
                        prev.includes(track.id)
                          ? prev.filter((id) => id !== track.id)
                          : [...prev, track.id]
                      );
                    }}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                      alreadyIn
                        ? 'opacity-50 cursor-default'
                        : 'cursor-pointer hover:bg-white/5'
                    } ${isSelected ? 'bg-accent/10' : ''}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          alreadyIn || isSelected
                            ? 'bg-accent border-accent text-black'
                            : 'border-hairline'
                        }`}
                      >
                        {(alreadyIn || isSelected) && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="w-9 h-9 rounded-control bg-surface overflow-hidden shrink-0">
                        <ArtworkImage src={track.artworkUrl} alt={track.title} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-text-primary truncate">{track.title}</p>
                        <p className="text-[11px] text-text-muted truncate">{track.artist}</p>
                      </div>
                    </div>
                    {alreadyIn && (
                      <span className="text-[10px] font-mono text-text-muted px-2 py-0.5 rounded-full bg-surface border border-hairline">
                        In Playlist
                      </span>
                    )}
                  </div>
                );
              })}

              {candidateCatalogue.length === 0 && (
                <div className="p-8 text-center text-xs text-text-muted">
                  No matching songs found. Type a song title or artist name to search online.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-5 py-3.5 border-t border-hairline bg-surface">
              <span className="text-xs text-text-muted">
                {selectedAddIds.length} song{selectedAddIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddSongsOpen(false)}
                  className="px-3 py-1.5 rounded-control border border-hairline text-xs text-text-muted hover:text-text-primary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedAddIds.length === 0 || isAddingSongs}
                  onClick={() => void handleConfirmAddSongs()}
                  className="px-4 py-1.5 rounded-control bg-accent text-black text-xs font-bold hover:brightness-110 disabled:opacity-40"
                >
                  {isAddingSongs ? 'Adding...' : `Add Selected (${selectedAddIds.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Playlist Confirmation Modal */}
      {isDeleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsDeleteConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface-elevated border border-hairline rounded-card p-5 max-w-sm w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-semantic-error">
              <Trash2 className="w-5 h-5" />
              <h3 className="text-sm font-semibold text-text-primary">Delete Playlist</h3>
            </div>
            <p className="text-xs text-text-muted leading-relaxed">
              Are you sure you want to delete <span className="text-text-primary font-medium">&ldquo;{playlist.name}&rdquo;</span>? Your songs in the main library will not be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="px-3 py-1.5 rounded-control bg-surface border border-hairline text-xs text-text-muted hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDeletePlaylist()}
                className="px-3.5 py-1.5 rounded-control bg-semantic-error text-white text-xs font-semibold hover:bg-semantic-error/90 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
