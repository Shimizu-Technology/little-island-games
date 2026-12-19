/**
 * p2.11 (issue #195), VoiceOver in the flying worlds (spec: Controls and access). A double-tap lifts, and the
 * screen reader hears "Tap to fly", the 3, 2, 1 count, each hit with the hearts left, every fifth tree and the
 * result: never on every frame, everything one frame brings as one line, and no tree read while a hit still is.
 *
 * The words are pinned here, exactly. Flights are flown through the real engine (play/controller.ts) and through
 * the real board with a screen-reader stand-in; the 3D stage and GL surface are stand-ins, as in
 * tests/flight-play-board.test.tsx. Screen-reader text only: none of these lines is recorded audio.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  reader: true,
  readerChanged: null as null | ((on: boolean) => void),
  said: [] as { frame: number; words: string }[],
  frame: 0,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | FlightView,
  clock: 0,
}));
vi.mock('react-native', () => ({
  View: 'View',
  Platform: { get OS() { return runtime.os; } },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
    addEventListener: (_: string, on: (v: boolean) => void) => {
      runtime.readerChanged = on;
      return { remove() {} };
    },
    announceForAccessibility: (words: string) => runtime.said.push({ frame: runtime.frame, words }),
  },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    setClearTop() {}
    update(v: FlightView) { runtime.view = v; }
    render() {}
    dispose() {}
  },
}));
// The native surface's gesture (Surface.native.tsx) as a pass-through: only its screen-reader action is under test.
vi.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = {};
  for (const k of ['enabled', 'shouldCancelWhenOutside', 'onTouchesDown', 'onTouchesUp', 'onTouchesCancelled']) chain[k] = () => chain;
  return { Gesture: { Manual: () => chain }, GestureDetector: ({ children }: { children: React.ReactNode }) => children };
});
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a) }));

const { FlightBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { FlightSurface: NativeSurface } = await import('../src/arcade/games/fruit-bat-flight/play/Surface.native');
const { FlightRun } = await import('../src/arcade/games/fruit-bat-flight/play/controller');
const { FLIGHT_SAY, FlightAnnouncer, HIT_HOLD, TREES_EVERY } = await import('../src/arcade/games/fruit-bat-flight/play/voice');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');
const { decodeSteps } = await import('../src/arcade/games/fruit-bat-flight/flight/bot');
const { DT } = await import('../src/arcade/games/fruit-bat-flight/flight/tuning');
type Level = NonNullable<ReturnType<typeof flightLevel>>;

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;

describe('the words, pinned', () => {
  it('says exactly these, and nothing a game of another kind would', () => {
    expect(FLIGHT_SAY.tapToFly).toBe('Tap to fly.');
    expect([3, 2, 1].map((n) => FLIGHT_SAY.count(n as 3 | 2 | 1))).toEqual(['3.', '2.', '1.']);
    expect([2, 1, 0].map(FLIGHT_SAY.hit)).toEqual(['Bump! 2 hearts left.', 'Bump! 1 heart left.', 'Bump! No hearts left.']);
    expect([5, 1].map(FLIGHT_SAY.hearts)).toEqual(['5 hearts left.', '1 heart left.']);
    expect(FLIGHT_SAY.trees(5, 12)).toBe('5 of 12 trees.');
    expect(FLIGHT_SAY.trees(25, null)).toBe('25 trees.');
    const detail = '12 palms passed · 3 golden fruit · 1 hits';
    expect(FLIGHT_SAY.result({ outcome: 'cleared', score: 40, detail }, false)).toBe('You made it! 12 palms passed, 3 golden fruit, 1 hits.');
    expect(FLIGHT_SAY.result({ outcome: 'game-over', score: 9, detail }, false)).toBe('Out of hearts. 12 palms passed, 3 golden fruit, 1 hits.');
    expect(FLIGHT_SAY.result({ outcome: 'stopped', score: 61, detail }, true)).toBe('Finished. Score 61. 12 palms passed, 3 golden fruit, 1 hits.');
    expect(TREES_EVERY).toBe(5);
    expect(HIT_HOLD).toBe(2.5);
  });
});

type Said = { t: number; words: string };
/**
 * Flies `level` through the real controller a drawn frame at a time, as a screen reader hears it. `taps` replays
 * a proved clear; without it the child taps only from "Tap to fly" (so hits trees until out of hearts), and
 * `finishAt` ends Endless at that many trees. Every `pauseEvery` seconds of flight it pauses and comes back.
 */
function fly(level: Level | 'endless', o: { proved?: boolean; finishAt?: number; pauseEvery?: number; helper?: boolean } = {}) {
  const said: Said[] = [];
  const run = new FlightRun(level, 0, o.helper ?? false);
  let t = 0;
  run.configure({ active: true, helper: o.helper ?? false, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onSay: (words) => said.push({ t, words }) });
  const proof = level === 'endless' ? proofs.endless.seeds[String(run.seed)].off : proofs.levels[level.id][String(run.seed)].clear.off;
  const steps = o.proved ? decodeSteps(proof).filter((s) => s.input === 'tap') : [];
  let k = 0, flown = 0, frames = 0;
  while (!run.result() && frames++ < 60 * 600) {
    const st = run.state;
    if (o.proved) {
      while (k < steps.length && steps[k].time <= st.time) {
        run.tap();
        k++;
      }
      if (st.phase === 'ready') run.tap();
    } else if (st.phase === 'start' || st.phase === 'hover' || st.phase === 'ready') run.tap();
    if (o.finishAt !== undefined && st.passed >= o.finishAt) run.finish();
    // Proved taps land on their tick; otherwise one drawn frame.
    const dt = o.proved && k < steps.length ? Math.max(1, Math.min(4, steps[k].time - st.time)) * DT : FRAME;
    t += dt;
    run.step(dt);
    if (o.pauseEvery && run.state.phase === 'fly' && (flown += dt) > o.pauseEvery) {
      flown = 0;
      run.hold();
    }
  }
  return { said, run };
}
const trees = (said: Said[]) => said.filter((s) => / trees\.( |$)/.test(s.words));
const hits = (said: Said[]) => said.filter((s) => s.words.includes('Bump!'));

describe('a flight as a screen reader hears it', () => {
  it('a proved clear: "Tap to fly", every fifth tree against the target, and the result, each word exact', () => {
    const { said, run } = fly(W11, { proved: true });
    const r = run.result()!;
    expect(r.outcome).toBe('cleared');
    expect(said[0].words).toBe('Tap to fly.');
    const fifths = Array.from({ length: Math.floor(W11.target / TREES_EVERY) }, (_, i) => FLIGHT_SAY.trees((i + 1) * TREES_EVERY, W11.target));
    expect(trees(said).map((s) => s.words.match(/\d+ of \d+ trees\./)![0])).toEqual(fifths);
    expect(said[said.length - 1].words.endsWith(FLIGHT_SAY.result(r, false))).toBe(true);
    // Far fewer lines than trees or frames: nothing is said on every tree.
    expect(said.length).toBeLessThan(W11.target);
  });

  it('every hit with the hearts left, and never a tree while a hit is still being read', () => {
    for (const id of ['w1-1', 'w3-4', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      const { said, run } = fly(level);
      expect(run.result()!.outcome, id).toBe('game-over');
      const bumps = hits(said);
      expect(bumps.length, id).toBe(run.state.lives.hit);
      expect(bumps.map((s) => s.words.match(/Bump! [^.]*\./)![0]), id).toEqual(
        Array.from({ length: bumps.length }, (_, i) => FLIGHT_SAY.hit(run.state.lives.maxHearts - i - 1)),
      );
      for (const b of bumps)
        for (const tr of trees(said)) if (tr.t > b.t) expect(tr.t - b.t, `${id}: a tree read ${(tr.t - b.t).toFixed(2)} s into a hit`).toBeGreaterThanOrEqual(HIT_HOLD);
      expect(said[said.length - 1].words.endsWith(FLIGHT_SAY.result(run.result()!, false)), id).toBe(true);
      // Each line is said once: two lines never come from one frame.
      expect(new Set(said.map((s) => s.t)).size, id).toBe(said.length);
    }
  });

  it('"Tap to fly" and the 3, 2, 1 count after each pause, then on with the flight', () => {
    const { said, run } = fly(W11, { proved: true, pauseEvery: 3 });
    expect(run.result()!.outcome).toBe('cleared');
    const words = said.map((s) => s.words);
    const resumed = words.flatMap((w, i) => (w === 'Tap to fly.' && i > 0 ? [i] : []));
    expect(resumed.length).toBeGreaterThan(1);
    for (const i of resumed) expect(words.slice(i + 1, i + 4).map((w) => w.match(/^[321]\./)?.[0] ?? w)).toEqual(['3.', '2.', '1.']);
  });

  it('Endless: every fifth tree with no target, and the score in the result when the child finishes', () => {
    const { said, run } = fly('endless', { proved: true, finishAt: 12 });
    const r = run.result()!;
    expect(r.outcome).toBe('stopped');
    // Each a multiple of five, in order, with no target; a fifth tree passed while a hit is read is left out.
    const counts = trees(said).map((s) => Number(s.words.match(/(\d+) trees\./)![1]));
    expect(counts.length).toBeGreaterThan(0);
    counts.forEach((n, i) => {
      expect(n % TREES_EVERY).toBe(0);
      expect(trees(said)[i].words).toContain(FLIGHT_SAY.trees(n, null));
      if (i) expect(n).toBeGreaterThan(counts[i - 1]);
    });
    expect(said[said.length - 1].words.endsWith(FLIGHT_SAY.result(r, true))).toBe(true);
  });

  describe('Helper switched on the Pause sheet: one line on Resume, never a pile-up', () => {
    /** A flight with a screen reader, and the Pause sheet's own steps: pause, switch Helper, resume. */
    function reader(helper: boolean) {
      const said: string[] = [];
      const run = new FlightRun(W11, 0, helper);
      const set = (active: boolean, h: boolean) => run.configure({ active, helper: h, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onSay: (w) => said.push(w) });
      set(true, helper);
      /** Flies, tapping only from "Tap to fly", until the flight has taken `hits` hits; then a moment of flight. */
      const flyUntil = (hits: number) => {
        for (let i = 0; i < 60 * 120 && run.state.lives.hit < hits; i++) {
          if (['start', 'hover', 'ready'].includes(run.state.phase)) run.tap();
          run.step(FRAME);
        }
        run.tap();
        for (let i = 0; i < 20; i++) run.step(FRAME);
        expect(run.state.lives.hit).toBe(hits);
      };
      const switchOnPause = (h: boolean) => {
        set(false, run.helper);
        set(false, h);
        said.length = 0;
        set(true, h);
        return [...said];
      };
      return { run, flyUntil, switchOnPause };
    }

    it('Helper on: the hearts left and "Tap to fly" as one line, said once', () => {
      const { run, flyUntil, switchOnPause } = reader(false);
      flyUntil(0);
      expect(switchOnPause(true)).toEqual(['5 hearts left. Tap to fly.']);
      expect(run.state.phase).toBe('ready');
    });

    it('Helper off after one hit: the hearts left and "Tap to fly", and the flight goes on', () => {
      const { run, flyUntil, switchOnPause } = reader(true);
      flyUntil(1);
      expect(switchOnPause(false)).toEqual(['2 hearts left. Tap to fly.']);
      expect(run.result()).toBeNull();
    });

    it('Helper off after three hits ends the flight: only the result, never "0 hearts left"', () => {
      const { run, flyUntil, switchOnPause } = reader(true);
      flyUntil(3);
      const said = switchOnPause(false);
      const r = run.result()!;
      expect(r.outcome).toBe('game-over');
      expect(said).toEqual([FLIGHT_SAY.result(r, false)]);
      expect(said[0]).toMatch(/^Out of hearts\. /);
      expect(said[0]).not.toContain('hearts left');
    });
  });

  it('goes red for a line every tree: the announcer reads only multiples of five', () => {
    const a = new FlightAnnouncer(12, () => null);
    const s0 = new FlightRun(W11, 0, false).state;
    a.next(s0, s0, FRAME);
    const at = (passed: number) => ({ ...s0, phase: 'fly' as const, passed });
    const lines = [1, 2, 3, 4, 5, 6].map((p) => a.next(at(p - 1), at(p), FRAME));
    expect(lines).toEqual([null, null, null, null, '5 of 12 trees.', null]);
  });
});

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', reader: true, readerChanged: null, said: [], frame: 0, gl: null, view: null, clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const base = { level: W11, seed: 0, helper: false, active: true, onResult: () => {}, onTone: () => {}, width: 390, height: 844 };
async function mount(p: Partial<React.ComponentProps<typeof FlightBoard3D>> = {}) {
  await act(async () => { tree = create(<FlightBoard3D {...base} {...p} />); });
}
async function frame() {
  runtime.frame++;
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 390, 844, gl.active ? FRAME : 0));
  return runtime.view!;
}
const surface = () => tree!.root.find((n: ReactTestInstance) => n.props.testID === 'flight3d-touch' && typeof n.type === 'string');
/** A screen reader's double-tap on the forest. */
const doubleTap = () => act(async () => surface().props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));

describe('the board with VoiceOver on', () => {
  it('the forest is a button whose double-tap lifts, and the reader hears "Tap to fly", hits, fifth trees and the result', async () => {
    await mount();
    await frame();
    expect(surface().props.accessibilityRole).toBe('button');
    expect(runtime.said.map((s) => s.words)).toEqual(['Tap to fly.']);
    // A double-tap lifts: the flight starts.
    await doubleTap();
    let v = await frame();
    expect(v.phase).toBe('fly');
    const y = v.y;
    for (let i = 0; i < 6; i++) v = await frame();
    expect(v.y).toBeGreaterThan(y - 1e-9);
    // A child who taps only from "Tap to fly": hits until out of hearts.
    for (let i = 0; i < 60 * 300 && !['over', 'cleared'].includes(runtime.view!.phase); i++) {
      if (['start', 'hover', 'ready'].includes(runtime.view!.phase)) await doubleTap();
      await frame();
    }
    const words = runtime.said.map((s) => s.words);
    expect(words.filter((w) => w.includes('Bump!')).length).toBe(3);
    expect(words.some((w) => w.includes(FLIGHT_SAY.hit(0)))).toBe(true);
    expect(words[words.length - 1]).toMatch(/Out of hearts\. \d+ palms passed, \d+ golden fruit, 3 hits\.$/);
    // One announcement a frame at most.
    expect(new Set(runtime.said.map((s) => s.frame)).size).toBe(runtime.said.length);
  });

  it('says nothing with no screen reader running, and nothing on the web', async () => {
    runtime.reader = false;
    await mount();
    for (let i = 0; i < 30; i++) await frame();
    expect(runtime.said).toEqual([]);
    // Turned on mid-flight: it starts with where the flight is.
    await act(async () => runtime.readerChanged!(true));
    await frame();
    expect(runtime.said.map((s) => s.words)).toEqual(['Tap to fly.']);
    await act(async () => tree!.unmount());
    tree = undefined;
    runtime.said = [];
    runtime.os = 'web';
    runtime.reader = true;
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
    await mount();
    for (let i = 0; i < 30; i++) await frame();
    expect(runtime.said).toEqual([]);
  });
});

describe('the native surface', () => {
  it("is one button for the whole forest, whose screen-reader activation is a tap, and only while the flight runs", async () => {
    let taps = 0;
    await act(async () => { tree = create(<NativeSurface active label="Forest" tap={() => taps++} />); });
    const view = tree!.root.find((n: ReactTestInstance) => n.props.testID === 'flight3d-touch' && typeof n.type === 'string');
    expect(view.props).toEqual(expect.objectContaining({ accessible: true, accessibilityRole: 'button', accessibilityLabel: 'Forest', accessibilityActions: [{ name: 'activate', label: 'Lift' }] }));
    view.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    view.props.onAccessibilityAction({ nativeEvent: { actionName: 'magicTap' } });
    expect(taps).toBe(1);
    await act(async () => tree!.update(<NativeSurface active={false} label="Forest" tap={() => taps++} />));
    tree!.root.find((n: ReactTestInstance) => n.props.testID === 'flight3d-touch' && typeof n.type === 'string').props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    expect(taps).toBe(1);
  });
});
