/**
 * The crossing board as React mounts it: input from the very start, keys on the web after an arrow
 * is clicked, arrows and Finish apart from the touch surface, a surface that does not re-render
 * per row, and the frame meter on the Pause sheet. The 3D stage and the GL surface are stand-ins
 * that record what the board asks of them; the round itself is real.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import type { CrossingSurfaceProps } from '../src/arcade/games/crab-crossing/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  round: null as null | CrossingRun,
  marks: [] as unknown[],
  surface: [] as CrossingSurfaceProps[],
  keys: [] as ((e: unknown) => void)[],
  clock: 0,
  window: { width: 390, height: 844, fontScale: 1 },
}));
vi.mock('react-native', () => ({ View: 'View', useWindowDimensions: () => runtime.window, Platform: { get OS() { return runtime.os; } }, AccessibilityInfo: {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { lagoonMeasurement: true } } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'Pressable', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/games/lagoon-run/World', () => ({ Shell: 'Shell' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/crab-crossing/play/scene', () => ({
  CrossingStage: class {
    constructor(_state: unknown, _world: unknown, _look: unknown, mark: unknown) {
      runtime.marks.push(mark);
    }
    update(round: CrossingRun) {
      runtime.round = round;
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/crab-crossing/play/Surface', () => ({
  CrossingSurface: (p: CrossingSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { CrossingBoard } = await import('../src/arcade/games/crab-crossing/play/Board');
const { CrossingPauseMeter } = await import('../src/arcade/games/crab-crossing/play/PauseMeter');
const { crossingTally, describeTally, resetCrossingTally } = await import('../src/arcade/games/crab-crossing/play/meter');
const { crossingLevel } = await import('../src/arcade/games/crab-crossing/crossing/levels');
const { CrossingRun: Run } = await import('../src/arcade/games/crab-crossing/play/controller');

const FRAME = 1 / 60;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.os = 'ios';
  runtime.gl = null;
  runtime.round = null;
  runtime.marks = [];
  runtime.surface = [];
  runtime.keys = [];
  runtime.clock = 0;
  runtime.window = { width: 390, height: 844, fontScale: 1 };
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetCrossingTally();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof CrossingBoard>>;
const board = (p: Props = {}) => (
  <CrossingBoard level={crossingLevel('w1-1')!} seed={0} helper={false} active bestRow={null} outfit="island" onResult={() => {}} onTone={() => {}} {...p} />
);
async function mount(p: Props = {}) {
  await act(async () => {
    tree = create(board(p));
  });
}
/** One drawn frame from the GL surface: what the board's loop does on the display's clock. */
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 390, 844, gl.active ? FRAME : 0));
  return runtime.round!;
}
const byId = (id: string) => tree!.root.find((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const surface = () => runtime.surface[runtime.surface.length - 1];
function webKeys() {
  runtime.os = 'web';
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => { if (type === 'keydown') runtime.keys.push(fn); },
    removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.keys = runtime.keys.filter((k) => k !== fn); },
  });
}
/** A keydown with focus on an on-screen arrow: a role="button" element. */
const keyOnArrow = (code: string) => {
  const e = { code, repeat: false, target: { closest: (sel: string) => (sel.includes('[role="button"]') ? {} : null) }, preventDefault: vi.fn() };
  for (const k of runtime.keys) k(e);
  return e;
};

describe('input from the start', () => {
  it('draws and takes input as soon as the round is active: an arrow pressed before the first frame hops on it', async () => {
    await mount();
    expect(runtime.gl!.active).toBe(true);
    expect(byId('crossing-arrow-up').props.disabled).toBe(false);
    expect(surface().active).toBe(true);
    await act(async () => byId('crossing-arrow-up').props.onPressIn());
    const run = await frame();
    expect(run.state.hop?.dir).toBe('up');
  });

  it('keeps a finger that lands before the first frame and lifts after it', async () => {
    await mount();
    surface().down(1, 100, 400, 0);
    let run = await frame();
    expect(run.held).toBe(true);
    expect(run.state.hop).toBeNull();
    surface().up(1);
    run = await frame();
    expect(run.state.hop?.dir).toBe('up');
  });

  it('takes a key pressed before the first frame', async () => {
    webKeys();
    await mount();
    expect(keyOnArrow('ArrowLeft').preventDefault).toHaveBeenCalled();
    const run = await frame();
    expect(run.state.hop?.dir).toBe('left');
  });

  it('drops what waits when paused, and the pause lets go of the crouch', async () => {
    await mount();
    await act(async () => byId('crossing-arrow-up').props.onPressIn());
    surface().down(1, 100, 400, 0);
    await act(async () => tree!.update(board({ active: false })));
    let run = await frame();
    expect(run.held).toBe(false);
    await act(async () => tree!.update(board({ active: true })));
    run = await frame();
    expect(run.state.hop).toBeNull();
    expect(run.state.queue).toEqual([]);
  });
});

describe('web keyboard', () => {
  it('still hops on arrows and WASD after an on-screen arrow was clicked, and leaves Space to the arrow', async () => {
    webKeys();
    await mount();
    await frame();
    const space = keyOnArrow('Space');
    expect(space.preventDefault).not.toHaveBeenCalled();
    keyOnArrow('KeyA');
    keyOnArrow('ArrowRight');
    const run = await frame();
    expect(run.state.hop?.dir).toBe('left');
    expect(run.state.queue).toEqual(['right']);
  });

  it('hops once from the arrow itself for Space or Enter (its press-in) and once for VoiceOver’s click', async () => {
    await mount();
    await frame();
    const arrow = byId('crossing-arrow-left');
    await act(async () => {
      arrow.props.onPressIn();
      arrow.props.onPress({ nativeEvent: { type: 'keyup', detail: 0 } });
    });
    let run = await frame();
    expect(run.state.hop?.dir).toBe('left');
    expect(run.state.queue).toEqual([]);
    await act(async () => byId('crossing-arrow-right').props.onPress({ nativeEvent: { type: 'click', detail: 0 } }));
    run = await frame();
    expect(run.state.queue).toEqual(['right']);
  });
});

describe('arrows, Finish and the touch surface', () => {
  it('keeps the arrows and Finish off the touch surface: a press hops or finishes once, with no crouch', async () => {
    const down = vi.spyOn(Run.prototype, 'touchDown');
    await mount({ level: 'endless' });
    await frame();
    // The surface holds nothing: no button can pass its touch to it.
    expect(surface().children).toBeUndefined();
    await act(async () => byId('crossing-arrow-up').props.onPressIn());
    let run = await frame();
    expect(run.held).toBe(false);
    expect(run.state.hop?.dir).toBe('up');
    expect(run.state.queue).toEqual([]);
    const finish = tree!.root.find((n: ReactTestInstance) => (n.type as unknown) === 'Button' && n.props.children === 'Finish');
    const hop = run.state.hop;
    await act(async () => finish.props.onPress());
    run = await frame();
    expect(run.state.phase).toBe('stopped');
    expect(run.state.queue).toEqual([]);
    expect(run.state.hop).toBe(hop);
    expect(down).not.toHaveBeenCalled();
  });

  it('cuts the bell and the traffic off the moment the round ends', async () => {
    const hush = vi.fn(), onTone = Object.assign(vi.fn(), { hush });
    await mount({ level: 'endless', onTone });
    await frame();
    expect(hush).not.toHaveBeenCalled();
    const finish = tree!.root.find((n: ReactTestInstance) => (n.type as unknown) === 'Button' && n.props.children === 'Finish');
    await act(async () => finish.props.onPress());
    await frame();
    expect(hush.mock.calls).toEqual([[['crossing-tram-bell', 'crossing-tram-pass', 'crossing-car-pass']]]);
  });

  it('gives the surface the same props on every render, so a new row never touches the gesture', async () => {
    await mount();
    const first = surface();
    const run = await frame();
    // Hop forward until the HUD shows a new row.
    for (let i = 0; i < 120 && run.currentHud.row === 0; i++) {
      if (!run.state.hop) await act(async () => first.hop('up'));
      await frame();
    }
    expect(run.currentHud.row).toBeGreaterThan(0);
    expect(runtime.surface.length).toBeGreaterThan(1);
    for (const p of runtime.surface) for (const k of Object.keys(first) as (keyof CrossingSurfaceProps)[]) expect(p[k], k).toBe(first[k]);
  });

  it('keeps the top bar on screen: no "ROWS" on a phone or with larger text in a level, and the pills wrap', async () => {
    const word = () => byId('crossing-distance').findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text' && n.props.children === 'ROWS').length > 0;
    for (const [window, level, shown] of [
      [{ width: 390, height: 844, fontScale: 1 }, undefined, false],
      [{ width: 402, height: 874, fontScale: 1.12 }, undefined, false],
      [{ width: 744, height: 1133, fontScale: 1 }, undefined, true],
      [{ width: 390, height: 844, fontScale: 1 }, 'endless', true],
    ] as const) {
      runtime.window = window;
      await mount(level ? { level } : {});
      expect(word(), JSON.stringify(window)).toBe(shown);
      const bar = byId('crossing-distance').parent!;
      expect(bar.props.style.flexWrap).toBe('wrap');
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('shows the shell as the Lagoon Run picture, not an emoji', async () => {
    await mount();
    const shells = byId('crossing-shells');
    expect(shells.findAllByType('Shell' as never)).toHaveLength(1);
    expect(JSON.stringify(tree!.toJSON())).not.toContain('🐚');
  });
});

describe("Endless's BEST pill", () => {
  const pill = () => {
    const best = byId('crossing-best');
    return [best.props.accessibilityLabel, best.findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text').map((n) => n.props.children)];
  };

  it('shows the new best live once the Islander passes the saved one, while the mark on the ground stays at the saved row', async () => {
    await mount({ level: 'endless', bestRow: 3 });
    let run = await frame();
    expect(pill()).toEqual(['Your best is row 3', ['BEST', 3]]);
    // At the saved best: still the saved best.
    run.state = { ...run.state, row: 3, furthest: 3 };
    run = await frame();
    expect(run.currentHud.row).toBe(3);
    expect(pill()).toEqual(['Your best is row 3', ['BEST', 3]]);
    // Past it: the pill follows the row reached.
    run.state = { ...run.state, row: 5, furthest: 5 };
    run = await frame();
    expect(run.currentHud.row).toBe(5);
    expect(pill()).toEqual(['Your best is row 5', ['BEST', 5]]);
    // Hopping back does not lower it: the furthest row counts.
    run.state = { ...run.state, row: 4 };
    await frame();
    expect(pill()).toEqual(['Your best is row 5', ['BEST', 5]]);
    // One stage for the round, its mark at the saved best.
    expect(runtime.marks).toEqual([{ kind: 'best', row: 3 }]);
  });

  it('shows no pill for a name with no saved best, and none in a level', async () => {
    await mount({ level: 'endless', bestRow: null });
    let run = await frame();
    expect(tree!.root.findAll((n: ReactTestInstance) => n.props.testID === 'crossing-best')).toHaveLength(0);
    // Still none once that name has hopped forward: a first round has no best to show.
    run.state = { ...run.state, row: 4, furthest: 4 };
    run = await frame();
    expect(run.currentHud.row).toBe(4);
    expect(tree!.root.findAll((n: ReactTestInstance) => n.props.testID === 'crossing-best')).toHaveLength(0);
    await act(async () => tree!.unmount());
    await mount({ bestRow: 3 });
    expect(tree!.root.findAll((n: ReactTestInstance) => n.props.testID === 'crossing-best')).toHaveLength(0);
  });
});

describe('the frame meter on the Pause sheet', () => {
  const meterText = (level: Parameters<typeof CrossingPauseMeter>[0]['level']) => {
    let t: ReactTestRenderer | undefined;
    act(() => {
      t = create(<CrossingPauseMeter level={level} />);
    });
    const json = t!.toJSON();
    t!.unmount();
    return json ? JSON.stringify(json) : null;
  };

  it('shows for the six worlds, Number Lagoon and Endless', () => {
    for (const id of ['w1-3', 'w2-1', 'w3-4', 'w4-2', 'w5-7', 'w6-8', 'learn-2'] as const) expect(meterText(crossingLevel(id)!), id).not.toBeNull();
    expect(meterText('endless')).not.toBeNull();
  });

  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetCrossingTally();
    await mount({ level: 'endless' });
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(crossingTally()).toMatchObject({ slow: 0, screen: true });
    const before = crossingTally().frames;
    await play(10, 6);
    expect(crossingTally().slow).toBe(1);
    expect(crossingTally().frames).toBe(before + 10);
  });

  it('adds up over a restart and starts again on return to the map', async () => {
    await mount({ level: 'endless' });
    for (let i = 0; i < 5; i++) await frame();
    const first = crossingTally().frames;
    expect(first).toBeGreaterThan(0);
    // Play again: a new board for a new round; the tally carries on.
    await act(async () => tree!.unmount());
    await mount({ level: 'endless', seed: 1 });
    for (let i = 0; i < 5; i++) await frame();
    expect(crossingTally().frames).toBeGreaterThan(first);
    expect(meterText('endless')).toContain(describeTally(crossingTally()).text);
    // Back on the map (the game's onMap).
    resetCrossingTally();
    expect(crossingTally()).toEqual({ frames: 0, slow: 0, ms: 0 });
    expect(meterText('endless')).toContain('0 s measured');
  });
});

describe('at the largest text size', () => {
  // iPhone 15 at AX5 (text about 3.12x), under the shared header that overlays the arena.
  it.each([0, 62, 171])('starts the HUD below the measured header (%s pt) and caps its text', async (overlayTop) => {
    runtime.window = { width: 393, height: 852, fontScale: 3.12 };
    await mount({ level: crossingLevel('w2-2')!, overlayTop });
    expect(byId('crossing-hud').props.style.flat().find((x: { top?: number }) => x?.top !== undefined).top).toBeGreaterThanOrEqual(overlayTop + 4);
    // Every outermost text in the HUD is capped (text nested inside a capped text inherits its cap).
    const hudTexts = byId('crossing-hud').findAll((n: ReactTestInstance) => String(n.type) === 'Text' && String(n.parent?.type) !== 'Text');
    expect(hudTexts.length).toBeGreaterThan(0);
    for (const t of hudTexts) expect(t.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.5);
    const hint = byId('crossing-hint').findByType('Text' as never);
    expect(hint.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.5);
    // The hint's corner stays clear of the arrow cluster (10 + 3 buttons of 48 + 2 gaps of 4 = 162).
    const corner = [byId('crossing-hint').parent!.props.style].flat(Infinity).reduce((a: object, s: object) => ({ ...a, ...s }), {}) as { right?: number };
    expect(corner.right).toBeGreaterThanOrEqual(162);
  });
});
