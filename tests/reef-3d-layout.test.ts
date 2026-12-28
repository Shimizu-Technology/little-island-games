/**
 * Reef Builder 3D pure layout solver tests (RB1.07, issue #581; spec: "Screen layout",
 * "Header", "The score line", "The streak badge", "Upright rules", "Solving them",
 * "Choosing the layout", "Sideways", "Touch targets"; Testing Decisions, "View seam").
 *
 * Verifies every row of all three spec layout tables by name to the spec's exact precision,
 * tie-break boundaries both ways, the upright fallback, the score-line budget and step-downs
 * at 296 pt room, and zero-overlap lower-band geometry across every row at 1× and max text.
 */
import { describe, expect, it } from "vitest";
import {
  REEF3D_BAND_MAX,
  REEF3D_BAND_MIN,
  REEF3D_BUTTON_SIZE,
  REEF3D_ISLANDER_WIDTH,
  REEF3D_OVERLAY_TOP,
  REEF3D_PIP_WIDTH,
  REEF3D_SCORE_LINE_FIXED,
  REEF3D_SCORE_LINE_HEIGHT,
  REEF3D_SCORE_LINE_INSET,
  REEF3D_TRAY_SCALE,
  REEF3D_TRAY_SCALE_MIN,
  reef3DLayout,
  reef3DScoreLineBudget,
  reef3DStreakBadgeWidth,
  type Reef3DLayoutMode,
  type Reef3DRect,
} from "../src/arcade/games/reef-builder/play/layout";
import { CORALS } from "../src/arcade/games/reef-builder/play/corals";
import { createReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { createReef3DGestureState, reduceReef3DGesture, reef3DSlotAt, reef3DTrayCoralRect } from "../src/arcade/games/reef-builder/play/gesture";
import {
  REEF3D_EVERY_WINDOW_ROWS,
  REEF3D_SIDEWAYS_ROWS,
  REEF3D_TEXT_SIZES,
  REEF3D_UPRIGHT_PHONE_ROWS,
  REEF3D_UPRIGHT_WEB_ROWS,
} from "./helpers/reef-3d-windows";

const r1 = (n: number) => Math.round(n * 10) / 10 + 0;
const right = (r: Reef3DRect) => r.x + r.width;
const bottom = (r: Reef3DRect) => r.y + r.height;
const overlapArea = (a: Reef3DRect, b: Reef3DRect) =>
  Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y));

function expectInside(inner: Reef3DRect, outer: Reef3DRect, label: string) {
  expect(inner.x, `${label} left`).toBeGreaterThanOrEqual(outer.x - 1e-6);
  expect(inner.y, `${label} top`).toBeGreaterThanOrEqual(outer.y - 1e-6);
  expect(right(inner), `${label} right`).toBeLessThanOrEqual(right(outer) + 1e-6);
  expect(bottom(inner), `${label} bottom`).toBeLessThanOrEqual(bottom(outer) + 1e-6);
}

it("centres the Make Ten disc at 0.8 of a space on every framed window and keeps the full slot tappable", () => {
  for (const row of REEF3D_EVERY_WINDOW_ROWS) {
    for (const text of REEF3D_TEXT_SIZES) {
      const layout = reef3DLayout(row.width, row.height, row.insets, text, "make-ten", true, 0);
      for (const [i, slot] of layout.tray.slots.entries()) {
        const disc = reef3DTrayCoralRect(layout, i, CORALS[0]!);
        const tag = `${row.name} ${text}× slot ${i}`;
        expect(disc.width / layout.space, tag).toBeGreaterThanOrEqual(0.75);
        expect(disc.width / layout.space, tag).toBeCloseTo(0.8);
        expectInside(disc, slot, tag);
        expect(disc.x + disc.width / 2, tag).toBeCloseTo(slot.x + slot.width / 2);
        expect(disc.y + disc.height / 2, tag).toBeCloseTo(slot.y + slot.height / 2);
        expect(reef3DSlotAt(layout, slot.x + 1, slot.y + 1), tag).toBe(i);
      }
    }
  }
});

const MAKE_TEN_FRAMING: Readonly<Record<string, readonly [space: number, largeTextSpace: number, rows: number, largeTextRows: number]>> = {
  "Smallest phone 320×568": [31.52, 31.52, 2, 2],
  "Compact phone 375×667": [41.52, 41.52, 2, 2],
  "Standard phone 390×844": [43.39, 43.39, 2, 2],
  "Large phone 430×932": [47.84, 47.84, 2, 2],
  "iPad mini 6 upright 744×1133": [82.77, 82.77, 1, 1],
  "Web 700×900": [70.30, 70.30, 1, 1],
  "Web 900×850": [65.25, 65.25, 1, 1],
  "Web 900×800": [60.29, 60.29, 2, 2],
  "iPad Split View 566×744": [50.10, 50.10, 1, 1],
  "iPad Split View 755×744": [50.10, 50.10, 1, 1],
  "Web 1000×700": [67.43, 67.43, 2, 2],
  "iPad 1024×768": [69.14, 69.14, 2, 2],
  "iPad 1080×810": [73.14, 73.14, 2, 2],
  "Web 1180×820": [80.29, 80.29, 1, 2],
  "iPad mini 6 sideways 1133×744": [70.32, 70.32, 1, 2],
  "Desktop window 1280×800": [82.20, 82.20, 1, 1],
  "Web 844×390": [32.75, 32.75, 1, 2],
  "Phone sideways 568×320": [24.00, 24.00, 2, 2],
  "Phone sideways 667×375": [30.88, 30.88, 2, 2],
  "Phone sideways 844×390": [30.13, 30.13, 2, 2],
  "Phone sideways 932×430": [35.13, 35.13, 1, 2],
};

it.each(REEF3D_EVERY_WINDOW_ROWS.map((row) => [row.name, row] as const))(
  "%s pins Make Ten space and feedback rows with safe insets",
  (name, row) => {
    const [space, largeTextSpace, rows, largeTextRows] = MAKE_TEN_FRAMING[name]!;
    for (const [i, scale] of REEF3D_TEXT_SIZES.entries()) {
      const options = { goalText: "0/2", scoreText: "0" };
      const opening = reef3DLayout(row.width, row.height, row.insets, scale, "make-ten", true, 0, options);
      const fullScore = reef3DLayout(row.width, row.height, row.insets, scale, "make-ten", true, 0);
      expect(Number(opening.space.toFixed(2))).toBe(i ? largeTextSpace : space);
      expect(opening.band.numberRows).toBe(i ? largeTextRows : rows);
      expect(fullScore.band.numberRows).toBe(opening.band.numberRows);
      expect(fullScore.board).toEqual(opening.board);
      expect(fullScore.tray).toEqual(opening.tray);
    }
  },
);

describe("Table 1: upright phones and iPad mini 6 upright (5 rows)", () => {
  it.each(REEF3D_UPRIGHT_PHONE_ROWS.map((row) => [row.name, row] as const))(
    "%s matches every column of the spec table",
    (_, row) => {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", true, 12);

      expect(l.orientation).toBe("upright");
      expect(l.fallback).toBe(false);
      expect(l.overlayTop).toBe(REEF3D_OVERLAY_TOP);
      expect(l.bar).toEqual({
        x: row.insets.left,
        y: row.insets.top,
        width: row.width - row.insets.left - row.insets.right,
        height: 48,
      });

      expect(r1(l.space)).toBe(row.c);
      expect(r1(l.board.width)).toBe(row.board);
      expect(r1(l.board.height)).toBe(row.board);
      expect(r1((l.board.width / l.arena.width) * 100)).toBe(89.0);
      expect(r1(l.board.y)).toBe(row.boardTop);
      expect(r1(bottom(l.board))).toBe(row.boardBottom);
      expect(r1((l.board.y / row.height) * 100)).toBe(row.boardTopPct);
      expect(r1((bottom(l.board) / row.height) * 100)).toBe(row.boardBottomPct);
      expect(r1(l.band.rect.height)).toBe(row.band);
      expect(r1(l.lift)).toBe(row.lift);
      expect(r1(l.tray.rect.y)).toBe(row.trayTop);
      expect(r1(bottom(l.tray.rect))).toBe(row.trayBottom);
      expect(r1(l.tray.centreY)).toBe(row.trayCentre);
      expect(r1(l.tray.centreShare * 100)).toBe(row.trayCentrePct);
      expect(r1(l.tray.slotWidth)).toBe(row.slotWidth);
      expect(r1(l.tray.slotHeight)).toBe(row.slotHeight);
      expect(r1(l.boardToTrayGap)).toBe(row.boardToTrayGap);
      expect(r1(l.topRowFingerY)).toBe(row.topRowFinger);
      expect(r1(l.bottomRowFingerY)).toBe(row.bottomRowFinger);
      expect(r1(l.spareBelowTray)).toBe(row.spareBelowTray);
      expect(l.tray.scale).toBe(REEF3D_TRAY_SCALE);

      // Board centred across arena width, band sits directly above board with zero overlap.
      expect(l.board.x - l.arena.x).toBeCloseTo(right(l.arena) - right(l.board), 9);
      expect(bottom(l.band.rect)).toBeCloseTo(l.board.y, 9);
    },
  );
});

describe("Table 2: upright web and iPad Split View rows (5 rows)", () => {
  it.each(REEF3D_UPRIGHT_WEB_ROWS.map((row) => [row.name, row] as const))(
    "%s matches every column of the spec table",
    (_, row) => {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", true, 12);

      expect(l.orientation).toBe("upright");
      expect(l.fallback).toBe(false);
      expect(r1(l.space)).toBe(row.c);
      expect(r1(l.board.width)).toBe(row.board);
      expect(r1(l.board.y)).toBe(row.boardTop);
      expect(r1(bottom(l.board))).toBe(row.boardBottom);
      expect(r1(l.band.rect.height)).toBe(row.band);
      expect(r1(l.lift)).toBe(row.lift);
      expect(r1(l.tray.centreY)).toBe(row.trayCentre);
      expect(r1(l.tray.centreShare * 100)).toBe(row.trayCentrePct);
      expect(r1(l.tray.slotWidth)).toBe(row.slotWidth);
      expect(r1(l.tray.slotHeight)).toBe(row.slotHeight);
      expect(l.tray.scale).toBe(REEF3D_TRAY_SCALE);
      expect(l.board.x - l.arena.x).toBeCloseTo(right(l.arena) - right(l.board), 9);
    },
  );
});

describe("Table 3: all 11 sideways phone, iPad, web and desktop rows", () => {
  it.each(REEF3D_SIDEWAYS_ROWS.map((row) => [row.name, row] as const))(
    "%s matches every column of the spec table",
    (_, row) => {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", true, 12);

      expect(l.orientation).toBe("sideways");
      expect(l.fallback).toBe(false);
      expect(l.rightColumn).not.toBeNull();
      expect(r1(l.space)).toBe(row.c);
      expect(r1(l.board.width)).toBe(row.board);
      expect(r1(l.board.height)).toBe(row.board);
      expect(r1(l.board.x)).toBe(row.boardLeft);
      expect(r1(right(l.board))).toBe(row.boardRight);
      expect(r1(l.board.y)).toBe(row.boardTop);
      expect(r1(bottom(l.board))).toBe(row.boardBottom);
      expect(r1(l.lift)).toBe(row.lift);
      expect(r1(l.rightColumn!.width)).toBe(row.rightColWidth);
      expect(r1(l.band.rect.y)).toBe(row.bandTop);
      expect(r1(bottom(l.band.rect))).toBe(row.bandBottom);
      expect(r1(l.tray.slotWidth)).toBe(row.slotWidth);
      expect(r1(l.tray.slotHeight)).toBe(row.slotHeight);
      expect(r1(l.tray.rect.y)).toBe(row.trayTop);
      expect(r1(bottom(l.tray.rect))).toBe(row.trayBottom);
      expect(r1(l.bottomRowFingerY)).toBe(row.bottomRowFinger);
      expect(l.tray.scale, "tray scale").toBeCloseTo(row.trayScale, 9);

      // Board 16 pt from arena left, right column 24 pt right of board and 16 pt from arena right.
      expect(l.board.x - l.arena.x).toBeCloseTo(16, 9);
      expect(l.rightColumn!.x - right(l.board)).toBeCloseTo(24, 9);
      expect(right(l.arena) - right(l.rightColumn!)).toBeCloseTo(16, 9);
    },
  );
});

describe("Sideways phones: the bigger tray (lead decision, 28 Dec, amending the sideways rows)", () => {
  const phones = REEF3D_SIDEWAYS_ROWS.filter((row) => row.trayScale > REEF3D_TRAY_SCALE);
  it("covers every phone held sideways and the web's 844×390, and nothing 744 pt tall or more", () => {
    expect(phones.map((row) => row.name)).toEqual(["Web 844×390", "Phone sideways 568×320", "Phone sideways 667×375", "Phone sideways 844×390", "Phone sideways 932×430"]);
  });

  it.each(phones.map((row) => [row.name, row] as const))("%s: every coral sits at 0.7 of a space inside its slot with 8 pt on every side", (_, row) => {
    for (const text of REEF3D_TEXT_SIZES) {
      const l = reef3DLayout(row.width, row.height, row.insets, text, "free", true, 999);
      expect(l.orientation).toBe("sideways");
      for (const coral of CORALS) {
        for (let slot = 0; slot < 3; slot++) {
          const r = reef3DTrayCoralRect(l, slot, coral), s = l.tray.slots[slot]!, tag = `${row.name} ${text}× ${coral.id} slot ${slot}`;
          expect(r.width, tag).toBeCloseTo(coral.cols * 0.7 * l.space, 9);
          expect(r.height, tag).toBeCloseTo(coral.rows * 0.7 * l.space, 9);
          expect(r.x - s.x, `${tag} left`).toBeGreaterThanOrEqual(8 - 1e-9);
          expect(right(s) - right(r), `${tag} right`).toBeGreaterThanOrEqual(8 - 1e-9);
          expect(r.y - s.y, `${tag} top`).toBeGreaterThanOrEqual(8 - 1e-9);
          expect(bottom(s) - bottom(r), `${tag} bottom`).toBeGreaterThanOrEqual(8 - 1e-9);
        }
      }
      // Never over the board or the band (and the 12 pt gap above the tray stays), the bottom row still reachable.
      expect(overlapArea(l.board, l.tray.rect)).toBe(0);
      expect(l.tray.rect.y - bottom(l.band.rect)).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(l.band.rect.height).toBe(REEF3D_BAND_MAX);
      expect(l.bottomRowFingerY).toBeLessThanOrEqual(row.height - row.insets.bottom - 12 + 1e-9);
    }
  });

  it.each(phones.map((row) => [row.name, row] as const))("%s: a drag from the bigger tray lifts to full size the lift above the finger, keeps the grabbed column and lands where it is drawn", (_, row) => {
    const l = reef3DLayout(row.width, row.height, row.insets, 1, "free", false, 0);
    const round = { ...createReef3D("endless", 5, false), board: Array<number>(64).fill(0), pieces: [{ shape: 7, value: 1, color: 0, source: "dealt" as const }, { shape: 12, value: 1, color: 1, source: "dealt" as const }, { shape: 0, value: 1, color: 2, source: "dealt" as const }] };
    for (const [slot, rowTo, colTo] of [[0, 7, 4], [1, 5, 6], [2, 0, 7]] as const) {
      const coral = CORALS[round.pieces[slot]!.shape]!, rest = reef3DTrayCoralRect(l, slot, coral);
      // Touch the coral's last column: that column stays over the finger all the way.
      const down = { x: rest.x + rest.width - 0.25 * 0.7 * l.space, y: rest.y + rest.height / 2 };
      let g = reduceReef3DGesture(createReef3DGestureState(), l, round, { kind: "down", fingerId: 1, ...down });
      expect(g.outcome).toBe("picked");
      const pose = g.state.drag!.pose;
      expect(pose.rect.width).toBeCloseTo(coral.cols * l.space, 9);
      expect(down.y - pose.bottomY).toBeCloseTo(l.lift, 9);
      expect((down.x - pose.rect.x) / l.space).toBeGreaterThan(coral.cols - 1);
      const grab = g.state.drag!.grabOffsetX;
      const at = { x: l.board.x + colTo * l.space + grab, y: l.board.y + (rowTo + coral.rows) * l.space + l.lift };
      g = reduceReef3DGesture(g.state, l, round, { kind: "move", fingerId: 1, ...at });
      expect(g.state.drag!.landing, `${row.name} slot ${slot}`).toMatchObject({ row: rowTo, col: colTo });
      g = reduceReef3DGesture(g.state, l, round, { kind: "up", fingerId: 1, ...at });
      expect(g.outcome).toBe("placed");
      expect(g.engineInput).toMatchObject({ type: "place", slot });
      expect(Math.round((g.engineInput as { row: number }).row)).toBe(rowTo);
      expect(Math.round((g.engineInput as { col: number }).col)).toBe(colTo);
    }
  });
});

describe("Choosing the layout: Every window table (all 21 rows) and exact tie-break boundaries", () => {
  it.each(REEF3D_EVERY_WINDOW_ROWS.map((row) => [row.name, row] as const))(
    "%s computes both candidates, limits and chosen orientation",
    (_, row) => {
      const l = reef3DLayout(row.width, row.height, row.insets, 1, "world", false, 0);

      expect(l.orientation).toBe(row.plays);
      expect(l.candidates.upright.passed).toBe(true);
      expect(r1(l.candidates.upright.space)).toBe(row.uprightC);
      expect(l.candidates.upright.limit).toBe(row.uprightLimit);

      if (row.sidewaysC === null) {
        expect(l.candidates.sideways.passed).toBe(false);
        expect(l.candidates.sideways.checks.hasPositiveSpace).toBe(false);
      } else {
        expect(l.candidates.sideways.passed).toBe(true);
        expect(r1(l.candidates.sideways.space)).toBe(row.sidewaysC);
        expect(l.candidates.sideways.limit).toBe(row.sidewaysLimit);
      }
    },
  );

  it("picks upright on an exact tie in space c, and switches cleanly 1 pt either side", () => {
    const none = { top: 0, bottom: 0, left: 0, right: 0 };

    // Witness 1 (column-6c tie): at 896×748, upright height limit = (748-154)*10/99 = 60,
    // sideways 6c limit = (896-56)/14 = 60. Exact tie -> upright wins.
    const tie60 = reef3DLayout(896, 748, none, 1, "world", false, 0);
    expect(tie60.candidates.upright.passed).toBe(true);
    expect(tie60.candidates.sideways.passed).toBe(true);
    expect(tie60.candidates.upright.space).toBe(60);
    expect(tie60.candidates.sideways.space).toBe(60);
    expect(tie60.orientation).toBe("upright");

    // 1 pt wider or 1 pt shorter -> sideways wins strictly.
    expect(reef3DLayout(897, 748, none, 1, "world", false, 0).orientation).toBe("sideways");
    expect(reef3DLayout(896, 747, none, 1, "world", false, 0).orientation).toBe("sideways");

    // 1 pt narrower or 1 pt taller -> upright wins strictly.
    expect(reef3DLayout(895, 748, none, 1, "world", false, 0).orientation).toBe("upright");
    expect(reef3DLayout(896, 749, none, 1, "world", false, 0).orientation).toBe("upright");

    // Witness 2 (column-320 tie): at 776×649, upright = (649-154)*10/99 = 50,
    // sideways = (776-376)/8 = 50. Exact tie -> upright wins.
    const tie50 = reef3DLayout(776, 649, none, 1, "world", false, 0);
    expect(tie50.candidates.upright.space).toBe(50);
    expect(tie50.candidates.sideways.space).toBe(50);
    expect(tie50.orientation).toBe("upright");
    expect(reef3DLayout(777, 649, none, 1, "world", false, 0).orientation).toBe("sideways");
    expect(reef3DLayout(776, 648, none, 1, "world", false, 0).orientation).toBe("sideways");
    expect(reef3DLayout(775, 649, none, 1, "world", false, 0).orientation).toBe("upright");
    expect(reef3DLayout(776, 650, none, 1, "world", false, 0).orientation).toBe("upright");
  });

  it("falls back to upright with tray scale >= 0.30 c when neither candidate passes", () => {
    const none = { top: 0, bottom: 0, left: 0, right: 0 };
    // Arena width 280 < 292 -> score line fails at 1× in upright, and sideways has negative space.
    const narrow = reef3DLayout(280, 568, none, 1, "world", false, 0);
    expect(narrow.candidates.upright.passed).toBe(false);
    expect(narrow.candidates.upright.checks.scoreLineFitsAtOne).toBe(false);
    expect(narrow.candidates.sideways.passed).toBe(false);
    expect(narrow.orientation).toBe("upright");
    expect(narrow.fallback).toBe(true);
    // Board spaces never shrink below the upright formula.
    expect(narrow.space).toBeCloseTo((0.89 * 280) / 8, 9);
    expect(narrow.tray.scale).toBeGreaterThanOrEqual(REEF3D_TRAY_SCALE_MIN);
    expect(narrow.tray.scale).toBeLessThanOrEqual(REEF3D_TRAY_SCALE);

    // Boundary: 292 pt arena width passes at 1×; 291 pt falls back.
    expect(reef3DLayout(292, 568, none, 1, "world", false, 0).fallback).toBe(false);
    expect(reef3DLayout(291, 568, none, 1, "world", false, 0).fallback).toBe(true);
  });

  it("throws RangeError on impossible non-positive windows", () => {
    const none = { top: 0, bottom: 0, left: 0, right: 0 };
    expect(() => reef3DLayout(0, 568, none, 1, "world", false, 0)).toThrow(RangeError);
    expect(() => reef3DLayout(320, 48, none, 1, "world", false, 0)).toThrow(RangeError);
    expect(() => reef3DLayout(320, 120, none, 1, "world", false, 0)).toThrow(RangeError);
  });
});

describe("Score-line budget (roundHeaderFit.ts advances, MARGIN = 0.95, 128 pt fixed)", () => {
  it("matches every cell of the spec's score-line table", () => {
    const worldCap320 = reef3DScoreLineBudget(296, 1.3, "15/15", "99,999,999");
    expect(r1(worldCap320.widthAtOne)).toBe(267.6);
    expect(r1(worldCap320.widthAtMax)).toBe(309.5);
    expect(worldCap320.multiplier).toBe(1.2);
    expect(r1(worldCap320.width)).toBe(295.5);
    expect(worldCap320.fits).toBe(true);
    expect(worldCap320.lineHeight).toBeLessThanOrEqual(REEF3D_SCORE_LINE_HEIGHT);

    const worldCap390 = reef3DScoreLineBudget(366, 1.3, "15/15", "99,999,999");
    expect(r1(worldCap390.widthAtOne)).toBe(267.6);
    expect(r1(worldCap390.widthAtMax)).toBe(309.5);
    expect(worldCap390.multiplier).toBe(1.3);
    expect(worldCap390.lineHeight).toBe(27);

    const freeCap320 = reef3DScoreLineBudget(296, 1.3, "9,999", "99,999,999");
    expect(r1(freeCap320.widthAtOne)).toBe(254.0);
    expect(r1(freeCap320.widthAtMax)).toBe(291.8);
    expect(freeCap320.multiplier).toBe(1.3);

    const longWorld320 = reef3DScoreLineBudget(296, 1.3, "15/15", "999,999");
    expect(r1(longWorld320.widthAtOne)).toBe(244.5);
    expect(r1(longWorld320.widthAtMax)).toBe(279.5);
    expect(longWorld320.multiplier).toBe(1.3);

    // Fixed icons + gaps + five hearts is 128 pt.
    expect(REEF3D_SCORE_LINE_FIXED).toBe(128);
    expect(REEF3D_SCORE_LINE_HEIGHT).toBe(28);
    expect(REEF3D_SCORE_LINE_INSET).toBe(12);
  });

  it("steps down to exactly 1.29× for seven-digit and 1.20× for eight-digit world scores at 296 pt room", () => {
    // Both 320×568 upright and 568×320 sideways have exactly 296 pt score-line room (320 - 24).
    const twoRooms = [
      {
        label: "Smallest phone 320×568 upright",
        width: 320,
        height: 568,
        insets: { top: 20, bottom: 0, left: 0, right: 0 },
      },
      {
        label: "Phone sideways 568×320",
        width: 568,
        height: 320,
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
      },
    ];

    for (const w of twoRooms) {
      const seven = reef3DLayout(w.width, w.height, w.insets, 2.0, "world", true, 12, {
        goalText: "15/15",
        scoreText: "9,999,999",
      });
      expect(seven.band.scoreLine.room, w.label).toBe(296);
      expect(r1(seven.band.scoreLine.widthAtMax), w.label).toBe(297.1);
      expect(seven.band.scoreLine.multiplier, w.label).toBe(1.29);
      expect(seven.band.scoreLine.width, w.label).toBeLessThanOrEqual(296);
      expect(seven.band.scoreLine.fits, w.label).toBe(true);
      expect(seven.band.scoreLine.lineHeight, w.label).toBeLessThanOrEqual(28);

      const eight = reef3DLayout(w.width, w.height, w.insets, 2.0, "world", true, 12, {
        goalText: "15/15",
        scoreText: "99,999,999",
      });
      expect(eight.band.scoreLine.room, w.label).toBe(296);
      expect(eight.band.scoreLine.multiplier, w.label).toBe(1.2);
      expect(r1(eight.band.scoreLine.width), w.label).toBe(295.5);
      expect(eight.band.scoreLine.width, w.label).toBeLessThanOrEqual(296);
      expect(eight.band.scoreLine.fits, w.label).toBe(true);
      expect(eight.band.scoreLine.lineHeight, w.label).toBeLessThanOrEqual(28);
    }
  });
});

describe("Lower-band geometry, streak badge and zero overlap across every row at 1× and max text", () => {
  it("matches every streak-badge width in the spec table", () => {
    expect(r1(reef3DStreakBadgeWidth("Streak ×12", 1))).toBe(102.3);
    expect(r1(reef3DStreakBadgeWidth("Streak ×12", 1.3))).toBe(125.8);
    expect(r1(reef3DStreakBadgeWidth("Streak ×999", 1))).toBe(110.5);
    expect(r1(reef3DStreakBadgeWidth("Streak ×999", 1.3))).toBe(136.4);
    expect(r1(reef3DStreakBadgeWidth("×12", 1))).toBe(55.7);
    expect(r1(reef3DStreakBadgeWidth("×12", 1.3))).toBe(65.3);
    expect(r1(reef3DStreakBadgeWidth("×999", 1))).toBe(64.0);
    expect(r1(reef3DStreakBadgeWidth("×999", 1.3))).toBe(75.9);
  });

  it("chooses 'Streak ×N' where it fits and '×N' otherwise, holds at ×999, and omits badge in Make Ten", () => {
    // 320×568 Free Play + Helper: room 296, badgeRoom = 80 -> uses short "×N" even at 1×.
    const smallFree12 = reef3DLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, 1.3, "free", true, 12);
    expect(smallFree12.band.lower.badgeRoom).toBe(80);
    expect(smallFree12.band.lower.streakBadge?.label).toBe("×12");
    expect(smallFree12.band.lower.streakBadge?.form).toBe("short");
    expect(smallFree12.band.lower.streakBadge?.accessibilityLabel).toBe("streak 12");

    // 320×568 World + Helper (no Finish): badgeRoom = 132 -> "Streak ×12" (125.8) fits at 1.3×,
    // while "Streak ×999" (136.4) switches to "×999" at 1.3× and fits full at 1× (110.5).
    const smallWorld12 = reef3DLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, 1.3, "world", true, 12);
    expect(smallWorld12.band.lower.badgeRoom).toBe(132);
    expect(smallWorld12.band.lower.streakBadge?.label).toBe("Streak ×12");

    const smallWorld999Max = reef3DLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, 1.3, "world", true, 1500);
    expect(smallWorld999Max.band.lower.streakBadge?.count).toBe(999);
    expect(smallWorld999Max.band.lower.streakBadge?.label).toBe("×999");
    expect(smallWorld999Max.band.lower.streakBadge?.accessibilityLabel).toBe("streak 999");

    const smallWorld999One = reef3DLayout(320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, 1, "world", true, 1500);
    expect(smallWorld999One.band.lower.streakBadge?.label).toBe("Streak ×999");

    // 390×844 Free Play + Helper: room 366, badgeRoom = 150 -> "Streak ×999" (136.4) fits at 1.3×.
    const stdFree999 = reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 2.0, "free", true, 999);
    expect(stdFree999.band.lower.badgeRoom).toBe(150);
    expect(stdFree999.band.lower.streakBadge?.label).toBe("Streak ×999");

    // Streak < 2 shows no badge; Make Ten never shows a badge.
    expect(reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "world", true, 1).band.lower.streakBadge).toBeNull();
    expect(reef3DLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, 1, "make-ten", true, 12).band.lower.streakBadge).toBeNull();
  });

  it("keeps every control, character, badge, board and tray inside the safe arena with zero overlap on every row at 1× and max text", () => {
    const modes: readonly Reef3DLayoutMode[] = ["world", "free", "make-ten"];

    for (const row of REEF3D_EVERY_WINDOW_ROWS) {
      for (const text of REEF3D_TEXT_SIZES) {
        for (const mode of modes) {
          for (const helper of [false, true]) {
            const l = reef3DLayout(row.width, row.height, row.insets, text, mode, helper, 999);
            const tag = `${row.name} ${text}× ${mode} helper=${helper}`;

            // Fixed 48 pt controls bar at every text size.
            expect(l.bar.height, tag).toBe(48);
            expect(l.overlayTop, tag).toBe(48);

            const extra = l.band.lower.rect.y - bottom(l.band.scoreLineRect);
            expect(l.band.rect.height, tag).toBeGreaterThanOrEqual(REEF3D_BAND_MIN + extra - 1e-6);
            expect(l.band.rect.height, tag).toBeLessThanOrEqual(REEF3D_BAND_MAX + extra + 1e-6);

            // Score line fits with zero wrap inside 28 pt band top.
            expect(l.band.scoreLine.fits, tag).toBe(true);
            expect(l.band.scoreLine.lineHeight, tag).toBeLessThanOrEqual(28);
            expectInside(l.band.scoreLineRect, l.band.rect, `${tag} scoreLine`);

            // All major regions strictly inside safe-area arena and non-overlapping.
            expectInside(l.bar, l.arena, `${tag} bar`);
            expectInside(l.band.rect, l.arena, `${tag} band`);
            expectInside(l.board, l.arena, `${tag} board`);
            expectInside(l.tray.rect, l.arena, `${tag} tray`);
            for (let i = 0; i < l.tray.slots.length; i++) {
              expectInside(l.tray.slots[i], l.tray.rect, `${tag} slot ${i}`);
            }

            expect(overlapArea(l.band.rect, l.board), `${tag} band/board`).toBe(0);
            expect(overlapArea(l.board, l.tray.rect), `${tag} board/tray`).toBe(0);
            expect(overlapArea(l.band.rect, l.tray.rect), `${tag} band/tray`).toBe(0);
            expect(overlapArea(l.bar, l.band.rect), `${tag} bar/band`).toBe(0);
            expect(overlapArea(l.bar, l.board), `${tag} bar/board`).toBe(0);

            // Lower band items: sizes, containment and pairwise zero overlap.
            const { lower } = l.band;
            expectInside(lower.rect, l.band.rect, `${tag} lower`);
            expect(overlapArea(lower.rect, l.band.scoreLineRect), `${tag} lower/scoreLine`).toBe(0);

            const items: Reef3DRect[] = [lower.islander, lower.pip];
            expect(lower.islander.width, tag).toBe(REEF3D_ISLANDER_WIDTH);
            expect(lower.pip.width, tag).toBe(REEF3D_PIP_WIDTH);

            if (helper) {
              expect(lower.showFit, tag).not.toBeNull();
              expect([lower.showFit!.width, lower.showFit!.height], tag).toEqual([
                REEF3D_BUTTON_SIZE,
                REEF3D_BUTTON_SIZE,
              ]);
              items.push(lower.showFit!);
            } else {
              expect(lower.showFit, tag).toBeNull();
            }

            if (mode === "free") {
              expect(lower.finish, tag).not.toBeNull();
              expect([lower.finish!.width, lower.finish!.height], tag).toEqual([
                REEF3D_BUTTON_SIZE,
                REEF3D_BUTTON_SIZE,
              ]);
              items.push(lower.finish!);
            } else {
              expect(lower.finish, tag).toBeNull();
            }

            if (mode === "make-ten") {
              expect(lower.streakBadge, tag).toBeNull();
            } else {
              expect(lower.streakBadge, tag).not.toBeNull();
              expect(lower.streakBadge!.width, tag).toBeLessThanOrEqual(lower.badgeRoom + 1e-6);
              items.push(lower.streakBadge!.rect);
            }

            for (const item of items) {
              expectInside(item, lower.rect, `${tag} lower item`);
              expect(overlapArea(item, l.board), `${tag} item/board`).toBe(0);
            }
            for (let i = 0; i < items.length; i++) {
              for (let j = i + 1; j < items.length; j++) {
                expect(overlapArea(items[i], items[j]), `${tag} overlap ${i}/${j}`).toBe(0);
              }
            }
          }
        }
      }
    }
  });
});
