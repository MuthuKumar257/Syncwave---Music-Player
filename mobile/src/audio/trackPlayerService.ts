import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '../store/usePlayerStore';

export async function PlaybackService(): Promise<void> {
  let wasPlayingBeforeDuck = false;

  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    const store = usePlayerStore.getState();
    if (!store.isPlaying) {
      void store.togglePlayPause();
    }
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    const store = usePlayerStore.getState();
    if (store.isPlaying) {
      void store.togglePlayPause();
    }
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    void usePlayerStore.getState().playNext();
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    void usePlayerStore.getState().playPrevious();
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    if (typeof event.position === 'number') {
      void usePlayerStore.getState().seekTo(event.position);
    }
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    const store = usePlayerStore.getState();
    if (store.isPlaying) {
      void store.togglePlayPause();
    }
  });

  // Handle Android audio focus interruptions, phone calls, and headphone disconnects
  if ((Event as any).RemoteDuck) {
    TrackPlayer.addEventListener((Event as any).RemoteDuck, (event: { paused?: boolean; permanent?: boolean }) => {
      const store = usePlayerStore.getState();
      if (event.permanent) {
        wasPlayingBeforeDuck = false;
        if (store.isPlaying) {
          void store.togglePlayPause();
        }
      } else if (event.paused) {
        wasPlayingBeforeDuck = store.isPlaying;
        if (store.isPlaying) {
          void store.togglePlayPause();
        }
      } else if (wasPlayingBeforeDuck) {
        wasPlayingBeforeDuck = false;
        if (!store.isPlaying) {
          void store.togglePlayPause();
        }
      }
    });
  }
}
