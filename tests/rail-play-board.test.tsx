/**
 * p1.03: Rail Parade's 3D board as React mounts it. The GL surface and the 3D stage are stand-ins
 * that record what the board asks of them; the round itself is real. Covers input on the next
 * frame with no arrow pad, the slim top bar, Pause and "Tap to go", turning the screen, `onEnd`
 * before the result, `helped` from the engine, Finish, keys on the web, the frame meter on the
 * Pause sheet, and the garden freed when the board goes.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import type { ParadeSurfaceProps } from '../src/arcade/games/rail-parade/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  state: null as null | ParadeState,
  stages: [] as { disposed: boolean; dt: number[] }[],
  surface: [] as ParadeSurfaceProps[],
  keys: [] as ((e: unknown) => void)[],
  clock: 0,
  meter: true,
}));
// No screen reader here (tests/rail-access-board.test.tsx has one).
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return runtime.os; } }, AccessibilityInfo: {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
// The arrows setting as a new player has it: unset, so Rail Parade's pad stays hidden (tests/rail-access-board.test.tsx).
vi.mock('../src/state/Store', () => ({ useStore: () => ({ save: { settings: {} }, settings: () => {} }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/rail-parade/play/scene', async () => {
  // The garden's real framing, so the heading arrow is placed as on a device.
  const { railFraming } = await vi.importActual<typeof import('../src/arcade/games/rail-parade/three/camera')>('../src/arcade/games/rail-parade/three/camera');
  const { paradeView } = await vi.importActual<typeof import('../src/arcade/games/rail-parade/parade/engine')>('../src/arcade/games/rail-parade/parade/engine');
  return {
    ParadeStage: class {
      record = { disposed: false, dt: [] as number[] };
      garden = { framing: null as null | ReturnType<typeof railFraming>, sky: { timeOfDay: 'day', weather: 'clear' }, setAtmosphere() {} };
      constructor() { runtime.stages.push(this.record); }
      update(s: ParadeState, dt: number, w: number, h: number) {
        runtime.state = s;
        this.record.dt.push(dt);
        const v = paradeView(s);
        this.garden.framing = railFraming({ width: w, height: h, cols: v.cols, rows: v.rows, arrows: false, learning: v.learning });
      }
      render() {}
      dispose() { this.record.disposed = true; }
    },
  };
});
vi.mock('../src/arcade/games/rail-parade/play/Surface', () => ({
  ParadeSurface: (p: ParadeSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { ParadeBoard } = await import('../src/arcade/games/rail-parade/play/Board');
const { RailPauseMeter } = await import('../src/arcade/games/rail-parade/play/PauseMeter');
const { railTally, resetRailTally } = await import('../src/arcade/games/rail-parade/play/meter');
const { paradeLevel } = await import('../src/arcade/games/rail-parade/parade/levels');
const { railLevel } = await import('../src/arcade/games/rail-parade/engine');
const choose = await import('../src/arcade/games/rail-parade/play/choose');

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;
// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const served = choose.RAIL_3D as Set<string>, shipped = [...served];
const restoreRail = () => { served.clear(); for (const w of shipped) served.add(w); };
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  served.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, state: null, stages: [], surface: [], keys: [], clock: 0, meter: true });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetRailTally();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  restoreRail();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof ParadeBoard>>;
const base = { level: W1, seed: 0, helper: false, active: true, outfit: 'island' as const, onResult: () => {}, onTone: () => {}, width: 390, height: 844 };
const board = (p: Props = {}) => <ParadeBoard {...base} {...p} />;
async function mount(p: Props = {}) {
  await act(async () => { tree = create(board(p)); });
}
async function update(p: Props = {}) {
  await act(async () => tree!.update(board(p)));
}
/** One drawn frame from the GL surface: dt while active, 0 while paused. */
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 390, 844, gl.active ? FRAME : 0));
  return runtime.state!;
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds; t += FRAME) await frame();
  return runtime.state!;
}
const buttons = () => tree!.root.findAll((n: ReactTestInstance) => n.type === ('Button' as never));
const has = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string').length > 0;
const byId = (id: string) => tree!.root.find((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const surface = () => runtime.surface[runtime.surface.length - 1];
function swipe(dx: number, dy: number) {
  surface().down(1, 200, 400);
  surface().move(1, 200 + dx, 400 + dy);
  surface().up(1);
}
/** Into the fence and out the other side of the bonk. */
async function bump() {
  const hits = runtime.state?.lives.hit ?? 0;
  for (const d of ['up', 'left', 'right', 'down'] as const) {
    await act(async () => surface().turn(d));
    if ((await frame()).phase !== 'wait') break;
  }
  for (let i = 0; i < 600 && runtime.state!.lives.hit === hits; i++) await frame();
  for (let i = 0; i < 120 && runtime.state!.phase === 'bonk'; i++) await frame();
}

describe('the board', () => {
  it('shows one slim top bar of chicks, hearts and score below the header, and no arrow pad', async () => {
    await mount({ overlayTop: 70 });
    expect(byId('parade-hud').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ top: 76 })]));
    expect(text(byId('parade-chicks'))).toBe('0/6CHICKS');
    expect(byId('parade-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    expect(text(byId('parade-score'))).toBe('SCORE0');
    expect(tree!.root.findAll((n: ReactTestInstance) => typeof n.props.testID === 'string' && /arrow/.test(n.props.testID))).toHaveLength(0);
    expect(has('parade-hint')).toBe(true);
    expect(buttons()).toHaveLength(0);
  });

  it('turns on the next frame after a swipe anywhere, taken even before the first frame', async () => {
    await mount();
    expect(surface().active).toBe(true);
    swipe(0, -18);
    const s = await frame();
    expect(s.phase).toBe('step');
    expect(s.direction).toBe('up');
    expect(has('parade-hint')).toBe(false);
  });

  it('freezes on Pause, shows "Tap to go" over a moving parade, then counts 3, 2, 1 with the heading arrow', async () => {
    await mount();
    swipe(0, -18);
    await frames(0.3);
    await update({ active: false });
    const frozen = await frame();
    expect(frozen.hold?.stage).toBe('held');
    expect(surface().active).toBe(false);
    for (let i = 0; i < 10; i++) expect(await frame()).toBe(frozen);
    expect(runtime.stages[0].dt.slice(-10)).toEqual(Array(10).fill(0));
    await update({ active: true });
    expect(has('parade-tap-to-go')).toBe(true);
    expect(has('parade-heading')).toBe(false);
    await act(async () => { surface().down(2, 10, 10); surface().up(2); });
    await frame();
    expect(has('parade-tap-to-go')).toBe(false);
    expect(text(byId('parade-count'))).toBe('3');
    // The arrow shows the way the parade is going, on the board, ahead of the Islander.
    expect(text(byId('parade-heading'))).toBe('↑');
    const at = (byId('parade-heading').props.style as { left: number; top: number }[])[1];
    expect(at.left).toBeGreaterThan(0);
    expect(at.left).toBeLessThan(390);
    expect(at.top).toBeGreaterThan(0);
    expect(at.top).toBeLessThan(844);
    // A swipe during the count changes it.
    swipe(18, 0);
    await frame();
    expect(text(byId('parade-heading'))).toBe('→');
    const turned = (byId('parade-heading').props.style as { left: number; top: number }[])[1];
    expect(turned.left).toBeGreaterThan(at.left);
    await frames(1.6);
    expect(has('parade-count')).toBe(false);
    expect(has('parade-heading')).toBe(false);
    expect(runtime.state!.hold).toBeNull();
    expect(runtime.state!.queue).toEqual(['right']);
  });

  it('plays each moment\'s own sound on the frame it happens, with a haptic only where the spec has one', async () => {
    const onTone = vi.fn();
    await mount({ onTone });
    swipe(0, -18);
    await frame();
    expect(onTone.mock.calls).toEqual([['rail-swoosh-up', true]]);
    // A mango on the square the Islander is stepping into: a pop, and the chick's chirp with no haptic.
    onTone.mockClear();
    const s = runtime.state!;
    expect(s.phase).toBe('step');
    s.pickup = { col: s.move!.next.col, row: s.move!.next.row, kind: 'mango' };
    for (let i = 0; i < 60 && !onTone.mock.calls.some(([k]) => k === 'rail-mango'); i++) await frame();
    const quiet = onTone.mock.calls.filter(([k]) => ['rail-chick', 'rail-rustle', 'rail-boop', 'rail-cheer'].includes(k));
    expect(quiet.length).toBeGreaterThan(0);
    expect(quiet.every(([, h]) => h === false)).toBe(true);
    expect(onTone.mock.calls).toEqual([['rail-mango', true], ['rail-chick', false]]);
    onTone.mockClear();
    await bump();
    expect(onTone).toHaveBeenCalledWith('rail-bonk', true);
  });

  it('puts the count\'s arrow well ahead of an Islander held late in a step up, never on them (PR #297 review N-2)', async () => {
    const { paradeView } = await import('../src/arcade/games/rail-parade/parade/engine');
    const { drawnHead } = await import('../src/arcade/games/rail-parade/play/moments');
    const { colToX, rowToZ, projectPoint } = await import('../src/arcade/games/rail-parade/three');
    await mount();
    swipe(0, -18);
    // Walk on until the Islander is most of the way into a square.
    for (let i = 0; i < 120; i++) {
      const s = await frame();
      if (s.move && s.move.elapsed / s.move.ms > 0.6) break;
    }
    const moving = runtime.state!;
    expect(moving.direction).toBe('up');
    expect(moving.move!.elapsed / moving.move!.ms).toBeGreaterThan(0.6);
    await update({ active: false });
    await frame();
    await update({ active: true });
    await act(async () => { surface().down(2, 10, 10); surface().up(2); });
    await frame();
    expect(text(byId('parade-heading'))).toBe('↑');
    const v = paradeView(runtime.state!);
    const { railFraming } = await import('../src/arcade/games/rail-parade/three/camera');
    const framing = railFraming({ width: 390, height: 844, cols: v.cols, rows: v.rows, arrows: false, learning: false });
    const k = 390 / framing.width, at = drawnHead(v, { col: 0, row: 0 });
    const px = (col: number, row: number) => { const p = projectPoint(framing, colToX(v.cols, col), 0, rowToZ(v.rows, row)); return { x: p.x * k, y: p.y * k }; };
    const islander = px(at.col, at.row), square = px(at.col, at.row).y - px(at.col, at.row - 1).y;
    const style = (byId('parade-heading').props.style as { left: number; top: number }[])[1], arrow = { x: style.left + 22, y: style.top + 22 };
    // Straight up the screen, between 1.25 and 1.5 squares ahead of where the Islander is drawn.
    expect(Math.abs(arrow.x - islander.x)).toBeLessThan(0.5);
    expect((islander.y - arrow.y) / square).toBeGreaterThanOrEqual(1.25);
    expect((islander.y - arrow.y) / square).toBeLessThanOrEqual(1.5);
  });

  it('keeps an idle wait waiting after Pause, with no "Tap to go"', async () => {
    await mount();
    await frames(0.2);
    await update({ active: false });
    await update({ active: true });
    expect(has('parade-tap-to-go')).toBe(false);
    expect(has('parade-count')).toBe(false);
    expect(runtime.state!.phase).toBe('wait');
  });

  it('holds a moving parade when the device turns', async () => {
    await mount();
    swipe(0, -18);
    await frames(0.2);
    await update({ width: 844, height: 390 });
    expect((await frame()).hold?.stage).toBe('held');
    expect(has('parade-tap-to-go')).toBe(true);
  });

  it('goes straight to the result when Helper goes off on the Pause sheet after three hits', async () => {
    const order: string[] = [];
    const onResult = vi.fn(() => order.push('result')), onEnd = vi.fn(() => order.push('end'));
    await mount({ helper: true, onResult, onEnd });
    for (let i = 0; i < 3; i++) await bump();
    expect(runtime.state!.lives.hit).toBe(3);
    await update({ helper: true, onResult, onEnd, active: false });
    await update({ helper: false, onResult, onEnd, active: false });
    expect(order).toEqual(['end']);
    // Closing Pause shows the result with no "Tap to go" and no count.
    await update({ helper: false, onResult, onEnd, active: true });
    expect(order).toEqual(['end', 'result']);
    expect(has('parade-tap-to-go')).toBe(false);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: false, outcome: 'game-over', stars: 0 }), true);
  });

  it('calls onEnd as the engine ends, before the result beat, and reports helped from the engine', async () => {
    const order: string[] = [];
    const onResult = vi.fn(() => order.push('result')), onEnd = vi.fn(() => order.push('end'));
    await mount({ level: 'endless', onResult, onEnd });
    expect(buttons()).toHaveLength(1);
    await act(async () => buttons()[0].props.onPress());
    await frame();
    expect(order).toEqual(['end', 'result']);
    const [result, helped] = onResult.mock.calls[0] as unknown as [Record<string, unknown>, boolean];
    expect(result).toEqual({ cleared: false, outcome: 'stopped', stars: 0, score: 0, detail: '0 chicks gathered · 0 bumps', facts: { streak: 0 }, helped: false });
    expect(helped).toBe(false);
    expect(buttons()).toHaveLength(0);
  });

  it('reports a bumpy round without Helper as not helped, unlike the old board\'s guess from the stars', async () => {
    const onResult = vi.fn();
    await mount({ onResult });
    for (let i = 0; i < 3; i++) await bump();
    // The last heart's bonk plays out before the card.
    expect(onResult).not.toHaveBeenCalled();
    await frames(1.3);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ stars: 0, detail: '0 chicks gathered · 3 bumps' }), false);
  });

  it('turns with arrow keys and WASD on the web, and Space is "Tap to go"', async () => {
    runtime.os = 'web';
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: (e: unknown) => void) => { if (type === 'keydown') runtime.keys.push(fn); },
      removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.keys = runtime.keys.filter((k) => k !== fn); },
    });
    const key = (code: string) => {
      const e = { code, repeat: false, target: null, preventDefault: vi.fn() };
      for (const k of runtime.keys) k(e);
      return e;
    };
    await mount();
    expect(key('KeyW').preventDefault).toHaveBeenCalled();
    let s = await frame();
    expect(s.direction).toBe('up');
    key('ArrowRight');
    s = await frame();
    expect(s.queue).toEqual(['right']);
    await update({ active: false });
    expect(runtime.keys).toHaveLength(0);
    await update({ active: true });
    key('Space');
    s = await frame();
    expect(s.hold?.stage).toBe('count');
  });

  it('frees the garden when the board goes', async () => {
    await mount();
    await frame();
    expect(runtime.stages).toHaveLength(1);
    expect(runtime.stages[0].disposed).toBe(false);
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.stages[0].disposed).toBe(true);
  });
});

describe('the frame meter', () => {
  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetRailTally();
    await mount();
    swipe(0, -18);
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(railTally()).toMatchObject({ slow: 0, screen: true });
    const before = railTally().frames;
    await play(10, 6);
    expect(railTally().slow).toBe(1);
    expect(railTally().frames).toBe(before + 10);
  });

  it('counts playing frames over restarts until the map, and shows only on the Pause sheet of a 3D level in a test build', async () => {
    const sheet = async (level: React.ComponentProps<typeof RailPauseMeter>['level']) => {
      let r!: ReactTestRenderer;
      await act(async () => { r = create(<RailPauseMeter level={level} />); });
      return r.toJSON() as { props: { testID?: string } } | null;
    };
    // With the switch empty, the Pause sheet has nothing new.
    expect(await sheet(W1)).toBeNull();
    expect(await sheet('endless')).toBeNull();
    (choose.RAIL_3D as Set<string>).add('w1');
    await mount();
    swipe(0, -18);
    await frames(0.5);
    const first = railTally().frames;
    expect(first).toBeGreaterThan(20);
    // Paused frames never count.
    await update({ active: false });
    await frames(0.5);
    expect(railTally().frames).toBe(first);
    await act(async () => tree!.unmount());
    // A restart adds to it.
    await mount();
    swipe(0, -18);
    await frames(0.3);
    expect(railTally().frames).toBeGreaterThan(first);
    // The board itself never shows it.
    expect(has('rail-frame-meter')).toBe(false);
    expect((await sheet(W1))?.props.testID).toBe('rail-frame-meter');
    // Not for a level the old board plays, nor outside a test build.
    expect(await sheet(railLevel('w2-1'))).toBeNull();
    expect(await sheet('endless')).toBeNull();
    runtime.meter = false;
    expect(await sheet(W1)).toBeNull();
    resetRailTally();
    expect(railTally()).toEqual({ frames: 0, slow: 0, ms: 0 });
  });
});
