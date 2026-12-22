/**
 * BB1.20 (issue #288): the watchable 20-point Free Play match of a test build. Covers the Pause sheet's control
 * (there only for solo 3D Free Play, never for a level or a two-player match), the round it swaps in, and the
 * whole match played by the fixture's finger on the real `BeachBoard3D` through the real engine: every tier and
 * its beach in order on a quiet frame, Bibi scoring in between, the tide starting from x = 180 with its clock at
 * 0, a pause in the middle with the board's own "Tap to continue" and 3, 2, 1, the best-score cheer, spoken words,
 * a new sky, and a clean end through Finish on the fixture's own summary, at several frame rates. The tier's label
 * is measured on every listed screen. A release build is covered by beach-fixture-release.test.tsx, and the saved
 * progress by beach-fixture-save.test.tsx. The names are made up.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import { drawnHosts, gapTo, HUD_VIEWS } from './helpers/beach-hud';
import { RENDERED_REACH_U, rectsOverlap, type BeachFraming, type Rect } from '../src/arcade/games/beach-ball/play/framing';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { worldIds, type WorldId } from '../src/arcade/types';

const runtime = vi.hoisted(() => ({
  said: [] as string[],
  readerOn: false,
  skies: [] as unknown[],
  insets: null as null | { top: number; bottom: number; left: number; right: number },
  framing: null as null | BeachFraming,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frames: [] as BeachSceneFrame[],
  states: [] as BeachPlayState[],
  built: 0,
  disposed: 0,
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(runtime.readerOn), addEventListener: () => ({ remove() {} }), announceForAccessibility: (w: string) => { runtime.said.push(w); } } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { lagoonMeasurement: true } } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    constructor() { runtime.built++; }
    setAtmosphere(a: unknown) { runtime.skies.push(a); }
    update(f: BeachSceneFrame) { runtime.frames.push(f); }
    render() {}
    dispose() { runtime.disposed++; }
  },
}));
// The scene builder is real; the test only keeps each state the round drew.
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, boardInsets: (top: number) => runtime.insets ?? actual.boardInsets(top), beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.states.push(s); return actual.beachScene(s, o); } };
});
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({ BeachSurface: () => null }));

// The HUD is the real one; the test only keeps the framing the board gave it.
vi.mock('../src/arcade/games/beach-ball/play/Hud', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/Hud')>();
  return { ...actual, BeachHud: (p: React.ComponentProps<typeof actual.BeachHud>) => { runtime.framing = p.framing; return <actual.BeachHud {...p}/>; } };
});

const { beach3DBoard, BeachPauseExtra } = await import('../src/arcade/games/beach-ball/play/entry');
const { fixtureOffer } = await import('../src/arcade/games/beach-ball/play/fixture');
const { LADDER_START, LadderPlayer, TIDE_SHOWN_TICKS } = await import('../src/arcade/games/beach-ball/play/ladder');
const { BeachRun } = await import('../src/arcade/games/beach-ball/play/run');
const { ringX } = await import('../src/arcade/games/beach-ball/play/court');
const { courtOf, live } = await import('../src/arcade/games/beach-ball/play/state');
const { validBeachPlay } = await import('../src/arcade/games/beach-ball/play/engine');
const { beachLevel } = await import('../src/arcade/games/beach-ball/play/levels');
// What the entry loads lazily, loaded once up front so every round mounts at once.
await Promise.all([import('../src/arcade/games/beach-ball/play/FreePlay'), import('../src/arcade/games/beach-ball/play/PauseMeter'), import('../src/arcade/games/beach-ball/play/PauseFixture')]);
const { testSummary } = await import('../src/arcade/games/beach-ball/play/FreePlay');
const { emsOf } = await import('../src/arcade/games/beach-ball/play/Hud');
const { BeachBoard3D } = await import('../src/arcade/games/beach-ball/play/Board');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');

const FRAME = 1 / 60;
const ALL = new Set<WorldId | 'endless'>([...worldIds, 'endless']);
const ORDER = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];

type Match = { onResult: ReturnType<typeof vi.fn>; onEnd: ReturnType<typeof vi.fn> };
const match = (): Match => ({ onResult: vi.fn(), onEnd: vi.fn() });
let trees: ReactTestRenderer[] = [];
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, frames: [], states: [], built: 0, disposed: 0, said: [], readerOn: false, skies: [], insets: null, framing: null });
  resetTip();
});
afterEach(async () => {
  for (const t of trees) await act(async () => t.unmount());
  trees = [];
  vi.unstubAllGlobals();
});

type Round = { level?: unknown; mode?: 'solo' | 'together'; on?: ReadonlySet<WorldId | 'endless'>; active?: boolean; match?: Match; size?: { width: number; height: number; overlayTop: number }; scores?: unknown[]; atmosphere?: unknown; onPause?: () => void };
/** The round as the arcade screen draws it, with the Pause sheet's extra part beside it. */
function Screen({ level = 'endless', mode = 'solo', on = ALL, active = false, match: m = match(), size = { width: 390, height: 763, overlayTop: 48 }, scores = [], atmosphere, onPause = () => {} }: Round) {
  const props = {
    level, seed: 4321, helper: false, active, outfit: 'sunhat', ...m, onTone: () => {}, onSay: () => false, debug: false, onPause, atmosphere,
    ...size, family: { mode, strength: 'zippy', names: ['Wren Atoll', mode === 'solo' ? 'Bibi •••' : 'Juno Reef'] }, scores,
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
    expect(has(tree, 'beach-board') && !has(tree, 'beach-test-tier')).toBe(true);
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
    expect(BeachPauseExtra({ level: 'endless', on: new Set() })).toBeNull();
    // The shipped gate-build switch (BB1.24) plays Free Play in 3D, so its Pause sheet has the tools.
    expect(BeachPauseExtra({ level: 'endless' })).not.toBeNull();
  });
});

describe('the match it plays', () => {
  it('replaces the round with the same real board, plays all six beaches in order, and ends through Finish on its own summary', async () => {
    const m = match(), onPause = vi.fn();
    // The name's saved best is low, so the board's own cheer for passing it comes early in the match.
    const round: Round = { match: m, onPause, scores: [{ game: 'beach-ball', name: 'Wren Atoll', score: 150 }] };
    runtime.readerOn = true;
    const tree = await mount(round);
    await act(async () => watchButton(tree).props.onPress());
    // The old round is gone and the new one waits for Resume, under the same Pause sheet.
    expect([tree.root.findAllByType(BeachBoard3D).length, has(tree, 'beach-board'), has(tree, 'beach-test-tier'), runtime.built, runtime.disposed]).toEqual([1, true, true, 2, 1]);
    expect(watchButton(tree)).toBeUndefined();
    expect(has(tree, 'beach-tip')).toBe(false);
    await draw(30);
    expect(state().tick).toBe(0);
    runtime.frames.length = runtime.states.length = 0;
    await act(async () => tree.update(<Screen {...round} active/>));
    let shown = '', last: BeachPlayState | null = null, cheers = 0;
    const beaches: { world: string; tier: number; points: readonly number[] }[] = [], labels = new Set<string>(), counts: string[] = [];
    const look = () => {
      runtime.frames.forEach((f, i) => {
        const s = runtime.states[i];
        expect(f.world).toBe(ORDER[s.tier]);
        if (f.seats[0].celebrate) cheers++;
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
        if (s.tier < 5) expect(s.tideClock).toBe(0);
        last = s;
      });
      runtime.frames.length = runtime.states.length = 0;
    };
    for (let second = 0; second < 400 && !has(tree, 'beach-test-summary'); second++) {
      if (second === 40) {
        // A pause in a rally, then Resume: the board's own "Tap to continue", which the fixture answers, and 3, 2, 1.
        for (let i = 0, rally = false; i < 600 && !rally; i++) { await draw(1); rally = state().balls.some(live); look(); }
        await act(async () => tree.update(<Screen {...round} active={false}/>));
        await draw(5);
        expect(state().hold).toBe('paused');
        await act(async () => tree.update(<Screen {...round} active atmosphere={{ timeOfDay: 'night', weather: 'rain' }}/>));
        expect(has(tree, 'beach-tap')).toBe(true);
        for (let i = 0; i < 120; i++) {
          await draw(1);
          const count = all(tree, n => n.props.testID === 'beach-count')[0];
          if (count && counts[counts.length - 1] !== text(count)) counts.push(text(count));
        }
        expect([counts, has(tree, 'beach-tap'), has(tree, 'beach-count'), state().hold]).toEqual([['3', '2', '1'], false, false, 'none']);
        // The new sky reached the beach in place.
        expect(runtime.skies[runtime.skies.length - 1]).toEqual({ timeOfDay: 'night', weather: 'rain' });
      }
      await draw(60);
      look();
      labels.add(text(all(tree, n => n.props.testID === 'beach-test-tier')[0]));
    }
    expect(beaches.map(b => b.world)).toEqual(ORDER);
    expect([...labels]).toEqual(['w1-1', 'w2-2', 'w3-4', 'w4-5', 'w5-7', 'w6-8'].map((id, k) => `Tier ${k + 1} of 6 · ${id}`));
    // Bibi scored again before every step from the second on.
    const bibi = beaches.map(b => b.points[1]);
    for (let k = 1; k < bibi.length; k++) expect(bibi[k], `before ${ORDER[k]}`).toBeGreaterThan(bibi[k - 1]);
    expect(cheers).toBeGreaterThan(0);
    expect(runtime.said.length).toBeGreaterThan(20);
    const end = last! as BeachPlayState;
    expect(end.phase).toBe('stopped');
    expect(end.points[0]).toBeGreaterThanOrEqual(20);
    expect(end.tideClock).toBeGreaterThanOrEqual(TIDE_SHOWN_TICKS);
    expect(text(all(tree, n => n.props.testID === 'beach-test-summary')[0])).toMatch(`Test match finished: ${end.points[0]} to ${end.points[1]}, all six beaches. Nothing was saved.`);
    // The shared screen is never told of the end, so it has nothing to save, and Pause is the way back to the map.
    expect([m.onEnd.mock.calls.length, m.onResult.mock.calls.length, runtime.built]).toEqual([0, 0, 2]);
    await act(async () => all(tree, n => (n.type as unknown) === 'Button' && n.props.children === 'Open Pause to go back to the map')[0].props.onPress());
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(text(all(tree, n => n.props.testID === 'beach-fixture')[0])).toMatch(/The match is over, and nothing from it was saved/);
  });

  it('draws again only for a new tier: the label is not set on every frame', async () => {
    const tree = await mount();
    await act(async () => watchButton(tree).props.onPress());
    await act(async () => tree.update(<Screen active/>));
    const label = all(tree, n => n.props.testID === 'beach-test-tier')[0], style = label.props.style;
    await draw(300);
    // A drawn label gets a new style object each time, so the same one means it was never drawn again.
    expect(all(tree, n => n.props.testID === 'beach-test-tier')[0].props.style).toBe(style);
  });

  it('sums up a match stopped early by the beaches it reached', () => {
    expect(testSummary([5, 2], 1)).toBe('Test match finished: 5 to 2, 2 of 6 beaches. Nothing was saved.');
    expect(testSummary([22, 7], 5)).toBe('Test match finished: 22 to 7, all six beaches. Nothing was saved.');
  });

  it.each(HUD_VIEWS.filter(v => v.mode === 'solo').map(v => [v.tag, v] as const))('keeps the tier label inside the safe area, clear of the HUD, the court and the ball on %s', async (_tag, v) => {
    runtime.insets = v.insets;
    const size = { width: v.width, height: v.height, overlayTop: v.overlayTop };
    const tree = await mount({ size });
    await act(async () => watchButton(tree).props.onPress());
    await draw(1);
    const drawn = drawnHosts(tree.root, v.width, v.height), f = runtime.framing!;
    const label = drawn.find(d => d.node.props.testID === 'beach-test-tier')!;
    const safe = v.insets ?? { top: 0, bottom: 0, left: 0, right: 0 }, r = label.rect;
    expect(label.touchable).toBe(false);
    expect(r.x >= safe.left && r.y >= safe.top && r.x + r.width <= v.width - safe.right && r.y + r.height <= v.height - safe.bottom).toBe(true);
    expect(rectsOverlap(r, f.court)).toBe(false);
    // The shared header's Back and Pause, Finish, and every part the HUD draws.
    const parts: Rect[] = [f.hud.pause, f.hud.finish!, f.hud.back!, ...drawn.filter(d => /^beach-(score|scores|finish|pause|phew|pop|ribbon|banner)/.test(String(d.node.props.testID))).map(d => d.rect)];
    expect(parts.length).toBeGreaterThanOrEqual(5);
    for (const part of parts) expect(rectsOverlap(r, part), JSON.stringify(part)).toBe(false);
    // The drawn ball at its widest, along every edge of the court and past both goal lines.
    const ball = RENDERED_REACH_U * f.scale;
    for (let y = -14; y <= 614; y += 4) for (const x of [14, 100, 180, 260, 346]) {
      const at = { x: f.court.x + x * f.scale, y: f.court.y + y * f.scale, r: ball };
      expect(gapTo(f, r, at), `ball at ${x}, ${y}`).toBeGreaterThan(0);
    }
    // The words fit the place they are given.
    const words = label.node.findAll(n => (n.type as unknown) === 'Text')[0];
    const fontSize = (words.props.style as { fontSize?: number }[]).reduce((n, st) => st.fontSize ?? n, 0);
    expect(fontSize).toBeGreaterThanOrEqual(9);
    expect(fontSize * emsOf(text(words))).toBeLessThanOrEqual(r.width - 12 + 1e-6);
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
