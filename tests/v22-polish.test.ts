import { describe, expect, it } from "vitest";
import { learningCardArt } from "../src/components/learningCardArt";

describe("2.2 visual polish", () => {
  it("keeps the entire learning icon inside its header with padding", () => {
    const margin = (learningCardArt.height - learningCardArt.size) / 2;
    expect(margin).toBeGreaterThanOrEqual(20);
    expect(learningCardArt.height - margin).toBeLessThan(learningCardArt.height);
    expect(learningCardArt.landHeight + learningCardArt.landBottom).toBeLessThan(learningCardArt.height);
  });
});
