/**
 * Fruit Bat's header while a 3D round plays (spec: "View", "Controls and access"; issue #427).
 *
 * - On its side, only Back and Pause ("controls"), as before.
 * - On a tablet held upright, the usual header laid over the flight ("overlay"), as before.
 * - On a phone held upright, the usual header, unless at this text size it would leave the HUD no room above the
 *   playfield in some round. Then every round on that screen at that text size gets Back and Pause only, and the
 *   game's name, level and dare stay on the card before the round, as on its side.
 *
 * "No room" is worked out from the rules themselves, never from a list of screens, levels or dares: the round
 * header as the shared rule draws it (src/arcade/roundHeaderFit.ts, `roundHeaderText`) for the round's own line
 * and its dare's, the smallest HUD the board can draw (text size 1, numbers alone, Reduce Motion's slot in its
 * row: play/layout.ts `hudBox`), and the highest the playfield may start (play/layout.ts `playfieldTopLimit`,
 * 28% of the height), under the screen's own top safe area. It switches exactly where today's header leaves the
 * HUD no room: on the smallest phone at every text size, and on a phone once its text is large enough that the
 * wrapped header does. A taller phone whose header still fits, even at 2x, keeps it, and so does normal text on a
 * normal phone.
 *
 * The choice follows the window, the text size and the top safe area, so a change of any mid-round (turning the
 * device, the text size, or a safe area that arrives late or moves with the status bar) swaps the header and the
 * board plays on (ArcadeScreen keeps the board's `key` and place).
 */
import type { ArcadeHeaderMode } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { arcadeDares } from '../../../dares';
import { arcadeGames, flightWorlds } from '../../../registry';
import { headerLines, PHONE_SHORT_SIDE, ROUND_HEADER_CHROME, roundHeaderText } from '../../../roundHeaderFit';
import { flightLevels, type FlightLevel } from '../flight/levels';
import { flightView } from '../three/view';
import { playsFlight3D } from './choose';
import { flightHudItems, hudBox, playfieldTopLimit, type HudScreen } from './layout';
import { FLIGHT_DARE_WORDS } from './words';

/**
 * The tallest top safe area a phone held upright has (the Dynamic Island iPhones: 59 to 62 pt). Where a caller gives
 * no top safe area, the header is worked out as if under the tallest: then a phone whose top is shorter switches no
 * later than it needs to, and never keeps a header that leaves the HUD no room.
 */
export const UPRIGHT_TOP_INSET_MAX = 62;
/** The header's text stops at 2x (ArcadeScreen's `headerTextMax`): larger text sizes draw as 2x. */
const HEADER_TEXT_MAX = 2;
/**
 * The usual header's sizes, kept in step with ArcadeScreen and roundHeaderFit.ts (which keeps its own private): the
 * name over the round line, 8 pt above and below a 44 pt row. Pinned against both, so neither can drift unseen:
 * tests/flight-controls-header.test.ts (against `roundHeaderText`'s own limit) and tests/flight-play-header.test.tsx
 * (against the header ArcadeScreen draws).
 */
export const USUAL_HEADER = { nameSize: 17, nameLine: 1.364, lineSize: 12, lineHeight: 16, pad: 8, row: 44 } as const;
const { nameSize: NAME_SIZE, nameLine: NAME_LINE, lineSize: LINE_SIZE, lineHeight: LINE_HEIGHT, pad: PAD, row: ROW } = USUAL_HEADER;

const worldName = (world: string) => flightWorlds.find((w) => w.id === world)?.name ?? '';
const gameName = () => arcadeGames.find((g) => g.id === 'fruit-bat-flight')?.name ?? '';

/**
 * The round lines a flying round can show, as ArcadeScreen writes them: Free play for Endless; a level's own line
 * and, for each of its dares, that line with the dare, in today's words and in the new flight's.
 */
export function flightRoundLines(round: Pick<FlightLevel, 'id' | 'world' | 'index'> | 'endless'): string[] {
  if (round === 'endless') return ['Free play'];
  const own = `${worldName(round.world)} · Level\u00a0${round.index}`;
  const titles = new Set<string>();
  for (const dare of arcadeDares) if (dare.game === 'fruit-bat-flight' && dare.level === round.id) {
    titles.add(dare.title);
    const flight = (FLIGHT_DARE_WORDS as Partial<Record<string, readonly [string, string]>>)[dare.level];
    if (flight) titles.add(flight[0]);
  }
  return [own, ...[...titles].map((t) => `${own}\u00a0· Dare: ${t}`)];
}

/**
 * The usual round header's height on an upright screen `width` by `height` at text size `fontScale`, for round line
 * `line`, under a top safe area `top`: as ArcadeScreen draws it, with the shared rule's text multipliers.
 */
export function uprightRoundHeader(width: number, height: number, fontScale: number, line: string, top: number) {
  const name = gameName();
  const caps = roundHeaderText({ width, height, fontScale, name, line, cap: HEADER_TEXT_MAX, headerWidth: width });
  const scale = Math.max(fontScale || 1, 1);
  return top + PAD + Math.max(ROW, usualHeaderText(width, name, line, Math.min(scale, caps.name), Math.min(scale, caps.line))) + PAD;
}

/** The usual header's two lines, the name at multiplier `mName` over the round line at `mLine`, in a header `width` wide. */
export function usualHeaderText(width: number, name: string, line: string, mName: number, mLine: number) {
  const column = width - ROUND_HEADER_CHROME;
  return headerLines(name, NAME_SIZE * mName, column, 'name') * Math.ceil(NAME_LINE * NAME_SIZE * mName)
    + headerLines(line, LINE_SIZE * mLine, column, 'line') * Math.ceil(LINE_HEIGHT * mLine);
}

/** The smallest HUD round `round` can draw on an upright screen, under a header ending at `overlayTop`. */
export function smallestHudBottom(width: number, height: number, round: FlightLevel | 'endless', overlayTop: number) {
  const scr: HudScreen = { width, height, insets: { top: 0, bottom: 0, left: 0, right: 0 }, overlayTop, fontScale: 1, slot: true, view: flightView(width, height) };
  const items = flightHudItems({ target: round === 'endless' ? null : round.target, fruitGoal: round === 'endless' ? null : round.fruitGoal, maxHearts: 5, finish: round === 'endless' });
  return { bottom: hudBox(items, scr, 1, true).y1, limit: playfieldTopLimit(scr) };
}

/**
 * Whether the usual header, under a top safe area `top`, leaves the smallest HUD no room above the playfield in
 * any flying round on an upright phone `width` by `height` at text size `fontScale`. Never on a tablet or on its side.
 */
export function uprightHeaderLeavesNoRoom(width: number, height: number, fontScale: number, top = UPRIGHT_TOP_INSET_MAX) {
  if (width > height || Math.min(width, height) >= PHONE_SHORT_SIDE) return false;
  return (['endless', ...flightLevels()] as const).some((round) => flightRoundLines(round).some((line) => {
    const { bottom, limit } = smallestHudBottom(width, height, round, uprightRoundHeader(width, height, fontScale, line, top));
    return bottom > limit + 1e-9;
  }));
}

// Worked out once per window, text size and top: a round redraws often, and the answer changes only when they do.
const decided = new Map<string, boolean>();
const leavesNoRoom = (width: number, height: number, fontScale: number, top: number) => {
  // Text past the header's 2x draws as 2x.
  const scale = Math.min(Math.max(fontScale || 1, 1), HEADER_TEXT_MAX), key = `${width}x${height}@${scale}^${top}`;
  let answer = decided.get(key);
  if (answer === undefined) decided.set(key, answer = uprightHeaderLeavesNoRoom(width, height, scale, top));
  return answer;
};

/** What Fruit Bat reads of the window: its size, the text size (1 when left out) and the top safe area (the tallest a phone has, when left out). */
export type FlightHeaderView = { width: number; height: number; fontScale?: number; topInset?: number };

/** The header every 3D round gets on this window at this text size, under this top safe area. */
export function flightRoundHeaderMode(view: FlightHeaderView): 'controls' | 'overlay' {
  if (view.width > view.height) return 'controls';
  const top = view.topInset !== undefined && Number.isFinite(view.topInset) ? Math.max(0, view.topInset) : UPRIGHT_TOP_INSET_MAX;
  return leavesNoRoom(view.width, view.height, view.fontScale ?? 1, top) ? 'controls' : 'overlay';
}

/** Fruit Bat's header for a round: undefined where today's 2D flight plays, which keeps its own header. */
export function flightHeaderMode(level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless', view: FlightHeaderView): ArcadeHeaderMode | undefined {
  return playsFlight3D(level) ? flightRoundHeaderMode(view) : undefined;
}
