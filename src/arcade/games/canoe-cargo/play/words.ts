/**
 * The 3D game's own words (spec: "Everything around the game"): its goal lines, Helper words, the
 * first-bundle hint and the Continue prompt. Today's 2D board keeps its own words in plays.tsx.
 */
import { isVoyage, voyageSum } from '../cargo/pace';
import type { CargoRowPreview } from '../cargo/voyage';
import { CARGO_3D, playsCargo3D, type Cargo3DLevel, type Cargo3DSwitch } from './choose';

/** Helper on the start card and Pause sheet for the 3D worlds. */
export const CARGO_HELPER = 'Five hearts, slower falling, extra landing time and gentler tides. Same stars.';
/**
 * Helper on Free Play's card and Pause sheet while Free Play plays in 3D. It does the same as in the
 * worlds, but Free Play has no level stars, so it never promises the same ones.
 */
export const CARGO_FREE_PLAY_HELPER = 'Five hearts, slower falling, extra landing time and gentler tides. No level stars in free play.';
/** Helper on the start card and Pause sheet for Number Voyage in 3D: the golden shimmer on a helpful spot. */
export const VOYAGE_HELPER = 'Highlights a helpful spot. Same stars.';
/** The words over the hold when a full hold in Number Voyage washes its top rows away. */
export const TIDE_ROOM = 'Tide makes room!';
/** A Deck or Next card names its bundle, and in Number Voyage the value every one of its parcels carries. */
export const cardBundle = (name: string, value: number | null) => (value === null ? name : `${name}, parcels of ${value}`);

/**
 * The words under "Show me" for a 3D arcade level or Free Play, matching the lesson above them (play/lesson.ts):
 * a tap anywhere turns the bundle, a drag anywhere slides it while the lantern light shows where it will land,
 * and a flick drops it. They also say what Deck does, and that a full hold costs a heart and brings a Big Wave
 * Rescue rather than ending the round. They are short enough to show in full on a small phone, above the start
 * button pinned under them (play/lessonLayout.ts).
 */
export const CARGO_TEACHING =
  'Tap anywhere to turn. Drag to slide: a lantern light glows where it lands. ' +
  'Flick down to drop, or pull slowly. Tap Deck to save a bundle. ' +
  'Full rows flash gold and send canoes sailing. If the hold fills, a Big Wave Rescue costs a heart.';
/**
 * The words under "Show me" for a 3D Number Voyage level, matching its lesson: nothing falls on its own, the
 * live row totals change as the bundle slides, and a row that makes the sum sails two canoes.
 */
export const VOYAGE_TEACHING =
  'Nothing falls until you drop it. Slide the bundle and watch the row totals change. ' +
  'A row that makes the sum turns gold: flick down there, and two canoes sail. Tap anywhere to turn. No timer, no hearts.';
/**
 * The spoken lines for the 3D game, keys in scripts/arcade-speech.json. They have keys of their own, so today's
 * 2D intros keep their words and their recorded clips; src/arcade/unrecorded.ts lists them until the lead records
 * both voices.
 */
export const CARGO_SPEECH = 'arcade-cargo-intro-3d';
export const CARGO_START_SPEECH = 'arcade-cargo-goal-3d';
export const VOYAGE_SPEECH = 'arcade-cargo-sum-3d';
export const VOYAGE_START_SPEECH = 'arcade-cargo-sum-goal-3d';

/** The quiet hint under the hold, until the first bundle lands. */
export const CARGO_HINT = 'Tap to turn · drag to slide · flick down to land';

/** Continue after a Big Wave Rescue: its name, then the prompt. The bundle waits for as long as the child needs. */
export const RESCUE_TITLE = 'Big Wave Rescue!';
/** What the rescue did, under its name on the Continue card. */
export const rescueLine = (hearts: number) => `The top rows washed away. ${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left.`;
export const RESCUE_CONTINUE = 'Tap anywhere or press Space / Enter to keep packing';
/** Continue after Pause, before the 3, 2, 1 count. */
export const PAUSE_CONTINUE = 'Tap or press Space / Enter';

/**
 * The words over the hold when one bundle sends two or more rows; a single row needs none, because its
 * gold wave and canoe say it.
 */
export function sailCallout(rows: number): string | null {
  if (rows >= 4) return 'Full Voyage!';
  if (rows === 3) return 'Triple Sail!';
  if (rows === 2) return 'Double Sail!';
  return null;
}

/** The badge for clears in a row: the second clear in a row shows "Streak ×2". */
export const streakBadge = (streak: number) => `Streak ×${streak}`;

/** The goal line spoken and shown for a 3D round. */
export function cargoGoal(level: Cargo3DLevel | 'endless'): string {
  if (level === 'endless') return 'Pack full rows and keep your hearts. How far can you sail?';
  if (isVoyage(level.id)) return `Pack rows that add up to ${voyageSum(level.id)}. Send ${level.target} canoes sailing.`;
  return `Pack full rows. Send ${level.target} canoes sailing.`;
}

/** What the round waits for, if anything: Continue, or the 3, 2, 1 count to end. */
export type SurfaceWait = 'tap' | 'count' | null;
/**
 * What a screen reader hears on the touch surface. Number Voyage also names its sum. On a phone or iPad the reader
 * takes every drag and flick for itself, so it names the moves that work there: a double tap, and the other moves
 * (voice.ts), which iOS steps through with a swipe up or down and Android lists in its menu. A browser offers no such
 * moves, so it names the touch moves.
 */
export function surfaceLabel(endless: boolean, sum: number | null = null, os: string = 'ios', wait: SurfaceWait = null): string {
  const where = endless ? ', Free Play' : sum ? `, Number Voyage. Make rows that add up to ${sum}` : '';
  const moves = wait === 'count' ? 'Get ready.' : wait === 'tap' ? (os === 'web' ? 'Tap to keep packing.' : 'Double tap to keep packing.')
    : os === 'web' ? 'Tap to turn the bundle. Drag sideways to slide it. Pull down slowly to lower it, or flick down to land it.'
    : `Double tap to turn the bundle. ${os === 'android' ? 'Open the actions menu for the other moves' : 'Swipe up or down to pick another move'}: Left, Right, Drop or Deck.${os === 'android' ? '' : ' Then double tap.'}`;
  return `Canoe Cargo${where}. ${moves}`;
}

const spaces = (n: number) => `${n} ${n === 1 ? 'space' : 'spaces'}`;
/** A row still filling whose total has already gone past the sum. */
export const rowPast = (r: Pick<CargoRowPreview, 'sum' | 'complete'>, sum: number) => !r.complete && r.sum > sum;
/**
 * One Number Voyage row as the sum band and card show it. A full row that makes the sum is marked
 * with a check mark and the word "match", so it reads without its gold; a full row that misses says
 * so; a row still filling shows its running total and how many spaces it has left. A row whose total is
 * already past the sum says so too, calmly: it can still sail, with one canoe.
 */
export function rowWords(r: Pick<CargoRowPreview, 'sum' | 'missing' | 'complete' | 'match'>, sum: number): string {
  if (r.match) return `${r.sum} ✓ match · 2 canoes`;
  if (r.complete) return `${r.sum}, not ${sum} · 1 canoe`;
  return rowPast(r, sum) ? `${r.sum}, past ${sum} · ${spaces(r.missing)}` : `${r.sum} so far · ${spaces(r.missing)} left`;
}

/** The short form for the 2 by 2 grid of pills (3 or 4 rows), where each pill is half as wide. */
export function rowWordsShort(r: Pick<CargoRowPreview, 'sum' | 'missing' | 'complete' | 'match'>, sum: number): string {
  if (r.match) return `${r.sum} ✓ match`;
  if (r.complete) return `${r.sum}, not ${sum}`;
  return rowPast(r, sum) ? `${r.sum}, past ${sum}` : `${r.sum}, ${spaces(r.missing)}`;
}

/** The sum band's one line while no bundle is there to place: the level's sum. */
export const sumGoalLine = (sum: number) => `Make each row ${sum}`;

/** What VoiceOver hears for the live row sums, every row in one sentence. */
export function rowsLabel(rows: readonly Pick<CargoRowPreview, 'sum' | 'missing' | 'complete' | 'match'>[], sum: number): string {
  if (!rows.length) return `Make rows that add up to ${sum}.`;
  const done = rows.filter((r) => r.complete).length;
  const head = done ? `This bundle fills ${done} ${done === 1 ? 'row' : 'rows'}.` : 'This bundle fills no row yet.';
  return `${head} ${rows.map((r, i) => `Row ${i + 1}: ${r.match ? `${r.sum}, matches ${sum}, 2 canoes` : r.complete ? `${r.sum}, not ${sum}, 1 canoe` : `${r.sum} so far${rowPast(r, sum) ? `, past ${sum}` : ''}, ${spaces(r.missing)} left`}.`).join(' ')}`;
}

/** What VoiceOver hears on Continue after a full hold: the rescue and hearts left, or Number Voyage's wave, which costs nothing. */
export function continueLabel(waiting: 'rescue' | 'pause', wave: boolean, hearts: number): string {
  if (waiting === 'pause') return 'Continue. Then 3, 2, 1.';
  if (wave) return `Continue. ${TIDE_ROOM} The top rows washed away. Keep packing.`;
  return `Continue. ${RESCUE_TITLE} ${rescueLine(hearts)}`;
}

/** Helper on the start card and Pause sheet for today's 2D board. */
export const CARGO_HELPER_2D = 'Slower falling and fewer tide rows. Same stars.';

/** Helper's words for one level's start card and Pause sheet: the 3D words for a level that plays in 3D, today's words otherwise. */
export function cargoHelperFor(level: Pick<Cargo3DLevel, 'id' | 'world' | 'index' | 'name'> | 'endless', on: Cargo3DSwitch = CARGO_3D): string {
  if (!playsCargo3D(level, on)) return CARGO_HELPER_2D;
  if (level === 'endless') return CARGO_FREE_PLAY_HELPER;
  return isVoyage(level.id) ? VOYAGE_HELPER : CARGO_HELPER;
}
