/**
 * The 3D Beach Ball board mounted the way the arcade mounts it, for the "every way to play" tests (BB1.22, issue
 * #290): through Beach Ball's own play entry under the test's switch of all eight worlds, on the web build's real
 * touch surface and keyboard. The GL surface and the beach are stand-ins that keep the last frame the board drew,
 * and the match is the real engine. Every way the app could reach the network is refused and recorded.
 *
 * A test file mocks each module itself, because mocks are lifted to the top of the file that names them, and takes
 * the stand-ins from here: `vi.mock('react-native', async () => (await import('./helpers/beach-mounted')).reactNative)`.
 */
import React, { Suspense } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { expect, vi } from 'vitest';
import type { GLFrame } from '../../src/arcade/kit3d/GLStage';
import type { ArcadeFixedResult } from '../../src/arcade/plays';
import type { ArcadeResult } from '../../src/arcade/types';
import type { BeachSceneFrame } from '../../src/arcade/games/beach-ball/three/frame';
import type { Mode, Seat } from '../../src/arcade/games/beach-ball/play/controls';
import type { BeachPlayState } from '../../src/arcade/games/beach-ball/play/engine';
import type { BeachFraming, Rect } from '../../src/arcade/games/beach-ball/play/framing';
import { drawnHosts, overlayTopOf } from './beach-hud';
import { ALL_3D, shownNames, type BeachRound } from './beach-rounds';

export const runtime = {
  os: 'web',
  reduced: false,
  readerOn: false,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frame: null as null | BeachSceneFrame,
  state: null as null | BeachPlayState,
  said: [] as string[],
  net: [] as string[],
  keys: {} as Record<string, ((e: unknown) => void)[]>,
  clock: 0,
};

export const reactNative = {
  View: 'View',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.readerOn),
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: (w: string) => { runtime.said.push(w); },
  },
};
export const constants = { default: { expoConfig: { extra: {} } } };
export const motion = { useReducedMotion: () => runtime.reduced };
export const ui = { Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' };
export const focus = { sendReaderTo: () => {} };
export const islander = { useActiveIslanderLook: () => ({ own: 'seat0' }) };
export const glStage = { GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } };
export const beachWorld = {
  BeachWorld: class {
    setAtmosphere() {}
    update(f: BeachSceneFrame) { runtime.frame = f; }
    render() {}
    dispose() {}
  },
};
type Scene = typeof import('../../src/arcade/games/beach-ball/play/scene');
/** This is the real scene builder, and it also keeps each state it drew. */
export const scene = (actual: Scene): Scene => ({
  ...actual,
  beachScene: (s, o) => { runtime.state = s; return actual.beachScene(s, o); },
});

let tree: ReactTestRenderer | undefined;
/** Call this before each test for a clean board, a clean keyboard, and no network. */
export function setUp() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'web', reduced: false, readerOn: false, gl: null, frame: null, state: null, said: [], net: [], keys: {}, clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => { (runtime.keys[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.keys[type] = (runtime.keys[type] ?? []).filter(k => k !== fn); },
  });
  const refuse = (what: string) => { runtime.net.push(what); throw new Error(`offline: ${what}`); };
  vi.stubGlobal('fetch', (url: unknown) => refuse(`fetch ${String(url)}`));
  vi.stubGlobal('XMLHttpRequest', class { open(_m: string, url: string) { refuse(`xhr ${url}`); } send() { refuse('xhr send'); } });
  vi.stubGlobal('WebSocket', class { constructor(url: string) { refuse(`websocket ${url}`); } });
  vi.stubGlobal('EventSource', class { constructor(url: string) { refuse(`eventsource ${url}`); } });
}
/** Call this after each test. Nothing in any round may have reached for the network. */
export async function tearDown() {
  await unmount();
  expect(runtime.net).toEqual([]);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}
export async function unmount() {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
}

export type Size = { readonly w: number; readonly h: number };
export type Mounted = {
  readonly round: BeachRound;
  readonly mode: Mode;
  readonly props: Record<string, unknown> & { width: number; height: number; overlayTop: number };
  readonly ends: ArcadeFixedResult[];
  readonly results: { result: ArcadeResult; helped?: boolean; winner?: Seat | null }[];
  pauses: number;
};
export let board: Mounted;

async function draw() {
  const { beach3DBoard } = await import('../../src/arcade/games/beach-ball/play/entry');
  const el = beach3DBoard(board.props as never, ALL_3D);
  if (!el) throw new Error(`${board.round.tag} has no 3D board under a switch with every world on`);
  const page = <Suspense fallback={null}>{el}</Suspense>;
  await act(async () => { if (tree) tree.update(page); else tree = create(page); });
}
/** This mounts a fresh round of this world at this size, and draws its first frame. */
export async function mount(round: BeachRound, mode: Mode, size: Size = { w: 390, h: 844 }, over: Record<string, unknown> = {}) {
  await unmount();
  runtime.gl = null;
  const ends: Mounted['ends'] = [], results: Mounted['results'] = [];
  const m: Mounted = {
    round, mode, ends, results, pauses: 0,
    props: {
      level: round.level, seed: 20, helper: false, active: true, outfit: 'sunhat', scores: [], debug: false,
      onEnd: (f: ArcadeFixedResult) => ends.push(f), onResult: (result: ArcadeResult, helped?: boolean, winner?: Seat | null) => results.push({ result, helped, winner }),
      onTone: () => {}, onSay: () => false, onPause: () => { m.pauses++; },
      family: { mode, strength: 'gentle', names: shownNames(mode) },
      width: size.w, height: size.h, overlayTop: overlayTopOf(mode, size.w, size.h), ...over,
    },
  };
  board = m;
  await draw();
  // The board itself loads on its first use, as it does in the app.
  await vi.waitFor(async () => { await act(async () => {}); if (!runtime.gl) throw new Error('the board is still loading'); }, { timeout: 60_000 });
  await frame();
}
/** This gives the board new props, as the shared screen does for a Pause sheet, a Helper switch or a turned device. */
export async function update(over: Record<string, unknown>) {
  Object.assign(board.props, over);
  await draw();
}
export const turnTo = ({ w, h }: Size) => update({ width: w, height: h, overlayTop: overlayTopOf(board.mode, w, h) });

/** This draws one frame of `dt` seconds, or of nothing while the board is paused. */
export async function frame(dt = 1 / 60) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? dt : 0));
}
export const state = () => runtime.state!;
/** This puts a state into the running match: the board's run reads the very object it last drew. */
export function place(s: Partial<BeachPlayState>) {
  Object.assign(state(), structuredClone(s));
}

export const hosts = () => drawnHosts(tree!.root, board.props.width, board.props.height);
export const all = (id: string) => hosts().filter(d => d.node.props.testID === id);
export const has = (id: string) => all(id).length > 0;
export const rectOf = (id: string): Rect => all(id)[0].rect;
export const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
export const words = (id: string) => text(all(id)[0].node);
/** This is the court as the last drawn frame frames it, from the size and the insets the beach itself was given. */
export async function framing(): Promise<BeachFraming> {
  const { beachFraming } = await import('../../src/arcade/games/beach-ball/play/framing');
  const f = runtime.frame!;
  return beachFraming(f.width, f.height, f.insets!, f.mode!);
}

/** This sends one pointer event to the web build's own touch surface, at a point on the screen. */
export async function pointer(type: 'Down' | 'Move' | 'Up', id: number, x: number, y: number) {
  const area = tree!.root.findAll(n => (n.type as unknown) === 'div' && n.props['data-testid'] === 'beach-touch')[0];
  const currentTarget = { getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} };
  await act(async () => { area.props[`onPointer${type}`]({ button: 0, pointerId: id, clientX: x, clientY: y, currentTarget, preventDefault() {} }); });
}
/** This sends a key to the web page, with nothing focused. */
export async function key(type: 'keydown' | 'keyup', code: string) {
  await act(async () => { for (const k of runtime.keys[type] ?? []) k({ code, repeat: false, target: null, preventDefault() {} }); });
}
