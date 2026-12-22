import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { CargoKind } from '../cargo/bundles';

/**
 * Picnic Harbor, Canoe Cargo's own look. Every colour is a `#RRGGBB` hex string (three's CSS
 * colour-name table is stripped).
 *
 * The cargo, the weathered stuck crates, the lantern landing light and the hold's timber keep one
 * set of colours under every sky, so a child learns them once; the sky, lagoon, headland and light
 * change with the Home sky and weather. `tests/cargo-harbor-scene.test.ts` checks that parcels,
 * numbers and the lantern light stay high-contrast under every one of them.
 */

/** The four Guam commodities: woven rattan crate, lashed coconut bunch, fish basket and taro sack. */
export const COMMODITY_COLOURS: Record<CargoKind, { body: string; light: string; dark: string; accent: string }> = {
  crate: { body: '#C88B4D', light: '#F7CD83', dark: '#8E5A2B', accent: '#5E3A1C' },
  coconut: { body: '#708F46', light: '#CFDA83', dark: '#4E6A2C', accent: '#8A5A2E' },
  fish: { body: '#618FAD', light: '#C7E4E3', dark: '#3F6A86', accent: '#24384A' },
  taro: { body: '#A17591', light: '#E3B4CB', dark: '#79506B', accent: '#6E8E3E' },
};

export const HARBOR_ACTORS = {
  /** Weathered driftwood planks and the rope that lashes a stuck or tide crate. */
  driftwood: '#9A9283',
  driftwoodLight: '#B8B1A2',
  driftwoodDark: '#6F685C',
  rope: '#D9BE86',
  /** Warm golden lantern landing light: a pale core inside a warm gold glow. */
  lantern: '#FFC34D',
  lanternCore: '#FFF0B8',
  /** Number Voyage parcel badges: cream disc, dark rim and dark numerals. */
  badge: '#FFF8E6',
  badgeRim: '#2A1A14',
  badgeDigit: '#2A1A14',
  /** Helper's golden lantern shimmer on its hint spot in Number Voyage: a warm gold ring and pale gold sparkles. */
  hint: '#FFC93C',
  hintCore: '#FFF6CF',
  /** Sea-foam hard-drop column, high-water amber gunwale glow, Big Wave Rescue foam. */
  foam: '#E6FFF9',
  foamEdge: '#9FE8DD',
  highWater: '#FFB13D',
  highWaterCore: '#FFE3A1',
  rescueFoam: '#F4FFFC',
  rescueSpray: '#B5F0E6',
  rescueWave: '#4FC7C0',
  /** The gold sail-flash on a full row: a warm gold band with a pale gold core. */
  sailFlash: '#FFD54A',
  sailFlashCore: '#FFF6C9',
  /** The warm sunset spotlight on a Full Voyage: soft coral orange fading to pale apricot. */
  sunset: '#FF9A5C',
  sunsetCore: '#FFD59A',
} as const;

/** The carved canoe hold, bamboo gunwales and the plank dock (lit by the sky). */
export const HARBOR_TIMBER = {
  /** The hold's inside back: one dark plank per column, two shades. */
  hold: '#2A1C14',
  holdAlt: '#33231A',
  /** The narrow grooves between the planks: darker than both, so the floor never shows the water behind it. */
  holdSeam: '#160D08',
  wall: '#A0653A',
  wallDark: '#6E4122',
  carving: '#E4B36A',
  hull: '#8A552E',
  hullDark: '#5E371C',
  bamboo: '#C9B85E',
  bambooNode: '#9C8C3C',
  lashing: '#E2C98E',
  dockPlank: '#B98A5A',
  dockPlankAlt: '#A87B4E',
  piling: '#7A5636',
  pilingTop: '#9B7550',
  paddle: '#B07A45',
  paddleBlade: '#D9A066',
  canoeHull: '#C98A4B',
  canoeTrim: '#7A4A26',
  sail: '#FFF1D0',
  sailStripe: '#E46F4F',
} as const;

export type HarborSky = {
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly lagoonNear: string;
  readonly lagoonFar: string;
  readonly ripple: string;
  readonly headland: string;
  readonly headlandDark: string;
  readonly beach: string;
  readonly palm: string;
  /** Lights: sky/ground hemisphere, ambient, and the sun (or moon). */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
};

export const PICNIC_HARBOR: HarborSkies = {
  day: {
    skyTop: '#6CC7EC', skyHorizon: '#D4F3F6',
    lagoonNear: '#3DB5C4', lagoonFar: '#7FD6D2', ripple: '#C9F4EE',
    headland: '#5E9E4E', headlandDark: '#3F7A3C', beach: '#F2DDA4', palm: '#3F8A44',
    hemiSky: '#E8F4FF', hemiGround: '#B8946A', hemiIntensity: 1.15, ambientIntensity: 0.2,
    sunColor: '#FFF1DC', sunIntensity: 2.8, sunPosition: [-4, 7, 14],
  },
  sunset: {
    skyTop: '#E9886A', skyHorizon: '#FFD9A3',
    lagoonNear: '#3F8FAE', lagoonFar: '#E8A98A', ripple: '#FFD8B8',
    headland: '#6F7C45', headlandDark: '#4D5733', beach: '#F3C98F', palm: '#4C6E3C',
    hemiSky: '#FFE8D2', hemiGround: '#B08A6A', hemiIntensity: 1.1, ambientIntensity: 0.22,
    sunColor: '#FFD9B0', sunIntensity: 2.9, sunPosition: [-7, 5, 14],
  },
  night: {
    skyTop: '#141D45', skyHorizon: '#36437A',
    lagoonNear: '#1F4A73', lagoonFar: '#2E5C86', ripple: '#6E9BC9',
    headland: '#26432F', headlandDark: '#1A3122', beach: '#7E7A8E', palm: '#1F3A2A',
    // A bright, cool moon and warm lantern fill: the cargo still reads at bedtime.
    hemiSky: '#D6DEFF', hemiGround: '#9A8A7A', hemiIntensity: 1.15, ambientIntensity: 0.24,
    sunColor: '#E4EAFF', sunIntensity: 2.6, sunPosition: [-4, 8, 14],
  },
};

/** The particle model each weather draws, as a numeric form (none draws nothing). */
export const PARTICLE = { none: -1, streak: 0, flake: 1, leaf: 2, spark: 3 } as const;

export type HarborWeather = {
  readonly skyTint: string; readonly tint: number; readonly sun: number;
  readonly particle: string; readonly particleAlt: string;
  /** Particle model (`PARTICLE`), fall speed (world units a second), and whether it sways and spins. */
  readonly form: number; readonly fall: number; readonly drift: boolean;
};

/** How each weather tints the sky, dims the sun and falls. */
export const HARBOR_WEATHER: Record<Atmosphere['weather'], HarborWeather> = {
  clear: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFFFFF', particleAlt: '#FFFFFF', form: PARTICLE.none, fall: 0, drift: false },
  rain: { skyTint: '#8A9AA6', tint: 0.4, sun: 0.95, particle: '#D8ECF8', particleAlt: '#B6D2E6', form: PARTICLE.streak, fall: 9, drift: false },
  snow: { skyTint: '#DDE6EE', tint: 0.3, sun: 0.95, particle: '#FFFFFF', particleAlt: '#EAF2FF', form: PARTICLE.flake, fall: 1.1, drift: true },
  leaves: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#E08A3C', particleAlt: '#7FA34A', form: PARTICLE.leaf, fall: 0.8, drift: true },
  fireflies: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFF27A', particleAlt: '#D8FF8A', form: PARTICLE.spark, fall: 0.15, drift: true },
};

/** The six arcade worlds a harbor can be drawn as; Picnic Harbor is `w1`. */
export type HarborWorldId = 'w1' | 'w2' | 'w3' | 'w4' | 'w5' | 'w6';

/** A world's harbor under each Home sky. */
export type HarborSkies = Record<Atmosphere['timeOfDay'], HarborSky>;

export type ResolvedHarborLook = {
  /** The world whose harbor this is. */
  readonly world: HarborWorldId;
  readonly atmosphere: Atmosphere;
  readonly sky: HarborSky;
  readonly weather: HarborWeather;
  /** Sky colours after the weather tint. */
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly sunIntensity: number;
};

export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const out = [16, 8, 0].map(s => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t));
  return `#${out.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * A harbor's look under a Home sky and weather: Picnic Harbor's unless a world's own skies are given
 * (three/worlds.ts gives them for Worlds 2 to 6).
 */
export function resolveHarborLook(atmosphere: Atmosphere = defaultAtmosphere, skies: HarborSkies = PICNIC_HARBOR, world: HarborWorldId = 'w1'): ResolvedHarborLook {
  const sky = skies[atmosphere.timeOfDay] ?? skies.day;
  const weather = HARBOR_WEATHER[atmosphere.weather] ?? HARBOR_WEATHER.clear;
  return {
    world, atmosphere, sky, weather,
    skyTop: mixHex(sky.skyTop, weather.skyTint, weather.tint),
    skyHorizon: mixHex(sky.skyHorizon, weather.skyTint, weather.tint),
    sunIntensity: sky.sunIntensity * weather.sun,
  };
}
