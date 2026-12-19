/**
 * BB1.15 (issue #283): the 3D board plays its effects, sounds and haptics from the engine's own cues, as React
 * mounts it. The GL surface and the beach are stand-ins that record what the board asks of them; the match
 * and the effects are real. Covers the play entry passing the shared screen's sound player through under a test
 * switch of World 1 and Free Play, every cue reaching the player with the player's own haptic off, the
 * board's haptics under Reduce Motion, the drawn twist objects and effects, and the celebration freezing on
 * Pause and finishing at once on resume inside the save-once `onEnd` contract. All names here are made up.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';

const runtime = vi.hoisted(() => ({
  reduced: false,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frames: [] as BeachSceneFrame[],
  states: [] as BeachPlayState[],
  felt: [] as { kind: string; reduceMotion: boolean | undefined }[],
  clock: 0,
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/feel', () => ({ feel: (kind: string, o: { reduceMotion?: boolean } = {}) => { runtime.felt.push({ kind, reduceMotion: o.reduceMotion }); } }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    setAtmosphere() {}
    update(f: BeachSceneFrame) { runtime.frames.push(f); }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.states.push(s); return actual.beachScene(s, o); } };
});
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({ BeachSurface: () => null }));

const { BeachBoard3D } = await import('../src/arcade/games/beach-ball/play/Board');
const { beach3DBoard } = await import('../src/arcade/games/beach-ball/play/entry');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');
const { resetOpening } = await import('../src/arcade/games/beach-ball/play/opening');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { beachLevel } = await import('../src/arcade/games/beach-ball/engine');
const { beachTone, CUSHION, FANFARE, KNOCK, POP, SCORE } = await import('../src/arcade/games/beach-ball/play/sounds');
const { CONFETTI } = await import('../src/arcade/games/beach-ball/play/effects');

const FRAME = 1 / 60;
const W1 = beachLevel('w1-1');
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { reduced: false, gl: null, frames: [], states: [], felt: [], clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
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
async function mount(p: Props) {
  current = p;
  await act(async () => { tree = create(<BeachBoard3D {...base} {...p}/>); });
}
async function update(p: Props) {
  current = { ...current, ...p };
  await act(async () => tree!.update(<BeachBoard3D {...base} {...current}/>));
}
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? FRAME : 0));
  return runtime.frames[runtime.frames.length - 1];
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) await frame();
  return runtime.frames[runtime.frames.length - 1];
}
const state = () => runtime.states[runtime.states.length - 1];
const place = (over: Partial<BeachPlayState>) => Object.assign(state(), over);
const live = (x: number, y: number, vx: number, vy: number) => ballAt(x, y, vx, vy, 0, 260, 0, null);
const goalBall = (scorer: 0 | 1, x = 180) => ballAt(x, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
const kinds = (f: BeachSceneFrame) => (f.effects ?? []).map(e => e.kind);

describe('the play entry passes the shared sound player to the 3D board', () => {
  it('hands onTone through for World 1 and Free Play under a test switch, and draws no 3D board with the shipped empty switch', () => {
    const onTone = vi.fn();
    const props = (level: unknown) => ({
      level, seed: 4, helper: false, active: true, outfit: 'explorer', onResult: vi.fn(), onEnd: vi.fn(), onTone, onSay: () => false, debug: false, onPause: vi.fn(),
      width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Wren Atoll', 'Bibi'] }, scores: [],
    });
    const on = new Set(['w1', 'endless'] as const);
    type El = { props: { children: { props: Record<string, unknown> } } };
    for (const level of [W1, 'endless']) expect((beach3DBoard(props(level) as never, on) as unknown as El).props.children.props.onTone).toBe(onTone);
    expect(beach3DBoard(props(W1) as never)).toBeNull();
  });
});

describe('sounds and haptics from the engine\'s cues', () => {
  it('plays the drop-in pop, a paddle cushion, a wall knock and a point through the player with its haptic off, and feels each kind itself', async () => {
    const onTone = vi.fn();
    await mount({ onTone });
    await frames(1);
    expect(onTone.mock.calls).toEqual([[beachTone(POP), false]]);
    onTone.mockClear();
    place({ balls: [live(180, 495, 0, 400)] });
    await frames(0.1);
    expect(onTone.mock.calls).toEqual([[beachTone(CUSHION), false]]);
    expect(runtime.felt).toEqual([{ kind: 'tap', reduceMotion: false }]);
    onTone.mockClear();
    runtime.felt.length = 0;
    place({ balls: [live(40, 300, -300, 160)] });
    await frames(0.15);
    expect(onTone.mock.calls).toEqual([[beachTone(KNOCK), false]]);
    expect(runtime.felt).toEqual([{ kind: 'select', reduceMotion: false }]);
    onTone.mockClear();
    runtime.felt.length = 0;
    place({ balls: [goalBall(0)] });
    await frame();
    expect(onTone.mock.calls).toEqual([[beachTone(SCORE), false]]);
    expect(runtime.felt).toEqual([{ kind: 'success', reduceMotion: false }]);
  });

  it('passes Reduce Motion to every haptic, so the shared guard keeps it still', async () => {
    runtime.reduced = true;
    await mount({ onTone: vi.fn() });
    await frame();
    place({ balls: [live(180, 495, 0, 400)] });
    await frames(0.1);
    expect(runtime.felt).toEqual([{ kind: 'tap', reduceMotion: true }]);
  });

  it('plays nothing and feels nothing while paused', async () => {
    const onTone = vi.fn();
    await mount({ onTone });
    await frame();
    place({ balls: [live(180, 495, 0, 400)] });
    await update({ active: false });
    onTone.mockClear();
    await frames(0.3);
    expect(onTone).not.toHaveBeenCalled();
    expect(runtime.felt).toEqual([]);
  });
});

describe('the drawn beach', () => {
  it('draws the float ring from Tier 1 of Free Play where the engine has it, and the drop-in ring and splash from the engine\'s serve clock', async () => {
    await mount({ level: 'endless' });
    expect((await frame()).ring).toBeNull();
    expect(kinds(runtime.frames[runtime.frames.length - 1])).toContain('drop-ring');
    place({ points: [3, 0], balls: [goalBall(0, 200)] });
    const f = await frame();
    expect(state().tier).toBe(1);
    expect(f.ring).toEqual({ x: 180 });
    expect(f.effects!.find(e => e.kind === 'surf-splash')).toMatchObject({ x: 200, y: 0 });
  });

  it('celebrates for 1.60 s after onEnd fixes the result: confetti, a cheer, a fanfare; Pause freezes it and resume finishes it at once', async () => {
    const onEnd = vi.fn(), onResult = vi.fn(), onTone = vi.fn();
    await mount({ onEnd, onResult, onTone });
    await frame();
    place({ points: [4, 0], balls: [goalBall(0)] });
    let f = await frame();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    expect(onTone.mock.calls.map(c => c[0])).toEqual([beachTone(SCORE), beachTone(FANFARE)]);
    expect(kinds(f).filter(k => k === 'confetti')).toHaveLength(CONFETTI);
    expect(f.seats[0].celebrate?.kind).toBe('cheer');
    f = await frames(0.4);
    await update({ active: false });
    const held = await frame();
    for (let k = 0; k < 5; k++) expect(await frame()).toEqual(held);
    expect(onResult).not.toHaveBeenCalled();
    await update({ active: true });
    f = await frame();
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(kinds(f)).not.toContain('confetti');
    expect(f.seats[0].celebrate).toBeNull();
  });

  it('claps Player 2 kindly while Player 1 cheers in a two-player win', async () => {
    await mount({ mode: 'together', names: ['Wren Atoll', 'Juno Reef'], overlayTop: 0 });
    await frame();
    place({ points: [4, 0], balls: [goalBall(0)] });
    const f = await frame();
    expect([f.seats[0].celebrate?.kind, f.seats[1].celebrate?.kind]).toEqual(['cheer', 'clap']);
  });
});
