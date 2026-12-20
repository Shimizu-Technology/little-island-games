/**
 * CC1.15 (#263): every way to play the 3D Canoe Cargo through the real board (play/Board.tsx) as React
 * mounts it. The GL surface, the harbor and the touch surface are stand-ins that record what the board
 * asks of them; the round, its keys, its buttons and its words are real, on proved seeds.
 *
 * VoiceOver plays every Number Voyage level end to end with the play area's custom actions alone, and
 * hears the worlds and Free Play; touch and the web keyboard finish every world, Free Play and every
 * Number Voyage level; turning the device mid-fall freezes the hold as Pause does and changes no rule;
 * Helper, "Show buttons" and "Drag feel" switch on the Pause sheet mid-round; Reduce Motion plays the
 * same rules; and nothing reaches the network. Worlds are switched on with this test's own set,
 * never by changing the exported CARGO_3D.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import type { CargoAction } from '../src/arcade/games/canoe-cargo/play/voice';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Surface = { begin(): void; slide(c: number): void; pull(on: boolean): void; flick(): void; tap(): void; lift(): void; act?: (a: CargoAction) => void; active: boolean; feel?: number; cell: number; label: string };
type Key = { type: string; code: string; key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: null; preventDefault(): void };
const runtime = vi.hoisted(() => ({
  os: 'web',
  reader: false,
  reduced: false,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  run: null as null | CargoRun,
  views: [] as CargoView[],
  surface: null as null | Surface,
  listeners: new Map<string, Set<(e: Key) => void>>(),
  focus: [] as unknown[],
  said: [] as string[],
}));
vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: (words: string) => { runtime.said.push(words); },
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { runtime.focus.push(node); } }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun, view: CargoView) {
      runtime.run = run;
      runtime.views.push(view);
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: Surface) => {
    runtime.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));

const { CargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const { cargoDone, cargoResult, highWater, spawnRow } = await import('../src/arcade/games/canoe-cargo/cargo/engine');
const { planBundle, sightOf } = await import('../src/arcade/games/canoe-cargo/cargo/bot');
const { DARE_ROWS } = await import('../src/arcade/games/canoe-cargo/cargo/prove');
const { voyageSum } = await import('../src/arcade/games/canoe-cargo/cargo/pace');
const { COUNT_MS, SPAWN_COL } = await import('../src/arcade/games/canoe-cargo/cargo/tuning');
const { harborFraming } = await import('../src/arcade/games/canoe-cargo/three/view');
const { wakeable } = await import('../src/arcade/games/canoe-cargo/play/controller');
const { SETTLE_SECONDS, bundleWords } = await import('../src/arcade/games/canoe-cargo/play/voice');
const { TIDE_ROOM } = await import('../src/arcade/games/canoe-cargo/play/words');
const { holdOf } = await import('./helpers/cargo');

const ALL_ON = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const);
const level = (id: string) => cargo3DLevel(cargoLevel(id as never), ALL_ON)!;
const FRAME = 1 / 60;
const PHONE = { width: 390, height: 797 };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const CONTINUE_NODE = { native: 'continue' };
const SQUARE = 3;
const MAST = 4;

const net = { fetch: vi.fn(), xhr: vi.fn(), ws: vi.fn(), es: vi.fn() };
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'web', reader: false, reduced: false, gl: null, run: null, views: [], surface: null, listeners: new Map(), focus: [], said: [] });
  vi.stubGlobal('window', {
    addEventListener: (type: string, f: (e: Key) => void) => { if (!runtime.listeners.has(type)) runtime.listeners.set(type, new Set()); runtime.listeners.get(type)!.add(f); },
    removeEventListener: (type: string, f: (e: Key) => void) => runtime.listeners.get(type)?.delete(f),
  });
  // Offline: any way out to the network is recorded, and every test checks that none was used.
  for (const f of Object.values(net)) f.mockClear();
  vi.stubGlobal('fetch', net.fetch);
  vi.stubGlobal('XMLHttpRequest', net.xhr);
  vi.stubGlobal('WebSocket', net.ws);
  vi.stubGlobal('EventSource', net.es);
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  for (const [name, f] of Object.entries(net)) expect(f, name).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Props = React.ComponentProps<typeof CargoBoard3D>;
async function mount(over: Partial<Props> = {}) {
  const props: Props = { level: level('w1-1'), seed: 12345, helper: false, active: true, outfit: 'sunhat', best: null, onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(), onPause: vi.fn(), overlayTop: 48, ...PHONE, ...over };
  act(() => { tree = create(<CargoBoard3D {...props}/>, { createNodeMock: (el) => ((el.props as { testID?: string }).testID === 'cargo3d-continue' ? CONTINUE_NODE : null) }); });
  // The screen reader's state arrives a moment after mounting, as it does on a device.
  await act(async () => { await Promise.resolve(); });
  return {
    props,
    update: (next: Partial<Props>) => {
      Object.assign(props, next);
      act(() => tree!.update(<CargoBoard3D {...props}/>));
    },
  };
}
const frames = (n: number, dt = FRAME) => {
  for (let i = 0; i < n; i++) act(() => runtime.gl!.onFrame({} as never, 1, 1, dt));
};
const byId = (id: string): ReactTestInstance[] => tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const byType = (type: string): ReactTestInstance[] => tree!.root.findAll((n) => n.type === type);
const run = () => runtime.run!;
const surface = () => runtime.surface!;
function key(type: 'keydown' | 'keyup', code: string) {
  const chars: Record<string, string> = { Space: ' ', Enter: 'Enter', Escape: 'Escape', ShiftLeft: 'Shift' };
  const e: Key = { type, code, key: chars[code] ?? code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {} };
  act(() => { for (const f of [...(runtime.listeners.get(type) ?? [])]) f(e); });
}
const tapKey = (code: string) => { key('keydown', code); key('keyup', code); };
const pressContinue = () => act(() => byId('cargo3d-continue')[0].props.onPress());

type Way = 'keys' | 'touch' | 'voice';
/** The issue's keys, taken in turn so every one of them plays: arrows, X, H, C, Shift, Space and Enter. */
const KEYS = { rotate: ['ArrowUp', 'KeyX'], hold: ['KeyH', 'KeyC', 'ShiftLeft'], wake: ['Enter', 'Space'] } as const;
const used = new Set<string>();
let turnKey = 0;
/** One move, sent the way a child would: a key, a touch on the play area or the Deck card, or a VoiceOver custom action. */
function send(way: Way, a: 'left' | 'right' | 'rotate' | 'drop' | 'hold') {
  if (way === 'voice') {
    act(() => surface().act!(a));
    return;
  }
  if (way === 'keys') {
    const code = a === 'left' ? 'ArrowLeft' : a === 'right' ? 'ArrowRight' : a === 'drop' ? 'Space' : a === 'rotate' ? KEYS.rotate[turnKey++ % 2] : KEYS.hold[turnKey++ % 3];
    used.add(code);
    tapKey(code);
    return;
  }
  if (a === 'hold') {
    act(() => byType('DeckCard')[0].props.onPress());
    return;
  }
  act(() => {
    const s = surface();
    s.begin();
    if (a === 'left' || a === 'right') s.slide(a === 'left' ? -1 : 1);
    else if (a === 'rotate') s.tap();
    else s.flick();
    s.lift();
  });
}
/** Continue, the way each child would choose it: Enter or Space, a touch anywhere, or VoiceOver's activation of the focused button. */
function wake(way: Way) {
  if (way === 'keys') {
    const code = KEYS.wake[turnKey++ % 2];
    used.add(code);
    tapKey(code);
  } else if (way === 'touch') act(() => { surface().begin(); surface().lift(); });
  else pressContinue();
}

/**
 * Plays the round to its end (or until `until`), deciding each bundle as the planning bot does and
 * sending every move through `way`. In Number Voyage under VoiceOver it waits for the row totals to be
 * said before it lands each bundle, as a child listening would.
 */
function playOut(way: Way, o: { until?: () => boolean; listen?: boolean; limit?: number } = {}) {
  const l = run().level, dare = l === 'endless' ? undefined : DARE_ROWS[l.id as keyof typeof DARE_ROWS];
  for (let n = 0; n < (o.limit ?? 6000) && !cargoDone(run().state) && !o.until?.(); n++) {
    const s = run().state;
    if (wakeable(s)) {
      wake(way);
      continue;
    }
    if (s.pause === 'none' && s.phase === 'play') {
      const token = s.token;
      const plan = planBundle(sightOf(s), { rows: dare });
      for (const a of plan) {
        if (run().state.token !== token && a !== 'hold') break;
        if (a !== 'continue') send(way, a);
      }
      if (run().state.phase === 'play' && run().state.token === token) {
        if (o.listen) frames(Math.ceil(SETTLE_SECONDS / FRAME) + 1);
        send(way, 'drop');
      }
    }
    frames(1, 0.05);
  }
}
const expectCleared = (id: string) => {
  expect(run().state.phase, id).toBe('cleared');
  expect(cargoResult(run().state)!.stars, id).toBeGreaterThanOrEqual(1);
};
/** A hold full to row 2: the next lock fills it. */
function nearlyFull() {
  const r = run(), board = holdOf(...Array(12).fill('########.'));
  r.state = { ...r.state, board, high: true, piece: { ...r.state.piece, bundle: SQUARE, turn: 0 }, row: spawnRow({ bundle: SQUARE }), col: SPAWN_COL };
}

describe('VoiceOver plays Number Voyage end to end with the play area\'s custom actions alone', () => {
  it('offers Left, Right, Rotate, Drop and Hold on the play area with "Show buttons" off, and they move the bundle', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    await mount({ level: level('learn-1') });
    frames(1);
    expect(byId('cargo3d-buttons')).toEqual([]);
    const r = run(), col = r.state.col;
    act(() => surface().act!('right'));
    expect(r.state.col).toBe(col + 1);
    act(() => surface().act!('left'));
    expect(r.state.col).toBe(col);
    const turn = r.state.piece.turn;
    act(() => surface().act!('rotate'));
    expect(r.state.piece.turn).toBe((turn + 1) % 4);
    act(() => surface().act!('hold'));
    expect(r.state.held).not.toBeNull();
    const loads = r.state.loads;
    act(() => surface().act!('drop'));
    expect(r.state.loads).toBe(loads + 1);
  });

  it('finishes every Number Voyage level, hearing the sum, each bundle\'s value, its column, the live row totals, the Deck, clears, bonus canoes and the result', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    for (let n = 1; n <= 8; n++) {
      const l = level(`learn-${n}`);
      runtime.said = [];
      await mount({ level: l, seed: 1000 + n });
      frames(1);
      playOut('voice', { listen: true });
      expectCleared(l.id);
      const all = runtime.said.join(' | ');
      expect(all, l.id).toContain(`Make rows that add up to ${voyageSum(l.id)}.`);
      expect(all, l.id).toMatch(/parcels? of [123]\./);
      expect(all, l.id).toMatch(/Column \d of 9\./);
      expect(all, l.id).toMatch(/Row 1: \d+/);
      expect(all, l.id).toMatch(/canoes? sailed\./);
      expect(all, l.id).toMatch(/bonus for making \d+/);
      expect(runtime.said.at(-1), l.id).toMatch(/^Level cleared! \d stars?\./);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('says the Deck swap, then "Tide makes room!", moves to Continue, and plays on from its activation', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    await mount({ level: level('learn-5') });
    frames(1);
    const next = run().state.next[0];
    act(() => surface().act!('hold'));
    expect(runtime.said.at(-1)).toContain(`Now: ${bundleWords(next, true)}`);
    nearlyFull();
    runtime.focus = [];
    act(() => surface().act!('drop'));
    frames(60);
    expect(byId('cargo3d-continue-rescue')).toHaveLength(1);
    expect(runtime.said.join(' ')).toContain(`${TIDE_ROOM} The top rows washed away.`);
    expect(runtime.focus).toEqual([CONTINUE_NODE]);
    expect(byId('cargo3d-continue')[0].props.accessibilityLabel).toContain(TIDE_ROOM);
    // A custom action while it waits only wakes the round, as a touch does: it never lands the bundle.
    const loads = run().state.loads;
    act(() => surface().act!('drop'));
    expect(run().state.loads).toBe(loads);
    expect(byId('cargo3d-continue')).toEqual([]);
    expect(runtime.said.at(-1)).toContain(bundleWords(run().state.piece, true));
    playOut('voice');
    expect(run().state.phase).toBe('cleared');
  });
});

describe('VoiceOver in the six worlds and Free Play', () => {
  it('hears the bundle, its moves, the Deck, a Double Sail, high water, a Big Wave Rescue with hearts left, Continue in focus, and the result', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    for (const id of ['w1-3', 'w2-3', 'w3-3', 'w4-3', 'w5-3', 'w6-3', 'endless']) {
      runtime.said = [];
      runtime.focus = [];
      await mount({ level: id === 'endless' ? 'endless' : level(id) });
      frames(1);
      expect(runtime.said[0].startsWith(`${bundleWords(run().state.piece, false)} Column `), id).toBe(true);
      expect(runtime.said[0], id).toMatch(/Column \d of 9\.$/);
      runtime.said = [];
      act(() => surface().act!('right'));
      act(() => surface().act!('rotate'));
      frames(Math.ceil(SETTLE_SECONDS / FRAME) + 1);
      expect(runtime.said, id).toEqual([expect.stringMatching(/^Turned\. Column \d of 9\.$/)]);
      act(() => surface().act!('hold'));
      // Outside Number Voyage parcels carry no value, so the Deck names only the bundle.
      expect(runtime.said.at(-1), id).toMatch(/Deck holds the [^,]+\. Now: .+ Column \d of 9\./);
      expect(runtime.said.at(-1), id).not.toContain('parcels of');
      // Two rows at once: a mast over a two-row well.
      const r = run(), board = holdOf('########.', '########.');
      r.state = { ...r.state, board, high: highWater(board), piece: { ...r.state.piece, bundle: MAST, turn: 1 }, row: 0, col: 6, phase: 'play' };
      act(() => surface().act!('drop'));
      expect(runtime.said.at(-1), id).toMatch(/^Double Sail! 2 canoes sailed\./);
      frames(30);
      nearlyFull();
      // The cargo crosses the high-water line on this lock.
      run().state = { ...run().state, high: false };
      runtime.said = [];
      act(() => surface().act!('drop'));
      frames(60);
      const words = runtime.said.join(' ');
      expect(words, id).toContain('High water!');
      expect(words, id).toContain('Big Wave Rescue! The top rows washed away. 2 hearts left.');
      expect(runtime.focus, id).toEqual([CONTINUE_NODE]);
      expect(byId('cargo3d-continue')[0].props.accessibilityLabel, id).toBe('Continue. Big Wave Rescue! The top rows washed away. 2 hearts left.');
      pressContinue();
      expect(run().state.phase, id).toBe('play');
      // Two more full holds: the last heart, then the result.
      for (let i = 0; i < 2; i++) {
        if (wakeable(run().state)) pressContinue();
        nearlyFull();
        act(() => surface().act!('drop'));
        frames(90);
      }
      expect(runtime.said.join(' '), id).toContain('1 heart left.');
      expect(runtime.said.join(' '), id).toContain('Out of hearts.');
      expect(runtime.said.at(-1), id).toMatch(id === 'endless' ? /^Out of hearts\. Score \d+\./ : /^Out of hearts\. .* Try again!$/);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('moves to Continue after a paused timed round comes back, and Continue starts the 3, 2, 1 count', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    const { update } = await mount({ level: level('w3-5') });
    frames(20);
    update({ active: false });
    runtime.focus = [];
    update({ active: true });
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    expect(runtime.focus).toEqual([CONTINUE_NODE]);
    expect(byId('cargo3d-continue')[0].props.accessibilityLabel).toBe('Continue. Then 3, 2, 1.');
    pressContinue();
    expect(byId('cargo3d-count')).toHaveLength(1);
    // The count keeps its own polite live region, as the other 3D games' counts do; nothing else on the board has one.
    expect(byId('cargo3d-count')[0].props.accessibilityLiveRegion).toBe('polite');
    expect(tree!.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityLiveRegion && n.props.testID !== 'cargo3d-count')).toEqual([]);
  });

  // The web reports a screen reader for every visitor, so there the board takes none to be on.
  it.each([['ios', false], ['web', true]] as const)('says nothing while no screen reader is on (%s)', async (os, reader) => {
    Object.assign(runtime, { os, reader });
    await mount({ level: level('w2-2') });
    frames(1);
    send('voice', 'right');
    frames(40);
    send('voice', 'drop');
    frames(40);
    expect(runtime.said).toEqual([]);
  });
});

describe('touch and the web keyboard finish every world, Free Play and Number Voyage', () => {
  const TOUCH = ['w1-1', 'w2-4', 'w3-7', 'w4-2', 'w5-5', 'w6-8'];
  const KEYED = ['w1-8', 'w2-1', 'w3-3', 'w4-6', 'w5-2', 'w6-4'];
  it('finishes one level in every world by touch alone: slides, taps, flicks and the Deck card', async () => {
    for (const id of TOUCH) {
      await mount({ level: level(id), seed: 77 });
      frames(1);
      playOut('touch');
      expectCleared(id);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('finishes one level in every world from the keyboard alone, with every key the issue names', async () => {
    used.clear();
    for (const id of KEYED) {
      await mount({ level: level(id), seed: 78 });
      frames(1);
      playOut('keys');
      expectCleared(id);
      act(() => tree!.unmount());
      tree = undefined;
    }
    // Every playing key took a turn: the arrows, X, Space, and H, C and Shift for the Deck.
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyX', 'Space', 'KeyH', 'KeyC', 'ShiftLeft']) expect(used, code).toContain(code);
  });

  it('plays the soft drop on ArrowDown, P and Escape open Pause, and Space or Enter choose Continue without landing', async () => {
    const { props, update } = await mount({ level: level('w2-6') });
    frames(1);
    const row = run().state.row;
    key('keydown', 'ArrowDown');
    frames(10);
    key('keyup', 'ArrowDown');
    expect(run().state.row).toBeGreaterThan(row);
    for (const code of ['KeyP', 'Escape']) {
      tapKey(code);
      expect(props.onPause).toHaveBeenCalledTimes(code === 'KeyP' ? 1 : 2);
    }
    for (const code of ['Space', 'Enter']) {
      update({ active: false });
      update({ active: true });
      const loads = run().state.loads;
      tapKey(code);
      expect(run().state.loads, code).toBe(loads);
      expect(byId('cargo3d-count'), code).toHaveLength(1);
      frames(Math.ceil(COUNT_MS / 1000 / FRAME) + 2);
    }
  });

  it('plays Free Play past its first tide by touch and by keys, and Finish keeps the score', async () => {
    for (const way of ['touch', 'keys'] as const) {
      const onResult = vi.fn();
      await mount({ level: 'endless', seed: 90, onResult });
      frames(1);
      playOut(way, { until: () => run().state.lines >= 24 });
      expect(run().state.lines, way).toBeGreaterThanOrEqual(24);
      expect(run().state.tides, way).toBeGreaterThan(0);
      const score = run().state.score;
      act(() => byId('cargo3d-finish')[0].findByType('Button' as never).props.onPress());
      frames(80);
      expect(onResult, way).toHaveBeenCalledTimes(1);
      expect(onResult.mock.calls[0][0].score, way).toBe(score);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('finishes every Number Voyage level by touch and by keys', async () => {
    for (const way of ['touch', 'keys'] as const) {
      for (let n = 1; n <= 8; n++) {
        await mount({ level: level(`learn-${n}`), seed: 300 + n });
        frames(1);
        playOut(way);
        expectCleared(`${way} learn-${n}`);
        act(() => tree!.unmount());
        tree = undefined;
      }
    }
  });
});

/**
 * The rules' own state, without the pause fields a turn of the device is allowed to change, and without
 * `tick`, the round's millisecond counter, which also counts the 3, 2, 1 (the turn test checks it moves by
 * exactly COUNT_MS).
 */
const rules = (s: CargoRun['state']) => {
  const { pause: _pause, countdown: _countdown, tick: _tick, ...rest } = s;
  return rest;
};
/** A frame of a whole number of milliseconds (s). */
const STEP = 0.02;
const TURNS = [[{ width: 375, height: 667 }, { width: 667, height: 375 }], [{ width: 390, height: 844 }, { width: 844, height: 390 }], [{ width: 430, height: 932 }, { width: 932, height: 430 }], [{ width: 744, height: 1133 }, { width: 1133, height: 744 }], [{ width: 1133, height: 744 }, { width: 744, height: 1133 }], [{ width: 844, height: 390 }, { width: 390, height: 844 }]] as const;

describe('turning the device mid-fall', () => {
  /** A fixed script of touches by live frame: slides, taps and flicks. */
  function scripted(i: number) {
    if (i % 41 === 40) send('touch', 'drop');
    else if (i % 13 === 5) send('touch', i % 2 ? 'left' : 'right');
    else if (i % 17 === 8) send('touch', 'rotate');
  }
  /**
   * Plays `n` live frames of the script, turning the device at the first moment from live frame `turnAt` on
   * when a bundle is part way between two rows (if `turn` is given), and returns the rules after each live frame. Frames are a
   * whole 20 ms, so no part of a millisecond is carried between frames and a frozen frame drops none.
   */
  async function replay(o: { size: { width: number; height: number }; turn?: { width: number; height: number }; turnAt?: number; showButtons: boolean; level: Props['level'] }, n: number) {
    const { update } = await mount({ level: o.level, seed: 4242, showButtons: o.showButtons, ...o.size });
    frames(1, STEP);
    const out: unknown[] = [];
    let live = 0, turned = false;
    for (let guard = 0; live < n && guard < 5 * n && !cargoDone(run().state); guard++) {
      const now = run().state;
      if (o.turn && !turned && live >= o.turnAt! && now.pause === 'none' && now.phase === 'play' && now.clock > 0) {
        turned = true;
        const before = rules(now);
        update(o.turn);
        expect(run().state.pause).toBe('continue');
        expect(rules(run().state)).toEqual(before);
        frames(90, STEP);
        // Frozen: the hold, the timers and the bundle, exactly as Pause leaves them.
        expect(rules(run().state)).toEqual(before);
        // The harbor is framed for the new shape at once, with the touch cell to match.
        const f = harborFraming(o.turn.width, o.turn.height, NO_INSETS, 48, o.showButtons, o.level === 'endless' ? 'endless' : 'normal');
        expect(runtime.views.at(-1)).toMatchObject({ width: o.turn.width, height: o.turn.height, showButtons: o.showButtons });
        expect(surface().cell).toBe(f.cell);
        pressContinue();
        frames(COUNT_MS / 1000 / STEP, STEP);
        expect(run().state.pause).toBe('none');
        expect(rules(run().state)).toEqual(before);
        expect(run().state.tick).toBe(now.tick + COUNT_MS);
      }
      const s = run().state;
      if (s.pause === 'none' && s.phase !== 'wait') {
        scripted(live);
        frames(1, STEP);
        out.push(rules(run().state));
        live++;
      } else if (wakeable(s)) pressContinue();
      else frames(1, STEP);
    }
    if (o.turn) expect(turned).toBe(true);
    act(() => tree!.unmount());
    tree = undefined;
    return out;
  }

  it('freezes the hold, the timers and the bundle like Pause, and the replay with the turn matches the one without, frame for frame', async () => {
    for (const [from, to] of TURNS) {
      for (const showButtons of [false, true]) {
        for (const l of [level('w4-4'), 'endless' as const]) {
          const plain = await replay({ size: from, showButtons, level: l }, 260);
          const turned = await replay({ size: from, turn: to, turnAt: 130, showButtons, level: l }, 260);
          expect(turned, `${from.width}x${from.height} ${showButtons} ${l === 'endless' ? l : l.id}`).toEqual(plain);
        }
      }
    }
  });

  it('keeps every bit of a Number Voyage round when turned, with the sums moving between the band and the right dock', async () => {
    for (const [from, to] of TURNS) {
      for (const showButtons of [false, true]) {
        const { update } = await mount({ level: level('learn-4'), ...from, showButtons });
        frames(1, STEP);
        send('touch', 'right');
        const before = run().state;
        update(to);
        // Number Voyage has no clock to freeze, so it goes straight on, with nothing lost.
        expect(run().state).toEqual(before);
        expect(byId('cargo3d-continue')).toEqual([]);
        frames(1, STEP);
        expect(runtime.views.at(-1)).toMatchObject({ ...to, mode: 'number-voyage', showButtons });
        expect(byId('cargo3d-sum-target')).toHaveLength(to.width > to.height ? 1 : 0);
        act(() => tree!.unmount());
        tree = undefined;
      }
    }
  });
});

describe('Helper switched on the Pause sheet mid-round', () => {
  /** Pause, switch Helper, close the sheet and choose Continue through the 3, 2, 1 count. */
  function switchHelper(update: (p: Partial<Props>) => void, helper: boolean) {
    update({ active: false });
    update({ active: true, helper });
    if (byId('cargo3d-continue').length) pressContinue();
    frames(Math.ceil(COUNT_MS / 1000 / FRAME) + 2);
  }
  it('turns on and off mid-round in every world, Free Play and Number Voyage, and the round plays on to its end', async () => {
    for (const id of ['w1-5', 'w2-5', 'w3-5', 'w4-5', 'w5-5', 'w6-5', 'endless', 'learn-6']) {
      const { update } = await mount({ level: id === 'endless' ? 'endless' : level(id), seed: 51 });
      frames(30);
      switchHelper(update, true);
      expect(run().state.helper, id).toBe(true);
      expect(run().state.helped, id).toBe(true);
      if (id !== 'learn-6') expect(run().currentHud.max, id).toBe(5);
      else expect(run().hintCells, id).not.toBeNull();
      frames(30);
      switchHelper(update, false);
      expect(run().state.helper, id).toBe(false);
      expect(run().state.helped, id).toBe(true);
      if (id !== 'learn-6') expect(run().currentHud.max, id).toBe(3);
      else expect(run().hintCells, id).toBeNull();
      playOut('keys', { until: id === 'endless' ? () => run().state.lines >= 12 : undefined });
      if (id !== 'endless') expect(run().state.phase, id).toBe('cleared');
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('ends Free Play and a level kindly when Helper is turned off after three rescues were spent, keeping helped', async () => {
    for (const id of ['endless', 'w5-1']) {
      const onResult = vi.fn();
      const { update } = await mount({ level: id === 'endless' ? 'endless' : level(id), helper: true, onResult });
      frames(1);
      for (let i = 0; i < 3; i++) {
        if (wakeable(run().state)) pressContinue();
        nearlyFull();
        send('keys', 'drop');
        frames(60);
      }
      expect(run().state.rescues, id).toBe(3);
      expect(run().state.hearts, id).toBe(2);
      update({ active: false });
      update({ active: true, helper: false });
      frames(90);
      expect(cargoDone(run().state), id).toBe(true);
      expect(onResult, id).toHaveBeenCalledTimes(1);
      expect(onResult.mock.calls[0][1], id).toBe(true);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });
});

describe('"Show buttons" and "Drag feel" on the Pause sheet', () => {
  it('switch mid-round in levels, Free Play and Number Voyage, both ways up, and the round plays on', async () => {
    for (const l of [level('w2-2'), 'endless' as const, level('learn-2')]) {
      for (const size of [PHONE, { width: 844, height: 369 }]) {
        const { update } = await mount({ level: l, ...size });
        frames(10);
        for (const [showButtons, dragFeel, feel] of [[true, 'gentle', 0.8], [false, 'snappy', 1.25], [true, 'standard', 1], [false, undefined, 1]] as const) {
          update({ active: false });
          update({ active: true, showButtons, dragFeel });
          if (byId('cargo3d-continue').length) pressContinue();
          frames(Math.ceil(COUNT_MS / 1000 / FRAME) + 2);
          expect([0, 1, 2, 3, 4].flatMap((i) => byId(`cargo3d-button-${i}`))).toHaveLength(showButtons ? 5 : 0);
          expect(surface().feel).toBe(feel);
          expect(runtime.views.at(-1)).toMatchObject({ showButtons });
          // A slide by touch still moves the bundle a column.
          const col = run().state.col;
          if (run().state.phase === 'play') {
            send('touch', col > 2 ? 'left' : 'right');
            expect(run().state.col).not.toBe(col);
          }
        }
        act(() => tree!.unmount());
        tree = undefined;
      }
    }
  });
});

describe('Reduce Motion on the board', () => {
  it('plays exactly the same rules frame for frame, and the 3, 2, 1 count ticks in place', async () => {
    const states: unknown[][] = [];
    for (const reduced of [false, true]) {
      runtime.reduced = reduced;
      await mount({ level: level('w3-1'), seed: 9 });
      const seen: unknown[] = [];
      for (let i = 0; i < 400; i++) {
        if (i % 9 === 4) send('touch', i % 2 ? 'left' : 'right');
        if (i % 37 === 20) send('touch', 'drop');
        frames(1);
        seen.push(rules(run().state));
      }
      states.push(seen);
      act(() => tree!.unmount());
      tree = undefined;
    }
    expect(states[1]).toEqual(states[0]);
    runtime.reduced = true;
    const { update } = await mount({ level: level('w3-1') });
    frames(20);
    update({ active: false });
    update({ active: true });
    pressContinue();
    for (let i = 0; i < 8; i++) {
      frames(1, 0.04);
      expect(byId('cargo3d-count-number')[0].props.style).toBeUndefined();
    }
  });
});

describe('VoiceOver\'s custom moves while the round cannot take a move', () => {
  const MOVES = ['left', 'right', 'rotate', 'drop', 'hold'] as const;
  /** Sends every move through a handler the reader may still hold, and checks the round and the voice stay as they were. */
  function nothingChanges(stale: (a: CargoAction) => void, when: string) {
    const before = structuredClone(run().state), heard = runtime.said.length;
    for (const a of MOVES) act(() => stale(a));
    expect(run().state, when).toEqual(before);
    expect(runtime.said.length, when).toBe(heard);
  }

  it('offers none and changes nothing during Pause, the 3, 2, 1 count and the ending, and keeps them while Continue waits', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    const { update } = await mount({ level: level('w3-5') });
    frames(20);
    expect(surface().act).toBeTypeOf('function');
    const stale = surface().act!;

    update({ active: false });
    expect(surface().active).toBe(false);
    expect(surface().act).toBeUndefined();
    nothingChanges(stale, 'paused');

    // Back from the sheet, Continue waits, and a custom move there only wakes the round, as a touch does.
    update({ active: true });
    expect(byId('cargo3d-continue')).toHaveLength(1);
    expect(surface().act).toBeTypeOf('function');
    act(() => surface().act!('left'));
    expect(byId('cargo3d-count')).toHaveLength(1);
    expect(surface().active).toBe(true);
    expect(surface().act).toBeUndefined();
    nothingChanges(stale, 'counting');

    frames(Math.ceil(COUNT_MS / 1000 / FRAME) + 2);
    expect(surface().act).toBeTypeOf('function');
    playOut('voice', { until: () => run().currentHud.ending });
    frames(1);
    expect(run().currentHud.ending).toBe(true);
    expect(surface().active).toBe(false);
    expect(surface().act).toBeUndefined();
    nothingChanges(stale, 'ending');
  });
});
