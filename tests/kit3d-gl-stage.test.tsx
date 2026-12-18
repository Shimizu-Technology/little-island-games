/**
 * The shared 3D surface follows a turn. expo-gl writes the context's drawing size once, so after a
 * turn the stage must take the new size from the layout, in physical pixels, and redraw while paused.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ os: 'ios', create: null as null | ((gl: unknown) => void), raf: [] as ((t: number) => void)[], sizes: [] as number[][] }));
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return runtime.os; } }, PixelRatio: { getPixelSizeForLayoutSize: (n: number) => Math.round(n * 2) } }));
vi.mock('expo-gl', () => ({ GLView: (p: { onContextCreate: (gl: unknown) => void }) => { runtime.create = p.onContextCreate; return null; } }));
vi.mock('three', () => ({ WebGLRenderer: class { setPixelRatio() {} setSize(w: number, h: number) { runtime.sizes.push([w, h]); } dispose() {} } }));
const { GLStage } = await import('../src/arcade/kit3d/GLStage');

let tree: ReactTestRenderer, clock = 0;
const drawn: number[][] = [];
const tick = (n = 1) => { for (let i = 0; i < n; i++) { const run = runtime.raf.splice(0); clock += 16; for (const f of run) f(clock); } };
const layout = (width: number, height: number) => act(async () => tree.root.find(n => (n.type as unknown) === 'View' && n.props.testID === 'gl').props.onLayout({ nativeEvent: { layout: { width, height } } }));
const stage = (active: boolean) => <GLStage testID="gl" active={active} onFrame={(_r, w, h, dt) => { drawn.push([w, h, dt > 0 ? 1 : 0]); }}/>;
async function mount(active: boolean, gl: object) {
  await act(async () => { tree = create(stage(active)); });
  await act(async () => runtime.create!(gl));
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => runtime.raf.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  runtime.os = 'ios'; runtime.raf = []; runtime.sizes = []; drawn.length = 0;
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
  it('follows the live canvas on the web', async () => {
    runtime.os = 'web';
    const gl = { drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP() {} };
    await mount(true, gl);
    await layout(390, 844);
    gl.drawingBufferWidth = 1688; gl.drawingBufferHeight = 780;
    tick();
    expect(drawn.at(-1)).toEqual([1688, 780, 1]);
  });
});
