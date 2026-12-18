import type { BufferGeometry } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import { defaultAtmosphere } from '../../../../atmosphere/palette';
import type { WorldId } from '../../../types';
import {
  cloudPuffGeometry,
  farPalmGeometry,
  farRoundTreeGeometry,
  hillGeometry,
  leafFloorGeometry,
  nunuCrownGeometry,
  nunuTrunkGeometry,
  nunuTrunkInkGeometry,
} from './pieces';

/**
 * Data-driven look for Fruit Bat Flight's 3D worlds: colours AND scenery shapes.
 * Sunset Forest (`w1`) is authored here; p2.07 adds the other worlds by adding entries to `FLIGHT_LOOKS`,
 * each naming its own scenery builders. Every colour is a `#RRGGBB` hex string.
 */
export type SkyMoodLook = {
  readonly skyTop: string;
  readonly skyMid: string;
  readonly skyHorizon: string;
  /** Sun or moon core, flat halo, and (moon only) crater tint. */
  readonly orbCore: string;
  readonly orbHalo: string;
  readonly orbCrater: string;
  readonly isMoon: boolean;
  readonly stars: boolean;
  /** Soft upper cloud layer (`y >= 1`), unlit: top and underside tones. */
  readonly cloudLit: string;
  readonly cloudShade: string;
  /** Distant hills and far trees, unlit, each from its top colour down to its haze colour. */
  readonly ridgeFar: string;
  readonly ridgeFarHaze: string;
  readonly ridgeNear: string;
  readonly ridgeNearHaze: string;
  readonly farTree: string;
  readonly farTreeHaze: string;
  /** Fog tint for the lit middle distance. */
  readonly fogColor: string;
  /** Lighting tuned so playfield trunks, fruit and the Islander stay crisp under every sky. */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
};

/**
 * Scenery shapes a world chooses. Every builder returns fresh geometry that the world owns and frees.
 * Trunks are one unit wide with the opening edge at y = 0 and the body below it (see `nunuTrunkGeometry`).
 */
export type FlightScenery = {
  readonly trunk: (look: FlightWorldLook, variant: number) => BufferGeometry;
  /** Finished ink outline for every trunk half; null inks the trunk shape itself. */
  readonly trunkInk: (() => BufferGeometry) | null;
  /** Leafy crown behind the top of each tree, wholly above the play ceiling; null for none. */
  readonly crown: ((look: FlightWorldLook) => BufferGeometry) | null;
  readonly floor: (look: FlightWorldLook, variant: number) => BufferGeometry;
  readonly farHill: (sky: SkyMoodLook) => BufferGeometry;
  readonly nearHill: (sky: SkyMoodLook) => BufferGeometry;
  readonly farTree: (sky: SkyMoodLook, variant: number) => BufferGeometry;
  readonly cloud: (sky: SkyMoodLook, variant: number) => BufferGeometry;
};

export type FlightWorldLook = {
  readonly id: WorldId;
  readonly name: string;
  readonly scenery: FlightScenery;
  /** Playfield trunks: five strand tones, the proud strand, aerial roots, knots, moss and fern. */
  readonly bark: readonly [string, string, string, string, string];
  readonly barkProud: string;
  readonly barkRoot: string;
  readonly barkGroove: string;
  readonly knot: string;
  readonly knotRing: string;
  readonly knotCore: string;
  readonly moss: string;
  readonly fern: string;
  /** Pale cut-wood rim on the opening edge and the pointed leaves hanging away from it. */
  readonly rim: string;
  readonly cuffLight: string;
  readonly cuffMid: string;
  readonly cuffDeep: string;
  readonly cuffShade: string;
  /** Crown tones (behind the tree tops). */
  readonly crown: readonly [string, string, string, string];
  /** Leaf floor rows from the top (lightest) down, each a lit and a shaded half. */
  readonly floor: readonly (readonly [string, string])[];
  readonly floorFlower: string;
  readonly floorFlowerCore: string;
  /** Wind ribbon body and its curl. */
  readonly windStreak: string;
  readonly windCurl: string;
  /** Per Home sky colours so day, sunset and night all look authored and readable. */
  readonly skies: Record<Atmosphere['timeOfDay'], SkyMoodLook>;
};

export type ResolvedFlightLook = FlightWorldLook & {
  readonly atmosphere: Atmosphere;
  readonly sky: SkyMoodLook;
};

/** Sunset Forest scenery: nunu trees, soft leaf floor, rounded hills, leaning palms and breadfruit trees. */
export const NUNU_FOREST_SCENERY: FlightScenery = {
  trunk: nunuTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: nunuCrownGeometry,
  floor: leafFloorGeometry,
  farHill: sky => hillGeometry(sky.ridgeFar, sky.ridgeFarHaze, 26, 9.5, 0),
  nearHill: sky => hillGeometry(sky.ridgeNear, sky.ridgeNearHaze, 21, 6.6, 1),
  farTree: (sky, variant) =>
    variant === 0 ? farPalmGeometry(sky.farTree, sky.farTreeHaze, 1) : farRoundTreeGeometry(sky.farTree, sky.farTreeHaze),
  cloud: cloudPuffGeometry,
};

/**
 * Sunset Forest (`w1`): a nunu forest at golden hour on Guam, adapting to every Home sky
 * while trees, fruit and the Islander stay easy to see.
 */
export const SUNSET_FOREST_LOOK: FlightWorldLook = {
  id: 'w1',
  name: 'Sunset Forest',
  scenery: NUNU_FOREST_SCENERY,
  bark: ['#B98A5E', '#8F6642', '#A5774E', '#7C5638', '#9A6E48'],
  barkProud: '#C49468',
  barkRoot: '#D9AE7E',
  barkGroove: '#5A3B25',
  knot: '#4E3220',
  knotRing: '#A97B52',
  knotCore: '#D8B07C',
  moss: '#6DAF4E',
  fern: '#8FD65C',
  rim: '#FFE7AE',
  cuffLight: '#8FD65C',
  cuffMid: '#6FBF4C',
  cuffDeep: '#57B04A',
  cuffShade: '#3E9442',
  crown: ['#3F9450', '#4FA552', '#6CC25A', '#86D163'],
  floor: [
    ['#9BE070', '#74C95C'],
    ['#6CC458', '#52AC4E'],
    ['#47A14E', '#388C48'],
    ['#2F8248', '#276F43'],
    ['#22663F', '#1C573A'],
  ],
  floorFlower: '#FF6F7D',
  floorFlowerCore: '#FFE27A',
  windStreak: '#FFF8E2',
  windCurl: '#FFE9A8',
  skies: {
    day: {
      skyTop: '#45B4DA',
      skyMid: '#9BDDDD',
      skyHorizon: '#FFF0CC',
      orbCore: '#FFFBE6',
      orbHalo: '#FFEDB8',
      orbCrater: '#F2E7C0',
      isMoon: false,
      stars: false,
      cloudLit: '#FFFFFF',
      cloudShade: '#D5ECF5',
      ridgeFar: '#7CC7B4',
      ridgeFarHaze: '#D6EEDD',
      ridgeNear: '#4FA98E',
      ridgeNearHaze: '#A9DCC4',
      farTree: '#3E8F7E',
      farTreeHaze: '#8CCDB6',
      fogColor: '#DCEFE2',
      hemiSky: '#EAF6FF',
      hemiGround: '#C49A6E',
      hemiIntensity: 1.22,
      ambientIntensity: 0.16,
      sunColor: '#FFECD0',
      sunIntensity: 2.55,
    },
    sunset: {
      skyTop: '#5B54A8',
      skyMid: '#F08A93',
      skyHorizon: '#FFD892',
      orbCore: '#FFF4CF',
      orbHalo: '#FFC487',
      orbCrater: '#F6DFA6',
      isMoon: false,
      stars: false,
      cloudLit: '#FFF0DC',
      cloudShade: '#F6BDB4',
      ridgeFar: '#B9709F',
      ridgeFarHaze: '#F2A08F',
      ridgeNear: '#7F559E',
      ridgeNearHaze: '#C97F9F',
      farTree: '#53408A',
      farTreeHaze: '#93659F',
      fogColor: '#E8A88C',
      hemiSky: '#FFE2CC',
      hemiGround: '#A87262',
      hemiIntensity: 1.24,
      ambientIntensity: 0.18,
      sunColor: '#FFD699',
      sunIntensity: 2.5,
    },
    night: {
      skyTop: '#16224C',
      skyMid: '#2D4170',
      skyHorizon: '#587190',
      orbCore: '#FFF6D4',
      orbHalo: '#3B5382',
      orbCrater: '#EADFA8',
      isMoon: true,
      stars: true,
      cloudLit: '#C2D6F0',
      cloudShade: '#8AA3CC',
      ridgeFar: '#3E568C',
      ridgeFarHaze: '#5B7BA8',
      ridgeNear: '#2C4274',
      ridgeNearHaze: '#4A6797',
      farTree: '#1E3160',
      farTreeHaze: '#3B5588',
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
 * Registry of world looks. Only Sunset Forest (`w1`) is drawn in p2.03;
 * other world ids fall back to Sunset Forest until p2.07 supplies theirs.
 */
export const FLIGHT_LOOKS: Partial<Record<WorldId, FlightWorldLook>> = {
  w1: SUNSET_FOREST_LOOK,
};

export function flightWorldLook(world: WorldId): FlightWorldLook {
  return FLIGHT_LOOKS[world] ?? SUNSET_FOREST_LOOK;
}

export function resolveFlightLook(world: WorldId, atmosphere: Atmosphere = defaultAtmosphere): ResolvedFlightLook {
  const base = flightWorldLook(world);
  const sky = base.skies[atmosphere.timeOfDay] ?? base.skies.day;
  return { ...base, atmosphere, sky };
}
