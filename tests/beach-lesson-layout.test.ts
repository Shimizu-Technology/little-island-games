/**
 * BB1.17 with the pinned start button (#402): the "Show me" beach is sized so the whole court shows above the sheet's
 * pinned "I'm ready · let's play" button. The two screen sizes are the program's smallest phone held upright
 * (320 x 568) and a small phone held sideways (667 x 375). The expected sizes are what the web build measured with
 * the sheet open: a 244 x 325 picture upright, and 176 pt of room between the picture's top and the footer sideways.
 */
import { describe, expect, it } from 'vitest';
import { beachFraming, courtToScreen, PADDLE_Y, type BeachMode } from '../src/arcade/games/beach-ball/play/framing';
import { THUMB_Y } from '../src/arcade/games/beach-ball/play/lesson';
import { LESSON_END_PAD, lessonInsets } from '../src/arcade/games/beach-ball/play/lessonLayout';
import { LESSON_MAX_H, LESSON_MIN_H, lessonBox } from '../src/arcade/lessonBox';

const NONE = { top: 0, bottom: 0 };
const UPRIGHT = { width: 320, height: 568, insets: NONE, fontScale: 1 };
const SIDEWAYS = { width: 667, height: 375, insets: NONE, fontScale: 1 };
/** A thumb's touch-point ring reaches this far round the touch (ShowMe.tsx: 0.75 of the 26 pt thumb size). */
const RING = 26 * 0.75;

/** Where the court, both paddle rows and both thumbs' rings fall in a picture of this size. */
function drawn(box: { width: number; height: number }, mode: BeachMode) {
  const f = beachFraming(box.width, box.height, lessonInsets(box.width, box.height), mode);
  const paddles = PADDLE_Y.map(y => courtToScreen(f, 180, y).y);
  const rings = THUMB_Y.map(y => courtToScreen(f, 180, y).y).map(y => ({ top: y - RING, bottom: y + RING }));
  return { court: f.court, paddles, rings };
}

describe('the Show me beach with the start button pinned under it', () => {
  it('keeps the 3:4 picture on a 320 x 568 phone held upright, where it already fits above the button', () => {
    expect(lessonBox(UPRIGHT)).toEqual({ width: 244, height: 325 });
  });

  it('fits the picture into the room left above the button on a 667 x 375 phone held sideways, at full width', () => {
    // Before the fit the picture was 484 x 420, and only its top 176 pt showed above the button: the far end.
    expect(lessonBox(SIDEWAYS)).toEqual({ width: 484, height: 176 });
  });

  it('leaves the button room to grow with larger text, and never gets shorter than its least height', () => {
    expect(lessonBox({ ...SIDEWAYS, fontScale: 2 }).height).toBe(176 - 20);
    // The button's text stops growing at 2x, so the picture does too.
    expect(lessonBox({ ...SIDEWAYS, fontScale: 3 }).height).toBe(176 - 20);
    expect(lessonBox({ ...SIDEWAYS, height: 260 }).height).toBe(LESSON_MIN_H);
  });

  it('takes the safe areas out of the room, and keeps the 420 pt cap on a tall phone', () => {
    expect(lessonBox({ ...SIDEWAYS, insets: { top: 0, bottom: 21 } }).height).toBe(176 - 21);
    expect(lessonBox({ width: 402, height: 874, insets: { top: 59, bottom: 34 }, fontScale: 1 })).toEqual({ width: 326, height: LESSON_MAX_H });
  });

  it('keeps sand at both ends only in a picture wider than it is tall', () => {
    expect(lessonInsets(244, 325)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    expect(lessonInsets(484, 176)).toEqual({ top: LESSON_END_PAD, bottom: LESSON_END_PAD, left: 0, right: 0 });
  });

  for (const mode of ['solo', 'together'] as const) {
    it(`shows the whole ${mode} court, both paddles and both thumbs' rings inside the picture held sideways`, () => {
      const box = lessonBox(SIDEWAYS), d = drawn(box, mode);
      expect(d.court.y).toBeGreaterThanOrEqual(0);
      expect(d.court.y + d.court.height).toBeLessThanOrEqual(box.height);
      expect(d.court.x).toBeGreaterThanOrEqual(0);
      expect(d.court.x + d.court.width).toBeLessThanOrEqual(box.width);
      for (const y of d.paddles) {
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(box.height);
      }
      for (const r of d.rings) {
        expect(r.top).toBeGreaterThanOrEqual(0);
        expect(r.bottom).toBeLessThanOrEqual(box.height);
      }
    });

    it(`shows the whole ${mode} court and both paddles inside the picture held upright`, () => {
      const box = lessonBox(UPRIGHT), d = drawn(box, mode);
      expect(d.court.y).toBeGreaterThanOrEqual(0);
      expect(d.court.y + d.court.height).toBeLessThanOrEqual(box.height);
      for (const y of d.paddles) {
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(box.height);
      }
    });
  }

  it('without the end pads, the child\'s thumb ring would be cut off at the bottom of the sideways picture', () => {
    const box = lessonBox(SIDEWAYS);
    const f = beachFraming(box.width, box.height, { top: 0, bottom: 0, left: 0, right: 0 }, 'solo');
    expect(courtToScreen(f, 180, THUMB_Y[0]).y + RING).toBeGreaterThan(box.height);
  });
});
