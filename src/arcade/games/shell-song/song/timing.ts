/**
 * The 3D Shell Song's clock (spec: "Playback: pace, light and rest", "The child's turn",
 * "Replay and \"In parts\"", "Timing on the device").
 *
 * Every length here is in whole milliseconds. The engine is stepped in whole milliseconds too, so a
 * round reads the same however its time is cut into steps.
 *
 * The pace follows a song's length the same way in every world: a *step* is the time from one note's
 * start to the next one's, split into a lit part and a dark gap of `max(80 ms, 15% of the step)`, so two
 * notes on the same shell always read as two. Helper adds 120 ms a step. Sound a Word keeps its own
 * 3,200 ms step, the same with Helper. Levels never step faster than 500 ms: only Free Play reaches
 * 440 ms, from 10 notes.
 */
import type { Song3DRules } from "./generator";

/** A song's pace: the step, and its lit part and dark gap. */
export type Song3DPace = { readonly step: number; readonly lit: number; readonly dark: number };

/** Song 1 starts this long after the level card closes, whether or not the start line plays (ruling H3). */
export const SONG3D_OPENING_MS = 2400;
/** The rest before each later song, from the child's last release to the next song's first glow. */
export const SONG3D_REST_MS = 1000;
/** If a finger stays down after a song's last tap, the rest starts this long after that tap. */
export const SONG3D_HOLD_FALLBACK_MS = 3000;
/** Replay, and closing "In parts", start the song again this long after the press. */
export const SONG3D_REPLAY_MS = 500;
/** A touch shorter than this still glows and sounds this long. */
export const SONG3D_MIN_NOTE_MS = 180;
/** A held shell sings for at most this long, then lets go as if released. */
export const SONG3D_SUSTAIN_MS = 1500;
/** On release a note fades out over this long. */
export const SONG3D_FADE_MS = 80;
/** A child's note glows on this long after its release. */
export const SONG3D_GLOW_TAIL_MS = 120;
/** A touch-down on another shell this soon after the last one that counted is an accidental double contact. */
export const SONG3D_DOUBLE_CONTACT_MS = 30;
/** After this long on the child's turn with no tap, the Replay button glows softly. */
export const SONG3D_IDLE_MS = 10_000;

/**
 * A slip's timeline, from the wrong tap's touch-down. The sounds come one at a time: the tapped note
 * answers at 0 ms and lets go at 150 ms (its 80 ms fade has ended by 230 ms); the soft "hmm" plays at
 * 230 ms for 250 ms; the right shell sings from 480 ms for 1.0 s (1.5 s with Helper); then 600 ms of
 * quiet, and the same song again from the start, 100 ms slower a step. 2.08 s in all (2.58 s with Helper).
 */
export const SONG3D_SLIP_RELEASE_MS = 150;
/** The soft "hmm", and Mina's head tilt with it. */
export const SONG3D_HMM_AT_MS = SONG3D_SLIP_RELEASE_MS + 80;
/** The "hmm" lasts this long. */
export const SONG3D_HMM_MS = 250;
/** The right shell glows and sings from here. */
export const SONG3D_SHOW_AT_MS = SONG3D_HMM_AT_MS + SONG3D_HMM_MS;
/** How long the right shell shows: 1.0 s, or 1.5 s with Helper's longer look. */
export const SONG3D_SHOW_MS = 1000;
export const SONG3D_HELPER_SHOW_MS = 1500;
/** The quiet after the right shell, before the slower replay. */
export const SONG3D_SLIP_QUIET_MS = 600;
/** A slip's replay, and the replay before the guide, are this much slower a step. */
export const SONG3D_SLOWER_MS = 100;
/** The calm ending: a cleared level's win sweep, or Free Play's out-of-hearts ending, before the result card. */
export const SONG3D_ENDING_MS = 1200;

/** How long the right shell shows after a slip. */
export const song3DShowMs = (helper: boolean) => (helper ? SONG3D_HELPER_SHOW_MS : SONG3D_SHOW_MS);
/** From a slip's touch-down to the slower replay's first note: 2,080 ms, or 2,580 ms with Helper. */
export const song3DSlipMs = (helper: boolean) => SONG3D_SHOW_AT_MS + song3DShowMs(helper) + SONG3D_SLIP_QUIET_MS;

/** Helper's slower step. */
export const SONG3D_HELPER_MS = 120;
/** The shortest dark gap between two notes, about 5 frames at 60 Hz. */
export const SONG3D_MIN_DARK_MS = 80;
/** "In parts" is offered for songs of this many taps or more. */
export const SONG3D_PARTS_FROM = 7;
/** "In parts" plays songs other than World 5's tunes this many notes at a time. */
export const SONG3D_PART_NOTES = 3;

/** Sound a Word's step: each sound is lit 1,900 ms, long enough for the longest phoneme clip. */
export const SONG3D_WORD_PACE: Song3DPace = { step: 3200, lit: 1900, dark: 1300 };
/** Screen reader on: minimum lead before a board-played sound after a single-line announcement. */
export const SONG3D_READER_REST_MS = 1800;
/** Screen reader on: minimum lead before a board-played sound after a joined two-part announcement. */
export const SONG3D_READER_JOINED_REST_MS = 2400;

/** The dark gap of a step: `max(80 ms, 15% of the step)`, to the whole millisecond. */
export const song3DDark = (step: number) => Math.max(SONG3D_MIN_DARK_MS, Math.round((step * 15) / 100));

/** The step before Helper, by song length in taps: 600 ms to 5 taps, 500 ms from 6, and 440 ms from 10 in Free Play only. */
export function song3DBaseStep(mode: Song3DRules["mode"], taps: number): number {
  if (!Number.isInteger(taps) || taps < 1) throw new RangeError(`A song has at least one tap, not ${taps}`);
  if (mode === "word") return SONG3D_WORD_PACE.step;
  if (mode === "free" && taps >= 10) return 440;
  return taps >= 6 ? 500 : 600;
}

/**
 * The pace of a song of `taps` taps. `slower` is added to the step on top of Helper's 120 ms: a
 * slip's replay, and the replay before the guide, play 100 ms slower a step.
 */
export function song3DPace(mode: Song3DRules["mode"], taps: number, helper: boolean, slower = 0): Song3DPace {
  if (!Number.isInteger(slower) || slower < 0) throw new RangeError(`A song only plays slower, not ${slower} ms`);
  const base = song3DBaseStep(mode, taps);
  if (mode === "word") return SONG3D_WORD_PACE;
  const step = base + (helper ? SONG3D_HELPER_MS : 0) + slower, dark = song3DDark(step);
  return { step, lit: step - dark, dark };
}
