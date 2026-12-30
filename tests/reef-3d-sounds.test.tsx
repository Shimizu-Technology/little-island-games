/**
 * RB1.14 (issue #588): Reef Builder 3D's sound seam (spec *Testing Decisions*, "Sound seam", R12, and the hub's slot
 * conditions). The real arcade player (`useArcadeAudio`, src/arcade/audio.ts) is mounted with only the native audio
 * players stood in, and the shipped files are read back from disk.
 * - **With `REEF_3D` empty:** the Reef screen loads exactly today's ten clip voices, byte for byte, and plays
 *   `reef-loop.wav`, byte for byte; `gameSounds.ts` holds no Reef entry and nothing of Reef's 3D sounds loads.
 * - **With `REEF_3D` non-empty (a test-supplied switch):** Reef's own clips load with their voices; the lagoon wash is
 *   the only bed, and `reef-loop.wav` never loads on the Reef screen: as the round starts, on resume and back from the
 *   background. The wash plays at 0.2 only while the screen is active, no sheet is open, and Music and Sound are on; it
 *   pauses for Pause, a sheet and the background and resumes where it was, stays under the result card and stops on close.
 * - **Release:** over three rounds no player is made again, and on leaving every clip player and the bed are removed,
 *   with no timer left running.
 * - **The shipped wash** is 24.000 s, 22,050 Hz mono 16-bit, RMS -32 dBFS +/- 1 dB, peaks at or under -12 dBFS, and its
 *   last sample runs into its first with no click and no gap. At the same volume it sits 4.4 dB (+/- 1 dB) under the
 *   shared `reef-loop.wav`, and level with Shell Song's `song-loop.wav` the same way.
 * - **Tone snapshots** (`shared.tone-snapshots`, finished by Shell Song's SS1.14): Reef's gated clips by key and file.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import type { ArcadeId, ArcadeLevel } from '../src/arcade/types';
import type { useArcadeAudio as UseArcadeAudio } from '../src/arcade/audio';
import { reefLevel } from '../src/arcade/games/reef-builder/engine';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; bed: boolean; log: string[]; removed: number; loop: boolean; volume: number; play(): void; pause(): void; remove(): void };
const mock = vi.hoisted(() => ({ players: [] as Player[], bedSources: [] as string[] }));
vi.mock('expo-audio', async () => {
  const R = await import('react');
  const make = (source: unknown, bed: boolean): Player => {
    const player = {
      source: String(source), bed, log: [] as string[], removed: 0, loop: false, volume: 1, isLoaded: true, playing: false, paused: true, currentStatus: {},
      play() { this.log.push('play'); }, pause() { this.log.push('pause'); }, seekTo: () => Promise.resolve(), remove() { this.removed++; },
      listeners: new Set<(s: Record<string, unknown>) => void>(),
      addListener(_: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
    };
    mock.players.push(player);
    return player;
  };
  return {
    createAudioPlayer: (source: unknown) => make(source, false),
    // As expo-audio's own hook: one player per source, made on mount and removed on unmount or a new source.
    useAudioPlayer: (source: unknown) => {
      mock.bedSources.push(String(source));
      const player = R.useMemo(() => make(source, true), [source]);
      R.useEffect(() => () => player.remove(), [player]);
      return player;
    },
  };
});
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: vi.fn(() => Promise.resolve()), notificationAsync: vi.fn(() => Promise.resolve()), selectionAsync: vi.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

const ROOT = process.cwd();
const rel = (p: string) => (p.startsWith(ROOT) ? p.slice(ROOT.length) : p);
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Today's Reef Builder clip voices, in load order, and every file's bytes (program/4.0 at 15080fa5). */
const TODAY_REEF_CLIPS = [
  '/assets/audio/tap.wav', '/assets/arcade/shell-0.wav', '/assets/arcade/coral.wav', '/assets/arcade/clear.wav', '/assets/arcade/sticker.wav',
  '/assets/arcade/shell-0.wav', '/assets/arcade/shell-1.wav', '/assets/arcade/shell-2.wav', '/assets/arcade/shell-3.wav', '/assets/arcade/shell-4.wav',
];
const TODAY_BYTES: Record<string, string> = {
  '/assets/audio/tap.wav': 'c6e0ded34443aa96806dd773b0751d587488ca66f83b4079ebc18a6469cda72e',
  '/assets/arcade/shell-0.wav': '89f0f527b3f55b8a660d73adda87ac6eb37516e2747f0eba45c72c63a1dccc58',
  '/assets/arcade/coral.wav': '3cd083ffea7a85e94c011ec7a5140699498398ac44edc4417e7b645acebab208',
  '/assets/arcade/clear.wav': '052a5a109a0e16b5f837c34da070ad29c7e591134688936d8ccca83a1467340c',
  '/assets/arcade/sticker.wav': 'ee9e3e1de3d837a32d84b0f12c71e8a94f4aac9cbd7c51bd511333ff407dd52b',
  '/assets/arcade/shell-1.wav': 'b2c6f5e4a6d0bddfb22be63a96fc7969a4d1ca69dcf2f4066812fca41004bfb7',
  '/assets/arcade/shell-2.wav': 'b8a004f38f000ec6a57808dfc7cb6a183a06e8ae34c60335674e216dcf4e67bf',
  '/assets/arcade/shell-3.wav': '07167086c5d98eeb7f5dd9539ba4f8e8e01d60117b2a3222be67aa2b82d3d863',
  '/assets/arcade/shell-4.wav': '021d76ea91070359c5eeb5a1602355615fdc127874a074b67db136fc2dfd0ee6',
  '/assets/arcade/kit/reef-loop.wav': '34627eb35264ab74f74939cb9de406ad2be3917ff9c9e6759fdfe413b61401a5',
};
const REEF_LOOP = '/assets/arcade/kit/reef-loop.wav', WASH = '/assets/arcade/reef-sfx/lagoon-wash.wav';

/** Reef's clips and bed with the switch on: every key's file and its voices (pick-up and placing two each). */
const REEF_3D_SNAPSHOT = {
  tones: {
    'reef3d-pick': '/assets/arcade/reef-sfx/pick.wav', 'reef3d-place': '/assets/arcade/reef-sfx/place.wav',
    'reef3d-chime-1': '/assets/arcade/reef-sfx/chime-1.wav', 'reef3d-chime-2': '/assets/arcade/reef-sfx/chime-2.wav',
    'reef3d-chime-3': '/assets/arcade/reef-sfx/chime-3.wav', 'reef3d-chime-4': '/assets/arcade/reef-sfx/chime-4.wav',
    'reef3d-streak-1': '/assets/arcade/reef-sfx/streak-1.wav', 'reef3d-streak-2': '/assets/arcade/reef-sfx/streak-2.wav',
    'reef3d-streak-3': '/assets/arcade/reef-sfx/streak-3.wav', 'reef3d-streak-4': '/assets/arcade/reef-sfx/streak-4.wav',
    'reef3d-streak-5': '/assets/arcade/reef-sfx/streak-5.wav', 'reef3d-streak-6': '/assets/arcade/reef-sfx/streak-6.wav',
    'reef3d-clean': '/assets/arcade/reef-sfx/clean.wav', 'reef3d-tide': '/assets/arcade/reef-sfx/tide.wav', 'reef3d-pip': '/assets/arcade/reef-sfx/pip.wav',
  },
  fast: undefined,
  paired: ['reef3d-pick', 'reef3d-place'],
  music: WASH,
};

type Hook = typeof UseArcadeAudio;
type HostProps = { game: ArcadeId; settings: Settings; music: boolean; active: boolean; sheet: boolean; level: ArcadeLevel | 'endless' | null };
let tree: ReactTestRenderer | undefined, audio: ReturnType<Hook> | undefined;
const on: Settings = { sound: true, help: true };
function host(hook: Hook) {
  return function Host({ game, settings, music, active, sheet, level }: HostProps) {
    audio = hook(game, settings, music, active, sheet, false, level);
    return null;
  };
}
let Host: ReturnType<typeof host>;
const base: HostProps = { game: 'reef-builder', settings: on, music: true, active: true, sheet: false, level: reefLevel('w1-1') };
async function mount(props: Partial<HostProps> = {}) { await act(async () => { tree = create(<Host {...base} {...props}/>); }); }
async function update(props: Partial<HostProps>) { await act(async () => { tree!.update(<Host {...base} {...props}/>); }); }
const clips = () => mock.players.filter(p => !p.bed).map(p => rel(p.source));
const beds = () => mock.players.filter(p => p.bed);

/** The audio module, with `REEF_3D` switched on (`w1` and Free Play) when `switched`. */
async function load(switched: boolean): Promise<{ hook: Hook; gameSounds: typeof import('../src/arcade/gameSounds').gameSounds }> {
  vi.resetModules();
  if (switched) vi.doUnmock('../src/arcade/games/reef-builder/play/choose');
  else vi.doMock('../src/arcade/games/reef-builder/play/choose', async (importOriginal) => ({
    ...await importOriginal<typeof import('../src/arcade/games/reef-builder/play/choose')>(),
    REEF_3D: new Set(),
  }));
  const { useArcadeAudio } = await import('../src/arcade/audio');
  const { gameSounds } = await import('../src/arcade/gameSounds');
  return { hook: useArcadeAudio, gameSounds };
}

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; mock.bedSources.length = 0; });
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined; audio = undefined;
  vi.doUnmock('../src/arcade/games/reef-builder/play/choose');
  vi.useRealTimers(); vi.unstubAllGlobals();
});

describe('RB1.14 sound seam: with REEF_3D empty, the Reef screen sounds exactly as today', () => {
  it('loads exactly today\'s ten clip voices and the shared reef-loop.wav, every file byte for byte, and nothing of Reef\'s 3D sounds', async () => {
    const { hook, gameSounds } = await load(false);
    expect(gameSounds['reef-builder']).toBeUndefined();
    Host = host(hook);
    await mount();
    expect(clips()).toEqual(TODAY_REEF_CLIPS);
    expect(mock.bedSources.map(rel)).toEqual([REEF_LOOP]);
    expect(beds().map(p => rel(p.source))).toEqual([REEF_LOOP]);
    for (const path of [...new Set([...TODAY_REEF_CLIPS, REEF_LOOP])]) expect(sha(`.${path}`), path).toBe(TODAY_BYTES[path]);
    expect([...clips(), ...mock.bedSources].some(s => s.includes('reef-sfx'))).toBe(false);
    expect(beds()[0]!.volume).toBe(0.2);
    expect(beds()[0]!.log.at(-1)).toBe('play');
  });
});

describe('RB1.14 sound seam: with REEF_3D non-empty, the lagoon wash is Reef\'s only bed', () => {
  it.each([
    ['map', null, 11, REEF_LOOP],
    ['World 2', reefLevel('w2-1'), 11, REEF_LOOP],
    ['Make Ten', reefLevel('learn-1'), 11, REEF_LOOP],
    ['World 1', reefLevel('w1-1'), 28, WASH],
    ['Free Play', 'endless', 28, WASH],
  ] as const)('%s makes %d players and loads only its bed', async (_place, level, count, path) => {
    const { hook } = await load(true);
    Host = host(hook);
    await mount({ level });
    expect(mock.players).toHaveLength(count);
    expect(beds().map(p => rel(p.source))).toEqual([path]);
    expect([...new Set(mock.bedSources.map(rel))]).toEqual([path]);
  });

  it('loads Reef\'s own clips after today\'s, with two voices for the pick-up and the placing', async () => {
    const { hook } = await load(true);
    Host = host(hook);
    await mount();
    const loaded = clips();
    expect(loaded.slice(0, TODAY_REEF_CLIPS.length)).toEqual(TODAY_REEF_CLIPS);
    const own = loaded.slice(TODAY_REEF_CLIPS.length);
    const expected = Object.entries(REEF_3D_SNAPSHOT.tones).flatMap(([key, path]) => (REEF_3D_SNAPSHOT.paired.includes(key) ? [path, path] : [path]));
    expect(own).toEqual(expected);
  });

  it('never loads reef-loop.wav on the Reef screen: as the round starts, through Pause and a sheet, and back from the background', async () => {
    const { hook } = await load(true);
    Host = host(hook);
    await mount({ active: false });
    await update({ active: true });
    await update({ active: false }); // Pause
    await update({ active: true });
    await update({ sheet: true });
    await update({ sheet: false });
    await update({ active: false }); // the background
    await update({ active: true });
    expect([...new Set(mock.bedSources.map(rel))]).toEqual([WASH]);
    expect(beds()).toHaveLength(1);
    expect(mock.players.some(p => rel(p.source) === REEF_LOOP)).toBe(false);
  });

  it('plays the wash at 0.2, looping, only while active with no sheet and Music and Sound both on, and pauses and resumes the same player', async () => {
    const { hook } = await load(true);
    Host = host(hook);
    await mount();
    const bed = beds()[0]!;
    expect(rel(bed.source)).toBe(WASH);
    expect(bed.volume).toBe(0.2);
    expect(bed.loop).toBe(true);
    for (const active of [true, false]) for (const sheet of [false, true]) for (const music of [true, false]) for (const sound of [true, false]) {
      await update({ active, sheet, music, settings: { ...on, sound } });
      const playing = active && !sheet && music && sound;
      expect(bed.log.at(-1), JSON.stringify({ active, sheet, music, sound })).toBe(playing ? 'play' : 'pause');
    }
    // Pause, a sheet and the background pause it; coming back plays the same player on from where it was (no new bed).
    for (const away of [{ active: false }, { sheet: true }, { active: false }]) {
      await update({});
      expect(bed.log.at(-1)).toBe('play');
      await update(away);
      expect(bed.log.at(-1)).toBe('pause');
    }
    await update({});
    expect(bed.log.at(-1)).toBe('play');
    expect(beds()).toHaveLength(1);
    // The result card is no sheet: the wash stays at its level under it, and stops when the screen closes.
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(bed.log.at(-1)).toBe('pause');
    expect(bed.removed).toBe(1);
  });

  it('plays the shared beds at the same 0.2: today\'s reef-loop.wav on another game\'s screen, and Shell Song\'s song-loop.wav', async () => {
    const { hook } = await load(true);
    Host = host(hook);
    for (const [game, path] of [['canoe-cargo', REEF_LOOP], ['shell-song', '/assets/arcade/kit/song-loop.wav'], ['reef-builder', WASH]] as const) {
      mock.players.length = 0;
      await mount({ game });
      expect(beds().map(p => rel(p.source)), game).toEqual([path]);
      expect(beds()[0]!.volume).toBe(0.2);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('over three rounds makes no player again, and on leaving removes every clip player and the wash, with no timer left', async () => {
    vi.useFakeTimers();
    const { hook } = await load(true);
    Host = host(hook);
    await mount({ active: false });
    const made = mock.players.length;
    for (let round = 0; round < 3; round++) {
      await update({ active: true });
      for (const key of ['reef3d-pick', 'reef3d-place', 'reef3d-chime-2', 'reef3d-streak-3', 'reef3d-clean', 'reef3d-tide', 'reef3d-pip']) await act(async () => { audio!.tone(key, false); });
      await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
      await update({ active: false }); // the round ends, and Try again opens the next
    }
    expect(mock.players.length).toBe(made);
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(mock.players.filter(p => p.removed !== 1).map(p => rel(p.source))).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('RB1.14 tone snapshots cover Reef Builder 3D\'s clips', () => {
  it('lists exactly Reef\'s gated clips, voices and bed by key and file with the switch on, and none with it empty', async () => {
    const off = (await load(false)).gameSounds;
    expect(off['reef-builder']).toBeUndefined();
    const onTable = (await load(true)).gameSounds;
    const reef = onTable['reef-builder']!;
    expect(Object.keys(onTable).filter(id => id !== 'reef-builder').sort()).toEqual(Object.keys(off).sort());
    expect({
      tones: Object.fromEntries(Object.entries(reef.tones).map(([k, l]) => [k, rel(String(l()))])),
      fast: reef.fast, paired: reef.paired, music: rel(String(reef.music!())),
    }).toEqual(REEF_3D_SNAPSHOT);
  });
});

/** A 16-bit mono PCM WAV file, read back: its format and its samples. */
function readWav(path: string) {
  const b = readFileSync(path);
  expect(b.toString('ascii', 0, 4)).toBe('RIFF');
  expect(b.toString('ascii', 8, 12)).toBe('WAVE');
  const format = { audio: b.readUInt16LE(20), channels: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34) };
  expect(b.toString('ascii', 36, 40)).toBe('data');
  const n = b.readUInt32LE(40) / 2, pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) pcm[i] = b.readInt16LE(44 + i * 2);
  return { format, pcm };
}
const dbfs = (v: number) => 20 * Math.log10(v);
const rmsOf = (pcm: Int16Array, from = 0, to = pcm.length) => { let s = 0; for (let i = from; i < to; i++) s += (pcm[i]! / 32768) ** 2; return Math.sqrt(s / (to - from)); };
const peakOf = (pcm: Int16Array) => { let p = 0; for (const v of pcm) p = Math.max(p, Math.abs(v) / 32768); return p; };
/**
 * The loop's join, from its samples: the step from the last sample into the first and the bend there, each against
 * the 99.9th percentile of the loop's own steps and bends. A click is a step or a bend far over the loop's own.
 */
function joinOf(pcm: Int16Array) {
  const n = pcm.length, steps: number[] = [], bends: number[] = [];
  for (let i = 1; i < n; i++) steps.push(Math.abs(pcm[i]! - pcm[i - 1]!));
  for (let i = 2; i < n; i++) bends.push(Math.abs(pcm[i]! - 2 * pcm[i - 1]! + pcm[i - 2]!));
  steps.sort((a, b) => a - b); bends.sort((a, b) => a - b);
  return {
    step: Math.abs(pcm[0]! - pcm[n - 1]!), bend: Math.abs(pcm[0]! - 2 * pcm[n - 1]! + pcm[n - 2]!), bendIn: Math.abs(pcm[1]! - 2 * pcm[0]! + pcm[n - 1]!),
    ownStep: steps[Math.floor(steps.length * 0.999)]!, ownBend: bends[Math.floor(bends.length * 0.999)]!,
  };
}
/** What is wrong with a loop's join: a click (a step or bend over the loop's own) or a gap (a silent end). */
function joinFaults(pcm: Int16Array): string[] {
  const j = joinOf(pcm), edge = Math.round(0.05 * 22_050), whole = dbfs(rmsOf(pcm)), faults: string[] = [];
  if (j.step > j.ownStep) faults.push(`step ${j.step} over ${j.ownStep}`);
  if (Math.max(j.bend, j.bendIn) > j.ownBend) faults.push(`bend ${Math.max(j.bend, j.bendIn)} over ${j.ownBend}`);
  if (dbfs(rmsOf(pcm, 0, edge)) < whole - 10) faults.push('silent head');
  if (dbfs(rmsOf(pcm, pcm.length - edge)) < whole - 10) faults.push('silent tail');
  return faults;
}

describe('RB1.14 the shipped lagoon wash', () => {
  const { format, pcm } = readWav(`.${WASH}`);

  it('is 24 s of 22,050 Hz mono 16-bit PCM, at RMS -32 dBFS +/- 1 dB with peaks at or under -12 dBFS', () => {
    expect(format).toEqual({ audio: 1, channels: 1, rate: 22_050, bits: 16 });
    expect(pcm.length).toBe(24 * 22_050);
    expect(Math.abs(dbfs(rmsOf(pcm)) + 32)).toBeLessThanOrEqual(1);
    expect(dbfs(peakOf(pcm))).toBeLessThanOrEqual(-12);
  });

  it('loops with no click and no gap: its last sample runs straight into its first', () => {
    expect(joinFaults(pcm)).toEqual([]);
    // The check itself finds a click at the join and a silent end.
    const jump = new Int16Array(pcm); jump[0] = jump[0]! + 4000;
    expect(joinFaults(jump).length).toBeGreaterThan(0);
    const silent = new Int16Array(pcm); silent.fill(0, pcm.length - 2000);
    expect(joinFaults(silent).length).toBeGreaterThan(0);
  });

  it('sits about 4.4 dB under the shared reef-loop.wav at the same volume, as volume 0.12 against 0.2 would (and so under song-loop.wav)', () => {
    const wash = dbfs(rmsOf(pcm));
    for (const loop of [REEF_LOOP, '/assets/arcade/kit/song-loop.wav']) {
      const other = readWav(`.${loop}`);
      expect(other.format).toEqual({ audio: 1, channels: 1, rate: 22_050, bits: 16 });
      const under = dbfs(rmsOf(other.pcm)) - wash;
      expect(Math.abs(under - -20 * Math.log10(0.6)), loop).toBeLessThanOrEqual(1);
    }
  });
});
