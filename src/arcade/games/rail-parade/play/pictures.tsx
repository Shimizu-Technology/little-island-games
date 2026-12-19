/**
 * Rail Parade's pictures for the worlds that play the 3D parade (spec: Everything around the game).
 * Before and during a round they show the child's own Islander leading Rilla with a chick behind
 * her. The result card already shows the Islander, so beside them it shows Rilla and her chick.
 * Rilla wears the outfit chosen in the closet; the Islander keeps the child's own look. The drawing
 * follows the garden's Rilla (three/pieces.ts) and uses the garden's own colours.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { ACTOR_COLOURS as C, GARDEN_LOOKS, WEAR } from '../three/look';

const INK = '#2E211B';
/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** What Rilla wears on her head and neck, drawn over her: the same four outfits as in the garden. */
function RillaWear({ outfit }: { outfit: OutfitId }) {
  switch (outfit) {
    case 'island':
      // A little island flower tucked behind her eye.
      return <G>
        {[0, 1, 2, 3, 4].map(i => {
          const a = (i / 5) * Math.PI * 2;
          return <Circle key={i} cx={43 + Math.cos(a) * 4.2} cy={24 + Math.sin(a) * 4.2} r={3.6} fill={WEAR.flower} stroke={INK} strokeWidth={1.2} />;
        })}
        <Circle cx={43} cy={24} r={2.6} fill={WEAR.flowerMiddle} />
      </G>;
    case 'sunhat':
      return <G>
        <Ellipse cx={35} cy={23} rx={16} ry={3.8} fill={WEAR.brim} stroke={INK} strokeWidth={2} />
        <Path d="M26 22Q26 10 35 10Q44 10 44 22Z" fill={WEAR.straw} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M26.4 19H43.6" stroke={WEAR.band} strokeWidth={3} />
      </G>;
    case 'explorer':
      // A snorkel mask over her eye, its strap, and the snorkel.
      return <G>
        <Path d="M37 30Q44 28 46 36" fill="none" stroke={WEAR.frame} strokeWidth={2.6} strokeLinecap="round" />
        <Rect x={21} y={27} width={16} height={12} rx={5} fill={WEAR.glass} fillOpacity={0.6} stroke={WEAR.frame} strokeWidth={2.6} />
        <Path d="M24 30L28 29" stroke={C.eyeWhite} strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M46 38V14Q46 9 51 9" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <Path d="M46 38V14Q46 9 51 9" fill="none" stroke={WEAR.snorkel} strokeWidth={3.4} strokeLinecap="round" />
      </G>;
    case 'starlight':
      // A gold star on her crown and a lilac sash round her neck.
      return <G>
        <Path d="M25 45Q35 51 45 45" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
        <Path d="M25 45Q35 51 45 45" fill="none" stroke={WEAR.sash} strokeWidth={4.6} strokeLinecap="round" />
        <Path d={STAR} transform="translate(33 48) scale(.3)" fill={WEAR.star} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
        <Path d={STAR} transform="translate(35 14) scale(.5)" fill={WEAR.star} stroke={INK} strokeWidth={3.4} strokeLinejoin="round" />
      </G>;
  }
}

/**
 * Rilla the Guam rail from the side, facing left (toward whoever she follows), wearing `outfit`.
 * She is olive-brown on top with a rufous head and a barred belly, and has a long dark bill.
 * `cheer` lifts her wing in a happy flutter.
 */
export function RillaArt({ size = 100, outfit = 'island', cheer = false }: { size?: number; outfit?: OutfitId; cheer?: boolean }) {
  return <View testID={`rilla-art-${outfit}`} accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Ellipse cx={55} cy={92} rx={30} ry={4.5} fill={INK} opacity={0.16} />
      {/* Legs and toes. */}
      {[50, 62].map(x => <G key={x}>
        <Path d={`M${x} 72L${x - 2} 90M${x - 2} 90H${x - 9}`} fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={`M${x} 72L${x - 2} 90M${x - 2} 90H${x - 9}`} fill="none" stroke={C.railLeg} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </G>)}
      {/* Her short dark tail, cocked up. */}
      <Path d="M76 56L93 40Q96 50 84 64Z" fill={C.railBackDark} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      {/* Neck and plump body. */}
      <Path d="M28 40Q27 54 40 58L52 56Q44 44 42 34Z" fill={C.railHead} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <Ellipse cx={58} cy={60} rx={27} ry={17} fill={C.railBack} stroke={INK} strokeWidth={2.6} />
      {/* Pale underparts, barred black and white. */}
      <Path d="M36 64Q44 77 60 77Q74 77 80 68Q66 72 52 68Q42 66 36 64Z" fill={C.railBarLight} />
      {[[42, 67, 52, 71], [48, 72, 60, 75], [58, 74, 72, 73], [66, 70, 77, 68]].map(([x1, y1, x2, y2]) =>
        <Path key={x1} d={`M${x1} ${y1}L${x2} ${y2}`} stroke={C.railBarDark} strokeWidth={2.4} strokeLinecap="round" />)}
      {/* Her folded wing, white-barred; a flutter lifts it. */}
      <G transform={cheer ? 'rotate(-28 52 54)' : undefined}>
        <Ellipse cx={64} cy={56} rx={17} ry={10} fill={C.railBackDark} stroke={INK} strokeWidth={2.2} />
        {[56, 63, 70].map(x => <Path key={x} d={`M${x} 52L${x + 4} 60`} stroke={C.railBarLight} strokeWidth={2.2} strokeLinecap="round" />)}
      </G>
      {/* Her head, with a grey throat and brow. */}
      <Circle cx={34} cy={33} r={13} fill={C.railHead} stroke={INK} strokeWidth={2.4} />
      <Ellipse cx={31} cy={42} rx={7} ry={4.4} fill={C.railBrow} />
      <Path d="M23 28Q33 24 45 28" fill="none" stroke={C.railBrow} strokeWidth={3.4} strokeLinecap="round" />
      {/* Her long rail's bill. */}
      <Path d="M23 33L5 38L23 39Z" fill={C.railBill} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      {/* A big bright eye and a warm cheek. */}
      <Circle cx={29} cy={33} r={4.8} fill={C.eyeWhite} stroke={INK} strokeWidth={1.6} />
      <Circle cx={28} cy={33.6} r={2.8} fill={C.pupil} />
      <Circle cx={27} cy={32.2} r={1} fill={C.eyeWhite} />
      <Ellipse cx={37} cy={38} rx={3.6} ry={2.2} fill={C.cheek} opacity={0.8} />
      <RillaWear outfit={outfit} />
    </Svg>
  </View>;
}

/** One of Rilla's chicks from the side, facing left: a soft charcoal puffball with a cream bib. */
export function ChickArt({ size = 40 }: { size?: number }) {
  return <View testID="rail-chick-art" accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Ellipse cx={52} cy={92} rx={28} ry={5} fill={INK} opacity={0.16} />
      {[44, 58].map(x => <Path key={x} d={`M${x} 80V90H${x - 8}`} fill="none" stroke={C.chickBill} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
      <Ellipse cx={55} cy={64} rx={30} ry={24} fill={C.chick} stroke={INK} strokeWidth={3} />
      <Circle cx={38} cy={40} r={20} fill={C.chick} stroke={INK} strokeWidth={3} />
      <Ellipse cx={40} cy={22} rx={11} ry={5} fill={C.chickCrown} />
      <Ellipse cx={40} cy={62} rx={13} ry={10} fill={C.chickBib} />
      <Ellipse cx={64} cy={62} rx={14} ry={9} fill={C.chickCrown} />
      <Path d="M20 40L8 45L20 48Z" fill={C.chickBill} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={32} cy={37} r={6} fill={C.eyeWhite} />
      <Circle cx={31} cy={37.6} r={3.6} fill={C.pupil} />
      <Circle cx={30} cy={36} r={1.3} fill={C.eyeWhite} />
    </Svg>
  </View>;
}

/**
 * Rail Parade's pictures beside the child's Islander, in the spaces Crab Crossing gives Kiko.
 * With `alone` false the picture shows the Islander leading Rilla and a chick; with it true the
 * Islander already stands beside the picture (the result card), so it shows Rilla and her chick.
 * In the pair Rilla stands just behind the Islander's shoulder and is drawn over them, so the
 * Islander's hair or hat never hides her face or outfit. Everything stays inside the medallion's
 * ring with some room to spare, down to the Pause sheet's small picture.
 */
export function RailCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook();
  if (alone) {
    return <View testID="rail-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.66, top: size * 0.58 }}><ChickArt size={size * 0.32} /></View>
      <View style={{ position: 'absolute', left: 0, top: size * 0.14 }}><RillaArt size={size * 0.72} outfit={outfit} cheer={happy} /></View>
    </View>;
  }
  return <View testID="rail-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * 0.02, top: size * 0.1 }}>
      <Islander view="front" pose={happy ? 'cheer' : 'idle'} look={look} size={size * 0.74} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.66, top: size * 0.62 }}><ChickArt size={size * 0.22} /></View>
    <View style={{ position: 'absolute', left: size * 0.4, top: size * 0.3 }}><RillaArt size={size * 0.5} outfit={outfit} cheer={happy} /></View>
  </View>;
}

/** The chicks in the shelf picture, from the nearest to Rilla to the end of the line: where each stands and its size, as shares of the picture. */
const SHELF_CHICKS = [[0.66, 0.62, 0.22], [0.8, 0.68, 0.18]] as const;

/**
 * The shelf and Home icon once every mode plays the 3D parade (src/arcade/shelfArt.tsx): the child's own
 * Islander leading Rilla and her chicks along a garden path, all in the parade's own colours. A still
 * picture: nothing in it moves. Rilla wears no outfit here, since the shelf is the whole game's, not one
 * child's closet.
 */
export function RailShelfArt({ size }: { size: number }) {
  const look = useIslanderLook();
  const lawn = GARDEN_LOOKS.w1;
  return <View testID="rail-shelf-art" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
        <Ellipse cx={50} cy={86} rx={48} ry={12} fill={lawn.lawnLight} />
        <Path d="M4 88Q36 78 60 84T98 82" fill="none" stroke={C.tile} strokeWidth={7} strokeLinecap="round" />
        {lawn.flowers.slice(0, 3).map((colour, i) => <Circle key={colour} cx={14 + i * 34} cy={95 - (i % 2) * 3} r={2.6} fill={colour} stroke={INK} strokeWidth={0.8} />)}
      </Svg>
    </View>
    <View style={{ position: 'absolute', left: 0, top: size * 0.12 }}>
      <Islander view="front" pose="idle" look={look} size={size * 0.62} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.34, top: size * 0.36 }}><RillaArt size={size * 0.44} outfit="island" /></View>
    {SHELF_CHICKS.map(([left, top, share]) => <View key={left} style={{ position: 'absolute', left: size * left, top: size * top }}><ChickArt size={size * share} /></View>)}
  </View>;
}
