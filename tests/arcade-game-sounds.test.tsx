/**
 * splash p1.02: a new arcade game registers its own sound clips in src/arcade/gameSounds.ts, with fast and paired
 * cues, and the arcade player loads them with the right number of voices without the game's name in audio.ts.
 * Today's nine games' sound banks, and their fast and paired voices, stay exactly as they were.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import type { ArcadeId } from '../src/arcade/types';
import { arcadeIds } from '../src/arcade/types';
import type { GameSounds } from '../src/arcade/gameSounds';
import { useArcadeAudio } from '../src/arcade/audio';
import { beachClips } from '../src/arcade/games/beach-ball/play/effects.generated';

const beach = vi.hoisted(() => ({ clips: null as readonly string[] | null }));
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
type Player = { source: string; play: ReturnType<typeof vi.fn> };
const mock = vi.hoisted(() => ({ players: [] as Player[] }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {}, play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
      listeners: new Set<(s: Record<string, unknown>) => void>(),
      addListener(_: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
    };
    mock.players.push(player);
    return player;
  },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: vi.fn(() => Promise.resolve()), notificationAsync: vi.fn(() => Promise.resolve()), selectionAsync: vi.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

/** A test-only game, registered the way a new game will be: by id, in the table, never by name in audio.ts. */
const { TEST_GAME, testSounds } = vi.hoisted(() => ({
  TEST_GAME: 'test-sound-game' as ArcadeId,
  testSounds: {
    tones: { 'test-tap': () => 'test-game/tap.wav', 'test-pair': () => 'test-game/pair.wav', 'test-cheer': () => 'test-game/cheer.wav' },
    fast: ['test-tap'],
    paired: ['test-pair'],
  } satisfies GameSounds,
}));
vi.mock('../src/arcade/gameSounds', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/gameSounds')>();
  return { ...real, gameSounds: { ...real.gameSounds, [TEST_GAME]: testSounds } };
});

beach.clips = beachClips;

let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.unstubAllGlobals(); });

const on: Settings = { sound: true, help: true };
function Host({ game }: { game: ArcadeId }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio(game, on, false, true, false);
  return null;
}
/** Opens a game and returns every voice it loaded, in order, by its clip (a repo path, or a data URI's hash). */
async function bank(game: ArcadeId): Promise<string[]> {
  mock.players.length = 0;
  if (tree) await act(async () => tree!.unmount());
  await act(async () => { tree = create(<Host game={game}/>); });
  const root = process.cwd();
  return mock.players.map(p => p.source.startsWith('data:') ? `data:${createHash('sha256').update(p.source).digest('hex').slice(0, 16)}`
    : p.source.startsWith(root) ? p.source.slice(root.length) : p.source);
}
const voices = (loaded: readonly string[], clip: string) => loaded.filter(s => s === clip).length;

/** What is wrong with a sound table: a fast or paired cue that is not one of the game's own clips, or a cue in both lists. */
function registrationIssues(table: Partial<Record<ArcadeId, GameSounds>>): string[] {
  const issues: string[] = [];
  for (const [game, sounds] of Object.entries(table) as [ArcadeId, GameSounds][]) {
    const fast = sounds.fast ?? [], paired = sounds.paired ?? [];
    for (const key of new Set([...fast, ...paired])) if (!Object.hasOwn(sounds.tones, key)) issues.push(`${game}: ${key} is not one of its clips`);
    for (const key of fast) if (paired.includes(key)) issues.push(`${game}: ${key} is both fast and paired`);
  }
  return issues;
}

/**
 * Each of today's nine games' loaded clips, in order, one entry per voice, as on program/4.0 before splash p1.02.
 * Any PR that adds, removes, renames or reorders a clip in one of these games, changes how many voices it loads,
 * or changes an inline data: clip, updates that game's row here (voices and sha256) in the same PR and says so in
 * its description. A .wav file re-recorded in place keeps its path and hash, so this pin does not catch it.
 */
const TODAY_NINE: Partial<Record<ArcadeId, { voices: number; sha256: string }>> = {
  'reef-builder': { voices: 10, sha256: 'd3493b141ddc8eafc37288101aaea41eca29adb405aac93a89d9c23b528fc0c4' },
  'shell-song': { voices: 29, sha256: 'e8ee7e20e07545911939c36cb593c66202775e77214f87966a8e9b15a32f0f05' },
  'rail-parade': { voices: 21, sha256: 'd6d3f651d630fec368fb3f6ab65563fae41a6ea1f151f1352a6d189019a4b006' },
  'crab-crossing': { voices: 34, sha256: 'bb82a297eaa609a76592636c09dbb53738e4600a5ef293912d09f7c0f6f1b4c4' },
  'palm-patrol': { voices: 25, sha256: 'ae5133f00816fd4cbb9de827ee41928060dcfe5adf9d8347be7562c30c6cf2bc' },
  'beach-ball': { voices: 30, sha256: '017976ff5ffc8d0ebb489506e065c63ef3d0bd02e3454a180729fd92921de877' },
  // p1.13 retired the 2D flight: its flap and fruit (four voices each), its bump and the eight combo chimes went (46 before,
  // 9e2cf73c…). The 3D flight's clips and the clear chime are as they were, in the same order.
  'fruit-bat-flight': { voices: 29, sha256: '844251a6847f9d6490857f00ae81a6e734090556ad4da79682bba0446ca89b1d' },
  'lagoon-run': { voices: 41, sha256: '86ba7fc2a3f021e14fe6eb88d18cdcb16359b7fb3452732d69ce8c5eb2c0f72c' },
  'canoe-cargo': { voices: 30, sha256: '14eae9b21e3304bd97f932da2be88e88409ede09d9aca43566181ff922c80e4d' },
};

describe('a game brings its own sounds', () => {
  it('loads a registered game\'s clips: four voices for a fast cue, two for a paired cue, one for the rest', async () => {
    const loaded = await bank(TEST_GAME);
    expect(voices(loaded, 'test-game/tap.wav')).toBe(4);
    expect(voices(loaded, 'test-game/pair.wav')).toBe(2);
    expect(voices(loaded, 'test-game/cheer.wav')).toBe(1);
    // It still gets the shared arcade clips, and no other game's own clips.
    expect(voices(loaded, '/assets/arcade/coral.wav')).toBe(1);
    expect(loaded.filter(s => /\/(kit|fruit-bat|lagoon-sfx|crab-sfx|crossing-sfx|rail-sfx)\/|^data:/.test(s))).toEqual([]);
    expect(loaded.some(s => s.endsWith('/shell-5.wav'))).toBe(false);
  });

  it('plays a registered cue by its key', async () => {
    await bank(TEST_GAME);
    const cheer = mock.players.find(p => p.source === 'test-game/cheer.wav')!;
    await act(async () => { audio.tone('test-cheer', false); });
    expect(cheer.play).toHaveBeenCalledTimes(1);
  });

  it('keeps every real registration well formed: each fast or paired cue is one of the game\'s own, and in only one list', async () => {
    const { gameSounds } = await vi.importActual<typeof import('../src/arcade/gameSounds')>('../src/arcade/gameSounds');
    expect(registrationIssues(gameSounds)).toEqual([]);
  });

  it('finds a malformed registration: a fast or paired cue that is not one of the game\'s clips, and a cue in both lists', () => {
    const tones = { 'own-a': () => 'a.wav', 'own-b': () => 'b.wav' };
    expect(registrationIssues({ [TEST_GAME]: testSounds })).toEqual([]);
    expect(registrationIssues({ [TEST_GAME]: { tones, fast: ['own-a', 'missing-fast'] } })).toEqual([`${TEST_GAME}: missing-fast is not one of its clips`]);
    expect(registrationIssues({ [TEST_GAME]: { tones, paired: ['missing-pair'] } })).toEqual([`${TEST_GAME}: missing-pair is not one of its clips`]);
    expect(registrationIssues({ [TEST_GAME]: { tones, fast: ['own-a'], paired: ['own-a', 'own-b'] } })).toEqual([`${TEST_GAME}: own-a is both fast and paired`]);
  });

  it('leaves today\'s nine games\' sound banks exactly as they were, voice for voice', async () => {
    // Only today's nine are pinned, so a game added later (to arcadeIds or gameSounds.ts) leaves this test alone.
    expect(Object.keys(TODAY_NINE)).toHaveLength(9);
    for (const game of Object.keys(TODAY_NINE)) expect(arcadeIds, game).toContain(game);
    const loaded: Record<string, { voices: number; sha256: string }> = {};
    for (const game of Object.keys(TODAY_NINE) as ArcadeId[]) {
      const clips = await bank(game);
      loaded[game] = { voices: clips.length, sha256: createHash('sha256').update(clips.join('\n')).digest('hex') };
    }
    expect(loaded).toEqual(TODAY_NINE);
  });
});
