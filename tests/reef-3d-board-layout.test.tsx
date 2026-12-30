/**
 * RB1.12 (issue #586): the rendered score-line and band layout view test (spec "Screen layout", "The score line",
 * "The streak badge", "Choosing the layout", "Touch targets"; Testing Decisions, "View seam").
 *
 * The board is rendered for every row of every layout table (the "Every window" table holds them all: phones upright
 * and sideways, the iPad upright, sideways and both Split View sizes, and the web windows) at 1× and at the largest
 * text size, with five hearts (Helper on), each case's widest score and the streak badge showing. It measures what
 * the board draws: the frame it hands the lagoon stage (board, band and tray) and the views it lays over it (the
 * score line's goal, score and hearts, the badge and the two buttons), and checks that nothing overlaps into the
 * board, that the buttons are 44 × 44 pt, that the bottom row is reachable, and the exact score-line step-downs.
 */
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefSceneFrame } from "../src/arcade/games/reef-builder/three/frame";
import type { Reef3DRuntime } from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLiftOffset, reef3DTextWidthWithMargin, type Reef3DRect } from "../src/arcade/games/reef-builder/play/layout";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { frameReachPt, frameTopY } from "../src/arcade/games/reef-builder/three/frameReach";
import { REEF3D_EVERY_WINDOW_ROWS } from "./helpers/reef-3d-windows";

const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  frames: [] as unknown[],
  fontScale: 1,
  patch: null as null | ((rt: Reef3DRuntime) => Reef3DRuntime),
}));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "ios" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: hoisted.fontScale }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { hoisted.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { update(f: unknown) { hoisted.frames.push(f); } render() {} dispose() {} },
}));
// Each case's round: the widest goal and score, a streak and five hearts.
vi.mock("../src/arcade/games/reef-builder/play/engine3d", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/arcade/games/reef-builder/play/engine3d")>();
  return { ...actual, createReef3DRuntime: (...a: Parameters<typeof actual.createReef3DRuntime>) => { const rt = actual.createReef3DRuntime(...a); return hoisted.patch ? hoisted.patch(rt) : rt; } };
});

/** The spec's widest cases (five hearts, Helper on). */
const CASES = [
  { name: "a world at the score cap", level: "w1-8", target: 15, lines: 15, score: 99_999_999, goal: "15/15", scoreText: "99,999,999" },
  { name: "a world at seven digits", level: "w1-8", target: 15, lines: 15, score: 9_999_999, goal: "15/15", scoreText: "9,999,999" },
  { name: "Free Play at the cap", level: "endless", target: null, lines: 9_999, score: 99_999_999, goal: "9,999", scoreText: "99,999,999" },
] as const;
/** The default text size, and the largest the system offers (well past the score line's 1.3× cap). */
const TEXT_SIZES = [1, 3.12] as const;
/** Rows whose score line has 296 pt of room: the 320 pt-wide phone upright, and the 568 × 320 phone held sideways. */
const ROOM_296 = new Set(["Smallest phone 320×568", "Phone sideways 568×320"]);

/** The score line's multiplier the spec gives for each row, case and text size. */
function expectedScale(row: string, caseName: string, textScale: number): number {
  if (textScale <= 1) return 1;
  if (!ROOM_296.has(row)) return 1.3;
  if (caseName === "a world at the score cap") return 1.2;
  if (caseName === "a world at seven digits") return 1.29;
  return 1.3;
}

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => { hoisted.gl = null; hoisted.frames = []; vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; hoisted.patch = null; vi.unstubAllGlobals(); });

const host = (id: string) => root!.root.findAll((n) => typeof n.type === "string" && n.props.testID === id);
const rectOf = (n: ReactTestInstance): Reef3DRect => { const s = n.props.style as { left: number; top: number; width: number; height: number }; return { x: s.left, y: s.top, width: s.width, height: s.height }; };
const overlaps = (a: Reef3DRect, b: Reef3DRect) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height - 1e-6 && b.y < a.y + a.height - 1e-6;
const inside = (a: Reef3DRect, b: Reef3DRect) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.width <= b.x + b.width + 1e-6 && a.y + a.height <= b.y + b.height + 1e-6;

async function render(row: (typeof REEF3D_EVERY_WINDOW_ROWS)[number], c: (typeof CASES)[number], textScale: number) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const { SafeAreaInsetsContext } = await import("react-native-safe-area-context");
  hoisted.fontScale = textScale;
  hoisted.patch = (rt) => ({ ...rt, round: { ...rt.round, rules: { ...rt.round.rules, target: c.target }, lines: c.lines, score: c.score, streak: 12 } });
  const level = c.level === "endless" ? "endless" : reef3DLevel(c.level)!;
  const width = row.width - row.insets.left - row.insets.right, height = row.height - row.insets.top - row.insets.bottom;
  const props = { level, seed: 3, helper: true, active: true, width, height, outfit: "island", onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(), onSay: vi.fn(), debug: false, family: [], scores: [], overlayTop: 48 };
  await act(async () => { root = TestRenderer.create(<SafeAreaInsetsContext.Provider value={row.insets}><ReefBoard3D {...(props as unknown as ReefBoard3DProps)}/></SafeAreaInsetsContext.Provider>); });
  await act(async () => { hoisted.gl!.onFrame({} as never, 0, 0, 1 / 60); });
  return { stage: (hoisted.frames[hoisted.frames.length - 1] as ReefSceneFrame).layout!, width, height };
}

describe("RB1.12 rendered score line and band on every layout row", () => {
  for (const row of REEF3D_EVERY_WINDOW_ROWS) {
    for (const textScale of TEXT_SIZES) {
      it(`${row.name}, text ${textScale === 1 ? "1×" : "largest"}`, async () => {
        for (const c of CASES) {
          const { stage, width, height } = await render(row, c, textScale);
          const label = `${row.name} / ${c.name} / text ${textScale}`;
          // The layout the "Choosing the layout" table names, at its space.
          expect(stage.orientation, label).toBe(row.plays);
          expect(stage.cell, label).toBeCloseTo(row.plays === "upright" ? row.uprightC : row.sidewaysC!, 1);
          const arena = { x: 0, y: 0, width, height };
          const board = stage.board, band = stage.band, tray = stage.tray;
          if (row.width === 1180) {
            expect(stage.trayScale).toBeCloseTo(0.7);
            expect(stage.traySlots).toHaveLength(3);
            expect(stage.traySlots![2].y).toBeGreaterThan(stage.traySlots![0].y);
          }
          const divider = host("reef3d-score-divider");
          expect(divider).toHaveLength(c.level === "endless" ? 1 : 0);
          if (divider.length) expect(inside(rectOf(divider[0]), band), label).toBe(true);
          // The "controls" bar stays 48 pt: nothing of the band above it.
          expect(band.y, label).toBeGreaterThanOrEqual(48 - 1e-6);
          // The band and the tray never overlap into the board; the band ends at the board's top or sits beside it.
          expect(overlaps(band, board), `${label}: band over board`).toBe(false);
          expect(overlaps(tray, board), `${label}: tray over board`).toBe(false);
          expect(inside(board, arena) && inside(band, arena) && inside(tray, arena), `${label}: inside the arena`).toBe(true);
          // Everything the board lays over the stage: in the band, never over the board.
          const parts = ["reef3d-score-line", "reef3d-goal-icon", "reef3d-goal", "reef3d-score", "reef3d-hearts", "reef3d-badge", "reef3d-show-fit", "reef3d-finish"] as const;
          for (const id of parts) {
            const found = host(id);
            if (id === "reef3d-finish" && c.level !== "endless") { expect(found, `${label}: ${id}`).toHaveLength(0); continue; }
            expect(found, `${label}: ${id}`).toHaveLength(1);
            const r = rectOf(found[0]);
            expect(overlaps(r, board), `${label}: ${id} over the board`).toBe(false);
            expect(inside(r, band), `${label}: ${id} inside the band`).toBe(true);
          }
          // The buttons are 44 × 44 pt.
          for (const id of c.level === "endless" ? ["reef3d-show-fit", "reef3d-finish"] : ["reef3d-show-fit"]) {
            const r = rectOf(host(id)[0]);
            expect([r.width, r.height], `${label}: ${id}`).toEqual([44, 44]);
          }
          // The nursery frame (rail, overhang and lashings, ink included) stays below the 48 pt bar, where Back
          // and Pause sit, and never under "Show a fit" or "Finish".
          const reach = frameReachPt(stage);
          const frame = { x: board.x - reach, y: frameTopY(stage), width: board.width + 2 * reach, height: board.height + reach };
          expect(frame.y, `${label}: frame under the bar`).toBeGreaterThanOrEqual(48);
          expect(overlaps(frame, { x: 0, y: 0, width, height: 48 }), `${label}: frame under the bar`).toBe(false);
          for (const id of c.level === "endless" ? ["reef3d-show-fit", "reef3d-finish"] : ["reef3d-show-fit"]) {
            expect(overlaps(frame, rectOf(host(id)[0])), `${label}: frame under ${id}`).toBe(false);
          }
          // Five hearts, each 16 pt.
          expect(host("reef3d-hearts")[0].findAll((n) => (n.type as unknown) === "Svg").map((n) => n.props.width), label).toEqual([16, 16, 16, 16, 16]);
          // The score line: one line, its three groups at least 8 pt apart, inside its 12 pt insets, at the exact step-down.
          const goal = host("reef3d-goal")[0], score = host("reef3d-score")[0], hearts = rectOf(host("reef3d-hearts")[0]);
          const line = rectOf(host("reef3d-score-line")[0]);
          expect(line.height, label).toBe(28);
          const fontSize = (goal.props.style as { fontSize: number }).fontSize;
          expect(fontSize / 15, label).toBeCloseTo(expectedScale(row.name, c.name, textScale), 9);
          expect((score.props.style as { fontSize: number }).fontSize, label).toBe(fontSize);
          expect(goal.props.allowFontScaling, label).toBe(false);
          expect(goal.props.children, label).toBe(c.goal);
          expect(score.props.children, label).toBe(c.scoreText);
          const g = rectOf(goal), s = rectOf(score);
          // The drawn text fits its box (Nunito ExtraBold advances, 0.95 margin) and the line's line height stays inside 28 pt.
          expect(g.width + 1e-6, label).toBeGreaterThanOrEqual(reef3DTextWidthWithMargin(c.goal, fontSize));
          expect(s.width + 1e-6, label).toBeGreaterThanOrEqual(reef3DTextWidthWithMargin(c.scoreText, fontSize));
          expect(g.height, label).toBeLessThanOrEqual(28);
          expect(s.x - (g.x + g.width), label).toBeCloseTo(8, 9);
          expect(hearts.x - (s.x + s.width), `${label}: score to hearts`).toBeGreaterThanOrEqual(8 - 1e-6);
          expect(line.x - band.x, label).toBeCloseTo(12, 9);
          expect(band.x + band.width - (line.x + line.width), label).toBeCloseTo(12, 9);
          // The streak badge shows, in full where it fits its room, else short, and fits the room it is given.
          const badge = host("reef3d-badge")[0], text = host("reef3d-badge-text")[0];
          const badgeText = text.props.children as string;
          expect(["Streak ×12", "×12"], label).toContain(badgeText);
          const b = rectOf(badge), w = 24 + reef3DTextWidthWithMargin(badgeText, (text.props.style as { fontSize: number }).fontSize);
          expect(b.width + 1e-6, `${label}: badge fits`).toBeGreaterThanOrEqual(w);
          expect(badge.props.accessibilityLabel, label).toBe("streak 12");
          // A 320 pt band with both buttons (Free Play with Helper) shows "×12"; a world there, and 390 pt and up, show "Streak ×12".
          if (band.width <= 320 + 1e-6 && c.level === "endless") expect(badgeText, label).toBe("×12");
          if (c.level !== "endless" || band.width >= 390) expect(badgeText, label).toBe("Streak ×12");
          // The bottom row is reachable: the finger that lands a one-row coral there is on the screen, above its bottom safe area.
          expect(board.y + board.height + reef3DLiftOffset(row.height), `${label}: bottom row`).toBeLessThanOrEqual(height + 1e-6);
          await act(async () => { root!.unmount(); });
          root = undefined;
        }
      });
    }
  }
});
