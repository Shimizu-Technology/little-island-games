/**
 * The pure 3D Shell Song engine: the worlds and Free Play (spec: "Playback: pace, light and rest",
 * "The child's turn", "A slip, and the guide after two", "Replay and \"In parts\"", "Free Play",
 * "Score, stars, saves and dares", "Helper", "Pausing, leaving and turning", "Timing on the device").
 *
 * Touches, buttons, Pause, Helper, screen turns and whole-millisecond time steps go in; the round's
 * state and a list of events come out. The engine plays no sound and draws nothing: the board turns
 * each `onset` into the shell's glow and its `play()` in the same tick. The same seed and the same
 * inputs always give the same state and the same events, however the time between inputs is cut into
 * steps, because everything that happens with time happens at an exact millisecond and in a fixed order.
 *
 * The round's own record (`round`) is the SS1.02 state, and every state the engine reaches passes
 * `validSong3DState`. Around it the engine keeps what only matters while the round runs: the clock,
 * the stage of the song, the one note sounding, the fingers that are down, Pause, and the guide. Shell
 * Song saves nothing in the middle of a round, so none of that is ever stored.
 *
 * How a round goes:
 * - Song 1 starts 2.4 s after the level card closes, which is when the engine is made.
 * - Playback lights and sounds each note as one `onset`. Outside the child's turn (the opening,
 *   playback, the rest, "In parts", the hold after a song, a slip and the endings) the shells don't
 *   answer: a touch-down there is ignored completely, so it is never tracked and its lift changes
 *   nothing. Replay is off.
 * - The child's turn has no clock. A tap counts on touch-down and fills its dot at once. The note
 *   sounds and glows at least 180 ms, sustains while held up to 1.5 s, fades over 80 ms on release, and
 *   its glow goes out 120 ms after release. Any new onset ends the note before it at once (`cut`): its
 *   glow goes out, and its sound gets the shared 80 ms crossfade, never a hard stop.
 * - A finished song adds 10 points a tap, once, and a soft `wave`. The next song's 1.0 s rest starts
 *   when the last finger that came down on the turn lifts, or 3 s after the song's last tap if one
 *   stays down.
 * - A slip runs its sounds one at a time: the tapped note answers at 0 ms and lets go at 150 ms, even
 *   with the finger down (its glow goes out as it fades); the "hmm" at 230 ms; the right shell sings
 *   from 480 ms for 1.0 s (1.5 s with Helper) and lights its dot; then 600 ms of quiet and the same song
 *   from the start, 100 ms slower a step. The automatic replay is never a Replay.
 * - Worlds have no hearts. After two slips on one song, that slower replay is followed by the guide:
 *   on the child's turn the next shell lights gently (`song3DGuided`), a tap on any other shell does
 *   nothing at all, and the guide lasts until that song is finished. The level reports `helped`.
 * - Free Play has 3 hearts (5 with Helper) and no guide. Each slip spends one; the last one marks the
 *   round over, and after the slip's show the calm 1.2 s ending plays, then `end`. Finish ends at once.
 * - A cleared level plays the calm 1.2 s ending too. On the last song the win sweep replaces the
 *   wave: the engine sends `ending` and no `wave` for that song, so the board never plays the two on
 *   top of each other.
 * - Pause freezes the clock and every timer where they are. A note sounding stops at once with no
 *   fade (`stop`) and the fingers are forgotten. On resume, playback starts its song again after the
 *   1.0 s rest (not a Replay), a part playing in "In parts" plays again after it, a slip's show of the
 *   right shell plays again in full and the slip goes on, and anything else carries on where it was.
 * - Helper is switched only while Pause is open. Slips stay counted and `helped` latches. The step
 *   follows Helper from the next playback. Turning it on shortens the next song by one note (never
 *   below 2): the song now waiting, if it hasn't played yet, or else the one after it. Turning it off
 *   keeps Helper's lengths to the end of the round. In Free Play it adds 2 hearts, or with 3 or more
 *   slips spent it marks the round over, and the ending plays only after Pause closes.
 * - A screen turn stops what is sounding and plays the song again from note 1 after the 1.0 s rest
 *   (a rest plays the song it was leading into, "In parts" stays open and plays its part again). The
 *   replay keeps a slip's or the guide's slower step. It counts nothing and never clears the guide. A
 *   turn while Pause is open only notes itself: nothing happens under the sheet, and on resume the
 *   turn's rule applies once, in place of the resume rules (Free Play's last-heart ending starts then).
 * Sound a Word builds on this engine through `soundWord.ts` (`createSong3DWordEngine`); `createSong3DEngine`
 * still refuses `mode === "word"` because Sound a Word requires `picturePool`.
 */
import { configureLives } from "../../../lives";
import { song3DSong, type Song3DRules } from "./generator";
import {
  song3DWordRestMs, wordEnterPicture, wordHearWord, wordOutOfOrder, wordPickPicture, wordPromptBeat, wordShow, type Song3DWordState,
} from "./soundWord";
import { SONG3D_COUNT_MAX, createSong3DState, type Song3DState } from "./state";
import {
  SONG3D_DOUBLE_CONTACT_MS, SONG3D_ENDING_MS, SONG3D_FADE_MS, SONG3D_GLOW_TAIL_MS, SONG3D_HMM_AT_MS, SONG3D_HMM_MS, SONG3D_HOLD_FALLBACK_MS, SONG3D_IDLE_MS,
  SONG3D_MIN_NOTE_MS, SONG3D_OPENING_MS, SONG3D_PARTS_FROM, SONG3D_PART_NOTES, SONG3D_READER_JOINED_REST_MS, SONG3D_READER_REST_MS, SONG3D_REPLAY_MS,
  SONG3D_REST_MS, SONG3D_SHOW_AT_MS, SONG3D_SLIP_QUIET_MS, SONG3D_SLIP_RELEASE_MS, SONG3D_SLOWER_MS, SONG3D_SUSTAIN_MS, song3DPace, song3DShowMs, type Song3DPace,
} from "./timing";

/** One finger on a shell, as the gesture surface reports it at touch-down. A touch keeps the shell it came down on. */
export type Song3DTouch = { readonly id: number; readonly shell: number };

export type Song3DInput =
  /** Time passes, in whole milliseconds. While Pause is open the clock stands still. */
  | { readonly type: "step"; readonly ms: number }
  /** Touch-downs in one event, in the event's order. */
  | { readonly type: "down"; readonly touches: readonly Song3DTouch[] }
  /** Fingers sliding; a slide never plays or counts a shell. */
  | { readonly type: "move"; readonly touches: readonly Song3DTouch[] }
  | { readonly type: "up"; readonly ids: readonly number[] }
  /** Touches the system cancelled: each ends as a lift does. */
  | { readonly type: "cancel"; readonly ids: readonly number[] }
  | { readonly type: "replay" }
  | { readonly type: "parts-open" }
  /** Plays the open part. */
  | { readonly type: "parts-play" }
  /** Moves to the next part, back to the first after the last. */
  | { readonly type: "parts-next" }
  /** Closes "In parts" and replays the whole song, which counts as one Replay. */
  | { readonly type: "parts-close" }
  /** Free Play's Finish: the round ends and keeps its score. */
  | { readonly type: "finish" }
  /** Pause, a sheet, or the app going to the background: everything freezes where it is. */
  | { readonly type: "pause" }
  /** Pause closes. */
  | { readonly type: "resume" }
  /** Helper switched on the Pause sheet; refused unless Pause is open. */
  | { readonly type: "helper"; readonly on: boolean }
  /** The phone or the iPad turned, and the layout redrew: every shell is somewhere new. */
  | { readonly type: "rotate" }
  /** Sound a Word: the child picks one of the three pictures on the picture screen. */
  | { readonly type: "picture"; readonly word: string }
  /** Sound a Word: "Hear the blended word" on the picture screen; plays the whole word and sets `helped`. */
  | { readonly type: "hear-word" }
  /** Sound a Word: "Help · show the picture" on the picture screen; highlights the right picture and shows "Blend it: <word>.". */
  | { readonly type: "show" }
  /** Screen reader toggled on or off; rest lengths read this only when a new rest begins. */
  | { readonly type: "screen-reader"; readonly on: boolean };

/** Every event carries `at`, the engine's clock in ms since the level card closed (Pause stops it). */
export type Song3DEvent =
  /**
   * A note starts: its sound and its glow, one event. `dot` is the song dot it lights or fills; null for
   * a wrong tap. Mina's playback and a slip's show of the right shell are `by: "song"`.
   */
  | { readonly kind: "onset"; readonly at: number; readonly shell: number; readonly by: "song" | "child"; readonly dot: number | null }
  /** The note lets go: its sound fades out over 80 ms. */
  | { readonly kind: "fade"; readonly at: number; readonly shell: number }
  /** The note's glow goes out. */
  | { readonly kind: "dark"; readonly at: number; readonly shell: number }
  /** A new onset ends this note at once: its glow goes out now, and its sound gets the 80 ms crossfade (the board's `release()`), never a hard stop. */
  | { readonly kind: "cut"; readonly at: number; readonly shell: number }
  /** Pause stops this note at once: its sound with no fade (the pools are disabled) and its glow. */
  | { readonly kind: "stop"; readonly at: number; readonly shell: number }
  /** Playback is over: the child's turn. Carries state for the board; a `cue` in the same tick replaces the "Your turn" announcement. */
  | { readonly kind: "turn"; readonly at: number }
  /** This turn is guided: the next shell lights gently before each tap, and Mina shows "Let's play it together". */
  | { readonly kind: "guide"; readonly at: number }
  /** A song finished: the soft wave under the shells, before the rest. The last song of a level has the win sweep instead. */
  | { readonly kind: "wave"; readonly at: number }
  /** A rest of `ms` before Mina plays: the next song, or the same song or part again after Pause or a turn. */
  | { readonly kind: "rest"; readonly at: number; readonly ms: number }
  /** The child's turn has been quiet 10 s: Replay glows softly. */
  | { readonly kind: "idle"; readonly at: number }
  /** A tap on the wrong shell: it counts toward the stars, and in Free Play spends a heart. */
  | { readonly kind: "slip"; readonly at: number; readonly shell: number; readonly expected: number }
  /** A slip's soft, low "hmm", `ms` long, and Mina's head tilt with it. */
  | { readonly kind: "hmm"; readonly at: number; readonly ms: number }
  /**
   * The calm ending begins, `ms` long: a cleared level's win sweep (which replaces the last song's
   * wave), or Free Play's out-of-hearts ending. The round's result is fixed from here.
   */
  | { readonly kind: "ending"; readonly at: number; readonly phase: "cleared" | "over"; readonly ms: number }
  /** The round is over and the result card may open: after an ending, or at once for Free Play's Finish (`stopped`). */
  | { readonly kind: "end"; readonly at: number; readonly phase: "cleared" | "over" | "stopped" }
  /** Sound a Word: cut the narration player with no fade (a fallback shell tone still gets its 80 ms `fade`). */
  | { readonly kind: "narration-cut"; readonly at: number; readonly shell: number }
  /** Sound a Word: the "Next: <letter>" cue, only after the lit shell's 1,900 ms ends and the turn resumes; in the same tick as `turn`, it replaces "Your turn". */
  | { readonly kind: "cue"; readonly at: number; readonly text: string; readonly shell: number }
  /** Sound a Word: the three sounds are tapped and the picture screen opens. */
  | { readonly kind: "picture"; readonly at: number }
  /** Sound a Word: a wrong picture fades so the child chooses from the pictures left. */
  | { readonly kind: "picture-fade"; readonly at: number; readonly word: string }
  /** Sound a Word: "Hear the blended word" plays the whole word. */
  | { readonly kind: "hear-word"; readonly at: number; readonly word: string }
  /** Sound a Word: "Help · show the picture" highlights the right picture and shows "Blend it: <word>.". */
  | { readonly kind: "show"; readonly at: number; readonly word: string };

/** A run of notes Mina plays: the whole song, or one part of it. */
export type Song3DPlayback = {
  readonly start: number;
  /** Fixed when the playback starts. */
  readonly pace: Song3DPace;
  /** The ms it plays slower a step than the song's own pace (with Helper's): 100 for a slip's replay. */
  readonly slower: number;
  readonly notes: readonly number[];
  /** The song dot of the run's first note. */
  readonly first: number;
  /** How many of the notes have started. */
  readonly next: number;
};

export type Song3DStage =
  /**
   * Waiting to play the song: the 2.4 s opening, the 1.0 s rest before a new song, Replay's 0.5 s, or
   * the 1.0 s rest before the same song `again` after Pause or a turn. `slower` is the playback's.
   */
  | { readonly kind: "rest"; readonly until: number; readonly why: "opening" | "rest" | "replay" | "again"; readonly slower: number }
  /** A song just finished: waiting for the last finger to lift, or 3 s after the last tap. */
  | { readonly kind: "hold"; readonly tap: number }
  | { readonly kind: "play"; readonly play: Song3DPlayback }
  /** The child's turn. `quiet` is when it began or last answered a tap. */
  | { readonly kind: "turn"; readonly quiet: number; readonly idle: boolean }
  /** "In parts" is open on `part`, and `play` is the part playing (or about to), if one is. */
  | { readonly kind: "parts"; readonly part: number; readonly play: Song3DPlayback | null }
  /**
   * A slip's timeline, from the wrong tap at `at`. `next` is its next beat, due at `until`: the "hmm",
   * the right shell's show, then what comes `after` (the slower replay, or Free Play's ending).
   * `showAt` is captured when the slip begins (480 ms normally, or 1,800 / 2,400 ms with a screen reader on).
   */
  | { readonly kind: "slip"; readonly at: number; readonly shell: number; readonly expected: number; readonly next: "hmm" | "show" | "after"; readonly until: number; readonly showAt?: number }
  /**
   * Sound a Word's out-of-order tap timeline, from touch-down at `at`. Costs nothing, is never a slip,
   * and never restarts the song: "hmm" at 230 ms, right shell lit 1,900 ms at 480 ms, then turn resumes.
   */
  | { readonly kind: "prompt"; readonly at: number; readonly shell: number; readonly expected: number; readonly next: "hmm" | "show" | "resume"; readonly until: number }
  /** Sound a Word's picture screen, after the three sounds are tapped in order. */
  | { readonly kind: "picture" }
  /** The calm 1.2 s ending, until `end`. `until` is null while it waits for Pause to close. */
  | { readonly kind: "ending"; readonly phase: "cleared" | "over"; readonly until: number | null }
  | { readonly kind: "ended" };

/** The one note sounding or glowing. */
export type Song3DNote = {
  readonly shell: number;
  readonly by: "song" | "child";
  readonly onset: number;
  /** When it lets go; null while a child's note is held. */
  readonly release: number | null;
  /** How long its glow stays after release: 0 for Mina's notes and a slip's wrong note, which go dark as they let go, and 120 ms for a tap. */
  readonly tail: number;
  readonly faded: boolean;
  readonly dark: boolean;
  /** Sound a Word: cut narration with no fade when this note releases (a fallback shell tone still fades over 80 ms). */
  readonly cutNarration?: boolean;
};

export type Song3DEngine = {
  /** The round's record, as `validSong3DState` checks it. */
  readonly round: Song3DState;
  /** Ms since the level card closed, not counting time paused. */
  readonly now: number;
  readonly stage: Song3DStage;
  readonly note: Song3DNote | null;
  /** Fingers that came down on the child's turn and are still down, in the order they came down. */
  readonly touches: readonly Song3DTouch[];
  /** The last touch-down that counted, for the 30 ms double-contact rule. */
  readonly last: { readonly at: number; readonly shell: number } | null;
  /** A listen-only dare is chosen: the idle glow stays off. */
  readonly listenOnly: boolean;
  /** Pause is open: the clock and every timer stand still. */
  readonly paused: boolean;
  /** The screen turned while Pause was open. Nothing happens under the sheet; the turn's rule applies once, on resume. */
  readonly turned: boolean;
  /** Slips on the current song. */
  readonly songSlips: number;
  /** The guide is on for the current song (two slips on it, in a world). It ends with the song. */
  readonly guide: boolean;
  /** Screen reader state, read strictly when a rest begins so a running rest never changes. */
  readonly screenReader: boolean;
  /** Sound a Word's live picture and credit state; null in worlds and Free Play. */
  readonly word: Song3DWordState | null;
};

export type Song3DOptions = { readonly helper?: boolean; readonly listenOnly?: boolean; readonly screenReader?: boolean };

/** A round's result, once its phase is final (from the start of its ending). The shared screen titles `game-over` "So close!" and `stopped` "A lovely place to stop". */
export type Song3DResult = {
  readonly cleared: boolean;
  readonly outcome: "cleared" | "game-over" | "stopped";
  readonly stars: 0 | 1 | 2 | 3;
  readonly score: number;
  /** The guide played a song with the child, or Helper was switched mid-round. A dare is still earned when its facts prove it. */
  readonly helped: boolean;
  readonly facts: { readonly replays: number };
};

/** A round whose level card has just closed. */
export function createSong3DEngine(rules: Song3DRules, seed: number, options: Song3DOptions = {}): Song3DEngine {
  if (rules.mode === "word") throw new RangeError("Sound a Word plays by its own rules, not this engine's");
  return {
    round: createSong3DState(rules, seed, !!options.helper), now: 0, stage: { kind: "rest", until: SONG3D_OPENING_MS, why: "opening", slower: 0 },
    note: null, touches: [], last: null, listenOnly: !!options.listenOnly, paused: false, turned: false, songSlips: 0, guide: false,
    screenReader: !!options.screenReader, word: null,
  };
}

/** Whether the idle glow may show: never in Sound a Word, with a listen-only dare chosen, or while the guide is on. */
export const song3DIdleAllowed = (o: { readonly mode: Song3DRules["mode"]; readonly listenOnly: boolean; readonly guide: boolean }) => o.mode !== "word" && !o.listenOnly && !o.guide;

/** The parts "In parts" plays: World 5's song one tune at a time, any other three notes at a time. */
export function song3DParts(round: Pick<Song3DState, "rules" | "pattern">): number[][] {
  const p = round.pattern;
  if (round.rules.kind === "twins") return [p.slice(0, p.length / 2), p.slice(p.length / 2)];
  return Array.from({ length: Math.ceil(p.length / SONG3D_PART_NOTES) }, (_, i) => p.slice(i * SONG3D_PART_NOTES, (i + 1) * SONG3D_PART_NOTES));
}

/** Points for a finished song of `taps` taps: 10 a tap, and the score stops at 99,999,999. */
export const song3DAddScore = (score: number, taps: number) => Math.min(SONG3D_COUNT_MAX, score + 10 * taps);

/** Stars: Sound a Word always awards 3 on clearing; a world awards 3 with no slips, 2 with one, 1 for finishing; Free Play earns none. */
export const song3DStars = (round: Pick<Song3DState, "rules" | "phase" | "slips">): 0 | 1 | 2 | 3 =>
  round.phase !== "cleared" ? 0 : round.rules.mode === "word" ? 3 : round.rules.mode === "level" ? (round.slips === 0 ? 3 : round.slips === 1 ? 2 : 1) : 0;

/** The round's result, or null while it runs. It is fixed once the phase is final, so leaving during an ending reads the same result. */
export function song3DResult(e: Song3DEngine): Song3DResult | null {
  const r = e.round;
  if (r.phase !== "cleared" && r.phase !== "over" && r.phase !== "stopped") return null;
  return { cleared: r.phase === "cleared", outcome: r.phase === "cleared" ? "cleared" : r.phase === "over" ? "game-over" : "stopped", stars: song3DStars(r), score: r.score, helped: r.helped, facts: { replays: r.replays } };
}

/** The shell glowing now, or null. */
export const song3DLit = (e: Song3DEngine) => (e.note && !e.note.dark ? e.note.shell : null);
/** The shell the guide lights gently, with no sound, on a guided turn; null otherwise. */
export const song3DGuided = (e: Song3DEngine) => (e.guide && !e.paused && e.stage.kind === "turn" ? e.round.pattern[e.round.cursor] : null);
/** Replay works only on the child's turn. */
export const song3DCanReplay = (e: Song3DEngine) => !e.paused && e.stage.kind === "turn";
/** "In parts" can open: on the child's turn, for a song of 7 taps or more. */
export const song3DCanOpenParts = (e: Song3DEngine) => !e.paused && e.stage.kind === "turn" && e.round.pattern.length >= SONG3D_PARTS_FROM;
/** Replay glows softly. */
export const song3DIdle = (e: Song3DEngine) => !e.paused && e.stage.kind === "turn" && e.stage.idle;

type Out = Song3DEvent[];

/** Applies one input. The engine is returned unchanged, with no events, when the input does nothing. */
export function song3DReduce(e: Song3DEngine, input: Song3DInput): { engine: Song3DEngine; events: Song3DEvent[] } {
  const out: Out = [];
  let next: Song3DEngine;
  switch (input?.type) {
    case "step":
      if (typeof input.ms !== "number" || !Number.isInteger(input.ms) || input.ms < 0 || e.now + input.ms > Number.MAX_SAFE_INTEGER || e.paused) return { engine: e, events: out };
      next = advance(e, e.now + input.ms, out);
      break;
    case "down": next = e.paused ? e : down(e, input.touches, out); break;
    case "up":
    case "cancel": next = e.paused ? e : lift(e, input.ids, out); break;
    case "replay": next = song3DCanReplay(e) ? restart(e) : e; break;
    case "parts-open": next = song3DCanOpenParts(e) ? { ...e, stage: { kind: "parts", part: 0, play: null } } : e; break;
    case "parts-play": next = !e.paused && e.stage.kind === "parts" && !e.stage.play ? { ...e, stage: { ...e.stage, play: partPlayback(e, e.stage.part, e.now) } } : e; break;
    case "parts-next": next = !e.paused && e.stage.kind === "parts" && !e.stage.play ? { ...e, stage: { ...e.stage, part: (e.stage.part + 1) % song3DParts(e.round).length } } : e; break;
    case "parts-close": next = !e.paused && e.stage.kind === "parts" ? restart(releasePart(e)) : e; break;
    case "finish": next = finish(e, out); break;
    case "pause": next = pause(e, out); break;
    case "resume": next = resume(e, out); break;
    case "helper": next = helper(e, input.on); break;
    case "rotate": next = rotate(e, out); break;
    case "picture": next = wordPickPicture(e, input.word, out, beginEnding); break;
    case "hear-word": next = wordHearWord(e, out); break;
    case "show": next = wordShow(e, out); break;
    case "screen-reader": next = typeof input.on === "boolean" && input.on !== e.screenReader ? { ...e, screenReader: input.on } : e; break;
    // A slide keeps every touch on the shell it came down on.
    default: return { engine: e, events: out };
  }
  // Anything an input starts now (a part's first note, a note let go after 180 ms) happens now, unless Pause is open.
  if (next !== e && !next.paused) next = advance(next, next.now, out);
  return { engine: next, events: out };
}

/** Lets `ms` pass. */
export const song3DStep = (e: Song3DEngine, ms: number) => song3DReduce(e, { type: "step", ms });

const settled = (round: Song3DState) => round.phase !== "watch" && round.phase !== "repeat";

/**
 * Rest length before playback, read strictly when a rest begins:
 * - Screen reader off: opening 2.4 s, Replay 0.5 s, all other rests 1.0 s (unchanged).
 * - Screen reader on: single-line "Listen, N notes" gets 1.8 s (`SONG3D_READER_REST_MS`); a level's
 *   next-song rest follows the joined "Song N of M done. Listen, N notes" line and gets 2.4 s (`SONG3D_READER_JOINED_REST_MS`).
 */
const restMs = (e: Song3DEngine, why: "opening" | "rest" | "replay" | "again") => {
  if (e.round.rules.mode === "word") return song3DWordRestMs(why, e.screenReader);
  if (why === "opening") return SONG3D_OPENING_MS;
  if (e.screenReader) return why === "rest" && e.round.rules.mode === "level" ? SONG3D_READER_JOINED_REST_MS : SONG3D_READER_REST_MS;
  return why === "replay" ? SONG3D_REPLAY_MS : SONG3D_REST_MS;
};

/** Replay, or closing "In parts": the song again from note 1 after 0.5 s (1.8 s in Sound a Word with screen reader on), counted as one Replay. */
function restart(e: Song3DEngine): Song3DEngine {
  return { ...e, round: { ...e.round, phase: "watch", cursor: 0, replays: Math.min(SONG3D_COUNT_MAX, e.round.replays + 1) }, stage: { kind: "rest", until: e.now + restMs(e, "replay"), why: "replay", slower: 0 } };
}

/** The same song again from note 1 after the 1.0 s rest (1.8 s in Sound a Word with screen reader on), after Pause or a turn: never a Replay, never a slip. */
function again(e: Song3DEngine, slower: number, out: Out): Song3DEngine {
  const ms = restMs(e, "again");
  out.push({ kind: "rest", at: e.now, ms });
  return { ...e, round: { ...e.round, phase: "watch", cursor: 0 }, stage: { kind: "rest", until: e.now + ms, why: "again", slower } };
}

/** "In parts" plays its open part again after the rest (1.0 s, or 1.8 s with screen reader on), staying open. */
function partAgain(e: Song3DEngine, part: number, out: Out): Song3DEngine {
  const ms = restMs(e, "again");
  out.push({ kind: "rest", at: e.now, ms });
  return { ...e, stage: { kind: "parts", part, play: partPlayback(e, part, e.now + ms) } };
}

/** Closing "In parts" lets a playing part note go at once, so the pause before the replay is dark and quiet. */
function releasePart(e: Song3DEngine): Song3DEngine {
  const note = e.note;
  return note && note.by === "song" && !note.faded ? { ...e, note: { ...note, release: e.now } } : e;
}

/** Free Play's Finish. It is hidden, and refused, while "In parts" or Pause is open, and once the round is over. */
function finish(e: Song3DEngine, out: Out): Song3DEngine {
  if (e.round.rules.mode !== "free" || e.paused || settled(e.round) || e.stage.kind === "parts") return e;
  out.push({ kind: "end", at: e.now, phase: "stopped" });
  return { ...e, round: { ...e.round, phase: "stopped" }, stage: { kind: "ended" } };
}

/** Pause: the clock stops, a sounding note stops at once with no fade, and the fingers are forgotten (the sheet covers the shells). */
function pause(e: Song3DEngine, out: Out): Song3DEngine {
  if (e.paused || e.stage.kind === "ended") return e;
  if (e.note) out.push({ kind: "stop", at: e.now, shell: e.note.shell });
  return { ...e, paused: true, note: null, touches: [] };
}

/** Pause closes. */
function resume(e: Song3DEngine, out: Out): Song3DEngine {
  if (!e.paused) return e;
  const x: Song3DEngine = { ...e, paused: false, turned: false }, s = x.stage;
  // A turn while Pause was open: its rule applies now, once, in place of the resume rules below.
  if (e.turned && s.kind !== "picture" && s.kind !== "ending" && s.kind !== "ended") return rotate(x, out);
  switch (s.kind) {
    // Mid-playback the song starts again after the 1.0 s rest, at the step Helper now gives it, and as slow as the playback was.
    case "play": return again(x, s.play.slower, out);
    case "parts": return s.play ? partAgain(x, s.part, out) : x;
    // The fingers are forgotten, so the song's rest begins.
    case "hold": return beginRest(x, x.now, out);
    // The right shell's show was stopped: it plays again in full, then the slip goes on.
    case "slip": return s.next === "after" && x.now < s.until - SONG3D_SLIP_QUIET_MS ? { ...x, stage: { ...s, next: "show", until: x.now } } : x;
    // Sound a Word's right-shell show was stopped: it plays again in full, then the turn resumes.
    case "prompt": return s.next === "resume" ? { ...x, stage: { ...s, next: "show", until: x.now } } : x;
    // Free Play's ending after Helper was switched off waited for Pause to close.
    case "ending": return s.until === null ? beginEnding(x, x.now, s.phase, out) : x;
    // A rest goes on; the child's turn keeps its place and its guide; the picture screen stays in place.
    default: return x;
  }
}

/** The current song hasn't played yet: the opening, the rest before it, or the hold before that rest. */
const unheard = (s: Song3DStage) => s.kind === "hold" || (s.kind === "rest" && (s.why === "opening" || s.why === "rest"));

/** Helper switched on the Pause sheet. */
function helper(e: Song3DEngine, on: unknown): Song3DEngine {
  const r = e.round;
  if (!e.paused || typeof on !== "boolean" || on === r.helper || settled(r)) return e;
  let { shortFrom, pattern, lives, phase } = r, stage = e.stage;
  // Turning Helper on shortens the next song: the one waiting, if it hasn't played, or else the one after it.
  // Sound a Word never shortens its three sounds, so `shortFrom` stays null.
  if (on && shortFrom === null && r.rules.mode !== "word") {
    shortFrom = unheard(stage) ? r.song : r.song + 1;
    if (shortFrom === r.song) pattern = song3DSong(r.rules, r.seed, r.song, true);
  }
  if (lives) {
    lives = configureLives(lives, on);
    // Switched off with 3 or more slips spent: the round is over, and its ending waits for Pause to close.
    if (lives.hearts === 0) {
      phase = "over";
      stage = { kind: "ending", phase: "over", until: null };
    }
  }
  return { ...e, round: { ...r, helper: on, shortFrom, pattern, lives, phase, helped: r.rules.mode === "word" ? r.helped : true }, stage };
}

/** A screen turn: what sounds stops now, the fingers are forgotten, and Mina plays again after the rest. Picture screen redraws in place and replays nothing. */
function rotate(e: Song3DEngine, out: Out): Song3DEngine {
  const s = e.stage;
  if (s.kind === "picture" || s.kind === "ending" || s.kind === "ended") return e;
  // Under the Pause sheet nothing plays, rests or ends: the turn is only noted, and resume applies it.
  if (e.paused) return e.turned ? e : { ...e, turned: true };
  const x: Song3DEngine = { ...advance(letGo(e), e.now, out), touches: [] };
  // A replay after a turn mid-guide or mid-slip keeps the slower step.
  const slower = (fallback: number) => (e.guide || s.kind === "slip" ? SONG3D_SLOWER_MS : fallback);
  switch (s.kind) {
    case "rest": {
      // The rest plays the song it was leading into. The opening keeps its 2.4 s, so the start line is never talked over.
      // With a screen reader on, a turn during a level's next-song rest restarts the full 2.4 s joined lead (re-saying "Song N of M done. Listen, N notes").
      const ms = x.screenReader && s.why === "rest" && x.round.rules.mode === "level" ? restMs(x, "rest") : restMs(x, "again");
      const until = s.why === "opening" ? Math.max(s.until, x.now + ms) : x.now + ms;
      const step = slower(s.slower);
      // A turn the very moment a rest began changes no timing, so it sends no second rest; mid-guide it still
      // takes the slower step.
      if (until === s.until) {
        if (step !== s.slower) return { ...x, stage: { ...s, slower: step } };
        return x.note === e.note && !e.touches.length ? e : x;
      }
      out.push({ kind: "rest", at: x.now, ms: until - x.now });
      return { ...x, stage: { kind: "rest", until, why: s.why === "replay" ? "again" : s.why, slower: step } };
    }
    case "hold": return beginRest(x, x.now, out);
    case "play": return again(x, slower(s.play.slower), out);
    case "turn": return again(x, slower(0), out);
    case "parts": return partAgain(x, s.part, out);
    // Free Play's last heart: the show stops, and the ending follows at once.
    case "slip": return x.round.phase === "over" ? beginEnding(x, x.now, "over", out) : again(x, slower(0), out);
    case "prompt": return again(x, 0, out);
  }
}

/** The note sounding or glowing lets go now, sound and glow together. */
function letGo(e: Song3DEngine): Song3DEngine {
  const n = e.note;
  if (!n || (n.faded && n.dark)) return e;
  if (!n.faded) return { ...e, note: { ...n, release: e.now, tail: 0, ...(e.round.rules.mode === "word" ? { cutNarration: true } : {}) } };
  return { ...e, note: { ...n, tail: e.now - (n.release as number) } };
}

const playback = (e: Song3DEngine, start: number, notes: readonly number[], first: number, slower: number): Song3DPlayback => ({
  start, pace: song3DPace(e.round.rules.mode, e.round.pattern.length, e.round.helper, slower), slower, notes, first, next: 0,
});

/** A part plays at the song's own pace. */
function partPlayback(e: Song3DEngine, part: number, start: number): Song3DPlayback {
  const parts = song3DParts(e.round), first = parts.slice(0, part).reduce((n, p) => n + p.length, 0);
  return playback(e, start, parts[part], first, 0);
}

const integer = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function down(e: Song3DEngine, touches: readonly Song3DTouch[], out: Out): Song3DEngine {
  // Outside the child's turn a touch-down is ignored completely: it is never tracked, so its lift changes nothing.
  if (!Array.isArray(touches) || e.stage.kind !== "turn") return e;
  const expected = e.round.pattern[e.round.cursor];
  let fresh: Song3DTouch[] = [];
  for (const t of touches) {
    if (!t || !integer(t.id) || !integer(t.shell) || t.shell < 0 || t.shell >= e.round.rules.shells) continue;
    if (e.touches.some(d => d.id === t.id) || fresh.some(d => d.id === t.id)) continue;
    fresh.push({ id: t.id, shell: t.shell });
  }
  // With the guide on, a touch on any other shell does nothing at all: no sound, no slip, no replay.
  if (e.guide) fresh = fresh.filter(t => t.shell === expected);
  if (!fresh.length) return e;
  const held = { ...e, touches: [...e.touches, ...fresh] };
  // Only the event's first touch-down can count; the others are the ignored double contact.
  const first = fresh[0];
  // A second finger on a shell a turn finger still holds is ignored, even after the 1.5 s sustain has let the note go.
  if (e.touches.some(t => t.shell === first.shell)) return held;
  if (e.last && e.last.shell !== first.shell && e.now - e.last.at <= SONG3D_DOUBLE_CONTACT_MS) return held;
  return tap(held, first.shell, out);
}

/** A touch-down that counts on the child's turn. */
function tap(e: Song3DEngine, shell: number, out: Out): Song3DEngine {
  const round = e.round, at = e.now, expected = round.pattern[round.cursor], right = shell === expected;
  // A wrong note lets go at 150 ms even with the finger down, and its glow goes out as it fades.
  // In Sound a Word, narration cuts with no fade at 150 ms while any fallback tone fades over 80 ms.
  const note: Song3DNote = right
    ? { shell, by: "child", onset: at, release: null, tail: SONG3D_GLOW_TAIL_MS, faded: false, dark: false }
    : { shell, by: "child", onset: at, release: at + SONG3D_SLIP_RELEASE_MS, tail: 0, faded: false, dark: false, ...(round.rules.mode === "word" ? { cutNarration: true } : {}) };
  const answered = { ...start(e, note, right ? round.cursor : null, out), last: { at, shell } };
  if (!right) return round.rules.mode === "word" ? wordOutOfOrder(answered, shell, expected) : slip(answered, shell, expected, out);
  const cursor = round.cursor + 1;
  if (cursor < round.pattern.length) return { ...answered, round: { ...round, phase: "repeat", cursor }, stage: { kind: "turn", quiet: at, idle: false } };
  const score = song3DAddScore(round.score, round.pattern.length);
  if (round.rules.mode === "word") return wordEnterPicture({ ...answered, round: { ...round, phase: "picture", cursor, score } }, at, out);
  // The last song of a level: the win sweep of the calm ending replaces the wave, so the two never play on top of each other.
  if (round.rules.mode === "level" && round.song === round.rules.units.length - 1)
    return beginEnding({ ...answered, round: { ...round, phase: "cleared", cursor, score } }, at, "cleared", out);
  out.push({ kind: "wave", at });
  const song = round.song + 1, short = round.shortFrom !== null && song >= round.shortFrom;
  const pattern = song3DSong(round.rules, round.seed, song, short);
  return { ...answered, round: { ...round, song, pattern, cursor: 0, phase: "watch", score }, stage: { kind: "hold", tap: at }, songSlips: 0, guide: false };
}

/** A wrong tap: it counts toward the stars; in Free Play it spends a heart, and the last one ends the round; in a world the second on a song brings the guide. */
function slip(e: Song3DEngine, shell: number, expected: number, out: Out): Song3DEngine {
  const r = e.round, at = e.now, songSlips = Math.min(SONG3D_COUNT_MAX, e.songSlips + 1);
  out.push({ kind: "slip", at, shell, expected });
  let round: Song3DState = { ...r, slips: Math.min(SONG3D_COUNT_MAX, r.slips + 1) }, guide = e.guide;
  if (r.lives) {
    // Not `hitLives`: a slip spends exactly one heart, with no 1.2 s guard to step down.
    const lives = { ...r.lives, hearts: r.lives.hearts - 1, hit: r.lives.hit + 1 };
    round = { ...round, lives, phase: lives.hearts === 0 ? "over" : r.phase };
  } else if (songSlips >= 2) {
    guide = true;
    round = { ...round, helped: true };
  }
  const showAt = e.screenReader
    ? (round.lives && round.lives.hearts > 0 ? SONG3D_READER_JOINED_REST_MS : SONG3D_READER_REST_MS)
    : SONG3D_SHOW_AT_MS;
  return { ...e, round, songSlips, guide, stage: { kind: "slip", at, shell, expected, next: "hmm", until: at + SONG3D_HMM_AT_MS, ...(showAt !== SONG3D_SHOW_AT_MS ? { showAt } : {}) } };
}

/** The next beat of a slip's timeline. */
function slipBeat(e: Song3DEngine, s: Extract<Song3DStage, { kind: "slip" }>, out: Out): Song3DEngine {
  const at = s.until;
  if (s.next === "hmm") {
    out.push({ kind: "hmm", at, ms: SONG3D_HMM_MS });
    return { ...e, stage: { ...s, next: "show", until: s.at + (s.showAt ?? SONG3D_SHOW_AT_MS) } };
  }
  if (s.next === "show") {
    // The right shell glows and sings, and its dot glows.
    const show = song3DShowMs(e.round.helper);
    const shown = start(e, { shell: s.expected, by: "song", onset: at, release: at + show, tail: 0, faded: false, dark: false }, e.round.cursor, out);
    return { ...shown, stage: { ...s, next: "after", until: at + show + SONG3D_SLIP_QUIET_MS } };
  }
  if (e.round.phase === "over") return beginEnding(e, at, "over", out);
  // The same song from the start, 100 ms slower a step; the child starts again on note 1.
  const round: Song3DState = { ...e.round, phase: "watch", cursor: 0 };
  return { ...e, round, stage: { kind: "play", play: playback({ ...e, round }, at, round.pattern, 0, SONG3D_SLOWER_MS) } };
}

function beginEnding(e: Song3DEngine, at: number, phase: "cleared" | "over", out: Out): Song3DEngine {
  out.push({ kind: "ending", at, phase, ms: SONG3D_ENDING_MS });
  return { ...e, stage: { kind: "ending", phase, until: at + SONG3D_ENDING_MS } };
}

/** A note starts, ending the one before it at once. */
function start(e: Song3DEngine, note: Song3DNote, dot: number | null, out: Out): Song3DEngine {
  if (e.note) out.push({ kind: "cut", at: note.onset, shell: e.note.shell });
  out.push({ kind: "onset", at: note.onset, shell: note.shell, by: note.by, dot });
  return { ...e, note };
}

function lift(e: Song3DEngine, ids: readonly number[], out: Out): Song3DEngine {
  if (!Array.isArray(ids)) return e;
  const touches = e.touches.filter(t => !ids.includes(t.id));
  if (touches.length === e.touches.length) return e;
  let next: Song3DEngine = { ...e, touches };
  const note = e.note;
  // A child's note lets go when the last finger on its shell lifts, but never before it has sounded 180 ms.
  if (note && note.by === "child" && note.release === null && !touches.some(t => t.shell === note.shell)) next = { ...next, note: { ...note, release: Math.max(e.now, note.onset + SONG3D_MIN_NOTE_MS) } };
  if (next.stage.kind !== "hold" || touches.length) return next;
  // The note lets go first, then the rest begins, both at this lift.
  return beginRest(advance(next, e.now, out), e.now, out);
}

function beginRest(e: Song3DEngine, at: number, out: Out): Song3DEngine {
  const ms = restMs(e, "rest");
  out.push({ kind: "rest", at, ms });
  return { ...e, stage: { kind: "rest", until: at + ms, why: "rest", slower: 0 } };
}

/** The next thing due with time: the earliest, and at one moment the note's own changes before the song's. */
type Due = { readonly at: number; readonly run: (e: Song3DEngine, out: Out) => Song3DEngine };
function due(e: Song3DEngine): Due | null {
  // Offered in priority order: at one moment the first offered runs first.
  const pick: { best: Due | null } = { best: null };
  const offer = (at: number, run: Due["run"]) => {
    if (!pick.best || at < pick.best.at) pick.best = { at, run };
  };
  const note = e.note;
  if (note) {
    if (note.release === null) offer(note.onset + SONG3D_SUSTAIN_MS, x => ({ ...x, note: { ...note, release: note.onset + SONG3D_SUSTAIN_MS } }));
    else {
      const release = note.release;
      if (!note.faded) offer(release, (x, out) => {
        if (note.cutNarration) out.push({ kind: "narration-cut", at: release, shell: note.shell });
        out.push({ kind: "fade", at: release, shell: note.shell });
        return { ...x, note: { ...note, faded: true } };
      });
      else if (!note.dark) offer(release + note.tail, (x, out) => (out.push({ kind: "dark", at: release + note.tail, shell: note.shell }), { ...x, note: { ...note, dark: true } }));
      else offer(release + Math.max(SONG3D_FADE_MS, note.tail), x => ({ ...x, note: null }));
    }
  }
  const stage = e.stage;
  switch (stage.kind) {
    case "rest":
      offer(stage.until, x => ({ ...x, stage: { kind: "play", play: playback(x, stage.until, x.round.pattern, 0, stage.slower) } }));
      break;
    case "hold":
      offer(stage.tap + SONG3D_HOLD_FALLBACK_MS, (x, out) => beginRest(x, stage.tap + SONG3D_HOLD_FALLBACK_MS, out));
      break;
    case "play":
      offerPlayback(stage.play, offer, (x, play) => ({ ...x, stage: { kind: "play", play } }), (x, out, at) => {
        out.push({ kind: "turn", at });
        if (x.guide) out.push({ kind: "guide", at });
        // A finger left down from an earlier turn (past the 3 s fallback, or across a Replay) is not carried into this one.
        return { ...x, round: { ...x.round, phase: "repeat" }, touches: [], stage: { kind: "turn", quiet: at, idle: false } };
      });
      break;
    case "parts":
      if (stage.play) offerPlayback(stage.play, offer, (x, play) => ({ ...x, stage: { ...stage, play } }), x => ({ ...x, stage: { ...stage, play: null } }));
      break;
    case "turn":
      if (!stage.idle && song3DIdleAllowed({ mode: e.round.rules.mode, listenOnly: e.listenOnly, guide: e.guide })) {
        const at = stage.quiet + SONG3D_IDLE_MS;
        offer(at, (x, out) => (out.push({ kind: "idle", at }), { ...x, stage: { ...stage, idle: true } }));
      }
      break;
    case "slip":
      offer(stage.until, (x, out) => slipBeat(x, stage, out));
      break;
    case "prompt":
      offer(stage.until, (x, out) => wordPromptBeat(x, stage, out, start));
      break;
    case "ending": {
      const until = stage.until;
      if (until !== null) offer(until, (x, out) => (out.push({ kind: "end", at: until, phase: stage.phase }), { ...x, stage: { kind: "ended" } }));
      break;
    }
  }
  return pick.best;
}

/** A playback's next note, or its end one step after its last note started. */
function offerPlayback(
  play: Song3DPlayback,
  offer: (at: number, run: Due["run"]) => void,
  keep: (e: Song3DEngine, play: Song3DPlayback) => Song3DEngine,
  end: (e: Song3DEngine, out: Out, at: number) => Song3DEngine,
) {
  const { start: begin, pace, notes, next } = play;
  if (next < notes.length) {
    const at = begin + next * pace.step;
    offer(at, (x, out) => keep(start(x, { shell: notes[next], by: "song", onset: at, release: at + pace.lit, tail: 0, faded: false, dark: false }, play.first + next, out), { ...play, next: next + 1 }));
  } else {
    const at = begin + notes.length * pace.step;
    offer(at, (x, out) => end(x, out, at));
  }
}

/** Runs everything due up to `target`, in order, then sets the clock there. */
function advance(e: Song3DEngine, target: number, out: Out): Song3DEngine {
  let x = e;
  for (let d = due(x); d && d.at <= target; d = due(x)) x = d.run({ ...x, now: Math.max(x.now, d.at) }, out);
  return x.now === target ? x : { ...x, now: target };
}
