/**
 * Shell Song's shared audio (#600) through the real `useArcadeAudio`: `cue.hold`, `say.stop`, the loop's `quiet`, and
 * the `song3d-*` haptic rows. Shell Song registers its 3D clips at the checkpoint. The empty-switch row
 * exercises the audio hook with the same haptic and no 3D clip.
 *
 * The family's settings always win. `hold` passes the same Sound and effects gate and the same `feel()` call as
 * `cue.play`; `quiet` can only pause the loop, never start it; `say.stop` only cuts off a line already playing.
 */
import React, { useLayoutEffect } from 'react';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import { arcadeIds, type ArcadeId } from '../src/arcade/types';
import { songLevel } from '../src/arcade/games/shell-song/engine';
import { UNRECORDED } from '../src/arcade/unrecorded';
import { gameSounds } from '../src/arcade/gameSounds';
import arcadeSpeech from '../scripts/arcade-speech.json';

const beach = vi.hoisted(() => ({ clips: [] as readonly string[] }));
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
  // Metro resolves the player's lazy require of Beach Ball's generated clips to its .ts file; Node here needs to be told how.
  extensions['.ts'] = (m, path) => {
    if (!path.endsWith('/beach-ball/play/effects.generated.ts')) throw new Error(`This test only loads the beach clips, not ${path}.`);
    m.exports = { beachClips: beach.clips };
  };
});
type Player = { source: unknown; log: string[]; volume: number; listeners: Set<(s: Record<string, unknown>) => void>; play(): void; pause(): void };
const mock = vi.hoisted(() => ({
  players: [] as Player[],
  impact: [] as unknown[], notification: [] as unknown[], selection: 0,
  speech: { plays: [] as string[], stops: 0, play: (key: string) => { mock.speech.plays.push(key); return true; }, stop: () => { mock.speech.stops++; } },
  loop: { calls: [] as string[], play() { mock.loop.calls.push('play'); }, pause() { mock.loop.calls.push('pause'); }, loop: false, volume: 0 },
  os: 'ios', reduced: false,
}));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    let volume = 1;
    const player = {
      source, log: [] as string[], isLoaded: true, playing: false, paused: true, currentStatus: { didJustFinish: false },
      listeners: new Set<(s: Record<string, unknown>) => void>(),
      get volume() { return volume; }, set volume(v: number) { volume = v; player.log.push(`volume ${Math.round(v * 1000) / 1000}`); },
      play() { player.log.push('play'); }, pause() { player.log.push('pause'); },
      seekTo() { player.log.push('seek'); return Promise.resolve(); }, remove() {},
      addListener(_e: string, fn: (s: Record<string, unknown>) => void) { player.listeners.add(fn); return { remove: () => player.listeners.delete(fn) }; },
    };
    mock.players.push(player); return player;
  },
  useAudioPlayer: () => mock.loop,
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => mock.speech }));
vi.mock('react-native', () => ({ Platform: { get OS() { return mock.os; } } }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('expo-haptics', () => ({
  impactAsync: (style: unknown) => { mock.impact.push(style); return Promise.resolve(); },
  notificationAsync: (kind: unknown) => { mock.notification.push(kind); return Promise.resolve(); },
  selectionAsync: () => { mock.selection++; return Promise.resolve(); },
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));

const { useArcadeAudio } = await import('../src/arcade/audio');
beach.clips = (await import('../src/arcade/games/beach-ball/play/effects.generated')).beachClips;
const { arcadeFeel } = await import('../src/components/feel');
type Audio = ReturnType<typeof useArcadeAudio>;

let tree: ReactTestRenderer | undefined;
/** The hook's latest result, as the screen would hold it. */
const probe = { audio: undefined as unknown as Audio };
type Args = { game?: ArcadeId; settings?: Settings; music?: boolean; active?: boolean; sheetOpen?: boolean; quiet?: boolean; level?: Parameters<typeof useArcadeAudio>[6]; useAudio?: typeof useArcadeAudio };
/** The hook as the screen calls it. Leaving `quiet` out calls it with five arguments, as the screen did before. */
function Probe({ game = 'shell-song', settings = on, music = true, active = true, sheetOpen = false, quiet, level, useAudio = useArcadeAudio }: Args) {
  const args: [quiet?: boolean, level?: Args['level']] = level !== undefined
    ? [quiet, level]
    : (quiet === undefined ? [] : [quiet]);
  const audio = useAudio(game, settings, music, active, sheetOpen, ...args);
  useLayoutEffect(() => { probe.audio = audio; });
  return null;
}
async function mount(args: Args = {}) { await act(async () => { tree = create(<Probe {...args}/>); }); }
async function update(args: Args) { await act(async () => { tree!.update(<Probe {...args}/>); }); }
const on: Settings = { sound: true, help: true, effects: true };
const felt = () => [...mock.impact, ...mock.notification, ...Array(mock.selection).fill('select')];
const played = () => mock.players.flatMap(p => p.log.filter(e => e === 'play').map(() => p.source));
const reset = () => { mock.impact.length = 0; mock.notification.length = 0; mock.selection = 0; for (const p of mock.players) p.log.length = 0; mock.loop.calls.length = 0; mock.speech.plays.length = 0; mock.speech.stops = 0; };

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; mock.os = 'ios'; mock.reduced = false; reset(); });
afterEach(async () => { if (tree) await act(async () => { tree!.unmount(); }); tree = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('song3d-say-tap: a haptic with no clip', () => {
  it('fires one tap and plays no sound with Sound and effects on', async () => {
    await mount();
    reset();
    probe.audio.tone.play!('song3d-say-tap');
    expect(felt()).toEqual(['light']);
    expect(played()).toEqual([]);
    // The plain call form every board uses gives the same.
    reset();
    probe.audio.tone('song3d-say-tap');
    expect(felt()).toEqual(['light']);
    expect(played()).toEqual([]);
  });

  it('fires nothing with Sound off, effects off, on the web or under Reduce Motion', async () => {
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await mount({ settings }); reset();
      probe.audio.tone.play!('song3d-say-tap'); probe.audio.tone('song3d-say-tap');
      expect(felt(), JSON.stringify(settings)).toEqual([]);
      expect(played()).toEqual([]);
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
    for (const where of ['web', 'reduced'] as const) {
      mock.os = where === 'web' ? 'web' : 'ios'; mock.reduced = where === 'reduced';
      await mount(); reset();
      probe.audio.tone.play!('song3d-say-tap');
      expect(felt(), where).toEqual([]);
      expect(played()).toEqual([]);
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
  });

  it('is in no speech manifest, no recorded voice, UNRECORDED, the audio receipt or any clip table', () => {
    const key = 'song3d-say-tap';
    const manifestTimeout = process.env.GITHUB_ACTIONS === 'true'
      ? 30_000
      : process.env.LITTLE_ISLAND_SLOW_HOST === '1'
        ? 300_000
        : loadavg()[0] > cpus().length * 4 ? 150_000 : 30_000;
    const manifest = JSON.parse(execFileSync('python3', ['scripts/generate-audio.py', '--manifest'], { encoding: 'utf8', timeout: manifestTimeout })) as Record<string, string>;
    expect(manifest).not.toHaveProperty(key);
    expect(arcadeSpeech).not.toHaveProperty(key);
    expect(UNRECORDED.has(key)).toBe(false);
    for (const file of ['src/content/neuralAudio.ts', 'src/content/audioSources.ts', 'scripts/public-audio-receipt.json', 'scripts/export-public.mjs', 'src/arcade/audio.ts', 'src/arcade/gameSounds.ts']) {
      expect(readFileSync(file, 'utf8').includes(key), file).toBe(false);
    }
    // SS1.14 added Shell Song 3D's clips in play/tones.ts and scripts/public-audio-receipt.json, gated behind SONG_3D
    // in gameSounds.ts; audio.ts and gameSounds.ts still carry no song3d literal, and with SONG_3D empty nothing loads.
    for (const file of ['src/arcade/audio.ts', 'src/arcade/gameSounds.ts']) {
      expect(readFileSync(file, 'utf8').includes('song3d'), file).toBe(false);
    }
    expect(gameSounds['shell-song']).toBeDefined();
    expect(gameSounds['shell-song']!.tones).not.toHaveProperty(key);
  });
});

describe('arcadeFeel', () => {
  /** Today's rows (program/4.0 at 87da8bdd), every one kept as it was. */
  const today: Record<string, string> = {
    "flight-clear": "success", "crab-hop": "tap", "crab-goal": "success", "crossing-blocked": "soft",
    "crossing-car-bump": "heavy", "crossing-tram-bump": "heavy", "crossing-splash": "medium",
    "crossing-milestone": "success", "lagoon-snap": "soft", "lagoon-jump": "medium", "lagoon-roll": "medium",
    "lagoon-lane": "soft", "lagoon-land": "medium", "lagoon-splash": "medium", "lagoon-shell": "tap",
    "lagoon-thump": "heavy", "lagoon-power": "success", "run-near": "warning", "run-edge": "warning",
    "clear": "success", "sticker": "success", "checkpoint": "success", "star": "success", "coral": "heavy",
    "bump": "heavy", "rail-swoosh-up": "select", "rail-swoosh-right": "select", "rail-swoosh-down": "select",
    "rail-swoosh-left": "select", "rail-mango": "tap", "rail-cozy": "success", "rail-bonk": "soft",
    "palm-toss": "select", "palm-net": "tap", "palm-twin": "success", "palm-repair": "success", "palm-shield": "soft",
    "palm-heart": "soft", "flight3d-lift": "soft", "flight3d-golden": "tap", "flight3d-bump": "medium",
    "flight3d-ring-right": "success", "cargo-slide": "select", "cargo-turn": "select", "cargo-drop": "medium",
    "cargo-lock": "medium", "cargo-clear-1": "soft", "cargo-clear-2": "medium", "cargo-clear-3": "heavy",
    "cargo-clear-4": "success", "cargo-rescue": "soft", "beach-0": "tap", "beach-1": "tap", "beach-2": "select",
    "beach-3": "select", "beach-4": "success", "beach-8": "success", "beach-9": "success", "beach-10": "success",
    "beach-11": "success", "beach-12": "success", "beach-13": "success",
  };
  it('keeps every existing row and adds only the song3d- rows', () => {
    const kept = Object.fromEntries(Object.entries(arcadeFeel).filter(([key]) => !key.startsWith('song3d-')));
    expect(kept).toEqual(today);
    expect(Object.fromEntries(Object.entries(arcadeFeel).filter(([key]) => key.startsWith('song3d-')))).toEqual({
      'song3d-voice-0': 'tap', 'song3d-voice-1': 'tap', 'song3d-voice-2': 'tap', 'song3d-voice-3': 'tap', 'song3d-voice-4': 'tap', 'song3d-voice-5': 'tap',
      'song3d-say-tap': 'tap', 'song3d-hmm': 'soft',
    });
  });
});

describe('cue.hold', () => {
  it('plays like cue.play, with the same haptic, and returns a handle that fades the note out', async () => {
    vi.useFakeTimers();
    await mount(); reset();
    const handle = probe.audio.tone.hold!('shell-2');
    expect(handle).toBeDefined();
    expect(felt()).toEqual(['light']);
    const player = mock.players.find(p => p.log.includes('play'))!;
    expect(player.source).toMatch(/shell-2\.wav$/);
    handle!.release();
    await act(async () => { await vi.advanceTimersByTimeAsync(80); });
    expect(player.log).toEqual(['play', 'volume 0.8', 'volume 0.6', 'volume 0.4', 'volume 0.2', 'pause', 'volume 1', 'seek']);
    // cue.play makes the same sound and the same haptic, and gives back nothing, as before.
    reset();
    expect(probe.audio.tone.play!('shell-2')).toBeUndefined();
    expect(probe.audio.tone('shell-2')).toBeUndefined();
    expect(felt()).toEqual(['light', 'light']);
    expect(probe.audio.play('shell-2')).toBeUndefined();
  });

  it('honours haptic: false and the haptic rows, as cue.play does', async () => {
    await mount({ level: songLevel('w1-1') }); reset();
    probe.audio.tone.hold!('shell-1', { haptic: false });
    expect(felt()).toEqual([]);
    expect(played()).toHaveLength(1);
    reset();
    expect(probe.audio.tone.hold!('song3d-hmm', { haptic: false })).toBeDefined();
    expect(felt()).toEqual([]);
    expect(played()).toEqual([expect.stringMatching(/song-sfx\/hmm\.wav$/)]);
    reset();
    expect(probe.audio.tone.hold!('song3d-hmm')).toBeDefined();
    expect(felt()).toEqual(['soft']);
  });

  it('with the Shell Song switch empty, keeps the haptic and has no sound or hold handle', async () => {
    vi.resetModules();
    const choose = '../src/arcade/games/shell-song/play/choose';
    vi.doMock(choose, () => ({ SONG_3D: new Set() }));
    try {
      const { gameSounds: offTable } = await import('../src/arcade/gameSounds');
      expect(offTable['shell-song']).toBeUndefined();
      const { useArcadeAudio: useOffAudio } = await import('../src/arcade/audio');
      await mount({ level: songLevel('w1-1'), useAudio: useOffAudio });
      reset();
      expect(probe.audio.tone.hold!('song3d-hmm')).toBeUndefined();
      expect(felt()).toEqual(['soft']);
      expect(played()).toEqual([]);
    } finally {
      vi.doUnmock(choose);
      vi.resetModules();
    }
  });

  it('returns nothing and does nothing with Sound off, effects off, a sheet open or the round paused', async () => {
    for (const args of [{ settings: { ...on, sound: false } }, { settings: { ...on, effects: false } }, { sheetOpen: true }, { active: false }] as Args[]) {
      await mount(args); reset();
      expect(probe.audio.tone.hold!('shell-2'), JSON.stringify(args)).toBeUndefined();
      expect(felt()).toEqual([]);
      expect(played()).toEqual([]);
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
  });

  it('follows only Sound and effects: voices off or the calm voice change nothing about it', async () => {
    for (const settings of [{ ...on, narration: false }, { ...on, voice: 'calm' as const }, { ...on, narration: false, voice: 'calm' as const }]) {
      await mount({ settings }); reset();
      expect(probe.audio.tone.hold!('shell-3')).toBeDefined();
      expect(felt()).toEqual(['light']);
      expect(played()).toHaveLength(1);
      expect(mock.speech.plays).toEqual([]);
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
  });
});

describe('say.stop', () => {
  it('is the speech player\'s stop, and only stops: it never speaks or plays anything', async () => {
    await mount(); reset();
    expect(probe.audio.say.stop).toBe(mock.speech.stop);
    probe.audio.say.stop!();
    expect(mock.speech.stops).toBe(1);
    expect(mock.speech.plays).toEqual([]);
    expect(played()).toEqual([]);
    expect(mock.loop.calls).toEqual([]);
    // say itself is unchanged.
    expect(probe.audio.say('arcade-song-intro')).toBe(true);
    expect(mock.speech.plays).toEqual(['arcade-song-intro']);
  });

  it('changes nothing the family chose with Sound off, voices off or the calm voice', async () => {
    for (const settings of [{ ...on, sound: false }, { ...on, narration: false }, { ...on, voice: 'calm' as const }]) {
      const chosen = Object.freeze({ ...settings });
      await mount({ settings: chosen }); reset();
      probe.audio.say.stop!();
      expect(mock.speech.plays).toEqual([]);
      expect(played()).toEqual([]);
      expect(mock.loop.calls).toEqual([]);
      expect(chosen).toEqual(settings);
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
  });
});

describe('the music loop', () => {
  /** Every way the screen's inputs can move, one at a time, from a round on the map to a sheet, a pause and back. */
  const steps: Args[] = [
    {}, { sheetOpen: true }, {}, { active: false }, {}, { music: false }, {}, { settings: { ...on, sound: false } }, {},
    { settings: { ...on, effects: false } }, { settings: { ...on, narration: false, voice: 'calm' } }, {},
  ];
  /** Today's rule (program/4.0 at 87da8bdd): it plays while the screen is active, no sheet is open, music and Sound are on. */
  const today = ({ settings = on, music = true, active = true, sheetOpen = false }: Args) => active && !sheetOpen && music && settings.sound ? 'play' : 'pause';
  /** The calls today's hook makes: one at mount, and a pause then the new decision whenever one of its inputs changes. */
  function todayCalls(journey: Args[]) {
    const calls = [today(journey[0])];
    const inputs = (a: Args) => JSON.stringify([a.music ?? true, (a.settings ?? on).sound, a.active ?? true, a.sheetOpen ?? false]);
    for (let i = 1; i < journey.length; i++) if (inputs(journey[i]) !== inputs(journey[i - 1])) calls.push('pause', today(journey[i]));
    return calls;
  }

  it('for every game, with quiet left out, makes exactly today\'s calls', async () => {
    for (const game of arcadeIds) {
      const journey = steps.map(step => ({ ...step, game }));
      await mount(journey[0]);
      for (const step of journey.slice(1)) await update(step);
      expect(mock.loop.calls, game).toEqual(todayCalls(journey));
      await act(async () => { tree!.unmount(); }); tree = undefined; reset();
    }
  });

  it('with quiet false, makes exactly the same calls as with it left out', async () => {
    const journey = steps.map(step => ({ ...step, quiet: false }));
    await mount(journey[0]);
    for (const step of journey.slice(1)) await update(step);
    expect(mock.loop.calls).toEqual(todayCalls(steps));
  });

  it('with quiet true, pauses and never plays, and plays again once quiet ends where today\'s rule plays', async () => {
    const journey = steps.map(step => ({ ...step, quiet: true }));
    await mount(journey[0]);
    for (const step of journey.slice(1)) await update(step);
    expect(mock.loop.calls).not.toContain('play');
    await update({ quiet: false });
    expect(mock.loop.calls.at(-1)).toBe('play');
  });

  it('never turns the loop on: across every input, quiet plays it only where today\'s rule already does', async () => {
    for (const settings of [on, { ...on, sound: false }]) for (const music of [true, false]) for (const active of [true, false]) for (const sheetOpen of [true, false]) {
      for (const quiet of [true, false]) {
        await mount({ settings, music, active, sheetOpen, quiet });
        const rule = today({ settings, music, active, sheetOpen });
        expect(mock.loop.calls, JSON.stringify({ settings, music, active, sheetOpen, quiet })).toEqual([quiet ? 'pause' : rule]);
        await act(async () => { tree!.unmount(); }); tree = undefined; reset();
      }
    }
  });
});
