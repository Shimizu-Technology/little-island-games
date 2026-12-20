/**
 * The lesson as the "Show me" sheet mounts it: nothing is built until the sheet draws, the real
 * lesson round drives the game's 3D stage every frame, it rests, fades and starts again, Reduce
 * Motion gives one still drawn once, and closing the sheet frees the stage. The GL surface and the
 * stage are stand-ins that record what the lesson asks of them; the round itself is real.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrossingRound } from '../src/arcade/games/crab-crossing/play/scene';
import type { LessonRound } from '../src/arcade/games/crab-crossing/play/lesson';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Stage = { args: unknown[]; updates: { round: CrossingRound; tick: number; dt: number; reduced: boolean }[]; renders: number; disposed: boolean };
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
      useLayoutEffect(() => { if (runtime.eager && !p.active) runtime.gl!.onFrame({} as never, 1200, 900, 0); }, [p.active]);
      return null;
    },
  };
});
vi.mock('../src/arcade/games/crab-crossing/play/scene', () => ({
  CrossingStage: class {
    me: Stage;
    constructor(...args: unknown[]) {
      this.me = { args, updates: [], renders: 0, disposed: false };
      runtime.stages.push(this.me);
    }
    update(round: CrossingRound, dt: number, _w: number, _h: number, reduced: boolean) {
      this.me.updates.push({ round, tick: round.state.tick, dt, reduced });
    }
    render() {
      this.me.renders++;
    }
    dispose() {
      this.me.disposed = true;
    }
  },
}));

const { CrossingLesson, LESSON_FADE, LESSON_REST } = await import('../src/arcade/games/crab-crossing/play/ShowMe');
const { COUNTING_LESSON, CROSSING_LESSON } = await import('../src/arcade/games/crab-crossing/play/lesson');

const FRAME = 1 / 60;
const renderer = {} as never;
const frame = (dt = FRAME) => runtime.gl!.onFrame(renderer, 1200, 900, dt);
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  runtime.eager = false;
  runtime.screen = { width: 402, height: 874, fontScale: 1 };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.gl = null;
  runtime.stages = [];
  runtime.reduced = false;
  runtime.fades = [];
  runtime.cover = null;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
const mount = async (learning = false, active?: boolean) => {
  await act(async () => { tree = create(<CrossingLesson learning={learning} outfit="sunhat" active={active}/>); });
};
const setActive = async (active: boolean) => {
  await act(async () => tree!.update(<CrossingLesson learning={false} outfit="sunhat" active={active}/>));
};
/** Whether the lesson has a GL surface at all. */
const surfaced = () => tree!.root.findAll(n => n.props.testID === 'crossing-lesson-gl').length > 0;
/** Frames until the finished round has rested and the veil is fully over it. */
const toCovered = () => {
  const toEnd = Math.ceil(CROSSING_LESSON.end / 240 / FRAME);
  for (let i = 0; i < toEnd; i++) frame();
  for (let t = 0; t < LESSON_REST + FRAME; t += FRAME) frame();
};
const round = (s: Stage) => s.updates.at(-1)!.round as LessonRound;

describe('the Show me lesson on screen', () => {
  it('builds nothing until the sheet draws, then drives the 3D stage with the real round every frame', async () => {
    await mount();
    expect(runtime.stages).toHaveLength(0);
    expect(runtime.gl!.active).toBe(true);
    frame();
    expect(runtime.stages).toHaveLength(1);
    const [stage] = runtime.stages;
    // W1-1's world, the child's own look, no finish or best mark, and Kiko in the chosen outfit.
    expect(stage.args.slice(1)).toEqual(['w1', { look: 'look' }, null, 'sunhat']);
    for (let i = 0; i < 60; i++) frame();
    expect(stage.renders).toBe(61);
    expect(stage.updates.every(u => u.dt === FRAME && !u.reduced)).toBe(true);
    const r = round(stage);
    expect(r.lesson).toBe(CROSSING_LESSON);
    // A second of play has passed in the rules: time moves only through the lesson's own round.
    expect(r.tick).toBe(Math.round(61 * FRAME * 240));
    expect(stage.updates.map(u => u.tick)).toEqual([...stage.updates.map(u => u.tick)].sort((a, b) => a - b));
  });

  it('rests at the end, fades, starts again with a fresh round and frees the old stage', async () => {
    await mount();
    frame();
    const first = runtime.stages[0];
    const toEnd = Math.ceil(CROSSING_LESSON.end / 240 / FRAME);
    for (let i = 0; i < toEnd; i++) frame();
    expect(round(first).done).toBe(true);
    expect(runtime.fades).toEqual([]);
    for (let t = 0; t < LESSON_REST + FRAME; t += FRAME) frame();
    expect(runtime.fades).toEqual([1]);
    expect(runtime.stages).toHaveLength(1);
    for (let t = 0; t < LESSON_FADE + FRAME; t += FRAME) frame();
    expect(runtime.fades).toEqual([1, 0]);
    expect(runtime.stages).toHaveLength(2);
    expect(first.disposed).toBe(true);
    const second = runtime.stages[1];
    expect(round(second)).not.toBe(round(first));
    // From the start again: only the frames since the swap have passed.
    expect(round(second).tick).toBeLessThanOrEqual(5 * 4);
  });

  it('frees the stage when the sheet closes', async () => {
    await mount();
    frame();
    frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages.map(s => s.disposed)).toEqual([true]);
  });

  it('with Reduce Motion is one still, of the Islander on the log, drawn once and never moved', async () => {
    runtime.reduced = true;
    await mount();
    // The surface draws one still frame when it is not live (kit3d/GLStage).
    expect(runtime.gl!.active).toBe(false);
    frame(0);
    const [stage] = runtime.stages;
    const r = round(stage);
    // Exactly the still's tick: the last step never runs past it.
    expect(r.tick).toBe(CROSSING_LESSON.still);
    expect(r.state.row).toBe(4);
    expect(r.state.ride).not.toBeNull();
    // Laid out with the camera following (reduced), then drawn with no time passing.
    expect(stage.updates.every(u => u.reduced)).toBe(true);
    expect(stage.updates.at(-1)!.dt).toBe(0);
    expect(stage.renders).toBe(1);
    const at = r.state;
    frame(0);
    expect(round(stage).state).toBe(at);
    expect(runtime.fades).toEqual([]);
  });

  it('turning Reduce Motion on starts a new showing as the still', async () => {
    await mount();
    frame();
    runtime.reduced = true;
    await act(async () => tree!.update(<CrossingLesson learning={false} outfit="sunhat"/>));
    expect(runtime.stages[0].disposed).toBe(true);
    frame(0);
    expect(runtime.stages).toHaveLength(2);
    expect(round(runtime.stages[1]).state.ride).not.toBeNull();
  });

  it('shows the still when the setting arrives after the lesson has begun, even if the stage draws it at once', async () => {
    // The app asks the system for this setting, so every sheet opens without it and hears the answer a moment later.
    runtime.eager = true;
    await mount();
    frame();
    runtime.reduced = true;
    await act(async () => tree!.update(<CrossingLesson learning={false} outfit="sunhat"/>));
    // The stage has drawn its one frame, and nothing asks it for another: it is the still, in the scene that stays.
    expect(runtime.stages.map(s => s.disposed)).toEqual([true, false]);
    expect(round(runtime.stages[1]).tick).toBe(CROSSING_LESSON.still);
    expect(runtime.stages[1].renders).toBe(1);
  });

  it('has no GL surface while not active, frees the stage, and starts from the beginning when active again', async () => {
    await mount(false, true);
    expect(surfaced()).toBe(true);
    frame();
    for (let i = 0; i < 120; i++) frame();
    const first = runtime.stages[0];
    expect(round(first).tick).toBeGreaterThan(100);
    // The app goes to the background, or the sheet starts to close: the surface goes, and so does the stage.
    await setActive(false);
    expect(surfaced()).toBe(false);
    expect(first.disposed).toBe(true);
    expect(runtime.stages).toHaveLength(1);
    // Back again: a new surface, and the first frame builds a fresh showing from the start.
    await setActive(true);
    expect(surfaced()).toBe(true);
    expect(runtime.stages).toHaveLength(1);
    frame();
    expect(runtime.stages).toHaveLength(2);
    const second = runtime.stages[1];
    expect(round(second)).not.toBe(round(first));
    expect(round(second).tick).toBeLessThanOrEqual(4);
    expect(second.disposed).toBe(false);
  });

  it("keeps the showing when the screen behind it redraws, though a fresh profile's look is a new object each time", async () => {
    await mount();
    frame();
    for (let i = 0; i < 60; i++) frame();
    const first = runtime.stages[0];
    const tick = round(first).tick;
    await act(async () => tree!.update(<CrossingLesson learning={false} outfit="sunhat"/>));
    frame();
    expect(runtime.stages).toHaveLength(1);
    expect(first.disposed).toBe(false);
    expect(round(first).tick).toBeGreaterThan(tick);
  });

  it('starts inactive with no surface and builds nothing', async () => {
    await mount(false, false);
    expect(surfaced()).toBe(false);
    expect(runtime.stages).toHaveLength(0);
  });

  it('going inactive in the middle of a fade lifts the veil, so the next showing is seen', async () => {
    await mount();
    frame();
    toCovered();
    expect(runtime.fades).toEqual([1]);
    expect(runtime.cover!.value).toBe(1);
    await setActive(false);
    expect(runtime.cover!.value).toBe(0);
    await setActive(true);
    frame();
    expect(runtime.cover!.value).toBe(0);
  });

  it('turning Reduce Motion on in the middle of a fade lifts the veil off the still', async () => {
    await mount();
    frame();
    toCovered();
    expect(runtime.cover!.value).toBe(1);
    const stops = runtime.cover!.stops;
    runtime.reduced = true;
    await act(async () => tree!.update(<CrossingLesson learning={false} outfit="sunhat"/>));
    // The running fade is stopped and the veil put back to clear.
    expect(runtime.cover!.stops).toBeGreaterThan(stops);
    expect(runtime.cover!.value).toBe(0);
    frame(0);
    expect(runtime.stages.at(-1)!.renders).toBe(1);
    expect(runtime.cover!.value).toBe(0);
  });

  it('Number Lagoon shows its own lesson, in its own world', async () => {
    await mount(true);
    frame();
    const [stage] = runtime.stages;
    expect(stage.args.slice(1)).toEqual(['learn', { look: 'look' }, null, 'sunhat']);
    expect(round(stage).lesson).toBe(COUNTING_LESSON);
  });
});

describe('the size of the picture', () => {
  const heightOn = async (width: number, height: number) => {
    runtime.screen = { width, height, fontScale: 1 };
    await act(async () => { tree = create(<CrossingLesson learning={false}/>); });
    const { style } = tree!.root.findByProps({ testID: 'crossing-lesson' }).props;
    await act(async () => tree!.unmount());
    tree = undefined;
    runtime.screen = { width: 402, height: 874, fontScale: 1 };
    expect(style).toMatchObject({ width: '100%' });
    return style.height;
  };
  it('keeps its own shape upright, and fits above the pinned start button on a short, wide screen', async () => {
    expect(await heightOn(320, 568)).toBe(183);
    expect(await heightOn(744, 1133)).toBe(360);
    // The sheet has 176 pt between the picture's top and the footer here.
    expect(await heightOn(667, 375)).toBe(176);
  });
});
