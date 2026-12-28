/**
 * VoiceOver / screen-reader lines for 3D Shell Song (SS1.13, issue #612; spec: "Sound, light and access",
 * VoiceOver lines 918–927, "Sound a Word" line 635, and the VoiceOver test rows 1154–1160).
 *
 * Pure functions from the engine's state transitions and events to the exact spoken line:
 * - "Listen, N notes" before each song, and "Listen, 3 sounds" in Sound a Word;
 * - nothing during playback (or while Sound a Word's right-shell prompt is speaking);
 * - "Your turn"; "Song 2 of 4 done", joined with the next song's line ("Song 2 of 4 done. Listen, 4 notes");
 *   "Not that one. Listen again.";
 * - "Let's play it together" and "Next: <shell name>" before each guided tap;
 * - Sound a Word's "Next: <letter>" after the lit shell ends (never doubled with "Your turn");
 * - Free Play's "2 hearts left" / "1 heart left" and "So close!";
 * - the result's title and stars ("A song worth sharing, 2 stars"), never doubled with "Song N of M done".
 *
 * Follows the `announcementBetween` pattern of Beach Ball and Tall Order: each engine reduce produces at most
 * one spoken line, and `Song3DRun.batch` coalesces synchronous multi-reduce bursts (such as a screen-reader
 * tap's `down` + `up` or a late timer's `sync` + input) via `coalesceAnnouncements` so VoiceOver never drops
 * an earlier line posted in the same tick.
 */
import { song3DGuided, song3DStars, type Song3DEngine, type Song3DEvent } from '../song/engine';
import { SONG3D_SHELLS } from '../song/shells';

export const SONG3D_CLEARED_TITLE = 'A song worth sharing';
export const SONG3D_GAME_OVER_TITLE = 'So close!';
export const SONG3D_STOPPED_TITLE = 'A lovely place to stop';
export const SONG3D_YOUR_TURN = 'Your turn';
export const SONG3D_SLIP_LINE = 'Not that one. Listen again.';
export const SONG3D_SLIP_OVER_LINE = 'Not that one.';
export const SONG3D_GUIDE_LINE = "Let's play it together";

/** Joins lines produced in one tap or one event batch into a single spoken announcement, preserving terminal punctuation. */
export function joinAnnouncements(lines: readonly string[]): string {
  let out = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) { out = line; continue; }
    out += /[.!?]$/.test(out) ? ` ${line}` : `. ${line}`;
  }
  return out;
}

/**
 * Coalesces lines produced during one synchronous burst (`Song3DRun.batch`): drops a superseded "Your turn"
 * whenever any line follows it in the same burst (a late turn timer flushed right before Replay, or before a
 * wrong tap's "Not that one. Listen again."), so the child hears what happened, within its lead time, and joins
 * every other pair into one spoken announcement.
 */
export function coalesceAnnouncements(lines: readonly string[]): string {
  const kept: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (kept.length > 0 && kept[kept.length - 1] === SONG3D_YOUR_TURN) {
      kept[kept.length - 1] = line;
    } else {
      kept.push(line);
    }
  }
  return joinAnnouncements(kept);
}

/** "Listen, 4 notes" before a song, "Listen, 3 sounds" in Sound a Word, or a part's note count. */
export function song3DListenLine(engine: Pick<Song3DEngine, 'round' | 'stage'>): string {
  if (engine.round.rules.mode === 'word') {
    const n = engine.round.pattern.length;
    return `Listen, ${n} ${n === 1 ? 'sound' : 'sounds'}`;
  }
  const n = engine.stage.kind === 'parts' && engine.stage.play ? engine.stage.play.notes.length : engine.round.pattern.length;
  return `Listen, ${n} ${n === 1 ? 'note' : 'notes'}`;
}

/** "Song 2 of 4 done" after a finished world song (never on the last song, where the result line plays instead). */
export const song3DSongDoneLine = (done: number, total: number) => `Song ${done} of ${total} done`;

/** Free Play's remaining hearts after a slip: "2 hearts left", singular "1 heart left". */
export const song3DHeartsLeftLine = (hearts: number) => (hearts <= 0 ? '' : `${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left`);

/** "Next: striped turban" before each guided tap, so a child who cannot see the gentle light still knows the shell. */
export const song3DNextShellLine = (shell: number) => {
  const info = SONG3D_SHELLS[shell];
  return info ? `Next: ${info.shell}` : '';
};

/** The result card's spoken title and stars, e.g. "A song worth sharing, 2 stars", "So close!", or "A lovely place to stop". */
export function song3DResultLine(engine: Pick<Song3DEngine, 'round'>, phase: 'cleared' | 'over' | 'stopped', clearedTitle = SONG3D_CLEARED_TITLE): string {
  if (phase === 'over') return SONG3D_GAME_OVER_TITLE;
  if (phase === 'stopped') return SONG3D_STOPPED_TITLE;
  const stars = song3DStars(engine.round);
  return `${clearedTitle}, ${stars} ${stars === 1 ? 'star' : 'stars'}`;
}

/** Sound a Word's picture button label, as today ("Word picture: cat"). */
export const song3DPictureLabel = (word: string) => `Word picture: ${word}`;

/** True while Mina is actively playing notes or Sound a Word's prompt is speaking: nothing may be announced. */
function inPlayback(engine: Pick<Song3DEngine, 'stage' | 'now'>): boolean {
  if (engine.stage.kind === 'play' || engine.stage.kind === 'prompt') return true;
  return engine.stage.kind === 'parts' && engine.stage.play !== null && engine.now >= engine.stage.play.start;
}

/**
 * The one VoiceOver line for a single engine step/input transition, or empty string when nothing should speak.
 * - Nothing ever speaks during playback or while paused.
 * - When `wave` and `ending`/`end` arrive in the same batch on the last song, the result replaces "Song N of M done".
 * - In Sound a Word, when `turn` and `cue` ("Next: <letter>") arrive in the same tick after the 1,900 ms lit shell,
 *   only the `cue` speaks, never "Your turn" as well.
 * - On a guided turn, "Let's play it together" and the first "Next: <shell name>" replace "Your turn", and each
 *   correct guided tap announces the next shell until the song finishes.
 */
export function announcementBetween(
  before: Song3DEngine,
  after: Song3DEngine,
  events: readonly Song3DEvent[],
  clearedTitle = SONG3D_CLEARED_TITLE,
): string {
  if (after.paused || inPlayback(after)) return '';

  const endEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'end' }> => e.kind === 'end');
  const endingEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'ending' }> => e.kind === 'ending');
  const waveEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'wave' }> => e.kind === 'wave');
  const restEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'rest' }> => e.kind === 'rest');
  const slipEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'slip' }> => e.kind === 'slip');
  const turnEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'turn' }> => e.kind === 'turn');
  const guideEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'guide' }> => e.kind === 'guide');
  const cueEvent = events.find((e): e is Extract<Song3DEvent, { kind: 'cue' }> => e.kind === 'cue');

  const lines: string[] = [];

  if (waveEvent && !endEvent && !endingEvent && after.round.rules.mode === 'level') {
    const total = after.round.rules.units.length;
    const done = after.round.song > before.round.song ? after.round.song : before.round.song + 1;
    lines.push(song3DSongDoneLine(Math.min(done, total), total));
  }

  if (slipEvent) {
    if (after.round.lives) {
      const hearts = song3DHeartsLeftLine(after.round.lives.hearts);
      lines.push(hearts ? `Not that one. ${hearts}. Listen again.` : SONG3D_SLIP_OVER_LINE);
    } else {
      lines.push(SONG3D_SLIP_LINE);
    }
  }

  const enteredRest =
    (after.stage.kind === 'rest' && (before.stage.kind !== 'rest' || restEvent !== undefined))
    || (restEvent !== undefined && after.stage.kind === 'parts' && after.stage.play !== null && after.now < after.stage.play.start);
  if (enteredRest) {
    // A turn during a level's next-song rest restarts the 2.4 s joined lead and re-says "Song N of M done. Listen, N notes"
    // so the new line never drops the song-done part on iOS.
    if (!waveEvent && before.stage.kind === 'rest' && after.stage.kind === 'rest' && after.stage.why === 'rest' && after.round.rules.mode === 'level' && after.round.song > 0) {
      lines.push(song3DSongDoneLine(Math.min(after.round.song, after.round.rules.units.length), after.round.rules.units.length));
    }
    lines.push(song3DListenLine(after));
  }

  if (cueEvent) {
    lines.push(cueEvent.text);
  } else if (guideEvent) {
    const guided = song3DGuided(after);
    const next = guided !== null ? song3DNextShellLine(guided) : '';
    lines.push(next ? `${SONG3D_GUIDE_LINE}. ${next}` : SONG3D_GUIDE_LINE);
  } else if (turnEvent) {
    lines.push(SONG3D_YOUR_TURN);
  } else if (before.guide && after.guide && before.stage.kind === 'turn' && after.stage.kind === 'turn' && after.round.cursor > before.round.cursor) {
    const guided = song3DGuided(after);
    if (guided !== null) lines.push(song3DNextShellLine(guided));
  }

  if (endEvent) lines.push(song3DResultLine(after, endEvent.phase, clearedTitle));

  return joinAnnouncements(lines);
}
