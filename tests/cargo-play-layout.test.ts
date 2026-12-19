/**
 * CC1.06 review fixes SF1 and SF2: the board's own pieces stay inside the frame on every phone and
 * tablet shape. The first-bundle hint and Free Play's Finish are never cut off by the bottom edge
 * (compact phones in portrait, phones in landscape), and the bundles in the Deck and Next cards fit
 * their cards whatever two (levels) or three (Free Play) bundles come next.
 */
import { describe, expect, it } from 'vitest';
import { bundles } from '../src/arcade/games/canoe-cargo/cargo/bundles';
import { harborFraming, type HarborFraming, type Rect } from '../src/arcade/games/canoe-cargo/three/view';
import { cardContent, cardLayout, cardSlot, EDGE, FINISH_H, finishPlace, HINT_ROOM, hintPlace, miniCell, nextCell } from '../src/arcade/games/canoe-cargo/play/layout';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
/** The review's compact phones first, then the framing test's sizes. */
const SIZES = [[375, 647], [375, 623], [390, 797], [430, 885], [744, 1113], [1133, 724], [844, 369], [667, 375]] as const;
const frames = (mode: 'normal' | 'endless') => SIZES.map(([w, h]) => harborFraming(w, h, NO_INSETS, 48, false, mode));
const name = (f: HarborFraming) => `${f.width}x${f.height} ${f.mode}`;
const bottomOf = (r: Rect) => r.y + r.height;
/** Every ordered choice of `n` bundles, repeats included (a bag can deal the same shape twice across bags). */
function choices(n: number): number[][] {
  if (n === 0) return [[]];
  return choices(n - 1).flatMap((rest) => bundles.map((_, i) => [i, ...rest]));
}
const pieces = (ids: number[]) => ids.map((bundle) => ({ bundle }));

describe('the first-bundle hint (SF1)', () => {
  it('sits wholly inside the frame, under the hold where there is room and inside its bottom edge where not', () => {
    for (const f of [...frames('normal'), ...frames('endless')]) {
      const hint = hintPlace(f), below = f.hold.y + f.hold.height;
      expect(hint.left, name(f)).toBeGreaterThanOrEqual(0);
      expect(hint.left + hint.width, name(f)).toBeLessThanOrEqual(f.width);
      if (hint.top !== undefined) {
        // Held sideways, or beside Finish, its box is checked against everything round it in tests/cargo-on-screen.test.tsx.
        if (f.orientation === 'landscape' || hint.width < f.width / 1.5) continue;
        expect(hint.top, name(f)).toBeGreaterThanOrEqual(below);
        expect(hint.top + HINT_ROOM, name(f)).toBeLessThanOrEqual(f.height - EDGE);
      } else {
        // Anchored by its bottom inside the hold, so a pill of any height grows upward, never off screen.
        const bottomEdge = f.height - hint.bottom!;
        expect(bottomEdge, name(f)).toBeLessThanOrEqual(below);
        expect(bottomEdge - HINT_ROOM, name(f)).toBeGreaterThanOrEqual(f.hold.y);
        expect(hint.left, name(f)).toBeGreaterThanOrEqual(f.hold.x);
        expect(hint.left + hint.width, name(f)).toBeLessThanOrEqual(f.hold.x + f.hold.width);
      }
    }
  });

  it('moves beside the hold on phones turned sideways, where the old place left under 10 pt', () => {
    for (const f of frames('normal').filter((x) => x.orientation === 'landscape' && x.height < 450)) {
      expect(f.height - (f.hold.y + f.hold.height), name(f)).toBeLessThan(EDGE + HINT_ROOM);
      expect(hintPlace(f).left + hintPlace(f).width, name(f)).toBeLessThanOrEqual(f.hold.x);
    }
  });
});

describe('Free Play\'s Finish (SF1)', () => {
  it('stays inside the frame and in the thumb zone in portrait, clear of the hint, and uses the right dock in landscape', () => {
    for (const f of frames('endless')) {
      const finish = finishPlace(f)!;
      expect(finish.y, name(f)).toBeGreaterThanOrEqual(0);
      expect(bottomOf(finish), name(f)).toBeLessThanOrEqual(f.height);
      if (f.orientation === 'landscape') {
        expect(finish).toEqual(f.items.find((i) => i.id === 'finish')!.rect);
        continue;
      }
      expect(finish.height).toBe(FINISH_H);
      expect(finish.y, name(f)).toBeGreaterThanOrEqual(f.hold.y + f.hold.height);
      const hint = hintPlace(f);
      if (hint.top !== undefined && hint.left < finish.x + finish.width) expect(finish.y, name(f)).toBeGreaterThanOrEqual(hint.top + HINT_ROOM);
    }
    // The review's two compact phones: the old place ran 9.6 and 12.4 pt off the bottom.
    for (const [w, h] of [[375, 647], [375, 623]]) {
      const f = harborFraming(w, h, NO_INSETS, 48, false, 'endless'), below = f.hold.y + f.hold.height;
      expect(below + 40 + FINISH_H, name(f)).toBeGreaterThan(h);
      expect(bottomOf(finishPlace(f)!)).toBeLessThanOrEqual(h);
    }
  });

  it('has no Finish in a level', () => {
    for (const f of frames('normal')) expect(finishPlace(f)).toBeNull();
  });
});

describe('the Next and Deck cards (SF2)', () => {
  it('fits any two bundles in a level\'s Next card and any three in Free Play\'s, on every shape', () => {
    for (const [mode, n] of [['normal', 2], ['endless', 3]] as const) {
      for (const f of frames(mode)) {
        const rect = f.items.find((i) => i.id === 'next')!.rect, slot = cardSlot(rect);
        const max = nextCell(f, n);
        for (const ids of choices(n)) {
          const fit = cardLayout(rect, pieces(ids), max), size = cardContent(pieces(ids), fit);
          expect(size.width, `${name(f)} ${ids}`).toBeLessThanOrEqual(slot.width + 1e-9);
          expect(size.height, `${name(f)} ${ids}`).toBeLessThanOrEqual(slot.height + 1e-9);
          expect(fit.cell).toBeLessThanOrEqual(max);
          // Fitting shrinks a crate to 7.5 pt at the least; smaller is only the compact size a sideways phone already gives.
          expect(fit.cell, `${name(f)} ${ids}`).toBeGreaterThanOrEqual(Math.min(max, 7.5) - 0.02);
        }
      }
    }
  });

  it('keeps the review\'s overflowing pairs inside the card by stacking them in narrow portrait cards', () => {
    const mast = bundles.findIndex((b) => b.id === 'canoe-mast'), plank = bundles.findIndex((b) => b.id === 'bamboo-plank');
    for (const [w, h] of [[390, 797], [375, 647], [375, 623]]) {
      const f = harborFraming(w, h, NO_INSETS, 48, false, 'normal'), rect = f.items.find((i) => i.id === 'next')!.rect;
      // Side by side at full size these were 10 to 28 pt wider than the card.
      expect(7 * miniCell(f) + 6, name(f)).toBeGreaterThan(cardSlot(rect).width);
      const fit = cardLayout(rect, pieces([mast, plank]), miniCell(f));
      expect(fit.direction, name(f)).toBe('column');
      expect(cardContent(pieces([mast, plank]), fit).width).toBeLessThanOrEqual(cardSlot(rect).width);
    }
  });

  it('fits every bundle tucked into the Deck card', () => {
    for (const f of [...frames('normal'), ...frames('endless')]) {
      const rect = f.items.find((i) => i.id === 'deck')!.rect, slot = cardSlot(rect);
      for (let b = 0; b < bundles.length; b++) {
        const size = cardContent(pieces([b]), cardLayout(rect, pieces([b]), miniCell(f)));
        expect(size.width, `${name(f)} ${b}`).toBeLessThanOrEqual(slot.width + 1e-9);
        expect(size.height, `${name(f)} ${b}`).toBeLessThanOrEqual(slot.height + 1e-9);
      }
    }
  });
});
