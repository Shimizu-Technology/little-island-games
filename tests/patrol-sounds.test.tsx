/**
 * PP1.09: Palm Patrol's 3D grove sounds through the arcade's own player. The arcade's older tone tables stay
 * exactly as they were, the grove's own sounds load only while a world plays the 3D grove, two cues that fire
 * together both play, every cue follows the sound setting, and each is felt with the weight the spec gives it.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import { useArcadeAudio } from '../src/arcade/audio';
import { PALM_3D } from '../src/arcade/games/palm-patrol/play/choose';
import { patrolTone, patrolTones, WRONG_ANSWER } from '../src/arcade/games/palm-patrol/play/reactions';
import type { PatrolMoment } from '../src/arcade/games/palm-patrol/play/moments';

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
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: mock.impact, notificationAsync: mock.notification, selectionAsync: mock.selection, ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

/**
 * The switch each test sets for itself (spec: "Off switch"). PP1.11 ships it with World 1 and Endless; each test
 * starts from an empty set and adds the worlds it needs, and afterwards the shipped worlds go back.
 */
const world = PALM_3D as Set<string>, shipped = [...world];
let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); world.clear(); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; world.clear(); for (const w of shipped) world.add(w); vi.unstubAllGlobals(); });

const on: Settings = { sound: true, help: true };
function Host({ settings }: { settings: Settings }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('palm-patrol', settings, false, true, false);
  return null;
}
async function show(settings = on) {
  const host = <Host settings={settings}/>;
  await act(async () => { if (tree) tree.update(host); else tree = create(host); });
}
const PALM = /\/assets\/arcade\/kit\/(palm-[a-z0-9-]+)\.wav$/;
const palmPlayers = () => mock.players.filter(p => PALM.test(p.source));
const voicesOf = (tone: string) => mock.players.filter(p => p.source.endsWith(`/kit/${tone}.wav`));
const played = (tone: string) => voicesOf(tone).reduce((n, p) => n + p.play.mock.calls.length, 0);
const felt = () => mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length;
const sound = (moment: PatrolMoment) => { const t = patrolTone(moment)!; audio.tone(t.tone, t.haptic); };
const PALM_KEYS = [...new Set(patrolTones().map(t => t.tone).filter(t => t.startsWith('palm-')))];

const source = (path: string) => readFileSync(path, 'utf8');
/** Every key and the file or effect it names in a source of the arcade's audio module. */
function toneTable(text: string): string[] {
  const entries = [...text.matchAll(/["']?([\w-]+)["']?:\s*(?:\(\) => )?(require\(["'][^"']+["']\)|runEffects\.\w+)/g)];
  return entries.map(([, key, file]) => `${key} -> ${file.replace(/^require\(["']|["']\)$/g, '')}`);
}

describe('Palm Patrol 3D sounds in the arcade player', () => {
  it('keeps the arcade\'s old tone table unchanged: every key and file before PP1.09 is still there, in order, and only palm- keys are new', () => {
    // These are the tone tables of src/arcade/audio.ts on program/4.0 before PP1.09 (after Rail Parade's 3D sounds,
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
    // Fruit Bat's 3D flight rows (p2.08) are gated by its own switch and checked by tests/flight-sounds.test.tsx;
    // Canoe Cargo's own cargo- table (CC1.09) sits beside this one, and tests/cargo-sounds.test.tsx pins it.
    expect(now.filter(entry => !entry.startsWith('palm-') && !entry.startsWith('flight3d-') && !entry.startsWith('cargo-'))).toEqual(before);
    expect(now.filter(entry => entry.startsWith('palm-')).sort()).toEqual(PALM_KEYS.map(key => `${key} -> ../../assets/arcade/kit/${key}.wav`).sort());
    const combos = [...source('src/arcade/audio.ts').matchAll(/require\(['"](\.\.\/\.\.\/assets\/arcade\/kit\/combo-\d\.wav)['"]\)/g)].map(m => m[1]);
    expect(combos).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map(i => `../../assets/arcade/kit/combo-${i}.wav`));
  });

  it('loads none of the grove\'s sounds while PALM_3D is empty, so today\'s 2D board loads exactly what it did', async () => {
    await show();
    expect(palmPlayers()).toEqual([]);
    // By name: the arcade's shared tones without Shell Song's own shell-5, one voice each, exactly as before PP1.09.
    const shared = ['audio/tap.wav', 'arcade/shell-0.wav', 'arcade/coral.wav', 'arcade/clear.wav', 'arcade/sticker.wav',
      ...[0, 1, 2, 3, 4].map((i) => `arcade/shell-${i}.wav`)];
    expect(mock.players.map((p) => p.source.replace(/^.*\/assets\//, '')).sort()).toEqual(shared.sort());
    expect(mock.players).toHaveLength(10);
    sound('net');
    expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
  });

  it('loads every grove sound as it ships for the gate build, with every world, Number Grove and Endless on', async () => {
    expect(shipped).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    for (const w of shipped) world.add(w);
    await show();
    expect([...new Set(palmPlayers().map(p => p.source.match(PALM)![1]))].sort()).toEqual([...PALM_KEYS].sort());
  });

  it('loads every grove sound once a world plays the 3D grove: two voices for the toss and the net, one for each other cue', async () => {
    world.add('palm-grove');
    await show();
    const files = palmPlayers().map(p => p.source.match(PALM)![1]);
    expect([...new Set(files)].sort()).toEqual([...PALM_KEYS].sort());
    for (const key of PALM_KEYS) expect(voicesOf(key), key).toHaveLength(key === 'palm-toss' || key === 'palm-net' ? 2 : 1);
    expect(mock.players).toHaveLength(10 + PALM_KEYS.length + 2);
  });

  it('plays each moment\'s own clip', async () => {
    world.add('palm-grove');
    await show();
    for (const moment of ['toss', 'bonk', 'net', 'crown-net', 'shield', 'heart', 'dive', 'drop', 'twin', 'repair', 'crown-in', 'breather'] as const) {
      const before = played(patrolTone(moment)!.tone);
      sound(moment);
      expect(played(patrolTone(moment)!.tone), moment).toBe(before + 1);
    }
    audio.tone(WRONG_ANSWER.tone, WRONG_ANSWER.haptic);
    expect(played('palm-boop')).toBe(1);
  });

  it('plays two cues that fire together, and a cue that comes again before its voice is free waits for it rather than being dropped', async () => {
    world.add('palm-grove');
    await show();
    // One frame can bring a net, a power-up bubble and the wave clear; a quick toss can follow a net.
    sound('net'); sound('drop'); sound('wave-clear');
    expect([played('palm-net'), played('palm-drop'), mock.players.filter(p => p.source.endsWith('/arcade/clear.wav')).reduce((n, p) => n + p.play.mock.calls.length, 0)]).toEqual([1, 1, 1]);
    sound('toss'); sound('toss'); sound('net');
    expect([played('palm-toss'), played('palm-net')]).toEqual([2, 2]);
    expect(voicesOf('palm-toss').every(p => p.play.mock.calls.length === 1)).toBe(true);
    sound('drop');
    expect(played('palm-drop')).toBe(1);
    for (const fn of voicesOf('palm-drop')[0].listeners) fn({ didJustFinish: true, isLoaded: true });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(played('palm-drop')).toBe(2);
  });

  it('is silent with the sound setting or the effects setting off', async () => {
    world.add('palm-grove');
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await show(settings);
      for (const tone of patrolTones()) audio.tone(tone.tone, tone.haptic);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
      expect(felt()).toBe(0);
    }
  });

  it('is felt as the spec says: a light tick on a toss, a crisp pop on a net, a warm pulse on a power-up or a clear, a soft thud on a shield or a heart, and nothing on a wrong answer', async () => {
    world.add('palm-grove');
    await show();
    const feelOf = (run: () => void) => {
      vi.clearAllMocks();
      run();
      return { impact: mock.impact.mock.calls.map(c => c[0]), notification: mock.notification.mock.calls.map(c => c[0]), selection: mock.selection.mock.calls.length };
    };
    expect(feelOf(() => sound('toss'))).toEqual({ impact: [], notification: [], selection: 1 });
    expect(feelOf(() => sound('net'))).toEqual({ impact: ['light'], notification: [], selection: 0 });
    for (const moment of ['twin', 'repair', 'wave-clear', 'clear'] as const) expect(feelOf(() => sound(moment)), moment).toEqual({ impact: [], notification: ['success'], selection: 0 });
    for (const moment of ['shield', 'heart'] as const) expect(feelOf(() => sound(moment)), moment).toEqual({ impact: ['soft'], notification: [], selection: 0 });
    for (const moment of ['bonk', 'crown-net', 'blow', 'dive', 'drop', 'crown-in', 'breather', 'pop'] as const) expect(feelOf(() => sound(moment)), moment).toEqual({ impact: [], notification: [], selection: 0 });
    expect(feelOf(() => audio.tone(WRONG_ANSWER.tone, WRONG_ANSWER.haptic))).toEqual({ impact: [], notification: [], selection: 0 });
  });

  it('ships each sound with the receipt hash the public export checks, every one a fresh mono 16-bit WAV from the sound script', () => {
    const receipt = JSON.parse(source('scripts/public-audio-receipt.json')) as { sha256: Record<string, string> };
    const listed = Object.keys(receipt.sha256).filter(path => path.startsWith('arcade/kit/palm-'));
    expect(listed.sort()).toEqual(PALM_KEYS.map(key => `arcade/kit/${key}.wav`).sort());
    for (const key of PALM_KEYS) {
      const wav = readFileSync(`assets/arcade/kit/${key}.wav`);
      expect(createHash('sha256').update(wav).digest('hex'), key).toBe(receipt.sha256[`arcade/kit/${key}.wav`]);
      expect([wav.toString('ascii', 0, 4), wav.toString('ascii', 8, 12), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], key).toEqual(['RIFF', 'WAVE', 1, 22_050, 16]);
    }
    expect(source('scripts/art/palm-premium-sounds.mjs')).not.toMatch(/readFileSync\([^)]*\.wav|fetch\(|https?:\/\//);
  });
});
