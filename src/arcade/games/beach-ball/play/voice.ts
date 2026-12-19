/**
 * What a screen reader hears during a 3D Beach Ball match (spec-beach-ball: "Controls, HUD and access",
 * VoiceOver). These are announcements read by VoiceOver or TalkBack, never recorded voice lines, so no
 * speech key is added. Every line is worked out from the engine's own state, so the reader hears exactly
 * what the rules decided: the match start (players, mode and target), every point as
 * "<Name> scores! <P1> to <P2>", "Match point!", pause and resume, and the final result.
 *
 * Counting Coast says every score as the scoreboard shows it, counted by twos or by fives, and each point
 * adds the scorer's running skip-count total: "<Name> scores! 6 to 4. Count by twos: 6."
 */
import { ribbonShown } from './breath';
import type { Seat } from './controls';
import type { Court } from './court';
import { courtOf, type BeachPlayState, type Strength } from './state';

/** Spoken names, Seat 0 first. In a solo match Seat 1 is always Bibi. */
export type SpokenNames = readonly [string, string];

export const MATCH_POINT = 'Match point!';
export const PAUSED = 'Paused.';
export const RESUMED = 'Back to the match.';
export const RESUMED_TAP = 'Back to the match. Tap to continue.';

/** A shown name, trimmed to one line, or the fallback when it is empty. */
const clean = (name: string | undefined, fallback: string) => (name ?? '').replace(/\s+/g, ' ').trim() || fallback;

/**
 * The names a reader hears. In a solo match Seat 1 is Bibi, whose shown name carries dots for her
 * strength; the reader hears her plain name and the strength is said once at the start.
 */
export function spokenNames(mode: BeachPlayState['mode'], names: readonly string[]): SpokenNames {
  const first = clean(names[0], 'Player 1');
  return mode === 'solo' ? [first, 'Bibi'] : [first, clean(names[1], 'Player 2')];
}

/** Bibi's strength as a word with a capital letter. */
export const strengthWord = (strength: Strength) => strength.charAt(0).toUpperCase() + strength.slice(1);

/** How each point counts in Counting Coast, as a reader says it. Every other court counts by ones and says nothing. */
const countingBy = (countBy: Court['countBy']) => (countBy === 2 ? 'twos' : countBy === 5 ? 'fives' : null);

/** The match start: who plays whom, solo or two players, and the target (or, in solo Free Play, how it ends). */
export function startWords(s: BeachPlayState, names: SpokenNames): string {
  const free = s.level === 'endless',
    { target, countBy } = courtOf(s),
    by = countingBy(countBy);
  const mode = s.mode === 'solo' ? (free ? 'Solo Free Play' : 'Solo match') : free ? 'Two-player Free Play' : 'Two-player match';
  const who = s.mode === 'solo' ? `${names[0]} against Bibi, ${strengthWord(s.strength)}` : `${names[0]} against ${names[1]}`;
  const goal = target === null ? 'Play as long as you like, then tap Finish.' : `First to ${target * countBy} points${by ? `, counting by ${by}` : ''}.`;
  return `${mode}. ${who}. ${goal}`;
}

/**
 * One point: the scorer, then Player 1's score and Player 2's (or Bibi's), in that order. In Counting Coast the
 * scores are the scoreboard's own, and the scorer's running skip-count total follows them.
 */
export function pointWords(scorer: Seat, names: SpokenNames, points: readonly [number, number], countBy: Court['countBy'] = 1): string {
  const line = `${names[scorer]} scores! ${points[0] * countBy} to ${points[1] * countBy}`,
    by = countingBy(countBy);
  return by ? `${line}. Count by ${by}: ${points[scorer] * countBy}.` : line;
}

/** The final result, said the moment it is fixed: the winner's points first, or the Free Play score. */
export function resultWords(s: BeachPlayState, names: SpokenNames): string {
  if (s.phase === 'stopped') return `Finished! Your score is ${s.score}.`;
  if (s.winner === null) return '';
  const w = s.winner,
    { countBy } = courtOf(s),
    lead = `${names[w]} wins the match, ${s.points[w] * countBy} to ${s.points[w === 0 ? 1 : 0] * countBy}`;
  if (s.mode === 'together') return `${lead}! Great match!`;
  return w === 0 ? `${lead}! What a splash!` : `${lead}. Good match!`;
}

/** What coming back from a pause says: a rally waits for a tap, anything else goes straight on. */
export function resumeWords(s: BeachPlayState): string {
  if (s.phase !== 'play') return '';
  return s.hold === 'tap' ? RESUMED_TAP : RESUMED;
}

/**
 * Everything that happened between two states, in order: each point with the score after it, the Match
 * point ribbon as it appears, and the result as it is fixed. One drawn frame's lines come as one
 * announcement, so nothing a frame decided is dropped.
 */
export function announcementBetween(before: BeachPlayState, after: BeachPlayState, names: SpokenNames): string {
  const lines: string[] = [];
  const tally: [number, number] = [before.points[0], before.points[1]],
    { countBy } = courtOf(after);
  for (const seat of [0, 1] as const) {
    while (tally[seat] < after.points[seat]) {
      tally[seat]++;
      lines.push(pointWords(seat, names, tally, countBy));
    }
  }
  if (ribbonShown(after) && !ribbonShown(before)) lines.push(MATCH_POINT);
  if (before.phase === 'play' && after.phase !== 'play') lines.push(resultWords(after, names));
  return lines.filter(Boolean).join(' ');
}
