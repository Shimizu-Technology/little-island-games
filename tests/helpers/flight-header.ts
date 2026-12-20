/**
 * The height of the shared header over Fruit Bat's flight, worked out with the shared header's own rule
 * (src/arcade/roundHeaderFit.ts, #413) for every round line Fruit Bat can show, rather than copied from a
 * measurement. The flight's tests use the tallest: the worst case each screen can show.
 *
 * - Upright, the header is ArcadeScreen's usual one, laid over the flight (`headerMode` "overlay"): the top inset,
 *   8 pt above and below, and Back and Pause (44 pt) with the game's name over the round line between them. Its
 *   two lines grow with the child's text size only as far as `roundHeaderText` allows (on a phone, within
 *   ROUND_HEADER_MAX), and each line's height is worked out as roundHeaderFit.ts works it out. The flight's
 *   overlaid header has no line under it.
 * - On its side it is only Back and Pause: the controls bar, 48 pt below the top inset at every text size
 *   (ARCADE_CONTROLS_BAR, which tests/flight-play-header.test.tsx pins as the board's `overlayTop`).
 * - Upright on a phone where the usual header would leave the HUD no room (#427), it is that controls bar too: the
 *   header the board gets is the one Fruit Bat's own choice gives (play/header.ts `flightRoundHeaderMode`), so the
 *   flight's tests check the HUD and the slot under it. tests/flight-controls-header.test.ts checks that choice
 *   against the rules worked out here, with each screen's own top inset.
 */
import { arcadeGames, flightWorlds } from '../../src/arcade/registry';
import { arcadeDares } from '../../src/arcade/dares';
import { flightLevels } from '../../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels } from '../../src/arcade/games/fruit-bat-flight/flight/canopy';
import { FLIGHT_DARE_WORDS } from '../../src/arcade/games/fruit-bat-flight/play/words';
import { headerLines, PHONE_SHORT_SIDE, ROUND_HEADER_CHROME, ROUND_HEADER_MAX, roundHeaderText } from '../../src/arcade/roundHeaderFit';
import { flightRoundHeaderMode } from '../../src/arcade/games/fruit-bat-flight/play/header';

export type Insets = { top: number; bottom: number; left: number; right: number };
export type HeaderScreen = { width: number; height: number; insets: Insets };

/** #381's eight screens: two phones and two tablets, each upright and on its side, with their safe areas. */
export const FLIGHT_SCREENS: readonly HeaderScreen[] = [
  { width: 390, height: 844, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { width: 320, height: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 844, height: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
  { width: 568, height: 320, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
  { width: 820, height: 1180, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { width: 1180, height: 820, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { width: 1024, height: 1366, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { width: 1366, height: 1024, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
];

/** The game's name, as the header shows it. */
export const FLIGHT_NAME = arcadeGames.find((g) => g.id === 'fruit-bat-flight')!.name;
/** ArcadeScreen's controls bar on its side: Back and Pause only, below the top inset (ARCADE_CONTROLS_BAR). */
export const CONTROLS_BAR = 48;
/** ArcadeScreen's header text stops at 2x (`headerTextMax`). */
const HEADER_TEXT_MAX = 2;

const worldName = (id: string) => flightWorlds.find((w) => w.id === id)!.name;
/** A level's round line, as ArcadeScreen writes it with no dare. */
export const levelLine = (l: { world: string; index: number }) => `${worldName(l.world)} · Level\u00a0${l.index}`;

/** A level, Number Canopy's or a flying world's, as far as its round line needs it. */
export type RoundOf = { id: string; world: string; index: number } | 'endless';
/**
 * The round lines a round can show, as ArcadeScreen writes them: Free play for Endless; a level's own line and, on a
 * level with one of Fruit Bat's dares, that line with the dare, in today's words and in the new flight's.
 */
export function roundLines(round: RoundOf): string[] {
  if (round === 'endless') return ['Free play'];
  const lines = [levelLine(round)];
  for (const dare of arcadeDares.filter((d) => d.game === 'fruit-bat-flight' && d.level === round.id))
    // The new flight's words where it has its own; a dare without them keeps today's title alone.
    for (const title of new Set([dare.title, (FLIGHT_DARE_WORDS as Partial<Record<string, readonly [string, string]>>)[dare.level]?.[0] ?? dare.title])) lines.push(`${levelLine(round)}\u00a0· Dare: ${title}`);
  return lines;
}
/** Every round line the flying worlds can show: each level's, with its dares, and Free play. */
export const FLYING_ROUND_LINES: readonly string[] = ['endless' as const, ...flightLevels()].flatMap(roundLines);
/** Number Canopy's round lines: its levels (it has no dare and no Free play). */
export const CANOPY_ROUND_LINES: readonly string[] = canopyLevels.flatMap(roundLines);

/** Line heights as roundHeaderFit.ts counts them: Nunito's natural 1.364 em for the name, the round line's 16 pt, each scaled. */
const NAME_SIZE = 17, NAME_LINE = 1.364, LINE_SIZE = 12, LINE_HEIGHT = 16;

/** The upright header's height for round line `line` at text size `fontScale` (Infinity: the largest there is). */
export function uprightHeader(s: HeaderScreen, fontScale: number, line: string) {
  const headerWidth = s.width - s.insets.left - s.insets.right, column = headerWidth - ROUND_HEADER_CHROME;
  const caps = roundHeaderText({ width: s.width, height: s.height, fontScale, name: FLIGHT_NAME, line, cap: HEADER_TEXT_MAX, headerWidth });
  // Each line is drawn at the child's text size, up to its multiplier.
  const name = Math.min(fontScale, caps.name), round = Math.min(fontScale, caps.line);
  const text = headerLines(FLIGHT_NAME, NAME_SIZE * name, column, 'name') * Math.ceil(NAME_LINE * NAME_SIZE * name)
    + headerLines(line, LINE_SIZE * round, column, 'line') * Math.ceil(LINE_HEIGHT * round);
  return s.insets.top + 8 + Math.max(44, text) + 8;
}

/** The header Fruit Bat chooses for its 3D rounds on screen `s` at `fontScale`, under the screen's own top safe area (every round alike). */
export const chosenMode = (s: HeaderScreen, fontScale: number) => flightRoundHeaderMode({ width: s.width, height: s.height, fontScale, topInset: s.insets.top });

/**
 * The header over the flight at `fontScale` for round line `line`: the controls bar on its side, and upright where
 * Fruit Bat chooses it; else the usual header.
 */
export const flightHeader = (s: HeaderScreen, fontScale: number, line: string) =>
  chosenMode(s, fontScale) === 'controls' ? s.insets.top + CONTROLS_BAR : uprightHeader(s, fontScale, line);

/** The two text sizes the flight's tests check: 1, and the largest there is (iOS's largest is over 3x; every cap is below it). */
export const TEXT_SCALES = [1, Infinity] as const;

/** The tallest header any of `lines` gives on screen `s`, at text size 1 and at the largest text. */
export const tallestHeader = (s: HeaderScreen, lines: readonly string[] = FLYING_ROUND_LINES): [number, number] =>
  TEXT_SCALES.map((f) => Math.max(...lines.map((line) => flightHeader(s, f, line)))) as [number, number];

/** The tallest header round `round` can show on screen `s`, at text size 1 and at the largest text. */
export const roundHeader = (s: HeaderScreen, round: RoundOf) => tallestHeader(s, roundLines(round));

/** The most the shared rule lets the header take on a phone: ROUND_HEADER_MAX below the top inset (Infinity elsewhere). */
export const headerLimit = (s: HeaderScreen) =>
  Math.min(s.width, s.height) >= PHONE_SHORT_SIDE ? Infinity : s.insets.top + (s.width > s.height ? ROUND_HEADER_MAX.landscape : ROUND_HEADER_MAX.portrait);
