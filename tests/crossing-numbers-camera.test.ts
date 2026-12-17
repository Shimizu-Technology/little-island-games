/** Number Lagoon's counting camera (`COUNTING_CAMERA`): every sign whole and clear, from every square, on every screen. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import { createCrossing } from "../src/arcade/games/crab-crossing/crossing/engine";
import { crossingLevel, crossingSeed } from "../src/arcade/games/crab-crossing/crossing/levels";
import { CrossingStage } from "../src/arcade/games/crab-crossing/play/scene";
import { LANDSCAPE_ROWS, PORTRAIT_ROWS, projectGridPoint, ROW_PITCH_VERT } from "../src/arcade/games/crab-crossing/three/camera";
import { answer, islanderRect, rightStone, screenRects, tap, ticks, walk, type ScreenRect } from "./helpers/lagoon";

vi.mock("react-native-svg", () => ({ default: "svg", G: "g", Path: "path", Circle: "circle" }));
afterEach(() => vi.restoreAllMocks());

const SIZES = [[375, 667], [390, 844], [844, 390], [768, 1024], [1024, 768], [1133, 744]] as const;
const level = crossingLevel("learn-3")!;
/** The title bar over the board (ArcadeScreen's `headerHeight` before it is measured). */
const HEADER = 62;
/**
 * The HUD and the arrows as a browser lays out Board.tsx and LearningHud.tsx, at their widest (the
 * longest level name, with as many numbers as the strip shows). On its side, the strip sits beside the count.
 */
function covers(width: number, height: number): Record<string, ScreenRect> {
  const top = HEADER + 8,
    beside = width > height,
    strip = beside ? top : top + 42,
    bar = strip + (beside ? 42 : 40);
  return {
    header: { left: 0, top: 0, right: width, bottom: HEADER },
    count: { left: 10, top, right: 128, bottom: top + 36 },
    pattern: { left: beside ? 136 : 10, top: strip, right: beside ? 549 : width >= 430 ? 422 : 330, bottom: strip + 34 },
    bar: { left: 14, top: bar, right: width - 14, bottom: bar + 6 },
    "forward arrow": { left: width - 110, top: height - 112, right: width - 62, bottom: height - 64 },
    "other arrows": { left: width - 162, top: height - 60, right: width - 10, bottom: height - 12 },
  };
}
const meets = (a: ScreenRect, b: ScreenRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe("the counting camera", () => {
  it("keeps every sign whole, clear of the header, the HUD and the arrows, from all nine squares at all six sizes", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad: string[] = [];
    let seen = 0;
    for (const [width, height] of SIZES) {
      const covered = covers(width, height);
      for (const helper of [false, true]) {
        // The first row, one in the middle and the last.
        for (const done of [0, 4, 8]) {
          let s = walk(answer(createCrossing(level, 33, helper), done), 0);
          const stage = new CrossingStage(s, "learn", defaultLook, null, "island");
          for (let col = 0; col < 9; col++) {
            s = walk(s, col);
            for (let i = 0; i < 12; i++) stage.update({ state: s, held: false, idle: 0 }, 0.25, width, height, false);
            const where = `${width}x${height}, stone ${done + 1}, column ${col}${helper ? ", Helper" : ""}`,
              rects = ["sign", "helperSign", "beacon"].flatMap((name) => screenRects(stage, name, width, height));
            expect(rects).toHaveLength(helper ? 4 : 3);
            for (const r of rects) {
              seen++;
              if (r.left < 0 || r.top < 0 || r.right > width || r.bottom > height) bad.push(`${where}: cut`);
              for (const [name, cover] of Object.entries(covered)) if (meets(r, cover)) bad.push(`${where}: under the ${name}`);
            }
            // The Islander stays on screen too, with their feet clear of the arrows.
            const { screenX, screenY } = projectGridPoint(stage.world.cameraState, s.row, s.x, width, height, 0, undefined, true),
              x = screenX * width,
              y = screenY * height;
            expect(x, where).toBeGreaterThan(0.02 * width);
            expect(x, where).toBeLessThan(0.98 * width);
            for (const [name, cover] of Object.entries(covered)) expect(meets({ left: x, right: x, top: y, bottom: y }, cover), `${where}: feet under the ${name}`).toBe(false);
          }
          stage.dispose();
        }
      }
    }
    expect(bad).toEqual([]);
    expect(seen).toBe(6 * 3 * 9 * 7);
    // More rows show on a tall phone: no pool of pieces runs out.
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps the whole Islander on screen at every walkway square: standing, crouched and as they arrive, in the widest looks", () => {
    const bad = new Set<string>();
    for (const look of [defaultLook, { ...defaultLook, hairStyle: "afro-puffs" }, { ...defaultLook, hat: "sunhat" }] as const)
      for (const [width, height] of SIZES) {
        const covered = covers(width, height);
        let s = walk(answer(createCrossing(level, 33), 3), 0);
        const stage = new CrossingStage(s, "learn", look, null, "island"),
          check = (what: string) => {
            const r = islanderRect(stage, width, height);
            if (r.left < 0 || r.right > width) bad.add(`${width}x${height}, ${look.hairStyle}, ${look.hat}, column ${s.x}: ${what}, ${Math.max(-r.left, r.right - width).toFixed(1)} px cut`);
            // Mid-hop the Islander may pass behind a see-through arrow; they never stand behind one.
            if (what !== "hopping") for (const name of ["forward arrow", "other arrows"]) if (meets(r, covered[name])) bad.add(`${width}x${height}, column ${s.x}: ${what}, under the ${name}`);
          };
        for (const way of [...Array(8).fill("right"), ...Array(8).fill("left")] as ("left" | "right")[]) {
          for (const held of [false, true]) {
            for (let i = 0; i < 12; i++) stage.update({ state: s, held, idle: 0 }, 0.25, width, height, false);
            check(held ? "crouched" : "standing");
          }
          // The hop to the next square as it is drawn, 60 times a second.
          s = tap(s, way);
          for (let i = 0; i < 30; i++) {
            s = ticks(s, 4);
            stage.update({ state: s, held: false, idle: 0 }, 1 / 60, width, height, false);
            check("hopping");
          }
        }
        stage.dispose();
      }
    expect([...bad]).toEqual([]);
  });

  it("keeps Helper’s arrow clear of the HUD wherever the right stone is and however high it bobs, and shows it from the sand only", () => {
    const bad = new Set<string>(),
      seen = new Set<number>();
    for (const [width, height] of SIZES) {
      const covered = covers(width, height);
      for (let done = 0; done < 9; done++) {
        let s = walk(answer(createCrossing(level, 33, true), done), 4);
        const stage = new CrossingStage(s, "learn", defaultLook, null, "island"),
          col = rightStone(s).col,
          check = (where: string) => {
            for (let i = 0; i < 16; i++) {
              stage.update({ state: s, held: false, idle: 0 }, 0.08, width, height, false);
              for (const r of screenRects(stage, "beacon", width, height))
                for (const [name, cover] of Object.entries(covered)) if (meets(r, cover)) bad.add(`${width}x${height}, ${where}, stone in column ${col}: under the ${name}`);
            }
          };
        seen.add(col);
        for (let i = 0; i < 12; i++) stage.update({ state: s, held: false, idle: 0 }, 0.25, width, height, false);
        check("on the sand");
        expect(screenRects(stage, "beacon", width, height)).toHaveLength(1);
        if (done < 8) {
          s = ticks(tap(walk(s, col), "up"), 60);
          expect(s.hop).toBeNull();
          check("on the stone");
          expect(screenRects(stage, "beacon", width, height)).toHaveLength(0);
        }
        stage.dispose();
      }
    }
    expect([...bad]).toEqual([]);
    expect([...seen].sort()).toEqual([2, 4, 6]);
  });

  it("holds still while the Islander walks the middle of the sand, and moves only near its ends", () => {
    for (const [width, height] of SIZES) {
      let s = walk(createCrossing(level, 33), 0);
      const stage = new CrossingStage(s, "learn", defaultLook, null, "island"),
        xs: number[] = [];
      for (let col = 0; col < 9; col++) {
        s = walk(s, col);
        for (let i = 0; i < 12; i++) stage.update({ state: s, held: false, idle: 0 }, 0.25, width, height, false);
        xs.push(stage.world.camera.position.x);
      }
      for (const x of xs.slice(2, 7)) expect(x, `${width}x${height}`).toBeCloseTo(xs[4], 4);
      stage.dispose();
    }
  });

  it("leaves the crossing levels and Endless on their own camera", () => {
    for (const id of ["w1-1", "endless"] as const) {
      const on = id === "endless" ? id : crossingLevel(id)!,
        s = createCrossing(on, crossingSeed(on, 0)),
        stage = new CrossingStage(s, "w1", defaultLook, null, "island");
      for (const [width, height] of SIZES) {
        stage.update({ state: s, held: false, idle: 0 }, 1 / 60, width, height, false);
        const { top, bottom } = stage.world.camera;
        expect((top - bottom) / ROW_PITCH_VERT).toBeCloseTo(width > height ? LANDSCAPE_ROWS : PORTRAIT_ROWS, 6);
      }
      stage.dispose();
    }
  });
});
