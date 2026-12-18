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
  gl: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  stages: [] as { views: FlightView[]; rings: unknown[]; dt: number[]; disposed: boolean; withRings: boolean }[],
}));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return { View: 'View', Animated: { View: 'AnimatedView', Value, timing: () => ({ start() {} }) } };
});
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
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
const { FLIGHT_LESSON_LABEL, CANOPY_LESSON_LABEL } = await import('../src/arcade/games/fruit-bat-flight/play/lessonWords');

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

describe('the flying lesson as drawn', () => {
  it('speaks its steps and draws the lesson round, frame by frame, through the leaves and two openings', async () => {
    await act(async () => { tree = create(<FlightShowMe learning={false}/>); });
    const box = tree!.root.findByProps({ testID: 'flight-lesson' });
    expect(box.props.accessible).toBe(true);
    expect(box.props.accessibilityLabel).toBe(FLIGHT_LESSON_LABEL);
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
    expect(tree!.root.findByProps({ testID: 'flight-lesson' }).props.accessibilityLabel).toBe(CANOPY_LESSON_LABEL);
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
