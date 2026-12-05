import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';

describe('Mobile — Playlists Tab Navigation, Routing & Playback Continuity', () => {
  const srcRoot = path.resolve(__dirname, '..');

  beforeEach(async () => {
    vi.restoreAllMocks();
    await AsyncStorage.clear();
  });

  it('registers PlaylistsTab, Playlists stack route, linking paths, and PlaylistsScreen controls', () => {
    const mainTab = fs.readFileSync(path.join(srcRoot, 'navigation/MainTabNavigator.tsx'), 'utf8');
    const rootNav = fs.readFileSync(path.join(srcRoot, 'navigation/RootNavigator.tsx'), 'utf8');
    const linking = fs.readFileSync(path.join(srcRoot, 'navigation/linking.ts'), 'utf8');
    const playlistsScreen = fs.readFileSync(path.join(srcRoot, 'screens/playlists/PlaylistsScreen.tsx'), 'utf8');

    expect(mainTab).toContain("name: 'PlaylistsTab'");
    expect(mainTab).toContain("label: 'Playlists'");
    expect(rootNav).toContain('name="Playlists"');
    expect(linking).toContain("PlaylistsTab: 'playlists'");
    expect(linking).toContain("path: 'playlist/:playlistId'");
    expect(playlistsScreen).toContain('Your Playlists');
    expect(playlistsScreen).toContain('Search playlists...');
    expect(playlistsScreen).toContain("navigation.navigate('PlaylistDetail', { playlistId: pl.id })");
  });

  it('keeps queue and active song intact when managing playlists and navigating', async () => {
    const track1 = {
      id: 'm_track_1',
      title: 'Naa Ready',
      artist: 'Anirudh Ravichander',
      durationMs: 240000,
      sourcePlatform: 'YOUTUBE' as const,
      sourceUrl: '',
      isPlayableDirectly: true,
    };

    usePlayerStore.setState({
      currentTrack: track1,
      queue: [track1],
      queueIndex: 0,
      isPlaying: true,
    });

    await useLibraryStore.getState().switchUser(null);
    const created = await useLibraryStore.getState().createPlaylist('Roadtrip Mix', [track1]);

    expect(created.name).toBe('Roadtrip Mix');
    expect(usePlayerStore.getState().currentTrack?.id).toBe(track1.id);
    expect(usePlayerStore.getState().isPlaying).toBe(true);
    expect(usePlayerStore.getState().queue.length).toBe(1);
  });
});
