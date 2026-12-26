/**
 * Reef Builder 3D pure drag-and-tap gesture maths tests (RB1.07, issue #581; spec: "Drag,
 * landing light and drop", "Picking up clear of the board", "Helper"; Testing Decisions,
 * "Gesture seam").
 *
 * Verifies immediate 0.45× -> 1.00× lift, bottom-edge offset clamp(0.088 H, 56, 96),
 * sideways grab offset, exact 1:1 follow with zero smoothing, single-finger ownership,
 * strict 8 pt dead zone with no time limit across every row of all three layout tables
 * (from slot top, centre and bottom, naming every d <= 0.5 upright row and every c > 48 pt
 * sideways row), two-tap placement, RB1.05 `resolveDropSpot` forgiving drop, and drag cancel.
 */
import { describe, expect, it } from "vitest";
import { nextRandom } from "../src/arcade/types";
import { BOARD_CELLS, BOARD_SIZE, CORALS, ROCK_VALUE } from "../src/arcade/games/reef-builder/play/corals";
import {
  createReef3D,
  createReef3DRuntime,
  reduceReef3DRuntime,
  resolveDropSpot,
} from "../src/arcade/games/reef-builder/play/engine3d";
import {
  cancelReef3DGesture,
  createReef3DGestureState,
  REEF3D_DRAG_THRESHOLD_PT,
  REEF3D_PICKUP_SCALE,
  reduceReef3DGesture,
  reef3DBoardSpaceAt,
  reef3DGrabOffsetX,
  reef3DLiftedPose,
  reef3DPickupClearanceD,
  reef3DResolveLanding,
  reef3DSlotAt,
  reef3DTrayCoralRect,
  type Reef3DGestureState,
  type Reef3DTouchEvent,
} from "../src/arcade/games/reef-builder/play/gesture";
import { reef3DLayout, type Reef3DLayout } from "../src/arcade/games/reef-builder/play/layout";
import type { Reef3DState, Reef3DTrayPiece } from "../src/arcade/games/reef-builder/play/state";
import {
  REEF3D_EVERY_WINDOW_ROWS,
  REEF3D_PICKUP_CLEARANCE_ROWS,
  REEF3D_SIDEWAYS_OVER_48_NAMES,
  REEF3D_SIDEWAYS_ROWS,
  REEF3D_UPRIGHT_SNAP_AT_PICKUP_NAMES,
} from "./helpers/reef-3d-windows";

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;

/** Centre point of board cell `(row, col)` in screen points. */
function cellCentre(layout: Reef3DLayout, row: number, col: number): [number, number] {
  return [
    layout.board.x + (col + 0.5) * layout.space,
    layout.board.y + (row + 0.5) * layout.space,
  ];
}

/**
 * Fingertip `(x, y)` that places a lifted coral's top-left at exact fractional board
 * `(row, col)` given its `grabOffsetX`.
 */
function fingerForBoardSpot(
  layout: Reef3DLayout,
  shapeIndex: number,
  row: number,
  col: number,
  grabOffsetX: number,
): [number, number] {
  const coral = CORALS[shapeIndex];
  const leftX = layout.board.x + col * layout.space;
  const topY = layout.board.y + row * layout.space;
  const bottomY = topY + coral.rows * layout.space;
  return [leftX + grabOffsetX, bottomY + layout.lift];
}

/** Empty board state with custom tray pieces for deterministic gesture verification. */
function makeEmptyPlayState(
  level: "w1-1" | "endless",
  pieces: (Reef3DTrayPiece | null)[],
  helper = false,
  occupiedCells: readonly number[] = [],
  rocks: readonly number[] = [],
): Reef3DState {
  const base = createReef3D(level, 42, helper);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const idx of rocks) {
    board[idx] = ROCK_VALUE;
    appearance[idx] = 0;
  }
  for (const idx of occupiedCells) {
    board[idx] = 1;
    appearance[idx] = 1;
  }
  return {
    ...base,
    rules: { ...base.rules, rocks },
    board,
    appearance,
    fish: [],
    pieces,
  };
}

/** Drives a sequence of touch events through `reduceReef3DGesture` AND RB1.05's real runtime engine. */
function driveWithRuntime(
  layout: Reef3DLayout,
  initialRound: Reef3DState,
  events: readonly Reef3DTouchEvent[],
) {
  let runtime = createReef3DRuntime(initialRound.level, 42, initialRound.helper);
  runtime = { ...runtime, round: initialRound };
  let gesture: Reef3DGestureState = createReef3DGestureState();
  const steps = [];
  const engineEvents = [];

  for (const ev of events) {
    const step = reduceReef3DGesture(gesture, layout, runtime.round, ev);
    gesture = step.state;
    steps.push(step);
    if (step.engineInput) {
      const res = reduceReef3DRuntime(runtime, step.engineInput);
      runtime = res.state;
      engineEvents.push(...res.events);
    }
  }
  return { gesture, runtime, steps, engineEvents };
}

describe("Pick-up lift, sideways grab offset and exact 1:1 follow (zero smoothing)", () => {
  const stdLayout = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", false, 0);
  const longAcross = CORALS[7]; // 1×4 coral

  it("lifts immediately from 0.45× to 1.00× with bottom edge clamp(0.088 H, 56, 96) above finger", () => {
    const state = makeEmptyPlayState("endless", [
      { shape: 7, value: 1, color: 1, source: "dealt" },
      { shape: 6, value: 1, color: 2, source: "dealt" },
      { shape: 0, value: 1, color: 3, source: "dealt" },
    ]);
    const rest = reef3DTrayCoralRect(stdLayout, 0, longAcross);
    expect(rest.width).toBeCloseTo(4 * stdLayout.space * 0.45, 9);
    expect(rest.height).toBeCloseTo(1 * stdLayout.space * 0.45, 9);

    const touchX = rest.x + rest.width * 0.5;
    const touchY = rest.y + rest.height * 0.5;
    const step = reduceReef3DGesture(createReef3DGestureState(), stdLayout, state, {
      kind: "down",
      fingerId: 1,
      x: touchX,
      y: touchY,
      timeMs: 0,
    });

    expect(step.outcome).toBe("picked");
    expect(step.engineInput).toEqual({ type: "pick", slot: 0 });
    expect(step.state.drag).not.toBeNull();
    const drag = step.state.drag!;
    expect(drag.pose.scale).toBe(REEF3D_PICKUP_SCALE);
    expect(drag.pose.rect.width).toBeCloseTo(4 * stdLayout.space, 9);
    expect(drag.pose.rect.height).toBeCloseTo(1 * stdLayout.space, 9);
    expect(drag.pose.bottomY).toBeCloseTo(touchY - stdLayout.lift, 9);
    expect(drag.pose.rect.y + drag.pose.rect.height).toBeCloseTo(touchY - stdLayout.lift, 9);
    // Lift offset matches clamp(0.088 * 844, 56, 96).
    expect(stdLayout.lift).toBeCloseTo(0.088 * 844, 9);
    // Landing light stays strictly null on touch-down (under 8 pt).
    expect(drag.dragActivated).toBe(false);
    expect(drag.landing).toBeNull();
  });

  it("keeps the sideways grab offset so the touched column stays over the fingertip", () => {
    const rest = reef3DTrayCoralRect(stdLayout, 1, longAcross);
    // Touch leftmost column centre (1/8), middle (1/2) and rightmost column centre (7/8).
    for (const frac of [0.125, 0.5, 0.875]) {
      const fx = rest.x + frac * rest.width;
      const offset = reef3DGrabOffsetX(stdLayout, 1, longAcross, fx);
      expect(offset).toBeCloseTo(frac * 4 * stdLayout.space, 9);
      const pose = reef3DLiftedPose(stdLayout, longAcross, fx, rest.y, offset);
      // The touched fraction of the 1.00× coral sits directly at `fx`.
      expect(pose.rect.x + frac * pose.rect.width).toBeCloseTo(fx, 9);
    }
  });

  it("follows the fingertip exactly 1:1 with zero smoothing across seeded movement steps", () => {
    const state = makeEmptyPlayState("endless", [
      { shape: 13, value: 1, color: 1, source: "dealt" }, // Brain 2×3
      null,
      null,
    ]);
    const slot0 = stdLayout.tray.slots[0];
    let x = slot0.x + slot0.width * 0.6;
    let y = slot0.y + slot0.height * 0.5;
    let g = reduceReef3DGesture(createReef3DGestureState(), stdLayout, state, {
      kind: "down",
      fingerId: 1,
      x,
      y,
      timeMs: 0,
    }).state;

    const grabOffsetX = g.drag!.grabOffsetX;
    let seed = 1337;
    for (let i = 1; i <= 40; i++) {
      let rx: number;
      let ry: number;
      [seed, rx] = nextRandom(seed);
      [seed, ry] = nextRandom(seed);
      const prevPose = g.drag!.pose;
      const dx = (rx - 0.5) * 90;
      const dy = (ry - 0.5) * 90;
      x += dx;
      y += dy;

      g = reduceReef3DGesture(g, stdLayout, state, {
        kind: "move",
        fingerId: 1,
        x,
        y,
        timeMs: i * 16,
      }).state;

      const nextPose = g.drag!.pose;
      // Exact 1:1 delta with zero lag or smoothing.
      expect(nextPose.rect.x - prevPose.rect.x).toBeCloseTo(dx, 9);
      expect(nextPose.rect.y - prevPose.rect.y).toBeCloseTo(dy, 9);
      expect(nextPose.rect.x).toBeCloseTo(x - grabOffsetX, 9);
      expect(nextPose.bottomY).toBeCloseTo(y - stdLayout.lift, 9);
    }
  });
});

describe("Single-finger ownership and strict 8 pt threshold with no time limit", () => {
  const layout = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", false, 0);
  const state = makeEmptyPlayState("endless", [
    { shape: 0, value: 1, color: 1, source: "dealt" },
    { shape: 1, value: 1, color: 2, source: "dealt" },
    { shape: 6, value: 1, color: 3, source: "dealt" },
  ]);

  it("ignores a second simultaneous finger and starts a new gesture after lifting", () => {
    const s0 = layout.tray.slots[0];
    const s1 = layout.tray.slots[1];
    const p0x = s0.x + s0.width / 2;
    const p0y = s0.y + s0.height / 2;
    const p1x = s1.x + s1.width / 2;
    const p1y = s1.y + s1.height / 2;

    let step = reduceReef3DGesture(createReef3DGestureState(), layout, state, {
      kind: "down",
      fingerId: 10,
      x: p0x,
      y: p0y,
      timeMs: 0,
    });
    expect(step.state.activeFinger).toBe(10);
    expect(step.state.drag?.slot).toBe(0);

    // Second finger down, move, up, cancel are all ignored while finger 10 owns the drag.
    for (const ev of [
      { kind: "down", fingerId: 20, x: p1x, y: p1y, timeMs: 10 },
      { kind: "move", fingerId: 20, x: p1x, y: p1y - 100, timeMs: 20 },
      { kind: "up", fingerId: 20, x: p1x, y: p1y - 100, timeMs: 30 },
      { kind: "cancel", fingerId: 20, timeMs: 40 },
    ] as const) {
      const next = reduceReef3DGesture(step.state, layout, state, ev);
      expect(next.outcome).toBe("ignored");
      expect(next.engineInput).toBeNull();
      expect(next.state).toBe(step.state);
    }

    // Lift finger 10 (under 8 pt -> selected), then finger 20 on slot 1 starts a brand new gesture.
    const lifted = reduceReef3DGesture(step.state, layout, state, {
      kind: "up",
      fingerId: 10,
      x: p0x,
      y: p0y,
      timeMs: 50,
    });
    expect(lifted.state.activeFinger).toBeNull();
    expect(lifted.outcome).toBe("selected");

    const second = reduceReef3DGesture(lifted.state, layout, state, {
      kind: "down",
      fingerId: 20,
      x: p1x,
      y: p1y,
      timeMs: 60,
    });
    expect(second.outcome).toBe("picked");
    expect(second.state.activeFinger).toBe(20);
    expect(second.state.drag?.slot).toBe(1);
    expect(second.engineInput).toEqual({ type: "pick", slot: 1 });
  });

  it("treats a 5 s hold moving 7 pt (and 7.99 pt) as a tap, and strictly 8.00 pt as a drag", () => {
    // Use 320×568 where slot top starts overlapping the board (d = -1.24) so the 8 pt gate is decisive!
    const small = reef3DLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, 1, "world", false, 0);
    const slot0 = small.tray.slots[0];
    const startX = slot0.x + slot0.width / 2;
    const startY = slot0.y; // slot top: lifted coral overlaps board!

    expect(REEF3D_DRAG_THRESHOLD_PT).toBe(8);

    // 5,000 ms hold moving 7 pt (and 7.99 pt): STILL a tap, no landing light, floats home & selected.
    for (const [movePt, holdMs] of [
      [7, 5000],
      [7.99, 60_000],
    ] as const) {
      const { gesture, runtime, steps } = driveWithRuntime(small, state, [
        { kind: "down", fingerId: 1, x: startX, y: startY, timeMs: 0 },
        { kind: "move", fingerId: 1, x: startX, y: startY - movePt, timeMs: holdMs },
        { kind: "up", fingerId: 1, x: startX, y: startY - movePt, timeMs: holdMs + 10 },
      ]);
      expect(steps[1].state.drag?.dragActivated, `${movePt} pt`).toBe(false);
      expect(steps[1].state.drag?.landing, `${movePt} pt`).toBeNull();
      expect(steps[2].outcome, `${movePt} pt`).toBe("selected");
      expect(steps[2].engineInput, `${movePt} pt`).toEqual({ type: "cancel-drag" });
      expect(gesture.selectedSlot, `${movePt} pt`).toBe(0);
      expect(runtime.round.moves, `${movePt} pt`).toBe(0);
      expect(runtime.timeline.floatHomes, `${movePt} pt`).toHaveLength(1);
    }

    // Strictly 8.00 pt movement: activates drag, shows landing light, and lifting places!
    const { gesture, runtime, steps } = driveWithRuntime(small, state, [
      { kind: "down", fingerId: 1, x: startX, y: startY, timeMs: 0 },
      { kind: "move", fingerId: 1, x: startX, y: startY - 8, timeMs: 50 },
      { kind: "up", fingerId: 1, x: startX, y: startY - 8, timeMs: 60 },
    ]);
    expect(steps[1].state.drag?.dragActivated).toBe(true);
    expect(steps[1].state.drag?.landing).not.toBeNull();
    expect(steps[2].outcome).toBe("placed");
    expect(steps[2].engineInput).toMatchObject({ type: "place", slot: 0, mode: "drag" });
    expect(gesture.selectedSlot).toBeNull();
    expect(runtime.round.moves).toBe(1);
    expect(runtime.round.pieces[0]).toBeNull();
  });
});

describe("The 8 pt rule on every row of every layout table (slot top, centre and bottom)", () => {
  it("matches the spec's exact pick-up clearance d table and names every d <= 0.5 upright row", () => {
    const snapRows: string[] = [];
    for (const row of REEF3D_PICKUP_CLEARANCE_ROWS) {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", false, 0);
      const slot = l.tray.slots[0];
      const dTop = reef3DPickupClearanceD(l, slot.y);
      const dCentre = reef3DPickupClearanceD(l, slot.y + slot.height / 2);
      const dBottom = reef3DPickupClearanceD(l, slot.y + slot.height);

      expect(r2(dTop), `${row.name} top`).toBe(row.dTop);
      expect(r2(dCentre), `${row.name} centre`).toBe(row.dCentre);
      expect(r2(dBottom), `${row.name} bottom`).toBe(row.dBottom);

      const canSnap = dTop <= 0.5 || dCentre <= 0.5 || dBottom <= 0.5;
      expect(canSnap, row.name).toBe(row.canSnapAtPickup);
      if (canSnap) snapRows.push(row.name);
    }

    // Explicitly verify the exact 8 named upright rows where d <= 0.5 at pick-up.
    expect(snapRows).toEqual([...REEF3D_UPRIGHT_SNAP_AT_PICKUP_NAMES]);
  });

  it("explicitly names every sideways row where c > 48 pt (24 pt gap < 0.5 c)", () => {
    const wideSideways: string[] = [];
    for (const row of REEF3D_SIDEWAYS_ROWS) {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", false, 0);
      if (l.space > 48) {
        wideSideways.push(row.name);
        // 24 pt board-to-column gap is strictly less than 0.5 c.
        expect(l.boardToTrayGap, row.name).toBeLessThan(0.5 * l.space);
      } else {
        expect(l.boardToTrayGap, row.name).toBeGreaterThanOrEqual(0.5 * l.space);
      }
    }
    expect(wideSideways).toEqual([...REEF3D_SIDEWAYS_OVER_48_NAMES]);
  });

  it("never shows a landing light or places before 8 pt on any of the 21 rows from slot top, centre or bottom", () => {
    const emptyState = makeEmptyPlayState("endless", [
      { shape: 7, value: 1, color: 1, source: "dealt" }, // 1×4 Long across (widest)
      { shape: 13, value: 1, color: 2, source: "dealt" }, // 2×3 Brain
      { shape: 0, value: 1, color: 3, source: "dealt" }, // 1×1 Polyp
    ]);

    for (const row of REEF3D_EVERY_WINDOW_ROWS) {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", false, 0);
      const isUprightSnap = (REEF3D_UPRIGHT_SNAP_AT_PICKUP_NAMES as readonly string[]).includes(row.name);
      const isSidewaysOver48 = (REEF3D_SIDEWAYS_OVER_48_NAMES as readonly string[]).includes(row.name);

      let sawOverlapAtPickup = false;

      for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
        const slot = l.tray.slots[slotIdx];
        // Test horizontally at centre, plus right end of slot 0 on sideways > 48 pt rows.
        const xPoints =
          slotIdx === 0 && isSidewaysOver48
            ? [slot.x + slot.width * 0.5, slot.x + slot.width - 1]
            : [slot.x + slot.width * 0.5];
        const yPoints = [slot.y, slot.y + slot.height / 2, slot.y + slot.height];

        for (const startX of xPoints) {
          for (const startY of yPoints) {
            expect(reef3DSlotAt(l, startX, startY), `${row.name} slot ${slotIdx}`).toBe(slotIdx);

            const down = reduceReef3DGesture(createReef3DGestureState(), l, emptyState, {
              kind: "down",
              fingerId: 1,
              x: startX,
              y: startY,
              timeMs: 0,
            });
            if (!down.state.drag || down.state.drag.landing !== null) {
              expect.fail(`${row.name} slot ${slotIdx}: unexpected landing on touch-down`);
            }

            // Record when lifted coral overlaps the board at pick-up.
            const p = down.state.drag.pose.rect;
            const overlapsBoard =
              p.x < l.board.x + l.board.width &&
              p.x + p.width > l.board.x &&
              p.y < l.board.y + l.board.height &&
              p.y + p.height > l.board.y;
            if (overlapsBoard) sawOverlapAtPickup = true;

            // Move 7.9 pt toward the board (up for upright, left for sideways), then lift:
            // STILL no landing light, STILL nothing placed!
            const moveX = l.orientation === "sideways" ? startX - 7.9 : startX;
            const moveY = l.orientation === "upright" ? startY - 7.9 : startY;
            const moved = reduceReef3DGesture(down.state, l, emptyState, {
              kind: "move",
              fingerId: 1,
              x: moveX,
              y: moveY,
              timeMs: 5000,
            });
            if (moved.state.drag?.dragActivated || moved.state.drag?.landing !== null) {
              expect.fail(`${row.name} slot ${slotIdx}: activated or showed landing light before 8 pt`);
            }

            const lifted = reduceReef3DGesture(moved.state, l, emptyState, {
              kind: "up",
              fingerId: 1,
              x: moveX,
              y: moveY,
              timeMs: 5010,
            });
            if (lifted.outcome !== "selected" || lifted.engineInput?.type !== "cancel-drag") {
              expect.fail(`${row.name} slot ${slotIdx}: lift under 8 pt did not float home & select`);
            }
          }
        }
      }

      // Confirm that the named d <= 0.5 upright rows and c > 48 pt sideways rows genuinely overlap
      // the board at pick-up, proving the 8 pt rule is doing real work there!
      if (isUprightSnap || isSidewaysOver48) {
        expect(sawOverlapAtPickup, `${row.name} expected board overlap at pick-up`).toBe(true);
      }
    }
  });
});

describe("Two-tap placement end-to-end with the real engine", () => {
  const layout = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", false, 0);

  it("selects on tray tap, shows glow on first space tap, moves glow elsewhere, and places on second tap on same space or glow", () => {
    const initial = makeEmptyPlayState("w1-1", [
      { shape: 3, value: 1, color: 1, source: "dealt" }, // Trio across: cells [0,0], [0,1], [0,2]
      { shape: 6, value: 1, color: 2, source: "dealt" }, // Block 2×2
      { shape: 0, value: 1, color: 3, source: "dealt" }, // Polyp
    ]);
    const slot0 = layout.tray.slots[0];
    const slot0Mid: [number, number] = [slot0.x + slot0.width / 2, slot0.y + slot0.height / 2];

    const [c21x, c21y] = cellCentre(layout, 2, 1);
    const [c42x, c42y] = cellCentre(layout, 4, 2);
    const [c44x, c44y] = cellCentre(layout, 4, 4); // cell (4, 4) is the 3rd cell of Trio glow anchored at (4, 2)!

    expect(reef3DBoardSpaceAt(layout, c21x, c21y)).toEqual({ row: 2, col: 1 });
    expect(reef3DBoardSpaceAt(layout, layout.bar.x + 10, layout.bar.y + 10)).toBeNull();

    const { gesture, runtime, steps } = driveWithRuntime(layout, initial, [
      // 1. Tap tray slot 0 -> selects slot 0, floats home, nothing placed.
      { kind: "down", fingerId: 1, x: slot0Mid[0], y: slot0Mid[1], timeMs: 0 },
      { kind: "up", fingerId: 1, x: slot0Mid[0], y: slot0Mid[1], timeMs: 40 },
      // 2. First tap on board space (2, 1) -> shows landing light at (2, 1), nothing placed.
      { kind: "down", fingerId: 2, x: c21x, y: c21y, timeMs: 100 },
      { kind: "up", fingerId: 2, x: c21x, y: c21y, timeMs: 140 },
      // 3. Tap elsewhere at (4, 2) -> moves glow to (4, 2), still nothing placed.
      { kind: "down", fingerId: 3, x: c42x, y: c42y, timeMs: 200 },
      { kind: "up", fingerId: 3, x: c42x, y: c42y, timeMs: 240 },
      // 4. Second tap on the glow at (4, 4) -> places Trio across at (4, 2)!
      { kind: "down", fingerId: 4, x: c44x, y: c44y, timeMs: 300 },
      { kind: "up", fingerId: 4, x: c44x, y: c44y, timeMs: 340 },
    ]);

    expect(steps[1].outcome).toBe("selected");
    expect(steps[1].state.selectedSlot).toBe(0);
    expect(steps[3].outcome).toBe("tap-preview");
    expect(steps[3].state.tapTarget).toMatchObject({ slot: 0, row: 2, col: 1 });
    expect(steps[5].outcome).toBe("tap-preview");
    expect(steps[5].state.tapTarget).toMatchObject({ slot: 0, row: 4, col: 2 });
    expect(steps[7].outcome).toBe("placed");
    expect(steps[7].engineInput).toEqual({ type: "place", slot: 0, row: 4, col: 2, mode: "tap" });

    expect(gesture.selectedSlot).toBeNull();
    expect(gesture.tapTarget).toBeNull();
    expect(runtime.round.moves).toBe(1);
    expect(runtime.round.pieces[0]).toBeNull();
    expect(runtime.round.board[4 * BOARD_SIZE + 2]).toBe(1);
    expect(runtime.round.board[4 * BOARD_SIZE + 3]).toBe(1);
    expect(runtime.round.board[4 * BOARD_SIZE + 4]).toBe(1);
  });

  it("places on a second tap on the exact same anchor space, and ignores board drags >= 8 pt", () => {
    const initial = makeEmptyPlayState("endless", [
      { shape: 0, value: 1, color: 1, source: "dealt" },
      null,
      null,
    ]);
    const slot0 = layout.tray.slots[0];
    const [cx, cy] = cellCentre(layout, 3, 5);

    const { runtime, steps } = driveWithRuntime(layout, initial, [
      // Select slot 0
      { kind: "down", fingerId: 1, x: slot0.x + 20, y: slot0.y + 20, timeMs: 0 },
      { kind: "up", fingerId: 1, x: slot0.x + 20, y: slot0.y + 20, timeMs: 20 },
      // Drag 10 pt on board space (3, 5) -> NOT a tap, ignored!
      { kind: "down", fingerId: 2, x: cx, y: cy, timeMs: 50 },
      { kind: "move", fingerId: 2, x: cx + 10, y: cy, timeMs: 70 },
      { kind: "up", fingerId: 2, x: cx + 10, y: cy, timeMs: 80 },
      // Tap (3, 5) -> shows glow
      { kind: "down", fingerId: 3, x: cx, y: cy, timeMs: 100 },
      { kind: "up", fingerId: 3, x: cx, y: cy, timeMs: 120 },
      // Second tap on (3, 5) -> places!
      { kind: "down", fingerId: 4, x: cx, y: cy, timeMs: 150 },
      { kind: "up", fingerId: 4, x: cx, y: cy, timeMs: 170 },
    ]);

    expect(steps[4].outcome).toBe("ignored");
    expect(steps[4].state.tapTarget).toBeNull();
    expect(steps[6].outcome).toBe("tap-preview");
    expect(steps[8].outcome).toBe("placed");
    expect(steps[8].engineInput).toMatchObject({ type: "place", mode: "tap" });
    expect(runtime.round.moves).toBe(1);
    expect(runtime.round.board[3 * BOARD_SIZE + 5]).toBe(1);
  });
});

describe("Forgiving drop via RB1.05 resolveDropSpot (worlds & Free Play)", () => {
  const layout = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", true, 0);

  it("redirects a blocked on-board drop to the nearest legal neighbour with Helper on, matching resolveDropSpot", () => {
    const pieces: (Reef3DTrayPiece | null)[] = [
      { shape: 0, value: 1, color: 1, source: "dealt" }, // Polyp
      { shape: 1, value: 1, color: 2, source: "dealt" },
      null,
    ];
    // Block (3, 3) and all neighbours except (3, 4) and (4, 3).
    const blocked = [
      2 * 8 + 2, 2 * 8 + 3, 2 * 8 + 4,
      3 * 8 + 2, 3 * 8 + 3,
      4 * 8 + 2, 4 * 8 + 4,
    ];

    for (const mode of ["w1-1", "endless"] as const) {
      const helperOn = makeEmptyPlayState(mode, pieces, true, blocked);
      const helperOff = makeEmptyPlayState(mode, pieces, false, blocked);

      // Exact tie between (3, 4) and (4, 3) from fractional (3.2, 3.2):
      // distance^2 to (3, 4) = 0.04 + 0.64 = 0.68; to (4, 3) = 0.64 + 0.04 = 0.68 -> larger r wins: (4, 3)!
      const expected = resolveDropSpot(helperOn, pieces[0]!, 3.2, 3.2);
      expect(expected).toEqual({ row: 4, col: 3, forgiven: true });
      expect(reef3DResolveLanding(helperOn, pieces[0]!, 3.2, 3.2)).toEqual({
        row: 4,
        col: 3,
        forgiven: true,
        cells: [{ row: 4, col: 3 }],
      });
      // Helper off refuses the blocked spot.
      expect(reef3DResolveLanding(helperOff, pieces[0]!, 3.2, 3.2)).toBeNull();

      // Drive the full drag through gesture -> real engine and confirm forgiven placement!
      const slot0 = layout.tray.slots[0];
      const startX = slot0.x + slot0.width / 2;
      const startY = slot0.y + slot0.height / 2;
      const grabOffset = reef3DGrabOffsetX(layout, 0, CORALS[0], startX);
      const [dropX, dropY] = fingerForBoardSpot(layout, 0, 3.2, 3.2, grabOffset);

      const { runtime, steps, engineEvents } = driveWithRuntime(layout, helperOn, [
        { kind: "down", fingerId: 1, x: startX, y: startY, timeMs: 0 },
        { kind: "move", fingerId: 1, x: dropX, y: dropY, timeMs: 40 },
        { kind: "up", fingerId: 1, x: dropX, y: dropY, timeMs: 60 },
      ]);

      expect(steps[1].state.drag?.landing).toEqual({
        row: 4,
        col: 3,
        forgiven: true,
        cells: [{ row: 4, col: 3 }],
      });
      expect(steps[2].outcome).toBe("placed");
      expect(runtime.round.board[4 * BOARD_SIZE + 3]).toBe(1);
      const placeEv = engineEvents.find((e) => e.kind === "place");
      expect(placeEv).toMatchObject({ kind: "place", row: 4, col: 3, forgiven: true });
    }
  });

  it("never redirects past 0.5 space off the board even with Helper on", () => {
    const piece: Reef3DTrayPiece = { shape: 0, value: 1, color: 1, source: "dealt" };
    const helperOn = makeEmptyPlayState("w1-1", [piece, null, null], true);
    expect(reef3DResolveLanding(helperOn, piece, -0.5, 0)).toMatchObject({ row: 0, col: 0, forgiven: false });
    expect(reef3DResolveLanding(helperOn, piece, -0.51, 0)).toBeNull();
    expect(reef3DResolveLanding(helperOn, piece, 7.5, 7.5)).toMatchObject({ row: 7, col: 7, forgiven: false });
    expect(reef3DResolveLanding(helperOn, piece, 7.51, 7)).toBeNull();
  });
});

describe("Drag cancel sends the coral home silently with nothing placed", () => {
  const layout = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", false, 0);
  const initial = makeEmptyPlayState("w1-1", [
    { shape: 6, value: 1, color: 1, source: "dealt" },
    { shape: 0, value: 1, color: 2, source: "dealt" },
    null,
  ]);

  it.each(["pause", "background", "turn", "sheet", "tide"] as const)(
    "external-cancel (%s) mid-drag over a valid landing light returns coral home with nothing placed",
    (reason) => {
      const slot0 = layout.tray.slots[0];
      const startX = slot0.x + slot0.width / 2;
      const startY = slot0.y + slot0.height / 2;
      const grabOffset = reef3DGrabOffsetX(layout, 0, CORALS[6], startX);
      const [overX, overY] = fingerForBoardSpot(layout, 6, 2, 2, grabOffset);

      const { gesture, runtime, steps, engineEvents } = driveWithRuntime(layout, initial, [
        { kind: "down", fingerId: 1, x: startX, y: startY, timeMs: 0 },
        { kind: "move", fingerId: 1, x: overX, y: overY, timeMs: 50 },
        { kind: "external-cancel", reason, timeMs: 60 },
      ]);

      // Confirm landing light was showing before cancel.
      expect(steps[1].state.drag?.landing).toMatchObject({ row: 2, col: 2 });
      // Cancel clears drag & finger, emits cancel-drag, places nothing, starts silent 90 ms float home.
      expect(steps[2].outcome).toBe("cancelled");
      expect(steps[2].engineInput).toEqual({ type: "cancel-drag" });
      expect(gesture.activeFinger).toBeNull();
      expect(gesture.drag).toBeNull();
      expect(runtime.round).toBe(initial);
      expect(runtime.timeline.drag).toBeNull();
      expect(runtime.timeline.floatHomes).toEqual([{ slot: 0, remainingMs: 90, durationMs: 90 }]);
      expect(engineEvents.map((e) => e.kind)).toEqual(["pick", "drag-cancelled", "float-home-start"]);
    },
  );

  it("cancelReef3DGesture is a no-op when idle and handles system touch cancel", () => {
    const idle = createReef3DGestureState();
    expect(cancelReef3DGesture(idle)).toEqual({ state: idle, engineInput: null, outcome: "ignored" });

    const slot0 = layout.tray.slots[0];
    const down = reduceReef3DGesture(idle, layout, initial, {
      kind: "down",
      fingerId: 7,
      x: slot0.x + 10,
      y: slot0.y + 10,
      timeMs: 0,
    });
    const cancelled = reduceReef3DGesture(down.state, layout, initial, {
      kind: "cancel",
      fingerId: 7,
      timeMs: 10,
    });
    expect(cancelled.outcome).toBe("cancelled");
    expect(cancelled.engineInput).toEqual({ type: "cancel-drag" });
    expect(cancelled.state.activeFinger).toBeNull();
    expect(cancelled.state.drag).toBeNull();
  });
});
