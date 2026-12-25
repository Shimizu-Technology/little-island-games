/**
 * splash p1.15 (issue #483; spec-fruit-splash "Flip"): Flip has no game effect. One touch script played on the real
 * board with the 3D lagoon, once with Flip drawn and once with Flip removed (his pose stubbed to one still pose and his
 * body taken out of the lagoon), gives identical engine results: the same state behind every drawn frame, the same
 * score shown, and the same `onEnd` and `onResult`. The script reaches tosses, a big splash, a sliced puffer fish and
 * the round's end, so every pose of his is drawn on the "on" side.
 *
 * Planted fault (fails here): `dolphinAt` nudging the latest toss's sideways speed as he leaps (a pose that reaches back
 * into the round).
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash } from '../src/arcade/games/fruit-splash/splash/engine';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { tossesOf } from './fixtures/splash';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, states: [] as string[], last: null as null | SplashState, flip: true, poses: new Set<string>(), worlds: [] as { flipRoot: { parent: unknown } }[] }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
// The engine's state behind every drawn frame, as the board hands it to the world's frame.
vi.mock('../src/arcade/games/fruit-splash/play/frame', async original => {
  const real = await original<typeof import('../src/arcade/games/fruit-splash/play/frame')>();
  return { ...real, splashFrame: (s: SplashState, ...rest: Parameters<typeof real.splashFrame> extends [unknown, ...infer R] ? R : never) => { runtime.states.push(JSON.stringify(s)); runtime.last = s; return real.splashFrame(s, ...rest); } };
});
// Flip on: his real pose. Flip off: one still pose, whatever the round does.
vi.mock('../src/arcade/games/fruit-splash/play/dolphin', async original => {
  const real = await original<typeof import('../src/arcade/games/fruit-splash/play/dolphin')>();
  return {
    ...real,
    dolphinAt: (...a: Parameters<typeof real.dolphinAt>) => {
      if (!runtime.flip) return { x: 0, y: real.REST_Y, z: real.FLIP_Z, pitch: 0, roll: 0, pose: 'rest' as const };
      const d = real.dolphinAt(...a);
      runtime.poses.add(d.pose);
      return d;
    },
  };
});
// Flip off: his body is taken out of the lagoon, so nothing of him is drawn.
vi.mock('../src/arcade/games/fruit-splash/three/LagoonWorld', async original => {
  const real = await original<typeof import('../src/arcade/games/fruit-splash/three/LagoonWorld')>();
  class Lagoon extends real.LagoonWorld {
    constructor(...a: ConstructorParameters<typeof real.LagoonWorld>) {
      super(...a);
      if (!runtime.flip) this.flipRoot.removeFromParent();
      runtime.worlds.push(this);
    }
  }
  return { ...real, LagoonWorld: Lagoon };
});

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.states = []; runtime.poses = new Set(); runtime.worlds = []; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); runtime.flip = true; });

type Played = { states: string[]; scores: string[]; ends: unknown[]; results: unknown[]; last: SplashState };
/** Free Play's first toss of two fruit, and a tick while both are up and rising or near their highest. */
function firstPair() {
  const all = tossesOf(createSplash('endless', 5, false)).filter(o => o.kind === 'fruit');
  const byToss = new Map<number, typeof all>();
  for (const o of all) byToss.set(o.toss, [...(byToss.get(o.toss) ?? []), o]);
  const pair = [...byToss.values()].find(g => g.length >= 2)!.slice(0, 2);
  const apex = (o: (typeof pair)[number]) => o.launch + Math.round((o.vy / o.pull) * TICKS_PER_SECOND);
  return { pair, tick: Math.round((apex(pair[0]) + apex(pair[1])) / 2) };
}
/**
 * One touch script: one swipe through Free Play's first two-fruit toss (a big splash), a two-finger zig-zag over the band
 * while the next tosses fly, a still finger, and a lift, then Finish and on to the round's end, at uneven frame lengths.
 */
function play(flip: boolean): Played {
  runtime.flip = flip;
  runtime.states = [];
  const ends: unknown[] = [], results: unknown[] = [], scores: string[] = [];
  const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult: (r: unknown) => results.push(r), onEnd: (r: unknown) => ends.push(r), width: W, height: H, stage: 'lagoon' as const };
  act(() => { root = create(<SplashBoard {...props}/>); });
  const frame = (dt: number) => act(() => { runtime.gl!.onFrame(renderer, 1, 1, dt); });
  const score = () => root!.root.findAll(n => n.props.testID === 'splash-score' && typeof n.type === 'string')[0]?.props.accessibilityLabel as string;
  const handlers = () => root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
  const view = splashView(W, H), { pair, tick } = firstPair();
  frame(1 / TICKS_PER_SECOND);
  for (let k = 0; k < 20000 && runtime.last!.tick < tick; k++) frame(1 / TICKS_PER_SECOND);
  // A straight line through both fruit, from beyond the first to beyond the second.
  const [p0, p1] = pair.map(o => objectAt(o, runtime.last!.tick)), dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
  const a = lagoonToScreen(view, p0.x - (0.15 * dx) / len, p0.y - (0.15 * dy) / len), b = lagoonToScreen(view, p1.x + (0.15 * dx) / len, p1.y + (0.15 * dy) / len);
  act(() => { handlers().down(1, a.x, a.y); handlers().move(1, b.x, b.y); handlers().up(1); });
  scores.push(score());
  const dts = [1 / 60, 1 / 30, 1 / 120, 1 / 45, 1 / 60];
  for (let k = 0; k < 2400; k++) {
    frame(dts[k % dts.length]);
    if (k % 3 === 0) {
      const h = handlers(), u = (k % 60) / 60, y = 0.25 + 0.45 * Math.abs(Math.sin(k / 9));
      const p = lagoonToScreen(view, -0.4 + 0.8 * u, y), q = lagoonToScreen(view, 0.4 - 0.8 * u, 0.7 - y / 2);
      act(() => {
        if (k % 60 === 0) { h.down(2, p.x, p.y); h.down(3, q.x, q.y); } else { h.move(2, p.x, p.y); h.move(3, q.x, q.y); }
        if (k % 60 === 57) { h.up(2); h.up(3); }
      });
    }
    if (k % 30 === 0) scores.push(score());
  }
  const finish = root!.root.findAll(n => String(n.type) === 'Button' && n.props.label === 'Finish')[0];
  act(() => { finish.props.onPress(); });
  for (let k = 0; k < 5000 && !results.length; k++) frame(1 / 60);
  scores.push(score());
  act(() => root?.unmount());
  root = undefined;
  return { states: runtime.states, scores, ends, results, last: JSON.parse(runtime.states[runtime.states.length - 1]) as SplashState };
}

describe('Flip on and off: one touch script, identical engine results', () => {
  it('gives the same state behind every frame, the same scores shown, and the same onEnd and onResult', () => {
    const on = play(true), poses = [...runtime.poses].sort();
    const drawn = runtime.worlds.map(w => w.flipRoot.parent !== null);
    runtime.worlds = [];
    const off = play(false);
    // Flip's body is in the lagoon on the "on" side and out of it on the "off" side.
    expect(drawn).toEqual([true]);
    expect(runtime.worlds.map(w => w.flipRoot.parent !== null)).toEqual([false]);
    // The "on" round reached every moment Flip answers: tosses, a big splash, a sliced puffer fish and the round's end.
    expect(poses).toEqual(['cheer', 'end', 'flip', 'rest']);
    expect(on.last.bigSplashes).toBeGreaterThan(0);
    expect(on.last.puffed).toBeGreaterThan(0);
    expect(on.last.phase).toBe('done');
    expect(on.states.length).toBeGreaterThan(2000);
    expect(off.states.length).toBe(on.states.length);
    expect(off.states.findIndex((s, i) => s !== on.states[i]), 'first frame whose state differs').toBe(-1);
    expect(off.scores).toEqual(on.scores);
    expect(on.results).toHaveLength(1);
    expect(off.ends).toEqual(on.ends);
    expect(off.results).toEqual(on.results);
  }, 120000);
});
