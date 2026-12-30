/**
 * How Number Stand draws its numbers (order p2.07; spec-tall-order L167): numbers up to 5 as dots, set out as on a die,
 * and bigger ones as numerals. The same marks show on the falling fruit and on Rio's card, so a child matches the card's
 * target and total to the fruit by the same picture.
 *
 * - **On a fruit** the marks are light, `NUMBER_INK`, over the fruit's middle. Number Stand drops only the three fruit
 *   (order/number.ts, `NUMBER_KINDS`) a light mark keeps at least 4.5:1 against, lit by every Home sky, straight on and
 *   as the camera sees them (tests/order-number-look.test.ts). Dark ink fails on every lit fruit, and the light ink fails
 *   on mango, banana and starfruit.
 * - **On the card** the marks are the card's own ink on its own light background, the same under every sky.
 *
 * Plain numbers and shapes only: no React, engine, save or sound.
 */
import { CARD_BACKGROUND, CARD_TEXT } from './cardLook';

/** Numbers up to this show as dots; bigger ones as numerals. */
export const DOTS_UP_TO = 5;
/** The marks on a falling fruit. */
export const NUMBER_INK = '#FFFFFF';
/** The marks on the card, and the card under them. */
export const CARD_MARK_INK = CARD_TEXT;
export const CARD_MARK_BACKGROUND = CARD_BACKGROUND;
/** The least contrast a mark keeps against what it is drawn on (spec L167). */
export const NUMBER_CONTRAST = 4.5;

/** One dot's middle, in a mark's square from 0 to 1 each way. */
export type Dot = { readonly x: number; readonly y: number };
/** A number's mark: dots for 1 to 5, else its numeral. */
export type NumberMark = { readonly dots: readonly Dot[] } | { readonly numeral: string };

const C = 0.5, L = 0.22, R = 0.78;
/** The dots for 1 to 5, as a die shows them. */
export const DOT_LAYOUTS: readonly (readonly Dot[])[] = [
  [],
  [{ x: C, y: C }],
  [{ x: L, y: L }, { x: R, y: R }],
  [{ x: L, y: L }, { x: C, y: C }, { x: R, y: R }],
  [{ x: L, y: L }, { x: R, y: L }, { x: L, y: R }, { x: R, y: R }],
  [{ x: L, y: L }, { x: R, y: L }, { x: C, y: C }, { x: L, y: R }, { x: R, y: R }],
];
/** A dot's size across, as a share of its mark's square. */
export const DOT_SIZE = 0.26;
/** A numeral's font size, as a share of its mark's square: two digits fit across it. */
export const NUMERAL_SIZE = 0.62;

/** The mark for a whole number from 0 up: dots up to 5 (none for 0), else its numeral. */
export function numberMark(n: number): NumberMark {
  const v = Math.max(0, Math.floor(n));
  return v <= DOTS_UP_TO ? { dots: DOT_LAYOUTS[v] } : { numeral: `${v}` };
}

/** A fruit's mark fills this share of the fruit across. */
export const FRUIT_MARK = 0.62;
