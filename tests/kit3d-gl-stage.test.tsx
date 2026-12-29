/**
 * The shared 3D surface follows a turn. expo-gl writes the context's drawing size once, so after a
 * turn the stage must take the new size from the layout, in physical pixels, and redraw while paused.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShownFrames } from '../src/arcade/kit3d/shownFrames';
import { BUSY, LIMIT, VALVE } from '../src/arcade/kit3d/backlog';

const runtime = vi.hoisted(() => ({ os: 'ios', create: null as null | ((gl: unknown) => void), web: null as null | object, raf: [] as ((t: number) => void)[], sizes: [] as number[][], presented: null as null | { presented: number; times: number[] }, reads: 0, gpu: null as null | GLThread, oldPatch: false, gone: false, drawnReads: 0 }));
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
// An expo-gl without our patch has neither getter, and one with the first version of it has only getPresentedFrames.
// getFramesDrawn is null once the context is gone. GLStage reads the JSI module table (globalThis.expo.modules)
// when it loads, so set it up first.
(globalThis as { expo?: unknown }).expo = { modules: { ExpoGL: {
  get getPresentedFrames() { return runtime.presented && (() => { runtime.reads++; return runtime.presented; }); },
  get getFramesDrawn() { return runtime.gpu && !runtime.oldPatch ? (id: number) => { runtime.drawnReads++; return runtime.gone || id !== runtime.gpu!.gl.contextId ? null : runtime.gpu!.drawn; } : undefined; },
} } };
const { GLStage, FIRST_PRESENT_FRAMES } = await import('../src/arcade/kit3d/GLStage');
const { FirstFrame } = await import('../src/arcade/kit3d/firstFrame');

let tree: ReactTestRenderer, clock = 0;
const drawn: number[][] = [], dts: number[] = [];
let shown: ShownFrames | undefined;
const tick = (n = 1) => { for (let i = 0; i < n; i++) { const run = runtime.raf.splice(0); clock += 16; for (const f of run) f(clock); } };
const layout = (width: number, height: number) => act(async () => tree.root.find(n => (n.type as unknown) === 'View' && n.props.testID === 'gl').props.onLayout({ nativeEvent: { layout: { width, height } } }));
const stage = (active: boolean) => <GLStage testID="gl" active={active} onFrame={(_r, w, h, dt, read) => { shown = read; drawn.push([w, h, dt > 0 ? 1 : 0]); dts.push(dt); }}/>;
async function mount(active: boolean, gl: object) {
  await act(async () => { tree = create(stage(active)); });
  await act(async () => runtime.create!(gl));
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => runtime.raf.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  runtime.os = 'ios'; runtime.web = null; runtime.raf = []; runtime.sizes = []; runtime.presented = null; runtime.reads = 0; runtime.gpu = null; runtime.oldPatch = false; runtime.gone = false; runtime.drawnReads = 0; shown = undefined; drawn.length = 0; dts.length = 0;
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

/**
 * expo-gl's GL thread as our patch counts it (patches/README.md): each `endFrameEXP()` queues a frame and a
 * flush, a flush runs every frame queued so far and the count goes up by each, and the display link presents
 * once per flush that drew anything.
 */
type GLThread = ReturnType<typeof glThread>;
function glThread() {
  const g = {
    sent: 0, drawn: 0, presented: 0,
    gl: { contextId: 1, drawingBufferWidth: 780, drawingBufferHeight: 1688, endFrameEXP: vi.fn(() => { g.sent++; }) },
    /** One flush: every frame queued so far, then one presentation. */
    flush() { if (g.drawn < g.sent) { g.drawn = g.sent; g.presented++; } },
    get queued() { return g.sent - g.drawn; },
  };
  runtime.gpu = g;
  return g;
}
/** Ticks `n` times, running `gpu` after each, and gives the clock times at which a frame was drawn. */
function play(n: number, gpu: (i: number) => void = () => {}) {
  const at: number[] = [];
  for (let i = 0; i < n; i++) { const before = drawn.length; tick(); if (drawn.length > before) at.push(clock); gpu(i); }
  return at;
}

describe('GLStage while the GL thread falls behind', () => {
  it('sends a frame on every tick while the GL thread keeps up', async () => {
    const g = glThread();
    await mount(true, g.gl);
    play(120, () => g.flush());
    expect(drawn).toHaveLength(120);
    expect(g.gl.endFrameEXP).toHaveBeenCalledTimes(120);
  });
  it('stops at the limit while nothing is drawn, keeps ticking, and draws every tick again once the GL thread catches up', async () => {
    const g = glThread();
    await mount(true, g.gl);
    tick(10);
    expect(g.gl.endFrameEXP).toHaveBeenCalledTimes(LIMIT);
    expect(drawn).toHaveLength(LIMIT);
    expect(runtime.raf).toHaveLength(1);
    g.flush();
    const before = drawn.length;
    play(30, () => g.flush());
    expect(drawn).toHaveLength(before + 30);
  });
  it('keeps a slow GL thread two frames behind at most, and draws at its pace', async () => {
    // One frame every three ticks for five seconds; one flush at a time, as the GL queue runs them.
    const g = glThread();
    await mount(true, g.gl);
    let most = 0;
    play(300, i => { if (i % 3 === 2 && g.queued) g.drawn++; most = Math.max(most, g.queued); });
    expect(most).toBeLessThanOrEqual(LIMIT);
    expect(g.drawn).toBeGreaterThanOrEqual(99);
  });
  it('slows the board after a hold, and never jumps it', async () => {
    const g = glThread();
    await mount(true, g.gl);
    tick(10);
    g.flush();
    tick();
    // The frame after the hold covers the wait, clamped to 50 ms as every frame is.
    expect(dts.at(-1)).toBe(0.05);
    expect(dts.every(dt => dt <= 0.05)).toBe(true);
  });
  it('lets one frame through per valve when nothing is ever drawn, never two, so a board is never frozen', async () => {
    const g = glThread();
    await mount(true, g.gl);
    const at = play(250);
    const valve = at.slice(LIMIT);
    expect(valve.length).toBeGreaterThanOrEqual(6);
    const gaps = [valve[0] - at[LIMIT - 1], ...valve.slice(1).map((t, i) => t - valve[i])];
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(VALVE);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(VALVE + 16);
  });
  it('reads the count only for a frame it is about to send, never while resting or while the surface has no size', async () => {
    const g = glThread();
    await mount(false, g.gl);
    tick(30);
    expect(drawn).toHaveLength(1);
    // The one paused still asked once; resting after it asks nothing.
    expect(runtime.drawnReads).toBe(1);
    await act(async () => tree.update(stage(true)));
    await layout(0, 0);
    tick(30);
    expect(drawn).toHaveLength(1);
    expect(runtime.drawnReads).toBe(1);
    await layout(390, 844);
    tick();
    expect(runtime.drawnReads).toBe(2);
  });
  it('draws a paused still and the stills after a turn while the GL thread is behind, as it draws them', async () => {
    const g = glThread();
    await mount(true, g.gl);
    await layout(390, 844);
    tick(10);
    expect(drawn).toHaveLength(LIMIT);
    await act(async () => tree.update(stage(false)));
    // A stopped GL thread still gets its paused picture: the valve lets it through.
    tick(Math.ceil(VALVE / 16) + 1);
    expect(drawn).toHaveLength(LIMIT + 1);
    await layout(844, 390);
    tick(10);
    // Nothing drawn yet, so no still waits in the queue beyond the limit.
    expect(drawn).toHaveLength(LIMIT + 1);
    play(60, () => g.flush());
    const turned = drawn.slice(LIMIT + 1);
    expect(turned.length).toBeGreaterThan(5);
    expect(turned.length).toBeLessThan(20);
    expect(turned.every(f => f[0] === 1688 && f[1] === 780 && f[2] === 0)).toBe(true);
  });
  it('keeps paused stills two queued at most, so a buffer resize asked at the next turn waits behind two frames, and stills follow it', async () => {
    // A slow GL thread: one frame every eight ticks, one flush at a time. expo-gl resizes the native buffer in a job
    // queued at the turn on the same GL queue; every frame queued before it draws into the old buffer.
    const g = glThread();
    await mount(false, g.gl);
    await layout(390, 844);
    let i = 0;
    const slow = (n: number) => play(n, () => { if (++i % 8 === 0 && g.queued) g.drawn++; });
    slow(10);
    await layout(844, 390);
    slow(40);
    // The second turn comes while the first turn's stills are still being drawn.
    await layout(390, 844);
    const ahead = g.queued, job = g.sent;
    expect(ahead).toBeLessThanOrEqual(LIMIT);
    slow(200);
    // Stills sent after the resize job draw into the new buffer, so the paused picture ends right.
    expect(g.sent - job).toBeGreaterThan(5);
    expect(drawn.at(-1)).toEqual([780, 1688, 0]);
  });
  it('resumes after a pause and a turn on the very next tick, with no stutter, when the GL thread kept up', async () => {
    const g = glThread();
    await mount(true, g.gl);
    await layout(390, 844);
    play(30, () => g.flush());
    await act(async () => tree.update(stage(false)));
    await layout(844, 390);
    play(30, () => g.flush());
    await act(async () => tree.update(stage(true)));
    const before = drawn.length;
    const at = play(60, () => g.flush());
    expect(drawn).toHaveLength(before + 60);
    expect(at.slice(1).every((t, i) => t - at[i] === 16)).toBe(true);
    expect(dts.slice(before).every(dt => dt > 0 && dt <= 0.017)).toBe(true);
  });
  it('resumes after stills held behind a stopped GL thread as soon as it drains them, then draws every tick', async () => {
    const g = glThread();
    await mount(true, g.gl);
    await layout(390, 844);
    play(30, () => g.flush());
    await act(async () => tree.update(stage(false)));
    await layout(844, 390);
    // Under the valve's half second, so only the stills that fit the limit have gone.
    tick(20);
    expect(g.queued).toBe(LIMIT);
    await act(async () => tree.update(stage(true)));
    const before = drawn.length;
    tick(5);
    expect(drawn).toHaveLength(before);
    g.flush();
    play(30, () => g.flush());
    expect(drawn).toHaveLength(before + 30);
  });
  it('never holds with an older native build that has no drawn count, or once the context is gone', async () => {
    let g = glThread();
    runtime.oldPatch = true;
    await mount(true, g.gl);
    tick(60);
    expect(drawn).toHaveLength(60);
    await act(async () => tree.unmount());
    drawn.length = 0; runtime.oldPatch = false; runtime.gone = true;
    g = glThread();
    await mount(true, g.gl);
    tick(60);
    expect(drawn).toHaveLength(60);
    // Once the count is missing the stage stops asking.
    expect(runtime.drawnReads).toBe(1);
  });
  it('hands a frame meter the same readings while the stage holds, and the meter\'s reads stay its own', async () => {
    runtime.presented = { presented: 3, times: [9.95, 9.97, 9.98] };
    const g = glThread();
    await mount(true, g.gl);
    play(5, () => g.flush());
    expect(runtime.reads).toBe(0);
    expect(shown!()).toEqual([]);
    expect(runtime.reads).toBe(1);
    // The GL thread stops: nothing new is shown, and the stage draws nothing more.
    tick(2);
    const before = drawn.length;
    tick(6);
    expect(drawn).toHaveLength(before);
    expect(shown!()).toEqual([]);
    runtime.presented = { presented: 5, times: [9.97, 9.98, 10.1, 10.125] };
    g.flush();
    tick();
    expect(shown!()).toEqual([10100, 10125]);
    expect(shown!()).toEqual([]);
    expect(runtime.reads).toBe(4);
  });
});

/**
 * A round's first picture (kit3d/firstFrame.ts): around a round's board, the stage asks the screen to wait as it mounts,
 * and lets go once its first frame has reached the screen before the round shows: FIRST_PRESENT_FRAMES display frames after
 * the GL thread's count says it is drawn, or a display frame after it is sent where there is no count.
 */
describe('GLStage and a round\'s first picture', () => {
  const asks = { made: 0, released: 0 };
  const hold = () => { asks.made++; let done = false; return () => { if (!done) { done = true; asks.released++; } }; };
  const held = (active: boolean) => <FirstFrame.Provider value={hold}>{stage(active)}</FirstFrame.Provider>;
  beforeEach(() => { asks.made = 0; asks.released = 0; });

  it('asks as it mounts, and lets go a display frame after its first frame is sent', async () => {
    await act(async () => { tree = create(held(true)); });
    expect(asks).toEqual({ made: 1, released: 0 });
    await act(async () => runtime.create!({ drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} }));
    tick();
    expect(drawn).toHaveLength(1);
    expect(asks.released).toBe(0);
    tick();
    expect(asks.released).toBe(1);
    tick(5);
    expect(asks).toEqual({ made: 1, released: 1 });
  });
  it('lets go after its first still frame when the round is paused from the start', async () => {
    await act(async () => { tree = create(held(false)); });
    await act(async () => runtime.create!({ drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} }));
    tick(2);
    expect(drawn).toHaveLength(1);
    expect(asks.released).toBe(1);
  });
  it('waits while the surface has no size, and lets go as it goes if it never drew', async () => {
    await act(async () => { tree = create(held(true)); });
    await layout(0, 0);
    await act(async () => runtime.create!({ drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} }));
    tick(5);
    expect(drawn).toHaveLength(0);
    expect(asks.released).toBe(0);
    await act(async () => tree.update(<FirstFrame.Provider value={hold}>{null}</FirstFrame.Provider>));
    expect(asks).toEqual({ made: 1, released: 1 });
  });
  it('waits until the GL thread has drawn its first frame where the count exists, then lets go FIRST_PRESENT_FRAMES display frames later', async () => {
    const gpu = glThread();
    await act(async () => { tree = create(held(true)); });
    await act(async () => runtime.create!(gpu.gl));
    tick();
    expect(gpu.sent).toBe(1);
    // Context creation and the first frame's shader compiles keep it queued: sent, never drawn.
    play(20);
    expect(gpu.drawn).toBe(0);
    expect(asks.released).toBe(0);
    gpu.flush();
    // The tick that reads it drawn, then the display link's present, a frame queued ahead of it, and the screen.
    tick(FIRST_PRESENT_FRAMES);
    expect(asks.released).toBe(0);
    tick();
    expect(asks).toEqual({ made: 1, released: 1 });
  });
  it('reads the count once a display frame while it waits in play, shared with the backlog', async () => {
    const gpu = glThread();
    await act(async () => { tree = create(held(true)); });
    await act(async () => runtime.create!(gpu.gl));
    tick();
    const before = runtime.drawnReads;
    play(6);
    expect(runtime.drawnReads - before).toBe(6);
    gpu.flush();
    tick(FIRST_PRESENT_FRAMES + 1);
    expect(asks.released).toBe(1);
    // Let go, only the backlog reads: once for each frame it is about to send (the first one held, two still queued).
    const after = runtime.drawnReads;
    play(5, () => gpu.flush());
    expect(runtime.drawnReads - after).toBe(5);
    expect(asks).toEqual({ made: 1, released: 1 });
  });
  it('waits for a paused round\'s still to be drawn, then lets go and reads nothing more while it rests', async () => {
    const gpu = glThread();
    await act(async () => { tree = create(held(false)); });
    await act(async () => runtime.create!(gpu.gl));
    tick(5);
    expect(gpu.sent).toBe(1);
    expect(asks.released).toBe(0);
    gpu.flush();
    tick(FIRST_PRESENT_FRAMES + 1);
    expect(asks.released).toBe(1);
    const reads = runtime.drawnReads;
    tick(10);
    expect(runtime.drawnReads).toBe(reads);
    expect(gpu.sent).toBe(1);
  });
  it('asks again on the next frame when the count\'s lock is busy, and counts down once it reads drawn', async () => {
    const gpu = glThread();
    await act(async () => { tree = create(held(true)); });
    await act(async () => runtime.create!(gpu.gl));
    tick();
    gpu.flush();
    gpu.drawn = BUSY;
    tick(3);
    expect(asks.released).toBe(0);
    gpu.drawn = gpu.sent;
    tick(FIRST_PRESENT_FRAMES);
    expect(asks.released).toBe(0);
    tick();
    expect(asks.released).toBe(1);
  });
  it('lets go a display frame after the first send with an older native build', async () => {
    const old = glThread();
    runtime.oldPatch = true;
    await act(async () => { tree = create(held(true)); });
    await act(async () => runtime.create!(old.gl));
    tick(2);
    expect(old.drawn).toBe(0);
    expect(asks.released).toBe(1);
  });
  it('lets go on the next frame once the context is gone mid-wait, or the reading is not a count', async () => {
    for (const reading of ['gone', -1, NaN] as const) {
      asks.made = 0; asks.released = 0; runtime.gone = false;
      const gpu = glThread();
      await act(async () => { tree = create(held(true)); });
      await act(async () => runtime.create!(gpu.gl));
      tick(4);
      expect(asks.released).toBe(0);
      if (reading === 'gone') runtime.gone = true; else gpu.drawn = reading;
      tick();
      expect(asks).toEqual({ made: 1, released: 1 });
      await act(async () => tree.unmount());
    }
    await act(async () => { tree = create(<></>); });
  });
  it('asks nothing outside a round\'s board (a lesson, a map card)', async () => {
    await mount(true, { drawingBufferWidth: 1488, drawingBufferHeight: 2266, endFrameEXP() {} });
    tick(3);
    expect(drawn).toHaveLength(3);
    expect(asks).toEqual({ made: 0, released: 0 });
  });
});
