import { mixHex, PICNIC_HARBOR, resolveHarborLook, type HarborSkies, type HarborSky, type HarborWorldId, type ResolvedHarborLook } from './look';
import type { Atmosphere } from '../../../../atmosphere/palette';

/**
 * The harbors of Worlds 2 to 6 (spec: "What makes each world different"). Each one is its own Guam
 * harbor in its own light, so a child can tell all six apart at a glance: its sky, its lagoon, its
 * headland and its light. Picnic Harbor (World 1) keeps its look in look.ts. Every colour is a
 * `#RRGGBB` hex string.
 *
 * The cargo, the stuck crates, the lantern landing light and the hold's timber never change between
 * worlds, so a child learns them once. Each world gives its day by hand; its sunset and night are
 * worked out from that day in the same way for every world, and are lit by Picnic Harbor's own sunset
 * and night lights, so a Home sky turns every harbor alike and the cargo stays high-contrast in every
 * one of them (`tests/cargo-worlds-3d.test.ts` measures it under every Home sky and weather).
 */

/** Trade Wind Bay: a breezy, bright morning with a deep blue bay, white-capped water and sunny green hills. */
const TRADE_WIND_DAY: HarborSky = {
  skyTop: '#3FA9F2', skyHorizon: '#E4F6FF',
  lagoonNear: '#1F78C8', lagoonFar: '#56AEE8', ripple: '#F4FBFF',
  headland: '#86B84A', headlandDark: '#5A9238', beach: '#F8E9BC', palm: '#4E9C3A',
  hemiSky: '#F2F8FF', hemiGround: '#C2A472', hemiIntensity: 1.2, ambientIntensity: 0.2,
  sunColor: '#FFF6E6', sunIntensity: 2.9, sunPosition: [-6, 8, 14],
};

/** Moon Tide: a moonlit harbor with a silver-blue sky, a deep teal-blue lagoon and dark reef hills. */
const MOON_TIDE_DAY: HarborSky = {
  skyTop: '#28366E', skyHorizon: '#8A9CCB',
  lagoonNear: '#1D5774', lagoonFar: '#3E7896', ripple: '#CFE2FF',
  headland: '#3C6A5C', headlandDark: '#284C44', beach: '#C6C4D6', palm: '#2E5E4C',
  hemiSky: '#DDE6FF', hemiGround: '#8C8A9E', hemiIntensity: 1.25, ambientIntensity: 0.24,
  sunColor: '#E6EDFF', sunIntensity: 2.7, sunPosition: [5, 8, 14],
};

/** Outrigger Passage: an emerald reef passage with jade shallows and lush green headlands. */
const OUTRIGGER_DAY: HarborSky = {
  skyTop: '#7FD3DC', skyHorizon: '#EEFBEA',
  lagoonNear: '#169B76', lagoonFar: '#62CFA0', ripple: '#DDFFEE',
  headland: '#3F8A3A', headlandDark: '#2A6630', beach: '#EED79A', palm: '#357A36',
  hemiSky: '#EEF8EA', hemiGround: '#B89A62', hemiIntensity: 1.18, ambientIntensity: 0.2,
  sunColor: '#FFF0D2', sunIntensity: 2.8, sunPosition: [-8, 7, 14],
};

/** Monsoon Harbor: a soft grey-violet rain sky over slate-green water and wet, dark green hills. */
const MONSOON_DAY: HarborSky = {
  skyTop: '#6E6893', skyHorizon: '#C4BCD6',
  lagoonNear: '#4D7A7A', lagoonFar: '#86A3A6', ripple: '#D6E6E8',
  headland: '#4C7650', headlandDark: '#33553A', beach: '#C8BEA4', palm: '#3A6840',
  hemiSky: '#ECEAF6', hemiGround: '#A0A08C', hemiIntensity: 1.32, ambientIntensity: 0.24,
  sunColor: '#F2F2FF', sunIntensity: 2.4, sunPosition: [-3, 9, 14],
};

/** Star Compass Bay: a violet starry dusk with a warm peach glow low on the sea and plum-blue water. */
const STAR_COMPASS_DAY: HarborSky = {
  skyTop: '#2B2460', skyHorizon: '#E2A27E',
  lagoonNear: '#3B3F8C', lagoonFar: '#7A64A6', ripple: '#FFE2A8',
  headland: '#4A4A6A', headlandDark: '#323250', beach: '#DDB48C', palm: '#36485A',
  hemiSky: '#FFE8DA', hemiGround: '#A08A8A', hemiIntensity: 1.2, ambientIntensity: 0.24,
  sunColor: '#FFE2C2', sunIntensity: 2.8, sunPosition: [-9, 6, 14],
};

/** Each later world's day, by world id. */
const DAYS: Record<Exclude<HarborWorldId, 'w1'>, HarborSky> = { w2: TRADE_WIND_DAY, w3: MOON_TIDE_DAY, w4: OUTRIGGER_DAY, w5: MONSOON_DAY, w6: STAR_COMPASS_DAY };

/** How a Home sky turns a world's day: the tint mixed into its scenery, and how much of it. */
const SKY_TURN = {
  sunset: { tint: '#FF9E6E', share: 0.22, sky: '#F2A07E', skyShare: 0.45 },
  night: { tint: '#1C2552', share: 0.5, sky: '#141D45', skyShare: 0.62 },
} as const;

/** The parts of a sky that are lights rather than painted scenery. */
const LIGHTS = ['hemiSky', 'hemiGround', 'hemiIntensity', 'ambientIntensity', 'sunColor', 'sunIntensity', 'sunPosition'] as const;
/** The painted sky colours, which take a stronger tint than the water and the hills. */
const SKY_COLOURS = new Set<string>(['skyTop', 'skyHorizon']);

/** A world's sunset or night, worked out from its day and lit by Picnic Harbor's sunset or night lights. */
export function turnedSky(day: HarborSky, time: 'sunset' | 'night'): HarborSky {
  const turn = SKY_TURN[time], lamps = PICNIC_HARBOR[time];
  const out: Record<string, unknown> = { ...day };
  for (const [key, value] of Object.entries(day)) {
    if ((LIGHTS as readonly string[]).includes(key)) out[key] = lamps[key as (typeof LIGHTS)[number]];
    else if (typeof value === 'string') out[key] = SKY_COLOURS.has(key) ? mixHex(value, turn.sky, turn.skyShare) : mixHex(value, turn.tint, turn.share);
  }
  return out as HarborSky;
}

const SKIES = new Map<HarborWorldId, HarborSkies>([['w1', PICNIC_HARBOR]]);

/** A world's harbor under each Home sky: Picnic Harbor for World 1, and each later world's own. Built once, then kept. */
export function harborSkiesOf(world: HarborWorldId): HarborSkies {
  let skies = SKIES.get(world);
  if (!skies) {
    const day = DAYS[world as Exclude<HarborWorldId, 'w1'>] ?? PICNIC_HARBOR.day;
    skies = { day, sunset: turnedSky(day, 'sunset'), night: turnedSky(day, 'night') };
    SKIES.set(world, skies);
  }
  return skies;
}

/** A world's harbor look under a Home sky and weather. */
export const harborLookOf = (atmosphere: Atmosphere, world: HarborWorldId = 'w1'): ResolvedHarborLook =>
  resolveHarborLook(atmosphere, harborSkiesOf(world), world);

/** The six harbors in the order they come, Picnic Harbor first: Free Play sails through them in this order. */
export const HARBOR_WORLDS: readonly HarborWorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
