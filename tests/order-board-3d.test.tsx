/**
 * order p1.09 (issue #505): the board draws the 3D beach in place of the stand-in board, behind the game's own switch
 * (play/switch.ts, ORDER_3D: the modes that draw it). One touch and key script played on the stand-in and on the 3D beach gives the identical
 * engine result, tick for tick, because both draw the same engine on the same loop. The beach draws every frame from the
 * round's state, is freed when the round goes, and in Little Island Dev counts its frames into the Pause sheet's frame
 * meter; a family build shows no meter.
 *
 * order p1.12 (issue #508): the tray chosen in the Trays closet reaches the beach through the game's entry and the board.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { orderFraming } from '../src/arcade/games/tall-order/play/framing';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, meter: true, reduced: false, states: [] as unknown[] }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/ui', () => ({ Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
// Every state the engine steps to, so the two pictures' rounds can be compared tick for tick.
vi.mock('../src/arcade/games/tall-order/order/engine', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/order/engine')>();
  return { ...actual, orderStep: (...args: Parameters<typeof actual.orderStep>) => { const s = actual.orderStep(...args); runtime.states.push(s); return s; } };
});

let root: TestRenderer.ReactTestRenderer | undefined;
let frames = new Map<number, FrameRequestCallback>(), nextFrame = 0, listeners: Record<string, ((e: object) => void)[]> = {};
let now = 1000;
const renderer = { render: vi.fn(), localClippingEnabled: false };
beforeEach(() => {
  frames = new Map(); listeners = {}; runtime.states = []; runtime.gl = null; renderer.render.mockClear(); renderer.localClippingEnabled = false; now = 1000;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // The result shows after the board's short celebration beat: a timer, run here on the test's own clock.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: object) => void) => { (listeners[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: (e: object) => void) => { listeners[type] = (listeners[type] ?? []).filter(f => f !== fn); },
  });
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Runs the loop's frames for `seconds` at 60 a second, and the GL stage's frame after each, as a device would. */
async function run(seconds: number) {
  await act(async () => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now += 1000 / 60;
      const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now);
      if (runtime.gl) runtime.gl.onFrame(renderer as never, 390, 700, runtime.gl.active ? 1 / 60 : 0);
    }
  });
}
const W = 390, H = 700, frame = orderFraming(W, H, {}, 1, true);
const pointAt = (x: number) => frame.middle + x * frame.H;
const touch = (x: number, id: number) => ({ nativeEvent: { changedTouches: [{ identifier: id, locationX: x, locationY: 400 }] } });
const key = async (type: 'keydown' | 'keyup', code: string) => { await act(async () => { for (const fn of listeners[type] ?? []) fn({ type, code, key: code, repeat: false, preventDefault() {} }); }); };

async function mount(stage: 'beach' | 'stand-in' | undefined, onResult = vi.fn(), level: 'w1-1' | 'endless' = 'endless', outfit?: 'island' | 'sunhat' | 'explorer' | 'starlight') {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  await act(async () => { root = TestRenderer.create(<OrderBoard level={at} seed={9} helper={false} active width={W} height={H} onResult={onResult} {...(stage ? { stage } : {})} {...(outfit ? { outfit } : {})}/>); });
  return root!.root.findByProps({ testID: 'order-board' });
}
const send = async (surface: ReactTestInstance, handler: string, event: object) => { await act(async () => { surface.props[handler](event); }); };

/** One script: drags left and right, a second finger, a lift, the arrow keys, a pause and the count, then Finish. */
async function script(stage: 'beach' | 'stand-in') {
  const onResult = vi.fn(), surface = await mount(stage, onResult);
  await run(1);
  for (const [i, x] of [-0.1, 0.06, -0.02, 0.12, -0.12, 0.03].entries()) {
    await send(surface, i === 0 ? 'onResponderGrant' : 'onResponderMove', touch(pointAt(x), 1));
    await run(0.7);
  }
  await send(surface, 'onResponderStart', touch(pointAt(-0.11), 2));
  await run(0.5);
  await send(surface, 'onResponderEnd', touch(pointAt(0.03), 1));
  await run(0.5);
  await key('keydown', 'ArrowLeft'); await run(0.4); await key('keyup', 'ArrowLeft');
  await key('keydown', 'KeyD'); await run(0.3); await key('keyup', 'KeyD');
  await act(async () => { surface.props.onAccessibilityTap(); });
  await run(6);
  const finish = root!.root.findByProps({ testID: 'order-finish' });
  await act(async () => { finish.props.onResponderRelease(); });
  // The 3D beach shows its end view and the picnic's beat (order p1.10; 4 s from order p1.19) before the result:
  // under 7.5 s for this tower.
  await run(7.5);
  await act(async () => { vi.advanceTimersByTime(2000); });
  const states = runtime.states.map(s => JSON.stringify(s));
  await act(async () => { root!.unmount(); });
  root = undefined;
  return { states, results: onResult.mock.calls };
}

describe('the 3D beach on the board', () => {
  it('draws the 3D beach by default, behind the game\'s own switch, with the card over it', async () => {
    const { ORDER_3D } = await import('../src/arcade/games/tall-order/play/switch');
    expect([...ORDER_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    await mount(undefined);
    await run(0.5);
    expect(runtime.gl).not.toBeNull();
    expect(renderer.render).toHaveBeenCalled();
    // The fruit's window plane clips only with the renderer's local clipping on (planted fault: left off, fruit climb out).
    expect(renderer.localClippingEnabled).toBe(true);
    expect(root!.root.findAllByProps({ testID: 'order-card' }).length).toBe(1);
    // None of the stand-in's own drawing is there.
    for (const id of ['order-tray', 'order-sand', 'order-window']) expect(root!.root.findAllByProps({ testID: id }), id).toHaveLength(0);
  });

  it('a mode the switch leaves out keeps the stand-in board', async () => {
    const { ORDER_3D } = await import('../src/arcade/games/tall-order/play/switch');
    const modes = ORDER_3D as Set<string>;
    modes.delete('endless');
    try {
      await mount(undefined);
      await run(0.5);
      expect(runtime.gl).toBeNull();
      for (const id of ['order-tray', 'order-sand', 'order-window']) expect(root!.root.findAllByProps({ testID: id }).length, id).toBeGreaterThan(0);
    } finally { modes.add('endless'); }
  });

  it('one touch and key script on the stand-in and on the 3D beach gives the identical engine result, tick for tick', async () => {
    const standIn = await script('stand-in');
    runtime.states = []; runtime.gl = null; now = 1000;
    const beach = await script('beach');
    expect(beach.states.length).toBeGreaterThan(500);
    expect(beach.states).toEqual(standIn.states);
    expect(beach.results).toEqual(standIn.results);
    expect(beach.results).toHaveLength(1);
    const end = JSON.parse(beach.states[beach.states.length - 1]) as OrderState;
    expect(end.phase).toBe('finished');
    expect(end.tray.x).not.toBe(0);
    // Planted fault: a 3D board that steered by its own drawn tray (say 1% off the engine's) changes the states here.
  });

  it('draws each frame from the round\'s state and frees the beach when the round goes', async () => {
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const update = vi.spyOn(StandWorld.prototype, 'update'), dispose = vi.spyOn(StandWorld.prototype, 'dispose');
    await mount('beach');
    await run(1);
    expect(update.mock.calls.length).toBeGreaterThanOrEqual(59);
    const last = update.mock.calls[update.mock.calls.length - 1][0];
    expect(last.state).toBe(runtime.states[runtime.states.length - 1]);
    expect(last.framing).toMatchObject({ width: W, height: H, H: frame.H, middle: frame.middle, line: frame.line });
    expect(dispose).not.toHaveBeenCalled();
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(dispose).toHaveBeenCalledTimes(1);
    update.mockRestore(); dispose.mockRestore();
  });

  it('draws the tray chosen in the Trays closet: the entry hands the saved outfit to the board, and the board to the beach', async () => {
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    const board = orderPlay.Board({ level: 'endless', seed: 9, outfit: 'explorer' } as unknown as Parameters<typeof orderPlay.Board>[0]) as React.ReactElement<{ children: React.ReactElement<{ outfit?: string }> }>;
    expect(board.props.children.props.outfit).toBe('explorer');
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    for (const outfit of [undefined, 'starlight'] as const) {
      update.mockClear();
      await mount('beach', vi.fn(), 'endless', outfit);
      await run(0.2);
      expect((update.mock.contexts[0] as InstanceType<typeof StandWorld>).design.id).toBe(outfit ?? 'island');
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    update.mockRestore();
    // Planted fault: an entry that leaves out outfit={p.outfit} fails the first check.
  });

  it('in Little Island Dev the Pause sheet shows the frame meter, counted while the round plays; a family build shows none', async () => {
    const { orderTally, resetOrderTally } = await import('../src/arcade/games/tall-order/play/meter');
    const { OrderPauseMeter } = await import('../src/arcade/games/tall-order/play/PauseMeter');
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    expect(orderPlay.onMap).toBe(resetOrderTally);
    expect(orderPlay.PauseExtra).toBeDefined();
    runtime.meter = true;
    resetOrderTally();
    await mount('beach');
    await run(2);
    expect(orderTally().frames).toBeGreaterThan(100);
    expect(orderTally().slow).toBe(0);
    let sheet!: TestRenderer.ReactTestRenderer;
    await act(async () => { sheet = TestRenderer.create(<OrderPauseMeter/>); });
    const text = sheet.root.findAll(n => String(n.type) === 'Copy').map(n => n.children.join(''));
    expect(text[0]).toBe('Frame meter (test build)');
    expect(text[1]).toMatch(/^2 s measured · 0\.0% of frames slower than 33 ms/);
    await act(async () => { sheet.unmount(); });
    // The level map starts a new tally.
    orderPlay.onMap!();
    expect(orderTally().frames).toBe(0);
    runtime.meter = false;
    await act(async () => { sheet = TestRenderer.create(<OrderPauseMeter/>); });
    expect(sheet.toJSON()).toBeNull();
    await act(async () => { sheet.unmount(); });
    runtime.meter = true;
  });
});
