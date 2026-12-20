import type { Atmosphere } from '../../../../atmosphere/palette';
import { palmWorlds } from '../../../registry';
import { COCONUT_COVE, type GroveLook, type GroveSky, type GroveWorldId } from './look';

/**
 * The palettes of Worlds 2 to 6 (spec: "What makes each world different"), each its own Guam beach in
 * its own light, so a child can tell all six worlds apart at a glance. Coconut Cove (World 1) keeps
 * its look in look.ts. Every colour is a `#RRGGBB` hex string.
 *
 * Each world gives its sunlit day by hand. Its sunset and night are worked out from that day the
 * same way for every world, so a Home sky changes every world alike and each one keeps its own hue:
 * the actors stay high-contrast on every world's lit sand, which `tests/patrol-worlds-3d.test.ts`
 * measures under every Home sky and weather.
 */

/** The lights a sky shares with Coconut Cove's at sunset and at night (worlds keep their own day light). */
type SkyLight = Pick<GroveSky, 'hemiSky' | 'hemiGround' | 'hemiIntensity' | 'ambientIntensity' | 'sunColor' | 'sunIntensity' | 'sunPosition' | 'driftShadow'>;

/** Breezy Palms: a windy morning on pale coral sand, a bright cyan lagoon and sunny lime fronds. */
const BREEZY_DAY: GroveSky = {
  background: '#8FDCF0',
  sand: '#FDF7E6',
  sandRipple: '#EFE4C4',
  groveFloor: '#D5C894',
  wetSand: '#E3D2A2',
  foam: '#FFFFFF',
  shallows: '#7BEFE6',
  sea: '#2FC6E0',
  seaDeep: '#1A86C8',
  glint: '#FFFFFF',
  trunk: '#B88B5C',
  trunkRing: '#8C643D',
  frondLight: '#B5E35A',
  frond: '#7CC447',
  frondDeep: '#4E9A3C',
  coconut: '#8A6A34',
  sprout: '#7CC447',
  plantedStrip: '#E2D2A0',
  driftShadow: 0.1,
  hemiSky: '#F0FAFF',
  hemiGround: '#CDB27A',
  hemiIntensity: 1.22,
  ambientIntensity: 0.14,
  sunColor: '#FFF2D8',
  sunIntensity: 2.45,
  sunPosition: [-6, 9, 4],
};

/** Moonlit Grove: a silver beach under a big moon, an indigo sea and cool blue-green fronds. */
const MOONLIT_DAY: GroveSky = {
  background: '#3A4B7A',
  sand: '#E8E6F2',
  sandRipple: '#D6D3E6',
  groveFloor: '#9C9DBA',
  wetSand: '#C4C3DA',
  foam: '#EEF3FF',
  shallows: '#5C9FC4',
  sea: '#2C5E96',
  seaDeep: '#1E3F72',
  glint: '#E6EEFF',
  trunk: '#8E7A72',
  trunkRing: '#64534D',
  frondLight: '#82C6A6',
  frond: '#4E9A80',
  frondDeep: '#2F6E5E',
  coconut: '#5E4A3A',
  sprout: '#4E9A80',
  plantedStrip: '#C2BED6',
  driftShadow: 0.1,
  hemiSky: '#DCE6FF',
  hemiGround: '#8A8FB4',
  hemiIntensity: 1.3,
  ambientIntensity: 0.18,
  sunColor: '#E6EDFF',
  sunIntensity: 2.25,
  sunPosition: [5, 9, 3],
};

/** Breadfruit Ridge: warm clay-tinted sand under the ridge's red earth, a teal sea and deep broad-leaf greens. */
const RIDGE_DAY: GroveSky = {
  background: '#7CC9B5',
  sand: '#FBD9A6',
  sandRipple: '#EFC08C',
  groveFloor: '#B4583A',
  wetSand: '#D89A6C',
  foam: '#FFF6E6',
  shallows: '#58D0B8',
  sea: '#1FA39A',
  seaDeep: '#167A80',
  glint: '#FFF8E0',
  trunk: '#8E6440',
  trunkRing: '#684428',
  frondLight: '#7CC24E',
  frond: '#4E9A36',
  frondDeep: '#2F7430',
  coconut: '#6E4C26',
  sprout: '#4E9A36',
  plantedStrip: '#D99E72',
  driftShadow: 0.12,
  hemiSky: '#EEF6EA',
  hemiGround: '#B88A5C',
  hemiIntensity: 1.2,
  ambientIntensity: 0.14,
  sunColor: '#FFE8C0',
  sunIntensity: 2.5,
  sunPosition: [-8, 9, 2],
};

/** Rain Garden: damp pale sand under soft grey light, a jade sea and lush emerald leaves. */
const RAIN_DAY: GroveSky = {
  background: '#9DB8B4',
  sand: '#ECE9D6',
  sandRipple: '#DCD8BE',
  groveFloor: '#9DAA86',
  wetSand: '#C9C3A2',
  foam: '#F4FAF6',
  shallows: '#8FC8B0',
  sea: '#5E9A84',
  seaDeep: '#3E7462',
  glint: '#EAF8F4',
  trunk: '#8A7A5C',
  trunkRing: '#625640',
  frondLight: '#7AD08E',
  frond: '#38AC6A',
  frondDeep: '#1F8450',
  coconut: '#6A5A36',
  sprout: '#38AC6A',
  plantedStrip: '#CFCAAC',
  driftShadow: 0.13,
  hemiSky: '#EAF2F0',
  hemiGround: '#A0A886',
  hemiIntensity: 1.38,
  ambientIntensity: 0.18,
  sunColor: '#F4F6EE',
  sunIntensity: 2.05,
  sunPosition: [-5, 9, 4],
};

/** Sunrise Palms: peach dawn sand, a rose-gold sea and golden-olive fronds in the first light. */
const SUNRISE_DAY: GroveSky = {
  background: '#F7B79A',
  sand: '#FCE2CF',
  sandRipple: '#F2CFB6',
  groveFloor: '#C9998A',
  wetSand: '#E6B9A0',
  foam: '#FFF2EA',
  shallows: '#8FD0D8',
  sea: '#5E9CC8',
  seaDeep: '#4C6FA8',
  glint: '#FFE2B0',
  trunk: '#A07450',
  trunkRing: '#75502F',
  frondLight: '#B8CC5A',
  frond: '#80A848',
  frondDeep: '#557E3A',
  coconut: '#7A5430',
  sprout: '#80A848',
  plantedStrip: '#E8C2A8',
  driftShadow: 0.11,
  hemiSky: '#FFEDE0',
  hemiGround: '#C69A84',
  hemiIntensity: 1.18,
  ambientIntensity: 0.15,
  sunColor: '#FFD9B0',
  sunIntensity: 2.45,
  sunPosition: [-9, 6, 3],
};

/** Each later world's day, by world id. */
const DAYS: Record<Exclude<GroveWorldId, 'w1'>, GroveSky> = { w2: BREEZY_DAY, w3: MOONLIT_DAY, w4: RIDGE_DAY, w5: RAIN_DAY, w6: SUNRISE_DAY };

/** How a Home sky turns a world's day: the tint mixed in, how much of it, and how much light is left. */
const SKY_TURN = {
  sunset: { tint: '#FFA36E', share: 0.16, keep: 0.97, background: '#F4B08A' },
  night: { tint: '#A3AAD8', share: 0.45, keep: 0.98, background: '#1F2C4A' },
} as const;

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase();
/** `a` mixed `share` of the way toward `b`, then scaled by `keep`, as a `#RRGGBB` string. */
export function mixHex(a: string, b: string, share: number, keep = 1): string {
  let out = '#';
  for (let i = 0; i < 3; i++) out += toHex((channel(a, i) * (1 - share) + channel(b, i) * share) * keep);
  return out;
}

/** A world's sunset or night, worked out from its day, lit by Coconut Cove's sunset or night lamps. */
export function turnedSky(day: GroveSky, time: 'sunset' | 'night'): GroveSky {
  const turn = SKY_TURN[time], cove = COCONUT_COVE.skies[time];
  const light: SkyLight = {
    hemiSky: cove.hemiSky,
    hemiGround: cove.hemiGround,
    hemiIntensity: cove.hemiIntensity,
    ambientIntensity: cove.ambientIntensity,
    sunColor: cove.sunColor,
    sunIntensity: cove.sunIntensity,
    sunPosition: cove.sunPosition,
    driftShadow: cove.driftShadow,
  };
  // Every colour painted on the scenery takes the sky's tint; the lamps and the clear colour are set on their own.
  const painted: Record<string, string> = {};
  for (const [k, v] of Object.entries(day)) if (typeof v === 'string' && !(k in light) && k !== 'background') painted[k] = mixHex(v, turn.tint, turn.share, turn.keep);
  return { ...day, ...painted, ...light, background: mixHex(day.background, turn.background, 0.6) };
}

const LOOKS = new Map<GroveWorldId, GroveLook>();
/** The look of a world's grove: Coconut Cove for World 1, and each later world's own palette. Built once, then kept. */
export function groveLookOf(world: GroveWorldId): GroveLook {
  if (world === 'w1') return COCONUT_COVE;
  let look = LOOKS.get(world);
  if (!look) {
    const day = DAYS[world];
    // The world's own name, as the level map shows it.
    const name = palmWorlds.find(w => w.id === world)?.name ?? world;
    look = { id: world, name, skies: { day, sunset: turnedSky(day, 'sunset'), night: turnedSky(day, 'night') } satisfies Record<Atmosphere['timeOfDay'], GroveSky> };
    LOOKS.set(world, look);
  }
  return look;
}

/** The six grove worlds in the order they come, Coconut Cove first: Endless cycles through them in this order. */
export const GROVE_WORLDS: readonly GroveWorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
