/**
 * BB1.13 (issue #281): the 3D Beach Ball board as React mounts it. The GL surface and the beach are stand-ins
 * that record what the board asks of them; the match is the real engine. Covers the full-bleed beach under
 * the controls, the seats each mode draws, touches mapped from screen points onto the court, the drag hint,
 * no arrow buttons, the web keyboard, the board's own Pause when the header is hidden, the pause and
 * background matrix with "Tap to continue" and the 3, 2, 1 count (in place under Reduce Motion), `onEnd`
 * before the result, Play Again, Free Play's Finish and best cheer, and the frame meter on the Pause sheet.
 * All names here are made up.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import type { BeachSurfaceProps } from '../src/arcade/games/beach-ball/play/touch';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import type { IslanderLook } from '../src/islander/look';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  reduced: false,
  meter: true,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  worlds: [] as { looks: unknown[]; options: unknown; frames: BeachSceneFrame[]; disposed: number; skies: unknown[] }[],
  states: [] as BeachPlayState[],
  surface: [] as BeachSurfaceProps[],
  reader: [] as unknown[],
  said: [] as string[],
  readerOn: false,
  readerGate: null as null | Promise<boolean>,
  listeners: {} as Record<string, ((e: unknown) => void)[]>,
  clock: 0,
}));
vi.mock('react-native', () => ({
  View: 'View',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => runtime.readerGate ?? Promise.resolve(runtime.readerOn),
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: (w: string) => { runtime.said.push(w); },
  },
}));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { runtime.reader.push(node); } }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    record = { looks: [] as unknown[], options: null as unknown, frames: [] as BeachSceneFrame[], disposed: 0, skies: [] as unknown[] };
    constructor(seat0: unknown, seat1: unknown, options: unknown) {
      this.record.looks = [seat0, seat1];
      this.record.options = options;
      runtime.worlds.push(this.record);
    }
    setAtmosphere(a: unknown) { this.record.skies.push(a); }
    update(f: BeachSceneFrame) { this.record.frames.push(f); }
    render(r: { localClippingEnabled?: boolean }) { r.localClippingEnabled = true; }
    dispose() { this.record.disposed++; }
  },
}));
// The scene builder is real; the test only keeps each state it drew, to set up a fixture for the next frame.
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.states.push(s); return actual.beachScene(s, o); } };
});
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({
  BeachSurface: (p: BeachSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { BeachBoard3D } = await import('../src/arcade/games/beach-ball/play/Board');
const { BeachPauseMeter } = await import('../src/arcade/games/beach-ball/play/PauseMeter');
const { beachTally, resetBeachTally } = await import('../src/arcade/games/beach-ball/play/meter');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');
const { resetOpening } = await import('../src/arcade/games/beach-ball/play/opening');
const { beachFraming, courtToScreen } = await import('../src/arcade/games/beach-ball/play/framing');
const { boardInsets } = await import('../src/arcade/games/beach-ball/play/scene');
const { DRAG_TIP, TAP_TO_CONTINUE } = await import('../src/arcade/games/beach-ball/play/words');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { coralIslander } = await import('../src/arcade/familyLearners');
const { beachLevel } = await import('../src/arcade/games/beach-ball/play/levels');
const { beach3DBoard, BeachPauseExtra } = await import('../src/arcade/games/beach-ball/play/entry');

const FRAME = 1 / 60;
const W1 = beachLevel('w1-1');
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', reduced: false, meter: true, gl: null, worlds: [], states: [], surface: [], reader: [], said: [], readerOn: false, readerGate: null, listeners: {}, clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetBeachTally();
  resetTip();
  resetOpening();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof BeachBoard3D>>;
const base = {
  level: W1, seed: 7, helper: false, active: true, outfit: 'sunhat' as const, mode: 'solo' as const, strength: 'gentle' as const,
  names: ['Wren Atoll', 'Bibi'] as [string, string], onResult: () => {}, width: 390, height: 844, overlayTop: 48,
};
let current: Props = {};
const board = (p: Props) => <BeachBoard3D {...base} {...p}/>;
async function mount(p: Props = {}) {
  current = p;
  await act(async () => { tree = create(board(p)); });
}
async function update(p: Props) {
  current = { ...current, ...p };
  await act(async () => tree!.update(board(current)));
}
const fakeRenderer = { localClippingEnabled: false };
/** One drawn frame from the GL surface: dt while active, 0 while paused. */
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame(fakeRenderer as never, 0, 0, gl.active ? FRAME : 0));
  return lastFrame();
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) await frame();
  return lastFrame();
}
const world = () => runtime.worlds[runtime.worlds.length - 1];
const lastFrame = () => world().frames[world().frames.length - 1];
const state = () => runtime.states[runtime.states.length - 1];
/** Places a fixture into the match: the board's run reads the very state object it last drew. */
const place = (over: Partial<BeachPlayState>) => Object.assign(state(), over);
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const has = (id: string) => all(n => n.props.testID === id).length > 0;
const byId = (id: string) => all(n => n.props.testID === id)[0];
const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
const flat = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {}));
const surface = () => runtime.surface[runtime.surface.length - 1];
/** A court point as the surface reports it: points from the board's top-left corner. */
const screen = (x: number, y: number, w = 390, h = 844, top = 48, mode: 'solo' | 'together' = 'solo') => courtToScreen(beachFraming(w, h, boardInsets(top), mode), x, y);
const goalBall = (scorer: 0 | 1, x = 180) => ballAt(x, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);

describe('the beach, full bleed, with the seats each mode draws', () => {
  it('draws the beach on the whole board with nothing over it but the controls, and the ball under them', async () => {
    await mount();
    const f = await frame();
    expect(flat(byId('beach-board').props.style)).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 });
    expect(JSON.stringify(byId('beach-board').props.style)).not.toMatch(/border|padding|margin|background/i);
    expect(f).toMatchObject({ width: 390, height: 844, insets: { top: 0, bottom: 0 }, mode: 'solo', reducedMotion: false });
    // The GL stage is the board's first child, so everything React draws (the HUD included) sits over the ball.
    const kids = tree!.root.findByProps({ testID: 'beach-board' }).children as ReactTestInstance[];
    expect(kids[0].props.testID).toBe('beach-gl');
    // Drawing turns on three's local clipping, which the ball's goal-line planes need.
    expect(fakeRenderer.localClippingEnabled).toBe(true);
  });

  it('puts the child\'s saved Islander and paddle design at Seat 0 and Bibi\'s driftwood paddle at Seat 1 in solo play', async () => {
    await mount();
    const f = await frame();
    expect(world().looks).toEqual([{ own: 'seat0' }, null]);
    expect(world().options).toMatchObject({ designs: ['sunhat'] });
    expect(f.seats[0]).toMatchObject({ x: 180, design: 'sunhat', helper: false });
    expect(f.seats[1]).toMatchObject({ x: 180, design: 'island', helper: false });
    expect(f.balls).toEqual([{ x: 180, y: 300 }]);
  });

  it('puts Player 2\'s resolved Islander at Seat 1 for two players, or the neutral coral Islander when none is given', async () => {
    const partner = { own: 'partner' } as unknown as IslanderLook;
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], partner });
    const f = await frame();
    expect(world().looks).toEqual([{ own: 'seat0' }, partner]);
    expect(f.mode).toBe('together');
    await act(async () => tree!.unmount());
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], partner: undefined });
    await frame();
    expect(world().looks[1]).toBe(coralIslander);
  });

  it('widens the human paddles with Helper: Seat 0 alone in solo, both seats for two players', async () => {
    await mount({ helper: true });
    let f = await frame();
    expect([f.seats[0].helper, f.seats[1].helper]).toEqual([true, false]);
    await act(async () => tree!.unmount());
    await mount({ helper: true, mode: 'together', names: ['Wren Atoll', 'Juno Reef'] });
    f = await frame();
    expect([f.seats[0].helper, f.seats[1].helper]).toEqual([true, true]);
  });

  it('shows a ball only while it is live or dropping in: not through the rest of its point breath', async () => {
    await mount();
    await frames(0.9);
    expect(lastFrame().balls).toHaveLength(1);
    place({ balls: [goalBall(0)] });
    await frame();
    expect(lastFrame().balls).toEqual([]);
    await frames(1.05);
    expect(lastFrame().balls).toHaveLength(1);
  });

  it('turns the beach to a new Home sky in place, never rebuilding it', async () => {
    await mount();
    await frame();
    await update({ atmosphere: { timeOfDay: 'night', weather: 'rain' } });
    expect(runtime.worlds).toHaveLength(1);
    expect(world().skies.at(-1)).toEqual({ timeOfDay: 'night', weather: 'rain' });
  });
});

describe('touch', () => {
  it('maps a touch from screen points onto the court, and tracks 1:1 within 48 u', async () => {
    await mount();
    await frame();
    const p = screen(215, 560);
    await act(async () => surface().down(1, p.x, p.y));
    await frame();
    expect(state().paddles[0]).toMatchObject({ x: expect.closeTo(215, 6), finger: { id: 1 } });
    const q = screen(240, 560);
    await act(async () => surface().move(1, q.x, q.y));
    await frame();
    expect(state().paddles[0].x).toBeCloseTo(240, 6);
    expect(state().paddles[0].pvx).toBeGreaterThan(0);
  });

  it('maps both halves for two players, on the two-player framing', async () => {
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    const a = screen(150, 520, 390, 844, 0, 'together'), b = screen(210, 90, 390, 844, 0, 'together'), c = screen(100, 560, 390, 844, 0, 'together');
    await act(async () => { surface().down(1, a.x, a.y); surface().down(2, b.x, b.y); surface().down(3, c.x, c.y); });
    await frame();
    expect(state().paddles.map(p => [Math.round(p.x), p.finger?.id])).toEqual([[150, 1], [210, 2]]);
  });

  it('shows "← Drag ● →" until the first touch, then fades it for good, and draws no arrow buttons', async () => {
    await mount();
    await frame();
    expect(text(byId('beach-tip'))).toBe(DRAG_TIP);
    expect(DRAG_TIP).toBe('← Drag ● →');
    expect(byId('beach-tip').props.pointerEvents).toBe('none');
    const p = screen(180, 535);
    await act(async () => surface().down(1, p.x, p.y));
    await frames(0.2);
    expect(flat(byId('beach-tip').props.style).opacity).toBeLessThan(1);
    await frames(0.3);
    expect(has('beach-tip')).toBe(false);
    // Gone for good, even in the next match.
    await act(async () => tree!.unmount());
    await mount();
    await frame();
    expect(has('beach-tip')).toBe(false);
    // No arrow or move button anywhere: the only pressable control in solo portrait is none at all (the header has Pause).
    expect(all(n => (n.type as unknown) === 'PressableScale')).toHaveLength(0);
    expect(all(n => (n.type as unknown) === 'Button')).toHaveLength(0);
    expect(JSON.stringify(tree!.toJSON())).not.toMatch(/[←→◀▶]|Move (left|right)/);
  });

  it('shows the hint at both ends for two players, the top one turned to Player 2', async () => {
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    expect(flat(byId('beach-tip-top').props.style).transform).toEqual([{ rotate: '180deg' }]);
  });
});

describe('keys on the web', () => {
  beforeEach(() => {
    runtime.os = 'web';
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: (e: unknown) => void) => { (runtime.listeners[type] ??= []).push(fn); },
      removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.listeners[type] = (runtime.listeners[type] ?? []).filter(f => f !== fn); },
    });
  });
  const key = (type: 'keydown' | 'keyup', code: string, target: unknown = null) => {
    const e = { code, repeat: false, target, preventDefault: vi.fn() };
    for (const fn of runtime.listeners[type] ?? []) fn(e);
    return e;
  };

  it('slides Seat 0 with the arrow keys and Seat 1 with A and D for two players, and leaves text fields alone', async () => {
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    await act(async () => { key('keydown', 'ArrowLeft'); key('keydown', 'KeyD'); });
    await frames(0.2);
    await act(async () => { key('keyup', 'ArrowLeft'); key('keyup', 'KeyD'); });
    await frames(2 * FRAME);
    expect(state().paddles[0].x).toBeLessThan(180 - 60);
    expect(state().paddles[1].x).toBeGreaterThan(180 + 60);
    expect(state().paddles.map(p => p.finger)).toEqual([null, null]);
    const field = { closest: (sel: string) => (sel.includes('input') ? {} : null) };
    const e = key('keydown', 'ArrowRight', field);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('ignores A and D in solo play, where Seat 1 is Bibi', async () => {
    await mount();
    await frame();
    const e = key('keydown', 'KeyD');
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('takes Space or Enter as "Tap to continue" after a pause', async () => {
    await mount();
    await frames(1);
    place({ balls: [ballAt(180, 300, 20, 240, 0, 240, 0, null)] });
    await update({ active: false });
    await update({ active: true });
    expect(text(byId('beach-tap'))).toBe(TAP_TO_CONTINUE);
    await act(async () => { key('keydown', 'Enter'); });
    await frame();
    expect(has('beach-tap')).toBe(false);
    expect(has('beach-count')).toBe(true);
  });
});

describe('Pause, the background and turning the device', () => {
  it('draws its own Pause only when the shared header is hidden, and sends a screen reader there when play comes back', async () => {
    const onPause = vi.fn();
    await mount({ onPause });
    await frame();
    expect(has('beach-pause')).toBe(false);
    await act(async () => tree!.unmount());
    await mount({ onPause, mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    const pause = byId('beach-pause');
    expect(pause.props.accessibilityLabel).toBe('Pause');
    const f = beachFraming(390, 844, boardInsets(0), 'together');
    expect(flat(pause.props.style)).toMatchObject({ left: f.hud.pause.x, top: f.hud.pause.y, width: 44, height: 44 });
    await act(async () => pause.props.onPress());
    expect(onPause).toHaveBeenCalledTimes(1);
    await update({ active: false });
    await update({ active: true });
    expect(runtime.reader).toHaveLength(1);
    // A short landscape phone hides the header in solo play too.
    await act(async () => tree!.unmount());
    await mount({ width: 844, height: 390, overlayTop: 0 });
    await frame();
    expect(has('beach-pause')).toBe(true);
    // A landscape window taller than 450 pt keeps the shared header (and its Pause) even when the arena under
    // it is short enough for the side layout: the board draws no second Pause.
    await act(async () => tree!.unmount());
    await mount({ width: 960, height: 439, overlayTop: 48 });
    await frame();
    expect(beachFraming(960, 439, boardInsets(48), 'solo').layout).toBe('side-hud');
    expect(has('beach-pause')).toBe(false);
  });

  for (const [way, freeze] of [
    ['the Pause sheet', async () => update({ active: false })],
    ['the background', async () => update({ active: false })],
  ] as const) {
    it(`holds a rally frozen through ${way}, then shows "Tap to continue" and the 3, 2, 1 count`, async () => {
      await mount();
      await frames(1);
      place({ balls: [ballAt(180, 300, 20, 240, 0, 240, 0, null)] });
      await frame();
      await freeze();
      await frame();
      const held = state();
      expect(held.hold).toBe('paused');
      for (let i = 0; i < 30; i++) await frame();
      expect(state()).toBe(held);
      await update({ active: true });
      expect(has('beach-tap')).toBe(true);
      expect(byId('beach-tap').props.pointerEvents).toBe('none');
      await frames(0.5);
      expect(state().balls).toEqual(held.balls);
      const p = screen(180, 535);
      await act(async () => surface().down(1, p.x, p.y));
      await frame();
      expect(text(byId('beach-count'))).toBe('3');
      await frames(0.5);
      expect(text(byId('beach-count'))).toBe('2');
      await frames(0.5);
      expect(text(byId('beach-count'))).toBe('1');
      await frames(0.6);
      expect(has('beach-count')).toBe(false);
      expect(state().tick).toBeGreaterThan(held.tick);
    });
  }

  for (const mode of ['solo', 'together'] as const) {
    it(`goes on from a pause with a screen reader's double tap, and the court's label follows the match (${mode})`, async () => {
      const swipes = mode === 'solo' ? /^Beach court\. Swipe up to slide your paddle right/ : /^Beach court\. Swipe up to slide the bottom paddle right/;
      await mount({ mode, names: ['Wren Atoll', mode === 'solo' ? 'Bibi' : 'Juno Reef'] });
      await frames(1);
      place({ balls: [ballAt(180, 300, 20, 240, 0, 240, 0, null)] });
      await frame();
      expect(surface().label).toMatch(swipes);
      // A swipe up moves the child's paddle off the middle; a double tap in play then leaves it where it is.
      await act(async () => surface().slide(1));
      await frames(0.1);
      const at = state().paddles[0].x;
      expect(at).toBeGreaterThan(180);
      await act(async () => surface().tap());
      await frames(0.1);
      expect(state().paddles[0].x).toBe(at);
      await update({ active: false });
      expect(surface().label).toBe('Beach court. Paused.');
      await update({ active: true });
      expect(surface().label).toBe('Beach court. Double tap to continue.');
      await act(async () => surface().tap());
      await frame();
      expect(text(byId('beach-count'))).toBe('3');
      expect(surface().label).toBe('Beach court. Get ready.');
      await frames(1.6);
      expect(has('beach-count')).toBe(false);
      expect(surface().label).toMatch(swipes);
      expect(state().paddles[0].x).toBe(at);
      place({ points: [4, 2], balls: [goalBall(0)] });
      await frame();
      expect(surface().label).toBe('Beach court. The match is over.');
    });
  }

  it('gives a browser the pointer\'s words, not a phone\'s swipes', async () => {
    runtime.os = 'web';
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
    await mount();
    await frame();
    expect(surface().label).toBe('Beach court. Drag anywhere to slide your paddle.');
  });

  it('ticks the count in place under Reduce Motion, and pops each number gently with motion on', async () => {
    for (const reduced of [false, true]) {
      runtime.reduced = reduced;
      await mount();
      await frames(1);
      place({ balls: [ballAt(180, 300, 20, 240, 0, 240, 0, null)] });
      await update({ active: false });
      await update({ active: true });
      const p = screen(180, 535);
      await act(async () => surface().down(1, p.x, p.y));
      const scales = new Set<number>(), tops = new Set<unknown>();
      for (let i = 0; i < 80 && (i === 0 || has('beach-count')); i++) {
        await frame();
        if (!has('beach-count')) break;
        const label = byId('beach-count').findAll(n => (n.type as unknown) === 'Text')[0];
        scales.add((flat(label.props.style).transform as { scale: number }[])[0].scale);
        tops.add(flat(byId('beach-count').props.style).top);
      }
      expect(tops.size).toBe(1);
      if (reduced) expect([...scales]).toEqual([1]);
      else expect(scales.size).toBeGreaterThan(3);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('turning the device mid-rally holds at "Tap to continue"; the opening layout does not', async () => {
    await mount();
    await frame();
    await update({ width: 392 });
    expect(has('beach-tap')).toBe(false);
    await frames(1);
    place({ balls: [ballAt(180, 300, 20, 240, 0, 240, 0, null)] });
    await frame();
    await update({ width: 844, height: 390, overlayTop: 0 });
    expect(has('beach-tap')).toBe(true);
    expect(state().paddles.map(p => p.finger)).toEqual([null, null]);
  });
});

describe('the end of a match', () => {
  it('passes the fixed result to onEnd as the celebration begins, then reports it once after 1.60 s', async () => {
    const onEnd = vi.fn(), onResult = vi.fn();
    await mount({ onEnd, onResult });
    await frames(0.3);
    place({ points: [4, 2], hits: 5, ballRally: 2, score: 450, balls: [goalBall(0)] });
    await frame();
    const fixed = { result: { cleared: true, outcome: 'cleared', stars: 1, score: 550, detail: '5 : 2 · best rally 2', facts: { rally: 2 } }, helped: false, winner: 0 };
    expect(onEnd).toHaveBeenCalledWith(fixed);
    expect(onResult).not.toHaveBeenCalled();
    await frames(1.65);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(fixed.result, false, 0);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('finishes a paused celebration at once on resume and opens the result card, with no count', async () => {
    const onEnd = vi.fn(), onResult = vi.fn();
    await mount({ onEnd, onResult, mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frames(0.3);
    place({ points: [2, 4], balls: [goalBall(1)] });
    await frame();
    expect(onEnd).toHaveBeenCalledTimes(1);
    await frames(0.4);
    // Helper switched during the celebration never changes the fixed result.
    await update({ active: false, helper: true });
    for (let i = 0; i < 20; i++) await frame();
    expect(onResult).not.toHaveBeenCalled();
    await update({ active: true });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0]).toEqual([expect.objectContaining({ cleared: true, stars: 1 }), false, 1]);
    expect(has('beach-count')).toBe(false);
    expect(has('beach-tap')).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('starts the next match (Play Again) within 0.20 s, with no tap or count, and frees the last beach', async () => {
    await mount();
    await frames(0.3);
    place({ points: [4, 0], balls: [goalBall(0)] });
    await frames(1.7);
    const first = world();
    await act(async () => tree!.unmount());
    expect(first.disposed).toBe(1);
    await mount({ seed: 8 });
    await frames(0.2);
    expect(runtime.worlds).toHaveLength(2);
    expect(state()).toMatchObject({ phase: 'play', hold: 'none', points: [0, 0] });
    // The opening drop-in is already running: 0.20 s of play is on the clock.
    expect(state().tick).toBeGreaterThanOrEqual(95);
    expect(has('beach-tap') || has('beach-count')).toBe(false);
  });

  it('alternates the opening serve between two-player matches, and always serves the child first in solo play', async () => {
    const opened: number[] = [];
    for (const mode of ['together', 'together', 'together', 'solo'] as const) {
      await mount({ mode, names: mode === 'solo' ? base.names : ['Wren Atoll', 'Juno Reef'] });
      await frame();
      opened.push(state().opening);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    expect(opened).toEqual([0, 1, 0, 0]);
  });
});

describe('Free Play', () => {
  it('offers Finish in solo Free Play, which keeps the score and gives no level stars', async () => {
    const onEnd = vi.fn(), onResult = vi.fn();
    await mount({ level: 'endless', onEnd, onResult });
    await frame();
    const f = beachFraming(390, 844, boardInsets(48), 'solo');
    expect(flat(byId('beach-finish').props.style)).toMatchObject({ left: f.hud.finish!.x, top: f.hud.finish!.y });
    place({ score: 120 });
    const finish = all(n => (n.type as unknown) === 'Button')[0];
    expect(finish.props.children).toBe('Finish');
    await act(async () => finish.props.onPress());
    await frame();
    expect(onEnd).toHaveBeenCalledWith({ result: { cleared: false, outcome: 'stopped', stars: 0, score: 120, detail: '0 : 0 · best rally 0', facts: { rally: 0 } }, helped: false, winner: null });
    expect(onResult).toHaveBeenCalledWith({ cleared: false, outcome: 'stopped', stars: 0, score: 120, detail: '0 : 0 · best rally 0', facts: { rally: 0 } }, false, null);
    // A level and two-player Free Play have no Finish.
    await act(async () => tree!.unmount());
    await mount();
    await frame();
    expect(has('beach-finish')).toBe(false);
    await act(async () => tree!.unmount());
    await mount({ level: 'endless', mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    expect(has('beach-finish')).toBe(false);
  });

  it('cheers Seat 0\'s Islander once on passing the saved best, and never when the name has none', async () => {
    for (const best of [150, null]) {
      await mount({ level: 'endless', best });
      await frame();
      place({ score: 140 });
      await frames(0.1);
      expect(lastFrame().seats[0].celebrate).toBeNull();
      place({ score: 160 });
      await frame();
      if (best === null) expect(lastFrame().seats[0].celebrate).toBeNull();
      else {
        expect(lastFrame().seats[0].celebrate).toMatchObject({ kind: 'cheer', t: 0 });
        await frames(1);
        expect(lastFrame().seats[0].celebrate).toMatchObject({ kind: 'cheer', t: expect.closeTo(1, 1) });
        await frames(0.7);
        expect(lastFrame().seats[0].celebrate).toBeNull();
        place({ score: 400 });
        await frames(0.2);
        expect(lastFrame().seats[0].celebrate).toBeNull();
      }
      expect(lastFrame().seats[1].celebrate).toBeNull();
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('reads the tiers from the engine and stays on Sunny Sands: no tier scenery is drawn, only the tier\'s twist objects', async () => {
    await mount({ level: 'endless' });
    await frame();
    expect(lastFrame().ring).toBeNull();
    place({ points: [3, 0], balls: [goalBall(0)] });
    await frame();
    expect(state().tier).toBe(1);
    // From Tier 1 the float ring with its napping turtle is drawn where the engine has it (BB1.15).
    expect(lastFrame().ring).toEqual({ x: 180 });
    expect(lastFrame().atmosphere).toBeUndefined();
    expect(runtime.worlds).toHaveLength(1);
  });
});

/** The Pause sheet's meter, drawn on its own. */
async function sheet(el: React.ReactElement) {
  let r: ReactTestRenderer | undefined;
  await act(async () => { r = create(el); });
  const json = r!.toJSON();
  await act(async () => r!.unmount());
  return json;
}

describe('VoiceOver', () => {
  it('still says the match start when the screen reader answers after the first frames', async () => {
    let answer: (on: boolean) => void = () => {};
    runtime.readerGate = new Promise<boolean>(r => { answer = r; });
    await mount();
    await frames(0.1);
    expect(runtime.said).toEqual([]);
    await act(async () => { answer(true); await runtime.readerGate; });
    await frame();
    expect(runtime.said).toEqual(['Solo match. Wren Atoll against Bibi, Gentle. First to 5 points.']);
  });

  it('speaks the match through the screen reader only while one is on', async () => {
    runtime.readerOn = true;
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await act(async () => { await Promise.resolve(); });
    await frames(0.3);
    expect(runtime.said).toEqual(['Two-player match. Wren Atoll against Juno Reef. First to 5 points.']);
    place({ balls: [goalBall(1)] });
    await frame();
    expect(runtime.said.at(-1)).toBe('Juno Reef scores! 0 to 1');
    await update({ active: false });
    await update({ active: true });
    expect(runtime.said.slice(-2)).toEqual(['Paused.', 'Back to the match.']);
    await act(async () => tree!.unmount());
    runtime.readerOn = false;
    runtime.said = [];
    await mount();
    await act(async () => { await Promise.resolve(); });
    await frames(0.3);
    expect(runtime.said).toEqual([]);
  });
});

describe('the frame meter on the Pause sheet', () => {
  it('counts frames while a rally runs, adds up across restarts, and starts again from the level map', async () => {
    await mount();
    await frames(0.5);
    const first = beachTally().frames;
    expect(first).toBeGreaterThan(20);
    // Paused frames never count.
    await update({ active: false });
    for (let i = 0; i < 20; i++) await frame();
    expect(beachTally().frames).toBe(first);
    await act(async () => tree!.unmount());
    await mount({ seed: 9 });
    await frames(0.5);
    expect(beachTally().frames).toBeGreaterThan(first + 20);
    expect(JSON.stringify(await sheet(<BeachPauseMeter level={W1} on={new Set(['w1', 'endless'])}/>))).toMatch(/s measured · 0\.0% of frames slower than 33 ms/);
    expect(await sheet(<BeachPauseMeter level={beachLevel('w2-1')} on={new Set(['w1', 'endless'])}/>)).toBeNull();
    // The shipped gate-build switch (BB1.24) shows the meter for every world, Counting Coast and Free Play in a test build.
    for (const level of [W1, 'endless', beachLevel('w2-1'), beachLevel('w6-8'), beachLevel('learn-1')] as const) {
      expect(JSON.stringify(await sheet(<BeachPauseMeter level={level}/>))).toMatch(/s measured · 0\.0% of frames slower than 33 ms/);
    }
    expect(await sheet(<BeachPauseMeter level={W1} on={new Set()}/>)).toBeNull();
    resetBeachTally();
    expect(beachTally().frames).toBe(0);
  });

  it('shows nothing in a family build', async () => {
    runtime.meter = false;
    expect(await sheet(<BeachPauseMeter level={W1} on={new Set(['w1'])}/>)).toBeNull();
    // A family build of the gate build shows it nowhere either.
    expect(await sheet(<BeachPauseMeter level={W1}/>)).toBeNull();
    expect(await sheet(<BeachPauseMeter level="endless"/>)).toBeNull();
    expect(await sheet(<BeachPauseMeter level={beachLevel('w6-8')}/>)).toBeNull();
    expect(await sheet(<BeachPauseMeter level={beachLevel('learn-1')}/>)).toBeNull();
  });

  it('goes through the play entry\'s PauseExtra, which shows nothing for a 2D round', () => {
    expect(BeachPauseExtra({ level: W1, on: new Set() })).toBeNull();
    expect(BeachPauseExtra({ level: 'endless', on: new Set() })).toBeNull();
    expect(BeachPauseExtra({ level: W1, on: new Set(['w1']) })).not.toBeNull();
    // A switch that leaves a world in 2D gives that round no Pause-sheet tools.
    expect(BeachPauseExtra({ level: beachLevel('w2-1'), on: new Set(['w1', 'endless']) })).toBeNull();
    expect(BeachPauseExtra({ level: beachLevel('learn-1'), on: new Set(['w1', 'endless']) })).toBeNull();
    // The shipped gate-build switch (BB1.24) gives every world, Counting Coast and Free Play their Pause-sheet tools.
    expect(BeachPauseExtra({ level: W1 })).not.toBeNull();
    expect(BeachPauseExtra({ level: 'endless' })).not.toBeNull();
    expect(BeachPauseExtra({ level: beachLevel('w2-1') })).not.toBeNull();
    expect(BeachPauseExtra({ level: beachLevel('w6-8') })).not.toBeNull();
    expect(BeachPauseExtra({ level: beachLevel('learn-1') })).not.toBeNull();
  });
});

describe('the play entry with a test switch', () => {
  const props = (level: unknown, over: Record<string, unknown> = {}) => ({
    level, seed: 4321, helper: true, active: true, outfit: 'explorer', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false, onPause: vi.fn(),
    width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'zippy', names: ['Wren Atoll', 'Bibi •••'] },
    scores: [{ game: 'beach-ball', name: 'Wren Atoll', score: 900 }, { game: 'palm-patrol', name: 'Wren Atoll', score: 50 }], ...over,
  });
  const on = new Set(['w1', 'endless'] as const);
  type El = { props: { children: { props: Record<string, unknown> } } };

  it('draws the 3D board for the worlds the switch names only, with the round\'s family, and the saved best for solo Free Play', () => {
    const w1 = beach3DBoard(props(W1) as never, on) as unknown as El;
    expect(w1.props.children.props).toMatchObject({ level: W1, seed: 4321, helper: true, outfit: 'explorer', mode: 'solo', strength: 'zippy', names: ['Wren Atoll', 'Bibi •••'], overlayTop: 48, best: null, partner: undefined });
    const free = beach3DBoard(props('endless') as never, on) as unknown as El;
    expect(free.props.children.props.best).toBe(900);
    const stranger = beach3DBoard(props('endless', { family: { mode: 'solo', strength: 'gentle', names: ['Sol Tidepool', 'Bibi'] } }) as never, on) as unknown as El;
    expect(stranger.props.children.props.best).toBeNull();
    const look = { own: 'partner' };
    const two = beach3DBoard(props('endless', { family: { mode: 'together', strength: 'gentle', names: ['Wren Atoll', 'Juno Reef'], partner: { learner: 'kid', look } } }) as never, on) as unknown as El;
    expect(two.props.children.props).toMatchObject({ mode: 'together', partner: look, best: null });
    for (const id of ['w2-1', 'w6-8', 'learn-1'] as const) expect(beach3DBoard(props(beachLevel(id)) as never, on), id).toBeNull();
    // An empty switch plays nothing in 3D, and the shipped gate-build switch (BB1.24) plays every world, Counting Coast and Free Play.
    expect(beach3DBoard(props(W1) as never, new Set())).toBeNull();
    expect(beach3DBoard(props('endless') as never, new Set())).toBeNull();
    expect(beach3DBoard(props(W1) as never)).not.toBeNull();
    expect(beach3DBoard(props('endless') as never)).not.toBeNull();
    for (const id of ['w2-1', 'w6-8', 'learn-1'] as const) expect(beach3DBoard(props(beachLevel(id)) as never), id).not.toBeNull();
  });
});
