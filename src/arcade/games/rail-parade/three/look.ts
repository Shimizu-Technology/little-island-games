/**
 * Rail Parade's garden colours, world by world, and the light for each Home sky. Every colour is a
 * `#RRGGBB` hex string: three's CSS colour-name table is stripped (patches/three+0.187.0.patch).
 */
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { WorldId } from '../../../types';

/**
 * How a world trims the squares the parade walks around (spec: "What makes each world different"):
 * a clipped hedge, a fern island, a bamboo clump, a mango grove block or a stepped sunrise terrace.
 * Each is drawn in the world's own hedge colours, so the squares read the same way under every sky.
 */
export type FoliageTrim = 'hedge' | 'fern' | 'bamboo' | 'grove' | 'terrace';

/**
 * A twilight world's light over the Home sky: the light's colour is tinted and dimmed a little, and the
 * sky behind the garden darkens toward `background`, never so far that a square stops reading.
 */
export type Dusk = { readonly tint: string; readonly dim: number; readonly background: string };

export type GardenLook = {
  readonly id: WorldId;
  /** Twilight over the Home sky, or null for the sky as it is. */
  readonly dusk: Dusk | null;
  /** Fireflies drift low past the fence whatever the Home weather (held still with Reduce Motion). */
  readonly fireflies: boolean;
  /** The two lawn squares of the checkerboard, and the lawn beyond the fence. */
  readonly lawnLight: string;
  readonly lawnDark: string;
  readonly lawnOuter: string;
  /** Fence pickets and rails, and its posts. */
  readonly fence: string;
  readonly fencePost: string;
  /** Trimmed hedge squares: body, the leafy top and its highlights. */
  readonly hedge: string;
  readonly hedgeTop: string;
  readonly hedgeLight: string;
  /** Scenery beyond the fence. */
  readonly fern: string;
  readonly fernDark: string;
  readonly bamboo: string;
  readonly bambooNode: string;
  readonly bambooLeaf: string;
  readonly flowers: readonly string[];
  /** How much of each kind of scenery the world grows (0..1). */
  readonly ferns: number;
  readonly bamboos: number;
  readonly palms: number;
  readonly mangoTrees: number;
};

const BASE = {
  fence: '#FFF2D6',
  fencePost: '#D7AE78',
  hedge: '#2F7D3E',
  hedgeTop: '#3E9A4A',
  hedgeLight: '#62B85E',
  fern: '#4FA04A',
  fernDark: '#367F3A',
  bamboo: '#A9C760',
  bambooNode: '#7E9A3E',
  bambooLeaf: '#6DAF4A',
  flowers: ['#FF7F8E', '#FFD15C', '#F59BD0', '#FFFFFF'],
  ferns: 0.5,
  bamboos: 0.3,
  palms: 0.3,
  mangoTrees: 0,
  dusk: null,
  fireflies: false,
} as const;

export const GARDEN_LOOKS: Record<WorldId, GardenLook> = {
  // Garden Parade: an open sunlit lawn.
  w1: { ...BASE, id: 'w1', lawnLight: '#9BD66F', lawnDark: '#8BC960', lawnOuter: '#79B955' },
  // Fern Valley: deeper greens and many ferns; two fern islands in the middle to loop around.
  w2: { ...BASE, id: 'w2', lawnLight: '#8FD07A', lawnDark: '#7FC36B', lawnOuter: '#6AAE5C', ferns: 1, bamboos: 0.15, palms: 0.15 },
  // Firefly Grove: a cool twilight grove with fireflies drifting past the fence, still bright enough to
  // read every square; staggered fern pockets.
  w3: {
    ...BASE, id: 'w3', lawnLight: '#86C489', lawnDark: '#77B77C', lawnOuter: '#5E9C6B', hedge: '#2A6B45', hedgeTop: '#358552', hedgeLight: '#5FAE79', fern: '#3F9466', fernDark: '#2C7350',
    flowers: ['#B9A6FF', '#FFE58A', '#8FE3FF', '#FFFFFF'], ferns: 0.8, palms: 0.1,
    dusk: { tint: '#D2DAFF', dim: 0.9, background: '#365A52' }, fireflies: true,
  },
  // Bamboo Bend: pale green lawn between bamboo; bamboo corridors with wide turns at both ends.
  w4: { ...BASE, id: 'w4', lawnLight: '#A6D877', lawnDark: '#96CB68', lawnOuter: '#84B85A', bamboos: 1, ferns: 0.3, palms: 0.05 },
  // Mango Maze: warm lawn under mango trees; four grove blocks.
  w5: { ...BASE, id: 'w5', lawnLight: '#A0D46C', lawnDark: '#90C75E', lawnOuter: '#7DB352', flowers: ['#FFB43A', '#FF7F8E', '#FFE07A', '#FFFFFF'], mangoTrees: 1, ferns: 0.3, palms: 0.2 },
  // Sunrise Nest: golden morning lawn; stepped sunrise terraces.
  w6: { ...BASE, id: 'w6', lawnLight: '#B1D97A', lawnDark: '#A2CC6C', lawnOuter: '#8FB95E', fence: '#FFEBC8', flowers: ['#FF9C6B', '#FFD15C', '#FF7F8E', '#FFF4D8'], palms: 0.5, ferns: 0.4 },
  // Clever Chicks: a cosy garden plot.
  learn: { ...BASE, id: 'learn', lawnLight: '#A3DB80', lawnDark: '#93CF71', lawnOuter: '#7FBC62', flowers: ['#FF7F8E', '#FFD15C', '#8FC9FF', '#FFFFFF'], ferns: 0.4, bamboos: 0.1, palms: 0.2 },
};

/** Each world's trim for the squares the parade walks around (its own table: the colour tables hold only colours). */
export const FOLIAGE_TRIM: Record<WorldId, FoliageTrim> = { w1: 'hedge', w2: 'fern', w3: 'fern', w4: 'bamboo', w5: 'grove', w6: 'terrace', learn: 'hedge' };

/** The characters, pickups and lane: the same in every world, so a child learns them once. */
export const ACTOR_COLOURS = {
  // Rilla is a Guam rail. She is olive-brown on top with a rufous head, and is barred in black and white underneath.
  railBack: '#7A5634',
  railBackDark: '#5E412A',
  railHead: '#94603A',
  railBrow: '#C7C3BA',
  railBarDark: '#2B2420',
  railBarLight: '#F6F1E4',
  railBill: '#4A403A',
  railLeg: '#8C887E',
  // Her chicks: soft charcoal down with a warm crown and a cream bib.
  chick: '#4A3A33',
  chickCrown: '#76604D',
  chickBib: '#EBDDBF',
  chickBill: '#E3B15E',
  eyeWhite: '#FFFDF6',
  pupil: '#1E1612',
  cheek: '#FF9C8E',
  // The brown tree snake: tan with dark brown bands, a cream chin and big friendly eyes.
  snake: '#E0B574',
  snakeBand: '#5E3B1E',
  snakeBelly: '#F2DFB4',
  snakeEye: '#FFE27A',
  // Its shaded patrol lane.
  lane: '#8F7450',
  laneEdge: '#735A3B',
  leafLitter: ['#6E5634', '#A9844C', '#5F7A3A'],
  // Mango and nest.
  mango: '#FFB43A',
  mangoBlush: '#F4683A',
  mangoLeaf: '#5DB346',
  mangoStem: '#6B4A2B',
  nestTwig: '#9A6A3D',
  nestTwigLight: '#C08A52',
  nestLining: '#F6E6C2',
  nestEgg: '#FFF8EA',
  // Learning tiles.
  tile: '#FFF6DE',
  tileEdge: '#D9B77E',
  tileInk: '#3A2A1F',
  helperGlow: '#FFD54A',
  pickupGlow: '#FFF1B3',
} as const;

/** The outfit colours Rilla wears, from the closet's badges. */
export const WEAR = {
  flower: '#FF7F9E',
  flowerMiddle: '#FFD96A',
  straw: '#FFD977',
  brim: '#E5AE44',
  band: '#2E6E73',
  glass: '#8FE4DA',
  frame: '#2E6E73',
  snorkel: '#FFB52E',
  star: '#FFCE45',
  sash: '#936CC4',
} as const;

export type SkyLight = {
  readonly background: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambient: string;
  readonly ambientIntensity: number;
  readonly sun: string;
  readonly sunIntensity: number;
  /** Where the sun (or moon) shines from. */
  readonly sunFrom: readonly [number, number, number];
};

/**
 * Light for each Home sky. Night is moonlit, not dark: the lawn, the parade, the snake, mangoes and
 * tiles keep their contrast (tests/rail-garden-scene.test.ts checks it under every sky).
 */
export const SKY_LIGHT: Record<Atmosphere['timeOfDay'], SkyLight> = {
  day: {
    background: '#79B955', hemiSky: '#EAF6FF', hemiGround: '#B8946A', hemiIntensity: 1.2,
    ambient: '#FFFFFF', ambientIntensity: 0.16, sun: '#FFEBD0', sunIntensity: 2.4, sunFrom: [-5, 10, 6],
  },
  sunset: {
    background: '#7A8F4E', hemiSky: '#FFC9A0', hemiGround: '#8E5E58', hemiIntensity: 1.1,
    ambient: '#FFD9C2', ambientIntensity: 0.22, sun: '#FF9F5C', sunIntensity: 2.3, sunFrom: [-9, 5, 4],
  },
  night: {
    background: '#3E6450', hemiSky: '#B8C8F4', hemiGround: '#4C5470', hemiIntensity: 1.15,
    ambient: '#D6DEFF', ambientIntensity: 0.32, sun: '#DCE6FF', sunIntensity: 1.5, sunFrom: [6, 10, 5],
  },
};

/** The weather drawn softly over the garden: small, few and high, never over a square for long. */
export type WeatherKind = Atmosphere['weather'];

/** A `#RRGGBB` colour times another, channel by channel. */
function tinted(hex: string, tint: string): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round((ch(hex, i) * ch(tint, i)) / 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
/** Halfway between two `#RRGGBB` colours. */
function between(a: string, b: string): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round((ch(a, i) + ch(b, i)) / 2).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * The light a world's garden gets under a Home sky: the sky's own, or in a twilight world (Firefly
 * Grove) the sky's light tinted and dimmed by its dusk, with the sky behind the garden halfway to dusk.
 */
export function gardenLight(sky: Atmosphere['timeOfDay'], look: Pick<GardenLook, 'dusk'>): SkyLight {
  const base = SKY_LIGHT[sky], dusk = look.dusk;
  if (!dusk) return base;
  return {
    ...base,
    background: between(base.background, dusk.background),
    hemiSky: tinted(base.hemiSky, dusk.tint),
    ambient: tinted(base.ambient, dusk.tint),
    sun: tinted(base.sun, dusk.tint),
    hemiIntensity: base.hemiIntensity * dusk.dim,
    ambientIntensity: base.ambientIntensity * dusk.dim,
    sunIntensity: base.sunIntensity * dusk.dim,
  };
}
