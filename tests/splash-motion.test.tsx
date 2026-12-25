/**
 * splash p1.15 (issue #483): Reduce Motion, the juice and vibration (spec-fruit-splash "Controls and access").
 *
 * - **Reduce Motion keeps the arcs and slicing exactly as the engine computes them** (Reduce Motion changes the frame,
 *   never the engine): the same state, objects, halves and score frame by frame. It removes the juice spray and the
 *   splashes, and the count's movement while its number still changes. (Rain, snow and leaves, and still fireflies:
 *   tests/splash-lagoon-sky.test.ts; Flip still between tosses: tests/splash-flip.test.ts.)
 * - **Vibration:** the kind is a light tap (`'tap'`) on a slice and on a big splash, one a frame, and none for a miss or a
 *   puffer fish (`splashFeel`). The sounds the board sends to the arcade's cue player (play/sounds.ts, splash p1.17)
 *   carry no vibration of their own (`haptic` false), checked here through the real board. The vibration itself, through the real cue player
 *   and feel helper, is checked in tests/splash-cues-audio.test.tsx.
 *
 * Planted faults (each fails a test here): Reduce Motion keeping the juice or the splashes (`!reduced &&` dropped in frame.ts); a cue or a
 * tap on a puffer fish (`after.puffed > before.puffed` as a slice); a slice's cue or a tap on a miss; the wrong kind (`'select'`);
 * the count popping under Reduce Motion; the board's cue sent with its own vibration (`haptic` true); the board stepping the engine differently under Reduce Motion (dt × 0.999 when reduced); the board playing a frame's sounds before
 * stepping it (a slice heard a frame late, splash p1.17).
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { countScale, COUNT_POP, splashFeel } from '../src/arcade/games/fruit-splash/play/cues';
import { BIG_SPLASH_TONE, CHEER_TONE, PUFF_TONE, SLICE_TONE, splashTones as splashCues, TOSS_TONE } from '../src/arcade/games/fruit-splash/play/sounds';
import { JUICE_SECONDS, splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { hudOf } from '../src/arcade/games/fruit-splash/play/run';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashReduce, splashStep, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { COUNT_TICKS, PUFFER_SIZE, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, round, runTo, sweepScript, play, tossesOf, up, withFruit } from './fixtures/splash';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, reduced: false, states: [] as string[] }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/Audio', async () => { const { createContext } = await import('react'); return { AudioPreferences: createContext({}) }; });
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('../src/arcade/games/fruit-splash/play/frame', async original => {
  const real = await original<typeof import('../src/arcade/games/fruit-splash/play/frame')>();
  return { ...real, splashFrame: (s: SplashState, ...rest: Parameters<typeof real.splashFrame> extends [unknown, ...infer R] ? R : never) => { runtime.states.push(JSON.stringify(s)); return real.splashFrame(s, ...rest); } };
});

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.states = []; runtime.reduced = false; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

/** A puffer fish in the air at (x, y), rising. */
function withPuffer(s: SplashState, x: number, y: number): SplashState {
  const next = withFruit(s, [{ x, y }], PUFFER_SIZE / 2), o = next.objects[next.objects.length - 1];
  return { ...next, objects: [...next.objects.slice(0, -1), { ...o, kind: 'puffer', look: 0 }] };
}
const swipe = (s: SplashState, id: number, y: number) => splashReduce(splashReduce(splashReduce(s, down(id, -0.45, y)), move(id, 0.45, y)), up(id));

describe('Reduce Motion changes the frame, never the engine', () => {
  it('keeps every arc and slice exactly as the engine computes them, and removes the juice spray and the splashes', () => {
    const v = splashView(852, 393);
    const s0 = createSplash(splashLevel('w1-6'), splashLevel('w1-6').seeds[1], false);
    let juice = 0, splashes = 0;
    play(s0, sweepScript(s0, 2), fixed(1 / 60), Infinity, s => {
      if (s.tick % 6) return;
      const moving = splashFrame(s, v, s.tick / TICKS_PER_SECOND, false), still = splashFrame(s, v, s.tick / TICKS_PER_SECOND, true);
      // The arcs: every whole object where the engine has it; the halves and trails the same.
      expect(still.objects.map(o => [o.id, o.x, o.y, o.r])).toEqual(moving.objects.map(o => [o.id, o.x, o.y, o.r]));
      expect(still.halves).toEqual(moving.halves);
      expect(still.trails).toEqual(moving.trails);
      expect(still.juice).toEqual([]);
      expect(still.splashes).toEqual([]);
      juice += moving.juice.length;
      splashes += moving.splashes.length;
      for (const j of moving.juice) expect(j.age).toBeLessThan(JUICE_SECONDS);
    });
    // Without Reduce Motion the round has juice and splashes to remove.
    expect(juice).toBeGreaterThan(20);
    expect(splashes).toBeGreaterThan(20);
  });

  it('the count changes number without moving under Reduce Motion, and pops in at each number without it', () => {
    let s = runTo(round(5), 5 * TICKS_PER_SECOND, fixed(1 / 60));
    s = splashReduce(splashReduce(s, { type: 'pause' }), { type: 'resume' });
    s = splashReduce(s, { type: 'tap' });
    expect(s.hold).toBe('count');
    const numbers: number[] = [], still: number[] = [], moving: number[] = [];
    while (s.hold === 'count') {
      numbers.push(hudOf(s).count!);
      still.push(countScale(s, true));
      moving.push(countScale(s, false));
      // The count runs while play's own ticks stand still.
      s = splashStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    }
    expect([...new Set(numbers)]).toEqual([3, 2, 1]);
    expect(numbers.length).toBeGreaterThanOrEqual(COUNT_TICKS - 1);
    expect(still.every(x => x === 1)).toBe(true);
    // Each number pops in at 1.3 and settles to 1 before the next.
    expect(Math.max(...moving)).toBe(COUNT_POP);
    for (const n of [3, 2, 1]) {
      const at = numbers.flatMap((k, i) => (k === n ? [moving[i]] : []));
      expect(at[0], `${n}`).toBe(COUNT_POP);
      expect(at[at.length - 1], `${n}`).toBe(1);
    }
    expect(countScale({ hold: 'none', count: 0 }, false)).toBe(1);
  });
});

describe('vibration', () => {
  const base = () => runTo(round(5), 12 * TICKS_PER_SECOND, fixed(1 / 60));
  it('a light tap on a slice and on a big splash, one a frame; none for a miss or a puffer fish', () => {
    const s0 = base();
    // One fruit sliced.
    const one = swipe(withFruit(s0, [{ x: 0, y: 0.5 }]), 1, 0.5);
    expect([splashCues(s0, one), splashFeel(s0, one)]).toEqual([[SLICE_TONE], 'tap']);
    // Two in one swipe: the slices on the way, then the big splash as the finger lifts, each one tap.
    let two = withFruit(s0, [{ x: -0.12, y: 0.5 }, { x: 0.12, y: 0.5 }]);
    two = splashReduce(two, down(2, -0.45, 0.5));
    const cut = splashReduce(two, move(2, 0.45, 0.5));
    expect([splashCues(two, cut), splashFeel(two, cut)]).toEqual([[SLICE_TONE], 'tap']);
    const lifted = splashReduce(cut, up(2));
    expect([splashCues(cut, lifted), splashFeel(cut, lifted)]).toEqual([[BIG_SPLASH_TONE, CHEER_TONE], 'tap']);
    // Both on one frame: one tap.
    expect([splashCues(two, lifted), splashFeel(two, lifted)]).toEqual([[SLICE_TONE, BIG_SPLASH_TONE, CHEER_TONE], 'tap']);
    // A puffer fish sliced: its puff, and no tap.
    const puffed = swipe(withPuffer(s0, 0, 0.5), 3, 0.5);
    expect(puffed.puffed).toBeGreaterThan(s0.puffed);
    expect([splashCues(s0, puffed), splashFeel(s0, puffed)]).toEqual([[PUFF_TONE], null]);
    // A miss: nothing of its own (only the toss splash, if a toss left meanwhile).
    const missed = runTo(withFruit(s0, [{ x: 0.2, y: 0.3 }]), s0.tick + 3 * TICKS_PER_SECOND, fixed(1 / 60));
    expect(missed.missed).toBeGreaterThan(s0.missed);
    expect([splashCues(s0, missed), splashFeel(s0, missed)]).toEqual([missed.tossed > s0.tossed ? [TOSS_TONE] : [], null]);
  });

  /** Plays a slice of the first fruit, a puffer-free stretch of play and the round's end on the real board, recording its cues. */
  function playBoard(reduced: boolean, active = true) {
    runtime.reduced = reduced;
    runtime.states = [];
    const cues: [string, boolean | undefined][] = [], pops: number[] = [], cueFrames: number[] = [];
    let frames = 0, woken = -1;
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active, onResult: () => {}, onEnd: () => {}, width: W, height: H, atmosphere: { timeOfDay: 'night' as const, weather: 'rain' as const }, onTone: (k: string, h?: boolean) => { cues.push([k, h]); cueFrames.push(frames); } };
    act(() => { root = create(<SplashBoard {...props}/>); });
    const frame = (dt: number) => act(() => { frames++; runtime.gl!.onFrame(renderer, 1, 1, dt); });
    const handlers = () => root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
    const first = tossesOf(round(5))[0], apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    for (let k = 0; k < apex; k++) frame(1 / TICKS_PER_SECOND);
    const view = splashView(W, H), at = objectAt(first, apex), a = lagoonToScreen(view, at.x - 0.3, at.y), b = lagoonToScreen(view, at.x + 0.3, at.y);
    act(() => { handlers().down(1, a.x, a.y); handlers().move(1, b.x, b.y); handlers().up(1); });
    const touched = frames;
    for (let k = 0; k < 600; k++) {
      frame(1 / 60);
      const count = root!.root.findAll(n => n.props.testID === 'splash-count' && typeof n.type === 'string')[0];
      if (count) pops.push((count.children[0] as unknown as { props: { style: { transform: { scale: number }[] }[] } }).props.style[1].transform[0].scale);
      if (k === 100) { act(() => { root!.update(<SplashBoard {...props} active={false}/>); }); act(() => { root!.update(<SplashBoard {...props} active/>); }); woken = frames; frame(1 / 60); act(() => { runtime.gl!.onFrame(renderer, 1, 1, 0); }); }
      if (k === 102) act(() => { handlers().tap(); });
    }
    const states = runtime.states;
    act(() => root?.unmount());
    root = undefined;
    return { cues, pops, states, cueFrames, woken, touched };
  }

  it('the real board sends one cue for the slice, with no vibration of its own; inactive, it sends none', () => {
    const shown = playBoard(false);
    // The slice's sound, and a toss splash for each toss that left, every one with no vibration of its own.
    expect(shown.cues.filter(([k]) => k !== TOSS_TONE)).toEqual([[SLICE_TONE, false]]);
    expect(shown.cues.filter(([k]) => k === TOSS_TONE).length).toBe((JSON.parse(shown.states[shown.states.length - 1]) as SplashState).tossed);
    expect(shown.cues.every(([, h]) => h === false)).toBe(true);
    // The slice sounds in the very frame that applies its touches, the next one drawn after them.
    expect(shown.cueFrames[shown.cues.findIndex(([k]) => k === SLICE_TONE)]).toBe(shown.touched + 1);
    // A board that is not in front sends nothing, until the test brings it to the front at its 100th frame.
    const inactive = playBoard(false, false);
    expect(inactive.cueFrames.filter(f => f <= inactive.woken)).toEqual([]);
    expect(inactive.cues.some(([k]) => k === SLICE_TONE)).toBe(false);
  });

  it('under Reduce Motion the board plays the same round, frame for frame, and its count holds still', () => {
    const moving = playBoard(false), still = playBoard(true);
    expect(still.states.length).toBeGreaterThan(600);
    expect(still.states.findIndex((s, i) => s !== moving.states[i]), 'first frame whose state differs').toBe(-1);
    expect(still.states.length).toBe(moving.states.length);
    expect(moving.pops.length).toBeGreaterThan(20);
    expect(Math.max(...moving.pops)).toBeGreaterThan(1.2);
    expect(still.pops.length).toBe(moving.pops.length);
    expect(still.pops.every(p => p === 1)).toBe(true);
  });
});
