/**
 * Where the end's words stand (order p1.18; spec-tall-order "The end"). Pure: no React and no three.
 *
 * "<n> fruit tall!" and "Picnic time!" are never drawn over the tower. They wait for the end view's last frame (on the
 * 3D beach, the picnic's beat), when the camera has zoomed out to `zoom` H, and stand in the sky to the left of the
 * tower's column: the side away from the walk to the picnic, which only carries the tower further right. The stand-in
 * board has no walk, so there they take the wider side, and keep their size on a narrow screen when the tray finished on
 * the left. The column is
 * taken at its widest (a fruit and its ribbon, its outline, and the tower's greatest lean either way), so the words
 * clear it at every height. Each line's size is the end's own, grown with the text size up to the HUD's cap, and made
 * smaller only where its longest word would not fit beside the tower.
 */
import { LEAN_CAP } from '../order/tower';
import { FRUIT_SIZE } from '../order/tuning';
import { INK, RIBBON_CLEAR } from '../three/pieces';
import type { OrderFraming } from './framing';

/** The tower's column at its widest, either side of the tray's middle, in H. */
export const TOWER_HALF = FRUIT_SIZE / 2 + RIBBON_CLEAR + INK + LEAN_CAP;
/** The words' sizes (pt), the room kept from the screen's edge and from the tower (pt), and a bold letter's widest share of its size. */
export const END_WORDS = { tall: 30, picnic: 24, edge: 12, clear: 10, em: 0.68, top: 0.12 } as const;

export type EndWordsPlace = {
  /** The words' column, in points from the screen's left: they are centred in it and wrap inside it. */
  readonly x0: number;
  readonly x1: number;
  readonly top: number;
  /** Each line's size in points, its growth with the text size included. */
  readonly tall: number;
  readonly picnic: number;
};

/** The longest word of a line, in letters. */
const longest = (line: string) => Math.max(...line.split(/\s+/).map(w => w.length));

/**
 * The end's words on this screen, for a tower `tall` (the words) over a tray at `trayX` (H from the envelope's middle),
 * seen at `zoom` H (1 on the stand-in board), at text size `fontScale` grown up to `textMax`. `side` is 'left' on the
 * beach and 'wider' on the stand-in board.
 */
export function endWordsPlace(f: OrderFraming, trayX: number, zoom: number, words: { tall: string; picnic: string }, fontScale: number, textMax: number, leftInset = 0, rightInset = 0, side: 'left' | 'wider' = 'left'): EndWordsPlace {
  const perH = f.H / zoom, towerLeft = f.middle + (trayX - TOWER_HALF) * perH, towerRight = f.middle + (trayX + TOWER_HALF) * perH;
  const left = { x0: leftInset + END_WORDS.edge, x1: towerLeft - END_WORDS.clear };
  const right = { x0: towerRight + END_WORDS.clear, x1: f.width - rightInset - END_WORDS.edge };
  const pick = side === 'wider' && right.x1 - right.x0 > left.x1 - left.x0 ? right : left;
  const x0 = pick.x0, x1 = Math.max(x0, pick.x1), room = x1 - x0;
  const grow = Math.min(Math.max(fontScale, 1), textMax);
  const fit = (size: number, line: string) => Math.min(size * grow, room / (longest(line) * END_WORDS.em));
  return { x0, x1, top: f.fieldTop + f.H * END_WORDS.top, tall: fit(END_WORDS.tall, words.tall), picnic: fit(END_WORDS.picnic, words.picnic) };
}
