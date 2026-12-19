/**
 * p1.08 (issue #217): Rail Parade's lesson as the "Show me" sheet mounts it. Nothing is built until
 * the sheet draws; the real lesson round drives the parade's own 3D stage every frame, with Rilla in
 * the outfit passed in; it rests, fades and starts again; Reduce Motion gives one still drawn once;
 * and while not active there is no GL surface at all. The GL surface and the stage are stand-ins
 * that record what the lesson asks of them; the round itself is real.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { OutfitId } from '../src/arcade/progress';

type Stage = { setup: unknown; updates: { state: ParadeState; dt: number; reduced: boolean }[]; renders: number; disposed: boolean };
const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  stages: [] as Stage[],
  reduced: false,
  eager: false,
  screen: { width: 402, height: 874, fontScale: 1 },
  fades: [] as number[],
  // The veil over the stage: a fade lands at once here, so its value is where the fade was going.
  cover: null as null | { value: number; stops: number },
}));
vi.mock('react-native', () => {
  class Value {
    stops = 0;
    constructor(public value: number) { runtime.cover = this; }
    setValue(v: number) { this.value = v; }
    stopAnimation() { this.stops++; }
  }
  return {
    View: 'View',
    useWindowDimensions: () => runtime.screen,
    Animated: {
      View: 'AnimatedView',
      Value,
      timing: (v: { value: number }, o: { toValue: number }) => ({ start: () => { runtime.fades.push(o.toValue); v.value = o.toValue; } }),
    },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => runtime.reduced }));
// Like a fresh profile's look: equal each time, but a new object on every render.
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ look: 'look' }) }));
vi.mock('../src/arcade/kit3d/GLStage', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      runtime.gl = p;
      // The real stage draws its one still on the first frame after it goes inactive, which can come before React runs its passive effects.
      useLayoutEffect(() => { if (runtime.eager && !p.active) runtime.gl!.onFrame({} as never, 360, 480, 0); }, [p.active]);
      return null;
    },
  };
});
vi.mock('../src/arcade/games/rail-parade/play/scene', () => ({
  ParadeStage: class {
    me: Stage;
    constructor(setup: unknown) {
      this.me = { setup, updates: [], renders: 0, disposed: false };
      runtime.stages.push(this.me);
    }
    update(state: ParadeState, dt: number, _w: number, _h: number, reduced: boolean) {
      this.me.updates.push({ state, dt, reduced });
    }
    render() {
      this.me.renders++;
    }
    dispose() {
      this.me.disposed = true;
    }
  },
}));

const { ParadeLesson, LESSON_FADE, LESSON_REST } = await import('../src/arcade/games/rail-parade/play/ShowMe');
const { RAIL_LESSON } = await import('../src/arcade/games/rail-parade/play/lesson');

const FRAME = 1 / 60;
const renderer = {} as never;
const frame = (dt = FRAME) => runtime.gl!.onFrame(renderer, 360, 480, dt);
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  runtime.eager = false;
  runtime.screen = { width: 402, height: 874, fontScale: 1 };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, stages: [], reduced: false, fades: [], cover: null });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
const lesson = (outfit: OutfitId, active?: boolean) => <ParadeLesson outfit={outfit} active={active}/>;
const mount = async (outfit: OutfitId = 'sunhat', active?: boolean) => {
  await act(async () => { tree = create(lesson(outfit, active)); });
};
const update = async (outfit: OutfitId = 'sunhat', active?: boolean) => {
  await act(async () => tree!.update(lesson(outfit, active)));
};
/** Whether the lesson has a GL surface at all. */
const surfaced = () => tree!.root.findAll(n => n.props.testID === 'parade-lesson-gl').length > 0;
const last = (s: Stage) => s.updates.at(-1)!.state;
const toEnd = () => {
  for (let i = 0; i < Math.ceil(RAIL_LESSON.end / 1000 / FRAME); i++) frame();
};

describe('the Rail Parade lesson on screen', () => {
  it('builds nothing until the sheet draws, then drives the parade stage with the real round every frame', async () => {
    await mount();
    expect(runtime.stages).toHaveLength(0);
    expect(runtime.gl!.active).toBe(true);
    frame();
    expect(runtime.stages).toHaveLength(1);
    const [stage] = runtime.stages;
    // World 1's garden, the child's own look, and Rilla in the chosen outfit.
    expect(stage.setup).toEqual({ world: 'w1', look: { look: 'look' }, outfit: 'sunhat' });
    for (let i = 0; i < 60; i++) frame();
    expect(stage.renders).toBe(61);
    expect(stage.updates.every(u => u.dt === FRAME && !u.reduced)).toBe(true);
    // A second of play has passed in the rules: W1-1, its served seed, moved only by the lesson.
    const s = last(stage);
    expect(s.level).toBe('w1-1');
    expect(s.seed).toBe(RAIL_LESSON.seed);
    expect(s.time).toBe(Math.floor(61 * FRAME * 1000 + 1e-9));
    expect(s.cue).toBe('go');
  });

  it('dresses Rilla in whichever outfit it is given', async () => {
    for (const outfit of ['island', 'explorer', 'starlight'] as const) {
      Object.assign(runtime, { stages: [] });
      await mount(outfit);
      frame();
      expect((runtime.stages[0].setup as { outfit: OutfitId }).outfit, outfit).toBe(outfit);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    // A new outfit while the sheet is open starts a new showing in it.
    Object.assign(runtime, { stages: [] });
    await mount('sunhat');
    frame();
    await update('explorer');
    expect(runtime.stages[0].disposed).toBe(true);
    frame();
    expect((runtime.stages[1].setup as { outfit: OutfitId }).outfit).toBe('explorer');
  });

  it('rests at the end with the parade held, fades, starts again with a fresh round and frees the old stage', async () => {
    await mount();
    frame();
    const first = runtime.stages[0];
    toEnd();
    expect(last(first).time).toBe(RAIL_LESSON.end);
    expect(last(first).body).toHaveLength(5);
    expect(runtime.fades).toEqual([]);
    for (let t = 0; t < LESSON_REST + FRAME; t += FRAME) frame();
    // While it rests the garden gets no time, so the parade holds its last pose.
    expect(first.updates.at(-1)!.dt).toBe(0);
    expect(runtime.fades).toEqual([1]);
    expect(runtime.stages).toHaveLength(1);
    for (let t = 0; t < LESSON_FADE + FRAME; t += FRAME) frame();
    expect(runtime.fades).toEqual([1, 0]);
    expect(runtime.stages).toHaveLength(2);
    expect(first.disposed).toBe(true);
    // From the start again: only the frames since the swap have passed.
    expect(last(runtime.stages[1]).time).toBeLessThanOrEqual(5 * 17);
  });

  it('frees the stage when the sheet closes', async () => {
    await mount();
    frame();
    frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages.map(s => s.disposed)).toEqual([true]);
  });

  it('with Reduce Motion is one still, of the Islander turning into the mango, drawn once and never moved', async () => {
    runtime.reduced = true;
    await mount();
    // The surface draws one still frame when it is not live (kit3d/GLStage).
    expect(runtime.gl!.active).toBe(false);
    frame(0);
    const [stage] = runtime.stages;
    const s = last(stage);
    // Exactly the still's tick: the last step never runs past it.
    expect(s.time).toBe(RAIL_LESSON.still);
    expect(s.direction).toBe('up');
    expect(s.move?.next).toEqual({ col: s.pickup!.col, row: s.pickup!.row });
    // Laid out with the garden settling (reduced), then drawn with no time passing.
    expect(stage.updates.every(u => u.reduced)).toBe(true);
    expect(stage.updates.at(-1)!.dt).toBe(0);
    expect(stage.renders).toBe(1);
    frame(0);
    expect(last(stage)).toBe(s);
    expect(runtime.fades).toEqual([]);
  });

  it('shows the still when the setting arrives after the lesson has begun, even if the stage draws it at once', async () => {
    // The app asks the system for this setting, so every sheet opens without it and hears the answer a moment later.
    runtime.eager = true;
    await mount();
    frame();
    runtime.reduced = true;
    await update();
    // The stage has drawn its one frame, and nothing asks it for another: it is the still, in the garden that stays.
    expect(runtime.stages.map(s => s.disposed)).toEqual([true, false]);
    expect(last(runtime.stages[1]).time).toBe(RAIL_LESSON.still);
    expect(runtime.stages[1].renders).toBe(1);
  });

  it('has no GL surface while not active, frees the stage, and starts from the beginning when active again', async () => {
    await mount('sunhat', true);
    expect(surfaced()).toBe(true);
    for (let i = 0; i < 121; i++) frame();
    const first = runtime.stages[0];
    expect(last(first).time).toBeGreaterThan(1500);
    // The app goes to the background, or the sheet starts to close: the surface goes, and so does the stage.
    await update('sunhat', false);
    expect(surfaced()).toBe(false);
    expect(first.disposed).toBe(true);
    expect(runtime.stages).toHaveLength(1);
    // Back again: a new surface, and the first frame builds a fresh showing from the start.
    await update('sunhat', true);
    expect(surfaced()).toBe(true);
    frame();
    expect(runtime.stages).toHaveLength(2);
    expect(last(runtime.stages[1]).time).toBeLessThanOrEqual(17);
    expect(runtime.stages[1].disposed).toBe(false);
  });

  it('starts inactive with no surface and builds nothing', async () => {
    await mount('sunhat', false);
    expect(surfaced()).toBe(false);
    expect(runtime.stages).toHaveLength(0);
  });

  it("keeps the showing when the screen behind it redraws, though a fresh profile's look is a new object each time", async () => {
    await mount();
    for (let i = 0; i < 61; i++) frame();
    const first = runtime.stages[0], at = last(first).time;
    await update();
    frame();
    expect(runtime.stages).toHaveLength(1);
    expect(first.disposed).toBe(false);
    expect(last(first).time).toBeGreaterThan(at);
  });

  it('going inactive in the middle of a fade lifts the veil, so the next showing is seen', async () => {
    await mount();
    frame();
    toEnd();
    for (let t = 0; t < LESSON_REST + FRAME; t += FRAME) frame();
    expect(runtime.cover!.value).toBe(1);
    await update('sunhat', false);
    expect(runtime.cover!.value).toBe(0);
  });
});

describe('the size of the picture', () => {
  const heightOn = async (width: number, height: number) => {
    runtime.screen = { width, height, fontScale: 1 };
    await act(async () => { tree = create(<ParadeLesson/>); });
    const { style } = tree!.root.findByProps({ testID: 'parade-lesson' }).props;
    await act(async () => tree!.unmount());
    tree = undefined;
    runtime.screen = { width: 402, height: 874, fontScale: 1 };
    expect(style).toMatchObject({ width: '100%' });
    return style.height;
  };
  it('keeps its own shape upright, and fits above the pinned start button on a short, wide screen', async () => {
    expect(await heightOn(320, 568)).toBe(325);
    expect(await heightOn(744, 1133)).toBe(420);
    // The sheet has 176 pt between the picture's top and the footer here.
    expect(await heightOn(667, 375)).toBe(176);
  });
});
