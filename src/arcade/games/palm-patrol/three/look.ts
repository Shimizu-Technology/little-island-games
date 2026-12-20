import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';

/**
 * Coconut Cove, the grove's own look: one sunlit beach under every Home sky and weather.
 * Every colour is a `#RRGGBB` hex string (three's CSS colour-name table is stripped).
 *
 * Beetles, husks and shields keep one set of colours everywhere so a child learns them once;
 * the sand, sea and light change with the sky, and `tests/palm-grove-scene.test.ts` checks that
 * the actors stay high-contrast against the lit sand under every sky and weather.
 */
export type GroveSky = {
  /** Fallback clear colour; the scenery covers the whole screen, so it never shows in normal play. */
  readonly background: string;
  /** Dry sand, a second sand tone for soft ripples, and the shaded floor under the canopy. */
  readonly sand: string;
  readonly sandRipple: string;
  readonly groveFloor: string;
  /** Wet sand at the shoreline, foam, shallow and deep sea, sunlit glints. */
  readonly wetSand: string;
  readonly foam: string;
  readonly shallows: string;
  readonly sea: string;
  readonly seaDeep: string;
  readonly glint: string;
  /** Palm trunks, rings, and the canopy fronds (three tones). */
  readonly trunk: string;
  readonly trunkRing: string;
  readonly frondLight: string;
  readonly frond: string;
  readonly frondDeep: string;
  readonly coconut: string;
  /** The planted defense-line strip of young palms. */
  readonly sprout: string;
  readonly plantedStrip: string;
  /** Opacity of the drifting high cloud and leaf shadows on the sand. */
  readonly driftShadow: number;
  /** Lights: sky/ground hemisphere, ambient, and the sun (or moon). */
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
};

/** Colours that never change with the sky. */
export const GROVE_ACTORS = {
  /** Standard rhinoceros beetle: a friendly chestnut shell, cocoa horn and legs. */
  beetleShell: '#5A2E1C',
  beetleShellLight: '#7A4428',
  beetleBelly: '#3B2016',
  beetleHorn: '#2E1A12',
  beetleWing: '#E9D9B8',
  eyeWhite: '#FFFDF8',
  eyePupil: '#1A100C',
  cheek: '#F29A86',
  /** Armored beetle: glossy emerald plates with pale gold ridges. */
  armorShell: '#0F5A3C',
  armorPlate: '#1C7A52',
  armorRidge: '#E8C873',
  /** Crown Beetle: deep plum shell under a spinning gold crown. */
  crownShell: '#4A1E5C',
  crownShellLight: '#6A2F80',
  crownGold: '#F5C542',
  crownGoldDeep: '#C9921F',
  crownGem: '#E8505B',
  /** Woven coconut-net husk. */
  huskShell: '#6B4325',
  huskWeave: '#FFF0C8',
  /**
   * Woven palm-frond leaf shields, fresh to worn, bound with brown coir cord, and the empty slot's
   * stakes. Every shield tone keeps at least 3:1 against the lit sand under every sky and weather
   * (seen from 70°, the cord along the top is a third of a fresh shield), so wear shows by hue:
   * fresh greens, then olive, then dried gold-brown, along with the chewed cells.
   */
  shieldDeep: '#1A5E2A',
  shieldMid: '#56661E',
  shieldLight: '#2C7024',
  shieldWorn: '#7A6228',
  shieldBinding: '#5E3F22',
  slotStake: '#7A5434',
  slotRope: '#D8B675',
  /** Power-up bubbles: golden coconut (Twin Toss) and emerald frond (Leaf Repair). */
  bubble: '#DFF8FF',
  bubbleRim: '#FFFFFF',
  /** The bubble's outline: at least 3:1 on the lit sand of every world under every sky and weather. */
  bubbleEdge: '#08434F',
  goldenCoconut: '#F2B632',
  goldenCoconutDeep: '#C98A12',
  goldenShine: '#FFF4C2',
  emeraldFrond: '#0B6B38',
  emeraldFrondLight: '#15803F',
  emeraldMidrib: '#F4F0C8',
  /** Glows: breeze shield (teal), swoop warning (warm amber), dive telegraph rim (gold). */
  breeze: '#4FE3D2',
  breezeCore: '#B9FFF6',
  swoop: '#FFB347',
  telegraphRim: '#FFD34D',
  /**
   * Hits and catches: an armored beetle after its first hit turns cracked warm gold with dark cracks; a netted
   * beetle wears a cream woven net; armor pips are gold on a dark pill; sparkles are stars, leaves, net
   * confetti and palm blossoms.
   */
  crackedShell: '#C98A2A',
  crackedPlate: '#E8B04A',
  crackedLine: '#4A2A12',
  netCord: '#FFF3D2',
  netKnot: '#E0C48A',
  pipBack: '#1E2B30',
  pipOn: '#FFD34D',
  pipOff: '#6E7C80',
  sparkStar: '#FFE98A',
  sparkWhite: '#FFFFFF',
  sparkLeaf: '#3FBF5A',
  confettiGold: '#F5C542',
  confettiNet: '#FFF0C8',
  blossomPetal: '#FF8FB1',
  blossomHeart: '#FFE16B',
  /** Number Grove badges (drawn over the beetles): cream disc, dark rim and dark digits. */
  badge: '#FFF8E6',
  badgeRim: '#2A1A14',
  badgeDigit: '#2A1A14',
} as const;

/** The arcade world a grove look belongs to: Coconut Cove is `w1`, the other five live in worlds.ts. */
export type GroveWorldId = 'w1' | 'w2' | 'w3' | 'w4' | 'w5' | 'w6';

export type GroveLook = {
  readonly id: GroveWorldId;
  readonly name: string;
  readonly skies: Record<Atmosphere['timeOfDay'], GroveSky>;
};

export const COCONUT_COVE: GroveLook = {
  id: 'w1',
  name: 'Coconut Cove',
  skies: {
    day: {
      background: '#6FD3DA',
      sand: '#F8E3AE',
      sandRipple: '#EFD497',
      groveFloor: '#C9B47A',
      wetSand: '#E2C083',
      foam: '#FFFBEE',
      shallows: '#62E0D6',
      sea: '#22B7C8',
      seaDeep: '#1690B0',
      glint: '#FFFFFF',
      trunk: '#A97A4E',
      trunkRing: '#7E5634',
      frondLight: '#8FD45A',
      frond: '#5DB147',
      frondDeep: '#3B8A3A',
      coconut: '#7A5A2E',
      sprout: '#5DB147',
      plantedStrip: '#D9BE86',
      driftShadow: 0.12,
      hemiSky: '#EAF6FF',
      hemiGround: '#C8A36F',
      hemiIntensity: 1.2,
      ambientIntensity: 0.14,
      sunColor: '#FFEBCB',
      sunIntensity: 2.5,
      sunPosition: [-7, 9, 3],
    },
    sunset: {
      background: '#F4B08A',
      sand: '#F6D2A2',
      sandRipple: '#ECC08C',
      groveFloor: '#BE9468',
      wetSand: '#DDAA7C',
      foam: '#FFF1E2',
      shallows: '#74CFC8',
      sea: '#3A9CB6',
      seaDeep: '#2F739A',
      glint: '#FFE3B8',
      trunk: '#9C6D46',
      trunkRing: '#6E4A2E',
      frondLight: '#A2C85A',
      frond: '#6FA347',
      frondDeep: '#477C3A',
      coconut: '#734F2A',
      sprout: '#6FA347',
      plantedStrip: '#D3AE80',
      driftShadow: 0.13,
      hemiSky: '#FFE1C8',
      hemiGround: '#B98762',
      hemiIntensity: 1.15,
      ambientIntensity: 0.16,
      sunColor: '#FFC98F',
      sunIntensity: 2.35,
      sunPosition: [-9, 5, 2],
    },
    night: {
      background: '#1F2C4A',
      sand: '#C8C6D6',
      sandRipple: '#B8B6C9',
      groveFloor: '#7E8296',
      wetSand: '#A5A6BE',
      foam: '#E6EEFF',
      shallows: '#3F86A8',
      sea: '#1F5A86',
      seaDeep: '#173F66',
      glint: '#DCE8FF',
      trunk: '#8A7466',
      trunkRing: '#5E4C44',
      frondLight: '#7FA88A',
      frond: '#5A8A6E',
      frondDeep: '#3D6652',
      coconut: '#5E4A3A',
      sprout: '#5A8A6E',
      plantedStrip: '#A7A2B4',
      driftShadow: 0.1,
      hemiSky: '#AFC6F2',
      hemiGround: '#5A6286',
      hemiIntensity: 1.35,
      ambientIntensity: 0.22,
      sunColor: '#D5E2FF',
      sunIntensity: 2.0,
      sunPosition: [5, 9, 3],
    },
  },
};

/** What the weather does to the light: rain and snow soften the sun, so the hemisphere fills in. */
const WEATHER_LIGHT: Record<Atmosphere['weather'], { sun: number; hemi: number }> = {
  clear: { sun: 1, hemi: 1 },
  leaves: { sun: 1, hemi: 1 },
  fireflies: { sun: 1, hemi: 1 },
  rain: { sun: 0.7, hemi: 1.12 },
  snow: { sun: 0.82, hemi: 1.08 },
};

/** Weather particle colours (hex), drawn as small pieces drifting high above the sand. */
export const WEATHER_COLOURS: Record<Exclude<Atmosphere['weather'], 'clear'>, readonly string[]> = {
  leaves: ['#7DBF4E', '#E0A43C', '#5DA347'],
  rain: ['#D7ECFA'],
  snow: ['#FFFFFF'],
  fireflies: ['#FFF27A'],
};

/** The Rain Garden's own rain: warmer and deeper than the Home's, so a few drops show on its pale sand. */
export const GARDEN_RAIN = '#7CAFC0';

export type ResolvedGroveLook = GroveLook & {
  readonly atmosphere: Atmosphere;
  readonly sky: GroveSky;
  /** The sky's light with the weather applied. */
  readonly light: { readonly sunIntensity: number; readonly hemiIntensity: number };
};

export function resolveGroveLook(atmosphere: Atmosphere = defaultAtmosphere, look: GroveLook = COCONUT_COVE): ResolvedGroveLook {
  const sky = look.skies[atmosphere.timeOfDay] ?? look.skies.day;
  const w = WEATHER_LIGHT[atmosphere.weather] ?? WEATHER_LIGHT.clear;
  return { ...look, atmosphere, sky, light: { sunIntensity: sky.sunIntensity * w.sun, hemiIntensity: sky.hemiIntensity * w.hemi } };
}
