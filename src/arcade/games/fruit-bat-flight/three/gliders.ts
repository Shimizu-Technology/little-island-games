/**
 * The four glider designs (spec: Gliders; p2.09, issue #193). Stars unlock them at today's counts
 * (0, 12, 30 and 60), and each saved outfit opens as one glider, in order: Island friend, Sun hat,
 * Ocean explorer, Starlight. A glider is unlocked and chosen exactly as its outfit is: the save keeps
 * the outfit's id, with no new field and no changed one. The Islander's own look never changes.
 *
 * Colours only, so the 3D glider (glider.ts) and the flat pictures (play/pictures.tsx) draw the same
 * glider. With Fruit Bat's ride (amendment 2, three/ride.ts) each design is a woven saddle for Tavi in the
 * same colours, under its saddle name (Pandanus Weave, Sunrise Weave, Reef Weave, Night Sky Weave), chosen
 * the same way from the same outfit. Type imports only: the pictures load this file, so it holds no 3D library, rules or saves
 * (tests/arcade-art-imports.test.ts).
 */
import type { OutfitId } from '../../../progress';
import type { GliderDesign } from './glider';

/** The woven pandanus leaf every Islander starts with (p2.03). */
const PANDANUS: GliderDesign = {
  id: 'island',
  name: 'Woven Pandanus Leaf',
  saddle: 'Pandanus Weave',
  weaveLight: '#A4E06A',
  weaveDeep: '#58B24B',
  underside: '#3D8A44',
  bandA: '#FF7A66',
  bandB: '#FFD978',
  edge: '#FFE9B4',
  midrib: '#E9C06E',
  strut: '#B97F3F',
  bar: '#D9A25A',
};

export const FLIGHT_GLIDERS: Readonly<Record<OutfitId, GliderDesign>> = {
  island: PANDANUS,
  sunhat: {
    id: 'sunhat',
    name: 'Sunrise Weave',
    saddle: 'Sunrise Weave',
    weaveLight: '#FFD978',
    weaveDeep: '#F3A73B',
    underside: '#C9772E',
    bandA: '#FF7A66',
    bandB: '#FFF3C4',
    edge: '#FFF1C9',
    midrib: '#E58A3A',
    strut: '#B97F3F',
    bar: '#D9A25A',
  },
  explorer: {
    id: 'explorer',
    name: 'Reef Wave',
    saddle: 'Reef Weave',
    weaveLight: '#7FDCD0',
    weaveDeep: '#2FA8A0',
    underside: '#1F7C80',
    bandA: '#FFB07A',
    bandB: '#E8FFF9',
    edge: '#E8FFF6',
    midrib: '#FFE9B4',
    strut: '#2D6E73',
    bar: '#E7C27A',
  },
  starlight: {
    id: 'starlight',
    name: 'Night Sky',
    saddle: 'Night Sky Weave',
    weaveLight: '#9F86D9',
    weaveDeep: '#5E4BA6',
    underside: '#3F3280',
    bandA: '#FFE07A',
    bandB: '#C9B8F2',
    edge: '#FFE9B4',
    midrib: '#FFD56A',
    strut: '#6B4F9E',
    bar: '#E2B95E',
  },
};

/** The glider the Islander flies for a saved outfit: the same choice, in the same order. */
export function flightGlider(outfit: OutfitId): GliderDesign {
  return FLIGHT_GLIDERS[outfit] ?? PANDANUS;
}
