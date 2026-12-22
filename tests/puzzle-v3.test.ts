import { describe, expect, it } from "vitest";
import { createReef, reefTransition, validReef, migrateReef, reefLevel, SHAPES } from "../src/arcade/games/reef-builder/engine";

describe("Reef appearance identity and legacy upgrade", () => {
  it("keeps all tray appearances on placement, preserving independent number values", () => {
    for (let color = 0; color < 4; color++) {
      const s = createReef("endless", 42), piece = { cells: SHAPES[3], value: 7, color };
      const next = reefTransition({ ...s, pieces: [piece, null, null] }, { type: "place", slot: 0, row: 3, col: 2 });
      for (const i of [26, 27, 28]) { expect(next.board[i]).toBe(7); expect(next.appearance[i]).toBe(color); }
      expect(validReef(next)).toBe(true); expect(s.appearance.every(n => n === -1)).toBe(true);
    }
  });
  it("clears appearance with its cells and retains the other pieces' appearances", () => {
    const s = createReef(reefLevel("learn-1"), 42), t = reefTransition(s, { type: "place", slot: 0, row: 7, col: 1 });
    expect(t.lastClear).toEqual([56, 57]); expect(t.appearance[56]).toBe(-1); expect(t.appearance[57]).toBe(-1); expect(validReef(t)).toBe(true);
  });
  it("upgrades old states without mutating their originals, preserving their previous visible appearance", () => {
    const s = createReef(reefLevel("w4-1"), 42), { version: _v, appearance: _a, ...legacy } = s;
    const original = structuredClone(legacy), migrated = migrateReef(legacy)!;
    expect(validReef(legacy)).toBe(false); expect(validReef(migrated)).toBe(true); expect(migrated.appearance).toEqual(s.appearance);
    expect(legacy).toEqual(original); expect(migrateReef(migrated)).toBe(migrated);
    for (const bad of [{ ...legacy, injected: true }, { ...legacy, board: [] }, { ...legacy, pieces: [] }, { ...s, version: 3 }, { ...s, appearance: s.appearance.map(() => 4) }, { ...s, appearance: s.appearance.map(() => -1) }, { ...s, appearance: [] }]) expect(migrateReef(bad)).toBeNull();
  });
});
