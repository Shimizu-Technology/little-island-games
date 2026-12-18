/**
 * AR-10 Arcade dares. A dare is an optional mark chosen before Start. It is proved only by
 * the engine's own terminal facts on an accepted, cleared finish, and it is saved as one bit
 * in the learner's Challenge `dares` bitmap. Nothing mid-round is saved.
 *
 * Rules: no dare needs Helper off, a rival or court setting, three stars or a hit-free level.
 * Every dare has a legal-play witness in tests/arcade-dares.test.ts.
 */
import type { Bank, Dare, PuzzleRef, SaveCatalog } from "../state/challenge";
import { sha256Hex } from "../puzzles/sha256";
import { playsFlight3D } from "./games/fruit-bat-flight/play/choose";
import { FLIGHT_DARE_WORDS } from "./games/fruit-bat-flight/play/words";
import { CARGO_3D } from "./games/canoe-cargo/play/switch";
import { arcadeIds, worldOf, type ArcadeFacts, type ArcadeId, type LevelId } from "./types";

export type ArcadeDare = { slot: number; game: ArcadeId; level: LevelId; fact: keyof ArcadeFacts; at: "least" | "most"; value: number; title: string; detail: string };

/** Inline bank slots 500–508, one per game, far above the packed puzzle range that grows from 0. */
export const arcadeDareBank: Record<ArcadeId, number> = Object.fromEntries(arcadeIds.map((id, i) => [id, 500 + i])) as Record<ArcadeId, number>;
/** Dare slots 4000–4071: eight per game, in shelf-independent `arcadeIds` order. Append only. */
const slot = (game: ArcadeId, n: number) => 4000 + arcadeIds.indexOf(game) * 8 + n;

/**
 * Crab Crossing counts `clean` in stretches: 10 new rows in a row without a bump, which is what one clean
 * crossing was in earlier builds. The words are no part of the dare's meaning, and a saved mark never depends on them.
 */
const crabDare = (n: number, level: LevelId, value: number, title: string, detail: string): ArcadeDare =>
  ({ slot: slot("crab-crossing", n), game: "crab-crossing", level, fact: "clean", at: "least", value, title, detail });

type Words = readonly [title: string, detail: string];

/** Fruit Bat's dares ask for fruit; in the new flight only golden fruit counts, so its words say so there. */
const flightDare = (n: number, level: "w1-6" | "w4-4", value: number, today: Words): ArcadeDare => {
  const [title, detail] = playsFlight3D({ id: level, world: worldOf(level) }) ? FLIGHT_DARE_WORDS[level] : today;
  return { slot: slot("fruit-bat-flight", n), game: "fruit-bat-flight", level, fact: "fruit", at: "least", value, title, detail };
};

/**
 * Canoe Cargo's dares count the rows one piece sends. In the 3D canoe hold each full row sails as a canoe and
 * a piece is a bundle, so a level whose world is switched on in CARGO_3D says "bundle"; every other level keeps
 * today's words. The words are no part of the dare's meaning, and the word games read today's words for both
 * dares from their own frozen copy (src/wordgames/lexicon.ts), so neither wording adds or takes away a word.
 */
const cargoDare = (n: number, level: "w1-6" | "w5-2", value: number, today: Words, hold: string): ArcadeDare => {
  const [title, detail] = CARGO_3D.has(worldOf(level)) ? [today[0], hold] : today;
  return { slot: slot("canoe-cargo", n), game: "canoe-cargo", level, fact: "rows", at: "least", value, title, detail };
};

export const arcadeDares: readonly ArcadeDare[] = [
  { slot: slot("reef-builder", 0), game: "reef-builder", level: "w1-4", fact: "fish", at: "least", value: 4, title: "Free 4 fish", detail: "Clear a line through a fish to let it swim free." },
  { slot: slot("reef-builder", 1), game: "reef-builder", level: "w5-4", fact: "fish", at: "least", value: 8, title: "Free 8 fish", detail: "Clear lines through 8 fish, around the rocks." },
  { slot: slot("shell-song", 0), game: "shell-song", level: "w1-6", fact: "replays", at: "most", value: 0, title: "Listen-only song", detail: "Echo each song without tapping Replay. A slip is fine." },
  { slot: slot("shell-song", 1), game: "shell-song", level: "w3-6", fact: "replays", at: "most", value: 0, title: "Listen-only chorus", detail: "Echo each song without tapping Replay. A slip is fine." },
  { slot: slot("rail-parade", 0), game: "rail-parade", level: "w1-5", fact: "streak", at: "least", value: 6, title: "6 chicks in a row", detail: "Collect 6 chicks in a row without a bump." },
  { slot: slot("rail-parade", 1), game: "rail-parade", level: "w4-3", fact: "streak", at: "least", value: 12, title: "12 chicks in a row", detail: "Collect 12 chicks in a row without a bump." },
  crabDare(0, "w2-2", 1, "One clean stretch", "Hop 10 new rows in a row without a bump."),
  crabDare(1, "w5-3", 2, "Two clean stretches", "Hop 10 new rows in a row without a bump. Do it twice."),
  { slot: slot("palm-patrol", 0), game: "palm-patrol", level: "w1-5", fact: "aim", at: "least", value: 60, title: "Land 6 of 10 tosses", detail: "Aim well: land 6 of every 10 coconuts. Bumps are fine." },
  { slot: slot("palm-patrol", 1), game: "palm-patrol", level: "w3-4", fact: "aim", at: "least", value: 70, title: "Land 7 of 10 tosses", detail: "Aim well: land 7 of every 10 coconuts. Bumps are fine." },
  { slot: slot("beach-ball", 0), game: "beach-ball", level: "w2-1", fact: "rally", at: "least", value: 6, title: "Rally of 6", detail: "Hit gently so Bibi can return it. Keep one rally going for 6 hits." },
  { slot: slot("beach-ball", 1), game: "beach-ball", level: "w4-1", fact: "rally", at: "least", value: 8, title: "Rally of 8", detail: "Hit gently so Bibi can return it. Keep one rally going for 8 hits." },
  flightDare(0, "w1-6", 15, ["Collect 15 fruit", "Fly through the fruit. Bumps are fine."]),
  flightDare(1, "w4-4", 28, ["Collect 28 fruit", "Fly through the fruit in the gusts. Bumps are fine."]),
  { slot: slot("lagoon-run", 0), game: "lagoon-run", level: "w1-3", fact: "shells", at: "least", value: 40, title: "Collect 40 shells", detail: "Follow the shell trail. Bumps are fine." },
  { slot: slot("lagoon-run", 1), game: "lagoon-run", level: "w3-5", fact: "shells", at: "least", value: 70, title: "Collect 70 shells", detail: "Follow the shell trail. Bumps are fine." },
  cargoDare(0, "w1-6", 2, ["Two canoes at once", "Send two canoes with one piece."], "Send two canoes with one bundle."),
  cargoDare(1, "w5-2", 3, ["Three canoes at once", "Send three canoes with one piece."], "Send three canoes with one bundle."),
];

export const daresFor = (game: ArcadeId, level: LevelId | "endless") => arcadeDares.filter(d => d.game === game && d.level === level);
export const arcadeDare = (slotId: number) => arcadeDares.find(d => d.slot === slotId);
const ownDares = (game: ArcadeId) => arcadeDares.filter(d => d.game === game);
/** One bank entry per dare. The hash binds the dare's meaning, so tuning a level's speed keeps its mark. */
export const dareMeaning = (d: ArcadeDare) => JSON.stringify({ game: d.game, level: d.level, fact: d.fact, at: d.at, value: d.value });
export function dareRef(d: ArcadeDare): PuzzleRef {
  const bank = arcadeDareBank[d.game], puzzle = ownDares(d.game).indexOf(d);
  return { bank, puzzle, engine: d.game, rules: 1, hash: sha256Hex(dareMeaning(d)) };
}
/** Proved only by a cleared terminal result with the engine's own facts. */
export function dareMet(d: ArcadeDare, cleared: boolean, facts: ArcadeFacts | undefined): boolean {
  const n = facts?.[d.fact];
  return cleared && typeof n === "number" && (d.at === "least" ? n >= d.value : n <= d.value);
}

/** Inline banks and pick-up dares, registered with the frozen manifest. No codec: real-time rounds never pause. */
export function arcadeDareCatalog(): SaveCatalog {
  const banks = new Map<number, Bank>(), dares = new Map<number, Dare>();
  for (const game of arcadeIds) {
    const own = ownDares(game);
    if (!own.length) continue;
    const slotId = arcadeDareBank[game];
    banks.set(slotId, { slot: slotId, engine: game, rules: 1, entries: own.map((d, i) => ({ ordinal: slotId * 1024 + i, hash: sha256Hex(dareMeaning(d)) })), awards: own.map(() => 0), cove: false });
    own.forEach((d, i) => dares.set(d.slot, { kind: "pick-up", help: "allowed", bank: slotId, puzzle: i }));
  }
  return { banks, dares, codecs: new Map(), contexts: new Set() };
}
