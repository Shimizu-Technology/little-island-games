/**
 * Where the end's words stand (order p1.18; spec-tall-order "The end"). Pure: no React and no three.
 *
 * On the 3D beach (order p1.19, `endFit`): the words stand in the sky above the tower, across the screen, each line on
 * one line, under the header, the card and Pause. The end frame zooms out as far as it must so the whole tower sits
 * below them and stays in view across its walk to the picnic, at every height and on every screen. The words and the
 * zoom are worked out together, here, so the board's words and the beach's camera always agree.
 *
 * The stand-in board (`endWordsPlace`):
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
import { FRUIT_SIZE, HELPER_TRAY_WIDTH } from '../order/tuning';
import { END_HEADROOM, endZoom, PICNIC_WALK } from '../three/endView';
import { INK, PICNIC_AT, PICNIC_CLOTH, RIBBON_CLEAR } from '../three/pieces';
import { CAMERA_DISTANCE } from '../three/view';
import type { OrderFraming } from './framing';

/** The tower's column at its widest, either side of the tray's middle, in H. */
export const TOWER_HALF = FRUIT_SIZE / 2 + RIBBON_CLEAR + INK + LEAN_CAP;
/**
 * The Islander carrying the tray, as drawn in the fruit plane, in H (order p1.21; tests/order-end-framing.test.ts
 * measures the rig in every look): from the tray's middle to their side's far edge (ISLANDER_SIDE, the right), up from
 * the tray's line to the top of a hat, and down from it to the feet. Each has a little room over the widest look.
 */
export const ISLANDER_RIGHT = 0.19, ISLANDER_TOP = 0.14, ISLANDER_FEET = 0.23;
/**
 * The picnic on the sand (order p1.22): its cloth's left and right edges, with the outline, and its front and back
 * depths behind the fruit plane, in H. The basket and the fruit lie within the cloth.
 */
export const PICNIC_LEFT = PICNIC_AT[0] - PICNIC_CLOTH.wide / 2 - INK, PICNIC_RIGHT = PICNIC_AT[0] + PICNIC_CLOTH.wide / 2 + INK;
export const PICNIC_DEPTHS = [PICNIC_AT[1] + PICNIC_CLOTH.deep / 2 + INK, PICNIC_AT[1] - PICNIC_CLOTH.deep / 2 - INK] as const;
/** The wider tray's half, so either tray stays in view. */
const TRAY_HALF = HELPER_TRAY_WIDTH / 2;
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

/** A line of the end's words takes about this many times its size in height (the system font's own line, rounded up). */
export const END_LINE = 1.25;

export type EndFit = EndWordsPlace & {
  /** How many H the end frame shows: at least the end view's own zoom, and enough for the tower, its walk and the words. */
  readonly zoom: number;
  /** How far the camera moves sideways by the end frame (H, toward the right; three/endView.ts `shiftEnd`). */
  readonly shift: number;
  /** How far below the tray's line the end frame's bottom edge stands (H; three/endView.ts `lowerEnd`), so the feet show. */
  readonly lower: number;
  /** The words' bottom edge, in points from the screen's top. */
  readonly bottom: number;
};

/**
 * The 3D beach's end on this screen: the words, across the screen above the tower, and the end frame's zoom and
 * sideways move. A tower `hH` H tall over a tray at `trayX` must stand whole below the words, with END_HEADROOM over
 * its top. The tower, the tray and the Islander head to feet must stay on the screen, END_WORDS.edge clear of its edges
 * and its safe insets, from where they stand to the end of the walk to the picnic (order p1.21, spec-tall-order "The
 * end": the whole tower and the Islander in view, ending on the Islander). The camera zooms out as far as that needs
 * across the screen's whole width and from the words down to the bottom safe inset, moves sideways as little as it
 * must to fit them in (none when they already fit about the envelope's middle), and moves down past the tray's line
 * as little as it must to bring the feet in. Each line is sized to fit the screen's width on one line, so the words never take
 * more than two lines.
 */
export function endFit(f: OrderFraming, trayX: number, hH: number, words: { tall: string; picnic: string }, fontScale: number, textMax: number, leftInset = 0, rightInset = 0): EndFit {
  const x0 = leftInset + END_WORDS.edge, x1 = Math.max(x0, f.width - rightInset - END_WORDS.edge), room = x1 - x0;
  const grow = Math.min(Math.max(fontScale, 1), textMax);
  const fit = (size: number, line: string) => Math.min(size * grow, room / (line.length * END_WORDS.em));
  const tall = fit(END_WORDS.tall, words.tall), picnic = fit(END_WORDS.picnic, words.picnic);
  // Under the header band, Back, Pause and the card, wherever the card stands.
  const top = Math.max(f.fieldTop, f.band.y1, f.back.y1, f.pause.y1, f.card.y1) + END_WORDS.edge;
  const bottom = top + (tall + picnic) * END_LINE;
  // In the end frame one H is H ÷ zoom points, measured from the tray's line and the envelope's middle.
  // Down the screen: the tower's top (or the Islander's head) under the words, and the feet above the bottom safe inset.
  // The tray's line may rise from where play holds it (the camera moving down), never fall.
  const above = Math.max(hH, ISLANDER_TOP) + END_HEADROOM, floor = f.height - f.insets.bottom - END_WORDS.edge;
  const below = f.line - bottom - END_WORDS.clear, span = floor - bottom - END_WORDS.clear;
  const tallEnough = below > 0 ? (above * f.H) / below : Infinity;
  const feetEnough = span > 0 ? ((above + ISLANDER_FEET) * f.H) / span : Infinity;
  // Across: the tower and the tray on the left where they stand, the Islander on the right at the end of the walk.
  const gL = trayX - Math.max(TOWER_HALF, TRAY_HALF), gR = trayX + PICNIC_WALK + Math.max(TOWER_HALF, TRAY_HALF, ISLANDER_RIGHT);
  const wideEnough = room > 0 ? ((gR - gL) * f.H) / room : Infinity;
  const fitted = Math.max(endZoom(hH), tallEnough, feetEnough, wideEnough);
  // A fruit-plane x is drawn at f.middle + (x − shift) × f.H ÷ zoom: the least move that keeps gL and gR in [x0, x1].
  // The picnic lies behind the fruit plane, drawn smaller toward the camera's axis by its depth (the end camera stands
  // CAMERA_DISTANCE × zoom from the fruit plane, at the screen's middle), and stays in [x0, x1] too (order p1.22).
  const moves = (zoom: number) => {
    const perH = f.H / zoom, axis = (f.width / 2 - f.middle) / perH, from = CAMERA_DISTANCE * zoom;
    let most = gL - (x0 - f.middle) / perH, least = gR - (x1 - f.middle) / perH;
    for (const z of PICNIC_DEPTHS) {
      const k = from / (from - z);
      most = Math.min(most, PICNIC_LEFT - (x0 - f.width / 2) / (perH * k) - axis);
      least = Math.max(least, PICNIC_RIGHT - (x1 - f.width / 2) / (perH * k) - axis);
    }
    return { most, least };
  };
  // Where the picnic is wider than the room left at that zoom, the camera steps back a little further until it fits.
  let zoom = Number.isFinite(fitted) ? fitted : endZoom(hH), m = moves(zoom);
  for (let i = 0; i < 200 && m.least > m.most; i++) m = moves((zoom *= 1.01));
  const perH = f.H / zoom, { most, least } = m;
  const shift = least > most ? (least + most) / 2 : Math.min(most, Math.max(least, 0));
  // The tray's line is drawn at f.line − lower × f.H ÷ zoom, that much higher: just enough for the feet.
  const lower = Math.max(0, ISLANDER_FEET - (floor - f.line) / perH);
  return { x0, x1, top, tall, picnic, zoom, shift, lower, bottom };
}
