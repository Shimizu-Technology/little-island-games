import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { CORAL_COLORS } from '../play/corals';
import type { ReefWorld } from '../play/levels3d';

/**
 * Little Lagoon, Reef Builder's own 3D look. Every colour is a `#RRGGBB` hex string (three's CSS
 * colour-name table is stripped).
 *
 * The corals, the reef stones, the trapped fish, the Make Ten tops and the sand spaces keep one set of
 * colours under every sky, so a child learns them once; the sky, lagoon, islets and light change with
 * the Home sky and weather. Pale sand and the four coral colours can't reach 3:1 against each other
 * (gold on sand is 1.3:1), so coral reads at its boundary, as WCAG 1.4.11 treats a graphical object:
 * the dark cartoon outline stands at least 3:1 from the lit sand, and each coral colour at least 3:1
 * from its outline. `tests/reef-lagoon-scene.test.ts` checks both, and the Make Ten numbers' 4.5:1,
 * under every sky and weather.
 */

/** The four coral colours, by tray slot (RB1.02's `CORAL_COLORS`), with a lighter polyp and a deeper mouth for each. */
export const CORAL_TONES: readonly { readonly body: string; readonly polyp: string; readonly mouth: string }[] = [
  { body: CORAL_COLORS[0], polyp: '#FFB3A8', mouth: '#C64B53' },
  { body: CORAL_COLORS[1], polyp: '#FFE39A', mouth: '#CA811A' },
  { body: CORAL_COLORS[2], polyp: '#9BEBD6', mouth: '#1E8872' },
  { body: CORAL_COLORS[3], polyp: '#D3B8F5', mouth: '#7247AD' },
];

export const REEF_ACTORS = {
  /** The nursery's pale sand spaces (two close tones, so the reef reads as sand, not as a checker). */
  sand: '#F4E5C1',
  sandAlt: '#EFDDB4',
  /** The lagoon water seen in the thin lines between the spaces. */
  waterLine: '#3A9FB4',
  /** Lashed bamboo poles, their nodes and the rope lashing. */
  bamboo: '#C9B65A',
  bambooLight: '#E1D07A',
  bambooNode: '#9C8A38',
  rope: '#E4C98C',
  weave: '#B5A04E',
  weaveDark: '#97843C',
  ropeDark: '#B99A5E',
  /** Weathered grey reef stones, their light tops, dark pits and pale barnacles. */
  rock: '#8C9396',
  rockLight: '#AEB4B4',
  rockDark: '#656C70',
  barnacle: '#D8D6C8',
  /** Small striped trapped reef fish: blue with white bands, a darker tail (never Pip's gold). */
  fish: '#3F86D0',
  fishStripe: '#F6FBFF',
  fishTail: '#2C64A8',
  fishEye: '#F3F9FF',
  fishPupil: '#1B2A3A',
  /** Make Ten polyp tops: a cream disc, a dark rim and dark numerals. */
  top: '#FFF8E6',
  topRim: '#2A1A14',
  digit: '#2A1A14',
  /** The sunlit landing light: a warm gold glow with a pale core. */
  landing: '#FFC24A',
  landingCore: '#FFF1BD',
  /** The opening-polyp clear preview: a soft gold halo and gold-cream open polyps. */
  preview: '#FFD94D',
  previewCore: '#FFF3B0',
  /** RB1.14's celebrations: the tray slot's bubbles, the settle's sand puff, a clear's soft light and sparkle, and the Clean Reef's sunlight ripples. */
  bubble: '#E6F9FF',
  bubbleRim: '#8FCFE0',
  puff: '#E6D19E',
  light: '#FFE08A',
  lightCore: '#FFFBE8',
  sparkle: '#FFF4C2',
  ripple: '#FFF2BF',
  /** The Clean Reef school: little silver-teal fish with pale bellies. */
  school: '#7FD0DD',
  schoolBelly: '#E8FBFF',
  schoolFin: '#4BA7BC',
  /** The wild reef outside the frame: dusty, softer colours than the four play corals. */
  wildRose: '#C98E84',
  wildOlive: '#98AD6A',
  wildStone: '#8F938D',
  wildStoneDark: '#6D716B',
} as const;

export type ReefSky = {
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly lagoonNear: string;
  readonly lagoonFar: string;
  readonly islet: string;
  readonly isletDark: string;
  readonly isletSand: string;
  /** Lights: sky/ground hemisphere, ambient, and the sun (or moon). */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
};

export type ReefSkies = Record<Atmosphere['timeOfDay'], ReefSky>;

export const LITTLE_LAGOON: ReefSkies = {
  day: {
    skyTop: '#64C3EC', skyHorizon: '#D6F4F4',
    lagoonNear: '#5ACFCB', lagoonFar: '#2E9DBA',
    islet: '#5E9E4E', isletDark: '#3F7A3C', isletSand: '#F2DDA4',
    hemiSky: '#E8F4FF', hemiGround: '#B8946A', hemiIntensity: 1.15, ambientIntensity: 0.2,
    sunColor: '#FFF1DC', sunIntensity: 2.7, sunPosition: [-5, 8, 14],
  },
  sunset: {
    skyTop: '#E9886A', skyHorizon: '#FFD9A3',
    lagoonNear: '#58AFBF', lagoonFar: '#C99486',
    islet: '#6F7C45', isletDark: '#4D5733', isletSand: '#F3C98F',
    hemiSky: '#FFE8D2', hemiGround: '#B08A6A', hemiIntensity: 1.12, ambientIntensity: 0.22,
    sunColor: '#FFDDB6', sunIntensity: 2.8, sunPosition: [-8, 6, 14],
  },
  night: {
    skyTop: '#141D45', skyHorizon: '#36437A',
    lagoonNear: '#2A5F86', lagoonFar: '#1D3F68',
    islet: '#26432F', isletDark: '#1A3122', isletSand: '#7E7A8E',
    // A bright, cool moon and a warm fill: the reef still reads at bedtime.
    hemiSky: '#D6DEFF', hemiGround: '#9A8A7A', hemiIntensity: 1.15, ambientIntensity: 0.26,
    sunColor: '#E4EAFF', sunIntensity: 2.6, sunPosition: [-4, 8, 14],
  },
};

type Scenery = readonly [skyTop: string, skyHorizon: string, lagoonNear: string, lagoonFar: string,
  islet: string, isletDark: string, isletSand: string];

/** The painted backdrop changes by world. Home still lights the nursery and its characters. */
const SCENERY: Record<Exclude<ReefWorld, 'w1'>, Record<Atmosphere['timeOfDay'], Scenery>> = {
  // Coral Gardens: warm pink sky, seafoam water and flowering islets.
  w2: {
    day: ['#E5A4BA', '#FFF2D8', '#8BD8C2', '#74B9AA', '#AC7C80', '#755963', '#F7D8B8'],
    sunset: ['#C3738D', '#FFC994', '#74BAAD', '#BC8790', '#956269', '#654757', '#EDB991'],
    night: ['#352344', '#6B4C70', '#3C7779', '#40546C', '#665171', '#3E394F', '#A58A9A'],
  },
  // Deep Blue: clear cobalt water with a bright strip of sky.
  w3: {
    day: ['#4F93D6', '#BDDDEF', '#4992CA', '#3B66A3', '#557E90', '#3B5572', '#E2D6AD'],
    sunset: ['#735D9D', '#E6A4B3', '#476EA9', '#745D90', '#646486', '#484369', '#BB9BA0'],
    night: ['#121E48', '#344E83', '#315891', '#233863', '#455776', '#323C5B', '#8786A0'],
  },
  // Current Caves: cool slate cliffs against a green channel.
  w4: {
    day: ['#7E9EAD', '#DFE9DC', '#5DA9A0', '#537F87', '#6D8486', '#495D6A', '#D4C6A2'],
    sunset: ['#8E7984', '#EDC3A8', '#61968F', '#826F74', '#797582', '#514B5C', '#C3A18B'],
    night: ['#263145', '#526775', '#36635F', '#304451', '#495865', '#333F4B', '#857D7E'],
  },
  // Turtle Nursery: sun-warmed gold and a sheltered jade lagoon.
  w5: {
    day: ['#D6BC77', '#FFF3C4', '#83C59A', '#6EAA83', '#729651', '#4B7948', '#F4D999'],
    sunset: ['#BF865E', '#FFCE89', '#79AD88', '#A68B65', '#7C8045', '#555D39', '#EDBF84'],
    night: ['#2D3842', '#65756A', '#477969', '#3F5B5F', '#56684A', '#354D43', '#A59676'],
  },
  // Starlight Atoll: lilac haze over a violet lagoon.
  w6: {
    day: ['#9590D5', '#F1DEEE', '#8F96D1', '#7875B5', '#806E9E', '#574E79', '#E8CCCF'],
    sunset: ['#9C5E9F', '#F5B3BB', '#A383B8', '#AA719D', '#805D89', '#5F4269', '#EDB9AE'],
    night: ['#241946', '#574175', '#5B619D', '#453566', '#5B4B78', '#3D3259', '#9B83A2'],
  },
};

/** The particle model each weather draws, as a numeric form (none draws nothing). */
export const PARTICLE = { none: -1, streak: 0, flake: 1, leaf: 2, spark: 3 } as const;

export type ReefWeather = {
  readonly skyTint: string; readonly tint: number; readonly sun: number;
  readonly particle: string; readonly particleAlt: string;
  /** Particle model (`PARTICLE`), fall speed (world units a second), and whether it sways and spins. */
  readonly form: number; readonly fall: number; readonly drift: boolean;
};

/** How each weather tints the sky, dims the sun and falls (into the far lagoon, never over the reef). */
export const REEF_WEATHER: Record<Atmosphere['weather'], ReefWeather> = {
  clear: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFFFFF', particleAlt: '#FFFFFF', form: PARTICLE.none, fall: 0, drift: false },
  rain: { skyTint: '#8A9AA6', tint: 0.4, sun: 0.95, particle: '#D8ECF8', particleAlt: '#B6D2E6', form: PARTICLE.streak, fall: 9, drift: false },
  snow: { skyTint: '#DDE6EE', tint: 0.3, sun: 0.95, particle: '#FFFFFF', particleAlt: '#EAF2FF', form: PARTICLE.flake, fall: 1.1, drift: true },
  leaves: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#E08A3C', particleAlt: '#7FA34A', form: PARTICLE.leaf, fall: 0.8, drift: true },
  fireflies: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFF27A', particleAlt: '#D8FF8A', form: PARTICLE.spark, fall: 0.15, drift: true },
};

export type ResolvedReefLook = {
  readonly atmosphere: Atmosphere;
  readonly sky: ReefSky;
  readonly weather: ReefWeather;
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

/** The lagoon's look under a Home sky and weather. */
export function resolveReefLook(atmosphere: Atmosphere = defaultAtmosphere, world: ReefWorld = 'w1'): ResolvedReefLook {
  const home = LITTLE_LAGOON[atmosphere.timeOfDay] ?? LITTLE_LAGOON.day;
  const scenery = world === 'w1' ? undefined : SCENERY[world][atmosphere.timeOfDay];
  let sky = home;
  if (scenery) {
    const [skyTop, skyHorizon, lagoonNear, lagoonFar, islet, isletDark, isletSand] = scenery;
    sky = { ...home, skyTop, skyHorizon, lagoonNear, lagoonFar, islet, isletDark, isletSand };
  }
  const weather = REEF_WEATHER[atmosphere.weather] ?? REEF_WEATHER.clear;
  return {
    atmosphere, sky, weather,
    skyTop: mixHex(sky.skyTop, weather.skyTint, weather.tint),
    skyHorizon: mixHex(sky.skyHorizon, weather.skyTint, weather.tint),
    sunIntensity: sky.sunIntensity * weather.sun,
  };
}
