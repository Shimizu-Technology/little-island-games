/**
 * order p1.13 (issue #509): what Tall Order says to VoiceOver, and the board's sounds as it plays. The catching worlds
 * aren't playable by ear; they announce the start, each finished order together with the next order in one line, and
 * the result, through the app's announce helper and only while a screen reader is on. The board plays each frame's
 * cues in that frame, with no haptic of their own, so a catch is heard within 50 ms of its judged tick.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clampTray, createOrder, orderStep, type OrderCue, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { playFrame, type FrameMemory } from '../src/arcade/games/tall-order/play/cues';
import { CATCH_LATE_MS, catchTone, RIBBON_TONE, RIO_TONE } from '../src/arcade/games/tall-order/play/sounds';
import { announcementBetween, cardWords, orderDoneWords, resultWords, startWords } from '../src/arcade/games/tall-order/play/voice';
import { lowest } from './helpers/order-driver';

const reader = vi.hoisted(() => ({ on: true, said: [] as string[] }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios' },
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(reader.on), addEventListener: () => ({ remove() {} }), announceForAccessibility: (words: string) => { reader.said.push(words); } },
}));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));
// The board starts from a prepared round: a fruit about to land on the tray.
const prepared = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('../src/arcade/games/tall-order/order/engine', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/order/engine')>();
  return { ...actual, createOrder: (...args: Parameters<typeof actual.createOrder>) => (prepared.state as ReturnType<typeof actual.createOrder> | null) ?? actual.createOrder(...args) };
});

const W1 = orderLevel('w1-1')!;

/** A round played with the finger under every fruit (or away from those `miss` names), frame by frame at 60 a second. */
function frames(level: 'w1-1' | 'endless', seed: number, seconds: number, miss: (n: number) => boolean = () => false) {
  let s = createOrder(level === 'endless' ? 'endless' : W1, seed, false);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const out: { before: OrderState; after: OrderState; heard: OrderCue[] }[] = [];
  for (let f = 0; f < seconds * 60 && s.phase === 'play'; f++) {
    const next = lowest(s);
    if (next) s = orderStep(s, { type: 'move', id: 1, x: clampTray(miss(next.n) ? (next.x > 0 ? -0.12 : 0.12) : next.x) }, 0);
    const heard: OrderCue[] = [], before = s;
    s = orderStep(s, { type: 'tick' }, 1 / 60, heard);
    out.push({ before, after: s, heard });
  }
  return out;
}

describe('the words', () => {
  it('the start names the game and the first order', () => {
    const s = createOrder(W1, 5, false);
    expect(startWords(s.card)).toBe(`Tall Order. Catch ${s.card.need} ${s.card.kind}.`);
    expect(cardWords({ index: 3, kind: 'mango', need: 2, got: 0, more: [{ kind: 'lime', need: 1, got: 0 }] })).toBe('Catch 2 mango and 1 lime');
  });

  it('a finished order and the next order come in one line', () => {
    expect(orderDoneWords({ index: 1, kind: 'papaya', need: 3, got: 0, more: [] })).toBe('Order done! Next, catch 3 papaya.');
    expect(orderDoneWords(null)).toBe('Order done!');
  });

  it('in a real round each ribbon says the order shown next, in one line, and the end says the result', () => {
    const run = frames('w1-1', 5, 200);
    const said = run.map(f => announcementBetween(f.before, f.after, f.heard)).filter(Boolean);
    const ribbons = run.flatMap(f => f.heard.filter((c): c is Extract<OrderCue, { cue: 'ribbon' }> => c.cue === 'ribbon'));
    const end = run[run.length - 1].after;
    expect(end.phase).toBe('end');
    expect(ribbons.length).toBe(end.orders);
    expect(said.length).toBe(ribbons.length);
    // Every finished order but the round's last names the next order, which is the card then shown.
    for (let i = 0; i < said.length - 1; i++) expect(said[i]).toBe(`Order done! Next, catch ${ribbons[i].next.need} ${ribbons[i].next.kind}.`);
    const last = said[said.length - 1];
    expect(last).toContain(resultWords(end));
    expect(resultWords(end)).toMatch(/^Picnic time! \d+ fruit tall\. [1-3] stars?\.$/);
    expect(resultWords(end)).toContain(`${end.height} fruit tall`);
  });

  it('frames with nothing finished say nothing; a miss says nothing', () => {
    const run = frames('w1-1', 5, 60, n => n % 2 === 1);
    const quiet = run.filter(f => !f.heard.some(c => c.cue === 'ribbon') && f.after.phase === 'play');
    expect(quiet.length).toBeGreaterThan(100);
    for (const f of quiet) expect(announcementBetween(f.before, f.after, f.heard)).toBe('');
  });

  it('Free Play’s Finish says how tall and the score', () => {
    let s = createOrder('endless', 4, false);
    s = orderStep(s, { type: 'finish' }, 0);
    expect(resultWords(s)).toBe(`Finished! 0 fruit tall. Score 0.`);
    expect(announcementBetween({ phase: 'play' }, s, [])).toBe('Finished! 0 fruit tall. Score 0.');
  });
});

describe('one frame’s sounds and words (playFrame)', () => {
  it('plays each cue’s clip with no haptic of its own, says the start once, then each finished order, then empties the cues', () => {
    const run = frames('w1-1', 5, 200), tones: [string, boolean | undefined][] = [], said: string[] = [];
    const memory: FrameMemory = { phase: 'play', started: false };
    for (const f of run) playFrame(memory, f.after, [...f.heard], (key, haptic) => tones.push([key, haptic]), w => said.push(w));
    // A quiet frame says nothing at all, never an empty line.
    expect(said.every(w => w.length > 0)).toBe(true);
    expect(said[0].startsWith('Tall Order. Catch ')).toBe(true);
    expect(said.filter(w => w.startsWith('Tall Order.'))).toHaveLength(1);
    expect(said.filter(w => w.includes('Order done!')).length).toBe(run[run.length - 1].after.orders);
    expect(tones.every(([, haptic]) => haptic === false)).toBe(true);
    expect(tones.filter(([k]) => k === RIBBON_TONE)).toHaveLength(run[run.length - 1].after.orders);
    expect(tones.filter(([k]) => k === RIO_TONE)).toHaveLength(run[run.length - 1].after.orders);
    const heard: OrderCue[] = [{ cue: 'settle', tick: 1 }];
    playFrame(memory, run[0].after, heard, undefined, null);
    expect(heard).toEqual([]);
  });

  it('with no screen reader nothing is said', () => {
    const run = frames('w1-1', 5, 30), memory: FrameMemory = { phase: 'play', started: false };
    for (const f of run) playFrame(memory, f.after, [...f.heard], () => {}, null);
    expect(memory.started).toBe(false);
  });
});

let root: TestRenderer.ReactTestRenderer | undefined;
let rafs = new Map<number, FrameRequestCallback>(), nextFrame = 0, now = 1000;
beforeEach(() => {
  rafs = new Map(); reader.said = []; reader.on = true;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { rafs.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { rafs.delete(id); });
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; prepared.state = null; vi.unstubAllGlobals(); });
async function frame(ms = 1000 / 60) { await act(async () => { now += ms; const next = [...rafs.values()]; rafs.clear(); for (const cb of next) cb(now); }); }

/** A round where the next fruit lands on the tray in `ticks` ticks: the tray under it, no finger down. */
function aboutToLand(ticks: number): { state: OrderState; at: number; kind: string } {
  let s = createOrder(W1, 5, false);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  for (let i = 0; i < 1e5; i++) {
    const f = lowest(s);
    if (f) {
      s = orderStep(s, { type: 'move', id: 1, x: clampTray(f.x) }, 0);
      const lands = bottomAt(f.from, f.at, s.tick + ticks, f.fall) <= catchLine(s.height) && bottomAt(f.from, f.at, s.tick + ticks - 1, f.fall) > catchLine(s.height);
      if (lands) { s = orderStep(s, { type: 'up', id: 1 }, 0); return { state: s, at: s.tick + ticks, kind: f.kind }; }
    }
    s = orderStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
  }
  throw new Error('no fruit came');
}

describe('the board', () => {
  it('plays a catch in the frame its tick runs, within 50 ms, with no haptic of its own, and says the start', async () => {
    const { state, at, kind } = aboutToLand(30);
    prepared.state = state;
    const onTone = vi.fn<(tone: string, haptic?: boolean) => void>();
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    await act(async () => { root = TestRenderer.create(<OrderBoard level={W1} seed={5} helper={false} active width={390} height={700} onResult={vi.fn()} onTone={onTone} stage="stand-in"/>); });
    // The first frame starts the loop's clock; each one after plays 1/60 s, four ticks.
    let played = 0;
    await frame();
    for (let f = 0; f < 20 && !onTone.mock.calls.length; f++) { await frame(); played += 4; }
    expect(onTone).toHaveBeenCalledWith(catchTone(kind as never), false);
    // Heard in the frame whose ticks reached the catch: never later than 50 ms after it.
    const late = ((state.tick + played - at) / TICKS_PER_SECOND) * 1000;
    expect(late).toBeGreaterThanOrEqual(0);
    expect(late).toBeLessThanOrEqual(CATCH_LATE_MS);
    expect(reader.said[0]).toBe(startWords(state.card));
  });

  // A fresh W1-1 on a phone and on the iPad both ways: the start is said on the round's first frame, the board's own
  // label carries the order, and the card's pictures stay hidden from the screen reader.
  for (const [name, width, height] of [['phone 393×852', 393, 852], ['iPad upright 744×1133', 744, 1133], ['iPad landscape 1133×744', 1133, 744]] as const) {
    it(`says the start of a fresh W1-1 on the ${name}`, async () => {
      const fresh = createOrder(W1, 5, false);
      const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
      await act(async () => { root = TestRenderer.create(<OrderBoard level={W1} seed={5} helper={false} active width={width} height={height} onResult={vi.fn()} onTone={vi.fn()} stage="stand-in"/>); });
      await frame();
      expect(reader.said).toEqual([startWords(fresh.card)]);
      expect(reader.said[0]).toBe(`Tall Order. Catch ${fresh.card.need} ${fresh.card.kind}.`);
      const board = root!.root.findByProps({ testID: 'order-board' });
      expect(board.props.accessibilityLabel).toBe(`${startWords(fresh.card)} 0 caught. Score 0.`);
      const card = root!.root.findByProps({ testID: 'order-card' });
      expect(card.props.accessibilityElementsHidden).toBe(true);
      expect(card.props.importantForAccessibility).toBe('no-hide-descendants');
      // Nothing more is said while nothing is finished.
      for (let f = 0; f < 30; f++) await frame();
      expect(reader.said).toHaveLength(1);
    });
  }

  it('Free Play’s Finish says the result through the board', async () => {
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    await act(async () => { root = TestRenderer.create(<OrderBoard level="endless" seed={4} helper={false} active width={393} height={852} onResult={vi.fn()} onTone={vi.fn()} stage="stand-in"/>); });
    await frame();
    await frame();
    expect(reader.said).toEqual([startWords(createOrder('endless', 4, false).card)]);
    await act(async () => { root!.root.findByProps({ testID: 'order-finish' }).props.onResponderRelease(); });
    await frame();
    expect(reader.said.slice(1)).toEqual(['Finished! 0 fruit tall. Score 0.']);
  });

  it('with VoiceOver off, says nothing', async () => {
    reader.on = false;
    prepared.state = aboutToLand(30).state;
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    await act(async () => { root = TestRenderer.create(<OrderBoard level={W1} seed={5} helper={false} active width={390} height={700} onResult={vi.fn()} onTone={vi.fn()} stage="stand-in"/>); });
    for (let f = 0; f < 20; f++) await frame();
    expect(reader.said).toEqual([]);
  });
});
