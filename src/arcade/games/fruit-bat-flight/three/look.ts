import type { Atmosphere } from '../../../../atmosphere/palette';
import { defaultAtmosphere } from '../../../../atmosphere/palette';
import type { WorldId } from '../../../types';

/**
 * Data-driven palette & scenery spec for Fruit Bat Flight's 3D worlds.
 * Sunset Forest (`w1`) is authored here; p2.07 adds the other five worlds (`w2`..`w6`)
 * and Number Canopy (`learn`) purely by adding entries to `FLIGHT_LOOKS`.
 *
 * Every colour is a `#RRGGBB` hex string (three's CSS colour-name table is stripped).
 */
export type SkyMoodLook = {
  readonly skyTop: string;
  readonly skyMid: string;
  readonly skyHorizon: string;
  /** Celestial orb (sun or moon) core and warm outer halo. */
  readonly orbCore: string;
  readonly orbHalo: string;
  readonly isMoon: boolean;
  readonly stars: boolean;
  /** Soft upper cloud layer (`y >= 1`) sunlit and shaded tones. */
  readonly cloudLit: string;
  readonly cloudShade: string;
  /** Distant Guam hills/cliffs (far and mid ridges). */
  readonly ridgeFar: string;
  readonly ridgeNear: string;
  /** Background silhouette forest trees (hazier than foreground playfield trunks). */
  readonly bgTrunk: string;
  readonly bgCrown: string;
  /** Atmospheric haze/fog tint blending far layers without ever dimming playfield trunks. */
  readonly fogColor: string;
  /** Lighting tuned so playfield trunks, fruit, and the Islander stay crisp under every sky. */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
};

export type FlightWorldLook = {
  readonly id: WorldId;
  readonly name: string;
  /** Foreground playfield tree trunk bands (lit/base/ring) and crisp opening cap collar. */
  readonly trunkLight: string;
  readonly trunkBase: string;
  readonly trunkShade: string;
  readonly capTop: string;
  readonly capRim: string;
  readonly capAccent: string;
  /** Lower soft leaf-tops canopy (`y <= 0`), three sunlit tones so depth layers pop. */
  readonly canopyLight: string;
  readonly canopyMid: string;
  readonly canopyDeep: string;
  readonly canopyFlower: string;
  /** Wind streak accent colour (high-contrast against every sky). */
  readonly windStreak: string;
  readonly windArrow: string;
  /** Per Home sky overrides so day, sunset, and night from Home all look authored and readable. */
  readonly skies: Record<Atmosphere['timeOfDay'], SkyMoodLook>;
};

export type ResolvedFlightLook = FlightWorldLook & {
  readonly atmosphere: Atmosphere;
  readonly sky: SkyMoodLook;
};

/**
 * Sunset Forest (`w1`) — Guam's warm coastal palm grove at golden hour, adapting cleanly
 * to every Home sky (day, sunset, night) while keeping trees, fruit, and the Islander unmistakable.
 */
export const SUNSET_FOREST_LOOK: FlightWorldLook = {
  id: 'w1',
  name: 'Sunset Forest',
  trunkLight: '#A87449',
  trunkBase: '#8E5E38',
  trunkShade: '#6E4528',
  capTop: '#E4B76A',
  capRim: '#C98A42',
  capAccent: '#58A85C',
  canopyLight: '#5EBA64',
  canopyMid: '#3F964E',
  canopyDeep: '#2A6F40',
  canopyFlower: '#FF7D6B',
  windStreak: '#FFF8E2',
  windArrow: '#FFE388',
  skies: {
    // Home Day: crisp sunlit Guam afternoon with a warm golden horizon.
    day: {
      skyTop: '#56B8D6',
      skyMid: '#9CDCD9',
      skyHorizon: '#FDE7BC',
      orbCore: '#FFF8D6',
      orbHalo: '#FFE4A0',
      isMoon: false,
      stars: false,
      cloudLit: '#FFFDF7',
      cloudShade: '#DCECF2',
      ridgeFar: '#9BC7B8',
      ridgeNear: '#77B398',
      bgTrunk: '#9FB0A4',
      bgCrown: '#74B28E',
      fogColor: '#DCEFE2',
      hemiSky: '#EAF6FF',
      hemiGround: '#C49A6E',
      hemiIntensity: 1.22,
      ambientIntensity: 0.16,
      sunColor: '#FFECD0',
      sunIntensity: 2.55,
    },
    // Home Sunset: signature Sunset Forest — warm indigo twilight down to coral-gold horizon.
    sunset: {
      skyTop: '#55528E',
      skyMid: '#D97E88',
      skyHorizon: '#FFD18A',
      orbCore: '#FFF1BD',
      orbHalo: '#FFB86E',
      isMoon: false,
      stars: false,
      cloudLit: '#FFF2DA',
      cloudShade: '#E0A49E',
      ridgeFar: '#B07B98',
      ridgeNear: '#8E6486',
      bgTrunk: '#9E7382',
      bgCrown: '#7E6E85',
      fogColor: '#E8A88C',
      hemiSky: '#FFE2CC',
      hemiGround: '#A87262',
      hemiIntensity: 1.24,
      ambientIntensity: 0.18,
      sunColor: '#FFD699',
      sunIntensity: 2.5,
    },
    // Home Night: luminous starry island night; generous cool moonlight keeps trunks, fruit & Islander bright.
    night: {
      skyTop: '#16224C',
      skyMid: '#2D4170',
      skyHorizon: '#587190',
      orbCore: '#FFF6D4',
      orbHalo: '#3B5382',
      isMoon: true,
      stars: true,
      cloudLit: '#AEC6E2',
      cloudShade: '#6980A6',
      ridgeFar: '#3B5176',
      ridgeNear: '#2E4764',
      bgTrunk: '#4A5D80',
      bgCrown: '#3A5E72',
      fogColor: '#3E557B',
      hemiSky: '#B8D4F8',
      hemiGround: '#5F6E88',
      hemiIntensity: 1.32,
      ambientIntensity: 0.28,
      sunColor: '#DDEAFF',
      sunIntensity: 2.2,
    },
  },
};

/**
 * Registry of world palettes. Only Sunset Forest (`w1`) is drawn in p2.03;
 * other world IDs fall back cleanly to Sunset Forest until p2.07 supplies their palettes.
 */
export const FLIGHT_LOOKS: Partial<Record<WorldId, FlightWorldLook>> = {
  w1: SUNSET_FOREST_LOOK,
};

export function flightWorldLook(world: WorldId): FlightWorldLook {
  return FLIGHT_LOOKS[world] ?? SUNSET_FOREST_LOOK;
}

export function resolveFlightLook(
  world: WorldId,
  atmosphere: Atmosphere = defaultAtmosphere,
): ResolvedFlightLook {
  const base = flightWorldLook(world);
  const sky = base.skies[atmosphere.timeOfDay] ?? base.skies.day;
  return {
    ...base,
    atmosphere,
    sky,
  };
}
