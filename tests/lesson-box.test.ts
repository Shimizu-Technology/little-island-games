/**
 * The shared size of every 3D "Show me" picture (arcade/lessonBox.ts). tests/beach-lesson-layout.test.ts pins the
 * sizes measured in the web build for the tall picture; this covers the wide one, and the rule both follow.
 */
import { describe, expect, it } from 'vitest';
import { LESSON_MIN_H, lessonBox, lessonThumbScale, TALL_LESSON, WIDE_LESSON } from '../src/arcade/lessonBox';

const NONE = { top: 0, bottom: 0 };

describe('the Show me picture', () => {
  it('keeps the size it had before wherever the screen has room', () => {
    // Width, then the 3:4 picture's height (at most 420), then the 4:3 one's (at most 360).
    for (const [width, height, w, tall, wide] of [
      [320, 568, 244, 325, 183], [375, 667, 299, 398, 224], [402, 874, 326, 420, 244], [507, 744, 431, 420, 323], [744, 1133, 484, 420, 360], [1133, 744, 484, 420, 360],
    ] as const) {
      const screen = { width, height, insets: NONE, fontScale: 1 };
      expect(lessonBox(screen, TALL_LESSON), `${width}x${height}`).toEqual({ width: w, height: tall });
      expect(lessonBox(screen, WIDE_LESSON), `${width}x${height}`).toEqual({ width: w, height: wide });
    }
  });

  it('leaves room for a start button on two lines: a narrow phone at the largest text', () => {
    const phone = { width: 320, height: 568, insets: { top: 20, bottom: 0 } };
    expect(lessonBox({ ...phone, fontScale: 1 }).height).toBe(325);
    // One line would leave 342 pt, so the picture would keep its 325; the second line takes 40 of them.
    expect(lessonBox({ ...phone, fontScale: 2 }).height).toBe(342 - 40);
    expect(lessonBox({ ...phone, fontScale: 3 }).height).toBe(342 - 40);
  });

  it('gives both shapes the same room on a phone held sideways', () => {
    const sideways = { width: 667, height: 375, insets: NONE, fontScale: 1 };
    expect(lessonBox(sideways, WIDE_LESSON)).toEqual({ width: 484, height: 176 });
    expect(lessonBox(sideways, TALL_LESSON)).toEqual({ width: 484, height: 176 });
    expect(lessonBox({ ...sideways, height: 200 }, WIDE_LESSON).height).toBe(LESSON_MIN_H);
  });

  it('draws a lesson thumb full size on every upright phone, and smaller with the scene in a short picture', () => {
    for (const height of [325, 398, 420]) expect(lessonThumbScale(height)).toBe(1);
    expect(lessonThumbScale(176)).toBeCloseTo(0.54, 2);
  });
});
