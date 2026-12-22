import { describe, expect, it } from "vitest";
import { HIDDEN_POSE, interpolatePoses } from "../src/arcade/poses";
import { beachPoses } from "../src/arcade/action/poses";
import { arenaTransform } from "../src/arcade/action/arena";
import { createBeach, beachLevels } from "../src/arcade/games/beach-ball/engine";
import { createCargo, cargoLevels, landingRow, pieceCells } from "../src/arcade/games/canoe-cargo/engine";
import { cargoPoses } from "../src/arcade/games/canoe-cargo/poses";
const arena = arenaTransform(360, 600);
describe("art v3 through kit v3 interpolation", () => {
  // Palm Patrol's 2D poses are retired (PP1.17); the shared interpolation rules they showed are checked on plain poses.
  it("keeps authored frame indices discrete while moving at half steps", () => {
    const a = [{ x: 40, y: 300, frame: 0 }], b = [{ x: 50, y: 300, frame: 1 }];
    const mid = interpolatePoses(a, b, .5);
    expect(mid[0].frame).toBe(b[0].frame); expect(mid[0].x).toBe(a[0].x + 5);
    for (const alpha of [0, .1, .5, .9, 1]) for (const p of interpolatePoses(a, b, alpha)) if (p.frame !== undefined) expect(Number.isInteger(p.frame)).toBe(true);
  });
  it("snaps a recycled slot and its entrance, then interpolates within the same actor", () => {
    const a = [{ x: 40, y: 300, identity: 1 }], b = [{ x: 60, y: 120, identity: 2 }], c = [{ x: 60, y: 140, identity: 2 }];
    expect(interpolatePoses(a, b, .5)[0]).toBe(b[0]);
    expect(interpolatePoses(b, c, .5)[0].y).toBeCloseTo((b[0].y + c[0].y) / 2);
  });
  it("preserves all 72 Beach slots, snaps wall sparks and interpolates moving balls/trails", () => {
    const s = createBeach(beachLevels[0], 42);
    s.balls = s.balls.map(b => ({ ...b, wait: 0, vx: 350, vy: 100 }));
    const t = { ...s, time: .05, balls: s.balls.map(b => ({ ...b, x: b.x + 6 })) };
    const a = beachPoses(s, arena, false, [{ x: 12, y: 200, at: 0 }]);
    const b = beachPoses(t, arena, false, [{ x: 348, y: 220, at: .04 }]);
    const mid = interpolatePoses(a, b, .5);
    expect(b).toHaveLength(72); expect(mid[66]).toBe(b[66]); expect(mid[66].snap).toBe(true);
    expect(mid[0].x).toBeCloseTo((a[0].x + b[0].x) / 2);
    expect(mid[68].x).toBeCloseTo((a[68].x + b[68].x) / 2);
    expect(b[70]).toBe(HIDDEN_POSE);
    expect(beachPoses(s, arena, true, [])[68]).toBe(HIDDEN_POSE);
    const served = beachPoses({ ...t, points: [1, 0] }, arena, false, []);
    expect(interpolatePoses(b, served, .5)[0]).toBe(served[0]);
  });
});
it("matches Cargo's new outline slots while interpolating the active bundle only", () => {
  const s = createCargo(cargoLevels[0], 42, false), cell = 20, a = cargoPoses(s, cell), b = cargoPoses({ ...s, row: s.row + 1 }, cell);
  expect(a).toHaveLength(6);
  for (const [i, [r, c]] of pieceCells(s.piece).entries()) expect(a[i]).toMatchObject({ x: (s.col + c) * cell, y: (s.row + r) * cell });
  expect(a[4]).toMatchObject({ x: s.col * cell, y: s.row * cell });
  expect(a[5]).toMatchObject({ x: s.col * cell, y: landingRow(s) * cell, snap: true });
  expect(interpolatePoses(a, b, .5)[4].y).toBe(a[4].y + cell / 2);
  expect(interpolatePoses(a, b, .5)[5]).toBe(b[5]);
});
