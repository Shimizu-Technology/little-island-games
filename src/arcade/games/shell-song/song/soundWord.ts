/**
 * The pure 3D Sound a Word rules, built on top of the 3D Shell Song engine (`song/engine.ts`)
 * (spec: "Sound a Word (the learning world)", "Score, stars, saves and dares", "Helper",
 * "Pausing, leaving and turning", "Sound, light and access", Testing Decisions 8, 10, 11 and 12).
 *
 * Sound a Word is one engine, never a second one: it reuses `engine.ts`'s timeline, playback, touches,
 * Pause, Helper and screen-turn handling, and supplies the rules that belong to Sound a Word alone:
 * - taking `word` and `picturePool: readonly string[]` as parameters, with zero `provenance` or 2D
 *   imports, and drawing three distinct picture choices that always include the word;
 * - the 3,200 ms / 1,900 ms / 1,300 ms phoneme pace (the same with Helper), with no clock, no hearts
 *   and no idle glow;
 * - an out-of-order tap that costs nothing, is never a slip and never restarts the song: at 0 ms the
 *   tapped shell plays its own sound; at 150 ms a narration cut (no fade; any fallback tone fades
 *   over 80 ms); at 230 ms the soft "hmm"; at 480 ms the right shell lights for 1,900 ms and plays
 *   once; when that 1,900 ms ends the child's turn resumes with the "Next: <letter>" cue;
 * - credit by distinct lit sound positions (0, 1, 2): two wrong taps on one sound count once; 1 lit
 *   position keeps `helped: false`, and 2 or more sets `helped: true`;
 * - the picture screen: a wrong pick fades that picture, sets `helped: true`, does not highlight the
 *   right one or show "Blend it: <word>.", and sets the HUD line to "Hear it again."; `hear-word`
 *   plays the whole word and sets `helped: true`; `show` is the only input that highlights the right
 *   picture and shows "Blend it: <word>."; picking the right picture adds +100 and awards 3 stars;
 * - screen-reader rest lengths read strictly when a rest begins (never mutating a running rest): Song 1
 *   keeps 2.4 s, while Replay's 0.5 s and Pause/turn/Helper-from-Pause 1.0 s rests become 1.8 s.
 */
import { nextRandom } from "../../../types";
import type { Song3DEngine, Song3DEvent, Song3DNote, Song3DStage } from "./engine";
import { SONG3D_COUNT_MAX, createSong3DState } from "./state";
import {
  SONG3D_HMM_AT_MS, SONG3D_HMM_MS, SONG3D_OPENING_MS, SONG3D_READER_REST_MS, SONG3D_REPLAY_MS, SONG3D_REST_MS, SONG3D_SHOW_AT_MS, SONG3D_WORD_PACE,
} from "./timing";

export const SONG3D_WORD_HUD_PICK = "Which picture?";
export const SONG3D_WORD_HUD_AGAIN = "Hear it again.";
export const SONG3D_WORD_PICTURE_BONUS = 100;

export const song3DWordBlendText = (word: string) => `Blend it: ${word}.`;
export const song3DWordNextCue = (word: string, shell: number) => `Next: ${word[shell]}`;

/** Live Sound a Word state kept alongside the validated `round` record. */
export type Song3DWordState = {
  /** Three distinct picture choices, always including the word. */
  readonly choices: readonly [string, string, string];
  /** Wrong pictures already picked and faded; kept across Pause and screen turns. */
  readonly faded: readonly string[];
  /** Distinct sound positions (0, 1, 2) where the right shell had to light after an out-of-order tap. */
  readonly litPositions: readonly number[];
  /** True only after `show` ("Help · show the picture"): highlights the right picture and shows "Blend it: <word>.". */
  readonly shown: boolean;
  /** The picture-screen HUD line: "Which picture?", "Hear it again.", or "Blend it: <word>." (null before the picture screen). */
  readonly hud: string | null;
};

export type Song3DWordOptions = {
  readonly helper?: boolean;
  readonly screenReader?: boolean;
};

const WORD_RE = /^[a-z]{3}$/;

/**
 * Draws three distinct picture choices including `word` from `picturePool`, deterministically from
 * `seed` using `nextRandom`. Throws if `word` is not a three-letter lowercase word or `picturePool`
 * has fewer than two distinct distractors.
 */
export function song3DWordChoices(word: string, picturePool: readonly string[], seed: number): readonly [string, string, string] {
  if (typeof word !== "string" || !WORD_RE.test(word)) throw new RangeError(`Sound a Word requires a three-letter word, not ${String(word)}`);
  if (!Array.isArray(picturePool)) throw new RangeError("Sound a Word requires a picture pool array");
  const distractors: string[] = [];
  const seen = new Set<string>([word]);
  for (const item of picturePool) {
    if (typeof item !== "string" || !item.length || seen.has(item)) continue;
    seen.add(item);
    distractors.push(item);
  }
  if (distractors.length < 2) throw new RangeError(`Sound a Word needs at least 2 distinct distractors for "${word}"`);
  let s = seed >>> 0;
  let r: number;
  [s, r] = nextRandom(s);
  const i1 = Math.floor(r * distractors.length);
  const first = distractors[i1];
  const rest = distractors.filter((_, i) => i !== i1);
  [s, r] = nextRandom(s);
  const second = rest[Math.floor(r * rest.length)];
  const choices: [string, string, string] = [word, first, second];
  for (let i = choices.length - 1; i > 0; i--) {
    [s, r] = nextRandom(s);
    const j = Math.floor(r * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

/** Creates a Sound a Word round on the shared 3D Shell Song engine, just after the level card closes. */
export function createSong3DWordEngine(word: string, picturePool: readonly string[], seed: number, options: Song3DWordOptions = {}): Song3DEngine {
  const s = seed >>> 0;
  const choices = song3DWordChoices(word, picturePool, s);
  const round = createSong3DState({ mode: "word", shells: 3, kind: "word", units: [3], word }, s, !!options.helper);
  return {
    round,
    now: 0,
    stage: { kind: "rest", until: SONG3D_OPENING_MS, why: "opening", slower: 0 },
    note: null,
    touches: [],
    last: null,
    listenOnly: false,
    paused: false,
    turned: false,
    songSlips: 0,
    guide: false,
    screenReader: !!options.screenReader,
    word: { choices, faded: [], litPositions: [], shown: false, hud: null },
  };
}

/**
 * Sound a Word rest length, read only when a rest begins: Song 1 keeps its 2.4 s; with a screen reader
 * on at rest start, Replay's 0.5 s and Pause/turn/Helper-from-Pause 1.0 s rests become 1.8 s.
 */
export function song3DWordRestMs(why: "opening" | "rest" | "replay" | "again", screenReader: boolean): number {
  if (why === "opening") return SONG3D_OPENING_MS;
  if (screenReader) return SONG3D_READER_REST_MS;
  return why === "replay" ? SONG3D_REPLAY_MS : SONG3D_REST_MS;
}

/** Starts Sound a Word's out-of-order tap sequence (0 ms already played by `engine.ts`). Never a slip, never restarts the song. */
export function wordOutOfOrder(e: Song3DEngine, shell: number, expected: number): Song3DEngine {
  return {
    ...e,
    stage: { kind: "prompt", at: e.now, shell, expected, next: "hmm", until: e.now + SONG3D_HMM_AT_MS },
  };
}

/** Advances the out-of-order tap sequence: 230 ms "hmm", 480 ms right shell lit 1,900 ms, then turn resumes with "Next: <letter>". */
export function wordPromptBeat(
  e: Song3DEngine,
  s: Extract<Song3DStage, { kind: "prompt" }>,
  out: Song3DEvent[],
  startNote: (e: Song3DEngine, note: Song3DNote, dot: number | null, out: Song3DEvent[]) => Song3DEngine,
): Song3DEngine {
  const at = s.until;
  if (s.next === "hmm") {
    out.push({ kind: "hmm", at, ms: SONG3D_HMM_MS });
    return { ...e, stage: { ...s, next: "show", until: at + SONG3D_SHOW_AT_MS - SONG3D_HMM_AT_MS } };
  }
  if (s.next === "show") {
    const lit = SONG3D_WORD_PACE.lit;
    const shown = startNote(e, { shell: s.expected, by: "song", onset: at, release: at + lit, tail: 0, faded: false, dark: false }, e.round.cursor, out);
    const w = shown.word;
    const litPositions = w && !w.litPositions.includes(s.expected) ? [...w.litPositions, s.expected] : w?.litPositions ?? [s.expected];
    const helped = shown.round.helped || litPositions.length >= 2;
    return {
      ...shown,
      round: helped === shown.round.helped ? shown.round : { ...shown.round, helped },
      word: w ? { ...w, litPositions } : null,
      stage: { ...s, next: "resume", until: at + lit },
    };
  }
  // The lit shell's 1,900 ms has ended and the child's turn resumes: now fire "Next: <letter>".
  // `turn` carries state for the board; the `cue` in the same tick replaces the "Your turn" announcement.
  const word = (e.round.rules as Extract<Song3DEngine["round"]["rules"], { readonly mode: "word" }>).word;
  out.push({ kind: "turn", at });
  out.push({ kind: "cue", at, text: song3DWordNextCue(word, s.expected), shell: s.expected });
  return { ...e, touches: [], stage: { kind: "turn", quiet: at, idle: false } };
}

/** Transitions into Sound a Word's picture screen once all three sounds are tapped in order. */
export function wordEnterPicture(e: Song3DEngine, at: number, out: Song3DEvent[]): Song3DEngine {
  out.push({ kind: "picture", at });
  return {
    ...e,
    word: e.word ? { ...e.word, hud: SONG3D_WORD_HUD_PICK } : null,
    stage: { kind: "picture" },
  };
}

/** Handles picking a picture on the picture screen. */
export function wordPickPicture(
  e: Song3DEngine,
  picked: unknown,
  out: Song3DEvent[],
  startEnding: (e: Song3DEngine, at: number, phase: "cleared" | "over", out: Song3DEvent[]) => Song3DEngine,
): Song3DEngine {
  if (e.round.rules.mode !== "word" || e.paused || e.stage.kind !== "picture" || !e.word || typeof picked !== "string") return e;
  const w = e.word;
  if (!w.choices.includes(picked) || w.faded.includes(picked)) return e;
  if (picked === e.round.rules.word) {
    const score = Math.min(SONG3D_COUNT_MAX, e.round.score + SONG3D_WORD_PICTURE_BONUS);
    return startEnding({ ...e, round: { ...e.round, phase: "cleared", score } }, e.now, "cleared", out);
  }
  // Wrong picture: fades that picture, marks helped, keeps slips at 0, sets HUD to "Hear it again.", and keeps any existing highlight.
  out.push({ kind: "picture-fade", at: e.now, word: picked });
  return {
    ...e,
    round: e.round.helped ? e.round : { ...e.round, helped: true },
    word: { ...w, faded: [...w.faded, picked], hud: SONG3D_WORD_HUD_AGAIN },
  };
}

/** "Hear the blended word" on the picture screen: plays the whole word and marks the round helped. */
export function wordHearWord(e: Song3DEngine, out: Song3DEvent[]): Song3DEngine {
  if (e.round.rules.mode !== "word" || e.paused || e.stage.kind !== "picture" || !e.word) return e;
  out.push({ kind: "hear-word", at: e.now, word: e.round.rules.word });
  return { ...e, round: e.round.helped ? e.round : { ...e.round, helped: true } };
}

/** "Help · show the picture" on the picture screen: marks helped, highlights the right picture and shows "Blend it: <word>.". */
export function wordShow(e: Song3DEngine, out: Song3DEvent[]): Song3DEngine {
  if (e.round.rules.mode !== "word" || e.paused || e.stage.kind !== "picture" || !e.word) return e;
  const word = e.round.rules.word;
  out.push({ kind: "show", at: e.now, word });
  return {
    ...e,
    round: e.round.helped ? e.round : { ...e.round, helped: true },
    word: { ...e.word, shown: true, hud: song3DWordBlendText(word) },
  };
}

/** The three picture choices for a Sound a Word round, or empty outside Sound a Word. */
export const song3DWordChoicesOf = (e: Song3DEngine): readonly string[] => (e.word ? e.word.choices : []);
/** Wrong pictures already faded on the picture screen. */
export const song3DWordFaded = (e: Song3DEngine): readonly string[] => (e.word ? e.word.faded : []);
/** The picture-screen HUD line (single source of truth for "Which picture?", "Hear it again.", and "Blend it: <word>."), or null before the picture screen. */
export const song3DWordHud = (e: Song3DEngine): string | null => (e.word ? e.word.hud : null);
/** The highlighted right picture (only set by `show`, kept across subsequent wrong picks), or null. */
export const song3DWordHighlighted = (e: Song3DEngine): string | null => (e.round.rules.mode === "word" && e.word?.shown ? e.round.rules.word : null);
/** Distinct sound positions (0, 1, 2) where the right shell had to light. */
export const song3DWordLitPositions = (e: Song3DEngine): readonly number[] => (e.word ? e.word.litPositions : []);
/** In Sound a Word with Helper on, the next shell glows softly on the child's turn; null otherwise. */
export const song3DWordNextGlow = (e: Song3DEngine): number | null =>
  e.round.rules.mode === "word" && e.round.helper && !e.paused && e.stage.kind === "turn" ? e.round.pattern[e.round.cursor] : null;
