/**
 * PP1.14 (every way to play): the 3D Palm Patrol and 3D Number Grove boards as React mounts them, on the web
 * build's input paths. The GL surface, the grove and the touch surface are stand-ins that record what the board
 * asks of them; every round is real, on a proved seed. Covers finishing a level of every world, Endless and every
 * Number Grove level by touch and by keyboard; VoiceOver playing Number Grove end to end and hearing the arcade;
 * turning an iPad or a phone mid-wave, which changes no rule; Helper switched on the Pause sheet mid-wave in every
 * world and Endless (mid-telegraph, and off after three hits); Reduce Motion reaching the grove; and no network
 * call in any of it.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroveView } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import type { PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import type { GroveStageView } from '../src/arcade/games/palm-patrol/play/groveScene';
import type { StageView } from '../src/arcade/games/palm-patrol/play/scene';
import type { PatrolSurfaceProps } from '../src/arcade/games/palm-patrol/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { ArcadeLevel, ArcadeResult, LevelId } from '../src/arcade/types';

const runtime = vi.hoisted(() => ({
  os: 'web',
  reader: false,
  reduced: false,
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | PatrolView | GroveView,
  frames: [] as (StageView | GroveStageView)[],
  surface: [] as PatrolSurfaceProps[],
  keys: {} as Record<string, ((e: unknown) => void)[]>,
  said: [] as string[],
  runs: [] as unknown[],
  net: [] as string[],
}));
vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  Platform: { get OS() { return runtime.os; } },
  AccessibilityInfo: {
    announceForAccessibility: (s: string) => runtime.said.push(s),
    // A reader sent to a text reads that text.
    sendAccessibilityEvent: (node: { props: { children: string } }, event: string) => { if (event === 'focus') runtime.said.push(node.props.children); },
    isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
    addEventListener: () => ({ remove() {} }),
  },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
const stage = vi.hoisted(() => class {
  grove = { setAtmosphere() {} };
  update(v: PatrolView | GroveView, o: StageView | GroveStageView) {
    runtime.view = v;
    runtime.frames.push(o);
  }
  render() {}
  dispose() {}
});
vi.mock('../src/arcade/games/palm-patrol/play/scene', () => ({ PatrolStage: stage }));
vi.mock('../src/arcade/games/palm-patrol/play/groveScene', () => ({ NumberGroveStage: stage }));
vi.mock('../src/arcade/games/palm-patrol/play/Surface', () => ({
  PatrolSurface: (p: PatrolSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));
// The boards' own rounds, kept so a test can read the rules' state the board is playing.
vi.mock('../src/arcade/games/palm-patrol/play/controller', async (real) => {
  const m = await real<typeof import('../src/arcade/games/palm-patrol/play/controller')>();
  return { ...m, PatrolRun: class extends m.PatrolRun { constructor(...a: ConstructorParameters<typeof m.PatrolRun>) { super(...a); runtime.runs.push(this); } } };
});
vi.mock('../src/arcade/games/palm-patrol/play/groveRun', async (real) => {
  const m = await real<typeof import('../src/arcade/games/palm-patrol/play/groveRun')>();
  return { ...m, GroveRun: class extends m.GroveRun { constructor(...a: ConstructorParameters<typeof m.GroveRun>) { super(...a); runtime.runs.push(this); } } };
});

const { PatrolBoard } = await import('../src/arcade/games/palm-patrol/play/Board');
const { NumberGroveBoard } = await import('../src/arcade/games/palm-patrol/play/GroveBoard');
const { patrolLevel, patrolLevels, courseFor } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { groveLevel, groveLevels, SLOT_X } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { solvePrompt } = await import('../src/arcade/games/palm-patrol/patrol/numberGroveBot');
const { helperSwitchProblems } = await import('../src/arcade/games/palm-patrol/patrol/prove');
const { END_BEAT_TICKS, TICKS_PER_SECOND } = await import('../src/arcade/games/palm-patrol/patrol/tuning');
const { TAP_TO_CONTINUE } = await import('../src/arcade/games/palm-patrol/patrol/view');
const { groveFraming, groveToScreen, PLAYFIELD_W, PLAYFIELD_H } = await import('../src/arcade/games/palm-patrol/three/view');
const { stageInsets } = await import('../src/arcade/games/palm-patrol/play/framing');
const { palmHeaderMode } = await import('../src/arcade/games/palm-patrol/play/header');
const { resetTip } = await import('../src/arcade/games/palm-patrol/play/tip');
const { CROWN_WORDS, DIVE_WORDS, waveWords } = await import('../src/arcade/games/palm-patrol/play/voice');
const { GROVE_DONE, nextFactWords, spokenPrompt } = await import('../src/arcade/games/palm-patrol/play/numberGrove');
const { botRound, driveTicks, KeyboardChild } = await import('./helpers/palm-drive');

type Run = import('../src/arcade/games/palm-patrol/play/controller').PatrolRun;
type GRun = import('../src/arcade/games/palm-patrol/play/groveRun').GroveRun;
type Level = NonNullable<ReturnType<typeof patrolLevel>>;
type Results = { result: ArcadeResult; helped: boolean }[];

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'web', reader: false, reduced: false, gl: null, view: null, frames: [], surface: [], keys: {}, said: [], runs: [], net: [] });
  resetTip();
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => { (runtime.keys[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: (e: unknown) => void) => { runtime.keys[type] = (runtime.keys[type] ?? []).filter((k) => k !== fn); },
  });
  // Offline: every way the app could reach the network fails, and is recorded.
  const refuse = (what: string) => { runtime.net.push(what); throw new Error(`offline: ${what}`); };
  vi.stubGlobal('fetch', (url: unknown) => refuse(`fetch ${String(url)}`));
  vi.stubGlobal('XMLHttpRequest', class { open(_m: string, url: string) { refuse(`xhr ${url}`); } send() { refuse('xhr send'); } });
  vi.stubGlobal('WebSocket', class { constructor(url: string) { refuse(`websocket ${url}`); } });
  vi.stubGlobal('EventSource', class { constructor(url: string) { refuse(`eventsource ${url}`); } });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  // Nothing in any round reached for the network.
  expect(runtime.net).toEqual([]);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Screen = { w: number; h: number; top: number };
const PHONE: Screen = { w: 390, h: 844, top: 47 };
/** The header's `overlayTop` on a screen: the 48 pt bar under the top safe area, or 0 beside a "side" header. */
const overlayOf = (s: Screen, level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless' = 'endless') =>
  palmHeaderMode(level, { width: s.w, height: s.h, players: 1 }, new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'])) === 'side' ? 0 : s.top + 48;
const framingOf = (s: Screen, overlayTop: number) => groveFraming(s.w, s.h, stageInsets(overlayTop));

type Mounted = { results: Results; ends: number; screen: Screen; overlayTop: number; props: Record<string, unknown> };
let mounted: Mounted;

async function mountPatrol(level: Level | 'endless', o: { helper?: boolean; screen?: Screen } = {}) {
  const screen = o.screen ?? PHONE, overlayTop = overlayOf(screen, level);
  mounted = { results: [], ends: 0, screen, overlayTop, props: {} };
  const m = mounted;
  m.props = { level, seed: 0, helper: o.helper ?? false, active: true, outfit: 'island', onTone: () => {}, width: screen.w, height: screen.h, overlayTop,
    onResult: (result: ArcadeResult, helped: boolean) => m.results.push({ result, helped }), onEnd: () => { m.ends++; } };
  await act(async () => { tree = create(<PatrolBoard {...(m.props as React.ComponentProps<typeof PatrolBoard>)} />); });
  return runtime.runs[runtime.runs.length - 1] as Run;
}
async function mountGrove(id: string, o: { helper?: boolean; screen?: Screen } = {}) {
  const screen = o.screen ?? PHONE, level = groveLevel(id as LevelId)!, overlayTop = overlayOf(screen, level);
  mounted = { results: [], ends: 0, screen, overlayTop, props: {} };
  const m = mounted;
  m.props = { level, seed: 0, helper: o.helper ?? false, active: true, outfit: 'island', onTone: () => {}, width: screen.w, height: screen.h, overlayTop,
    onResult: (result: ArcadeResult, helped: boolean) => m.results.push({ result, helped }), onEnd: () => { m.ends++; } };
  await act(async () => { tree = create(<NumberGroveBoard {...(m.props as React.ComponentProps<typeof NumberGroveBoard>)} />, { createNodeMock: (e) => e }); });
  return runtime.runs[runtime.runs.length - 1] as GRun;
}
async function rerender(extra: Record<string, unknown>) {
  mounted.props = { ...mounted.props, ...extra };
  const p = mounted.props;
  const el = 'level' in p && (p.level as { world?: string }).world === 'learn'
    ? <NumberGroveBoard {...(p as React.ComponentProps<typeof NumberGroveBoard>)} /> : <PatrolBoard {...(p as React.ComponentProps<typeof PatrolBoard>)} />;
  await act(async () => tree!.update(el));
}
/** One drawn frame of `ticks` ticks (0 while the board is paused). */
async function frame(ticks = 5) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? ticks / TICKS_PER_SECOND : 0));
}
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const byId = (id: string) => all((n) => n.props.testID === id)[0];
const has = (id: string) => all((n) => n.props.testID === id).length > 0;
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const button = (words: string) => all((n) => (n.type as unknown) === 'Button' && text(n) === words)[0];
const surface = () => runtime.surface[runtime.surface.length - 1];
const terminal = (r: Run) => ['cleared', 'over', 'stopped'].includes(r.state.phase);
const key = async (type: 'keydown' | 'keyup', code: string) => {
  await act(async () => { for (const k of runtime.keys[type] ?? []) k({ code, repeat: false, target: null, preventDefault() {} }); });
};

/** Touch on the web: the bot's touches, in points across the board, through the touch surface. */
async function playByTouch(run: Run, inputs: Parameters<typeof driveTicks>[1], until?: () => boolean) {
  const f = framingOf(mounted.screen, mounted.overlayTop);
  const sx = (x: number) => groveToScreen(f, x, 0).x;
  await driveTicks({
    tick: () => run.state.tick,
    done: () => terminal(run),
    stamp: () => `${run.state.tick}:${run.state.phase}:${run.state.beat}:${run.state.count}`,
    frame: (n) => frame(n),
    input: async (i) => {
      const s = surface();
      await act(async () => {
        if (i.type === 'down') s.down(i.id, sx(i.x));
        else if (i.type === 'move') s.move(i.id, sx(i.x));
        else if (i.type === 'up') s.up(i.id);
        else throw new Error(`no ${i.type} from the bot`);
      });
    },
  }, inputs, { chunk: 15, until });
}
/** Plays out the ending or clear beat. */
async function finishBeat(run: Run) {
  for (let i = 0; i < 400 && !terminal(run); i++) await frame();
  await frame();
}

/** Keyboard on the web: a child watching the grove, holding the arrows (or A and D) and a toss key. */
async function playByKeys(run: Run, codes: { left: string; right: string; toss: string }, until?: () => boolean) {
  const child = new KeyboardChild();
  const held = { left: false, right: false, toss: false };
  await frame();
  for (let f = 0; f < 60 * 300 && !terminal(run) && !(until?.() ?? false); f++) {
    const want = child.keys(runtime.view as PatrolView, run.state.tick);
    for (const k of ['left', 'right', 'toss'] as const) if (want[k] !== held[k]) {
      held[k] = want[k];
      await key(want[k] ? 'keydown' : 'keyup', codes[k]);
    }
    await frame();
  }
  for (const k of ['left', 'right', 'toss'] as const) if (held[k]) await key('keyup', codes[k]);
}

const KEY_SETS = [
  { left: 'ArrowLeft', right: 'ArrowRight', toss: 'Space' },
  { left: 'KeyA', right: 'KeyD', toss: 'ArrowUp' },
  { left: 'ArrowLeft', right: 'KeyD', toss: 'KeyW' },
];

describe('finishing by touch on the web: a level in every world, Endless and every Number Grove level', () => {
  for (const id of ['w1-3', 'w2-6', 'w3-8', 'w4-2', 'w5-3', 'w6-8']) {
    it(`clears ${id} with 3 stars through the touch surface`, async () => {
      const level = patrolLevel(id as LevelId)!, bot = botRound(level, 0, false);
      const run = await mountPatrol(level);
      await playByTouch(run, bot.inputs);
      await finishBeat(run);
      expect(run.state.phase).toBe('cleared');
      expect(run.state.score).toBe(bot.state.score);
      expect(mounted.results).toHaveLength(1);
      expect(mounted.results[0].result).toMatchObject({ cleared: true, outcome: 'cleared', stars: 3 });
    });
  }

  it('plays Endless through the Crown wave by touch, then Finish ends it with the score kept', async () => {
    const bot = botRound('endless', 0, false, { until: (s) => s.wave > 6 });
    const run = await mountPatrol('endless');
    await playByTouch(run, bot.inputs, () => run.state.wave > 6);
    expect(run.state.wave).toBe(7);
    expect(run.state.lives.hit).toBe(0);
    await act(async () => (button('Finish').props.onPress as () => void)());
    await finishBeat(run);
    expect(run.state.phase).toBe('stopped');
    expect(mounted.results[0].result.score).toBe(run.state.score);
    expect(run.state.score).toBeGreaterThan(0);
  });

  for (const level of groveLevels) {
    it(`matches every fact of ${level.id} by tapping the beetles`, async () => {
      const run = await mountGrove(level.id);
      for (let fact = 0; fact < level.facts; fact++) {
        for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
        const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt));
        await act(async () => (byId(`grove-beetle-${slot + 1}`).props.onPressIn as () => void)());
        for (let i = 0; i < 300 && run.state.matched === fact; i++) await frame();
      }
      for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
      expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
      expect(mounted.results[0].helped).toBe(false);
    });
  }

  it('answers by sliding along the beach and tapping there too (learn-2)', async () => {
    const run = await mountGrove('learn-2');
    const f = framingOf(PHONE, mounted.overlayTop);
    for (let fact = 0; fact < run.state.matched + groveLevel('learn-2')!.facts && run.state.phase === 'play'; fact++) {
      for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
      if (run.state.phase !== 'play') break;
      const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt));
      const x = groveToScreen(f, SLOT_X[slot], 0).x, matched = run.state.matched;
      await act(async () => surface().down(7, x));
      await frame();
      await act(async () => surface().up(7));
      for (let i = 0; i < 300 && run.state.matched === matched; i++) await frame();
    }
    for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
    expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
  });
});

describe('finishing by keyboard on the web: a level in every world, Endless and every Number Grove level', () => {
  const levels = ['w1-8', 'w2-1', 'w3-4', 'w4-8', 'w5-1', 'w6-7'];
  levels.forEach((id, i) => {
    const codes = KEY_SETS[i % KEY_SETS.length];
    it(`clears ${id} holding ${codes.left}, ${codes.right} and ${codes.toss}`, async () => {
      const run = await mountPatrol(patrolLevel(id as LevelId)!);
      await playByKeys(run, codes);
      await finishBeat(run);
      expect(run.state.phase).toBe('cleared');
      expect(mounted.results[0].result).toMatchObject({ cleared: true, outcome: 'cleared' });
      expect(run.state.lives.hit).toBe(0);
    });
  });

  it('plays Endless by keyboard past the first dives, then Finish (the focused button) ends it', async () => {
    const run = await mountPatrol('endless');
    await playByKeys(run, KEY_SETS[1], () => run.state.wave > 4);
    expect(run.state.wave).toBe(5);
    await act(async () => (button('Finish').props.onPress as () => void)());
    await finishBeat(run);
    expect(run.state.phase).toBe('stopped');
    expect(mounted.results[0].result.score).toBe(run.state.score);
  });

  groveLevels.forEach((level, n) => {
    it(`matches every fact of ${level.id} with keys 1, 2 and 3`, async () => {
      const run = await mountGrove(level.id);
      for (let fact = 0; fact < level.facts; fact++) {
        for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
        const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt));
        const code = `${n % 2 ? 'Numpad' : 'Digit'}${slot + 1}`;
        await key('keydown', code);
        await key('keyup', code);
        for (let i = 0; i < 300 && run.state.matched === fact; i++) await frame();
      }
      for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
      expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
    });
  });

  it('matches every fact of learn-5 by sliding with the arrows and tossing with a fresh Space', async () => {
    const run = await mountGrove('learn-5');
    const facts = groveLevel('learn-5')!.facts;
    for (let fact = 0; fact < facts; fact++) {
      for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
      const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt));
      const target = SLOT_X[slot];
      for (let i = 0; i < 300 && Math.abs(run.state.launcher - target) > 6; i++) {
        const code = run.state.launcher < target ? 'ArrowRight' : 'ArrowLeft';
        await key('keydown', code);
        await frame(1);
        await key('keyup', code);
      }
      await key('keydown', 'Space');
      await frame();
      await key('keyup', 'Space');
      for (let i = 0; i < 300 && run.state.matched === fact; i++) await frame();
    }
    for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
    expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
  });
});

describe('VoiceOver plays Number Grove end to end', () => {
  for (const level of groveLevels) {
    it(`reads the prompt and the three beetle buttons, tosses on activate and says each answer and the end (${level.id})`, async () => {
      Object.assign(runtime, { os: 'ios', reader: true });
      const run = await mountGrove(level.id);
      for (let fact = 0; fact < level.facts; fact++) {
        for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
        const prompt = run.view.prompt;
        expect(byId('grove-prompt').props.accessibilityLabel).toBe(`Math fact ${spokenPrompt(prompt)}`);
        expect(byId('grove-prompt').props.accessibilityRole).toBe('header');
        for (let i = 0; i < 3; i++) {
          const b = byId(`grove-beetle-${i + 1}`);
          expect(b.props.accessibilityRole).toBe('button');
          expect(b.props.accessibilityLabel).toBe(`Beetle ${i + 1}: ${run.view.beetles[i].value}`);
        }
        const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(prompt));
        const shots = run.state.shots;
        await act(async () => (byId(`grove-beetle-${slot + 1}`).props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'activate' } }));
        // Activating a beetle glides the Islander under it (0.14 s) and tosses straight at it, once.
        for (let i = 0; i < 30 && run.state.shots === shots; i++) await frame();
        expect(run.state.shots).toBe(shots + 1);
        for (let i = 0; i < 300 && run.state.matched === fact; i++) await frame();
        for (let i = 0; i < 300 && fact + 1 < level.facts && run.view.prompt === prompt; i++) await frame();
        if (fact + 1 < level.facts) expect(runtime.said).toContain(nextFactWords(run.view.prompt));
      }
      for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
      expect(runtime.said.filter((s) => s === 'Right!')).toHaveLength(level.facts);
      expect(runtime.said.filter((s) => s.startsWith('Next: '))).toHaveLength(level.facts - 1);
      expect(runtime.said[runtime.said.length - 1]).toBe(GROVE_DONE);
      expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
    });
  }

  it('says a wrong answer, and Help\'s "count it together" worked hint, and still finishes', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    const run = await mountGrove('learn-4');
    for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
    const right = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt)), wrong = (right + 1) % 3;
    await act(async () => (byId(`grove-beetle-${wrong + 1}`).props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'activate' } }));
    for (let i = 0; i < 300 && run.state.misses === 0; i++) await frame();
    expect(runtime.said).toContain('Try another');
    for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
    const help = button('Help · count it together');
    expect(help.props.disabled).toBe(false);
    await act(async () => (help.props.onPress as () => void)());
    await frame();
    expect(runtime.said.filter((s) => s === run.view.hint!.text)).toHaveLength(1);
    for (let fact = 0; fact < groveLevel('learn-4')!.facts; fact++) {
      for (let i = 0; i < 300 && !run.view.ready; i++) await frame();
      if (run.state.phase !== 'play') break;
      const slot = run.view.beetles.findIndex((b) => b.value === solvePrompt(run.view.prompt)), matched = run.state.matched;
      await act(async () => (byId(`grove-beetle-${slot + 1}`).props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: 'activate' } }));
      for (let i = 0; i < 300 && run.state.matched === matched; i++) await frame();
    }
    for (let i = 0; i < 200 && !mounted.results.length; i++) await frame();
    expect(runtime.said[runtime.said.length - 1]).toBe(GROVE_DONE);
    expect(mounted.results[0].result.cleared).toBe(true);
    expect(mounted.results[0].helped).toBe(true);
  });
});

describe('VoiceOver in the arcade grove', () => {
  const crownW1 = patrolLevels.find((l) => l.id.startsWith('w1') && Array.from({ length: l.waves }, (_, i) => courseFor(l, 1).wave(i + 1)).some((w) => w.formation === 'crown'))!;

  it('hears each wave, the Crown\'s arrival and the result, and the bar is read when focused, never on every net', async () => {
    Object.assign(runtime, { os: 'ios', reader: true });
    const run = await mountPatrol(crownW1);
    // The screen reader's state arrives after the first render.
    await frame();
    await playByTouch(run, botRound(crownW1, 0, false).inputs);
    await finishBeat(run);
    expect(runtime.said[0]).toBe(waveWords(1, crownW1.waves));
    expect(runtime.said.join(' ')).toContain(CROWN_WORDS);
    expect(runtime.said[runtime.said.length - 1]).toMatch(/^Level cleared! 3 stars\./);
    expect(byId('patrol-hud').props.accessibilityLiveRegion).toBeUndefined();
    expect(byId('patrol-hud').props.accessible).toBe(true);
  });

  it('hears the dive warnings in a later world, and nothing at all while no screen reader is on', async () => {
    for (const reader of [true, false]) {
      Object.assign(runtime, { os: 'ios', reader });
      runtime.said = [];
      const level = patrolLevel('w2-6')!;
      const run = await mountPatrol(level);
      await frame();
      await playByTouch(run, botRound(level, 0, false).inputs);
      await finishBeat(run);
      if (reader) expect(runtime.said.join(' ')).toContain(DIVE_WORDS);
      else expect(runtime.said).toEqual([]);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });
});

/** The rule state a turn must leave alone: everything but Pause's own fields and the drawn frame's leftovers. */
const rules = (r: Run) => {
  const { phase: _p, back: _b, count: _c, carry: _r, finger: _f, target: _t, buffered: _u, event: _e, cue: _q, ...rest } = r.state;
  return JSON.parse(JSON.stringify(rest));
};

describe('turning an iPad or a phone mid-wave keeps the exact same fair 360×600 game', () => {
  const TURNS: [string, Screen, Screen][] = [
    ['iPad mini, portrait to landscape', { w: 744, h: 1133, top: 24 }, { w: 1133, h: 744, top: 24 }],
    ['iPad 10.9", landscape to portrait', { w: 1180, h: 820, top: 24 }, { w: 820, h: 1180, top: 24 }],
    ['phone, portrait to landscape (into the side margins)', { w: 390, h: 844, top: 47 }, { w: 844, h: 390, top: 0 }],
    ['compact phone, landscape 667×375 (side margins) to portrait', { w: 667, h: 375, top: 0 }, { w: 375, h: 667, top: 20 }],
  ];
  for (const [name, from, to] of TURNS) {
    it(`${name}: freezes, comes back through "Tap to continue" and the count, and plays on to the bot's own result`, async () => {
      const level = patrolLevel('w2-6')!, bot = botRound(level, 0, false);
      const run = await mountPatrol(level, { screen: from });
      // Mid-wave, between two of the bot's taps.
      const next = () => bot.inputs.find((x) => x[0] > run.state.tick)?.[0] ?? Infinity;
      await playByTouch(run, bot.inputs, () => run.state.stage === 'fight' && run.state.tick > 4 * TICKS_PER_SECOND && !run.state.finger && next() - run.state.tick > 30);
      expect(run.state.phase).toBe('play');
      const before = rules(run);
      const overlayTop = overlayOf(to, level);
      mounted.screen = to;
      mounted.overlayTop = overlayTop;
      await rerender({ width: to.w, height: to.h, overlayTop });
      await frame();
      expect(run.state.phase).toBe('ready');
      expect(text(byId('patrol-notice'))).toBe(TAP_TO_CONTINUE);
      expect(rules(run)).toEqual(before);
      // The grove is drawn at the new size, the very same 360×600 playfield, whole on screen.
      const drawn = runtime.frames[runtime.frames.length - 1] as StageView;
      expect([drawn.width, drawn.height, drawn.overlayTop]).toEqual([to.w, to.h, overlayTop]);
      const f = framingOf(to, overlayTop);
      expect(f.boxWidth / f.scale).toBeCloseTo(PLAYFIELD_W, 9);
      expect(f.boxHeight / f.scale).toBeCloseTo(PLAYFIELD_H, 9);
      expect(f.boxLeft).toBeGreaterThanOrEqual(8 - 1e-9);
      expect(f.boxTop + f.boxHeight).toBeLessThanOrEqual(to.h + 1e-9);
      expect(f.sideHud).toBe(to.w > to.h && to.h <= 450);
      // A tap brings the calm count, and play goes on from the exact frozen state.
      await act(async () => surface().down(99, to.w / 2));
      await frame();
      await act(async () => surface().up(99));
      expect(run.state.phase).toBe('count');
      for (let i = 0; i < 200 && run.state.phase === 'count'; i++) await frame();
      expect(run.state.phase).toBe('play');
      expect(rules(run)).toEqual(before);
      await playByTouch(run, bot.inputs.filter((x) => x[0] >= run.state.tick));
      await finishBeat(run);
      // The same round the bot played without a turn: rotation changed no rule.
      expect([run.state.phase, run.state.score, run.state.tick, run.state.shots, run.state.landed, run.state.caught, run.state.lives.hit])
        .toEqual([bot.state.phase, bot.state.score, bot.state.tick, bot.state.shots, bot.state.landed, bot.state.caught, bot.state.lives.hit]);
      expect(mounted.results[0].result).toMatchObject({ cleared: true, stars: 3 });
    });
  }
});

/** The shared screen opens the Pause sheet: the board goes inactive and the round pauses. */
async function pauseSheet() {
  await rerender({ active: false });
  await frame();
  expect((runtime.runs[runtime.runs.length - 1] as Run).state.phase).toBe('paused');
}
/** The sheet closes mid-wave: "Tap to continue", a tap, and the 3, 2, 1 count, stopping on the first tick of play. */
async function resumeMidWave(run: Run) {
  await rerender({ active: true });
  await frame(0);
  expect(run.state.phase).toBe('ready');
  // The board takes the tap on its next drawn frame.
  await act(async () => surface().down(98, mounted.screen.w / 2));
  await frame(1);
  await act(async () => surface().up(98));
  expect(run.state.phase).toBe('count');
  for (let i = 0; i < 2000 && run.state.phase === 'count'; i++) await frame(run.state.count > 6 ? 5 : 1);
  expect(run.state.phase).toBe('play');
}

describe('Helper switched on the Pause sheet mid-wave, in every world and Endless', () => {
  const CASES: [string, Level | 'endless'][] = [...['w1-6', 'w2-5', 'w3-6', 'w4-3', 'w5-5', 'w6-8'].map((id) => [id, patrolLevel(id as LevelId)!] as [string, Level]), ['endless', 'endless']];
  for (const [name, level] of CASES) {
    it(`${name}: switching on and off mid-wave keeps the hits, latches helped, and changes speeds on the next tick${name === 'w1-6' ? '' : ', mid-telegraph too'}`, async () => {
      const bot = botRound(level, 0, false, level === 'endless' ? { until: (s) => s.wave > 5 } : {});
      const run = await mountPatrol(level);
      const course = courseFor(level, bot.seed);
      const telegraphing = () => run.state.beetles.some((b) => b.mode === 'tele' && b.left > 3);
      for (const value of [true, false]) {
        const at = name === 'w1-6' ? () => run.state.stage === 'fight' && run.state.tick > (value ? 600 : 1200) : () => run.state.stage === 'fight' && telegraphing();
        await playByTouch(run, bot.inputs.filter((x) => x[0] >= run.state.tick), at);
        expect(at(), `found the moment for Helper ${value ? 'on' : 'off'}`).toBe(true);
        const before = run.state;
        // As a child does it: Pause, switch Helper on the sheet, close the sheet, then "Tap to continue" and the count.
        await pauseSheet();
        await rerender({ helper: value });
        expect(run.state.phase).toBe('paused');
        expect(helperSwitchProblems(before, run.state, null, course, value)).toEqual([]);
        await resumeMidWave(run);
        const after = run.state;
        await frame(1);
        const next = run.state;
        expect(next.tick).toBe(after.tick + 1);
        expect(helperSwitchProblems(before, after, next, course, value)).toEqual([]);
        expect(next.lives.maxHearts).toBe(value ? 5 : 3);
        expect((runtime.view as PatrolView).maxHearts).toBe(value ? 5 : 3);
        if (name !== 'w1-6') expect(before.beetles.some((b) => b.mode === 'tele')).toBe(true);
      }
      expect(run.state.helped).toBe(true);
    });

    if (name === 'w1-6') continue;
    it(`${name}: switching Helper off after three hits ends the round kindly, with helped kept`, async () => {
      const bot = botRound(level, 0, true, { spare: () => true, hold: (s) => (level === 'endless' ? s.wave >= 4 : s.tick > 900), until: (s) => s.lives.hit >= 3 });
      const run = await mountPatrol(level, { helper: true });
      await playByTouch(run, bot.inputs, () => run.state.lives.hit >= 3);
      expect(run.state.lives.hit).toBe(3);
      expect(run.state.lives.hearts).toBe(2);
      const before = run.state;
      await pauseSheet();
      await rerender({ helper: false });
      // The ending beat waits behind the sheet, and its full 1.0 s plays once the sheet closes.
      expect([run.state.phase, run.state.back]).toEqual(['paused', 'queued']);
      expect(helperSwitchProblems(before, run.state, null, courseFor(level, bot.seed), false)).toEqual([]);
      await rerender({ active: true });
      await frame(0);
      expect(run.state.phase).toBe('ending');
      expect(run.state.beat).toBe(END_BEAT_TICKS);
      await finishBeat(run);
      expect(mounted.results).toHaveLength(1);
      expect(mounted.results[0].helped).toBe(true);
      expect(mounted.results[0].result.stars).toBe(0);
    });
  }
});

describe('Reduce Motion reaches the grove, and the count ticks in place', () => {
  it('draws every frame with Reduce Motion, and the 3, 2, 1 count is one still number with no slide', async () => {
    runtime.reduced = true;
    const level = patrolLevel('w2-3')!, bot = botRound(level, 0, false);
    const run = await mountPatrol(level);
    await playByTouch(run, bot.inputs, () => run.state.tick > 5 * TICKS_PER_SECOND && !run.state.finger);
    await rerender({ active: false });
    await rerender({ active: true });
    await act(async () => surface().down(3, 100));
    await frame();
    await act(async () => surface().up(3));
    const counts: number[] = [];
    for (let i = 0; i < 200 && run.state.phase === 'count'; i++) {
      await frame();
      if (has('patrol-count')) {
        const c = byId('patrol-count');
        counts.push(Number(text(c)));
        const style = JSON.stringify(c.props.style);
        expect(style).not.toMatch(/transform|translate|animation/i);
      }
    }
    expect([...new Set(counts)]).toEqual([3, 2, 1]);
    expect(runtime.frames.length).toBeGreaterThan(10);
    for (const f of runtime.frames) expect((f as StageView).reducedMotion).toBe(true);
  });
});
