import { Color } from 'three';
import type { FlightScenery, FlightWorldLook, SkyMoodLook } from './look';
import { farPalmGeometry, nunuTrunkInkGeometry } from './pieces';
import {
  bandCloudGeometry,
  cliffFallsGeometry,
  dropDecorGeometry,
  farPandanusGeometry,
  farTreeFernGeometry,
  farUmbrellaTreeGeometry,
  farWindTreeGeometry,
  fernFloorGeometry,
  fireflyDecorGeometry,
  flameCrownGeometry,
  flameTrunkGeometry,
  glintGeometry,
  grassFloorGeometry,
  ironwoodCrownGeometry,
  ironwoodTrunkGeometry,
  isletGeometry,
  mesaGeometry,
  mistCloudGeometry,
  mossyTrunkGeometry,
  palmCrownGeometry,
  palmTrunkGeometry,
  pandanusCrownGeometry,
  pandanusTrunkGeometry,
  petalDecorGeometry,
  petalFloorGeometry,
  rainforestCrownGeometry,
  ridgeGeometry,
  roundCloudGeometry,
  sandFloorGeometry,
  seedDecorGeometry,
  streakCloudGeometry,
  taroFloorGeometry,
  wispCloudGeometry,
} from './scenery';

/*
 * Worlds 2 to 6 (p2.07). Each keeps its name, id and palette (arcade/worlds.ts: the world's top, water,
 * sand and accent colours lead every sky here) and has its own original scenery. Every world adapts to
 * every Home sky; the playfield trees stay mid-dark with a pale rim against a lighter, hazier distance,
 * so trees, fruit and the Islander stay easy to see (tests/flight-worlds-look.test.ts measures it).
 */

/** The sea in front of Moonlit Palms' islands: between the sky's middle and the near islands. */
const seaOf = (sky: SkyMoodLook) => `#${new Color(sky.skyMid).lerp(new Color(sky.ridgeNear), 0.55).getHexString()}`;

/**
 * Rainforest Falls' water at the top of a fall: its cliff, most of the way to the cliff's own mist. Soft and
 * far off, with less contrast against its cliff than any playfield trunk has (tests/flight-worlds-look.test.ts).
 */
export const fallsOf = (cliff: string, haze: string) => `#${new Color(cliff).lerp(new Color(haze), 0.65).getHexString()}`;

type Sky = Omit<SkyMoodLook, 'orbCrater' | 'isMoon' | 'stars'> & { readonly orbCrater?: string };
const day = (s: Sky): SkyMoodLook => ({ orbCrater: '#F2E6C4', ...s, isMoon: false, stars: false });
const sunset = (s: Sky): SkyMoodLook => ({ orbCrater: '#F6DFA6', ...s, isMoon: false, stars: false });
const night = (s: Sky): SkyMoodLook => ({ orbCrater: '#E8DCAA', ...s, isMoon: true, stars: true });

/** Moonlit Palms: coconut palms on a sandy shore, low islands on a teal sea, glints on the water. */
export const MOONLIT_PALMS_SCENERY: FlightScenery = {
  trunk: palmTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: palmCrownGeometry,
  floor: sandFloorGeometry,
  farHill: sky => isletGeometry(sky.ridgeFar, sky.ridgeFarHaze, 30, 4.2, 0),
  nearHill: sky => isletGeometry(sky.ridgeNear, sky.ridgeNearHaze, 24, 3.2, 1, seaOf(sky)),
  farTree: (sky, variant) => farPalmGeometry(sky.farTree, sky.farTreeHaze, variant ? -1.15 : 1.25),
  cloud: bandCloudGeometry,
  // Glints on the sea, just in front of the near islands.
  decor: { geometry: () => glintGeometry('#FFFFFF', '#FFE8C4'), motion: 'twinkle', count: 18, z: -55, band: [-0.36, -0.28] },
};

export const MOONLIT_PALMS_LOOK: FlightWorldLook = {
  id: 'w2',
  name: 'Moonlit Palms',
  scenery: MOONLIT_PALMS_SCENERY,
  bark: ['#A88E68', '#8C7456', '#9C8462', '#7E684C', '#947C5C'],
  barkProud: '#C7AE88',
  barkRoot: '#D9C6A2',
  barkGroove: '#5C4A36',
  knot: '#6B5236',
  knotRing: '#A88E6A',
  knotCore: '#E0CCA4',
  moss: '#5FAF8C',
  fern: '#86D3A8',
  rim: '#FFF1D6',
  cuffLight: '#9BE0A4',
  cuffMid: '#6FC78E',
  cuffDeep: '#4FAE7E',
  cuffShade: '#378F6B',
  crown: ['#2E8A73', '#3FA083', '#5BBF95', '#7FD3A6'],
  floor: [
    ['#F6E3B8', '#E8CC98'],
    ['#EED7A6', '#DDBF88'],
    ['#E2C793', '#CFAE78'],
    ['#D2B47E', '#BD9C68'],
    ['#BFA06C', '#A88858'],
  ],
  floorFlower: '#FF8FB3',
  floorFlowerCore: '#FFF0A8',
  windStreak: '#F4FFFB',
  windCurl: '#C8F2EC',
  skies: {
    day: day({
      skyTop: '#2E9FB0', skyMid: '#8FD6D0', skyHorizon: '#FFE3C2',
      orbCore: '#FFFBE8', orbHalo: '#FFE2B8',
      cloudLit: '#FFFFFF', cloudShade: '#CFEDEB',
      ridgeFar: '#7FC6BD', ridgeFarHaze: '#D3EFE8', ridgeNear: '#55AFA2', ridgeNearHaze: '#A6DCD0',
      farTree: '#3F8F86', farTreeHaze: '#8CCBC0',
      fogColor: '#D6F0EA', hemiSky: '#EAFBFF', hemiGround: '#C9A57A', hemiIntensity: 1.2, ambientIntensity: 0.16, sunColor: '#FFF0D6', sunIntensity: 2.5,
    }),
    sunset: sunset({
      skyTop: '#3F4F96', skyMid: '#E98C86', skyHorizon: '#FFD6A0',
      orbCore: '#FFF2D0', orbHalo: '#FFB98A',
      cloudLit: '#FFEBD8', cloudShade: '#F2B8AE',
      ridgeFar: '#A88AA8', ridgeFarHaze: '#EDB2A0', ridgeNear: '#7C6CA0', ridgeNearHaze: '#C095A6',
      farTree: '#4F5290', farTreeHaze: '#8F7BAA',
      fogColor: '#DFA48E', hemiSky: '#FFE4D0', hemiGround: '#A57666', hemiIntensity: 1.24, ambientIntensity: 0.18, sunColor: '#FFD8A0', sunIntensity: 2.45,
    }),
    night: night({
      skyTop: '#0F2A44', skyMid: '#1E4A66', skyHorizon: '#3E7088',
      orbCore: '#FFF8DC', orbHalo: '#2F5E7A',
      cloudLit: '#BCDDEB', cloudShade: '#7FA9C2',
      ridgeFar: '#2C5A73', ridgeFarHaze: '#4C7E92', ridgeNear: '#1F4862', ridgeNearHaze: '#3E6E86',
      farTree: '#143A52', farTreeHaze: '#2F5D78',
      fogColor: '#355F75', hemiSky: '#BFE2F6', hemiGround: '#5C7484', hemiIntensity: 1.32, ambientIntensity: 0.28, sunColor: '#DDF0FF', sunIntensity: 2.2,
    }),
  },
};

/** Firefly Grove: pandanus with sword-leaf crowns over a fern floor, fireflies glowing far off in the grove. */
export const FIREFLY_GROVE_SCENERY: FlightScenery = {
  trunk: pandanusTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: pandanusCrownGeometry,
  floor: fernFloorGeometry,
  farHill: sky => isletGeometry(sky.ridgeFar, sky.ridgeFarHaze, 22, 8.8, 1),
  nearHill: sky => isletGeometry(sky.ridgeNear, sky.ridgeNearHaze, 18, 6.2, 0),
  farTree: (sky, variant) => farPandanusGeometry(sky.farTree, sky.farTreeHaze, variant),
  cloud: wispCloudGeometry,
  decor: { geometry: () => fireflyDecorGeometry('#F4FFC8', '#C6F27A'), motion: 'twinkle', count: 22, z: -30, band: [0.08, 0.7] },
};

export const FIREFLY_GROVE_LOOK: FlightWorldLook = {
  id: 'w3',
  name: 'Firefly Grove',
  scenery: FIREFLY_GROVE_SCENERY,
  bark: ['#8A84A6', '#6C6690', '#7E78A0', '#605A84', '#746E98'],
  barkProud: '#9A94B6',
  barkRoot: '#B6B0D2',
  barkGroove: '#3C3858',
  knot: '#383252',
  knotRing: '#A49ECA',
  knotCore: '#CFC7EA',
  moss: '#5E9E7A',
  fern: '#8ED39A',
  rim: '#F2EDFF',
  cuffLight: '#A8E08A',
  cuffMid: '#7FC86E',
  cuffDeep: '#5FAE5C',
  cuffShade: '#3F8C4C',
  crown: ['#2F6E5A', '#3E8566', '#58A276', '#78BE86'],
  floor: [
    ['#7FCF9A', '#5CB384'],
    ['#57B07E', '#40966C'],
    ['#3C8F68', '#2E795A'],
    ['#2B6F55', '#225E4A'],
    ['#1F5446', '#19463C'],
  ],
  floorFlower: '#B9FF8A',
  floorFlowerCore: '#F4FFD0',
  windStreak: '#F0F4FF',
  windCurl: '#D9D0FF',
  skies: {
    day: day({
      skyTop: '#2F5FB8', skyMid: '#8FB0EC', skyHorizon: '#E4E6FF',
      orbCore: '#FFFBEA', orbHalo: '#E6E0FF',
      cloudLit: '#FFFFFF', cloudShade: '#D9DDF5',
      ridgeFar: '#97A6D2', ridgeFarHaze: '#DAE0F4', ridgeNear: '#7287BE', ridgeNearHaze: '#B4C0E6',
      farTree: '#56709F', farTreeHaze: '#9AACD6',
      fogColor: '#DCE2F5', hemiSky: '#EEF2FF', hemiGround: '#8E86A6', hemiIntensity: 1.24, ambientIntensity: 0.18, sunColor: '#FFF4E0', sunIntensity: 2.5,
    }),
    sunset: sunset({
      skyTop: '#2E2F78', skyMid: '#B87AB0', skyHorizon: '#FFC9A8',
      orbCore: '#FFF0D4', orbHalo: '#E8A6B6',
      cloudLit: '#F6E2EE', cloudShade: '#C9A6C8',
      ridgeFar: '#9580B6', ridgeFarHaze: '#D6A6C0', ridgeNear: '#6E62A6', ridgeNearHaze: '#A690BE',
      farTree: '#463F86', farTreeHaze: '#8070AC',
      fogColor: '#B88CAE', hemiSky: '#F6E4F2', hemiGround: '#8A6C8E', hemiIntensity: 1.26, ambientIntensity: 0.2, sunColor: '#FFDDB8', sunIntensity: 2.4,
    }),
    night: night({
      skyTop: '#0C1236', skyMid: '#1C2758', skyHorizon: '#3A4580',
      orbCore: '#FFF6D8', orbHalo: '#2C3670',
      cloudLit: '#B6BEE6', cloudShade: '#7C86B8',
      ridgeFar: '#2A3570', ridgeFarHaze: '#47528A', ridgeNear: '#1E2860', ridgeNearHaze: '#38447C',
      farTree: '#141C4C', farTreeHaze: '#2C376E',
      fogColor: '#2E3868', hemiSky: '#C2CCFF', hemiGround: '#5A5E86', hemiIntensity: 1.34, ambientIntensity: 0.3, sunColor: '#DCE4FF', sunIntensity: 2.2,
    }),
  },
};

/** Trade Wind Ridge: wind-combed ironwood on a grassy ridge, jagged mountains, grass seed on the wind. */
export const TRADE_WIND_RIDGE_SCENERY: FlightScenery = {
  trunk: ironwoodTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: ironwoodCrownGeometry,
  floor: grassFloorGeometry,
  farHill: sky => ridgeGeometry(sky.ridgeFar, sky.ridgeFarHaze, 28, 12, 0),
  nearHill: sky => ridgeGeometry(sky.ridgeNear, sky.ridgeNearHaze, 22, 7.6, 1),
  farTree: (sky, variant) => farWindTreeGeometry(sky.farTree, sky.farTreeHaze, variant),
  cloud: streakCloudGeometry,
  // Straw-gold seed fluff, warmer than any snowflake.
  decor: { geometry: () => seedDecorGeometry('#F2E4A8', '#C8A860'), motion: 'drift', count: 16, z: -9, band: [0.55, 1.05] },
};

export const TRADE_WIND_RIDGE_LOOK: FlightWorldLook = {
  id: 'w4',
  name: 'Trade Wind Ridge',
  scenery: TRADE_WIND_RIDGE_SCENERY,
  bark: ['#8C7A68', '#6E5E50', '#7E6C5C', '#5F5046', '#766656'],
  barkProud: '#9A8876',
  barkRoot: '#B8A690',
  barkGroove: '#3E3430',
  knot: '#3A302A',
  knotRing: '#8E7C6A',
  knotCore: '#C9B79E',
  moss: '#8FB070',
  fern: '#B6D98A',
  rim: '#FFF4DA',
  cuffLight: '#9FCB7A',
  cuffMid: '#7DAF62',
  cuffDeep: '#5E944E',
  cuffShade: '#47783E',
  crown: ['#3F6E4A', '#4F8256', '#679C64', '#86B676'],
  floor: [
    ['#D9D08A', '#BDB46E'],
    ['#B9C27A', '#9FAA62'],
    ['#93A65E', '#7C904E'],
    ['#6E8A4A', '#5C763E'],
    ['#4E6A38', '#405A30'],
  ],
  floorFlower: '#FFE06A',
  floorFlowerCore: '#FFFFFF',
  windStreak: '#FFFFFF',
  windCurl: '#E6F7D0',
  skies: {
    day: day({
      skyTop: '#6A9FC4', skyMid: '#C6DFE4', skyHorizon: '#F6ECCD',
      orbCore: '#FFFCEA', orbHalo: '#FFF0C0',
      cloudLit: '#FFFFFF', cloudShade: '#DDEBEF',
      ridgeFar: '#A9BFB6', ridgeFarHaze: '#E4EEE6', ridgeNear: '#86A698', ridgeNearHaze: '#C4D8CC',
      farTree: '#5F8474', farTreeHaze: '#A3C2B2',
      fogColor: '#E2EEE6', hemiSky: '#F0FAFF', hemiGround: '#B49A74', hemiIntensity: 1.22, ambientIntensity: 0.16, sunColor: '#FFF2D8', sunIntensity: 2.55,
    }),
    sunset: sunset({
      skyTop: '#4A4F8E', skyMid: '#E59A7E', skyHorizon: '#FFE0A0',
      orbCore: '#FFF4D0', orbHalo: '#FFC890',
      cloudLit: '#FFEEDA', cloudShade: '#F0C0A8',
      ridgeFar: '#B48E9C', ridgeFarHaze: '#ECB8A2', ridgeNear: '#8A75A0', ridgeNearHaze: '#C29AA6',
      farTree: '#5A5488', farTreeHaze: '#987EA0',
      fogColor: '#E2AE92', hemiSky: '#FFE6D0', hemiGround: '#A07A62', hemiIntensity: 1.24, ambientIntensity: 0.18, sunColor: '#FFD9A0', sunIntensity: 2.5,
    }),
    night: night({
      skyTop: '#142238', skyMid: '#2A3F58', skyHorizon: '#506A80',
      orbCore: '#FFF6D6', orbHalo: '#3A5068',
      cloudLit: '#C4D2E2', cloudShade: '#8C9EB4',
      ridgeFar: '#3C5466', ridgeFarHaze: '#5A7286', ridgeNear: '#2C4456', ridgeNearHaze: '#486278',
      farTree: '#1C3244', farTreeHaze: '#38506A',
      fogColor: '#3C5468', hemiSky: '#C8DCF2', hemiGround: '#606C7C', hemiIntensity: 1.32, ambientIntensity: 0.28, sunColor: '#E0ECFF', sunIntensity: 2.2,
    }),
  },
};

/** Rainforest Falls: mossy trunks wound with lianas, taro leaves, cliffs with waterfalls and falling spray. */
export const RAINFOREST_FALLS_SCENERY: FlightScenery = {
  trunk: mossyTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: rainforestCrownGeometry,
  floor: taroFloorGeometry,
  farHill: sky => cliffFallsGeometry(sky.ridgeFar, sky.ridgeFarHaze, fallsOf(sky.ridgeFar, sky.ridgeFarHaze), 24, 15, 0),
  nearHill: sky => cliffFallsGeometry(sky.ridgeNear, sky.ridgeNearHaze, fallsOf(sky.ridgeNear, sky.ridgeNearHaze), 19, 9.5, 1),
  farTree: (sky, variant) => farTreeFernGeometry(sky.farTree, sky.farTreeHaze, variant),
  cloud: mistCloudGeometry,
  decor: { geometry: () => dropDecorGeometry('#F4FBFF'), motion: 'fall', count: 22, z: -30, band: [0.05, 1.1] },
};

export const RAINFOREST_FALLS_LOOK: FlightWorldLook = {
  id: 'w5',
  name: 'Rainforest Falls',
  scenery: RAINFOREST_FALLS_SCENERY,
  bark: ['#86687C', '#68505E', '#7A5C70', '#5C4552', '#705668'],
  barkProud: '#947688',
  barkRoot: '#B092A6',
  barkGroove: '#3A2C36',
  knot: '#34262F',
  knotRing: '#8A7080',
  knotCore: '#C8AEC0',
  moss: '#5FB07A',
  fern: '#86D892',
  rim: '#FFEAF6',
  cuffLight: '#8FE39A',
  cuffMid: '#66C982',
  cuffDeep: '#4DB072',
  cuffShade: '#37925E',
  // Deep, cool jungle greens under the falls: darker and bluer than Sunset Forest's bright leaves.
  crown: ['#1C5A3A', '#256C44', '#337F4E', '#46945C'],
  floor: [
    ['#5E7E56', '#4C6C48'],
    ['#466048', '#3A523E'],
    ['#34483A', '#2C3E32'],
    ['#263628', '#1E2E22'],
    ['#1A2820', '#14201A'],
  ],
  floorFlower: '#FF9AD8',
  floorFlowerCore: '#FFF4B0',
  windStreak: '#FFF4FF',
  windCurl: '#F4D2EE',
  skies: {
    day: day({
      skyTop: '#8C76B4', skyMid: '#D4C2E2', skyHorizon: '#F8E8EE',
      orbCore: '#FFFAF0', orbHalo: '#F4E2F2',
      cloudLit: '#FFFFFF', cloudShade: '#E2DCEE',
      ridgeFar: '#ABA3CA', ridgeFarHaze: '#E4DFF0', ridgeNear: '#8A82B2', ridgeNearHaze: '#C2BADA',
      farTree: '#5E5888', farTreeHaze: '#A098C0',
      fogColor: '#E6E0EE', hemiSky: '#F4F0FF', hemiGround: '#9C8096', hemiIntensity: 1.24, ambientIntensity: 0.18, sunColor: '#FFF2E6', sunIntensity: 2.5,
    }),
    sunset: sunset({
      // A misty violet sunset over the falls, cooler than Sunset Forest's coral one.
      skyTop: '#3E3A7A', skyMid: '#B092C8', skyHorizon: '#F2D4E2',
      orbCore: '#FFF0DA', orbHalo: '#E2B4D4',
      cloudLit: '#F4E6F2', cloudShade: '#C8AED2',
      ridgeFar: '#8A80BC', ridgeFarHaze: '#CEC0E0', ridgeNear: '#5E569C', ridgeNearHaze: '#9A8EC4',
      farTree: '#3A3478', farTreeHaze: '#7268A8',
      fogColor: '#B6A6CE', hemiSky: '#FCE8F4', hemiGround: '#94708A', hemiIntensity: 1.26, ambientIntensity: 0.2, sunColor: '#FFDCC2', sunIntensity: 2.4,
    }),
    night: night({
      skyTop: '#1A1440', skyMid: '#2E2862', skyHorizon: '#544C88',
      orbCore: '#FFF4DC', orbHalo: '#3E3474',
      cloudLit: '#C6BEE8', cloudShade: '#8C84BC',
      ridgeFar: '#3A3274', ridgeFarHaze: '#58508E', ridgeNear: '#2A2464', ridgeNearHaze: '#463E80',
      farTree: '#1C1650', farTreeHaze: '#362E6E',
      fogColor: '#3C3670', hemiSky: '#D2CCFF', hemiGround: '#62587E', hemiIntensity: 1.34, ambientIntensity: 0.3, sunColor: '#E4DEFF', sunIntensity: 2.2,
    }),
  },
};

/** Dawn Canopy: flame trees in scarlet bloom under flat umbrella crowns, soft mesas, petals on the breeze. */
export const DAWN_CANOPY_SCENERY: FlightScenery = {
  trunk: flameTrunkGeometry,
  trunkInk: nunuTrunkInkGeometry,
  crown: flameCrownGeometry,
  floor: petalFloorGeometry,
  farHill: sky => mesaGeometry(sky.ridgeFar, sky.ridgeFarHaze, 28, 9.5, 0),
  nearHill: sky => mesaGeometry(sky.ridgeNear, sky.ridgeNearHaze, 22, 6.4, 1),
  farTree: (sky, variant) => farUmbrellaTreeGeometry(sky.farTree, sky.farTreeHaze, variant),
  cloud: roundCloudGeometry,
  decor: { geometry: () => petalDecorGeometry('#FFC2A8', '#FFA07E'), motion: 'drift', count: 14, z: -10, band: [0.6, 1.05] },
};

export const DAWN_CANOPY_LOOK: FlightWorldLook = {
  id: 'w6',
  name: 'Dawn Canopy',
  scenery: DAWN_CANOPY_SCENERY,
  bark: ['#8E8478', '#71675E', '#82786C', '#645B52', '#7A7064'],
  barkProud: '#9E9488',
  barkRoot: '#BAB0A2',
  barkGroove: '#463E38',
  knot: '#443C36',
  knotRing: '#9A9086',
  knotCore: '#DCD2C2',
  moss: '#7DB060',
  fern: '#A6D676',
  rim: '#FFF3D8',
  cuffLight: '#FF6A3D',
  cuffMid: '#F2502E',
  cuffDeep: '#FF8A4C',
  cuffShade: '#D93E24',
  // Warm olive and gold greens in the first light, under the scarlet blooms.
  crown: ['#6E8A3A', '#82A044', '#9CB856', '#B8CC6E'],
  floor: [
    ['#C6D080', '#AEBE6C'],
    ['#9AAE5C', '#86984E'],
    ['#728444', '#62723A'],
    ['#526232', '#46542C'],
    ['#3A4626', '#303A20'],
  ],
  floorFlower: '#FF5A36',
  floorFlowerCore: '#FFD860',
  windStreak: '#FFFDF2',
  windCurl: '#FFE4B8',
  skies: {
    day: day({
      skyTop: '#7FB8E0', skyMid: '#F2D2C0', skyHorizon: '#FFE8B8',
      orbCore: '#FFFCEC', orbHalo: '#FFE3B0',
      cloudLit: '#FFF8F0', cloudShade: '#F6D2C2',
      ridgeFar: '#DCAE9C', ridgeFarHaze: '#F8E0CE', ridgeNear: '#C08E84', ridgeNearHaze: '#E8C0AE',
      farTree: '#9A6C6C', farTreeHaze: '#D2A49A',
      fogColor: '#F6DCC8', hemiSky: '#FFF4E8', hemiGround: '#B48A70', hemiIntensity: 1.22, ambientIntensity: 0.16, sunColor: '#FFEBCC', sunIntensity: 2.55,
    }),
    sunset: sunset({
      skyTop: '#6A3E7E', skyMid: '#F07A6A', skyHorizon: '#FFB08A',
      orbCore: '#FFF2C8', orbHalo: '#FFAA70',
      cloudLit: '#FFE2CC', cloudShade: '#F2A894',
      ridgeFar: '#BC7488', ridgeFarHaze: '#F0A08C', ridgeNear: '#965880', ridgeNearHaze: '#CC7C94',
      farTree: '#6A3C70', farTreeHaze: '#A46484',
      fogColor: '#E8947E', hemiSky: '#FFE0C8', hemiGround: '#A86A5C', hemiIntensity: 1.24, ambientIntensity: 0.18, sunColor: '#FFD088', sunIntensity: 2.5,
    }),
    night: night({
      skyTop: '#24163E', skyMid: '#4A2A58', skyHorizon: '#7A4A6A',
      orbCore: '#FFF2D8', orbHalo: '#5A3A62',
      cloudLit: '#D8C0D8', cloudShade: '#9C84A8',
      ridgeFar: '#4E3462', ridgeFarHaze: '#6E4C78', ridgeNear: '#3C2654', ridgeNearHaze: '#5A3C6C',
      farTree: '#2A1A44', farTreeHaze: '#46305E',
      fogColor: '#4E3460', hemiSky: '#E6D2F2', hemiGround: '#6A5470', hemiIntensity: 1.32, ambientIntensity: 0.28, sunColor: '#F0E0FF', sunIntensity: 2.2,
    }),
  },
};
