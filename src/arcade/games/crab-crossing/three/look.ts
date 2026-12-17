import type { WorldId } from '../../../types';

/**
 * World palettes for Crab Crossing's six Guam worlds plus Number Lagoon.
 * Every colour is a `#RRGGBB` hex string (three's CSS colour-name table is stripped).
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
  /** Lighting: hemisphere sky, hemisphere ground, directional sun, intensities. */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
};

export const CROSSING_LOOKS: Record<WorldId, CrossingWorldLook> = {
  // W1 Sunny Coast: warm golden sand, lush tropical grass, crisp warm asphalt, vibrant Guam turquoise lagoon.
  w1: {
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
  // W2 Canoe Lagoon: bright reef blues and warm coral-beach sand.
  w2: {
    id: 'w2',
    background: '#67C6D6',
    sandLight: '#F7E1AA',
    sandDark: '#EBD090',
    sandBorder: '#D4B678',
    grassLight: '#76C472',
    grassDark: '#66B464',
    grassBorder: '#509A54',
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
    water: '#2BBED0',
    waterDeep: '#1E9EB6',
    waterBorder: '#1888A1',
    waterFoam: '#E6FCFA',
    hemiSky: '#E6F7FF',
    hemiGround: '#BFA07A',
    hemiIntensity: 1.2,
    sunColor: '#FFF0D6',
    sunIntensity: 2.5,
  },
  // W3 Moonlit Tide: luminous island night with readable moonlit blues and warm amber accents.
  w3: {
    id: 'w3',
    background: '#22304C',
    sandLight: '#9FA3B2',
    sandDark: '#9196A6',
    sandBorder: '#72788A',
    grassLight: '#497A6E',
    grassDark: '#3E6B61',
    grassBorder: '#2F554E',
    road: '#3D4457',
    roadAlt: '#373D4F',
    roadBorder: '#2A3040',
    roadDash: '#FFE8A6',
    roadCurb: '#898FA2',
    railBallast: '#696672',
    railBorder: '#52505D',
    railSleeper: '#4D3B38',
    railSteel: '#6A7485',
    railHead: '#D6E2F5',
    water: '#2E6C8E',
    waterDeep: '#225675',
    waterBorder: '#1B4663',
    waterFoam: '#B9E2F5',
    hemiSky: '#90B5E8',
    hemiGround: '#3E4866',
    hemiIntensity: 1.15,
    sunColor: '#C8DCFF',
    sunIntensity: 2.05,
  },
  // W4 Mangrove Channels: lush emerald channels and sunlit warm sandbanks.
  w4: {
    id: 'w4',
    background: '#489588',
    sandLight: '#ECD59F',
    sandDark: '#DFC48A',
    sandBorder: '#C3A871',
    grassLight: '#5EAD68',
    grassDark: '#509C5B',
    grassBorder: '#3E824B',
    road: '#555E68',
    roadAlt: '#4D5660',
    roadBorder: '#3C444E',
    roadDash: '#F8F0D2',
    roadCurb: '#CEBE9D',
    railBallast: '#8B7D6A',
    railBorder: '#706353',
    railSleeper: '#5F412C',
    railSteel: '#586068',
    railHead: '#DCE3E8',
    water: '#2F9F93',
    waterDeep: '#22827A',
    waterBorder: '#1A6E69',
    waterFoam: '#D5F4E6',
    hemiSky: '#DCF2E8',
    hemiGround: '#9E8D68',
    hemiIntensity: 1.15,
    sunColor: '#F7EDC8',
    sunIntensity: 2.35,
  },
  // W5 Rainy Coast: cool silver-blue overcast with bright pops of colour on vehicles and blossoms.
  w5: {
    id: 'w5',
    background: '#6E8596',
    sandLight: '#D5C3A2',
    sandDark: '#C8B592',
    sandBorder: '#AF9C7B',
    grassLight: '#65A46A',
    grassDark: '#58965E',
    grassBorder: '#477E4D',
    road: '#4A5462',
    roadAlt: '#434C5A',
    roadBorder: '#343C48',
    roadDash: '#EBF0F2',
    roadCurb: '#B5B8BE',
    railBallast: '#7D7670',
    railBorder: '#655F5A',
    railSleeper: '#583F30',
    railSteel: '#5B6470',
    railHead: '#D6DFE6',
    water: '#3E96A8',
    waterDeep: '#2F7D91',
    waterBorder: '#266A7D',
    waterFoam: '#D7EEF4',
    hemiSky: '#CFE0EC',
    hemiGround: '#7C858C',
    hemiIntensity: 1.25,
    sunColor: '#E8F0F6',
    sunIntensity: 2.0,
  },
  // W6 Sunrise Sandbar: warm apricot dawn over golden sandbars and rose-tinted lagoon.
  w6: {
    id: 'w6',
    background: '#F2BC82',
    sandLight: '#FAD89E',
    sandDark: '#F0C684',
    sandBorder: '#D9AC6C',
    grassLight: '#89BF65',
    grassDark: '#79B058',
    grassBorder: '#639649',
    road: '#5C5B6B',
    roadAlt: '#535262',
    roadBorder: '#414050',
    roadDash: '#FFF3D4',
    roadCurb: '#E5C69E',
    railBallast: '#9C7F6A',
    railBorder: '#806655',
    railSleeper: '#6B4330',
    railSteel: '#5F5F6D',
    railHead: '#EFE6DC',
    water: '#40B9C6',
    waterDeep: '#2E9BAE',
    waterBorder: '#24859A',
    waterFoam: '#FFF2DC',
    hemiSky: '#FFE8CE',
    hemiGround: '#C99068',
    hemiIntensity: 1.2,
    sunColor: '#FFDCA6',
    sunIntensity: 2.6,
  },
  // Number Lagoon: bright, calm, airy coastal turquoise & sunny sandbar for focused counting.
  learn: {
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
