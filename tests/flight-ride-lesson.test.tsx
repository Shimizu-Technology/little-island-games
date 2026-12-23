/**
 * Amendment 2, #463: "Show me" with the ride. Where the mode rides, the lesson draws the child's own Islander riding
 * Tavi in the saddle their outfit maps to (three/gliders.ts), and every move it draws is the real rules' own: the
 * lesson round (play/lesson.ts) played by the same scripted taps, from take-off and the soft leaves (no heart lost)
 * through two openings. Reduce Motion's still shows the ride too. Its screen-reader words say Tavi. Without the ride
 * the lesson is exactly the checkpoint's glider, whatever the switch says.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { GliderDesign } from '../src/arcade/games/fruit-bat-flight/three/glider';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const rt = vi.hoisted(() => ({
  reduced: false,
  screen: { width: 402, height: 874, fontScale: 1 },
  gl: [] as { onFrame: GLFrame; active: boolean }[],
  stages: [] as { options: { ride?: boolean; gliderDesign?: unknown; rings?: unknown; raised?: boolean; world: string }; views: FlightView[]; disposed: boolean }[],
}));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return { View: 'View', useWindowDimensions: () => rt.screen, Animated: { View: 'AnimatedView', Value, timing: () => ({ start() {} }) } };
});
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => rt.reduced }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { rt.gl.push(p); return null; } }));
vi.mock('../src/arcade/games/fruit-bat-flight/three/view', async (importOriginal) => ({ ...(await importOriginal<object>()), projectFlightPoint: (_v: unknown, _a: number, _x: number, _y: number, out: { screenX: number; screenY: number }) => { out.screenX = 0.5; out.screenY = 0.5; return out; } }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    record: (typeof rt.stages)[number];
    world = { currentView: {} };
    constructor(o: (typeof rt.stages)[number]['options']) { this.record = { options: o, views: [], disposed: false }; rt.stages.push(this.record); }
    setClearTop() {}
    setRings() {}
    update(v: FlightView) { this.record.views.push({ ...v }); }
    render() {}
    dispose() { this.record.disposed = true; }
  },
}));
// The switch is held on for World 1, Endless and Number Canopy, so a lesson told not to ride shows it isn't the switch deciding.
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async (importOriginal) => ({ ...(await importOriginal<object>()), RIDE_LOOK: new Set(['w1', 'endless', 'learn']) }));

const { FlightShowMe } = await import('../src/arcade/games/fruit-bat-flight/play/ShowMe');
const { FlightLessonRound, flightLesson } = await import('../src/arcade/games/fruit-bat-flight/play/lesson');
const { FLIGHT_GLIDERS } = await import('../src/arcade/games/fruit-bat-flight/three/gliders');
const W = await import('../src/arcade/games/fruit-bat-flight/play/lessonWords');
const { createRaisedRingsSlot, createRingsSlot } = await import('../src/arcade/games/fruit-bat-flight/three/rings');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  rt.reduced = false;
  rt.gl = [];
  rt.stages = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
const lastGL = () => rt.gl[rt.gl.length - 1];
const label = () => tree!.root.findByProps({ testID: 'flight-lesson' }).props.accessibilityLabel as string;

describe('the ride lesson', () => {
  it('draws the Islander riding Tavi in the saddle each outfit maps to', async () => {
    for (const outfit of ['island', 'sunhat', 'explorer', 'starlight'] as const) {
      rt.stages = [];
      await act(async () => { tree = create(<FlightShowMe learning={false} ride outfit={outfit}/>); });
      lastGL().onFrame({} as never, 330, 248, 1 / 60);
      expect(rt.stages[0].options.ride, outfit).toBe(true);
      expect(rt.stages[0].options.gliderDesign, outfit).toBe(FLIGHT_GLIDERS[outfit]);
      // A mode that rides is in RIDE_LOOK, so its lesson shows the raised forest, as its board does (#462).
      expect(rt.stages[0].options.raised, outfit).toBe(true);
      expect((rt.stages[0].options.gliderDesign as GliderDesign).saddle, outfit).toMatch(/Weave$/);
      expect(label()).toBe(W.RIDE_LESSON_LABEL);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('moves only as the rules move: the lesson round, frame by frame, lifts, brushes the leaves with no heart lost, and rises through two openings', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false} ride outfit="sunhat"/>); });
    const script = flightLesson();
    const frames = Math.ceil((script.end / 240) * 60) + 2;
    for (let i = 0; i < frames; i++) lastGL().onFrame({} as never, 330, 248, 1 / 60);
    const views = rt.stages[0].views;
    // The same round, played by the same taps on its own: every drawn place, speed and phase is the rules'.
    const own = new FlightLessonRound(flightLesson());
    views.forEach((v, i) => {
      own.advance(1 / 60);
      const r = own.view();
      expect({ x: v.x, y: v.y, phase: v.phase, passed: v.passed }, `frame ${i}`).toEqual({ x: r.x, y: r.y, phase: r.phase, passed: r.passed });
    });
    // It lifts (a tap raises it), touches the leaves, and ends through two openings with every heart.
    expect(views.some((v, i) => i > 0 && v.y > views[i - 1].y + 1e-6)).toBe(true);
    expect(views.some((v) => v.y <= 0.031)).toBe(true);
    expect(views[views.length - 1].passed).toBe(2);
    expect(views.every((v) => v.hearts === v.maxHearts)).toBe(true);
  });

  it('with Reduce Motion is one still of the ride in the first opening', async () => {
    rt.reduced = true;
    await act(async () => { tree = create(<FlightShowMe learning={false} ride outfit="starlight"/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(lastGL().active).toBe(false);
    expect(rt.stages).toHaveLength(1);
    expect(rt.stages[0].options).toEqual(expect.objectContaining({ ride: true, gliderDesign: FLIGHT_GLIDERS.starlight, raised: true }));
    const views = rt.stages[0].views, still = views[views.length - 1];
    expect(still.x).toBeGreaterThanOrEqual(still.trees.find((t) => t.index === 0)!.x);
    expect(label()).toBe(W.RIDE_LESSON_LABEL);
  });

  it('shows Number Canopy\'s ride waiting by the rings, with its own words', async () => {
    await act(async () => { tree = create(<FlightShowMe learning ride outfit="explorer"/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(rt.stages[0].options).toEqual(expect.objectContaining({ ride: true, gliderDesign: FLIGHT_GLIDERS.explorer, raised: true }));
    // The raised rings, as Number Canopy's board draws them in the raised forest (#465).
    expect(rt.stages[0].options.rings).toBe(createRaisedRingsSlot);
    expect(label()).toBe(W.RIDE_CANOPY_LESSON_LABEL);
  });

  it("with Reduce Motion, Number Canopy's still is the ride waiting by the rings in the raised look", async () => {
    rt.reduced = true;
    await act(async () => { tree = create(<FlightShowMe learning ride outfit="sunhat"/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(lastGL().active).toBe(false);
    expect(rt.stages).toHaveLength(1);
    expect(rt.stages[0].options).toEqual(expect.objectContaining({ ride: true, gliderDesign: FLIGHT_GLIDERS.sunhat, raised: true, rings: createRaisedRingsSlot }));
    // The still is a hover in front of the rings (the canopy stage draws the wait as a hover: play/canopyRun.ts).
    const views = rt.stages[0].views, still = views[views.length - 1];
    expect(still.phase).toBe('hover');
    expect(still.hovering).toBe(true);
    expect(label()).toBe(W.RIDE_CANOPY_LESSON_LABEL);
  });

  it('starts a new showing when the ride is switched', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    await act(async () => { tree!.update(<FlightShowMe learning={false} ride outfit="island"/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(rt.stages.map((s) => s.options.ride)).toEqual([false, true]);
    expect(rt.stages[0].disposed).toBe(true);
  });
});

describe('the lesson without the ride', () => {
  it('is the checkpoint\'s glider lesson, whatever the switch holds: no saddle, glider words', async () => {
    for (const learning of [false, true]) {
      rt.stages = [];
      await act(async () => { tree = create(<FlightShowMe learning={learning}/>); });
      lastGL().onFrame({} as never, 330, 248, 1 / 60);
      expect(rt.stages[0].options.ride).toBe(false);
      expect(rt.stages[0].options).not.toHaveProperty('gliderDesign');
      expect(rt.stages[0].options).not.toHaveProperty('raised');
      if (learning) expect(rt.stages[0].options.rings).toBe(createRingsSlot);
      expect(label()).toBe(learning ? W.CANOPY_LESSON_LABEL : W.FLIGHT_LESSON_LABEL);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
});
