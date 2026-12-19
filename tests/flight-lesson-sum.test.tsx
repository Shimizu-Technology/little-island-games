/**
 * Issue #408: Number Canopy's "Show me" sum never covers a ring, the Islander and glider, or the tap cue, at any moment
 * of the lesson's loop, upright or on its side, on phones and iPads, at the largest text the lesson allows; and it
 * stays readable there.
 *
 * Measured, not eyeballed: the lesson is mounted as drawn, every frame of a whole showing is played, and the stage
 * stand-in frames each one with the real view (three/view.ts `flightView`, as FlightWorld does from the frame's size
 * and clear band). Each ring, the glider and the tap cue are put on the screen with the projection the tap cue uses
 * (`projectFlightPoint`); the glider's box is the game's own (play/layout.ts `flightKeepBoxes`). The sum's box is read
 * from the style it is drawn with.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightView as RulesView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const rt = vi.hoisted(() => ({
  reduced: false,
  screen: { width: 402, height: 874, fontScale: 1 },
  gl: [] as { onFrame: GLFrame; active: boolean }[],
  /** When set, the GL stand-in draws one frame of this size from its layout effect: before the lesson's passive effects run, as the real surface can. */
  drawOnLayout: null as null | { width: number; height: number },
  stages: [] as { clear: number; drawn: { x: number; y: number; w: number; h: number; ringsX: number; heights: number[] }[]; disposed: boolean }[],
}));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  // An animation lands at once, so a fade's cover is really there to see.
  return { View: 'View', useWindowDimensions: () => rt.screen, Animated: { View: 'AnimatedView', Value, timing: (v: Value, c: { toValue: number }) => ({ start() { v.setValue(c.toValue); } }) } };
});
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => rt.reduced }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      rt.gl.push(p);
      useLayoutEffect(() => {
        const size = rt.drawOnLayout;
        rt.drawOnLayout = null;
        if (size) p.onFrame({} as never, size.width, size.height, p.active ? 1 / 60 : 0);
      });
      return null;
    },
  };
});
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', async () => {
  const { flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
  return {
    FlightStage: class {
      record = { clear: 0, drawn: [] as { x: number; y: number; w: number; h: number; ringsX: number; heights: number[] }[], disposed: false };
      rings: FlightRingsExtra | undefined;
      world = { currentView: flightView(1, 1) };
      constructor() { rt.stages.push(this.record); }
      setClearTop(share: number) { this.record.clear = share; }
      setRings(r: FlightRingsExtra) { this.rings = r; }
      // The lesson's clear band never changes during a showing, so the stand-in frames with it from the first frame, as the stage does.
      update(v: RulesView, _dt: number, w: number, h: number) {
        this.world.currentView = flightView(w, h, undefined, this.record.clear);
        this.record.drawn.push({ x: v.x, y: v.y, w, h, ringsX: this.rings?.x ?? 0, heights: this.rings ? [...this.rings.heights] : [] });
      }
      render() {}
      dispose() { this.record.disposed = true; }
    },
  };
});

const { FlightShowMe, LESSON_FADE, LESSON_REST, STILL_RING_TAP, STILL_TAP } = await import('../src/arcade/games/fruit-bat-flight/play/ShowMe');
const { canopyLesson } = await import('../src/arcade/games/fruit-bat-flight/play/lesson');
const { LESSON_SUM, RING_REACH_H, TAP_GROW } = await import('../src/arcade/games/fruit-bat-flight/play/lessonSum');
const { KEEP, flightKeepBoxes, textWidth } = await import('../src/arcade/games/fruit-bat-flight/play/layout');
const { flightView, projectFlightPoint } = await import('../src/arcade/games/fruit-bat-flight/three/view');
const { lessonBox, WIDE_LESSON } = await import('../src/arcade/lessonBox');

type Box = { x0: number; y0: number; x1: number; y1: number };
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  rt.reduced = false;
  rt.gl = [];
  rt.stages = [];
  rt.drawOnLayout = null;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

/** The phones and iPads of #408, upright and on their side, and #407's short, wide picture. */
const SIZES = [[320, 568], [375, 667], [402, 874], [744, 1133], [1133, 744], [667, 375], [667, 450], [874, 402]] as const;
/** The usual text, the largest the lesson's sum grows to, and the largest the system offers (the picture is shortest then). */
const TEXT = [1, 1.3, 2] as const;
const FRAME = 1 / 60;

const gap = (a: Box, b: Box) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);
const byId = (id: string) => tree!.root.find((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const pt = { screenX: 0, screenY: 0 };

/** The sum's box in the picture as drawn: right-aligned, left-aligned or centred, whatever the style says. */
function sumBox(width: number): Box {
  const s = byId('flight-lesson-sum').props.style as { left?: number; right?: number; top: number; width?: number; height?: number; alignSelf?: string };
  expect(s.width, 'the sum has a width of its own').toBeGreaterThan(0);
  expect(s.height, 'the sum has a height of its own').toBeGreaterThan(0);
  const x0 = s.left ?? (s.right !== undefined ? width - s.right - s.width! : (width - s.width!) / 2);
  return { x0, y0: s.top, x1: x0 + s.width!, y1: s.top + s.height! };
}

/** What the sum must keep clear of on the frame just drawn: each ring, the Islander and glider, and the tap cue once placed. */
function drawnBoxes(): [string, Box][] {
  const stage = rt.stages[rt.stages.length - 1], d = stage.drawn[stage.drawn.length - 1];
  const view = flightView(d.w, d.h, undefined, stage.clear);
  const boxes: [string, Box][] = [];
  // Each ring, glow, grow and pop included.
  d.heights.forEach((y, ring) => {
    projectFlightPoint(view, d.x, d.ringsX - RING_REACH_H, y + RING_REACH_H, pt);
    const a = { x: pt.screenX * d.w, y: pt.screenY * d.h };
    projectFlightPoint(view, d.x, d.ringsX + RING_REACH_H, y - RING_REACH_H, pt);
    boxes.push([`ring ${ring}`, { x0: a.x, y0: a.y, x1: pt.screenX * d.w, y1: pt.screenY * d.h }]);
  });
  // The Islander and the glider, as the game keeps them clear.
  boxes.push(['glider', flightKeepBoxes(view, { x: d.x, y: d.y, openings: [] }, d.w, d.h)[0]]);
  // The tap cue, once placed, at the largest it grows to (it stays on its spot while it fades; still, it is drawn at its size).
  const tap = byId('flight-lesson-tap').props.style as { width: number; transform: { translateX?: { value: number }; translateY?: { value: number } }[] };
  const tx = tap.transform[0].translateX!.value, ty = tap.transform[1].translateY!.value;
  if (tx > -999) {
    const c = { x: tx + tap.width / 2, y: ty + tap.width / 2 }, r = (tap.width * (rt.reduced ? 1 : TAP_GROW)) / 2;
    boxes.push(['tap cue', { x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r }]);
  }
  return boxes;
}

/** Plays one whole showing at this screen and text size, checking every frame. Returns the closest anything came. */
async function playShowing(width: number, height: number, fontScale: number) {
  rt.screen = { width, height, fontScale };
  const pic = lessonBox({ width, height, insets: { top: 0, bottom: 0 }, fontScale }, WIDE_LESSON);
  await act(async () => { tree = create(<FlightShowMe learning/>); });
  await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
  const gl = rt.gl[rt.gl.length - 1], frames = Math.ceil((canopyLesson().end / 240) / FRAME) + 2;
  let closest = Infinity, what = '';
  let sum: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (let i = 0; i < frames; i++) {
    await act(async () => gl.onFrame({} as never, pic.width, pic.height, FRAME));
    // Measured on every frame: the sum's box as drawn now, whichever question is asked.
    sum = sumBox(pic.width);
    const boxes = drawnBoxes();
    for (const [name, b] of boxes) {
      const g = gap(sum, b);
      if (g < closest) {
        closest = g;
        what = `${name} on frame ${i}`;
      }
      // What the sum keeps clear of is in the picture: lowering the lesson never pushes a ring or the glider out of it.
      if (name !== 'tap cue') expect(b.y1, `${name} on frame ${i} inside the picture`).toBeLessThanOrEqual(pic.height + 1e-6);
    }
  }
  await act(async () => tree!.unmount());
  tree = undefined;
  return { closest, what, sum, pic };
}

describe("Number Canopy's Show me sum", () => {
  it('never covers a ring, the Islander and glider, or the tap cue, at any moment of the loop, at every size and text size', async () => {
    // Every size is played, so a failure names each one that breaks.
    const covered: string[] = [];
    for (const [w, h] of SIZES) for (const fontScale of TEXT) {
      const { closest, what } = await playShowing(w, h, fontScale);
      if (closest < KEEP - 1e-6) covered.push(`${w}x${h} at text ${fontScale}: ${what}, ${closest.toFixed(1)} pt`);
    }
    expect(covered).toEqual([]);
  }, 120_000);

  it('is readable at the largest text the lesson allows: 22 pt, growing to at least 1.3 times, its box big enough for its words', async () => {
    for (const [w, h] of [[320, 568], [667, 375]] as const) for (const fontScale of [1, 2]) {
      rt.screen = { width: w, height: h, fontScale };
      await act(async () => { tree = create(<FlightShowMe learning/>); });
      const pic = lessonBox({ width: w, height: h, insets: { top: 0, bottom: 0 }, fontScale }, WIDE_LESSON);
      const gl = rt.gl[rt.gl.length - 1];
      // Through both questions: the box holds each sum the lesson shows.
      for (let i = 0; i * FRAME * 240 < canopyLesson().end; i++) {
        await act(async () => gl.onFrame({} as never, pic.width, pic.height, FRAME));
        const label = byId('flight-lesson-sum').findByType('Text' as never);
        expect(label.props.style.fontSize).toBe(22);
        expect(label.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(1.3);
        const drawnAt = 22 * Math.min(fontScale, label.props.maxFontSizeMultiplier);
        const box = sumBox(pic.width), border = byId('flight-lesson-sum').props.style.borderWidth ?? 0;
        const words = label.props.children as string;
        expect(box.x1 - box.x0 - 2 * border, `${words} at ${w}x${h}, text ${fontScale}`).toBeGreaterThanOrEqual(textWidth(words, drawnAt) + 16);
        expect(box.y1 - box.y0 - 2 * border).toBeGreaterThanOrEqual(drawnAt * 1.19);
        // Inside the picture.
        expect(box.x0).toBeGreaterThanOrEqual(0);
        expect(box.x1).toBeLessThanOrEqual(pic.width);
      }
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  }, 60_000);

  it('stands at the top right in every shape of picture, short and wide or upright', async () => {
    for (const [w, h] of [[667, 375], [667, 450], [402, 874], [744, 1133], [1133, 744]] as const) {
      const { sum, pic } = await playShowing(w, h, 1);
      expect(sum.y0, `${w}x${h}`).toBe(LESSON_SUM.inset);
      expect(sum.x1, `${w}x${h}`).toBeCloseTo(pic.width - LESSON_SUM.inset);
    }
  }, 60_000);

  it('frames the lesson anew when the picture turns or the text size changes, starting the showing again', async () => {
    rt.screen = { width: 402, height: 874, fontScale: 1 };
    await act(async () => { tree = create(<FlightShowMe learning/>); });
    const frame = (w: number, h: number) => act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, w, h, FRAME));
    const upright = lessonBox({ width: 402, height: 874, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
    for (let i = 0; i < 30; i++) await frame(upright.width, upright.height);
    expect(rt.stages).toHaveLength(1);
    const firstClear = rt.stages[0].clear;
    rt.screen = { width: 874, height: 402, fontScale: 1.3 };
    await act(async () => tree!.update(<FlightShowMe learning/>));
    const turned = lessonBox({ width: 874, height: 402, insets: { top: 0, bottom: 0 }, fontScale: 1.3 }, WIDE_LESSON);
    await frame(turned.width, turned.height);
    expect(rt.stages).toHaveLength(2);
    expect(rt.stages[0].disposed).toBe(true);
    expect(rt.stages[1].clear).not.toBe(firstClear);
    expect(rt.stages[1].drawn).toHaveLength(1);
  });

  it('with Reduce Motion, the still keeps the sum clear of the rings, the glider and its still tap', async () => {
    rt.reduced = true;
    for (const [w, h] of [[320, 568], [402, 874], [667, 375]] as const) {
      rt.screen = { width: w, height: h, fontScale: 2 };
      const pic = lessonBox({ width: w, height: h, insets: { top: 0, bottom: 0 }, fontScale: 2 }, WIDE_LESSON);
      await act(async () => { tree = create(<FlightShowMe learning/>); });
      await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
      await act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, pic.width, pic.height, FRAME));
      const sum = sumBox(pic.width), boxes = drawnBoxes();
      expect(boxes.map(([name]) => name)).toContain('tap cue');
      // Drawn strong enough to read over the ring's rim (review N-2).
      expect((byId('flight-lesson-tap').props.style.opacity as { value: number }).value).toBe(STILL_RING_TAP);
      for (const [name, b] of boxes) expect(gap(sum, b), `${w}x${h}: ${name}`).toBeGreaterThanOrEqual(KEEP - 1e-6);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
  // Review S-1: a turn or a text-size change during the fade starts a clean showing, never one hidden under the cover.
  it('starts a clean showing when reframed during the fade: no cover left on it, and no tap left on the old picture', async () => {
    rt.screen = { width: 402, height: 874, fontScale: 1 };
    const pic = lessonBox({ width: 402, height: 874, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
    await act(async () => { tree = create(<FlightShowMe learning/>); });
    await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
    const cover = () => tree!.root.find((n: ReactTestInstance) => n.type === ('AnimatedView' as never) && n.props.style.backgroundColor === '#FFFDF8').props.style.opacity.value as number;
    const tapX = () => (byId('flight-lesson-tap').props.style.transform[0].translateX as { value: number }).value;
    const frame = () => act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, pic.width, pic.height, FRAME));
    // Through the showing and into its rest, until the fade has covered it.
    const toCover = Math.ceil((canopyLesson().end / 240 + LESSON_REST) / FRAME) + 2;
    for (let i = 0; i < toCover && cover() === 0; i++) await frame();
    expect(cover()).toBe(1);
    expect(tapX()).toBeGreaterThan(-999);
    expect(rt.stages).toHaveLength(1);
    // Larger text mid-fade: the next frame starts again, framed anew, uncovered and with no tap yet.
    rt.screen = { width: 402, height: 874, fontScale: 1.3 };
    await act(async () => tree!.update(<FlightShowMe learning/>));
    await frame();
    expect(rt.stages).toHaveLength(2);
    expect(cover()).toBe(0);
    expect(tapX()).toBe(-999);
    // And it stays uncovered while it plays, well past where the old fade would have ended.
    for (let i = 0; i < Math.ceil((2 * LESSON_FADE) / FRAME) + 60; i++) await frame();
    expect(cover()).toBe(0);
  });

  // Review S-2: under Reduce Motion the still is drawn once; a larger text size alone draws nothing new, and the sum still clears it.
  it('with Reduce Motion, keeps the sum clear of the still when only the text size grows, with no new frame drawn', async () => {
    rt.reduced = true;
    for (const [w, h] of [[320, 568], [375, 667], [402, 874]] as const) {
      rt.screen = { width: w, height: h, fontScale: 1 };
      const pic = lessonBox({ width: w, height: h, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
      await act(async () => { tree = create(<FlightShowMe learning/>); });
      await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
      await act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, pic.width, pic.height, FRAME));
      const drawn = rt.stages.length;
      for (const fontScale of [1, 1.3, 2]) {
        rt.screen = { width: w, height: h, fontScale };
        // The picture keeps its size upright, so GLStage draws no new still: only React redraws the sum.
        expect(lessonBox({ width: w, height: h, insets: { top: 0, bottom: 0 }, fontScale }, WIDE_LESSON)).toEqual(pic);
        await act(async () => tree!.update(<FlightShowMe learning/>));
        const sum = sumBox(pic.width);
        for (const [name, b] of drawnBoxes()) expect(gap(sum, b), `${w}x${h} at text ${fontScale}: ${name}`).toBeGreaterThanOrEqual(KEEP - 1e-6);
      }
      expect(rt.stages).toHaveLength(drawn);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
  // Recheck S-1: Reduce Motion's answer arrives after mount. The surface can draw its one still frame with it before the
  // lesson's passive effects run; nothing afterwards may take that still's tap away, and no other frame is coming.
  it('keeps the Reduce Motion still and its tap when the motion setting arrives after the first frames', async () => {
    for (const learning of [true, false]) {
      rt.reduced = false;
      rt.screen = { width: 320, height: 568, fontScale: 1 };
      const pic = lessonBox({ width: 320, height: 568, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
      await act(async () => { tree = create(<FlightShowMe learning={learning}/>); });
      await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
      for (let i = 0; i < 20; i++) await act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, pic.width, pic.height, FRAME));
      // Reduce Motion turns out to be on: the surface stops looping and draws one still, before the passive effects.
      rt.reduced = true;
      rt.drawOnLayout = { width: pic.width, height: pic.height };
      const before = rt.stages.length;
      await act(async () => tree!.update(<FlightShowMe learning={learning}/>));
      expect(rt.drawOnLayout, 'the still frame was drawn').toBeNull();
      expect(rt.gl[rt.gl.length - 1].active).toBe(false);
      // That still is the one on screen: its stage lives, and its tap shows, on its spot.
      expect(rt.stages).toHaveLength(before + 1);
      const still = rt.stages[rt.stages.length - 1];
      expect(still.disposed, `learning ${learning}`).toBe(false);
      expect(rt.stages.slice(0, -1).every((st) => st.disposed)).toBe(true);
      const tap = byId('flight-lesson-tap').props.style as { opacity: { value: number }; transform: { translateX?: { value: number } }[] };
      expect(tap.opacity.value, `learning ${learning}`).toBe(learning ? STILL_RING_TAP : STILL_TAP);
      expect(tap.transform[0].translateX!.value).toBeGreaterThan(-999);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
  // Recheck 2 S-1: coming back (the app to the foreground, or the sheet shown again) mounts a new surface that draws its one
  // still at once; nothing left over from the time without a surface may take it away.
  it('keeps the Reduce Motion still and its tap when the lesson comes back after being inactive', async () => {
    rt.reduced = true;
    for (const learning of [true, false]) {
      rt.screen = { width: 320, height: 568, fontScale: 1 };
      const pic = lessonBox({ width: 320, height: 568, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
      await act(async () => { tree = create(<FlightShowMe learning={learning}/>); });
      await act(async () => byId('flight-lesson').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: pic.width, height: pic.height } } }));
      await act(async () => rt.gl[rt.gl.length - 1].onFrame({} as never, pic.width, pic.height, 0));
      const surfaces = rt.gl.length;
      // Into the background: the surface goes and the forest with it.
      await act(async () => tree!.update(<FlightShowMe learning={learning} active={false}/>));
      expect(rt.stages[rt.stages.length - 1].disposed).toBe(true);
      // Back: the new surface draws its still as it mounts, before the lesson's passive effects run.
      rt.drawOnLayout = { width: pic.width, height: pic.height };
      await act(async () => tree!.update(<FlightShowMe learning={learning} active/>));
      expect(rt.drawOnLayout, 'the still frame was drawn').toBeNull();
      expect(rt.gl.length).toBeGreaterThan(surfaces);
      const still = rt.stages[rt.stages.length - 1];
      expect(still.disposed, `learning ${learning}`).toBe(false);
      const tap = byId('flight-lesson-tap').props.style as { opacity: { value: number }; transform: { translateX?: { value: number } }[] };
      expect(tap.opacity.value, `learning ${learning}`).toBe(learning ? STILL_RING_TAP : STILL_TAP);
      expect(tap.transform[0].translateX!.value).toBeGreaterThan(-999);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
});
