/**
 * p1.08: the crossing's sounds through the arcade's own player. They follow the sound setting, stop
 * on pause, and a bell that rings again and again never queues up behind itself.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';
import { useArcadeAudio } from '../src/arcade/audio';
import { hushTraffic, playCrossing } from '../src/arcade/games/crab-crossing/play/sounds';
import type { CrossingSound } from '../src/arcade/games/crab-crossing/play/controller';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; listeners: Set<(s: Record<string, unknown>) => void> };
const mock = vi.hoisted(() => ({ players: [] as Player[], impact: vi.fn(() => Promise.resolve()), notification: vi.fn(() => Promise.resolve()), selection: vi.fn(() => Promise.resolve()) }));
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

let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.unstubAllGlobals(); });

const on: Settings = { sound: true, help: true };
function Host({ settings, active, sheet }: { settings: Settings; active: boolean; sheet: boolean }) {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('crab-crossing', settings, false, active, sheet);
  return null;
}
async function show(settings = on, active = true, sheet = false) {
  const host = <Host settings={settings} active={active} sheet={sheet}/>;
  await act(async () => { if (tree) tree.update(host); else tree = create(host); });
}
const of = (file: string) => mock.players.filter(p => p.source.endsWith(`crossing-sfx/${file}.wav`));
const played = (file: string) => of(file).reduce((n, p) => n + p.play.mock.calls.length, 0);
const cue = (name: CrossingSound['cue']) => playCrossing(audio.tone, { cue: name, streak: 0 });
const FILES: [CrossingSound['cue'], string][] = [['land', 'land'], ['blocked', 'blocked'], ['car', 'car-bump'], ['tram', 'tram-bump'], ['splash', 'splash'], ['bell', 'tram-bell'], ['tram-pass', 'tram-pass'], ['car-pass', 'car-pass'], ['milestone', 'milestone']];

describe('crossing sounds in the arcade player', () => {
  it('plays each cue’s own clip', async () => {
    await show();
    for (const [name, file] of FILES) {
      cue(name);
      expect(played(file), name).toBe(1);
    }
    cue('shell');
    expect(mock.players.filter(p => p.source.endsWith('combo-0.wav')).some(p => p.play.mock.calls.length === 1)).toBe(true);
  });

  it('is silent with sound off, effects off, paused, or a sheet open', async () => {
    for (const [settings, active, sheet] of [[{ ...on, sound: false }, true, false], [{ ...on, effects: false }, true, false], [on, false, false], [on, true, true]] as const) {
      await show(settings, active, sheet);
      for (const [name] of FILES) cue(name);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
    }
  });

  it('cuts a passing tram and the bell off on pause, and nothing is left waiting for play to resume', async () => {
    await show();
    cue('tram-pass');
    for (let i = 0; i < 4; i++) cue('bell');
    const before = played('tram-bell');
    for (const p of [...of('tram-pass'), ...of('tram-bell')]) p.pause.mockClear();
    await show(on, false);
    for (const p of [...of('tram-pass'), ...of('tram-bell')]) expect(p.pause).toHaveBeenCalled();
    await show(on, true);
    expect(played('tram-bell')).toBe(before);
    expect(played('tram-pass')).toBe(1);
  });

  it('cuts the traffic off as the round ends, leaves the last hit sounding, and can play it all again', async () => {
    await show();
    for (const name of ['tram-pass', 'car-pass', 'bell', 'bell', 'bell', 'bell', 'tram'] as const) cue(name);
    const traffic = ['tram-pass', 'car-pass', 'tram-bell'].flatMap(of);
    for (const p of [...traffic, ...of('tram-bump')]) p.pause.mockClear();
    await act(async () => hushTraffic(audio.tone));
    for (const p of traffic) expect(p.pause).toHaveBeenCalledTimes(1);
    expect(of('tram-bump')[0].pause).not.toHaveBeenCalled();
    // The two strikes that waited for a voice are dropped, not rung over the card.
    expect(played('tram-bell')).toBe(2);
    cue('bell');
    cue('tram-pass');
    expect([played('tram-bell'), played('tram-pass')]).toEqual([3, 2]);
  });

  it('rings the next strike from a second voice, so the bell keeps its beat', async () => {
    await show();
    cue('bell');
    cue('bell');
    expect(played('tram-bell')).toBe(2);
  });

  it('is felt for what happened to the child, never for what the world is doing', async () => {
    await show();
    for (const name of ['bell', 'tram-pass', 'car-pass', 'land'] as const) cue(name);
    expect(mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length).toBe(0);
    for (const name of ['car', 'tram', 'splash', 'blocked'] as const) cue(name);
    cue('milestone');
    expect(mock.impact).toHaveBeenCalledTimes(4);
    expect(mock.notification).toHaveBeenCalledTimes(1);
  });
});
