/**
 * p2.10 (issue #194): Number Canopy's board as React mounts it. The GL surface and the 3D stage are
 * stand-ins that record what the board asks of them; the rules are real. Covers the ring buttons (a
 * finger as it goes down, and a screen reader's activation with the same wait), a tap anywhere else,
 * keys on the web, VoiceOver's words through a whole level, no hearts, the sounds and vibration, the
 * result, pausing with no count, and the buttons standing over the drawn rings.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stallingScreen } from './helpers/shown-screen';
import type { FlightView as RulesView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import type { FlightSurfaceProps } from '../src/arcade/games/fruit-bat-flight/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  os: 'ios',
  reader: false,
  said: [] as string[],
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | RulesView,
  rings: undefined as undefined | FlightRingsExtra,
  options: null as null | Record<string, unknown>,
  disposed: 0,
  clear: [] as number[],
  meter: false,
  surface: [] as FlightSurfaceProps[],
  fontScale: 1,
}));
vi.mock('react-native', () => {
  class ValueXY {
    x = 0;
    y = 0;
    constructor(v: { x: number; y: number }) { this.x = v.x; this.y = v.y; }
    setValue(v: { x: number; y: number }) { this.x = v.x; this.y = v.y; }
    getTranslateTransform() { return [{ translateX: this }, { translateY: this }]; }
  }
  return {
    View: 'View',
    Pressable: 'Pressable',
    Platform: { get OS() { return runtime.os; } },
    Animated: { View: 'AnimatedView', ValueXY },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: runtime.fontScale }),
    AccessibilityInfo: {
      isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
      addEventListener: () => ({ remove() {} }),
      announceForAccessibility: (w: string) => runtime.said.push(w),
    },
  };
});
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', async () => {
  const { flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
  return {
    FlightStage: class {
      world = { currentView: flightView(390, 844) };
      constructor(o: Record<string, unknown>) { runtime.options = o; }
      setClearTop(v: number) { runtime.clear.push(v); }
      setRings(r: FlightRingsExtra | undefined) { runtime.rings = r && JSON.parse(JSON.stringify(r)); }
      update(v: RulesView, _dt: number, w: number, h: number) {
        runtime.view = { ...v };
        this.world.currentView = flightView(w, h);
      }
      render() {}
      dispose() { runtime.disposed++; }
    },
  };
});
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({
  FlightSurface: (p: FlightSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { flightTally, resetFlightTally } = await import('../src/arcade/games/fruit-bat-flight/play/meter');
const { CanopyBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/CanopyBoard');
const { canopyLevel, canopyQuestions, answerRing, RING_Y, RING_RADIUS, WAIT_TICKS } = await import('../src/arcade/games/fruit-bat-flight/flight/canopy');
const { createRaisedRingsSlot } = await import('../src/arcade/games/fruit-bat-flight/three/rings');
const { FLIGHT_GLIDERS } = await import('../src/arcade/games/fruit-bat-flight/three/gliders');
const { projectFlightPoint, flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
const { describeQuestion, CANOPY_SURFACE_LABEL, ringLabel, sayRight, sayWrong } = await import('../src/arcade/games/fruit-bat-flight/play/canopyWords');
const { canopyHudFit, canopyHudItems, HUD_STYLE, hudBox, textWidth } = await import('../src/arcade/games/fruit-bat-flight/play/layout');
const { equation } = await import('../src/arcade/games/scrolling/content');

const FRAME = 1 / 60;
const L1 = canopyLevel('learn-1')!;
const SEED = 4242;
const QS = canopyQuestions(L1.index, SEED, L1.target);
/** The portrait HUD row's bottom as the rules lay it out (play/layout.ts) for this round under a header of `top`, at text size `font`. */
function estimateBottom(top: number, font: number) {
  const widestSum = QS.map(equation).reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a), '');
  const scr = { width: 390, height: 844, overlayTop: top, fontScale: font, insets: { top: 0, bottom: 0, left: 0, right: 0 }, view: flightView(390, 844) };
  const fit = canopyHudFit({ target: L1.target, widestSum }, scr);
  return hudBox(canopyHudItems({ target: L1.target, widestSum, sumSize: fit.sumSize }), scr, fit.cap, fit.bare).y1 + HUD_STYLE.below;
}
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', reader: false, said: [], gl: null, view: null, rings: undefined, options: null, disposed: 0, meter: false, clear: [], surface: [], fontScale: 1 });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof CanopyBoard3D>>;
const base = { level: L1, seed: SEED, helper: false, active: true, onResult: () => {}, onTone: () => {}, width: 390, height: 844 };
const board = (p: Props = {}) => <CanopyBoard3D {...base} {...p} />;
async function mount(p: Props = {}) {
  await act(async () => { tree = create(board(p)); });
}
async function update(p: Props = {}) {
  await act(async () => tree!.update(board(p)));
}
async function frame(dt = FRAME) {
  const gl = runtime.gl!;
  await act(async () => gl.onFrame({} as never, 390, 844, gl.active ? dt : 0));
}
async function frames(seconds: number) {
  for (let t = 0; t < seconds; t += FRAME) await frame();
}
/** Frames until the glider hovers in front of the rings (the scene's 'hover' with no ring chosen). */
async function toHover(limit = 20) {
  for (let t = 0; t < limit; t += FRAME) {
    await frame();
    if (runtime.view!.phase === 'hover' && runtime.rings!.chosen === null) return;
  }
  throw new Error('no hover');
}
const all = (pred: (n: ReactTestInstance) => boolean) => tree!.root.findAll((n) => typeof n.type === 'string' && pred(n));
const byId = (id: string) => all((n) => n.props.testID === id)[0];
const text = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : text(c))).join('');
const ringButton = (i: number) => byId(`canopy3d-ring-${i}`);
/** The moving box a ring button stands in. */
const ringBox = (i: number) => {
  let n: ReactTestInstance | null = ringButton(i);
  while (n && (n.type as unknown) !== 'AnimatedView') n = n.parent;
  return n!;
};
const press = (i: number) => act(async () => ringButton(i).props.onPressIn());
const activate = (i: number) => act(async () => ringButton(i).props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
const tapAway = () => act(async () => runtime.surface.at(-1)!.tap());

describe('the board', () => {
  it('calls a picture that stands still slow, though the board draws on every tick', async () => {
    runtime.meter = true;
    vi.spyOn(performance, 'now').mockReturnValue(0);
    resetFlightTally();
    await mount();
    const play = stallingScreen(() => runtime.gl!);
    await play(20);
    expect(flightTally()).toMatchObject({ slow: 0, screen: true });
    const before = flightTally().frames;
    await play(10, 6);
    expect(flightTally().slow).toBe(1);
    expect(flightTally().frames).toBe(before + 10);
  });

  it('gives the Islander the glider their saved outfit opens, as the flying worlds do (#193)', async () => {
    await mount({ outfit: 'starlight' });
    expect(runtime.options!.gliderDesign).toBe(FLIGHT_GLIDERS.starlight);
  });

  it('shows the sum and answers against the target, and no hearts anywhere', async () => {
    await mount({ overlayTop: 70 });
    await frame();
    expect(text(byId('canopy3d-sum'))).toBe(`${QS[0].a} ${QS[0].subtract ? '−' : '+'} ${QS[0].b} = ?`);
    expect(byId('canopy3d-sum').props.accessibilityLabel).toBe(describeQuestion(QS[0]));
    expect(text(byId('canopy3d-answers'))).toBe(`0/${L1.target}ANSWERS`);
    expect(text(byId('canopy3d-score'))).toBe('SCORE0');
    expect(all((n) => /heart/i.test(String(n.props.testID ?? '')) || /heart/i.test(String(n.props.accessibilityLabel ?? '')))).toHaveLength(0);
    expect(JSON.stringify(tree!.toJSON())).not.toMatch(/♥|heart/i);
    expect(runtime.surface.at(-1)!.label).toBe(CANOPY_SURFACE_LABEL);
    // The scene: Sunset Forest, with the rings slot and the numbers of the first question. As shipped at step 2 Number
    // Canopy rides Tavi, so the rings are the raised ones; with 'learn' out of RIDE_LOOK they are today's
    // (tests/flight-raised-board.test.tsx).
    expect(runtime.options!.world).toBe('w1');
    expect(runtime.options!.rings).toBe(createRaisedRingsSlot);
    // With no outfit given, the Islander flies the woven leaf glider (#193).
    expect(runtime.options!.gliderDesign).toBe(FLIGHT_GLIDERS.island);
    expect(runtime.rings!.numbers).toEqual(QS[0].choices);
    expect(runtime.rings!.heights).toEqual(RING_Y);
    expect(runtime.view!.hovering).toBe(true);
    expect(runtime.view!.trees).toEqual([]);
  });

  it('stands each ring button over its drawn ring, every frame, at least 48 points across', async () => {
    await mount();
    for (const when of ['drift', 'hover'] as const) {
      if (when === 'hover') await toHover();
      else await frames(0.5);
      const view = flightView(390, 844), r = runtime.rings!, x = runtime.view!.x;
      for (const i of [0, 1, 2]) {
        const p = projectFlightPoint(view, x, r.x, r.heights[i]);
        const [tx, ty] = (ringBox(i).props.style as Record<string, unknown>[]).flatMap((s) => (s?.transform as { translateX?: { x: number }; translateY?: { y: number } }[]) ?? []);
        const size = (ringBox(i).props.style as { width?: number }[])[1].width!;
        expect(size).toBeGreaterThanOrEqual(Math.max(48, 2 * RING_RADIUS * view.playfieldFillY * 844));
        expect(Math.abs(tx.translateX!.x + size / 2 - p.screenX * 390), `${when} ${i}`).toBeLessThanOrEqual(1);
        expect(Math.abs(ty.translateY!.y + size / 2 - p.screenY * 844), `${when} ${i}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('picks a ring as the finger goes down, steps on a tap anywhere else (the middle first), and plays each ring\'s own sound', async () => {
    const tones: [string, boolean | undefined][] = [];
    await mount({ onTone: (t, h) => tones.push([t, h]) });
    await toHover();
    // Nothing chosen: a tap away picks the middle ring; another steps up to the top.
    await tapAway();
    await frame();
    expect(runtime.rings!.chosen).toBe(1);
    await tapAway();
    await frame();
    expect(runtime.rings!.chosen).toBe(0);
    // A wrong ring: its own sound, and no vibration.
    const right = answerRing(QS[0]), wrong = (right + 1) % 3;
    await press(wrong);
    await frames(3);
    expect(tones).toContainEqual(['flight3d-ring-wrong', false]);
    expect(text(byId('canopy3d-sum'))).toContain(`${QS[0].a}`);
    await toHover();
    expect(runtime.rings!.numbers).toEqual(QS[0].choices);
    await press(right);
    await frames(3);
    expect(tones).toContainEqual(['flight3d-ring-right', true]);
    // Choosing a ring is silent: only the two ring sounds so far.
    expect(tones.map(([t]) => t)).toEqual(['flight3d-ring-wrong', 'flight3d-ring-right']);
  });

  it('waits the same 1.2 s for a screen reader\'s ring as for a finger\'s', async () => {
    const waits: number[] = [];
    for (const how of [press, activate]) {
      Object.assign(runtime, { gl: null, view: null, rings: undefined, surface: [] });
      await mount();
      await toHover();
      await how(1);
      let t = 0;
      await frame();
      while (runtime.view!.phase === 'hover') { await frame(1 / 240); t += 1 / 240; }
      waits.push(Math.round(t * 240));
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    // The middle ring from the middle: the wait starts on the frame that takes the tap (4 ticks of it), and runs its full 1.2 s.
    expect(waits).toEqual([WAIT_TICKS - 4, WAIT_TICKS - 4]);
  });

  it('can be finished with a screen reader alone: the sum and numbers with their places, right or wrong, and the question again', async () => {
    runtime.reader = true;
    const onResult = vi.fn(), onEnd = vi.fn();
    vi.useFakeTimers();
    await mount({ onResult, onEnd });
    await frame();
    expect(runtime.said[0]).toBe(describeQuestion(QS[0]));
    expect(runtime.said[0]).toMatch(/^\d+ (plus|minus) \d+\. Top ring \d+\. Middle ring \d+\. Bottom ring \d+\.$/);
    for (let q = 0; q < L1.target; q++) {
      await toHover();
      const right = answerRing(QS[q]);
      for (const i of [0, 1, 2] as const) expect(ringButton(i).props.accessibilityLabel).toBe(`${['Top', 'Middle', 'Bottom'][i]} ring, ${QS[q].choices[i]}`);
      if (q === 1) {
        // One wrong ring: it says so and reads the question again.
        const wrong = ((right + 2) % 3) as 0 | 1 | 2;
        await activate(wrong);
        await frames(3);
        expect(runtime.said.at(-1)).toBe(`Not ${QS[q].choices[wrong]}. Try again. ${describeQuestion(QS[q])}`);
        await toHover();
      }
      await activate(right);
      await frames(3);
      expect(runtime.said.at(-1)).toMatch(new RegExp(`^Right! .* is ${QS[q].answer}\\. `));
    }
    expect(runtime.said.at(-1)).toMatch(/All answers found\.$/);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(450); });
    expect(onResult).toHaveBeenCalledWith({ cleared: true, outcome: 'cleared', stars: 2, score: L1.target, detail: `${L1.target} answers · 1 wrong ring`, facts: { fruit: L1.target } }, true);
    const [result, helped] = onResult.mock.calls[0];
    expect(onEnd).toHaveBeenCalledWith({ result, helped });
    // The rings' buttons go with the round.
    expect(all((n) => /canopy3d-ring/.test(String(n.props.testID ?? '')))).toHaveLength(0);
  });

  // p2.11 (#195): the whole world, every level, by ear, through the real board.
  it.each(Array.from({ length: 8 }, (_, i) => [`learn-${i + 1}` as const]))('%s can be finished by ear: each ring a button, right or wrong said, the question read again', async (id) => {
    const level = canopyLevel(id)!;
    const qs = canopyQuestions(level.index, SEED, level.target);
    runtime.reader = true;
    const onEnd = vi.fn();
    await mount({ level, onEnd });
    await frame();
    expect(runtime.said[0]).toBe(describeQuestion(qs[0]));
    for (let q = 0; q < level.target; q++) {
      await toHover();
      // On the screen reader's list: the HUD's three items and the three rings, each a button with its place and number.
      // Tavi is drawn in the forest and is never an element on the list, so it can't stand in front of a ring there.
      const listed = all((n) => n.props.accessible === true || n.props.accessibilityRole === 'button').map((n) => n.props.testID);
      expect(listed).toEqual(['canopy3d-ring-0', 'canopy3d-ring-1', 'canopy3d-ring-2', 'canopy3d-answers', 'canopy3d-sum', 'canopy3d-score']);
      for (const i of [0, 1, 2] as const) {
        expect(ringButton(i).props.accessibilityRole).toBe('button');
        expect(ringButton(i).props.accessibilityLabel).toBe(ringLabel(i, qs[q].choices[i]));
      }
      const right = answerRing(qs[q]);
      if (q % 3 === 1) {
        const wrong = ((right + 1) % 3) as 0 | 1 | 2;
        await activate(wrong);
        await frames(3);
        expect(runtime.said.at(-1)).toBe(sayWrong(qs[q], qs[q].choices[wrong]));
        // Says it was wrong, then reads the whole question again.
        expect(runtime.said.at(-1)).toBe(`Not ${qs[q].choices[wrong]}. Try again. ${describeQuestion(qs[q])}`);
        await toHover();
      }
      await activate(right);
      await frames(3);
      expect(runtime.said.at(-1)).toBe(sayRight(qs[q], qs[q + 1] ?? null));
    }
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(runtime.said.at(-1)).toMatch(/All answers found\.$/);
  });

  it('steps up with Space, Up and W and down with Down on the web, wrapping, and not on a repeat or while typing', async () => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    await mount();
    await toHover();
    const key = async (code: string, extra: Record<string, unknown> = {}) => {
      await act(async () => listeners.at(-1)!({ code, repeat: false, preventDefault: () => {}, target: null, ...extra }));
      await frame();
      return runtime.rings!.chosen;
    };
    expect(await key('ArrowDown')).toBe(1);
    expect(await key('ArrowDown')).toBe(2);
    expect(await key('ArrowDown')).toBe(0);
    expect(await key('Space')).toBe(2);
    expect(await key('ArrowUp')).toBe(1);
    expect(await key('KeyW')).toBe(0);
    expect(await key('KeyW', { repeat: true })).toBe(0);
    expect(await key('Space', { target: { closest: (sel: string) => (sel.startsWith('input') ? {} : null) } })).toBe(0);
    expect(await key('ArrowDown', { target: { closest: (sel: string) => (sel.startsWith('input') ? {} : null) } })).toBe(0);
    expect(await key('KeyS')).toBe(0);
  });

  // p2.11 (#195): touch and keys on the web in every Number Canopy level.
  it.each(Array.from({ length: 8 }, (_, i) => [`learn-${i + 1}` as const]))('on the web, %s: the middle ring first, Down and Up wrapping, a tap away stepping, a ring by touch', async (id) => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    await mount({ level: canopyLevel(id)! });
    await toHover();
    const key = async (code: string) => {
      await act(async () => listeners.at(-1)!({ code, repeat: false, preventDefault: () => {}, target: null }));
      await frame();
      return runtime.rings!.chosen;
    };
    expect(await key('ArrowDown')).toBe(1);
    expect(await key('ArrowDown')).toBe(2);
    expect(await key('ArrowDown')).toBe(0);
    expect(await key('ArrowUp')).toBe(2);
    expect(await key('KeyW')).toBe(1);
    expect(await key('Space')).toBe(0);
    await tapAway();
    await frame();
    expect(runtime.rings!.chosen).toBe(2);
    await press(1);
    await frame();
    expect(runtime.rings!.chosen).toBe(1);
  });

  it('starts at the middle ring with Space too, when nothing is chosen yet', async () => {
    const listeners: ((e: unknown) => void)[] = [];
    vi.stubGlobal('window', { addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn), removeEventListener: () => {} });
    runtime.os = 'web';
    await mount();
    await toHover();
    await act(async () => listeners.at(-1)!({ code: 'Space', repeat: false, preventDefault: () => {}, target: null }));
    await frame();
    expect(runtime.rings!.chosen).toBe(1);
  });

  it('freezes on Pause and carries on with no count, the wait in front of a ring starting again', async () => {
    await mount();
    await toHover();
    await press(0);
    await frames(0.8);
    expect(runtime.view!.phase).toBe('hover');
    await update({ active: false });
    await frame();
    const held = { ...runtime.view! };
    expect(held.phase).toBe('paused');
    await frames(3);
    expect(runtime.view).toEqual(held);
    await update({ active: true });
    // No "Tap to fly", no count: it is waiting again, and still waits a full 1.2 s.
    expect(all((n) => /tap-to-fly|count/.test(String(n.props.testID ?? '')))).toHaveLength(0);
    await frames(1.15);
    expect(runtime.view!.phase).toBe('hover');
    await frames(0.1);
    expect(runtime.view!.phase).toBe('fly');
  });

  // p2.11 (#195) review N-4: at the largest text the sum pill alone is about 59 pt tall; a fixed 56 pt row left it 13 pt into the forest.
  it("estimates the HUD row from the rules' own layout before it is measured, at the largest text too", async () => {
    runtime.fontScale = 3;
    await mount({ overlayTop: 100 });
    expect(runtime.clear).toHaveLength(1);
    expect(runtime.clear[0]).toBeCloseTo(estimateBottom(100, 3) / 844, 12);
    // Six above, the grown sum pill's row (about 59 pt) and four below: never the old fixed 56.
    expect(estimateBottom(100, 3) - 100).toBeGreaterThanOrEqual(69);
    expect(estimateBottom(100, 1) - 100).toBeLessThan(estimateBottom(100, 3) - 100);
  });

  it('fixes the header\'s clearance before the first frame and keeps it for the board\'s size, so the camera never moves in a round', async () => {
    await mount({ overlayTop: 100 });
    // Portrait, before anything is measured: the rules' estimate of the HUD row (play/layout.ts) at this text size, for this round's widest sum.
    expect(runtime.clear).toHaveLength(1);
    expect(runtime.clear[0]).toBeCloseTo(estimateBottom(100, 1) / 844, 12);
    const layout = (y: number, height: number) => act(async () => byId('canopy3d-hud').props.onLayout({ nativeEvent: { layout: { x: 0, y, width: 370, height } } }));
    // Measured before the first frame: that is the one used.
    await layout(106, 46);
    expect(runtime.clear.at(-1)).toBe((106 + 46 + 4) / 844);
    await frames(0.5);
    // Measured again later, as a wider sum wraps the row: kept as it was.
    const sent = runtime.clear.length;
    await layout(106, 98);
    await frames(2);
    expect(runtime.clear).toHaveLength(sent);
    // A new size (the device turned) sets it afresh.
    await update({ overlayTop: 100, width: 844, height: 390 });
    expect(runtime.clear.at(-1)).toBe((100 + 4) / 390);
  });

  it('frees the forest when the board goes', async () => {
    await mount();
    await frame();
    await act(async () => tree!.unmount());
    tree = undefined;
    expect(runtime.disposed).toBe(1);
  });
});
