/**
 * BB1.17 (issue #285): Beach Ball's 3D "Show me" as the teaching sheet mounts it. The real lesson round drives the
 * real beach (three/BeachWorld.ts) every frame through the board's own scene and effects: the child's saved
 * Islander holds their chosen paddle at the bottom, Bibi's driftwood paddle is across the sand in solo, and Player 2's
 * neutral coral Islander stands at the top with two players, as the board's rule gives when no saved learner is
 * named. A thumb shows on the sand while each end's finger is down. The lesson rests, fades and starts again; under
 * Reduce Motion it stops on one still frame from the real run, as every other 3D lesson does, and the GL surface stops
 * drawing. While not active there is no GL surface, the beach is freed
 * and the lesson holds where it was. Closing the sheet frees every GPU resource, with no growth over repeated opens,
 * and every frame stays within 120 draw calls and 120,000 triangles. The picture fits above the sheet's pinned start
 * button on a small phone held sideways, with each thumb's ring inside it. The GL surface is a stand-in that hands the
 * lesson frames; the beach, the scene, the effects and the rounds are real.
 *
 * BB1.23 (issue #291): Counting Coast's lesson also draws the board's own HUD (Hud.tsx) over the beach: the score, the
 * "Count +2" and the "+2" of its splash, or "Count +5" and "+5" on the levels that count by fives. No other lesson draws it.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, Material, Mesh, Texture } from 'three';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';

type Kept = { looks: [IslanderLook, IslanderLook | null]; options: { designs?: readonly unknown[] }; frames: BeachSceneFrame[]; renders: number; disposed: number; stats: { drawCalls: number; triangles: number }[]; world: unknown };
const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  worlds: [] as Kept[],
  states: [] as BeachPlayState[],
  reduced: false,
  look: null as unknown,
  fades: [] as number[],
  cover: null as null | { value: number },
  ratio: 2,
  measure: false,
  eager: false,
  screen: { width: 320, height: 568, fontScale: 1 },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => {
  class Value {
    constructor(public value: number) { runtime.cover = this; }
    setValue(v: number) { this.value = v; }
    stopAnimation() {}
  }
  return {
    View: 'View', Platform: { OS: 'ios' },
    PixelRatio: { get: () => runtime.ratio },
    useWindowDimensions: () => runtime.screen,
    Animated: { View: 'AnimatedView', Value, timing: (v: { value: number }, o: { toValue: number }) => ({ start: () => { runtime.fades.push(o.toValue); v.value = o.toValue; } }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => runtime.reduced }));
// Like a fresh profile's look: equal each time, but a new object on every render.
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ ...(runtime.look as object) }) }));
vi.mock('../src/arcade/kit3d/GLStage', async () => {
  const { useEffect, useLayoutEffect } = await import('react');
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      runtime.gl = p;
      // The real stage draws its one still on the first frame after it goes inactive, which can come before React runs its passive effects.
      useLayoutEffect(() => { if (runtime.eager && !p.active) p.onFrame({ render() {}, localClippingEnabled: false } as never, 600, 800, 0); }, [p.active]);
      useEffect(() => () => { runtime.gl = null; }, []);
      return null;
    },
  };
});
// The real beach, keeping each one the lesson builds so the test can watch what it draws and frees.
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/three/BeachWorld')>();
  class Watched extends actual.BeachWorld {
    kept: Kept;
    constructor(...args: ConstructorParameters<typeof actual.BeachWorld>) {
      super(...args);
      this.kept = { looks: [args[0], args[1]], options: args[2] ?? {}, frames: [], renders: 0, disposed: 0, stats: [], world: this };
      runtime.worlds.push(this.kept);
    }
    update(frame: BeachSceneFrame) {
      this.kept.frames.push(frame);
      super.update(frame);
    }
    render(renderer: Parameters<typeof actual.BeachWorld.prototype.render>[0]) {
      super.render(renderer);
      this.kept.renders++;
      if (runtime.measure) this.kept.stats.push(this.measureFrameStats());
    }
    dispose() {
      this.kept.disposed++;
      super.dispose();
    }
  }
  return { ...actual, BeachWorld: Watched };
});
// The scene builder is real; the test only keeps each state it was given.
vi.mock('../src/arcade/games/beach-ball/play/scene', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { runtime.states.push(s); return actual.beachScene(s, o); } };
});

const { BeachLesson, LESSON_FADE } = await import('../src/arcade/games/beach-ball/play/ShowMe');
const { BeachLessonRound, COUNT_LESSON, lessonFor, SOLO_LESSON, TOGETHER_LESSON, THUMB_Y, SOLO_PRESS, SOLO_LIFT } = await import('../src/arcade/games/beach-ball/play/lesson');
const { BeachWorld } = await import('../src/arcade/games/beach-ball/three/BeachWorld');
const { gpuResourcesOf } = await import('../src/arcade/games/beach-ball/three/dispose');
const { beachFraming, courtToScreen } = await import('../src/arcade/games/beach-ball/play/framing');
const { coralIslander } = await import('../src/arcade/familyLearners');

const FRAME = 1 / 60;
/** The drawing buffer in pixels, as the GL surface reports it: a 300 x 400 pt picture at a pixel ratio of 2. */
const PX = { w: 600, h: 800 };
const PT = { w: 300, h: 400 };
const renderer = () => ({ render() {}, localClippingEnabled: false }) as never;
const LESSON_FRAMES = (script: { end: number }) => Math.ceil(script.end / 500 / FRAME) + 2;
let root: ReactTestRenderer | undefined;

async function mount(props: React.ComponentProps<typeof BeachLesson> = {}) {
  await act(async () => { root = create(<BeachLesson {...props}/>); });
  return root!;
}
async function frames(n: number, dt = FRAME, px = PX) {
  for (let i = 0; i < n; i++) await act(async () => { runtime.gl!.onFrame(renderer(), px.w, px.h, dt); });
}
const byTestID = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === 'string') as ReactTestInstance[];
const thumbAt = (seat: 0 | 1) => {
  const t = byTestID(`beach-lesson-thumb-${seat + 1}`)[0];
  if (!t) return null;
  const st = t.props.style as { left: number; top: number; width: number };
  return { x: st.left + st.width / 2, y: st.top + st.width / 2 };
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, worlds: [], states: [], reduced: false, look: { ...defaultLook, hairStyle: hairStyles[2], hat: hats[1] }, fades: [], cover: null, ratio: 2, measure: false, eager: false, screen: { width: 320, height: 568, fontScale: 1 } });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe('the solo lesson on the real beach', () => {
  it("builds nothing until the sheet draws, then stands the child's own Islander at the bottom paddle in their design, with Bibi's paddle across the sand", async () => {
    await mount({ outfit: 'starlight' });
    expect(runtime.worlds).toHaveLength(0);
    expect(runtime.gl!.active).toBe(true);
    await frames(1);
    expect(runtime.worlds).toHaveLength(1);
    const w = runtime.worlds[0];
    expect(w.looks).toEqual([runtime.look, null]);
    expect(w.options.designs).toEqual(['starlight']);
    expect(w.frames[0].seats[0].design).toBe('starlight');
    expect(w.frames[0].seats[1].design).toBe('island');
    expect(w.frames[0]).toMatchObject({ width: PT.w, height: PT.h, mode: 'solo', insets: { top: 0, bottom: 0 } });
    expect(w.renders).toBe(1);
  });

  it('draws every frame from the real lesson round: the paddles and the ball are the rules\' own, frame by frame', async () => {
    await mount();
    const truth = new BeachLessonRound(SOLO_LESSON);
    for (let i = 0; i < LESSON_FRAMES(SOLO_LESSON); i++) {
      await frames(1);
      if (!truth.done) truth.advance(FRAME);
      expect(runtime.states.at(-1)).toEqual(truth.state);
      const f = runtime.worlds[0].frames.at(-1)!;
      expect(f.seats.map(s => s.x)).toEqual(truth.state.paddles.map(p => p.x));
    }
    expect(truth.state.points).toEqual([1, 0]);
    const kinds = new Set(runtime.worlds[0].frames.flatMap(f => (f.effects ?? []).map(e => e.kind)));
    // The drop-in ring at the opening and after the point, the surf splash at Bibi's end, and the flicked ball's trail.
    expect(kinds.has('drop-ring')).toBe(true);
    expect(kinds.has('surf-splash')).toBe(true);
    expect(runtime.worlds[0].frames.some(f => f.balls.some(b => (b.trail?.length ?? 0) > 3))).toBe(true);
    // The ring shows again after the point, shrinking onto the serve spot.
    const point = runtime.states.findIndex(s => s.points[0] === 1);
    const rings = runtime.worlds[0].frames.slice(point).flatMap(f => (f.effects ?? []).filter(e => e.kind === 'drop-ring').map(e => e.scale!));
    expect(rings.length).toBeGreaterThan(30);
    for (let i = 1; i < rings.length; i++) expect(rings[i]).toBeLessThan(rings[i - 1]);
  });

  it('shows the thumb on the sand below the Islander only while it is down, and follows the slide', async () => {
    await mount();
    const framing = beachFraming(PT.w, PT.h, { top: 0, bottom: 0, left: 0, right: 0 }, 'solo');
    const truth = new BeachLessonRound(SOLO_LESSON);
    let seen = 0;
    for (let i = 0; i < LESSON_FRAMES(SOLO_LESSON); i++) {
      await frames(1);
      if (!truth.done) truth.advance(FRAME);
      const x = truth.thumb(0);
      if (x === null) expect(thumbAt(0)).toBeNull();
      else {
        const p = courtToScreen(framing, x, THUMB_Y[0]);
        expect(thumbAt(0)).toEqual({ x: Math.round(p.x), y: Math.round(p.y) });
        seen++;
      }
      expect(thumbAt(1)).toBeNull();
      if (truth.tick < SOLO_PRESS || truth.tick >= SOLO_LIFT) expect(thumbAt(0)).toBeNull();
    }
    expect(seen).toBeGreaterThan(90);
  });

  it('rests on its last moment, fades out, and starts again from the opening drop-in', async () => {
    await mount();
    await frames(LESSON_FRAMES(SOLO_LESSON));
    expect(runtime.states.at(-1)!.tick).toBe(SOLO_LESSON.end);
    const last = runtime.states.at(-1)!;
    // Resting a second: the beach gets the same moment again, and nothing has faded yet.
    await frames(60);
    expect(runtime.states.at(-1)).toBe(last);
    expect(runtime.fades).toEqual([]);
    // The rest ends at 1.2 s, and the veil fades in over the last moment.
    await frames(14);
    expect(runtime.fades).toEqual([1]);
    expect(runtime.cover!.value).toBe(1);
    expect(runtime.states.at(-1)).toBe(last);
    // Once the veil is down, the next showing starts at the opening drop-in and the veil lifts.
    let n = 0;
    while (runtime.fades.length < 2 && n++ < 60) await frames(1);
    // The veil came down during the 14 frames above, so the rest of its 0.3 s fade is still to run here.
    expect(n).toBeGreaterThanOrEqual(Math.floor(LESSON_FADE / FRAME) - 4);
    expect(runtime.fades).toEqual([1, 0]);
    expect(runtime.states.at(-1)!.tick).toBeLessThan(10);
    expect(runtime.states.at(-1)!.points).toEqual([0, 0]);
    // The same beach draws the next showing: nothing is rebuilt.
    expect(runtime.worlds).toHaveLength(1);
    expect(runtime.worlds[0].disposed).toBe(0);
  });
});

describe('the two-player lesson on the real beach', () => {
  it("stands the child's Islander at the bottom and Player 2's neutral coral Islander at the top, the board's rule with no saved learner", async () => {
    await mount({ together: true, outfit: 'sunhat' });
    await frames(1);
    const w = runtime.worlds[0];
    expect(w.looks).toEqual([runtime.look, coralIslander]);
    expect(w.options.designs).toEqual(['sunhat']);
    expect(w.frames[0].mode).toBe('together');
  });

  it('rallies the ball back and forth on the real rules, with a thumb at each end while its finger is down', async () => {
    await mount({ together: true });
    const framing = beachFraming(PT.w, PT.h, { top: 0, bottom: 0, left: 0, right: 0 }, 'together');
    const truth = new BeachLessonRound(TOGETHER_LESSON);
    let both = 0;
    for (let i = 0; i < LESSON_FRAMES(TOGETHER_LESSON); i++) {
      await frames(1);
      if (!truth.done) truth.advance(FRAME);
      expect(runtime.states.at(-1)).toEqual(truth.state);
      for (const seat of [0, 1] as const) {
        const x = truth.thumb(seat);
        if (x === null) expect(thumbAt(seat)).toBeNull();
        else {
          const p = courtToScreen(framing, x, THUMB_Y[seat]);
          expect(thumbAt(seat)).toEqual({ x: Math.round(p.x), y: Math.round(p.y) });
        }
      }
      if (thumbAt(0) && thumbAt(1)) both++;
    }
    expect(truth.state.hits).toBe(3);
    expect(both).toBeGreaterThan(300);
    // Player 2's thumb reaches in from the top end, turned to face them.
    expect(byTestID('beach-lesson-thumb-2')[0].props.style.transform).toEqual([{ rotate: '180deg' }]);
  });
});

describe('Reduce Motion', () => {
  for (const together of [false, true]) {
    const script = together ? TOGETHER_LESSON : SOLO_LESSON;
    it(`${together ? 'two players' : 'solo'}: draws one still frame of the real run, at the script's still, and the stage stops drawing`, async () => {
      runtime.reduced = true;
      await mount({ together });
      // The stage is inactive from the start: it draws one still frame, and frames after it get no time.
      expect(runtime.gl!.active).toBe(false);
      await frames(1, 0);
      const truth = new BeachLessonRound(script);
      truth.seek(script.still);
      const drawn = runtime.states.at(-1)!;
      expect(drawn).toEqual(truth.state);
      expect(drawn.tick).toBe(script.still);
      // A redraw, as after a resize, draws the very same moment again, and nothing ever fades.
      await frames(5, 0);
      await frames(5);
      expect(runtime.states.slice(-10).every(s => s === drawn)).toBe(true);
      expect(runtime.fades).toEqual([]);
      expect(runtime.worlds).toHaveLength(1);
      const w = runtime.worlds[0];
      expect(w.frames.every(f => f.reducedMotion)).toBe(true);
      // The still is drawn with the board's Reduce Motion look: no trail, no rolling spin, no paddle dip and no sparks.
      for (const f of w.frames) {
        expect(f.balls.every(b => !b.trail?.length && b.spin === undefined)).toBe(true);
        expect(f.seats.every(seat => !seat.rebound)).toBe(true);
        expect((f.effects ?? []).some(e => e.kind === 'spark' || e.kind === 'confetti' || e.kind === 'wind-streak')).toBe(false);
      }
      // Each finger that is down at the still shows its thumb.
      expect(thumbAt(0)).not.toBeNull();
      expect(thumbAt(1) !== null).toBe(together);
      const label = String(root!.root.findAll(n => n.props.testID === 'beach-lesson')[0].props.accessibilityLabel);
      expect(label).toMatch(together ? /Player 2 has just slid their paddle/ : /has just slid the paddle through the ball/);
    });
  }

  for (const countBy of [1, 2, 5] as const) for (const together of [false, true]) it(`${lessonFor(countBy, together).level} ${together ? 'two players' : 'solo'}: shows the still when the setting arrives after the lesson has begun, even if the stage draws it at once`, async () => {
    // The app asks the system for this setting, so every sheet opens without it and hears the answer a moment later.
    runtime.eager = true;
    await mount({ together, countBy });
    await frames(3);
    runtime.reduced = true;
    await act(async () => { root!.update(<BeachLesson together={together} countBy={countBy}/>); });
    // The stage has drawn its one frame, and nothing asks it for another.
    const still = lessonFor(countBy, together).still;
    expect(runtime.states.at(-1)!.tick).toBe(still);
    expect(thumbAt(0)).not.toBeNull();
    expect(thumbAt(1) !== null).toBe(together);
    expect(byTestID('beach-pop')).toHaveLength(countBy === 1 ? 0 : 1);
    // That frame was drawn on the beach that stays, not on the one that was freed.
    expect(runtime.worlds.map(w => w.disposed)).toEqual([1, 0]);
  });

  it('without Reduce Motion, keeps the stage drawing and the lesson moving', async () => {
    await mount();
    expect(runtime.gl!.active).toBe(true);
    await frames(30);
    expect(runtime.states.at(-1)!.tick).toBeGreaterThan(200);
    const label = String(root!.root.findAll(n => n.props.testID === 'beach-lesson')[0].props.accessibilityLabel);
    expect(label).toMatch(/keeps sliding as it hits/);
  });
});

describe("Counting Coast's lesson", () => {
  const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
  const words = (id: string) => byTestID(id).map(textOf);

  for (const by of [2, 5] as const) for (const together of [false, true]) {
    const script = lessonFor(by, together), who = `by ${by}, ${together ? 'two players' : 'solo'}`;
    it(`${who}: draws the real ${script.level} round, with "Count +${by}" all along and the score going from 0 to ${by} as "+${by}" pops`, async () => {
      await mount({ together, countBy: by });
      const truth = new BeachLessonRound(script), scores = new Set<string>();
      let pops = 0;
      for (let i = 0; i < LESSON_FRAMES(script); i++) {
        await frames(1);
        if (!truth.done) truth.advance(FRAME);
        expect(runtime.states.at(-1)).toEqual(truth.state);
        expect(words('beach-count-by')).toEqual([`Count +${by}`]);
        const points = truth.state.points[0] * by, score = together ? words('beach-score-0')[0] : words('beach-scores')[0];
        expect(score).toBe(together ? `● ${points}` : `●You${points} · 0Bibi◆`);
        scores.add(score);
        const shown = words('beach-pop');
        pops += shown.length;
        if (shown.length) expect([points, ...shown]).toEqual([by, `+${by}`]);
      }
      expect(scores.size).toBe(2);
      expect(pops).toBeGreaterThan(40);
      // A lesson has nothing to press.
      expect(root!.root.findAll(n => typeof n.props.onPress === 'function')).toHaveLength(0);
      expect(String(byTestID('beach-lesson')[0].props.accessibilityLabel)).toContain(`The splash counts ${by}, so ${together ? 'Player 1’s' : 'your'} score is ${by}. Then`);
    });

    it(`${who}: under Reduce Motion is the one still with the "+${by}" showing and the score at ${by}`, async () => {
      runtime.reduced = true;
      await mount({ together, countBy: by });
      expect(runtime.gl!.active).toBe(false);
      await frames(3, 0);
      expect(runtime.states.at(-1)!.tick).toBe(script.still);
      expect(words('beach-pop')).toEqual([`+${by}`]);
      expect(words('beach-count-by')).toEqual([`Count +${by}`]);
      expect(together ? words('beach-score-0') : words('beach-scores')).toEqual([together ? `● ${by}` : `●You${by} · 0Bibi◆`]);
      expect(String(byTestID('beach-lesson')[0].props.accessibilityLabel)).toMatch(new RegExp(`has just splashed past .* The splash counts ${by}, so .* score is ${by}\\.$`));
    });
  }

  it('starts the next showing with the score back at 0, and shows no score while not active', async () => {
    await mount({ countBy: 2 });
    await frames(LESSON_FRAMES(COUNT_LESSON));
    expect(words('beach-scores')).toEqual(['●You2 · 0Bibi◆']);
    let n = 0;
    while (runtime.fades.length < 2 && n++ < 200) await frames(1);
    expect(runtime.fades).toEqual([1, 0]);
    expect(words('beach-scores')).toEqual(['●You0 · 0Bibi◆']);
    await act(async () => { root!.update(<BeachLesson countBy={2} active={false}/>); });
    expect(byTestID('beach-hud')).toHaveLength(0);
    expect(runtime.worlds[0].disposed).toBe(1);
  });

  it("draws no score over World 1's lessons", async () => {
    for (const together of [false, true]) {
      await mount({ together });
      await frames(240);
      expect(byTestID('beach-hud')).toHaveLength(0);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});

describe('while not active, and when the sheet closes', () => {
  it('has no GL surface, frees the beach and holds the lesson where it was; active again, it goes on from there on a new beach', async () => {
    await mount();
    await frames(120);
    const held = runtime.states.at(-1)!;
    expect(held.tick).toBeGreaterThan(900);
    expect(thumbAt(0)).not.toBeNull();
    await act(async () => { root!.update(<BeachLesson active={false}/>); });
    expect(runtime.gl).toBeNull();
    expect(runtime.worlds[0].disposed).toBe(1);
    expect(byTestID('beach-lesson-thumb-1')).toHaveLength(0);
    await act(async () => { root!.update(<BeachLesson active/>); });
    expect(runtime.gl!.active).toBe(true);
    await frames(1);
    expect(runtime.worlds).toHaveLength(2);
    const next = runtime.states.at(-1)!;
    expect(next.tick - held.tick).toBeGreaterThan(0);
    expect(next.tick - held.tick).toBeLessThanOrEqual(9);
    expect(next.points).toEqual(held.points);
  });

  it('starts the next showing, never an uncovered last moment, when it comes back after going inactive mid fade-out', async () => {
    await mount();
    await frames(LESSON_FRAMES(SOLO_LESSON));
    let n = 0;
    while (runtime.fades.length < 1 && n++ < 200) await frames(1);
    expect(runtime.fades).toEqual([1]);
    expect(runtime.states.at(-1)!.tick).toBe(SOLO_LESSON.end);
    // The sheet goes inactive part way through the fade-out, and the veil is lifted.
    await frames(5);
    await act(async () => { root!.update(<BeachLesson active={false}/>); });
    expect(runtime.cover!.value).toBe(0);
    await act(async () => { root!.update(<BeachLesson active/>); });
    await frames(1);
    // The uncovered first frame back is the opening of the next showing, not the finished one's last moment.
    expect(runtime.states.at(-1)!.tick).toBeLessThan(10);
    expect(runtime.states.at(-1)!.points).toEqual([0, 0]);
  });

  it('frees every geometry, material and texture the beach made when the sheet closes, with no growth over ten opens', async () => {
    const live = new Set<object>();
    for (let open = 0; open < 10; open++) {
      await mount({ together: open % 2 === 1, countBy: ([1, 2, 5] as const)[open % 3], outfit: open % 3 === 0 ? 'starlight' : 'island' });
      await frames(90);
      const w = runtime.worlds.at(-1)!, world = w.world as InstanceType<typeof BeachWorld>;
      const { geometries, materials, textures } = gpuResourcesOf(world.scene);
      const owned = world.ownedResources();
      const all: (BufferGeometry | Material | Texture)[] = [...geometries, ...materials, ...textures, ...owned.geometries, ...owned.materials];
      for (const r of all) {
        live.add(r);
        r.addEventListener('dispose', () => live.delete(r));
      }
      await act(async () => { root!.unmount(); });
      root = undefined;
      expect(w.disposed).toBe(1);
      expect(live.size, `open ${open + 1}`).toBe(0);
    }
    expect(runtime.worlds).toHaveLength(10);
    expect(runtime.worlds.every(w => w.disposed === 1)).toBe(true);
  });
});

/** The look with the most triangles, picking the heaviest of each wardrobe choice in turn. */
function heaviestLook(): IslanderLook {
  const triangles = (look: IslanderLook) => {
    const world = new BeachWorld(look, null);
    let t = 0;
    world.rig(0)!.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; });
    world.dispose();
    return t;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { const t = triangles({ ...look, [key]: option }); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  return look;
}

describe('the budget', () => {
  it('stays within 120 draw calls and 120,000 triangles on every frame of every lesson, with the heaviest Islander', async () => {
    runtime.look = heaviestLook();
    runtime.measure = true;
    const peak = { drawCalls: 0, triangles: 0 };
    for (const countBy of [1, 2, 5] as const) for (const together of [false, true]) for (const reduced of [false, true]) {
      runtime.reduced = reduced;
      await mount({ together, countBy, outfit: 'starlight' });
      await frames(LESSON_FRAMES(lessonFor(countBy, together)));
      const stats = runtime.worlds.at(-1)!.stats;
      expect(stats.length).toBeGreaterThan(300);
      for (const s of stats) {
        expect(s.drawCalls).toBeLessThanOrEqual(120);
        expect(s.triangles).toBeLessThanOrEqual(120_000);
        peak.drawCalls = Math.max(peak.drawCalls, s.drawCalls);
        peak.triangles = Math.max(peak.triangles, s.triangles);
      }
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    console.info(`beach lesson peak: ${JSON.stringify(peak)}`);
  });
});

describe('the picture with the start button pinned under it', () => {
  const height = () => {
    const style = [byTestID('beach-lesson')[0].props.style].flat(2) as { height?: number }[];
    return Object.assign({}, ...style).height as number | undefined;
  };

  it('keeps the 3:4 picture on a 320 x 568 phone held upright', async () => {
    await mount();
    expect(height()).toBe(325);
  });

  for (const together of [false, true]) {
    it(`fits the ${together ? 'two-player' : 'solo'} beach above the button on a 667 x 375 phone held sideways, with each thumb's ring inside the picture`, async () => {
      runtime.screen = { width: 667, height: 375, fontScale: 1 };
      await mount({ together });
      expect(height()).toBe(176);
      // The sheet's picture is 484 pt wide there, so the surface hands the lesson a 484 x 176 pt frame.
      const box = { w: 484 * 2, h: 176 * 2 }, ring = 26 * 0.75;
      const seen = new Set<number>();
      for (let i = 0; i < LESSON_FRAMES(together ? TOGETHER_LESSON : SOLO_LESSON); i++) {
        await frames(1, FRAME, box);
        for (const seat of [0, 1] as const) {
          const t = thumbAt(seat);
          if (!t) continue;
          seen.add(seat);
          expect(t.y - ring).toBeGreaterThanOrEqual(0);
          expect(t.y + ring).toBeLessThanOrEqual(176);
        }
      }
      expect([...seen].sort()).toEqual(together ? [0, 1] : [0]);
      const frame = runtime.worlds[0].frames[0];
      expect(frame).toMatchObject({ width: 484, height: 176, insets: { top: 16, bottom: 16 } });
    });
  }

  it('shrinks both thumbs with the short picture, and keeps Player 2\'s turned to face them', async () => {
    runtime.screen = { width: 667, height: 375, fontScale: 1 };
    await mount({ together: true });
    const seen = new Map<number, unknown>();
    for (let i = 0; i < LESSON_FRAMES(TOGETHER_LESSON) && seen.size < 2; i++) {
      await frames(1, FRAME, { w: 484 * 2, h: 176 * 2 });
      for (const n of [1, 2]) {
        const [t] = byTestID(`beach-lesson-thumb-${n}`);
        if (t) seen.set(n, t.props.style.transform);
      }
    }
    expect(seen.get(1)).toEqual([{ scale: 176 / 325 }]);
    expect(seen.get(2)).toEqual([{ scale: 176 / 325 }, { rotate: '180deg' }]);
  });
});
