import type { Atmosphere } from '../../../../atmosphere/palette';
import type { BeachWorldId } from '../play/scenery';
import { SUNNY_SANDS, type BeachLook, type BeachSky } from './look';

/*
 * Worlds 2 to 6 of the 3D beach. Each keeps its name and id and has its own Guam beach: its sand, its water and
 * its light, under every Home sky. They draw Sunny Sands' own models in these colours, so nothing here adds a
 * draw call or a triangle. The sand stays pale in every world and the ball, paddles, drop-in ring and rails
 * never change colour, so play stays easy to see (tests/beach-worlds-3d.test.ts measures both).
 *
 * The sun always sits up and to the left, as the drawn ball's own sun shift expects (cues.ts).
 */

type Time = Atmosphere['timeOfDay'];
/** What a world paints for itself. Anything it leaves out, such as the palm trunks, is Sunny Sands' under that sky. */
type Own = Partial<BeachSky> & Pick<BeachSky, 'sand' | 'sandRipple' | 'sideSand' | 'wetSand' | 'shallows' | 'lagoon' | 'lagoonDeep' | 'hemiSky' | 'hemiGround' | 'sunColor' | 'sunPosition'>;

const look = (id: BeachWorldId, name: string, own: Record<Time, Own>): BeachLook => ({
  id,
  name,
  skies: {
    day: { ...SUNNY_SANDS.skies.day, background: own.day.lagoon, ...own.day },
    sunset: { ...SUNNY_SANDS.skies.sunset, background: own.sunset.lagoon, ...own.sunset },
    night: { ...SUNNY_SANDS.skies.night, background: own.night.lagoonDeep, ...own.night },
  },
});

/** Turtle Breeze: shell-white sand with a hint of green, a clear jade lagoon and fresh, airy light. */
export const TURTLE_BREEZE = look('w2', 'Turtle Breeze', {
  day: {
    sand: '#ECEFCB', sandRipple: '#D9DFB2', sideSand: '#E1E6BB', wetSand: '#BACDA0',
    shallows: '#92F2C6', lagoon: '#2FC796', lagoonDeep: '#12906C',
    frondLight: '#A6E06A', frond: '#6CC052', frondDeep: '#44983F',
    hemiSky: '#E4FFF2', hemiGround: '#AFC48C', hemiIntensity: 1.3, sunColor: '#FBFFE2', sunIntensity: 2.25, sunPosition: [-3, 10, -4],
  },
  sunset: {
    sand: '#E2E9BA', sandRipple: '#D0D8A0', sideSand: '#D7DFAA', wetSand: '#B0C08E',
    shallows: '#9EDDAE', lagoon: '#4FAE8C', lagoonDeep: '#2F7E70',
    hemiSky: '#FFF0CC', hemiGround: '#A7A070', sunColor: '#FFDFA0', sunIntensity: 2.25, sunPosition: [-7, 7, -5],
  },
  night: {
    sand: '#C2E0B8', sandRipple: '#AECFA4', sideSand: '#B6D5AC', wetSand: '#92B898',
    shallows: '#4FA893', lagoon: '#1F7468', lagoonDeep: '#12504C',
    hemiSky: '#B4EBDD', hemiGround: '#557A74', sunColor: '#D8FFF0', sunPosition: [-3, 10, -5],
  },
});

/** Sunset Splash: rose-pink sand and a violet lagoon in low, glowing light. */
export const SUNSET_SPLASH = look('w3', 'Sunset Splash', {
  day: {
    sand: '#F8C9CF', sandRipple: '#EAB3BE', sideSand: '#F0BDC6', wetSand: '#D199B4',
    foam: '#FFEFF8', shallows: '#C9A0E6', lagoon: '#8C66C8', lagoonDeep: '#5C42A0', glint: '#FFE0B4',
    hemiSky: '#F6E0FF', hemiGround: '#C48EA6', sunColor: '#FFDCC4', sunIntensity: 2.35, sunPosition: [-8, 8, -4],
  },
  sunset: {
    sand: '#FCC6D2', sandRipple: '#EEB0C0', sideSand: '#F4BACA', wetSand: '#CC92B0',
    foam: '#FFE4F0', shallows: '#B684CE', lagoon: '#7A4FAE', lagoonDeep: '#4C3488', glint: '#FFCF94',
    hemiSky: '#FFDCEC', hemiGround: '#B47C9C', hemiIntensity: 1.4, sunColor: '#FFCCB8', sunIntensity: 2.6, sunPosition: [-9, 7, -3],
  },
  night: {
    sand: '#E8C8E6', sandRipple: '#D5B4D6', sideSand: '#DCBCDC', wetSand: '#B496C4',
    foam: '#F2E2FF', shallows: '#7A5CB4', lagoon: '#4A3688', lagoonDeep: '#2F2464', glint: '#FFD9EE',
    hemiSky: '#D8C4FF', hemiGround: '#6C5688', hemiIntensity: 1.5, sunColor: '#F0DCFF', sunIntensity: 2.2, sunPosition: [-5, 9, -4],
  },
});

/** Sandbar Spin: golden straw sand and a pale sky-blue lagoon under a high noon sun. */
export const SANDBAR_SPIN = look('w4', 'Sandbar Spin', {
  day: {
    sand: '#F6DC86', sandRipple: '#E7C86A', sideSand: '#EED078', wetSand: '#CDB268',
    shallows: '#B2EEFA', lagoon: '#5CBCF0', lagoonDeep: '#2F8ACE',
    hemiSky: '#F0F8FF', hemiGround: '#C9A850', hemiIntensity: 1.1, sunColor: '#FFF6D0', sunIntensity: 2.55, sunPosition: [-2, 11, -3],
  },
  sunset: {
    sand: '#F2DE66', sandRipple: '#E0CA4E', sideSand: '#E8D35A', wetSand: '#C4AE50',
    shallows: '#B0D0F6', lagoon: '#6C9CE6', lagoonDeep: '#4670C0',
    hemiSky: '#FFE8B8', hemiGround: '#B08848', sunColor: '#FFD48C', sunIntensity: 2.4, sunPosition: [-6, 8, -4],
  },
  night: {
    sand: '#D9D2A2', sandRipple: '#C6BF8E', sideSand: '#CCC596', wetSand: '#A8A684',
    shallows: '#6AA6D6', lagoon: '#3A70B0', lagoonDeep: '#264C86',
    hemiSky: '#DCE0D8', hemiGround: '#6E6C5C', sunColor: '#FFF4CC', sunPosition: [-2, 11, -4],
  },
});

/** Monsoon Match: cool rain-washed lilac-grey sand and a slate lagoon under soft, cloudy light. */
export const MONSOON_MATCH = look('w5', 'Monsoon Match', {
  day: {
    sand: '#D2D0E0', sandRipple: '#BFBDD2', sideSand: '#C7C5D8', wetSand: '#A2A2BE',
    foam: '#EEF4F8', shallows: '#94B2C0', lagoon: '#58809A', lagoonDeep: '#3A5A74', glint: '#E4EEF6',
    frondLight: '#7CB070', frond: '#4F8C56', frondDeep: '#356A44',
    hemiSky: '#E2E8F8', hemiGround: '#9492AC', hemiIntensity: 1.9, sunColor: '#EEF0FF', sunIntensity: 1.6, sunPosition: [-4, 10, -6],
  },
  sunset: {
    sand: '#DACFDE', sandRipple: '#C7BBCE', sideSand: '#CFC4D4', wetSand: '#A99CB8',
    foam: '#F4EAF0', shallows: '#8C9CB4', lagoon: '#56688C', lagoonDeep: '#3A4868', glint: '#F2DCE0',
    frondLight: '#8AA468', frond: '#5C8452', frondDeep: '#3E6444',
    hemiSky: '#F0DCEA', hemiGround: '#8A7A92', hemiIntensity: 1.85, sunColor: '#FFDCD0', sunIntensity: 1.65, sunPosition: [-6, 8, -6],
  },
  night: {
    sand: '#AED6EE', sandRipple: '#9AC2DC', sideSand: '#A2CAE4', wetSand: '#82A8C4',
    foam: '#E4EEF6', shallows: '#7C8A90', lagoon: '#525E64', lagoonDeep: '#363F46',
    hemiSky: '#B0C4E8', hemiGround: '#56607C', hemiIntensity: 1.8, sunColor: '#CCDCF8', sunIntensity: 1.5, sunPosition: [-4, 10, -6],
  },
});

/** Starfish Finals: bright apricot sand against a deep royal-blue lagoon, in strong golden light. */
export const STARFISH_FINALS = look('w6', 'Starfish Finals', {
  day: {
    sand: '#FFC07E', sandRipple: '#F2AA64', sideSand: '#F8B470', wetSand: '#D88C56',
    foam: '#FFF6E4', shallows: '#4F9AD8', lagoon: '#1F5CB0', lagoonDeep: '#143C84', glint: '#FFE9A8',
    hemiSky: '#FFF0D8', hemiGround: '#D08C54', hemiIntensity: 1.2, sunColor: '#FFE8B8', sunIntensity: 2.65, sunPosition: [-5, 9, -6],
  },
  sunset: {
    sand: '#FFC274', sandRipple: '#F0A450', sideSand: '#F6AE5A', wetSand: '#D0864A',
    foam: '#FFEBD2', shallows: '#4C80BE', lagoon: '#274A94', lagoonDeep: '#1A306C', glint: '#FFD88A',
    hemiSky: '#FFE6C0', hemiGround: '#B87048', hemiIntensity: 1.45, sunColor: '#FFDC98', sunIntensity: 2.75, sunPosition: [-8, 7, -6],
  },
  night: {
    sand: '#F0C69E', sandRipple: '#DEB28A', sideSand: '#E4BA92', wetSand: '#BC947C',
    foam: '#FFEEDC', shallows: '#3E5CD0', lagoon: '#2438A4', lagoonDeep: '#182470', glint: '#FFE7A8',
    hemiSky: '#EED6C8', hemiGround: '#7A5C62', sunColor: '#FFE8C8', sunIntensity: 2.2, sunPosition: [-4, 10, -6],
  },
});

const LOOKS: Record<BeachWorldId, BeachLook> = {
  w1: SUNNY_SANDS,
  w2: TURTLE_BREEZE,
  w3: SUNSET_SPLASH,
  w4: SANDBAR_SPIN,
  w5: MONSOON_MATCH,
  w6: STARFISH_FINALS,
};

/** A world's beach look. Each is built once and shared. */
export const beachLookOf = (world: BeachWorldId): BeachLook => LOOKS[world] ?? SUNNY_SANDS;
