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
import type { OrderState } from '../src/arcade/games/tall-order/order/engine';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { CARD, orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { RIO_CHEER_SECONDS, RIO_HOP, RIO_HOP_SECONDS, rioPose } from '../src/arcade/games/tall-order/play/Rio';
import { RIO_GREY } from '../src/arcade/games/tall-order/three/pieces';
import { ticks } from '../src/arcade/games/tall-order/order/tuning';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, reduced: false, platform: { OS: 'ios' } }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 3.12 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: runtime.platform,
  // No screen reader is running here; tests/order-voice.test.tsx turns one on.
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }) } }));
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
  frames = new Map(); runtime.gl = null; runtime.reduced = false; runtime.platform.OS = 'ios'; now = 1000;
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
    // A Free Play round finished at once: a tower of 0 fruit, the short end view. The words wait for its last frame,
    // and then stand beside the tower (order p1.18, play/endWords.ts).
    expect(texts()).not.toContain('0 fruit tall!');
    expect(texts()).not.toContain('Picnic time!');
    const view = endSeconds(0);
    await run(view - 0.2);
    expect(texts()).not.toContain('0 fruit tall!');
    expect(texts()).not.toContain('Picnic time!');
    expect(onTone).not.toHaveBeenCalled();
    await run(0.3);
    expect(texts()).toContain('0 fruit tall!');
    expect(texts()).toContain('Picnic time!');
    expect(onTone).toHaveBeenCalledTimes(1);
    expect(onTone).toHaveBeenCalledWith('order-cheer', false);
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

  it('if no frame draws the end view, the words still come in, and then the result, by the board\'s own clock', async () => {
    const { END_BACKSTOP_MS, WORDS_HOLD_MS, WORDS_LATE_MS } = await import('../src/arcade/games/tall-order/play/Board');
    expect(END_BACKSTOP_MS).toBe(endSeconds(0) * 1000 + WORDS_LATE_MS + WORDS_HOLD_MS);
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.2, false);
    const late = endSeconds(0) * 1000 + WORDS_LATE_MS;
    await act(async () => { vi.advanceTimersByTime(late - 50); });
    expect(texts()).not.toContain('0 fruit tall!');
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(texts()).toContain('0 fruit tall!');
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(WORDS_HOLD_MS - 100); });
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('on a slow native GL view (the Simulator), the words show and the result waits about 4 s for them', async () => {
    // order p1.19, F1. The GL stage clamps each frame's time to 0.05 s (kit3d/GLStage.tsx), so at 10 frames a second
    // its frame time runs at half the wall clock. The end must still say how tall the tower was, and hold it.
    runtime.platform.OS = 'ios';
    const { WORDS_HOLD_MS } = await import('../src/arcade/games/tall-order/play/Board');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    let wordsAt = -1, resultAt = -1;
    const start = now;
    for (let i = 0; i < 200 && resultAt < 0; i++) {
      await act(async () => {
        now += 100;
        const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now);
        if (runtime.gl) runtime.gl.onFrame(renderer as never, 390, 700, runtime.gl.active ? 0.05 : 0);
        vi.advanceTimersByTime(100);
      });
      if (wordsAt < 0 && texts().includes('0 fruit tall!')) wordsAt = now;
      if (resultAt < 0 && onResult.mock.calls.length) resultAt = now;
    }
    expect(wordsAt, 'the words showed').toBeGreaterThan(0);
    // The words come in about when the end view ends on the wall clock, not twice as late.
    expect(wordsAt - start).toBeLessThanOrEqual(endSeconds(0) * 1000 + 600);
    expect(resultAt).toBeGreaterThan(wordsAt);
    expect(resultAt - wordsAt).toBeGreaterThanOrEqual(WORDS_HOLD_MS - 150);
    expect(onResult).toHaveBeenCalledTimes(1);
    // Planted fault (89bd9c01): the end clock on the clamped frame time and a 5.6 s backstop shows the result at 5.6 s
    // with no words ever drawn: the first check fails.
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

  it('a pause never jumps the end view on: the stage draws no frame while paused, and the first frame back moves the end by one frame (order p1.19, SF-1)', async () => {
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const { endSceneAt } = await import('../src/arcade/games/tall-order/three/endView');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(0.5);
    const zoomOf = () => update.mock.calls[update.mock.calls.length - 1][0].end!.zoom;
    const before = zoomOf();
    // The end clock's time behind a zoom: the short end view's zoom only grows with time (three/endView.ts).
    const timeOf = (z: number) => { let lo = 0, hi = endSeconds(0); for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (endSceneAt(0, mid).scene.zoom < z) lo = mid; else hi = mid; } return lo; };
    expect(before).toBeLessThan(endSceneAt(0, endSeconds(0)).scene.zoom);
    // Paused: the stage draws one still frame (dt 0), then none at all while the round is away (kit3d/GLStage.tsx).
    await mount({ onResult, onTone, active: false });
    await act(async () => { runtime.gl!.onFrame(renderer as never, 390, 700, 0); });
    await act(async () => { now += 5000; });
    await mount({ onResult, onTone, active: true });
    await act(async () => { now += 1000 / 60; runtime.gl!.onFrame(renderer as never, 390, 700, 1 / 60); });
    const step = timeOf(zoomOf()) - timeOf(before);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThanOrEqual(2 / 60);
    update.mockRestore();
    // Planted fault: the first frame back stepping by the wall time since the last frame (the whole pause) jumps the
    // end view END_STEP_MOST, 0.5 s, and fails the last check.
  });

  it('a pause during play leaves the end view\'s clock alone: its second frame moves by the wall time since the first (order p1.19, N-1)', async () => {
    const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
    const { endSceneAt } = await import('../src/arcade/games/tall-order/three/endView');
    const update = vi.spyOn(StandWorld.prototype, 'update');
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await run(0.3);
    // Paused during play, then back: one still frame (dt 0) while away, then play carries on.
    await mount({ onResult, onTone, active: false });
    await act(async () => { runtime.gl!.onFrame(renderer as never, 390, 700, 0); });
    await act(async () => { now += 2000; });
    await mount({ onResult, onTone, active: true });
    await finish();
    // The end view's first frame, then a slow second one, 0.2 s of wall time later (a busy GL view).
    await act(async () => { now += 1000 / 60; runtime.gl!.onFrame(renderer as never, 390, 700, 1 / 60); });
    const zoomOf = () => update.mock.calls[update.mock.calls.length - 1][0].end!.zoom;
    const timeOf = (z: number) => { let lo = 0, hi = endSeconds(0); for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (endSceneAt(0, mid).scene.zoom < z) lo = mid; else hi = mid; } return lo; };
    const first = zoomOf();
    await act(async () => { now += 200; runtime.gl!.onFrame(renderer as never, 390, 700, 1 / 60); });
    expect(timeOf(zoomOf()) - timeOf(first)).toBeGreaterThan(0.15);
    update.mockRestore();
    // Planted fault: the pause during play left armed (no reset when the end view begins) steps the second frame by
    // its frame time, 1/60 s, and fails the check.
  });

  it('when the board\'s clock brings the words before the GL view does, the picnic\'s beat arriving later keeps their hold, and the cheer plays once, with the words (order p1.19, SF-2 and N-2)', async () => {
    const { PICNIC_CHEER, WORDS_HOLD_MS, WORDS_LATE_MS } = await import('../src/arcade/games/tall-order/play/Board');
    const { onResult, onTone } = calls();
    const cheers = () => onTone.mock.calls.filter(c => c[0] === PICNIC_CHEER).length;
    await mount({ onResult, onTone });
    await finish();
    // The GL view stalls: no frame, so the board's own clock brings the words in.
    await run(0.2, false);
    await act(async () => { vi.advanceTimersByTime(endSeconds(0) * 1000 + WORDS_LATE_MS + 10); });
    expect(texts()).toContain('0 fruit tall!');
    expect(cheers()).toBe(1);
    // Then the GL view comes back and plays the whole end view, reaching the picnic's beat 2.2 s after the words.
    const late = 2200;
    await run(late / 1000);
    expect(cheers()).toBe(1);
    // The result still comes WORDS_HOLD_MS after the words first showed, not WORDS_HOLD_MS after the late beat.
    await act(async () => { vi.advanceTimersByTime(WORDS_HOLD_MS - late - 200); });
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(cheers()).toBe(1);
    // Planted faults: onBeat('picnic') restarting the hold fails the result check (it waits WORDS_HOLD_MS more); the
    // board's clock bringing the words without the cheer fails the first cheer check.
  });

  it('draws the "+1", the words and the card above the beach: after it, and raised over every GL pixel (order p1.19, SF-3)', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    const overlay = root!.root.findByProps({ testID: 'order-overlay' });
    expect(overlay.props.style.zIndex).toBeGreaterThanOrEqual(1);
    const { OrderBeach } = await import('../src/arcade/games/tall-order/play/Beach');
    const beach = root!.root.findByType(OrderBeach), siblings = overlay.parent!.children as TestRenderer.ReactTestInstance[];
    expect(siblings.indexOf(overlay)).toBeGreaterThan(siblings.indexOf(beach));
    // Planted fault: the overlay without zIndex (as before order p1.19) fails the first check.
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
    expect(onTone).toHaveBeenCalledWith('order-cheer', false);
  });

  it('the end\'s words grow with the text size only up to the HUD cap (1.3), and wrap on a narrow screen, at the largest text size', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    await finish();
    await run(endSeconds(0) + 0.1);
    // The board sizes the words itself (play/endWords.ts): grown with the text size up to the cap, and no more.
    for (const [id, size] of [['order-tall', 30], ['order-picnic-time', 24]] as const) {
      const t = root!.root.findByProps({ testID: id });
      expect(t.props.allowFontScaling, id).toBe(false);
      expect(t.props.style.textAlign, id).toBe('center');
      expect(t.props.style.fontSize, id).toBeLessThanOrEqual(size * 1.3 + 1e-9);
    }
    // Planted fault: either line without its cap grows to 3.12x at the largest text size: this fails.
  });

  it('on the web, Space and Enter skip an ended round\'s celebration, as a tap does', async () => {
    runtime.platform.OS = 'web';
    for (const code of ['Space', 'Enter']) {
      const listeners: Record<string, ((e: object) => void)[]> = {};
      vi.stubGlobal('window', { addEventListener: (t: string, fn: (e: object) => void) => { (listeners[t] ??= []).push(fn); }, removeEventListener: (t: string, fn: (e: object) => void) => { listeners[t] = (listeners[t] ?? []).filter(f => f !== fn); } });
      vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
      const { onResult, onTone } = calls();
      await mount({ onResult, onTone, seed: code === 'Space' ? 21 : 22 });
      await finish();
      await run(0.3);
      expect(onResult, code).not.toHaveBeenCalled();
      await act(async () => { for (const fn of listeners.keydown ?? []) fn({ type: 'keydown', code, key: code === 'Space' ? ' ' : 'Enter', repeat: false, preventDefault() {} }); });
      expect(onResult, code).toHaveBeenCalledTimes(1);
    }
    // Planted fault: Space and Enter only tapping the engine (which ignores a tap once the round has ended): this fails.
  });

  it('on the web, Space and Enter during play neither skip nor end the round', async () => {
    runtime.platform.OS = 'web';
    const listeners: Record<string, ((e: object) => void)[]> = {};
    vi.stubGlobal('window', { addEventListener: (t: string, fn: (e: object) => void) => { (listeners[t] ??= []).push(fn); }, removeEventListener: (t: string, fn: (e: object) => void) => { listeners[t] = (listeners[t] ?? []).filter(f => f !== fn); } });
    vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone, seed: 23 });
    await run(0.5);
    for (const code of ['Space', 'Enter']) {
      await act(async () => { for (const fn of listeners.keydown ?? []) fn({ type: 'keydown', code, key: code === 'Space' ? ' ' : 'Enter', repeat: false, preventDefault() {} }); });
      await act(async () => { for (const fn of listeners.keyup ?? []) fn({ type: 'keyup', code, key: code === 'Space' ? ' ' : 'Enter', repeat: false, preventDefault() {} }); });
      await run(0.2);
    }
    // Well past the stand-in's beat and the beach's longest end: still playing, with no end and no result.
    await run(endSeconds(0) + PICNIC_SECONDS + 1);
    expect(onResult).not.toHaveBeenCalled();
    expect(root!.root.findAll(n => n.props.testID === 'order-tall')).toHaveLength(0);
    expect(root!.root.findAll(n => n.props.testID === 'order-finish').length).toBeGreaterThan(0);
    // Planted fault: Space and Enter finishing the round in play (`{ type: 'finish' }`, as the Finish button does): this fails.
  });
});

/** The board's round, state by state, read from the 3D beach's frames. */
async function watchRio(reduced: boolean) {
  runtime.reduced = reduced;
  const { StandWorld } = await import('../src/arcade/games/tall-order/three/StandWorld');
  const update = vi.spyOn(StandWorld.prototype, 'update');
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const frame = orderFraming(390, 700, {}, 3.12, false);
  const { onResult, onTone } = calls();
  await act(async () => { root = TestRenderer.create(<OrderBoard level={orderLevel('w1-1')!} seed={3} helper={false} active width={390} height={700} onResult={onResult} onTone={onTone} stage="beach"/>); });
  const surface = root!.root.findByProps({ testID: 'order-board' });
  const at = (x: number) => ({ nativeEvent: { changedTouches: [{ identifier: 1, locationX: frame.middle + x * frame.H, locationY: 400 }] } });
  await act(async () => { surface.props.onResponderGrant(at(0)); });
  const seen: { orders: number; tick: number; cheering: boolean; lift: number }[] = [];
  for (let i = 0; i < 60 * 40; i++) {
    await run(1 / 60);
    const s = update.mock.calls[update.mock.calls.length - 1]?.[0].state as OrderState | undefined;
    if (!s) continue;
    // A finger under the lowest falling fruit, so orders get finished.
    const low = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
    if (low) await act(async () => { surface.props.onResponderMove(at(low.x)); });
    const picture = root!.root.findByProps({ testID: 'order-card-rio' }).findAll(n => n.props.testID === 'order-card-rio-cheer' || n.props.testID === 'order-card-rio-still')[0];
    const lift = -(picture.props.style.transform[0].translateY as number);
    seen.push({ orders: s.orders, tick: s.tick, cheering: picture.props.testID === 'order-card-rio-cheer', lift });
    if (s.orders >= 2 && seen.length > 1 && s.tick - seen.find(x => x.orders === 2)!.tick > ticks(1)) break;
  }
  update.mockRestore();
  return seen;
}

describe('Rio on the order card', () => {
  it('is our own slate-grey heron picture, never a word badge, and stays inside the card, which never meets the play envelope', async () => {
    const { onResult, onTone } = calls();
    await mount({ onResult, onTone });
    const rio = root!.root.findByProps({ testID: 'order-card-rio' });
    expect(rio.findAll(n => String(n.type) === 'Text')).toHaveLength(0);
    const colours = rio.findAll(n => String(n.type) === 'View' && typeof n.props.style?.backgroundColor === 'string').map(n => n.props.style.backgroundColor);
    expect(colours.filter(c => c === RIO_GREY).length).toBeGreaterThanOrEqual(3);
    expect(rio.props.style).toMatchObject({ width: CARD.rio, height: CARD.rio });
    // The hop stays inside the card's top padding, so Rio never leaves the card.
    expect(RIO_HOP).toBeLessThanOrEqual(CARD.pad);
    for (const v of [[390, 700], [320, 800], [1133, 744], [744, 1133]] as const) {
      const f = orderFraming(v[0], v[1], {}, 1, false);
      const rioBox = { x0: f.card.x0 + CARD.pad, x1: f.card.x0 + CARD.pad + CARD.rio, y0: f.card.y0 + CARD.pad - RIO_HOP, y1: f.card.y0 + CARD.pad + CARD.rio };
      expect(rioBox.x1 <= f.envelope.x0 || rioBox.x0 >= f.envelope.x1 || rioBox.y1 <= f.envelope.y0 || rioBox.y0 >= f.envelope.y1, `${v}`).toBe(true);
      expect(rioBox.y0).toBeGreaterThanOrEqual(f.card.y0);
    }
    // Planted fault: the stand-in circle with the word "Rio" back on the card fails the first check.
  });

  it('cheers when the engine finishes an order, with one hop, then stands still again', async () => {
    const seen = await watchRio(false);
    const firsts = seen.filter((x, i) => i > 0 && x.orders > seen[i - 1].orders);
    expect(firsts.length).toBeGreaterThanOrEqual(2);
    for (const f of firsts) {
      const i = seen.indexOf(f), during = seen.filter(x => x.tick >= f.tick && x.tick - f.tick < ticks(RIO_CHEER_SECONDS) && x.orders === f.orders);
      expect(seen[i].cheering).toBe(true);
      expect(seen[i - 1].cheering).toBe(false);
      expect(during.every(x => x.cheering)).toBe(true);
      // One hop: up and down once, at most RIO_HOP high, over its first 0.4 s.
      const lifts = during.filter(x => x.tick - f.tick < ticks(RIO_HOP_SECONDS)).map(x => x.lift);
      expect(Math.max(...lifts)).toBeGreaterThan(RIO_HOP * 0.8);
      expect(Math.max(...lifts)).toBeLessThanOrEqual(RIO_HOP + 1e-9);
      expect(during.filter(x => x.tick - f.tick >= ticks(RIO_HOP_SECONDS)).every(x => x.lift === 0)).toBe(true);
      const after = seen.find(x => x.tick - f.tick >= ticks(RIO_CHEER_SECONDS) + 2 && x.orders === f.orders);
      if (after) expect(after.cheering).toBe(false);
    }
    // Before any order is finished, Rio stands still.
    expect(seen.filter(x => x.orders === 0).every(x => !x.cheering && x.lift === 0)).toBe(true);
    // Planted fault: a cheer on every catch instead of on finished orders (keyed to the height) cheers before the first order is done: this fails.
  });

  it('with Reduce Motion the cheer is a still change: wings up and the beak raised, never a hop', async () => {
    const seen = await watchRio(true);
    expect(seen.some(x => x.cheering)).toBe(true);
    expect(seen.every(x => x.lift === 0)).toBe(true);
    expect(rioPose(0, false, true)).toEqual({ cheering: true, lift: 0 });
    expect(rioPose(ticks(0.2), false, false).lift).toBeCloseTo(RIO_HOP, 6);
    expect(rioPose(-1, false, false)).toEqual({ cheering: false, lift: 0 });
    expect(rioPose(-1, true, false)).toEqual({ cheering: true, lift: 0 });
    // Planted fault: the hop kept under Reduce Motion fails `lift === 0`.
  });
});

