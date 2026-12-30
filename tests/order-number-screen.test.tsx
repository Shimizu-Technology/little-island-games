/**
 * order p2.07 (issue #518): Number Stand on screen, and the family build unchanged.
 *
 * - **Switched off for Phase 2.** While `NUMBER_STAND_SHOWN` is false the play entry lists World 1 alone, the game's
 *   worlds are World 1 alone, a Number Stand id plays W1-1 as before, and World 1 credits no skill. With the switch on
 *   (mocked here), the entry lists the eight Number Stand levels and the learning world.
 * - **Show me** plays Number Stand's lesson on the real engine: a 2 and a 3 make 5, with no bounce, and a ribbon.
 * - **Layouts.** On a phone upright, the iPad both ways and the web build at 390 and 1280 pt, at the usual and the largest
 *   text size, the card holds Rio, the target and the total inside it, clear of Back, Pause and the play envelope; the
 *   board draws the target and total marks and a number on each falling fruit, inside the fruit.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { numberLevels, numberOf } from '../src/arcade/games/tall-order/order/number';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { cardLeast, cardSlots, LARGEST_TEXT, overlaps, orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { lessonFor, NUMBER_STAND_LESSON, OrderLessonRound, lessonLength } from '../src/arcade/games/tall-order/play/lesson';
import { orderLessonFraming } from '../src/arcade/games/tall-order/play/lessonLayout';
import { FRUIT_MARK } from '../src/arcade/games/tall-order/play/numberLook';
import { ORDER_VIEWS, viewNamed } from './helpers/order-3d';

const shown = vi.hoisted(() => ({ on: false }));
vi.mock('../src/arcade/games/tall-order/play/switch', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/play/switch')>();
  return { ...actual, get NUMBER_STAND_SHOWN() { return shown.on; } };
});
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));

describe('Number Stand stays off for the family build until Phase 2 opens', () => {
  it('the entry lists World 1 alone, a Number Stand id plays W1-1, and World 1 credits nothing', async () => {
    vi.resetModules();
    shown.on = false;
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    const { tallOrderGame } = await import('../src/arcade/games/tall-order/play/game');
    const { NUMBER_STAND_SHOWN } = await import('../src/arcade/games/tall-order/play/switch');
    expect(NUMBER_STAND_SHOWN).toBe(false);
    expect(orderPlay.levels.map(l => l.id)).toEqual(orderLevels.map(l => l.id));
    expect(tallOrderGame.worlds.map(w => w.id)).toEqual(['w1']);
    expect(orderPlay.level('learn-1').id).toBe('w1-1');
    for (const level of orderLevels) expect(orderPlay.learningSkill(level)).toBeNull();
    // The off list is as it was: this ticket switches nothing on or off.
    const { arcadeOffIds } = await import('../src/arcade/types');
    expect(arcadeOffIds).toEqual(['fruit-splash']);
  });

  it('switched on, the entry lists Number Stand\'s eight levels and its learning world, with its goal, lesson and credit', async () => {
    vi.resetModules();
    shown.on = true;
    try {
      const { orderPlay, NUMBER_GOAL, NUMBER_TEACHING, ORDER_GOAL } = await import('../src/arcade/games/tall-order/play/entry');
      const { tallOrderGame } = await import('../src/arcade/games/tall-order/play/game');
      expect(orderPlay.levels.map(l => l.id)).toEqual([...orderLevels, ...numberLevels].map(l => l.id));
      expect(tallOrderGame.worlds.map(w => [w.id, w.learning ?? false])).toEqual([['w1', false], ['learn', true]]);
      const level = orderPlay.level('learn-3');
      expect(level.id).toBe('learn-3');
      expect(orderPlay.goal!(level, false)).toBe(NUMBER_GOAL);
      expect(orderPlay.goal!(orderLevels[0], false)).toBe(ORDER_GOAL);
      expect(orderPlay.teachingDetail!(true, false, level)).toBe(NUMBER_TEACHING);
      expect(orderPlay.learningSkill(level)?.skill).toBe('num.add-within-10');
    } finally { shown.on = false; vi.resetModules(); }
  });
});

describe('Number Stand\'s Show me lesson', () => {
  it('plays the real engine: a 2 and then a 3 make 5, nothing bounces, and the tower gets its ribbon', () => {
    expect(lessonFor({ world: 'learn' })).toBe(NUMBER_STAND_LESSON);
    const round = new OrderLessonRound(NUMBER_STAND_LESSON);
    expect(round.state.card.need).toBe(5);
    const caught: number[] = [];
    while (round.tick < lessonLength(NUMBER_STAND_LESSON)) {
      const before = round.state;
      round.seek(round.tick + 1);
      const s = round.state;
      if (s.height > before.height) caught.push(s.number!.added);
    }
    const s = round.state;
    expect(caught).toEqual([2, 3]);
    expect(s.orders).toBe(1);
    expect(s.ribbons).toEqual([2]);
    expect(s.number!.bounced).toBe(0);
    expect(s.missed).toBe(0);
    // Every falling fruit the lesson shows carries its own number.
    for (const f of s.fruit) expect(numberOf(s.number!, f.n)).toBeGreaterThan(0);
  });

  it('its picture holds the card with both marks', () => {
    const f = orderLessonFraming(360, 300, 1, NUMBER_STAND_LESSON);
    expect(f.card.x1 - f.card.x0).toBeGreaterThanOrEqual(cardLeast(2));
  });
});

const VIEWS = ['iPhone 15 upright', 'iPad mini upright', 'iPad mini sideways', 'web 390', 'web 1280'];

describe('Number Stand on a phone, the iPad both ways and the web', () => {
  it.each(VIEWS)('%s: the card holds Rio, the target and the total, clear of the controls and the play envelope', label => {
    const v = viewNamed(label);
    for (const fontScale of [1, LARGEST_TEXT]) {
      const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom }, fontScale, false, undefined, 2), slots = cardSlots(2, f.cardText);
      const width = f.card.x1 - f.card.x0, height = f.card.y1 - f.card.y0;
      expect(width).toBeGreaterThanOrEqual(cardLeast(2));
      for (const b of [slots.rio, ...slots.pictures, slots.score]) {
        expect(b.x0).toBeGreaterThanOrEqual(0);
        expect(b.x1).toBeLessThanOrEqual(width + 1e-9);
        expect(b.y1).toBeLessThanOrEqual(height + 1e-9);
      }
      for (const other of [f.back, f.pause, f.envelope]) expect(overlaps(f.card, other), `${label} at ${fontScale}x`).toBe(false);
      // A fruit's mark is big enough to read: at least 20 pt across.
      expect(f.fruit * FRUIT_MARK, label).toBeGreaterThanOrEqual(20);
    }
  });

  it('every view the game is checked in keeps the two-place card', () => {
    for (const v of ORDER_VIEWS) {
      const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, 1, false, undefined, 2);
      expect(f.card.x1 - f.card.x0, v.label).toBeGreaterThanOrEqual(cardLeast(2));
    }
  });
});

let root: TestRenderer.ReactTestRenderer | undefined;
/** The drawn views with this testID (not the components that pass it on). */
const drawn = (id: string) => root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === id);
let frames = new Map<number, FrameRequestCallback>(), nextFrame = 0, now = 1000;
beforeEach(() => {
  frames = new Map();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });
async function run(seconds: number) {
  await act(async () => {
    for (let i = 0; i < Math.round(seconds * 60) + 1; i++) { now += 1000 / 60; const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now); }
  });
}

describe('the board draws Number Stand', () => {
  it.each(VIEWS)('%s: the target and total marks on the card, and a number inside each falling fruit', async label => {
    const v = viewNamed(label);
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    await act(async () => { root = TestRenderer.create(<OrderBoard level={numberLevels[5]} seed={3} helper={false} active width={v.w} height={v.h} overlayInsets={{ top: v.top, bottom: v.bottom }} onResult={() => {}} stage="stand-in"/>); });
    await run(3);
    expect(drawn('order-number-target-mark')).toHaveLength(1);
    expect(drawn('order-number-total-mark')).toHaveLength(1);
    const marks = drawn('order-number-fruit');
    expect(marks.length).toBeGreaterThan(0);
    const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom }, 1, false, undefined, 2);
    for (const m of marks) {
      const mark = m.find(n => typeof n.type === 'string' && n.props.testID === 'order-number-mark');
      expect(mark.props.style.width).toBeLessThanOrEqual(f.fruit);
    }
  });

  it('levels 1-2 drop plain fruit: no numbers on them', async () => {
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    await act(async () => { root = TestRenderer.create(<OrderBoard level={numberLevels[0]} seed={3} helper={false} active width={390} height={844} onResult={() => {}} stage="stand-in"/>); });
    await run(3);
    expect(drawn('order-number-fruit')).toHaveLength(0);
    expect(drawn('order-number-target-mark')).toHaveLength(1);
  });
});
