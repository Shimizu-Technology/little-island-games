/**
 * PP1.06: the 3D Palm Patrol board as React mounts it. The GL surface and the grove are stand-ins that
 * record what the board asks of them; the round itself is real, on a proved seed. Covers the full-bleed
 * grove behind the slim panel-free bar (and the side margins on a short landscape phone), the first-toss
 * tip, touches mapped onto the beach on the next frame, Pause, turning the device, `onEnd` before the
 * result, Finish, the Endless best cheer, keys on the web, the frame meter on the Pause sheet, Play Again
 * with no count, hit flashes (drawn in the grove since PP1.09), and the grove freed with every round.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import type { StageView } from '../src/arcade/games/palm-patrol/play/scene';
import type { PatrolSurfaceProps } from '../src/arcade/games/palm-patrol/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { WorldId } from '../src/arcade/types';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | PatrolView,
  stages: [] as { disposed: boolean; frames: StageView[] }[],
  surface: [] as PatrolSurfaceProps[],
  keys: { keydown: [] as ((e: unknown) => void)[], keyup: [] as ((e: unknown) => void)[] },
  clock: 0,
  meter: true,
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return runtime.os; } }, AccessibilityInfo: {} }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/palm-patrol/play/scene', () => {
  return {
    PatrolStage: class {
      record = { disposed: false, frames: [] as StageView[] };
      grove = { setAtmosphere() {} };
      constructor() { runtime.stages.push(this.record); }
      update(v: PatrolView, o: StageView) {
        runtime.view = v;
        this.record.frames.push(o);
      }
      render() {}
      dispose() { this.record.disposed = true; }
    },
  };
});
vi.mock('../src/arcade/games/palm-patrol/play/Surface', () => ({
  PatrolSurface: (p: PatrolSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { PatrolBoard } = await import('../src/arcade/games/palm-patrol/play/Board');
const { PalmPauseMeter } = await import('../src/arcade/games/palm-patrol/play/PauseMeter');
const { palmTally, resetPalmTally } = await import('../src/arcade/games/palm-patrol/play/meter');
const { resetTip } = await import('../src/arcade/games/palm-patrol/play/tip');
const { patrolLevel } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { BREATHER_NOTICE, TAP_TO_CONTINUE } = await import('../src/arcade/games/palm-patrol/patrol/view');
const { groveFraming, groveToScreen } = await import('../src/arcade/games/palm-patrol/three/view');
const { surfaceLabel, TOSS_TIP } = await import('../src/arcade/games/palm-patrol/play/words');

const FRAME = 1 / 60;
const W1 = patrolLevel('w1-1')!;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, view: null, stages: [], surface: [], keys: { keydown: [], keyup: [] }, clock: 0, meter: true });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetPalmTally();
  resetTip();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof PatrolBoard>>;
const base = { level: W1, seed: 0, helper: false, active: true, outfit: 'island' as const, onResult: () => {}, onTone: () => {}, width: 390, height: 844, overlayTop: 48 };
let current: Props = {};
const board = (p: Props) => <PatrolBoard {...base} {...p} />;
async function mount(p: Props = {}) {
  current = p;
  await act(async () => { tree = create(board(p)); });
}
async function update(p: Props) {
  current = { ...current, ...p };
  await act(async () => tree!.update(board(current)));
}
/** One drawn frame from the GL surface: dt while active, 0 while paused. */
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? FRAME : 0));
  return runtime.view!;
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) await frame();
  return runtime.view!;
}
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const has = (id: string) => all((n) => n.props.testID === id).length > 0;
const byId = (id: string) => all((n) => n.props.testID === id)[0];
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const surface = () => runtime.surface[runtime.surface.length - 1];
const flat = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {}));
const buttons = () => all((n) => (n.type as unknown) === 'Button');
/** Screen x (pt from the board's left) of a logical x on the beach. */
const screenX = (x: number, w = 390, h = 844, top = 48) => groveToScreen(groveFraming(w, h, { top: Math.max(0, top - 48), bottom: 0 }), x, 0).x;

describe('full bleed, behind the slim bar', () => {
  it('draws the grove on the whole board, with Wave, hearts and score in a 48 pt panel-free bar and no Group row', async () => {
    await mount();
    await frame();
    // The board and its grove fill the whole space edge to edge, with no frame or border.
    expect(flat(byId('patrol-board').props.style)).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 });
    expect(JSON.stringify(byId('patrol-board').props.style)).not.toMatch(/border|padding|margin/i);
    const drawn = runtime.stages[0].frames[0];
    expect(drawn).toMatchObject({ width: 390, height: 844, overlayTop: 48 });
    const f = groveFraming(390, 844, { top: 0, bottom: 0 });
    expect(f.viewLeft).toBeLessThan(0);
    expect(f.viewRight).toBeGreaterThan(360);
    expect(f.viewTop).toBeLessThan(0);
    expect(f.viewBottom).toBeGreaterThan(600);
    // The bar is the header's 48 pt, between Back and Pause, with nothing dark behind it.
    const bar = flat(byId('patrol-hud').props.style);
    expect(bar).toMatchObject({ top: 0, height: 48 });
    expect(text(byId('patrol-wave'))).toBe('Wave 1/1');
    expect(byId('patrol-hearts').props.accessibilityLabel).toBe('3 of 3 hearts');
    expect(text(byId('patrol-hearts'))).toBe('♥♥♥');
    expect(text(byId('patrol-score'))).toBe('0');
    for (const n of [byId('patrol-hud'), ...byId('patrol-hud').findAll(() => true)]) {
      if (typeof n.type !== 'string') continue;
      expect(flat(n.props.style).backgroundColor, n.props.testID).toBeUndefined();
      expect(flat(n.props.style).borderWidth).toBeUndefined();
    }
    expect(JSON.stringify(tree!.toJSON())).not.toMatch(/Group/);
  });

  it('shows "Wave X" with no total in Endless, and five hearts with Helper', async () => {
    await mount({ level: 'endless', helper: true });
    await frame();
    expect(text(byId('patrol-wave'))).toBe('Wave 1');
    expect(text(byId('patrol-hearts'))).toBe('♥♥♥♥♥');
  });

  it('moves the stats into the side margin on a short landscape phone, and frames the grove at full height', async () => {
    await mount({ width: 667, height: 375, overlayTop: 0 });
    await frame();
    const f = groveFraming(667, 375, { top: 0, bottom: 0 });
    expect(f.sideHud).toBe(true);
    expect(f.topHud).toBe(0);
    const hud = flat(byId('patrol-hud').props.style);
    expect(hud).toMatchObject({ right: 8 });
    // Under the header's Pause button in the right margin, not across the top of the grove.
    expect(hud.top).toBe(60);
    expect(hud.height).toBeUndefined();
    expect(hud.width as number).toBeLessThanOrEqual(f.sideMargin);
    expect(text(byId('patrol-wave'))).toBe('Wave 1/1');
  });
});

describe('the first-toss tip', () => {
  it('shows "← Slide · hold to toss ↑" until the first toss, fades, and never comes back', async () => {
    await mount();
    await frame();
    expect(text(byId('patrol-tip'))).toBe(TOSS_TIP);
    expect(TOSS_TIP).toBe('← Slide · hold to toss ↑');
    await act(async () => surface().down(1, screenX(180)));
    await frame();
    await frame();
    expect(flat(byId('patrol-tip').props.style).opacity as number).toBeLessThan(1);
    await frames(0.5);
    expect(has('patrol-tip')).toBe(false);
    await act(async () => tree!.unmount());
    // A new round (Play Again) has no tip.
    await mount({ seed: 3 });
    await frame();
    expect(has('patrol-tip')).toBe(false);
  });
});

describe('touch', () => {
  it('moves the Islander to the finger\'s place on the beach on the very next frame, and tosses while held', async () => {
    await mount();
    await frame();
    await act(async () => surface().down(1, screenX(205)));
    let v = await frame();
    expect(v.islander.x).toBeCloseTo(205, 6);
    await act(async () => surface().move(1, screenX(230)));
    v = await frame();
    expect(v.islander.x).toBeCloseTo(230, 6);
    await frames(0.5);
    expect(runtime.view!.husks.length).toBeGreaterThan(0);
    await act(async () => surface().up(1));
    await frames(1);
    expect(runtime.view!.husks).toHaveLength(0);
  });

  it('lets go of a finger when the system takes the touch', async () => {
    await mount();
    await act(async () => surface().down(1, screenX(180)));
    await frames(0.3);
    await act(async () => surface().cancel(null));
    await frames(1);
    expect(runtime.view!.husks).toHaveLength(0);
  });
});

describe('Pause and turning the device', () => {
  it('freezes on Pause, comes back to "Tap to continue", then counts 3, 2, 1', async () => {
    await mount();
    await frames(0.4);
    // What a screen reader hears on the grove follows the round: its moves, the wait, the count, and its moves again.
    expect(surface().quiet).toBeFalsy();
    expect(surface().label).toBe(surfaceLabel(false));
    await update({ active: false });
    expect(surface().active).toBe(false);
    const frozen = await frame();
    for (let i = 0; i < 5; i++) expect(await frame()).toEqual(frozen);
    await update({ active: true });
    await frame();
    expect(text(byId('patrol-notice'))).toBe(TAP_TO_CONTINUE);
    expect(surface().label).toBe(surfaceLabel(false, false, 'tap'));
    await act(async () => { surface().down(2, 20); surface().up(2); });
    await frame();
    expect(surface().label).toBe(surfaceLabel(false, false, 'count'));
    expect(has('patrol-notice')).toBe(false);
    expect(text(byId('patrol-count'))).toBe('3');
    await frames(1.6);
    expect(has('patrol-count')).toBe(false);
    expect(runtime.view!.phase).toBe('play');
    expect(surface().label).toBe(surfaceLabel(false));
  });

  it('holds the round when the device turns, and shows "Tap to continue"', async () => {
    await mount();
    await frames(0.4);
    await update({ width: 844, height: 390, overlayTop: 0 });
    await frame();
    expect(text(byId('patrol-notice'))).toBe(TAP_TO_CONTINUE);
  });

  it('opens the first round playing when the arena settles its measured size (no hold on mount)', async () => {
    // The shared screen first guesses the arena 62 pt short, then its first layout gives the real size. On
    // the web the first frames can already have ticked when that layout lands.
    for (const before of [0, 1, 3]) {
      await mount({ height: 844 - 62 });
      for (let i = 0; i < before; i++) await frame();
      await update({ height: 844 });
      await frames(0.3);
      expect(has('patrol-notice')).toBe(false);
      expect(runtime.view!.phase).toBe('play');
      expect(runtime.view!.countdown).toBeNull();
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('holds the round on a resize mid-play, as well as on a turn', async () => {
    await mount();
    await frames(0.4);
    await update({ height: 700 });
    await frame();
    expect(text(byId('patrol-notice'))).toBe(TAP_TO_CONTINUE);
  });

  it('keeps the grove still on "Tap to continue" and through the count, and sways again in play', async () => {
    await mount();
    await frames(0.4);
    await update({ width: 844, height: 390, overlayTop: 0 });
    const clocks = () => runtime.stages[0].frames.map(f => f.clock);
    await frames(0.2);
    expect(runtime.view!.phase).toBe('ready');
    const held = clocks().slice(-12);
    expect(new Set(held).size).toBe(1);
    await act(async () => { surface().down(1, 200); surface().up(1); });
    await frame();
    expect(runtime.view!.phase).toBe('count');
    const counting = clocks().length;
    await frames(0.5);
    expect(runtime.view!.phase).toBe('count');
    expect(new Set(clocks().slice(counting - 1)).size).toBe(1);
    await frames(3);
    expect(runtime.view!.phase).toBe('play');
    const late = clocks().slice(-3);
    expect(late[2]).toBeGreaterThan(late[0]);
  });

  it('draws "The beetles rest a moment" during the 15 s breather', async () => {
    await mount({ level: 'endless' });
    await frames(15.05);
    expect(runtime.view!.breather).toBe(true);
    expect(text(byId('patrol-notice'))).toBe(BREATHER_NOTICE);
    await frames(2.1);
    expect(has('patrol-notice')).toBe(false);
  });
});

describe('the end of a round', () => {
  it('calls onEnd as play ends, then the result, with the 3D result line and nothing the shared card doesn\'t read', async () => {
    const order: string[] = [];
    const onResult = vi.fn(() => order.push('result')), onEnd = vi.fn(() => order.push('end'));
    await mount({ level: 'endless', onResult, onEnd });
    expect(buttons()).toHaveLength(1);
    await act(async () => buttons()[0].props.onPress());
    await frame();
    expect(order).toEqual(['end', 'result']);
    const [result, helped] = onResult.mock.calls[0] as unknown as [Record<string, unknown>, boolean];
    expect(result).toEqual({ cleared: false, outcome: 'stopped', stars: 0, score: 0, detail: 'Beetles netted 0 · 0% aim · 0 hearts lost', facts: { aim: 0 } });
    expect(helped).toBe(false);
    expect(buttons()).toHaveLength(0);
  });

  it('cheers once when the score passes the chosen name\'s saved best, and never with no saved best', async () => {
    for (const best of [40, null]) {
      runtime.stages = [];
      await mount({ level: 'endless', best });
      await act(async () => surface().down(1, screenX(180)));
      for (let i = 0; i < 600 && (runtime.view?.score ?? 0) <= 40; i++) await frame();
      expect(runtime.view!.score).toBeGreaterThan(40);
      await frames(0.1);
      const cheers = runtime.stages[0].frames.map(f => f.cheer?.reason).filter(r => r === 'endless-best');
      if (best === null) expect(cheers).toHaveLength(0);
      else expect(cheers.length).toBeGreaterThan(0);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  // PP1.09 draws hits in the grove itself (play/effects.ts): the beetle flashes white, and a net rings a sparkle.
  it('flashes white on a hit and rings a sparkle on a net, with no score text', async () => {
    await mount({ level: 'endless' });
    await act(async () => surface().down(1, screenX(180)));
    const drawn = () => runtime.stages[0].frames;
    let seen = false;
    for (let i = 0; i < 600 && !seen; i++) {
      await frame();
      seen = (drawn()[drawn().length - 1].fx?.flashes.size ?? 0) > 0;
    }
    expect(seen).toBe(true);
    await frames(0.1);
    expect(drawn().some((f) => f.fx?.bursts.some((b) => b.kind === 'ring'))).toBe(true);
    expect(JSON.stringify(tree!.toJSON())).not.toMatch(/\+40|Net!|Bonk/);
  });

  it('starts Play Again in a fresh wave on the first frame, with no count', async () => {
    await mount({ level: 'endless' });
    const v = await frame();
    expect(v.stage).toBe('entry');
    expect(v.countdown).toBeNull();
    expect(has('patrol-count')).toBe(false);
    expect(runtime.stages[0].frames).toHaveLength(1);
  });
});

describe('keys on the web', () => {
  it('slides with the arrows and tosses while Space is held', async () => {
    runtime.os = 'web';
    vi.stubGlobal('window', {
      addEventListener: (type: 'keydown' | 'keyup', fn: (e: unknown) => void) => { runtime.keys[type]?.push(fn); },
      removeEventListener: (type: 'keydown' | 'keyup', fn: (e: unknown) => void) => { if (runtime.keys[type]) runtime.keys[type] = runtime.keys[type].filter((k) => k !== fn); },
    });
    const key = (type: 'keydown' | 'keyup', code: string) => {
      const e = { code, repeat: false, target: null, preventDefault: vi.fn() };
      for (const k of runtime.keys[type]) k(e);
      return e;
    };
    await mount();
    await frame();
    expect(key('keydown', 'ArrowLeft').preventDefault).toHaveBeenCalled();
    await frames(0.2);
    key('keyup', 'ArrowLeft');
    expect(runtime.view!.islander.x).toBeLessThan(140);
    expect(runtime.view!.husks).toHaveLength(0);
    key('keydown', 'Space');
    await frames(0.3);
    expect(runtime.view!.husks.length).toBeGreaterThan(0);
    key('keyup', 'Space');
    await update({ active: false });
    expect(runtime.keys.keydown).toHaveLength(0);
    expect(runtime.keys.keyup).toHaveLength(0);
  });
});

describe('keys on the web, when focus moves', () => {
  type Listener = (e: unknown) => void;
  let on: Record<string, Listener[]>;
  const fire = (type: string, code = '', target: unknown = null) => {
    const e = { code, repeat: false, target, preventDefault: vi.fn() };
    for (const k of on[type] ?? []) k(e);
    return e;
  };
  const field = { closest: (selector: string) => (selector.includes('input') ? {} : null) };
  beforeEach(() => {
    runtime.os = 'web';
    on = {};
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: Listener) => { (on[type] ??= []).push(fn); },
      removeEventListener: (type: string, fn: Listener) => { on[type] = (on[type] ?? []).filter(k => k !== fn); },
    });
  });

  it('lets go of a held key when its key-up comes from a text field', async () => {
    await mount();
    await frame();
    fire('keydown', 'ArrowLeft');
    await frames(0.1);
    const up = fire('keyup', 'ArrowLeft', field);
    // The field keeps its own key-up; the round still lets go of the slide.
    expect(up.preventDefault).not.toHaveBeenCalled();
    const x = runtime.view!.islander.x;
    await frames(0.2);
    expect(runtime.view!.islander.x).toBe(x);
  });

  it('lets go of every held key when the window loses focus, and stops listening with the round', async () => {
    await mount();
    await frame();
    fire('keydown', 'ArrowRight');
    fire('keydown', 'Space');
    await frames(0.1);
    fire('blur');
    await frame();
    const x = runtime.view!.islander.x, husks = runtime.view!.husks.length;
    await frames(0.4);
    expect(runtime.view!.islander.x).toBe(x);
    // No new net leaves the launcher once the toss key is let go.
    expect(runtime.view!.husks.length).toBeLessThanOrEqual(husks);
    await update({ active: false });
    expect(on.blur).toHaveLength(0);
    expect(on.keydown).toHaveLength(0);
    expect(on.keyup).toHaveLength(0);
  });
});

describe('the side stats on a narrow short window', () => {
  it('stay inside the margin beside the grove', async () => {
    await mount({ width: 480, height: 440, overlayTop: 0, level: 'endless' });
    await frame();
    const f = groveFraming(480, 440, { top: 0, bottom: 0 });
    expect(f.sideHud).toBe(true);
    // Narrower than the 120 pt the stats used to insist on.
    expect(f.sideMargin - 16).toBeLessThan(120);
    expect(flat(byId('patrol-hud').props.style).width as number).toBeLessThanOrEqual(f.sideMargin - 16);
    const finish = all(n => n.props.pointerEvents === 'box-none')[0];
    expect(flat(finish.props.style).width as number).toBeLessThanOrEqual(f.sideMargin - 16);
  });
});

describe('the frame meter and the grove\'s memory', () => {
  it('counts playing frames over restarts until the map, and shows only on a 3D round\'s Pause sheet in a test build', async () => {
    const ON = new Set<WorldId | 'endless'>(['w1', 'endless']);
    const sheet = async (level: React.ComponentProps<typeof PalmPauseMeter>['level'], on?: Set<WorldId | 'endless'>) => {
      let r!: ReactTestRenderer;
      await act(async () => { r = create(<PalmPauseMeter level={level} on={on}/>); });
      return r.toJSON() as { props: { testID?: string }; children: unknown } | null;
    };
    // With an empty switch passed in, the Pause sheet has nothing new.
    const OFF = new Set<WorldId | 'endless'>();
    expect(await sheet(W1, OFF)).toBeNull();
    expect(await sheet('endless', OFF)).toBeNull();
    await mount();
    await frames(0.5);
    const first = palmTally().frames;
    expect(first).toBeGreaterThan(20);
    await act(async () => tree!.unmount());
    await mount({ seed: 9 });
    await frames(0.5);
    expect(palmTally().frames).toBeGreaterThan(first + 20);
    const shown = await sheet(W1, ON);
    expect(shown?.props.testID).toBe('palm-frame-meter');
    expect(JSON.stringify(shown)).toMatch(/Frame meter \(test build\)/);
    expect(JSON.stringify(shown)).toMatch(/% of frames slower than 33 ms/);
    // The gate build ships the switch with every world, Number Grove and Endless (PP1.16), so each shows the meter
    // as the app runs. A world a test's own set leaves on the 2D board (World 2 and Number Grove, with only World 1
    // and Endless on) shows nothing.
    const { palmLevel } = await import('../src/arcade/games/palm-patrol/engine');
    for (const level of [W1, 'endless' as const, patrolLevel('w2-1')!, patrolLevel('w6-8')!, palmLevel('w2-1'), palmLevel('learn-1'), palmLevel('learn-8')]) {
      expect((await sheet(level))?.props.testID, level === 'endless' ? level : level.id).toBe('palm-frame-meter');
    }
    expect(await sheet(patrolLevel('w2-1')!, ON)).toBeNull();
    expect(await sheet(palmLevel('w2-1'), ON)).toBeNull();
    expect(await sheet(palmLevel('learn-1'), ON)).toBeNull();
    // Paused frames never count.
    await update({ active: false });
    const paused = palmTally().frames;
    await frames(0.3);
    expect(palmTally().frames).toBe(paused);
    resetPalmTally();
    expect(palmTally().frames).toBe(0);
    // Outside a test build the sheet shows nothing.
    runtime.meter = false;
    expect(await sheet(W1, ON)).toBeNull();
  });

  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetPalmTally();
    await mount();
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(palmTally()).toMatchObject({ slow: 0, screen: true });
    const before = palmTally().frames;
    await play(10, 6);
    expect(palmTally().slow).toBe(1);
    expect(palmTally().frames).toBe(before + 10);
  });

  it('frees the grove with every one of ten rounds', async () => {
    for (let i = 0; i < 10; i++) {
      await mount({ seed: i, level: i % 2 ? 'endless' : W1 });
      await frames(0.1);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    expect(runtime.stages).toHaveLength(10);
    expect(runtime.stages.every(s => s.disposed)).toBe(true);
  });
});
