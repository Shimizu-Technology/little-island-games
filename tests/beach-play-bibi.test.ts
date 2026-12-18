import { describe, expect, it } from "vitest";
import { FIXTURES, RATES, runFixture } from "./helpers/beach-bibi";

describe("scratch", () => {
  it("prints", () => {
    for (const f of FIXTURES) {
      const r = runFixture(f, RATES[0]);
      console.log(f.name, r.outcome, r.clearance.toFixed(2), r.fullClearance.toFixed(2), r.refused);
    }
    expect(1).toBe(1);
  });
});
