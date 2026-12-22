/**
 * CC1.10 (issue #256): Canoe Cargo's dare wording and the word games' list.
 *
 * Both dares are worded as canoes sent by one bundle, and every frozen Challenge field and the dare's hash
 * stay as the save catalogue registered them. The word games' list reads both dares from frozen copies of
 * the earlier text (src/wordgames/lexicon.ts), so it is program/4.0's list exactly, and a save holding
 * words from the dares still loads.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";

type Dares = typeof import("../src/arcade/dares");

/**
 * The word list program/4.0 (at 76954f66, before this change) made: its count and the SHA-256 of its words,
 * sorted and joined by line breaks. Computed once from program/4.0's own files, not from this branch.
 */
const PROGRAM_4_0_WORDS = { count: 1894, sha256: "001b6ad5036673f5076bf7d234c23f72f528de700376d9fb38b181c2786aa3e7" };
/** A Word Hunt save written by program/4.0's own rules, whose found words all come from the two dares. */
const DARE_SAVE = "tests/fixtures/cargo-saves/dare-words-program-4.0-76954f66.json";
const DARE_SAVE_SHA256 = "b2f6b47bf7cafbd9d3427f7d53658a5304460845a3fcbe882aebce08c80173ee";

const TODAY = { "w1-6": ["Two canoes at once", "Send two canoes with one piece."], "w5-2": ["Three canoes at once", "Send three canoes with one piece."] } as const;
const HOLD = { "w1-6": ["Two canoes at once", "Send two canoes with one bundle."], "w5-2": ["Three canoes at once", "Send three canoes with one bundle."] } as const;
/** Each dare's frozen Challenge fields, as the save catalogue registered them. */
const FROZEN = [
  { level: "w1-6", slot: 4064, bank: 508, position: 0, rules: 1, game: "canoe-cargo", fact: "rows", at: "least", value: 2 },
  { level: "w5-2", slot: 4065, bank: 508, position: 1, rules: 1, game: "canoe-cargo", fact: "rows", at: "least", value: 3 },
] as const;

const words = (d: Dares, level: "w1-6" | "w5-2") => { const [dare] = d.daresFor("canoe-cargo", level); return [dare.title, dare.detail]; };

describe("the dare words", () => {
  it("say \"bundle\" in World 1 and World 5", async () => {
    const d = await import("../src/arcade/dares");
    expect(words(d, "w1-6")).toEqual(HOLD["w1-6"]);
    expect(words(d, "w5-2")).toEqual(HOLD["w5-2"]);
  });

  it("move no frozen Challenge field and no hash", async () => {
    const saved = JSON.parse(readFileSync("src/state/save-catalog.json", "utf8")) as { banks: { slot: number; entries?: { hash: string }[] }[]; dares: [slot: number, dare: unknown][] };
    const bank = saved.banks.find(b => b.slot === 508)!;
    const d: Dares = await import("../src/arcade/dares");
    const label = "as shipped";
    {
      for (const f of FROZEN) {
        const [dare] = d.daresFor("canoe-cargo", f.level);
        expect(dare, `${label} ${f.level}`).toMatchObject({ slot: f.slot, game: f.game, level: f.level, fact: f.fact, at: f.at, value: f.value });
        expect(d.dareMeaning(dare)).toBe(JSON.stringify({ game: f.game, level: f.level, fact: f.fact, at: f.at, value: f.value }));
        expect(d.dareRef(dare), `${label} ${f.level}`).toEqual({ bank: f.bank, puzzle: f.position, engine: f.game, rules: f.rules, hash: bank.entries![f.position].hash });
        expect(saved.dares.find(([slot]) => slot === f.slot), `${label} ${f.level}`).toEqual([f.slot, { kind: "pick-up", help: "allowed", bank: f.bank, puzzle: f.position }]);
      }
      const { catalogManifest } = await import("../src/state/catalogManifest");
      expect(JSON.stringify(catalogManifest(d.arcadeDareCatalog())), label).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
    }
  });

  it("fit the dare card", () => {
    for (const [title, detail] of Object.values(HOLD)) { expect(title.length).toBeLessThanOrEqual(24); expect(detail.length).toBeLessThanOrEqual(80); }
  });
});

describe("the word games' list (lead ruling (a) and (b))", () => {
  it("is program/4.0's list exactly", async () => {
    const { getWordLexicon } = await import("../src/wordgames/lexicon");
    const list = [...getWordLexicon()].sort();
    expect(list.length).toBe(PROGRAM_4_0_WORDS.count);
    expect(createHash("sha256").update(list.join("\n")).digest("hex")).toBe(PROGRAM_4_0_WORDS.sha256);
  });

  it("reads the two dares from frozen copies of today's text, so the bundle wording adds no word", async () => {
    const { getWordLexicon } = await import("../src/wordgames/lexicon");
    const list = getWordLexicon();
    const tokens = (text: string) => text.split(/\s+|[.,!?;:()“”"/—–]+/u).map(t => t.toUpperCase()).filter(t => /^[A-Z]{3,8}$/.test(t));
    for (const [title, detail] of Object.values(TODAY)) for (const word of tokens(`${title} ${detail}`)) expect(list.has(word), word).toBe(true);
    const source = readFileSync("src/wordgames/lexicon.ts", "utf8");
    // The frozen copies are the earlier words, keyed by the two dares' slots.
    expect(source).toContain("4064: ['Two canoes at once', 'Send two canoes with one piece.'],");
    expect(source).toContain("4065: ['Three canoes at once', 'Send three canoes with one piece.'],");
    expect(source).toContain("src/arcade/dares.ts");
  });
});

describe("a save holding words from the two dares (lead ruling (c))", () => {
  it("is program/4.0's own save, byte for byte, and its found words are 4.0.0 (21)'s and the dares'", () => {
    const raw = readFileSync(DARE_SAVE);
    expect(createHash("sha256").update(raw).digest("hex")).toBe(DARE_SAVE_SHA256);
    const session = JSON.parse(raw.toString("utf8")).wordGames.people.family["word-hunt"];
    const found: string[] = session.found[0];
    expect(found).toHaveLength(8);
    const before = new Set(readFileSync("tests/fixtures/word-lexicon-4.0.0-21.txt", "utf8").trim().split(/\s+/));
    const dareWords = new Set(Object.values(TODAY).flat().join(" ").toUpperCase().split(/[^A-Z]+/));
    for (const word of found) {
      expect(before.has(word), word).toBe(true);
      expect(dareWords.has(word), word).toBe(true);
    }
  });

  it("still loads, its Word Hunt round whole", async () => {
    const text = readFileSync(DARE_SAVE, "utf8"), stored = JSON.parse(text);
    const { parseSave } = await import("../src/state/validation");
    const { validWordSession } = await import("../src/wordgames/session");
    const loaded = parseSave(text);
    expect(loaded).toEqual(stored);
    expect(loaded.wordGames?.people.family["word-hunt"]?.found[0]).toEqual(stored.wordGames.people.family["word-hunt"].found[0]);
    expect(validWordSession(stored.wordGames.people.family["word-hunt"], "word-hunt")).toBe(true);
  });

  it("and the program/4.0 save with both dare marks loads with the same marks", async () => {
    const text = readFileSync("tests/fixtures/cargo-saves/program-4.0-4ef45d69.json", "utf8");
    const { parseSave } = await import("../src/state/validation");
    /** Every Challenge record's banks and dare marks in a save. */
    const marks = (save: unknown): string[] => {
      const found: string[] = [];
      const walk = (x: unknown) => {
        if (!x || typeof x !== "object") return;
        const record = x as Record<string, unknown>;
        if (record.challenge && typeof record.challenge === "object") {
          const c = record.challenge as { banks: unknown; dares: unknown };
          found.push(JSON.stringify([c.banks, c.dares]));
        }
        for (const value of Object.values(record)) walk(value);
      };
      walk(save);
      return found;
    };
    const before = marks(JSON.parse(text));
    expect(before.some(m => m.includes("508"))).toBe(true);
    // The loaded save may hold a Challenge record more than once; every mark in it is one the save held.
    const unique = (list: string[]) => [...new Set(list)].sort();
    expect(unique(marks(parseSave(text)))).toEqual(unique(before));
  });
});
