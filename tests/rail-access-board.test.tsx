/**
 * p1.09 Every way to play, World 1 and Endless (#218), as React mounts Rail Parade's 3D board. The GL
 * surface and the 3D stage are stand-ins that record what the board asks of them; the round is real.
 * Covers the "Show arrows" switch (hidden by default, Rail Parade's own setting), a screen reader
 * showing the pad without touching the setting, its four directions, what it hears, keys on the web,
 * World 1 and Endless finished by the honest bot's swipes sent through touch, the arrows, the
 * keyboard and the screen reader's actions (Reduce Motion on in some), iPad sizes turned mid-parade,
 * and no network in a round.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BotInput } from '../src/arcade/games/rail-parade/parade/bot';
import type { ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import type { RailFraming } from '../src/arcade/games/rail-parade/three/camera';
import type { ParadeSurfaceProps } from '../src/arcade/games/rail-parade/play/touchSurface';
import type { Direction } from '../src/arcade/games/grid/rules';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios' as 'ios' | 'web',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  state: null as null | ParadeState,
  arrows: [] as boolean[],
  framing: null as null | RailFraming,
  reduced: [] as boolean[],
  surface: [] as ParadeSurfaceProps[],
  keys: [] as ((e: unknown) => void)[],
  reader: false,
  readerListeners: [] as ((on: boolean) => void)[],
  said: [] as string[],
  settings: {} as Record<string, unknown>,
  written: [] as Record<string, unknown>[],
  reduceMotion: false,
  clock: 0,
}));
vi.mock('react-native', () => ({
  View: 'View',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
    addEventListener: (_: string, fn: (on: boolean) => void) => {
      runtime.readerListeners.push(fn);
      return { remove: () => (runtime.readerListeners = runtime.readerListeners.filter((f) => f !== fn)) };
    },
    announceForAccessibility: (words: string) => runtime.said.push(words),
  },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduceMotion }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'Pressable', ToggleRow: 'ToggleRow' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/state/Store', () => ({
  useStore: () => ({ save: { settings: runtime.settings }, settings: (next: Record<string, unknown>) => runtime.written.push(next) }),
}));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/rail-parade/play/scene', async () => {
  // The garden's real framing, so the room kept for the pad is the device's.
  const { railFraming } = await vi.importActual<typeof import('../src/arcade/games/rail-parade/three/camera')>('../src/arcade/games/rail-parade/three/camera');
  const { paradeView } = await vi.importActual<typeof import('../src/arcade/games/rail-parade/parade/engine')>('../src/arcade/games/rail-parade/parade/engine');
  return {
    ParadeStage: class {
      garden = { framing: null as null | RailFraming, sky: { timeOfDay: 'day', weather: 'clear' }, setAtmosphere() {} };
      update(s: ParadeState, _dt: number, w: number, h: number, reduced: boolean, _cheers: number, arrows: boolean) {
        runtime.state = s;
        runtime.arrows.push(arrows);
        runtime.reduced.push(reduced);
        const v = paradeView(s);
        this.garden.framing = runtime.framing = railFraming({ width: w, height: h, cols: v.cols, rows: v.rows, arrows, learning: v.learning });
      }
      render() {}
      dispose() {}
    },
  };
});
vi.mock('../src/arcade/games/rail-parade/play/Surface', () => ({
  ParadeSurface: (p: ParadeSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { ParadeBoard, framePoints } = await import('../src/arcade/games/rail-parade/play/Board');
const { RailPauseExtra } = await import('../src/arcade/games/rail-parade/play/PauseExtra');
const { LazyRailPauseExtra } = await import('../src/arcade/games/rail-parade/play/lazy');
const { CrossingPauseExtra } = await import('../src/arcade/games/crab-crossing/play/PauseExtra');
const { crossingLevel } = await import('../src/arcade/games/crab-crossing/crossing/levels');
const { paradeLevel, paradeServedSeed, ENDLESS_GARDEN } = await import('../src/arcade/games/rail-parade/parade/levels');
const { paradeIn, createParadeIn } = await import('../src/arcade/games/rail-parade/parade/engine');
const { botPlay } = await import('../src/arcade/games/rail-parade/parade/bot');
const { proveLevelRun } = await import('../src/arcade/games/rail-parade/parade/prove');
const { COUNT_MS } = await import('../src/arcade/games/rail-parade/parade/tuning');
const { surfaceAction } = await import('../src/arcade/games/rail-parade/play/touchSurface');
const { START_WORDS } = await import('../src/arcade/games/rail-parade/play/voice');
const { railLevel } = await import('../src/arcade/games/rail-parade/engine');
const choose = await import('../src/arcade/games/rail-parade/play/choose');
const { BOTTOM_REACH, SIDE_REACH } = await import('../src/arcade/games/rail-parade/three/camera');
const { PAD_HEIGHT, PAD_WIDTH } = await import('../src/arcade/games/rail-parade/play/Arrows');

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;
let size = { width: 390, height: 844 };
/** The screen's pixels per point: the GL surface reports its buffer in pixels, as a real device's does. */
let dpr = 3;
// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const served = choose.RAIL_3D as Set<string>, shipped = [...served];
const restoreRail = () => { served.clear(); for (const w of shipped) served.add(w); };
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  served.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, state: null, arrows: [], framing: null, reduced: [], surface: [], keys: [], reader: false, readerListeners: [], said: [], settings: {}, written: [], reduceMotion: false, clock: 0 });
  size = { width: 390, height: 844 };
  dpr = 3;
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  restoreRail();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof ParadeBoard>>;
let props: Props = {};
const board = () => <ParadeBoard level={W1} seed={0} helper={false} active outfit="island" onResult={() => {}} onTone={() => {}} {...size} {...props} />;
async function mount(p: Props = {}) {
  props = p;
  await act(async () => { tree = create(board()); });
}
async function update(p: Props = {}) {
  props = { ...props, ...p };
  await act(async () => tree!.update(board()));
}
/** One drawn frame of `dt` seconds (0 while paused, as the GL surface draws), its buffer in pixels. */
async function frame(dt = FRAME) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, size.width * dpr, size.height * dpr, gl.active ? dt : 0));
  return runtime.state!;
}
/** Frames until the round's clock reads `ms` exactly, at most a second apiece. */
async function playTo(ms: number) {
  if (!runtime.state) await frame(0);
  while (runtime.state!.time < ms) await frame(Math.min(1, (ms - runtime.state!.time) / 1000));
  expect(runtime.state!.time).toBe(ms);
}
const find = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const surface = () => runtime.surface[runtime.surface.length - 1];
const buttons = () => tree!.root.findAll((n: ReactTestInstance) => n.type === ('Button' as never));
/** A web page with a keyboard: the board's own keydown listener is kept here. */
function webPage() {
  runtime.os = 'web';
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => { if (type === 'keydown') runtime.keys.push(fn); },
    removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.keys = runtime.keys.filter((k) => k !== fn); },
  });
}
function key(code: string) {
  const e = { code, repeat: false, target: null, preventDefault: vi.fn() };
  for (const k of runtime.keys) k(e);
  return e;
}

/** Every way a child can turn the parade, each through the board's own handlers. */
type Way = 'touch' | 'arrows' | 'keys' | 'actions';
const DELTA: Record<Direction, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const WASD: Record<Direction, string> = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' };
const ARROW_KEYS: Record<Direction, string> = { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight' };
let finger = 0, presses = 0;
async function send(way: Way, d: Direction) {
  await act(async () => {
    if (way === 'touch') {
      const [dx, dy] = DELTA[d], id = ++finger;
      surface().down(id, 200, 400);
      surface().move(id, 200 + dx * 20, 400 + dy * 20);
      surface().up(id);
    } else if (way === 'arrows') {
      const [arrow] = find(`parade-arrow-${d}`);
      expect(arrow, `the ${d} arrow`).toBeDefined();
      arrow.props.onPressIn();
      arrow.props.onPress({ nativeEvent: { type: 'click', detail: 1 } });
    } else if (way === 'keys') {
      // WASD and the arrow keys, turn about.
      expect(key(presses++ % 2 ? ARROW_KEYS[d] : WASD[d]).preventDefault).toHaveBeenCalled();
    } else surfaceAction(d, surface());
  });
}
/** Ready the board for a way of playing: the pad switched on for the arrows, a web page for keys, a screen reader for actions. */
function ready(way: Way) {
  if (way === 'arrows') runtime.settings = { railArrows: true };
  if (way === 'keys') webPage();
  if (way === 'actions') runtime.reader = true;
}
/** The bot's swipes, each sent through `way` at the moment the bot made it, from `from` on, shifted by `shift` ms. */
async function playInputs(way: Way, inputs: readonly BotInput[], from = 0, shift = 0) {
  for (let i = from; i < inputs.length; i++) {
    await playTo(inputs[i][0] + shift);
    await send(way, inputs[i][1]);
  }
}
/** No request leaves the device: every way a page could reach the network fails the test. */
function offline() {
  const calls: string[] = [];
  const refuse = (what: string) => function (this: unknown, ...args: unknown[]) {
    calls.push(`${what} ${String(args[0])}`);
    throw new Error(`${what} in a round`);
  };
  vi.stubGlobal('fetch', vi.fn(refuse('fetch')));
  vi.stubGlobal('XMLHttpRequest', vi.fn(refuse('XMLHttpRequest')));
  vi.stubGlobal('WebSocket', vi.fn(refuse('WebSocket')));
  vi.stubGlobal('EventSource', vi.fn(refuse('EventSource')));
  return calls;
}

const levelProofs = new Map<string, BotInput[]>();
function levelInputs(id: 'w1-1' | 'w1-3' | 'w1-6' | 'w1-8') {
  if (!levelProofs.has(id)) {
    const level = paradeLevel(id)!, proof = proveLevelRun(level, paradeServedSeed(level, 0), false);
    expect(proof.ok, proof.reason).toBe(true);
    levelProofs.set(id, proof.inputs);
  }
  return levelProofs.get(id)!;
}
/** Endless: the bot's swipes to its eighth chick, and when it gets there. */
const ENDLESS_CHICKS = 8;
let endless: { inputs: BotInput[]; at: number } | null = null;
function endlessInputs() {
  if (!endless) {
    const seed = paradeServedSeed('endless', 0);
    const run = botPlay(paradeIn(ENDLESS_GARDEN, 'endless'), ENDLESS_GARDEN, createParadeIn(ENDLESS_GARDEN, 'endless', seed, false), { chicks: ENDLESS_CHICKS });
    expect(run.ok, run.reason).toBe(true);
    endless = { inputs: run.inputs, at: run.state.time };
  }
  return endless;
}

describe('the "Show arrows" switch', () => {
  it('hides the pad by default, even with Crab Crossing\'s arrows on or off, and swipes, keys and actions still turn', async () => {
    for (const settings of [{}, { crossingArrows: true }, { crossingArrows: false }]) {
      runtime.settings = settings;
      await mount();
      await frame();
      expect(find('parade-arrows'), JSON.stringify(settings)).toHaveLength(0);
      expect(runtime.arrows.at(-1)).toBe(false);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    await mount();
    await send('touch', 'up');
    expect((await frame()).phase).toBe('step');
  });

  it('shows the pad when switched on, framed clear of the garden, and its arrows start and turn the parade', async () => {
    runtime.settings = { railArrows: true };
    await mount();
    await frame();
    expect(find('parade-arrows')).toHaveLength(1);
    expect(runtime.arrows.at(-1)).toBe(true);
    const f = runtime.framing!;
    expect(f.pad).not.toBeNull();
    expect(f.board.y + f.board.h).toBeLessThanOrEqual(f.pad!.y);
    await send('arrows', 'up');
    expect((await frame()).phase).toBe('step');
    await send('arrows', 'right');
    expect((await frame()).queue).toEqual(['right']);
    // A screen reader's click on an arrow, with no press-in, turns once.
    const [left] = find('parade-arrow-left');
    expect(left.props.accessibilityLabel).toBe('Turn left');
    await act(async () => left.props.onPress({ nativeEvent: { type: 'click', detail: 0 } }));
    expect((await frame()).queue.length).toBeGreaterThan(0);
  });

  it('is a switch on the Pause sheet of a 3D level, off by default, saved as Rail Parade\'s own setting', async () => {
    (choose.RAIL_3D as Set<string>).add('w1');
    (choose.RAIL_3D as Set<string>).add('endless');
    let sheet!: ReactTestRenderer;
    await act(async () => { sheet = create(<RailPauseExtra level={W1} />); });
    const row = sheet.root.findByType('ToggleRow' as never);
    expect(row.props.label).toBe('Show arrows');
    expect(row.props.value).toBe(false);
    await act(async () => row.props.onChange(true));
    expect(runtime.written).toEqual([{ railArrows: true }]);
    runtime.settings = { railArrows: true };
    await act(async () => sheet.update(<RailPauseExtra level="endless" />));
    expect(sheet.root.findByType('ToggleRow' as never).props.value).toBe(true);
    // Crab Crossing's own arrows setting does not move it.
    runtime.settings = { crossingArrows: true };
    await act(async () => sheet.update(<RailPauseExtra level="endless" />));
    expect(sheet.root.findByType('ToggleRow' as never).props.value).toBe(false);
    await act(async () => sheet.unmount());
  });

  it('is what plays.tsx\'s lazy Pause piece draws once it loads, on a switched-on level only', async () => {
    (choose.RAIL_3D as Set<string>).add('w1');
    runtime.settings = { railArrows: true };
    let sheet!: ReactTestRenderer;
    await act(async () => { sheet = create(<LazyRailPauseExtra level={W1} />); });
    // The real piece arrives with its import, a moment after the sheet first draws.
    for (let i = 0; i < 20 && !sheet.root.findAll((n: ReactTestInstance) => n.type === ('ToggleRow' as never)).length; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const row = sheet.root.findByType('ToggleRow' as never);
    expect(row.props.label).toBe('Show arrows');
    expect(row.props.value).toBe(true);
    await act(async () => sheet.update(<LazyRailPauseExtra level={railLevel('w2-1')} />));
    expect(sheet.toJSON()).toBeNull();
    await act(async () => sheet.unmount());
  });

  it('shows nothing on a switched-off level\'s Pause sheet while World 1 and Endless are switched on', async () => {
    (choose.RAIL_3D as Set<string>).add('w1');
    (choose.RAIL_3D as Set<string>).add('endless');
    for (const settings of [{}, { railArrows: true }]) {
      runtime.settings = settings;
      let sheet!: ReactTestRenderer;
      await act(async () => { sheet = create(<RailPauseExtra level={railLevel('w2-1')} />); });
      expect(sheet.toJSON(), `w2-1 ${JSON.stringify(settings)}`).toBeNull();
      await act(async () => sheet.update(<RailPauseExtra level={railLevel('learn-1')} />));
      expect(sheet.toJSON(), `learn-1 ${JSON.stringify(settings)}`).toBeNull();
      // The switched-on world beside it still shows the switch.
      await act(async () => sheet.update(<RailPauseExtra level={railLevel('w1-1')} />));
      expect(sheet.root.findByType('ToggleRow' as never).props.label).toBe('Show arrows');
      await act(async () => sheet.unmount());
    }
  });

  it('leaves a switched-off level\'s Pause sheet as it was, and never changes Crab Crossing\'s default', async () => {
    let sheet!: ReactTestRenderer;
    await act(async () => { sheet = create(<RailPauseExtra level={railLevel('w1-1')} />); });
    expect(sheet.toJSON()).toBeNull();
    for (const settings of [{}, { railArrows: true }, { railArrows: false }]) {
      runtime.settings = settings;
      await act(async () => sheet.update(<CrossingPauseExtra level={crossingLevel('w1-1')!} />));
      expect(sheet.root.findByType('ToggleRow' as never).props.value, JSON.stringify(settings)).toBe(true);
    }
    await act(async () => sheet.unmount());
  });
});

describe('the pad, on a real screen\'s pixels', () => {
  type Box = { left: number; top: number; right: number; bottom: number };
  /** Where the pad really sits, in points, read from the board's own pad. */
  function padBox(): Box {
    const [pad] = find('parade-arrows');
    expect(pad, 'the arrow pad').toBeDefined();
    const style = Object.assign({}, ...(pad.props.style as object[])) as { bottom: number; right: number };
    const right = size.width - style.right, bottom = size.height - style.bottom;
    return { left: right - PAD_WIDTH, top: bottom - PAD_HEIGHT, right, bottom };
  }
  /** The garden as drawn, in points: its playable squares, then the fence down the sides and along the bottom. */
  function gardenBoxes(): { squares: Box; fence: Box } {
    const f = runtime.framing!, k = size.width / f.width, b = f.board;
    const squares = { left: b.x * k, top: b.y * k, right: (b.x + b.w) * k, bottom: (b.y + b.h) * k };
    const side = SIDE_REACH * f.cell * k, below = BOTTOM_REACH * f.cell * k;
    return { squares, fence: { left: squares.left - side, top: squares.top, right: squares.right + side, bottom: squares.bottom + below } };
  }
  const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  const SCREENS = [
    { name: 'iPad 10.9" portrait', width: 820, height: 1180, dpr: 2 },
    { name: 'iPad 10.9" landscape', width: 1180, height: 820, dpr: 2 },
    { name: 'iPad mini portrait', width: 744, height: 1133, dpr: 2 },
    { name: 'iPad mini landscape', width: 1133, height: 744, dpr: 2 },
    { name: 'compact phone portrait', width: 375, height: 812, dpr: 3 },
    { name: 'small phone portrait', width: 375, height: 667, dpr: 2 },
    { name: 'phone landscape', width: 844, height: 390, dpr: 3 },
  ];
  it.each(SCREENS)('keeps every playable square and the fence clear of the pad: $name at $dpr×', async (screen) => {
    runtime.settings = { railArrows: true };
    size = { width: screen.width, height: screen.height };
    dpr = screen.dpr;
    for (const level of [W1, 'endless' as const]) {
      await mount({ level });
      await frame();
      // The garden is framed in the board's points, not the buffer's pixels.
      expect(runtime.framing!.width).toBeCloseTo(screen.width, 6);
      expect(runtime.framing!.height).toBeCloseTo(screen.height, 6);
      const pad = padBox(), { squares, fence } = gardenBoxes(), what = `${screen.name} ${level === 'endless' ? 'Endless' : 'World 1'}`;
      expect(overlaps(squares, pad), `${what}: squares ${JSON.stringify(squares)} pad ${JSON.stringify(pad)}`).toBe(false);
      expect(overlaps(fence, pad), `${what}: fence ${JSON.stringify(fence)} pad ${JSON.stringify(pad)}`).toBe(false);
      // The whole fence is on screen.
      expect(fence.left).toBeGreaterThanOrEqual(0);
      expect(fence.right).toBeLessThanOrEqual(screen.width);
      expect(fence.bottom).toBeLessThanOrEqual(screen.height);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('frames a buffer that has not caught up with a turn yet by its own shape', () => {
    // An iPad turned to portrait, its buffer still landscape for a frame or two.
    expect(framePoints(1180 * 2, 820 * 2, 820, 1180)).toEqual({ width: 1180, height: 820 });
    expect(framePoints(375 * 3, 812 * 3, 375, 812)).toEqual({ width: 375, height: 812 });
    // Not yet measured: left as it is.
    expect(framePoints(780, 1688, 0, 0)).toEqual({ width: 780, height: 1688 });
  });
});

describe('with a screen reader', () => {
  it('shows the pad though the setting hides it, writes nothing, and hides it again when the reader stops', async () => {
    await mount();
    await frame();
    expect(find('parade-arrows')).toHaveLength(0);
    await act(async () => runtime.readerListeners.forEach((f) => f(true)));
    await frame();
    expect(find('parade-arrows')).toHaveLength(1);
    expect(runtime.arrows.at(-1)).toBe(true);
    expect(runtime.written).toEqual([]);
    expect(runtime.settings).toEqual({});
    await act(async () => runtime.readerListeners.forEach((f) => f(false)));
    await frame();
    expect(find('parade-arrows')).toHaveLength(0);
    expect(runtime.written).toEqual([]);
  });

  it('starts and turns the parade with the four directions on the garden', async () => {
    runtime.reader = true;
    await mount();
    await frame();
    // The parade waits facing right: straight back into Rilla is no start.
    await send('actions', 'left');
    expect((await frame()).phase).toBe('wait');
    await send('actions', 'up');
    let s = await frame();
    expect(s.phase).toBe('step');
    expect(s.direction).toBe('up');
    await send('actions', 'right');
    s = await frame();
    expect(s.queue).toEqual(['right']);
    await send('actions', 'down');
    s = await frame();
    expect(s.queue).toEqual(['right', 'down']);
  });

  it('hears how to start, the turn, and nothing while no screen reader is on', async () => {
    await mount();
    await frame();
    await send('touch', 'up');
    await frame();
    expect(runtime.said).toEqual([]);
    if (tree) await act(async () => tree!.unmount());
    runtime.reader = true;
    await mount();
    await frame();
    expect(runtime.said).toEqual([START_WORDS]);
    await send('actions', 'up');
    await frame();
    expect(runtime.said).toEqual([START_WORDS, 'Turning up.']);
    // The hearts have no live region: the announcement says them once, on every platform.
    for (const n of find('parade-hearts')) expect(n.props.accessibilityLiveRegion).toBeUndefined();
  });
});

describe('keys on the web', () => {
  it('start with WASD, turn with WASD and the arrow keys, and keep them from the page', async () => {
    webPage();
    await mount();
    expect(key('KeyW').preventDefault).toHaveBeenCalled();
    let s = await frame();
    expect(s.phase).toBe('step');
    expect(s.direction).toBe('up');
    key('KeyD');
    s = await frame();
    expect(s.queue).toEqual(['right']);
    await playTo(s.time + 400);
    key('KeyW');
    s = await frame();
    expect(s.queue).toEqual(['up']);
    await playTo(s.time + 400);
    key('ArrowLeft');
    s = await frame();
    expect(s.queue).toEqual(['left']);
    await playTo(s.time + 400);
    key('KeyS');
    expect((await frame()).queue.at(-1)).toBe('down');
  });
});

describe('World 1 and Endless, finished every way', () => {
  const WAYS: { way: Way; level: 'w1-1' | 'w1-3' | 'w1-6' | 'w1-8'; reduced: boolean }[] = [
    { way: 'touch', level: 'w1-3', reduced: false },
    { way: 'arrows', level: 'w1-6', reduced: true },
    { way: 'keys', level: 'w1-8', reduced: false },
    { way: 'actions', level: 'w1-1', reduced: true },
  ];

  it.each(WAYS)('$level by $way (Reduce Motion $reduced): the bot\'s swipes reach the nest with three stars, with no network', async ({ way, level, reduced }) => {
    const calls = offline();
    ready(way);
    runtime.reduceMotion = reduced;
    const onResult = vi.fn();
    await mount({ level: paradeLevel(level)!, onResult });
    await playInputs(way, levelInputs(level));
    for (let i = 0; i < 120 && !onResult.mock.calls.length; i++) await frame(0.05);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: true, outcome: 'cleared', stars: 3, detail: `${paradeLevel(level)!.target} chicks gathered · 0 bumps` }), false);
    expect(runtime.reduced.every((r) => r === reduced)).toBe(true);
    if (way === 'actions') {
      expect(runtime.said[0]).toBe(START_WORDS);
      expect(runtime.said.at(-1)).toBe(`You reached the nest with ${paradeLevel(level)!.target} chicks. 3 stars.`);
    }
    expect(calls).toEqual([]);
  });

  it.each(WAYS)('Endless by $way (Reduce Motion $reduced): the bot gathers eight chicks with no bump, then Finish', async ({ way, reduced }) => {
    const calls = offline();
    ready(way);
    runtime.reduceMotion = reduced;
    const onResult = vi.fn();
    await mount({ level: 'endless', onResult });
    const { inputs, at } = endlessInputs();
    await playInputs(way, inputs);
    await playTo(at);
    expect(runtime.state!.collected).toBe(ENDLESS_CHICKS);
    expect(runtime.state!.lives.hit).toBe(0);
    await act(async () => buttons()[0].props.onPress());
    await frame();
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: false, outcome: 'stopped', score: ENDLESS_CHICKS * 40, detail: `${ENDLESS_CHICKS} chicks gathered · 0 bumps` }), false);
    if (way === 'actions') expect(runtime.said.at(-1)).toBe(`Parade finished with ${ENDLESS_CHICKS} chicks.`);
    expect(calls).toEqual([]);
  });
});

describe('on an iPad, turned mid-parade', () => {
  /**
   * Plays the bot's round through `way` on a board of `from`, turns it to `to` mid-step after the
   * `turnAfter`th swipe, taps to go, and plays the rest shifted by the time held.
   */
  async function turned(o: { level: 'endless' | 'w1-6'; way: Way; from: { width: number; height: number }; to: { width: number; height: number }; turnAfter: number }) {
    const calls = offline();
    ready(o.way);
    size = o.from;
    dpr = 2;
    const onResult = vi.fn();
    await mount({ level: o.level === 'endless' ? 'endless' : paradeLevel(o.level)!, onResult });
    const { inputs } = o.level === 'endless' ? endlessInputs() : { inputs: levelInputs(o.level) };
    await playInputs(o.way, inputs.slice(0, o.turnAfter));
    // Mid-step, between two of the bot's swipes.
    await playTo(inputs[o.turnAfter - 1][0] + 120);
    expect(runtime.state!.phase).toBe('step');
    const heldAt = runtime.state!.time, before = runtime.state!;
    expect(runtime.framing!.width).toBe(o.from.width);
    size = o.to;
    await update({});
    let s = await frame();
    expect(s.hold?.stage).toBe('held');
    expect(s.body).toEqual(before.body);
    expect(find('parade-tap-to-go')).toHaveLength(1);
    expect(runtime.framing!.width).toBe(o.to.width);
    // The whole garden is on screen at the new size, clear of the pad when it shows.
    const f = runtime.framing!;
    expect(f.board.x).toBeGreaterThanOrEqual(0);
    expect(f.board.y).toBeGreaterThanOrEqual(0);
    expect(f.board.x + f.board.w).toBeLessThanOrEqual(f.width);
    expect(f.board.y + f.board.h).toBeLessThanOrEqual(f.height);
    if (f.pad) expect(f.width > f.height ? f.board.x + f.board.w <= f.pad.x : f.board.y + f.board.h <= f.pad.y).toBe(true);
    await frame(0.5);
    // Tap to go, the way this child plays: a tap, an arrow, Space, or the screen reader's activation.
    await act(async () => {
      if (o.way === 'touch') { surface().down(99, 50, 50); surface().up(99); }
      else if (o.way === 'arrows') find('parade-arrow-up')[0].props.onPressIn();
      else if (o.way === 'keys') key('Space');
      else surfaceAction('activate', surface());
    });
    // The next frame starts the count before its time moves.
    const tapped = runtime.state!.time;
    s = await frame(FRAME);
    expect(s.hold?.stage).toBe('count');
    const resumeAt = tapped + COUNT_MS;
    await playTo(resumeAt);
    expect(runtime.state!.hold).toBeNull();
    await playInputs(o.way, inputs, o.turnAfter, resumeAt - heldAt);
    expect(runtime.state!.lives.hit).toBe(0);
    expect(calls).toEqual([]);
    return { onResult, shift: resumeAt - heldAt };
  }

  it('World 1 on an iPad mini, portrait to landscape, with the arrows shown, keeps the round going to the nest', async () => {
    const level = paradeLevel('w1-6')!;
    const { onResult } = await turned({ level: 'w1-6', way: 'arrows', from: { width: 744, height: 1133 }, to: { width: 1133, height: 744 }, turnAfter: 4 });
    for (let i = 0; i < 120 && !onResult.mock.calls.length; i++) await frame(0.05);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: true, stars: 3, detail: `${level.target} chicks gathered · 0 bumps` }), false);
  });

  it('Endless on an iPad 10.9", landscape to portrait, by touch with Reduce Motion, gathers every chick it did unturned', async () => {
    runtime.reduceMotion = true;
    const { shift } = await turned({ level: 'endless', way: 'touch', from: { width: 1180, height: 820 }, to: { width: 820, height: 1180 }, turnAfter: 5 });
    await playTo(endlessInputs().at + shift);
    expect(runtime.state!.collected).toBe(ENDLESS_CHICKS);
  });
});

describe('#392 on the web, and under the Pause sheet', () => {
  /** The Pause sheet's "Show arrows" switch, turned to `on`, as the store saves it. */
  async function showArrows(on: boolean) {
    let sheet!: ReactTestRenderer;
    await act(async () => { sheet = create(<RailPauseExtra level={W1} />); });
    await act(async () => sheet.root.findByType('ToggleRow' as never).props.onChange(on));
    await act(async () => sheet.unmount());
    runtime.settings = { ...runtime.settings, ...runtime.written.at(-1) };
    await update();
    await frame();
  }

  it('hides the pad on the web by default, though React Native Web says a screen reader is on, and the switch turns it on and off', async () => {
    (choose.RAIL_3D as Set<string>).add('w1');
    webPage();
    // React Native Web 0.21 answers isScreenReaderEnabled() with true for every visitor.
    runtime.reader = true;
    await mount();
    await frame();
    expect(find('parade-arrows')).toHaveLength(0);
    expect(runtime.arrows.at(-1)).toBe(false);
    // Nothing listens for a screen reader on the web.
    expect(runtime.readerListeners).toEqual([]);
    await showArrows(true);
    expect(runtime.written).toEqual([{ railArrows: true }]);
    expect(find('parade-arrows')).toHaveLength(1);
    expect(runtime.arrows.at(-1)).toBe(true);
    await showArrows(false);
    expect(runtime.written).toEqual([{ railArrows: true }, { railArrows: false }]);
    expect(find('parade-arrows')).toHaveLength(0);
    expect(runtime.arrows.at(-1)).toBe(false);
    // The keys still play, and nothing is sent to the web's do-nothing announcement.
    key('ArrowUp');
    expect((await frame()).phase).toBe('step');
    expect(runtime.said).toEqual([]);
  });

  it('still shows the pad and speaks the round on native while a screen reader is on, and the switch can\'t hide it', async () => {
    runtime.reader = true;
    await mount();
    await frame();
    expect(find('parade-arrows')).toHaveLength(1);
    expect(runtime.arrows.at(-1)).toBe(true);
    expect(runtime.readerListeners).toHaveLength(1);
    await send('actions', 'up');
    expect((await frame()).phase).toBe('step');
    expect(runtime.said.length).toBeGreaterThan(0);
    runtime.settings = { railArrows: false };
    await update();
    await frame();
    expect(find('parade-arrows')).toHaveLength(1);
    expect(runtime.written).toEqual([]);
  });

  for (const os of ['ios', 'web'] as const) {
    it(`hides the whole board from screen readers while the Pause sheet is open, on ${os}`, async () => {
      if (os === 'web') webPage();
      runtime.settings = { railArrows: true };
      await mount();
      await frame();
      const boardView = () => find('parade-board')[0];
      const open = boardView().props;
      expect(open.accessibilityElementsHidden).toBe(false);
      expect(open.importantForAccessibility).toBe('auto');
      expect(open['aria-hidden']).toBeUndefined();
      expect(open.inert).toBeUndefined();
      // Never flattened away on Android, so hiding it never moves the GL surface to a new parent.
      expect(open.collapsable).toBe(false);
      expect(find('parade-arrows')).toHaveLength(1);
      // Pause: the screen makes the board inactive while its sheet is open.
      await update({ active: false });
      const paused = boardView().props;
      expect(paused.accessibilityElementsHidden).toBe(true);
      expect(paused.importantForAccessibility).toBe('no-hide-descendants');
      if (os === 'web') {
        expect(paused['aria-hidden']).toBe(true);
        expect(paused.inert).toBe(true);
      } else {
        expect(paused['aria-hidden']).toBeUndefined();
        expect(paused.inert).toBeUndefined();
      }
      // The surface, the HUD and the pad are all inside the hidden board.
      for (const id of ['parade-hud', 'parade-arrows']) {
        let n: ReactTestInstance | null = find(id)[0];
        while (n && n.props.testID !== 'parade-board') n = n.parent;
        expect(n, id).not.toBeNull();
      }
      // Resume: readable again.
      await update({ active: true });
      expect(boardView().props.accessibilityElementsHidden).toBe(false);
      expect(boardView().props.importantForAccessibility).toBe('auto');
      expect(boardView().props.inert).toBeUndefined();
    });
  }
});
