/**
 * The 3D game's own words (spec: "Everything around the game"): its goal lines, Helper words, the
 * first-bundle hint and the Continue prompt. Today's 2D board keeps its own words in plays.tsx.
 */
import { CARGO_3D, playsCargo3D, type Cargo3DLevel, type Cargo3DSwitch } from './choose';

/** Helper on the start card and Pause sheet for the 3D worlds and Free Play. */
export const CARGO_HELPER = 'Five hearts, slower falling, extra landing time and gentler tides. Same stars.';

/** The quiet hint under the hold, until the first bundle lands. */
export const CARGO_HINT = 'Tap to turn · drag to slide · flick down to land';

/** Continue after a Big Wave Rescue: the bundle waits for as long as the child needs. */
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
  return level === 'endless' ? 'Pack full rows and keep your hearts. How far can you sail?' : `Pack full rows. Send ${level.target} canoes sailing.`;
}

/** What VoiceOver hears on the touch surface. */
export function surfaceLabel(endless: boolean): string {
  return `Canoe Cargo${endless ? ', Free Play' : ''}. Tap to turn the bundle. Drag sideways to slide it. Pull down slowly to lower it, or flick down to land it.`;
}

/** Helper on the start card and Pause sheet for today's 2D board. */
export const CARGO_HELPER_2D = 'Slower falling and fewer tide rows. Same stars.';

/** Helper's words for one level's start card and Pause sheet: the 3D words for a level that plays in 3D, today's words otherwise. */
export function cargoHelperFor(level: Pick<Cargo3DLevel, 'id' | 'world' | 'index' | 'name'> | 'endless', on: Cargo3DSwitch = CARGO_3D): string {
  return playsCargo3D(level, on) ? CARGO_HELPER : CARGO_HELPER_2D;
}
