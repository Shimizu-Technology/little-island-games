/**
 * p1.10 (issue #219): Clever Chicks as React mounts Rail Parade's 3D board. The GL surface and the
 * 3D stage are stand-ins that record what the board asks of them; the round, its controller, its
 * words and its sounds are real. A screen reader plays a served level start to finish with only the
 * four direction actions and hears the right tile, the Islander's square, both tiles, a soft stop,
 * a wrong tile, every tile found and the result; the top bar shows the next tile and, when
 * spelling, the picture and the letter slots; soft stops and wrong tiles make no haptic. A trapped
 * state, played through the round's real controller, is heard making room with the Islander's new
 * square and facing.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import type { RailFraming } from '../src/arcade/games/rail-parade/three/camera';
import type { ParadeSurfaceProps } from '../src/arcade/games/rail-parade/play/touchSurface';
import type { Direction } from '../src/arcade/games/grid/rules';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { ArcadeResult } from '../src/arcade/types';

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

vi.mock('../src/learn/art/Objects', () => ({ PictureObject: 'PictureObject' }));

const { ParadeBoard } = await import('../src/arcade/games/rail-parade/play/Board');
const { paradeLevel } = await import('../src/arcade/games/rail-parade/parade/levels');
const { paradeIn, paradeView } = await import('../src/arcade/games/rail-parade/parade/engine');
const { swipeTo, swipesToTile } = await import('../src/arcade/games/rail-parade/parade/coach');
const { FOUR, toward } = await import('../src/arcade/games/rail-parade/parade/garden');
const { surfaceAction } = await import('../src/arcade/games/rail-parade/play/touchSurface');
const { ParadeRun } = await import('../src/arcade/games/rail-parade/play/controller');
const { LEARN_START_WORDS, MAKE_ROOM } = await import('../src/arcade/games/rail-parade/play/voice');
type LearnLevel = import('../src/arcade/games/rail-parade/parade/levels').LearnLevel;

const FRAME = 1 / 60;
const SPELL = paradeLevel('learn-5') as LearnLevel;
const COUNT = paradeLevel('learn-3') as LearnLevel;
let tree: ReactTestRenderer | undefined;
let tones: [string, boolean | undefined][] = [];
let results: [ArcadeResult, boolean][] = [];
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, state: null, arrows: [], framing: null, reduced: [], surface: [], keys: [], reader: false, readerListeners: [], said: [], settings: {}, written: [], reduceMotion: false, clock: 0 });
  tones = [];
  results = [];
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(level: LearnLevel, seed = 0) {
  await act(async () => {
    tree = create(<ParadeBoard level={level} seed={seed} helper={false} active outfit="island" width={390} height={844}
      onResult={(r, helped) => results.push([r, helped])} onTone={(key, haptic) => tones.push([key, haptic])}/>);
  });
}
async function frame(dt = FRAME) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 390 * 3, 844 * 3, gl.active ? dt : 0));
  return runtime.state!;
}
/** A screen reader's direction action, then frames until the garden rests again. */
async function act4(d: Direction) {
  await act(async () => surfaceAction(d, runtime.surface[runtime.surface.length - 1]));
  for (let i = 0; i < 20; i++) {
    const s = await frame();
    if (s.phase !== 'step') break;
  }
  return runtime.state!;
}
const find = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const textOf = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const said = () => runtime.said.join(' | ');

/** Directions from a resting round to one where `d` meets `goal`, on the real engine; then `d`. */
function wayTo(level: LearnLevel, s0: ParadeState, goal: (s: ParadeState, d: Direction) => boolean): Direction[] {
  const e = paradeIn(level, level.id);
  type Node = { s: ParadeState; path: Direction[] };
  const seen = new Set<string>(), queue: Node[] = [{ s: s0, path: [] }];
  for (let i = 0; i < queue.length && i < 20000; i++) {
    const { s, path } = queue[i];
    for (const d of FOUR) {
      if (goal(s, d)) return [...path, d];
      const t = swipeTo(e, s, d);
      const k = t.body.map((p) => `${p.col},${p.row}`).join(' ');
      if (t.time === s.time || t.collected !== s.collected || seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: t, path: [...path, d] });
    }
  }
  throw new Error('no way there');
}

describe('Clever Chicks by ear', () => {
  it('plays a spelling level start to finish with the four direction actions, hearing everything it needs', async () => {
    runtime.reader = true;
    await mount(SPELL);
    let s = await frame();
    const e = paradeIn(SPELL, SPELL.id);
    const v = paradeView(s), right = v.tiles.find((t) => t.kind === 'target')!, wrong = v.tiles.find((t) => t.kind === 'decoy')!;
    // The start: the word and the letter to find, where the Islander stands, both tiles, and how to move.
    expect(runtime.said[0]).toBe(`Spell ${SPELL.learn.word}. Find the letter ${SPELL.learn.sequence[0]}. You are at column 3, row 8. The right tile, the letter ${right.label}, is at column ${right.col + 1}, row ${right.row + 1}. A wrong tile, the letter ${wrong.label}, is at column ${wrong.col + 1}, row ${wrong.row + 1}. ${LEARN_START_WORDS}`);
    // A soft stop: straight back into Rilla.
    s = await act4('left');
    expect(runtime.said.at(-1)).toBe('Your parade is there. Try another way.');
    // A glide: the Islander's new square.
    const d = swipesToTile(e, s)![0];
    s = await act4(d);
    expect(runtime.said.at(-1)).toMatch(new RegExp(`^You are at column ${s.body[0].col + 1}, row ${s.body[0].row + 1}\\.`));
    // A wrong tile: bounced back, and told what to find first.
    for (const step of wayTo(SPELL, s, (t, dd) => { const p = toward(t.body[0], dd); return !!t.learn!.decoy && p.col === t.learn!.decoy.col && p.row === t.learn!.decoy.row; })) s = await act4(step);
    expect(s.learn!.wrong).toBe(1);
    expect(runtime.said.at(-1)).toBe(`That is the letter ${wrong.label}. Find the letter ${SPELL.learn.sequence[0]} first.`);
    expect(find('parade-note').map(textOf)).toEqual([`Find ${SPELL.learn.sequence[0]} first`]);
    // Every tile in order, with only the four actions.
    for (let n = 0; n < 200 && s.phase === 'wait'; n++) {
      const before = s.collected;
      s = await act4(swipesToTile(e, s)![0]);
      if (s.collected > before && s.phase === 'wait') expect(said()).toContain(`Found the letter ${SPELL.learn.sequence[before]}! `);
    }
    expect(s.phase).toBe('cleared');
    for (let i = 0; i < 60 && !results.length; i++) await frame();
    expect(runtime.said.at(-1)).toBe(`You spelled ${SPELL.learn.word}! 1 wrong tile. 2 stars.`);
    expect(results).toHaveLength(1);
    expect(results[0][0]).toMatchObject({ cleared: true, stars: 2, detail: '3 answers · 1 wrong tile' });
    // A wrong tile: this practice was not on their own.
    expect(results[0][1]).toBe(true);
  });

  it('hears an unfold with the new square and facing when a step leaves no move', async () => {
    const said: string[] = [], run = new ParadeRun(COUNT, COUNT.seeds[0], false);
    const s0 = run.state, body = [{ col: 0, row: 1 }, { col: 1, row: 1 }, { col: 1, row: 0 }, { col: 2, row: 0 }, { col: 3, row: 0 }];
    // The Islander one step from the top left corner, inside its own coil, with both tiles on row 7.
    run.state = { ...s0, body, direction: 'left', collected: 2, score: 80, streak: 2, bestStreak: 2, cue: 'tile', event: 3, learn: { target: { col: 7, row: 7 }, decoy: { col: 4, row: 7 }, wrong: 0, nudge: null } };
    expect(paradeIn(COUNT, COUNT.id).validate(run.state)).toBe(true);
    run.configure({ active: true, helper: false, onHud() {}, onSound() {}, onEnd() {}, onDone() {}, onSay: (w) => said.push(w) });
    run.turn('up');
    for (let i = 0; i < 12; i++) run.step(FRAME);
    expect(run.state.cue).toBe('unfold');
    expect(said.join(' ')).toContain(`${MAKE_ROOM} You are now at column 5, row 6, facing right.`);
    expect(said.join(' ')).toContain('Find 6. The right tile, 6, is at column 8, row 8. A wrong tile, 7, is at column 5, row 8.');
  });
});

describe("Clever Chicks' top bar and feel", () => {
  it('shows the next tile and, when spelling, the picture and the letter slots, and no hearts', async () => {
    await mount(SPELL);
    let s = await frame();
    expect(find('parade-hearts')).toEqual([]);
    expect(find('parade-chicks')).toEqual([]);
    expect(textOf(find('parade-next')[0])).toBe(`NEXT${SPELL.learn.sequence[0]}`);
    expect(find('parade-word')).toHaveLength(1);
    expect(tree!.root.findAll((n) => n.type === ('PictureObject' as never)).map((n) => n.props.name)).toEqual([SPELL.learn.word]);
    expect(textOf(find('parade-slots')[0])).toBe('_ _ _');
    const e = paradeIn(SPELL, SPELL.id);
    for (const d of swipesToTile(e, s)!) s = await act4(d);
    expect(s.collected).toBe(1);
    expect(textOf(find('parade-slots')[0])).toBe(`${SPELL.learn.sequence[0]} _ _`);
    expect(textOf(find('parade-next')[0])).toBe(`NEXT${SPELL.learn.sequence[1]}`);
  });

  it('reads the spelling word once: the picture\'s own name and the letter slots are hidden from screen readers (#392)', async () => {
    await mount(SPELL);
    await frame();
    const word = SPELL.learn.word!;
    const [box] = find('parade-word');
    expect(box.props.accessible).toBe(true);
    expect(box.props.accessibilityLabel).toBe(`Spelling ${word}: ${SPELL.learn.sequence.map(() => 'blank').join(', ')}`);
    // Hidden on iOS, Android and the web alike.
    const hidden = (n: ReactTestInstance) => n.props.accessibilityElementsHidden === true && n.props.importantForAccessibility === 'no-hide-descendants' && n.props['aria-hidden'] === true;
    // What a screen reader can reach by name. The real PictureObject is an accessible view labelled with its
    // name (src/learn/art/Objects.tsx), which the web read out on its own as a bare "cat".
    const names = (n: ReactTestInstance): string[] => {
      if (hidden(n)) return [];
      const own = n.type === ('PictureObject' as never) ? [n.props.name as string] : typeof n.props.accessibilityLabel === 'string' ? [n.props.accessibilityLabel as string] : [];
      return [...own, ...n.children.flatMap((c) => (typeof c === 'string' ? [] : names(c)))];
    };
    const heard = names(find('parade-hud')[0]);
    expect(heard.filter((l) => l.includes(word))).toEqual([box.props.accessibilityLabel]);
    expect(names(box)).toEqual([box.props.accessibilityLabel]);
    // The picture and the slots are still drawn for the eyes.
    expect(hidden(find('parade-word-picture')[0])).toBe(true);
    expect(find('parade-word-picture')[0].findAll((n) => n.type === ('PictureObject' as never))).toHaveLength(1);
    expect(hidden(find('parade-slots')[0])).toBe(true);
    expect(textOf(find('parade-slots')[0])).toBe('_ _ _');
  });

  it('counting levels show the next number and no word', async () => {
    await mount(COUNT);
    await frame();
    // The GL buffer comes in pixels (3x here); the garden is framed in points, 10 by 10, Clever Chicks' closer view.
    expect(runtime.framing).toMatchObject({ width: 390, height: 844, cols: 10, rows: 10, learning: true });
    expect(textOf(find('parade-next')[0])).toBe('NEXT2');
    expect(find('parade-word')).toEqual([]);
  });

  it('makes no haptic on a soft stop or a wrong tile, and a pop on a tile', async () => {
    await mount(SPELL);
    let s = await frame();
    s = await act4('left');
    expect(s.cue).toBe('stop');
    for (const step of wayTo(SPELL, s, (t, dd) => { const p = toward(t.body[0], dd); return !!t.learn!.decoy && p.col === t.learn!.decoy.col && p.row === t.learn!.decoy.row; })) s = await act4(step);
    expect(s.cue).toBe('wrong');
    expect(tones).toContainEqual(['rail-rustle', false]);
    expect(tones).toContainEqual(['rail-boop', false]);
    expect(tones.filter(([k]) => k === 'rail-rustle' || k === 'rail-boop').every(([, h]) => h === false)).toBe(true);
    const e = paradeIn(SPELL, SPELL.id);
    for (const d of swipesToTile(e, s)!) s = await act4(d);
    expect(tones).toContainEqual(['rail-mango', true]);
  });
});
