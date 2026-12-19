import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { BeachWorldId } from '../play/scenery';
import { PADDLE_EMBLEM } from './paddleLook';

/**
 * Sunny Sands, the 3D beach's own look: warm coral sand between two driftwood rails, with the lagoon's
 * sunlit surf at both ends, under every Home sky and weather. Every colour is a `#RRGGBB` hex string
 * (three's CSS colour-name table is stripped).
 *
 * The ball, paddles, drop-in ring and side rails keep one set of colours everywhere so a child learns
 * them once. The sand, water and light change with the sky, and `tests/beach-3d-scene.test.ts` checks
 * that those actors stay high-contrast against the lit sand under every sky and weather.
 */
export type BeachSky = {
  /** Fallback clear colour. The scenery covers the whole screen, so it never shows in play. */
  readonly background: string;
  /** Court sand, its soft tide ripples, and the drier sand beyond the rails. */
  readonly sand: string;
  readonly sandRipple: string;
  readonly sideSand: string;
  /** Wet sand in the surf band, foam, shallow and deep lagoon, sunlit glints. */
  readonly wetSand: string;
  readonly foam: string;
  readonly shallows: string;
  readonly lagoon: string;
  readonly lagoonDeep: string;
  readonly glint: string;
  /** Palm trunks, rings, fronds (three tones) and coconuts. */
  readonly trunk: string;
  readonly trunkRing: string;
  readonly frondLight: string;
  readonly frond: string;
  readonly frondDeep: string;
  readonly coconut: string;
  /** Beach grass and little shells on the side sand. */
  readonly grass: string;
  readonly shell: string;
  /** Lights: sky and ground hemisphere, ambient, and the sun (or the moon). */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  /** The sun sits up and to the left of the court, matching the drawn ball's sun shift (cues.ts). */
  readonly sunPosition: readonly [number, number, number];
};

/** Colours that never change with the sky. */
export const BEACH_ACTORS = {
  /** Beach ball gores: coral, lagoon teal and ocean blue, with sun-gold pole caps. */
  ballCoral: '#C22D3B',
  ballTeal: '#08717A',
  ballBlue: '#2955C2',
  ballCap: '#F4B42A',
  ballSeam: '#FFF6E6',
  /** The ribbon trail behind a fast ball: a warm cream ribbon. */
  trail: '#FFF3D6',
  /** Seat 0's Lagoon teal circle emblem and Seat 1's Coral diamond emblem, each on a cream ring. */
  emblemTeal: PADDLE_EMBLEM.teal,
  emblemCoral: PADDLE_EMBLEM.coral,
  emblemRing: PADDLE_EMBLEM.ring,
  /** Weathered driftwood side rails, their grain, lashings and posts. */
  rail: '#6C5642',
  railGrain: '#56432F',
  railLight: '#8A735C',
  railLashing: '#C9A66B',
  /** Woven tide-pool float ring: two straw tones and a coral binding. */
  ringStraw: '#C98E45',
  ringStrawDeep: '#9C6630',
  ringBinding: '#D9544A',
  poolWater: '#4CCFD0',
  poolDeep: '#2BA9B8',
  /** The napping sea turtle: olive shell plates, soft green skin, closed sleepy eyes. */
  turtleShell: '#5D7F36',
  turtlePlate: '#7C9F48',
  turtleRim: '#3F5A26',
  turtleSkin: '#A8C67C',
  turtleEye: '#2B3A1E',
  /** The shrinking drop-in ring is a deep lagoon ink, dark enough to read 3:1 on every lit sand even while it is still see-through. */
  dropRing: '#021B24',
  /** Wall flare, surf splash, water-star confetti and wind streaks. */
  wallFlare: '#FFF1B0',
  splash: '#E8FBFF',
  splashDeep: '#8FE3EA',
  confettiStar: '#FFD95A',
  windStreak: '#FFFFFF',
  /** Bibi's tiring sparks and the sparks of a wall bounce or a surf splash: a warm sunny gold. */
  spark: '#FFE27A',
  /** A float ring bounce's ripple, a clear lagoon turquoise. */
  ringRipple: '#1E9FB0',
  /** Bibi's steady tired outline under Reduce Motion, a soft cream. */
  tiredOutline: '#FFF4D2',
} as const;

export type BeachLook = {
  /** The world this look belongs to. World 1's is Sunny Sands; Worlds 2 to 6 are in worldLooks.ts. */
  readonly id: BeachWorldId;
  readonly name: string;
  readonly skies: Record<Atmosphere['timeOfDay'], BeachSky>;
};

export const SUNNY_SANDS: BeachLook = {
  id: 'w1',
  name: 'Sunny Sands',
  skies: {
    day: {
      background: '#7AD6DE',
      sand: '#F8DCBD',
      sandRipple: '#EFCBA6',
      sideSand: '#F3D3AE',
      wetSand: '#E5B994',
      foam: '#FFFBF2',
      shallows: '#63E2D6',
      lagoon: '#25BDC9',
      lagoonDeep: '#1694B3',
      glint: '#FFFFFF',
      trunk: '#A97A4E',
      trunkRing: '#7E5634',
      frondLight: '#8FD45A',
      frond: '#5DB147',
      frondDeep: '#3B8A3A',
      coconut: '#7A5A2E',
      grass: '#7DB54A',
      shell: '#FFF1E4',
      hemiSky: '#EAF6FF',
      hemiGround: '#C8A36F',
      hemiIntensity: 1.2,
      ambientIntensity: 0.14,
      sunColor: '#FFEBCB',
      sunIntensity: 2.4,
      sunPosition: [-4, 10, -5],
    },
    sunset: {
      background: '#F4B08A',
      sand: '#F6CDAA',
      sandRipple: '#ECBC94',
      sideSand: '#F0C49E',
      wetSand: '#DDA680',
      foam: '#FFF1E2',
      shallows: '#74CFC8',
      lagoon: '#3A9CB6',
      lagoonDeep: '#2F739A',
      glint: '#FFE3B8',
      trunk: '#9C6D46',
      trunkRing: '#6E4A2E',
      frondLight: '#A2C85A',
      frond: '#6FA347',
      frondDeep: '#477C3A',
      coconut: '#734F2A',
      grass: '#8DAA4C',
      shell: '#FFE8D8',
      hemiSky: '#FFE1C8',
      hemiGround: '#B98762',
      hemiIntensity: 1.15,
      ambientIntensity: 0.16,
      sunColor: '#FFC98F',
      sunIntensity: 2.3,
      sunPosition: [-7, 7, -4],
    },
    night: {
      background: '#1F2C4A',
      sand: '#CBC5D9',
      sandRipple: '#BAB4CA',
      sideSand: '#BFB9CF',
      wetSand: '#A6A4BE',
      foam: '#E6EEFF',
      shallows: '#3F86A8',
      lagoon: '#1F5A86',
      lagoonDeep: '#173F66',
      glint: '#DCE8FF',
      trunk: '#8A7466',
      trunkRing: '#5E4C44',
      frondLight: '#7FA88A',
      frond: '#5A8A6E',
      frondDeep: '#3D6652',
      coconut: '#5E4A3A',
      grass: '#6E8F7A',
      shell: '#E4E4F2',
      hemiSky: '#AFC6F2',
      hemiGround: '#5A6286',
      hemiIntensity: 1.35,
      ambientIntensity: 0.22,
      sunColor: '#D5E2FF',
      sunIntensity: 2.0,
      sunPosition: [-3, 10, -4],
    },
  },
};

/** What the weather does to the light: rain and snow soften the sun, so the hemisphere fills in. */
const WEATHER_LIGHT: Record<Atmosphere['weather'], { sun: number; hemi: number }> = {
  clear: { sun: 1, hemi: 1 },
  leaves: { sun: 1, hemi: 1 },
  fireflies: { sun: 1, hemi: 1 },
  rain: { sun: 0.7, hemi: 1.12 },
  snow: { sun: 0.82, hemi: 1.08 },
};

/** Weather particle colours (hex), drawn as small pieces drifting high above the court. */
export const BEACH_WEATHER_COLOURS: Record<Exclude<Atmosphere['weather'], 'clear'>, string> = {
  leaves: '#7DBF4E',
  rain: '#D7ECFA',
  snow: '#FFFFFF',
  fireflies: '#FFF27A',
};

export type ResolvedBeachLook = BeachLook & {
  readonly atmosphere: Atmosphere;
  readonly sky: BeachSky;
  /** The sky's light with the weather applied. */
  readonly light: { readonly sunIntensity: number; readonly hemiIntensity: number };
};

export function resolveBeachLook(atmosphere: Atmosphere = defaultAtmosphere, look: BeachLook = SUNNY_SANDS): ResolvedBeachLook {
  const sky = look.skies[atmosphere.timeOfDay] ?? look.skies.day;
  const w = WEATHER_LIGHT[atmosphere.weather] ?? WEATHER_LIGHT.clear;
  return { ...look, atmosphere, sky, light: { sunIntensity: sky.sunIntensity * w.sun, hemiIntensity: sky.hemiIntensity * w.hemi } };
}
