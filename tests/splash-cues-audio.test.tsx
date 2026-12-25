/**
 * splash p1.15 (issue #483): Fruit Splash's vibration, end to end. The real board plays a slice, a big splash, a puffer
 * fish and a miss, with the arcade's real cue player (src/arcade/audio.ts `useArcadeAudio`) as its `onTone`, as the arcade
 * screen gives it, and the app's real feel helper (src/components/feel.ts). Only the phone's haptics engine is stood in.
 *
 * - A slice and a big splash each give one light tap (a Light impact), the kind the board picks itself (cues.ts
 *   `splashFeel`, play/haptics.ts), the way Tall Order vibrates. Their cues go to the cue player with no vibration of
 *   their own, so nothing vibrates twice: no selection tick, no second impact.
 * - A miss and a puffer fish give nothing.
 * - The app's haptics setting is followed (the sound and effects switches together, as Tall Order's), and nothing
 *   vibrates under Reduce Motion (#553), on the web, or while the round is not in front.
 *
 * Planted faults (each fails a test here): the wrong kind (`'select'` for `'tap'` in `splashFeel`); a double vibration
 * (the board's cue sent with `haptic` true as well as its own tap); a tap on a puffer fish; a tap on a miss; the board
 * ignoring the effects switch; the board vibrating under Reduce Motion (its gate dropped and feel() told no Reduce
 * Motion: either guard alone still holds); a failed load of the setting's reader kept for good (`React.lazy` with a
 * catch); the setting read once at the round's start, so a mid-round change is missed.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { Settings } from '../src/state/validation';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const mock = vi.hoisted(() => ({ failLoads: 0, reduced: false, os: 'ios', players: [] as { source: string; play: () => void; plays: number }[], impact: [] as string[], selection: 0, notification: 0, gl: null as null | { onFrame: GLFrame } }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => { const p = { source: String(source), plays: 0, play() { p.plays++; }, pause() {}, seekTo: () => Promise.resolve(), remove() {}, isLoaded: true, playing: false, paused: true, currentStatus: {}, addListener: () => ({ remove() {} }) }; mock.players.push(p); return p; },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock('../src/components/Audio', async () => { const { createContext } = await import('react'); return { useSoundControls: () => ({ play() {}, stop() {} }), AudioPreferences: createContext({}) }; });
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return mock.os; } }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('expo-haptics', () => ({
  impactAsync: (s: string) => { mock.impact.push(s); return Promise.resolve(); }, selectionAsync: () => { mock.selection++; return Promise.resolve(); },
  notificationAsync: () => { mock.notification++; return Promise.resolve(); },
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { mock.gl = p; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
// The board's haptics setting reader, made to fail its next `failLoads` loads.
vi.mock('../src/arcade/games/fruit-splash/play/HapticsSetting', async original => {
  if (mock.failLoads > 0) { mock.failLoads--; throw new Error('could not load'); }
  return original();
});
// The round as the board holds it, so each moment below can be set up on the board's own engine state.
const held = vi.hoisted(() => ({ run: null as null | { state: unknown } }));
vi.mock('../src/arcade/games/fruit-splash/play/run', async original => {
  const real = await original<typeof import('../src/arcade/games/fruit-splash/play/run')>();
  return { ...real, SplashRun: class extends real.SplashRun { constructor(...a: ConstructorParameters<typeof real.SplashRun>) { super(...a); held.run = this; } } };
});

const { useArcadeAudio } = await import('../src/arcade/audio');
const { AudioPreferences } = await import('../src/components/Audio');
const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const { splashReduce } = await import('../src/arcade/games/fruit-splash/splash/engine');
const { splashLevel } = await import('../src/arcade/games/fruit-splash/splash/levels');
const { PUFFER_SIZE, TICKS_PER_SECOND } = await import('../src/arcade/games/fruit-splash/splash/tuning');
const { down, fixed, move, runTo, up, withFruit } = await import('./fixtures/splash');
type State = import('../src/arcade/games/fruit-splash/splash/engine').SplashState;

const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
let tree: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); Object.assign(mock, { reduced: false, os: 'ios', impact: [], selection: 0, notification: 0, players: [] }); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.unstubAllGlobals(); });

/** The arcade screen's part: the real cue player, given to the real board as `onTone`, under the family's settings. */
function Round({ settings, active }: { settings: Settings; active: boolean }) {
  const { tone } = useArcadeAudio('fruit-splash', settings, false, active, false);
  return (
    <AudioPreferences.Provider value={settings}>
      <SplashBoard level={splashLevel('w1-1')} seed={5} helper={false} active={active} onResult={() => {}} onEnd={() => {}} width={844} height={330} onTone={tone}/>
    </AudioPreferences.Provider>
  );
}
const swipe = (s: State, id: number, y: number) => splashReduce(splashReduce(splashReduce(s, down(id, -0.45, y)), move(id, 0.45, y)), up(id));
const withPuffer = (s: State, x: number, y: number): State => {
  const next = withFruit(s, [{ x, y }], PUFFER_SIZE / 2), o = next.objects[next.objects.length - 1];
  return { ...next, objects: [...next.objects.slice(0, -1), { ...o, kind: 'puffer', look: 0 }] };
};
type Moment = readonly [name: string, change: (s: State) => State, settings?: Settings];
const slice = (id: number) => (s: State) => swipe(withFruit(s, [{ x: 0, y: 0.5 }]), id, 0.5);
const moments: Moment[] = [
  ['slice', slice(1)],
  ['big splash', s => swipe(withFruit(s, [{ x: -0.12, y: 0.5 }, { x: 0.12, y: 0.5 }]), 2, 0.5)],
  ['puffer fish', s => swipe(withPuffer(s, 0, 0.5), 3, 0.5)],
  ['miss', s => runTo(withFruit(s, [{ x: 0.2, y: 0.3 }]), s.tick + 3 * TICKS_PER_SECOND, fixed(1 / 60))],
];
/**
 * Every moment, each on its own frame of the real board: the vibrations each gave, in the haptics engine's words. A
 * moment with settings of its own gives them to the round first, mid-round, as the store would.
 */
async function play(settings: Settings, active = true, list: readonly Moment[] = moments) {
  await act(async () => { tree = create(<Round settings={settings} active={active}/>); });
  // The board's haptics setting loads beside the round: wait (a bounded while) until its reader is up. The board's slot
  // and the reader it loads are both named HapticsSetting, so two of them mean the reader is drawn.
  const readerUp = () => tree!.root.findAll(n => typeof n.type === 'function' && (n.type as { name?: string }).name === 'HapticsSetting').length > 1;
  for (let i = 0; i < 100 && !readerUp(); i++) await act(async () => { await vi.dynamicImportSettled(); await new Promise(r => setTimeout(r, 2)); });
  const frame = () => act(() => { mock.gl!.onFrame(renderer, 1, 1, 1 / 60); });
  const run = held.run as { state: State };
  frame();
  run.state = runTo(run.state, 12 * TICKS_PER_SECOND, fixed(1 / 60));
  frame();
  const felt: Record<string, string[]> = {};
  const moment = async ([name, change, now]: Moment) => {
    if (now) await act(async () => { tree!.update(<Round settings={now} active={active}/>); });
    mock.impact = []; mock.selection = 0; mock.notification = 0;
    run.state = change(run.state);
    frame();
    await act(async () => { await vi.dynamicImportSettled(); });
    felt[name] = [...mock.impact.map(i => `impact ${i}`), ...Array(mock.selection).fill('selection'), ...Array(mock.notification).fill('notification')];
  };
  for (const m of list) await moment(m);
  // The round's own clips (splash p1.17) each played, by file, through the real cue player.
  const plays: Record<string, number> = {};
  for (const p of mock.players) { const clip = /\/splash-sfx\/([a-z]+)\.wav$/.exec(p.source)?.[1]; if (clip && p.plays) plays[clip] = (plays[clip] ?? 0) + p.plays; }
  await act(async () => tree!.unmount());
  tree = undefined;
  return { felt, plays, last: run.state };
}
const none = { slice: [], 'big splash': [], 'puffer fish': [], miss: [] };

describe('Fruit Splash\'s vibration, through the real board, cue player and feel helper', () => {
  // First in this file: once a round has loaded the setting's reader, every later round keeps it.
  it('a round whose haptics setting can\'t load vibrates nothing, and the next round loads it again', async () => {
    mock.failLoads = 1;
    expect((await play({ sound: true, help: true })).felt).toEqual(none);
    expect(mock.failLoads).toBe(0);
    expect((await play({ sound: true, help: true })).felt.slice).toEqual(['impact light']);
  });

  it('a light tap on a slice and on a big splash, once each; nothing on a miss or a puffer fish; each moment\'s own clip plays', async () => {
    const shown = await play({ sound: true, help: true });
    expect([shown.last.sliced, shown.last.bigSplashes, shown.last.puffed]).toEqual([3, 1, 1]);
    expect(shown.last.missed).toBeGreaterThan(0);
    expect(shown.felt).toEqual({ slice: ['impact light'], 'big splash': ['impact light'], 'puffer fish': [], miss: [] });
    // The slice and the big splash's two slices, the big splash and Flip's cheer, the puffer's puff, and the toss splashes.
    expect({ ...shown.plays, toss: undefined }).toEqual({ slice: 2, big: 1, cheer: 1, puff: 1, toss: undefined });
    expect(shown.plays.toss).toBeGreaterThan(0);
  });

  it('nothing under Reduce Motion, with the sound or game sounds off, on the web, or while the round is not in front', async () => {
    mock.reduced = true;
    expect((await play({ sound: true, help: true })).felt).toEqual(none);
    mock.reduced = false;
    expect((await play({ sound: false, help: true })).felt).toEqual(none);
    expect((await play({ sound: true, help: true, effects: false })).felt).toEqual(none);
    expect((await play({ sound: true, help: true }, false)).felt).toEqual(none);
    mock.os = 'web';
    expect((await play({ sound: true, help: true })).felt).toEqual(none);
    mock.os = 'ios';
    expect((await play({ sound: true, help: true })).felt.slice).toEqual(['impact light']);
  });

  it('follows the setting as it changes mid-round: off at once when the effects switch goes off, on again when it comes back', async () => {
    const on = { sound: true, help: true }, off = { sound: true, help: true, effects: false };
    const shown = await play(on, true, [['before', slice(1)], ['effects off', slice(2), off], ['still off', slice(3)], ['sound off', slice(4), { sound: false, help: true }], ['back on', slice(5), on]]);
    expect(shown.felt).toEqual({ before: ['impact light'], 'effects off': [], 'still off': [], 'sound off': [], 'back on': ['impact light'] });
  });
});
