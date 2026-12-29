/**
 * Fruit Splash's still pictures for the arcade medallion (spec-fruit-splash, "Basket designs" and the pictures row of
 * its assets table: "the Islander with the basket and Flip in the waves"). The four star unlocks are the woven basket
 * designs the child's Islander carries. So the level map, the start card and the Pause sheet show the Islander holding
 * the chosen basket at their side, with Flip in the waves beside them; the result shows the basket on the sand with Flip
 * in the waves and no Islander, since the Islander already stands beside the picture there. The Islander keeps the
 * child's own look; only the basket changes. The basket's colours are the 3D basket's own (`three/basketLook.ts`).
 *
 * splash p1.18: Flip tosses a fruit up over the waves in every picture, and the result's basket holds two fruit halves,
 * skin side up.
 * The fruit are the round's own four skins (three/pieces.ts `SKINS`), each with the pictures' dark outline. The shelf and
 * the Home icon get their own picture (`SplashShelfArt`, src/arcade/shelfArt.tsx): the child's Islander with the Sandbar
 * weave basket every child starts with, and Flip tossing a fruit. Like every shelf row, it draws only once the game is
 * switched on. tests/splash-pictures.test.tsx keeps the face clear and the fruit easy to see.
 *
 * This module is drawing code only: no lagoon, engine, save or sound (tests/arcade-art-imports.test.ts guards this).
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { basketDesignFor, type BasketDesign } from '../three/basketLook';

/** The pictures' outline ink. */
export const PICTURE_INK = '#2E211B';
const INK = PICTURE_INK;
/**
 * Flip's colours in the pictures: his back, flank and belly, the same as the 3D dolphin's (three/pieces.ts
 * `FLIP_COLOURS`; tests/splash-baskets-pictures.test.tsx keeps them the same).
 */
export const PICTURE_FLIP = { back: '#BED7E8', flank: '#D8E7F0', belly: '#F7FBFD' } as const;
/** The waves Flip leaps from. */
const WAVE = '#3E9FB8', FOAM = '#E6F6F8', SAND = '#EBD7A8';
/** The fruit's skins in the pictures, the round's own four (three/pieces.ts `SKINS`; tests/splash-pictures.test.tsx keeps them the same). */
export const PICTURE_FRUIT = ['#F28C38', '#F6C445', '#9B5FC0', '#7CC24A'] as const;
/** The fruit's leaf. */
export const PICTURE_LEAF = '#3F8A3A';
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/**
 * The woven basket seen from the front, `w` across at its mouth with the mouth's middle at (`x`, `y`): a handle arched
 * over the mouth, the dark inside, woven sides narrowing to the base in the design's two strand colours, and the rim.
 */
function BasketShape({ d, x, y, w }: { d: BasketDesign; x: number; y: number; w: number }) {
  const half = w / 2, deep = w * 0.56, base = half * 0.72, rim = w * 0.1, rows = 3, cols = 6;
  const side = (t: number) => half - (half - base) * t;
  const strands: React.ReactElement[] = [];
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows, y0 = y + deep * t0, y1 = y + deep * t1;
    for (let c = 0; c < cols; c++) {
      const u0 = (c / cols) * 2 - 1, u1 = ((c + 1) / cols) * 2 - 1;
      strands.push(<Path key={`${r}-${c}`} d={`M${x + u0 * side(t0)} ${y0}L${x + u1 * side(t0)} ${y0}L${x + u1 * side(t1)} ${y1}L${x + u0 * side(t1)} ${y1}Z`} fill={d.sides[(r + c) % 2]}/>);
    }
  }
  return <G testID={`splash-basket-art-${d.id}`}>
    <Path d={`M${x - half * 0.88} ${y}Q${x} ${y - w * 0.9} ${x + half * 0.88} ${y}`} fill="none" stroke={INK} strokeWidth={w * 0.09 + 2} strokeLinecap="round"/>
    <Path d={`M${x - half * 0.88} ${y}Q${x} ${y - w * 0.9} ${x + half * 0.88} ${y}`} fill="none" stroke={d.handle[0]} strokeWidth={w * 0.09} strokeLinecap="round"/>
    <Ellipse cx={x} cy={y} rx={half} ry={rim} fill={d.inside}/>
    <Path d={`M${x - half} ${y}L${x + half} ${y}L${x + base} ${y + deep}L${x - base} ${y + deep}Z`} fill={d.bottom}/>
    {strands}
    <Path d={`M${x - half} ${y}L${x + half} ${y}L${x + base} ${y + deep}L${x - base} ${y + deep}Z`} fill="none" stroke={INK} strokeWidth={1.8} strokeLinejoin="round"/>
    <Rect x={x - half - 1} y={y - rim / 2} width={w + 2} height={rim} rx={rim / 2} fill={d.rim[1]} stroke={INK} strokeWidth={1.6}/>
  </G>;
}

/** Flip, our own spinner dolphin, leaping from the waves: body, beak, fin and flukes, with his smile. */
function FlipInWaves({ x, y, k }: { x: number; y: number; k: number }) {
  const f = PICTURE_FLIP;
  return <G testID="splash-flip-art" transform={`translate(${x} ${y}) scale(${k})`}>
    <Path d="M-16 -2Q-4 -22 14 -14Q20 -11 23 -9Q19 -7 14 -8Q2 -10 -10 4Z" fill={f.back} stroke={INK} strokeWidth={1.4} strokeLinejoin="round"/>
    <Path d="M-10 4Q2 -6 14 -8Q4 -2 -6 6Z" fill={f.belly}/>
    <Path d="M-2 -16Q0 -24 5 -25Q3 -19 4 -15Z" fill={f.flank} stroke={INK} strokeWidth={1.2} strokeLinejoin="round"/>
    <Path d="M-16 -2Q-22 -8 -24 -4Q-20 -2 -18 2Q-22 4 -20 8Q-16 4 -14 0Z" fill={f.back} stroke={INK} strokeWidth={1.2} strokeLinejoin="round"/>
    <Circle cx={12} cy={-12} r={1.1} fill={INK}/>
    <Path d="M15 -9.5Q18 -8.4 20 -9.2" fill="none" stroke={INK} strokeWidth={0.9} strokeLinecap="round"/>
    <Path d="M-28 6Q-21 1 -14 6T0 6T14 6T28 6L28 14L-28 14Z" fill={WAVE}/>
    <Path d="M-28 6Q-21 1 -14 6T0 6T14 6T28 6" fill="none" stroke={FOAM} strokeWidth={2} strokeLinecap="round"/>
  </G>;
}

/** A whole island fruit of skin `look`, `r` across its middle at (`x`, `y`), with a leaf and a shine. */
function FruitShape({ x, y, r, look }: { x: number; y: number; r: number; look: number }) {
  return <G testID="splash-fruit-art">
    <Path d={`M${x} ${y - r}q${r * 0.35} ${-r * 0.55} ${r * 0.8} ${-r * 0.35}q${-r * 0.3} ${r * 0.45} ${-r * 0.8} ${r * 0.35}Z`} fill={PICTURE_LEAF} stroke={INK} strokeWidth={1} strokeLinejoin="round"/>
    <Circle cx={x} cy={y} r={r} fill={PICTURE_FRUIT[look % PICTURE_FRUIT.length]} stroke={INK} strokeWidth={1.6}/>
    <Ellipse cx={x - r * 0.38} cy={y - r * 0.38} rx={r * 0.24} ry={r * 0.14} fill="#FFFFFF" opacity={0.55}/>
  </G>;
}

/** A fruit half lying in the basket, skin side up: its rounded back shows over the basket's mouth. */
function HalfShape({ x, y, r, look }: { x: number; y: number; r: number; look: number }) {
  return <G testID="splash-half-art">
    <Path d={`M${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}Z`} fill={PICTURE_FRUIT[look % PICTURE_FRUIT.length]} stroke={INK} strokeWidth={1.4} strokeLinejoin="round"/>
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

/** The fruit Flip has just tossed, in the result's picture: high over his nose. */
export const ALONE_FRUIT = { x: 86, y: 14, r: 9, look: 2 } as const;
/** The fruit Flip has just tossed, in the pair picture: over the waves at the right, clear of the Islander's face. */
export const PAIR_FRUIT = { x: 108, y: 54, r: 8, look: 0 } as const;

/** The chosen basket by itself on the sand, with Flip in the waves behind it: the result card's, beside the Islander. */
export function BasketArt({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const d = basketDesignFor(design);
  return <View testID="splash-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false}>
      <FruitShape {...ALONE_FRUIT}/>
      <FlipInWaves x={60} y={46} k={1.2}/>
      <Ellipse cx={60} cy={104} rx={44} ry={9} fill={SAND}/>
      <HalfShape x={51} y={71} r={10} look={0}/>
      <HalfShape x={69} y={71} r={9} look={1}/>
      <BasketShape d={d} x={60} y={72} w={54}/>
    </Svg>
    {happy ? <>
      <Sparkle size={size * 0.2} left={size * 0.08} top={size * 0.1}/>
      <Sparkle size={size * 0.16} left={size * 0.78} top={size * 0.18}/>
    </> : null}
  </View>;
}

/**
 * Where the pair picture's basket hangs, in its 120-wide picture: in the Islander's hand at their side (the `carry`
 * pose's left hand, at about (48, 88)), so it never covers the face.
 */
export const PAIR_BASKET = { x: 30, y: 84, w: 32 } as const;
/** Where the Islander stands in the pair picture, as fractions of its size: their left and top, and their height. */
export const PAIR_ISLANDER = { left: 0.3, top: 0.12, tall: 0.8 } as const;

/**
 * The child's own Islander holding the chosen basket at their side, on the picture's left, and Flip leaping from the
 * waves at the right.
 */
export function IslanderWithBasket({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const look = useIslanderLook(), d = basketDesignFor(design), tall = size * PAIR_ISLANDER.tall;
  return <View testID="splash-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false} style={{ position: 'absolute', left: 0, top: 0 }}>
      <FruitShape {...PAIR_FRUIT}/>
      <FlipInWaves x={98} y={88} k={0.62}/>
    </Svg>
    <View style={{ position: 'absolute', left: size * PAIR_ISLANDER.left, top: size * PAIR_ISLANDER.top }}>
      <Islander view="front" pose={happy ? 'cheer' : 'carry'} look={look} size={tall}/>
    </View>
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false} style={{ position: 'absolute', left: 0, top: 0 }}>
      <BasketShape d={d} x={PAIR_BASKET.x} y={PAIR_BASKET.y} w={PAIR_BASKET.w}/>
    </Svg>
  </View>;
}

/**
 * The shelf and Home icon (src/arcade/shelfArt.tsx): the child's own Islander holding the Sandbar weave basket every
 * child starts with, and Flip tossing a fruit from the waves. Drawn only once the game is switched on.
 */
export function SplashShelfArt({ size }: { size: number }) {
  return <View testID="splash-shelf-art" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <IslanderWithBasket size={size} design="island"/>
  </View>;
}

/**
 * Fruit Splash's pictures in the arcade medallion (Art.tsx's `companionArt`). With `alone` true it is the basket on the
 * sand with Flip in the waves, and no Islander; otherwise the Islander holds the basket, with Flip. Everything stays
 * inside the medallion's ring.
 */
export function SplashCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  return alone ? <BasketArt size={size} design={outfit} happy={happy}/> : <IslanderWithBasket size={size} design={outfit} happy={happy}/>;
}
