/**
 * What the 3D garden is given each frame: the shared contract between the rules (p1.01) and the
 * view (p1.02), in the contract's own words. It is a plain object, never the engine's state, and
 * this folder never imports the rules.
 *
 * Grid: columns count 0..cols-1 left to right as the child sees them; rows count 0..rows-1 from
 * the far (top) row to the near (bottom) row. One square is one world unit:
 * x = col - (cols - 1) / 2, z = row - (rows - 1) / 2 (positive z toward the camera), ground y = 0.
 */

/** Arcade gardens (every world and Endless). */
export const ARCADE_COLS = 12;
export const ARCADE_ROWS = 16;
/** The Clever Chicks learning garden. */
export const LEARN_COLS = 10;
export const LEARN_ROWS = 10;
/** The longest drawn parade: the Islander, Rilla and 38 chicks. */
export const PARADE_SLOTS = 40;

export type RailSquare = { readonly col: number; readonly row: number };

export type RailPickup = { readonly col: number; readonly row: number; readonly kind: 'mango' | 'nest' };

export type RailTile = { readonly col: number; readonly row: number; readonly label: string; readonly kind: 'target' | 'decoy' };

export type RailSnakeFrame = {
  /** Head first. */
  readonly cells: readonly RailSquare[];
  /** The square the head is stepping into, or null while the snake waits. */
  readonly next: RailSquare | null;
};

export type RailGardenFrame = {
  readonly cols: number;
  readonly rows: number;
  /** body[0] the Islander, body[1] Rilla, the rest chicks; at most 40. */
  readonly body: readonly RailSquare[];
  /** The square the Islander is stepping into, or null whenever the parade is not moving. */
  readonly next: RailSquare | null;
  /**
   * The square after `next` when the parade will certainly turn into it there (a queued turn the
   * rules will take): the garden draws that corner early. Null or absent otherwise.
   */
  readonly ahead?: RailSquare | null;
  /** 0 to 1, the linear share of the current step done; 0 whenever the parade is not moving. */
  readonly progress: number;
  /**
   * True on a step where the tail stays put because a chick joined: the step after the pickup,
   * whose commit grows `body` from n to n + 1 squares by keeping the tail (p1.01's engine sets it
   * as `moving && grow`). During that step `body` still has n squares. Everyone already in the
   * line advances; the new chick grows in on the old tail square, so the end of the line stays
   * where it is and the drawing is continuous when the step commits with one more square in
   * `body`. The new chick is not drawn until it has grown past zero size.
   */
  readonly tailHold: boolean;
  readonly snake: RailSnakeFrame | null;
  readonly hedges: readonly RailSquare[];
  readonly pickup: RailPickup | null;
  readonly tiles: readonly RailTile[];
  readonly helper: boolean;
  readonly reduceMotion: boolean;
  readonly learning: boolean;
  readonly arrows: boolean;
  /** Screen size in points. */
  readonly width: number;
  readonly height: number;
};

/** World x of a column's centre. */
export const colToX = (cols: number, col: number) => col - (cols - 1) / 2;
/** World z of a row's centre (positive toward the camera). */
export const rowToZ = (rows: number, row: number) => row - (rows - 1) / 2;
