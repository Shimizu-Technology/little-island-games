/**
 * Pure recall-model proof driver for 3D Shell Song (spec: "The recall model (Q3 and Q4)",
 * "Fairness and proved seeds", "Sound a Word (the learning world)", "Helper", "Pausing, leaving
 * and turning"; issue #606 / SS1.07).
 *
 * Strictly event-driven: every model drives the real pure engines (`engine.ts` and `soundWord.ts`)
 * through player inputs only (`step`, `down`, `up`, `replay`, `pause`, `resume`, `helper`,
 * `picture`) and learns the song exclusively from the engine's emitted `onset` events — what a
 * child hears and sees — never by reading `engine.round.pattern`, `engine.round.cursor`,
 * `engine.stage`, `engine.guide` or `engine.word` to choose a tap.
 *
 * Imports nothing from `src/learn/reading/provenance`; callers pass the picture pool as a parameter.
 * The only 2D import reached is `songWords`, through `levels3d.ts`. Every check accepts an
 * injectable engine adapter so tests can hand it deliberately broken engines and see it fail loudly.
 */
import type { LevelId } from "../../../types";
import {
  createSong3DEngine, song3DGuided, song3DReduce, song3DResult,
  type Song3DEngine, type Song3DEvent, type Song3DInput, type Song3DResult,
} from "./engine";
import {
  SONG3D_FREE_START, SONG3D_HELPER_WINDOW, SONG3D_WINDOW, song3DHelperUnits, song3DShellCap, song3DTaps,
  type Song3DKind,
} from "./generator";
import { song3DLevel, song3DLevels, song3DRules, type Song3DLevel } from "./levels3d";
import { createSong3DWordEngine, song3DWordChoicesOf } from "./soundWord";
import { validSong3DState } from "./state";

/** Served seeds per scored level, and fixed seeds proved for Free Play. */
export const SONG_POOL_SIZE = 8;
export const SONG_HELPERS = [false, true] as const;

/** All 48 world levels (`w1-1`..`w6-8`). */
export const SONG_WORLD_LEVELS: readonly Song3DLevel[] = song3DLevels.filter((l) => l.kind !== "word");
/** All 8 Sound a Word levels (`learn-1`..`learn-8`). */
export const SONG_WORD_LEVELS: readonly Song3DLevel[] = song3DLevels.filter((l) => l.kind === "word");
/** All 56 scored levels in map order (`w1-1`..`w6-8`, then `learn-1`..`learn-8`). */
export const SONG_SERVED_LEVELS: readonly Song3DLevel[] = [...SONG_WORLD_LEVELS, ...SONG_WORD_LEVELS];
/** The two listen-only dare levels (spec: "Dares"). */
export const SONG_DARE_LEVELS = ["w1-6", "w3-6"] as const;

/** Free Play reaches the window at song 22 (23rd song), then plays 20 rounds past it (43 finished songs). */
export const SONG_FREE_EXTRA_ROUNDS = 20;
export const SONG_FREE_PROOF_SONGS = SONG3D_WINDOW - SONG3D_FREE_START + 1 + SONG_FREE_EXTRA_ROUNDS;

/** Base seed for the deterministic candidate generator (per level: `BASE + index * 977`). */
export const SONG_CANDIDATE_BASE = 0x5066;

/** Reproducible LCG candidate stream (same multiplier/increment as the engines' own PRNG). */
export function* songCandidates(start: number): Generator<number> {
  let x = start >>> 0;
  for (;;) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    yield x;
  }
}

/**
 * The five recall models (spec: "The recall model (Q3 and Q4)").
 *
 * Every model knows only the song Mina just played back (recorded from `onset` events with
 * `by: "song"`), measured in units (`heard.length / 2` for World 5's repeated tunes, else
 * `heard.length`), and never uses Replay or "In parts":
 * - `2`: younger or tired child (~1 SD below age-4 mean). Remembers songs of 2 units cleanly; on
 *   longer songs slips once per unit beyond 2, at most twice (at note index 2 on attempt 0, and at
 *   index 3 on attempt 1 if > 3 units), then finishes after the slower replay (3 units) or under
 *   the guide (4+ units). Used for the Q4 never-stuck proof.
 * - `3`: typical 4-5-year-old. Remembers up to 3 units cleanly; slips once per unit beyond 3, at
 *   most twice (at index 3, then 4), finishing after the slower replay (4 units) or under the guide
 *   (5+ units).
 * - `4`: typical 6-7-year-old. Remembers up to 4 units cleanly; slips once per unit beyond 4, at
 *   most twice (at index 4, then 5), finishing after the slower replay (5 units) or under the guide
 *   (6 units).
 * - `5`: strong 7-year-old (~1 SD above mean). Remembers up to 5 units cleanly; slips once on a
 *   6-unit song (at index 5 on attempt 0), then learns from the slower replay and finishes cleanly.
 * - `"unlimited"`: full-recall model covering every song length. Remembers every note Mina plays
 *   and never slips. Used for the Flow check across all 56 levels and the Free Play window proof.
 */
export type RecallSpan = 2 | 3 | 4 | 5 | "unlimited";

export type RecallModelSpec = {
  readonly span: RecallSpan;
  readonly label: string;
  readonly rule: string;
};

export const RECALL_MODELS: readonly RecallModelSpec[] = [
  {
    span: 2,
    label: "span 2",
    rule: "Remembers songs of <= 2 units cleanly; slips once per unit beyond 2 (at most twice: indices 2, 3), then finishes via slower replay or guide; never uses Replay.",
  },
  {
    span: 3,
    label: "span 3",
    rule: "Remembers songs of <= 3 units cleanly; slips once per unit beyond 3 (at most twice: indices 3, 4), then finishes via slower replay or guide; never uses Replay.",
  },
  {
    span: 4,
    label: "span 4",
    rule: "Remembers songs of <= 4 units cleanly; slips once per unit beyond 4 (at most twice: indices 4, 5), then finishes via slower replay or guide; never uses Replay.",
  },
  {
    span: 5,
    label: "span 5",
    rule: "Remembers songs of <= 5 units cleanly; slips once on 6-unit songs (index 5), then learns from the slower replay and finishes cleanly; never uses Replay.",
  },
  {
    span: "unlimited",
    label: "unlimited",
    rule: "Remembers every note Mina plays in playback events with zero slips; used for Flow and Free Play window proofs; never uses Replay.",
  },
];

/** Expected outcome for one level and model from the spec's recall-model table. */
export type SpecRecallCell = { readonly slips: number; readonly stars: 1 | 2 | 3; readonly guided: number };

export type RecallRowId = "w1-1..4" | "w1-5..8" | "w2-1..8" | "w3-1..8" | "w4-1..4" | "w4-5..8" | "w5-1..7" | "w5-8" | "w6-1..8";

export const SPEC_RECALL_ROW_ORDER: readonly RecallRowId[] = [
  "w1-1..4", "w1-5..8", "w2-1..8", "w3-1..8", "w4-1..4", "w4-5..8", "w5-1..7", "w5-8", "w6-1..8",
];

type NumericSpan = 2 | 3 | 4 | 5;
const c = (slips: number, stars: 1 | 2 | 3, guided = 0): SpecRecallCell => ({ slips, stars, guided });

/**
 * The spec's recall-model table written out independently of `levels3d.ts`
 * (spec: "The recall model (Q3 and Q4)"), so a level change that makes any level
 * harder than its spec row fails the proof loudly.
 */
export const SPEC_RECALL_TABLE: Readonly<
  Record<RecallRowId, { readonly off: Readonly<Record<NumericSpan, SpecRecallCell>>; readonly on: Readonly<Record<NumericSpan, SpecRecallCell>> }>
> = {
  "w1-1..4": {
    off: { 2: c(1, 2, 0), 3: c(0, 3, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
    on: { 2: c(0, 3, 0), 3: c(0, 3, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w1-5..8": {
    off: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
    on: { 2: c(1, 2, 0), 3: c(0, 3, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w2-1..8": {
    off: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
    on: { 2: c(1, 2, 0), 3: c(0, 3, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w3-1..8": {
    off: { 2: c(5, 1, 2), 3: c(3, 1, 1), 4: c(1, 2, 0), 5: c(0, 3, 0) },
    on: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w4-1..4": {
    off: { 2: c(5, 1, 2), 3: c(3, 1, 1), 4: c(1, 2, 0), 5: c(0, 3, 0) },
    on: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w4-5..8": {
    off: { 2: c(7, 1, 3), 3: c(5, 1, 2), 4: c(2, 1, 0), 5: c(0, 3, 0) },
    on: { 2: c(5, 1, 2), 3: c(2, 1, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w5-1..7": {
    off: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
    on: { 2: c(1, 2, 0), 3: c(0, 3, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w5-8": {
    off: { 2: c(5, 1, 2), 3: c(3, 1, 1), 4: c(1, 2, 0), 5: c(0, 3, 0) },
    on: { 2: c(3, 1, 1), 3: c(1, 2, 0), 4: c(0, 3, 0), 5: c(0, 3, 0) },
  },
  "w6-1..8": {
    off: { 2: c(7, 1, 3), 3: c(5, 1, 2), 4: c(3, 1, 1), 5: c(1, 2, 0) },
    on: { 2: c(5, 1, 2), 3: c(3, 1, 1), 4: c(1, 2, 0), 5: c(0, 3, 0) },
  },
};

/** Maps a world level id to its row in the spec's recall-model table. */
export function recallRowOf(level: Pick<Song3DLevel, "world" | "index">): RecallRowId {
  switch (level.world) {
    case "w1": return level.index <= 4 ? "w1-1..4" : "w1-5..8";
    case "w2": return "w2-1..8";
    case "w3": return "w3-1..8";
    case "w4": return level.index <= 4 ? "w4-1..4" : "w4-5..8";
    case "w5": return level.index <= 7 ? "w5-1..7" : "w5-8";
    case "w6": return "w6-1..8";
    default: throw new RangeError(`No recall-table row for world ${level.world}`);
  }
}

export function specRecallCell(level: Pick<Song3DLevel, "world" | "index">, span: NumericSpan, helper: boolean): SpecRecallCell {
  const row = SPEC_RECALL_TABLE[recallRowOf(level)];
  return (helper ? row.on : row.off)[span];
}

/** Injectable pure engine seam so tests can pass deliberately broken engines. */
export type Song3DProofEngine = {
  readonly create: typeof createSong3DEngine;
  readonly createWord: typeof createSong3DWordEngine;
  readonly reduce: typeof song3DReduce;
  readonly result: typeof song3DResult;
  readonly guided: typeof song3DGuided;
  readonly choicesOf: typeof song3DWordChoicesOf;
};

export const realSongEngine: Song3DProofEngine = {
  create: createSong3DEngine,
  createWord: createSong3DWordEngine,
  reduce: song3DReduce,
  result: song3DResult,
  guided: song3DGuided,
  choicesOf: song3DWordChoicesOf,
};

/** Where a Pause invariance check can pause a round (all detected from emitted events or clock). */
export type PauseMoment =
  | "opening"
  | "playback"
  | "turn"
  | "hold"
  | "rest"
  | "slip-show"
  | "guide-turn"
  | "ending"
  | "word-prompt-show"
  | "word-picture";

/** Mid-round Helper toggle schedule (each runs `pause -> helper -> resume` at the named moment). */
export type HelperToggle = {
  readonly at: "start" | "middle" | "end";
  readonly on: boolean;
};

/** Observed outcome of one event-driven round played strictly via player inputs. */
export type PlayedRound = {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly result: Song3DResult | null;
  readonly slips: number;
  readonly guidedSongs: number;
  readonly playedSongs: readonly (readonly number[])[];
  readonly totalFinishedTaps: number;
  readonly choices: readonly string[];
  readonly paused: boolean;
  readonly togglesApplied: number;
  readonly engine: Song3DEngine | null;
};

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

const FAST_WAIT_STEP_MS = 1000;
const FINE_WAIT_STEP_MS = 50;
const TAP_HOLD_MS = 60;
const TAP_GAP_MS = 60;
const PAUSE_WAIT_MS = 5000;
const MAX_WAIT_STEPS = 400;
const MAX_TURNS_PER_SONG = 4;
const MAX_TOTAL_TURNS = 250;

/**
 * Event-only observer of what a child hears and sees from the engine's emitted `Song3DEvent` stream.
 * Never reads `engine.round.pattern`, `engine.round.cursor`, `engine.stage`, `engine.guide` or
 * `engine.word`.
 */
type ChildListener = {
  /** Notes heard in the playback currently in progress (from `{ kind: "onset", by: "song" }`). */
  currentHeard: number[];
  /** Complete song most recently played back by Mina before `{ kind: "turn" }`. */
  heard: number[];
  /** Every song heard in order across the round (recorded on each song's first turn). */
  playedSongs: number[][];
  /** True after `{ kind: "hmm" }` until the right-shell show finishes (`dark`), ignoring Pause restarts. */
  expectShow: boolean;
  /** True while the right-shell show note is lit (`onset` seen, `dark` not yet seen). */
  inShow: boolean;
  /** Latest batch flags read by the driver loop. */
  turnReady: boolean;
  guidedTurn: boolean;
  cuedShell: number | null;
  slipped: boolean;
  wrongChildTap: boolean;
  waveSeen: boolean;
  restSeen: boolean;
  pictureSeen: boolean;
  endingSeen: boolean;
  ended: boolean;
  /** Song-level counters derived strictly from events. */
  songIndex: number;
  slipsOnSong: number;
  songRecorded: boolean;
  songCountedGuided: boolean;
  turnsOnSong: number;
  totalSlips: number;
  guidedSongs: number;
  songsFinished: number;
  totalFinishedTaps: number;
  /** Triggered-once event markers for Pause invariance checks. */
  sawPlaybackOnset: boolean;
  sawShowOnset: boolean;
};

function createListener(): ChildListener {
  return {
    currentHeard: [],
    heard: [],
    playedSongs: [],
    expectShow: false,
    inShow: false,
    turnReady: false,
    guidedTurn: false,
    cuedShell: null,
    slipped: false,
    wrongChildTap: false,
    waveSeen: false,
    restSeen: false,
    pictureSeen: false,
    endingSeen: false,
    ended: false,
    songIndex: 0,
    slipsOnSong: 0,
    songRecorded: false,
    songCountedGuided: false,
    turnsOnSong: 0,
    totalSlips: 0,
    guidedSongs: 0,
    songsFinished: 0,
    totalFinishedTaps: 0,
    sawPlaybackOnset: false,
    sawShowOnset: false,
  };
}

/** Feeds one batch of engine events into the child's pure event listener. */
function observeEvents(l: ChildListener, events: readonly Song3DEvent[], problems: string[]): void {
  for (const ev of events) {
    switch (ev.kind) {
      case "hmm":
        // The very next `by: "song"` onset is the right-shell show, not a song playback note.
        l.expectShow = true;
        l.inShow = false;
        break;
      case "stop":
        // Pause stopped whatever was sounding. If it stopped the right-shell show, keep `expectShow`
        // so the resumed show is still skipped; if it stopped playback, discard partial heard notes.
        if (l.inShow) l.inShow = false;
        else l.currentHeard = [];
        break;
      case "onset":
        if (ev.by === "song") {
          if (l.expectShow) {
            l.inShow = true;
            l.sawShowOnset = true;
          } else {
            // Song playback heard by the child: `dot === 0` starts a fresh recording so any
            // interrupted playback before Pause or Rotate is cleanly replaced.
            if (ev.dot === 0) l.currentHeard = [ev.shell];
            else l.currentHeard.push(ev.shell);
            l.sawPlaybackOnset = true;
          }
        } else if (ev.dot === null) {
          l.wrongChildTap = true;
        }
        break;
      case "dark":
        if (l.inShow) {
          l.inShow = false;
          l.expectShow = false;
        }
        break;
      case "slip":
        l.slipped = true;
        l.slipsOnSong++;
        l.totalSlips++;
        break;
      case "turn":
        l.turnReady = true;
        l.guidedTurn = false;
        l.cuedShell = null;
        if (l.currentHeard.length > 0) {
          if (l.songRecorded && l.currentHeard.join(",") !== l.heard.join(",")) {
            problems.push(`replay on song ${l.songIndex + 1} changed notes from [${l.heard.join(",")}] to [${l.currentHeard.join(",")}]`);
          }
          l.heard = [...l.currentHeard];
          l.currentHeard = [];
          if (!l.songRecorded) {
            l.playedSongs.push([...l.heard]);
            l.songRecorded = true;
          }
        }
        l.turnsOnSong++;
        break;
      case "guide":
        l.guidedTurn = true;
        if (l.slipsOnSong < 2) {
          problems.push(`guide stayed on into song ${l.songIndex + 1} (fired after ${l.slipsOnSong} slips)`);
        }
        if (!l.songCountedGuided) {
          l.songCountedGuided = true;
          l.guidedSongs++;
        }
        break;
      case "cue":
        l.cuedShell = ev.shell;
        break;
      case "wave":
        l.waveSeen = true;
        l.songsFinished++;
        l.totalFinishedTaps += l.heard.length;
        l.songIndex++;
        l.slipsOnSong = 0;
        l.songRecorded = false;
        l.songCountedGuided = false;
        l.turnsOnSong = 0;
        l.guidedTurn = false;
        break;
      case "rest":
        l.restSeen = true;
        break;
      case "picture":
        l.pictureSeen = true;
        l.songsFinished++;
        l.totalFinishedTaps += l.heard.length;
        break;
      case "ending":
        l.endingSeen = true;
        if (ev.phase === "cleared" && !l.pictureSeen) {
          l.songsFinished++;
          l.totalFinishedTaps += l.heard.length;
        }
        break;
      case "end":
        l.ended = true;
        break;
    }
  }
}

/** Units a child must remember for a song of `taps` notes: World 5's repeated tune is half its taps. */
function unitsOfHeard(kind: Song3DKind, taps: number): number {
  return kind === "twins" ? taps / 2 : taps;
}

/**
 * Decides the taps a recall model makes on an UNGUIDED turn, using ONLY `heard` (from playback
 * events), `shells` (from the level card), `kind`, `span`, and `attempt` (slips so far on this
 * song).
 *
 * - `span === "unlimited"` or `units <= span`: remembers the song cleanly (`expectSlip: false`).
 * - `units === span + 1`: slips once at index `span` on attempt 0, then the slower replay teaches
 *   the extra unit so attempt 1 finishes cleanly (`expectSlip: false`).
 * - `units >= span + 2`: slips at index `span` on attempt 0 and index `span + 1` on attempt 1.
 *   Past two slips (`attempt >= 2`), a child of span `s` CANNOT finish a song `>= s + 2` units from
 *   memory — only the guide (`{ kind: "guide" }` + each shell lit by `eng.guided`) carries it
 *   through. Without the guide, the model keeps slipping at `span + 1` and gets stuck.
 */
export function planTurnTaps(
  heard: readonly number[],
  shells: number,
  kind: Song3DKind,
  span: RecallSpan,
  attempt: number,
  guided: boolean,
): { readonly taps: readonly number[]; readonly expectSlip: boolean } {
  if (guided || span === "unlimited") return { taps: [...heard], expectSlip: false };
  const units = unitsOfHeard(kind, heard.length);
  const excess = units - span;
  if (excess <= 0) return { taps: [...heard], expectSlip: false };
  if (excess === 1 && attempt >= 1) return { taps: [...heard], expectSlip: false };
  // On attempt 0, slips at `span`; on attempt 1 (and any later unguided attempt), slips at `span + 1`.
  const slipAt = Math.min(span + Math.min(attempt, 1), heard.length - 1);
  const wrongShell = (heard[slipAt] + 1) % shells;
  return { taps: [...heard.slice(0, slipAt), wrongShell], expectSlip: true };
}

/** Checks that a single played song obeys the scored-level generator rules. */
export function singleSongRuleProblems(
  song: readonly number[],
  shells: number,
  kind: Song3DKind,
  label: string,
): string[] {
  const out: string[] = [];
  if (song.length === 0) {
    out.push(`${label}: empty song`);
    return out;
  }
  const counts = Array<number>(shells).fill(0);
  for (let i = 0; i < song.length; i++) {
    const s = song[i];
    if (!Number.isInteger(s) || s < 0 || s >= shells) {
      out.push(`${label}: shell ${s} out of range 0..${shells - 1} at note ${i}`);
      continue;
    }
    counts[s]++;
    if (i > 0 && song[i - 1] === s) {
      out.push(`${label}: repeated shell ${s} in a row at note ${i}`);
    }
  }
  const cap = song3DShellCap(song.length, shells);
  for (let s = 0; s < shells; s++) {
    if (counts[s] > cap) out.push(`${label}: shell ${s} appeared ${counts[s]} times, cap ${cap}`);
  }
  if (kind === "twins") {
    if (song.length % 2 !== 0) {
      out.push(`${label}: twins song has odd length ${song.length}`);
    } else {
      const half = song.length / 2;
      for (let i = 0; i < half; i++) {
        if (song[i] !== song[i + half]) {
          out.push(`${label}: twins second half differs at ${i} (${song[i]} vs ${song[i + half]})`);
          break;
        }
      }
      if (half > 0 && song[0] === song[half - 1]) {
        out.push(`${label}: twins tune starts and ends on shell ${song[0]}`);
      }
    }
  }
  return out;
}

/**
 * Checks all played songs of a scored level round against every spec song rule (no adjacent
 * repeats, shell cap, longest song uses `min(length, shells)` distinct shells, growing prefix,
 * World 4 no shared opening pair, World 5 twins with distinct start/end).
 */
export function levelSongsProblems(
  level: Song3DLevel,
  helper: boolean,
  songs: readonly (readonly number[])[],
): string[] {
  const out: string[] = [];
  const rules = song3DRules(level);
  const expectedUnits = helper ? level.helperUnits : level.units;
  if (songs.length !== expectedUnits.length) {
    out.push(`played ${songs.length} songs, expected ${expectedUnits.length}`);
  }
  const longestUnits = Math.max(...expectedUnits);
  const tunes: (readonly number[])[] = [];
  for (let k = 0; k < songs.length; k++) {
    const song = songs[k];
    const tag = `song ${k + 1}`;
    out.push(...singleSongRuleProblems(song, level.shells, level.kind, tag));
    if (k < expectedUnits.length) {
      const wantTaps = song3DTaps(rules.kind, expectedUnits[k]);
      if (song.length !== wantTaps) out.push(`${tag}: ${song.length} taps, expected ${wantTaps}`);
      const tune = level.kind === "twins" ? song.slice(0, song.length / 2) : song;
      tunes.push(tune);
      if (expectedUnits[k] === longestUnits) {
        const distinct = new Set(tune).size;
        const need = Math.min(expectedUnits[k], level.shells);
        if (distinct < need) out.push(`${tag}: longest song used ${distinct} distinct shells, expected ${need}`);
      }
      if (k > 0) {
        const prev = tunes[k - 1];
        if (level.kind === "growing" || level.kind === "twins") {
          for (let i = 0; i < prev.length; i++) {
            if (tune[i] !== prev[i]) {
              out.push(`${tag}: does not keep song ${k} as prefix at note ${i}`);
              break;
            }
          }
        } else if (level.kind === "response") {
          if (prev.length >= 2 && tune.length >= 2 && prev[0] === tune[0] && prev[1] === tune[1]) {
            out.push(`${tag}: shares first two notes [${tune[0]}, ${tune[1]}] with song ${k}`);
          }
        }
      }
    }
  }
  return out;
}

/** Verifies Helper's shorter songs are exact prefixes of the Helper-off songs (spec: "Song rules"). */
export function helperPrefixProblems(
  level: Song3DLevel,
  offSongs: readonly (readonly number[])[],
  onSongs: readonly (readonly number[])[],
): string[] {
  const out: string[] = [];
  if (offSongs.length !== onSongs.length) {
    out.push(`Helper off played ${offSongs.length} songs vs Helper on ${onSongs.length}`);
    return out;
  }
  for (let k = 0; k < offSongs.length; k++) {
    const offTune = level.kind === "twins" ? offSongs[k].slice(0, offSongs[k].length / 2) : offSongs[k];
    const onTune = level.kind === "twins" ? onSongs[k].slice(0, onSongs[k].length / 2) : onSongs[k];
    const want = level.kind === "word" ? offTune.length : song3DHelperUnits(offTune.length);
    if (onTune.length !== want) {
      out.push(`song ${k + 1}: Helper tune length ${onTune.length}, expected ${want}`);
      continue;
    }
    for (let i = 0; i < onTune.length; i++) {
      if (onTune[i] !== offTune[i]) {
        out.push(`song ${k + 1}: Helper tune diverges from Helper-off prefix at ${i}`);
        break;
      }
    }
  }
  return out;
}

/** Checks Free Play songs played to the window and 20 rounds past it (spec: "Song rules", "Free Play"). */
export function freeSongsProblems(
  helper: boolean,
  songs: readonly (readonly number[])[],
  expectedCount = SONG_FREE_PROOF_SONGS,
): string[] {
  const out: string[] = [];
  const win = helper ? SONG3D_HELPER_WINDOW : SONG3D_WINDOW;
  if (songs.length !== expectedCount) {
    out.push(`played ${songs.length} songs, expected ${expectedCount}`);
  }
  let windowReached = false;
  for (let k = 0; k < songs.length; k++) {
    const song = songs[k];
    const fullLen = Math.min(SONG3D_FREE_START + k, SONG3D_WINDOW);
    const wantLen = helper ? song3DHelperUnits(fullLen) : fullLen;
    const tag = `song ${k + 1}`;
    if (song.length !== wantLen) out.push(`${tag}: length ${song.length}, expected ${wantLen}`);
    if (song.length === win) windowReached = true;
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < song.length; i++) {
      const s = song[i];
      if (!Number.isInteger(s) || s < 0 || s >= 4) {
        out.push(`${tag}: shell ${s} out of range 0..3 at ${i}`);
        continue;
      }
      counts[s]++;
      if (i >= 2 && song[i - 1] === s && song[i - 2] === s) {
        out.push(`${tag}: three shell ${s} in a row at ${i}`);
      }
    }
    const cap = song3DShellCap(song.length, 4);
    for (let s = 0; s < 4; s++) {
      if (counts[s] > cap) out.push(`${tag}: shell ${s} appeared ${counts[s]} times, cap ${cap}`);
    }
    if (k > 0) {
      const prev = songs[k - 1];
      if (SONG3D_FREE_START + k <= SONG3D_WINDOW) {
        // Still growing: previous song is a prefix of current song.
        for (let i = 0; i < prev.length; i++) {
          if (song[i] !== prev[i]) {
            out.push(`${tag}: growing song diverges from previous at ${i}`);
            break;
          }
        }
      } else {
        // Sliding window: drops the first note of the previous window and appends one.
        for (let i = 0; i < prev.length - 1; i++) {
          if (song[i] !== prev[i + 1]) {
            out.push(`${tag}: sliding window diverges at ${i}`);
            break;
          }
        }
      }
    }
  }
  if (!windowReached) out.push(`never reached ${win}-note window`);
  return out;
}

/** Internal runner: applies one input, validates state, and feeds events to the child listener. */
function makeDriver(
  start: Song3DEngine,
  eng: Song3DProofEngine,
  listener: ChildListener,
  problems: string[],
  validateStates: boolean,
) {
  let state = start;
  let lastValidatedRound = start.round;
  let invalidRecorded = false;
  let touchId = 1;
  let elapsed = 0;
  if (validateStates && !validSong3DState(state.round)) {
    problems.push("initial state failed validSong3DState");
    invalidRecorded = true;
  }
  const send = (input: Song3DInput): Song3DEvent[] => {
    const { engine: next, events } = eng.reduce(state, input);
    state = next;
    if (input.type === "step") elapsed += input.ms;
    if (validateStates && !invalidRecorded && state.round !== lastValidatedRound) {
      lastValidatedRound = state.round;
      if (!validSong3DState(state.round)) {
        problems.push(`invalid state after ${input.type} at t=${elapsed}`);
        invalidRecorded = true;
      }
    }
    observeEvents(listener, events, problems);
    return events;
  };
  const pauseCycle = (): void => {
    send({ type: "pause" });
    const during = send({ type: "step", ms: PAUSE_WAIT_MS });
    if (during.length > 0) problems.push(`emitted ${during.length} events while paused`);
    send({ type: "resume" });
  };
  const toggleHelperCycle = (on: boolean): void => {
    send({ type: "pause" });
    send({ type: "helper", on });
    send({ type: "resume" });
  };
  const nextTouchId = () => touchId++;
  return {
    get state() { return state; },
    get elapsed() { return elapsed; },
    send,
    pauseCycle,
    toggleHelperCycle,
    nextTouchId,
  };
}

export type WorldPlayOptions = {
  readonly helper?: boolean;
  readonly listenOnly?: boolean;
  readonly replayOnce?: boolean;
  readonly pauseAt?: PauseMoment;
  readonly helperToggles?: readonly HelperToggle[];
  readonly engine?: Song3DProofEngine;
  readonly validateStates?: boolean;
};

/**
 * Drives a world level strictly through player inputs using a recall model (`span: 2|3|4|5|"unlimited"`).
 * The model reads the song ONLY from emitted `{ kind: "onset", by: "song" }` events.
 */
export function playWorldRound(
  level: Song3DLevel,
  seed: number,
  span: RecallSpan,
  options: WorldPlayOptions = {},
): PlayedRound {
  const eng = options.engine ?? realSongEngine;
  const helper = !!options.helper;
  const validateStates = options.validateStates ?? true;
  const rules = song3DRules(level);
  const listener = createListener();
  const problems: string[] = [];
  const pauseAt = options.pauseAt;
  let pausedOnce = false;
  let replayedOnce = false;
  let togglesApplied = 0;
  let latestEngine: Song3DEngine | null = null;
  const stepMs = pauseAt || options.helperToggles?.length ? FINE_WAIT_STEP_MS : FAST_WAIT_STEP_MS;

  try {
    const start = eng.create(rules, seed, { helper, listenOnly: !!options.listenOnly });
    latestEngine = start;
    const driver = makeDriver(start, eng, listener, problems, validateStates);

    const pendingToggles = [...(options.helperToggles ?? [])];
    const totalSongs = level.units.length;
    const midSongIndex = Math.floor(totalSongs / 2);

    const applyStartToggles = () => {
      while (pendingToggles.length && pendingToggles[0].at === "start") {
        const t = pendingToggles.shift()!;
        driver.toggleHelperCycle(t.on);
        togglesApplied++;
      }
    };

    // Optional pause or Helper toggle during opening before Song 1 starts.
    if (pauseAt === "opening" || pendingToggles.some((t) => t.at === "start")) {
      driver.send({ type: "step", ms: 1000 });
      if (pauseAt === "opening" && !pausedOnce) {
        driver.pauseCycle();
        pausedOnce = true;
      }
      applyStartToggles();
    }

    let totalTurns = 0;
    let aborted = false;
    const waitUntil = (pred: () => boolean, reason: string): boolean => {
      for (let i = 0; i < MAX_WAIT_STEPS; i++) {
        if (pred()) return true;
        driver.send({ type: "step", ms: stepMs });
        latestEngine = driver.state;
        if (!pausedOnce) {
          if (pauseAt === "playback" && listener.sawPlaybackOnset && !listener.turnReady) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "slip-show" && listener.sawShowOnset && listener.inShow) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "rest" && listener.restSeen && !listener.turnReady && !listener.ended) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "ending" && listener.endingSeen && !listener.ended) {
            driver.pauseCycle();
            pausedOnce = true;
          }
        }
        if (pred()) return true;
      }
      problems.push(reason);
      aborted = true;
      return false;
    };

    while (!listener.ended && !aborted) {
      if (!waitUntil(() => listener.turnReady || listener.ended, `stalled waiting for turn on song ${listener.songIndex + 1}`)) {
        break;
      }
      if (listener.ended) break;

      listener.turnReady = false;
      totalTurns++;
      if (totalTurns > MAX_TOTAL_TURNS) {
        problems.push(`exceeded ${MAX_TOTAL_TURNS} turns`);
        aborted = true;
        break;
      }
      if (listener.turnsOnSong > MAX_TURNS_PER_SONG) {
        if (!listener.guidedTurn && listener.slipsOnSong >= 2) {
          problems.push(
            `no guide after two slips on song ${listener.songIndex + 1} (stuck after ${listener.turnsOnSong} turns, ${listener.slipsOnSong} slips)`,
          );
        } else {
          problems.push(`guide never ended on song ${listener.songIndex + 1} (${listener.turnsOnSong} turns)`);
        }
        aborted = true;
        break;
      }
      if (listener.heard.length === 0) {
        problems.push(`turn started with no song heard on song ${listener.songIndex + 1}`);
        aborted = true;
        break;
      }

      // Optional single Replay press on Song 1's first turn (exercises the Replay player input).
      if (options.replayOnce && !replayedOnce) {
        replayedOnce = true;
        driver.send({ type: "replay" });
        latestEngine = driver.state;
        continue;
      }

      // Mid-round or end-song Helper toggles applied right at the start of the child's turn.
      while (
        pendingToggles.length &&
        ((pendingToggles[0].at === "middle" && listener.songIndex === midSongIndex) ||
          (pendingToggles[0].at === "end" && listener.songIndex === totalSongs - 1))
      ) {
        const t = pendingToggles.shift()!;
        driver.toggleHelperCycle(t.on);
        togglesApplied++;
      }

      const wasGuided = listener.guidedTurn;
      const songBefore = listener.songIndex;

      listener.slipped = false;
      listener.waveSeen = false;
      listener.restSeen = false;

      if (wasGuided) {
        // Past two slips, the model taps ONLY what the guide shows on the sand (`eng.guided`), one
        // shell at a time, never tapping from memory.
        const totalNotes = listener.heard.length;
        for (let i = 0; i < totalNotes; i++) {
          const guidedShell = eng.guided(driver.state);
          if (guidedShell === null) {
            problems.push(`guide light missing on song ${songBefore + 1} at tap ${i}`);
            aborted = true;
            break;
          }
          const id = driver.nextTouchId();
          driver.send({ type: "down", touches: [{ id, shell: guidedShell }] });
          latestEngine = driver.state;

          // Pause mid-hold: right after the song's final tap emitted `wave`, before lifting the finger.
          if (!pausedOnce && pauseAt === "hold" && listener.waveSeen && !listener.ended) {
            driver.pauseCycle();
            pausedOnce = true;
          }

          driver.send({ type: "step", ms: TAP_HOLD_MS });
          driver.send({ type: "up", ids: [id] });
          latestEngine = driver.state;

          // Pause mid-guide-turn right after the first guided tap of a song.
          if (!pausedOnce && pauseAt === "guide-turn" && i === 0 && i + 1 < totalNotes && !listener.slipped && !listener.waveSeen && !listener.endingSeen) {
            driver.pauseCycle();
            pausedOnce = true;
          }

          if (listener.slipped || listener.waveSeen || listener.endingSeen || listener.ended) {
            break;
          }
          driver.send({ type: "step", ms: TAP_GAP_MS });
        }

        if (aborted) break;
        if (listener.slipped) {
          problems.push(`unexpected slip on song ${songBefore + 1} (guided=true)`);
          break;
        }
        if (!listener.waveSeen && !listener.endingSeen && !listener.ended) {
          problems.push(`guide never ended on song ${songBefore + 1} after tapping all ${totalNotes} guided shells`);
          break;
        }
      } else {
        const { taps, expectSlip } = planTurnTaps(
          listener.heard,
          level.shells,
          level.kind,
          span,
          listener.slipsOnSong,
          false,
        );

        for (let i = 0; i < taps.length; i++) {
          const id = driver.nextTouchId();
          driver.send({ type: "down", touches: [{ id, shell: taps[i] }] });
          latestEngine = driver.state;

          // Pause mid-hold: right after the song's final tap emitted `wave`, before lifting the finger.
          if (!pausedOnce && pauseAt === "hold" && listener.waveSeen && !listener.ended) {
            driver.pauseCycle();
            pausedOnce = true;
          }

          driver.send({ type: "step", ms: TAP_HOLD_MS });
          driver.send({ type: "up", ids: [id] });
          latestEngine = driver.state;

          // Pause mid-turn right after the first tap of a song.
          if (!pausedOnce && pauseAt === "turn" && i === 0 && i + 1 < taps.length && !listener.slipped && !listener.waveSeen && !listener.endingSeen) {
            driver.pauseCycle();
            pausedOnce = true;
          }

          if (listener.slipped || listener.waveSeen || listener.endingSeen || listener.ended) {
            break;
          }
          driver.send({ type: "step", ms: TAP_GAP_MS });
        }

        if (expectSlip && !listener.slipped) {
          problems.push(`expected slip on song ${songBefore + 1} but engine did not slip`);
          break;
        }
        if (!expectSlip && listener.slipped) {
          problems.push(`unexpected slip on song ${songBefore + 1} (guided=false)`);
          break;
        }
      }
      if (listener.endingSeen && !listener.ended) {
        waitUntil(() => listener.ended, "ending never finished");
      }
    }

    latestEngine = driver.state;
    const result = eng.result(driver.state);
    if (!result) problems.push("no terminal result at round end");
    if (pauseAt && !pausedOnce) problems.push(`pause moment "${pauseAt}" was never reached`);

    return {
      ok: problems.length === 0,
      problems,
      result,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices: [],
      paused: pausedOnce,
      togglesApplied,
      engine: driver.state,
    };
  } catch (err) {
    problems.push(`engine threw: ${errorMessage(err)}`);
    return {
      ok: false,
      problems,
      result: null,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices: [],
      paused: pausedOnce,
      togglesApplied,
      engine: latestEngine,
    };
  }
}

/** Sound a Word credit scenario tested on every served seed (spec: Q5). */
export type WordCreditCase = "clean" | "one-wrong" | "two-positions" | "two-on-one";

export type WordPlayOptions = {
  readonly helper?: boolean;
  readonly creditCase?: WordCreditCase;
  readonly pauseAt?: PauseMoment;
  readonly helperToggles?: readonly HelperToggle[];
  readonly engine?: Song3DProofEngine;
  readonly validateStates?: boolean;
};

/**
 * Drives a Sound a Word level strictly through player inputs (touch-downs, releases and picture
 * picks), getting the three sounds from playback events and choosing the word from the visible
 * picture choices (`choicesOf`).
 */
export function playWordRound(
  level: Song3DLevel,
  picturePool: readonly string[],
  seed: number,
  options: WordPlayOptions = {},
): PlayedRound {
  const eng = options.engine ?? realSongEngine;
  const helper = !!options.helper;
  const creditCase = options.creditCase ?? "clean";
  const validateStates = options.validateStates ?? true;
  if (!level.word) throw new RangeError(`${level.id} is not a Sound a Word level`);
  const word = level.word;

  const listener = createListener();
  const problems: string[] = [];
  const pauseAt = options.pauseAt;
  let pausedOnce = false;
  let togglesApplied = 0;
  let choices: string[] = [];
  let latestEngine: Song3DEngine | null = null;
  const stepMs = pauseAt || options.helperToggles?.length ? FINE_WAIT_STEP_MS : FAST_WAIT_STEP_MS;
  const pendingToggles = [...(options.helperToggles ?? [])];

  try {
    const start = eng.createWord(word, picturePool, seed, { helper });
    latestEngine = start;
    const driver = makeDriver(start, eng, listener, problems, validateStates);

    if (pauseAt === "opening" || pendingToggles.some((t) => t.at === "start")) {
      driver.send({ type: "step", ms: 1000 });
      if (pauseAt === "opening" && !pausedOnce) {
        driver.pauseCycle();
        pausedOnce = true;
      }
      while (pendingToggles.length && pendingToggles[0].at === "start") {
        driver.toggleHelperCycle(pendingToggles.shift()!.on);
        togglesApplied++;
      }
    }

    const waitUntil = (pred: () => boolean, reason: string): boolean => {
      for (let i = 0; i < MAX_WAIT_STEPS; i++) {
        if (pred()) return true;
        driver.send({ type: "step", ms: stepMs });
        latestEngine = driver.state;
        if (!pausedOnce) {
          if (pauseAt === "playback" && listener.sawPlaybackOnset && !listener.turnReady) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "word-prompt-show" && listener.sawShowOnset && listener.inShow) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "ending" && listener.endingSeen && !listener.ended) {
            driver.pauseCycle();
            pausedOnce = true;
          }
        }
        if (pred()) return true;
      }
      problems.push(reason);
      return false;
    };

    if (waitUntil(() => listener.turnReady, "stalled waiting for Sound a Word turn")) {
      listener.turnReady = false;
      const heard = [...listener.heard];
      if (heard.length !== 3) {
        problems.push(`heard ${heard.length} sounds, expected 3`);
      } else {
        const tapShell = (shell: number) => {
          const id = driver.nextTouchId();
          driver.send({ type: "down", touches: [{ id, shell }] });
          driver.send({ type: "step", ms: TAP_HOLD_MS });
          driver.send({ type: "up", ids: [id] });
          latestEngine = driver.state;
        };
        const outOfOrderAt = (pos: number, offset: 1 | 2) => {
          const wrong = (heard[pos] + offset) % 3;
          listener.wrongChildTap = false;
          listener.turnReady = false;
          listener.cuedShell = null;
          tapShell(wrong);
          if (!listener.wrongChildTap) {
            problems.push(`out-of-order tap at pos ${pos} did not emit null-dot onset`);
            return false;
          }
          if (!waitUntil(() => listener.turnReady, "stalled waiting for prompt resume")) return false;
          if (listener.cuedShell !== heard[pos]) {
            problems.push(`cue shell ${listener.cuedShell} !== expected ${heard[pos]}`);
            return false;
          }
          listener.turnReady = false;
          return true;
        };

        // Apply optional middle/end Helper toggles on the child's turn.
        while (pendingToggles.length && (pendingToggles[0].at === "middle" || pendingToggles[0].at === "end")) {
          driver.toggleHelperCycle(pendingToggles.shift()!.on);
          togglesApplied++;
        }

        if (creditCase === "one-wrong") {
          outOfOrderAt(0, 1);
        } else if (creditCase === "two-on-one") {
          if (outOfOrderAt(0, 1)) outOfOrderAt(0, 2);
        } else if (creditCase === "two-positions") {
          outOfOrderAt(0, 1);
        }

        if (problems.length === 0) {
          tapShell(heard[0]);
          if (!pausedOnce && pauseAt === "turn") {
            driver.pauseCycle();
            pausedOnce = true;
          }
          driver.send({ type: "step", ms: TAP_GAP_MS });

          if (creditCase === "two-positions") {
            outOfOrderAt(1, 1);
          }
          if (problems.length === 0) {
            tapShell(heard[1]);
            driver.send({ type: "step", ms: TAP_GAP_MS });
            tapShell(heard[2]);
          }
        }
      }
    }

    choices = [...eng.choicesOf(driver.state)];
    if (problems.length === 0) {
      if (!listener.pictureSeen) {
        problems.push("picture screen never opened after 3 sounds");
      } else {
        if (!pausedOnce && pauseAt === "word-picture") {
          driver.pauseCycle();
          pausedOnce = true;
        }
        if (choices.length !== 3 || new Set(choices).size !== 3 || !choices.includes(word)) {
          problems.push(`invalid picture choices (count=${choices.length}, unique=${new Set(choices).size}, hasWord=${choices.includes(word)})`);
        } else {
          driver.send({ type: "picture", word });
          waitUntil(() => listener.ended, "stalled waiting for Sound a Word ending");
        }
      }
    }

    latestEngine = driver.state;
    const result = eng.result(driver.state);
    if (!result) problems.push("no terminal result at Sound a Word end");
    if (pauseAt && !pausedOnce) problems.push(`pause moment "${pauseAt}" was never reached`);

    return {
      ok: problems.length === 0,
      problems,
      result,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices,
      paused: pausedOnce,
      togglesApplied,
      engine: driver.state,
    };
  } catch (err) {
    problems.push(`engine threw: ${errorMessage(err)}`);
    return {
      ok: false,
      problems,
      result: null,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices,
      paused: pausedOnce,
      togglesApplied,
      engine: latestEngine,
    };
  }
}

export type FreePlayOptions = {
  readonly helper?: boolean;
  readonly songs?: number;
  readonly pauseAt?: PauseMoment;
  readonly engine?: Song3DProofEngine;
  readonly validateStates?: boolean;
};

/**
 * Drives Free Play strictly through player inputs with the unlimited-span model until `songs`
 * finished songs (default: reaching the 24/23-note window plus 20 rounds past it = 43 songs), then
 * presses Finish.
 */
export function playFreeRound(seed: number, options: FreePlayOptions = {}): PlayedRound {
  const eng = options.engine ?? realSongEngine;
  const helper = !!options.helper;
  const targetSongs = options.songs ?? SONG_FREE_PROOF_SONGS;
  const validateStates = options.validateStates ?? true;
  const listener = createListener();
  const problems: string[] = [];
  const pauseAt = options.pauseAt;
  let pausedOnce = false;
  let latestEngine: Song3DEngine | null = null;
  const stepMs = pauseAt ? FINE_WAIT_STEP_MS : FAST_WAIT_STEP_MS;

  try {
    const start = eng.create(song3DRules("endless"), seed, { helper });
    latestEngine = start;
    const driver = makeDriver(start, eng, listener, problems, validateStates);

    if (pauseAt === "opening") {
      driver.send({ type: "step", ms: 1000 });
      driver.pauseCycle();
      pausedOnce = true;
    }

    const waitUntil = (pred: () => boolean, reason: string): boolean => {
      for (let i = 0; i < MAX_WAIT_STEPS; i++) {
        if (pred()) return true;
        driver.send({ type: "step", ms: stepMs });
        latestEngine = driver.state;
        if (!pausedOnce) {
          if (pauseAt === "playback" && listener.sawPlaybackOnset && !listener.turnReady) {
            driver.pauseCycle();
            pausedOnce = true;
          } else if (pauseAt === "rest" && listener.restSeen && !listener.turnReady) {
            driver.pauseCycle();
            pausedOnce = true;
          }
        }
        if (pred()) return true;
      }
      problems.push(reason);
      return false;
    };

    while (listener.songsFinished < targetSongs && !listener.ended && problems.length === 0) {
      if (!waitUntil(() => listener.turnReady || listener.ended, `stalled at song ${listener.songIndex + 1}`)) {
        break;
      }
      if (listener.ended) break;
      listener.turnReady = false;
      const heard = [...listener.heard];
      if (heard.length === 0) {
        problems.push(`turn started with no song heard at song ${listener.songIndex + 1}`);
        break;
      }
      listener.slipped = false;
      listener.waveSeen = false;
      for (let i = 0; i < heard.length; i++) {
        const id = driver.nextTouchId();
        driver.send({ type: "down", touches: [{ id, shell: heard[i] }] });
        latestEngine = driver.state;
        if (!pausedOnce && pauseAt === "hold" && listener.waveSeen) {
          driver.pauseCycle();
          pausedOnce = true;
        }
        driver.send({ type: "step", ms: TAP_HOLD_MS });
        driver.send({ type: "up", ids: [id] });
        latestEngine = driver.state;
        if (!pausedOnce && pauseAt === "turn" && i === 0 && i + 1 < heard.length) {
          driver.pauseCycle();
          pausedOnce = true;
        }
        if (listener.slipped || listener.waveSeen || listener.ended) break;
        driver.send({ type: "step", ms: TAP_GAP_MS });
      }
      if (listener.slipped) {
        problems.push(`unlimited model slipped at song ${listener.songIndex + 1}`);
        break;
      }
      if (!listener.waveSeen) {
        problems.push(`song ${listener.songIndex + 1} did not finish after ${heard.length} taps`);
        break;
      }
    }

    if (problems.length === 0 && !listener.ended) {
      driver.send({ type: "finish" });
    }
    latestEngine = driver.state;
    const result = eng.result(driver.state);
    if (!result) problems.push("no terminal result after Finish");
    if (pauseAt && !pausedOnce) problems.push(`pause moment "${pauseAt}" was never reached`);

    return {
      ok: problems.length === 0,
      problems,
      result,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices: [],
      paused: pausedOnce,
      togglesApplied: 0,
      engine: driver.state,
    };
  } catch (err) {
    problems.push(`engine threw: ${errorMessage(err)}`);
    return {
      ok: false,
      problems,
      result: null,
      slips: listener.totalSlips,
      guidedSongs: listener.guidedSongs,
      playedSongs: listener.playedSongs,
      totalFinishedTaps: listener.totalFinishedTaps,
      choices: [],
      paused: pausedOnce,
      togglesApplied: 0,
      engine: latestEngine,
    };
  }
}

// ---- Proof checks (each returns problems; empty means proved) ----

const tagProblem = (prefix: string, msg: string) => (msg.startsWith(prefix) ? msg : `${prefix}: ${msg}`);

/** Checks a Flow run (unlimited span) on a world level: 3 stars, 0 slips, song rules, exact score. */
export function proveWorldFlow(
  level: Song3DLevel,
  seed: number,
  helper: boolean,
  engine: Song3DProofEngine = realSongEngine,
): { readonly run: PlayedRound; readonly problems: readonly string[] } {
  const prefix = `${level.id} seed=${seed} span=unlimited (helper=${helper})`;
  const run = playWorldRound(level, seed, "unlimited", { helper, engine });
  const raw = [...run.problems, ...levelSongsProblems(level, helper, run.playedSongs)];
  const r = run.result;
  if (!r || !r.cleared) raw.push("Flow did not clear");
  else {
    if (r.stars !== 3) raw.push(`Flow earned ${r.stars} stars, expected 3`);
    if (r.helped) raw.push("Flow reported helped=true");
    if (r.facts.replays !== 0) raw.push(`Flow had ${r.facts.replays} replays`);
    const wantScore = run.totalFinishedTaps * 10;
    if (r.score !== wantScore) raw.push(`score ${r.score} !== ${wantScore}`);
  }
  if (run.slips !== 0) raw.push(`Flow had ${run.slips} slips`);
  return { run, problems: raw.map((p) => tagProblem(prefix, p)) };
}

/** Checks one recall-model run (span 2, 3, 4 or 5) against the spec's recall-model table row. */
export function proveWorldRecall(
  level: Song3DLevel,
  seed: number,
  span: NumericSpan,
  helper: boolean,
  options: { readonly listenOnly?: boolean; readonly engine?: Song3DProofEngine } = {},
): { readonly run: PlayedRound; readonly expected: SpecRecallCell; readonly problems: readonly string[] } {
  const prefix = `${level.id} seed=${seed} span=${span} (helper=${helper})`;
  const run = playWorldRound(level, seed, span, { helper, listenOnly: options.listenOnly, engine: options.engine });
  const expected = specRecallCell(level, span, helper);
  const raw = [...run.problems, ...levelSongsProblems(level, helper, run.playedSongs)];
  const r = run.result;
  if (run.guidedSongs !== expected.guided) {
    raw.push(`${run.guidedSongs} guided songs, expected ${expected.guided}`);
  }
  if (!r || !r.cleared) {
    raw.push("did not clear");
  } else {
    if (r.stars < 1) raw.push(`earned ${r.stars} stars (< 1)`);
    if (run.slips > expected.slips) {
      raw.push(`${run.slips} slips exceeds spec ${expected.slips}`);
    }
    if (r.stars < expected.stars) {
      raw.push(`${r.stars} stars harder than spec ${expected.stars}`);
    }
    if (run.guidedSongs > 0 && !r.helped) {
      raw.push("guided round reported helped=false");
    }
    if (run.guidedSongs === 0 && r.helped) {
      raw.push("unguided round reported helped=true");
    }
    if (r.facts.replays !== 0) {
      raw.push(`${r.facts.replays} replays, expected 0`);
    }
    const wantScore = run.totalFinishedTaps * 10;
    if (r.score !== wantScore) {
      raw.push(`score ${r.score} !== ${wantScore}`);
    }
  }
  return { run, expected, problems: raw.map((p) => tagProblem(prefix, p)) };
}

/** Checks Sound a Word Flow (clean) and Q5 credit rules on one seed. */
export function proveWordSeed(
  level: Song3DLevel,
  picturePool: readonly string[],
  seed: number,
  helper: boolean,
  engine: Song3DProofEngine = realSongEngine,
): { readonly problems: readonly string[] } {
  const prefix = `${level.id} seed=${seed} span=unlimited (helper=${helper})`;
  const problems: string[] = [];
  const cases: readonly { readonly name: WordCreditCase; readonly wantHelped: boolean }[] = [
    { name: "clean", wantHelped: false },
    { name: "one-wrong", wantHelped: false },
    { name: "two-positions", wantHelped: true },
    { name: "two-on-one", wantHelped: false },
  ];
  for (const tc of cases) {
    const run = playWordRound(level, picturePool, seed, { helper, creditCase: tc.name, engine });
    const casePrefix = `${prefix} [${tc.name}]`;
    for (const p of run.problems) problems.push(tagProblem(casePrefix, p));
    if (run.playedSongs.length !== 1 || run.playedSongs[0].join(",") !== "0,1,2") {
      problems.push(tagProblem(casePrefix, `played [${run.playedSongs.map((s) => s.join(",")).join(";")}] instead of [0,1,2]`));
    }
    const r = run.result;
    if (!r || !r.cleared) {
      problems.push(tagProblem(casePrefix, "did not clear"));
      continue;
    }
    if (r.stars !== 3) problems.push(tagProblem(casePrefix, `${r.stars} stars, expected 3`));
    if (r.helped !== tc.wantHelped) {
      problems.push(tagProblem(casePrefix, `helped=${r.helped}, expected ${tc.wantHelped}`));
    }
    if (r.score !== 130) problems.push(tagProblem(casePrefix, `score ${r.score}, expected 130`));
    if (run.slips !== 0) problems.push(tagProblem(casePrefix, `${run.slips} slips, expected 0`));
  }
  return { problems };
}

/** Checks Free Play to the 24/23-note window plus 20 rounds past it (spec: "Free Play", H6, H13). */
export function proveFreeSeed(
  seed: number,
  helper: boolean,
  songs = SONG_FREE_PROOF_SONGS,
  engine: Song3DProofEngine = realSongEngine,
): { readonly run: PlayedRound; readonly problems: readonly string[] } {
  const prefix = `endless seed=${seed} span=unlimited (helper=${helper})`;
  const run = playFreeRound(seed, { helper, songs, engine });
  const raw = [...run.problems, ...freeSongsProblems(helper, run.playedSongs, songs)];
  const r = run.result;
  if (!r || r.outcome !== "stopped") {
    raw.push(`outcome=${r?.outcome}, expected stopped`);
  } else {
    const wantScore = run.totalFinishedTaps * 10;
    if (r.score !== wantScore) {
      raw.push(`score ${r.score} !== ${wantScore}`);
    }
  }
  return { run, problems: raw.map((p) => tagProblem(prefix, p)) };
}

/**
 * Pause invariance: compares an unpaused round against the exact same round paused at `moment`
 * (for 5 s with zero events emitted) and resumed. Outcomes and final round record must match.
 */
export function provePauseInvariance(
  level: Song3DLevel,
  seed: number,
  span: RecallSpan,
  helper: boolean,
  moment: PauseMoment,
  picturePool: readonly string[] = [],
  engine: Song3DProofEngine = realSongEngine,
): readonly string[] {
  const prefix = `${level.id} seed=${seed} span=${span} (helper=${helper}) pause=${moment}`;
  const isWord = level.kind === "word";
  const wordCase: WordCreditCase = moment === "word-prompt-show" ? "one-wrong" : "clean";
  const plain = isWord
    ? playWordRound(level, picturePool, seed, { helper, creditCase: wordCase, engine })
    : playWorldRound(level, seed, span, { helper, engine });
  const paused = isWord
    ? playWordRound(level, picturePool, seed, { helper, creditCase: wordCase, pauseAt: moment, engine })
    : playWorldRound(level, seed, span, { helper, pauseAt: moment, engine });
  const raw = [...plain.problems, ...paused.problems];
  if (!paused.paused) raw.push("pause never triggered");
  if (JSON.stringify(paused.result) !== JSON.stringify(plain.result)) {
    raw.push(`result ${JSON.stringify(paused.result)} !== ${JSON.stringify(plain.result)}`);
  }
  if (paused.slips !== plain.slips || paused.guidedSongs !== plain.guidedSongs || paused.totalFinishedTaps !== plain.totalFinishedTaps) {
    raw.push("counters differ");
  }
  if (JSON.stringify(paused.playedSongs) !== JSON.stringify(plain.playedSongs)) {
    raw.push("played songs changed across pause");
  }
  return raw.map((p) => tagProblem(prefix, p));
}

/**
 * Mid-round Helper invariance: switches Helper at start, middle, and/or end of a round and checks
 * that the round stays finishable, never jumps a song's units by 2, and obeys per-song rules.
 * In worlds, Helper marks the engine result as helped. In Sound a Word, the screen
 * records Helper practice and the engine's reading-help credit stays the same.
 */
export function proveHelperInvariance(
  level: Song3DLevel,
  seed: number,
  startHelper: boolean,
  toggles: readonly HelperToggle[],
  span: RecallSpan = 3,
  picturePool: readonly string[] = [],
  engine: Song3DProofEngine = realSongEngine,
): readonly string[] {
  const prefix = `${level.id} seed=${seed} span=${span} (helper=${startHelper})`;
  const isWord = level.kind === "word";
  const run = isWord
    ? playWordRound(level, picturePool, seed, { helper: startHelper, helperToggles: toggles, engine })
    : playWorldRound(level, seed, span, { helper: startHelper, helperToggles: toggles, engine });
  const raw = [...run.problems];
  if (run.togglesApplied !== toggles.length) {
    raw.push(`applied ${run.togglesApplied} of ${toggles.length} Helper toggles`);
  }
  const r = run.result;
  if (!r || !r.cleared) {
    raw.push("round with Helper toggles did not clear");
  } else {
    if (r.stars < 1) raw.push(`earned ${r.stars} stars (< 1)`);
    if (isWord) {
      const plain = playWordRound(level, picturePool, seed, { helper: startHelper, engine });
      raw.push(...plain.problems);
      if (!plain.result?.cleared) raw.push("round without Helper toggles did not clear");
      else if (r.helped !== plain.result.helped) raw.push("Helper switched mid-round changed word reading-help credit");
    } else if (!r.helped) raw.push("Helper switched mid-round did not report helped=true");
    const wantScore = run.totalFinishedTaps * 10 + (isWord ? 100 : 0);
    if (r.score !== wantScore) raw.push(`score ${r.score} !== ${wantScore}`);
  }
  if (!isWord) {
    if (run.playedSongs.length !== level.units.length) {
      raw.push(`played ${run.playedSongs.length} songs, expected ${level.units.length}`);
    }
    let prevUnits: number | null = null;
    for (let k = 0; k < run.playedSongs.length; k++) {
      const song = run.playedSongs[k];
      raw.push(...singleSongRuleProblems(song, level.shells, level.kind, `song ${k + 1}`));
      const units = unitsOfHeard(level.kind, song.length);
      if (prevUnits !== null && units - prevUnits > 1) {
        raw.push(`song ${k + 1}: jumped by ${units - prevUnits} units (${prevUnits} -> ${units})`);
      }
      prevUnits = units;
    }
  }
  return raw.map((p) => tagProblem(prefix, p));
}

/** Minimal summary of one Flow run, passed to `classifyCandidateFlow`. */
export type FlowRunSummary = {
  readonly cleared: boolean;
  readonly problems: readonly string[];
  readonly playedSongs: readonly (readonly number[])[];
};

export type CandidateFlowClassification =
  | { readonly kind: "pass" }
  | { readonly kind: "skip"; readonly songRuleProblems: readonly string[] }
  | { readonly kind: "stop"; readonly proofProblems: readonly string[] };

/**
 * Pure classification of a candidate seed's Flow runs (Helper off and on) before recall checks:
 * - A Flow run counts as "finished" ONLY when it reached its ending (`cleared === true`), played
 *   the expected number of songs, AND reported zero run-level problems (no invalid state, stall,
 *   missing `wave`/`turn`, picture-choice fault, or thrown engine error).
 * - Any unfinished run or non-empty `run.problems` returns `"stop"` immediately, BEFORE song rules
 *   are evaluated, so an engine or state bug can never be hidden as a song-rule skip.
 * - Only when both Flow runs finished cleanly are song rules checked; a violation returns `"skip"`.
 */
export function classifyCandidateFlow(
  level: Song3DLevel,
  seed: number,
  flowOff: FlowRunSummary,
  flowOn: FlowRunSummary,
): CandidateFlowClassification {
  const offPrefix = `${level.id} seed=${seed} span=unlimited (helper=false)`;
  const onPrefix = `${level.id} seed=${seed} span=unlimited (helper=true)`;

  if (level.kind === "word") {
    const offFinished = flowOff.cleared && flowOff.playedSongs.length === 1 && flowOff.problems.length === 0;
    const onFinished = flowOn.cleared && flowOn.playedSongs.length === 1 && flowOn.problems.length === 0;
    if (!offFinished || !onFinished) {
      const proofProblems: string[] = [
        ...flowOff.problems.map((p) => tagProblem(`${offPrefix} [clean]`, p)),
        ...flowOn.problems.map((p) => tagProblem(`${onPrefix} [clean]`, p)),
      ];
      if (!flowOff.cleared) proofProblems.push(tagProblem(`${offPrefix} [clean]`, "did not clear"));
      if (!flowOn.cleared) proofProblems.push(tagProblem(`${onPrefix} [clean]`, "did not clear"));
      if (flowOff.cleared && flowOff.playedSongs.length !== 1) {
        proofProblems.push(tagProblem(`${offPrefix} [clean]`, `played ${flowOff.playedSongs.length} songs, expected 1`));
      }
      if (flowOn.cleared && flowOn.playedSongs.length !== 1) {
        proofProblems.push(tagProblem(`${onPrefix} [clean]`, `played ${flowOn.playedSongs.length} songs, expected 1`));
      }
      return { kind: "stop", proofProblems };
    }
    const songRuleProblems: string[] = [];
    if (flowOff.playedSongs[0].join(",") !== "0,1,2") {
      songRuleProblems.push(tagProblem(offPrefix, `played [${flowOff.playedSongs[0].join(",")}] instead of [0,1,2]`));
    }
    if (flowOn.playedSongs[0].join(",") !== "0,1,2") {
      songRuleProblems.push(tagProblem(onPrefix, `played [${flowOn.playedSongs[0].join(",")}] instead of [0,1,2]`));
    }
    return songRuleProblems.length > 0 ? { kind: "skip", songRuleProblems } : { kind: "pass" };
  }

  const offFinished = flowOff.cleared && flowOff.playedSongs.length === level.units.length && flowOff.problems.length === 0;
  const onFinished = flowOn.cleared && flowOn.playedSongs.length === level.units.length && flowOn.problems.length === 0;
  if (!offFinished || !onFinished) {
    const proofProblems: string[] = [
      ...flowOff.problems.map((p) => tagProblem(offPrefix, p)),
      ...flowOn.problems.map((p) => tagProblem(onPrefix, p)),
    ];
    if (!flowOff.cleared) proofProblems.push(tagProblem(offPrefix, "Flow did not clear"));
    if (!flowOn.cleared) proofProblems.push(tagProblem(onPrefix, "Flow did not clear"));
    if (flowOff.cleared && flowOff.playedSongs.length !== level.units.length) {
      proofProblems.push(tagProblem(offPrefix, `played ${flowOff.playedSongs.length} songs, expected ${level.units.length}`));
    }
    if (flowOn.cleared && flowOn.playedSongs.length !== level.units.length) {
      proofProblems.push(tagProblem(onPrefix, `played ${flowOn.playedSongs.length} songs, expected ${level.units.length}`));
    }
    return { kind: "stop", proofProblems };
  }

  const songRuleProblems = [
    ...levelSongsProblems(level, false, flowOff.playedSongs).map((p) => tagProblem(offPrefix, p)),
    ...levelSongsProblems(level, true, flowOn.playedSongs).map((p) => tagProblem(onPrefix, p)),
    ...helperPrefixProblems(level, flowOff.playedSongs, flowOn.playedSongs).map((p) =>
      tagProblem(`${level.id} seed=${seed} span=unlimited (helper=both)`, p),
    ),
  ];
  return songRuleProblems.length > 0 ? { kind: "skip", songRuleProblems } : { kind: "pass" };
}

/**
 * Verifies a single candidate seed for a scored level, separating song-rule breaks (the ONLY
 * reason a candidate seed may be skipped, per spec "Fairness and proved seeds" -> "Rules") from
 * proof failures (Flow completion, invalid state, thrown engine error, picture choices, recall
 * table, never-stuck, Q5 credit, dares), which stop loudly with level, seed, span and Helper.
 */
export function proveCandidateSeed(
  level: Song3DLevel,
  seed: number,
  picturePool: readonly string[],
  engine: Song3DProofEngine = realSongEngine,
): { readonly ok: boolean; readonly songRuleProblems: readonly string[]; readonly proofProblems: readonly string[] } {
  if (level.kind === "word") {
    const cleanOff = playWordRound(level, picturePool, seed, { helper: false, creditCase: "clean", engine });
    const cleanOn = playWordRound(level, picturePool, seed, { helper: true, creditCase: "clean", engine });
    const cls = classifyCandidateFlow(
      level,
      seed,
      { cleared: Boolean(cleanOff.result?.cleared), problems: cleanOff.problems, playedSongs: cleanOff.playedSongs },
      { cleared: Boolean(cleanOn.result?.cleared), problems: cleanOn.problems, playedSongs: cleanOn.playedSongs },
    );
    if (cls.kind === "stop") return { ok: false, songRuleProblems: [], proofProblems: cls.proofProblems };
    if (cls.kind === "skip") return { ok: false, songRuleProblems: cls.songRuleProblems, proofProblems: [] };
    const proofProblems = [
      ...proveWordSeed(level, picturePool, seed, false, engine).problems,
      ...proveWordSeed(level, picturePool, seed, true, engine).problems,
    ];
    return { ok: proofProblems.length === 0, songRuleProblems: [], proofProblems };
  }

  const flowOff = proveWorldFlow(level, seed, false, engine);
  const flowOn = proveWorldFlow(level, seed, true, engine);
  const cls = classifyCandidateFlow(
    level,
    seed,
    { cleared: Boolean(flowOff.run.result?.cleared), problems: flowOff.run.problems, playedSongs: flowOff.run.playedSongs },
    { cleared: Boolean(flowOn.run.result?.cleared), problems: flowOn.run.problems, playedSongs: flowOn.run.playedSongs },
  );
  if (cls.kind === "stop") return { ok: false, songRuleProblems: [], proofProblems: cls.proofProblems };
  if (cls.kind === "skip") return { ok: false, songRuleProblems: cls.songRuleProblems, proofProblems: [] };

  const proofProblems = [...flowOff.problems, ...flowOn.problems];
  const isDare = (SONG_DARE_LEVELS as readonly string[]).includes(level.id);
  for (const span of [2, 3, 4, 5] as const) {
    for (const helper of SONG_HELPERS) {
      const listenOnly = isDare && (span === 3 || span === 4);
      proofProblems.push(...proveWorldRecall(level, seed, span, helper, { listenOnly, engine }).problems);
    }
  }
  return { ok: proofProblems.length === 0, songRuleProblems: [], proofProblems };
}

/**
 * Deterministically finds `count` distinct passing seeds for `level` from `songCandidates(start)`.
 * Skips a candidate ONLY when it breaks a song rule; any other proof failure (Flow, invalid state,
 * engine throw, recall table, never-stuck, Q5 credit, dares) throws loudly with level, seed, span
 * and Helper setting so a harder level or broken engine can never be hidden by choosing easier
 * seeds. Also throws loudly (naming the first skipped seed and its first song-rule problem) if
 * `count` passing seeds are not found within `maxTries` candidates.
 */
export function findLevelSeeds(
  level: Song3DLevel,
  levelIndex: number,
  picturePool: readonly string[],
  options: {
    readonly count?: number;
    readonly maxTries?: number;
    readonly engine?: Song3DProofEngine;
    readonly checkCandidate?: typeof proveCandidateSeed;
  } = {},
): { readonly seeds: readonly number[]; readonly tried: number; readonly skipped: number } {
  const count = options.count ?? SONG_POOL_SIZE;
  const maxTries = options.maxTries ?? 400;
  const eng = options.engine ?? realSongEngine;
  const checkFn = options.checkCandidate ?? proveCandidateSeed;
  const seeds: number[] = [];
  let tried = 0;
  let skipped = 0;
  let firstSkipped: { readonly seed: number; readonly reason: string } | null = null;
  for (const seed of songCandidates(SONG_CANDIDATE_BASE + levelIndex * 977)) {
    if (seeds.length === count) break;
    if (++tried > maxTries) {
      const detail = firstSkipped
        ? ` (first skipped: ${firstSkipped.reason.includes(`seed=${firstSkipped.seed}`) ? firstSkipped.reason : `seed=${firstSkipped.seed}: ${firstSkipped.reason}`})`
        : "";
      throw new Error(`${level.id}: only found ${seeds.length} of ${count} passing seeds in ${maxTries} candidates${detail}`);
    }
    if (seeds.includes(seed)) continue;
    const check = checkFn(level, seed, picturePool, eng);
    if (check.proofProblems.length > 0) {
      throw new Error(`proof failed (not a song-rule break): ${check.proofProblems.slice(0, 3).join("; ")}`);
    }
    if (check.songRuleProblems.length > 0) {
      firstSkipped ??= { seed, reason: check.songRuleProblems[0] };
      skipped++;
      continue;
    }
    seeds.push(seed);
  }
  return { seeds, tried, skipped };
}

/** Summarized recall-model measurements across all served seeds for reporting against the spec table. */
export type RecallCellRange = {
  readonly minSlips: number;
  readonly maxSlips: number;
  readonly minStars: number;
  readonly maxStars: number;
  readonly minGuided: number;
  readonly maxGuided: number;
};

export type RecallRowSummary = {
  readonly row: RecallRowId;
  readonly levels: number;
  readonly off: Readonly<Record<NumericSpan, RecallCellRange>>;
  readonly on: Readonly<Record<NumericSpan, RecallCellRange>>;
};

export type FullProofCounts = {
  readonly flow: number;
  readonly recallTable: number;
  readonly neverStuck: number;
  readonly wordCreditSeeds: number;
  readonly wordCreditRounds: number;
  readonly dares: number;
  readonly freePlay: number;
  readonly total: number;
};

/**
 * Runs the entire ~4,050-round proof suite on a pool `{ levels, endless }`:
 * - 896 Flow rounds (56 levels × 8 seeds × 2 helpers);
 * - 2,304 Recall-table rounds (48 world levels × 8 seeds × 3 spans [3,4,5] × 2 helpers);
 * - 768 Never-stuck rounds (48 world levels × 8 seeds × span 2 × 2 helpers);
 * - 64 Sound a Word seeds (8 × 8 × 3 credit scenarios);
 * - 64 Dare rounds (2 dare levels × 8 seeds × 2 spans [3,4] × 2 helpers, `listenOnly: true`);
 * - 16 Free Play rounds (8 fixed seeds × 2 helpers, to window + 20 rounds past it).
 */
export function runFullPoolProof(
  pool: { readonly levels: Readonly<Record<string, readonly number[]>>; readonly endless: readonly number[] },
  picturePool: readonly string[],
  options: { readonly samplePerLevel?: number; readonly engine?: Song3DProofEngine } = {},
): { readonly problems: readonly string[]; readonly counts: FullProofCounts; readonly table: readonly RecallRowSummary[] } {
  const eng = options.engine ?? realSongEngine;
  const limit = options.samplePerLevel ?? SONG_POOL_SIZE;
  const problems: string[] = [];
  let flow = 0, recallTable = 0, neverStuck = 0, wordCreditSeeds = 0, wordCreditRounds = 0, dares = 0, freePlay = 0;

  type Acc = { minSlips: number; maxSlips: number; minStars: number; maxStars: number; minGuided: number; maxGuided: number };
  const initAcc = (): Acc => ({ minSlips: Infinity, maxSlips: -1, minStars: 4, maxStars: -1, minGuided: Infinity, maxGuided: -1 });
  const rows = new Map<RecallRowId, { levels: Set<LevelId>; off: Record<NumericSpan, Acc>; on: Record<NumericSpan, Acc> }>();
  for (const row of SPEC_RECALL_ROW_ORDER) {
    rows.set(row, {
      levels: new Set<LevelId>(),
      off: { 2: initAcc(), 3: initAcc(), 4: initAcc(), 5: initAcc() },
      on: { 2: initAcc(), 3: initAcc(), 4: initAcc(), 5: initAcc() },
    });
  }
  const record = (level: Song3DLevel, span: NumericSpan, helper: boolean, slips: number, stars: number, guided: number) => {
    const entry = rows.get(recallRowOf(level))!;
    entry.levels.add(level.id);
    const acc = (helper ? entry.on : entry.off)[span];
    if (slips < acc.minSlips) acc.minSlips = slips;
    if (slips > acc.maxSlips) acc.maxSlips = slips;
    if (stars < acc.minStars) acc.minStars = stars;
    if (stars > acc.maxStars) acc.maxStars = stars;
    if (guided < acc.minGuided) acc.minGuided = guided;
    if (guided > acc.maxGuided) acc.maxGuided = guided;
  };

  for (const level of SONG_SERVED_LEVELS) {
    const allSeeds = pool.levels[level.id] ?? [];
    if (allSeeds.length !== SONG_POOL_SIZE || new Set(allSeeds).size !== SONG_POOL_SIZE) {
      problems.push(`${level.id}: expected ${SONG_POOL_SIZE} distinct seeds, got ${allSeeds.length}`);
      continue;
    }
    const seeds = allSeeds.slice(0, limit);
    if (level.kind === "word") {
      for (const seed of seeds) {
        for (const helper of SONG_HELPERS) {
          const prefix = `${level.id} seed=${seed} span=unlimited (helper=${helper}) [clean]`;
          const clean = playWordRound(level, picturePool, seed, { helper, creditCase: "clean", engine: eng });
          flow++;
          for (const p of clean.problems) problems.push(tagProblem(prefix, p));
          if (!clean.result?.cleared || clean.result.stars !== 3 || clean.result.helped || clean.result.score !== 130) {
            problems.push(tagProblem(prefix, "invalid clean result"));
          }
        }
        // Q5 credit rules: 1 wrong tap (helped=false), 2 positions (helped=true), 2 wrong taps on 1 sound (helped=false).
        wordCreditSeeds++;
        for (const tc of [
          { name: "one-wrong" as const, wantHelped: false },
          { name: "two-positions" as const, wantHelped: true },
          { name: "two-on-one" as const, wantHelped: false },
        ]) {
          const prefix = `${level.id} seed=${seed} span=unlimited (helper=false) [${tc.name}]`;
          const run = playWordRound(level, picturePool, seed, { helper: false, creditCase: tc.name, engine: eng });
          wordCreditRounds++;
          for (const p of run.problems) problems.push(tagProblem(prefix, p));
          if (!run.result?.cleared || run.result.stars !== 3 || run.result.helped !== tc.wantHelped || run.result.score !== 130) {
            problems.push(tagProblem(prefix, "credit rule mismatch"));
          }
        }
      }
      continue;
    }

    for (const seed of seeds) {
      const fOff = proveWorldFlow(level, seed, false, eng);
      const fOn = proveWorldFlow(level, seed, true, eng);
      flow += 2;
      problems.push(
        ...fOff.problems,
        ...fOn.problems,
        ...helperPrefixProblems(level, fOff.run.playedSongs, fOn.run.playedSongs).map((p) =>
          tagProblem(`${level.id} seed=${seed} span=unlimited (helper=both)`, p),
        ),
      );

      for (const span of [3, 4, 5] as const) {
        for (const helper of SONG_HELPERS) {
          const res = proveWorldRecall(level, seed, span, helper, { engine: eng });
          recallTable++;
          problems.push(...res.problems);
          record(level, span, helper, res.run.slips, res.run.result?.stars ?? 0, res.run.guidedSongs);
        }
      }

      for (const helper of SONG_HELPERS) {
        const res = proveWorldRecall(level, seed, 2, helper, { engine: eng });
        neverStuck++;
        problems.push(...res.problems);
        record(level, 2, helper, res.run.slips, res.run.result?.stars ?? 0, res.run.guidedSongs);
      }
    }
  }

  // Dares: all 8 seeds of w1-6 and w3-6, Helper off and on, spans 3 and 4, listenOnly=true (64 rounds).
  for (const id of SONG_DARE_LEVELS) {
    const level = song3DLevel(id);
    const seeds = (pool.levels[id] ?? []).slice(0, limit);
    for (const seed of seeds) {
      for (const span of [3, 4] as const) {
        for (const helper of SONG_HELPERS) {
          const res = proveWorldRecall(level, seed, span, helper, { listenOnly: true, engine: eng });
          dares++;
          problems.push(...res.problems);
        }
      }
    }
  }

  // Free Play: 8 fixed seeds, Helper off and on, to window + 20 rounds past it (16 rounds).
  const freeSeeds = pool.endless.slice(0, limit);
  if (pool.endless.length !== SONG_POOL_SIZE || new Set(pool.endless).size !== SONG_POOL_SIZE) {
    problems.push(`Free Play: expected ${SONG_POOL_SIZE} distinct fixed seeds, got ${pool.endless.length}`);
  }
  for (const seed of freeSeeds) {
    for (const helper of SONG_HELPERS) {
      const res = proveFreeSeed(seed, helper, SONG_FREE_PROOF_SONGS, eng);
      freePlay++;
      problems.push(...res.problems);
    }
  }

  const table: RecallRowSummary[] = SPEC_RECALL_ROW_ORDER.map((row) => {
    const entry = rows.get(row)!;
    return { row, levels: entry.levels.size, off: entry.off, on: entry.on };
  });
  const total = flow + recallTable + neverStuck + dares + freePlay;
  return {
    problems,
    counts: { flow, recallTable, neverStuck, wordCreditSeeds, wordCreditRounds, dares, freePlay, total },
    table,
  };
}
