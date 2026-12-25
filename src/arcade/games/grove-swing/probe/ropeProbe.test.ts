// PROBE (do not merge). Run: npx vitest run --config src/arcade/games/grove-swing/probe/vitest.config.mts
// The repo's own config only includes tests/**, so this never joins the normal suite.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  build, clone, div, GRAVITY, hash, hintCheck, isqrt, LAYOUTS, mH, ONE, step, W1_STILL,
} from "./ropeProbe";

const source = readFileSync(new URL("./ropeProbe.ts", import.meta.url), "utf8");
const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
// The step itself plus the integer helpers it calls (div, isqrt, newton); setup code may use any maths.
const stepSource = strip(source.slice(source.indexOf("// ---- The step"), source.indexOf("// ---- Candidates")) +
  source.slice(source.indexOf("export function div"), source.indexOf("/** Thousandths of H")));

describe("Grove Swing probe: the spec's maths", () => {
  it("div rounds half away from zero", () => {
    expect([div(5, 2), div(-5, 2), div(4, 3), div(-4, 3), div(7, 2), div(0, 9)]).toEqual([3, -3, 1, -1, 4, 0]);
    expect(div(1750 * 299, 1048576)).toBe(0);
    expect(div(1750 * 300, 1048576)).toBe(1);
  });

  it("isqrt is floor(sqrt(n)) across [0, 2^50]", () => {
    const check = (n: number) => { const r = isqrt(n); expect(r * r <= n && (r + 1) * (r + 1) > n).toBe(true); };
    for (let k = 0; k <= 50; k++) { const p = 2 ** k; check(p); check(p - 1); check(p + 1); }
    let s = 12345;
    for (let i = 0; i < 20000; i++) { s = (s * 48271) % 2147483647; check(Math.floor((s / 2147483647) * 2 ** 50)); }
    for (let n = 0; n < 5000; n++) check(n);
  });

  it("stores gravity as 59,419 and keeps every coordinate whole", () => {
    expect(GRAVITY).toBe(Math.round(0.85 * ONE / 60));
    const w = build(W1_STILL);
    for (let i = 0; i < 600; i++) step(w);
    for (const a of [w.x, w.y, w.vx, w.vy, w.rx, w.ry]) for (const v of a) expect(Number.isInteger(v)).toBe(true);
    for (const r of [...w.rx, ...w.ry]) expect(r >= 0 && r <= 59).toBe(true);
  });

  it("the step uses no library maths and no 32-bit bitwise operator", () => {
    expect(stepSource).not.toMatch(/Math\.(sqrt|hypot|sin|cos|tan|atan|pow|exp|log)|\*\*/);
    expect(stepSource.replace(/\|\||&&/g, "")).not.toMatch(/[|&^~]|<<|>>/);
  });

  it("retains 0.84-0.89 per half swing, with the spec's periods (0.15, 0.22, 0.30 H at 10 and 45 degrees)", () => {
    const periods: Record<number, [number, number]> = { 150: [2.5, 2.6], 220: [3.03, 3.13], 300: [3.53, 3.63] };
    for (const len of [150, 220, 300]) for (const deg of [10, 45]) {
      const a = (deg * Math.PI) / 180;
      const w = build({
        name: "r", fx: Math.round(len * Math.sin(a)), fy: Math.round(900 - len * Math.cos(a)), vines: [{ ax: 0, ay: 900, len }],
        flowers: [], net: { x: 0, y: -500, width: 1 }, settle: 0, candidates: [],
      });
      const A = mH(900), ang = () => Math.atan2(w.x[0], A - w.y[0]);
      let prev = ang(), dprev = 0;
      const peaks: [number, number][] = [];
      for (let s = 0; s < 1200 && peaks.length < 5; s++) {
        step(w);
        const g = ang(), d = g - prev;
        if (dprev !== 0 && Math.sign(d) !== Math.sign(dprev)) peaks.push([s, Math.abs(prev)]);
        dprev = d; prev = g;
      }
      for (let i = 1; i < 5; i++) { const r = peaks[i][1] / peaks[i - 1][1]; expect(r).toBeGreaterThanOrEqual(0.84); expect(r).toBeLessThanOrEqual(0.89); }
      const T = (peaks[2][0] - peaks[0][0]) / 60;
      expect(T).toBeGreaterThanOrEqual(periods[len][0] - 0.1);
      expect(T).toBeLessThanOrEqual(periods[len][1] + 0.1);
    }
  });
});

describe("Grove Swing probe: the hint check", () => {
  it("plays four candidates per layout to a catch or a miss, and one of them catches", () => {
    for (const spec of LAYOUTS.slice(0, 3)) {
      const r = hintCheck(build(spec), spec.candidates, true);
      expect(r).toHaveLength(4);
      for (const p of r) expect([1, 2]).toContain(p.result);
      expect(r.some((p) => p.result === 1)).toBe(true);
    }
  });

  it("is deterministic and leaves the state it checked untouched", () => {
    for (const spec of LAYOUTS) {
      const w = build(spec), before = hash(w);
      const a = hintCheck(w, spec.candidates, true), b = hintCheck(clone(w), spec.candidates, true);
      expect(hash(w)).toBe(before);
      expect(b).toEqual(a);
    }
  });
});
