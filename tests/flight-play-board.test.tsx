/**
 * p2.04 (issue #188): Fruit Bat Flight's 3D board as React mounts it. The GL surface and the 3D stage
 * are stand-ins that record what the board asks of them; the flight itself is real. Covers a tap as
 * the finger goes down and on the next frame, even before the first one; the HUD; "Tap to fly"; the
 * 3, 2, 1 count; Pause and turning the device; `onEnd` before the result; `helped` from the engine;
 * Finish; keys on the web; the frame meter on the Pause sheet; the header's clearance; and the forest
 * freed when the board goes.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import { restoreFlightSwitch } from './helpers/flight-switch';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { FlightSurfaceProps } from '../src/arcade/games/fruit-bat-flight/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | FlightView,
  stages: [] as { disposed: boolean; dt: number[]; clear: number[]; world: string; atmosphere: unknown }[],
  moments: [] as string[][],
  surface: [] as FlightSurfaceProps[],
  clock: 0,
  meter: true,
  reduced: false,
  /** The size each frame hands the forest, in points. */
  size: [] as [number, number][],
}));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Platform: { get OS() { return runtime.os; } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    record = { disposed: false, dt: [] as number[], clear: [] as number[], world: '', atmosphere: undefined as unknown };
    constructor(o: { world: string; atmosphere?: unknown }) {
      this.record.world = o.world;
      this.record.atmosphere = o.atmosphere;
      runtime.stages.push(this.record);
    }
    setClearTop(v: number) { this.record.clear.push(v); }
    update(v: FlightView, dt: number, w: number, h: number, _r: boolean, _a: unknown, moments: readonly { cue: string }[] = []) {
      runtime.view = v;
      runtime.size.push([w, h]);
      runtime.moments.push(moments.map((m) => m.cue));
      this.record.dt.push(dt);
    }
    render() {}
    dispose() { this.record.disposed = true; }
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({
  FlightSurface: (p: FlightSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { FlightBoard3D, FINISH_LABEL } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { flightKeepBoxes } = await import('../src/arcade/games/fruit-bat-flight/play/layout');
const { flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
const { StillCue } = await import('../src/arcade/games/fruit-bat-flight/play/StillCue');
const { STILL_ARROW_BOX, STILL_ARROW_PT, STILL_CHEVRON_PT, STILL_CHEVRON_WIDTH, STILL_CUE_PILL, STILL_CUE_SLOTS } = await import('../src/arcade/games/fruit-bat-flight/play/stillCueLook');
const { GUST_EDGE, GUST_INK } = await import('../src/arcade/games/fruit-bat-flight/three');
const { FlightPauseMeter } = await import('../src/arcade/games/fruit-bat-flight/play/PauseMeter');
const { flightTally, resetFlightTally } = await import('../src/arcade/games/fruit-bat-flight/play/meter');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');
const { flightLevel: oldLevel } = await import('../src/arcade/games/scrolling/content');
const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
// The app ships World 1 and Endless on (p1.17). This file's tests switch worlds on themselves, so the switch is emptied
// as it loads (tests/helpers/flight-switch.ts) and its shipped modes are put back at the end.
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => (await import('./helpers/flight-switch')).emptyFlightSwitch(await importOriginal()));
afterAll(restoreFlightSwitch);

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, view: null, stages: [], surface: [], moments: [], clock: 0, meter: true, reduced: false, size: [] });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetFlightTally();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  (choose.FLIGHT_3D as Set<string>).clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof FlightBoard3D>>;
const base = { level: W11, seed: 0, helper: false, active: true, onResult: () => {}, onTone: () => {}, width: 390, height: 844 };
const board = (p: Props = {}) => <FlightBoard3D {...base} {...p} />;
async function mount(p: Props = {}) {
  await act(async () => { tree = create(board(p)); });
}
async function update(p: Props = {}) {
  await act(async () => tree!.update(board(p)));
}
/** One drawn frame from the GL surface: dt while active, 0 while paused. */
async function frame(w = 390, h = 844) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, w, h, gl.active ? FRAME : 0));
  return runtime.view!;
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds; t += FRAME) await frame();
  return runtime.view!;
}
const has = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string').length > 0;
const byId = (id: string) => tree!.root.find((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const buttons = () => tree!.root.findAll((n: ReactTestInstance) => n.type === ('Button' as never));
const surface = () => runtime.surface[runtime.surface.length - 1];
const tap = () => act(async () => surface().tap());
/** Taps from each hover and never otherwise, until the engine has a result. */
async function crashOut(onEach?: () => void) {
  for (let i = 0; i < 60 * 120 && !(runtime.view && ['over', 'cleared', 'stopped'].includes(runtime.view.phase)); i++) {
    if (runtime.view && (runtime.view.phase === 'start' || runtime.view.phase === 'hover')) await tap();
    await frame();
    onEach?.();
  }
}

describe('the board', () => {
  it('shows trees against the target, golden fruit, score and hearts below the header, and "Tap to fly" before the first tap', async () => {
    await mount({ overlayTop: 70, overlayInsets: { left: 0, right: 0, bottom: 34 } });
    await frame();
    expect(byId('flight3d-hud').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ top: 76, left: 10 })]));
    expect(text(byId('flight3d-trees'))).toBe(`0/${W11.target}TREES`);
    expect(text(byId('flight3d-golden'))).toBe(`0/${W11.fruitGoal}`);
    expect(byId('flight3d-golden').props.accessibilityLabel).toBe(`0 of ${W11.fruitGoal} golden fruit`);
    expect(text(byId('flight3d-score'))).toBe('SCORE0');
    expect(byId('flight3d-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    expect(has('flight3d-tap-to-fly')).toBe(true);
    // No Finish in a level.
    expect(buttons()).toHaveLength(0);
    expect(runtime.stages[0].world).toBe('w1');
  });

  it('lifts on the next frame for a tap made as the flight appears, before any frame is drawn', async () => {
    await mount();
    expect(surface().active).toBe(true);
    await tap();
    const v = await frame();
    expect(v.phase).toBe('fly');
    expect(v.vy).toBeGreaterThan(0.6);
    expect(has('flight3d-tap-to-fly')).toBe(false);
  });

  it('never drops a fast tap: three taps in three frames are three lifts', async () => {
    const tones: string[] = [];
    await mount({ onTone: (t) => tones.push(t) });
    for (let i = 0; i < 3; i++) {
      await tap();
      await frame();
    }
    expect(tones.filter((t) => t === 'flight3d-lift')).toHaveLength(3);
  });

  it('plays the flight\'s own sounds, buzzing only for a lift and a tree bump here, and hands the scene each frame\'s moments (p2.08)', async () => {
    const tones: [string, boolean | undefined][] = [];
    await mount({ onTone: (t, h) => tones.push([t, h]) });
    // One tap, then nothing: the glider sinks to the leaves, brushes along them and bumps the first trunk.
    await tap();
    for (let i = 0; i < 60 * 12 && runtime.view?.phase !== 'hover'; i++) await frame();
    expect(tones).toEqual([['flight3d-lift', true], ['flight3d-leaves', false], ['flight3d-bump', true]]);
    expect(runtime.moments.filter((m) => m.length > 0)).toEqual([['lift'], ['leaves'], ['bump']]);
    expect(has('flight3d-tap-to-fly')).toBe(true);
  });

  it('freezes exactly on Pause, then shows "Tap to fly"; that tap counts 3, 2, 1 and the flight carries on', async () => {
    await mount();
    await tap();
    await frames(0.4);
    await update({ active: false });
    const frozen = await frame();
    expect(frozen.phase).toBe('paused');
    expect(surface().active).toBe(false);
    for (let i = 0; i < 10; i++) expect(await frame()).toEqual(frozen);
    expect(runtime.stages[0].dt.slice(-10)).toEqual(Array(10).fill(0));
    await update({ active: true });
    expect(has('flight3d-tap-to-fly')).toBe(true);
    await tap();
    await frame();
    expect(has('flight3d-tap-to-fly')).toBe(false);
    expect(text(byId('flight3d-count'))).toBe('3');
    const v = await frames(1.6);
    expect(has('flight3d-count')).toBe(false);
    expect(v.phase).toBe('fly');
    expect(v.x).toBeGreaterThan(frozen.x);
  });

  // p2.11 (#195): Reduce Motion's count changes number without moving.
  it.each([false, true])('the 3, 2, 1 count changes number in one place, never moving or growing (Reduce Motion %s)', async (reduced) => {
    runtime.reduced = reduced;
    await mount();
    await tap();
    await frames(0.4);
    await update({ active: false });
    await frame();
    await update({ active: true });
    await tap();
    const shown: string[] = [], places = new Set<string>();
    for (let i = 0; i < 120 && (i === 0 || has('flight3d-count')); i++) {
      await frame();
      if (!has('flight3d-count')) continue;
      const n = byId('flight3d-count');
      if (shown.at(-1) !== text(n)) shown.push(text(n));
      places.add(JSON.stringify([n.props.style, n.children.map((c) => (typeof c === 'string' ? c : c.props.style))]));
      expect(JSON.stringify(n.props.style)).not.toMatch(/transform|opacity|scale/);
    }
    expect(shown).toEqual(['3', '2', '1']);
    // One place, one style: only the number changes.
    expect(places.size).toBe(1);
  });

  it('freezes a moving flight when the device turns, as Pause does', async () => {
    await mount();
    await tap();
    await frames(0.3);
    const x = runtime.view!.x;
    await update({ width: 844, height: 390 });
    const v = await frames(0.5);
    expect(v.phase).toBe('ready');
    expect(v.x).toBe(x);
    expect(has('flight3d-tap-to-fly')).toBe(true);
  });

  it('does not freeze for the arena settling its first measured size as the flight appears, but does for any later change', async () => {
    await mount();
    await tap();
    await frames(0.3);
    // The shared screen's first estimate of the arena settles to its measured size: same way up.
    await update({ width: 390, height: 790 });
    let v = await frames(0.2);
    expect(v.phase).toBe('fly');
    expect(has('flight3d-tap-to-fly')).toBe(false);
    // Any later change of size freezes it, as a turn does.
    await update({ width: 390, height: 760 });
    v = await frames(0.2);
    expect(v.phase).toBe('ready');
  });

  it('calls onEnd as soon as the engine has a result, before onResult, and reports helped from the engine', async () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const onResult = vi.fn(() => order.push('result')),
      onEnd = vi.fn(() => order.push('end'));
    await mount({ onResult, onEnd, helper: true });
    await crashOut();
    expect(runtime.view!.phase).toBe('over');
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(order).toEqual(['end', 'result']);
    const [result, helped] = onResult.mock.calls[0] as unknown as [Record<string, unknown>, boolean];
    expect(helped).toBe(true);
    expect(result).toEqual({ cleared: false, outcome: 'game-over', stars: 0, score: expect.any(Number), detail: expect.stringMatching(/palms passed · \d+ golden fruit · 5 hits$/), facts: { fruit: expect.any(Number) } });
    expect(Object.keys(result)).not.toContain('end');
    expect(onEnd.mock.calls).toEqual([[{ result, helped }]]);
  });

  // p2.11 (#195): Helper switched on the Pause sheet in the middle of a flight, then off again.
  it('reports a round helped for good once Helper was on for a moment mid-flight, with Helper\'s hearts from that moment', async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    await mount({ onResult });
    await tap();
    await frames(1);
    expect(byId('flight3d-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    // Pause, Helper on, back.
    await update({ onResult, active: false });
    await update({ onResult, active: false, helper: true });
    await update({ onResult, active: true, helper: true });
    await frame();
    expect(byId('flight3d-hearts').props.accessibilityLabel).toBe('5 of 5 hearts');
    await tap();
    await frames(1);
    // Pause, Helper off, back: three hearts again, and the round still helped.
    await update({ onResult, active: false, helper: true });
    await update({ onResult, active: false, helper: false });
    await update({ onResult, active: true, helper: false });
    await frame();
    expect(byId('flight3d-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    await tap();
    await crashOut();
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect((onResult.mock.calls[0] as unknown as [unknown, boolean])[1]).toBe(true);
  });

  it('gives Endless hearts and a Finish button that keeps the score', async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    await mount({ level: 'endless', onResult });
    expect(has('flight3d-trees')).toBe(false);
    expect(has('flight3d-golden')).toBe(false);
    expect(byId('flight3d-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    expect(runtime.stages[0].world).toBe('w1');
    await tap();
    await frames(5);
    const score = runtime.view!.score;
    await act(async () => (buttons()[0].props.onPress as () => void)());
    await frame();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(onResult.mock.calls[0][0]).toMatchObject({ cleared: false, outcome: 'stopped', score });
  });

  // p2.11 (#195) review B-1: Finish is reachable the whole Endless flight, mid-air too, and a press on it is never a lift.
  it('keeps Finish in the Endless HUD the whole flight, mid-air too: it ends the flight there and keeps the score, never lifting', async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    const tones: string[] = [];
    await mount({ level: 'endless', onResult, onTone: (t) => tones.push(t) });
    const finish = () => byId('flight3d-finish');
    // In the HUD, after the pills: a real button for a screen reader, labelled with what it does.
    expect(byId('flight3d-hud').findAll((n: ReactTestInstance) => n.props.testID === 'flight3d-finish')).toHaveLength(1);
    expect(buttons()).toHaveLength(1);
    expect(buttons()[0].props.label).toBe(FINISH_LABEL);
    expect(text(buttons()[0])).toBe('Finish');
    // Touches on the HUD's pills reach the forest; only Finish takes its own.
    expect(byId('flight3d-hud').props.pointerEvents).toBe('box-none');
    for (const id of ['flight3d-score', 'flight3d-hearts']) expect(byId(id).props.pointerEvents).toBe('none');
    expect(finish().props.pointerEvents).toBe('box-none');
    // Keep the glider up, tapping every half second: in the air the whole time, Finish there and enabled on every frame.
    await tap();
    let flying = 0;
    for (let i = 0; i < 60 * 2.5; i++) {
      if (i % 30 === 29) await tap();
      const v = await frame();
      expect(has('flight3d-finish'), `frame ${i}`).toBe(true);
      expect(buttons()[0].props.disabled, `frame ${i}`).toBe(false);
      if (v.phase === 'fly') flying++;
    }
    expect(runtime.view!.phase).toBe('fly');
    expect(has('flight3d-tap-to-fly')).toBe(false);
    expect(flying).toBe(60 * 2.5);
    const { score, vy, y } = runtime.view!;
    const lifts = tones.filter((t) => t === 'flight3d-lift').length;
    // Finish mid-air: the flight stops where it is, with its score, and the press is no lift.
    await act(async () => (buttons()[0].props.onPress as () => void)());
    const ended = await frame();
    expect(ended.phase).toBe('stopped');
    expect(ended.vy).toBeLessThanOrEqual(vy);
    expect(ended.y).toBeLessThanOrEqual(y + 1e-9);
    expect(tones.filter((t) => t === 'flight3d-lift')).toHaveLength(lifts);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(onResult.mock.calls[0][0]).toMatchObject({ cleared: false, outcome: 'stopped', score });
    // Ended, Finish goes.
    expect(has('flight3d-finish')).toBe(false);
  });

  // Issue #408: from the last hit the flight has ended while the glider lands; Finish would do nothing, so it is dimmed then.
  it('dims Finish from the last hit until the result shows, in the same place in the HUD', async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    await mount({ level: 'endless', onResult });
    const hud = () => byId('flight3d-hud');
    const place = () => ({ style: JSON.stringify(hud().props.style), at: hud().children.map((c) => (typeof c === 'string' ? c : c.props.testID)).indexOf('flight3d-finish') });
    const before = place();
    expect(before.at).toBeGreaterThan(-1);
    let landing = 0, playing = 0;
    await crashOut(() => {
      if (!has('flight3d-finish')) return;
      const { phase } = runtime.view!, disabled = buttons()[0].props.disabled;
      if (phase === 'landing') {
        landing++;
        expect(disabled, `landing frame ${landing}`).toBe(true);
        // Still laid out where it was: the HUD doesn't move.
        expect(place()).toEqual(before);
      } else if (phase === 'fly' || phase === 'start' || phase === 'hover') {
        playing++;
        expect(disabled, `${phase} frame ${playing}`).toBe(false);
      }
    });
    // The landing was seen on many frames, and the flight was playable before it.
    expect(landing).toBeGreaterThan(20);
    expect(playing).toBeGreaterThan(20);
    expect(runtime.view!.phase).toBe('over');
    // Ended, Finish goes and the landing's own result shows.
    expect(has('flight3d-finish')).toBe(false);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(onResult.mock.calls[0][0]).toMatchObject({ outcome: 'game-over' });
  });

  it('keeps Finish disabled while paused, and on the web Space on a focused Finish never lifts', async () => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    const tones: string[] = [];
    await mount({ level: 'endless', onTone: (t) => tones.push(t) });
    await tap();
    await frames(0.3);
    // Focus on Finish: Space belongs to the button.
    const onFinish = { closest: (sel: string) => (sel.includes('button') ? {} : null) };
    const lifts = tones.filter((t) => t === 'flight3d-lift').length;
    await act(async () => listeners.at(-1)!({ code: 'Space', repeat: false, preventDefault: () => {}, target: onFinish }));
    await frame();
    expect(tones.filter((t) => t === 'flight3d-lift')).toHaveLength(lifts);
    await update({ level: 'endless', active: false });
    expect(buttons()[0].props.disabled).toBe(true);
  });

  // p2.11 (#195) review S-3: "Tap to fly" is in its place on the first frame it shows: at mount, after a resume and after a turn.
  it('shows "Tap to fly" in its clear spot from the first rendered frame: at mount, after a resume and after a turn, never in the middle or moving', async () => {
    const spot = () => byId('flight3d-tap-to-fly').props.style as { left?: number; top?: number; width?: number; height?: number; right?: number };
    const placed = (w: number, h: number) => {
      const s = spot();
      // A spot of its own (the middle-of-the-board fallback has no width), inside the board.
      expect(s.width).toBeGreaterThan(0);
      expect(s.left! + s.width!).toBeLessThanOrEqual(w);
      expect(s.top! + s.height!).toBeLessThanOrEqual(h);
      return JSON.stringify(s);
    };
    /** The Islander's box on the screen as the stage frames the still forest (play/layout.ts's own measure). */
    const clearOfIslander = (w: number, h: number) => {
      const s = spot(), v = runtime.view!;
      const sv = flightView(w, h, undefined, runtime.stages[0].clear.at(-1)!);
      const rider = flightKeepBoxes(sv, { x: v.x, y: v.y, openings: [] }, w, h)[0];
      expect(s.left! + s.width! <= rider.x0 || s.left! >= rider.x1 || s.top! + s.height! <= rider.y0 || s.top! >= rider.y1).toBe(true);
    };
    for (const level of [W11, 'endless' as const]) {
      if (tree) await act(async () => tree!.unmount());
      runtime.stages = [];
      // Mount: before any frame is drawn.
      await mount({ level, overlayTop: 120 });
      const first = placed(390, 844);
      await frames(0.2);
      expect(placed(390, 844)).toBe(first);
      clearOfIslander(390, 844);
      // A flight, a pause and back: placed for where the flight stopped, before the next frame.
      await tap();
      await frames(0.6);
      await update({ level, overlayTop: 120, active: false });
      await frame();
      await update({ level, overlayTop: 120, active: true });
      const resumed = placed(390, 844);
      await frame();
      expect(placed(390, 844)).toBe(resumed);
      clearOfIslander(390, 844);
      // Turned while "Tap to fly" shows: placed for the new shape, before the next frame.
      await update({ level, overlayTop: 58, width: 844, height: 390 });
      const turned = placed(844, 390);
      await frame(844, 390);
      expect(placed(844, 390)).toBe(turned);
      clearOfIslander(844, 390);
    }
  });

  it('lifts with Space, Up and W on the web, not on a key repeat, and not while typing', async () => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    const tones: string[] = [];
    await mount({ onTone: (t) => tones.push(t) });
    const key = (code: string, extra: Record<string, unknown> = {}) => act(async () => listeners.at(-1)!({ code, repeat: false, preventDefault: () => {}, target: null, ...extra }));
    for (const code of ['Space', 'ArrowUp', 'KeyW']) {
      await key(code);
      await frame();
    }
    await key('KeyW', { repeat: true });
    await frame();
    await key('Space', { target: { closest: (sel: string) => (sel.startsWith('input') ? {} : null) } });
    await frame();
    await key('KeyS');
    await frame();
    expect(tones.filter((t) => t === 'flight3d-lift')).toHaveLength(3);
  });

  // p2.11 (#195): touch and keys on the web in every world and in Endless.
  it.each(['w1-1', 'w2-4', 'w3-8', 'w4-1', 'w5-6', 'w6-8', 'endless'] as const)('on the web, %s lifts by touch and with Space, Up and W', async (id) => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    const level = id === 'endless' ? 'endless' : flightLevel(id)!;
    const tones: string[] = [];
    await mount({ level, onTone: (t) => tones.push(t) });
    // A touch (or a click) lifts from "Tap to fly".
    await frame();
    expect(runtime.view!.phase).toBe('start');
    await tap();
    await frame();
    expect(runtime.view!.phase).toBe('fly');
    const key = (code: string) => act(async () => listeners.at(-1)!({ code, repeat: false, preventDefault: () => {}, target: null }));
    for (const code of ['Space', 'ArrowUp', 'KeyW']) {
      await frames(0.25);
      const vy = runtime.view!.vy;
      await key(code);
      const v = await frame();
      expect(v.vy, code).toBeGreaterThan(vy);
    }
    expect(tones.filter((t) => t === 'flight3d-lift')).toHaveLength(4);
  });

  it('keeps the playfield below the header and HUD row in portrait, and below the header alone in landscape', async () => {
    await mount({ overlayTop: 120 });
    await act(async () => byId('flight3d-hud').props.onLayout({ nativeEvent: { layout: { x: 10, y: 126, width: 370, height: 40 } } }));
    expect(runtime.stages[0].clear.at(-1)).toBeCloseTo((126 + 40 + 4) / 844, 12);
    await update({ overlayTop: 60, width: 844, height: 390 });
    expect(runtime.stages[0].clear.at(-1)).toBeCloseTo(64 / 390, 12);
    // In landscape the HUD is a column at the left, behind the Islander.
    expect(byId('flight3d-hud').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ alignItems: 'flex-start' })]));
  });

  it('re-divides the HUD row\'s last measured bottom when the board\'s height changes and the row doesn\'t move', async () => {
    await mount({ overlayTop: 120 });
    await act(async () => byId('flight3d-hud').props.onLayout({ nativeEvent: { layout: { x: 10, y: 126, width: 370, height: 40 } } }));
    expect(runtime.stages[0].clear.at(-1)).toBeCloseTo(170 / 844, 12);
    await update({ overlayTop: 120, height: 900 });
    expect(runtime.stages[0].clear.at(-1)).toBeCloseTo(170 / 900, 12);
  });

  it("passes the forest its size in points, whatever the GL buffer's pixels, as Rail Parade's board does", async () => {
    await mount();
    await frame(1170, 2532);
    expect(runtime.size.at(-1)).toEqual([390, 844]);
    await update({ width: 1180, height: 820 });
    await frame(2360, 1640);
    expect(runtime.size.at(-1)).toEqual([1180, 820]);
    // A buffer that has not caught up with a turn keeps its own shape, framed at the board's scale.
    await update({ width: 844, height: 390 });
    await frame(1170, 2532);
    const [w, h] = runtime.size.at(-1)!;
    expect(w).toBeCloseTo(390, 9);
    expect(h).toBeCloseTo(844, 9);
  });

  it("under Reduce Motion lays out the still cue's slot always, once, empty before any cue: first in the portrait row beside the wrapping pills, last in the landscape column (p2.07)", async () => {
    const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(9).filter(Boolean) as object[]);
    const cues = () => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === 'flight3d-still-cue' && typeof n.type === 'string');
    const kids = () => byId('flight3d-hud').children.filter((c): c is ReactTestInstance => typeof c !== 'string');
    const pills = ['flight3d-trees', 'flight3d-golden', 'flight3d-score', 'flight3d-hearts'];
    const portrait = () => {
      // The row itself never wraps: the slot first, then the pills wrapping in their own box.
      expect(flat(byId('flight3d-hud').props.style)).toMatchObject({ flexDirection: 'row' });
      expect(flat(byId('flight3d-hud').props.style).flexWrap).toBeUndefined();
      expect(kids().map(k => k.type === StillCue ? 'cue' : k.props.testID)).toEqual(['cue', 'flight3d-hud-pills']);
      expect(flat(byId('flight3d-hud-pills').props.style)).toMatchObject({ flex: 1, flexWrap: 'wrap' });
      expect(byId('flight3d-hud-pills').children.map(c => (c as ReactTestInstance).props.testID)).toEqual(pills);
      expect(cues()).toHaveLength(1);
    };
    const landscape = () => {
      expect(kids().map(k => k.type === StillCue ? 'cue' : k.props.testID)).toEqual([...pills, 'cue']);
      expect(has('flight3d-hud-pills')).toBe(false);
      expect(cues()).toHaveLength(1);
    };
    // Dawn Canopy flies its tailwind from the first tap, so its still chevron shows as the flight starts.
    runtime.reduced = true;
    await mount({ level: flightLevel('w6-1')!, overlayTop: 150 });
    await frame();
    // Before any cue the slot is there, unseen, at its full size.
    portrait();
    expect(flat(byId('flight3d-still-cue').props.style)).toMatchObject({ width: STILL_CUE_PILL.width, height: STILL_CUE_PILL.height, backgroundColor: 'transparent' });
    expect(has('flight3d-still-tailwind') || has('flight3d-still-gust')).toBe(false);
    await tap();
    await frames(0.2);
    // The chevron shows in the same slot: nothing moves.
    portrait();
    expect(has('flight3d-still-tailwind')).toBe(true);
    expect(flat(byId('flight3d-still-cue').props.style)).toMatchObject({ width: STILL_CUE_PILL.width, height: STILL_CUE_PILL.height, backgroundColor: STILL_CUE_PILL.background });
    // Turned on its side: the slot moves to the column's end, still once; and back again.
    await update({ level: flightLevel('w6-1')!, overlayTop: 58, width: 844, height: 390, overlayInsets: { bottom: 21, left: 59, right: 59 } });
    await frame(844, 390);
    landscape();
    await update({ level: flightLevel('w6-1')!, overlayTop: 150, width: 390, height: 844 });
    await frame();
    portrait();
    // Without Reduce Motion there is no slot, and the HUD row is today's.
    await act(async () => tree!.unmount());
    runtime.reduced = false;
    await mount({ level: flightLevel('w6-1')!, overlayTop: 150 });
    await frame();
    expect(cues()).toHaveLength(0);
    expect(has('flight3d-hud-pills')).toBe(false);
    expect(flat(byId('flight3d-hud').props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
  });

  it('draws the HUD arrow the gust\'s way in its own ink and the chevron at its step, in points, never under 24 and 20 pt, always inside the slot', async () => {
    const sizeOf = (id: string) => byId(id).props.style as { width: number; height: number };
    const path = (id: string) => byId(id).findAll((n: ReactTestInstance) => n.type === ('path' as never))[0].props;
    const fits = () => {
      if (has('flight3d-still-gust')) {
        const a = sizeOf('flight3d-still-gust');
        // The arrow's body, tip to tail, is its size in points; its rim adds a little around it.
        expect(a.height / STILL_ARROW_BOX.height).toBeGreaterThanOrEqual(24);
        expect(a.width).toBeLessThanOrEqual(STILL_CUE_SLOTS.arrow.width);
        expect(a.height).toBeLessThanOrEqual(STILL_CUE_SLOTS.arrow.height);
      }
      if (has('flight3d-still-tailwind')) {
        const c = sizeOf('flight3d-still-tailwind');
        expect(c.height).toBeGreaterThanOrEqual(20);
        expect(c.width).toBeLessThanOrEqual(STILL_CUE_SLOTS.chevron.width);
        expect(c.height).toBeLessThanOrEqual(STILL_CUE_SLOTS.chevron.height);
      }
    };
    await act(async () => { tree = create(<StillCue gust={1} blowing={false} tailwind={0}/>); });
    expect(sizeOf('flight3d-still-gust')).toEqual({ width: STILL_ARROW_PT.coming * STILL_ARROW_BOX.width, height: STILL_ARROW_PT.coming * STILL_ARROW_BOX.height });
    expect(sizeOf('flight3d-still-tailwind')).toEqual({ width: STILL_CHEVRON_PT[0] * STILL_CHEVRON_WIDTH, height: STILL_CHEVRON_PT[0] });
    fits();
    const up = path('flight3d-still-gust');
    expect([up.fill, up.stroke]).toEqual([GUST_INK, GUST_EDGE]);
    // Its tip is at the top for a gust that lifts, at the bottom for one that pushes down.
    expect(up.d.startsWith('M0.5 0 ')).toBe(true);
    for (const step of [1, 2] as const) {
      await act(async () => tree!.update(<StillCue gust={-1} blowing tailwind={step}/>));
      expect(path('flight3d-still-gust').d.startsWith('M0.5 1 ')).toBe(true);
      expect(sizeOf('flight3d-still-gust')).toEqual({ width: STILL_ARROW_PT.blowing * STILL_ARROW_BOX.width, height: STILL_ARROW_PT.blowing * STILL_ARROW_BOX.height });
      expect(sizeOf('flight3d-still-tailwind')).toEqual({ width: STILL_CHEVRON_PT[step] * STILL_CHEVRON_WIDTH, height: STILL_CHEVRON_PT[step] });
      fits();
    }
    // With neither, the pill keeps its place unseen.
    await act(async () => tree!.update(<StillCue gust={null} blowing={false} tailwind={null}/>));
    expect(has('flight3d-still-gust') || has('flight3d-still-tailwind')).toBe(false);
    expect(byId('flight3d-still-cue').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ backgroundColor: 'transparent' })]));
  });

  it('frees the forest when the board goes', async () => {
    await mount();
    await frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages[0].disposed).toBe(true);
  });
});

describe('the frame meter on the Pause sheet (test builds)', () => {
  it('counts only frames drawn while the world moves, and shows only for a level the switch plays', async () => {
    (choose.FLIGHT_3D as Set<string>).add('w1');
    await mount();
    await frames(0.5);
    expect(flightTally().frames).toBe(0);
    await tap();
    await frames(1);
    expect(flightTally().frames).toBeGreaterThan(50);
    await update({ active: false });
    const counted = flightTally().frames;
    await frames(0.5);
    expect(flightTally().frames).toBe(counted);
    const meter = FlightPauseMeter({ level: W11 }) as unknown as { props: { testID: string } };
    expect(meter.props.testID).toBe('flight-frame-meter');
    expect(FlightPauseMeter({ level: oldLevel('w2-1') })).toBeNull();
    expect(FlightPauseMeter({ level: 'endless' })).toBeNull();
    runtime.meter = false;
    expect(FlightPauseMeter({ level: W11 })).toBeNull();
  });

  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetFlightTally();
    await mount();
    await tap();
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(flightTally()).toMatchObject({ slow: 0, screen: true });
    const before = flightTally().frames;
    await play(10, 6);
    expect(flightTally().slow).toBe(1);
    expect(flightTally().frames).toBe(before + 10);
  });

  it('shows nothing with the switch empty', () => {
    for (const level of [oldLevel('w1-1'), oldLevel('w3-2'), oldLevel('learn-1'), 'endless' as const]) expect(FlightPauseMeter({ level })).toBeNull();
  });
});
