/**
 * The shared 3D surface follows a turn. expo-gl writes the context's drawing size once, so after a
 * turn the stage must take the new size from the layout, in physical pixels, and redraw while paused.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownFrames } from '../src/arcade/kit3d/shownFrames';

const runtime = vi.hoisted(() => ({ os: 'ios', create: null as null | ((gl: unknown) => void), web: null as null | object, raf: [] as ((t: number) => void)[], sizes: [] as number[][], presented: null as null | { presented: number; times: number[] }, reads: 0 }));
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return runtime.os; } }, PixelRatio: { getPixelSizeForLayoutSize: (n: number) => Math.round(n * 2) } }));
vi.mock('expo-gl', async () => {
  const { useEffect } = await import('react');
  return {
    GLView: (p: { onContextCreate: (gl: unknown) => void }) => {
      runtime.create = p.onContextCreate;
      // expo-gl's web canvas hands its context over in a passive effect, and again each time React re-runs that effect.
      useEffect(() => { if (runtime.web) runtime.create!(runtime.web); }, []);
      return null;
    },
  };
});
vi.mock('three', () => ({ WebGLRenderer: class { setPixelRatio() {} setSize(w: number, h: number) { runtime.sizes.push([w, h]); } dispose() {} } }));
// An expo-gl without our patch has no getPresentedFrames; with it, the log is null once the view is gone.
// GLStage reads the JSI module table (globalThis.expo.modules) when it loads, so set it up first.
(globalThis as { expo?: unknown }).expo = { modules: { ExpoGL: { get getPresentedFrames() { return runtime.presented && (() => { runtime.reads++; return runtime.presented; }); } } } };
const { GLStage } = await import('../src/arcade/kit3d/GLStage');

let tree: ReactTestRenderer, clock = 0;
const drawn: number[][] = [];
let shown: ShownFrames | undefined;
const tick = (n = 1) => { for (let i = 0; i < n; i++) { const run = runtime.raf.splice(0); clock += 16; for (const f of run) f(clock); } };
const layout = (width: number, height: number) => act(async () => tree.root.find(n => (n.type as unknown) === 'View' && n.props.testID === 'gl').props.onLayout({ nativeEvent: { layout: { width, height } } }));
const stage = (active: boolean) => <GLStage testID="gl" active={active} onFrame={(_r, w, h, dt, read) => { shown = read; drawn.push([w, h, dt > 0 ? 1 : 0]); }}/>;
async function mount(active: boolean, gl: object) {
  await act(async () => { tree = create(stage(active)); });
  await act(async () => runtime.create!(gl));
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => runtime.raf.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  runtime.os = 'ios'; runtime.web = null; runtime.raf = []; runtime.sizes = []; runtime.presented = null; runtime.reads = 0; shown = undefined; drawn.length = 0;
});
afterEach(async () => { await act(async () => tree.unmount()); vi.unstubAllGlobals(); });

describe('GLStage', () => {
  it('draws at the new size after the device turns, though the context still reports the old one', async () => {
    const gl = { drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} };
    await mount(true, gl);
    await layout(744, 1133);
    tick(2);
    expect(drawn.at(-1)).toEqual([1488, 2266, 1]);
    await layout(1133, 744);
    tick();
    expect(drawn.at(-1)).toEqual([2266, 1488, 1]);
    expect(runtime.sizes.at(-1)).toEqual([2266, 1488]);
  });
  it('takes the size when the layout comes first, and waits while there is none', async () => {
    await act(async () => { tree = create(stage(true)); });
    await layout(0, 0);
    await act(async () => runtime.create!({ drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} }));
    tick(5);
    expect(drawn).toHaveLength(0);
    await layout(1133, 744);
    tick();
    expect(drawn).toEqual([[2266, 1488, 1]]);
  });
  it('redraws a paused picture after a turn, then rests', async () => {
    await mount(false, { drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} });
    await layout(744, 1133);
    tick(5);
    expect(drawn).toHaveLength(1);
    await layout(1133, 744);
    tick(60);
    const after = drawn.slice(1);
    expect(after.length).toBeGreaterThan(5);
    expect(after.length).toBeLessThan(20);
    expect(after.every(d => d[0] === 2266 && d[1] === 1488 && d[2] === 0)).toBe(true);
  });
  it('draws one still frame when play pauses', async () => {
    await mount(true, { drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} });
    await layout(744, 1133);
    tick(30);
    const live = drawn.length;
    await act(async () => tree.update(stage(false)));
    tick(30);
    expect(drawn).toHaveLength(live + 1);
  });
  it('draws nothing more once it is taken away, even on a frame that comes before React runs its passive effects', async () => {
    // A lesson frees its scene in a layout effect as its stage goes; a frame after that would build a new one that nothing frees.
    function Sheet({ open }: { open: boolean }) {
      React.useLayoutEffect(() => { if (!open) tick(); }, [open]);
      return open ? stage(true) : null;
    }
    await act(async () => { tree = create(<Sheet open/>); });
    await act(async () => runtime.create!({ drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} }));
    tick(3);
    const live = drawn.length;
    expect(live).toBeGreaterThan(0);
    await act(async () => tree.update(<Sheet open={false}/>));
    tick(3);
    expect(drawn).toHaveLength(live);
  });
  it('starts nothing when the context arrives after it is taken away', async () => {
    // The native surface reports its context later, so it can miss the stage, or fall between it going and React running its passive effects.
    const late = { drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} };
    function Sheet({ open }: { open: boolean }) {
      React.useLayoutEffect(() => { if (!open) runtime.create!(late); }, [open]);
      return open ? stage(true) : null;
    }
    await act(async () => { tree = create(<Sheet open/>); });
    await act(async () => tree.update(<Sheet open={false}/>));
    await act(async () => runtime.create!(late));
    tick(3);
    expect(runtime.sizes).toHaveLength(0);
    expect(drawn).toHaveLength(0);
  });
  it('keeps drawing on the web when React re-runs its effects, as StrictMode does', async () => {
    runtime.os = 'web';
    runtime.web = { drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} };
    await act(async () => { tree = create(<React.StrictMode>{stage(true)}</React.StrictMode>); });
    // Two contexts, so the effects did run twice; only the second one's loop draws.
    expect(runtime.sizes).toHaveLength(2);
    tick(3);
    expect(drawn).toHaveLength(3);
  });
  it('follows the live canvas on the web', async () => {
    runtime.os = 'web';
    const gl = { drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} };
    await mount(true, gl);
    await layout(390, 844);
    gl.drawingBufferWidth = 1688; gl.drawingBufferHeight = 780;
    tick();
    expect(drawn.at(-1)).toEqual([1688, 780, 1]);
  });
  it('hands the frame callback a reader of the frames the display link presented, and reads once each time it is asked', async () => {
    runtime.presented = { presented: 3, times: [9.95, 9.97, 9.98] };
    await mount(true, { contextId: 1, drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} });
    tick(5);
    expect(runtime.reads).toBe(0);
    // Frames shown before the first ask are not the meter's.
    expect(shown!()).toEqual([]);
    expect(runtime.reads).toBe(1);
    // The GPU falls behind: the stage keeps drawing on every tick, and nothing new is shown.
    const before = drawn.length;
    tick(6);
    expect(drawn).toHaveLength(before + 6);
    expect(shown!()).toEqual([]);
    runtime.presented = { presented: 5, times: [9.97, 9.98, 10.1, 10.125] };
    tick();
    expect(shown!()).toEqual([10100, 10125]);
    expect(shown!()).toEqual([]);
    expect(runtime.reads).toBe(4);
  });
  it('never calls the native getter when no frame meter asks, as in a family build', async () => {
    runtime.presented = { presented: 3, times: [9.95, 9.97, 9.98] };
    await mount(true, { contextId: 1, drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} });
    tick(60);
    await act(async () => tree.update(stage(false)));
    tick(5);
    expect(drawn).toHaveLength(61);
    expect(shown).toBeTypeOf('function');
    expect(runtime.reads).toBe(0);
  });
  it('hands over no reader where the native side can\'t tell', async () => {
    await mount(true, { contextId: 1, drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} });
    tick(3);
    expect(drawn).toHaveLength(3);
    expect(shown).toBeUndefined();
  });
});
