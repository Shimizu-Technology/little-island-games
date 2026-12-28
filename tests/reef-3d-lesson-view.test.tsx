/**
 * RB1.17 (issue #591): Reef Builder 3D's "Show me" picture (play/ShowMe.tsx) as the sheet draws it. Only the GL surface
 * and the lagoon stand in: the lesson's own round (play/lesson.ts) plays on the real engine, and every scene the lagoon
 * is handed is checked.
 *
 * - In motion: the hand comes to the coral, lifts, carries and drops it, the lesson loops on a fresh lagoon behind a
 *   cover that fades out and back in on the lesson's own frames, and it makes no sound.
 * - Reduce Motion's fades: closing the sheet part way through one cancels it and every still to come; a rotation part
 *   way through one draws the next pose on the new framing, and a screen reader hears each line only with its own pose.
 * - Every 3D source goes when the sheet closes or the app leaves, and when the picture goes.
 * - Reduce Motion: four still poses with fades, each drawn once; nothing in a still moves.
 * - A screen reader: each step said once, in order, each at least the lead after the last.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefSceneFrame } from "../src/arcade/games/reef-builder/three/frame";

const app = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  reduced: false,
  reader: false,
  worlds: [] as { scenes: ReefSceneFrame[]; renders: number; disposed: boolean; rendered: ReefSceneFrame | null }[],
  said: [] as { line: string; at: number; still?: string; drawn?: { renders: number; beat: string } }[],
  playSound: vi.fn(),
  now: (): number => 0,
  /** Which still the picture shows as a line is said, when a test asks. */
  stillAt: undefined as undefined | (() => string),
  /** What the newest lagoon has actually rendered as a line is said, when a test asks. */
  drawnAt: undefined as undefined | (() => { renders: number; beat: string }),
  window: { width: 393, height: 852, fontScale: 1 },
  /** When set, a fade waits to be finished (or cut off by `stopAnimation`) instead of finishing at once. */
  holdFades: false,
  /** The screen reader's change listener, so a test can turn it on mid-lesson. */
  readerChanged: undefined as undefined | ((on: boolean) => void),
  fades: [] as { to: number; at: number; done: (r: { finished: boolean }) => void }[],
}));
vi.mock("react-native", () => {
  class Value {
    constructor(public value: number) {}
    setValue(v: number) { this.value = v; }
    // As React Native does: stopping a fade under way tells it it did not finish.
    stopAnimation() { const cut = app.fades.splice(0); for (const f of cut) f.done({ finished: false }); }
  }
  return {
    View: "View",
    Platform: { OS: "ios" },
    Animated: {
      View: "AnimatedView", Value,
      timing: (v: Value, to: { toValue: number }) => ({ start: (cb?: (r: { finished: boolean }) => void) => {
        if (app.holdFades) app.fades.push({ to: to.toValue, at: app.now(), done: (r) => { if (r.finished) v.setValue(to.toValue); cb?.(r); } });
        else { v.setValue(to.toValue); cb?.({ finished: true }); }
      } }),
    },
    AccessibilityInfo: {
      isScreenReaderEnabled: async () => app.reader,
      addEventListener: (_: string, changed: (on: boolean) => void) => { app.readerChanged = changed; return { remove() {} }; },
      announceForAccessibility: (line: string) => app.said.push({ line, at: app.now(), still: app.stillAt?.(), drawn: app.drawnAt?.() }),
    },
    useWindowDimensions: () => app.window,
  };
});
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path" }));
vi.mock("expo-audio", () => ({
  createAudioPlayer: () => ({ play: app.playSound }),
  useAudioPlayer: () => ({ play: app.playSound }),
}));
vi.mock("expo-speech", () => ({ speak: app.playSound, stop: () => Promise.resolve() }));
vi.mock("react-native-safe-area-context", async () => ({ SafeAreaInsetsContext: (await import("react")).createContext(null) }));
vi.mock("../src/components/motion", () => ({ nativeDriver: true, useReducedMotion: () => app.reduced }));
vi.mock("../src/islander/active", async () => { const { defaultLook } = await import("../src/islander/look"); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { app.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class {
    rec = { scenes: [] as ReefSceneFrame[], renders: 0, disposed: false, rendered: null as ReefSceneFrame | null };
    constructor() { app.worlds.push(this.rec); }
    update(scene: ReefSceneFrame) { this.rec.scenes.push(scene); }
    render() { this.rec.renders++; this.rec.rendered = this.rec.scenes.at(-1) ?? null; }
    dispose() { this.rec.disposed = true; }
  },
}));

const { ReefLesson } = await import("../src/arcade/games/reef-builder/play/ShowMe");
const { REEF_LESSON_FADE_MS, REEF_LESSON_LINES, REEF_LESSON_READER_LEAD_MS, REEF_LESSON_STILL_MS, REEF_WORLD_LESSON, reefLessonSchedule, reefLessonStills } = await import("../src/arcade/games/reef-builder/play/lesson");
const { reefLevel } = await import("../src/arcade/games/reef-builder/engine");

let root: TestRenderer.ReactTestRenderer | undefined;
const onTone = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  app.gl = null; app.reduced = false; app.reader = false; app.worlds = []; app.said = []; app.now = () => 0; app.holdFades = false; app.fades = [];
  app.stillAt = undefined; app.drawnAt = undefined; app.readerChanged = undefined; app.window = { width: 393, height: 852, fontScale: 1 };
  onTone.mockClear();
  app.playSound.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const lessonOf = (active = true, held?: boolean) => <ReefLesson learning={false} together={false} goal="Fill a line. Let the fish swim free." onTone={onTone} outfit="sunhat" active={active} level={reefLevel("w1-1")} {...held === undefined ? {} : { held }}/>;
async function mount(active = true) { await act(async () => { root = TestRenderer.create(lessonOf(active)); }); }
/** Frames as the GL stage gives them: no time while it rests. */
async function frames(n: number, dt = 1 / 60) { await act(async () => { for (let i = 0; i < n; i++) app.gl!.onFrame({} as never, 0, 0, app.gl!.active ? dt : 0); }); }
const hands = () => root!.root.findAll((n) => n.props.testID === "reef-lesson-hand");
/** How covered the picture is now. */
const coverNow = () => (root!.root.findAll((n) => (n.type as unknown) === "AnimatedView")[0]!.props.style.opacity as { value: number }).value;
const stillNow = () => root!.root.findAll((n) => typeof n.props.testID === "string" && n.props.testID.startsWith("reef-lesson-still-"))[0]!.props.testID as string;
const lastScene = () => app.worlds.at(-1)!.scenes.at(-1)!;
/** Which beat a still scene shows (as the Reduce Motion test reads it). */
const beatOf = (s: ReefSceneFrame | null) => !s ? "none" : s.held ? (s.preview ? "glow" : s.landing?.length ? "light" : "lift") : s.celebration?.swimming.length ? "clear" : "?";
/** What the newest lagoon has rendered: how many times, and the beat of its last drawn scene ("none" before any). */
const drawnNow = () => { const w = app.worlds.at(-1); return { renders: w?.renders ?? 0, beat: beatOf(w?.rendered ?? null) }; };

describe("in motion", () => {
  it("lifts the coral with the hand on it, carries it, drops it into the gap, then loops on a fresh lagoon, with no sound", async () => {
    await mount();
    expect(app.gl!.active).toBe(true);
    await frames(20);
    expect(hands()).toHaveLength(0);
    expect(lastScene().held).toBeNull();
    // The hand comes to the tray coral before it presses: there, with nothing lifted yet.
    await frames(10);
    expect(hands()).toHaveLength(1);
    expect(lastScene().held).toBeNull();
    let held = 0, landing = 0, glow = 0, handAndHeld = 0;
    for (let i = 0; i < 60 * 6; i++) {
      await frames(1);
      const s = lastScene();
      if (s.held) held++;
      if (s.held && hands().length === 1) handAndHeld++;
      if (s.landing?.length) landing++;
      if (s.preview) glow++;
    }
    expect(held).toBeGreaterThan(60);
    expect(handAndHeld).toBe(held);
    expect(landing).toBeGreaterThan(30);
    expect(glow).toBeGreaterThan(20);
    // The bottom row cleared on the real round: nothing left on it.
    expect(lastScene().board.slice(56)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(lastScene().outfit).toBe("sunhat");
    // The rest and the fade, then a new showing: the old lagoon has gone.
    await frames(60 * 2);
    expect(app.worlds.length).toBe(2);
    expect(app.worlds[0]!.disposed).toBe(true);
    expect(app.worlds[1]!.disposed).toBe(false);
    expect(onTone).not.toHaveBeenCalled();
  });

  it("loops behind a soft cover: it fades out over the rest's end, the next showing starts fully covered, and it fades back in", async () => {
    await mount();
    const covers: { v: number; worlds: number }[] = [];
    for (let i = 0; i < 60 * 9; i++) {
      await frames(1);
      covers.push({ v: coverNow(), worlds: app.worlds.length });
    }
    expect(covers[0]!.v).toBe(0);
    const swap = covers.findIndex((c) => c.worlds === 2);
    expect(swap).toBeGreaterThan(0);
    // The old lagoon goes only under the full cover, and the new one starts under it.
    expect(covers[swap - 1]!.v).toBeLessThan(1);
    expect(covers[swap]!.v).toBe(1);
    // Out: rising frame by frame to the cover, over the fade's 18 frames, never a jump.
    const out = covers.slice(0, swap + 1).filter((c, i, all) => c.v > 0 && (i === 0 || all[i - 1]!.v < 1));
    expect(out.length).toBeGreaterThanOrEqual(17);
    // In: falling frame by frame back to clear.
    const back = covers.slice(swap).filter((c) => c.v > 0 && c.v < 1);
    expect(back.length).toBeGreaterThanOrEqual(16);
    expect(covers.at(-1)!.v).toBe(0);
    for (let i = 1; i < covers.length; i++) expect(Math.abs(covers[i]!.v - covers[i - 1]!.v), `frame ${i}`).toBeLessThanOrEqual(1 / 18 + 1e-9);
  });
});

describe("every 3D source goes", () => {
  it("when the sheet closes or the app leaves: no GL surface, the lagoon disposed; back again starts fresh; and on unmount", async () => {
    await mount();
    await frames(90);
    expect(app.worlds).toHaveLength(1);
    app.gl = null;
    await act(async () => { root!.update(lessonOf(false)); });
    expect(app.gl).toBeNull();
    expect(app.worlds.every((w) => w.disposed)).toBe(true);
    await act(async () => { root!.update(lessonOf(true)); });
    await frames(2);
    expect(app.worlds).toHaveLength(2);
    expect(lastScene().held).toBeNull();
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(app.worlds.every((w) => w.disposed)).toBe(true);
  });
});

describe("Reduce Motion", () => {
  it("four still poses with fades between, each drawn once: no drift, no hand moving, the surface resting between them", async () => {
    vi.useFakeTimers();
    app.reduced = true;
    await mount();
    const stills = reefLessonStills(REEF_WORLD_LESSON);
    const seen: string[] = [];
    for (let i = 0; i < stills.length; i++) {
      // The still is drawn; then the surface rests, and every frame it is given draws the very same picture.
      await frames(1);
      expect(app.gl!.active, `still ${i}`).toBe(false);
      await frames(5);
      const scenes = app.worlds.at(-1)!.scenes.slice(-6);
      for (const s of scenes) expect(s, `still ${i}`).toEqual(scenes[0]);
      expect(scenes[0]!.reducedMotion).toBe(true);
      seen.push(scenes[0]!.held ? (scenes[0]!.preview ? "glow" : scenes[0]!.landing?.length ? "light" : "lift") : scenes[0]!.celebration?.swimming.length ? "clear" : "?");
      const hand = hands()[0]?.props.style;
      await frames(3);
      expect(hands()[0]?.props.style).toEqual(hand);
      await act(async () => { vi.advanceTimersByTime(2600); });
    }
    expect(seen).toEqual(stills.map((s) => s.beat));
    expect(onTone).not.toHaveBeenCalled();
  });
});

describe("Reduce Motion's fades when the sheet closes", () => {
  it("closing part way through a fade cancels it and every still to come, a fade cut off or reported late included", async () => {
    vi.useFakeTimers();
    app.reduced = true;
    app.holdFades = true;
    await mount();
    await frames(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(stillNow()).toBe("reef-lesson-still-0");
    // The fade to the second still is under way when the sheet closes.
    await act(async () => { vi.advanceTimersByTime(2200); });
    expect(app.fades.map((f) => f.to)).toEqual([1]);
    const late = app.fades[0]!.done;
    await act(async () => { root!.update(lessonOf(false)); });
    // Cut off: told it did not finish, and nothing follows it.
    expect(app.fades).toEqual([]);
    expect(stillNow()).toBe("reef-lesson-still-0");
    // Even a fade that reports finishing after the close brings nothing, and no timer brings another still.
    await act(async () => { late({ finished: true }); });
    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(stillNow()).toBe("reef-lesson-still-0");
    expect(app.fades).toEqual([]);
  });
});

/** Steps the reader's clock, finishing fades and drawing only when the surface gives a frame. */
async function readerTo(clock: { t: number }, until: number, drawsAt: (t: number) => boolean, each?: (t: number) => Promise<void>) {
  while (clock.t < until) {
    clock.t += 100;
    await act(async () => { vi.advanceTimersByTime(100); });
    const ended = app.fades.filter((f) => clock.t - f.at >= 300);
    if (ended.length) await act(async () => { for (const f of ended) { app.fades.splice(app.fades.indexOf(f), 1); f.done({ finished: true }); } });
    await each?.(clock.t);
    if (app.gl?.active && drawsAt(clock.t)) await frames(1);
  }
}

describe("Reduce Motion's fades when the picture is reframed", () => {
  const stills = reefLessonStills(REEF_WORLD_LESSON);
  /** Each line said once, in order, each only once the lagoon has drawn its own pose, a lead or more apart. */
  function expectLinesWithTheirDrawnPoses() {
    expect(app.said.map((s) => s.line)).toEqual(stills.map((s) => REEF_LESSON_LINES[s.beat]));
    expect(app.said.map((s) => s.still)).toEqual(stills.map((_, i) => `reef-lesson-still-${i}`));
    expect(app.said.map((s) => s.drawn?.beat)).toEqual(stills.map((s) => s.beat));
    for (const s of app.said) expect(s.drawn!.renders, s.line).toBeGreaterThan(0);
    for (let i = 1; i < app.said.length; i++) expect(app.said[i]!.at - app.said[i - 1]!.at).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS);
  }

  it("a rotation part way through a fade, with a screen reader on: the next pose on the new framing, each line only once its own pose has drawn", async () => {
    vi.useFakeTimers();
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.stillAt = stillNow;
    app.drawnAt = drawnNow;
    await mount();
    await act(async () => { await Promise.resolve(); });
    const picture = () => root!.root.findAll((n) => n.props.testID === "reef-lesson" && n.props.style)[0]!.props.style as { width: number; height: number };
    const upright = picture();
    let rotated: { worlds: number; still: string; drawing: boolean } | null = null;
    // The sideways surface is slow to give its first frame: nothing drawn from the turn (4.4 s) until 5.0 s, past the
    // 4.7 s the light's line is due.
    const slowAfterTurn = (t: number) => t < 4400 || t >= 5000;
    await readerTo(clock, 30_000, slowAfterTurn, async (t) => {
      if (t === 4400) {
        // The fade to the second still (the landing light) has just begun: the phone turns.
        expect(app.fades.map((f) => f.to)).toEqual([1]);
        const before = app.worlds.length;
        app.window = { width: 852, height: 393, fontScale: 1 };
        await act(async () => { root!.update(lessonOf()); });
        rotated = { worlds: before, still: stillNow(), drawing: app.gl!.active };
      }
      if (t === 4900) {
        // The light's still is chosen, the upright lagoon gone, the sideways one not yet drawn: no line yet.
        expect(stillNow()).toBe("reef-lesson-still-1");
        expect(app.worlds[0]!.disposed).toBe(true);
        expect(app.said.map((s) => s.line)).toEqual([REEF_LESSON_LINES[stills[0]!.beat]]);
      }
      if (t === 5000) {
        // The first sideways frame draws the light's pose, and only then is its line said.
        expect(app.said).toHaveLength(1);
      }
    });
    // At once the step under way is finished: the light's still, the surface drawing it on the sideways picture.
    expect(rotated).toEqual({ worlds: 1, still: "reef-lesson-still-1", drawing: true });
    expect(picture()).not.toEqual(upright);
    expect(app.said[1]!.at).toBe(5000);
    expect(app.said[1]!.drawn).toEqual({ renders: 1, beat: "light" });
    expectLinesWithTheirDrawnPoses();
    expect(stillNow()).toBe(`reef-lesson-still-${stills.length - 1}`);
  });

  it("a slow first GL context, with a screen reader on: no line before the first still is drawn, then each with its pose", async () => {
    vi.useFakeTimers();
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.stillAt = stillNow;
    app.drawnAt = drawnNow;
    await mount();
    await act(async () => { await Promise.resolve(); });
    // The surface gives no frame until 2.5 s, past the first line's 1.8 s lead.
    await readerTo(clock, 2400, () => false);
    expect(app.worlds).toHaveLength(0);
    expect(app.said).toEqual([]);
    await readerTo(clock, 30_000, () => true);
    expect(app.said[0]!.at).toBe(2500);
    expect(app.said[0]!.drawn).toEqual({ renders: 1, beat: "lift" });
    expectLinesWithTheirDrawnPoses();
  });
  async function readerOn() {
    vi.useFakeTimers();
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.stillAt = stillNow;
    app.drawnAt = drawnNow;
    await mount();
    await act(async () => { await Promise.resolve(); });
    return clock;
  }
  const turn = async () => {
    app.window = app.window.width < app.window.height ? { width: 852, height: 393, fontScale: 1 } : { width: 393, height: 852, fontScale: 1 };
    await act(async () => { root!.update(lessonOf()); });
  };

  it("a rotation before the first line, the new surface slow to draw: the line waits for the pose drawn on the new lagoon", async () => {
    const clock = await readerOn();
    // The first still is drawn on the upright lagoon; at 1.0 s the phone turns, and the sideways surface gives no frame
    // until 2.5 s, past the first line's 1.8 s lead.
    await readerTo(clock, 1000, (t) => t < 1000, async (t) => { if (t === 1000) await turn(); });
    expect(app.worlds[0]!.disposed).toBe(true);
    await readerTo(clock, 2400, () => false);
    expect(app.said).toEqual([]);
    await readerTo(clock, 30_000, () => true);
    expect(app.said[0]!.at).toBe(2500);
    expect(app.said[0]!.drawn).toEqual({ renders: 1, beat: "lift" });
    expect(app.worlds.length).toBeGreaterThanOrEqual(2);
    expectLinesWithTheirDrawnPoses();
  });

  it("a late first line, then a rotation while its still holds: the next still keeps its full hold, and its line waits for its own pose", async () => {
    const clock = await readerOn();
    // A slow first draw (4.6 s) holds the first line to 4.6 s. Each still holds its full time after its line, so the
    // light's still now shows at 4.6 + 2.9 = 7.5 s, not at the old timetable's 4.7 s. At 5.0 s the phone turns, and the
    // sideways surface gives no frame until 7.0 s.
    const draws = (t: number) => (t >= 4600 && t < 5000) || t >= 7000;
    await readerTo(clock, 30_000, draws, async (t) => {
      if (t === 5000) await turn();
      if (t === 7400) {
        expect(stillNow()).toBe("reef-lesson-still-0");
        expect(app.said.map((s) => s.at)).toEqual([4600]);
      }
    });
    expect(app.said.map((s) => s.at).slice(0, 2)).toEqual([4600, 7600]);
    expect(app.said[1]!.drawn?.beat).toBe("light");
    expectLinesWithTheirDrawnPoses();
  });
  it("a rotation, then a surface that draws nothing until past the next still's time: the light's line is not skipped, and every step comes in order", async () => {
    const clock = await readerOn();
    // At 4.4 s, part way into the fade to the light, the phone turns, and the sideways surface gives no frame until
    // 8.0 s: past the time the old timetable moved on to the third still. The lesson waits for the light's pose.
    await readerTo(clock, 30_000, (t) => t < 4400 || t >= 8000, async (t) => {
      if (t === 4400) await turn();
      if (t === 7900) {
        expect(stillNow()).toBe("reef-lesson-still-1");
        expect(app.said.map((s) => s.line)).toEqual([REEF_LESSON_LINES[stills[0]!.beat]]);
      }
    });
    expect(app.said[1]!.at).toBe(8000);
    expect(app.said[1]!.drawn).toEqual({ renders: 1, beat: "light" });
    expectLinesWithTheirDrawnPoses();
    expect(stillNow()).toBe(`reef-lesson-still-${stills.length - 1}`);
  });
  it("the wall clock set back as the light draws, then a rotation: its line is said once, with its own drawn pose", async () => {
    const clock = await readerOn();
    // A line said while the lagoon it was drawn on has gone (and the new one not yet drawn) shows as "gone".
    app.stillAt = () => (app.worlds.at(-1)?.disposed ? "gone" : stillNow());
    // At 4.7 s the light's still draws as the device clock is set back 1.7 s; at 4.8 s the phone turns, and the
    // sideways surface gives no frame until 6.0 s. A clock change neither holds a line back nor lets one through early:
    // the light's line comes on the step after its draw (4.8 s, before the turn), not 1.7 s late on a lagoon that has gone.
    await readerTo(clock, 30_000, (t) => t < 4800 || t >= 6000, async (t) => {
      if (t === 4700) vi.setSystemTime(Date.now() - 1700);
      if (t === 4800) await turn();
    });
    expect(app.said[1]!.at).toBe(4800);
    expect(app.said[1]!.drawn?.beat).toBe("light");
    expectLinesWithTheirDrawnPoses();
    expect(stillNow()).toBe(`reef-lesson-still-${stills.length - 1}`);
  });
});

describe("the stills' timetable on a steady surface", () => {
  /** A 50 Hz surface: each tick the clock moves 20 ms, the GL frame draws, and only then does a fade that has run its
   * time report finishing, so each new pose draws a frame after its fade (the latency a real surface has). */
  async function paced(clock: { t: number }, until: number, each: (t: number) => void | Promise<void> = () => {}, drawsAt: (t: number) => boolean = () => true) {
    while (clock.t < until) {
      clock.t += 20;
      await act(async () => { vi.advanceTimersByTime(20); });
      if (app.gl?.active && drawsAt(clock.t)) await frames(1, 0.02);
      const ended = app.fades.filter((f) => clock.t - f.at >= 300);
      if (ended.length) await act(async () => { for (const f of ended) { app.fades.splice(app.fades.indexOf(f), 1); f.done({ finished: true }); } });
      await each(clock.t);
    }
  }
  /** When each fade up (to the cover) began, as the fades are handed out. */
  const fadeUps = (into: number[]) => () => { for (const f of app.fades) if (f.to === 1 && !into.includes(f.at)) into.push(f.at); };
  async function start(reader: boolean) {
    vi.useFakeTimers();
    app.reader = reader;
    app.reduced = !reader;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.drawnAt = drawnNow;
    await mount();
    await act(async () => { await Promise.resolve(); });
    return clock;
  }

  it("with a screen reader: each line within a frame of its planned time, the last as on time as the first", async () => {
    const clock = await start(true);
    await paced(clock, 14_000, () => {});
    const planned = reefLessonSchedule(REEF_WORLD_LESSON, true).map((s) => s.start);
    expect(app.said).toHaveLength(planned.length);
    app.said.forEach((s, i) => expect(Math.abs(s.at - planned[i]!), s.line).toBeLessThanOrEqual(20));
  });

  it("under Reduce Motion: each still drawn within a frame of its planned time, loop after loop", async () => {
    const clock = await start(false);
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    const loop = schedule.at(-1)!.start + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
    // When each pose is first drawn: a new beat on a lagoon's rendered scene.
    const drawn: number[] = [];
    let last = "";
    await paced(clock, loop * 3 + 100, (t) => {
      const w = app.worlds.at(-1);
      const now = `${app.worlds.length}:${beatOf(w?.rendered ?? null)}`;
      if (w?.rendered && now !== last) drawn.push(t);
      last = now;
    });
    const planned = [0, 1, 2].flatMap((k) => schedule.map((s) => k * loop + s.start));
    expect(drawn.length).toBeGreaterThanOrEqual(planned.length);
    planned.forEach((p, i) => expect(Math.abs(drawn[i]! - p), `pose ${i}`).toBeLessThanOrEqual(20));
  });

  it("a rotation whose new surface draws again within a few frames of the plan: the still still gets its full hold after its line", async () => {
    const clock = await start(true);
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // The fade to the light begins at 4.4 s and the phone turns then; the sideways surface draws from 4.76 s, only 60 ms
    // past the light's planned 4.7 s: an interruption all the same, so no frame latency is taken off its hold.
    await paced(clock, 14_000, async (t) => {
      seen();
      if (t === 4400) {
        app.window = { width: 852, height: 393, fontScale: 1 };
        await act(async () => { root!.update(lessonOf()); });
      }
    }, (t) => t < 4400 || t >= 4760);
    expect(app.said[1]!.drawn?.beat).toBe("light");
    expect(app.said[1]!.at).toBeGreaterThanOrEqual(4760);
    const next = ups.find((at) => at > app.said[1]!.at)!;
    expect(next - app.said[1]!.at).toBeGreaterThanOrEqual(2600);
  });

  /** The picture's next turn, upright to sideways or back. */
  const turnNow = async () => {
    app.window = app.window.width < app.window.height ? { width: 852, height: 393, fontScale: 1 } : { width: 393, height: 852, fontScale: 1 };
    await act(async () => { root!.update(lessonOf()); });
  };

  it("a rotation the still before had already outlasted: the next still keeps to the plan", async () => {
    const clock = await start(true);
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // At 3.0 s, while the first still holds, the phone turns, and the sideways surface draws again at once. The light's
    // still comes later on its own plan, so its fade to the next begins on time: 4.7 + 2.6 = 7.3 s.
    await paced(clock, 8000, async (t) => { seen(); if (t === 3000) await turnNow(); }, (t) => t !== 3000);
    expect(ups).toContain(7300);
  });

  it("held part way through, on a steady surface: every pose still draws within a frame of its plan, and only the unheld lines are said", async () => {
    const clock = await start(true);
    const stills = reefLessonStills(REEF_WORLD_LESSON);
    const planned = reefLessonSchedule(REEF_WORLD_LESSON, true).map((s) => s.start);
    // When each pose is first drawn.
    const first = new Map<string, number>();
    const record = (t: number) => { const b = beatOf(app.worlds.at(-1)?.rendered ?? null); if (b !== "none" && !first.has(b)) first.set(b, t); };
    await paced(clock, 3000, record);
    await act(async () => { root!.update(lessonOf(true, true)); });
    await paced(clock, 7000, record);
    await act(async () => { root!.update(lessonOf(true)); });
    await paced(clock, 14_000, record);
    // The first pose draws with the first frame (its line comes a lead later); each next one as its line is due.
    expect(first.get(stills[0]!.beat)!).toBeLessThanOrEqual(20);
    stills.slice(1).forEach((s, i) => expect(Math.abs(first.get(s.beat)! - planned[i + 1]!), s.beat).toBeLessThanOrEqual(20));
    expect(app.said.map((s) => s.line)).toEqual([0, 2, 3].map((i) => REEF_LESSON_LINES[stills[i]!.beat]));
  });

  it("under Reduce Motion, back from the background part way through: the fresh lesson keeps to its own plan from the return", async () => {
    const clock = await start(false);
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    await paced(clock, 2000);
    await act(async () => { root!.update(lessonOf(false)); });
    await paced(clock, 2100);
    const back = clock.t;
    await act(async () => { root!.update(lessonOf(true)); });
    const ups: number[] = [];
    const seen = fadeUps(ups);
    let light = 0;
    await paced(clock, back + 3000, (t) => { seen(); if (!light && beatOf(app.worlds.at(-1)?.rendered ?? null) === "light") light = t; });
    // The first fade up a full still after the return, and the light within a frame of its plan.
    expect(ups[0]! - back).toBe(REEF_LESSON_STILL_MS);
    expect(light - back - schedule[1]!.start).toBeGreaterThanOrEqual(0);
    expect(light - back - schedule[1]!.start).toBeLessThanOrEqual(20);
  });

  it("a rotation a frame before a fade, its new lagoon not yet drawn as the fade begins: the next still still gets its full hold", async () => {
    const clock = await start(true);
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // The phone turns at 4.38 s, a frame before the fade to the light at 4.4 s, and the sideways surface draws from 4.78 s.
    await paced(clock, 9000, async (t) => { seen(); if (t === 4380) await turnNow(); }, (t) => t < 4380 || t >= 4780);
    expect(app.said[1]!.drawn?.beat).toBe("light");
    const next = ups.find((at) => at > app.said[1]!.at)!;
    expect(next - app.said[1]!.at).toBeGreaterThanOrEqual(2600);
  });

  it("under Reduce Motion, a rotation a frame before a loop's last fade: the next loop's first still gets its full hold", async () => {
    const clock = await start(false);
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    const loop = schedule.at(-1)!.start + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // The loop's fade up begins at 9.7 s; the phone turns at 9.68 s, and the sideways surface draws from 10.08 s.
    let lifted = 0;
    await paced(clock, loop + 2600, async (t) => {
      seen();
      if (t === loop - 320) await turnNow();
      if (!lifted && t >= loop && app.worlds.at(-1)?.rendered && beatOf(app.worlds.at(-1)!.rendered) === "lift") lifted = t;
    }, (t) => t < loop - 320 || t >= loop + 80);
    expect(lifted).toBeGreaterThanOrEqual(loop + 80);
    const next = ups.find((at) => at > lifted)!;
    expect(next - lifted).toBeGreaterThanOrEqual(REEF_LESSON_STILL_MS);
  });

  it("a rotation before the lagoon has drawn at all is no interruption: the first fade comes on time", async () => {
    const clock = await start(false);
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // Nothing drawn until 60 ms, and the phone turns at 20 ms: no lagoon goes, so the plan stands (the fade at 2.2 s).
    await paced(clock, 3000, async (t) => { seen(); if (t === 20) await turnNow(); }, (t) => t >= 60);
    expect(ups[0]).toBe(2200);
  });

  it("under Reduce Motion, a rotation during a loop's last fade: the next loop's first still gets its full hold", async () => {
    const clock = await start(false);
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    const loop = schedule.at(-1)!.start + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
    const ups: number[] = [];
    const seen = fadeUps(ups);
    // The loop's fade up begins at 9.7 s; at 9.94 s the phone turns, and the sideways surface draws from 10.08 s.
    let lifted = 0;
    await paced(clock, loop + 2600, async (t) => {
      seen();
      if (t === loop - 60) await turnNow();
      if (!lifted && t > loop - 60 && app.worlds.at(-1)?.rendered && beatOf(app.worlds.at(-1)!.rendered) === "lift") lifted = t;
    }, (t) => t < loop - 60 || t >= loop + 80);
    expect(lifted).toBeGreaterThanOrEqual(loop + 80);
    const next = ups.find((at) => at > lifted)!;
    expect(next - lifted).toBeGreaterThanOrEqual(REEF_LESSON_STILL_MS);
  });

  it("under Reduce Motion, a screen reader turned on as a loop's last fade finishes: the first line gets its full lead", async () => {
    const clock = await start(false);
    app.drawnAt = drawnNow;
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    const loop = schedule.at(-1)!.start + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
    await paced(clock, loop - 20);
    // The last fade is reported late, at 10.06 s, in the same batch as the screen reader coming on.
    for (let i = 0; i < 4; i++) { clock.t += 20; await act(async () => { vi.advanceTimersByTime(20); }); await frames(1, 0.02); }
    const ended = app.fades.filter((f) => f.to === 1);
    expect(ended).toHaveLength(1);
    await act(async () => {
      app.fades.splice(app.fades.indexOf(ended[0]!), 1);
      ended[0]!.done({ finished: true });
      app.reader = true;
      app.readerChanged!(true);
    });
    const on = clock.t;
    await paced(clock, on + 3000);
    expect(app.said.length).toBeGreaterThan(0);
    expect(app.said[0]!.at - on).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS);
  });

  it("under Reduce Motion, a loop's last fade finishing as the app leaves: back again, the lesson starts fresh, not on the old loop's time", async () => {
    const clock = await start(false);
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, false);
    const loop = schedule.at(-1)!.start + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
    await paced(clock, loop - 20);
    // The tick the last fade finishes on: it finishes, and the app goes to the background, in the same batch.
    clock.t += 20;
    await act(async () => { vi.advanceTimersByTime(20); });
    await frames(1, 0.02);
    const ended = app.fades.filter((f) => f.to === 1 && clock.t - f.at >= 300);
    expect(ended).toHaveLength(1);
    await act(async () => {
      app.fades.splice(app.fades.indexOf(ended[0]!), 1);
      ended[0]!.done({ finished: true });
      root!.update(lessonOf(false));
    });
    // Back 60 ms later: the first fade up comes a full still after the return.
    for (let i = 0; i < 3; i++) { clock.t += 20; await act(async () => { vi.advanceTimersByTime(20); }); }
    const back = clock.t;
    await act(async () => { root!.update(lessonOf(true)); });
    const ups: number[] = [];
    await paced(clock, back + loop, fadeUps(ups));
    expect(ups[0]! - back).toBeGreaterThanOrEqual(REEF_LESSON_STILL_MS);
    expect(ups[0]! - back).toBeLessThanOrEqual(REEF_LESSON_STILL_MS + 20);
  });
});

describe("held over a starting round", () => {
  it("says no line while held, keeps drawing and keeps time, and speaks again once it is no longer held", async () => {
    vi.useFakeTimers();
    app.reader = true;
    let t = 0;
    app.now = () => t;
    await act(async () => { root = TestRenderer.create(lessonOf(true, true)); });
    await act(async () => { await Promise.resolve(); });
    const run = async (ms: number) => {
      for (let i = 0; i < ms; i += 100) {
        t += 100;
        await act(async () => { vi.advanceTimersByTime(100); });
        if (app.gl) await frames(1);
      }
    };
    // Past the first line's time and on into the second still's: nothing said, the lagoon drawn and the stills moving.
    await run(5000);
    expect(app.said).toEqual([]);
    expect(app.worlds.at(-1)!.renders).toBeGreaterThan(0);
    expect(stillNow()).toBe("reef-lesson-still-1");
    expect(onTone).not.toHaveBeenCalled();
    // No longer held: the next still's line is said in its turn.
    await act(async () => { root!.update(lessonOf(true)); });
    await run(5000);
    expect(app.said.length).toBeGreaterThan(0);
    expect(onTone).not.toHaveBeenCalled();
  });
  it("held part way through: the next line is dropped, never said late, and the lines after it come in their own turn", async () => {
    vi.useFakeTimers();
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.stillAt = stillNow;
    app.drawnAt = drawnNow;
    await mount();
    await act(async () => { await Promise.resolve(); });
    // The reader's clock, 100 ms a step: fades finish after the fade's time, and a GL frame draws each step.
    const run = async (until: number, each?: (t: number) => Promise<void>) => {
      while (clock.t < until) {
        clock.t += 100;
        await act(async () => { vi.advanceTimersByTime(100); });
        const ended = app.fades.filter((f) => clock.t - f.at >= 300);
        if (ended.length) await act(async () => { for (const f of ended) { app.fades.splice(app.fades.indexOf(f), 1); f.done({ finished: true }); } });
        await each?.(clock.t);
        if (app.gl?.active) await frames(1);
      }
    };
    const stills = reefLessonStills(REEF_WORLD_LESSON);
    const line = (i: number) => REEF_LESSON_LINES[stills[i]!.beat];
    // The first line is said; at 3.0 s, before the light's is due, the sheet is held over a starting round.
    await run(3000);
    expect(app.said.map((s) => s.line)).toEqual([line(0)]);
    await act(async () => { root!.update(lessonOf(true, true)); });
    // Held: the light's still is drawn in its turn, and its line is not said.
    await run(7000, async (t) => {
      if (t === 5000) expect(drawnNow().beat).toBe("light");
    });
    expect(app.said.map((s) => s.line)).toEqual([line(0)]);
    // Let go (as the screen does, by leaving the key out): nothing is said at once, the dropped line never comes, and
    // the next lines are said in their own turn, each with its own pose.
    await act(async () => { root!.update(lessonOf(true)); });
    await run(7100);
    expect(app.said).toHaveLength(1);
    await run(14_000);
    expect(app.said.map((s) => s.line)).toEqual([line(0), line(2), line(3)]);
    expect(app.said.map((s) => s.drawn?.beat)).toEqual([stills[0]!.beat, stills[2]!.beat, stills[3]!.beat]);
    expect(app.said[1]!.at).toBeGreaterThanOrEqual(7600);
    expect(app.said[1]!.at).toBeLessThanOrEqual(7800);
    expect(app.said[2]!.at - app.said[1]!.at).toBeGreaterThanOrEqual(2900);
  });

  it("keeps held Make Ten drawing and keeping time without announcements or direct sound", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Audio", class {
      play() { app.playSound(); return Promise.resolve(); }
    });
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.drawnAt = drawnNow;
    const makeTenLesson = (held: boolean) => <ReefLesson learning together={false} goal="Make ten. Let the fish swim free." onTone={onTone} active held={held} level={reefLevel("learn-1")}/>;
    await act(async () => { root = TestRenderer.create(makeTenLesson(true)); });

    await readerTo(clock, 5000, () => true);
    expect(app.said).toEqual([]);
    expect(app.playSound).not.toHaveBeenCalled();
    expect(stillNow()).toBe("reef-lesson-still-1");
    expect(drawnNow()).toMatchObject({ beat: "light" });
    expect(lastScene().held?.value).toBe(6);

    await act(async () => { root!.update(makeTenLesson(false)); });
    await readerTo(clock, 9000, () => true);
    expect(app.said).toHaveLength(1);
    expect(app.said[0]).toMatchObject({ line: "Six beside four makes ten. The row glows.", drawn: { beat: "glow" } });
    expect(app.playSound).not.toHaveBeenCalled();
  });
});

describe("a screen reader", () => {
  it("Make Ten waits for the drawn number pose before announcing it", async () => {
    vi.useFakeTimers();
    app.reader = true;
    app.holdFades = true;
    const clock = { t: 0 };
    app.now = () => clock.t;
    app.drawnAt = drawnNow;
    await act(async () => {
      root = TestRenderer.create(<ReefLesson learning together={false} goal="Make ten. Let the fish swim free." onTone={onTone} active level={reefLevel("learn-1")}/>);
    });
    await readerTo(clock, 2400, () => false);
    expect(app.said).toEqual([]);
    await readerTo(clock, 2500, () => true);
    expect(app.said[0]).toMatchObject({ line: "A hand lifts the six.", drawn: { beat: "lift" } });
    expect(lastScene().held?.value).toBe(6);
  });

  it("hears each step once, in order, the first a lead after opening and each next a lead or more after the last", async () => {
    vi.useFakeTimers();
    app.reader = true;
    let t = 0;
    app.now = () => t;
    await mount();
    await act(async () => { await Promise.resolve(); });
    for (let ms = 0; ms < 30_000; ms += 100) {
      t += 100;
      await act(async () => { vi.advanceTimersByTime(100); });
      if (app.gl) await frames(1);
    }
    expect(app.said.map((s) => s.line)).toEqual(reefLessonStills(REEF_WORLD_LESSON).map((s) => REEF_LESSON_LINES[s.beat]));
    expect(app.said[0]!.at).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS);
    for (let i = 1; i < app.said.length; i++) expect(app.said[i]!.at - app.said[i - 1]!.at).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS);
    expect(onTone).not.toHaveBeenCalled();
  });
});
