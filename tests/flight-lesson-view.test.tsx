/**
 * Issue #196: the new flight's "Show me" as drawn. The forest it draws is the lesson round's own view
 * (play/lesson.ts), it speaks its steps to a screen reader, it is one still with Reduce Motion, Number
 * Canopy's lesson draws its rings, and a sheet that closes lets go of the GL surface and the forest.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const rt = vi.hoisted(() => ({
  reduced: false,
  screen: { width: 402, height: 874, fontScale: 1 },
  gl: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  stages: [] as { views: FlightView[]; rings: unknown[]; dt: number[]; disposed: boolean; withRings: boolean }[],
}));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return { View: 'View', useWindowDimensions: () => rt.screen, Animated: { View: 'AnimatedView', Value, timing: () => ({ start() {} }) } };
});
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => rt.reduced }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => { rt.gl.push(p); return null; },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/three/view', async (importOriginal) => ({ ...(await importOriginal<object>()), projectFlightPoint: (_v: unknown, _a: number, _x: number, _y: number, out: { screenX: number; screenY: number }) => { out.screenX = 0.5; out.screenY = 0.5; return out; } }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    record = { views: [] as FlightView[], rings: [] as unknown[], dt: [] as number[], disposed: false, withRings: false };
    world = { currentView: {} };
    constructor(o: { rings?: unknown }) { this.record.withRings = !!o.rings; rt.stages.push(this.record); }
    setClearTop() {}
    setRings(r: { chosen: unknown }) { this.record.rings.push(r.chosen); }
    update(v: FlightView, dt: number) { this.record.views.push({ ...v }); this.record.dt.push(dt); }
    render() {}
    dispose() { this.record.disposed = true; }
  },
}));

const { FlightShowMe } = await import('../src/arcade/games/fruit-bat-flight/play/ShowMe');
const { flightLesson, canopyLesson } = await import('../src/arcade/games/fruit-bat-flight/play/lesson');
const { RIDE_LESSON_LABEL, RIDE_CANOPY_LESSON_LABEL } = await import('../src/arcade/games/fruit-bat-flight/play/lessonWords');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  rt.reduced = false;
  rt.screen = { width: 402, height: 874, fontScale: 1 };
  rt.gl = [];
  rt.stages = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
const lastGL = () => rt.gl[rt.gl.length - 1];

describe('the flying lesson as drawn', () => {
  it('speaks its steps and draws the lesson round, frame by frame, through the leaves and two openings', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    const box = tree!.root.findByProps({ testID: 'flight-lesson' });
    expect(box.props.accessible).toBe(true);
    expect(box.props.accessibilityLabel).toBe(RIDE_LESSON_LABEL);
    const script = flightLesson();
    const frames = Math.ceil((script.end / 240) * 60) + 2;
    for (let i = 0; i < frames; i++) lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(rt.stages).toHaveLength(1);
    const views = rt.stages[0].views;
    expect(views[0].phase).toBe('start');
    expect(views.some((v) => v.y <= 0.031)).toBe(true);
    expect(views[views.length - 1].passed).toBe(2);
    expect(views.every((v) => v.hearts === v.maxHearts)).toBe(true);
    expect(rt.stages[0].withRings).toBe(false);
    expect(tree!.root.findAll((n) => n.props.testID === 'flight-lesson-sum')).toHaveLength(0);
  });

  it('with Reduce Motion is one still of the glider in the first opening, on a surface that does not loop', async () => {
    rt.reduced = true;
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    expect(lastGL().active).toBe(false);
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    const views = rt.stages[0].views, still = views[views.length - 1];
    const first = still.trees.find((t) => t.index === 0)!;
    expect(still.x).toBeGreaterThanOrEqual(first.x);
    expect(still.passed).toBe(0);
    // A second frame draws the same still, with no time.
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(rt.stages[0].dt[rt.stages[0].dt.length - 1]).toBe(0);
    expect(rt.stages[0].views[rt.stages[0].views.length - 1].x).toBe(still.x);
  });

  it('with Reduce Motion keeps the still tap on its spot when the layout comes late, or turns or resizes', async () => {
    rt.reduced = true;
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    // The first frame comes before any layout: the still shows its tap, placed on a 1 by 1 box.
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    const at = () => {
      const tap = tree!.root.findByProps({ testID: 'flight-lesson-tap' });
      const [x, y] = tap.props.style.transform as { translateX?: { value: number }; translateY?: { value: number } }[];
      return { x: x.translateX!.value, y: y.translateY!.value, shown: (tap.props.style.opacity as { value: number }).value };
    };
    expect(at().shown).toBe(0.5);
    const layout = (width: number, height: number) => act(async () => {
      tree!.root.findByProps({ testID: 'flight-lesson' }).props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    });
    await layout(330, 248);
    expect(at().x).toBeCloseTo(0.78 * 330 - 28);
    expect(at().y).toBeCloseTo(0.72 * 248 - 28);
    // Turned on its side: no new frame is drawn under Reduce Motion, and the tap still follows.
    await layout(480, 360);
    expect(at().x).toBeCloseTo(0.78 * 480 - 28);
    expect(at().y).toBeCloseTo(0.72 * 360 - 28);
    expect(at().shown).toBe(0.5);
  });

  it('does not show a tap on a layout before the lesson has tapped', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    await act(async () => {
      tree!.root.findByProps({ testID: 'flight-lesson' }).props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 330, height: 248 } } });
    });
    const tap = tree!.root.findByProps({ testID: 'flight-lesson-tap' });
    expect((tap.props.style.transform[0] as { translateX: { value: number } }).translateX.value).toBe(-999);
  });

  it('lets go of the surface and the forest when the sheet closes, and starts again from the top', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false} active/>); });
    for (let i = 0; i < 90; i++) lastGL().onFrame({} as never, 330, 248, 1 / 60);
    const count = rt.gl.length;
    await act(async () => { tree!.update(<FlightShowMe learning={false} active={false}/>); });
    expect(rt.stages[0].disposed).toBe(true);
    expect(tree!.root.findAll((n) => n.props.testID === 'flight-lesson-gl')).toHaveLength(0);
    expect(rt.gl.length).toBe(count);
    await act(async () => { tree!.update(<FlightShowMe learning={false} active/>); });
    lastGL().onFrame({} as never, 330, 248, 1 / 60);
    expect(rt.stages).toHaveLength(2);
    expect(rt.stages[1].views[0].phase).toBe('start');
  });
});

describe("Number Canopy's lesson as drawn", () => {
  it('speaks its steps and draws the rings, with the answer ring chosen', async () => {
    await act(async () => { tree = create(<FlightShowMe learning/>); });
    expect(tree!.root.findByProps({ testID: 'flight-lesson' }).props.accessibilityLabel).toBe(RIDE_CANOPY_LESSON_LABEL);
    const script = canopyLesson();
    const frames = Math.ceil((script.end / 240) * 60) + 2;
    await act(async () => { for (let i = 0; i < frames; i++) lastGL().onFrame({} as never, 330, 248, 1 / 60); });
    const stage = rt.stages[0];
    expect(stage.withRings).toBe(true);
    expect(stage.rings[0]).toBeNull();
    expect(stage.rings.filter((r) => r !== null).length).toBeGreaterThan(0);
    expect(stage.views[stage.views.length - 1].passed).toBe(2);
    // The sum is shown above the forest, as on the board: the second question's by now.
    const sum = tree!.root.findByProps({ testID: 'flight-lesson-sum' });
    expect(sum.findByType('Text' as never).props.children).toMatch(/^\d+ [+−] \d+ = \?$/);
  });
});

describe('the size of the picture', () => {
  const heightOn = async (width: number, height: number) => {
    rt.screen = { width, height, fontScale: 1 };
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    const { style } = tree!.root.findByProps({ testID: 'flight-lesson' }).props;
    await act(async () => tree!.unmount());
    tree = undefined;
    rt.screen = { width: 402, height: 874, fontScale: 1 };
    expect(style).toMatchObject({ width: '100%' });
    return style.height;
  };
  it('keeps its own shape upright, and fits above the pinned start button on a short, wide screen', async () => {
    expect(await heightOn(320, 568)).toBe(183);
    expect(await heightOn(744, 1133)).toBe(360);
    // The sheet has 176 pt between the picture's top and the footer here.
    expect(await heightOn(667, 375)).toBe(176);
  });
  it('stands Number Canopy\'s sum at the top right in every shape, in the sky the lesson keeps above its forest', async () => {
    // Where it stands clear of every ring, the glider and the tap is measured in tests/flight-lesson-sum.test.tsx.
    const sumStyle = async (width: number, height: number) => {
      rt.screen = { width, height, fontScale: 1 };
      await act(async () => { tree = create(<FlightShowMe learning/>); });
      await act(async () => lastGL().onFrame({} as never, 100, 75, 1 / 60));
      const { style } = tree!.root.findByProps({ testID: 'flight-lesson-sum' }).props;
      await act(async () => tree!.unmount());
      tree = undefined;
      rt.screen = { width: 402, height: 874, fontScale: 1 };
      return style;
    };
    for (const [w, h] of [[667, 375], [667, 450], [402, 874], [320, 568], [744, 1133], [1133, 744]] as const) {
      const style = await sumStyle(w, h);
      expect(style, `${w}x${h}`).toMatchObject({ position: 'absolute', top: 8, right: 8 });
      expect(style).not.toHaveProperty('left');
      expect(style).not.toHaveProperty('alignSelf');
    }
  });
});
