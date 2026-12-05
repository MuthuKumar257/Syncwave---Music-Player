import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Play,
  Shuffle,
  MoreVertical,
  ListEnd,
  ListPlus,
  Heart,
  Share2,
  Edit3,
  Trash2,
  ListMusic,
  Loader2,
  AlertCircle,
  RefreshCw,
  X
} from 'lucide-react';
import { Playlist, Song } from '../types';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useAuthStore } from '../store/useAuthStore';
import { ArtworkImage } from '../components/common/ArtworkImage';

const formatUpdatedAt = (updatedAt?: string, createdAt?: string): string => {
  const raw = updatedAt || createdAt;
  if (!raw) return 'Recently updated';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return `Updated ${date.toLocaleDateString()}`;
};

export const PlaylistsView: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const {
    playlists,
    isLoading,
    isSyncingPlaylists,
    playlistError,
    clearPlaylistError,
    syncPlaylists,
    fetchPlaylistDetails,
    getPlaylistSongs,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addTracksToFavorites
  } = useLibraryStore();

  const { setQueue, playTracksNextInQueue, addTracksToQueue, isShuffle, toggleShuffle } = usePlayerStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Playlist Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCover, setNewCover] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Rename / Edit Modal State
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCover, setEditCover] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Confirm Modal State
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    void syncPlaylists();
  }, [isAuthenticated, syncPlaylists]);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (pl) =>
        pl.name.toLowerCase().includes(q) ||
        (pl.description || '').toLowerCase().includes(q)
    );
  }, [playlists, searchQuery]);

  const resolveTracks = async (playlistId: string): Promise<Song[]> => {
    const existing = getPlaylistSongs(playlistId);
    if (existing.length > 0) return existing;
    const fetched = await fetchPlaylistDetails(playlistId);
    if (fetched?.songs && fetched.songs.length > 0) return fetched.songs;
    return getPlaylistSongs(playlistId);
  };

  const handlePlayAll = async (pl: Playlist, shuffle = false) => {
    setOpenMenuId(null);
    const tracks = await resolveTracks(pl.id);
    if (tracks.length === 0) {
      showFeedback('error', `"${pl.name}" has no songs yet.`);
      return;
    }
    if (shuffle) {
      const shuffled = [...tracks];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      if (!isShuffle) toggleShuffle();
      setQueue(shuffled, 0);
      showFeedback('success', `Shuffling "${pl.name}"`);
      return;
    }
    setQueue(tracks, 0);
    showFeedback('success', `Playing "${pl.name}"`);
  };

  const handleQuickAction = async (
    action: 'PLAY_NEXT' | 'ADD_QUEUE' | 'ADD_LIKED' | 'SHARE',
    pl: Playlist & { resolvedCover?: string }
  ) => {
    setOpenMenuId(null);
    const tracks = await resolveTracks(pl.id);

    if (action === 'SHARE') {
      const origin = window.location.origin.includes('localhost')
        ? 'https://syncwave.app'
        : window.location.origin;
      const shareUrl = `${origin}/playlist/${encodeURIComponent(pl.id)}`;
      const cover = pl.resolvedCover || pl.artworkUrl || tracks[0]?.artworkUrl;
      const coverLine = cover ? `\nCover: ${cover}` : '';
      const shareText = `Listen to "${pl.name}" (${tracks.length} songs) on SyncWave.${coverLine}\n${shareUrl}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: pl.name, text: shareText, url: shareUrl });
          showFeedback('success', `Shared "${pl.name}"`);
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(`${pl.name} — ${shareUrl}`);
        showFeedback('success', 'Playlist name & shareable link copied');
      } catch {
        showFeedback('error', 'Unable to share playlist link');
      }
      return;
    }

    if (tracks.length === 0) {
      showFeedback('error', `"${pl.name}" has no songs yet.`);
      return;
    }

    if (action === 'PLAY_NEXT') {
      const inserted = playTracksNextInQueue(tracks);
      showFeedback(
        'success',
        inserted > 0
          ? `Playing ${inserted} song${inserted === 1 ? '' : 's'} from "${pl.name}" next`
          : 'Playlist songs are already up next or playing'
      );
      return;
    }

    if (action === 'ADD_QUEUE') {
      const added = addTracksToQueue(tracks);
      showFeedback(
        'success',
        added > 0
          ? `Added ${added} unique song${added === 1 ? '' : 's'} to queue`
          : 'All songs in this playlist are already in queue'
      );
      return;
    }

    if (action === 'ADD_LIKED') {
      try {
        const { addedCount, skippedCount } = await addTracksToFavorites(tracks);
        if (addedCount > 0) {
          showFeedback(
            'success',
            `Added ${addedCount} song${addedCount === 1 ? '' : 's'} to Liked Songs${
              skippedCount > 0 ? ` (${skippedCount} already liked)` : ''
            }`
          );
        } else {
          showFeedback('success', 'All songs in this playlist are already in Liked Songs');
        }
      } catch (err: any) {
        showFeedback('error', err?.message || 'Unable to add playlist songs to Liked Songs');
      }
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError('Please enter a playlist name.');
      return;
    }
    if (playlists.some((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setCreateError(`A playlist named "${trimmed}" already exists.`);
      return;
    }
    setCreateError(null);
    setIsCreating(true);
    try {
      const created = await createPlaylist(
        trimmed,
        newDesc.trim() || undefined,
        newCover.trim() || undefined
      );
      setNewName('');
      setNewDesc('');
      setNewCover('');
      setIsCreateOpen(false);
      navigate(`/playlist/${created.id}`);
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create playlist');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (pl: Playlist) => {
    setOpenMenuId(null);
    setEditingPlaylist(pl);
    setEditName(pl.name);
    setEditDesc(pl.description || '');
    setEditCover(pl.artworkUrl || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlaylist || !editName.trim()) {
      showFeedback('error', 'Playlist name is required.');
      return;
    }
    setIsSavingEdit(true);
    try {
      await updatePlaylist(editingPlaylist.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        artworkUrl: editCover.trim() || undefined
      });
      await syncPlaylists();
      setEditingPlaylist(null);
      showFeedback('success', 'Playlist updated');
    } catch (err: any) {
      showFeedback('error', err?.message || 'Failed to update playlist');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPlaylist) return;
    setIsDeleting(true);
    try {
      await deletePlaylist(deletingPlaylist.id);
      setDeletingPlaylist(null);
      showFeedback('success', 'Playlist deleted');
    } catch (err: any) {
      showFeedback('error', err?.message || 'Failed to delete playlist');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 md:p-8 space-y-5 md:space-y-6 select-none pb-28 md:pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-medium text-text-primary tracking-tight">
            Your Playlists
          </h1>
          <p className="text-xs text-text-muted mt-1 tabular-nums">
            {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'} &bull;{' '}
            {isAuthenticated ? 'Synced with your account' : 'Local browser playlists'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => void syncPlaylists()}
            disabled={isSyncingPlaylists}
            className="h-9 px-3 rounded-control bg-surface-elevated border border-hairline text-xs text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPlaylists ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setIsCreateOpen(true);
            }}
            className="h-9 px-4 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 transition flex items-center gap-1.5 shadow-subtle"
          >
            <Plus className="w-4 h-4" />
            <span>Create Playlist</span>
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search playlists..."
          aria-label="Search playlists"
          className="w-full h-10 pl-9 pr-8 rounded-control bg-surface border border-hairline text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent/50"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Status Toast */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-card border text-xs ${
            toast.type === 'error'
              ? 'bg-semantic-error/10 border-semantic-error/30 text-semantic-error'
              : 'bg-accent/10 border-accent/30 text-accent'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Error Notice */}
      {playlistError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-card bg-semantic-error/10 border border-semantic-error/30 text-xs text-semantic-error">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{playlistError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                clearPlaylistError();
                void syncPlaylists();
              }}
              className="px-2.5 py-1 rounded bg-semantic-error/20 hover:bg-semantic-error/30 font-medium"
            >
              Retry
            </button>
            <button type="button" onClick={clearPlaylistError} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Loading State */}
      {(isLoading || isSyncingPlaylists) && playlists.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-text-muted">
          <Loader2 className="w-7 h-7 animate-spin text-accent" />
          <p className="text-xs">Loading your playlists...</p>
        </div>
      ) : filteredPlaylists.length === 0 ? (
        <div className="rounded-card bg-surface border border-hairline p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-card bg-surface-elevated border border-hairline flex items-center justify-center mx-auto text-text-muted">
            <ListMusic className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-medium text-text-primary">
            {searchQuery.trim() ? 'No matching playlists found' : 'No playlists yet'}
          </h3>
          <p className="text-xs text-text-muted max-w-sm mx-auto">
            {searchQuery.trim()
              ? `No playlists matched "${searchQuery.trim()}". Try another search term.`
              : 'Create your first playlist to organize songs, queue tracks quickly, and sync across your devices.'}
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 rounded-control bg-surface-elevated border border-hairline text-xs text-text-primary hover:bg-surface-hover"
              >
                Clear search
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="px-4 py-2 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 transition"
              >
                Create Playlist
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredPlaylists.map((pl) => {
            const resolvedTracks = getPlaylistSongs(pl.id);
            const coverSrc = pl.artworkUrl || resolvedTracks[0]?.artworkUrl;
            const songTotal = pl.songIds ? pl.songIds.length : pl.songCount || 0;
            const updatedLabel = formatUpdatedAt(pl.updatedAt, pl.createdAt);

            return (
              <div
                key={pl.id}
                onClick={() => navigate(`/playlist/${pl.id}`)}
                className="p-4 rounded-card bg-surface border border-hairline hover:bg-surface-elevated hover:border-accent/40 transition-all cursor-pointer group relative flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-16 h-16 rounded-control bg-surface-elevated border border-hairline overflow-hidden shrink-0">
                    <ArtworkImage
                      src={coverSrc}
                      alt={pl.name}
                      iconClassName="w-5 h-5 text-text-muted"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-semibold text-text-primary truncate group-hover:text-accent transition-colors">
                      {pl.name}
                    </h4>
                    <p className="text-[11px] text-text-muted line-clamp-2 mt-0.5 min-h-[28px]">
                      {pl.description || 'Personal playlist'}
                    </p>
                    <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-mono text-text-tertiary mt-1.5 tabular-nums">
                      <span>{songTotal} {songTotal === 1 ? 'song' : 'songs'}</span>
                      <span>&bull;</span>
                      <span>{updatedLabel}</span>
                    </div>
                  </div>

                  {/* Card 3-dot Menu */}
                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      aria-label={`Options for ${pl.name}`}
                      onClick={() => setOpenMenuId((prev) => (prev === pl.id ? null : pl.id))}
                      className="p-1.5 rounded-control text-text-muted hover:text-text-primary hover:bg-white/10 transition-colors"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openMenuId === pl.id && (
                      <div
                        role="menu"
                        aria-label={`Options for ${pl.name}`}
                        className="absolute right-0 mt-1 w-48 bg-[#18181b] border border-hairline rounded-card shadow-2xl p-1 z-30 space-y-0.5 text-left"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handlePlayAll(pl, false)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <Play className="w-3.5 h-3.5 text-accent" />
                          <span>Play Now</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handlePlayAll(pl, true)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <Shuffle className="w-3.5 h-3.5 text-accent" />
                          <span>Shuffle</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleQuickAction('PLAY_NEXT', pl)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <ListEnd className="w-3.5 h-3.5 text-text-muted" />
                          <span>Play Next</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleQuickAction('ADD_QUEUE', pl)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <ListPlus className="w-3.5 h-3.5 text-text-muted" />
                          <span>Add to Queue</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleQuickAction('ADD_LIKED', pl)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <Heart className="w-3.5 h-3.5 text-text-muted" />
                          <span>Add to Liked Songs</span>
                        </button>
                        <div className="my-1 border-t border-hairline" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openEditModal(pl)}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-text-muted" />
                          <span>Rename / Edit</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() =>
                            void handleQuickAction('SHARE', { ...pl, resolvedCover: coverSrc })
                          }
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-text-primary hover:bg-white/10"
                        >
                          <Share2 className="w-3.5 h-3.5 text-text-muted" />
                          <span>Share</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setDeletingPlaylist(pl);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-semantic-error hover:bg-semantic-error/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Playlist</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Footer Play / Shuffle Controls */}
                <div
                  className="flex items-center gap-2 pt-2 border-t border-hairline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handlePlayAll(pl, false)}
                    className="flex-1 h-8 rounded-control bg-surface-elevated border border-hairline text-xs font-medium text-text-primary hover:border-accent/40 hover:text-accent transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePlayAll(pl, true)}
                    className="h-8 px-3 rounded-control bg-surface-elevated border border-hairline text-xs text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors flex items-center justify-center gap-1"
                    title="Shuffle playlist"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Playlist Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-card bg-surface border border-hairline p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-text-primary">Create Playlist</h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <p className="text-xs text-semantic-error bg-semantic-error/10 border border-semantic-error/30 px-3 py-2 rounded-control">
                {createError}
              </p>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-text-secondary mb-1">Playlist name *</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Late Night Melodies"
                  autoFocus
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Description</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional description"
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Cover image URL</label>
                <input
                  type="url"
                  value={newCover}
                  onChange={(e) => setNewCover(e.target.value)}
                  placeholder="https://... (optional)"
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="h-9 px-4 rounded-control bg-surface-elevated border border-hairline text-xs text-text-secondary hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="h-9 px-4 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 disabled:opacity-60"
              >
                {isCreating ? 'Creating...' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename / Edit Modal */}
      {editingPlaylist && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingPlaylist(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-card bg-surface border border-hairline p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-text-primary">Edit Playlist Details</h2>
              <button
                type="button"
                onClick={() => setEditingPlaylist(null)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-text-secondary mb-1">Playlist name *</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  autoFocus
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Description</label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Cover image URL</label>
                <input
                  type="url"
                  value={editCover}
                  onChange={(e) => setEditCover(e.target.value)}
                  placeholder="https://... (optional)"
                  className="w-full h-10 px-3 rounded-control bg-surface-elevated border border-hairline text-sm text-text-primary focus:outline-none focus:border-accent/60"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlaylist(null)}
                className="h-9 px-4 rounded-control bg-surface-elevated border border-hairline text-xs text-text-secondary hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="h-9 px-4 rounded-control bg-accent text-black text-xs font-semibold hover:brightness-110 disabled:opacity-60"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingPlaylist && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeletingPlaylist(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-card bg-surface border border-hairline p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-text-primary">Delete Playlist?</h2>
            <p className="text-xs text-text-muted leading-relaxed">
              Delete &ldquo;{deletingPlaylist.name}&rdquo;? Songs inside it will remain safely in your library.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingPlaylist(null)}
                className="h-9 px-4 rounded-control bg-surface-elevated border border-hairline text-xs text-text-secondary hover:text-text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-control bg-semantic-error text-white text-xs font-semibold hover:brightness-110 disabled:opacity-60"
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
