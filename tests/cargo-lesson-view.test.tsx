/**
 * CC1.16 (issue #264): Canoe Cargo's "Show me" as the sheet mounts it. Nothing is built until the sheet draws; the
 * real lesson round drives the harbor's own stage every frame, with the child's look and Poko in the chosen outfit,
 * in the lesson level's own harbor; a thumb sits in the clear room under the hold while it is down, under the bundle
 * it steers; Number Voyage shows the level's sum and the live row totals as the rules read them; the lesson rests,
 * fades and starts again; Reduce Motion gives one still; and while not active there is no GL surface at all. The GL
 * surface and the stage are stand-ins that record what the lesson asks of them; the rounds themselves are real.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Update = { run: CargoRun; view: CargoView; reduced: boolean; ms: number; phase: string };
type Stage = { look: unknown; outfit: string; worlds: readonly string[]; updates: Update[]; renders: number; disposed: boolean };
const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  stages: [] as Stage[],
  reduced: false,
  eager: false,
  fades: [] as number[],
  ratio: 2,
}));
vi.mock('react-native', () => {
  class Value {
    constructor(public value: number) {}
    setValue(v: number) { this.value = v; }
    stopAnimation() {}
  }
  return {
    View: 'View',
    PixelRatio: { get: () => runtime.ratio },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
    Animated: {
      View: 'AnimatedView',
      Value,
      timing: (v: { value: number }, o: { toValue: number }) => ({ start: () => { runtime.fades.push(o.toValue); v.value = o.toValue; } }),
    },
  };
});
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
// Like a fresh profile's look: equal each time, but a new object on every render.
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ look: 'look' }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/arcade/kit3d/GLStage', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      runtime.gl = p;
      // The real stage draws its one still on the first frame after it goes inactive, which can come before React runs its passive effects.
      useLayoutEffect(() => { if (runtime.eager && !p.active) runtime.gl!.onFrame({} as never, PX.w, PX.h, 0); }, [p.active]);
      return null;
    },
  };
});
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    me: Stage;
    constructor(look: unknown, outfit: string, _atmosphere: unknown, worlds: readonly string[]) {
      this.me = { look, outfit, worlds, updates: [], renders: 0, disposed: false };
      runtime.stages.push(this.me);
    }
    update(run: CargoRun, view: CargoView, reduced: boolean) { this.me.updates.push({ run, view, reduced, ms: run.state.tick, phase: run.state.phase }); }
    render() { this.me.renders++; }
    dispose() { this.me.disposed = true; }
  },
}));

const { CargoLesson, LESSON_FADE, LESSON_REST } = await import('../src/arcade/games/canoe-cargo/play/ShowMe');
const { FLICK_PT } = await import('../src/arcade/games/canoe-cargo/play/lessonLayout');
const { CARGO_LESSON, VOYAGE_LESSON, middleColumn } = await import('../src/arcade/games/canoe-cargo/play/lesson');
const { harborFraming } = await import('../src/arcade/games/canoe-cargo/three/view');

const FRAME = 1 / 60;
/** The picture's drawing buffer in pixels, at the test's pixel ratio of 2: 330 × 440 points. */
const PX = { w: 660, h: 880 };
const PT = { w: 330, h: 440 };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  runtime.eager = false;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, stages: [], reduced: false, fades: [], ratio: 2 });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
type Props = { learning?: boolean; sum?: number; outfit?: 'island' | 'sunhat' | 'explorer' | 'starlight'; active?: boolean };
const mount = async (p: Props = {}) => { await act(async () => { tree = create(<CargoLesson outfit="sunhat" {...p}/>); }); };
const update = async (p: Props) => { await act(async () => tree!.update(<CargoLesson outfit="sunhat" {...p}/>)); };
const frame = async (dt = FRAME, px = PX) => { await act(async () => runtime.gl!.onFrame({} as never, px.w, px.h, dt)); };
/** Frames until the lesson has played `ms` milliseconds. */
const until = async (ms: number, px = PX) => { for (let i = 0; i < 2000 && last(runtime.stages.at(-1)!).ms < ms; i++) await frame(FRAME, px); };
const surfaced = () => tree!.root.findAll((n) => n.props.testID === 'cargo-lesson-gl').length > 0;
const host = (id: string) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && n.props.testID === id);
const textOf = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const thumb = () => {
  const [t] = host('cargo-lesson-thumb');
  if (!t) return null;
  const s = t.props.style as { left: number; top: number };
  // The thumb's touch point is the middle of its ring: 26 pt in from its left and top.
  return { x: s.left + 26, y: s.top + 26 };
};
const last = (s: Stage) => s.updates.at(-1)!;
/** The paper veil over the picture, as the fade leaves it. */
const veil = () => (tree!.root.findAll((n) => (n.type as unknown) === 'AnimatedView')[0].props.style as { opacity: { value: number } }).opacity;

describe('the arcade lesson on screen', () => {
  it('builds nothing until the sheet draws, then drives the harbor with the real round every frame', async () => {
    await mount();
    expect(runtime.stages).toHaveLength(0);
    expect(runtime.gl!.active).toBe(true);
    await frame();
    expect(runtime.stages).toHaveLength(1);
    const [stage] = runtime.stages;
    // The child's own look, Poko in the chosen outfit, and the lesson level's own harbor, Trade Wind Bay.
    expect(stage.look).toEqual({ look: 'look' });
    expect(stage.outfit).toBe('sunhat');
    expect(stage.worlds).toEqual(['w2']);
    for (let i = 0; i < 60; i++) await frame();
    expect(stage.renders).toBe(61);
    const u = last(stage);
    // The harbor is framed in points from the top of the picture, as the normal hold, with the round's time running.
    expect(u.view).toEqual({ width: PT.w, height: PT.h, overlayTop: 0, mode: 'normal' });
    expect(u.reduced).toBe(false);
    expect(u.run.state.level).toBe(CARGO_LESSON.level);
    // The round takes whole milliseconds only, and keeps the rest for the next frame.
    expect(u.ms).toBe(Math.floor(61 * FRAME * 1000));
  });

  it('puts the thumb in the clear room under the hold, under the bundle it slides, and carries it down on a flick', async () => {
    await mount();
    await frame();
    expect(thumb()).toBeNull();
    const f = harborFraming(PT.w, PT.h, NO_INSETS, 0, false, 'normal');
    const restY = f.hold.y + f.hold.height + f.bottom * 0.45;
    // Mid-slide toward the gap: under the plank's middle, below the hold.
    await until(CARGO_LESSON.steps[1][0]);
    const run = last(runtime.stages[0]).run;
    expect(thumb()).toEqual({ x: Math.round(f.hold.x + (middleColumn(run.state) + 0.5) * f.cell), y: Math.round(restY) });
    expect(thumb()!.y).toBeGreaterThan(f.hold.y + f.hold.height);
    expect(thumb()!.y).toBeLessThan(PT.h);
    // The flick carries it down as the plank lands, then it lifts.
    await until(1000 + 120);
    expect(thumb()!.y).toBeGreaterThan(Math.round(restY));
    expect(thumb()!.y).toBeLessThanOrEqual(Math.round(restY + FLICK_PT));
    await until(1300);
    expect(thumb()).toBeNull();
    // Over the last space, with the turned basket, the thumb is under it again.
    await until(CARGO_LESSON.still);
    expect(thumb()!.x).toBe(Math.round(f.hold.x + (middleColumn(last(runtime.stages[0]).run.state) + 0.5) * f.cell));
    // The arcade shows no sums.
    expect(host('cargo3d-sums')).toEqual([]);
  });

  it('rests on the sailed canoe, fades, and starts a new showing with a fresh round', async () => {
    await mount();
    await frame();
    await until(CARGO_LESSON.end);
    const first = runtime.stages[0];
    expect(last(first).run.state.lines).toBe(1);
    const held = last(first).ms;
    for (let i = 0; i < Math.round(LESSON_REST / FRAME) + 2; i++) await frame();
    // The finished round holds still while it rests.
    expect(last(first).ms).toBe(held);
    expect(runtime.fades).toEqual([1]);
    for (let i = 0; i < Math.round(LESSON_FADE / FRAME) + 2; i++) await frame();
    expect(first.disposed).toBe(true);
    expect(runtime.stages).toHaveLength(2);
    expect(runtime.fades).toEqual([1, 0]);
    expect(last(runtime.stages[1]).run).not.toBe(last(first).run);
    expect(last(runtime.stages[1]).run.state.loads).toBe(0);
  });
});

describe('the Number Voyage lesson on screen', () => {
  it('shows the level\'s sum, and the live row totals the rules read, changing as the thumb slides', async () => {
    await mount({ learning: true });
    await frame();
    const [stage] = runtime.stages;
    expect(last(stage).view.mode).toBe('number-voyage');
    expect(last(stage).run.state.level).toBe(VOYAGE_LESSON.level);
    expect(stage.worlds).toEqual(['w1']);
    expect(textOf(host('cargo-lesson-sum')[0])).toBe('MAKE12');
    const rows = () => host('cargo3d-sums')[0] && host('cargo3d-sums')[0].findAll((n) => (n.type as unknown) === 'Text').map(textOf);
    expect(rows()).toContain('14, past 12 · 1 space');
    await until(1200);
    expect(rows()).toContain('9 so far · 6 spaces left');
    await until(2200);
    expect(rows()).toEqual(['11 so far · 1 space left']);
    await until(3500);
    expect(rows()).toEqual(['5 so far · 6 spaces left', '10 so far · 5 spaces left']);
    await until(VOYAGE_LESSON.still);
    expect(rows()).toEqual(['12 ✓ match · 2 canoes']);
    expect(host('cargo3d-sum-match')).toHaveLength(1);
    // The thumb rests under the sum band, clear of the totals it is checking.
    const f = harborFraming(PT.w, PT.h, NO_INSETS, 0, false, 'number-voyage');
    expect(thumb()!.y).toBeGreaterThan(f.sumBand!.y + f.sumBand!.height);
    await until(VOYAGE_LESSON.end);
    expect(last(stage).run.state.canoes).toBe(2);
  });
});

describe('the Number Voyage lesson makes the level\'s own sum', () => {
  it('shows and plays the sum of the level the child opened, for every sum', async () => {
    for (const [sum, level] of [[9, 'learn-2'], [12, 'learn-3'], [15, 'learn-5'], [18, 'learn-7'], [21, 'learn-8']] as const) {
      runtime.stages = [];
      await mount({ learning: true, sum });
      await frame();
      expect(last(runtime.stages[0]).run.state.level).toBe(level);
      expect(textOf(host('cargo-lesson-sum')[0])).toBe(`MAKE${sum}`);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
});

describe('Reduce Motion, activity and size', () => {
  it('shows one still, drawn once, of the turned basket over the last space with the thumb down', async () => {
    runtime.reduced = true;
    await mount();
    expect(runtime.gl!.active).toBe(false);
    await frame();
    const [stage] = runtime.stages;
    expect(stage.updates).toHaveLength(1);
    const u = last(stage);
    expect(u.reduced).toBe(true);
    expect(u.ms).toBe(CARGO_LESSON.still);
    expect(u.run.state.piece.turn).toBe(1);
    expect(thumb()).not.toBeNull();
    // Another frame (a redraw) moves nothing on.
    await frame();
    expect(last(stage).ms).toBe(CARGO_LESSON.still);
    expect(runtime.fades).toEqual([]);
  });

  it('shows Number Voyage\'s gold match as its still', async () => {
    runtime.reduced = true;
    await mount({ learning: true });
    await frame();
    expect(last(runtime.stages[0]).ms).toBe(VOYAGE_LESSON.still);
    expect(host('cargo3d-sum-match')).toHaveLength(1);
  });

  it('shows the still when the setting arrives after the lesson has begun, even if the stage draws it at once', async () => {
    // The app asks the system for this setting, so every sheet opens without it and hears the answer a moment later.
    runtime.eager = true;
    await mount();
    await frame();
    runtime.reduced = true;
    await update({});
    // The stage has drawn its one frame, and nothing asks it for another: it is the still, in the harbor that stays, with its thumb.
    expect(runtime.stages.map((s) => s.disposed)).toEqual([true, false]);
    expect(last(runtime.stages[1]).ms).toBe(CARGO_LESSON.still);
    expect(thumb()).not.toBeNull();
  });

  it('has no GL surface while not active, frees the harbor, and starts again from the beginning when active again', async () => {
    await mount();
    await frame();
    await until(800);
    await update({ active: false });
    expect(surfaced()).toBe(false);
    expect(runtime.stages[0].disposed).toBe(true);
    expect(host('cargo-lesson-thumb')).toEqual([]);
    await update({ active: true });
    expect(surfaced()).toBe(true);
    await frame();
    expect(runtime.stages).toHaveLength(2);
    expect(last(runtime.stages[1]).ms).toBe(Math.floor(FRAME * 1000));
  });

  it('opened while not active, builds nothing and draws no GL surface, then starts from the beginning once active', async () => {
    await mount({ active: false });
    expect(surfaced()).toBe(false);
    expect(runtime.gl).toBeNull();
    expect(runtime.stages).toHaveLength(0);
    expect(host('cargo-lesson-thumb')).toEqual([]);
    expect(veil().value).toBe(0);
    await update({ active: true });
    expect(surfaced()).toBe(true);
    await frame();
    expect(runtime.stages).toHaveLength(1);
    expect(last(runtime.stages[0]).ms).toBe(Math.floor(FRAME * 1000));
  });

  for (const cut of ['goes inactive', 'Reduce Motion comes on'] as const) it(`lifts the veil and frees the harbor when it ${cut} in the middle of a fade`, async () => {
    await mount();
    await frame();
    await until(CARGO_LESSON.end);
    // Past the rest and into the fade: the veil is going up over the finished showing.
    for (let i = 0; i < Math.round(LESSON_REST / FRAME) + 2; i++) await frame();
    expect(runtime.fades).toEqual([1]);
    expect(veil().value).toBe(1);
    const first = runtime.stages[0];
    expect(first.disposed).toBe(false);
    if (cut === 'goes inactive') await update({ active: false });
    else {
      runtime.reduced = true;
      await update({});
    }
    // The veil is lifted at once, with no new fade, and the harbor under it is freed.
    expect(veil().value).toBe(0);
    expect(runtime.fades).toEqual([1]);
    expect(first.disposed).toBe(true);
    if (cut === 'goes inactive') {
      expect(surfaced()).toBe(false);
      await update({ active: true });
    }
    await frame();
    // What comes next is in plain view: a new showing from the start, or the one still.
    expect(runtime.stages).toHaveLength(2);
    expect(veil().value).toBe(0);
    const next = last(runtime.stages[1]);
    if (cut === 'goes inactive') expect(next.ms).toBe(Math.floor(FRAME * 1000));
    else expect(next).toMatchObject({ reduced: true, ms: CARGO_LESSON.still });
    expect(runtime.fades).toEqual([1]);
  });

  it('frees the harbor when the sheet goes away', async () => {
    await mount();
    await frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages[0].disposed).toBe(true);
  });

  it('keeps the thumb beside the hold in a landscape box, with the totals in their band under the harbor', async () => {
    const box = { w: 968, h: 840 }, pt = { w: 484, h: 420 };
    await mount({ learning: true });
    await frame(FRAME, box);
    await until(VOYAGE_LESSON.still, box);
    const f = harborFraming(pt.w, pt.h, NO_INSETS, 0, false, 'number-voyage');
    expect(f.orientation).toBe('landscape');
    const t = thumb()!;
    expect(t.x).toBeGreaterThan(f.hold.x + f.hold.width);
    expect(t.x).toBeLessThanOrEqual(pt.w);
    expect(t.y).toBeLessThanOrEqual(pt.h);
    const style = host('cargo3d-sums')[0].props.style as object | object[];
    const sums = (Array.isArray(style) ? Object.assign({}, ...style) : style) as { left: number; top: number; width: number };
    expect(sums.top).toBeGreaterThanOrEqual(pt.h);
    expect(sums.left + sums.width).toBeLessThanOrEqual(pt.w);
  });
});
