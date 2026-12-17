import type { WorldId } from '../../../types';

/**
 * World palettes for Crab Crossing's six Guam worlds plus Number Lagoon.
 * Every colour is a `#RRGGBB` hex string (three's CSS colour-name table is stripped).
 *
 * Safe ground, road, rails and water must look apart once each world's light is on them, with and
 * without colour blindness: `tests/crossing-colours.test.ts` measures every pair.
 */
export type CrossingWorldLook = {
  readonly id: WorldId;
  /** Scene background colour visible beyond the far horizon if any corner peeks past the ground. */
  readonly background: string;
  /** Rest strip sand tones (light, dark alternating rows, outer border apron). */
  readonly sandLight: string;
  readonly sandDark: string;
  readonly sandBorder: string;
  /** Rest strip grass tones (light, dark alternating rows, outer border apron). */
  readonly grassLight: string;
  readonly grassDark: string;
  readonly grassBorder: string;
  /** Road asphalt tones (playfield top, subtle alternating strip, curb, lane dashes, outer apron). */
  readonly road: string;
  readonly roadAlt: string;
  readonly roadBorder: string;
  readonly roadDash: string;
  readonly roadCurb: string;
  /** Tram crossing tones (gravel ballast, outer gravel, timber sleepers, steel rail web & bright head). */
  readonly railBallast: string;
  readonly railBorder: string;
  readonly railSleeper: string;
  readonly railSteel: string;
  readonly railHead: string;
  /** Lagoon water tones (playfield turquoise, deeper border lagoon, bank edge, foam sparkle). */
  readonly water: string;
  readonly waterDeep: string;
  readonly waterBorder: string;
  readonly waterFoam: string;
  /** The second colour of the waves drawn on the water, after `waterFoam`. */
  readonly waterGlint: string;
  /** Colours only one world uses: reef under the water, leaf shade, wet patches, and the sandbar's wet rim. */
  readonly reef: readonly string[];
  readonly shade: string;
  readonly puddle: string;
  readonly wetSand: string;
  /** Lighting: hemisphere sky, hemisphere ground, directional sun, intensities. */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
};

const PLAIN = {
  waterGlint: '#C2F6F2',
  reef: ['#F58A9C', '#FFB35C', '#B184E0', '#FF7F62'],
  shade: '#17402F',
  puddle: '#837C74',
  wetSand: '#D9B582',
} as const;

export const CROSSING_LOOKS: Record<WorldId, CrossingWorldLook> = {
  // W1 Sunny Coast: warm golden sand, lush tropical grass, crisp warm asphalt, vibrant Guam turquoise lagoon.
  w1: {
    ...PLAIN,
    id: 'w1',
    background: '#7FD1D8',
    sandLight: '#F6DC9D',
    sandDark: '#ECCB84',
    sandBorder: '#D5B26E',
    grassLight: '#82C863',
    grassDark: '#72BA56',
    grassBorder: '#5CA048',
    road: '#58606E',
    roadAlt: '#515967',
    roadBorder: '#3F4755',
    roadDash: '#FFF4D8',
    roadCurb: '#D8C7A6',
    railBallast: '#96826C',
    railBorder: '#7A6856',
    railSleeper: '#6B462E',
    railSteel: '#5B626C',
    railHead: '#E2E7ED',
    water: '#3CC7CC',
    waterDeep: '#2CAAB5',
    waterBorder: '#2395A4',
    waterFoam: '#E4FBF5',
    hemiSky: '#EAF6FF',
    hemiGround: '#C49F72',
    hemiIntensity: 1.2,
    sunColor: '#FFECD0',
    sunIntensity: 2.55,
  },
  // W2 Canoe Lagoon: wide, bright reef water and pale coral sand.
  w2: {
    ...PLAIN,
    waterGlint: '#D4FAFC',
    id: 'w2',
    background: '#4FCFE6',
    sandLight: '#FDF1D4',
    sandDark: '#F6E4BF',
    sandBorder: '#EAD3A2',
    grassLight: '#92D37A',
    grassDark: '#82C66C',
    grassBorder: '#63AE5C',
    road: '#5A6372',
    roadAlt: '#525B6A',
    roadBorder: '#3E4756',
    roadDash: '#FFF6DE',
    roadCurb: '#DFCFAF',
    railBallast: '#9A8772',
    railBorder: '#7D6C5A',
    railSleeper: '#6E4A32',
    railSteel: '#5A626D',
    railHead: '#E4EAF0',
    water: '#22D0EC',
    waterDeep: '#16BCE2',
    waterBorder: '#10A6D6',
    waterFoam: '#E6FCFA',
    hemiSky: '#EAF9FF',
    hemiGround: '#C2B08C',
    hemiIntensity: 1.3,
    sunColor: '#FFF4E0',
    sunIntensity: 2.6,
  },
  // W3 Moonlit Tide: luminous island night with readable moonlit blues and warm amber accents.
  w3: {
    ...PLAIN,
    id: 'w3',
    background: '#22304C',
    sandLight: '#9FA3B2',
    sandDark: '#9196A6',
    sandBorder: '#72788A',
    grassLight: '#769F6B',
    grassDark: '#6C9360',
    grassBorder: '#4D7148',
    road: '#343A4F',
    roadAlt: '#2A3043',
    roadBorder: '#232838',
    roadDash: '#FFE8A6',
    roadCurb: '#898FA2',
    railBallast: '#6E5F5C',
    railBorder: '#564A49',
    railSleeper: '#4D3B38',
    railSteel: '#6A7485',
    railHead: '#D6E2F5',
    water: '#0C6EAC',
    waterDeep: '#1A639A',
    waterBorder: '#0A4C7A',
    waterFoam: '#B9E2F5',
    hemiSky: '#90B5E8',
    hemiGround: '#3E4866',
    hemiIntensity: 1.15,
    sunColor: '#C8DCFF',
    sunIntensity: 2.05,
  },
  // W4 Mangrove Channels: deep green water, muddy banks and filtered light under the leaves.
  w4: {
    ...PLAIN,
    waterGlint: '#63B890',
    id: 'w4',
    background: '#1C5443',
    sandLight: '#CDB684',
    sandDark: '#BFA774',
    sandBorder: '#857852',
    grassLight: '#8ABB55',
    grassDark: '#7CAB4A',
    grassBorder: '#537C37',
    road: '#35363B',
    roadAlt: '#2C2D33',
    roadBorder: '#212226',
    roadDash: '#F8F0D2',
    roadCurb: '#CEBE9D',
    railBallast: '#8E6A34',
    railBorder: '#60401C',
    railSleeper: '#5F412C',
    railSteel: '#586068',
    railHead: '#DCE3E8',
    water: '#1A827A',
    waterDeep: '#0C6F68',
    waterBorder: '#065C5A',
    waterFoam: '#BFE3C4',
    hemiSky: '#CFE9D2',
    hemiGround: '#7E7E56',
    hemiIntensity: 1.15,
    sunColor: '#F1F1C4',
    sunIntensity: 2.2,
  },
  // W5 Rainy Coast: soft, even grey light with hardly a sun, so wet ground and vehicles stay clear.
  w5: {
    ...PLAIN,
    waterGlint: '#A9CBD6',
    id: 'w5',
    background: '#75838E',
    sandLight: '#C3BCAD',
    sandDark: '#B6AF9F',
    sandBorder: '#9C9586',
    grassLight: '#7DA86C',
    grassDark: '#729C5F',
    grassBorder: '#567F4D',
    road: '#49515D',
    roadAlt: '#3D4855',
    roadBorder: '#333B46',
    roadDash: '#EBF0F2',
    roadCurb: '#B5B8BE',
    railBallast: '#7D7670',
    railBorder: '#655F5A',
    railSleeper: '#583F30',
    railSteel: '#5B6470',
    railHead: '#D6DFE6',
    water: '#4688A7',
    waterDeep: '#397898',
    waterBorder: '#2F6684',
    waterFoam: '#D7EEF4',
    hemiSky: '#DCE5EC',
    hemiGround: '#8C9298',
    hemiIntensity: 1.7,
    sunColor: '#E8EDF1',
    sunIntensity: 1.35,
  },
  // W6 Sunrise Sandbar: pink dawn over pale sand and water shallow enough to wade.
  w6: {
    ...PLAIN,
    wetSand: '#E0B488',
    waterGlint: '#FFF1D8',
    id: 'w6',
    background: '#F7C9B0',
    sandLight: '#FDE6CB',
    sandDark: '#F8DABA',
    sandBorder: '#F3CDA8',
    grassLight: '#A9C777',
    grassDark: '#9ABB6A',
    grassBorder: '#86A85B',
    road: '#6C6474',
    roadAlt: '#625A6A',
    roadBorder: '#524B5B',
    roadDash: '#FFF6E0',
    roadCurb: '#F0D3B0',
    railBallast: '#9F8478',
    railBorder: '#8A7168',
    railSleeper: '#6B4330',
    railSteel: '#5F5F6D',
    railHead: '#EFE6DC',
    water: '#5CE0E6',
    waterDeep: '#47D0DA',
    waterBorder: '#34B6C2',
    waterFoam: '#FFFAF0',
    hemiSky: '#FFE4E6',
    hemiGround: '#D2A084',
    hemiIntensity: 1.3,
    sunColor: '#FFD9B0',
    sunIntensity: 2.5,
  },
  // Number Lagoon: bright, calm, airy coastal turquoise & sunny sandbar for focused counting.
  learn: {
    ...PLAIN,
    id: 'learn',
    background: '#84CDE0',
    sandLight: '#F7E2AC',
    sandDark: '#ECD294',
    sandBorder: '#D4BA7B',
    grassLight: '#83C972',
    grassDark: '#73BA64',
    grassBorder: '#5DA152',
    road: '#5A6472',
    roadAlt: '#515B69',
    roadBorder: '#404956',
    roadDash: '#FFF5DC',
    roadCurb: '#DFCFAF',
    railBallast: '#968470',
    railBorder: '#7B6B5A',
    railSleeper: '#6B4830',
    railSteel: '#5A636E',
    railHead: '#E4EAF0',
    water: '#40C4D8',
    waterDeep: '#2CA4BC',
    waterBorder: '#238EA8',
    waterFoam: '#EAFBFF',
    hemiSky: '#EEF7FF',
    hemiGround: '#C4A57B',
    hemiIntensity: 1.22,
    sunColor: '#FFF1D6',
    sunIntensity: 2.5,
  },
};

export function crossingLook(world: WorldId): CrossingWorldLook {
  return CROSSING_LOOKS[world];
}
