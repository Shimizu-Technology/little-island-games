import React, { useEffect, useRef } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { crabConfig, crabHopHeight, crabLanes, crabLevel, crabPosition, crabResult, crabStep, crabTransition, createCrab, laneObjects, supported, validCrab } from '../src/arcade/games/crab-crossing/engine';
import { advanceCrabFrame, crabCrashVisible, crabInput, crabShape, createCrabRuntime } from '../src/arcade/games/crab-crossing/presentation';
import { crabAnchor, crabDepthOrder, drawCrabWorld } from '../src/arcade/games/crab-crossing/canvasDraw';
import { crabSwipe } from '../src/arcade/games/crab-crossing/touch';
import { emitCrabCues } from '../src/arcade/games/crab-crossing/audioCues';
import { CrabBoard } from '../src/arcade/games/crab-crossing/View';
import { CrabSurface } from '../src/arcade/games/crab-crossing/Input';
import { CrabSurface as NativeCrabSurface } from '../src/arcade/games/crab-crossing/Input.native';
import * as presentation from '../src/arcade/games/crab-crossing/presentation';
import { GameCanvas } from '../src/gamekit/GameCanvas';
import type { Draw2D } from '../src/gamekit/draw2d';
import type { CrabRuntime, CrabCue } from '../src/arcade/games/crab-crossing/presentation';
import { useCrabCues as useRuntimeCrabCues } from '../src/arcade/games/crab-crossing/audioRuntime';
import { AudioPreferences } from '../src/components/Audio';
import type { Settings } from '../src/state/validation';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const audio = vi.hoisted(() => ({
  players: [] as { source: unknown; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; seekTo: ReturnType<typeof vi.fn<() => Promise<void>>>; listeners: Set<(s: Record<string, unknown>) => void> }[],
  impact: vi.fn(() => Promise.resolve()),
}));
vi.mock('expo-audio', () => ({ createAudioPlayer: (source: unknown) => {
  const p = { source, play: vi.fn(), pause: vi.fn(), remove: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), listeners: new Set<(s: Record<string, unknown>) => void>(),
    addListener(_event: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
  };
  audio.players.push(p); return p;
} }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
vi.mock('expo-haptics', () => ({ impactAsync: audio.impact, ImpactFeedbackStyle: { Heavy: 'heavy' } }));

const probe = vi.hoisted(() => ({ frame: undefined as ((info: { timestamp: number; timeSincePreviousFrame: number }) => void) | undefined, runtime: undefined as { value: CrabRuntime } | undefined, reduced: false, nativeHandlers: {} as Record<string, (...args: unknown[]) => void>, frameActive: vi.fn() }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'android' } }));
vi.mock('react-native-reanimated', () => ({
  useSharedValue: (value: unknown) => {
    const shared = useRef({ value, modify(fn: (v: unknown) => unknown) { this.value = fn(this.value); } }).current;
    if (value && typeof value === 'object' && 'particles' in value) probe.runtime = shared as { value: CrabRuntime };
    return shared;
  },
  useFrameCallback: (fn: typeof probe.frame) => { probe.frame = fn; return useRef({ setActive: probe.frameActive }).current; },
  runOnJS: (fn: unknown) => fn, runOnUI: (fn: unknown) => fn,
}));
vi.mock('react-native-gesture-handler', () => ({ GestureDetector: 'GestureDetector', Gesture: { Manual: () => {
  const chain: object = new Proxy({}, { get: (_, key) => (...args: unknown[]) => {
    if (typeof args[0] === 'function') probe.nativeHandlers[String(key)] = args[0] as (...args: unknown[]) => void;
    return chain;
  } });
  return chain;
} } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => probe.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/LivesHud', () => ({ HeartsHud: 'HeartsHud' }));
let tree: ReactTestRenderer | undefined, nativeTree: ReactTestRenderer | undefined;
afterEach(async () => { if (nativeTree) await act(async () => nativeTree!.unmount()); nativeTree = undefined; probe.frameActive.mockClear(); if (tree) await act(async () => tree!.unmount()); tree = undefined; probe.runtime = undefined; probe.reduced = false; audio.players.length = 0; audio.impact.mockClear(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const start = () => createCrab(crabLevel('w1-1'), 120);
function advance(r: CrabRuntime, frames = 16, hz = 120) { for (let i = 0; i < frames; i++) advanceCrabFrame(r, 1 / hz); }
async function mount(initial = start(), active = true, onTone = vi.fn(), onResult = vi.fn()) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => { tree = create(<CrabBoard initial={initial} active={active} helper={initial.helper} outfit="sunhat" onTone={onTone} onResult={onResult} size={390} height={844} wide={false} debug={false}/>); });
  return { surface: tree!.root.findByType(CrabSurface).props, r: probe.runtime!, onTone, onResult };
}
async function frames(count: number) { await act(async () => { for (let i = 0; i < count; i++) probe.frame!({ timestamp: i * 1000 / 120, timeSincePreviousFrame: 1000 / 120 }); }); }

describe('Crab canvas input and lifecycle', () => {
  it('mounts one canvas, crouches immediately, releases to hop, and launches arrows on press-in', async () => {
    const { surface, r, onTone } = await mount();
    expect(tree!.root.findAllByType(GameCanvas)).toHaveLength(1);
    surface.down(1, 100, 300, 0);
    expect(r.value.state.hops).toBe(0); expect(crabShape(r.value)).toEqual({ x: 1.25, y: .65 });
    await act(async () => surface.release(1, false));
    expect(r.value.state.hops).toBe(1); expect(onTone).toHaveBeenCalledWith('crab-hop', true);
    const arrow = tree!.root.find(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Move left');
    expect(arrow.props.onPress).toBeUndefined();
    await act(async () => arrow.props.onPressIn());
    expect(r.value.state.queue).toEqual(['left']);
    await frames(32); expect(r.value.state.hops).toBe(2);
  });
  it('swipes before release, rejects a second finger, cancels without hopping, and clears a held crouch on pause', async () => {
    const { surface, r } = await mount();
    surface.down(1, 100, 300, 0); surface.down(2, 0, 0, 0);
    await act(async () => surface.drag(1, 112, 300, 60));
    expect(r.value.state.hop?.toX).toBe(5);
    await act(async () => surface.release(1, false)); expect(r.value.state.hops).toBe(1);
    surface.down(2, 100, 300, 100); surface.release(2, true); expect(r.value.pressed).toBe(false);
    surface.down(3, 100, 300, 200);
    await act(async () => tree!.update(<CrabBoard initial={start()} active={false} helper={false} outfit="island" onTone={vi.fn<(key: string, haptic?: boolean) => void>()} onResult={vi.fn()} size={390} height={844} wide={false} debug={false}/>));
    expect(r.value.pressed).toBe(false);
    const time = r.value.state.time; await frames(20); expect(r.value.state.time).toBe(time);
  });
  it('keeps helper changes reversible and waits for a held winning control to release', async () => {
    vi.useFakeTimers();
    const initial = { ...start(), y: 1, crossed: 1, score: 100, hops: 10 };
    const { r, onResult } = await mount(initial);
    const props = tree!.root.findByType(CrabBoard).props as React.ComponentProps<typeof CrabBoard>;
    await act(async () => tree!.update(<CrabBoard {...props} helper/>)); expect(r.value.state.helper).toBe(true);
    await act(async () => tree!.update(<CrabBoard {...props} helper={false}/>)); expect(r.value.state.helper).toBe(false);
    await act(async () => tree!.root.find(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Move forward').props.onPressIn());
    await frames(16); await act(async () => { await vi.advanceTimersByTimeAsync(400); }); expect(onResult).not.toHaveBeenCalled();
    await act(async () => tree!.root.find(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Move forward').props.onPressOut()); await act(async () => { await vi.advanceTimersByTimeAsync(310); });
    expect(onResult).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cleared: true }));
  });
});

describe('Crab physics, rules and feedback', () => {
  it('has a .6-unit parabolic apex that changes only screen Y, with a stationary ground anchor', () => {
    const s = crabTransition(start(), { type: 'hop', direction: 'up' });
    s.hop!.age = .06; const p = crabPosition(s);
    expect(crabHopHeight(s)).toBeCloseTo(.6); expect(p.y).toBeCloseTo(9.5);
    const ground = crabAnchor(p.x, p.y), airborne = crabAnchor(p.x, p.y, crabHopHeight(s));
    expect(airborne.x).toBe(ground.x); expect(ground.y - airborne.y).toBeCloseTo(.6);
    for (const t of [0, .12]) expect(crabHopHeight({ ...s, hop: { ...s.hop!, age: t } })).toBe(0);
  });
  it('preserves exact pure-engine stepping at 60/120 display Hz and caps long stalls', () => {
    const a = createCrabRuntime(start()), b = createCrabRuntime(start());
    crabInput(a, { type: 'hop', direction: 'up' }); crabInput(b, { type: 'hop', direction: 'up' });
    let pure = a.state;
    for (let i = 0; i < 120; i++) pure = crabStep(pure, { type: 'tick' }, 1 / 120);
    advance(a, 120); advance(b, 60, 60);
    expect(a.state).toEqual(pure); expect(b.state).toEqual(pure); expect(validCrab(a.state)).toBe(true);
    const before = a.state.time; advanceCrabFrame(a, 20); expect(a.state.time - before).toBeCloseTo(.05);
  });
  it('dips supported logs and emits independent expanding rings while water misses splash', () => {
    const s = start(), log = crabLanes(s).find(l => l.row === 4)!;
    const safe = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => supported(log, x, 0) && supported(log, x, .2))!;
    const land = createCrabRuntime({ ...s, x: safe, y: 5 }); crabInput(land, { type: 'hop', direction: 'up' }); advance(land);
    expect(land.state.bumps).toBe(0); expect(land.ripples.some(r => !r.splash && r.age < 1 && r.y === 4)).toBe(true);
    const gap = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => !supported(log, x, 0) && !supported(log, x, .2))!;
    const fall = createCrabRuntime({ ...s, x: gap, y: 5 }); crabInput(fall, { type: 'hop', direction: 'up' }); advance(fall);
    expect(fall.crash.splash).toBe(true); expect(fall.cues).toContainEqual({ key: 'crab-splash' });
    expect(fall.particles.particles.filter(p => p.life > 0)).toHaveLength(24);
    expect(fall.ripples.some(r => r.splash && r.age < 1)).toBe(true);
  });
  it('pancakes on traffic, freezes exactly 60ms, shakes and emits shell debris, with reduced-motion feedback still readable', () => {
    const s = start(), road = crabLanes(s).find(l => l.row === 8)!;
    const collision = { ...s, x: laneObjects(road, 0).find(x => x >= 0 && x <= 8)!, y: 8 };
    const r = createCrabRuntime(collision); advance(r, 1);
    expect(r.state.bumps).toBe(1); expect(r.cues).toContainEqual({ key: 'bonk' });
    expect(crabShape(r)).toEqual({ x: 1.45, y: .28 });
    expect(r.hitstop.remaining).toBeCloseTo(.06);
    const time = r.state.time; advanceCrabFrame(r, .03); advanceCrabFrame(r, .03); expect(r.state.time).toBe(time);
    advanceCrabFrame(r, .01); expect(r.state.time).toBeGreaterThan(time);
    expect(r.shake.x).not.toBe(0); expect(r.particles.particles.some(p => p.kind === 'debris' && p.life > 0)).toBe(true);
    const quiet = createCrabRuntime(collision); advanceCrabFrame(quiet, .01, true); advanceCrabFrame(quiet, .03, true);
    expect(quiet.shake.x).toBe(0); expect(quiet.particles.particles.every(p => p.life === 0)).toBe(true);
    expect(crabShape(quiet, true)).toEqual({ x: 1.45, y: .28 });
  });
  it('leaves learning traffic stationary, rejects wrong stones, and clears the full number line with original stars', () => {
    let s = createCrab(crabLevel('learn-1'), 120);
    const r = createCrabRuntime(s); advance(r, 120); expect(r.state.travel).toBe(0); expect(r.state.cursor).toBe(0);
    const wrong = crabTransition({ ...s, x: 7 }, { type: 'hop', direction: 'up' }); expect(wrong.cursor).toBe(0); expect(wrong.bumps).toBe(1);
    for (let row = 0; row < 10; row++) {
      s = crabTransition(s, { type: 'hop', direction: 'up' });
      for (let t = 0; t < 16; t++) s = crabStep(s, { type: 'tick' }, 1 / 120);
    }
    expect(s.cursor).toBe(9); expect(crabResult(s)).toMatchObject({ cleared: true, stars: 3 }); expect(validCrab(s)).toBe(true);
    expect(crabConfig(s).numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('keeps endless finish and helper hearts, and emits rising progress cues without breaking plain spies', () => {
    const r = createCrabRuntime(createCrab('endless', 120, true));
    expect(r.state.lives.hearts).toBe(5); crabInput(r, { type: 'finish' }); expect(crabResult(r.state)?.outcome).toBe('stopped');
    const plain = vi.fn(), rich = Object.assign(vi.fn(), { play: vi.fn() });
    const cues = [{ key: 'crab-hop' }, { key: 'crab-hop', combo: 3 }, { key: 'crab-goal' }];
    emitCrabCues(plain, cues); expect(plain.mock.calls).toEqual([['crab-hop', true], ['crab-goal', true]]);
    emitCrabCues(rich, cues); expect(rich.play).toHaveBeenCalledWith('crab-hop', { combo: 3, haptic: false });
  });
  it('accepts short fast flicks and 12pt directional swipes but ignores jitter', () => {
    expect(crabSwipe(11, 1, 100)).toBeNull(); expect(crabSwipe(3, 0, 1)).toBeNull();
    expect(crabSwipe(6, 1, 8)).toBe('right'); expect(crabSwipe(0, -12, 100)).toBe('up');
    expect(crabSwipe(-12, 2, 100)).toBe('left'); expect(crabSwipe(1, 12, 100)).toBe('down');
  });
});

let runtimeCues: (cues: CrabCue[]) => void;
const audioTone = vi.fn<(key: string, haptic?: boolean) => void>();
function AudioHarness({ active = true, reduced = false, prefs = {} }: { active?: boolean; reduced?: boolean; prefs?: Partial<Settings> & { epoch?: number } }) {
  return <AudioPreferences.Provider value={prefs}><AudioConsumer active={active} reduced={reduced}/></AudioPreferences.Provider>;
}
function AudioConsumer({ active, reduced }: { active: boolean; reduced: boolean }) {
  const cues = useRuntimeCrabCues(audioTone, active, reduced);
  useEffect(() => { runtimeCues = cues; }, [cues]);
  return null;
}
const flushAudio = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('R1 native draw and input regressions', () => {
  it('culls viewport rows/spans, reuses all geometry/actor buffers, and emits no flat side quads', () => {
    const budgets: { viewport: number[]; level: string; calls: number; polygons: number; rows: number }[] = [];
    for (const [w, h] of [[390, 844], [1024, 768]]) for (const id of ['w1-1', 'w6-1', 'learn-1'] as const) {
      const r = createCrabRuntime(createCrab(crabLevel(id), 120)), scene = r.scene;
      const actors = scene.actors, members = new Set(actors), points = scene.points, anchors = scene.anchors, lanes = scene.lanes;
      let calls = 0, polygons = 0;
      const arrays = new Set<unknown>();
      const ctx = new Proxy({}, { get: (_, key) => (...args: unknown[]) => {
        calls++;
        if (key === 'fillPolygon') {
          polygons++; arrays.add(args[0]);
          const p = args[0] as { x: number; y: number }[];
          let area = 0;
          for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; area += p[i].x * q.y - q.x * p[i].y; }
          expect(Math.abs(area)).toBeGreaterThan(1e-8);
        }
        if (key === 'fillText') expect(Number(args[3])).toBeGreaterThanOrEqual(8);
      } }) as Draw2D;
      drawCrabWorld(ctx, w, h, r, false, 'island');
      budgets.push({ viewport: [w, h], level: id, calls, polygons, rows: scene.rowsDrawn });
      expect(calls).toBeLessThan(1000); expect(polygons).toBeLessThan(280); expect(scene.rowsDrawn).toBeLessThan(30);
      for (const cameraY of [2, 5, 9.99, 10.01]) {
        r.camera.y = cameraY; r.state.travel += .08;
        drawCrabWorld(ctx, w, h, r, false, 'island');
        expect(scene.actors).toBe(actors); expect(scene.points).toBe(points); expect(scene.anchors).toBe(anchors); expect(scene.lanes).toBe(lanes);
        expect(scene.actors.every(a => members.has(a))).toBe(true);
      }
      expect(arrays.size).toBe(1); expect(arrays.has(points)).toBe(true);
    }
    expect(budgets).toHaveLength(6);
  });
  it.each([false, true])('holds crash camera and pancake through the actual nonfatal respawn (reduced %s)', reduced => {
    const s = start(), road = crabLanes(s).find(l => l.row === 8)!;
    const x = laneObjects(road, 0).find(x => x >= 0 && x <= 8)!;
    const r = createCrabRuntime({ ...s, x, y: 8 });
    const camera = { x: r.camera.x, y: r.camera.y };
    advanceCrabFrame(r, .01, reduced); expect(r.state.lives.hearts).toBe(2);
    for (let i = 0; i < 30; i++) {
      expect(crabCrashVisible(r)).toBe(true); expect(crabShape(r, reduced)).toEqual({ x: 1.45, y: .28 });
      expect(r.camera).toMatchObject(camera); advanceCrabFrame(r, .01, reduced);
    }
    while (r.state.respawn > 0) advanceCrabFrame(r, .01, reduced);
    expect(crabCrashVisible(r)).toBe(false); expect(crabShape(r, reduced).y).toBeGreaterThan(.9);
    if (reduced) expect(r.camera.y).toBe(10);
    else { expect(r.camera.y).toBeGreaterThan(8); expect(r.camera.y).toBeLessThan(10); }
  });
  it('never un-pancakes or teleports a fatal hit, including the 320ms handoff and settled clock', async () => {
    vi.useFakeTimers();
    const s = start(), road = crabLanes(s).find(l => l.row === 8)!;
    const x = laneObjects(road, 0).find(x => x >= 0 && x <= 8)!;
    const { r, onResult } = await mount({ ...s, x, y: 8, lives: { ...s.lives, hearts: 1 } });
    await frames(2); expect(r.value.state.phase).toBe('rest');
    const camera = { ...r.value.camera };
    await frames(38);
    expect(r.value.camera).toEqual(camera); expect(crabShape(r.value)).toEqual({ x: 1.45, y: .28 });
    expect(crabCrashVisible(r.value)).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(321); }); expect(onResult).toHaveBeenCalledOnce();
    await frames(70); expect(probe.frameActive).toHaveBeenLastCalledWith(false);
    expect(tree!.root.findByType(GameCanvas).props.active).toBe(false);
    const clock = r.value.clock; await frames(20); expect(r.value.clock).toBe(clock);
    expect(r.value.camera).toEqual(camera); expect(crabShape(r.value)).toEqual({ x: 1.45, y: .28 });
  });
  it('gates a held desktop-style swipe win until pointer release/cancel, even after settling', async () => {
    vi.useFakeTimers();
    const { surface, r, onResult } = await mount({ ...start(), y: 1, crossed: 1, score: 100, hops: 10 });
    await act(async () => { surface.down(12, 100, 100, 0); surface.drag(12, 100, 88, 50); });
    expect(tree!.root.find(n => String(n.type) === 'View' && n.props.testID === 'crab-world').props.onTouchCancel).toBeUndefined();
    await frames(120); expect(r.value.state.phase).toBe('cleared');
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); expect(onResult).not.toHaveBeenCalled();
    expect(probe.frameActive).toHaveBeenLastCalledWith(false);
    await act(async () => surface.release(-1, true));
    await act(async () => { await vi.advanceTimersByTimeAsync(301); }); expect(onResult).toHaveBeenCalledOnce();
  });
  it('uses every changed native touch, including the tracked finger after an unrelated touch', async () => {
    const { surface, r } = await mount();
    await act(async () => { nativeTree = create(<NativeCrabSurface {...surface as React.ComponentProps<typeof NativeCrabSurface>}/>); });
    const manager = { begin: vi.fn(), activate: vi.fn(), end: vi.fn(), fail: vi.fn() };
    const finger = (id: number, x: number) => ({ id, absoluteX: x, absoluteY: 100 });
    await act(async () => probe.nativeHandlers.onTouchesDown({ allTouches: [finger(3, 100)], changedTouches: [finger(3, 100)] }, manager));
    await act(async () => probe.nativeHandlers.onTouchesMove({ changedTouches: [finger(7, 300), finger(3, 120)] }, manager));
    expect(r.value.state.hop?.toX).toBe(5);
    await act(async () => probe.nativeHandlers.onTouchesUp({ changedTouches: [finger(7, 300), finger(3, 120)] }, manager));
    expect(r.value.pressed).toBe(false); expect(r.value.state.hops).toBe(1);
    await act(async () => probe.nativeHandlers.onTouchesDown({ allTouches: [finger(4, 100)], changedTouches: [finger(4, 100)] }, manager));
    await act(async () => probe.nativeHandlers.onTouchesCancelled({ changedTouches: [finger(7, 300), finger(4, 100)] }, manager));
    expect(r.value.pressed).toBe(false); expect(manager.fail).toHaveBeenCalled();
  });
  it('initializes round scratch once across HUD renders and uses one monotonic render tick', async () => {
    const factory = vi.spyOn(presentation, 'createCrabRuntime');
    try {
      await mount(); const props = tree!.root.findByType(CrabBoard).props as React.ComponentProps<typeof CrabBoard>;
      const tick = tree!.root.findByType(GameCanvas).props.frameTick;
      let before = tick.value;
      const surface = tree!.root.findByType(CrabSurface).props;
      await act(async () => surface.down(1, 100, 100, 0)); expect(tick.value).toBe(before + 1); before = tick.value;
      await frames(1); expect(tick.value).toBe(before + 1); before = tick.value;
      await act(async () => surface.release(1, true)); expect(tick.value).toBe(before + 1);
      await act(async () => tree!.update(<CrabBoard {...props} helper/>));
      expect(factory).toHaveBeenCalledOnce();
    } finally { factory.mockRestore(); }
  });
});

describe('Crab local bonk audio ownership', () => {
  it('overlaps two bonks, releases listeners/players on unmount, and ignores late cue callbacks', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => { tree = create(<AudioHarness/>); });
    expect(audio.players).toHaveLength(2);
    expect(audio.players.every(p => String(p.source).endsWith('/assets/arcade/kit/bonk.wav'))).toBe(true);
    const cue = runtimeCues;
    cue([{ key: 'bonk' }, { key: 'bonk' }, { key: 'bonk' }]);
    audio.players.forEach(p => expect(p.play).toHaveBeenCalledOnce()); // Third attack queues.
    expect(audio.impact).toHaveBeenLastCalledWith('heavy');
    const players = [...audio.players];
    await act(async () => { tree!.unmount(); }); tree = undefined;
    for (const p of players) { expect(p.pause).toHaveBeenCalledOnce(); expect(p.remove).toHaveBeenCalledOnce(); expect(p.listeners.size).toBe(0); }
    const count = audioTone.mock.calls.length;
    cue([{ key: 'bonk' }]); await flushAudio(); expect(audioTone).toHaveBeenCalledTimes(count);
    players.forEach(p => expect(p.play).toHaveBeenCalledOnce());
  });
  it.each([{ active: false }, { prefs: { sound: false } }, { prefs: { effects: false } }])('disposes on disable %j, cancels pending rewind attacks and creates fresh voices on resume', async disabled => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => { tree = create(<AudioHarness/>); });
    const players = [...audio.players], cue = runtimeCues;
    let finishSeek!: () => void;
    players[0].seekTo.mockImplementationOnce(() => new Promise<void>(resolve => { finishSeek = resolve; }));
    cue([{ key: 'bonk' }, { key: 'bonk' }, { key: 'bonk' }]);
    for (const fn of players[0].listeners) fn({ didJustFinish: true });
    await act(async () => { tree!.update(<AudioHarness {...disabled}/>); });
    for (const p of players) { expect(p.pause).toHaveBeenCalled(); expect(p.remove).toHaveBeenCalledOnce(); expect(p.listeners.size).toBe(0); }
    finishSeek(); await flushAudio(); cue([{ key: 'bonk' }]);
    players.forEach(p => expect(p.play).toHaveBeenCalledOnce());
    await act(async () => { tree!.update(<AudioHarness/>); });
    expect(audio.players).toHaveLength(4);
    runtimeCues([{ key: 'bonk' }]); expect(audio.players[2].play).toHaveBeenCalledOnce();
  });
  it('allocates no players while initially disabled and suppresses Taptic with Reduce Motion while retaining audio', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const disabled of [{ active: false }, { prefs: { sound: false } }, { prefs: { effects: false } }]) {
      await act(async () => { tree = create(<AudioHarness {...disabled}/>); });
      runtimeCues([{ key: 'bonk' }]); expect(audio.players).toHaveLength(0); expect(audio.impact).not.toHaveBeenCalled();
      await act(async () => { tree!.unmount(); }); tree = undefined;
    }
    await act(async () => { tree = create(<AudioHarness reduced/>); });
    const cue = runtimeCues; cue([{ key: 'bonk' }]);
    expect(audio.players[0].play).toHaveBeenCalledOnce(); expect(audio.impact).not.toHaveBeenCalled();
    await act(async () => { tree!.update(<AudioHarness reduced={false}/>); });
    cue([{ key: 'bonk' }]); expect(audio.impact).toHaveBeenCalledExactlyOnceWith('heavy');
    await act(async () => { tree!.update(<AudioHarness prefs={{ epoch: 2 }}/>); });
    expect(audio.players).toHaveLength(4); audio.players.slice(0, 2).forEach(p => expect(p.remove).toHaveBeenCalledOnce());
  });
});

describe('Crab world drawing', () => {
  it('orders rows back to front and draws valid geometry, stone numbers and balanced transforms at both sizes', () => {
    const order = [{ x: 4, y: 8 }, { x: 3, y: 7 }, { x: 2, y: 7 }].sort(crabDepthOrder);
    expect(order.map(a => a.x)).toEqual([2, 3, 4]);
    for (const [w, h] of [[390, 844], [1024, 768]]) {
      let depth = 0;
      const text: string[] = [];
      const ctx = new Proxy({}, { get: (_, name) => (...args: unknown[]) => {
        if (name === 'save') depth++; if (name === 'restore') depth--;
        expect(depth).toBeGreaterThanOrEqual(0);
        for (const arg of args) if (typeof arg === 'number') expect(Number.isFinite(arg)).toBe(true);
        if (name === 'fillText') text.push(String(args[0]));
      } }) as Draw2D;
      drawCrabWorld(ctx, w, h, createCrabRuntime(start()), false, 'island'); expect(depth).toBe(0);
      drawCrabWorld(ctx, w, h, createCrabRuntime(createCrab(crabLevel('learn-1'), 120)), false, 'explorer');
      expect(depth).toBe(0); for (let i = 1; i <= 9; i++) expect(text).toContain(String(i));
    }
  });
  it('uses native manual gestures and the shared GPU canvas, without the old JS loop or ground-wrapped actors', () => {
    const view = readFileSync('src/arcade/games/crab-crossing/View.tsx', 'utf8');
    expect(view).not.toMatch(/useArcadeLoop|PanResponder|crabGroundTransform|setInterval/);
    expect(readFileSync('src/arcade/games/crab-crossing/Input.native.tsx', 'utf8')).toContain('Gesture.Manual()');
  });
});

it('compiles and audits the final production engine, canvas, UI frame and native gesture callable captures', () => {
  const script = `
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), assert = require('node:assert/strict');
const root = process.cwd(), babel = require(path.join(root, 'node_modules/@babel/core'));
const compile = (m,f) => m._compile(babel.transformSync(fs.readFileSync(f,'utf8'), { filename:f,configFile:false,babelrc:false, plugins:['react-native-worklets/plugin',['@babel/plugin-transform-typescript',{isTSX:f.endsWith('.tsx'),allExtensions:true}],'@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs'] }).code,f);
require.extensions['.ts']=compile; require.extensions['.tsx']=compile;
const visited = new WeakSet(); let count=0;
function audit(v,label) { if(!v || !['object','function'].includes(typeof v) || visited.has(v))return; visited.add(v); if(typeof v==='function'){ assert.ok(v.__workletHash,\`Unsafe callable \${label}\`);count++;audit(v.__closure,label+'.closure'); } else for(const [k,c]of Object.entries(v))audit(c,label+'.'+k); }
const engine = require(path.join(root,'src/arcade/games/crab-crossing/engine.ts'));
for (const name of ['crabStep','crabTransition','crabPosition','crabLanes','crabConfig','crabResult']) audit(engine[name],name);
const presentation=require(path.join(root,'src/arcade/games/crab-crossing/presentation.ts'));
for(const v of Object.values(presentation))if(typeof v==='function')audit(v,'presentation');
const draw=require(path.join(root,'src/arcade/games/crab-crossing/canvasDraw.ts'));
for(const v of Object.values(draw))if(typeof v==='function')audit(v,'canvas');
const r=presentation.createCrabRuntime(engine.createCrab(engine.crabLevel('w1-1'),120));
const ctx=new Proxy({}, {get:()=>()=>{}});
draw.drawCrabWorld(ctx,390,844,r,false,'island');
presentation.crabInput(r,{type:'hop',direction:'up'}); presentation.advanceCrabFrame(r,.05); draw.drawCrabWorld(ctx,390,844,r,false,'sunhat');
console.log(count+' Crab production worklets: recursive callable closures and draw execution passed');
const host = new WeakSet(); const native=v=>{host.add(v);return v;};
const baseAudit=audit;
audit=function(v,label){ if (v && host.has(v))return; return baseAudit(v,label); };
let frame; const effects=[];
const originalLoad=Module._load;
const gesture=new Proxy({}, {get:(_,key)=>key==='then'?undefined:(...args)=>{ for(const a of args)if(typeof a==='function')audit(a,'gesture.'+key); return gesture; }});
Module._load=function(id,parent,main){
 if(id==='react')return {__esModule:true,default:{createElement:()=>null},useCallback:fn=>fn.__workletHash?fn:native(fn),useMemo:fn=>fn(),useRef:value=>({current:value}),useEffect:fn=>effects.push(fn),useState:s=>[typeof s==='function'?s():s,native(()=>{})]};
 if(id==='react-native')return {View:'View'};
 if(id==='react-native-reanimated')return {useSharedValue:value=>native({value,modify(fn){audit(fn,'modify');this.value=fn(this.value);}}),useFrameCallback:fn=>{frame=fn;audit(fn,'frame');return native({setActive(){}});},runOnJS:native(fn=>fn),runOnUI:native(fn=>fn)};
 if(id==='react-native-gesture-handler')return {Gesture:{Manual:()=>gesture},GestureDetector:'GestureDetector'};
 return originalLoad.call(this,id,parent,main);
};
const loop=require(path.join(root,'src/arcade/games/crab-crossing/useCanvasLoop.ts')).useCrabCanvasLoop(engine.createCrab(engine.crabLevel('w1-1'),120),true,false,false,native(()=>{}));
for(const key of ['down','drag','release'])audit(loop[key],key);
loop.down(1,0,0,0);loop.drag(1,12,0,60);loop.release(1,false);frame({timestamp:16,timeSincePreviousFrame:16});
require(path.join(root,'src/arcade/games/crab-crossing/Input.native.tsx')).CrabSurface({...loop,label:'test',active:true,accessibleHop:native(()=>{}),children:null});
console.log(count+' total Crab worklets: frame, input, manual gesture and .modify captures passed');
`;
  const result = execFileSync(process.execPath, ['-e', script], { cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8' });
  expect(result).toContain('frame, input, manual gesture and .modify captures passed');
});
