/**
 * Poko's pictures for the worlds that play the 3D canoe hold (spec: "Star unlocks dress Poko and Poko's
 * 2D art"). Poko the cargo captain perches beside the child's Islander and wears the star outfit chosen
 * in the closet; the outfit never changes the Islander, who keeps the child's own look (the family's
 * answer to Q2). Poko is drawn front on, as the 3D Poko faces the harbor camera, in the 3D model's own
 * colours (three/poko.ts; tests/cargo-poko-pictures.test.tsx checks they match).
 *
 * There are three pictures. The closet shows Poko alone on a dock piling in each outfit. The level card,
 * map and Pause sheet show the Islander with Poko on the piling beside them. The result card, where the
 * shared Islander already stands, shows Poko alone again, cheering on a cleared round.
 *
 * This module is drawing code only: no harbor, engine, save or sound (tests/arcade-art-imports.test.ts
 * guards this). The shelf card and the moon canoe sticker keep today's illustrated picture.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';

/** The ink that outlines Poko, the same deep blue as the painted captain's. */
const INK = '#304553';

/** Poko's own colours, the same values as the 3D model's POKO_COLOURS. */
export const POKO_PAINT = {
  body: '#FBF1CF',
  head: '#FFF5DA',
  wing: '#C4D6CF',
  wingTip: '#9FB8B0',
  beak: '#E8B35C',
  beakHook: '#BF7A40',
  feet: '#DFA751',
  eye: '#FFFFFF',
  pupil: '#304553',
  cheek: '#E8AC87',
  trim: '#F4BE68',
} as const;

/** The captain's coat in each outfit, the same values as the 3D model's POKO_COATS. */
export const POKO_COAT: Readonly<Record<OutfitId, string>> = { island: '#327A82', sunhat: '#327A82', explorer: '#899C67', starlight: '#635E9A' };

/** The hats' colours, the same values as the 3D model's own hats. */
const HAT = {
  navy: '#29475A', visor: '#304553', gold: '#F0C36A',
  straw: '#F6D786', brim: '#D3A151', ribbon: '#CF7C54',
  helmet: '#9DAA71', helmetBrim: '#304553',
  star: '#FFE5A1', starEdge: '#E3B25C',
} as const;

/** These colour the dock piling Poko perches on: its timber, the timber's light side and its rope. */
const PILING = '#A8764A';
const PILING_LIGHT = '#C99560';
const ROPE = '#EBD7A6';

/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** Poko's hat for each star outfit, on a head centred at (50, 36). */
function Hat({ outfit }: { outfit: OutfitId }) {
  switch (outfit) {
    case 'island':
      // A navy captain's cap with a gold band, a dark visor and a small gold anchor.
      return <G>
        <Path d="M35 25Q35 11 50 11Q65 11 65 25Z" fill={HAT.navy} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        <Rect x={34.5} y={22.5} width={31} height={4} rx={2} fill={HAT.gold} stroke={INK} strokeWidth={1.2} />
        <Path d="M36 26.5Q50 30 64 26.5Q60 30.5 50 30.5Q40 30.5 36 26.5Z" fill={HAT.visor} />
        <Circle cx={50} cy={14.6} r={1.5} fill="none" stroke={HAT.gold} strokeWidth={1.1} />
        <Path d="M50 16V20.5M46.8 17.6Q46.8 21.2 50 20.4Q53.2 21.2 53.2 17.6M48.2 17.4H51.8" fill="none" stroke={HAT.gold} strokeWidth={1.1} strokeLinecap="round" />
      </G>;
    case 'sunhat':
      // A wide straw sun hat with a coral ribbon.
      return <G>
        <Ellipse cx={50} cy={24.5} rx={25} ry={5} fill={HAT.brim} stroke={INK} strokeWidth={1.8} />
        <Path d="M38 24Q38 9.5 50 9.5Q62 9.5 62 24Z" fill={HAT.straw} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        <Path d="M38.4 20.5H61.6" stroke={HAT.ribbon} strokeWidth={3.6} />
      </G>;
    case 'explorer':
      // A rounded explorer's helmet with a dark brim.
      return <G>
        <Path d="M34 26Q34 10 50 10Q66 10 66 26Z" fill={HAT.helmet} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        <Path d="M42 12.5Q50 10.5 58 12.5" fill="none" stroke="#C3CD98" strokeWidth={1.6} strokeLinecap="round" />
        <Ellipse cx={50} cy={26.5} rx={21} ry={3.4} fill={HAT.helmetBrim} />
      </G>;
    case 'starlight':
      // A golden star crown with two small stars floating beside it.
      return <G>
        <Path d={STAR} transform="translate(50 15) scale(.8)" fill={HAT.star} stroke={HAT.starEdge} strokeWidth={3.2} strokeLinejoin="round" />
        <Path d={STAR} transform="translate(77 22) scale(.26)" fill={HAT.star} stroke={HAT.starEdge} strokeWidth={4} strokeLinejoin="round" />
        <Circle cx={24} cy={30} r={2} fill={HAT.star} stroke={HAT.starEdge} strokeWidth={1} />
      </G>;
  }
}

/**
 * Poko front on in a 100 by 100 box, feet on y = 88: a round cream body in the outfit's captain's coat
 * with a gold collar and buttons, grey-green wings, a cream head with a hooked golden beak, orange feet
 * and the outfit's hat. `cheer` raises both wings and closes the eyes in a smile.
 */
export function PokoArt({ size = 100, outfit = 'island', cheer = false }: { size?: number; outfit?: OutfitId; cheer?: boolean }) {
  const c = POKO_PAINT;
  return <View testID={`cargo-poko-art-${outfit}`} accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      {/* The feet stand on y = 88. */}
      {[42, 58].map(x => <Ellipse key={x} cx={x} cy={87} rx={6.2} ry={2.6} fill={c.feet} stroke={INK} strokeWidth={1.4} />)}
      {/* The wings sit behind the body: folded at the sides, or raised for a cheer. */}
      {[-1, 1].map(side => <G key={side} transform={side < 0 ? 'translate(100 0) scale(-1 1)' : undefined}>
        <Path d={cheer ? 'M68 58Q84 48 86 33Q77 36 65 52Z' : 'M69 56Q80 64 76 80Q70 79 66 68Z'} fill={c.wing} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        <Path d={cheer ? 'M86 33Q84 41 79 45' : 'M76 80Q76 74 73 70'} fill="none" stroke={c.wingTip} strokeWidth={3} strokeLinecap="round" />
      </G>)}
      <Ellipse cx={50} cy={66} rx={22} ry={21} fill={c.body} stroke={INK} strokeWidth={2} />
      {/* The captain's coat, its gold collar and two buttons. */}
      <Path d="M29.5 64Q50 72 70.5 64Q71 78 62 84Q50 89 38 84Q29 78 29.5 64Z" fill={POKO_COAT[outfit]} />
      <Path d="M33 60Q50 68 67 60L66 65Q50 72 34 65Z" fill={c.trim} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      <Circle cx={50} cy={74} r={1.9} fill={c.trim} />
      <Circle cx={50} cy={80.5} r={1.9} fill={c.trim} />
      <Circle cx={50} cy={37} r={17} fill={c.head} stroke={INK} strokeWidth={2} />
      {cheer
        ? [-1, 1].map(side => <Path key={side} d={`M${50 + side * 7 - 4} ${35}Q${50 + side * 7} ${30} ${50 + side * 7 + 4} ${35}`} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />)
        : [-1, 1].map(side => <G key={side}>
          <Ellipse cx={50 + side * 7} cy={35} rx={4.4} ry={5.2} fill={c.eye} />
          <Circle cx={50 + side * 7 + 0.5} cy={36} r={2.6} fill={c.pupil} />
          <Circle cx={50 + side * 7 + 1.3} cy={34.6} r={1} fill={c.eye} />
        </G>)}
      <Ellipse cx={38} cy={43} rx={3.4} ry={2} fill={c.cheek} />
      <Ellipse cx={62} cy={43} rx={3.4} ry={2} fill={c.cheek} />
      {/* The hooked beak: a golden upper beak with a darker hook turned down at its tip. */}
      <Path d="M44 41Q50 38 56 41L51.6 50Q50 52.5 48.4 50Z" fill={c.beak} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d="M48.2 48.5Q50 54.5 51.8 48.5Z" fill={c.beakHook} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      <Hat outfit={outfit} />
    </Svg>
  </View>;
}

/** A short timber dock piling in a 100 by 40 box, its top at y = 4, with a rope wrapped around it. */
function Piling({ width }: { width: number }) {
  return <Svg width={width} height={width * 0.4} viewBox="0 0 100 40" accessible={false}>
    <Ellipse cx={50} cy={35} rx={34} ry={4} fill={INK} opacity={0.16} />
    <Rect x={30} y={4} width={40} height={31} rx={5} fill={PILING} stroke={INK} strokeWidth={2} />
    <Ellipse cx={50} cy={5} rx={19} ry={3.2} fill={PILING_LIGHT} stroke={INK} strokeWidth={1.6} />
    <Path d="M38 9V32M58 10V31" stroke={PILING_LIGHT} strokeWidth={1.6} strokeLinecap="round" />
    <Path d="M30.5 17Q50 21 69.5 17M30.5 22Q50 26 69.5 22" fill="none" stroke={ROPE} strokeWidth={2.6} />
  </Svg>;
}

/**
 * Poko perched on a dock piling, in a box `size` across. The piling is drawn first, so Poko's feet and coat
 * stand in front of its top rather than behind it.
 */
function PokoOnPiling({ size, outfit, cheer }: { size: number; outfit: OutfitId; cheer: boolean }) {
  return <View testID="cargo-poko-perch" accessible={false} pointerEvents="none" style={{ width: size, height: size, alignItems: 'center' }}>
    <View testID="cargo-poko-piling" style={{ position: 'absolute', left: size * 0.1, top: size * 0.68 }}><Piling width={size * 0.8} /></View>
    <View style={{ position: 'absolute', left: size * 0.1, top: 0 }}><PokoArt size={size * 0.8} outfit={outfit} cheer={cheer} /></View>
  </View>;
}

/**
 * Canoe Cargo's pictures in the spaces Crab Crossing gives Kiko. With `alone` false the picture shows the
 * child's Islander with Poko on a piling beside them (level card, map and Pause sheet). With `alone` true
 * Poko is by himself on his piling: in the closet, and on the result card, where the shared Islander
 * already stands, so a result never shows two Islanders. `happy` makes Poko cheer.
 */
export function CargoCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook();
  if (alone) {
    return <View testID="cargo-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.08, top: size * 0.06 }}><PokoOnPiling size={size * 0.84} outfit={outfit} cheer={happy} /></View>
    </View>;
  }
  return <View testID="cargo-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * 0.04, top: size * 0.04 }}>
      <Islander view="front" pose={happy ? 'cheer' : 'idle'} look={look} size={size * 0.86} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.48, top: size * 0.4 }}><PokoOnPiling size={size * 0.5} outfit={outfit} cheer={happy} /></View>
  </View>;
}
