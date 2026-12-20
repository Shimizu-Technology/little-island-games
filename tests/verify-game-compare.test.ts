import { describe, expect, it } from 'vitest';
import { align, changed, POINT, response, VISIBLE } from '../scripts/verify-game/compare.mjs';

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
    expect(align(untouched, shifted)).toBe(3);
    expect(response(untouched, shifted, after).first).toBe(2);
  });
  it('says so when the rounds never matched, instead of reporting a quick answer', () => {
    expect(response(untouched, [frame(900), frame(905)], [frame(0)])).toEqual({ aligned: false, first: null, shares: [] });
  });
  it('ignores a change too faint or too small to see', () => {
    const still = new Uint8Array(10_000), dots = (n: number) => still.map((_, i) => (i < n ? 255 : 0)), least = 10_000 * VISIBLE;
    expect(changed(still, still.map(() => POINT))).toBe(0);
    expect(changed(still, still.map(() => POINT + 1))).toBe(1);
    expect(response([still, still], [still], [dots(least - 1)]).first).toBeNull();
    expect(response([still, still], [still], [dots(least)]).first).toBe(1);
  });
  it('never compares past the end of the untouched round, or pictures of two sizes', () => {
    expect(response(untouched, untouched.slice(26, 29), [frame(0), frame(0), frame(0)]).shares).toHaveLength(1);
    expect(() => changed(new Uint8Array(3), new Uint8Array(4))).toThrow(/different sizes/);
  });
});
