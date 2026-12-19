/**
 * PP1.15 (issue #239): Palm Patrol's "Show me" as the sheet mounts it. Nothing is built until the sheet draws; the
 * real lesson round drives the grove's own stage every frame, with the child's look and Coco's launcher in the
 * chosen design; a thumb sits in the sand below the Islander while it is down, and follows the slide; Number Grove
 * shows the prompt, the number badges, and the thumb on the tapped beetle; the lesson rests, fades and starts again;
 * Reduce Motion gives one still; and while not active there is no GL surface at all. The GL surface and the stages
 * are stand-ins that record what the lesson asks of them; the rounds themselves are real.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroveView } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import type { PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Update = { view: PatrolView | GroveView; o: { width: number; height: number; clock: number; reducedMotion: boolean; launcher: string; overlayTop: number } };
type Stage = { kind: 'arcade' | 'grove'; look: unknown; setup: Record<string, unknown>; updates: Update[]; renders: number; disposed: boolean };
const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  stages: [] as Stage[],
  reduced: false,
  eager: false,
  screen: { width: 402, height: 874, fontScale: 1 },
  fades: [] as number[],
  cover: null as null | { value: number; stops: number },
  ratio: 2,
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
    PixelRatio: { get: () => runtime.ratio },
    Animated: {
      View: 'AnimatedView',
      Value,
      timing: (v: { value: number }, o: { toValue: number }) => ({ start: () => { runtime.fades.push(o.toValue); v.value = o.toValue; } }),
    },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
// Like a fresh profile's look: equal each time, but a new object on every render.
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ look: 'look' }) }));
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
function stageClass(kind: Stage['kind']) {
  return class {
    me: Stage;
    grove = { setAtmosphere() {} };
    constructor(look: unknown, setup: Record<string, unknown>) {
      this.me = { kind, look, setup, updates: [], renders: 0, disposed: false };
      runtime.stages.push(this.me);
    }
    update(view: Update['view'], o: Update['o']) { this.me.updates.push({ view, o }); }
    render() { this.me.renders++; }
    dispose() { this.me.disposed = true; }
  };
}
vi.mock('../src/arcade/games/palm-patrol/play/scene', () => ({ PatrolStage: stageClass('arcade') }));
vi.mock('../src/arcade/games/palm-patrol/play/groveScene', () => ({ NumberGroveStage: stageClass('grove') }));

const { PalmLesson, LESSON_FADE, LESSON_REST, THUMB_BELOW } = await import('../src/arcade/games/palm-patrol/play/ShowMe');
const { GROVE_LESSON, PATROL_LESSON, SLIDE_END_X, SLIDE_FROM, SLIDE_TO } = await import('../src/arcade/games/palm-patrol/play/lesson');
const { groveFraming, groveToScreen, ISLANDER_Y } = await import('../src/arcade/games/palm-patrol/three/view');
const { BADGE_LIFT, PROMPT_Y } = await import('../src/arcade/games/palm-patrol/play/groveLayout');
const { HOVER_Y, SLOT_X } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { TICKS_PER_SECOND } = await import('../src/arcade/games/palm-patrol/patrol/tuning');

const FRAME = 1 / 60;
/** The picture's drawing buffer in pixels, at the test's pixel ratio of 2: 330 × 440 points. */
const PX = { w: 660, h: 880 };
const PT = { w: 330, h: 440 };
const framing = () => groveFraming(PT.w, PT.h, { top: 0, bottom: 0 });
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  runtime.eager = false;
  runtime.screen = { width: 402, height: 874, fontScale: 1 };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, stages: [], reduced: false, fades: [], cover: null, ratio: 2 });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
type Props = { learning?: boolean; outfit?: 'island' | 'sunhat' | 'explorer' | 'starlight'; active?: boolean };
const mount = async (p: Props = {}) => { await act(async () => { tree = create(<PalmLesson outfit="sunhat" {...p}/>); }); };
const update = async (p: Props) => { await act(async () => tree!.update(<PalmLesson outfit="sunhat" {...p}/>)); };
const frame = async (dt = FRAME) => { await act(async () => runtime.gl!.onFrame({} as never, PX.w, PX.h, dt)); };
const frames = async (seconds: number) => { for (let i = 0; i < Math.round(seconds / FRAME); i++) await frame(); };
const surfaced = () => tree!.root.findAll((n) => n.props.testID === 'palm-lesson-gl').length > 0;
const host = (id: string) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && n.props.testID === id);
const thumb = () => {
  const [t] = host('palm-lesson-thumb');
  if (!t) return null;
  const s = t.props.style as { left: number; top: number; opacity: number };
  // The thumb's touch point is the middle of its ring: 30 pt in from its left and top.
  return { x: s.left + 30, y: s.top + 30, opacity: s.opacity };
};
const last = (s: Stage) => s.updates.at(-1)!;

describe('the arcade lesson on screen', () => {
  it('builds nothing until the sheet draws, then drives the grove with the real round every frame', async () => {
    await mount();
    expect(runtime.stages).toHaveLength(0);
    expect(runtime.gl!.active).toBe(true);
    await frame();
    expect(runtime.stages).toHaveLength(1);
    const [stage] = runtime.stages;
    // Coconut Cove, the child's own look, and Coco's launcher in the design the chosen outfit maps to.
    expect(stage.kind).toBe('arcade');
    expect(stage.look).toEqual({ look: 'look' });
    expect(stage.setup).toEqual({ launcher: 'sunhat', worlds: ['w1'] });
    await frames(1);
    expect(stage.renders).toBe(61);
    const u = last(stage);
    // The grove is drawn in points, framed from the top of the picture, with the scene clock running.
    expect([u.o.width, u.o.height, u.o.overlayTop, u.o.launcher, u.o.reducedMotion]).toEqual([PT.w, PT.h, 0, 'sunhat', false]);
    expect(u.o.clock).toBeCloseTo(61 * FRAME, 9);
    // A second in, the thumb has slid the Islander right and a net has caught a beetle.
    const v = u.view as PatrolView;
    expect(v.islander.x).toBe(SLIDE_END_X);
    expect(v.beetles.some((b) => b.netted !== null)).toBe(true);
  });

  it('puts the thumb in the sand below the Islander while it is down, follows the slide, and lifts it', async () => {
    await mount();
    await frame();
    expect(thumb()).toBeNull();
    const f = framing(), seen: { x: number; y: number }[] = [];
    let netted = false;
    for (let i = 0; i < Math.ceil(PATROL_LESSON.end / TICKS_PER_SECOND / FRAME) + 2; i++) {
      await frame();
      const v = last(runtime.stages[0]).view as PatrolView, t = thumb();
      if (v.beetles.some((b) => b.netted !== null)) netted = true;
      if (!t) continue;
      seen.push(t);
      // Right under the Islander as the rules have them, in the thumb room below the rail.
      const at = groveToScreen(f, v.islander.x, ISLANDER_Y + THUMB_BELOW);
      expect(Math.abs(t.x - at.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(t.y - at.y)).toBeLessThanOrEqual(1);
      expect(t.y).toBeGreaterThan(f.islanderY);
      expect(t.y).toBeLessThan(PT.h);
      expect(t.opacity).toBe(1);
    }
    // It slid from under the middle of the beach to the slide's end, and was lifted before the lesson ended.
    expect(seen[0].x).toBeCloseTo(groveToScreen(f, 180, 0).x, 0);
    expect(seen.at(-1)!.x).toBeCloseTo(groveToScreen(f, SLIDE_END_X, 0).x, 0);
    expect(new Set(seen.map((s) => s.x)).size).toBeGreaterThan(5);
    expect(thumb()).toBeNull();
    expect(netted).toBe(true);
    expect(SLIDE_TO).toBeGreaterThan(SLIDE_FROM);
  });

  it('rests, fades, and plays again from the beginning with a new grove', async () => {
    await mount();
    await frame();
    await frames(PATROL_LESSON.end / TICKS_PER_SECOND + 0.05);
    const [first] = runtime.stages;
    const rested = last(first);
    await frames(LESSON_REST - 0.1);
    // A finished showing holds still: its scene clock stops while it rests.
    expect(last(first).o.clock).toBe(rested.o.clock);
    expect(runtime.fades).toEqual([]);
    await frames(0.2);
    expect(runtime.fades).toEqual([1]);
    await frames(LESSON_FADE + 0.05);
    expect(runtime.fades).toEqual([1, 0]);
    expect(first.disposed).toBe(true);
    expect(runtime.stages).toHaveLength(2);
    const again = last(runtime.stages[1]).view as PatrolView;
    expect(again.beetles.every((b) => b.netted === null)).toBe(true);
  });

  it('with Reduce Motion, is one still of the exact tick, drawn with the GL loop off', async () => {
    runtime.reduced = true;
    await mount();
    expect(runtime.gl!.active).toBe(false);
    await frame(0);
    const [stage] = runtime.stages;
    const u = last(stage), v = u.view as PatrolView;
    expect(u.o.reducedMotion).toBe(true);
    // The rules ran to the still: a beetle is wrapped in its net, and the thumb is down under the Islander.
    expect(v.beetles.some((b) => b.netted !== null)).toBe(true);
    expect(v.islander.x).toBe(SLIDE_END_X);
    expect(thumb()).not.toBeNull();
    const drawn = stage.updates.length;
    for (let i = 0; i < 30; i++) await frame(0);
    expect(last(stage).view).toEqual(v);
    expect(stage.updates.length).toBe(drawn + 30);
    expect(runtime.fades).toEqual([]);
  });

  it('shows the still when the setting arrives after the lesson has begun, even if the stage draws it at once', async () => {
    // The app asks the system for this setting, so every sheet opens without it and hears the answer a moment later.
    runtime.eager = true;
    await mount();
    await frame();
    runtime.reduced = true;
    await update({});
    // The stage has drawn its one frame, and nothing asks it for another: it is the still, in the grove that stays, with its thumb.
    expect(runtime.stages.map((s) => s.disposed)).toEqual([true, false]);
    const v = last(runtime.stages[1]).view as PatrolView;
    expect(v.beetles.some((b) => b.netted !== null)).toBe(true);
    expect(v.islander.x).toBe(SLIDE_END_X);
    expect(thumb()).not.toBeNull();
  });

  it('has no GL surface while not active, frees its grove, and starts again when active again', async () => {
    await mount({ active: false });
    expect(surfaced()).toBe(false);
    await update({ active: true });
    expect(surfaced()).toBe(true);
    await frames(0.6);
    expect(thumb()).not.toBeNull();
    await update({ active: false });
    expect(surfaced()).toBe(false);
    expect(runtime.stages[0].disposed).toBe(true);
    expect(thumb()).toBeNull();
    await update({ active: true });
    await frame();
    expect(runtime.stages).toHaveLength(2);
    expect(runtime.stages[1].updates[0].o.clock).toBeCloseTo(FRAME, 9);
  });

  it('lifts the veil when a fade is cut short, and frees the grove when the sheet goes', async () => {
    await mount();
    await frame();
    await frames(PATROL_LESSON.end / TICKS_PER_SECOND + LESSON_REST + 0.1);
    expect(runtime.cover!.value).toBe(1);
    await update({ outfit: 'explorer' });
    expect(runtime.cover!.value).toBe(0);
    expect(runtime.stages[0].disposed).toBe(true);
    await frame();
    expect(runtime.stages[1].setup).toEqual({ launcher: 'explorer', worlds: ['w1'] });
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages[1].disposed).toBe(true);
  });
});

describe('the Number Grove lesson on screen', () => {
  it('draws the grove with its prompt and number badges where a round puts them, and the thumb on the tapped beetle', async () => {
    await mount({ learning: true, outfit: 'starlight' });
    await frame();
    const [stage] = runtime.stages;
    expect(stage.kind).toBe('grove');
    expect(stage.setup).toEqual({ launcher: 'starlight' });
    const f = framing();
    await frames(0.8);
    const v = last(stage).view as GroveView;
    const [prompt] = host('palm-lesson-prompt');
    expect((prompt.props.style as object[]).flat().some((s) => (s as { top?: number }).top === Math.round(groveToScreen(f, 0, PROMPT_Y).y))).toBe(true);
    expect(prompt.findByType('Text' as never).children).toEqual([v.prompt]);
    for (const [i, b] of v.beetles.entries()) {
      const [badge] = host(`palm-lesson-badge-${i + 1}`);
      expect(badge.findByType('Text' as never).children).toEqual([String(b.value)]);
      const s = Object.assign({}, ...(badge.props.style as object[])) as { left: number; top: number; width: number };
      const c = groveToScreen(f, SLOT_X[i], HOVER_Y - BADGE_LIFT);
      expect(Math.abs(s.left + s.width / 2 - c.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.top + s.width / 2 - c.y)).toBeLessThanOrEqual(1);
    }
    expect(thumb()).toBeNull();
    // On the tap, the thumb is right on the beetle wearing the answer.
    const [tick, slot] = GROVE_LESSON.taps[0];
    await frames((tick + 6) / TICKS_PER_SECOND - 0.8 - FRAME);
    const t = thumb()!, on = groveToScreen(f, SLOT_X[slot], HOVER_Y);
    expect(Math.abs(t.x - on.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.y - on.y)).toBeLessThanOrEqual(1);
    expect((last(stage).view as GroveView).beetles[slot].value).toBe(Number(host(`palm-lesson-badge-${slot + 1}`)[0].findByType('Text' as never).children[0]));
    await frames(1);
    expect(thumb()).toBeNull();
    // The netted beetle wears no badge as it floats away in its net.
    const netted = (last(stage).view as GroveView).beetles.find((b) => b.mode === 'net');
    if (netted) expect(host(`palm-lesson-badge-${netted.slot + 1}`)).toHaveLength(0);
  });

  it('with Reduce Motion, is one still of the netted beetle', async () => {
    runtime.reduced = true;
    await mount({ learning: true });
    await frame(0);
    const v = last(runtime.stages[0]).view as GroveView;
    expect(v.beetles[GROVE_LESSON.taps[0][1]].mode).toBe('net');
    expect(v.matched).toBe(1);
    expect(runtime.gl!.active).toBe(false);
  });

  it('switching between the lessons starts the other one afresh', async () => {
    await mount({ learning: false });
    await frame();
    await update({ learning: true });
    expect(runtime.stages[0].disposed).toBe(true);
    await frame();
    expect(runtime.stages[1].kind).toBe('grove');
  });
});

describe('both lessons in a landscape box', () => {
  // On a tablet, or a phone held sideways, the sheet widens and the lesson clamps to about 484 × 420 points:
  // the grove then frames itself for a short landscape screen, with its header in the side margins.
  const WIDE = { w: 484, h: 420 };
  const wide = () => groveFraming(WIDE.w, WIDE.h, { top: 0, bottom: 0 });
  const wideFrame = async () => { await act(async () => runtime.gl!.onFrame({} as never, WIDE.w * 2, WIDE.h * 2, FRAME)); };
  const wideFrames = async (seconds: number) => { for (let i = 0; i < Math.round(seconds / FRAME); i++) await wideFrame(); };
  const inside = (x: number, y: number) => x >= 0 && x <= WIDE.w && y >= 0 && y <= WIDE.h;

  it('draws the arcade lesson framed for landscape, with the thumb under the Islander and inside the box', async () => {
    const f = wide();
    expect([f.sideHud, f.topHud]).toEqual([true, 0]);
    await mount();
    await wideFrame();
    const [stage] = runtime.stages;
    let seen = 0, netted = false;
    for (let i = 0; i < Math.ceil(PATROL_LESSON.end / TICKS_PER_SECOND / FRAME); i++) {
      await wideFrame();
      const v = last(stage).view as PatrolView, t = thumb();
      if (v.beetles.some((b) => b.netted !== null)) netted = true;
      if (!t) continue;
      seen++;
      const at = groveToScreen(f, v.islander.x, ISLANDER_Y + THUMB_BELOW);
      expect(Math.abs(t.x - at.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(t.y - at.y)).toBeLessThanOrEqual(1);
      expect(t.y).toBeGreaterThan(f.islanderY);
      expect(t.x).toBeGreaterThanOrEqual(f.boxLeft);
      expect(t.x).toBeLessThanOrEqual(f.boxLeft + f.boxWidth);
      expect(inside(t.x, t.y)).toBe(true);
    }
    const u = last(stage);
    expect([u.o.width, u.o.height, u.o.overlayTop]).toEqual([WIDE.w, WIDE.h, 0]);
    expect(seen).toBeGreaterThan(5);
    expect(netted).toBe(true);
  });

  it('puts Number Grove\'s prompt, badges and tapping thumb where a landscape round puts them, inside the box', async () => {
    const f = wide();
    await mount({ learning: true });
    await wideFrame();
    const [stage] = runtime.stages;
    await wideFrames(0.8);
    const v = last(stage).view as GroveView;
    const [prompt] = host('palm-lesson-prompt');
    const top = Math.round(groveToScreen(f, 0, PROMPT_Y).y);
    expect((prompt.props.style as object[]).flat().some((s) => (s as { top?: number }).top === top)).toBe(true);
    expect(inside(WIDE.w / 2, top)).toBe(true);
    for (const [i] of v.beetles.entries()) {
      const [badge] = host(`palm-lesson-badge-${i + 1}`);
      const s = Object.assign({}, ...(badge.props.style as object[])) as { left: number; top: number; width: number };
      const c = groveToScreen(f, SLOT_X[i], HOVER_Y - BADGE_LIFT);
      expect(Math.abs(s.left + s.width / 2 - c.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.top + s.width / 2 - c.y)).toBeLessThanOrEqual(1);
      expect(inside(s.left, s.top) && inside(s.left + s.width, s.top + s.width)).toBe(true);
    }
    const [tick, slot] = GROVE_LESSON.taps[0];
    await wideFrames((tick + 6) / TICKS_PER_SECOND - 0.8 - FRAME);
    const t = thumb()!, on = groveToScreen(f, SLOT_X[slot], HOVER_Y);
    expect(Math.abs(t.x - on.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.y - on.y)).toBeLessThanOrEqual(1);
    expect(inside(t.x, t.y)).toBe(true);
  });
});

describe('the size of the picture', () => {
  const heightOn = async (width: number, height: number) => {
    runtime.screen = { width, height, fontScale: 1 };
    await act(async () => { tree = create(<PalmLesson/>); });
    const { style } = tree!.root.findByProps({ testID: 'palm-lesson' }).props;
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
  it('shrinks the thumb toward its touch point in a short picture, and draws it full size in an upright one', async () => {
    const thumbStyle = async (width: number, height: number) => {
      runtime.screen = { width, height, fontScale: 1 };
      await mount();
      await frames(1);
      const { style } = host('palm-lesson-thumb')[0].props;
      await act(async () => tree!.unmount());
      tree = undefined;
      return style as { height: number; transform?: [{ translateY: number }, { scale: number }] };
    };
    expect((await thumbStyle(402, 874)).transform).toBeUndefined();
    const short = await thumbStyle(667, 375), [{ translateY }, { scale }] = short.transform!;
    expect(scale).toBeCloseTo(176 / 325, 5);
    // The touch point is 30 pt down the box, and the box shrinks about its middle: the two moves cancel there.
    const middle = short.height / 2;
    expect(middle + translateY + scale * (30 - middle)).toBeCloseTo(30, 5);
    // The whole drawn thumb (its top at 16.5 pt, 90 pt long) is inside the box, so a fade never cuts it.
    expect(short.height).toBeGreaterThanOrEqual(16.5 + 90);
  });
});
