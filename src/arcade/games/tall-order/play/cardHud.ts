/**
 * The order card's right side (order p1.27c): the Score, set apart at the card's far end from Rio so Rio reads as the
 * one giving the order, and between the order's pictures and the Score, the picnic path (play/progress.ts, PicnicPath).
 *
 * Rio, the order's pictures and their counts keep the places framing.ts gives them (`cardSlots`); this only lays out the
 * room the card has left to their right. The card is no wider and no taller for it. Where the room runs short, things
 * give way in this order, and the order's pictures never do:
 * 1. the path and the Score with its word;
 * 2. the Score with its word, no path;
 * 3. the Score's number alone (always so at the largest text size, where the number alone is fine), with the path if it fits;
 * 4. the number alone under Rio, in the card's own numbers' row, on a card too narrow for anything to its right (Free
 *    Play's two pictures on the narrowest phones at large text).
 * Whatever shows, VoiceOver reads the Score as "Score N".
 */
import { CARD, cardScoreSize, cardSlots, cardTextWidth, type Box } from './framing';

export const HUD = {
  /** The word "Score", and the number under it, at text size 1. */
  word: 10, number: 18,
  /** The number grows up to this much with the text size; the word up to the card's own cap. */
  numberMax: 1.5,
  /** A letter of the word, in ems: set a little over the system font's own, so it never draws wider than measured. */
  letter: 0.62,
  /** The Score's column always has room for this many digits, so the path doesn't shrink as the score grows. */
  digits: 2,
  /** The gap before the thin line that sets the Score apart, the line, and the gap after it. */
  gap: 6, rule: 1, after: 5,
  /** The path needs this much width to read, and never takes more than the most. */
  pathLeast: 48, pathMost: 150,
} as const;
export const SCORE_WORD = 'Score';

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0, y0, x1, y1 });

export type ScoreLayout = {
  /** The column the Score stands in. */
  readonly box: Box;
  /** The word's size, or null where only the number shows. */
  readonly word: number | null;
  /** The number's size. */
  readonly number: number;
  /** "right": its own column at the card's far end; "under-rio": the last resort. */
  readonly place: 'right' | 'under-rio';
};
export type CardHud = {
  readonly score: ScoreLayout;
  /** The thin line between the order and the Score, or null under Rio. */
  readonly rule: Box | null;
  /** The picnic path, or null where it isn't wanted or doesn't fit. */
  readonly path: Box | null;
};

/** The word's and the number's sizes at text size `s`. */
export const hudSizes = (s: number) => {
  const m = Math.min(Math.max(s || 1, 1), CARD.textMax);
  return { word: HUD.word * m, number: HUD.number * Math.min(m, HUD.numberMax), largest: m >= CARD.textMax };
};
/** How wide the word draws at `size` pt. */
export const wordWidth = (size: number) => SCORE_WORD.length * HUD.letter * size;

/**
 * Where the Score and the path stand on a card `width` × `height` pt with `kinds` pictures, at text size `s`, in points
 * from the card's top-left. `path`: whether this round shows the picnic path at all (world rounds only).
 */
export function cardHud(width: number, height: number, kinds: number, s: number, score: number, path: boolean): CardHud {
  const sizes = hudSizes(s), top = CARD.pad, bottom = height - CARD.bottom;
  // The order's last picture's count reaches half a gap past it.
  const orderEnd = CARD.pad + CARD.rio + kinds * (CARD.gap + CARD.picture) + CARD.gap / 2;
  const right = width - CARD.pad;
  const digits = Math.max(HUD.digits, `${score}`.length);
  const numberFor = (column: number) => {
    const w = cardTextWidth('0'.repeat(digits), 1, sizes.number);
    return w <= column ? sizes.number : (sizes.number * column) / w;
  };
  const reserved = cardTextWidth('0'.repeat(HUD.digits), 1, sizes.number);
  const tryLayout = (withWord: boolean, withPath: boolean): CardHud | null => {
    const column = Math.max(reserved, withWord ? wordWidth(sizes.word) : 0);
    const x0 = right - column, ruleX = x0 - HUD.after - HUD.rule;
    const room = ruleX - HUD.gap - orderEnd;
    if (room < (withPath ? HUD.pathLeast : 0)) return null;
    const pathW = Math.min(HUD.pathMost, room), pathX = orderEnd + (room - pathW) / 2;
    return {
      score: { box: box(x0, top, right, bottom), word: withWord ? sizes.word : null, number: numberFor(column), place: 'right' },
      rule: box(ruleX, top + 4, ruleX + HUD.rule, bottom - 4),
      path: withPath ? box(pathX, top, pathX + pathW, bottom) : null,
    };
  };
  const tries: [boolean, boolean][] = sizes.largest
    ? [[false, path], [false, false]]
    : [[true, path], [true, false], [false, path], [false, false]];
  for (const [withWord, withPath] of tries) {
    const hud = tryLayout(withWord, withPath);
    if (hud) return hud;
  }
  const under = cardSlots(kinds, s).score;
  return { score: { box: under, word: null, number: cardScoreSize(score, s) * Math.min(Math.max(s || 1, 1), CARD.textMax), place: 'under-rio' }, rule: null, path: null };
}
