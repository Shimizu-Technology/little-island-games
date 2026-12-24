/**
 * splash p1.15 (issue #483): Fruit Splash's slice and big-splash cues through the arcade's real cue player
 * (src/arcade/audio.ts `useArcadeAudio`), as the arcade screen gives it to the board (`onTone`). Each vibrates once, lightly,
 * through the app's feel helper (src/components/feel.ts), only while the app's sound and game-sound switches are on and
 * no sheet is open, and never under Reduce Motion (as #553 settled for Tall Order) or on the web. The cues have no clip
 * yet (sounds are splash p1.17), so nothing plays.
 *
 * Planted fault (fails a test here): the cue player ignoring Reduce Motion. The board's cue sent with `haptic` false is
 * caught by splash-motion's board test.
 */
import React, { useLayoutEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const mock = vi.hoisted(() => ({ reduced: false, os: 'ios', players: [] as { play: () => void; plays: number }[], impact: [] as string[], selection: 0, notification: 0 }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => { const p = { plays: 0, play() { p.plays++; }, pause() {}, seekTo: () => Promise.resolve(), remove() {}, isLoaded: true, playing: false, paused: true, currentStatus: {}, addListener: () => ({ remove() {} }) }; mock.players.push(p); return p; },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { get OS() { return mock.os; } }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('expo-haptics', () => ({
  impactAsync: (s: string) => { mock.impact.push(s); return Promise.resolve(); }, selectionAsync: () => { mock.selection++; return Promise.resolve(); },
  notificationAsync: () => { mock.notification++; return Promise.resolve(); },
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));

const { useArcadeAudio } = await import('../src/arcade/audio');
const { BIG_SPLASH_CUE, SLICE_CUE } = await import('../src/arcade/games/fruit-splash/play/cues');

let tree: ReactTestRenderer | undefined;
let tone: ReturnType<typeof useArcadeAudio>['tone'];
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); Object.assign(mock, { reduced: false, os: 'ios', impact: [], selection: 0, notification: 0, players: [] }); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.unstubAllGlobals(); });
function Host({ settings, sheet, give }: { settings: Settings; sheet: boolean; give: (t: typeof tone) => void }) {
  const t = useArcadeAudio('fruit-splash', settings, false, true, sheet).tone;
  useLayoutEffect(() => { give(t); }, [give, t]);
  return null;
}
const give = (t: typeof tone) => { tone = t; };
async function show(settings: Settings, sheet = false) {
  const host = <Host settings={settings} sheet={sheet} give={give}/>;
  await act(async () => { if (tree) tree.update(host); else tree = create(host); });
}
const felt = () => mock.impact.length + mock.selection + mock.notification;
const cues = () => { tone(SLICE_CUE, true); tone(BIG_SPLASH_CUE, true); };

describe('the slice and big-splash cues through the arcade\'s cue player', () => {
  it('each vibrates once, lightly, while the app\'s sound and game sounds are on, and plays no clip yet', async () => {
    await show({ sound: true, help: true });
    cues();
    expect(felt()).toBe(2);
    // The lightest the player gives a cue with no row of its own in the shared table: a selection tick each.
    expect(mock.selection).toBe(2);
    expect(mock.players.reduce((n, p) => n + p.plays, 0)).toBe(0);
  });

  it('never vibrates under Reduce Motion, with the sound or game sounds off, while a sheet is open, or on the web', async () => {
    mock.reduced = true;
    await show({ sound: true, help: true });
    cues();
    expect(felt()).toBe(0);
    mock.reduced = false;
    await show({ sound: false, help: true });
    cues();
    await show({ sound: true, help: true, effects: false });
    cues();
    await show({ sound: true, help: true }, true);
    cues();
    expect(felt()).toBe(0);
    await show({ sound: true, help: true });
    mock.os = 'web';
    cues();
    expect(felt()).toBe(0);
    mock.os = 'ios';
    cues();
    expect(felt()).toBe(2);
  });
});
