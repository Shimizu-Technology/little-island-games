/**
 * What a screen reader hears in the 3D canoe hold (spec: "Controls, accessibility and sound",
 * VoiceOver, and user story 32).
 *
 * In Worlds 1 to 6 and Free Play it names each bundle as it comes in and the column it is in, each
 * turn and slide, each Deck swap, every clear with its canoes (and "Double Sail", "Triple Sail" or
 * "Full Voyage"), the high-water warning, a Big Wave Rescue with the hearts left, and the result.
 * Number Voyage also says the level's sum when the round starts, each bundle's parcel value, the live
 * total and spaces left of every row the bundle would fill where it would land, the bonus canoes of a
 * row that makes the sum, and "Tide makes room!".
 *
 * Pure: the round's controller hands it the two states and the cues of each change, with the seconds
 * the board has been drawing, and speaks what it returns, only while a screen reader is on. It never
 * floods. A turn or a slide is not said on its own frame: the bundle's column and row totals are said
 * once it has stayed put for `SETTLE_SECONDS`, so a held key or a long drag is one sentence when it
 * stops, and a falling bundle that only drops a row says nothing. A high-water warning said again
 * within `REPEAT_SECONDS` is left out. Everything one change brings is said as one announcement.
 */
import { bundleCells, bundles, type CargoPiece } from '../cargo/bundles';
import type { CargoState } from '../cargo/engine';
import { isVoyage, voyageSum } from '../cargo/pace';
import { COLS } from '../cargo/tuning';
import { cargoRowPreview } from '../cargo/voyage';
import type { CargoCue, CargoResult } from './controller';
import { cardBundle, rowsLabel, sailCallout, TIDE_ROOM } from './words';

/** What a screen reader's custom actions on the play area do: the same five moves as the optional buttons. */
export type CargoAction = 'left' | 'right' | 'rotate' | 'drop' | 'hold';
/**
 * The play area's custom actions (spec: "VoiceOver"): Left, Right, Rotate, Drop and Hold, there whether or not
 * "Show buttons" is on. Rotate and Hold are said as Turn and Deck, as the button and the card are. VoiceOver offers them by swiping up or down on the play area.
 */
export const CARGO_ACTIONS: readonly { name: CargoAction; label: string }[] = [
  { name: 'left', label: 'Left' },
  { name: 'right', label: 'Right' },
  { name: 'rotate', label: 'Turn' },
  { name: 'drop', label: 'Drop' },
  { name: 'hold', label: 'Deck' },
];

/** A bundle's column and row totals are said once it has stayed put this long (s). */
export const SETTLE_SECONDS = 0.35;
/** A high-water warning is said once in this much time (s). */
export const REPEAT_SECONDS = 2.5;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The bundle and its size, and in Number Voyage the value every one of its parcels carries. */
export function bundleWords(piece: Pick<CargoPiece, 'bundle' | 'value'>, voyage: boolean): string {
  const b = bundles[piece.bundle], n = b.cells.length;
  return voyage ? `${b.name}, ${plural(n, 'parcel', 'parcels')} of ${piece.value}.` : `${b.name}, ${plural(n, 'crate', 'crates')}.`;
}

/** The hold column of the bundle's leftmost parcel, counted from 1 at the left. */
export function columnOf(s: Pick<CargoState, 'piece' | 'col'>): number {
  return s.col + Math.min(...bundleCells(s.piece).map(([, c]) => c)) + 1;
}
export const columnWords = (column: number) => `Column ${column} of ${COLS}.`;

/** Where the bundle is: its column, and in Number Voyage the rows it would fill where it would land, with their totals and spaces left. */
export function placeWords(s: CargoState): string {
  const where = columnWords(columnOf(s));
  return isVoyage(s.level) ? `${where} ${rowsLabel(cargoRowPreview(s), voyageSum(s.level))}` : where;
}

/** The level's sum, said as a Number Voyage round starts. */
export const sumWords = (sum: number) => `Number Voyage. Make rows that add up to ${sum}.`;

export const HIGH_WORDS = 'High water! The cargo is near the top of the hold.';
export const heartsLeftWords = (hearts: number) => (hearts > 0 ? `${plural(hearts, 'heart', 'hearts')} left.` : 'No hearts left.');
/** A full hold: a Big Wave Rescue with the hearts left, or Number Voyage's wave, which costs nothing. */
export function rescueWords(voyage: boolean, hearts: number): string {
  return voyage ? `${TIDE_ROOM} The top rows washed away.` : `Big Wave Rescue! The top rows washed away. ${heartsLeftWords(hearts)}`;
}
export const OUT_WORDS = 'Out of hearts.';

/**
 * One bundle's clear: the celebration's words for two rows or more, the canoes that sailed, the bonus
 * canoes of rows that made Number Voyage's sum, a streak, and a level's canoes so far.
 */
export function clearWords(c: { rows: number; canoes: number; combo: number; sum: number | null; sent: number; target: number | null }): string {
  const words: string[] = [sailCallout(c.rows) ?? (c.rows === 1 ? 'A row sailed!' : '')];
  const bonus = c.canoes - c.rows;
  words.push(`${plural(c.canoes, 'canoe', 'canoes')} sailed.`);
  if (c.sum !== null && bonus > 0) words.push(`${bonus} bonus for making ${c.sum}.`);
  if (c.combo >= 2) words.push(`Streak of ${c.combo}.`);
  if (c.target !== null) words.push(`${Math.min(c.sent, c.target)} of ${c.target} canoes.`);
  return words.filter(Boolean).join(' ');
}

/** The Deck swap: what the Deck now holds, and the bundle now in play with its place. */
export function deckWords(s: CargoState): string {
  const voyage = isVoyage(s.level);
  // In Number Voyage the tucked bundle's parcel value is said, as the Deck card shows and names it.
  const held = s.held ? `Deck holds the ${cardBundle(bundles[s.held.bundle].name, voyage ? s.held.value : null)}.` : '';
  return `${held} Now: ${bundleWords(s.piece, voyage)} ${placeWords(s)}`.trim();
}

/** The result, said once as the round ends. The result line's dots are read as pauses. */
export function resultWords(r: Pick<CargoResult, 'cleared' | 'outcome' | 'stars' | 'score' | 'detail'>, endless: boolean): string {
  const detail = r.detail.split(' · ').join(', ');
  if (endless) return `${r.outcome === 'stopped' ? 'Free Play finished' : 'Out of hearts'}. Score ${r.score}. ${detail}.`;
  if (r.cleared) return `Level cleared! ${plural(r.stars, 'star', 'stars')}. ${detail}.`;
  return `Out of hearts. ${detail}. Try again!`;
}

/** The board's own level target, or null in Free Play. */
type Target = number | null;

export class CargoAnnouncer {
  private started = false;
  /** A turn or slide whose place is still to be said: when it last moved, whether it turned, and which bundle. */
  private pending: { at: number; turned: boolean; token: number } | null = null;
  private highAt = -Infinity;

  constructor(private readonly target: Target = null) {}

  /** The words for one change of the round: `a` before, `b` after, its cues, and `now` in seconds. */
  next(a: CargoState, b: CargoState, cues: readonly CargoCue[], now: number): string {
    const voyage = isVoyage(b.level), words: string[] = [];
    let placed = false;
    const place = (turned: boolean) => {
      this.pending = { at: now, turned: turned || (this.pending?.token === b.token && this.pending.turned), token: b.token };
    };
    if (!this.started) {
      this.started = true;
      if (voyage) words.push(sumWords(voyageSum(b.level)));
      if (b.pause === 'none' && b.phase === 'play') {
        words.push(bundleWords(b.piece, voyage), placeWords(b));
        placed = true;
      }
    }
    const deck = cues.some((c) => c.kind === 'deck');
    for (const c of cues) {
      switch (c.kind) {
        case 'turn':
          place(true);
          break;
        case 'slide':
          place(false);
          break;
        case 'bump':
          // A slide or turn the hold refused: the bundle is still where it was, so its place is said again.
          if (b.phase === 'play' && b.token === a.token) place(false);
          break;
        case 'deck':
          words.push(deckWords(b));
          this.pending = null;
          placed = true;
          break;
        case 'clear':
          words.push(clearWords({ rows: c.rows, canoes: b.canoes - a.canoes, combo: c.combo, sum: voyage ? voyageSum(b.level) : null, sent: b.canoes, target: this.target }));
          break;
        case 'high':
          if (now - this.highAt >= REPEAT_SECONDS) {
            this.highAt = now;
            words.push(HIGH_WORDS);
          }
          break;
        case 'rescue':
          words.push(rescueWords(voyage, c.hearts));
          break;
        case 'settle':
          words.push(OUT_WORDS);
          break;
        default:
          break;
      }
    }
    // A fresh bundle in play, or the bundle a rescue left waiting once Continue wakes it: its name and place.
    const fresh = b.token !== a.token || (a.phase === 'wait' && a.pause === 'none');
    if (!placed && !deck && fresh && b.pause === 'none' && b.phase === 'play') {
      words.push(bundleWords(b.piece, voyage), placeWords(b));
      this.pending = null;
    }
    return words.join(' ');
  }

  /** The place words of a bundle that has stayed put for `SETTLE_SECONDS`, said once, or nothing. */
  due(s: CargoState, now: number): string {
    const p = this.pending;
    if (!p || now - p.at < SETTLE_SECONDS) return '';
    this.pending = null;
    if (p.token !== s.token || s.pause !== 'none' || s.phase !== 'play') return '';
    return `${p.turned ? 'Turned. ' : ''}${placeWords(s)}`;
  }
}
