/**
 * PP1.09 on the 3D board as React mounts it (issue #232): every moment's sound reaches the arcade's tones on
 * the frame it happens, two on one frame included; the Crown's joyful arrival banner and slim 5-pip bar are
 * drawn and read out; and hits flash in the grove with no floating score text. The GL surface and the grove
 * are stand-ins that record what the board asks of them; the round itself is real, on a proved seed.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PatrolView } from '../src/arcade/games/palm-patrol/patrol/view';
import type { StageView } from '../src/arcade/games/palm-patrol/play/scene';
import type { PatrolSurfaceProps } from '../src/arcade/games/palm-patrol/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | PatrolView,
  stages: [] as { frames: StageView[] }[],
  surface: [] as PatrolSurfaceProps[],
  clock: 0,
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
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
vi.mock('../src/arcade/games/palm-patrol/play/scene', () => ({
  PatrolStage: class {
    record = { frames: [] as StageView[] };
    grove = { setAtmosphere() {} };
    constructor() { runtime.stages.push(this.record); }
    update(v: PatrolView, o: StageView) {
      runtime.view = v;
      this.record.frames.push(o);
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/palm-patrol/play/Surface', () => ({
  PatrolSurface: (p: PatrolSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { PatrolBoard } = await import('../src/arcade/games/palm-patrol/play/Board');
const { PatrolRun } = await import('../src/arcade/games/palm-patrol/play/controller');
const { patrolServedSeed } = await import('../src/arcade/games/palm-patrol/play/seeds');
const { resetTip } = await import('../src/arcade/games/palm-patrol/play/tip');
const { patrolLevel } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { CLEAR_BEAT_TICKS } = await import('../src/arcade/games/palm-patrol/patrol/tuning');
const { CROWN_NOTICE } = await import('../src/arcade/games/palm-patrol/patrol/view');
const { patrolTone } = await import('../src/arcade/games/palm-patrol/play/reactions');
const { groveFraming, groveToScreen } = await import('../src/arcade/games/palm-patrol/three/view');

const FRAME = 1 / 60;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, view: null, stages: [], surface: [], clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetTip();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof PatrolBoard>>;
const base = { level: patrolLevel('w1-1')!, seed: 0, helper: false, active: true, outfit: 'island' as const, onResult: () => {}, onTone: () => {}, width: 390, height: 844, overlayTop: 48 };
async function mount(p: Props) {
  await act(async () => { tree = create(<PatrolBoard {...base} {...p} />); });
}
async function frame() {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 0, 0, gl.active ? FRAME : 0));
  return runtime.view!;
}
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string' && pred(n));
const byId = (id: string) => all((n) => n.props.testID === id);
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const surface = () => runtime.surface[runtime.surface.length - 1];
const screenX = (x: number) => groveToScreen(groveFraming(390, 844, { top: 0, bottom: 0 }), x, 0).x;
/** Slides under the lowest beetle still flying and holds the finger down: a plain pilot for a calm wave. */
async function aim(v: PatrolView, down: { current: boolean }) {
  const target = v.beetles.filter((b) => b.mode !== 'net').sort((a, b) => b.y - a.y)[0];
  if (!target) return;
  await act(async () => (down.current ? surface().move(1, screenX(target.x)) : surface().down(1, screenX(target.x))));
  down.current = true;
}

describe('sounds on the frame they happen', () => {
  it('passes every moment of a frame to the arcade, two at once included, with the haptic each moment carries', () => {
    // The board's round on its own: Endless, a finger held under the middle, frame by frame.
    const run = new PatrolRun('endless', patrolServedSeed('endless', 1), false);
    const heard: string[][] = [];
    let now: string[] = [];
    run.configure({ active: true, helper: false, onHud: () => {}, onCue: (m) => now.push(m), onEnd: () => {}, onDone: () => {} });
    run.touchDown(1, 180);
    for (let i = 0; i < 60 * 60 && run.state.stage !== 'break'; i++) {
      now = [];
      // Under the lowest beetle still flying, as a careful child would slide.
      const target = run.view.beetles.filter((b) => b.mode !== 'net').sort((a, b) => b.y - a.y)[0];
      if (target) run.touchMove(1, target.x);
      run.step(FRAME);
      heard.push(now);
    }
    const together = heard.filter((m) => m.length > 1);
    expect(together.length).toBeGreaterThan(0);
    // The rules keep one cue per frame; every moment beyond it would have gone unheard before.
    expect(together.some((m) => m.includes('toss') && m.includes('net'))).toBe(true);
    expect(together.some((m) => m.includes('net') && m.includes('wave-clear'))).toBe(true);
  });

  it('plays the toss and the net through onTone, as the palm- sounds with their haptics', async () => {
    const tones: [string, boolean | undefined][] = [];
    await mount({ level: 'endless', onTone: (t, h) => tones.push([t, h]) });
    await act(async () => surface().down(1, screenX(180)));
    for (let i = 0; i < 600 && !tones.some(([t]) => t === 'palm-net'); i++) await frame();
    expect(tones).toContainEqual(['palm-toss', true]);
    expect(tones).toContainEqual(['palm-net', true]);
    expect(patrolTone('bonk')).toEqual({ tone: 'palm-bonk', haptic: false });
    // No sound is a 2D board's: every tone is the 3D grove's own, or the arcade's shared clear.
    for (const [t] of tones) expect(t).toMatch(/^(palm-|clear$)/);
  });
});

describe('hits in the grove', () => {
  it('flashes a hit beetle white for two frames and rings a sparkle on a net, with no floating score text', async () => {
    await mount({ level: 'endless' });
    await act(async () => surface().down(1, screenX(180)));
    const frames = () => runtime.stages[0].frames;
    let first = -1;
    for (let i = 0; i < 600 && first < 0; i++) {
      await frame();
      if (frames()[frames().length - 1].fx?.flashes.size) first = frames().length - 1;
    }
    expect(first).toBeGreaterThan(-1);
    for (let i = 0; i < 30; i++) await frame();
    expect(frames().slice(first, first + 3).map((f) => f.fx!.flashes.size > 0)).toEqual([true, true, false]);
    expect(frames().slice(first).some((f) => f.fx!.bursts.some((b) => b.kind === 'ring'))).toBe(true);
    // No text pops over the grove, and no flash or sparkle drawn as a flat overlay either.
    expect(JSON.stringify(tree!.toJSON())).not.toMatch(/\+40|Net!|Bonk/);
    expect(byId('patrol-flash')).toHaveLength(0);
    expect(byId('patrol-sparkle')).toHaveLength(0);
  });
});

describe('the Crown Beetle', () => {
  it('shows its joyful arrival banner for the 2.0 s break before it, then its slim 5-pip bar until it is netted', async () => {
    const tones: string[] = [];
    await mount({ level: patrolLevel('w1-8')!, onTone: (t) => tones.push(t) });
    const down = { current: false };
    let banner = 0, bar: boolean[] | null = null, pips: number[] = [];
    for (let i = 0; i < 60 * 90; i++) {
      const v = await frame();
      if (v.phase !== 'play' && v.phase !== 'clearing') break;
      if (byId('patrol-crown-banner').length) {
        banner += FRAME;
        expect(text(byId('patrol-crown-banner')[0])).toBe(CROWN_NOTICE);
        expect(byId('patrol-notice')).toHaveLength(0);
      }
      const crownBar = byId('patrol-crown-bar');
      if (crownBar.length) {
        bar ??= [];
        pips.push(byId('patrol-crown-pip-on').length);
        expect(byId('patrol-crown-pip-on').length + byId('patrol-crown-pip-off').length).toBe(5);
        expect(crownBar[0].props.accessibilityLabel).toBe(`Crown Beetle: ${pips[pips.length - 1]} of 5 nets to go`);
      }
      await aim(v, down);
    }
    expect(banner).toBeCloseTo(2.0, 1);
    expect(tones).toContain('palm-crown');
    expect(bar).not.toBeNull();
    // Full at the start, one pip fewer with each hit, and gone once the Crown is netted.
    expect(pips[0]).toBe(5);
    expect([...new Set(pips)]).toEqual([5, 4, 3, 2, 1]);
    expect(byId('patrol-crown-bar')).toHaveLength(0);
    expect(tones).toContain('palm-confetti');
  });
});

describe('the Crown banner on a phone held upright', () => {
  const flat = (style: unknown): Record<string, number | undefined> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  it.each([[375, 667], [390, 844], [430, 932]])('keeps at least 24 pt of clear sand on both sides at %i x %i, its words on two even lines', async (width, height) => {
    await mount({ level: patrolLevel('w1-8')!, width, height });
    const down = { current: false };
    for (let i = 0; i < 60 * 90 && !byId('patrol-crown-banner').length; i++) await aim(await frame(), down);
    const row = byId('patrol-crown-banner')[0], place = flat(row.props.style), words = (row.children as ReactTestInstance[])[0], box = flat(words.props.style);
    expect([place.left, place.right]).toEqual([0, 0]);
    // The widest the banner can be drawn, however large its words: its own limit, or the row inside its margins.
    const widest = Math.min(box.maxWidth ?? Infinity, width - 2 * (place.paddingHorizontal ?? 0));
    expect((width - widest) / 2).toBeGreaterThanOrEqual(24);
    // "Here comes the Crown" is 254 pt at this size: with no room for it, "Crown Beetle!" stays together on the second line.
    const inside = widest - 2 * (box.paddingHorizontal! + box.borderWidth!);
    expect(box.fontSize).toBe(23);
    expect(inside).toBeLessThan(250);
    expect(inside).toBeGreaterThan(185);
  });
});

describe('the Crown bar on a short landscape phone', () => {
  // The side header's card in the left margin (ArcadeScreen.tsx: 8 pt in, at most 200 pt wide) and the bar's height
  // at its largest text (the ♛ at 16 pt times 1.2, on a line).
  const CARD_RIGHT = 8 + 200, BAR_HEIGHT = 24;
  const flat = (style: unknown): Record<string, number | undefined> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  it.each([[667, 375], [844, 390], [932, 430]])('sits over the top of the playfield at %i x %i, clear of the header card and the stats, and on screen', async (width, height) => {
    await mount({ level: patrolLevel('w1-8')!, width, height, overlayTop: 0 });
    const f = groveFraming(width, height, { top: 0, bottom: 0 });
    expect(f.sideHud).toBe(true);
    const down = { current: false };
    let seen = false;
    for (let i = 0; i < 60 * 90 && !seen; i++) {
      const v = await frame();
      if (v.phase !== 'play' && v.phase !== 'clearing') break;
      const bar = byId('patrol-crown-bar');
      if (bar.length) {
        seen = true;
        const box = flat(bar[0].props.style), hud = flat(byId('patrol-hud')[0].props.style);
        const left = box.left!, right = left + box.width!, top = box.top!;
        // Clear of the header card on the left and of the stats (and Pause above them) in the right margin.
        expect(left).toBeGreaterThan(CARD_RIGHT);
        expect(right).toBeLessThanOrEqual(width - hud.right! - hud.width!);
        expect(right).toBeLessThanOrEqual(width - f.sideMargin);
        // On screen, and wide enough for the mark and its five pips.
        expect(top).toBeGreaterThanOrEqual(0);
        expect(top + BAR_HEIGHT).toBeLessThanOrEqual(height);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(width);
        expect(box.width!).toBeGreaterThanOrEqual(20 + 5 * 13 + 5 * 5);
        expect(byId('patrol-crown-pip-on').length + byId('patrol-crown-pip-off').length).toBe(5);
      }
      const target = v.beetles.filter((b) => b.mode !== 'net').sort((a, b) => b.y - a.y)[0];
      if (target) {
        const x = groveToScreen(f, target.x, 0).x;
        await act(async () => (down.current ? surface().move(1, x) : surface().down(1, x)));
        down.current = true;
      }
    }
    expect(seen).toBe(true);
  });
});

describe('the clear beat chime', () => {
  it.each(['played through', 'paused after the bubbles pop', 'paused before they pop'] as const)('chimes once, as the gliding bubbles pop on screen, when %s', async (path) => {
    let run: InstanceType<typeof PatrolRun> | null = null;
    const configure = PatrolRun.prototype.configure;
    vi.spyOn(PatrolRun.prototype, 'configure').mockImplementation(function (this: InstanceType<typeof PatrolRun>, o) {
      run = this;
      return configure.call(this, o);
    });
    const tones: string[] = [];
    const props = { onTone: (t: string) => tones.push(t) };
    await mount(props);
    await frame();
    // An arranged last net with a Twin Toss bubble still falling: the clear beat has just begun.
    const r = run!;
    r.state = { ...r.state, phase: 'clearing', beat: CLEAR_BEAT_TICKS, end: 'cleared', finger: null, bubbles: [{ kind: 'twin', wave: r.state.wave, x: 120, y: 300 }] };
    const chimes = () => tones.filter((t) => t === patrolTone('pop')!.tone).length;
    const sparkled = () => (runtime.stages[0].frames.at(-1)!.fx?.bursts ?? []).some((b) => b.kind === 'catch-twin');
    const setActive = async (active: boolean) => { await act(async () => tree!.update(<PatrolBoard {...base} {...props} active={active} />)); };
    let chimedAt = -1, sparkledAt = -1;
    const run_ = async (frames: number) => {
      for (let i = 0; i < frames; i++) {
        const before = chimes();
        await frame();
        const n = runtime.stages[0].frames.length;
        if (chimes() > before && chimedAt < 0) chimedAt = n;
        if (sparkled() && sparkledAt < 0) sparkledAt = n;
      }
    };
    if (path === 'played through') {
      await run_(50);
      // The chime and the catch sparkle start on the same frame, 0.45 s in, not at the beat's end.
      expect(chimedAt).toBeGreaterThan(0);
      expect(chimedAt).toBe(sparkledAt);
    } else {
      await run_(path === 'paused after the bubbles pop' ? 31 : 10);
      expect(chimes()).toBe(path === 'paused after the bubbles pop' ? 1 : 0);
      await setActive(false);
      await run_(5);
      // Coming back finishes the beat at once (the rules' pop).
      await setActive(true);
      await run_(10);
    }
    expect(r.state.phase).toBe('cleared');
    expect(chimes()).toBe(1);
  });
});
