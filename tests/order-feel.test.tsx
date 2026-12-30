/**
 * order p1.11 (issue #507): Tall Order's catch feel and Reduce Motion on the board (spec-tall-order L116, L135, L182,
 * L186, L189). The issue's numbers are written out: the settle bounce is at most 0.01 H over 0.17 s, a catch shows "+1",
 * an unneeded fruit shows "−2" (none with Helper on), a catch gives a light tap and a finished order a vibration, and
 * misses and bounces give none. Reduce Motion drops the settle bounce, the "+1"'s motion and the vibration, as in every
 * arcade game, and the 3, 2, 1 count changes number without moving.
 *
 * The board runs the real engine on the arcade's loop; a test may change the state a step returns (`script`), so a
 * catch, a finished order, a miss or a bounce happens on the frame it wants.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Feel } from '../src/components/feel';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import type { OrderState } from '../src/arcade/games/tall-order/order/engine';
import { HELPER_SPLIT_TICKS, PAIR_GAP_TICKS, pairGap, validFree, type FreeBounce } from '../src/arcade/games/tall-order/order/free';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { catchPiece, FACE_FRUIT, SETTLE_BOUNCE, SETTLE_SECONDS, settleBounce } from '../src/arcade/games/tall-order/order/tower';
import { SETTLE_DROP, settleLift } from '../src/arcade/games/tall-order/three/alive';
import { COUNT_TICKS, FRUIT_SIZE, TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { bounceHop, catchFeel, HOP_SECONDS, plusPop, PLUS_SECONDS, PLUS_TEXT, towerWobble } from '../src/arcade/games/tall-order/three/feel';
import { ENVELOPE_WIDTH, ISLANDER_SIDE } from '../src/arcade/games/tall-order/three/view';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';

const runtime = vi.hoisted(() => ({ reduced: false, script: null as null | ((s: unknown) => unknown), start: null as unknown, settings: { sound: true, effects: true as boolean | undefined } }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));
vi.mock('../src/state/Store', () => ({ useStore: () => ({ save: { settings: runtime.settings } }) }));
const felt = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('../src/components/feel', () => ({ feel: (...args: unknown[]) => { felt.calls.push(args); } }));
vi.mock('../src/arcade/games/tall-order/order/engine', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/order/engine')>();
  return {
    ...actual,
    createOrder: (...args: Parameters<typeof actual.createOrder>) => (runtime.start as OrderState | null) ?? actual.createOrder(...args),
    orderStep: (...args: Parameters<typeof actual.orderStep>) => { const next = actual.orderStep(...args); const f = runtime.script; runtime.script = null; return (f ? { ...(f(next) as OrderState), event: next.event + 1 } : next) as OrderState; },
  };
});

/** The issue's numbers. */
const ISSUE = { settle: 0.01, settleSeconds: 0.17, plus: '+1', bounce: '−2' } as const;

let root: TestRenderer.ReactTestRenderer | undefined;
let frames = new Map<number, FrameRequestCallback>(), nextFrame = 0, now = 1000;
beforeEach(() => {
  frames = new Map();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  runtime.reduced = false; runtime.script = null; runtime.start = null; runtime.settings = { sound: true, effects: true };
  felt.calls = [];
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

/** Runs the loop's frames, at 60 a second. */
async function frame(n = 1) {
  await act(async () => { for (let i = 0; i < n; i++) { now += 1000 / 60; const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now); } });
}
const W = 390, H = 700, field = orderFraming(W, H, {}, 1, false);
async function board(level: 'w1-1' | 'endless', onFeel?: (k: Feel) => void, helper = false) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  await act(async () => { root = TestRenderer.create(<OrderBoard level={at} seed={3} helper={helper} active width={W} height={H} onResult={() => {}} stage="stand-in" onFeel={onFeel}/>); });
  await frame();
}
const all = (testID: string) => root!.root.findAllByProps({ testID });
const textIn = (testID: string) => all(testID).map(n => n.findByType('Text' as never).props.children as string);
/** A state change for the next step: a catch, a finished order, a miss or a bounce. */
const next = (f: (s: OrderState) => OrderState) => { runtime.script = f as (s: unknown) => unknown; };
const caught = (s: OrderState): OrderState => ({ ...s, height: s.height + 1, tower: [...s.tower, 'mango'], bend: catchPiece(s.bend, s.tray.x, s.tick), score: s.score + 1 });

describe('a catch: the settle bounce, "+1" and a light tap', () => {
  it('the settle bounce is drawing only, at most 0.01 H over 0.17 s, and gone after', () => {
    expect(SETTLE_BOUNCE).toBe(ISSUE.settle);
    expect(SETTLE_SECONDS).toBe(ISSUE.settleSeconds);
    let most = 0, last = -1;
    const b = { settle: { at: 0, x: 0 } };
    for (let t = 0; t <= TICKS_PER_SECOND; t++) { const y = settleBounce(b, t); most = Math.max(most, y); if (y > 0) last = t; }
    expect(most).toBeLessThanOrEqual(ISSUE.settle);
    expect(most).toBeGreaterThan(ISSUE.settle * 0.99);
    expect(last / TICKS_PER_SECOND).toBeLessThan(ISSUE.settleSeconds);
    // Planted fault: SETTLE_BOUNCE at 0.012 fails the first line; a bounce with no end fails the last.
  });

  it('each catch pops "+1" at the top, the tower top, rising as it fades; it is gone after 0.6 s', async () => {
    expect(PLUS_TEXT).toBe(ISSUE.plus);
    await board('w1-1', () => {});
    expect(all('order-plus')).toHaveLength(0);
    next(caught);
    await frame();
    expect(textIn('order-plus')).toEqual([ISSUE.plus]);
    const top0 = all('order-plus')[0].props.style.top as number, scale0 = all('order-plus')[0].props.style.transform[0].scale as number;
    // Just above where the fruit was caught: SETTLE_DROP over the line it raised (order p1.18), as the fruit sinks into
    // place under it.
    expect(top0).toBeCloseTo(field.line - (catchLine(1) + SETTLE_DROP + 0.03) * field.H - 16, -1);
    expect(scale0).toBeGreaterThan(1);
    await frame(12);
    const later = all('order-plus')[0].props.style;
    expect(later.top).toBeLessThan(top0);
    expect(later.opacity).toBeLessThan(1);
    expect(later.transform[0].scale).toBe(1);
    await frame(Math.ceil(PLUS_SECONDS * 60));
    expect(all('order-plus')).toHaveLength(0);
    // Planted fault: drawing "+1" only on a finished order (orders, not height) fails the first check.
  });

  it('a catch gives a light tap; a finished order its vibration; misses and bounces give none', async () => {
    const calls: Feel[] = [];
    await board('endless', k => calls.push(k));
    next(caught);
    await frame();
    expect(calls).toEqual(['tap']);
    // The catch that finishes an order: the order's vibration, which outranks the tap.
    next(s => ({ ...caught(s), orders: s.orders + 1, ribbons: [...s.ribbons, s.height + 1] }));
    await frame();
    expect(calls).toEqual(['tap', 'success']);
    // The finished order's ribbon, tied on the board.
    expect(all('order-ribbon')).toHaveLength(1);
    // A miss.
    next(s => ({ ...s, missed: s.missed + 1, sand: [...s.sand, { kind: 'lime', x: 0 }] }));
    await frame();
    // A bounce that cost points, and one with Helper on.
    next(s => ({ ...s, score: Math.max(0, s.score - 2), free: { ...s.free!, bounced: s.free!.bounced + 1, bounce: { at: s.tick, x: 0, kind: 'lime', on: s.height, cost: 2 } } }));
    await frame(3);
    expect(textIn('order-bounce')).toEqual([ISSUE.bounce]);
    next(s => ({ ...s, free: { ...s.free!, bounced: s.free!.bounced + 1, bounce: { at: s.tick, x: 0, kind: 'lime', on: s.height, cost: 0 } } }));
    await frame(3);
    expect(textIn('order-bounce')).toEqual([]);
    await frame(30);
    expect(calls).toEqual(['tap', 'success']);
    // The pure rule the board reads.
    expect(catchFeel({ height: 3, orders: 0 }, { height: 4, orders: 0 })).toBe('tap');
    expect(catchFeel({ height: 3, orders: 0 }, { height: 4, orders: 1 })).toBe('success');
    expect(catchFeel({ height: 3, orders: 0 }, { height: 3, orders: 0 })).toBeNull();
    // Planted faults: a tap on any event (s.event) fails the miss and bounce checks; a tap and a success together for the
    // finishing catch fails the second check.
  });

  it('follows the app\'s haptics setting and Reduce Motion, through the app\'s feel helper, as every arcade game does', async () => {
    const { OrderRound, orderHaptics, orderFeel } = await import('../src/arcade/games/tall-order/play/Round');
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    expect(orderHaptics({ sound: true })).toBe(true);
    expect(orderHaptics({ sound: true, effects: false })).toBe(false);
    expect(orderHaptics({ sound: false, effects: true })).toBe(false);
    const given = async (settings: { sound: boolean; effects?: boolean }, reduced = false) => {
      runtime.settings = { sound: settings.sound, effects: settings.effects };
      runtime.reduced = reduced;
      await act(async () => { root = TestRenderer.create(<OrderRound level={orderLevel('w1-1')!} seed={3} helper={false} active width={W} height={H} onResult={() => {}} stage="stand-in"/>); });
      const onFeel = root!.root.findByType(OrderBoard).props.onFeel;
      await act(async () => { root!.unmount(); });
      root = undefined;
      return onFeel;
    };
    expect(await given({ sound: true, effects: true })).toBeTypeOf('function');
    expect(await given({ sound: true, effects: false })).toBeUndefined();
    expect(await given({ sound: false })).toBeUndefined();
    // Reduce Motion: no catch or order vibration, whatever the switches say.
    expect(await given({ sound: true, effects: true }, true)).toBeUndefined();
    // A real catch through the round: a light tap, carrying Reduce Motion to the helper (components/feel.ts returns
    // early on it); under Reduce Motion, nothing.
    for (const reduced of [false, true]) {
      runtime.reduced = reduced; runtime.settings = { sound: true, effects: true }; felt.calls = [];
      await act(async () => { root = TestRenderer.create(<OrderRound level="endless" seed={3} helper={false} active width={W} height={H} onResult={() => {}} stage="stand-in"/>); });
      await frame();
      next(caught);
      await frame();
      if (reduced) { await frame(10); expect(felt.calls, 'Reduce Motion').toEqual([]); }
      else await vi.waitFor(() => expect(felt.calls).toEqual([['tap', { reduceMotion: false }]]));
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    felt.calls = [];
    // The helper is the app's own (components/feel.ts), loaded the first time a round vibrates.
    // Two at once (a catch and the next frame's finished order) both arrive.
    orderFeel('tap');
    orderFeel('success');
    await vi.waitFor(() => expect(felt.calls).toEqual([['tap', {}], ['success', {}]]));
    // Planted faults: ignoring the sound switch fails the gating check; ignoring Reduce Motion fails the Reduce Motion
    // checks.
  });
});

describe('a bounce: off the tower top with a wobble, and "−2" (none with Helper on)', () => {
  const b: FreeBounce = { at: 0, x: 0.05, kind: 'papaya', on: 9, cost: 2 };
  it('hops up off the tower top it landed on and away from the Islander, inside the play envelope, then is gone', () => {
    const first = bounceHop(b, 0)!;
    expect(first.y).toBeCloseTo(catchLine(9) + FRUIT_SIZE / 2, 9);
    let up = -Infinity;
    for (let t = 0; t < HOP_SECONDS * TICKS_PER_SECOND; t++) {
      const h = bounceHop(b, t)!;
      up = Math.max(up, h.y);
      expect(Math.sign(h.x - b.x) * ISLANDER_SIDE).toBeLessThanOrEqual(0);
      expect(Math.abs(h.x)).toBeLessThanOrEqual(ENVELOPE_WIDTH / 2 - FRUIT_SIZE / 2 + 1e-12);
    }
    expect(up).toBeGreaterThan(first.y + 0.05);
    expect(bounceHop(b, Math.round(HOP_SECONDS * TICKS_PER_SECOND))).toBeNull();
    expect(bounceHop({ ...b, x: -0.12 }, 160)!.x).toBeGreaterThanOrEqual(-(ENVELOPE_WIDTH / 2 - FRUIT_SIZE / 2));
    // Planted fault: hopping toward the Islander's side fails the sign check.
  });

  it('the tower top wobbles; a tower of one or two fruit only away from the Islander\'s face, so the face fruit lean no more', () => {
    let toward = 0, away = 0, tall = 0;
    for (let t = 0; t < 120; t++) {
      for (const height of [1, FACE_FRUIT]) {
        const w = towerWobble(height, b, t) * ISLANDER_SIDE;
        toward = Math.max(toward, w); away = Math.min(away, w);
      }
      tall = Math.max(tall, Math.abs(towerWobble(FACE_FRUIT + 1, b, t)));
    }
    expect(toward).toBe(0);
    expect(away).toBeLessThan(-0.003);
    expect(tall).toBeGreaterThan(0.005);
    expect(tall).toBeLessThanOrEqual(0.01);
    // Planted fault: the full wobble on a two-fruit tower fails `toward`.
  });

  it('the stand-in board draws the bounced fruit hopping through the falling-fruit window', async () => {
    await board('endless', () => {});
    next(s => ({ ...s, free: { ...s.free!, bounced: s.free!.bounced + 1, bounce: { at: s.tick, x: 0, kind: 'lime', on: s.height, cost: 2 } } }));
    await frame();
    const win = root!.root.findByProps({ testID: 'order-window' });
    const hops = () => win.findAll(n => n.props.testID === 'order-hop' && typeof n.type === 'string');
    expect(hops()).toHaveLength(1);
    await frame(Math.ceil(HOP_SECONDS * 60) + 1);
    expect(all('order-hop')).toHaveLength(0);
  });
});

describe('Reduce Motion on the board', () => {
  it('drops the settle bounce and the "+1"\'s motion: the "+1" stands still where it shows, and still fades', async () => {
    runtime.reduced = true;
    await board('w1-1', () => {});
    next(caught);
    await frame();
    const tops: number[] = [], scales: number[] = [], towerTops: number[] = [];
    // The tower's fruit, not the picnic path's small Islander on the card (order p1.27c), which shares the ink.
    const onCard = () => new Set(root!.root.findAll(n => n.props.testID === 'order-card-hud').flatMap(h => h.findAll(() => true)));
    const towerTop = () => { const card = onCard(); return Math.min(...root!.root.findAll(n => !card.has(n) && typeof n.props.style?.borderRadius === 'number' && n.props.style?.borderColor === '#24414A' && n.props.style?.top !== undefined).map(n => n.props.style.top as number)); };
    for (let i = 0; i < 20; i++) {
      const p = all('order-plus')[0]?.props.style;
      if (p) { tops.push(p.top); scales.push(p.transform[0].scale); }
      towerTops.push(towerTop());
      await frame();
    }
    // The "+1" stands still where it shows, with no pop, as the caught fruit eases into place under it (order p1.18).
    expect(new Set(tops).size).toBe(1);
    expect(new Set(scales)).toEqual(new Set([1]));
    // Under Reduce Motion the fruit eases down into place and never sinks past it: no bounce.
    for (let i = 1; i < towerTops.length; i++) expect(towerTops[i]).toBeGreaterThanOrEqual(towerTops[i - 1] - 1e-9);
    expect(Math.max(...towerTops)).toBeCloseTo(towerTops[towerTops.length - 1], 6);
    expect(plusPop({ at: 0, x: 0.1, }, 4, 60, true)).toEqual({ x: 0.1, y: catchLine(4) + SETTLE_DROP + 0.03, scale: 1, opacity: expect.any(Number) });
    expect(plusPop({ at: 0, x: 0.1 }, 4, 60, true, 0.07)!.x).toBe(0.07);
    expect(plusPop({ at: 0, x: 0.1 }, 4, 60, true)!.opacity).toBeLessThan(1);
    // Without it, the caught fruit sinks a little past its place and comes back: the settle's bounce, at most 0.01 H.
    runtime.reduced = false;
    await act(async () => { root!.unmount(); });
    root = undefined;
    await board('w1-1', () => {});
    next(caught);
    await frame();
    const moving: number[] = [];
    for (let i = 0; i < 20; i++) { moving.push(towerTop()); await frame(); }
    const rest = moving[moving.length - 1];
    expect(Math.max(...moving) - rest).toBeGreaterThan(0.004 * field.H);
    expect(Math.max(...moving) - rest).toBeLessThanOrEqual(ISSUE.settle * field.H + 1e-9);
    expect(Math.min(...Array.from({ length: 41 }, (_, t) => settleLift(t, true)))).toBeGreaterThanOrEqual(0);
    // Planted faults: the settle's sink kept under Reduce Motion fails the never-past-its-place check; the "+1"'s rise
    // kept fails the still check.
  });

  it('the 3, 2, 1 count changes number without moving', async () => {
    for (const reduced of [true, false]) {
      runtime.reduced = reduced;
      const { createOrder } = await vi.importActual<typeof import('../src/arcade/games/tall-order/order/engine')>('../src/arcade/games/tall-order/order/engine');
      runtime.start = { ...createOrder(orderLevel('w1-1')!, 3, false), hold: 'count', count: COUNT_TICKS };
      await board('w1-1', () => {});
      const seen: string[] = [], places = new Set<string>();
      for (let i = 0; i < 100 && all('order-count').length; i++) {
        const c = all('order-count')[0];
        if (seen[seen.length - 1] !== c.props.accessibilityLabel) seen.push(c.props.accessibilityLabel);
        places.add(JSON.stringify(c.props.style));
        expect(c.findByType('Text' as never).props.style.transform).toBeUndefined();
        await frame();
      }
      expect(seen, `reduced ${reduced}`).toEqual(['3', '2', '1']);
      expect(places.size, `reduced ${reduced}`).toBe(1);
      await act(async () => { root!.unmount(); });
      root = undefined;
      runtime.start = null;
    }
    // Planted fault: a count that grows as each number comes (a scale on its Text) fails the transform check.
  });
});

describe('Home\'s weather through the play entry', () => {
  it('turns the shared 2D weather layer off for every round drawn in 3D, never by the game\'s name', async () => {
    const { orderPlay, orderOwnWeather } = await import('../src/arcade/games/tall-order/play/entry');
    expect(orderPlay.ownWeather).toBe(orderOwnWeather);
    for (const level of [...orderPlay.levels, 'endless' as const]) expect(orderPlay.ownWeather?.(level)).toBe(true);
    // A mode the 3D switch leaves out keeps the stand-in board, so it keeps the shared layer.
    expect(orderOwnWeather({ world: 'w9' })).toBe(false);
    // Planted fault: `ownWeather: () => false` fails the loop.
  });
});

describe('carried from #550', () => {
  it('the tower and the outcomes are read-only to callers, since steps share them', () => {
    const s = {} as OrderState;
    // @ts-expect-error a caller can't push onto a state's tower: an earlier state may share it.
    const push = () => s.tower.push('lime');
    // @ts-expect-error nor write an outcome.
    const write = () => { s.outcomes[0] = 1; };
    expect([push, write]).toHaveLength(2);
    // Planted fault: typing `tower` as FruitKind[] again makes the first @ts-expect-error unused, failing the type check.
  });

  it('validFree refuses a pair\'s second fruit under 0.4 s after its first, and 0.8 s apart unless Helper split it', async () => {
    expect(PAIR_GAP_TICKS).toEqual([0.4 * TICKS_PER_SECOND, 0.6 * TICKS_PER_SECOND]);
    expect(HELPER_SPLIT_TICKS).toBe(0.8 * TICKS_PER_SECOND);
    expect(pairGap(96, false)).toBe(true);
    expect(pairGap(95, false)).toBe(false);
    expect(pairGap(10, true)).toBe(false);
    expect(pairGap(144, false)).toBe(true);
    expect(pairGap(145, false)).toBe(false);
    expect(pairGap(192, false)).toBe(false);
    expect(pairGap(192, true)).toBe(true);
    // A reached Free Play state with a queued pair, then the same queue nudged to unreachable gaps.
    const s = await queuedState();
    const plan = s.free!, at = (queued: number) => ({ ...plan, queued: { ...plan.queued!, at: s.last + queued } });
    const round = { card: s.card, tick: s.tick, drops: s.drops, last: s.last, helped: s.helped, fall: s.tune.fall, height: s.height, missed: s.missed, falling: s.fruit.length };
    expect(validFree(plan, round)).toBe(true);
    expect(validFree(at(10), round)).toBe(false);
    expect(validFree(at(HELPER_SPLIT_TICKS), round)).toBe(false);
    expect(validFree(at(HELPER_SPLIT_TICKS), { ...round, helped: true })).toBe(true);
    // Planted fault: validFree's old check (only `queued.at <= s.last + 0.8 s`) passes both refused gaps.
  });
});

/** A Free Play round just after a pair's first fruit dropped, its second queued: the tray under the lowest fruit. */
async function queuedState(): Promise<OrderState> {
  const { createOrder, orderStep } = await vi.importActual<typeof import('../src/arcade/games/tall-order/order/engine')>('../src/arcade/games/tall-order/order/engine');
  let s = orderStep(createOrder('endless', 5, false), { type: 'down', id: 1, x: 0 }, 0);
  for (let i = 0; i < 200 * TICKS_PER_SECOND; i++) {
    const low = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
    if (low) s = orderStep(s, { type: 'move', id: 1, x: low.x }, 0);
    s = orderStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    if (s.free?.queued && s.free.queued.at > s.tick) return s;
  }
  throw new Error('no queued pair in 200 s');
}
