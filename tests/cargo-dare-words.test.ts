/**
 * CC1.10 (issue #256): Canoe Cargo's dare wording and the word games' list.
 *
 * A level whose world is switched on in CARGO_3D words its dare as canoes sent by one bundle; every other
 * level keeps today's words, and every frozen Challenge field and the dare's hash stay the same either way.
 * The word games' list reads both dares from frozen copies of today's text (src/wordgames/lexicon.ts), so
 * it is program/4.0's list exactly with the switch empty, with every world on and with a mixed switch,
 * and a save holding words from the dares still loads.
 *
 * Each case loads the app afresh with its own switch: the dares and the word list are made as the app
 * loads, so a test's switch must be in place before then. One test reads the switch the app ships.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";

type Dares = typeof import("../src/arcade/dares");
type On = readonly string[];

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
const EVERY_WORLD: On = ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"];
const SWITCHES: [string, On][] = [["empty", []], ["every world on", EVERY_WORLD], ["mixed (World 1 and Free Play on)", ["w1", "endless"]], ["mixed (World 5 on)", ["w5"]]];

/** Loads a module afresh with the test's own switch in place of the exported one. */
async function withSwitch<T>(on: On, path: string): Promise<T> {
  vi.resetModules();
  vi.doMock("../src/arcade/games/canoe-cargo/play/switch", () => ({ CARGO_3D: new Set(on) }));
  return await import(path) as T;
}
afterEach(() => {
  vi.doUnmock("../src/arcade/games/canoe-cargo/play/switch");
  vi.resetModules();
});

const words = (d: Dares, level: "w1-6" | "w5-2") => { const [dare] = d.daresFor("canoe-cargo", level); return [dare.title, dare.detail]; };

describe("the dare words", () => {
  it("with the switch empty, are today's words", async () => {
    const d = await withSwitch<Dares>([], "../src/arcade/dares");
    for (const level of ["w1-6", "w5-2"] as const) expect(words(d, level), level).toEqual(TODAY[level]);
  });

  it("say \"bundle\" only for a level whose world is switched on, decided level by level", async () => {
    for (const [label, on] of SWITCHES) {
      const d = await withSwitch<Dares>(on, "../src/arcade/dares");
      for (const level of ["w1-6", "w5-2"] as const) {
        const world = level.split("-")[0];
        expect(words(d, level), `${label} ${level}`).toEqual(on.includes(world) ? HOLD[level] : TODAY[level]);
      }
    }
  });

  it("as the app ships at the checkpoint, say \"bundle\" in World 1 and keep today's words in World 5", async () => {
    vi.doUnmock("../src/arcade/games/canoe-cargo/play/switch");
    vi.resetModules();
    const d = await import("../src/arcade/dares");
    expect(words(d, "w1-6")).toEqual(HOLD["w1-6"]);
    expect(words(d, "w5-2")).toEqual(TODAY["w5-2"]);
  });

  it("move no frozen Challenge field and no hash, with the switch empty, on or mixed", async () => {
    const saved = JSON.parse(readFileSync("src/state/save-catalog.json", "utf8")) as { banks: { slot: number; entries?: { hash: string }[] }[]; dares: [slot: number, dare: unknown][] };
    const bank = saved.banks.find(b => b.slot === 508)!;
    for (const [label, on] of SWITCHES) {
      const d = await withSwitch<Dares>(on, "../src/arcade/dares");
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
  it("is program/4.0's list exactly with the switch empty, with every world on, and with a mixed switch", async () => {
    for (const [label, on] of SWITCHES) {
      const { getWordLexicon } = await withSwitch<typeof import("../src/wordgames/lexicon")>(on, "../src/wordgames/lexicon");
      const list = [...getWordLexicon()].sort();
      expect(list.length, label).toBe(PROGRAM_4_0_WORDS.count);
      expect(createHash("sha256").update(list.join("\n")).digest("hex"), label).toBe(PROGRAM_4_0_WORDS.sha256);
    }
  });

  it("reads the two dares from frozen copies of today's text, so the bundle wording adds no word", async () => {
    const { getWordLexicon } = await withSwitch<typeof import("../src/wordgames/lexicon")>(EVERY_WORLD, "../src/wordgames/lexicon");
    const list = getWordLexicon();
    const tokens = (text: string) => text.split(/\s+|[.,!?;:()“”"/—–]+/u).map(t => t.toUpperCase()).filter(t => /^[A-Z]{3,8}$/.test(t));
    for (const [title, detail] of Object.values(TODAY)) for (const word of tokens(`${title} ${detail}`)) expect(list.has(word), word).toBe(true);
    const source = readFileSync("src/wordgames/lexicon.ts", "utf8");
    // The frozen copies are today's words, keyed by the two dares' slots.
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

  it("still loads, its Word Hunt round whole, with the switch empty, on and mixed", async () => {
    const text = readFileSync(DARE_SAVE, "utf8"), stored = JSON.parse(text);
    for (const [label, on] of SWITCHES) {
      const { parseSave } = await withSwitch<typeof import("../src/state/validation")>(on, "../src/state/validation");
      const { validWordSession } = await import("../src/wordgames/session");
      const loaded = parseSave(text);
      expect(loaded, label).toEqual(stored);
      expect(loaded.wordGames?.people.family["word-hunt"]?.found[0], label).toEqual(stored.wordGames.people.family["word-hunt"].found[0]);
      expect(validWordSession(stored.wordGames.people.family["word-hunt"], "word-hunt"), label).toBe(true);
    }
  });

  it("and the program/4.0 save with both dare marks loads with the same marks, with the switch empty and on", async () => {
    const text = readFileSync("tests/fixtures/cargo-saves/program-4.0-4ef45d69.json", "utf8");
    const marks: string[] = [];
    for (const on of [[], EVERY_WORLD]) {
      const { parseSave } = await withSwitch<typeof import("../src/state/validation")>(on, "../src/state/validation");
      marks.push(JSON.stringify(parseSave(text)));
    }
    expect(marks[1]).toBe(marks[0]);
  });
});
