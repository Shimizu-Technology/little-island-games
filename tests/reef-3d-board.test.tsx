/**
 * RB1.12 (issue #586): the 3D Reef board's touch controls, drag cancellation, "Show a fit" planning and tiny windows.
 *
 * The first part drives the board run (play/run.ts) as the board does: touches in screen points through RB1.07's
 * gesture into RB1.05's runtime, frame steps, and the scene frame the lagoon draws. The second part renders the
 * board itself (play/Board3D.tsx) with the GL stage and the lagoon replaced by recorders, and drives it through its
 * touch surface, its `active` and size props and its buttons, as the shared screen and a child would.
 */
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefSceneFrame } from "../src/arcade/games/reef-builder/three/frame";
import { reef3DBoardFrame, reef3DOverlaps, type Reef3DBoardFrame } from "../src/arcade/games/reef-builder/play/band";
import { BOARD_CELLS, CORALS } from "../src/arcade/games/reef-builder/play/corals";
import {
  createReef3DRuntime,
  REEF_3D_FLOAT_HOME_MS,
  REEF_3D_TRAY_BUD_MS,
  type Reef3DRuntime,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DGrabOffsetX, reef3DTrayCoralRect } from "../src/arcade/games/reef-builder/play/gesture";
import { REEF3D_CHIP_PADDING, reef3DTextWidthWithMargin, type Reef3DLayout } from "../src/arcade/games/reef-builder/play/layout";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { ReefTotals, reefTotalChips, type ReefTotalsReading } from "../src/arcade/games/reef-builder/play/ReefTotals";
import {
  createReef3DBoardRun,
  reef3DCancel,
  reef3DFitGlowing,
  reef3DHintDue,
  reef3DNumberPreview,
  reef3DNeedsHint,
  reef3DPause,
  reef3DPlanHint,
  reef3DResume,
  reef3DSceneFrame,
  reef3DSend,
  reef3DShowFit,
  reef3DStep,
  reef3DTouch,
  type Reef3DBoardRun,
} from "../src/arcade/games/reef-builder/play/run";
import type { Reef3DState, Reef3DTrayPiece } from "../src/arcade/games/reef-builder/play/state";

const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frames: [] as unknown[],
  fontScale: 1,
  fits: 0,
  insets: null as null | { top: number; bottom: number; left: number; right: number },
}));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "ios" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: hoisted.fontScale }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { hoisted.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { update(f: unknown) { hoisted.frames.push(f); } render() {} dispose() {} },
}));
// Counts every "Show a fit" plan the board makes, so a test can see when it plans.
vi.mock("../src/arcade/games/reef-builder/play/hint", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/arcade/games/reef-builder/play/hint")>();
  return { ...actual, showReef3DFit: (...a: Parameters<typeof actual.showReef3DFit>) => { hoisted.fits++; return actual.showReef3DFit(...a); } };
});

// ---------------------------------------------------------------------------------------------
// The board run, as the board drives it.
// ---------------------------------------------------------------------------------------------

const IPHONE = { width: 393, height: 852 - 59 - 34, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const frameFor = (helper: boolean, mode: "world" | "free" = "world", size = IPHONE): Reef3DBoardFrame =>
  reef3DBoardFrame({ ...size, textScale: 1, mode, helper, streak: 0, goalText: "0/5", scoreText: "0" });

const piece = (shape: number, color = 1): Reef3DTrayPiece => ({ shape, value: 1, color, source: "dealt" });

/** A W1 runtime on a reef of our own: `filled` spaces hold coral, the tray holds `pieces`. */
function runtimeWith(pieces: (Reef3DTrayPiece | null)[], filled: readonly number[] = [], helper = false, level: "w1-1" | "endless" = "w1-1"): Reef3DRuntime {
  const rt = createReef3DRuntime(level, 42, helper);
  const board = Array<number>(BOARD_CELLS).fill(0), appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const s of filled) { board[s] = 1; appearance[s] = 2; }
  const round: Reef3DState = { ...rt.round, board, appearance, fish: [], pieces };
  return { round, timeline: { ...rt.timeline, trayBud: null } };
}

/** The finger that puts slot `slot`'s coral (picked at its slot centre) with its top-left on (row, col). */
function fingerFor(frame: Reef3DBoardFrame, run: Reef3DBoardRun, slot: number, row: number, col: number) {
  const L = frame.layout, coral = CORALS[run.runtime.round.pieces[slot]!.shape];
  const s = L.tray.slots[slot], down = { x: s.x + s.width / 2, y: s.y + s.height / 2 };
  const grab = reef3DGrabOffsetX(L, slot, coral, down.x);
  return { down, at: { x: L.board.x + col * L.space + grab, y: L.board.y + (row + coral.rows) * L.space + L.lift } };
}

const touch = (run: Reef3DBoardRun, L: Reef3DLayout, kind: "down" | "move" | "up", x: number, y: number, fingerId = 1) =>
  reef3DTouch(run, L, { kind, fingerId, x, y }).run;
const scene = (run: Reef3DBoardRun, frame: Reef3DBoardFrame, clock = 0) => reef3DSceneFrame(run, frame, { clock, reducedMotion: false });
const step = (run: Reef3DBoardRun, frame: Reef3DBoardFrame, ms: number) => reef3DStep(run, frame.layout, ms).run;

describe("RB1.21 the numbered board", () => {
  it.each([[320, 568], [393, 852], [852, 393], [1280, 800]])("fits the widest totals, sums and Pip lines at %d × %d", async (width, height) => {
    for (const textScale of [1, 1.3]) {
      const frame = reef3DBoardFrame({ width, height, mode: "make-ten", helper: true, streak: 0, textScale, scoreText: "99,999,999", goalText: "0/2" });
      const reading = [8, 8, 18, 18, "9 + 9 = 18 · 8 + 9 = 17"] as const;
      const pip = ["That makes 17.", "That makes 18."];
      const totals = ["Row 9 · 18", "Column 9 · 18"];
      const cases: { reading: ReefTotalsReading | null; pipLines: readonly string[]; labels: readonly string[] }[] = [
        { reading, pipLines: [], labels: [...totals, "9 + 9 = 18", "8 + 9 = 17"] },
        { reading: null, pipLines: pip, labels: pip },
        { reading: [8, 8, 18, 18, ""], pipLines: pip, labels: width === 320 && textScale === 1.3 ? totals : [...totals, ...pip] },
      ];
      expect(frame.scoreLine.fontSize).toBe(15 * textScale);
      for (const { reading, pipLines, labels } of cases) {
        const chips = reefTotalChips(frame, reading, pipLines);
        expect(chips.map((chip) => chip.label)).toEqual(labels);
        let mounted: TestRenderer.ReactTestRenderer | undefined;
        await act(async () => { mounted = TestRenderer.create(<ReefTotals frame={frame} totals={reading} pipLines={pipLines} font/>); });
        try {
          for (const [i, { label, kind, rect }] of chips.entries()) {
            const obstacles = [frame.board, frame.tray, frame.showFit, frame.finish, frame.islander, frame.pip,
              frame.scoreLine.icon, frame.scoreLine.goal, frame.scoreLine.score, ...chips.slice(0, i).map(c => c.rect)];
            for (const other of obstacles) if (other) expect(reef3DOverlaps(rect, other), label).toBe(false);
            expect(rect.x).toBeGreaterThanOrEqual(0);
            expect(rect.y).toBeGreaterThanOrEqual(48);
            expect(rect.x + rect.width).toBeLessThanOrEqual(width);
            expect(rect.y + rect.height).toBeLessThanOrEqual(height);
            // The two operators have the digit advance in the same font. An inflated width adds visible padding.
            const measure = label.replace(/[+=]/g, "0");
            expect(rect.width).toBe(Math.ceil(reef3DTextWidthWithMargin(measure, frame.scoreLine.fontSize)) + 2 * REEF3D_CHIP_PADDING);
            expect(rect.height).toBeGreaterThanOrEqual(frame.scoreLine.lineHeight);
            const text = mounted!.root.findAll((node) => typeof node.type === "string" && node.props.testID === `reef3d-${kind}`)
              .find((node) => node.children[0] === label)!;
            expect(text.props.numberOfLines).toBe(1);
            expect(text.props.style).toMatchObject({ fontSize: 15 * textScale, paddingHorizontal: 8, width: rect.width, height: rect.height });
          }
        } finally {
          await act(async () => { mounted!.unmount(); });
        }
      }
    }
  });

  it("refuses an open space past ten with Helper, redirects from an occupied space and glows an exact ten", () => {
    const frame = reef3DBoardFrame({ ...IPHONE, mode: "make-ten", helper: true, streak: 0, textScale: 1, scoreText: "0", goalText: "0/2" });
    const start = createReef3DRuntime("learn-1", 9, true);
    const round = { ...start.round, pieces: [{ ...piece(0), value: 7 }, { ...piece(0, 1), value: 6 }, { ...piece(0, 2), value: 1 }] };
    let run = createReef3DBoardRun({ ...start, round });
    const { down, at } = fingerFor(frame, run, 0, 7, 1);
    run = touch(run, frame.layout, "down", down.x, down.y);
    run = touch(run, frame.layout, "move", at.x, at.y);
    expect(reef3DNumberPreview(run)).toMatchObject({ kind: "past-ten", row: 7, col: 1 });
    expect(scene(run, frame).landing).toEqual([]);
    run = touch(run, frame.layout, "up", at.x, at.y);
    expect(run.runtime.round).toMatchObject({ pastTen: 1, moves: 0 });
    expect(run.floats).toHaveLength(1);
    const occupied = fingerFor(frame, run, 0, 7, 0);
    run = touch(run, frame.layout, "down", occupied.down.x, occupied.down.y);
    run = touch(run, frame.layout, "move", occupied.at.x, occupied.at.y);
    expect(reef3DNumberPreview(run)).toMatchObject({ kind: "fit", row: 6, col: 1, forgiven: true });
    run = reef3DTouch(run, frame.layout, { kind: "cancel", fingerId: 1 }).run;
    run = reef3DShowFit(run);
    expect(run.hint?.fit?.preview.clear.count).toBeGreaterThan(0);
    expect(reef3DFitGlowing(run)).toBe(true);
  });

  it("draws the old numbers leaving the tray, then the fitting replacements", () => {
    const frame = reef3DBoardFrame({ ...IPHONE, mode: "make-ten", helper: false, streak: 0, textScale: 1, scoreText: "0", goalText: "0/3" });
    const start = createReef3DRuntime("learn-3", 77, false);
    const round = { ...start.round, board: Array.from({ length: 64 }, (_, s) => s % 9 === 0 ? 7 : 0),
      appearance: Array.from({ length: 64 }, (_, s) => s % 9 === 0 ? s % 4 : -1), fish: [],
      pieces: [2, 8, 9].map((value, i) => ({ ...piece(0, i), value })) };
    let run = createReef3DBoardRun({ ...start, round });
    run = reef3DSend(run, frame.layout, { type: "place", slot: 0, row: 0, col: 1 }).run;
    run = step(run, frame, 40);
    expect(scene(run, frame).tray?.map(p => p?.value)).toEqual([undefined, 8, 9]);
    run = step(run, frame, 120);
    expect(scene(run, frame).tray?.map(p => p?.value)).toEqual(run.runtime.round.pieces.map(p => p?.value));
    expect(run.runtime.round).toMatchObject({ helped: false, tides: 0, pastTen: 0 });
  });
});

describe("RB1.12 touch controls on the board run", () => {
  const frame = frameFor(false), L = frame.layout;

  it("lifts to full size on the touch-down itself, its bottom edge the lift above the finger, and follows 1:1", () => {
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)]));
    const { down } = fingerFor(frame, run, 0, 2, 2);
    run = touch(run, L, "down", down.x, down.y);
    expect(run.runtime.timeline.drag?.slot).toBe(0);
    let s = scene(run, frame);
    expect(s.held).toBeTruthy();
    expect(s.held!.scale ?? 1).toBe(1);
    // Bottom edge exactly L above the fingertip (arena points: screen less the safe top).
    expect(s.held!.top + CORALS[3].rows * L.space).toBeCloseTo(down.y - L.lift - frame.origin.y, 9);
    expect(s.tray![0]).toBeNull();
    // 1:1 follow, no smoothing: moving the finger 37 pt right and 61 pt up moves the coral exactly that.
    const before = { left: s.held!.left, top: s.held!.top };
    run = touch(run, L, "move", down.x + 37, down.y - 61);
    s = scene(run, frame);
    expect(s.held!.left - before.left).toBeCloseTo(37, 9);
    expect(s.held!.top - before.top).toBeCloseTo(-61, 9);
  });

  it("shows no landing light inside 8 pt; a lift inside 8 pt floats home over 90 ms and leaves the coral selected", () => {
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)]));
    const { down } = fingerFor(frame, run, 0, 2, 2);
    run = touch(run, L, "down", down.x, down.y);
    run = touch(run, L, "move", down.x + 7, down.y);
    expect(scene(run, frame).landing).toEqual([]);
    run = touch(run, L, "up", down.x + 7, down.y);
    expect(run.runtime.round.moves).toBe(0);
    expect(run.gesture.selectedSlot).toBe(0);
    expect(run.runtime.timeline.floatHomes.map((f) => f.slot)).toEqual([0]);
    // Floating home: drawn in the hand's pool, shrinking toward 0.45 as it slides into its slot.
    run = step(run, frame, 45);
    const mid = scene(run, frame);
    expect(mid.held).toBeTruthy();
    expect(mid.held!.scale!).toBeLessThan(1);
    expect(mid.held!.scale!).toBeGreaterThan(0.45);
    run = step(run, frame, REEF_3D_FLOAT_HOME_MS);
    const home = scene(run, frame);
    expect(home.held).toBeNull();
    expect(run.runtime.timeline.floatHomes).toEqual([]);
    // Back in its slot, risen a little because it is selected.
    const rest = reef3DTrayCoralRect(L, 0, CORALS[3]);
    expect(home.tray![0]!.at!.y).toBeCloseTo(rest.y - frame.origin.y + rest.height / 2 - 5, 9);
  });

  it("drags past 8 pt to show the sunlit landing light and the gold clear preview, and lifting places it", () => {
    // Row 0 holds coral in columns 0..6: a Polyp at (0, 7) clears it.
    let run = createReef3DBoardRun(runtimeWith([piece(0), piece(6), piece(3)], [0, 1, 2, 3, 4, 5, 6]));
    const { down, at } = fingerFor(frame, run, 0, 0, 7);
    run = touch(run, L, "down", down.x, down.y);
    run = touch(run, L, "move", at.x, at.y);
    const s = scene(run, frame);
    expect(s.landing).toEqual([7]);
    expect(s.preview?.spaces).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(s.islander?.look).toBeGreaterThan(0);
    run = touch(run, L, "up", at.x, at.y);
    expect(run.runtime.round.moves).toBe(1);
    expect(run.runtime.round.lines).toBe(1);
    // Locks on the next frame: nothing in hand, nothing floating, the reef already settled.
    expect(scene(run, frame).held).toBeNull();
    expect(run.runtime.timeline.floatHomes).toEqual([]);
  });

  it("a bad drop floats home silently with nothing placed", () => {
    let run = createReef3DBoardRun(runtimeWith([piece(6), piece(3), piece(0)], [0, 1, 8, 9]));
    const { down, at } = fingerFor(frame, run, 0, 0, 0);
    run = touch(run, L, "down", down.x, down.y);
    run = touch(run, L, "move", at.x, at.y);
    expect(scene(run, frame).landing).toEqual([]);
    run = touch(run, L, "up", at.x, at.y);
    expect(run.runtime.round.moves).toBe(0);
    expect(run.runtime.timeline.floatHomes.map((f) => f.slot)).toEqual([0]);
    expect(run.gesture.selectedSlot).toBeNull();
  });

  it("places with two taps: the coral, a space to show the glow, then the same space; a stray tap never places", () => {
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)]));
    const s0 = L.tray.slots[0];
    run = touch(run, L, "down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    run = touch(run, L, "up", s0.x + s0.width / 2, s0.y + s0.height / 2);
    expect(run.gesture.selectedSlot).toBe(0);
    const space = (r: number, c: number) => ({ x: L.board.x + (c + 0.5) * L.space, y: L.board.y + (r + 0.5) * L.space });
    let p = space(4, 2);
    run = touch(run, L, "down", p.x, p.y);
    run = touch(run, L, "up", p.x, p.y);
    expect(run.runtime.round.moves).toBe(0);
    expect(scene(run, frame).landing).toEqual([34, 35, 36]);
    // A tap elsewhere moves the glow.
    p = space(6, 1);
    run = touch(run, L, "down", p.x, p.y);
    run = touch(run, L, "up", p.x, p.y);
    expect(run.runtime.round.moves).toBe(0);
    expect(scene(run, frame).landing).toEqual([49, 50, 51]);
    run = touch(run, L, "down", p.x, p.y);
    run = touch(run, L, "up", p.x, p.y);
    expect(run.runtime.round.moves).toBe(1);
    expect(run.runtime.round.board.slice(49, 52)).toEqual([1, 1, 1]);
  });

  it("one finger owns the drag: a second finger does nothing, and the first finger's lift is the drop", () => {
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)]));
    const { down, at } = fingerFor(frame, run, 0, 3, 3);
    run = touch(run, L, "down", down.x, down.y, 1);
    const s1 = L.tray.slots[1];
    run = touch(run, L, "down", s1.x + 10, s1.y + 10, 2);
    run = touch(run, L, "move", at.x, at.y, 1);
    run = touch(run, L, "up", s1.x + 10, s1.y + 10, 2);
    expect(run.runtime.timeline.drag?.slot).toBe(0);
    run = touch(run, L, "up", at.x, at.y, 1);
    expect(run.runtime.round.moves).toBe(1);
    expect(run.runtime.round.pieces[1]).not.toBeNull();
  });

  it("with Helper, a drop on a blocked spot lands on the nearest open neighbour, and the light shows that spot", () => {
    const helperFrame = frameFor(true), HL = helperFrame.layout;
    // (3, 3) is taken; a Polyp dropped a little right of it goes to (3, 4).
    let run = createReef3DBoardRun(runtimeWith([piece(0), piece(6), piece(3)], [27], true));
    const { down, at } = fingerFor(helperFrame, run, 0, 3, 3.2);
    run = touch(run, HL, "down", down.x, down.y);
    run = touch(run, HL, "move", at.x, at.y);
    expect(scene(run, helperFrame).landing).toEqual([28]);
    run = touch(run, HL, "up", at.x, at.y);
    expect(run.runtime.round.board[28]).toBe(1);
  });

  it("dims a tray coral that fits nowhere to 0.45, and it can still be picked up", () => {
    // Every space but column 7 is full, and row 0 col 7 too: a Block 2×2 fits nowhere, a Polyp does.
    const filled = Array.from({ length: 64 }, (_, i) => i).filter((i) => i % 8 !== 7 || i === 7);
    let run = createReef3DBoardRun(runtimeWith([piece(6), piece(0), null], filled));
    const s = scene(run, frame);
    expect(s.tray![0]!.dim).toBe(true);
    expect(s.tray![1]!.dim).toBeUndefined();
    const s0 = L.tray.slots[0];
    run = touch(run, L, "down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    expect(run.runtime.timeline.drag?.slot).toBe(0);
  });

  it("a dimmed coral selected with a tap shows no landing light and places nothing, however often a space is tapped", () => {
    const filled = Array.from({ length: 64 }, (_, i) => i).filter((i) => i % 8 !== 7 || i === 7);
    let run = createReef3DBoardRun(runtimeWith([piece(6), piece(0), null], filled));
    const board = [...run.runtime.round.board];
    // Selected with a lift inside 8 pt, then home.
    const s0 = L.tray.slots[0];
    run = touch(run, L, "down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    run = touch(run, L, "up", s0.x + s0.width / 2 + 3, s0.y + s0.height / 2);
    expect(run.gesture.selectedSlot).toBe(0);
    run = step(run, frame, 200);
    expect(scene(run, frame).tray![0]!.dim).toBe(true);
    // An open space (row 3, column 7) and a full one (row 4, column 2), each tapped twice.
    for (const [row, col] of [[3, 7], [4, 2]] as const) {
      const p = { x: L.board.x + (col + 0.5) * L.space, y: L.board.y + (row + 0.5) * L.space };
      for (let tap = 0; tap < 2; tap++) {
        run = touch(run, L, "down", p.x, p.y, 3);
        run = touch(run, L, "up", p.x, p.y, 3);
        expect(run.gesture.tapTarget, `tap ${tap + 1} on ${row},${col}`).toBeNull();
        expect(scene(run, frame).landing, `tap ${tap + 1} on ${row},${col}`).toEqual([]);
      }
    }
    expect(run.runtime.round.moves).toBe(0);
    expect(run.runtime.round.board).toEqual(board);
    expect(run.runtime.round.pieces[0]?.shape).toBe(6);
  });

  it("a new tray buds over 150 ms and takes a touch on its first frame; a clear never locks the next pick", () => {
    // The last coral clears a row: the new tray deals, buds, and is pickable at once while the clear still plays.
    let run = createReef3DBoardRun(runtimeWith([piece(0), null, null], [0, 1, 2, 3, 4, 5, 6]));
    const { down, at } = fingerFor(frame, run, 0, 0, 7);
    run = touch(run, L, "down", down.x, down.y);
    run = touch(run, L, "move", at.x, at.y);
    run = touch(run, L, "up", at.x, at.y);
    expect(run.runtime.timeline.trayBud?.remainingMs).toBe(REEF_3D_TRAY_BUD_MS);
    expect(run.runtime.timeline.clear).not.toBeNull();
    run = step(run, frame, 16);
    const budding = scene(run, frame);
    expect(budding.tray!.every((t) => t !== null && (t.scale ?? 1) < 1)).toBe(true);
    const s1 = L.tray.slots[1];
    run = touch(run, L, "down", s1.x + s1.width / 2, s1.y + s1.height / 2);
    expect(run.runtime.timeline.drag?.slot).toBe(1);
    expect(run.runtime.timeline.clear).not.toBeNull();
  });
});

describe("RB1.12 the board alone cancels a drag", () => {
  const frame = frameFor(false), L = frame.layout;
  const dragging = () => {
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)]));
    const { down, at } = fingerFor(frame, run, 0, 3, 3);
    run = touch(run, L, "down", down.x, down.y);
    run = touch(run, L, "move", at.x, at.y);
    expect(scene(run, frame).landing!.length).toBe(3);
    return { run, at };
  };
  const cleanAfter = (run: Reef3DBoardRun, at: { x: number; y: number }) => {
    // Nothing placed, the finger let go, the coral floating home; the old finger's lift does nothing.
    expect(run.runtime.round.moves).toBe(0);
    expect(run.gesture.activeFinger).toBeNull();
    expect(run.gesture.drag).toBeNull();
    expect(run.runtime.timeline.drag).toBeNull();
    expect(run.runtime.timeline.floatHomes.map((f) => f.slot)).toEqual([0]);
    const after = touch(run, L, "up", at.x, at.y);
    expect(after.runtime.round.moves).toBe(0);
  };

  for (const reason of ["turn", "sheet", "background", "tide"] as const) {
    it(`cancels on ${reason}`, () => {
      const { run, at } = dragging();
      cleanAfter(reef3DCancel(run, L, reason).run, at);
    });
  }

  it("Pause mid-drag sends the coral home, and after Resume the next touch starts clean", () => {
    const { run, at } = dragging();
    const paused = reef3DPause(run, L).run;
    cleanAfter(paused, at);
    // Paused, the reef takes no touch.
    const s1 = L.tray.slots[1];
    expect(touch(paused, L, "down", s1.x + 9, s1.y + 9, 2).runtime.timeline.drag).toBeNull();
    // With a coral selected for two-tap, a finger on the reef under the Pause sheet owns nothing either.
    const cell = L.board.x + L.space * 4.5, row = L.board.y + L.space * 4.5;
    expect(touch({ ...paused, gesture: { ...paused.gesture, selectedSlot: 1 } }, L, "down", cell, row, 4).gesture.activeFinger).toBeNull();
    const resumed = reef3DResume(paused).run;
    const picked = touch(resumed, L, "down", s1.x + 9, s1.y + 9, 2);
    expect(picked.runtime.timeline.drag?.slot).toBe(1);
    expect(picked.gesture.activeFinger).toBe(2);
  });

  it("opening Pause during the 90 ms float home lets the coral finish going home", () => {
    let { run } = dragging();
    run = reef3DCancel(run, L, "turn").run;
    run = step(run, frame, 30);
    run = reef3DPause(run, L).run;
    expect(run.runtime.timeline.paused).toBe(true);
    expect(run.runtime.timeline.floatHomes.length).toBe(1);
    // The stage keeps stepping while the coral floats; paused steps move only the float home.
    run = step(run, frame, 70);
    expect(run.runtime.timeline.floatHomes).toEqual([]);
    expect(scene(run, frame).held).toBeNull();
    expect(run.runtime.timeline.playTimeMs).toBe(30);
  });

  it("the round leaving play mid-drag (Free Play's Finish) sends the gesture's external-cancel, so no finger stays owned", () => {
    const free = frameFor(false, "free"), FL = free.layout;
    let run = createReef3DBoardRun(runtimeWith([piece(3), piece(6), piece(0)], [], false, "endless"));
    const { down, at } = fingerFor(free, run, 0, 3, 3);
    run = touch(run, FL, "down", down.x, down.y);
    run = touch(run, FL, "move", at.x, at.y);
    run = reef3DSend(run, FL, { type: "finish" }).run;
    // The ending started; the board's next frame sees it and lets the finger go.
    run = step(run, free, 16);
    expect(run.gesture.activeFinger).toBeNull();
    expect(run.gesture.drag).toBeNull();
    expect(run.runtime.round.moves).toBe(0);
  });

  it("a tide starting cancels any touch on the reef and takes no new touch while it holds", () => {
    // Empty spaces on both diagonals: a Polyp at (0, 0) completes no line, and then the Trio fits nowhere: a tide.
    const open = new Set(Array.from({ length: 8 }, (_, r) => [r * 8 + r, r * 8 + 7 - r]).flat());
    const filled = Array.from({ length: 64 }, (_, i) => i).filter((i) => !open.has(i));
    let run = createReef3DBoardRun(runtimeWith([piece(0), piece(3), null], filled));
    // The Trio is selected for two-tap, and a second finger rests on the reef as that two-tap's touch.
    const s1 = L.tray.slots[1];
    run = touch(run, L, "down", s1.x + s1.width / 2, s1.y + s1.height / 2, 1);
    run = touch(run, L, "up", s1.x + s1.width / 2, s1.y + s1.height / 2, 1);
    run = step(run, frame, 200);
    const rest = { x: L.board.x + 3.5 * L.space, y: L.board.y + 3.5 * L.space };
    run = touch(run, L, "down", rest.x, rest.y, 2);
    expect(run.gesture.selectedSlot).toBe(1);
    expect(run.gesture.activeFinger).toBe(2);
    expect(run.gesture.boardTap).not.toBeNull();
    // While that touch is down, the Polyp lands at (0, 0) and the tide starts.
    run = reef3DSend(run, L, { type: "place", slot: 0, row: 0, col: 0, mode: "tap" }).run;
    expect(run.runtime.round.moves).toBe(1);
    expect(run.runtime.timeline.stage.kind).toBe("tide");
    // The tide lets go of the resting finger and the selection: nothing carries over.
    expect(run.gesture.activeFinger).toBeNull();
    expect(run.gesture.boardTap).toBeNull();
    expect(run.gesture.selectedSlot).toBeNull();
    expect(run.gesture.tapTarget).toBeNull();
    // Its lift places nothing, and no new touch is taken while the tide holds.
    run = touch(run, L, "up", rest.x, rest.y, 2);
    expect(run.runtime.round.moves).toBe(1);
    expect(touch(run, L, "down", s1.x + 9, s1.y + 9).gesture.activeFinger).toBeNull();
    expect(touch(run, L, "down", s1.x + 9, s1.y + 9).runtime.timeline.drag).toBeNull();
  });
});

describe("RB1.12 'Show a fit' is planned after the tray's bud, or on the tap inside it", () => {
  const frame = frameFor(true), L = frame.layout;

  it("never plans inside the 150 ms tray bud; plans once on the frame after it, and a tap shows the glow at once", () => {
    let calls = 0;
    const fit = (s: Reef3DState) => { calls++; return realFit(s); };
    let run = createReef3DBoardRun(createReef3DRuntime("w1-1", 9, true));
    expect(run.runtime.timeline.trayBud).not.toBeNull();
    // Every frame of the bud: a plan is missing, but it isn't due, so the frame loop doesn't plan.
    for (let t = 0; t < REEF_3D_TRAY_BUD_MS - 16; t += 16) {
      run = step(run, frame, 16);
      expect(reef3DNeedsHint(run)).toBe(true);
      expect(reef3DHintDue(run)).toBe(false);
      run = reef3DPlanHint(run, fit);
      expect(calls).toBe(0);
    }
    run = step(run, frame, 32);
    expect(run.runtime.timeline.trayBud).toBeNull();
    expect(reef3DHintDue(run)).toBe(true);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(1);
    // Frames later, the same tray: no new plan.
    run = step(run, frame, 100);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(1);
    // The tap reads the stored plan: no planning, the glow up on this very state.
    run = reef3DShowFit(run);
    expect(calls).toBe(1);
    expect(reef3DFitGlowing(run)).toBe(true);
    const plan = run.hint!.fit!;
    expect(run.gesture.selectedSlot).toBe(plan.slot);
    expect(scene(run, frame).landing!.length).toBe(CORALS[run.runtime.round.pieces[plan.slot]!.shape].cells.length);
    // Tapping the glow places the planned coral where the plan says.
    const p = { x: L.board.x + (plan.col + 0.5) * L.space, y: L.board.y + (plan.row + 0.5) * L.space };
    run = touch(run, L, "down", p.x, p.y);
    run = touch(run, L, "up", p.x, p.y);
    expect(run.runtime.round.moves).toBe(1);
    expect(reef3DFitGlowing(run)).toBe(false);
    // The drop changed the reef and dealt nothing new: the next frame plans again (off the touch).
    expect(reef3DHintDue(run)).toBe(true);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(2);
  });

  it("a tap on 'Show a fit' inside the bud plans then and glows at once; the frame loop doesn't plan it again", () => {
    let calls = 0;
    const fit = (s: Reef3DState) => { calls++; return realFit(s); };
    let run = createReef3DBoardRun(createReef3DRuntime("w1-1", 9, true));
    run = step(run, frame, 16);
    expect(run.runtime.timeline.trayBud).not.toBeNull();
    run = reef3DShowFit(run, fit);
    expect(calls).toBe(1);
    expect(reef3DFitGlowing(run)).toBe(true);
    expect(run.gesture.selectedSlot).toBe(run.hint!.fit!.slot);
    run = step(run, frame, REEF_3D_TRAY_BUD_MS);
    expect(reef3DHintDue(run)).toBe(false);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(1);
    // A second tap reads the stored plan.
    run = reef3DShowFit(run, fit);
    expect(calls).toBe(1);
  });

  it("a Helper switch replans; with Helper off it never plans", () => {
    let calls = 0;
    const fit = (s: Reef3DState) => { calls++; return realFit(s); };
    let run = createReef3DBoardRun(createReef3DRuntime("w1-1", 9, false));
    expect(reef3DNeedsHint(run)).toBe(false);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(0);
    run = reef3DSend(run, frameFor(true).layout, { type: "helper", enabled: true }).run;
    run = step(run, frame, REEF_3D_TRAY_BUD_MS);
    run = reef3DPlanHint(run, fit);
    expect(calls).toBe(1);
  });
});

let realFit: typeof import("../src/arcade/games/reef-builder/play/hint").showReef3DFit;
beforeEach(async () => {
  realFit = (await vi.importActual<typeof import("../src/arcade/games/reef-builder/play/hint")>("../src/arcade/games/reef-builder/play/hint")).showReef3DFit;
});

// ---------------------------------------------------------------------------------------------
// The rendered board.
// ---------------------------------------------------------------------------------------------

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  hoisted.gl = null; hoisted.frames = []; hoisted.fontScale = 1; hoisted.fits = 0; hoisted.insets = null;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

type Props = { width: number; height: number; active?: boolean; helper?: boolean; level?: "w1-1" | "endless"; onEnd?: () => void; onResult?: () => void };
async function element(p: Props) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const { SafeAreaInsetsContext } = await import("react-native-safe-area-context");
  const level = p.level === "endless" ? "endless" : reef3DLevel(p.level ?? "w1-1")!;
  const props = {
    level, seed: 9, helper: p.helper ?? false, active: p.active ?? true, width: p.width, height: p.height, outfit: "island" as const,
    onResult: p.onResult ?? vi.fn(), onEnd: p.onEnd ?? vi.fn(), onTone: Object.assign(vi.fn(), {}) as never, onSay: vi.fn() as never,
    debug: false, family: [] as never, scores: [], overlayTop: 48,
  };
  return <SafeAreaInsetsContext.Provider value={hoisted.insets}><ReefBoard3D {...(props as unknown as ReefBoard3DProps)}/></SafeAreaInsetsContext.Provider>;
}
async function mount(p: Props) {
  const el = await element(p);
  await act(async () => { root = TestRenderer.create(el); });
  return root!;
}
async function rerender(p: Props) { const el = await element(p); await act(async () => { root!.update(el); }); }
async function frames(n: number, dt = 1 / 60) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? dt : 0); }); }
const lastScene = () => hoisted.frames[hoisted.frames.length - 1] as ReefSceneFrame;
async function send(kind: "down" | "move" | "up" | "cancel", x: number, y: number, id = 1) {
  const s = root!.root.findAll((n) => typeof n.props.onTouch === "function")[0];
  await act(async () => { s.props.onTouch(kind, id, x, y); });
}
/** A finger that touches a band button at its centre and lifts `slide` points to the right of where it touched. */
async function press(id: string, slide = 0) {
  const b = host(id), start = { locationX: 22, locationY: 22, pageX: 200, pageY: 300 };
  await act(async () => {
    expect(b.props.onStartShouldSetResponder()).toBe(true);
    b.props.onResponderGrant({ nativeEvent: start });
    b.props.onResponderRelease({ nativeEvent: { locationX: 0, locationY: 0, pageX: start.pageX + slide, pageY: start.pageY } });
  });
}
/** The host view drawn with this test ID (not a component that passes it on). */
const host = (id: string) => root!.root.find((n) => typeof n.type === "string" && n.props.testID === id);
const rectOf = (n: ReactTestInstance) => { const s = n.props.style as { left: number; top: number; width: number; height: number }; return { x: s.left, y: s.top, width: s.width, height: s.height }; };

describe("RB1.12 the rendered board", () => {
  it("renders World 1 and Free Play: the band under the 48 pt bar, 44 pt buttons, the stage framed from the layout", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE, helper: true });
    await frames(2);
    const s = lastScene();
    expect(s.layout!.band.y).toBeGreaterThanOrEqual(48);
    expect(s.layout!.cell).toBeCloseTo((0.89 * 393) / 8, 6);
    expect(root!.root.findAll((n) => typeof n.type === "string" && n.props.testID === "reef3d-finish")).toHaveLength(0);
    const fitButton = rectOf(host("reef3d-show-fit"));
    expect([fitButton.width, fitButton.height]).toEqual([44, 44]);
    expect(s.tray!.filter(Boolean)).toHaveLength(3);
    // Pip wears the child's outfit; the Islander is the child's own (the stage is built from their look).
    expect(s.outfit).toBe("island");
    await act(async () => { root!.unmount(); }); root = undefined;
    await mount({ ...IPHONE, level: "endless" });
    await frames(2);
    expect(rectOf(host("reef3d-finish")).width).toBe(44);
    expect(root!.root.findAll((n) => typeof n.type === "string" && n.props.testID === "reef3d-show-fit")).toHaveLength(0);
  });

  it("plays every window the layout can frame at its own size, unclipped: 600 × 260, and 568 × 320 with a safe inset", async () => {
    const cases = [
      { width: 600, height: 260, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
      { width: 568, height: 320 - 21, insets: { top: 0, bottom: 21, left: 0, right: 0 } },
      { width: 568 - 44 - 44, height: 320 - 21, insets: { top: 0, bottom: 21, left: 44, right: 44 } },
    ];
    for (const size of cases) {
      for (const mode of ["world", "free"] as const) {
        const f = frameFor(true, mode, size);
        const label = `${size.width}×${size.height} ${JSON.stringify(size.insets)} ${mode}`;
        expect(f.clamped, label).toBe(false);
        expect(f.layout.window, label).toEqual({ width: size.width + size.insets.left + size.insets.right, height: size.height + size.insets.top + size.insets.bottom });
        // Played as the layout picks it (sideways, except upright once side insets narrow the arena to 480 pt).
        expect(f.layout.orientation, label).toBe(size.insets.left > 0 ? "upright" : "sideways");
        expect(f.layout.fallback, label).toBe(false);
        // Everything the board draws fits the arena it was given.
        for (const r of [f.board, f.band, f.tray, ...f.slots]) {
          expect(r.x, label).toBeGreaterThanOrEqual(-1e-6);
          expect(r.y, label).toBeGreaterThanOrEqual(-1e-6);
          expect(r.x + r.width, label).toBeLessThanOrEqual(size.width + 1e-6);
          expect(r.y + r.height, label).toBeLessThanOrEqual(size.height + 1e-6);
        }
      }
      hoisted.insets = size.insets;
      await mount({ width: size.width, height: size.height });
      await frames(1);
      expect(lastScene().layout!.width).toBe(size.width);
      expect(lastScene().layout!.height).toBe(size.height);
      await act(async () => { root!.unmount(); }); root = undefined;
    }
    hoisted.insets = null;
  });

  it("frames a tiny window without crashing, at the smallest arena, clipped by the board", async () => {
    for (const [w, h] of [[200, 100], [300, 144], [140, 200], [1, 1]] as const) {
      await mount({ width: w, height: h });
      await frames(1);
      expect(lastScene().layout!.width).toBeGreaterThanOrEqual(320);
      const board = host("reef3d-board");
      // RB1.13: the board fills its parent and clips there (it lays out from its own onLayout, the props only until then).
      expect(board.props.style).toMatchObject({ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" });
      await act(async () => { root!.unmount(); }); root = undefined;
    }
  });

  it("Pause (active false) mid-drag sends the coral home; after Resume the next touch starts clean", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE });
    await frames(10);
    const f = frameFor(false), s0 = f.slots[0], s1 = f.slots[1];
    await send("down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    await send("move", s0.x + s0.width / 2, s0.y - 200);
    await frames(1);
    expect(lastScene().held).toBeTruthy();
    await rerender({ ...IPHONE, active: false });
    await frames(1);
    // The stage keeps drawing while the coral floats home, then stops.
    expect(hoisted.gl!.active).toBe(true);
    await frames(8);
    expect(lastScene().held).toBeNull();
    expect(hoisted.gl!.active).toBe(false);
    await send("up", s0.x + s0.width / 2, s0.y - 200);
    await rerender({ ...IPHONE, active: true });
    await send("down", s1.x + s1.width / 2, s1.y + s1.height / 2, 2);
    await frames(1);
    expect(lastScene().tray![1]).toBeNull();
    expect(lastScene().held).toBeTruthy();
  });

  it("keeps the stage live from the moment Pause sends a coral home, with the Islander and Pip held still till Resume", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE });
    await frames(10);
    const f = frameFor(false), s0 = f.slots[0];
    await send("down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    await send("move", s0.x + s0.width / 2, s0.y - 200);
    await frames(1);
    await rerender({ ...IPHONE, active: false });
    // No frame has run since Pause: the stage is already told to keep drawing the float home.
    expect(hoisted.gl!.active).toBe(true);
    const paused = lastScene().clock;
    await frames(3);
    expect(lastScene().held).toBeTruthy();
    expect(lastScene().clock).toBe(paused);
    await frames(8);
    expect(lastScene().held).toBeNull();
    expect(lastScene().clock).toBe(paused);
    expect(hoisted.gl!.active).toBe(false);
    await rerender({ ...IPHONE, active: true });
    await frames(2);
    expect(lastScene().clock).toBeGreaterThan(paused);
  });

  it("presses 'Finish' only when the finger lifts inside it: sliding off first presses nothing", async () => {
    hoisted.insets = IPHONE.insets;
    const onEnd = vi.fn();
    await mount({ ...IPHONE, level: "endless", onEnd });
    await frames(2);
    for (const slide of [45, 60, 200]) {
      await press("reef3d-finish", slide);
      await frames(5);
      expect(onEnd, `slid ${slide} pt`).not.toHaveBeenCalled();
    }
    // A lift at its edge still counts.
    await press("reef3d-finish", 22);
    await frames(5);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("turning the device mid-drag sends the coral home and redraws the layout", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE });
    await frames(10);
    const f = frameFor(false), s0 = f.slots[0];
    await send("down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    await send("move", s0.x + 30, s0.y - 200);
    await frames(1);
    expect(lastScene().held).toBeTruthy();
    hoisted.insets = { top: 0, bottom: 21, left: 59, right: 59 };
    await rerender({ width: 852 - 118, height: 393 - 21 });
    await frames(8);
    const s = lastScene();
    expect(s.layout!.orientation).toBe("sideways");
    expect(s.held).toBeNull();
    expect(s.tray!.filter(Boolean)).toHaveLength(3);
    await send("up", s0.x + 30, s0.y - 200);
    await frames(1);
    expect(lastScene().board.filter((v) => v > 0).length).toBe(3);
  });

  it("plans 'Show a fit' on the frame after the tray's bud, and a tap glows on the next frame without planning", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE, helper: true });
    expect(hoisted.fits).toBe(0);
    // The bud's 150 ms: nine frames at 60 fps, none of them planning.
    await frames(8);
    expect(hoisted.fits).toBe(0);
    await frames(2);
    expect(hoisted.fits).toBe(1);
    await frames(20);
    expect(hoisted.fits).toBe(1);
    await press("reef3d-show-fit");
    expect(hoisted.fits).toBe(1);
    expect(host("reef3d-show-fit").props.style.backgroundColor).toBe("#FFD36A");
    await frames(1);
    expect(hoisted.fits).toBe(1);
    expect(lastScene().landing!.length).toBeGreaterThan(0);
  });

  it("a dragged coral passing over a band control is never drawn under it", async () => {
    hoisted.insets = IPHONE.insets;
    await mount({ ...IPHONE, helper: true });
    await frames(5);
    const f = frameFor(true), s0 = f.slots[0], fit = f.showFit!;
    await send("down", s0.x + s0.width / 2, s0.y + s0.height / 2);
    // Put the held coral over "Show a fit": its bottom edge is the lift above the finger.
    const L = f.layout, coral = CORALS[3];
    const grab = reef3DGrabOffsetX(L, 0, coral, s0.x + s0.width / 2);
    const x = fit.x + 10 + grab, y = fit.y + f.origin.y + 20 + L.lift;
    await send("move", x, y - f.origin.y);
    await frames(1);
    expect(host("reef3d-show-fit").props.style.opacity).toBe(0);
    await send("up", x, y - f.origin.y);
    await frames(1);
    expect(host("reef3d-show-fit").props.style.opacity).toBe(1);
  });

  it("fixes the result once when the ending starts and shows it once after the ending's beat", async () => {
    hoisted.insets = IPHONE.insets;
    const onEnd = vi.fn(), onResult = vi.fn();
    await mount({ ...IPHONE, level: "endless", onEnd, onResult });
    await frames(2);
    await press("reef3d-finish");
    await frames(5);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0][0].result.outcome).toBe("stopped");
    expect(onResult).toHaveBeenCalledTimes(1);
  });
});
