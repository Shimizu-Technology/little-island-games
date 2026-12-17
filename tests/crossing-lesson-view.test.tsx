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
  fades: [] as number[],
}));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} }
  return {
    View: 'View',
    Animated: {
      View: 'AnimatedView',
      Value,
      timing: (_: unknown, o: { toValue: number }) => ({ start: () => { runtime.fades.push(o.toValue); } }),
    },
  };
});
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => runtime.reduced }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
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
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.gl = null;
  runtime.stages = [];
  runtime.reduced = false;
  runtime.fades = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
const mount = async (learning = false) => {
  await act(async () => { tree = create(<CrossingLesson learning={learning} outfit="sunhat"/>); });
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
    expect(stage.args.slice(1)).toEqual(['w1', 'look', null, 'sunhat']);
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
    expect(r.tick).toBeGreaterThanOrEqual(CROSSING_LESSON.still);
    expect(r.tick).toBeLessThan(CROSSING_LESSON.still + 4);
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

  it('Number Lagoon shows its own lesson, in its own world', async () => {
    await mount(true);
    frame();
    const [stage] = runtime.stages;
    expect(stage.args.slice(1)).toEqual(['learn', 'look', null, 'sunhat']);
    expect(round(stage).lesson).toBe(COUNTING_LESSON);
  });
});
