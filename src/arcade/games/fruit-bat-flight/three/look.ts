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
import { DAWN_CANOPY_LOOK, FIREFLY_GROVE_LOOK, MOONLIT_PALMS_LOOK, RAINFOREST_FALLS_LOOK, TRADE_WIND_RIDGE_LOOK } from './worldLooks';

/**
 * Data-driven look for Fruit Bat Flight's 3D worlds: colours AND scenery shapes.
 * Sunset Forest (`w1`) is authored here; Worlds 2 to 6 are in worldLooks.ts (p2.07), each naming its own
 * scenery builders (scenery.ts). Every colour is a `#RRGGBB` hex string.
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
 * A world's own decoration, drawn far behind the playfield so it never covers a tree, fruit or the
 * Islander. Reduce Motion keeps a `twinkle` still in place and removes `drift` and `fall` altogether.
 */
export type FlightDecor = {
  readonly geometry: () => BufferGeometry;
  readonly motion: 'twinkle' | 'drift' | 'fall';
  readonly count: number;
  /** Depth (world units, behind the playfield at 0) and the band of heights it keeps to, in H. */
  readonly z: number;
  readonly band: readonly [number, number];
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
  /** Far-off decoration that makes the world its own; null for none. */
  readonly decor: FlightDecor | null;
};

/**
 * One Home sky's light and depth in the raised look (spec amendment 2, "The look"): a warm key light, a rim
 * light from behind, a hemisphere fill, haze between the distance layers, light shafts and the glow behind
 * golden fruit. The key, fill and ambient keep trees, fruit and the rider at least as well lit as today
 * (tests/flight-raised-forest.test.ts).
 */
export type RaisedSkyLook = {
  readonly key: string;
  readonly keyIntensity: number;
  readonly rim: string;
  readonly rimIntensity: number;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  /** Haze colour, and its strength at the foot of the far, middle and near veil (0..1). */
  readonly haze: string;
  readonly hazeStrength: readonly [number, number, number];
  /** Light shafts through the canopy: tint and strength (0 draws none). */
  readonly shaft: string;
  readonly shaftStrength: number;
  /** The soft glow behind each golden fruit: tint and strength. */
  readonly fruitGlow: string;
  readonly fruitGlowStrength: number;
};

/**
 * A world's raised look (A2), drawn only when the flight asks for it (`FlightWorldOptions.raised`). Every flying
 * world has its own: Sunset Forest's below, Worlds 2 to 6 in their own palettes in worldLooks.ts (#465). A world
 * without one is drawn as today.
 */
export type RaisedForestLook = {
  /** Canopy clumps above the cloud layer: deep, mid and lit leaf tones, and the short vines they trail. */
  readonly canopy: readonly [string, string, string];
  readonly vine: string;
  /** Undergrowth in front of the leaf floor, below the leaf line: a row of bushes (deep, mid, lit) and ferns nearer still (lit, deep). */
  readonly bush: readonly [string, string, string];
  readonly fern: readonly [string, string];
  /** Leafy fringe round each opening: lit, mid and deep leaves, and its small flowers. */
  readonly fringe: readonly [string, string, string];
  readonly fringeFlower: string;
  readonly fringeFlowerCore: string;
  /** Fuller trunks: the climbing vine's leaves (lit, shaded) and extra moss. */
  readonly trunkVine: readonly [string, string];
  readonly trunkMoss: string;
  readonly skies: Record<Atmosphere['timeOfDay'], RaisedSkyLook>;
};

export type FlightWorldLook = {
  readonly id: WorldId;
  readonly name: string;
  readonly scenery: FlightScenery;
  /** The raised look (A2), or absent for a world still drawn as today. */
  readonly raised?: RaisedForestLook;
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
  decor: null,
};

/**
 * Sunset Forest's raised look (A2): a warm low sun from the side with less flat fill than today (more
 * shading), a golden rim, green-gold haze by day, rose haze at sunset and a cool moonlit rim at night with no
 * shafts.
 */
export const SUNSET_FOREST_RAISED: RaisedForestLook = {
  canopy: ['#2F7F45', '#4FA552', '#7CCB5E'],
  vine: '#5DA94A',
  bush: ['#2B6E41', '#3F8F4B', '#5FAE55'],
  fern: ['#7CCB5E', '#3E8F47'],
  fringe: ['#9BE070', '#6CC458', '#3E9442'],
  fringeFlower: '#FF7F8C',
  fringeFlowerCore: '#FFE27A',
  trunkVine: ['#7FD05E', '#4E9F47'],
  trunkMoss: '#5FA84A',
  skies: {
    day: {
      key: '#FFE2B0',
      keyIntensity: 2.9,
      rim: '#FFD38A',
      rimIntensity: 1.6,
      hemiSky: '#E4F4FF',
      hemiGround: '#A8895E',
      hemiIntensity: 1.05,
      ambientIntensity: 0.1,
      haze: '#E6F2DC',
      hazeStrength: [0.5, 0.36, 0.16],
      shaft: '#FFF0C8',
      shaftStrength: 0.3,
      fruitGlow: '#FFE68A',
      fruitGlowStrength: 0.85,
    },
    sunset: {
      key: '#FFC27A',
      keyIntensity: 3.2,
      rim: '#FF9F7A',
      rimIntensity: 1.7,
      hemiSky: '#FFE2CC',
      hemiGround: '#A87262',
      hemiIntensity: 1.0,
      ambientIntensity: 0.1,
      haze: '#F3B08E',
      hazeStrength: [0.5, 0.34, 0.14],
      shaft: '#FFD9A8',
      shaftStrength: 0.32,
      fruitGlow: '#FFD877',
      fruitGlowStrength: 0.85,
    },
    night: {
      key: '#DDEAFF',
      keyIntensity: 2.4,
      rim: '#9FC0FF',
      rimIntensity: 1.2,
      hemiSky: '#B8D4F8',
      hemiGround: '#5F6E88',
      hemiIntensity: 1.2,
      ambientIntensity: 0.22,
      haze: '#4B6690',
      hazeStrength: [0.45, 0.3, 0.1],
      shaft: '#CFE0FF',
      shaftStrength: 0,
      fruitGlow: '#FFE08A',
      fruitGlowStrength: 0.85,
    },
  },
};

/**
 * Sunset Forest (`w1`): a nunu forest at golden hour on Guam, adapting to every Home sky
 * while trees, fruit and the Islander stay easy to see.
 */
export const SUNSET_FOREST_LOOK: FlightWorldLook = {
  id: 'w1',
  name: 'Sunset Forest',
  scenery: NUNU_FOREST_SCENERY,
  raised: SUNSET_FOREST_RAISED,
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
 * Registry of world looks: each flying world has its own (p2.07, three/worldLooks.ts). Number Canopy
 * (`learn`) flies through Sunset Forest's scenery.
 */
export const FLIGHT_LOOKS: Partial<Record<WorldId, FlightWorldLook>> = {
  w1: SUNSET_FOREST_LOOK,
  w2: MOONLIT_PALMS_LOOK,
  w3: FIREFLY_GROVE_LOOK,
  w4: TRADE_WIND_RIDGE_LOOK,
  w5: RAINFOREST_FALLS_LOOK,
  w6: DAWN_CANOPY_LOOK,
};

export function flightWorldLook(world: WorldId): FlightWorldLook {
  return FLIGHT_LOOKS[world] ?? SUNSET_FOREST_LOOK;
}

export function resolveFlightLook(world: WorldId, atmosphere: Atmosphere = defaultAtmosphere): ResolvedFlightLook {
  const base = flightWorldLook(world);
  const sky = base.skies[atmosphere.timeOfDay] ?? base.skies.day;
  return { ...base, atmosphere, sky };
}
