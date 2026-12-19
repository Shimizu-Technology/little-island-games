import { afterEach, describe, expect, it, vi } from "vitest";

// AR-00 review finding 1: the chain must read the engines' runtime curves, so an easing made only
// inside an engine function still fails the build. These mutations sit at the engine-function boundary.
const mutate = vi.hoisted(() => ({ railStart: false, railPeak: false, palm: false, cargo: false, cargoRamp: false, crossingSlow: false, crossingHelper: false }));
// Rail Parade plays every world in 3D (play/choose.ts), so its runtime curve is the parade's step time.
vi.mock("../src/arcade/games/rail-parade/parade/garden", async original => {
  const m = await original<typeof import("../src/arcade/games/rail-parade/parade/garden")>();
  return {
    ...m,
    stepMsFor: (g: Parameters<typeof m.stepMsFor>[0], collected: number, helper: boolean) => {
      const level = g as { id?: string; target: number | null }, w23 = level.id === "w2-3", peak = level.target !== null && collected >= level.target - 1;
      return m.stepMsFor(g, collected, helper) * (w23 && (mutate.railStart || (mutate.railPeak && peak)) ? 2 : 1);
    },
  };
});
vi.mock("../src/arcade/games/palm-patrol/patrol/engine", async original => {
  const m = await original<typeof import("../src/arcade/games/palm-patrol/patrol/engine")>();
  return { ...m, patrolSwaySpeed: (s: Parameters<typeof m.patrolSwaySpeed>[0]) => m.patrolSwaySpeed(s) * (mutate.palm && s.level === "w2-1" ? 0.5 : 1) };
});
vi.mock("../src/arcade/games/canoe-cargo/cargo/pace", async original => {
  const m = await original<typeof import("../src/arcade/games/canoe-cargo/cargo/pace")>();
  return {
    ...m,
    tideRule: (level: Parameters<typeof m.tideRule>[0], lines: number) => {
      const rule = m.tideRule(level, lines);
      if (rule && mutate.cargoRamp && level === "w5-5" && lines >= 5) return { ...rule, every: rule.every - 1 };
      return rule && mutate.cargo && level === "w4-3" ? { ...rule, every: rule.every + 3 } : rule;
    },
  };
});
vi.mock("../src/arcade/games/crab-crossing/crossing/engine", async original => {
  const m = await original<typeof import("../src/arcade/games/crab-crossing/crossing/engine")>();
  return {
    ...m,
    crossingPace: (s: Parameters<typeof m.crossingPace>[0]) => {
      const base = m.crossingPace(s);
      if (mutate.crossingHelper && s.helper && "level" in s && (s as { level?: string }).level === "w3-1") return 1.1;
      if (mutate.crossingSlow && "level" in s && (s as { level?: string }).level === "w3-1") return base * 0.5;
      return base;
    },
  };
});
const { boundaryIssues, buildBoundaryTables } = await import("../src/arcade/boundaries");
const { restBeats } = await import("../src/arcade/restBeats");

afterEach(() => { mutate.railStart = mutate.railPeak = mutate.palm = mutate.cargo = mutate.cargoRamp = mutate.crossingSlow = mutate.crossingHelper = false; });

describe("AR-00 boundary validator reads runtime curves", () => {
  it("passes the unmutated engines", () => {
    expect(boundaryIssues(restBeats, buildBoundaryTables())).toEqual([]);
  });
  it("fails an engine-only easing at a level's start, even when Helper keeps its ratio", () => {
    // The review mutation, on the parade's step time: doubled for W2-3 in both Helper states. Descriptors are unchanged.
    mutate.railStart = true;
    const issues = boundaryIssues(restBeats, buildBoundaryTables());
    // W2-3 starts at 0.474 s after W2-2's steady 0.239 s.
    expect(issues).toContain("Unexplained easing: rail-parade w2-2 → w2-3 tick 0.239 → 0.474");
    expect(issues.some(i => i.startsWith("Helper makes"))).toBe(false);
  });
  it("fails an engine-only easing at a level's hardest point", () => {
    // Only the last stop of W2-3 slows down; the start value is untouched.
    mutate.railPeak = true;
    expect(boundaryIssues(restBeats, buildBoundaryTables())).toEqual(["Unexplained easing: rail-parade w2-2 → w2-3 tickPeak 0.239 → 0.474"]);
  });
  it("fails a Palm Patrol sway eased inside the patrol engine", () => {
    // Palm Patrol's sway never eases, so halving W2-1's runtime sway is an easing no note names.
    mutate.palm = true;
    expect(boundaryIssues(restBeats, buildBoundaryTables())).toContain("Unexplained easing: palm-patrol w1-8 → w2-1 sway 35.5 → 18");
  });
  it("fails a spawn cadence eased inside the engine", () => {
    mutate.cargo = true;
    expect(boundaryIssues(restBeats, buildBoundaryTables())).toContain("Unexplained easing: canoe-cargo w4-2 → w4-3 tide 10 → 13");
  });
  it("refuses a Canoe Cargo tide cadence that tightens inside a level", () => {
    mutate.cargoRamp = true;
    expect(() => buildBoundaryTables()).toThrow("Canoe Cargo w5-5 tide cadence is not steady: 8 at the start, 7 one row short of the target");
  });
  it("fails a Crab Crossing lane speed easing or harder Helper inside the crossing engine", () => {
    mutate.crossingSlow = true;
    expect(boundaryIssues(restBeats, buildBoundaryTables()).some(i => i.startsWith("Unexplained easing: crab-crossing w2-8 → w3-1 speed"))).toBe(true);
    mutate.crossingSlow = false;
    mutate.crossingHelper = true;
    expect(boundaryIssues(restBeats, buildBoundaryTables()).some(i => i.startsWith("Helper makes crab-crossing w3-1 speed harder:"))).toBe(true);
  });
});
