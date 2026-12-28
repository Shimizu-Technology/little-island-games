/**
 * RB1.17 (issue #591): Reef Builder 3D's "Show me" picture (play/ShowMe.tsx) as the sheet draws it. Only the GL surface
 * and the lagoon stand in: the lesson's own round (play/lesson.ts) plays on the real engine, and every scene the lagoon
 * is handed is checked.
 *
 * - In motion: the hand lifts, carries and drops the coral, the lesson loops on a fresh lagoon, and it makes no sound.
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
  worlds: [] as { scenes: ReefSceneFrame[]; renders: number; disposed: boolean }[],
  said: [] as { line: string; at: number }[],
  now: (): number => 0,
}));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} }
  return {
    View: "View",
    Platform: { OS: "ios" },
    Animated: { View: "AnimatedView", Value, timing: (v: Value, to: { toValue: number }) => ({ start: (cb?: () => void) => { v.setValue(to.toValue); cb?.(); } }) },
    AccessibilityInfo: {
      isScreenReaderEnabled: async () => app.reader,
      addEventListener: () => ({ remove() {} }),
      announceForAccessibility: (line: string) => app.said.push({ line, at: app.now() }),
    },
    useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  };
});
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path" }));
vi.mock("react-native-safe-area-context", async () => ({ SafeAreaInsetsContext: (await import("react")).createContext(null) }));
vi.mock("../src/components/motion", () => ({ nativeDriver: true, useReducedMotion: () => app.reduced }));
vi.mock("../src/islander/active", async () => { const { defaultLook } = await import("../src/islander/look"); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { app.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class {
    rec = { scenes: [] as ReefSceneFrame[], renders: 0, disposed: false };
    constructor() { app.worlds.push(this.rec); }
    update(scene: ReefSceneFrame) { this.rec.scenes.push(scene); }
    render() { this.rec.renders++; }
    dispose() { this.rec.disposed = true; }
  },
}));

const { ReefLesson } = await import("../src/arcade/games/reef-builder/play/ShowMe");
const { REEF_LESSON_LINES, REEF_LESSON_READER_LEAD_MS, REEF_WORLD_LESSON, reefLessonStills } = await import("../src/arcade/games/reef-builder/play/lesson");
const { reefLevel } = await import("../src/arcade/games/reef-builder/engine");

let root: TestRenderer.ReactTestRenderer | undefined;
const onTone = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  app.gl = null; app.reduced = false; app.reader = false; app.worlds = []; app.said = []; app.now = () => 0;
  onTone.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const lessonOf = (active = true) => <ReefLesson learning={false} together={false} goal="Fill a line. Let the fish swim free." onTone={onTone} outfit="sunhat" active={active} level={reefLevel("w1-1")}/>;
async function mount(active = true) { await act(async () => { root = TestRenderer.create(lessonOf(active)); }); }
/** Frames as the GL stage gives them: no time while it rests. */
async function frames(n: number, dt = 1 / 60) { await act(async () => { for (let i = 0; i < n; i++) app.gl!.onFrame({} as never, 0, 0, app.gl!.active ? dt : 0); }); }
const hands = () => root!.root.findAll((n) => n.props.testID === "reef-lesson-hand");
const lastScene = () => app.worlds.at(-1)!.scenes.at(-1)!;

describe("in motion", () => {
  it("lifts the coral with the hand on it, carries it, drops it into the gap, then loops on a fresh lagoon, with no sound", async () => {
    await mount();
    expect(app.gl!.active).toBe(true);
    await frames(30);
    expect(hands()).toHaveLength(0);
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

describe("a screen reader", () => {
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
