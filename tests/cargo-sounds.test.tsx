/**
 * CC1.09: Canoe Cargo's 3D hold sounds through the arcade's own player. The arcade's older tone tables
 * stay exactly as they were, the hold's own sounds load only while a world plays the 3D hold, two cues
 * that fire together both play, every cue follows the sound setting, each is felt with the weight the
 * spec gives it, and every WAV is the sound script's own, with the hash the public export checks.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import { useArcadeAudio } from '../src/arcade/audio';
import { CARGO_3D } from '../src/arcade/games/canoe-cargo/play/choose';
import type { CargoCue } from '../src/arcade/games/canoe-cargo/play/controller';
import { cargoCueSamples, cargoSounds, STREAK_STEPS } from '../src/arcade/games/canoe-cargo/play/sounds';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; listeners: Set<(s: Record<string, unknown>) => void> };
const mock = vi.hoisted(() => ({ players: [] as Player[], impact: vi.fn((_: string) => Promise.resolve()), notification: vi.fn((_: string) => Promise.resolve()), selection: vi.fn(() => Promise.resolve()) }));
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
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: mock.impact, notificationAsync: mock.notification, selectionAsync: mock.selection, ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

/** The switch a test turns on. Every test starts with it empty, and gets back what the app ships afterwards (spec: "Off switch"). */
const world = CARGO_3D as Set<string>, shipped = [...world];
let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); world.clear(); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; world.clear(); shipped.forEach(w => world.add(w)); vi.unstubAllGlobals(); });

const on: Settings = { sound: true, help: true };
function Host({ settings }: { settings: Settings }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('canoe-cargo', settings, false, true, false);
  return null;
}
async function show(settings = on) {
  const host = <Host settings={settings}/>;
  await act(async () => { if (tree) tree.update(host); else tree = create(host); });
}
const CARGO = /\/assets\/arcade\/kit\/(cargo-[a-z0-9-]+)\.wav$/;
const cargoPlayers = () => mock.players.filter(p => CARGO.test(p.source));
const voicesOf = (tone: string) => mock.players.filter(p => p.source.endsWith(`/kit/${tone}.wav`) || p.source.endsWith(`/arcade/${tone}.wav`));
const played = (tone: string) => voicesOf(tone).reduce((n, p) => n + p.play.mock.calls.length, 0);
const felt = () => mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length;
/** A cue as the 3D board plays it: each of its sounds, in order, through the arcade's tone. */
const sound = (cue: CargoCue) => { for (const t of cargoSounds(cue)) audio.tone(t.tone, t.haptic); };
const CARGO_KEYS = [...new Set(cargoCueSamples().flatMap(cargoSounds).map(t => t.tone).filter(t => t.startsWith('cargo-')))];

const source = (path: string) => readFileSync(path, 'utf8');
/** Every key and the file or effect it names in a source of the arcade's audio module. */
function toneTable(text: string): string[] {
  const entries = [...text.matchAll(/["']?([\w-]+)["']?:\s*(?:\(\) => )?(require\(["'][^"']+["']\)|runEffects\.\w+)/g)];
  return entries.map(([, key, file]) => `${key} -> ${file.replace(/^require\(["']|["']\)$/g, '')}`);
}

describe('Canoe Cargo 3D sounds in the arcade player', () => {
  it('names one cue for each sound the issue lists, every one a cargo- kit file', () => {
    // Slide, turn, bump, drop, lock, four row chords, the streak ladder, the high-water pulse, the rescue splash and Poko's cheer.
    expect(CARGO_KEYS.sort()).toEqual([
      'cargo-bump', 'cargo-cheer', ...[1, 2, 3, 4].map(n => `cargo-clear-${n}`), 'cargo-drop', 'cargo-high', 'cargo-lock', 'cargo-rescue', 'cargo-slide',
      ...Array.from({ length: STREAK_STEPS }, (_, i) => `cargo-streak-${i + 1}`), 'cargo-turn',
    ].sort());
    for (const key of CARGO_KEYS) expect(key).toMatch(/^cargo-[a-z0-9-]+$/);
  });

  it('keeps the arcade\'s old tone table unchanged: every key and file before CC1.09 is still there, in order, and only cargo- keys are new', () => {
    // These are the tone tables of src/arcade/audio.ts on program/4.0 before CC1.09 (after Rail Parade's 3D sounds,
    // #305, merged), keyed by each tone and its file.
    const before = [
      'wall -> ../../assets/audio/tap.wav', 'bump -> ../../assets/arcade/shell-0.wav', 'coral -> ../../assets/arcade/coral.wav',
      'clear -> ../../assets/arcade/clear.wav', 'sticker -> ../../assets/arcade/sticker.wav',
      ...[0, 1, 2, 3, 4, 5].map(i => `shell-${i} -> ../../assets/arcade/shell-${i}.wav`),
      'flight-flap -> ../../assets/arcade/kit/flap.wav', 'flight-fruit -> ../../assets/arcade/fruit-bat/fruit.wav',
      'flight-clear -> ../../assets/arcade/fruit-bat/clear.wav', 'flight-bump -> ../../assets/arcade/kit/bonk.wav',
      'lagoon-jump -> runEffects.jump', 'lagoon-roll -> runEffects.roll', 'lagoon-lane -> ../../assets/arcade/kit/lane.wav',
      'lagoon-land -> ../../assets/arcade/kit/land.wav', 'lagoon-splash -> ../../assets/arcade/kit/splash.wav',
      'lagoon-snap -> ../../assets/arcade/lagoon-sfx/snap.wav', 'lagoon-shell -> ../../assets/arcade/lagoon-sfx/shell.wav',
      'lagoon-power -> runEffects.power', 'lagoon-thump -> runEffects.hit', 'run-near -> runEffects.near', 'run-edge -> ../../assets/audio/tap.wav',
      'crab-hop -> ../../assets/arcade/kit/hop.wav', 'crab-goal -> ../../assets/arcade/crab-sfx/goal.wav',
      ...['land', 'blocked', 'car-pass', 'car-bump', 'tram-bell', 'tram-pass', 'tram-bump', 'splash', 'milestone'].map(f => `crossing-${f} -> ../../assets/arcade/crossing-sfx/${f}.wav`),
      // Rail Parade's 2D step, chirp and nest were retired with the 2D board (p1.13, #222).
      ...['mango', 'chick', 'cozy', 'swoosh-up', 'swoosh-right', 'swoosh-down', 'swoosh-left', 'bonk', 'boop', 'rustle', 'cheer']
        .map(f => `rail-${f} -> ../../assets/arcade/rail-sfx/${f}.wav`),
      'reef -> ../../assets/arcade/kit/reef-loop.wav', 'song -> ../../assets/arcade/kit/song-loop.wav',
    ];
    const now = toneTable(source('src/arcade/audio.ts'));
    // Palm Patrol's own palm- table (#327) may sit beside this one once both have merged; it is that ticket's to pin.
    // Fruit Bat's 3D flight rows (p2.08) are gated by its own switch and pinned by tests/flight-sounds.test.tsx.
    expect(now.filter(entry => !entry.startsWith('cargo-') && !entry.startsWith('palm-') && !entry.startsWith('flight3d-'))).toEqual(before);
    expect(now.filter(entry => entry.startsWith('cargo-')).sort()).toEqual(CARGO_KEYS.map(key => `${key} -> ../../assets/arcade/kit/${key}.wav`).sort());
    const combos = [...source('src/arcade/audio.ts').matchAll(/require\(['"](\.\.\/\.\.\/assets\/arcade\/kit\/combo-\d\.wav)['"]\)/g)].map(m => m[1]);
    expect(combos).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map(i => `../../assets/arcade/kit/combo-${i}.wav`));
  });

  it('registers every new cue in exactly the form the public export reads, so it ships with no export change', () => {
    const text = source('src/arcade/audio.ts');
    const cargoLines = text.split('\n').filter(line => line.includes('cargo-') && line.includes('require('));
    expect(cargoLines).toHaveLength(CARGO_KEYS.length);
    for (const line of cargoLines) expect(line).toMatch(/^ {2}"(cargo-[a-z0-9-]+)": \(\) => require\("\.\.\/\.\.\/assets\/arcade\/kit\/\1\.wav"\),$/);
    // The export's own pattern (scripts/export-public.mjs) finds each one.
    const exported = [...text.matchAll(/require\(["']\.\.\/\.\.\/assets\/(arcade\/kit\/[a-z0-9-]+\.wav)["']\)/g)].map(m => m[1]);
    for (const key of CARGO_KEYS) expect(exported).toContain(`arcade/kit/${key}.wav`);
    // The gate: Canoe Cargo's table loads only while CARGO_3D has a world.
    expect(text).toMatch(/game === 'canoe-cargo' && CARGO_3D\.size > 0 \? cargo3DTones : \{\}/);
  });

  it('loads none of the hold\'s sounds while CARGO_3D is empty, so today\'s 2D board loads exactly what it did', async () => {
    await show();
    expect(cargoPlayers()).toEqual([]);
    // By name: the arcade's shared tones without Shell Song's own shell-5, one voice each, exactly as before CC1.09.
    const shared = ['audio/tap.wav', 'arcade/shell-0.wav', 'arcade/coral.wav', 'arcade/clear.wav', 'arcade/sticker.wav',
      ...[0, 1, 2, 3, 4].map((i) => `arcade/shell-${i}.wav`)];
    expect(mock.players.map((p) => p.source.replace(/^.*\/assets\//, '')).sort()).toEqual(shared.sort());
    expect(mock.players).toHaveLength(10);
    sound({ kind: 'clear', rows: 2, combo: 3 });
    expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
  });

  it('loads every hold sound once a world plays the 3D hold: two voices for the slide and the turn, one for each other cue', async () => {
    world.add('w1');
    await show();
    const files = cargoPlayers().map(p => p.source.match(CARGO)![1]);
    expect([...new Set(files)].sort()).toEqual([...CARGO_KEYS].sort());
    for (const key of CARGO_KEYS) expect(voicesOf(key), key).toHaveLength(key === 'cargo-slide' || key === 'cargo-turn' ? 2 : 1);
    expect(mock.players).toHaveLength(10 + CARGO_KEYS.length + 2);
  });

  it('plays each cue\'s own clip, the streak ladder climbing a step for each clear in a row', async () => {
    world.add('w1');
    await show();
    for (const cue of cargoCueSamples()) {
      const tones = cargoSounds(cue).map(t => t.tone), before = tones.map(played);
      sound(cue);
      expect(tones.map(played), JSON.stringify(cue)).toEqual(before.map(n => n + 1));
      // Each clip finishes before the next cue, so a clip used again finds its voice free.
      for (const p of mock.players) for (const fn of p.listeners) fn({ didJustFinish: true, isLoaded: true });
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    }
    // The second clear in a row is the ladder's first step; a long streak stays on its top step.
    expect(cargoSounds({ kind: 'clear', rows: 1, combo: 1 }).map(t => t.tone)).toEqual(['cargo-clear-1']);
    expect(cargoSounds({ kind: 'clear', rows: 2, combo: 2 }).map(t => t.tone)).toEqual(['cargo-clear-2', 'cargo-streak-1']);
    expect(cargoSounds({ kind: 'clear', rows: 1, combo: 5 }).map(t => t.tone)).toEqual(['cargo-clear-1', 'cargo-streak-4']);
    expect(cargoSounds({ kind: 'clear', rows: 4, combo: 30 }).map(t => t.tone)).toEqual(['cargo-clear-4', `cargo-streak-${STREAK_STEPS}`]);
    expect(cargoSounds({ kind: 'lock', dropped: true, rows: 0 })[0].tone).toBe('cargo-drop');
    expect(cargoSounds({ kind: 'lock', dropped: false, rows: 0 })[0].tone).toBe('cargo-lock');
    // The rising ladder really rises: each step's clip is a higher marimba note than the last.
    const pitch = (key: string) => {
      const wav = readFileSync(`assets/arcade/kit/${key}.wav`);
      let crossings = 0;
      for (let i = 1; i < Math.min(2200, (wav.length - 44) / 2); i++) if ((wav.readInt16LE(44 + i * 2 - 2) < 0) !== (wav.readInt16LE(44 + i * 2) < 0)) crossings++;
      return crossings;
    };
    const ladder = Array.from({ length: STREAK_STEPS }, (_, i) => pitch(`cargo-streak-${i + 1}`));
    for (let i = 1; i < ladder.length; i++) expect(ladder[i], `step ${i + 1}`).toBeGreaterThan(ladder[i - 1]);
  });

  it('plays every cue of one frame, and a cue that comes again before its voice is free waits for it rather than being dropped', async () => {
    world.add('w1');
    await show();
    // One hard drop can bring the thud, a three-row chord with a streak step, high water's end and Poko's cheer.
    for (const cue of [{ kind: 'lock', dropped: true, rows: 3 }, { kind: 'clear', rows: 3, combo: 2 }, { kind: 'cheer' }] as CargoCue[]) sound(cue);
    expect(['cargo-drop', 'cargo-clear-3', 'cargo-streak-1', 'cargo-cheer'].map(played)).toEqual([1, 1, 1, 1]);
    // A quick drag: the slide click's two voices take the first two, and the third waits for a free voice.
    sound({ kind: 'slide' }); sound({ kind: 'slide' }); sound({ kind: 'slide' });
    expect(played('cargo-slide')).toBe(2);
    expect(voicesOf('cargo-slide').every(p => p.play.mock.calls.length === 1)).toBe(true);
    for (const fn of voicesOf('cargo-slide')[0].listeners) fn({ didJustFinish: true, isLoaded: true });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(played('cargo-slide')).toBe(3);
  });

  it('is silent and still with the sound setting or the effects setting off', async () => {
    world.add('w1');
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await show(settings);
      for (const cue of cargoCueSamples()) sound(cue);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
      expect(felt()).toBe(0);
    }
  });

  it('is felt as the spec says: a tick on a slide or turn, a wood thump on a drop or lock, a warm pulse growing with the rows, a splash pulse on a rescue, and nothing on a bump', async () => {
    world.add('w1');
    await show();
    const feelOf = (cue: CargoCue) => {
      vi.clearAllMocks();
      sound(cue);
      return { impact: mock.impact.mock.calls.map(c => c[0]), notification: mock.notification.mock.calls.map(c => c[0]), selection: mock.selection.mock.calls.length };
    };
    const none = { impact: [], notification: [], selection: 0 };
    for (const kind of ['slide', 'turn'] as const) expect(feelOf({ kind }), kind).toEqual({ impact: [], notification: [], selection: 1 });
    for (const dropped of [true, false]) expect(feelOf({ kind: 'lock', dropped, rows: 0 })).toEqual({ impact: ['medium'], notification: [], selection: 0 });
    // A lock that sends rows is felt once, as the clear's pulse: its thump is heard but not felt.
    expect(feelOf({ kind: 'lock', dropped: true, rows: 2 })).toEqual(none);
    expect(feelOf({ kind: 'clear', rows: 1, combo: 1 })).toEqual({ impact: ['soft'], notification: [], selection: 0 });
    expect(feelOf({ kind: 'clear', rows: 2, combo: 1 })).toEqual({ impact: ['medium'], notification: [], selection: 0 });
    expect(feelOf({ kind: 'clear', rows: 3, combo: 1 })).toEqual({ impact: ['heavy'], notification: [], selection: 0 });
    expect(feelOf({ kind: 'clear', rows: 4, combo: 1 })).toEqual({ impact: [], notification: ['success'], selection: 0 });
    // A streak step rides on its clear's pulse and adds none.
    expect(feelOf({ kind: 'clear', rows: 1, combo: 4 })).toEqual({ impact: ['soft'], notification: [], selection: 0 });
    expect(feelOf({ kind: 'rescue', hearts: 2 })).toEqual({ impact: ['soft'], notification: [], selection: 0 });
    // A blocked wall bump, turn or Deck swap is heard and never felt; so are the high-water pulse, the cheer, the Deck and the count.
    for (const cue of [{ kind: 'bump' }, { kind: 'high' }, { kind: 'cheer' }, { kind: 'deck' }, { kind: 'count' }, { kind: 'continue' }, { kind: 'passed-best' }, { kind: 'sail' }, { kind: 'settle' }] as CargoCue[]) {
      expect(feelOf(cue), cue.kind).toEqual(none);
    }
  });

  it('ships each sound with the receipt hash the public export checks, every one a fresh mono 16-bit WAV from the sound script', () => {
    const receipt = JSON.parse(source('scripts/public-audio-receipt.json')) as { sha256: Record<string, string> };
    const listed = Object.keys(receipt.sha256).filter(path => path.startsWith('arcade/kit/cargo-'));
    expect(listed.sort()).toEqual(CARGO_KEYS.map(key => `arcade/kit/${key}.wav`).sort());
    for (const key of CARGO_KEYS) {
      const wav = readFileSync(`assets/arcade/kit/${key}.wav`);
      expect(createHash('sha256').update(wav).digest('hex'), key).toBe(receipt.sha256[`arcade/kit/${key}.wav`]);
      expect([wav.toString('ascii', 0, 4), wav.toString('ascii', 8, 12), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], key).toEqual(['RIFF', 'WAVE', 1, 22_050, 16]);
    }
    // Synthesized only: the script reads no sound file and fetches nothing.
    expect(source('scripts/art/cargo-premium-sounds.mjs')).not.toMatch(/readFileSync\([^)]*\.wav|fetch\(|https?:\/\//);
  });
});
