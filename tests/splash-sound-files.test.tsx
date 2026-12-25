/**
 * splash p1.17 (issue #485): Fruit Splash's sound files. Each of the five clips in assets/arcade/splash-sfx/ is exactly
 * what the game's sound bank makes (scripts/art/splash-sounds.mjs writes them), the public export's allowed-sounds list
 * and its audio receipt carry each one with its hash, and the game registers each by its key through the shared
 * game-sound registration (src/arcade/gameSounds.ts), keyed by its id, loading only the app's own files.
 *
 * The real arcade player starts every sound within 50 ms at the closest it can come again in a served round
 * (tests/splash-sound-gaps.test.ts): four slices one frame apart, three big splashes, each with Flip's cheer, one frame
 * apart, and the three big splashes a served Free Play round with Helper on closes inside 0.5 s (seed 1, tosses 53 to
 * 55, cut with two fingers and a third), while every earlier copy still sounds. The generator writes only its own receipt entries, prunes any it
 * no longer makes, and imports only Node's built-ins and the sound bank.
 *
 * Planted faults (each fails a test here): a clip missing from the export list; a recipe changed without regenerating;
 * the slice left with one voice (`fast` dropped in play/tones.ts); the big splash and Flip's cheer put back
 * on `paired` (two voices); the generator overwriting another receipt entry, or
 * adding a stray key; the generator importing another module.
 */
import React from 'react';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSounds } from '../src/arcade/gameSounds';
import type { ArcadeId } from '../src/arcade/types';
import { useArcadeAudio } from '../src/arcade/audio';
import { clipWav, SPLASH_CLIPS } from '../src/arcade/games/fruit-splash/play/soundBank';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash } from '../src/arcade/games/fruit-splash/splash/engine';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, play, tossesOf, up, type Cue } from './fixtures/splash';
import { BIG_SPLASH_TONE, CHEER_TONE, SLICE_LATE_MS, SLICE_TONE, SPLASH_TONES } from '../src/arcade/games/fruit-splash/play/sounds';

// The clips load through Node's require here, as tests/arcade-game-sounds.test.tsx loads its own: a .wav gives its path.
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; play: ReturnType<typeof vi.fn> };
const mock = vi.hoisted(() => ({ players: [] as Player[], started: [] as { source: string; at: number }[] }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {},
      play: vi.fn(() => { mock.started.push({ source: String(source), at: Date.now() }); }), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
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

const DIR = 'assets/arcade/splash-sfx', RECEIPT = 'scripts/public-audio-receipt.json', GENERATOR = 'scripts/art/splash-sounds.mjs', BANK = 'src/arcade/games/fruit-splash/play/soundBank.ts';
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** What is wrong with a sound table, as tests/arcade-game-sounds.test.tsx checks it: a fast or paired cue that is not one of the game's own clips, or a cue in both lists. */
function registrationIssues(table: Partial<Record<ArcadeId, GameSounds>>): string[] {
  const issues: string[] = [];
  for (const [game, sounds] of Object.entries(table) as [ArcadeId, GameSounds][]) {
    const fast = sounds.fast ?? [], paired = sounds.paired ?? [];
    for (const key of new Set([...fast, ...paired])) if (!Object.hasOwn(sounds.tones, key)) issues.push(`${game}: ${key} is not one of its clips`);
    for (const key of fast) if (paired.includes(key)) issues.push(`${game}: ${key} is both fast and paired`);
  }
  return issues;
}

describe('Fruit Splash\'s sound files', () => {
  it('the folder holds exactly the five clips, each the sound bank\'s own bytes', () => {
    expect(SPLASH_CLIPS).toHaveLength(5);
    expect(readdirSync(DIR).sort()).toEqual(SPLASH_CLIPS.map(c => `${c}.wav`).sort());
    for (const clip of SPLASH_CLIPS) expect(sha(readFileSync(`${DIR}/${clip}.wav`)), clip).toBe(sha(clipWav(clip)));
  });

  it('the receipt has each clip\'s hash, and no other splash-sfx entry', () => {
    const receipt = JSON.parse(readFileSync(RECEIPT, 'utf8')) as { sha256: Record<string, string> };
    const ours = Object.entries(receipt.sha256).filter(([path]) => path.startsWith('arcade/splash-sfx/'));
    expect(Object.fromEntries(ours)).toEqual(Object.fromEntries(SPLASH_CLIPS.map(c => [`arcade/splash-sfx/${c}.wav`, sha(clipWav(c))])));
  });

  it('the export\'s allowed-sounds list names exactly the five clips', () => {
    const source = readFileSync('scripts/export-public.mjs', 'utf8');
    const lists = [...source.matchAll(/\.\.\.\[([^\]]+)\]\.map\(n => `arcade\/splash-sfx\/\$\{n\}\.wav`\)/g)];
    expect(lists).toHaveLength(1);
    expect(source.match(/splash-sfx/g)).toHaveLength(1);
    const listed = lists[0][1].split(',').map(s => s.trim().replace(/'/g, ''));
    expect(listed.sort()).toEqual([...SPLASH_CLIPS].sort());
  });

  it('the game registers each clip by its key, by its id, loading its own file; the slice, the big splash and the cheer have four voices', async () => {
    const { gameSounds } = await import('../src/arcade/gameSounds');
    const own = gameSounds['fruit-splash']!;
    expect(Object.keys(own.tones).sort()).toEqual([...SPLASH_TONES].sort());
    for (const clip of SPLASH_CLIPS) expect(own.tones[`splash-${clip}`]()).toBe(join(process.cwd(), DIR, `${clip}.wav`));
    expect([...own.fast!].sort()).toEqual([SLICE_TONE, BIG_SPLASH_TONE, CHEER_TONE].sort());
    expect(own.paired).toBeUndefined();
    expect(registrationIssues({ 'fruit-splash': own })).toEqual([]);
    expect(registrationIssues(gameSounds)).toEqual([]);
  });
});

let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; mock.started.length = 0; });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
function Host() {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('fruit-splash', { sound: true, help: true }, false, true, false);
  return null;
}
const FRAME_MS = 1000 / 60;
/** Plays `tones` together once a frame, `times` frames running, no clip finishing meanwhile; returns when each was asked and started. */
async function burst(tones: readonly string[], times: number) {
  vi.useFakeTimers({ now: 10_000 });
  await act(async () => { tree = create(<Host/>); });
  const asked: Record<string, number[]> = {};
  for (let i = 0; i < times; i++) {
    if (i) await act(async () => { vi.advanceTimersByTime(FRAME_MS); });
    for (const tone of tones) { (asked[tone] ??= []).push(Date.now()); await act(async () => { audio.tone(tone, false); }); }
  }
  const started = (tone: string) => mock.started.filter(p => p.source.endsWith(`/splash-sfx/${tone.slice('splash-'.length)}.wav`)).map(p => p.at);
  return { asked, started };
}

/**
 * The reviewer's served Free Play case (seed 1, Helper on, tosses 53 to 55): one finger cuts fruit 65 then 67, another
 * 66 then 68, each 72 ticks apart and each finger kept moving, so both chains close by their 0.3 s timeout; a third
 * finger then takes 69 and 70 as they leave the water, and lifts. Returns the big splashes' close ticks.
 */
function closeTogether(): number[] {
  const start = createSplash('endless', 1, true), byId = new Map(tossesOf(start, 30_000).map(o => [o.id, o]));
  const at = (id: number, tick: number) => objectAt(byId.get(id)!, tick);
  const cues: Cue[] = [];
  /** A finger that cuts `a` on its last tick in the air and `b` 72 ticks later, wiggling between and after so it never rests. */
  const chain = (finger: number, a: number, b: number, until: number) => {
    const t = byId.get(a)!.land - 1, p = at(a, t), q = at(b, t + 72);
    cues.push({ tick: t - 4, input: down(finger, p.x + (finger === 1 ? -0.3 : 0.3), p.y) }, { tick: t, input: move(finger, p.x, p.y) });
    for (let k = 1; t + k * 16 < t + 72; k++) cues.push({ tick: t + k * 16, input: move(finger, p.x + (k % 2 ? 0.04 : -0.04), p.y - 0.12) });
    cues.push({ tick: t + 72, input: move(finger, q.x, q.y) });
    for (let k = 1; t + 72 + k * 16 < until; k++) cues.push({ tick: t + 72 + k * 16, input: move(finger, q.x + (k % 2 ? 0.04 : -0.04), q.y) });
    cues.push({ tick: until, input: up(finger) });
  };
  chain(1, 65, 67, 29_690);
  chain(2, 66, 68, 29_730);
  const leave = byId.get(69)!.launch;
  cues.push({ tick: leave - 4, input: down(3, -0.5, 0) }, { tick: leave, input: move(3, 0.25, 0) }, { tick: leave + 1, input: up(3) });
  const end = play(start, cues, fixed(1 / 60), leave + 10);
  expect(end.helped).toBe(true);
  const bigs = end.events.flatMap(e => (e.kind === 'bigSplash' ? [e] : []));
  expect(bigs.map(e => [e.finger, e.fruit])).toEqual([[1, 2], [2, 2], [3, 2]]);
  return bigs.map(e => e.tick);
}

describe('the closest repeats a served round brings, through the real arcade player', () => {
  it('four slices one frame apart all start within 50 ms, each on its own voice', async () => {
    const shown = await burst([SLICE_TONE], 4);
    expect(SLICE_LATE_MS).toBe(50);
    expect(mock.players.filter(p => p.source.endsWith('/splash-sfx/slice.wav'))).toHaveLength(4);
    const started = shown.started(SLICE_TONE);
    expect(started).toHaveLength(4);
    started.forEach((at, i) => expect(at - shown.asked[SLICE_TONE][i]).toBeLessThanOrEqual(50));
  });

  it('three big splashes, each with Flip\'s cheer, one frame apart all start within 50 ms', async () => {
    const shown = await burst([BIG_SPLASH_TONE, CHEER_TONE], 3);
    for (const tone of [BIG_SPLASH_TONE, CHEER_TONE]) {
      expect(mock.players.filter(p => p.source.endsWith(`/splash-sfx/${tone.slice('splash-'.length)}.wav`)), tone).toHaveLength(4);
      const started = shown.started(tone);
      expect(started, tone).toHaveLength(3);
      started.forEach((at, i) => expect(at - shown.asked[tone][i]).toBeLessThanOrEqual(50));
    }
  });

  it('served Free Play, Helper on: three big splashes close inside 0.5 s, and each, with its cheer, starts within 50 ms', async () => {
    const closes = closeTogether();
    expect(closes).toHaveLength(3);
    // Inside 0.5 s, shorter than a big-splash clip (0.6 s), so no earlier copy has finished.
    expect(((closes[2] - closes[0]) / TICKS_PER_SECOND) * 1000).toBeLessThanOrEqual(505);
    vi.useFakeTimers({ now: 10_000 });
    await act(async () => { tree = create(<Host/>); });
    const asked: number[] = [];
    for (let i = 0; i < closes.length; i++) {
      if (i) await act(async () => { vi.advanceTimersByTime(((closes[i] - closes[i - 1]) / TICKS_PER_SECOND) * 1000); });
      asked.push(Date.now());
      await act(async () => { audio.tone(BIG_SPLASH_TONE, false); audio.tone(CHEER_TONE, false); });
    }
    for (const clip of ['big', 'cheer']) {
      const started = mock.started.filter(p => p.source.endsWith(`/splash-sfx/${clip}.wav`)).map(p => p.at);
      expect(started, clip).toHaveLength(3);
      started.forEach((at, i) => expect(at - asked[i], clip).toBeLessThanOrEqual(SLICE_LATE_MS));
    }
  });
});

describe('the generator', () => {
  const run = (out: string, receipt: string) => execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', GENERATOR, '--out', out, '--receipt', receipt], { encoding: 'utf8' });

  it('writes the five clips and leaves every other receipt entry and field byte for byte, adding no other key, pruning stale splash-sfx keys', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'splash-sounds-'));
    try {
      const real = readFileSync(RECEIPT, 'utf8'), parsed = JSON.parse(real) as { sha256: Record<string, string> };
      // A receipt with a stale splash-sfx entry, one of ours missing, and everything else as it is.
      const stale: { sha256: Record<string, string> } = { ...parsed, sha256: { ...parsed.sha256, 'arcade/splash-sfx/end.wav': '0'.repeat(64) } };
      delete stale.sha256['arcade/splash-sfx/puff.wav'];
      const path = join(scratch, 'receipt.json');
      writeFileSync(path, `${JSON.stringify(stale, null, 2)}\n`);
      run(join(scratch, 'out'), path);
      // The result is the app's own receipt, byte for byte: no stray key, no other entry or field touched, stale pruned.
      expect(readFileSync(path, 'utf8')).toBe(real);
      for (const clip of SPLASH_CLIPS) expect(sha(readFileSync(join(scratch, 'out', `${clip}.wav`)))).toBe(sha(readFileSync(`${DIR}/${clip}.wav`)));
      expect(readdirSync(join(scratch, 'out')).sort()).toEqual(SPLASH_CLIPS.map(c => `${c}.wav`).sort());
      // A receipt with none of ours gains exactly the five.
      const none = { ...parsed, sha256: Object.fromEntries(Object.entries(parsed.sha256).filter(([k]) => !k.startsWith('arcade/splash-sfx/'))) };
      writeFileSync(path, `${JSON.stringify(none, null, 2)}\n`);
      run(join(scratch, 'out'), path);
      expect(readFileSync(path, 'utf8')).toBe(real);
      expect(Object.keys(JSON.parse(readFileSync(path, 'utf8')).sha256).length - Object.keys(none.sha256).length).toBe(5);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 60_000);

  it('imports only Node\'s built-ins and the game\'s sound bank', () => {
    const source = readFileSync(GENERATOR, 'utf8');
    const imports = [...source.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm), ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]/g), ...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const from of imports) expect(from.startsWith('node:') || from === `../../${BANK}`, from).toBe(true);
    expect(imports).toContain(`../../${BANK}`);
    // The sound bank itself imports nothing.
    expect(readFileSync(BANK, 'utf8')).not.toMatch(/^\s*import\s/m);
  });
});
