/**
 * RB1.13 (issue #587): the 3D Reef board's round around the play. The real board (play/Board3D.tsx) is rendered with
 * only the GL stage and the lagoon stood in, and driven through its touch surface, its props and its frame clock, as
 * the shared screen and a child would:
 * - how a round opens: new, a device record's round as it was left (every ending replayed from its start, a finished
 *   Free Play round handed over at once), today's v2 round converted, and a refused state never played;
 * - the device record: the opening state, once per drop, at once on a Helper switch, never for a frame alone;
 * - the 10 s idle prompt (worlds and Free Play only, stopped by a touch, never counting under Pause);
 * - the first-time hint, fading for good after the first drop;
 * - Free Play's "passed best" and the frame meter, fed only when the board is asked to measure frames;
 * - the board's size: it fills its parent and lays out from its own measured size, not the props' first guess;
 * - Reduce Motion: the idle prompt rests still, drawn once rather than every frame.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import type { ArcadeLevel } from "../src/arcade/types";
import { BOARD_CELLS } from "../src/arcade/games/reef-builder/play/corals";
import { createReef3D, legalReef3DMoves, REEF_3D_OVER_HOLD_MS, REEF_3D_WIN_LOCK_MS, resumeReef3DRuntime } from "../src/arcade/games/reef-builder/play/engine3d";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { REEF3D_IDLE_MS } from "../src/arcade/games/reef-builder/play/idle";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { reef3DTally, resetReef3DTally } from "../src/arcade/games/reef-builder/play/meter";
import { reef3DOpening } from "../src/arcade/games/reef-builder/play/resume";
import { validReef3DState, type Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import { REEF3D_FIRST_DROP } from "../src/arcade/games/reef-builder/play/words";
import { boardFrameOf, dragCoral, fingerPath } from "./helpers/reef-3d-finger";

const hoisted = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, worlds: 0, disposed: 0, reduced: false }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "ios" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => hoisted.reduced }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { hoisted.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { constructor() { hoisted.worlds++; } update() {} render() {} dispose() { hoisted.disposed++; } },
}));

const W = 393, H = 852 - 59 - 34;
type Saved = ReefBoard3DProps["savedReef"];
type Props = Partial<Omit<ReefBoard3DProps, "level">> & { level?: string };
const calls = { saves: [] as Reef3DState[], ends: [] as unknown[], results: [] as unknown[], first: 0, passed: 0, refused: 0 };
let root: TestRenderer.ReactTestRenderer | undefined;
let props: ReefBoard3DProps;

beforeEach(() => {
  hoisted.gl = null; hoisted.worlds = 0; hoisted.disposed = 0; hoisted.reduced = false;
  Object.assign(calls, { saves: [], ends: [], results: [], first: 0, passed: 0, refused: 0 });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

async function element(p: Props) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const id = p.level ?? "w1-1";
  const level = id === "endless" ? "endless" : (reef3DLevel(id)! as ArcadeLevel);
  props = {
    seed: 9, helper: false, active: true, width: W, height: H, outfit: "island",
    onResult: (...a: unknown[]) => { calls.results.push(a); }, onEnd: (f: unknown) => { calls.ends.push(f); },
    onSaveReef: (s: unknown) => { calls.saves.push(s as Reef3DState); },
    onFirstDrop: () => { calls.first++; }, onPassedBest: () => { calls.passed++; }, onRefusedSave: () => { calls.refused++; },
    onTone: Object.assign(() => {}, {}) as never, onSay: (() => false) as never, debug: false, family: { mode: "solo", strength: "gentle", names: ["Tester", "Bibi"] }, scores: [],
    ...p, level,
  } as ReefBoard3DProps;
  return <ReefBoard3D {...props}/>;
}
async function mount(p: Props = {}) { const el = await element(p); await act(async () => { root = TestRenderer.create(el); }); }
/** Mounts the board under a profiler that counts every commit React makes for it. */
async function mountCounted(p: Props, commits: { n: number }) {
  const el = await element(p);
  await act(async () => { root = TestRenderer.create(<React.Profiler id="reef3d" onRender={() => { commits.n++; }}>{el}</React.Profiler>); });
}
async function rerender(p: Props) { const el = await element(p); await act(async () => { root!.update(el); }); }
async function frames(n: number, dt = 1 / 60) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? dt : 0); }); }
/** `seconds` of frames at 60 fps, in 10-frame steps so React renders between them. */
async function seconds(s: number) { for (let i = 0; i < Math.round(s * 6); i++) await frames(10); }
const touch = async (kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) => {
  const s = root!.root.findAll((n) => typeof n.props.onTouch === "function")[0];
  await act(async () => { s.props.onTouch(kind, id, x, y); });
};
const shown = (id: string) => root!.root.findAll((n) => typeof n.type === "string" && n.props.testID === id);
const last = () => calls.saves[calls.saves.length - 1];
/** A drop as a child makes it: the planning bot's choice for the round as last sent, dragged from the tray. */
async function drop() {
  const round = last(), move = showReef3DFit(round) ?? legalReef3DMoves(round)[0];
  await dragCoral(touch, boardFrameOf(W, H, round), round, move);
  await frames(2);
}

describe("RB1.13 the device record from the real board", () => {
  it("sends the opening state, then the round once per drop and at once on a Helper switch, never for a frame alone", async () => {
    await mount();
    await frames(5);
    expect(calls.saves).toHaveLength(1);
    expect(calls.saves[0].moves).toBe(0);
    expect(validReef3DState(calls.saves[0])).toBe(true);
    for (let i = 1; i <= 3; i++) {
      await drop();
      expect(calls.saves, `drop ${i}`).toHaveLength(i + 1);
      expect(last().moves).toBe(i);
    }
    // A minute of frames, a pause and a resume change only the timeline: nothing more is sent.
    await seconds(2);
    await rerender({ active: false });
    await frames(10);
    await rerender({ active: true });
    await seconds(1);
    expect(calls.saves).toHaveLength(4);
    // The Pause sheet's Helper switch reaches the round at once, with its hearts, and that state is sent.
    await rerender({ active: false, helper: true });
    expect(calls.saves).toHaveLength(5);
    expect(last()).toMatchObject({ helper: true, helped: true, hearts: 5, moves: 3 });
    await rerender({ active: false, helper: false });
    expect(calls.saves).toHaveLength(6);
    expect(last()).toMatchObject({ helper: false, helped: true, hearts: 3 });
    for (const s of calls.saves) expect(validReef3DState(s)).toBe(true);
  });
});

describe("RB1.13 how a round opens", () => {
  /** A round of W1-1 the engine dealt, reshaped into a full-reef `over` ending with `tides` spent. */
  const over = (helper: boolean, tides: number): Reef3DState => ({ ...createReef3D("w1-1", 9, helper), status: "over", hearts: 0, tides, helper, helped: true });

  it("a last-heart full-reef over record with Helper on keeps its last heart through the hold (tides = helperHearts − 1)", () => {
    const helperOn = over(true, 4), turnedOff = over(false, 3), lastOfThree = over(false, 2);
    for (const s of [helperOn, turnedOff, lastOfThree]) expect(validReef3DState(s)).toBe(true);
    const holdOf = (s: Reef3DState) => {
      const { runtime, opened } = reef3DOpening("w1-1", 1, false, s);
      expect(opened).toBe("record");
      const stage = runtime.timeline.stage;
      if (stage.kind !== "ending" || stage.reason !== "over" || stage.phase !== "hold") throw new Error("not the out-of-hearts hold");
      expect(stage.remainingMs).toBe(REEF_3D_OVER_HOLD_MS);
      return stage.snapshot.holdHearts;
    };
    // The `helper ? helperHearts : hearts` branch: Helper on, 4 of 5 spent, the last heart shows.
    expect(holdOf(helperOn)).toBe(1);
    // Helper turned off with 3 spent ends at once, nothing left to show; 2 of 3 spent shows the last heart.
    expect(holdOf(turnedOff)).toBe(0);
    expect(holdOf(lastOfThree)).toBe(1);
    // The resume keeps the record's own Helper, whatever the learner's setting is.
    expect(reef3DOpening("w1-1", 1, false, helperOn).runtime.round.helper).toBe(true);
  });

  it("replays a resumed win and out-of-hearts ending from the start, fixing the result once there, and hands a finished Free Play round over at once", async () => {
    const won: Reef3DState = { ...createReef3D("w1-1", 9, false), status: "cleared", lines: reef3DLevel("w1-1")!.target };
    expect(validReef3DState(won)).toBe(true);
    await mount({ savedReef: won as Saved });
    await frames(1);
    expect(calls.ends).toHaveLength(1);
    expect(calls.results).toHaveLength(0);
    await frames(Math.ceil((REEF_3D_WIN_LOCK_MS / 1000) * 60) + 2);
    expect(calls.ends).toHaveLength(1);
    expect(calls.results).toHaveLength(1);
    await act(async () => { root!.unmount(); }); root = undefined;
    calls.ends = []; calls.results = [];
    await mount({ savedReef: over(true, 4) as Saved });
    await frames(1);
    expect(calls.ends).toHaveLength(1);
    await seconds(1.7);
    expect(calls.ends).toHaveLength(1);
    expect(calls.results).toHaveLength(1);
    expect((calls.results[0] as [{ cleared: boolean }])[0].cleared).toBe(false);
    await act(async () => { root!.unmount(); }); root = undefined;
    calls.ends = []; calls.results = [];
    const stopped: Reef3DState = { ...createReef3D("endless", 9, false), status: "stopped", score: 420 };
    expect(validReef3DState(stopped)).toBe(true);
    await mount({ level: "endless", savedReef: stopped as Saved });
    expect(calls.ends).toHaveLength(1);
    expect(calls.results).toHaveLength(1);
    expect((calls.results[0] as [{ outcome: string; score: number }])[0]).toMatchObject({ outcome: "stopped", score: 420 });
  });

  it("a Make Ten record with a line already at exactly 10 is refused, never played: the board opens a new round", async () => {
    const fresh = createReef3D("learn-1", 9, false);
    const board = Array<number>(BOARD_CELLS).fill(0), appearance = Array<number>(BOARD_CELLS).fill(-1);
    board[0] = 4; board[1] = 6; appearance[0] = 1; appearance[1] = 2;
    const tens: Reef3DState = { ...fresh, board, appearance, fish: [], moves: 2, score: 20 };
    // The validator refuses it (the Store keeps such a record's bytes aside and never offers it, R6).
    expect(validReef3DState(tens)).toBe(false);
    expect(() => resumeReef3DRuntime(tens)).toThrow();
    const opened = reef3DOpening("learn-1", 7, false, tens);
    expect(opened.opened).toBe("new");
    expect(opened.runtime.round.moves).toBe(0);
    await mount({ level: "learn-1", savedReef: tens as Saved });
    await frames(2);
    expect(calls.saves).toHaveLength(1);
    expect(calls.saves[0].moves).toBe(0);
    expect(calls.saves[0].board[1]).toBe(0);
    // The refusal is reported once, for the launch log (RoundStore.tsx notes it there).
    expect(calls.refused).toBe(1);
    await frames(30);
    expect(calls.refused).toBe(1);
    // A round that can be played, or no saved round at all, reports nothing.
    await act(async () => { root!.unmount(); }); root = undefined;
    await mount({ level: "learn-1", savedReef: { ...fresh } as Saved });
    await frames(2);
    await act(async () => { root!.unmount(); }); root = undefined;
    await mount({ level: "learn-1" });
    await frames(2);
    expect(calls.refused).toBe(1);
  });
});

describe("RB1.13 the idle prompt", () => {
  it("shows a see-through hand after 10 s without a drop in a world, stops at the next touch, and starts counting again", async () => {
    await mount();
    await seconds(REEF3D_IDLE_MS / 1000 - 0.5);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await seconds(1);
    const prompt = shown("reef3d-idle-prompt");
    expect(prompt).toHaveLength(1);
    expect(prompt[0].props.pointerEvents).toBe("none");
    const opacity = prompt[0].props.style.opacity as number;
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    await touch("down", 1, 10, 10);
    await touch("up", 1, 10, 10);
    await frames(2);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await seconds(9);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await seconds(1.5);
    expect(shown("reef3d-idle-prompt")).toHaveLength(1);
  });

  it("shows in Free Play too, never under Pause, and a drop starts its clock again", async () => {
    await mount({ level: "endless" });
    await frames(3);
    await rerender({ level: "endless", active: false });
    await seconds(12);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await rerender({ level: "endless", active: true });
    await seconds(8);
    await drop();
    await seconds(8);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await seconds(3);
    expect(shown("reef3d-idle-prompt")).toHaveLength(1);
  });

  it("never shows in Make Ten", async () => {
    await mount({ level: "learn-1" });
    await seconds(12);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
  });
});

describe("RB1.13 the first-time hint", () => {
  it("shows \"Drag a coral onto the reef\" on a learner's first round and ends for good the moment the first drop is recorded", async () => {
    await mount({ firstDropHint: true });
    await frames(3);
    const hint = shown("reef3d-first-drop");
    expect(hint).toHaveLength(1);
    expect(hint[0].props.pointerEvents).toBe("none");
    expect(JSON.stringify(hint[0].findAllByType("Text" as never).map((t) => t.props.children))).toContain(REEF3D_FIRST_DROP);
    // The drop by touch, as a child makes it, ending on the finger's release: the very commit that records the drop
    // (and clears the held coral) draws no hint, and no later frame brings it back (review 2 on #673).
    const round = last(), move = showReef3DFit(round) ?? legalReef3DMoves(round)[0];
    const { down, at } = fingerPath(boardFrameOf(W, H, round), round, move.slot, move.row, move.col);
    await touch("down", 1, down.x, down.y);
    await touch("move", 1, at.x, at.y);
    await touch("up", 1, at.x, at.y);
    expect(calls.saves.length, "the drop is saved").toBeGreaterThan(1);
    expect(calls.first).toBe(1);
    expect(shown("reef3d-first-drop"), "right after the drop").toHaveLength(0);
    for (let i = 0; i < 30; i++) { await frames(1); expect(shown("reef3d-first-drop"), `${i + 1} frames after`).toHaveLength(0); }
    await seconds(0.5);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
    await drop();
    await seconds(1);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
    expect(calls.first).toBe(1);
  });

  it("keeps off the reef while a coral is held or chosen by a tap, and comes back once nothing is (review 1 on #673)", async () => {
    await mount({ firstDropHint: true });
    await frames(3);
    expect(shown("reef3d-first-drop")).toHaveLength(1);
    const round = last(), f = boardFrameOf(W, H, round), s = f.layout.tray.slots[0], at = { x: s.x + s.width / 2, y: s.y + s.height / 2 };
    // Held: a finger down on a tray coral.
    await touch("down", 1, at.x, at.y);
    await frames(1);
    expect(shown("reef3d-first-drop"), "held").toHaveLength(0);
    // Let go where it was: a tap chooses it (two taps), and the hint stays away.
    await touch("up", 1, at.x, at.y);
    await frames(2);
    expect(shown("reef3d-selected"), "chosen by a tap").toHaveLength(1);
    expect(shown("reef3d-first-drop"), "chosen").toHaveLength(0);
    // Lifted again and let go off the reef: it floats home, nothing is chosen, and the hint returns.
    await touch("down", 2, at.x, at.y);
    await touch("move", 2, at.x, 4);
    await frames(1);
    expect(shown("reef3d-first-drop"), "held again").toHaveLength(0);
    await touch("up", 2, at.x, 4);
    await frames(30);
    expect(shown("reef3d-selected")).toHaveLength(0);
    expect(shown("reef3d-first-drop"), "nothing chosen").toHaveLength(1);
    expect(calls.first).toBe(0);
    // After the first drop it fades for good, even with nothing chosen.
    await drop();
    await seconds(1);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
  });

  it("is not shown when the round isn't a first round, nor on a resumed round", async () => {
    await mount();
    await frames(3);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
    await act(async () => { root!.unmount(); }); root = undefined;
    const resumed: Reef3DState = { ...createReef3D("w1-1", 9, false) };
    await mount({ firstDropHint: true, savedReef: resumed as Saved });
    await frames(3);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
  });
});

describe("RB1.13 Free Play's passed best and the frame meter", () => {
  it("raises passed best once, on the drop that first passes the chosen name's saved best, and never with no saved score", async () => {
    await mount({ level: "endless", best: 25 });
    await frames(3);
    while (last().score <= 25) await drop();
    expect(calls.passed).toBe(1);
    await drop();
    await drop();
    expect(calls.passed).toBe(1);
    await act(async () => { root!.unmount(); }); root = undefined;
    calls.saves = [];
    await mount({ level: "endless", best: null });
    await frames(3);
    for (let i = 0; i < 5; i++) await drop();
    expect(last().score).toBeGreaterThan(25);
    expect(calls.passed).toBe(1);
  });

  it("counts only frames drawn while the round plays, slower than 33 ms as slow, across rounds until the map resets it", async () => {
    resetReef3DTally();
    await mount({ measureFrames: true });
    await frames(61);
    expect(reef3DTally().frames).toBe(60);
    expect(reef3DTally().slow).toBe(0);
    await frames(3, 0.05);
    expect(reef3DTally().slow).toBe(3);
    await rerender({ active: false });
    await frames(30);
    expect(reef3DTally().frames).toBe(63);
    // A new round keeps counting into the same tally; the map's reset starts it again.
    await act(async () => { root!.unmount(); }); root = undefined;
    await mount({ measureFrames: true });
    await frames(11);
    expect(reef3DTally().frames).toBe(73);
    resetReef3DTally();
    expect(reef3DTally()).toEqual({ frames: 0, slow: 0, ms: 0 });
  });
});

describe("RB1.13 fix round 1: the frame meter only when asked", () => {
  /** `n` frames, each handing the board a reader of the frames shown on screen, as the GL stage does on iOS. */
  async function framesShown(n: number, reads: { n: number }) {
    await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, 1 / 60, () => { reads.n++; return undefined; }); });
  }

  it("a family build's board (no measureFrames) never reads the frames shown on screen, and counts nothing", async () => {
    resetReef3DTally();
    const reads = { n: 0 };
    await mount();
    await framesShown(30, reads);
    expect(reads.n).toBe(0);
    expect(reef3DTally().frames).toBe(0);
  });

  it("a board asked to measure reads them every frame and counts", async () => {
    resetReef3DTally();
    const reads = { n: 0 };
    await mount({ measureFrames: true });
    await framesShown(30, reads);
    expect(reads.n).toBe(30);
    expect(reef3DTally().frames).toBe(29);
  });
});

describe("RB1.13 fix round 1: the board fills its parent and lays out from its own size", () => {
  it("laid out 62 pt taller than its props say (the shared screen's stale arena on the web), it frames at its measured size: c = 33.125 (33.13) at 852 × 393", async () => {
    await mount({ width: 852, height: 393 - 62, firstDropHint: true });
    await frames(2);
    const rootView = shown("reef3d-board")[0];
    await act(async () => { rootView.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 852, height: 393 } } }); });
    await frames(2);
    const round = last(), real = boardFrameOf(852, 393, round);
    expect(real.layout.space).toBeCloseTo(33.125, 3);
    // The first-drop hint spans the board less 8 pt each side: the board is drawn at 8 spaces of 33.125 pt.
    const hint = shown("reef3d-first-drop")[0];
    expect((hint.props.style.width + 16) / 8).toBeCloseTo(33.125, 3);
    expect(shown("reef3d-arena")[0].props.style).toMatchObject({ width: real.arena.width, height: real.arena.height });
    // A child's drop, aimed on the measured framing, lands.
    const before = calls.saves.length;
    await dragCoral(touch, real, round, showReef3DFit(round)!);
    await frames(2);
    expect(calls.saves).toHaveLength(before + 1);
    // The root fills whatever view the screen gives it; the props' size is only the first guess.
    expect(rootView.props.style).toMatchObject({ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 });
    expect(rootView.props.style.width).toBeUndefined();
    expect(rootView.props.style.height).toBeUndefined();
  });

  it("frames from its props until it has been measured, and ignores an empty measurement", async () => {
    await mount({ width: 852, height: 393, firstDropHint: true });
    await frames(2);
    expect((shown("reef3d-first-drop")[0].props.style.width + 16) / 8).toBeCloseTo(33.125, 3);
    await act(async () => { shown("reef3d-board")[0].props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0 } } }); });
    await frames(2);
    expect((shown("reef3d-first-drop")[0].props.style.width + 16) / 8).toBeCloseTo(33.125, 3);
  });
});

describe("RB1.13 fix round 1: the idle prompt under Reduce Motion", () => {
  it("rests still on its spot, drawn once: no render every frame while it shows, and a touch still stops it", async () => {
    hoisted.reduced = true;
    const commits = { n: 0 };
    await mountCounted({}, commits);
    await seconds(REEF3D_IDLE_MS / 1000 + 1);
    const prompt = shown("reef3d-idle-prompt");
    expect(prompt).toHaveLength(1);
    const drawn = () => JSON.stringify([shown("reef3d-idle-prompt")[0].props.style, ...shown("reef3d-idle-prompt")[0].findAll((n) => typeof n.type === "string").map((n) => n.props.style ?? null)]);
    const pose = drawn();
    const before = commits.n;
    await seconds(2);
    expect(commits.n - before, "renders in 2 s of a still prompt").toBe(0);
    expect(drawn()).toBe(pose);
    await touch("down", 1, 10, 10);
    await touch("up", 1, 10, 10);
    await frames(2);
    expect(shown("reef3d-idle-prompt")).toHaveLength(0);
    await seconds(REEF3D_IDLE_MS / 1000 + 1);
    expect(shown("reef3d-idle-prompt")).toHaveLength(1);
  });
});
