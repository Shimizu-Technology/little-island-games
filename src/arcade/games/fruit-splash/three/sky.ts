/**
 * Home's skies and weather on Fruit Splash's 3D lagoon (splash p1.15; spec-fruit-splash "View", "Controls and access").
 * Pure: no React and no three. Every sky and weather a child can choose at Home shows here, in our own colours. The
 * arcade's shared 2D weather layer is off for this game through its play entry's `ownWeather` (play/entry.tsx), never by
 * its name.
 *
 * - **Each sky** sets the lagoon's sky, water, far islands and reef, the lights on the shore, the Islander, the fruit and
 *   Flip, a tint over Flip, and the ink outline of every whole fruit and puffer fish: dark under the day and sunset skies,
 *   light under the night sky. Every outline keeps at least 3:1 against everything drawn behind the launch band under
 *   every sky and weather (tests/splash-lagoon-sky.test.ts).
 * - **The weather** falls straight down behind the play (the whole fruit, the puffer fish, the halves and the juice) and
 *   never drifts sideways: there is no breeze in World 1. Each piece is far smaller than a fruit or a puffer fish, none
 *   is round and fruit-sized, and none is in a fruit's or a puffer fish's colour: rain is a thin streak, snow a small
 *   flat flake, a leaf a thin dry sliver, a firefly a tiny glowing dot.
 * - **Fireflies** (splash p1.20) glow warm yellow by day and at sunset, never snow's white, and hover slowly up and down
 *   in place, far slower than snow falls, pulsing as they glow. They never drift sideways either.
 * - **Reduce Motion** removes the rain, snow and leaves, and the fireflies hold still (no drift, no flicker).
 */
import type { Atmosphere } from '../../../../home/atmosphere';
import { atDepth, CAMERA_DISTANCE } from './camera';

export type SkyId = Atmosphere['timeOfDay'];
export type WeatherId = Atmosphere['weather'];

/** A colour by height (the sky) or by distance out (the water): `[upTo, colour]` steps, the last for everything beyond. */
export type Steps = readonly (readonly [number, string])[];

export type LagoonSky = {
  /** The sky behind the lagoon, by height in H (world y on the sky's far plane). */
  readonly sky: Steps;
  /** The water, by how far out it is (−z, in H): shallow near the shore, deep far out. */
  readonly water: Steps;
  /** The far islands' sunlit top and shaded side, and the reef's line of foam. */
  readonly isle: readonly [string, string];
  readonly reef: string;
  /** Multiplies Flip's own colours. */
  readonly flip: string;
  /**
   * Multiplies the colours of each split fruit's half (splash p1.25): its cut face, rind and skin, drawn unlit, so the
   * inside shows as designed by day (white) and stays fresh and juicy at sunset and night, never darkened or browned
   * by light falling across a face turned to the camera (tests/splash-juice.test.ts).
   */
  readonly halves: string;
  /**
   * Multiplies every ring on the water (splash p1.25 round 2): a missed fruit's, and Flip's own where he leaves the
   * water and goes back in. White by day, and toward the sky's own water at sunset and night, so on the dark night
   * water each ring is a soft foam, never the brightest thing there (tests/splash-flip-rings.test.ts).
   */
  readonly ring: string;
  /** The ink outline of every whole fruit and puffer fish. */
  readonly ink: string;
  /**
   * Multiplies the basket's own colours (splash p1.16): white by day and at sunset, so the pale weave shows as it is,
   * and a warm shadow at night, so under the overhead moon its top keeps the night's light ink well over 3:1 and the
   * weave never reads as the moonlit puffer fish or a fruit (tests/splash-baskets.test.ts).
   */
  readonly basket: string;
  /**
   * A soft fill on the basket (its material's emissive, added after the light): by day and at sunset the shore is lit
   * from the sun's side only, so without it the weave's side away from the sun reads too dark behind the day's dark ink.
   * None at night.
   */
  readonly basketGlow: string;
  readonly hemi: { readonly sky: string; readonly ground: string; readonly intensity: number };
  readonly ambient: number;
  readonly sun: { readonly color: string; readonly intensity: number };
};

/** The day sky is the lagoon as splash p1.14 drew it, its deepest water a little lighter. Hex only (patches/three+0.187.0.patch). */
export const LAGOON_SKIES: Readonly<Record<SkyId, LagoonSky>> = {
  day: {
    sky: [[4, '#E3F5F6'], [12, '#BFE6F2'], [40, '#9CD3EC'], [Infinity, '#7CC0E6']],
    water: [[0, '#3CB9C6'], [4, '#2AA3BC'], [16, '#1E86A8'], [Infinity, '#1F80A6']],
    isle: ['#4E9A5E', '#3F8A52'], reef: '#E7F7F4', flip: '#FFFFFF', halves: '#FFFFFF', ring: '#FFFFFF', ink: '#2E211B', basket: '#FFFFFF', basketGlow: '#606060',
    hemi: { sky: '#E8F4FF', ground: '#B8946A', intensity: 1.15 }, ambient: 0.12, sun: { color: '#FFE9C7', intensity: 2.6 },
  },
  sunset: {
    sky: [[4, '#FCD9B6'], [12, '#F6B796'], [40, '#D99AB4'], [Infinity, '#A889C0']],
    water: [[0, '#5FB3C2'], [4, '#5AA2BA'], [16, '#5E8FB2'], [Infinity, '#6285AD']],
    isle: ['#6C9A66', '#5E8C5E'], reef: '#FBE6DA', flip: '#FFFAF5', halves: '#FFF1E6', ring: '#D7E6EE', ink: '#2E211B', basket: '#FFFFFF', basketGlow: '#686060',
    hemi: { sky: '#FFD8C4', ground: '#A9785C', intensity: 1.05 }, ambient: 0.12, sun: { color: '#FFB27A', intensity: 2.3 },
  },
  night: {
    sky: [[4, '#2B3A66'], [12, '#222F58'], [40, '#1A2449'], [Infinity, '#131B3C']],
    water: [[0, '#20506F'], [4, '#1B4565'], [16, '#173A58'], [Infinity, '#14314D']],
    isle: ['#1F3B36', '#19312D'], reef: '#56708A', flip: '#7682B0', halves: '#E2E7F6', ring: '#7489A8', ink: '#FFF1CC', basket: '#604840', basketGlow: '#000000',
    hemi: { sky: '#C9D2EE', ground: '#5A5468', intensity: 1.05 }, ambient: 0.14, sun: { color: '#E6E9FF', intensity: 1.9 },
  },
};

/** The colour of a step list at `v`. */
export const stepAt = (steps: Steps, v: number): string => (steps.find(([upTo]) => v <= upTo) ?? steps[steps.length - 1])[1];

export type WeatherShape = 'streak' | 'flake' | 'sliver' | 'dot';
export type WeatherLook = {
  readonly shape: WeatherShape;
  /** The piece's width and height as drawn, in H (a fruit is at least 0.21 H across, a puffer fish 0.16 H). */
  readonly size: readonly [number, number];
  /** How fast it falls, in H a second: straight down, never sideways. */
  readonly fall: number;
  /** A slow hover up and down in place, never sideways: how far (H, either way) and how long one hover takes (s). */
  readonly hover: readonly [height: number, seconds: number];
  /** Its colour under each sky: never a fruit's or a puffer fish's, and dim enough at night for the light outline. */
  readonly colour: Readonly<Record<SkyId, string>>;
  /** Removed under Reduce Motion (rain, snow and leaves); fireflies stay, holding still. */
  readonly removedByReduceMotion: boolean;
};

export const WEATHER_LOOKS: Readonly<Record<Exclude<WeatherId, 'clear'>, WeatherLook>> = {
  rain: { shape: 'streak', size: [0.005, 0.06], fall: 1.6, hover: [0, 1], colour: { day: '#C2D3DE', sunset: '#E2D3DC', night: '#60685E' }, removedByReduceMotion: true },
  snow: { shape: 'flake', size: [0.016, 0.016], fall: 0.12, hover: [0, 1], colour: { day: '#FFFFFF', sunset: '#FFFFFF', night: '#788878' }, removedByReduceMotion: true },
  leaves: { shape: 'sliver', size: [0.03, 0.01], fall: 0.16, hover: [0, 1], colour: { day: '#A8957C', sunset: '#A08A86', night: '#4A4238' }, removedByReduceMotion: true },
  fireflies: { shape: 'dot', size: [0.013, 0.013], fall: 0, hover: [0.018, 7], colour: { day: '#F4E55A', sunset: '#F2E14E', night: '#3F7F9A' }, removedByReduceMotion: false },
};

/** How many weather pieces are drawn at once, all in one draw. */
export const WEATHER_PIECES = 48;
/**
 * The weather's depths behind the launch plane, in H: behind every whole object, half, juice drop and puffed puffer fish
 * (the nearest of them reaches −0.38 H), and in front of the far water and sky.
 */
export const WEATHER_NEAR = -0.5, WEATHER_FAR = -1.1;

const wrap = (v: number, span: number) => ((v % span) + span) % span;
const hash01 = (n: number) => { const s = Math.sin(n * 91.7 + 47.3) * 24634.6345; return s - Math.floor(s); };

/** One weather piece in the world (H): where it is, its turn in the picture's plane, and its scale (1 at a flicker's peak). */
export type WeatherPiece = { readonly x: number; readonly y: number; readonly z: number; readonly turn: number; readonly scale: number };

/**
 * The lagoon's plain sky colour under each sky (splash p1.21): what a round's board shows until the 3D lagoon has drawn
 * its first frame, and while the board itself is still loading, so the frame before the lagoon is never another scene.
 * It is the sky's own colour just above the horizon.
 */
export const plainSky = (sky: SkyId = 'day'): string => LAGOON_SKIES[sky].sky[1][1];

/**
 * The weather on screen, `clock` seconds into the round, over the camera's whole view (`camera`, the screen's bounds on
 * the launch plane): WEATHER_PIECES pieces spread over the view at their depths, each falling straight down at its
 * weather's speed from above the top of the screen to the water's surface (world y = 0, where it would land), and
 * coming round again at the top. A piece's x and depth never change. Empty for a clear sky, and for rain, snow and
 * leaves under Reduce Motion; fireflies then hold still and never flicker.
 */
export function weatherPieces(weather: WeatherId, clock: number, camera: { left: number; right: number; top: number; bottom: number }, reduceMotion: boolean): WeatherPiece[] {
  if (weather === 'clear') return [];
  const look = WEATHER_LOOKS[weather];
  if (reduceMotion && look.removedByReduceMotion) return [];
  const t = reduceMotion ? 0 : clock, out: WeatherPiece[] = [];
  for (let i = 0; i < WEATHER_PIECES; i++) {
    const z = WEATHER_NEAR + (WEATHER_FAR - WEATHER_NEAR) * hash01(i * 3 + 1);
    // The screen's edges at this depth, with a margin so a piece comes in from beyond the top.
    const lo = atDepth(camera.left, camera.top, z), hi = atDepth(camera.right, camera.top, z), k = (CAMERA_DISTANCE - z) / CAMERA_DISTANCE;
    const top = lo.y + 0.06 * k, span = top;
    const x = lo.x + (hi.x - lo.x) * hash01(i * 3 + 2);
    // Falling from the top of the view to the water's surface, and round again.
    const [hover, hoverSeconds] = look.hover;
    // A hover never takes a piece below the water's surface.
    const y = Math.max(0, wrap(hash01(i * 3 + 3) * span - t * look.fall * k * (0.85 + 0.3 * hash01(i * 7 + 5)), span)
      + hover * k * Math.sin((2 * Math.PI * t) / (hoverSeconds * (0.8 + 0.4 * hash01(i * 5 + 4))) + 6 * hash01(i * 11 + 7)));
    const turn = weather === 'leaves' ? t * 1.4 + i : weather === 'snow' ? t * 0.6 + i : 0;
    const scale = weather === 'fireflies' && !reduceMotion ? 0.8 + 0.2 * Math.sin(t * 1.6 + i * 1.3) : 1;
    out.push({ x, y, z, turn, scale });
  }
  return out;
}
