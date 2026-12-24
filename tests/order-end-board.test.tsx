/**
 * order p1.10 (issue #506): the end of a round on the board's 3D beach. The board says how many fruit tall the tower
 * was while the end view shows it; then the tower goes to the picnic with a cheer (one of the arcade's existing cheers),
 * and the result shows once the picnic's beat is over. A tap skips the celebration, with VoiceOver too. If no frame
 * draws the end view, the result still shows by the board's backstop. A pause holds the end view where it is. Replay
 * starts a fresh tray in at most 0.2 s.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ArcadeResult } from '../src/arcade/types';
import { defaultLook } from '../src/islander/look';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { endSeconds, PICNIC_SECONDS } from '../src/arcade/games/tall-order/three/endView';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, reduced: false }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/ui', () => ({ Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));

/** The issue's numbers: Replay starts a fresh tray in at most 0.2 s. */
const REPLAY_MOST_MS = 200;

let root: TestRenderer.ReactTestRenderer | undefined;
let frames = new Map<number, FrameRequestCallback>(), nextFrame = 0, now = 1000;
const renderer = { render: vi.fn(), localClippingEnabled: false };
beforeEach(() => {
  frames = new Map(); runtime.gl = null; runtime.reduced = false; now = 1000;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.stubGlobal('performance', { now: () => now });
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Runs the loop's frames for `seconds` at 60 a second, and the GL stage's frame after each (`gl` false: no GL frame). */
async function run(seconds: number, gl = true) {
  await act(async () => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now += 1000 / 60;
      const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now);
      if (gl && runtime.gl) runtime.gl.onFrame(renderer as never, 390, 700, runtime.gl.active ? 1 / 60 : 0);
    }
  });
}
const shown = (testID: string) => root!.root.findAllByProps({ testID }).length > 0;
const texts = () => root!.root.findAll(n => String(n.type) === 'Text').map(n => n.children.join(''));

type Props = { onResult: Mock<(result: ArcadeResult, helped?: boolean) => void>; onTone: Mock<(tone: string, haptic?: boolean) => void>; active?: boolean; seed?: number };
const calls = () => ({ onResult: vi.fn<(result: ArcadeResult, helped?: boolean) => void>(), onTone: vi.fn<(tone: string, haptic?: boolean) => void>() });
async function mount({ onResult, onTone, active = true, seed = 9 }: Props) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const element = <OrderBoard key={seed} level="endless" seed={seed} helper={false} active={active} width={390} height={700} onResult={onResult} onTone={onTone} stage="beach"/>;
  if (root) await act(async () => { root!.update(element); });
  else await act(async () => { root = TestRenderer.create(element); });
}
/** Plays a moment of Free Play, then presses Finish. */
async function finish() {
  await run(0.5);
  await act(async () => { root!.root.findByProps({ testID: 'order-finish' }).props.onResponderRelease(); });
}
const board = () => root!.root.findByProps({ testID: 'order-board' });

describe('the end of a round on the 3D beach', () => {
  it('says how many fruit tall the tower was, shows the end view, then the picnic with a cheer, then the result', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.1);
    // A Free Play round finished at once: a tower of 0 fruit, the short end view.
    expect(texts()).toContain('0 fruit tall!');
    expect(texts()).not.toContain('Picnic time!');
    const view = endSeconds(0);
    await run(view - 0.2);
    expect(texts()).not.toContain('Picnic time!');
    expect(onTone).not.toHaveBeenCalled();
    await run(0.3);
    expect(texts()).toContain('Picnic time!');
    expect(onTone).toHaveBeenCalledTimes(1);
    expect(onTone).toHaveBeenCalledWith('flight3d-cheer');
    expect(onResult).not.toHaveBeenCalled();
    await run(PICNIC_SECONDS);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0][0]).toMatchObject({ outcome: 'stopped', detail: expect.stringContaining('0 fruit tall') });
    await run(2);
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onTone).toHaveBeenCalledTimes(1);
  });

  it('a tap skips the celebration: the result shows at once, once', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.4);
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { board().props.onResponderGrant({ nativeEvent: { changedTouches: [{ identifier: 1, locationX: 195, locationY: 400 }] } }); });
    expect(onResult).toHaveBeenCalledTimes(1);
    await run(6);
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onTone).not.toHaveBeenCalled();
    // Planted fault: a board that ignores a touch once the round has ended waits out the picnic: the first check fails.
  });

  it('with VoiceOver, a double-tap on the board skips the celebration too', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.2);
    await act(async () => { board().props.onAccessibilityTap(); });
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('if no frame draws the end view, the result still shows by the backstop', async () => {
    const { END_BACKSTOP_MS } = await import('../src/arcade/games/tall-order/play/Board');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.2, false);
    await act(async () => { vi.advanceTimersByTime(END_BACKSTOP_MS - 50); });
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('a pause holds the end view where it is; it carries on when the round comes back', async () => {
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(1);
    const before = update.mock.calls[update.mock.calls.length - 1][0].end!;
    await mount({ onResult, onTone, active: false });
    await run(5);
    const held = update.mock.calls[update.mock.calls.length - 1][0].end!;
    expect(held.bottomH).toBe(before.bottomH);
    expect(held.zoom).toBe(before.zoom);
    expect(onResult).not.toHaveBeenCalled();
    expect(onTone).not.toHaveBeenCalled();
    await mount({ onResult, onTone, active: true });
    await run(endSeconds(0) + PICNIC_SECONDS);
    expect(onResult).toHaveBeenCalledTimes(1);
    update.mockRestore();
  });

  it('under Reduce Motion the end is the same dip between the start and end frames, then the picnic', async () => {
    runtime.reduced = true;
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(endSeconds(0, true) + PICNIC_SECONDS + 0.1);
    const ends = update.mock.calls.map(c => c[0].end).filter(Boolean);
    expect(Math.max(...ends.map(e => e!.dip))).toBeGreaterThan(0.99);
    expect(new Set(ends.map(e => `${e!.bottomH}|${e!.zoom}`)).size).toBe(2);
    expect(ends.every(e => e!.walk === 0)).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    update.mockRestore();
  });

  it('Replay starts a fresh tray in at most 0.2 s: the new round\'s beach is built and draws a fresh tray on its first frame', async () => {
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await act(async () => { board().props.onResponderGrant({ nativeEvent: { changedTouches: [{ identifier: 1, locationX: 195, locationY: 400 }] } }); });
    expect(onResult).toHaveBeenCalledTimes(1);
    // Play again: the screen mounts a new board for the new round (keyed by round). Timed on the real clock.
    const times: number[] = [];
    for (const seed of [10, 11, 12]) {
      const t0 = Date.now();
      await mount({ onResult, onTone, seed });
      await run(1 / 60);
      times.push(Date.now() - t0);
      const first = update.mock.calls[update.mock.calls.length - 1][0];
      expect(first.end).toBeUndefined();
      expect(first.state).toMatchObject({ phase: 'play', height: 0, tray: { x: 0 } });
      expect(first.state.seed).toBe(seed);
    }
    times.sort((a, b) => a - b);
    console.log('Replay to a fresh tray, ms:', times);
    expect(times[1]).toBeLessThanOrEqual(REPLAY_MOST_MS);
    update.mockRestore();
  });

  it('a W1 level ends the same way, with its stars, once its round is over', async () => {
    const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
    const { onResult, onTone } = calls();
    await act(async () => { root = TestRenderer.create(<OrderBoard level={orderLevel('w1-1')!} seed={3} helper={false} active width={390} height={700} onResult={onResult} onTone={onTone} stage="beach"/>); });
    // The tray left in the middle: the round ends after its drop window, then its end view and the picnic's beat.
    await run(105);
    expect(shown('order-picnic')).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0][0]).toMatchObject({ cleared: true, detail: expect.stringContaining('fruit tall') });
    expect(onTone).toHaveBeenCalledWith('flight3d-cheer');
  });
});
