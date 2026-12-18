/**
 * Palm Patrol's pictures for the worlds that play the 3D grove (spec: "Everything around the game"). Coco
 * is the wooden coconut launcher and woven basket the child's Islander uses, never a character, so every
 * picture shows the Islander with the launcher in the design chosen in the closet (the family's answer to
 * Q1). The Islander keeps the child's own look; only the launcher changes. The colours are the 3D
 * launcher's own (`three/launcherLook.ts`). This module is drawing code only: no grove, engine, save or
 * sound (tests/arcade-art-imports.test.ts guards this). The stickers keep today's illustrated picture.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { LAUNCHER_DESIGNS } from '../three/launcherLook';

const INK = '#2E211B';
/** These colour a coconut husk's shell and fibre, and the woven net a toss carries. */
const HUSK = '#8A5A33';
const HUSK_FIBRE = '#C99560';
const NET = '#F3E4C2';
/** These colour the shelf picture's palm frond: its leaflets, their light side and its stem. */
const FROND = '#4B9A52';
const FROND_LIGHT = '#7AC778';
const FROND_STEM = '#8C6A3C';
/** This colours the sand the shelf picture stands on. */
const SAND = '#F1D9A4';
/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** One coconut husk, centred on (x, y). */
function Husk({ x, y, r = 5.5 }: { x: number; y: number; r?: number }) {
  return <G>
    <Circle cx={x} cy={y} r={r} fill={HUSK} stroke={INK} strokeWidth={1.6} />
    <Path d={`M${x - r * 0.5} ${y - r * 0.35}Q${x} ${y - r * 0.8} ${x + r * 0.5} ${y - r * 0.35}`} fill="none" stroke={HUSK_FIBRE} strokeWidth={1.4} strokeLinecap="round" />
  </G>;
}

/** What each design adds to the cart: leaf trim, a sun-hat canopy, a compass and flag, or star shells. */
function DesignTouch({ design }: { design: OutfitId }) {
  const d = LAUNCHER_DESIGNS[design];
  switch (design) {
    case 'island':
      // Two leaves are tucked into the trim at the front of the cart.
      return <G>
        <Path d="M74 63Q80 55 87 60Q81 66 74 63Z" fill={d.trim} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
        <Path d="M74 63Q76 70 84 70Q81 63 74 63Z" fill={d.trim} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      </G>;
    case 'sunhat':
      // A woven sun-hat canopy stands on a pole over the basket, with a coral band.
      return <G>
        <Path d="M32 38V27" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
        <Ellipse cx={32} cy={27} rx={21} ry={4.6} fill={d.cart} stroke={INK} strokeWidth={1.8} />
        <Path d="M20 26Q20 12 32 12Q44 12 44 26Z" fill={d.basket} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        <Path d="M20.5 22.5H43.5" stroke={d.trim} strokeWidth={3.2} />
      </G>;
    case 'explorer':
      // A brass compass sits on the cart's side, and a little flag flies at the back.
      return <G>
        <Path d="M16 56V22" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
        <Path d="M16 23L31 28L16 33Z" fill={d.trim} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        <Circle cx={52} cy={66} r={6.5} fill={d.barrelBand} stroke={INK} strokeWidth={1.8} />
        <Path d="M52 61.5L54 66L52 70.5L50 66Z" fill={d.trim} />
      </G>;
    case 'starlight':
      // Glowing star shells line the cart's side, and a soft glow sits at the barrel's mouth.
      return <G>
        <Circle cx={82} cy={29} r={10} fill={d.barrelBand} opacity={0.45} />
        {[[36, 66, 0.36], [52, 64, 0.44], [68, 66, 0.36]].map(([x, y, k]) =>
          <Path key={x} d={STAR} transform={`translate(${x} ${y}) scale(${k})`} fill={d.trim} stroke={INK} strokeWidth={3.6} strokeLinejoin="round" />)}
      </G>;
  }
}

/**
 * Coco in one of its four designs, from the side: the cart on two wheels, the push bar toward the
 * Islander on the left, the woven basket of husks, and the barrel tilted up toward the canopy. `tossing`
 * shows a husk and its net just leaving the barrel.
 */
export function LauncherArt({ size = 100, design = 'island', tossing = false }: { size?: number; design?: OutfitId; tossing?: boolean }) {
  const d = LAUNCHER_DESIGNS[design];
  return <View testID={`palm-launcher-art-${design}`} accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Ellipse cx={50} cy={91} rx={38} ry={4.5} fill={INK} opacity={0.16} />
      {/* The push bar is where the Islander's hands rest. */}
      <Path d="M18 60L7 42M3 43H11" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
      <Path d="M18 60L7 42M3 43H11" fill="none" stroke={d.cartDeep} strokeWidth={3.4} strokeLinecap="round" />
      {/* The barrel tilts up toward the canopy, with two bands and a dark mouth. */}
      <Path d="M62 57L81 29" stroke={INK} strokeWidth={14} strokeLinecap="round" />
      <Path d="M62 57L81 29" stroke={d.barrel} strokeWidth={10} strokeLinecap="round" />
      <Path d="M65 46L73 51M71 37L79 42" stroke={d.barrelBand} strokeWidth={3} strokeLinecap="round" />
      <Ellipse cx={81} cy={29} rx={5} ry={3.4} transform="rotate(34 81 29)" fill={INK} />
      {/* The cart's body has a trim stripe and a deeper base. */}
      <Rect x={13} y={55} width={74} height={24} rx={7} fill={d.cart} stroke={INK} strokeWidth={2.4} />
      <Path d="M15 72H85" stroke={d.cartDeep} strokeWidth={6} strokeLinecap="round" />
      <Path d="M17 60H83" stroke={d.trim} strokeWidth={3} strokeLinecap="round" />
      {/* The woven basket of husks sits on the back of the deck. */}
      <Husk x={23} y={38} />
      <Husk x={41} y={38} />
      <Husk x={32} y={35} />
      <Path d="M16 41H48L45 57H19Z" fill={d.basket} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M18 46H46M19 51H45M24 41L25 57M32 41V57M40 41L39 57" stroke={d.basketWeave} strokeWidth={1.8} />
      <DesignTouch design={design} />
      {/* The cart rolls on two wheels. */}
      {[30, 70].map(x => <G key={x}>
        <Circle cx={x} cy={81} r={9.5} fill={d.wheel} stroke={INK} strokeWidth={2.4} />
        <Path d={`M${x - 6} ${81}H${x + 6}M${x} ${75}V${87}`} stroke={d.hub} strokeWidth={1.6} />
        <Circle cx={x} cy={81} r={3.2} fill={d.hub} stroke={INK} strokeWidth={1.2} />
      </G>)}
      {tossing && <G>
        <Path d="M83 23Q85 18 87 15" fill="none" stroke={NET} strokeWidth={2} strokeDasharray="2 3" strokeLinecap="round" />
        <Husk x={89} y={10} r={4.6} />
        <Path d="M85.5 7L92.5 13M85.5 13L92.5 7" stroke={NET} strokeWidth={1.3} strokeLinecap="round" />
      </G>}
    </Svg>
  </View>;
}

/**
 * Palm Patrol's pictures in the spaces Crab Crossing gives Kiko. With `alone` false the picture shows the
 * child's Islander at Coco's push bar, the launcher in the chosen design drawn in front of them (level
 * card, map, Pause and closet). With `alone` true the Islander already stands beside the picture (the
 * result card), so it shows the launcher and basket by themselves. `happy` sends a husk and net flying.
 * Everything stays inside the medallion's ring with room to spare, down to the Pause sheet's small picture.
 */
export function PalmCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook();
  if (alone) {
    return <View testID="palm-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.1, top: size * 0.12 }}><LauncherArt size={size * 0.8} design={outfit} tossing={happy} /></View>
    </View>;
  }
  return <View testID="palm-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * 0.02, top: size * 0.06 }}>
      <Islander view="front" pose={happy ? 'cheer' : 'idle'} look={look} size={size * 0.72} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.3, top: size * 0.4 }}><LauncherArt size={size * 0.58} design={outfit} tossing={happy} /></View>
  </View>;
}

/**
 * The shelf picture's palm frond, in its 100 by 100 box. The stem is a curve from `start` through `bend`
 * to `end`, and each leaflet hangs from a point on it at a tilt (x, y and degrees). Everything stays well
 * inside the icon tile's rounded corners at every size (tests/game-icon-shelf.test.tsx checks the points).
 */
export const FROND_SHAPE = {
  stem: { start: [86, 12], bend: [66, 9], end: [44, 24], width: 3 },
  leaflets: [[82, 11, 22], [74, 11, 32], [65, 13, 42], [57, 16, 50], [49, 20, 58]],
  /** Each leaflet runs this far from its stem point, and bulges this far either side of its middle. */
  leafletLength: 22,
  leafletBulge: 4,
  /** The sand under the picture is an ellipse at (cx, cy) with these radii. */
  sand: { cx: 50, cy: 91, rx: 44, ry: 8 },
} as const;

/** A palm frond arching in from the top right: a curved stem with leaflets hanging from it. */
function Frond({ size }: { size: number }) {
  const { stem, leaflets, leafletLength: l, leafletBulge: b, sand } = FROND_SHAPE;
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <Ellipse cx={sand.cx} cy={sand.cy} rx={sand.rx} ry={sand.ry} fill={SAND} />
    <Path d={`M${stem.start[0]} ${stem.start[1]}Q${stem.bend[0]} ${stem.bend[1]} ${stem.end[0]} ${stem.end[1]}`} fill="none" stroke={FROND_STEM} strokeWidth={stem.width} strokeLinecap="round" />
    {leaflets.map(([x, y, a]) =>
      <G key={x} transform={`translate(${x} ${y}) rotate(${a})`}>
        <Path d={`M0 0Q${b} ${l / 2} 0 ${l}Q${-b} ${l / 2} 0 0Z`} fill={FROND} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
        <Path d={`M0 2Q${b / 2} ${l / 2} 0 ${l - 4}`} fill="none" stroke={FROND_LIGHT} strokeWidth={1.4} strokeLinecap="round" />
      </G>)}
  </Svg>;
}

/**
 * The shelf and Home icon's still picture: the child's Islander with the coconut launcher, under a palm
 * frond. It is Palm Patrol's own and separate from the illustrated picture the stickers draw.
 */
export function PalmShelfArt({ size }: { size: number }) {
  const look = useIslanderLook();
  return <View testID="palm-shelf-art" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}><Frond size={size} /></View>
    <View style={{ position: 'absolute', left: size * 0.06, top: size * 0.14 }}>
      <Islander view="front" pose="idle" look={look} size={size * 0.68} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.36, top: size * 0.42 }}><LauncherArt size={size * 0.56} design="island" /></View>
  </View>;
}
