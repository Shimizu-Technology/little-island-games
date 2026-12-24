/**
 * Tall Order's still pictures for the arcade medallion (spec-tall-order, "Tray designs" and the pictures row of its
 * assets table). The child's own Islander runs the fruit stand, and the four star unlocks are the woven tray designs
 * they carry. So the level card, the map, the Pause sheet and the Trays closet show the Islander holding the chosen
 * tray out to the side with a short tower on it, and Rio watching from the rock; the result shows the tray and its
 * tower with Rio on the rock but no Islander, since the Islander already stands beside the picture there. The Islander keeps the child's own
 * look; only the tray changes. The tray's colours are the 3D tray's own (`three/trayLook.ts`).
 *
 * This module is drawing code only: no beach, engine, save or sound (tests/arcade-art-imports.test.ts guards this).
 * The shelf and the Home icon draw `OrderShelfArt` (the Islander holding the Shell weave tray, with Rio); the sticker
 * keeps its own picture.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { trayDesignFor, type TrayDesign } from '../three/trayLook';

/** The pictures' outline ink. */
export const PICTURE_INK = '#2E211B';
const INK = PICTURE_INK;
/**
 * The short tower's fruit, bottom to top: mango, banana and papaya, in the 3D fruit's own colours
 * (three/pieces.ts `FRUIT_COLOURS`; tests/order-trays.test.ts keeps them the same).
 */
export const PICTURE_FRUIT = ['#F29B30', '#F2D33A', '#E8643C'] as const;
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** The woven tray seen from the front, `w` across with its top at `y`: the design's rim, base and strands. */
function TrayShape({ d, x, y, w }: { d: TrayDesign; x: number; y: number; w: number }) {
  const rim = w * 0.09, base = w * 0.16, count = 8, step = w / count;
  return <G testID={`order-tray-art-${d.id}`}>
    <Rect x={x} y={y + rim} width={w} height={base} rx={2} fill={d.body}/>
    {Array.from({ length: count }, (_, i) => <Rect key={i} x={x + i * step + step * 0.28} y={y + rim + 0.8} width={step * 0.44} height={base - 1.6} rx={1} fill={d.strands[(i + 1) % d.strands.length]}/>)}
    <Rect x={x} y={y} width={w} height={rim} rx={2} fill={d.rim}/>
    <Rect x={x} y={y} width={w} height={rim + base} rx={2.4} fill="none" stroke={INK} strokeWidth={2}/>
  </G>;
}

/** Three fruit stacked on the tray, each nestled into the one below. `r` is a fruit's radius. */
function ShortTower({ x, y, r }: { x: number; y: number; r: number }) {
  return <G>{PICTURE_FRUIT.map((fill, i) => <Circle key={fill} cx={x} cy={y - r - i * r * 1.55} r={r} fill={fill} stroke={INK} strokeWidth={1.8}/>)}</G>;
}

/** Rio, the reef heron, on a rock: slate grey, long-necked, watching. */
function RioOnRock({ x, y, k }: { x: number; y: number; k: number }) {
  return <G testID="order-rio-art" transform={`translate(${x} ${y}) scale(${k})`}>
    <Ellipse cx={0} cy={0} rx={13} ry={6} fill="#8E8A86" stroke={INK} strokeWidth={1.6}/>
    <Path d="M-5 -5Q-8 -16 0 -18Q7 -18 6 -10Q4 -5 -5 -5Z" fill="#5E6B78" stroke={INK} strokeWidth={1.4} strokeLinejoin="round"/>
    <Path d="M2 -16Q1 -25 5 -28Q9 -29 9 -25" fill="none" stroke="#5E6B78" strokeWidth={3.4} strokeLinecap="round"/>
    <Path d="M9 -26L16 -24.5L9 -23.5Z" fill="#D9B25A" stroke={INK} strokeWidth={0.8} strokeLinejoin="round"/>
    <Circle cx={7.2} cy={-26} r={0.9} fill={INK}/>
  </G>;
}

/** A small cheering star, shown after a good round. */
function Sparkle({ size, left, top }: { size: number; left: number; top: number }) {
  return <View style={{ position: 'absolute', left, top }}>
    <Svg width={size} height={size} viewBox="0 0 28 28" accessible={false}>
      <Path d={STAR} transform="translate(14 14)" fill="#FFD95A" stroke={INK} strokeWidth={2.2} strokeLinejoin="round"/>
    </Svg>
  </View>;
}

/** The chosen tray by itself with its short tower and Rio on the rock, filling a square picture: the result card's, beside the Islander. */
export function TrayArt({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const d = trayDesignFor(design);
  return <View testID="order-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false}>
      <ShortTower x={52} y={74} r={12}/>
      <TrayShape d={d} x={14} y={72} w={76}/>
      <RioOnRock x={100} y={104} k={0.92}/>
    </Svg>
    {happy ? <>
      <Sparkle size={size * 0.2} left={size * 0.08} top={size * 0.12}/>
      <Sparkle size={size * 0.16} left={size * 0.76} top={size * 0.3}/>
    </> : null}
  </View>;
}

/**
 * Where the pair picture's tray stands, in its 120-wide picture: its right end in the Islander's hand at their side
 * (the `carry` pose's left hand, at about (48, 88)), with a short tower of fruit `r` across on it.
 */
export const PAIR_TRAY = { x: 6, y: 84, w: 44, r: 8.5 } as const;
/** Where the Islander stands in the pair picture, as fractions of its size: their left and top, and their height. */
export const PAIR_ISLANDER = { left: 0.3, top: 0.12, tall: 0.8 } as const;

/**
 * The child's own Islander holding the chosen tray out at their side: the tray on the picture's left with a short
 * tower on it, so the tower rises beside the Islander and never covers the face, and Rio on the rock at the right.
 */
export function IslanderWithTray({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const look = useIslanderLook(), d = trayDesignFor(design), tall = size * PAIR_ISLANDER.tall;
  return <View testID="order-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * PAIR_ISLANDER.left, top: size * PAIR_ISLANDER.top }}>
      <Islander view="front" pose={happy ? 'cheer' : 'carry'} look={look} size={tall}/>
    </View>
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false} style={{ position: 'absolute', left: 0, top: 0 }}>
      <ShortTower x={PAIR_TRAY.x + PAIR_TRAY.w / 2} y={PAIR_TRAY.y + 2} r={PAIR_TRAY.r}/>
      <TrayShape d={d} x={PAIR_TRAY.x} y={PAIR_TRAY.y} w={PAIR_TRAY.w}/>
      <RioOnRock x={103} y={106} k={0.78}/>
    </Svg>
  </View>;
}

/**
 * The shelf and Home icon (src/arcade/shelfArt.tsx): the child's own Islander holding the Shell weave tray every child
 * starts with, its short tower beside them, and Rio on the rock. Drawn only once the game is switched on.
 */
export function OrderShelfArt({ size }: { size: number }) {
  return <View testID="order-shelf-art" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <IslanderWithTray size={size} design="island"/>
  </View>;
}

/**
 * Tall Order's pictures in the arcade medallion (Art.tsx's `companionArt`). With `alone` true it is the tray and its
 * tower with Rio on the rock, and no Islander; otherwise the Islander holds them, with Rio. Everything stays inside the medallion's ring.
 */
export function OrderCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  return alone ? <TrayArt size={size} design={outfit} happy={happy}/> : <IslanderWithTray size={size} design={outfit} happy={happy}/>;
}
