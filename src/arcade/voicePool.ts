import { Platform } from 'react-native';
import type { AudioPlayer } from 'expo-audio';
/** Bounded polyphony: active tails are never stolen. Excess attacks wait for a
 * rewound voice. No seek is issued in the attack path, and no frame timers run. */
export function createVoicePool(create: () => AudioPlayer, count = 4) {
  let disposed = false, enabled = true, cursor = 0;
  const pending: number[] = [];
  const voices = Array.from({ length: count }, () => ({ player: create(), busy: false, startedAt: 0, rewinding: false, ready: true, subscription: undefined as { remove(): void } | undefined }));
  type Voice = typeof voices[number];
  function recoverStoppedWebVoices() {
    if (Platform.OS !== 'web') return;
    const now = Date.now();
    for (const voice of voices) {
      // SDK Web keeps `playing` stale after ended/rejected play; paused reads the
      // HTMLMediaElement directly. A grace period protects asynchronous starts.
      if (voice.busy && !voice.rewinding && now - voice.startedAt >= 32
        && (voice.player.paused === true || voice.player.playing === false || voice.player.currentStatus?.didJustFinish === true)) {
        voice.busy = false; rewind(voice);
      }
    }
  }
  function drain() {
    if (disposed || !enabled) return;
    while (pending.length) {
      let selected = -1;
      for (let i = 0; i < voices.length; i++) {
        const index = (cursor + i) % voices.length, voice = voices[index];
        if (!voice.busy && !voice.rewinding && voice.ready && voice.player.isLoaded !== false) { selected = index; break; }
      }
      if (selected < 0) return;
      const voice = voices[selected]; cursor = (selected + 1) % voices.length;
      pending.shift(); voice.busy = true; voice.ready = false; voice.startedAt = Date.now();
      try { voice.player.play(); } catch { voice.busy = false; rewind(voice); }
    }
  }
  function rewind(voice: Voice) {
    if (disposed || voice.rewinding) return;
    voice.rewinding = true; voice.ready = false;
    // SDK seekTo is async on native. Finish it before admitting another attack.
    try {
      void voice.player.seekTo(0).then(() => {
        if (disposed) return;
        voice.rewinding = false; voice.ready = true; drain();
      }).catch(() => { voice.rewinding = false; /* Failed voice stays unavailable until a later load/reset. */ });
    } catch { voice.rewinding = false; }
  }
  for (const voice of voices) {
    voice.subscription = voice.player.addListener('playbackStatusUpdate', status => {
      if (disposed) return;
      if (status.didJustFinish && voice.busy && !voice.rewinding) { voice.busy = false; rewind(voice); }
      else if (Platform.OS === 'web' && status.playing === false && voice.busy && Date.now() - voice.startedAt >= 32) { recoverStoppedWebVoices(); }
      else if (status.isLoaded && !voice.busy && !voice.rewinding) {
        if (!voice.ready) rewind(voice); else drain();
      }
    });
  }
  /** Cut off what is playing and drop what waits; each voice rewinds for the next play. */
  function stop() {
    pending.length = 0;
    for (const voice of voices) {
      try { voice.player.pause(); } catch { /* optional sound */ }
      if (voice.busy) { voice.busy = false; rewind(voice); }
    }
  }
  return {
    stop,
    play() { if (disposed || !enabled) return; recoverStoppedWebVoices(); if (pending.length < 16) pending.push(1); drain(); },
    setEnabled(next: boolean) {
      enabled = next;
      if (!next) stop(); else drain();
    },
    dispose() {
      disposed = true; pending.length = 0;
      for (const voice of voices) {
        voice.subscription?.remove();
        try { voice.player.remove(); } catch { /* already released */ }
      }
    },
  };
}
