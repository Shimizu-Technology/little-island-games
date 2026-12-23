import { describe, expect, it } from "vitest";
import { interpolatePoses } from "../src/arcade/poses";
describe("art v3 through kit v3 interpolation", () => {
  // Palm Patrol's 2D poses were retired in PP1.17 and Beach Ball's in BB1.25; the shared interpolation rules they showed are checked on plain poses.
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
});
