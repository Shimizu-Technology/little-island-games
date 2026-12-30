/**
 * Home's skies and weather on Tall Order's 3D beach (order p1.11; spec-tall-order "View", L92, L186). Pure: no React and
 * no three. Every sky and weather a child can choose at Home shows here, in our own colours. The arcade's shared 2D
 * weather layer is off for this game through its play entry's `ownWeather` (play/entry.tsx), never by its name.
 *
 * - **Each sky** sets the beach's sky (its tint at the sand and its mid-sky tint above the clouds, where the tall-tower
 *   dip fades to), the lights, a tint over the sand, sea, palms and stand, a tint over the clouds, and the fruit's ink
 *   outline: dark under the day and sunset skies, light under the night sky. Every fruit's outline keeps at least 3:1
 *   against everything behind the play envelope under every sky (tests/order-sky.test.ts).
 * - **The weather** falls straight down behind the fruit, the tower and the Islander, and never drifts sideways: there
 *   is no breeze here. Each piece is far smaller than a fruit, and none is round and fruit-sized or in a fruit's colour:
 *   rain is a thin streak, snow a small flat flake, a leaf a thin dry sliver, a firefly a tiny glowing dot.
 * - **Reduce Motion** removes the rain, snow and leaves, and the fireflies hold still (no drift, no flicker).
 */
import type { Atmosphere } from '../../../../home/atmosphere';
import { BEACH_SKY, MID_SKY, type CameraPose, type ViewFrame } from './view';

export type SkyId = Atmosphere['timeOfDay'];
export type WeatherId = Atmosphere['weather'];

export type SkyLook = {
  /** The sky at the sand, and the mid-sky tint above the clouds (the tall-tower dip fades to it). */
  readonly beach: string;
  readonly mid: string;
  /** Multiplies the clouds' own white. */
  readonly cloud: string;
  /** Multiplies the sand, sea, palms and stand. */
  readonly scenery: string;
  /**
   * The far scenery's haze (order p1.27b): the light the air between the beach and the stand, the palms and the shore
   * adds to them, as distance pales a real beach. Their shaded sides never go dark behind a fruit's outline.
   */
  readonly haze: string;
  /** The fruit's (and ribbons') ink outline. */
  readonly ink: string;
  /** The board's words drawn straight on the beach (the tap, the count and the end), readable on this sky. */
  readonly words: string;
  readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number };
  readonly ambient: number;
  readonly sun: { readonly color: string; readonly intensity: number };
};

/** The day sky is the beach as it has always been drawn. Hex only (patches/three+0.187.0.patch). */
export const SKY_LOOKS: Readonly<Record<SkyId, SkyLook>> = {
  day: {
    beach: BEACH_SKY, mid: MID_SKY, cloud: '#FFFFFF', scenery: '#FFFFFF', haze: '#56686A', ink: '#2E211B', words: '#24414A',
    hemi: { sky: '#E8F4FF', ground: '#B8946A', intensity: 1.15 }, ambient: 0.12, sun: { color: '#FFE9C7', intensity: 2.6 },
  },
  sunset: {
    beach: '#F6C2A0', mid: '#C79BB8', cloud: '#FFE3D3', scenery: '#FFFFFF', haze: '#705C55', ink: '#2E211B', words: '#24414A',
    hemi: { sky: '#FFD8C4', ground: '#A9785C', intensity: 1.05 }, ambient: 0.12, sun: { color: '#FFB27A', intensity: 2.3 },
  },
  night: {
    beach: '#27365F', mid: '#1B2649', cloud: '#56638C', scenery: '#5A6290', haze: '#1C2440', ink: '#FFF1CC', words: '#FFF8E4',
    hemi: { sky: '#C9D2EE', ground: '#5A5468', intensity: 1.05 }, ambient: 0.14, sun: { color: '#E6E9FF', intensity: 1.9 },
  },
};

export type WeatherShape = 'streak' | 'flake' | 'sliver' | 'dot';
export type WeatherLook = {
  readonly shape: WeatherShape;
  /** The piece's width and height, in H (a fruit is 0.11 H across). */
  readonly size: readonly [number, number];
  /** How fast it falls, in H a second: straight down, never sideways. */
  readonly fall: number;
  /** Its colour under each sky: never a fruit's, and dim enough at night for the light outline. */
  readonly colour: Readonly<Record<SkyId, string>>;
  /** Removed under Reduce Motion (rain, snow and leaves); fireflies stay, holding still. */
  readonly removedByReduceMotion: boolean;
};

export const WEATHER_LOOKS: Readonly<Record<Exclude<WeatherId, 'clear'>, WeatherLook>> = {
  rain: { shape: 'streak', size: [0.004, 0.05], fall: 1.6, colour: { day: '#A9C4D6', sunset: '#A9C4D6', night: '#5D6E92' }, removedByReduceMotion: true },
  snow: { shape: 'flake', size: [0.014, 0.014], fall: 0.12, colour: { day: '#FFFFFF', sunset: '#FFFFFF', night: '#6C79A0' }, removedByReduceMotion: true },
  leaves: { shape: 'sliver', size: [0.026, 0.009], fall: 0.16, colour: { day: '#9C8670', sunset: '#9C8670', night: '#4A4238' }, removedByReduceMotion: true },
  fireflies: { shape: 'dot', size: [0.009, 0.009], fall: 0, colour: { day: '#FFF8C8', sunset: '#FFF8C8', night: '#3F7F9A' }, removedByReduceMotion: false },
};

/** How many weather pieces are drawn at once, all in one draw. */
export const WEATHER_PIECES = 48;
/** The weather's depths behind the fruit plane, in H: behind the fruit, the tower and the Islander, in front of the clouds. */
export const WEATHER_NEAR = -0.5, WEATHER_FAR = -1.3;

export const skyLook = (a: Atmosphere | undefined): SkyLook => SKY_LOOKS[a?.timeOfDay ?? 'day'];

const wrap = (v: number, span: number) => ((v % span) + span) % span;
const hash01 = (n: number) => { const s = Math.sin(n * 91.7 + 47.3) * 24634.6345; return s - Math.floor(s); };

/** One weather piece: where it is in the world, its turn about the camera's axis, and its scale (1 for a flicker's peak). */
export type WeatherPiece = { readonly x: number; readonly y: number; readonly z: number; readonly turn: number; readonly scale: number };

/**
 * The weather on screen, `clock` seconds into the round, with the camera at `pose`: WEATHER_PIECES pieces spread over the
 * camera's whole view at their depths, each falling straight down at its weather's speed and coming round again at the
 * top. A piece's x never changes. Empty for a clear sky, and for rain, snow and leaves under Reduce Motion; fireflies
 * then hold still and never flicker.
 */
export function weatherPieces(weather: WeatherId, clock: number, pose: Pick<CameraPose, 'x' | 'y' | 'z'>, f: Pick<ViewFrame, 'width' | 'height' | 'H'>, reduceMotion: boolean): WeatherPiece[] {
  if (weather === 'clear') return [];
  const look = WEATHER_LOOKS[weather];
  if (reduceMotion && look.removedByReduceMotion) return [];
  const t = reduceMotion ? 0 : clock, out: WeatherPiece[] = [];
  for (let i = 0; i < WEATHER_PIECES; i++) {
    const z = WEATHER_NEAR + (WEATHER_FAR - WEATHER_NEAR) * hash01(i * 3 + 1);
    // The view at this depth, with a margin so a piece comes in from beyond the edge.
    const grow = (pose.z - z) / pose.z, halfHigh = (f.height / f.H / 2) * grow + 0.05, halfWide = (f.width / f.H / 2) * grow + 0.05, span = 2 * halfHigh;
    const x = pose.x + (hash01(i * 3 + 2) * 2 - 1) * halfWide;
    // Fixed in the world and falling: a piece keeps its height as the camera climbs, and comes round again inside the view.
    const fallen = hash01(i * 3 + 3) * span - t * look.fall * (0.85 + 0.3 * hash01(i * 7 + 5)), bottom = pose.y - halfHigh;
    const y = bottom + wrap(fallen - bottom, span);
    const turn = weather === 'leaves' ? t * 1.4 + i : weather === 'snow' ? t * 0.6 + i : 0;
    const scale = weather === 'fireflies' && !reduceMotion ? 0.75 + 0.25 * Math.sin(t * 3 + i * 1.3) : 1;
    out.push({ x, y, z, turn, scale });
  }
  return out;
}
