/**
 * The 3D Shell Song round state and its validator (spec: "Score, stars, saves and dares", "Helper").
 *
 * A state carries the rules its round started with, and `validSong3DState` checks the state against
 * those rules alone, never against today's level table, so a retuned table never makes an earlier
 * state invalid. Shell Song saves nothing in the middle of a round; this validator guards the engine.
 *
 * What it holds strictly:
 * - the rules: 3 to 6 shells, the kind of song, and song lengths that fit the kind;
 * - the current song is exactly the one the generator draws from the round's seed, at the length
 *   Helper's record gives it;
 * - the score is 10 points for every tap of every finished song, once (ruling H6), plus 100 for
 *   Sound a Word's picture;
 * - Free Play's hearts: 3, or 5 with Helper, each slip spending one; no hearts anywhere else.
 *
 * The engine's later steps (timing, holds, slips, the guide, Sound a Word's pictures) add their own
 * fields to this shape, and their checks here, as they land.
 */
import { createLives, validLives, type Lives } from "../../../lives";
import { SONG3D_FREE_START, SONG3D_WINDOW, song3DDrawable, song3DSong, song3DSongTaps, type Song3DRules } from "./generator";
import { SONG3D_MAX_SHELLS, SONG3D_MIN_SHELLS } from "./shells";

/**
 * - `watch`: the song plays; `repeat`: the child's turn;
 * - `picture`: Sound a Word's picture choice, after the three sounds;
 * - `cleared`: a level finished; `over`: Free Play's last heart went; `stopped`: Free Play's Finish.
 */
export type Song3DPhase = "watch" | "repeat" | "picture" | "cleared" | "over" | "stopped";

export type Song3DState = {
  readonly version: 3;
  /** The rules the round started with. */
  readonly rules: Song3DRules;
  /** The round's seed: every song is drawn from it. */
  readonly seed: number;
  /** Helper now. */
  readonly helper: boolean;
  /**
   * The first song played at Helper's lengths, or null if Helper's lengths never applied. 0 when the
   * round starts with Helper. Turning Helper on shortens the next song; turning it off keeps Helper's
   * lengths to the end of the round, so a song never jumps by two. Always null in Sound a Word, where
   * Helper lights the next shell and never shortens the word.
   */
  readonly shortFrom: number | null;
  /** The current song, from 0. In Free Play, the songs finished so far. */
  readonly song: number;
  /** The current song's shells, as the child taps them. */
  readonly pattern: readonly number[];
  /** Taps of the current song played back correctly. */
  readonly cursor: number;
  readonly phase: Song3DPhase;
  readonly slips: number;
  /** Times the child pressed Replay. Automatic replays don't count. */
  readonly replays: number;
  readonly score: number;
  readonly helped: boolean;
  /** Free Play's hearts; null in the worlds and Sound a Word, which have none. */
  readonly lives: Lives | null;
};

export const SONG3D_STATE_VERSION = 3;
/** Every count and the score stop here. */
export const SONG3D_COUNT_MAX = 99_999_999;
/** The most songs a round's rules may hold: a growing song from 2 notes to the 24-note window. */
export const SONG3D_MAX_SONGS = SONG3D_WINDOW - SONG3D_FREE_START + 1;

const isShort = (shortFrom: number | null, song: number) => shortFrom !== null && song >= shortFrom;

/** A round's opening state. */
export function createSong3DState(rules: Song3DRules, seed: number, helper = false): Song3DState {
  const s = seed >>> 0, shortFrom = helper && rules.mode !== "word" ? 0 : null;
  return { version: SONG3D_STATE_VERSION, rules, seed: s, helper, shortFrom, song: 0, pattern: song3DSong(rules, s, 0, isShort(shortFrom, 0)), cursor: 0, phase: "watch", slips: 0, replays: 0, score: 0, helped: false, lives: rules.mode === "free" ? createLives(helper) : null };
}

/** Taps in Free Play's first `n` songs: 2, 3 … up to the window, then the window each round; Helper's one shorter, never below 2. */
function freeTaps(n: number, short: boolean): number {
  const growing = Math.min(n, SONG3D_WINDOW - SONG3D_FREE_START + 1), full = growing * (2 * SONG3D_FREE_START + growing - 1) / 2 + (n - growing) * SONG3D_WINDOW;
  return short ? full - n + Math.min(n, 1) : full;
}

/** Taps in songs `from` (inclusive) to `to` (exclusive), each at the length Helper's record gives it. */
function tapsBetween(rules: Song3DRules, from: number, to: number, shortFrom: number | null): number {
  if (to <= from) return 0;
  if (rules.mode === "free") {
    const split = shortFrom === null ? to : Math.min(Math.max(shortFrom, from), to), span = (a: number, b: number, short: boolean) => freeTaps(b, short) - freeTaps(a, short);
    return span(from, split, false) + span(split, to, true);
  }
  let taps = 0;
  for (let k = from; k < to; k++) taps += song3DSongTaps(rules, k, isShort(shortFrom, k));
  return taps;
}

/** The score a state must hold: every finished song's taps × 10, once, and Sound a Word's 100 for its picture. */
export function song3DExpectedScore(s: Pick<Song3DState, "rules" | "song" | "shortFrom" | "pattern" | "cursor" | "phase">): number {
  const finished = s.cursor === s.pattern.length ? 1 : 0, taps = tapsBetween(s.rules, 0, s.song + finished, s.shortFrom);
  return Math.min(SONG3D_COUNT_MAX, taps * 10 + (s.rules.mode === "word" && s.phase === "cleared" ? 100 : 0));
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: string) => Object.keys(v).sort().join() === expected;
const integer = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Rules already checked for drawable songs: the check is a search. */
const drawable = new Map<string, boolean>();

/**
 * Rules a round can start with: 3 to 6 shells, and song lengths that fit the kind of song. Lengths are
 * never compared with the level table, so a retuned table still passes.
 * - Every song is at least 2 notes (Helper never goes below 2) and at most the 24-note window.
 * - Growing songs and World 5's tunes grow by one note a round.
 * - World 4's new songs are each the same length as the last or one note longer.
 * - The generator can draw the songs under every song rule. A few retunes can't keep them all at
 *   once (a tune growing to 6 notes, played twice on 3 shells), and those rules are refused.
 * - Sound a Word is three shells holding one three-letter word's three sounds.
 */
export function validSong3DRules(v: unknown): v is Song3DRules {
  if (!object(v) || !integer(v.shells, SONG3D_MIN_SHELLS, SONG3D_MAX_SHELLS)) return false;
  if (v.mode === "free") return keys(v, "kind,mode,shells") && v.kind === "growing";
  if (v.mode === "word") return keys(v, "kind,mode,shells,units,word") && v.kind === "word" && v.shells === 3 && Array.isArray(v.units) && v.units.length === 1 && v.units[0] === 3 && typeof v.word === "string" && /^[a-z]{3}$/.test(v.word);
  if (v.mode !== "level" || !keys(v, "kind,mode,shells,units") || !["growing", "response", "twins"].includes(v.kind as string)) return false;
  const units = v.units;
  if (!Array.isArray(units) || units.length < 1 || units.length > SONG3D_MAX_SONGS) return false;
  // An indexed walk, so a hole in a sparse array is read as the missing value it is.
  for (let k = 0; k < units.length; k++) {
    if (!integer(units[k], 2, SONG3D_WINDOW)) return false;
    const step = k === 0 ? 0 : units[k] - units[k - 1];
    if (k > 0 && (v.kind === "response" ? step !== 0 && step !== 1 : step !== 1)) return false;
  }
  const key = `${v.shells}|${v.kind}|${units.join()}`, known = drawable.get(key);
  if (known !== undefined) return known;
  const ok = song3DDrawable(v as Song3DRules & { mode: "level" });
  if (drawable.size >= 256) drawable.delete(drawable.keys().next().value as string);
  drawable.set(key, ok);
  return ok;
}

const STATE_KEYS = "cursor,helped,helper,lives,pattern,phase,replays,rules,score,seed,shortFrom,slips,song,version";
const PHASES: Record<Song3DRules["mode"], readonly Song3DPhase[]> = { level: ["watch", "repeat", "cleared"], word: ["watch", "repeat", "picture", "cleared"], free: ["watch", "repeat", "over", "stopped"] };

/** True only for a 3D round state its own rules could reach. */
export function validSong3DState(v: unknown): v is Song3DState {
  if (!object(v) || !keys(v, STATE_KEYS) || v.version !== SONG3D_STATE_VERSION || !validSong3DRules(v.rules)) return false;
  const rules = v.rules, free = rules.mode === "free", songs = free ? SONG3D_COUNT_MAX + 1 : rules.units.length;
  if (!integer(v.seed, 0, 0xffffffff) || typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || !integer(v.song, 0, songs - 1)) return false;
  const song = v.song;
  // Helper's lengths start at the round's start or at the song after Helper was turned on, and stay.
  // Sound a Word's Helper never shortens the word, so it never has them.
  if (!(v.shortFrom === null || integer(v.shortFrom, 0, song + 1))) return false;
  if (rules.mode === "word" ? v.shortFrom !== null : v.helper && v.shortFrom === null) return false;
  const shortFrom = v.shortFrom as number | null;
  if (!Array.isArray(v.pattern) || !v.pattern.every(n => integer(n, 0, rules.shells - 1))) return false;
  const drawn = song3DSong(rules, v.seed, song, isShort(shortFrom, song));
  if (v.pattern.length !== drawn.length || !drawn.every((n, i) => (v.pattern as number[])[i] === n)) return false;
  const length = drawn.length, phase = v.phase as Song3DPhase;
  if (!PHASES[rules.mode].includes(phase) || !integer(v.cursor, 0, length)) return false;
  const cursor = v.cursor;
  if (phase === "watch" && cursor !== 0 || phase === "repeat" && cursor === length || (phase === "picture" || phase === "cleared") && cursor !== length) return false;
  if (phase === "cleared" && song !== songs - 1) return false;
  // Finishing a Free Play song's last note starts the next song, so a round never ends on a finished one.
  if ((phase === "over" || phase === "stopped") && cursor === length) return false;
  if (!integer(v.slips, 0, SONG3D_COUNT_MAX) || !integer(v.replays, 0, SONG3D_COUNT_MAX)) return false;
  // Sound a Word: an out-of-order tap or a wrong picture is never a slip. A world song allows two
  // slips; then the guide plays it with the child, and a wrong tap does nothing.
  if (rules.mode === "word" && v.slips !== 0) return false;
  if (rules.mode === "level" && v.slips > 2 * (song + 1)) return false;
  if (v.score !== song3DExpectedScore({ rules, song, shortFrom, pattern: drawn, cursor, phase })) return false;
  if (!free) return v.lives === null;
  const lives = v.lives;
  if (!validLives(lives) || lives.maxHearts !== (v.helper ? 5 : 3) || (lives.hearts === 0) !== (phase === "over") || lives.hit !== v.slips) return false;
  // Each slip spends one heart, and the last heart ends the round: 3 slips at most, or 5 once Helper
  // has been on. Helper switched off with 3 or more spent ends the round at 0 hearts.
  if (v.slips > (shortFrom === null ? 3 : 5)) return false;
  return lives.hearts > 0 ? lives.maxHearts - lives.hearts === v.slips : v.slips >= 3;
}
