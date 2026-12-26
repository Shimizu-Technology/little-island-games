/**
 * splash p1.17 (issue #485): what Fruit Splash says to a screen reader (play/voice.ts), on the real engine's states, and
 * through the real board at the start of W1-1 on a phone held sideways and on the iPad both ways round.
 *
 * - The start, once, the first thing a listener hears.
 * - The score whenever it reaches a multiple of 5 higher than any announced this round: once however many it jumps
 *   past, never again for a lower multiple after a puffer fish's −3, and counting a chain's close-time bonus.
 * - Each big splash, from its `bigSplash` event, with its fruit; a puffer fish sliced; the result.
 * - No frame quotes the score twice: a frame that ends the round says it only in the result.
 *
 * Planted faults (each fails a test here): the score said at every multiple passed (a line per multiple); the memory
 * lowered after a puffer fish (`announced` set to the reached multiple when it is lower); the score read before the
 * close-time bonus (from `sliced - lost`); the score line kept in the round's last frame; the start said on every
 * frame; the board saying its words while no screen reader is on; the board dropping the words of the frame whose step
 * ends the round (words read before `run.step`).
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { createSplash, splashReduce, splashStep, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { PUFFER_SIZE, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { bigSplashWords, freshVoice, PUFFER_WORDS, resultWords, SCORE_STEP, scoreLine, splashWords, START_WORDS } from '../src/arcade/games/fruit-splash/play/voice';
import { SURFACE_LABEL } from '../src/arcade/games/fruit-splash/play/words';
import { down, fixed, move, runTo, TICK, up, withFruit } from './fixtures/splash';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, reader: true, os: 'ios', said: [] as string[], size: { width: 852, height: 393 } }));
vi.mock('react-native', () => ({
  View: 'View', Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(runtime.reader), addEventListener: () => ({ remove() {} }), announceForAccessibility: (w: string) => { runtime.said.push(w); } },
  useWindowDimensions: () => ({ ...runtime.size, fontScale: 1 }),
}));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');

type State = SplashState;
/** A round 12 s in, nothing sliced, its own fruit taken out of the air so the tests' swipes cut only theirs. */
const base = (level: 'w1-1' | 'endless' = 'w1-1'): State => ({ ...runTo(createSplash(level === 'endless' ? 'endless' : splashLevel('w1-1'), 5, false), 12 * TICKS_PER_SECOND, fixed(1 / 60)), objects: [] });
let finger = 1;
/** `n` fruit in a row, cut by one finger in one swipe; lifted at the end unless `hold`. */
function cut(s: State, n: number, hold = false): State {
  const id = finger++, xs = Array.from({ length: n }, (_, i) => -0.3 + (0.6 * (i + 0.5)) / n);
  let next = withFruit(s, xs.map(x => ({ x, y: 0.5 })), 0.05);
  next = splashReduce(splashReduce(next, down(id, -0.42, 0.5)), move(id, 0.42, 0.5));
  return hold ? next : splashReduce(next, up(id));
}
/** One fruit sliced on its own, `n` times. */
const singles = (s: State, n: number) => { for (let i = 0; i < n; i++) s = cut(s, 1); return s; };
function puffer(s: State): State {
  const id = finger++, next = withFruit(s, [{ x: 0, y: 0.5 }], PUFFER_SIZE / 2), o = next.objects[next.objects.length - 1];
  const with1 = { ...next, objects: [...next.objects.slice(0, -1), { ...o, kind: 'puffer' as const, look: 0 }] };
  return splashReduce(splashReduce(splashReduce(with1, down(id, -0.42, 0.5)), move(id, 0.42, 0.5)), up(id));
}
/** A listener's frames: each change is one frame, and each frame's words. */
function hear(start: State, changes: ((s: State) => State)[], listening = true) {
  const memory = freshVoice(), said: string[] = [];
  let s = start;
  said.push(splashWords(memory, s, splashStep(s, TICK, 1 / 60), listening));
  for (const change of changes) {
    const next = change(s);
    said.push(splashWords(memory, s, next, listening));
    s = next;
  }
  return { said, memory, last: s };
}
const scoreLines = (words: string) => words.match(/\bScore \d+\./g) ?? [];

beforeEach(() => { finger = 1; });

describe('the words', () => {
  it('the issue\'s number: the score is announced at each multiple of 5', () => {
    expect(SCORE_STEP).toBe(5);
    expect([START_WORDS, PUFFER_WORDS, scoreLine(12), bigSplashWords(3)]).toEqual(['Fruit Splash. Swipe across the fruit to slice them.', 'Puffer fish sliced.', 'Score 12.', 'Big splash! 3 fruit.']);
  });

  it('the start, once; the score at 5, once; a jump past 5 and 10 at once says the score once', () => {
    const heard = hear(base(), [s => singles(s, 4), s => cut(s, 1), s => cut(s, 1), s => singles(s, 3), s => cut(s, 3)]);
    // 0 → 4 → 5 → 6 → 9 → 15 (3 fruit and their bonus of 3).
    expect(heard.last.score).toBe(15);
    expect(heard.said).toEqual([START_WORDS, '', 'Score 5.', '', '', 'Big splash! 3 fruit. Score 15.']);
    const jump = hear(base(), [s => singles(s, 4), s => cut(s, 4)]);
    // 4 → 12 in one frame, past 5 and 10: one score line.
    expect(jump.last.score).toBe(12);
    expect(jump.said).toEqual([START_WORDS, '', 'Big splash! 4 fruit. Score 12.']);
    expect(jump.memory.announced).toBe(10);
  });

  it('a puffer fish\'s −3 never brings back a lower multiple; the next new one is said', () => {
    const heard = hear(base(), [s => singles(s, 10), puffer, s => singles(s, 3), s => singles(s, 4), s => cut(s, 1)]);
    // 10 → 7 → 10 → 14 → 15.
    expect(heard.said).toEqual([START_WORDS, 'Score 10.', PUFFER_WORDS, '', '', 'Score 15.']);
  });

  it('a chain\'s close-time bonus counts: the bonus paid as the held finger comes to rest takes the score past 5', () => {
    const heard = hear(base(), [s => singles(s, 2), s => cut(s, 2, true), s => runTo(s, s.tick + 74, fixed(1 / 60))]);
    // 2 → 4 with the chain open, then its bonus of 2 as it closes: 6.
    expect(heard.last.score).toBe(6);
    expect(heard.said).toEqual([START_WORDS, '', '', 'Big splash! 2 fruit. Score 6.']);
  });

  it('the result, with the last chain\'s bonus, quoting the score once and no score line beside it', () => {
    const free = hear(base('endless'), [s => singles(s, 2), s => cut(s, 2, true), s => splashReduce(s, { type: 'finish' })]);
    expect(free.last.phase).toBe('done');
    expect(free.said[3]).toBe('Big splash! 2 fruit. Finished! 6 points.');
    expect(resultWords(free.last)).toBe('Finished! 6 points.');
    const level = hear(base(), [s => singles(s, 7), s => runTo(s, 2 ** 30, fixed(1 / 30))]);
    expect(splashLevel('w1-1').targets[0]).toBeGreaterThan(7);
    expect(level.said).toEqual([START_WORDS, 'Score 7.', 'Basket full! 7 points. 1 star.']);
    for (const words of [...free.said, ...level.said]) expect(scoreLines(words).length + (words.match(/\d+ points?\./g) ?? []).length).toBeLessThanOrEqual(1);
  });

  it('with no listener nothing is said, the score\'s memory moves on, and the start waits for the first listener', () => {
    const memory = freshVoice();
    let s = base();
    const quiet = singles(s, 7);
    expect(splashWords(memory, s, quiet, false)).toBe('');
    expect(memory).toEqual({ started: false, announced: 5 });
    s = quiet;
    expect(splashWords(memory, s, singles(s, 1), true)).toBe(START_WORDS);
  });
});

const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.said = []; runtime.reader = true; runtime.os = 'ios'; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

/** A fresh W1-1 round on the real board at a screen size, its first second of frames. */
async function start(width: number, height: number) {
  runtime.size = { width, height };
  await act(async () => { root = create(<SplashBoard level={splashLevel('w1-1')} seed={splashLevel('w1-1').seeds[0]} helper={false} active onResult={() => {}} onEnd={() => {}} onPause={() => {}} width={width} height={height}/>); });
  // The screen reader's answer arrives after the first render, as on a device.
  await act(async () => { await Promise.resolve(); });
  for (let i = 0; i < 60; i++) act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1 / 60); });
  const surface = root!.root.findAll(n => n.props.testID === 'splash-touch' && typeof n.type === 'string')[0];
  return { said: [...runtime.said], label: surface?.props.accessibilityLabel as string | undefined };
}

describe('VoiceOver through the start of W1-1, on the real board', () => {
  it.each([['a phone held sideways', 852, 393], ['the iPad upright', 744, 1133], ['the iPad sideways', 1133, 744]])('%s: the start is said once, first, and the lagoon reads its label', async (_, width, height) => {
    const shown = await start(width, height);
    expect(shown.said).toEqual([START_WORDS]);
    expect(shown.label).toBe(SURFACE_LABEL);
  });

  it('Free Play: Finish, then the next frame, says the result through the board, and the result card opens after the end beat', async () => {
    const onResult = vi.fn();
    runtime.size = { width: 852, height: 393 };
    await act(async () => { root = create(<SplashBoard level="endless" seed={4} helper={false} active onResult={onResult} onEnd={() => {}} onPause={() => {}} width={852} height={393}/>); });
    await act(async () => { await Promise.resolve(); });
    act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1 / 60); });
    const finish = root!.root.findAll(n => (n.type as unknown) === 'Button' && n.props.label === 'Finish')[0];
    act(() => { finish.props.onPress(); });
    act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1 / 60); });
    expect(runtime.said).toEqual([START_WORDS, 'Finished! 0 points.']);
    // The result card waits for the round's end beat (splash p1.21), and nothing more is said through it.
    expect(onResult).not.toHaveBeenCalled();
    for (let k = 0; k < 90; k++) act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1 / 60); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(runtime.said).toEqual([START_WORDS, 'Finished! 0 points.']);
  });

  it('a level: the round\'s last frame says the result through the board', async () => {
    const onResult = vi.fn();
    runtime.size = { width: 852, height: 393 };
    await act(async () => { root = create(<SplashBoard level={splashLevel('w1-1')} seed={splashLevel('w1-1').seeds[0]} helper={false} active onResult={onResult} onEnd={() => {}} onPause={() => {}} width={852} height={393}/>); });
    await act(async () => { await Promise.resolve(); });
    for (let i = 0; i < 90 && !onResult.mock.calls.length; i++) act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(runtime.said).toEqual([START_WORDS, 'Basket full! 0 points. 1 star.']);
  });

  it('with no screen reader, and on the web, the board says nothing', async () => {
    runtime.reader = false;
    expect((await start(852, 393)).said).toEqual([]);
    act(() => root?.unmount());
    runtime.reader = true;
    runtime.os = 'web';
    expect((await start(852, 393)).said).toEqual([]);
  });
});
