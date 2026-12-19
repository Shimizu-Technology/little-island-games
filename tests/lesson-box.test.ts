/**
 * The shared size of every 3D "Show me" picture (arcade/lessonBox.ts). tests/beach-lesson-layout.test.ts pins the
 * sizes measured in the web build for the tall picture; this covers the wide one, and the rule both follow.
 */
import { describe, expect, it } from 'vitest';
import { LESSON_MIN_H, lessonBox, lessonThumbScale, TALL_LESSON, WIDE_LESSON } from '../src/arcade/lessonBox';

const NONE = { top: 0, bottom: 0 };

describe('the Show me picture', () => {
  it('keeps the size it had before wherever the screen has room', () => {
    for (const shape of [TALL_LESSON, WIDE_LESSON]) {
      for (const [width, height] of [[320, 568], [375, 667], [402, 874], [744, 1133], [1133, 744]] as const) {
        const box = lessonBox({ width, height, insets: NONE, fontScale: 1 }, shape);
        expect(box.height, `${width}x${height}`).toBe(Math.floor(Math.min(shape.maxHeight, box.width / shape.aspect)));
      }
    }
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
