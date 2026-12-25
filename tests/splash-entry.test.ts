/**
 * splash p1.13 (issue #481): Fruit Splash's play entry holds a phone sideways (the shared `lockSideways`, phones only),
 * draws every round edge to edge, and hides the shared header exactly where its view is sideways, so the board's own
 * Pause and the header's never both show or both go missing. The switch stays off.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios', isPad: false }, Dimensions: { get: () => ({ width: 393, height: 852 }) } }));

const { insetsOf, splashPlay } = await import('../src/arcade/games/fruit-splash/play/entry');
const { lockSideways } = await import('../src/arcade/hold');
const { splashView } = await import('../src/arcade/games/fruit-splash/play/view');
const { arcadeOffIds } = await import('../src/arcade/types');

const play = splashPlay();
const rounds = [...play.levels, 'endless' as const];
/** Phone, iPad and web windows in points, each both ways up, and a square one. */
const windows = [[375, 667], [390, 844], [393, 852], [744, 1133], [820, 1180], [320, 1133], [1280, 800], [600, 600]].flatMap(([w, h]) => [[w, h], [h, w]]);

describe("Fruit Splash's play entry", () => {
  it('holds a phone sideways with the shared hold, and asks for no upright hold', () => {
    expect(play.lockSideways).toBe(lockSideways);
    expect(play.lockUpright).toBeUndefined();
  });

  it('draws every level and Free Play edge to edge', () => {
    for (const level of rounds) expect(play.edgeToEdge?.(level), level === 'endless' ? level : level.id).toBe(true);
  });

  it('hides the header where the view is sideways, and shows only Back and Pause where it is upright, at every text size and player count', () => {
    for (const level of rounds) for (const [width, height] of windows) for (const players of [1, 2] as const) for (const fontScale of [1, 3.12]) {
      const mode = play.headerMode?.(level, { width, height, players, fontScale, topInset: 24 });
      const side = splashView(width, height).layout === 'side';
      expect(mode, `${width}x${height}`).toBe(side ? 'hidden' : 'controls');
      // The board draws its own Pause exactly when the header is hidden.
      expect(!!splashView(width, height).pause).toBe(mode === 'hidden');
    }
  });

  it('keeps the top inset the screen passes with the sides and the bottom', () => {
    expect(insetsOf({ top: 47, bottom: 34, left: 0, right: 0 } as never)).toEqual({ top: 47, bottom: 34, left: 0, right: 0 });
    expect(insetsOf({ bottom: 21, left: 59, right: 59 })).toEqual({ top: 0, bottom: 21, left: 59, right: 59 });
    expect(insetsOf(undefined)).toBeUndefined();
  });

  it('is switched on, with Tall Order still off', () => {
    expect([...arcadeOffIds]).toEqual(['tall-order']);
  });
});
