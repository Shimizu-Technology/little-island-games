/**
 * How to play from Pause (hub/small-screens, review 1 on #691), against the real arcade audio and the app's real sound
 * controls (only Expo's player and the clips themselves are the test's). From Pause the voice comes on with the Show me
 * sheet (`narrationActive`), and goes off when the sheet closes back onto the still-paused round, or when the app goes
 * to the background. Either way the intro playing then stops at once, and no later line plays while it is off.
 * The screen's side (which way the gate turns when) is in tests/arcade-round-transitions.test.tsx.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const audio = vi.hoisted(() => {
  const player = () => ({ volume: 0, loop: false, replace: vi.fn(), play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(async () => {}), remove: vi.fn(), addListener: () => ({ remove() {} }) });
  return { player, narration: player(), bed: player(), appState: [] as ((state: string) => void)[] };
});
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => audio.player(),
  // The narration player is the one made with no source; the music bed has its loop.
  useAudioPlayer: (source: unknown) => source === null ? audio.narration : audio.bed,
  setAudioModeAsync: async () => {},
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' }, AccessibilityInfo: {},
  AppState: { currentState: 'active', addEventListener: (_: string, run: (state: string) => void) => { audio.appState.push(run); return { remove() {} }; } },
}));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/content/audioSources', () => ({ sources: {} }));
vi.mock('../src/content/learnAudio', () => ({ learnSources: {} }));
vi.mock('../src/content/neuralAudio', () => ({ voiceSources: { warm: { 'lesson-intro': 7, 'lesson-again': 8 }, calm: {} } }));

const { useArcadeAudio } = await import('../src/arcade/audio');
const settings = { sound: true, effects: true } as Settings;
let root: ReactTestRenderer | undefined;
const held = { say: undefined as ((key: string) => boolean) | undefined };
const say = (key: string) => held.say!(key);
/** Crab Crossing's audio as the screen holds it with the Show me sheet up over Pause (`voice`), or closed again. */
function Screen({ voice, sheet }: { voice: boolean; sheet: boolean }) {
  const line = useArcadeAudio('crab-crossing', settings, false, voice, sheet, false, null).say;
  React.useLayoutEffect(() => { held.say = line; }, [line]);
  return null;
}
const draw = (voice: boolean, sheet: boolean) => act(async () => {
  if (root) root.update(<Screen voice={voice} sheet={sheet}/>); else root = create(<Screen voice={voice} sheet={sheet}/>);
});
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); audio.appState.length = 0; for (const fn of Object.values(audio.narration)) if (vi.isMockFunction(fn)) fn.mockClear(); });
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

it('the intro plays from Pause\'s How to play, and stops the moment the sheet closes back onto the paused round', async () => {
  await draw(true, true);
  expect(say('lesson-intro')).toBe(true);
  expect(audio.narration.replace).toHaveBeenLastCalledWith(7);
  expect(audio.narration.play).toHaveBeenCalledTimes(1);
  const paused = audio.narration.pause.mock.calls.length;
  // Closed mid-intro: Pause again, over a round that never played.
  await draw(false, false);
  expect(audio.narration.pause.mock.calls.length).toBeGreaterThan(paused);
  expect(say('lesson-again')).toBe(false);
  expect(audio.narration.play).toHaveBeenCalledTimes(1);
});

it('the intro stops the moment the app goes to the background mid-intro, and nothing plays until the sheet is back in view', async () => {
  await draw(true, true);
  expect(say('lesson-intro')).toBe(true);
  const paused = audio.narration.pause.mock.calls.length;
  // The phone locks: the sound controls hear it at once, and the screen turns its voice off (it is no longer in front).
  await act(async () => { for (const run of audio.appState) run('background'); });
  expect(audio.narration.pause.mock.calls.length).toBeGreaterThan(paused);
  expect(say('lesson-again')).toBe(false);
  await draw(false, true);
  expect(say('lesson-again')).toBe(false);
  expect(audio.narration.play).toHaveBeenCalledTimes(1);
});
