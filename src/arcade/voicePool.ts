import { Platform } from 'react-native';
import type { AudioPlayer } from 'expo-audio';
/** A note `play()` started or queued. `release()` fades that note out; once its voice has finished or moved on, it does nothing. */
export type VoiceHandle = { release(fadeMs?: number): void };
/** Fade steps, about one frame each. */
const FADE_STEP_MS = 16;
/** Bounded polyphony: active tails are never stolen. Excess attacks wait for a rewound voice. The attack path still
 * issues no seek and runs no timer. Only a fade, from `release()`, runs a timer: one per fading voice, cleared when the
 * fade ends, on `stop()` and on `dispose()`. */
export function createVoicePool(create: () => AudioPlayer, count = 4) {
  let disposed = false, enabled = true, cursor = 0;
  type Ticket = { voice?: Voice; note: number; released: boolean };
  const pending: Ticket[] = [];
  const voices = Array.from({ length: count }, () => ({ player: create(), busy: false, startedAt: 0, rewinding: false, ready: true, subscription: undefined as { remove(): void } | undefined,
    /** Counts the notes this voice has started, so a handle can tell its own note from a later one. */
    note: 0, fade: undefined as { timer: ReturnType<typeof setInterval>; volume: number } | undefined }));
  type Voice = typeof voices[number];
  /** End a fade early: clear its timer and put the voice's volume back. Does nothing when the voice is not fading. */
  function endFade(voice: Voice) {
    const fade = voice.fade;
    if (!fade) return;
    clearInterval(fade.timer); voice.fade = undefined;
    try { voice.player.volume = fade.volume; } catch { /* released player */ }
  }
  function recoverStoppedWebVoices() {
    if (Platform.OS !== 'web') return;
    const now = Date.now();
    for (const voice of voices) {
      // SDK Web keeps `playing` stale after ended/rejected play; paused reads the
      // HTMLMediaElement directly. A grace period protects asynchronous starts.
      if (voice.busy && !voice.rewinding && now - voice.startedAt >= 32
        && (voice.player.paused === true || voice.player.playing === false || voice.player.currentStatus?.didJustFinish === true)) {
        endFade(voice); voice.busy = false; rewind(voice);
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
      const ticket = pending.shift()!; voice.busy = true; voice.ready = false; voice.startedAt = Date.now();
      ticket.voice = voice; ticket.note = ++voice.note;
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
      if (status.didJustFinish && voice.busy && !voice.rewinding) { endFade(voice); voice.busy = false; rewind(voice); }
      else if (Platform.OS === 'web' && status.playing === false && voice.busy && Date.now() - voice.startedAt >= 32) { recoverStoppedWebVoices(); }
      else if (status.isLoaded && !voice.busy && !voice.rewinding) {
        if (!voice.ready) rewind(voice); else drain();
      }
    });
  }
  /** Pause the voice, put its volume back, and free it for the next note. */
  function finish(voice: Voice) {
    try { voice.player.pause(); } catch { /* optional sound */ }
    endFade(voice);
    voice.busy = false; rewind(voice);
  }
  /** Step the note's voice down to silence over `fadeMs`, then free it. A queued note is dropped; a finished or reused voice is left alone. */
  function release(ticket: Ticket, fadeMs: number) {
    if (disposed || ticket.released) return;
    ticket.released = true;
    const voice = ticket.voice;
    if (!voice) { const at = pending.indexOf(ticket); if (at >= 0) pending.splice(at, 1); return; }
    if (!voice.busy || voice.note !== ticket.note || voice.fade) return;
    // A fade that isn't a finite length cuts at once, so no step timer can run forever.
    const steps = Number.isFinite(fadeMs) ? Math.ceil(Math.max(0, fadeMs) / FADE_STEP_MS) : 0;
    if (!steps) { finish(voice); return; }
    let volume = 1;
    try { if (typeof voice.player.volume === 'number') volume = voice.player.volume; } catch { /* default volume */ }
    let step = 0;
    const timer = setInterval(() => {
      step++;
      if (step >= steps) { finish(voice); return; }
      try { voice.player.volume = volume * (1 - step / steps); } catch { /* released player */ }
    }, FADE_STEP_MS);
    voice.fade = { timer, volume };
  }
  /** Cut off what is playing and drop what waits; each voice rewinds for the next play. */
  function stop() {
    pending.length = 0;
    for (const voice of voices) {
      try { voice.player.pause(); } catch { /* optional sound */ }
      endFade(voice);
      if (voice.busy) { voice.busy = false; rewind(voice); }
    }
  }
  return {
    stop,
    /** Start a note, or queue it for the next free voice. Callers that only play may ignore the handle. */
    play(): VoiceHandle | undefined {
      if (disposed || !enabled) return;
      recoverStoppedWebVoices();
      // A seventeenth waiting note is dropped, as before, and has no handle.
      const ticket: Ticket | undefined = pending.length < 16 ? { note: 0, released: false } : undefined;
      if (ticket) pending.push(ticket);
      drain();
      return ticket && { release: (fadeMs = 80) => release(ticket, fadeMs) };
    },
    setEnabled(next: boolean) {
      enabled = next;
      if (!next) stop(); else drain();
    },
    dispose() {
      disposed = true; pending.length = 0;
      for (const voice of voices) {
        if (voice.fade) { clearInterval(voice.fade.timer); voice.fade = undefined; }
        voice.subscription?.remove();
        try { voice.player.remove(); } catch { /* already released */ }
      }
    },
  };
}
