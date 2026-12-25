/**
 * splash p1.14 (issue #482; design note §3, "The swap"): one touch script played on the board with the stand-in world
 * and again with the 3D lagoon gives identical engine results: the same state behind every drawn frame, the same score
 * shown, and the same `onEnd` and `onResult`. The world only draws the frame; it never reads or changes the round.
 *
 * Planted fault (fails here): a board that steps the round a hair differently when it draws the lagoon (dt × 1.001 for
 * the 'lagoon' stage) gives a different state behind a later frame.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import type { SplashStage } from '../src/arcade/games/fruit-splash/play/choose';
import { round, tossesOf } from './fixtures/splash';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, states: [] as string[] }));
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
  return { ...real, splashFrame: (s: SplashState, ...rest: Parameters<typeof real.splashFrame> extends [unknown, ...infer R] ? R : never) => { runtime.states.push(JSON.stringify(s)); return real.splashFrame(s, ...rest); } };
});

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.states = []; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

type Played = { states: string[]; scores: string[]; ends: unknown[]; results: unknown[] };
/**
 * One touch script: a slice through the first fruit at its apex, a two-finger zig-zag over the band while the next tosses
 * fly, a still finger, and a lift, then on to the round's end (or Finish in Free Play), at uneven frame lengths.
 */
function play(stage: SplashStage, level: 'w1-1' | 'endless'): Played {
  const ends: unknown[] = [], results: unknown[] = [], scores: string[] = [];
  runtime.states = [];
  const props = { level: level === 'endless' ? level : splashLevel(level), seed: 5, helper: false, active: true, onResult: (r: unknown) => results.push(r), onEnd: (r: unknown) => ends.push(r), width: W, height: H, stage };
  act(() => { root = create(<SplashBoard {...props}/>); });
  const frame = (dt: number) => act(() => { runtime.gl!.onFrame(renderer, 1, 1, dt); });
  const score = () => root!.root.findAll(n => n.props.testID === 'splash-score' && typeof n.type === 'string')[0]?.props.accessibilityLabel as string;
  const handlers = () => root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
  const view = splashView(W, H), first = tossesOf(round(5))[0];
  const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
  for (let k = 0; k < apex; k++) frame(1 / TICKS_PER_SECOND);
  const at = objectAt(first, apex), a = lagoonToScreen(view, at.x - 0.3, at.y), b = lagoonToScreen(view, at.x + 0.3, at.y);
  act(() => { handlers().down(1, a.x, a.y); handlers().move(1, b.x, b.y); handlers().up(1); });
  scores.push(score());
  const dts = [1 / 60, 1 / 30, 1 / 120, 1 / 45, 1 / 60];
  for (let k = 0; k < 900; k++) {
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
  if (level === 'endless') {
    const finish = root!.root.findAll(n => String(n.type) === 'Button' && n.props.label === 'Finish')[0];
    act(() => { finish.props.onPress(); });
  }
  for (let k = 0; k < 5000 && !results.length; k++) frame(1 / 60);
  scores.push(score());
  act(() => root?.unmount());
  root = undefined;
  return { states: runtime.states, scores, ends, results };
}

describe('the swap: stand-in and 3D lagoon', () => {
  for (const level of ['w1-1', 'endless'] as const) {
    it(`plays one touch script to identical engine results on either world (${level})`, () => {
      const standIn = play('stand-in', level), lagoon = play('lagoon', level);
      expect(standIn.states.length).toBeGreaterThan(1000);
      expect(lagoon.states.length).toBe(standIn.states.length);
      const first = lagoon.states.findIndex((s, i) => s !== standIn.states[i]);
      expect(first, 'first frame whose state differs').toBe(-1);
      expect(lagoon.scores).toEqual(standIn.scores);
      expect(standIn.results).toHaveLength(1);
      expect(lagoon.ends).toEqual(standIn.ends);
      expect(lagoon.results).toEqual(standIn.results);
      // The script scored: the slice and the zig-zag cut fruit, so the comparison is of a round that happened.
      expect((standIn.results[0] as { score: number }).score).toBeGreaterThan(0);
    }, 120000);
  }
});
