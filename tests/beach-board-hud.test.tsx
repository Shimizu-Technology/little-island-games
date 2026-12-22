/**
 * BB1.14 (issue #282): the drawn HUD on the 3D Beach Ball board, as React mounts it. The GL surface and the beach
 * are stand-ins; the match is the real engine, and every ball position comes from the frame the board drew. Covers
 * each layout's scores, Pause and Finish, the overlays on the engine's own clocks, the banners and who they face,
 * the right-rail and two-ball live-ball fixtures on all 12 of the spec's viewports, and touches reaching the
 * paddles through every overlay. All names here are made up.
 *
 * BB1.21 (issue #289): Counting Coast joins every fixture, with its running totals, its "Count +2" or "Count +5"
 * subtitle in each layout, and its pops.
 */
import React, { Suspense } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import type { BeachSurfaceProps } from '../src/arcade/games/beach-ball/play/touch';
import type { Ball, BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import type { BeachFraming, Rect } from '../src/arcade/games/beach-ball/play/framing';
import { drawnHosts, flat, gapTo, HUD_VIEWS, touched, type Disc, type HudView } from './helpers/beach-hud';

type Insets = { top: number; bottom: number; left: number; right: number };
const runtime = vi.hoisted(() => ({
  reduced: false,
  insets: null as null | Insets,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frame: null as null | BeachSceneFrame,
  state: null as null | BeachPlayState,
  surface: null as null | BeachSurfaceProps,
  focus: [] as unknown[],
  said: [] as string[],
  readerOn: false,
  clock: 0,
}));
vi.mock('react-native', () => ({
  View: 'View', Platform: { OS: 'ios' },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.readerOn),
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: (w: string) => { runtime.said.push(w); },
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { runtime.focus.push(node); } }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ own: 'seat0' }) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    setAtmosphere() {}
    update(f: BeachSceneFrame) { runtime.frame = f; }
    render() {}
    dispose() {}
  },
}));
// The scene builder is real. The test keeps the state it drew, and can frame the board by the table's own insets.
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return {
    ...actual,
    boardInsets: (top: number) => runtime.insets ?? actual.boardInsets(top),
    beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.state = s; return actual.beachScene(s, o); },
  };
});
// The touch area is a host element over the whole board, so a touch can be traced to whatever lies on top.
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({
  BeachSurface: (p: BeachSurfaceProps) => { runtime.surface = p; return React.createElement('touch-area'); },
}));

const { BeachBoard3D } = await import('../src/arcade/games/beach-ball/play/Board');
const { beach3DBoard } = await import('../src/arcade/games/beach-ball/play/entry');
const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
const { emsOf, fitted } = await import('../src/arcade/games/beach-ball/play/Hud');
const { ballCues, bounceAltitude } = await import('../src/arcade/games/beach-ball/three/cues');
const { beachFraming, courtToScreen, rectsOverlap, screenToCourt, BALL_R, RENDERED_REACH_U } = await import('../src/arcade/games/beach-ball/play/framing');
const { boardInsets } = await import('../src/arcade/games/beach-ball/play/scene');
const { ballAt, pointAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { BREATH_TICKS, PARTY_TICKS, ticksOf } = await import('../src/arcade/games/beach-ball/play/constants');
const { beachLevel, beachLevels } = await import('../src/arcade/games/beach-ball/play/levels');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');

const FRAME = 1 / 60;
const W1 = beachLevel('w1-1');
const NAMES: [string, string] = ['Wren Atoll', 'Juno Reef'];
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { reduced: false, insets: null, gl: null, frame: null, state: null, surface: null, focus: [], said: [], readerOn: false, clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetTip();
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function unmount() {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
}

type Props = Partial<React.ComponentProps<typeof BeachBoard3D>>;
const base = {
  level: W1, seed: 7, helper: false, active: true, outfit: 'sunhat' as const, mode: 'solo' as const, strength: 'gentle' as const,
  names: ['Wren Atoll', 'Bibi ••'] as [string, string], opening: 0 as const, onResult: () => {}, width: 390, height: 763, overlayTop: 48,
};
const TWO: Props = { mode: 'together', names: NAMES, overlayTop: 0 };
let current: Props = {};
async function mount(p: Props = {}) {
  await unmount();
  current = { ...base, ...p };
  await act(async () => { tree = create(<BeachBoard3D {...base} {...p}/>); });
  await frame();
}
async function update(p: Props) {
  current = { ...current, ...p };
  await act(async () => tree!.update(<BeachBoard3D {...base} {...current}/>));
}
const renderer = {} as never;
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame(renderer, 0, 0, gl.active ? FRAME : 0));
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) await frame();
}
const state = () => runtime.state!;
/** Places a fixture into the match: the board's run reads the very state object it last drew. */
const place = (over: Partial<BeachPlayState>) => Object.assign(state(), over);
const framing = (): BeachFraming => {
  const c = { ...base, ...current };
  return beachFraming(c.width, c.height, runtime.insets ?? boardInsets(c.overlayTop), c.mode);
};
const hosts = () => drawnHosts(tree!.root, current.width!, current.height!);
const all = (id: string) => hosts().filter(d => d.node.props.testID === id);
const has = (id: string) => all(id).length > 0;
const rectOf = (id: string) => all(id)[0].rect;
const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
const words = (id: string) => text(all(id)[0].node);
/** Each word of a row, as the eye reads it with the gaps between. */
const row = (id: string) => all(id)[0].node.findAll(n => (n.type as unknown) === 'Text').map(text).join(' ');
const inner = (n: ReactTestInstance) => flat((n.children[0] as ReactTestInstance).props.style);
const turnOf = (n: ReactTestInstance) => (inner(n).transform as [{ rotate: string }, { scale: number }]);
const inside = (a: Rect, b: Rect, by = 1e-6) => a.x >= b.x - by && a.y >= b.y - by && a.x + a.width <= b.x + b.width + by && a.y + a.height <= b.y + b.height + by;

/** A ball that left for `scorer`'s point `since` seconds ago, at x along the end line. */
const breathing = (scorer: 0 | 1, since: number, x = 180, goals = 1): Ball => ballAt(180, 300, 0, scorer === 0 ? -240 : 240, BREATH_TICKS - ticksOf(since), 240, goals, pointAt(scorer, x));
const rolling = (x: number, y: number, vy = 240, vx = 0): Ball => ballAt(x, y, vx, vy, 0, 240, 0, null);
const goalBall = (scorer: 0 | 1, x = 180) => rolling(x, scorer === 0 ? -13.9 : 613.9, scorer === 0 ? -300 : 300);

async function show(v: HudView, p: Props = {}) {
  runtime.insets = v.insets;
  await mount({ mode: v.mode, names: v.mode === 'solo' ? base.names : NAMES, width: v.width, height: v.height, overlayTop: v.overlayTop, ...p });
}
/** The ball as the beach draws it, with its height cues, and the widest it could ever reach in any direction. */
function discs(f: BeachFraming, b: { x: number; y: number }): { drawn: Disc; reach: Disc } {
  const cue = ballCues(bounceAltitude(b.y), false), at = courtToScreen(f, b.x + cue.offsetX, b.y + cue.offsetY), c = courtToScreen(f, b.x, b.y);
  return { drawn: { ...at, r: BALL_R * cue.scale * f.scale }, reach: { ...c, r: RENDERED_REACH_U * f.scale } };
}

describe('the scores, Pause and Finish in each layout', () => {
  it('draws "● <Name> 3 · 2 Bibi ◆" inside the 48 pt top bar, between the shared Back and Pause, on solo portrait phones and iPads', async () => {
    for (const v of HUD_VIEWS.filter(view => view.overlayTop === 48)) for (const level of [W1, 'endless'] as const) {
      await show(v, { level });
      // The ribbon shows as well, on a fixture a half second into its window.
      place({ points: level === 'endless' ? [3, 2] : [4, 2], balls: [breathing(0, 1.2)] });
      await frame();
      const tag = `${v.tag} ${level === 'endless' ? 'Free Play' : 'World 1'}`, f = framing(), top = v.insets?.top ?? 0;
      expect(row('beach-scores'), tag).toBe(level === 'endless' ? '● Wren Atoll 3 · 2 Bibi ◆' : '● Wren Atoll 4 · 2 Bibi ◆');
      const bar: Rect = { x: 0, y: top, width: v.width, height: 48 };
      // The shared header's buttons are 44 pt wide, 14 pt in from each side and 2 pt down (ArcadeScreen's "controls" bar).
      const header: Rect[] = [{ x: 14, y: top + 2, width: 44, height: 44 }, { x: v.width - 58, y: top + 2, width: 44, height: 44 }];
      const pieces = [rectOf('beach-scores'), ...(level === 'endless' ? [rectOf('beach-finish')] : [rectOf('beach-ribbon')])];
      for (const r of pieces) {
        expect(inside(r, bar), tag).toBe(true);
        expect(r.y + r.height, tag).toBeLessThanOrEqual(f.court.y);
        for (const h of header) expect(rectsOverlap(r, h), tag).toBe(false);
      }
      expect(rectsOverlap(pieces[0], pieces[1]), tag).toBe(false);
      // It never draws a second Back or Pause.
      expect(has('beach-pause'), tag).toBe(false);
      expect(hosts().filter(d => d.node.props.accessibilityRole === 'button'), tag).toHaveLength(0);
      expect(has('beach-finish'), tag).toBe(level === 'endless');
      // Free Play has no target and so no match point.
      expect(has('beach-ribbon'), tag).toBe(level !== 'endless');
    }
  });

  it('draws panel-free rotated scores either side of one round Pause in the right beach rail for two players', async () => {
    for (const v of HUD_VIEWS.filter(view => view.mode === 'together')) {
      const onPause = vi.fn();
      await show(v, { onPause });
      place({ points: [3, 2] });
      await frame();
      const f = framing(), s0 = all('beach-score-0')[0], s1 = all('beach-score-1')[0], pause = all('beach-pause')[0];
      expect([words('beach-score-1'), words('beach-score-0')], v.tag).toEqual(['◆ 2', '● 3']);
      const x0 = f.court.x + f.court.width + 4 + 8.24 * f.scale;
      for (const d of [s0, s1, pause]) {
        expect(d.rect.x, v.tag).toBeCloseTo(x0, 6);
        expect(d.rect.width, v.tag).toBe(44);
        expect(d.rect.x + 44, v.tag).toBeLessThanOrEqual(v.width - 4 + 1e-6);
      }
      for (const d of [s0, s1]) {
        expect(d.node.props.pointerEvents, v.tag).toBe('none');
        expect(turnOf(d.node)[0].rotate, v.tag).toBe('90deg');
        expect(JSON.stringify(d.node.props.style) + JSON.stringify((d.node.children[0] as ReactTestInstance).props.style), v.tag).not.toMatch(/background/);
      }
      // ◆ is above Pause and ● is below it, all between 40% and 60% of the screen's height on portrait phones and iPads.
      expect(s1.rect.y + s1.rect.height, v.tag).toBeLessThan(pause.rect.y);
      expect(s0.rect.y, v.tag).toBeGreaterThan(pause.rect.y + 44);
      if (v.height > 450) {
        expect(s1.rect.y, v.tag).toBeGreaterThanOrEqual(0.4 * v.height - 1e-6);
        expect(s0.rect.y + s0.rect.height, v.tag).toBeLessThanOrEqual(0.6 * v.height + 1e-6);
      }
      expect(pause.rect.height, v.tag).toBe(44);
      expect(flat(pause.node.props.style).borderRadius, v.tag).toBe(22);
      expect(text(pause.node), v.tag).toBe('||');
      expect(pause.node.props, v.tag).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Pause' });
      await act(async () => pause.node.props.onPress());
      expect(onPause, v.tag).toHaveBeenCalledTimes(1);
      expect(has('beach-finish') || has('beach-scores'), v.tag).toBe(false);
    }
  });

  it('moves Pause, the scores, Match point and Finish into the outer beach margins on short landscape', async () => {
    for (const v of HUD_VIEWS.filter(view => view.width > view.height && view.height <= 450)) for (const level of [W1, 'endless'] as const) {
      await show(v, { level });
      place({ points: [4, 2], balls: [breathing(0, 1.2)] });
      await frame();
      const tag = `${v.tag} ${level === 'endless' ? 'Free Play' : 'World 1'}`, f = framing(), solo = v.mode === 'solo';
      const ids = ['beach-pause', 'beach-score-0', 'beach-score-1', ...(solo && level === 'endless' ? ['beach-finish'] : []), ...(level === W1 ? ['beach-ribbon'] : [])];
      for (const id of ids) {
        const r = rectOf(id), m = f.hud.sideMargins!;
        expect(inside(r, m.left) || inside(r, m.right), `${tag} ${id}`).toBe(true);
      }
      expect(has('beach-finish'), tag).toBe(solo && level === 'endless');
      if (solo) expect([row('beach-score-0'), row('beach-score-1')], tag).toEqual(['● Wren Atoll 4', '◆ Bibi 2']);
      // Two players keep Pause and both scores pinned to the right margin.
      else for (const id of ['beach-pause', 'beach-score-0', 'beach-score-1']) expect(rectOf(id).x, tag).toBeGreaterThan(f.court.x + f.court.width);
    }
  });

  it('counts Counting Coast\'s scores up to 10 or 25 over "Count +2" or "Count +5", in every layout', async () => {
    for (const v of HUD_VIEWS) for (const [level, step] of [['learn-1', 2], ['learn-8', 5]] as const) {
      await show(v, { level: beachLevel(level) });
      const tag = `${v.tag} ${level}`, f = framing(), solo = v.mode === 'solo', topBar = v.overlayTop === 48, top = v.insets?.top ?? 0;
      for (const points of [[0, 0], [1, 0], [3, 2], [4, 4]] as [number, number][]) {
        place({ points, balls: [breathing(0, 0.3)] });
        await frame();
        const [a, b] = points.map(p => p * step);
        // Digits that stack under their mark read the same once the line break is a space.
        const shown = topBar ? row('beach-scores') : solo ? `${row('beach-score-0')} ${row('beach-score-1')}` : `${words('beach-score-0')} ${words('beach-score-1')}`.replace(/\n/g, ' ');
        expect(shown, tag).toBe(topBar ? `● Wren Atoll ${a} · ${b} Bibi ◆` : solo ? `● Wren Atoll ${a} ◆ Bibi ${b}` : `● ${a} ◆ ${b}`);
        expect(words('beach-count-by'), tag).toBe(`Count +${step}`);
        expect(words('beach-pop'), tag).toBe(`+${step}`);
        const labels = (topBar ? ['beach-scores'] : ['beach-score-0', 'beach-score-1']).map(id => all(id)[0].node.props.accessibilityLabel).join(' ');
        expect(labels, tag).toBe(`Wren Atoll has ${a} points. ${solo ? 'Bibi' : 'Juno Reef'} has ${b} points.`);
      }
      // The winning point reaches 10 or 25 on the scoreboard as the celebration starts.
      place({ points: [4, 3], balls: [goalBall(0)] });
      await frame();
      expect([state().phase, words('beach-pop')], tag).toEqual(['celebrate', `+${step}`]);
      if (topBar) expect(row('beach-scores'), tag).toBe(`● Wren Atoll ${5 * step} · ${3 * step} Bibi ◆`);
      const sub = all('beach-count-by')[0], r = sub.rect;
      expect(sub.node.props, tag).toMatchObject({ pointerEvents: 'none', accessible: true, accessibilityLabel: `Count by ${step}.` });
      expect(turnOf(sub.node)[0].rotate, tag).toBe(solo ? '0deg' : '90deg');
      for (const id of ['beach-scores', 'beach-score-0', 'beach-score-1', 'beach-pause', 'beach-pop']) for (const d of all(id)) expect(rectsOverlap(r, d.rect), `${tag} ${id}`).toBe(false);
      // Every word and number fits its own place, and none is drawn under 14 pt.
      for (const id of ['beach-count-by', ...(solo ? [] : ['beach-score-0', 'beach-score-1'])]) {
        const d = all(id)[0], label = d.node.findAll(n => (n.type as unknown) === 'Text')[0], size = flat(label.props.style).fontSize as number;
        const lines = text(label).split('\n'), long = solo ? d.rect.width : d.rect.height, thick = solo ? d.rect.height : d.rect.width;
        expect(size, `${tag} ${id}`).toBeGreaterThanOrEqual(14);
        expect(size * Math.max(...lines.map(emsOf)), `${tag} ${id}`).toBeLessThanOrEqual(long);
        expect(size * 1.2 * lines.length, `${tag} ${id}`).toBeLessThanOrEqual(thick);
      }
      if (topBar) expect(inside(r, { x: 58, y: top, width: v.width - 116, height: 48 }), tag).toBe(true);
      else expect(r.x > f.court.x + f.court.width || r.x + r.width < f.court.x, tag).toBe(true);
      // At match point the ribbon takes the subtitle's row in the top bar only, and gives it back with the next serve.
      place({ phase: 'play', winner: null, party: 0, points: [4, 1], balls: [breathing(0, 1.2)] });
      await frame();
      expect([has('beach-ribbon'), has('beach-count-by')], tag).toEqual([true, !topBar]);
      if (topBar) expect(inside(rectOf('beach-ribbon'), { x: 0, y: top, width: v.width, height: 48 }), tag).toBe(true);
      place({ balls: [rolling(180, 300)] });
      await frame();
      expect([has('beach-ribbon'), has('beach-count-by')], tag).toEqual([false, true]);
    }
    for (const level of [W1, 'endless'] as const) {
      await mount({ level });
      expect(has('beach-count-by')).toBe(false);
    }
  });

  it('labels the controls and scores, keeps the overlays from a screen reader, and leaves the header\'s Pause alone', async () => {
    await mount({ level: 'endless', width: 667, height: 375, overlayTop: 0 });
    const button = all('beach-finish')[0].node.findAll(n => (n.type as unknown) === 'Button')[0];
    expect(button.props).toMatchObject({ label: 'Finish', disabled: false });
    expect(flat(button.props.style)).toMatchObject({ width: 88, height: 44 });
    place({ points: [1, 3] });
    await frame();
    expect(all('beach-score-0')[0].node.props).toMatchObject({ accessible: true, accessibilityLabel: 'Wren Atoll has 1 point.' });
    expect(all('beach-score-1')[0].node.props.accessibilityLabel).toBe('Bibi has 3 points.');
    await mount();
    place({ points: [4, 1], balls: [breathing(0, 1.2)], bibi: { ...state().bibi, returns: 6 } });
    await frame();
    expect(all('beach-scores')[0].node.props.accessibilityLabel).toBe('Wren Atoll has 4 points. Bibi has 1 point.');
    for (const id of ['beach-ribbon', 'beach-phew']) expect(all(id)[0].node.props, id).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' });
    // A 2x text size never grows a word past its place: each cap stops where the box ends.
    const cap = fitted(emsOf('Match point!'), 147, 18, 20);
    expect(cap.style.fontSize * cap.maxFontSizeMultiplier * 1.2).toBeLessThanOrEqual(18);
  });

  it('sends a screen reader to its own Pause when play comes back, and keeps Pause through the celebration', async () => {
    await mount({ ...TWO, width: 390, height: 763 });
    await update({ active: false });
    await update({ active: true });
    expect(runtime.focus).toHaveLength(1);
    await frame();
    place({ points: [4, 2], balls: [goalBall(0)] });
    await frame();
    expect(state().phase).toBe('celebrate');
    expect(has('beach-pause')).toBe(true);
    await mount();
    await update({ active: false });
    await update({ active: true });
    expect(runtime.focus).toHaveLength(1);
  });

  it('is what the play entry mounts for World 1, all eight Counting Coast levels and Free Play with a test switch, and the shipped switch mounts it for every level and Free Play', async () => {
    const on = new Set(['w1', 'learn', 'endless'] as const), coast = beachLevels.filter(l => l.world === 'learn');
    expect(coast).toHaveLength(8);
    const props = (level: unknown) => ({
      level, seed: 4, helper: false, active: true, outfit: 'sunhat', onResult: () => {}, onEnd: () => {}, onTone: () => {}, onSay: () => false, debug: false, onPause: () => {},
      width: 390, height: 763, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Wren Atoll', 'Bibi'] }, scores: [],
    }) as unknown as Parameters<typeof beach3DBoard>[0];
    for (const level of [W1, ...coast, 'endless' as const]) {
      await unmount();
      current = { ...base };
      await act(async () => { tree = create(<Suspense fallback={null}>{beach3DBoard(props(level), on)}</Suspense>); });
      await vi.waitFor(async () => { await act(async () => {}); expect(has('beach-scores')).toBe(true); });
      expect(has('beach-finish')).toBe(level === 'endless');
      expect(has('beach-count-by')).toBe(level !== 'endless' && level.world === 'learn');
      // A switch that leaves Counting Coast off, as the checkpoint's did, keeps it on today's board.
      expect(beach3DBoard(props(level), new Set(['w1', 'endless'])) === null).toBe(level !== 'endless' && level.world === 'learn');
      // The shipped switch holds every world, Counting Coast and Free Play for the gate build (BB1.24).
      expect(beach3DBoard(props(level))).not.toBeNull();
      expect(beach3DBoard(props(level), new Set())).toBeNull();
    }
    expect([...BEACH_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });
});

describe('the overlays, on the engine\'s own clocks', () => {
  /** Plays on and notes when each overlay was drawn, in seconds since the point. */
  async function windows(seconds: number, ids: readonly string[]) {
    const seen = new Map<string, number[]>(ids.map(id => [id, []]));
    for (let t = 0; t < seconds; t += FRAME) {
      const wait = state().balls[0].wait;
      if (wait > 0 && state().balls[0].point) for (const id of ids) if (has(id)) seen.get(id)!.push((BREATH_TICKS - wait) / 500);
      await frame();
    }
    return ids.map(id => seen.get(id)!);
  }

  it('shows the score pop for 0.00 to 0.85 s and the ribbon for 0.90 to 1.80 s, never both', async () => {
    for (const p of [{}, { ...TWO, width: 375, height: 647 }] as Props[]) {
      await mount(p);
      place({ points: [3, 0], balls: [goalBall(0)] });
      await frame();
      expect(state().points).toEqual([4, 0]);
      expect(words('beach-pop')).toBe('+1');
      const [pop, ribbon] = await windows(2, ['beach-pop', 'beach-ribbon']);
      expect(pop[0]).toBeLessThanOrEqual(FRAME);
      expect(pop.at(-1)).toBeLessThan(0.85);
      expect(pop.at(-1)).toBeGreaterThan(0.85 - 2 * FRAME);
      expect(ribbon[0]).toBeGreaterThanOrEqual(0.9);
      expect(ribbon[0]).toBeLessThan(0.9 + 2 * FRAME);
      expect(ribbon.at(-1)).toBeLessThan(1.8);
      expect(ribbon.at(-1)).toBeGreaterThan(1.8 - 2 * FRAME);
      expect(has('beach-ribbon')).toBe(false);
    }
  });

  it('counts a pop by the court\'s own step, "+1", "+2" or "+5"', async () => {
    for (const [level, pop] of [['w1-1', '+1'], ['learn-1', '+2'], ['learn-5', '+5']] as const) {
      await mount({ level: beachLevel(level) });
      place({ balls: [breathing(0, 0.3)] });
      await frame();
      expect(words('beach-pop')).toBe(pop);
    }
  });

  it('plays Counting Coast\'s five rising chimes with the pops, and reads each total to a screen reader', async () => {
    runtime.readerOn = true;
    const tones: string[] = [];
    await mount({ level: beachLevel('learn-5'), onTone: t => { tones.push(t); } });
    await act(async () => { await Promise.resolve(); });
    for (let n = 1; n <= 5; n++) {
      place({ balls: [goalBall(0)] });
      await frame();
      expect(words('beach-pop')).toBe('+5');
      expect(row('beach-scores')).toBe(`● Wren Atoll ${5 * n} · 0 Bibi ◆`);
      expect(runtime.said.at(-1)).toContain(`Wren Atoll scores! ${5 * n} to 0. Count by fives: ${5 * n}.`);
    }
    expect(tones.filter(t => /^beach-(4|9|1\d)$/.test(t))).toEqual(['beach-9', 'beach-10', 'beach-11', 'beach-12', 'beach-13']);
  });

  it('shows no ribbon short of match point, shows it at deuce, and clears it at once when a second ball scores', async () => {
    await mount(TWO);
    place({ points: [3, 2], balls: [breathing(0, 1.2)] });
    await frame();
    expect(has('beach-ribbon')).toBe(false);
    place({ points: [5, 5], balls: [breathing(0, 1.2)] });
    await frame();
    expect(words('beach-ribbon')).toBe('Match point!');
    // Two players on a portrait phone read one ribbon each, past their own end.
    expect(all('beach-ribbon').map(d => turnOf(d.node)[0].rotate)).toEqual(['0deg', '180deg']);
    const f = framing();
    expect(all('beach-ribbon')[0].rect.y).toBeGreaterThan(f.court.y + f.court.height);
    expect(all('beach-ribbon')[1].rect.y + 32).toBeLessThan(f.court.y);
    place({ points: [4, 2], balls: [breathing(0, 1.2), goalBall(1, 90)] });
    await frame();
    expect(state().points).toEqual([4, 3]);
    expect(has('beach-ribbon')).toBe(false);
    expect(has('beach-pop')).toBe(true);
  });

  it('shows "Phew!" beside Bibi from her 6th return until the next point, and never for two players', async () => {
    await mount();
    // Bibi waits under a slow straight ball, so her 6th return is a real one.
    place({ bibi: { ...state().bibi, returns: 5 }, balls: [rolling(180, 96, -240)] });
    await frame();
    expect(has('beach-phew')).toBe(false);
    await frames(0.1);
    expect(state().bibi.returns).toBe(6);
    expect(words('beach-phew')).toBe('Phew!');
    const f = framing(), r = rectOf('beach-phew');
    expect(inside(r, f.court)).toBe(true);
    // It stands behind her paddle, whose back edge is at y = 55 u.
    expect(screenToCourt(f, r.x, r.y + r.height).y).toBeLessThan(55);
    place({ balls: [goalBall(0)] });
    await frame();
    expect(state().bibi.returns).toBe(0);
    expect(has('beach-phew')).toBe(false);
    await mount(TWO);
    place({ bibi: { ...state().bibi, returns: 6 } });
    await frame();
    expect(has('beach-phew')).toBe(false);
  });

  it('holds every overlay still while the match is paused', async () => {
    await mount();
    place({ balls: [breathing(0, 0.3)] });
    await frame();
    const was = JSON.stringify(tree!.toJSON());
    await update({ active: false });
    for (let i = 0; i < 60; i++) await frame();
    expect(JSON.stringify(tree!.toJSON())).toBe(was);
  });

  it('only fades under Reduce Motion, and with motion on grows and pulses without ever passing its own size', async () => {
    for (const reduced of [false, true]) {
      runtime.reduced = reduced;
      await mount(TWO);
      place({ points: [3, 0], balls: [goalBall(0)] });
      const seen = { scales: new Set<number>(), spots: new Set<string>(), fades: new Set<unknown>() };
      for (let i = 0; i < 110; i++) {
        await frame();
        for (const id of ['beach-pop', 'beach-ribbon']) for (const d of all(id)) {
          seen.scales.add(turnOf(d.node)[1].scale);
          seen.fades.add(flat(d.node.props.style).opacity);
          seen.spots.add(`${id} ${turnOf(d.node)[0].rotate} ${d.rect.x} ${d.rect.y}`);
        }
      }
      place({ points: [4, 0], balls: [goalBall(0)] });
      for (let i = 0; i < 90; i++) {
        await frame();
        for (const id of ['beach-banner-0', 'beach-banner-1']) if (has(id)) seen.scales.add(turnOf(all(id)[0].node)[1].scale);
      }
      expect(Math.max(...seen.scales)).toBe(1);
      if (reduced) expect([...seen.scales]).toEqual([1]);
      else expect(seen.scales.size).toBeGreaterThan(6);
      // The pop and both ribbons stay in their one place, and fade.
      expect(seen.spots.size).toBe(3);
      expect(seen.fades.size).toBeGreaterThan(3);
    }
  });
});

describe('the match-end banners', () => {
  it('faces the winner with "<Winner> wins!" and the other player with "Great match!", for the 1.60 s celebration', async () => {
    for (const winner of [0, 1] as const) {
      runtime.readerOn = true;
      runtime.said = [];
      const onResult = vi.fn();
      await mount({ ...TWO, onResult });
      await act(async () => { await Promise.resolve(); });
      place({ points: winner === 0 ? [4, 2] : [2, 4], balls: [goalBall(winner)] });
      await frame();
      const seats = [0, 1].map(i => all(`beach-banner-${i}`)[0]);
      expect(seats.map(d => text(d.node))).toEqual(winner === 0 ? ['Wren Atoll wins!', 'Great match!'] : ['Great match!', 'Juno Reef wins!']);
      // Seat 0 reads its own upright in the lower half, and Seat 1 reads its own turned round in the upper half.
      expect(seats.map(d => turnOf(d.node)[0].rotate)).toEqual(['0deg', '180deg']);
      const f = framing(), middle = f.court.y + f.court.height / 2;
      expect(seats[0].rect.y).toBeGreaterThanOrEqual(middle);
      expect(seats[1].rect.y + seats[1].rect.height).toBeLessThanOrEqual(middle);
      for (const d of seats) {
        expect(inside(d.rect, f.court)).toBe(true);
        expect(d.node.props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true });
      }
      let shown = 0;
      for (; has('beach-banner-0') && shown < 200; shown++) await frame();
      expect(Math.abs(shown * FRAME - 1.6)).toBeLessThan(2 * FRAME);
      expect(onResult).toHaveBeenCalledTimes(1);
      // The result line BB1.13 announces is the only one a screen reader hears.
      expect(runtime.said.filter(w => /wins/.test(w))).toHaveLength(1);
    }
  });

  it('shows "What a splash!" on a solo win, "Good match, Bibi!" on a loss, and nothing when Free Play is finished', async () => {
    for (const [scorer, line] of [[0, 'What a splash!'], [1, 'Good match, Bibi!']] as const) {
      await mount();
      place({ points: scorer === 0 ? [4, 1] : [1, 4], balls: [goalBall(scorer)] });
      await frame();
      expect(words('beach-banner-0')).toBe(line);
      expect(turnOf(all('beach-banner-0')[0].node)[0].rotate).toBe('0deg');
      expect(has('beach-banner-1')).toBe(false);
    }
    const onResult = vi.fn();
    await mount({ level: 'endless', onResult });
    await act(async () => all('beach-finish')[0].node.findAll(n => (n.type as unknown) === 'Button')[0].props.onPress());
    await frame();
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(has('beach-banner-0') || has('beach-finish')).toBe(false);
  });

  it('keeps the banners clear of a ball still lying on the court, and fits a name of 24 wide letters', async () => {
    const wide = 'W'.repeat(24);
    for (const v of HUD_VIEWS) {
      await show(v, { names: [wide, v.mode === 'solo' ? 'Bibi' : wide] });
      for (let y = 20; y <= 580; y += 20) {
        place({ phase: 'celebrate', party: PARTY_TICKS / 2, winner: 0, points: [5, 2], balls: [breathing(0, 0), rolling(180, y)] });
        await frame();
        const f = framing(), ball = runtime.frame!.balls[0];
        // The ball is where it was placed. BB1.15's effects also hand it the rolling angle it keeps while it lies still.
        expect(ball).toMatchObject({ x: 180, y });
        for (const i of [0, 1]) for (const d of all(`beach-banner-${i}`)) {
          expect(gapTo(f, d.rect, discs(f, ball).drawn), `${v.tag} ball at ${y}`).toBeGreaterThan(0);
          const label = d.node.findAll(n => (n.type as unknown) === 'Text')[0], size = flat(label.props.style).fontSize as number;
          // The whole line fits inside its one or two lines, with the banner's own padding taken off.
          expect(size * emsOf(text(label)), v.tag).toBeLessThanOrEqual(label.props.numberOfLines * (d.rect.width - 36));
          expect(size * 1.2 * label.props.numberOfLines, v.tag).toBeLessThanOrEqual(d.rect.height - 8 + 1e-6);
          expect(size, v.tag).toBeGreaterThan(9);
        }
      }
    }
  });
});

/** The controls and fixed pieces, which a live ball may pass but never reach. */
const FIXED = ['beach-pause', 'beach-scores', 'beach-score-0', 'beach-score-1', 'beach-finish', 'beach-ribbon', 'beach-count-by'] as const;
const HIGH_FIVES = beachLevel('learn-8');

describe('live balls', () => {
  it('keeps Pause, the scores, Finish and Match point 4 pt clear of a ball sweeping either side wall or the middle, on every viewport', async () => {
    for (const v of HUD_VIEWS) for (const level of v.mode === 'solo' ? [W1, HIGH_FIVES, 'endless'] as const : [W1, HIGH_FIVES]) {
      await show(v, { level });
      const f = framing(), counted = level === HIGH_FIVES;
      let gap = Infinity, reach = Infinity;
      for (const x of [346, 180, 14]) for (let y = -12; y <= 612; y += 8) {
        // Counting Coast has one ball, so its subtitle is checked against a live ball, and its ribbon comes with none.
        place({ phase: 'play', points: [4, 3], balls: counted ? [rolling(x, y, 6)] : [breathing(0, 1.2), rolling(x, y, 6)], bibi: { ...state().bibi, returns: 0 } });
        await frame();
        const ball = runtime.frame!.balls.at(-1)!;
        expect(ball.x).toBe(x);
        const drawn = hosts(), disc = discs(f, ball);
        for (const id of FIXED) for (const d of drawn.filter(h => h.node.props.testID === id)) {
          gap = Math.min(gap, gapTo(f, d.rect, disc.drawn));
          reach = Math.min(reach, gapTo(f, d.rect, disc.reach));
          expect(rectsOverlap(d.rect, f.court), `${v.tag} ${id}`).toBe(false);
        }
      }
      expect([has('beach-ribbon'), has('beach-count-by')], v.tag).toEqual([level === W1, counted]);
      expect(gap, `${v.tag} drawn ball`).toBeGreaterThanOrEqual(4 - 1e-6);
      // The same holds for the farthest the ball could reach toward any side: 1.16 times its size and 6 u of sun shift.
      expect(reach, `${v.tag} farthest reach`).toBeGreaterThanOrEqual(4 - 1e-3);
    }
  });

  it('keeps the pop and the ribbon off Ball 2 passing the paddle on the frame Ball 1 scores, on every viewport', async () => {
    let pops = 0;
    for (const v of HUD_VIEWS) {
      await show(v);
      const f = framing();
      for (const end of [0, 1] as const) for (const splash of [14, 180, 346]) {
        for (const y of end === 0 ? [512, 535, 560, 585, 611] : [88, 65, 40, 15, -11]) for (let x = 14; x <= 346; x += 41.5) {
          // Ball 1 leaves through this end on the very frame that draws Ball 2 here.
          const scorer = end === 0 ? 1 : 0;
          place({ phase: 'play', winner: null, points: [1, 1], balls: [goalBall(scorer, splash), rolling(x, y, end === 0 ? 6 : -6)], paddles: [{ ...state().paddles[0], x: 180 }, { ...state().paddles[1], x: 180 }] });
          await frame();
          const tag = `${v.tag} end ${end} splash ${splash} Ball 2 at ${x}, ${y}`;
          const ball = runtime.frame!.balls.at(-1)!, drawn = hosts(), pop = drawn.filter(d => d.node.props.testID === 'beach-pop');
          if (pop.length !== 1) throw new Error(`${tag}: ${pop.length} pops`);
          pops++;
          const disc = discs(f, ball);
          if (!(gapTo(f, pop[0].rect, disc.drawn) > 0 && gapTo(f, pop[0].rect, disc.reach) >= 0)) throw new Error(`${tag}: the pop touches Ball 2`);
          for (const id of FIXED) for (const d of drawn.filter(h => h.node.props.testID === id)) if (rectsOverlap(d.rect, pop[0].rect)) throw new Error(`${tag}: the pop covers ${id}`);
          if (pop[0].node.props.pointerEvents !== 'none') throw new Error(`${tag}: the pop takes touches`);
        }
      }
      // Match point over the same end band, with a ball passing it.
      for (const y of [-11, 15, 40, 65, 88, 512, 535, 560, 585, 611]) for (let x = 14; x <= 346; x += 83) {
        place({ points: [4, 3], balls: [breathing(0, 1.2), rolling(x, y, y > 300 ? 6 : -6)] });
        await frame();
        const ribbons = all('beach-ribbon');
        expect(ribbons.length, v.tag).toBeGreaterThan(0);
        for (const d of ribbons) expect(gapTo(f, d.rect, discs(f, runtime.frame!.balls.at(-1)!).drawn), `${v.tag} ${x}, ${y}`).toBeGreaterThan(0);
      }
    }
    expect(pops).toBe(HUD_VIEWS.length * 2 * 3 * 5 * 9);
  });

  it('keeps Counting Coast\'s "+5" off the subtitle, the scores and Pause, wherever the ball leaves, on every viewport', async () => {
    let pops = 0;
    for (const v of HUD_VIEWS) {
      await show(v, { level: HIGH_FIVES });
      for (const scorer of [0, 1] as const) for (let splash = 14; splash <= 346; splash += 41.5) {
        place({ phase: 'play', winner: null, points: [2, 2], balls: [goalBall(scorer, splash)] });
        await frame();
        const drawn = hosts(), pop = drawn.filter(d => d.node.props.testID === 'beach-pop');
        expect(pop, v.tag).toHaveLength(1);
        expect(text(pop[0].node), v.tag).toBe('+5');
        expect(pop[0].node.props.pointerEvents, v.tag).toBe('none');
        for (const id of FIXED) for (const d of drawn.filter(h => h.node.props.testID === id)) expect(rectsOverlap(d.rect, pop[0].rect), `${v.tag} ${id}`).toBe(false);
        pops++;
      }
    }
    expect(pops).toBe(HUD_VIEWS.length * 2 * 9);
  });

  it('gives two pops at one end a lane each, and leaves the first where it is', async () => {
    for (const v of HUD_VIEWS) {
      await show(v);
      for (const scorer of [0, 1] as const) {
        place({ points: [1, 1], balls: [rolling(60, 300, 6), breathing(scorer, 0.4, 170)] });
        await frame();
        const first = rectOf('beach-pop');
        place({ balls: [goalBall(scorer, 190), breathing(scorer, 0.4, 170)] });
        await frame();
        const pops = all('beach-pop').map(d => d.rect);
        expect(pops, v.tag).toHaveLength(2);
        expect(rectsOverlap(pops[0], pops[1]), v.tag).toBe(false);
        expect(pops[0], v.tag).toEqual(first);
      }
    }
  });

  it('moves "Phew!" out of the way of a ball going past Bibi, or hides it', async () => {
    let shown = 0;
    for (const v of HUD_VIEWS.filter(view => view.mode === 'solo')) {
      await show(v);
      const f = framing();
      for (const bibi of [43, 180, 317]) for (let x = 14; x <= 346; x += 41.5) for (const y of [-11, 5, 20, 40, 60]) {
        place({ balls: [rolling(x, y, -6)], bibi: { ...state().bibi, returns: 7 }, paddles: [state().paddles[0], { ...state().paddles[1], x: bibi }] });
        await frame();
        for (const d of all('beach-phew')) {
          shown++;
          expect(gapTo(f, d.rect, discs(f, runtime.frame!.balls[0]).drawn), `${v.tag} ${x}, ${y}`).toBeGreaterThan(0);
        }
      }
    }
    expect(shown).toBe(HUD_VIEWS.filter(view => view.mode === 'solo').length * 3 * 9 * 5);
  });
});

describe('touches', () => {
  /** Puts a finger down at a screen point the way the device would: on the topmost element there. */
  async function tap(id: number, x: number, y: number) {
    const top = touched(hosts(), x, y);
    if (!top || (top.type as unknown) !== 'touch-area') return top;
    await act(async () => runtime.surface!.down(id, x, y));
    await frame();
    return top;
  }
  const middle = (r: Rect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
  const onCourt = (r: Rect) => rectsOverlap(r, framing().court);

  it('reaches the paddle of its own half anywhere on the court, and right over a pop, the ribbon, "Phew!" and the banner', async () => {
    const over = new Set<string>();
    for (const v of HUD_VIEWS) {
      const onPause = vi.fn();
      await show(v, { onPause });
      const fixtures: [string, Partial<BeachPlayState>][] = [
        ['beach-pop', { points: [1, 1], balls: [breathing(0, 0.3, 120)] }],
        ['beach-pop', { points: [1, 1], balls: [breathing(1, 0.3, 120)] }],
        ['beach-ribbon', { points: [4, 1], balls: [breathing(1, 1.2)] }],
        ...(v.mode === 'solo' ? [['beach-phew', { points: [1, 1], balls: [rolling(180, 300, 6)], bibi: { ...state().bibi, returns: 6 } }] as [string, Partial<BeachPlayState>]] : []),
      ];
      for (const [id, fixture] of fixtures) {
        place(fixture);
        await frame();
        const f = framing();
        for (const d of all(id)) {
          over.add(`${id} ${onCourt(d.rect) ? 'on' : 'off'} the court`);
          const [x, y] = middle(d.rect), at = screenToCourt(f, x, y), seat = v.mode === 'solo' || at.y >= 300 ? 0 : 1;
          const top = await tap(9, x, y);
          expect(top?.type as unknown, `${v.tag} ${id}`).toBe('touch-area');
          expect(state().paddles[seat].finger, `${v.tag} ${id}`).toMatchObject({ id: 9 });
          expect(state().paddles[seat === 0 ? 1 : 0].finger, `${v.tag} ${id}`).toBeNull();
          await act(async () => runtime.surface!.up(9));
          await frame();
        }
      }
      // Every point of the court, edge to edge, with a pop, the scores and the controls all drawn.
      place({ points: [4, 3], balls: [breathing(0, 0.3, 180), rolling(60, 300, 6)] });
      await frame();
      const f = framing(), drawn = hosts();
      for (let y = 0; y <= 600; y += 20) for (let x = 0; x <= 360; x += 20) {
        const p = courtToScreen(f, x, y);
        if ((touched(drawn, p.x, p.y)?.type as unknown) !== 'touch-area') throw new Error(`${v.tag}: a touch at ${x}, ${y} misses the court`);
      }
      expect(onPause, v.tag).not.toHaveBeenCalled();
      // The trace itself is real: a touch on the board's own Pause does reach it.
      if (v.overlayTop === 0) expect(touched(drawn, ...middle(rectOf('beach-pause')))?.parent?.props.testID, v.tag).toBe('beach-pause');
    }
    expect([...over].sort()).toEqual(['beach-phew on the court', 'beach-pop off the court', 'beach-pop on the court', 'beach-ribbon off the court']);
    // The banner comes down over a finished match, and still lets a touch through.
    await mount(TWO);
    place({ points: [4, 2], balls: [goalBall(0)] });
    await frame();
    expect(touched(hosts(), ...middle(rectOf('beach-banner-0')))?.type as unknown).toBe('touch-area');
  });

  it('drives both paddles at once through two pops, with a third finger ignored', async () => {
    await mount({ ...TWO, width: 744, height: 1089 });
    place({ points: [1, 1], balls: [breathing(0, 0.3, 100), breathing(1, 0.3, 260)] });
    await frame();
    const f = framing(), pops = all('beach-pop');
    expect(pops.every(d => onCourt(d.rect))).toBe(true);
    for (const [i, d] of pops.entries()) await tap(i + 1, ...middle(d.rect));
    const other = courtToScreen(f, 300, 560);
    await tap(3, other.x, other.y);
    await frames(0.3);
    const at = pops.map(d => screenToCourt(f, ...middle(d.rect)));
    for (const [i, p] of at.entries()) {
      const seat = p.y >= 300 ? 0 : 1;
      expect(state().paddles[seat].finger?.id).toBe(i + 1);
      expect(state().paddles[seat].x).toBeCloseTo(p.x, 3);
    }
  });
});
