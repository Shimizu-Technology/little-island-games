/**
 * p2.08 (issue #192): Fruit Bat Flight's 3D sounds. Each cue has its own sound, a trail climbs the
 * scale fruit by fruit, Tavi's cheer and the rings are mapped ahead of their tickets, vibration follows
 * the spec, everything follows the sound setting, and the clips load only while a world plays the 3D
 * flight (FLIGHT_3D): switched off, the arcade loads and plays exactly today's Fruit Bat sounds. The
 * clips ship with the receipt hashes the public export checks.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import type { FlightCue } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { useArcadeAudio } from '../src/arcade/audio';
import { FLIGHT_3D } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { flightTone, flightTones, TRAIL_STEPS, type FlightLaterCue } from '../src/arcade/games/fruit-bat-flight/play/sounds';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; play: ReturnType<typeof vi.fn> };
const mock = vi.hoisted(() => ({ players: [] as Player[], impact: vi.fn((_: string) => Promise.resolve()), notification: vi.fn((_: string) => Promise.resolve()), selection: vi.fn(() => Promise.resolve()) }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {}, play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
      addListener() { return { remove() {} }; },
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

/** The switch a test turns on, emptied before each test (the app ships World 1 and Endless on; spec: "The off switch"). */
const worlds = FLIGHT_3D as Set<string>;
let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); worlds.clear(); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; worlds.clear(); vi.unstubAllGlobals(); });
const shipped = [...worlds];
afterAll(() => { for (const mode of shipped) worlds.add(mode); });

const on: Settings = { sound: true, help: true };
function Host({ settings }: { settings: Settings }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('fruit-bat-flight', settings, false, true, false);
  return null;
}
async function show(settings = on) {
  const host = <Host settings={settings}/>;
  await act(async () => { if (tree) tree.update(host); else tree = create(host); });
}
const file = (p: Player) => p.source.replace(/^.*\/assets\//, '');
const NEW = /^arcade\/kit\/flight3d-[a-z0-9-]+\.wav$/;
const played = (tone: string) => mock.players.filter(p => p.source.endsWith(`/kit/${tone}.wav`)).reduce((n, p) => n + p.play.mock.calls.length, 0);
const felt = () => mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length;
const sound = (cue: FlightCue | FlightLaterCue, inLine = 1) => { const t = flightTone(cue, inLine); if (t) audio.tone(t.tone, t.haptic); };
const ALL_CUES: readonly (FlightCue | FlightLaterCue)[] = ['ready', 'lift', 'cloud', 'leaves', 'trail', 'line', 'golden', 'pass', 'brush', 'bump', 'gust', 'land', 'clear', 'over', 'finish', 'cheer', 'ring-right', 'ring-wrong'];
const NEW_KEYS = flightTones().map(t => t.tone).filter(t => t.startsWith('flight3d-'));
/** Today's Fruit Bat sounds and the arcade's shared tones, as the 2D flight loads them (before p2.08). */
const TODAY = ['audio/tap.wav', 'arcade/coral.wav', 'arcade/clear.wav', 'arcade/sticker.wav', ...[0, 1, 2, 3, 4].map(i => `arcade/shell-${i}.wav`),
  'arcade/kit/flap.wav', 'arcade/fruit-bat/fruit.wav', 'arcade/fruit-bat/clear.wav', 'arcade/kit/bonk.wav', ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => `arcade/kit/combo-${i}.wav`)];

describe('what each cue plays', () => {
  it('gives lift, golden fruit, trail fruit, the cloud, the leaves, the gust, the tree bump, the landing, Tavi\'s cheer and each ring a sound of its own', () => {
    const own = ['lift', 'golden', 'trail', 'cloud', 'leaves', 'gust', 'bump', 'land', 'cheer', 'ring-right', 'ring-wrong'] as const;
    const tones = own.map(c => flightTone(c)!.tone);
    expect(new Set(tones).size).toBe(own.length);
    for (const t of tones) expect(t).toMatch(/^flight3d-/);
    // A cleared level keeps today's clear chime; the rest are silent (a whole line's last fruit has just played its note).
    expect(flightTone('clear')).toEqual({ tone: 'flight-clear', haptic: false });
    for (const c of ['ready', 'line', 'pass', 'over', 'finish'] as const) expect(flightTone(c), c).toBeNull();
    // A protected touch on a tree brushes through its leaves.
    expect(flightTone('brush')).toEqual(flightTone('leaves'));
  });

  it('climbs one step of the scale for each small fruit along a line, and stays on the top step past five', () => {
    const steps = Array.from({ length: TRAIL_STEPS }, (_, i) => flightTone('trail', i + 1)!.tone);
    expect(steps).toEqual(['flight3d-trail-1', 'flight3d-trail-2', 'flight3d-trail-3', 'flight3d-trail-4', 'flight3d-trail-5']);
    expect(flightTone('trail', 6)!.tone).toBe('flight3d-trail-5');
    expect(flightTone('trail', 0)!.tone).toBe('flight3d-trail-1');
    expect(flightTone('trail', Number.NaN)!.tone).toBe('flight3d-trail-1');
    // Each step really is higher: the clips' own pitch, measured from their zero crossings.
    const pitch = (tone: string) => {
      const wav = readFileSync(`assets/arcade/kit/${tone}.wav`);
      let crossings = 0, last = 0;
      const end = Math.min(wav.length, 44 + 2 * 2205);
      for (let i = 44; i < end; i += 2) { const v = wav.readInt16LE(i); if (last < 0 && v >= 0) crossings++; last = v; }
      return crossings;
    };
    const hz = steps.map(pitch);
    for (let i = 1; i < hz.length; i++) expect(hz[i], steps[i]).toBeGreaterThan(hz[i - 1]);
  });

  it('vibrates for a lift, a golden fruit, a right ring and a tree bump only: never a soft edge, small fruit, wind or a wrong ring', () => {
    const buzzing = ALL_CUES.filter(c => flightTone(c)?.haptic).sort();
    expect(buzzing).toEqual(['bump', 'golden', 'lift', 'ring-right']);
    for (const c of ['cloud', 'leaves', 'brush', 'trail', 'line', 'gust', 'ring-wrong', 'land'] as const) expect(flightTone(c)?.haptic ?? false, c).toBe(false);
    for (let i = 1; i <= TRAIL_STEPS; i++) expect(flightTone('trail', i)!.haptic).toBe(false);
  });
});

describe('the off switch', () => {
  it('loads exactly today\'s Fruit Bat sounds while FLIGHT_3D is empty, and plays none of the new ones', async () => {
    await show();
    expect(mock.players.map(file).filter(f => NEW.test(f))).toEqual([]);
    expect([...new Set(mock.players.map(file))].sort()).toEqual([...TODAY].sort());
    for (const key of NEW_KEYS) audio.tone(key);
    expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
    // Today's own still play, with today's feel.
    audio.tone('flight-flap');
    expect(played('flap')).toBe(1);
  });

  it('adds every new clip once a world plays the 3D flight, keeping today\'s alongside: four voices for the lift, one for each other', async () => {
    worlds.add('w1');
    worlds.add('endless');
    await show();
    const files = mock.players.map(file);
    expect([...new Set(files.filter(f => NEW.test(f)))].sort()).toEqual(NEW_KEYS.map(k => `arcade/kit/${k}.wav`).sort());
    for (const f of TODAY) expect(files, f).toContain(f);
    for (const key of NEW_KEYS) expect(files.filter(f => f === `arcade/kit/${key}.wav`), key).toHaveLength(key === 'flight3d-lift' ? 4 : 1);
  });
});

describe('in the arcade player', () => {
  it('plays each cue\'s own clip, and two cues on one frame both play', async () => {
    worlds.add('w1');
    await show();
    // A trail's last fruit and a gust's streaks on one frame: both heard.
    sound('trail', 3);
    sound('gust');
    expect([played('flight3d-trail-3'), played('flight3d-gust')]).toEqual([1, 1]);
    for (const cue of ['lift', 'golden', 'cloud', 'leaves', 'bump', 'land', 'cheer', 'ring-right', 'ring-wrong'] as const) {
      const tone = flightTone(cue)!.tone, before = played(tone);
      sound(cue);
      expect(played(tone), cue).toBe(before + 1);
    }
  });

  it('is silent and still with the sound setting or the effects setting off', async () => {
    worlds.add('w1');
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await show(settings);
      for (const cue of ALL_CUES) sound(cue);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
      expect(felt()).toBe(0);
    }
  });

  it('is felt only where the spec says: a soft lift, a crisp golden fruit, a firm tree bump and a warm right ring', async () => {
    worlds.add('w1');
    await show();
    const feelOf = (cue: FlightCue | FlightLaterCue) => {
      vi.clearAllMocks();
      sound(cue);
      return { impact: mock.impact.mock.calls.map(c => c[0]), notification: mock.notification.mock.calls.map(c => c[0]), selection: mock.selection.mock.calls.length };
    };
    expect(feelOf('lift')).toEqual({ impact: ['soft'], notification: [], selection: 0 });
    expect(feelOf('golden')).toEqual({ impact: ['light'], notification: [], selection: 0 });
    expect(feelOf('bump')).toEqual({ impact: ['medium'], notification: [], selection: 0 });
    expect(feelOf('ring-right')).toEqual({ impact: [], notification: ['success'], selection: 0 });
    for (const cue of ['cloud', 'leaves', 'brush', 'trail', 'gust', 'land', 'cheer', 'ring-wrong'] as const) expect(feelOf(cue), cue).toEqual({ impact: [], notification: [], selection: 0 });
  });
});

describe('the clips and the public export', () => {
  const source = (path: string) => readFileSync(path, 'utf8');
  it('ships each clip with the receipt hash the public export checks, every one a distinct mono 16-bit WAV that never clips', () => {
    const receipt = JSON.parse(source('scripts/public-audio-receipt.json')) as { sha256: Record<string, string> };
    expect(Object.keys(receipt.sha256).filter(p => p.startsWith('arcade/kit/flight3d-')).sort()).toEqual(NEW_KEYS.map(k => `arcade/kit/${k}.wav`).sort());
    const hashes = new Set<string>();
    for (const key of NEW_KEYS) {
      const wav = readFileSync(`assets/arcade/kit/${key}.wav`), sha = createHash('sha256').update(wav).digest('hex');
      expect(sha, key).toBe(receipt.sha256[`arcade/kit/${key}.wav`]);
      expect([wav.toString('ascii', 0, 4), wav.toString('ascii', 8, 12), wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], key).toEqual(['RIFF', 'WAVE', 1, 1, 22_050, 16]);
      expect(wav.readUInt32LE(40), key).toBe(wav.length - 44);
      let peak = 0;
      for (let i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)) / 32768);
      expect(peak, key).toBeGreaterThan(0.15);
      expect(peak, key).toBeLessThan(0.7);
      expect(wav.length / 2 / 22_050, key).toBeLessThan(1);
      hashes.add(sha);
    }
    expect(hashes.size).toBe(NEW_KEYS.length);
    // Made here, from nothing but numbers.
    expect(source('scripts/art/flight-sounds.mjs')).not.toMatch(/readFileSync\([^)]*\.wav|fetch\(|https?:\/\//);
  });

  it('lists every clip where the public export finds its allowed sounds, and keeps today\'s Fruit Bat clips there unchanged', () => {
    const audioModule = source('src/arcade/audio.ts'), exporter = source('scripts/export-public.mjs');
    // The export allows each arcade/kit clip the arcade's player requires (export-public.mjs reads them from src/arcade/audio.ts).
    const kit = /require\(["']\.\.\/\.\.\/assets\/(arcade\/kit\/[a-z0-9-]+\.wav)["']\)/g;
    expect(exporter).toContain("readFileSync(join(root, 'src/arcade/audio.ts'), 'utf8')");
    const allowed = new Set([...audioModule.matchAll(kit)].map(m => m[1]));
    for (const key of NEW_KEYS) expect(allowed, key).toContain(`arcade/kit/${key}.wav`);
    for (const key of NEW_KEYS) expect(audioModule).toContain(`"${key}": () => require("../../assets/arcade/kit/${key}.wav")`);
    expect(exporter).toContain("...['bonk', 'clear', 'flap', 'fruit'].map(n => `arcade/fruit-bat/${n}.wav`)");
    const receipt = JSON.parse(source('scripts/public-audio-receipt.json')) as { sha256: Record<string, string> };
    for (const f of ['arcade/fruit-bat/bonk.wav', 'arcade/fruit-bat/clear.wav', 'arcade/fruit-bat/flap.wav', 'arcade/fruit-bat/fruit.wav', 'arcade/kit/flap.wav', 'arcade/kit/bonk.wav'])
      expect(createHash('sha256').update(readFileSync(`assets/${f}`)).digest('hex'), f).toBe(receipt.sha256[f]);
  });
});
