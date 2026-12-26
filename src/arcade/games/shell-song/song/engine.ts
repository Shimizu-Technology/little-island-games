/**
 * The pure 3D Shell Song engine, part 1: the worlds and Free Play (spec: "Playback: pace, light and
 * rest", "The child's turn", "Replay and \"In parts\"", "Score, stars, saves and dares",
 * "Timing on the device").
 *
 * Touches, buttons and whole-millisecond time steps go in; the round's state and a list of events come
 * out. The engine plays no sound and draws nothing: the board turns each `onset` into the shell's glow
 * and its `play()` in the same tick. The same seed and the same inputs always give the same state and
 * the same events, however the time between inputs is cut into steps, because everything that happens
 * with time happens at an exact millisecond and in a fixed order.
 *
 * The round's own record (`round`) is the SS1.02 state, and every state the engine reaches passes
 * `validSong3DState`. Around it the engine keeps what only matters while the round runs: the clock,
 * the stage of the song, the one note sounding, and the fingers that are down. Shell Song saves nothing
 * in the middle of a round, so none of that is ever stored.
 *
 * How a round goes:
 * - Song 1 starts 2.4 s after the level card closes, which is when the engine is made.
 * - Playback lights and sounds each note as one `onset`. Outside the child's turn (the opening,
 *   playback, the rest, "In parts", the hold after a song and the endings) the shells don't answer:
 *   a touch-down there is ignored completely, so it is never tracked and its lift changes nothing.
 *   Replay is off.
 * - The child's turn has no clock. A tap counts on touch-down and fills its dot at once. The note
 *   sounds and glows at least 180 ms, sustains while held up to 1.5 s, fades over 80 ms on release, and
 *   its glow goes out 120 ms after release. Any new onset ends the note before it at once (`cut`): its
 *   glow goes out, and its sound gets the shared 80 ms crossfade, never a hard stop.
 * - A finished song adds 10 points a tap, once, and a soft `wave`. The next song's 1.0 s rest starts
 *   when the last finger that came down on the turn lifts, or 3 s after the song's last tap if one
 *   stays down.
 *
 * Left for the engine's second part (SS1.04), each with its seam here:
 * - a tap on the wrong shell answers like any tap, publishes `slip`, and parks the round in the
 *   `slip` stage, which waits for the slip's timeline (right shell, slower replay, hearts, the guide);
 * - stars and the round's result, Free Play's out-of-hearts ending and the calm endings' timing;
 * - Helper switched mid-round: each playback fixes its own pace when it starts, so a new step applies
 *   from the next playback; `song3DPace` already takes the slower replay's extra milliseconds;
 * - the guide: `song3DIdleAllowed` already takes it, and it is off in this part;
 * - Pause and turning the screen: both restart a song through the same rest-then-playback path, and
 *   every rest fixes its own length when it begins.
 * Sound a Word has its own rules (SS1.05) and is refused here.
 */
import { song3DSong, type Song3DRules } from "./generator";
import { SONG3D_COUNT_MAX, createSong3DState, type Song3DState } from "./state";
import {
  SONG3D_DOUBLE_CONTACT_MS, SONG3D_FADE_MS, SONG3D_GLOW_TAIL_MS, SONG3D_HOLD_FALLBACK_MS, SONG3D_IDLE_MS, SONG3D_MIN_NOTE_MS,
  SONG3D_OPENING_MS, SONG3D_PARTS_FROM, SONG3D_PART_NOTES, SONG3D_REPLAY_MS, SONG3D_REST_MS, SONG3D_SUSTAIN_MS, song3DPace, type Song3DPace,
} from "./timing";

/** One finger on a shell, as the gesture surface reports it at touch-down. A touch keeps the shell it came down on. */
export type Song3DTouch = { readonly id: number; readonly shell: number };

export type Song3DInput =
  /** Time passes, in whole milliseconds. */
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
  | { readonly type: "finish" };

/** Every event carries `at`, the engine's clock in ms since the level card closed. */
export type Song3DEvent =
  /** A note starts: its sound and its glow, one event. `dot` is the song dot it lights or fills; null for a wrong tap. */
  | { readonly kind: "onset"; readonly at: number; readonly shell: number; readonly by: "song" | "child"; readonly dot: number | null }
  /** The note lets go: its sound fades out over 80 ms. */
  | { readonly kind: "fade"; readonly at: number; readonly shell: number }
  /** The note's glow goes out. */
  | { readonly kind: "dark"; readonly at: number; readonly shell: number }
  /** A new onset ends this note at once: its glow goes out now, and its sound gets the 80 ms crossfade (the board's `release()`), never a hard stop. */
  | { readonly kind: "cut"; readonly at: number; readonly shell: number }
  /** Playback is over: the child's turn. */
  | { readonly kind: "turn"; readonly at: number }
  /** A song finished: the soft wave under the shells, before the rest. */
  | { readonly kind: "wave"; readonly at: number }
  /** The rest before the next song begins, `ms` long. */
  | { readonly kind: "rest"; readonly at: number; readonly ms: number }
  /** The child's turn has been quiet 10 s: Replay glows softly. */
  | { readonly kind: "idle"; readonly at: number }
  /** A tap on the wrong shell. Its timeline is the engine's second part. */
  | { readonly kind: "slip"; readonly at: number; readonly shell: number; readonly expected: number }
  /** The round ends: every song played (`cleared`) or Free Play's Finish (`stopped`). */
  | { readonly kind: "end"; readonly at: number; readonly phase: "cleared" | "stopped" };

/** A run of notes Mina plays: the whole song, or one part of it. */
export type Song3DPlayback = {
  readonly start: number;
  /** Fixed when the playback starts. */
  readonly pace: Song3DPace;
  readonly notes: readonly number[];
  /** The song dot of the run's first note. */
  readonly first: number;
  /** How many of the notes have started. */
  readonly next: number;
};

export type Song3DStage =
  /** Waiting to play the song: the 2.4 s opening, the 1.0 s rest, or Replay's 0.5 s. */
  | { readonly kind: "rest"; readonly until: number; readonly why: "opening" | "rest" | "replay" }
  /** A song just finished: waiting for the last finger to lift, or 3 s after the last tap. */
  | { readonly kind: "hold"; readonly tap: number }
  | { readonly kind: "play"; readonly play: Song3DPlayback }
  /** The child's turn. `quiet` is when it began or last answered a tap. */
  | { readonly kind: "turn"; readonly quiet: number; readonly idle: boolean }
  /** "In parts" is open on `part`, and `play` is the part playing, if one is. */
  | { readonly kind: "parts"; readonly part: number; readonly play: Song3DPlayback | null }
  /** A wrong tap, waiting for the slip's timeline (SS1.04). */
  | { readonly kind: "slip"; readonly at: number; readonly shell: number }
  | { readonly kind: "ended" };

/** The one note sounding or glowing. */
export type Song3DNote = {
  readonly shell: number;
  readonly by: "song" | "child";
  readonly onset: number;
  /** When it lets go; null while a child's note is held. */
  readonly release: number | null;
  /** How long its glow stays after release: 0 for Mina's notes, which go dark as they let go, and 120 ms for a tap. */
  readonly tail: number;
  readonly faded: boolean;
  readonly dark: boolean;
};

export type Song3DEngine = {
  /** The round's record, as `validSong3DState` checks it. */
  readonly round: Song3DState;
  /** Ms since the level card closed. */
  readonly now: number;
  readonly stage: Song3DStage;
  readonly note: Song3DNote | null;
  /** Fingers that came down on the child's turn and are still down, in the order they came down. */
  readonly touches: readonly Song3DTouch[];
  /** The last touch-down that counted, for the 30 ms double-contact rule. */
  readonly last: { readonly at: number; readonly shell: number } | null;
  /** A listen-only dare is chosen: the idle glow stays off. */
  readonly listenOnly: boolean;
};

export type Song3DOptions = { readonly helper?: boolean; readonly listenOnly?: boolean };

/** A round whose level card has just closed. */
export function createSong3DEngine(rules: Song3DRules, seed: number, options: Song3DOptions = {}): Song3DEngine {
  if (rules.mode === "word") throw new RangeError("Sound a Word plays by its own rules, not this engine's");
  return { round: createSong3DState(rules, seed, !!options.helper), now: 0, stage: { kind: "rest", until: SONG3D_OPENING_MS, why: "opening" }, note: null, touches: [], last: null, listenOnly: !!options.listenOnly };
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

/** The shell glowing now, or null. */
export const song3DLit = (e: Song3DEngine) => (e.note && !e.note.dark ? e.note.shell : null);
/** Replay works only on the child's turn. */
export const song3DCanReplay = (e: Song3DEngine) => e.stage.kind === "turn";
/** "In parts" can open: on the child's turn, for a song of 7 taps or more. */
export const song3DCanOpenParts = (e: Song3DEngine) => e.stage.kind === "turn" && e.round.pattern.length >= SONG3D_PARTS_FROM;
/** Replay glows softly. */
export const song3DIdle = (e: Song3DEngine) => e.stage.kind === "turn" && e.stage.idle;

type Out = Song3DEvent[];

/** Applies one input. The engine is returned unchanged, with no events, when the input does nothing. */
export function song3DReduce(e: Song3DEngine, input: Song3DInput): { engine: Song3DEngine; events: Song3DEvent[] } {
  const out: Out = [];
  let next: Song3DEngine;
  switch (input?.type) {
    case "step":
      if (typeof input.ms !== "number" || !Number.isInteger(input.ms) || input.ms < 0 || e.now + input.ms > Number.MAX_SAFE_INTEGER) return { engine: e, events: out };
      next = advance(e, e.now + input.ms, out);
      break;
    case "down": next = down(e, input.touches, out); break;
    case "up":
    case "cancel": next = lift(e, input.ids, out); break;
    case "replay": next = replay(e); break;
    case "parts-open": next = song3DCanOpenParts(e) ? { ...e, stage: { kind: "parts", part: 0, play: null } } : e; break;
    case "parts-play": next = e.stage.kind === "parts" && !e.stage.play ? { ...e, stage: { ...e.stage, play: partPlayback(e, e.stage.part) } } : e; break;
    case "parts-next": next = e.stage.kind === "parts" && !e.stage.play ? { ...e, stage: { ...e.stage, part: (e.stage.part + 1) % song3DParts(e.round).length } } : e; break;
    case "parts-close": next = e.stage.kind === "parts" ? restart(releasePart(e)) : e; break;
    case "finish": next = finish(e, out); break;
    // A slide keeps every touch on the shell it came down on.
    default: return { engine: e, events: out };
  }
  // Anything an input starts now (a part's first note, a note let go after 180 ms) happens now.
  if (next !== e) next = advance(next, next.now, out);
  return { engine: next, events: out };
}

/** Lets `ms` pass. */
export const song3DStep = (e: Song3DEngine, ms: number) => song3DReduce(e, { type: "step", ms });

function replay(e: Song3DEngine): Song3DEngine {
  return e.stage.kind === "turn" ? restart(e) : e;
}

/** Replay, or closing "In parts": the song again from note 1 after 0.5 s, counted as one Replay. */
function restart(e: Song3DEngine): Song3DEngine {
  return { ...e, round: { ...e.round, phase: "watch", cursor: 0, replays: Math.min(SONG3D_COUNT_MAX, e.round.replays + 1) }, stage: { kind: "rest", until: e.now + SONG3D_REPLAY_MS, why: "replay" } };
}

/** Closing "In parts" lets a playing part note go at once, so the pause before the replay is dark and quiet. */
function releasePart(e: Song3DEngine): Song3DEngine {
  const note = e.note;
  return note && note.by === "song" && !note.faded ? { ...e, note: { ...note, release: e.now } } : e;
}

/** Free Play's Finish. It is hidden, and refused, while "In parts" is open. */
function finish(e: Song3DEngine, out: Out): Song3DEngine {
  if (e.round.rules.mode !== "free" || e.stage.kind === "ended" || e.stage.kind === "parts") return e;
  out.push({ kind: "end", at: e.now, phase: "stopped" });
  return { ...e, round: { ...e.round, phase: "stopped" }, stage: { kind: "ended" } };
}

const playback = (e: Song3DEngine, start: number, notes: readonly number[], first: number): Song3DPlayback => ({ start, pace: song3DPace(e.round.rules.mode, e.round.pattern.length, e.round.helper), notes, first, next: 0 });

function partPlayback(e: Song3DEngine, part: number): Song3DPlayback {
  const parts = song3DParts(e.round), first = parts.slice(0, part).reduce((n, p) => n + p.length, 0);
  return playback(e, e.now, parts[part], first);
}

const integer = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function down(e: Song3DEngine, touches: readonly Song3DTouch[], out: Out): Song3DEngine {
  // Outside the child's turn a touch-down is ignored completely: it is never tracked, so its lift changes nothing.
  if (!Array.isArray(touches) || e.stage.kind !== "turn") return e;
  const fresh: Song3DTouch[] = [];
  for (const t of touches) {
    if (!t || !integer(t.id) || !integer(t.shell) || t.shell < 0 || t.shell >= e.round.rules.shells) continue;
    if (e.touches.some(d => d.id === t.id) || fresh.some(d => d.id === t.id)) continue;
    fresh.push({ id: t.id, shell: t.shell });
  }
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
  const sounded = start(e, { shell, by: "child", onset: at, release: null, tail: SONG3D_GLOW_TAIL_MS, faded: false, dark: false }, right ? round.cursor : null, out);
  const answered = { ...sounded, last: { at, shell } };
  if (!right) {
    out.push({ kind: "slip", at, shell, expected });
    return { ...answered, stage: { kind: "slip", at, shell } };
  }
  const cursor = round.cursor + 1;
  if (cursor < round.pattern.length) return { ...answered, round: { ...round, phase: "repeat", cursor }, stage: { kind: "turn", quiet: at, idle: false } };
  const score = song3DAddScore(round.score, round.pattern.length);
  out.push({ kind: "wave", at });
  if (round.rules.mode === "level" && round.song === round.rules.units.length - 1) {
    out.push({ kind: "end", at, phase: "cleared" });
    return { ...answered, round: { ...round, phase: "cleared", cursor, score }, stage: { kind: "ended" } };
  }
  const song = round.song + 1, short = round.shortFrom !== null && song >= round.shortFrom;
  const pattern = song3DSong(round.rules, round.seed, song, short);
  return { ...answered, round: { ...round, song, pattern, cursor: 0, phase: "watch", score }, stage: { kind: "hold", tap: at } };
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
  out.push({ kind: "rest", at, ms: SONG3D_REST_MS });
  return { ...e, stage: { kind: "rest", until: at + SONG3D_REST_MS, why: "rest" } };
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
      if (!note.faded) offer(release, (x, out) => (out.push({ kind: "fade", at: release, shell: note.shell }), { ...x, note: { ...note, faded: true } }));
      else if (!note.dark) offer(release + note.tail, (x, out) => (out.push({ kind: "dark", at: release + note.tail, shell: note.shell }), { ...x, note: { ...note, dark: true } }));
      else offer(release + Math.max(SONG3D_FADE_MS, note.tail), x => ({ ...x, note: null }));
    }
  }
  const stage = e.stage;
  switch (stage.kind) {
    case "rest":
      offer(stage.until, x => ({ ...x, stage: { kind: "play", play: playback(x, stage.until, x.round.pattern, 0) } }));
      break;
    case "hold":
      offer(stage.tap + SONG3D_HOLD_FALLBACK_MS, (x, out) => beginRest(x, stage.tap + SONG3D_HOLD_FALLBACK_MS, out));
      break;
    case "play":
      offerPlayback(stage.play, offer, (x, play) => ({ ...x, stage: { kind: "play", play } }), (x, out, at) => {
        out.push({ kind: "turn", at });
        // A finger left down from an earlier turn (past the 3 s fallback, or across a Replay) is not carried into this one.
        return { ...x, round: { ...x.round, phase: "repeat" }, touches: [], stage: { kind: "turn", quiet: at, idle: false } };
      });
      break;
    case "parts":
      if (stage.play) offerPlayback(stage.play, offer, (x, play) => ({ ...x, stage: { ...stage, play } }), x => ({ ...x, stage: { ...stage, play: null } }));
      break;
    case "turn":
      if (!stage.idle && song3DIdleAllowed({ mode: e.round.rules.mode, listenOnly: e.listenOnly, guide: false })) {
        const at = stage.quiet + SONG3D_IDLE_MS;
        offer(at, (x, out) => (out.push({ kind: "idle", at }), { ...x, stage: { ...stage, idle: true } }));
      }
      break;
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
