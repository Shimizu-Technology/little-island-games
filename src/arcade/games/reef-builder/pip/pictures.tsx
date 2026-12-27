/**
 * Pip's pictures (spec *Your Islander and Pip*, **Pictures**, and the closet, R15). Pip the reef fish swims beside the
 * child's Islander and wears the star outfit chosen in the "Dress Pip" closet; the outfit never changes the Islander,
 * who keeps the child's own look. Pip is drawn side on and facing left, toward the Islander, as the 3D Pip swims along
 * the reef's far rim, in the 3D model's own colours (three/pip.ts; tests/reef-pip-pictures.test.tsx checks they match).
 *
 * There are two pictures. The level card, map and Pause sheet of a 3D level show the Islander with Pip beside them
 * ("pair"). The closet, and the result card of a 3D level, where the shared Islander already stands, show Pip alone
 * ("alone"), cheering on a cleared round, so no screen ever shows two Islanders.
 *
 * This module is drawing code only: no lagoon, engine, save or sound (tests/arcade-art-imports.test.ts guards this).
 * The shelf card, the Home icon and the "reef-fish" and "rainbow-fish" stickers keep their illustrated pictures.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';

/** The ink that outlines Pip: Little Island's warm dark brown. */
const INK = '#3D2B24';

/** Pip's own colours, the same values as the 3D model's PIP_COLOURS. */
export const PIP_PAINT = {
  body: '#F0C36A',
  band: '#FFE2A0',
  tail: '#DA7C61',
  fin: '#D89843',
  eye: '#FFF9E8',
  pupil: '#234846',
  shine: '#FFFFFF',
  cheek: '#E6986B',
  mouth: '#8D5D37',
} as const;

/** The outfits' colours, the same values as the 3D model's PIP_OUTFIT_COLOURS. */
export const PIP_WEAR = {
  straw: '#F1CF76', brim: '#D4A046', ribbon: '#CF785D',
  lens: '#C9F2EC', maskRim: '#294D58', snorkel: '#E18F55',
  star: '#FFE49A', starEdge: '#996B30', crown: '#F0C36A',
} as const;

/** The sand Pip swims over and the bubbles Pip blows. */
const SAND = '#B5D8CE';
const BUBBLE = '#83BDB4';

/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** The sun hat's crown, open at the brim. */
const HAT_CROWN = 'M27 32.5Q27 17 38 17Q49 17 49 32.5Z';

/**
 * What Pip wears, on the head, which is at the left of the body. The sun hat and the starlight crown sit on top of
 * the head, in front of the back fin; the explorer's mask goes over the eye, so it is drawn last (`overEye`).
 */
function Wear({ outfit, overEye }: { outfit: OutfitId; overEye: boolean }) {
  const o = PIP_WEAR;
  if (outfit === 'sunhat' && !overEye) {
    // A wide straw sun hat with a coral ribbon, tipped forward a little.
    return <G transform="rotate(-8 38 32)">
      <Ellipse cx={38} cy={33} rx={21} ry={4.6} fill={o.brim} stroke={INK} strokeWidth={2} />
      <Path d={HAT_CROWN} fill={o.straw} />
      {/* The ribbon fills the crown from side to side, and the crown's outline is drawn again over its ends. */}
      <Path d="M27.05 30.5L27.48 26.7H48.52L48.95 30.5Z" fill={o.ribbon} />
      <Path d={HAT_CROWN} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    </G>;
  }
  if (outfit === 'starlight' && !overEye) {
    // A gold crown band with three stars standing on it.
    return <G>
      <Path d={STAR} transform="translate(30 31) scale(.54)" fill={o.star} stroke={o.starEdge} strokeWidth={3.2} strokeLinejoin="round" />
      <Path d={STAR} transform="translate(41.5 25) scale(.7)" fill={o.star} stroke={o.starEdge} strokeWidth={2.6} strokeLinejoin="round" />
      <Path d={STAR} transform="translate(53 27) scale(.5)" fill={o.star} stroke={o.starEdge} strokeWidth={3.4} strokeLinejoin="round" />
      <Path d="M29 39.5Q38 30.5 52 31.5L52.5 35.5Q39 34.5 30.5 42.5Z" fill={o.crown} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
    </G>;
  }
  if (outfit === 'explorer' && overEye) {
    // A snorkel mask over the eye, its strap running back over the top of the head (it ends at the outline, where it
    // passes out of sight), and an orange snorkel up the side of the head.
    return <G>
      <Path d="M42.5 46Q48 40 54 34" fill="none" stroke={o.maskRim} strokeWidth={2.8} strokeLinecap="butt" />
      <Path d="M45 50V29Q45 25 49 25" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
      <Path d="M45 50V29Q45 25 49 25" fill="none" stroke={o.snorkel} strokeWidth={4} strokeLinecap="round" />
      <Ellipse cx={32.5} cy={49} rx={10.5} ry={8.8} fill={o.lens} fillOpacity={0.5} stroke={o.maskRim} strokeWidth={3} />
      <Path d="M26.5 45.5Q28.5 43 31.5 42.6" fill="none" stroke={PIP_PAINT.shine} strokeWidth={1.8} strokeLinecap="round" />
    </G>;
  }
  return null;
}

/**
 * Pip side on and facing left in a 100 by 100 box: a round golden body with two pale bands, a coral tail, orange fins,
 * a big friendly eye with a blush and a smile, and the outfit's wear. `cheer` tips Pip's nose up and closes the eye in
 * a smile.
 */
export function PipArt({ size = 100, outfit = 'island', cheer = false }: { size?: number; outfit?: OutfitId; cheer?: boolean }) {
  const c = PIP_PAINT;
  return <View testID={`reef-pip-art-${outfit}`} accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <G transform={cheer ? 'rotate(10 52 54)' : undefined}>
        {/* The tail and the fins sit behind the body. */}
        <Path d="M74 54Q82 44 92 34Q97 37 95 46Q93 54 95 62Q97 71 92 74Q82 64 74 54Z" fill={c.tail} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
        <Path d="M88 42Q86 54 88 66" fill="none" stroke={c.band} strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />
        <Path d="M38 38Q46 24 64 30Q62 36 60 40Z" fill={c.fin} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M46 72Q54 84 64 78Q60 74 58 70Z" fill={c.fin} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Ellipse cx={50} cy={54} rx={30} ry={21.5} fill={c.body} stroke={INK} strokeWidth={2.4} />
        {/* Two pale bands round the back of the body, the front one wider. */}
        <Path d="M57 33.8Q52.5 54 57 74.2Q62.5 75 64 73.4Q60 54 64 34.6Q61 33.4 57 33.8Z" fill={c.band} />
        <Path d="M70.5 38.6Q67.5 54 70.5 69.4Q74.2 67.6 75.8 64.6Q73.2 54 75.8 43.4Q74 40.2 70.5 38.6Z" fill={c.band} />
        <Ellipse cx={50} cy={54} rx={30} ry={21.5} fill="none" stroke={INK} strokeWidth={2.4} />
        {/* The side fin on the flank. */}
        <Path d="M45 59L58 52.5Q61.5 59 58 65.5Z" fill={c.fin} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        <Path d="M46.5 59L58.5 56M46.5 59L58.5 62" fill="none" stroke={INK} strokeWidth={1.1} strokeLinecap="round" opacity={0.55} />
        <Wear outfit={outfit} overEye={false} />
        {cheer
          ? <Path d="M26 50Q31.5 43.5 37 50" fill="none" stroke={c.pupil} strokeWidth={2.6} strokeLinecap="round" />
          : <G>
            <Circle cx={31.5} cy={49} r={7} fill={c.eye} stroke={INK} strokeWidth={1.6} />
            <Circle cx={30.2} cy={49.6} r={4} fill={c.pupil} />
            <Circle cx={29} cy={47.8} r={1.5} fill={c.shine} />
          </G>}
        <Ellipse cx={34.5} cy={61} rx={4.4} ry={2.6} fill={c.cheek} />
        <Path d="M23.5 56.5Q26.5 60 30 58" fill="none" stroke={c.mouth} strokeWidth={2.2} strokeLinecap="round" />
        <Wear outfit={outfit} overEye />
      </G>
    </Svg>
  </View>;
}

/** Two bubbles rising from Pip's mouth, in a box `size` across; three on a cheer. */
function Bubbles({ size, cheer }: { size: number; cheer: boolean }) {
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <Circle cx={11} cy={46} r={4.4} fill="none" stroke={BUBBLE} strokeWidth={2.2} />
    <Circle cx={15.5} cy={32} r={2.8} fill="none" stroke={BUBBLE} strokeWidth={2} />
    {cheer && <Circle cx={10} cy={21} r={2.2} fill="none" stroke={BUBBLE} strokeWidth={1.8} />}
  </Svg>;
}

/** Pip swimming over a patch of sand, with bubbles, in a box `size` across. */
function PipSwimming({ size, outfit, cheer }: { size: number; outfit: OutfitId; cheer: boolean }) {
  return <View testID="reef-pip-swim" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
        <Ellipse cx={54} cy={92} rx={30} ry={4.5} fill={SAND} />
      </Svg>
    </View>
    <View style={{ position: 'absolute', left: 0, top: 0 }}><Bubbles size={size} cheer={cheer} /></View>
    <View style={{ position: 'absolute', left: size * 0.04, top: size * 0.06 }}><PipArt size={size * 0.94} outfit={outfit} cheer={cheer} /></View>
  </View>;
}

/**
 * Reef Builder's pictures in the spaces Crab Crossing gives Kiko. With `alone` false the picture shows the child's
 * Islander with Pip swimming beside them, facing them (level card, map and Pause sheet of a 3D level). With `alone`
 * true Pip is by itself: in the closet, and on a 3D level's result card, where the shared Islander already stands, so
 * a result never shows two Islanders. `happy` makes Pip (and the Islander in the pair) cheer.
 */
export function ReefCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook();
  if (alone) {
    return <View testID="reef-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.04, top: size * 0.06 }}><PipSwimming size={size * 0.9} outfit={outfit} cheer={happy} /></View>
    </View>;
  }
  return <View testID="reef-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * 0.02, top: size * 0.04 }}>
      <Islander view="front" pose={happy ? 'cheer' : 'idle'} look={look} size={size * 0.86} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.43, top: size * 0.37 }}><PipSwimming size={size * 0.56} outfit={outfit} cheer={happy} /></View>
  </View>;
}
