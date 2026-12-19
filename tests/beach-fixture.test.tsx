/**
 * BB1.20 (issue #288): the watchable 20-point Free Play match of a test build. Covers the Pause sheet's control
 * (there only for solo 3D Free Play in a test build, and never in a release build, a level or a two-player match),
 * the round it swaps in, and the whole match played by the fixture's finger through the real engine: every tier
 * and its beach in order on a quiet frame, Bibi scoring in between, the tide starting from x = 180 with its clock
 * at 0, a pause in the middle, and a clean end through Finish, at several frame rates. The names are made up.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { worldIds, type WorldId } from '../src/arcade/types';

const runtime = vi.hoisted(() => ({
  testBuild: true,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frames: [] as BeachSceneFrame[],
  states: [] as BeachPlayState[],
  built: 0,
  disposed: 0,
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: runtime.testBuild ? { lagoonMeasurement: true } : {} }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    constructor() { runtime.built++; }
    setAtmosphere() {}
    update(f: BeachSceneFrame) { runtime.frames.push(f); }
    render() {}
    dispose() { runtime.disposed++; }
  },
}));
// The scene builder is real; the test only keeps each state the round drew.
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.states.push(s); return actual.beachScene(s, o); } };
});
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({ BeachSurface: () => null }));

const { beach3DBoard, BeachPauseExtra } = await import('../src/arcade/games/beach-ball/play/entry');
const { fixtureOffer } = await import('../src/arcade/games/beach-ball/play/fixture');
const { LADDER_START, LadderPlayer, TIDE_SHOWN_TICKS } = await import('../src/arcade/games/beach-ball/play/ladder');
const { BeachRun } = await import('../src/arcade/games/beach-ball/play/run');
const { ringX } = await import('../src/arcade/games/beach-ball/play/court');
const { courtOf, live } = await import('../src/arcade/games/beach-ball/play/state');
const { validBeachPlay } = await import('../src/arcade/games/beach-ball/play/engine');
const { beachLevel } = await import('../src/arcade/games/beach-ball/engine');
// What the entry loads lazily, loaded once up front so every round mounts at once.
await Promise.all([import('../src/arcade/games/beach-ball/play/FreePlay'), import('../src/arcade/games/beach-ball/play/PauseMeter'), import('../src/arcade/games/beach-ball/play/PauseFixture')]);
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');

const FRAME = 1 / 60;
const ALL = new Set<WorldId | 'endless'>([...worldIds, 'endless']);
const ORDER = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];

type Match = { onResult: ReturnType<typeof vi.fn>; onEnd: ReturnType<typeof vi.fn> };
const match = (): Match => ({ onResult: vi.fn(), onEnd: vi.fn() });
let trees: ReactTestRenderer[] = [];
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { testBuild: true, gl: null, frames: [], states: [], built: 0, disposed: 0 });
  resetTip();
});
afterEach(async () => {
  for (const t of trees) await act(async () => t.unmount());
  trees = [];
  vi.unstubAllGlobals();
});

type Round = { level?: unknown; mode?: 'solo' | 'together'; on?: ReadonlySet<WorldId | 'endless'>; active?: boolean; match?: Match };
/** The round as the arcade screen draws it, with the Pause sheet's extra part beside it. */
function Screen({ level = 'endless', mode = 'solo', on = ALL, active = false, match: m = match() }: Round) {
  const props = {
    level, seed: 4321, helper: false, active, outfit: 'sunhat', ...m, onTone: () => {}, onSay: () => false, debug: false, onPause: () => {},
    width: 390, height: 844, overlayTop: 48, family: { mode, strength: 'zippy', names: ['Wren Atoll', mode === 'solo' ? 'Bibi •••' : 'Juno Reef'] }, scores: [],
  };
  return <>{beach3DBoard(props as never, on)}<BeachPauseExtra level={level as never} on={on}/></>;
}
async function mount(r: Round = {}) {
  let tree: ReactTestRenderer | undefined;
  await act(async () => { tree = create(<Screen {...r}/>); });
  // The lazy parts are loaded already (above), so each Suspense boundary opens within a few turns.
  for (let i = 0; i < 10; i++) await act(async () => { await new Promise(done => setTimeout(done, 0)); });
  trees.push(tree!);
  return tree!;
}
const all = (tree: ReactTestRenderer, pred: (n: ReactTestInstance) => boolean) => tree.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const has = (tree: ReactTestRenderer, id: string) => all(tree, n => n.props.testID === id).length > 0;
const watchButton = (tree: ReactTestRenderer) => all(tree, n => (n.type as unknown) === 'Button' && n.props.children === 'Watch the 20-point match')[0];
const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
/** Draws `n` frames, as the GL surface does: time passes only while the round is active. */
async function draw(n: number, dt = FRAME) {
  await act(async () => { for (let i = 0; i < n; i++) runtime.gl!.onFrame({} as never, 0, 0, runtime.gl!.active ? dt : 0); });
}
const state = () => runtime.states[runtime.states.length - 1];

describe('the control on the Pause sheet', () => {
  it('is there for solo 3D Free Play in a test build, beside the frame meter', async () => {
    const tree = await mount();
    expect(has(tree, 'beach-frame-meter')).toBe(true);
    expect(has(tree, 'beach-fixture')).toBe(true);
    expect(watchButton(tree)).toBeDefined();
    expect(has(tree, 'beach-board') && !has(tree, 'beach-fixture-match')).toBe(true);
  });

  it('is absent in a release build, where nothing offers it and the round is the plain board', async () => {
    runtime.testBuild = false;
    const tree = await mount();
    expect(has(tree, 'beach-board')).toBe(true);
    expect([has(tree, 'beach-fixture'), has(tree, 'beach-frame-meter')]).toEqual([false, false]);
    expect(fixtureOffer()).toBeNull();
  });

  it('is absent on a level and in a two-player match, and goes when the round does', async () => {
    for (const r of [{ level: beachLevel('w1-1') }, { level: beachLevel('w6-8') }, { mode: 'together' as const }]) {
      const tree = await mount(r);
      expect(has(tree, 'beach-frame-meter')).toBe(true);
      expect(has(tree, 'beach-fixture')).toBe(false);
    }
    const tree = await mount();
    expect(fixtureOffer()).not.toBeNull();
    await act(async () => tree.unmount());
    trees = trees.filter(t => t !== tree);
    expect(fixtureOffer()).toBeNull();
  });

  it('shows nothing for a 2D round', () => {
    expect(BeachPauseExtra({ level: 'endless' })).toBeNull();
  });
});

describe('the match it plays', () => {
  it('replaces the round, plays all six beaches in order on the 3D scene, and ends through Finish into the result card', async () => {
    const m = match();
    const tree = await mount({ match: m });
    await act(async () => watchButton(tree).props.onPress());
    // The old round is gone and the new one waits for Resume, under the same Pause sheet.
    expect([has(tree, 'beach-board'), has(tree, 'beach-fixture-match'), runtime.built, runtime.disposed]).toEqual([false, true, 2, 1]);
    expect(watchButton(tree)).toBeUndefined();
    await draw(30);
    expect(state().tick).toBe(0);
    runtime.frames.length = runtime.states.length = 0;
    await act(async () => tree.update(<Screen match={m} active/>));
    let shown = '', last: BeachPlayState | null = null;
    const beaches: { world: string; tier: number; points: readonly number[] }[] = [];
    for (let second = 0; second < 400 && !m.onResult.mock.calls.length; second++) {
      // One pause in the middle: the fixture answers "Tap to continue" itself.
      if (second === 40) {
        await act(async () => tree.update(<Screen match={m} active={false}/>));
        await draw(30);
        expect(state().hold).toBe('paused');
        await act(async () => tree.update(<Screen match={m} active/>));
      }
      await draw(60);
      runtime.frames.forEach((f, i) => {
        const s = runtime.states[i];
        expect(f.world).toBe(ORDER[s.tier]);
        if (f.world !== shown) {
          shown = f.world!;
          beaches.push({ world: shown, tier: s.tier, points: s.points });
          expect(s.balls.some(live), `${shown} arrived in a rally`).toBe(false);
          if (s.tier === 5) {
            // The last beach's tide has just begun from the middle, within one frame of its own clock's start.
            expect(s.tideClock).toBeLessThan(9);
            expect(Math.abs(ringX(courtOf(s), s.tideClock) - 180)).toBeLessThan(0.8);
          }
        }
        if (last && s.tier < 5) expect(s.tideClock).toBe(0);
        last = s;
      });
      runtime.frames.length = runtime.states.length = 0;
    }
    expect(beaches.map(b => b.world)).toEqual(ORDER);
    // Bibi scored again before every step from the second on.
    const bibi = beaches.map(b => b.points[1]);
    for (let k = 1; k < bibi.length; k++) expect(bibi[k], `before ${ORDER[k]}`).toBeGreaterThan(bibi[k - 1]);
    const end = last! as BeachPlayState;
    expect(end.phase).toBe('stopped');
    expect(end.points[0]).toBeGreaterThanOrEqual(20);
    expect(end.tideClock).toBeGreaterThanOrEqual(TIDE_SHOWN_TICKS);
    expect(m.onEnd).toHaveBeenCalledTimes(1);
    expect(m.onResult).toHaveBeenCalledTimes(1);
    expect(m.onResult.mock.calls[0]).toEqual([expect.objectContaining({ cleared: false, outcome: 'stopped', stars: 0, score: end.score }), false, null]);
    expect(text(all(tree, n => n.props.testID === 'beach-fixture-label')[0])).toBe(`Test match · tier 6 of 6 · w6-8 · ${end.points[0]} : ${end.points[1]}`);
    expect(runtime.built).toBe(2);
  });

  it('plays the same journey at any frame rate, through touches and Finish alone, on valid states only', () => {
    const patterns = { '120 Hz': [1 / 120], '60 Hz': [1 / 60], '30 Hz': [1 / 30], 'uneven frames': [1 / 60, 1 / 60, 1 / 30, 1 / 120, 1 / 20] };
    for (const [name, pattern] of Object.entries(patterns)) {
      const run = new BeachRun({ ...LADDER_START, names: ['Wren Atoll', 'Bibi'] });
      const player = new LadderPlayer(), ended = vi.fn(), done = vi.fn(), tiers: number[] = [0];
      run.configure({ active: true, helper: false, onHud: () => {}, onEnd: ended, onDone: done });
      let time = 0;
      for (let i = 0; !done.mock.calls.length && time < 400; i++) {
        const before = run.state, dt = pattern[i % pattern.length];
        player.play(run);
        run.step(dt);
        time += dt;
        if (i % 30 === 0) expect(validBeachPlay(run.state), name).toBe(true);
        if (run.state.tier !== before.tier) tiers.push(run.state.tier);
        // Bibi's moves are always her own.
        if (run.state.bibi.scripted) throw new Error('The fixture moved Bibi.');
      }
      expect(tiers, name).toEqual([0, 1, 2, 3, 4, 5]);
      expect(run.state.points[0], name).toBeGreaterThanOrEqual(20);
      expect(run.state.points[1], name).toBeGreaterThanOrEqual(5);
      expect(done.mock.calls[0][0], name).toMatchObject({ outcome: 'stopped', stars: 0, helped: false });
      expect(ended, name).toHaveBeenCalledTimes(1);
      console.info(`fixture at ${name}: ${run.state.points.join(' : ')} in ${Math.round(time)} s`);
    }
  });
});
