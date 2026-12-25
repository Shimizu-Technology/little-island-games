/**
 * splash p1.15 (issue #483): Fruit Splash's play entry. The 3D lagoon draws Home's sky and weather itself, so the entry
 * turns the shared 2D weather layer off over every round (`ownWeather`, never the game's name), and it hands the board
 * Home's sky and weather (`atmosphere`) and the arcade's cue player (`onTone`). The screen side, a real round with no
 * shared weather layer over it, is in tests/splash-screen.test.tsx.
 *
 * Planted faults (each fails a test here): `ownWeather: () => false`; the board not given `atmosphere`; the board not
 * given `onTone`.
 */
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { ArcadeBoardProps } from '../src/arcade/plays';

vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Platform: { OS: 'ios' } }));
vi.mock('expo-screen-orientation', () => ({ lockAsync: () => Promise.resolve(), OrientationLock: {} }));

const { splashOwnWeather, splashPlay } = await import('../src/arcade/games/fruit-splash/play/entry');
const { LazySplashBoard } = await import('../src/arcade/games/fruit-splash/play/lazy');
const { splashLevels } = await import('../src/arcade/games/fruit-splash/splash/levels');

describe('the play entry', () => {
  it('turns the shared 2D weather layer off over every round: every level and Free Play', () => {
    const play = splashPlay();
    expect(play.ownWeather).toBe(splashOwnWeather);
    for (const level of [...splashLevels, 'endless' as const]) expect(play.ownWeather?.(level), typeof level === 'string' ? level : level.id).toBe(true);
  });

  it('hands the board Home\'s sky and weather and the arcade\'s cue player, as given', () => {
    const atmosphere = { timeOfDay: 'night', weather: 'fireflies' } as ArcadeBoardProps['atmosphere'];
    const onTone = () => {};
    const props = { level: splashLevels[0], seed: splashLevels[0].seeds[0], helper: false, active: true, onResult() {}, onEnd() {}, onPause() {}, width: 844, height: 390, atmosphere, onTone } as unknown as ArcadeBoardProps;
    const board = splashPlay().Board(props) as ReactElement<{ atmosphere?: unknown; onTone?: unknown }>;
    expect(board.type).toBe(LazySplashBoard);
    expect(board.props.atmosphere).toBe(atmosphere);
    expect(board.props.onTone).toBe(onTone);
  });
});
