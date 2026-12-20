import { describe, expect, it } from 'vitest';
import { changed, places, POINT, response, VISIBLE } from '../scripts/verify-game/compare.mjs';

/** A 1,000-point picture of a round: a bright 20-point bar at `at`. */
const frame = (at: number) => new Uint8Array(1000).map((_, i) => (i >= at && i < at + 20 ? 200 : 0));
/** An untouched round: the bar moves 5 points a frame. */
const untouched = Array.from({ length: 30 }, (_, i) => frame(i * 5));

describe('the first visible answer to an input', () => {
  it('counts frames from the input, and finds an answer on the next frame or a late one', () => {
    const after = (late: number) => Array.from({ length: 8 }, (_, i) => frame((10 + i) * 5 + (i + 1 >= late ? 300 : 0)));
    expect(response(untouched, untouched.slice(0, 10), after(1)).first).toBe(1);
    expect(response(untouched, untouched.slice(0, 10), after(4)).first).toBe(4);
    expect(response(untouched, untouched.slice(0, 10), after(99)).first).toBeNull();
  });
  it('lines up a round that started a few frames later', () => {
    const shifted = untouched.slice(3, 13), after = [frame(13 * 5), frame(14 * 5 + 300)];
    expect(places(untouched, shifted, 2)).toEqual([3]);
    expect(response(untouched, shifted, after).first).toBe(2);
  });
  it('never takes a change the round was about to make by itself for an answer', () => {
    // Nothing moves for 35 frames, then the round moves by itself. The input does nothing at all.
    const round = Array.from({ length: 60 }, (_, i) => frame(i < 35 ? 0 : 300));
    expect(places(round, round.slice(20, 35), 10)).toHaveLength(21);
    expect(response(round, round.slice(20, 35), round.slice(35, 45))).toMatchObject({ aligned: true, first: null });
    // A slow fade, too faint to see from one frame to the next, fits in one place only.
    const fade = Array.from({ length: 40 }, (_, i) => new Uint8Array(1000).fill(i * 5));
    expect(places(fade, fade.slice(20, 30), 5)).toEqual([20]);
    expect(response(fade, fade.slice(20, 30), fade.slice(30, 35)).first).toBeNull();
  });
  it('says so when there is nothing to go on, instead of reporting an answer', () => {
    const nothing = { aligned: false, first: null, shares: [] };
    expect(response(untouched, [frame(900), frame(905)], [frame(0)])).toEqual(nothing);
    expect(response(untouched, [], [frame(0)])).toEqual(nothing);
    expect(response(untouched, untouched.slice(0, 10), [])).toEqual(nothing);
    // The untouched round ends too soon to compare every frame.
    expect(response(untouched, untouched.slice(26, 29), [frame(0), frame(0), frame(0)])).toEqual(nothing);
  });
  it('ignores a change too faint or too small to see', () => {
    const still = new Uint8Array(10_000), dots = (n: number) => still.map((_, i) => (i < n ? 255 : 0)), least = 10_000 * VISIBLE;
    expect(changed(still, still.map(() => POINT))).toBe(0);
    expect(changed(still, still.map(() => POINT + 1))).toBe(1);
    expect(response([still, still], [still], [dots(least - 1)]).first).toBeNull();
    expect(response([still, still], [still], [dots(least)]).first).toBe(1);
  });
  it('reports the share changed on each frame, whether points turn lighter or darker', () => {
    const dark = new Uint8Array(1000), light = dark.map(() => 100), half = dark.map((_, i) => (i < 500 ? 100 : 0));
    expect(response([light, light, light], [light], [half, dark]).shares).toEqual([0.5, 1]);
    expect(response([dark, dark, dark], [dark], [half, light]).shares).toEqual([0.5, 1]);
    expect(() => changed(new Uint8Array(3), new Uint8Array(4))).toThrow(/different sizes/);
  });
});
