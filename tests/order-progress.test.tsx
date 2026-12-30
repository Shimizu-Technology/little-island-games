/**
 * order p1.27c: the round's progress picture (play/progress.ts, PicnicPath.tsx) and the card's clear Score
 * (play/cardHud.ts, Board.tsx `OrderCard`).
 *
 * - **Never backwards.** Across whole World 1 rounds played by the bot on the real engine, with Helper switched on and
 *   off mid-round, a pause and resume, and a restore from a saved copy, the Islander's place never goes back.
 * - **The blanket is the end.** The Islander is short of the blanket on every frame while the round plays, and on it
 *   the frame the last fruit lands and the round ends.
 * - **World rounds only.** Free Play and Number Stand show no picture.
 * - **Spoken, never announced.** The picture has its own VoiceOver label in words, and no live region.
 * - **Gives way first.** At the largest text size, on a card with no room, the picture hides; the order's pictures stay.
 * - **Score.** The word "Score" over a larger number, at the card's far end from Rio; at the largest text the number
 *   alone, still read as "Score N".
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBot, reach, sightOf, type Sight } from '../src/arcade/games/tall-order/order/bot';
import { createOrder, orderStep, validateOrder, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { lateSight } from '../src/arcade/games/tall-order/order/prove';
import { TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { BEFORE_BLANKET, progressLabel, progressShown, roundProgress, walkedAfter, WALK_ON_CLOCK } from '../src/arcade/games/tall-order/play/progress';
import { cardHud, HUD, hudSizes, SCORE_WORD, wordWidth } from '../src/arcade/games/tall-order/play/cardHud';
import { walkerX } from '../src/arcade/games/tall-order/play/PicnicPath';
import { CARD, cardSlots, orderFraming, overlaps, type Box, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import type { CardPart } from '../src/arcade/games/tall-order/order/orders';

const win = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ ...win }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));

const { OrderCard, OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(() => { vi.unstubAllGlobals(); win.fontScale = 1; });

const W1_1 = orderLevels[0], FRAME = 4 / TICKS_PER_SECOND;
const LARGEST = 3.12;

type Twist = { helperAt?: number[]; pauseAt?: number; restoreAt?: number };
/** One whole round on the real engine, steered by the bot, with each frame's state handed to `see`. */
function playRound(level = W1_1, seed = W1_1.seeds[0], helper = false, twist: Twist = {}, see: (s: OrderState, before: OrderState) => void = () => {}) {
  const bot = createBot();
  let s = createOrder(level, seed, helper), finger = s.tray.x;
  s = orderStep(s, { type: 'down', id: 1, x: finger }, 0);
  const sights: Sight[] = [], toggles = [...(twist.helperAt ?? [])];
  let paused = false, restored = false;
  for (let frame = 0; s.phase === 'play'; frame++) {
    if (frame > 200 * 60) throw new Error('the round never ended');
    const seconds = s.tick / TICKS_PER_SECOND, before = s;
    if (toggles.length && seconds >= toggles[0]) { toggles.shift(); s = orderStep(s, { type: 'helper', on: !s.helper }, 0); }
    if (twist.pauseAt !== undefined && !paused && seconds >= twist.pauseAt) {
      paused = true;
      s = orderStep(s, { type: 'pause' }, 0);
      // Held for a while: nothing moves.
      for (let i = 0; i < 30; i++) { s = orderStep(s, { type: 'tick' }, FRAME); see(s, before); }
      s = orderStep(s, { type: 'resume' }, 0);
      s = orderStep(s, { type: 'tap' }, 0);
      s = orderStep(s, { type: 'down', id: 1, x: finger }, 0);
    }
    if (twist.restoreAt !== undefined && !restored && seconds >= twist.restoreAt) {
      restored = true;
      const copy = JSON.parse(JSON.stringify(s));
      expect(validateOrder(copy)).toBe(true);
      s = copy;
    }
    sights.push(sightOf(s));
    finger = reach(finger, bot.aim(lateSight(sights, s), finger));
    s = orderStep(s, { type: 'move', id: 1, x: finger }, 0);
    s = orderStep(s, { type: 'tick' }, FRAME);
    see(s, before);
  }
  return s;
}

describe('the picnic path never moves backwards', () => {
  const cases: [string, boolean, Twist][] = [
    ['a whole round, Helper off', false, {}],
    ['a whole round, Helper on', true, {}],
    ['Helper switched on and off mid-round', false, { helperAt: [20, 45, 70, 86] }],
    ['Helper switched off and on mid-round', true, { helperAt: [30, 60, 88] }],
    ['paused and resumed', false, { pauseAt: 40 }],
    ['paused and resumed after the window closes', true, { pauseAt: 90.5 }],
    ['restored from a saved copy', false, { restoreAt: 50 }],
    ['restored after the window closes', false, { restoreAt: 90.2 }],
  ];
  for (const [name, helper, twist] of cases) it(name, () => {
    for (const seed of W1_1.seeds.slice(0, 2)) {
      let last = roundProgress(createOrder(W1_1, seed, helper))!, frames = 0;
      expect(last).toBe(0);
      playRound(W1_1, seed, helper, twist, s => {
        const p = roundProgress(s)!;
        expect(p, `${name}, seed ${seed}, tick ${s.tick}`).toBeGreaterThanOrEqual(last);
        last = p;
        frames++;
      });
      expect(last).toBe(1);
      expect(frames).toBeGreaterThan(1000);
    }
  });

  it('walks the first part by the plan clock and the rest as the last fruit come down', () => {
    const seen = new Set<string>();
    playRound(W1_1, W1_1.seeds[0], false, {}, s => {
      const p = roundProgress(s)!;
      if (s.phase === 'play' && !s.plan!.closed) { expect(p).toBeLessThanOrEqual(WALK_ON_CLOCK); seen.add('clock'); }
      if (s.phase === 'play' && s.plan!.closed) { expect(p).toBeGreaterThanOrEqual(WALK_ON_CLOCK); expect(p).toBeLessThanOrEqual(BEFORE_BLANKET); seen.add('last'); }
    });
    expect([...seen].sort()).toEqual(['clock', 'last']);
  });

  it('walkedAfter keeps the furthest place reached', () => {
    const s = createOrder(W1_1, W1_1.seeds[0], false);
    expect(walkedAfter(null, s)).toBe(0);
    expect(walkedAfter(0.5, s)).toBe(0.5);
    expect(walkedAfter(0.5, { ...s, level: 'endless' })).toBeNull();
  });
});

describe('the Islander reaches the blanket exactly as the last fruit lands', () => {
  for (const helper of [false, true]) it(`Helper ${helper ? 'on' : 'off'}`, () => {
    for (const level of [orderLevels[0], orderLevels[3], orderLevels[7]]) {
      let ends = 0;
      playRound(level, level.seeds[0], helper, {}, (s, before) => {
        const p = roundProgress(s)!;
        if (s.phase === 'play') expect(p, `${level.id} tick ${s.tick}`).toBeLessThan(1);
        else {
          // The frame the round ends: the window had closed and fruit were still falling, and now none are.
          expect(p).toBe(1);
          expect(before.phase).toBe('play');
          expect(before.fruit.length).toBeGreaterThan(0);
          expect(s.fruit).toEqual([]);
          expect(s.outcomes.length).toBe(s.drops);
          ends++;
        }
      });
      expect(ends).toBe(1);
    }
  });

  it('the picture puts the Islander on the blanket at 1, and short of it before', () => {
    const w = 110;
    expect(walkerX(w, 0)).toBeLessThan(walkerX(w, 0.5));
    expect(walkerX(w, BEFORE_BLANKET)).toBeLessThan(walkerX(w, 1));
    expect(walkerX(w, 1)).toBeCloseTo(w - 2 - 12, 9);
  });
});

describe('world rounds only', () => {
  it('is absent in Free Play and Number Stand, at every moment of their rounds', () => {
    const free = createOrder('endless', 1, false);
    expect(roundProgress(free)).toBeNull();
    let s = free;
    for (let i = 0; i < 2000; i++) { s = orderStep(s, { type: 'tick' }, FRAME); expect(roundProgress(s)).toBeNull(); }
    // Number Stand is the learning world; it has no clock (spec-tall-order L63).
    const w1 = createOrder(W1_1, W1_1.seeds[0], false);
    expect(roundProgress({ ...w1, level: 'learn-1' })).toBeNull();
    expect(progressShown('learn-3')).toBe(false);
    expect(progressShown('endless')).toBe(false);
    for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) expect(progressShown(`${w}-1` as never)).toBe(true);
  });

  it('the board draws no picture in Free Play, and draws one in World 1, on an iPad card with room for it', async () => {
    const draw = async (level: typeof W1_1 | 'endless') => {
      let root: TestRenderer.ReactTestRenderer;
      await act(async () => { root = TestRenderer.create(<OrderBoard level={level} seed={W1_1.seeds[0]} helper={false} active={false} width={820} height={1180} onResult={() => {}} stage="stand-in"/>); });
      const found = root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'order-progress');
      await act(async () => root!.unmount());
      return found.length;
    };
    expect(await draw('endless')).toBe(0);
    expect(await draw(W1_1)).toBe(1);
  });
});

const host = (n: ReactTestInstance) => typeof n.type === 'string';
const boxOf = (n: ReactTestInstance): Box => { const s = n.props.style; return { x0: s.left, y0: s.top, x1: s.left + s.width, y1: s.top + s.height }; };
const ONE: CardPart[] = [{ kind: 'lime', got: 0, need: 2 }];
const TWO: CardPart[] = [{ kind: 'starfruit', got: 1, need: 3 }, { kind: 'breadfruit', got: 0, need: 3 }];
async function drawCard(frame: OrderFraming, parts: CardPart[], score: number, progress: number | null) {
  let root: TestRenderer.ReactTestRenderer;
  await act(async () => { root = TestRenderer.create(<OrderCard frame={frame} parts={parts} score={score} rio={{ cheering: false, lift: 0 }} progress={progress}/>); });
  return root!.root;
}

describe('VoiceOver', () => {
  it('reads the picture by its own label, in words, and never announces it', async () => {
    const f = orderFraming(390, 844, { top: 47, bottom: 34 }, 1, false);
    for (const p of [0, 0.2, 0.5, 0.7, 0.9, 1]) {
      const card = await drawCard(f, ONE, 12, p), [pic] = card.findAll(n => host(n) && n.props.testID === 'order-progress');
      expect(pic.props.accessible).toBe(true);
      expect(pic.props.accessibilityLabel).toBe(progressLabel(p));
      expect(pic.props.accessibilityLabel).toMatch(/^Picnic path, [a-z ]+$/);
      // Nothing on the card is a live region, so nothing is announced as the Islander walks.
      expect(card.findAll(n => host(n) && n.props.accessibilityLiveRegion !== undefined)).toEqual([]);
      expect(card.findAll(n => host(n) && n.props.accessibilityLiveRegion !== undefined && n.props.testID?.startsWith('order-path'))).toEqual([]);
    }
    expect(progressLabel(0.5)).toBe('Picnic path, about halfway');
    expect(progressLabel(1)).toBe('Picnic path, at the picnic');
  });
});

describe('at the largest text size', () => {
  it('the picture hides before the order\'s pictures do, and never covers them', async () => {
    let hidden = 0;
    for (const [w, h, top] of [[320, 800, 0], [375, 667, 20], [390, 844, 47], [820, 1180, 24], [1180, 820, 24]] as const) for (const s of [1, 1.5, 2, LARGEST]) {
      const f = orderFraming(w, h, { top, bottom: 0 }, s, false), card = await drawCard(f, ONE, 99, 0.5), tag = `${w}×${h} at ${s}x`;
      const pictures = card.findAll(n => host(n) && n.props.testID === 'order-card-picture');
      expect(pictures, tag).toHaveLength(1);
      expect(boxOf(pictures[0]), tag).toEqual(cardSlots(1, f.cardText).pictures[0]);
      const path = card.findAll(n => host(n) && n.props.testID === 'order-progress');
      if (!path.length) { hidden++; continue; }
      const b = boxOf(path[0]), cw = f.card.x1 - f.card.x0, ch = f.card.y1 - f.card.y0;
      expect(b.x1 - b.x0, tag).toBeGreaterThanOrEqual(HUD.pathLeast);
      for (const q of [...pictures, ...card.findAll(n => host(n) && ['order-card-count', 'order-card-rio', 'order-card-score', 'order-card-score-word'].includes(n.props.testID))]) expect(overlaps(b, boxOf(q)), `${tag} ${q.props.testID}`).toBe(false);
      expect(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= cw && b.y1 <= ch, tag).toBe(true);
    }
    // The 320 pt web view's level card (188 pt) has no room for the path once the text is at its largest.
    expect(hidden).toBeGreaterThan(0);
    const narrow = orderFraming(320, 800, { top: 0, bottom: 0 }, LARGEST, false);
    expect(cardHud(narrow.card.x1 - narrow.card.x0, narrow.card.y1 - narrow.card.y0, 1, narrow.cardText, 9, true).path).toBeNull();
    expect(cardHud(narrow.card.x1 - narrow.card.x0, narrow.card.y1 - narrow.card.y0, 1, 1, 9, true).path).not.toBeNull();
  });
});

describe('the Score', () => {
  it('shows its word over a larger number at the card\'s far end from Rio, read as "Score N"', async () => {
    const f = orderFraming(390, 844, { top: 47, bottom: 34 }, 1, false), card = await drawCard(f, ONE, 16, 0.3);
    const [word] = card.findAll(n => host(n) && n.props.testID === 'order-card-score-word'), [num] = card.findAll(n => host(n) && n.props.testID === 'order-card-score');
    expect(word.children.join('')).toBe(SCORE_WORD);
    expect(num.children.join('')).toBe('16');
    expect(num.props.style.fontSize).toBeGreaterThan(word.props.style.fontSize);
    expect(num.props.style.fontSize).toBeGreaterThan(12);
    expect(num.props.accessibilityLabel).toBe('Score 16');
    expect(word.props.accessible).toBe(false);
    // Set apart from Rio: at the other end of the card, past the order and a thin line.
    const rio = boxOf(card.findByProps({ testID: 'order-card-rio' })), rule = boxOf(card.findByProps({ testID: 'order-card-rule' })), path = boxOf(card.findByProps({ testID: 'order-progress' }));
    const cw = f.card.x1 - f.card.x0;
    expect(boxOf(num).x1).toBeCloseTo(cw - CARD.pad, 9);
    expect(boxOf(word).x0).toBeGreaterThan(rule.x1);
    expect(rule.x0).toBeGreaterThan(path.x1);
    expect(boxOf(num).x0 - rio.x1).toBeGreaterThan(cw / 2);
    // The word sits over the number, both inside the card.
    expect(boxOf(word).y1).toBeLessThanOrEqual(boxOf(num).y0 + 1e-9);
    expect(boxOf(num).y1).toBeLessThanOrEqual(f.card.y1 - f.card.y0);
  });

  it('at the largest text shows the number alone, still read as "Score N", on every card', async () => {
    for (const [w, h, top] of [[320, 800, 0], [375, 667, 20], [390, 844, 47], [820, 1180, 24]] as const) for (const [parts, free] of [[ONE, false], [TWO, true]] as const) {
      win.fontScale = LARGEST;
      const f = orderFraming(w, h, { top, bottom: 0 }, LARGEST, free), card = await drawCard(f, [...parts], 128, free ? null : 0.5), tag = `${w}×${h} ${free ? 'Free Play' : 'level'}`;
      expect(card.findAll(n => host(n) && n.props.testID === 'order-card-score-word'), tag).toEqual([]);
      const [num] = card.findAll(n => host(n) && n.props.testID === 'order-card-score');
      expect(num.children.join(''), tag).toBe('128');
      expect(num.props.accessibilityLabel, tag).toBe('Score 128');
      expect(num.props.allowFontScaling, tag).toBe(false);
      for (const q of card.findAll(n => host(n) && ['order-card-picture', 'order-card-count', 'order-card-rio'].includes(n.props.testID))) expect(overlaps(boxOf(num), boxOf(q)), `${tag} ${q.props.testID}`).toBe(false);
    }
  });

  it('keeps its word at text sizes under the largest wherever the card has room, and its column never shrinks the path as the score grows', () => {
    for (const s of [1, 1.3, 1.6]) {
      const hud = cardHud(258, 66 + 15 * (s - 1), 1, s, 7, true);
      expect(hud.score.word, `${s}x`).toBe(hudSizes(s).word);
      expect(hud.score.box.x1 - hud.score.box.x0).toBeGreaterThanOrEqual(wordWidth(hudSizes(s).word) - 1e-9);
      expect(cardHud(258, 66, 1, s, 99, true).path).toEqual(cardHud(258, 66, 1, s, 7, true).path);
    }
    // Free Play's two pictures on the narrowest card at 1.5x: the number moves under Rio, as before, still spoken as "Score N".
    expect(cardHud(146, 81, 2, 2, 12, false).score.place).toBe('under-rio');
  });
});
