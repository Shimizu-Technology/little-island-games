/**
 * The 3D Shell Song level table: 48 world levels, Sound a Word's eight and Free Play
 * (spec: "Worlds and levels", "Free Play", "Score, stars, saves and dares"; `rulesVersion: 3`).
 *
 * Each world's longest song is at most the lower bound of its age band's spatial span plus 2, rounded
 * down: 4, 4, 5, 5, 5 (a tune played twice) and 6. Shell counts match today's: 3, 4, 5 then 6, and 6,
 * 6, 6. Level names are kept from today, except World 5's, which become "Songs that repeat". Level
 * names are never saved; stars and bests from versions 1 and 2 stay as earned.
 *
 * The one import from the 2D game is `songWords`, so Sound a Word keeps exactly today's eight words
 * (moved to `words.ts` when the 2D game retires). No app file imports this module yet.
 */
import { allLevelIds, levelNumber, worldOf, type ArcadeLevel, type LevelId, type WorldId } from "../../../types";
import { songWords } from "../engine";
import { SONG3D_FREE_START, SONG3D_HELPER_WINDOW, SONG3D_WINDOW, song3DHelperUnits, song3DTaps, type Song3DKind, type Song3DRules } from "./generator";

export type Song3DLevel = ArcadeLevel & {
  readonly shells: number;
  readonly kind: Song3DKind;
  /** Notes to remember in each song; in World 5, the tune's notes. */
  readonly units: readonly number[];
  /** The same songs with Helper: one note shorter, never below 2. Sound a Word keeps its three sounds. */
  readonly helperUnits: readonly number[];
  /** Taps in each song: a tune played twice is twice its units. */
  readonly taps: readonly number[];
  readonly helperTaps: readonly number[];
  /** Sound a Word's word. */
  readonly word?: string;
  /** 3: the 3D songs. Stars and bests from versions 1 and 2 stay as earned. */
  readonly rulesVersion: 3;
};

/** Today's level names, kept; World 5's becomes "Songs that repeat". */
const NAMES: Record<Exclude<WorldId, "learn">, string> = { w1: "Shoreline song", w2: "Tide voices", w3: "Six-shell chorus", w4: "New phrases", w5: "Songs that repeat", w6: "Long finale" };

/** The design table, row by row (spec: "The levels"). */
function plan(world: WorldId, index: number): { shells: number; kind: Song3DKind; units: readonly number[] } {
  switch (world) {
    case "w1": return { shells: 3, kind: "growing", units: index <= 4 ? [2, 3] : [2, 3, 4] };
    case "w2": return { shells: 4, kind: "growing", units: [2, 3, 4] };
    case "w3": return { shells: index <= 4 ? 5 : 6, kind: "growing", units: [2, 3, 4, 5] };
    case "w4": return { shells: 6, kind: "response", units: index <= 4 ? [2, 3, 4, 5] : [3, 4, 5, 5] };
    case "w5": return { shells: 6, kind: "twins", units: index <= 7 ? [2, 3, 4] : [2, 3, 4, 5] };
    case "w6": return { shells: 6, kind: "growing", units: index <= 4 ? [3, 4, 5, 6] : [2, 3, 4, 5, 6] };
    case "learn": return { shells: 3, kind: "word", units: [3] };
  }
}

function goals(kind: Song3DKind, songs: number): readonly [string, string, string] {
  if (kind === "word") return ["Hear the three sounds", "Tap them in order", "Pick the word's picture"];
  const first = kind === "response" ? `Echo ${songs} new songs` : kind === "twins" ? `Echo ${songs} songs that repeat` : `Repeat ${songs} growing songs`;
  return [first, "Finish with 1 slip or fewer", "Finish with no slips"];
}

export const song3DLevels: readonly Song3DLevel[] = allLevelIds.map((id: LevelId): Song3DLevel => {
  const world = worldOf(id), index = levelNumber(id), { shells, kind, units } = plan(world, index);
  const helperUnits = kind === "word" ? units : units.map(song3DHelperUnits), word = world === "learn" ? songWords[index - 1] : undefined;
  return {
    id, world, index, shells, kind, units, helperUnits,
    taps: units.map(u => song3DTaps(kind, u)),
    helperTaps: helperUnits.map(u => song3DTaps(kind, u)),
    name: world === "learn" ? `Sound a word · ${index}` : `${NAMES[world]} · ${index}`,
    goals: goals(kind, units.length),
    rulesVersion: 3,
    ...(word ? { word } : {}),
  };
});

export function song3DLevel(id: LevelId): Song3DLevel {
  const level = song3DLevels.find(l => l.id === id);
  if (!level) throw new RangeError(`No 3D Shell Song level ${id}`);
  return level;
}

/** Free Play: 4 shells, a growing song with no end inside its 24-note window, and hearts (spec: "Free Play"). */
export const song3DFreePlay = {
  shells: 4,
  kind: "growing",
  startUnits: SONG3D_FREE_START,
  window: SONG3D_WINDOW,
  helperWindow: SONG3D_HELPER_WINDOW,
  hearts: 3,
  helperHearts: 5,
} as const;

/** The rules a round of this level starts with, as its state carries them. */
export function song3DRules(level: Song3DLevel | "endless"): Song3DRules {
  if (level === "endless") return { mode: "free", shells: song3DFreePlay.shells, kind: "growing" };
  if (level.kind === "word") {
    if (!level.word) throw new RangeError(`${level.id} has no word`);
    return { mode: "word", shells: 3, kind: "word", units: [3], word: level.word };
  }
  return { mode: "level", shells: level.shells, kind: level.kind, units: level.units };
}
