/**
 * The tracer's view: one pure function from the board's size to where the lagoon sits on screen (design note §2,
 * "Mapping"). It imports nothing from React Native or GL. The board, the stand-in world and the tests map between the
 * screen and the lagoon with `screenToLagoon` and `lagoonToScreen` only, and nothing else maps between them.
 *
 * splash p1.08 keeps the shared header above the board, so the view frames the space the screen gives it, below
 * `top`. The full device table (sideways layouts, insets, the Islander's place and the header modes) is splash p1.13's.
 */
import { BAND_HALF, REACH_TOP } from '../splash/tuning';

/** The clearance kept below the waterline and above the highest fruit, in H (spec: "Clear of the system edges"). */
export const EDGE_CLEAR = 0.08;
/** The band's height with both clearances: 0.08 + 0.9874 + 0.08. */
export const FRAMED_HEIGHT = EDGE_CLEAR + REACH_TOP + EDGE_CLEAR;
/** Side room kept beside the band in a narrow window, in points. */
const SIDE_ROOM = 16;

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type SplashView = {
  readonly width: number;
  readonly height: number;
  /** Points in one playfield height. */
  readonly H: number;
  /** The screen point of the lagoon point (0, 0): the band's centre on the waterline. */
  readonly origin: { readonly x: number; readonly y: number };
  /** The launch band on screen: 0.84 H wide, from the waterline up to the reach top. */
  readonly band: Rect;
  /** Where halves glide to, as a lagoon point: the basket beside the band. */
  readonly basket: { readonly x: number; readonly y: number };
  /** The whole board in lagoon units, for the stand-in's camera. */
  readonly camera: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
};

export function splashView(width: number, height: number, top = 0): SplashView {
  const room = Math.max(1, height - top);
  const H = Math.max(1, Math.min(room / FRAMED_HEIGHT, (width - 2 * SIDE_ROOM) / (2 * BAND_HALF)));
  const spare = room - FRAMED_HEIGHT * H;
  const origin = { x: width / 2, y: top + spare / 2 + (EDGE_CLEAR + REACH_TOP) * H };
  return {
    width,
    height,
    H,
    origin,
    band: { x: origin.x - BAND_HALF * H, y: origin.y - REACH_TOP * H, width: 2 * BAND_HALF * H, height: REACH_TOP * H },
    basket: { x: BAND_HALF + 0.12, y: -0.04 },
    camera: { left: -origin.x / H, right: (width - origin.x) / H, top: origin.y / H, bottom: (origin.y - height) / H },
  };
}

/** A screen point, in points from the board's top-left, as a lagoon point. */
export const screenToLagoon = (v: Pick<SplashView, 'H' | 'origin'>, px: number, py: number) => ({ x: (px - v.origin.x) / v.H, y: (v.origin.y - py) / v.H });
/** A lagoon point on screen: the exact inverse of `screenToLagoon`. */
export const lagoonToScreen = (v: Pick<SplashView, 'H' | 'origin'>, x: number, y: number) => ({ x: v.origin.x + x * v.H, y: v.origin.y - y * v.H });
