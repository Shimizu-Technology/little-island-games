/**
 * BB1.17 with the pinned start button (#402): the "Show me" beach is sized so the whole court shows above the sheet's
 * pinned "I'm ready · let's play" button. The two screen sizes are the program's smallest phone held upright
 * (320 x 568) and a small phone held sideways (667 x 375). The expected sizes are what the web build measured with
 * the sheet open: a 244 x 325 picture upright, and 176 pt of room between the picture's top and the footer sideways.
 *
 * BB1.23 (issue #291): Counting Coast's lesson also draws the board's scores, its "Count +2" or "Count +5" and its "+2" or
 * "+5". They are read here for every moment of all four lessons, at those two sizes, a tall phone's, an iPad's and a split iPad window's.
 */
import { describe, expect, it } from 'vitest';
import { beachFraming, clearOfBall, courtToScreen, PADDLE_Y, rectsOverlap, type BeachMode, type Rect } from '../src/arcade/games/beach-ball/play/framing';
import { drawnHud } from '../src/arcade/games/beach-ball/play/hudView';
import { BeachLessonRound, lessonFor, THUMB_Y } from '../src/arcade/games/beach-ball/play/lesson';
import { LESSON_END_PAD, LESSON_POP, lessonFraming, lessonInsets, lessonPop } from '../src/arcade/games/beach-ball/play/lessonLayout';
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

describe("Counting Coast's scores, its \"Count +2\" or \"Count +5\" and its \"+2\" or \"+5\" all fit in the picture", () => {
  const SCREENS = {
    'a 320 x 568 phone held upright': UPRIGHT,
    'a 667 x 375 phone held sideways': SIDEWAYS,
    'a 402 x 874 phone held upright': { width: 402, height: 874, insets: { top: 59, bottom: 34 }, fontScale: 1 },
    // This window's two-player picture is only a little wider than it is tall, at 431 x 420.
    'a 507 x 1024 window on a split iPad': { width: 507, height: 1024, insets: { top: 24, bottom: 20 }, fontScale: 1 },
    'an 820 x 1180 iPad': { width: 820, height: 1180, insets: { top: 24, bottom: 20 }, fontScale: 1 },
  };
  const inside = (r: Rect, box: { width: number; height: number }) => r.x >= 0 && r.y >= 0 && r.x + r.width <= box.width && r.y + r.height <= box.height;

  for (const [name, screen] of Object.entries(SCREENS)) for (const mode of ['solo', 'together'] as const) for (const countBy of [2, 5] as const) {
    it(`${mode}, by ${countBy}, on ${name}: everything is whole, readable, apart from the rest and never over a live ball`, () => {
      const box = lessonBox(screen), framing = lessonFraming(beachFraming(box.width, box.height, lessonInsets(box.width, box.height), mode));
      const { scores, count } = framing.hud, words = [scores.seat0, scores.seat1, count];
      // Each stands whole in the picture and clear of the others and of the whole court.
      words.forEach((r, i) => {
        expect(inside(r, box), `${i}`).toBe(true);
        expect(rectsOverlap(r, framing.court), `${i}`).toBe(false);
        for (const other of words.slice(i + 1)) expect(rectsOverlap(r, other), `${i}`).toBe(false);
      });
      // The "Count +2" or "Count +5" line has the room for text of at least 11 pt, along its line and across it.
      const [along, across] = count.rotation === 90 ? [count.height, count.width] : [count.width, count.height];
      expect(along).toBeGreaterThanOrEqual(80);
      expect(across).toBeGreaterThanOrEqual(18);
      const round = new BeachLessonRound(lessonFor(countBy, mode === 'together'));
      let pops = 0;
      while (!round.done) {
        round.advance(1 / 60);
        const s = round.state;
        for (const pop of drawnHud(s, framing).pops.map(p => lessonPop(framing, p))) {
          pops++;
          expect(pop.place.rotation).toBe(0);
          expect(pop.place.width).toBeGreaterThanOrEqual(LESSON_POP.width);
          expect(pop.place.height).toBeGreaterThanOrEqual(LESSON_POP.height);
          expect(inside(pop.place, box)).toBe(true);
          for (const r of words) expect(rectsOverlap(pop.place, r)).toBe(false);
          for (const b of s.balls.filter(b => b.wait === 0)) expect(clearOfBall(framing, pop.place, b)).toBe(true);
        }
      }
      expect(pops).toBeGreaterThan(40);
    });
  }

  for (const countBy of [2, 5] as const) it(`together, by ${countBy}: the "+${countBy}" stays clear of the score rail in a short upright picture`, () => {
    // Large insets and the largest text leave a picture so short that the pop's own place would reach into the rail.
    const box = lessonBox({ width: 320, height: 568, insets: { top: 40, bottom: 20 }, fontScale: 2 });
    expect(box).toEqual({ width: 244, height: 276 });
    const framing = lessonFraming(beachFraming(box.width, box.height, lessonInsets(box.width, box.height), 'together')), rail = framing.hud.rail!;
    expect(framing.layout).toBe('end-pad');
    const round = new BeachLessonRound(lessonFor(countBy, true));
    let pops = 0;
    while (!round.done) {
      round.advance(1 / 60);
      for (const pop of drawnHud(round.state, framing).pops) {
        pops++;
        expect(pop.place.x + pop.place.width / 2 + LESSON_POP.width / 2).toBeGreaterThan(rail.x);
        const { place } = lessonPop(framing, pop);
        expect(inside(place, box)).toBe(true);
        expect(rail.x - (place.x + place.width)).toBeGreaterThanOrEqual(3.99);
        for (const b of round.state.balls.filter(b => b.wait === 0)) expect(clearOfBall(framing, place, b)).toBe(true);
      }
    }
    expect(pops).toBeGreaterThan(40);
  });

  it('a "+2" on the side where the scores stand goes to the other side of a wide picture\'s court', () => {
    const box = lessonBox(SIDEWAYS), framing = lessonFraming(beachFraming(box.width, box.height, lessonInsets(box.width, box.height), 'solo'));
    const pop = { id: '0-1', value: 2, scorer: 0 as const, opacity: 1, scale: 1 };
    const place = (x: number) => lessonPop(framing, { ...pop, place: { ...courtToScreen(framing, x, 24), width: 17, height: 9, rotation: 0 as const } }).place;
    expect(place(300).x).toBeGreaterThan(framing.court.x + framing.court.width);
    const moved = place(20);
    for (const r of [framing.hud.scores.seat0, framing.hud.scores.seat1, framing.hud.count]) expect(rectsOverlap(moved, r)).toBe(false);
  });
});
