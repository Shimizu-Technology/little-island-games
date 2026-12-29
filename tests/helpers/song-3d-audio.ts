/**
 * The 3D Shell Song board's sound, as the tests hear it (SS1.12, issue #611). Each clip key gets the app's real voice
 * pool (`voicePool.ts`) over fake players that log every play, pause and volume write with the fake clock's time, so a
 * test can tell exactly when each voice was above zero. The cue in front of them is built the way `audio.ts` builds
 * `onTone`: the same Sound and effects gate on `hold` and `play`, the same `feel()` call with the same rows, and every
 * pool disabled while the screen is inactive. A test file mocks `react-native` (Platform) and `src/components/feel`
 * itself, so every haptic, the board's and the cue's, lands in `haptics`.
 */
import type { AudioPlayer } from 'expo-audio';
import { vi } from 'vitest';
import type { ArcadeTone } from '../../src/arcade/audio';
import type { Song3DClock } from '../../src/arcade/games/shell-song/play/run';

export type AudioEntry = { t: number; key: string; voice: number; op: 'play' | 'pause' | 'volume'; v?: number };

export type FakeAudio = {
  tone: ArcadeTone;
  log: AudioEntry[];
  /** Every `hold` and `play` call, gate or not: key, time and haptic flag. */
  calls: { t: number; key: string; haptic: boolean; via: 'hold' | 'cue' }[];
  /** Every handle `release()`, with its time and the key it was for. */
  releases: { t: number; key: string; fade: number }[];
  sound: boolean;
  /** The screen is active and no sheet is open: as `useArcadeAudio`'s `setEnabled`. */
  setActive(active: boolean): void;
  /** Every playing player of `key` stops by itself (Bluetooth headphones disconnecting); returns how many stopped. */
  stopExternally(key: string): number;
};

export const fakeClock: Song3DClock = {
  now: () => Date.now(),
  later: (fn, ms) => setTimeout(fn, ms),
  cancel: t => clearTimeout(t as ReturnType<typeof setTimeout>),
};

/** Real voice pools over logging fake players. `feel` is the (mocked) shared haptic call. */
export async function fakeAudio(options: { sound?: boolean; effects?: boolean; feel: (kind: string, o?: object) => void }): Promise<FakeAudio> {
  const { createVoicePool } = await import('../../src/arcade/voicePool');
  const { arcadeFeel } = await vi.importActual<typeof import('../../src/components/feel')>('../../src/components/feel');
  const log: AudioEntry[] = [];
  const calls: FakeAudio['calls'] = [];
  const releases: FakeAudio['releases'] = [];
  const players: Record<string, { playing: boolean; finish(): void }[]> = {};
  const pools: Record<string, ReturnType<typeof createVoicePool>> = {};
  let voiceId = 0;
  const poolOf = (key: string) => {
    if (pools[key]) return pools[key];
    const list: { playing: boolean; finish(): void }[] = (players[key] = []);
    pools[key] = createVoicePool(() => {
      const id = voiceId++, listeners = new Set<(s: Record<string, unknown>) => void>();
      let volume = 1;
      const p = {
        isLoaded: true, playing: false, paused: true, currentStatus: { didJustFinish: false },
        get volume() { return volume; },
        set volume(v: number) { volume = v; log.push({ t: Date.now(), key, voice: id, op: 'volume', v }); },
        play() { p.playing = true; p.paused = false; log.push({ t: Date.now(), key, voice: id, op: 'play' }); },
        pause() { if (p.playing) log.push({ t: Date.now(), key, voice: id, op: 'pause' }); p.playing = false; p.paused = true; },
        seekTo() { return Promise.resolve(); },
        remove() {},
        addListener(_e: string, fn: (s: Record<string, unknown>) => void) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
        finish() {
          if (p.playing) log.push({ t: Date.now(), key, voice: id, op: 'pause' });
          p.playing = false; p.paused = true;
          for (const fn of listeners) fn({ didJustFinish: true, isLoaded: true, playing: false });
        },
      };
      list.push(p);
      return p as unknown as AudioPlayer;
    }, key.startsWith('song3d-voice-') ? 4 : 1);
    return pools[key];
  };
  const audio: FakeAudio = {
    log, calls, releases, sound: options.sound ?? true,
    tone: undefined as unknown as ArcadeTone,
    setActive(active) { for (const pool of Object.values(pools)) pool.setEnabled(active); enabled = active; },
    stopExternally(key) {
      let stopped = 0;
      for (const p of players[key] ?? []) if (p.playing) { p.finish(); stopped++; }
      return stopped;
    },
  };
  let enabled = true;
  // `audio.ts`'s `hold`: gate, haptic, pool.
  const hold = (key: string, o: { haptic?: boolean } = {}) => {
    calls.push({ t: Date.now(), key, haptic: o.haptic !== false, via: 'hold' });
    if (!enabled || !audio.sound || options.effects === false) return undefined;
    if (o.haptic !== false) options.feel(arcadeFeel[key] ?? (key.startsWith('shell-') ? 'tap' : 'select'));
    if (key === 'song3d-say-tap') return undefined;
    const handle = poolOf(key).play();
    return handle && { release: (fade = 80) => { releases.push({ t: Date.now(), key, fade }); handle.release(fade); } };
  };
  function cue(key: string, haptic: boolean | { haptic?: boolean } = true) {
    const o = typeof haptic === 'boolean' ? { haptic } : haptic;
    hold(key, o);
    calls[calls.length - 1].via = 'cue';
  }
  cue.play = (key: string, o: { haptic?: boolean } = {}) => cue(key, o);
  cue.hold = hold;
  cue.hush = () => {};
  audio.tone = cue as ArcadeTone;
  return audio;
}

/** Each voice's audible stretches: from `play` until its `pause`. */
export function audibleSpans(log: readonly AudioEntry[]): { key: string; voice: number; from: number; to: number }[] {
  const open = new Map<number, { key: string; from: number }>();
  const spans: { key: string; voice: number; from: number; to: number }[] = [];
  for (const e of log) {
    if (e.op === 'play') open.set(e.voice, { key: e.key, from: e.t });
    else if (e.op === 'pause' && open.has(e.voice)) { const o = open.get(e.voice)!; spans.push({ key: o.key, voice: e.voice, from: o.from, to: e.t }); open.delete(e.voice); }
  }
  for (const [voice, o] of open) spans.push({ key: o.key, voice, from: o.from, to: Infinity });
  return spans.sort((a, b) => a.from - b.from);
}

/** The fake clock moves on, letting every rewind's promise settle as it goes. */
export async function wait(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 4; i++) await Promise.resolve();
}
