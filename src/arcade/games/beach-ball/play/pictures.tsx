/**
 * Beach Ball's pictures for the worlds that play the 3D beach (spec-beach-ball: "Paddle designs, no Bibi
 * character"). The child's own Islander is the player, and the four star unlocks are the paddle designs they
 * use (the family's answer to Q2). So the level card, map and Pause sheet show the Islander holding the chosen
 * paddle, and the closet and the result card show the paddle by itself: on the result the Islander already
 * stands beside it. Bibi is only a name on the other paddle, so no picture draws Bibi. The Islander keeps the
 * child's own look; only the paddle changes. The colours are the 3D paddle's own (`three/paddleLook.ts`). This
 * module is drawing code only: no beach, engine, save or sound (tests/arcade-art-imports.test.ts guards this).
 * The shelf, the Home icon and the sticker keep today's illustrated picture.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { PADDLE_EMBLEM, paddleDesignFor, SEA_GLASS, type PaddleDesign } from '../three/paddleLook';

const INK = '#2E211B';
/** This is the light that catches the top of the driftwood and the sea glass. */
const SHINE = '#FFF8E8';
/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** The drawn paddle's box: it lies along x with its middle at (60, 20), 108 long and 26 thick. */
const BOX = { width: 120, height: 40 } as const;
const MID = { x: 60, y: 20 } as const;
const HALF = 54;
const ROUND = 13;

/** A band wrapped round the paddle at `x`, `w` wide, with its ink edges. */
function Band({ x, w, fill }: { x: number; w: number; fill: string }) {
  return <Rect x={MID.x + x - w / 2} y={MID.y - ROUND - 0.6} width={w} height={ROUND * 2 + 1.2} rx={1.6} fill={fill} stroke={INK} strokeWidth={1.4} />;
}

/** What each design adds to the driftwood, placed as on the 3D paddle: lashings, straw, sea glass or star shells. */
function DesignTrim({ d }: { d: PaddleDesign }) {
  switch (d.id) {
    case 'island':
      // Woven cord lashings sit near both ends and either side of the emblem, with a leaf tucked into each end.
      return <G>
        {[-35, -18, 18, 35].map(x => <G key={x}>
          <Band x={x} w={5.6} fill={d.trim} />
          <Path d={`M${MID.x + x - 2} 13L${MID.x + x + 2} 17M${MID.x + x - 2} 18L${MID.x + x + 2} 22M${MID.x + x - 2} 23L${MID.x + x + 2} 27`} stroke={d.trimDeep} strokeWidth={1.5} strokeLinecap="round" />
        </G>)}
        {[-1, 1].map(side => <Path key={side} d="M0 0Q4 -7.5 12 -5Q9 2 0 0Z" transform={`translate(${MID.x + side * 36.5} 18) scale(${side} 1)`} fill={d.accent} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />)}
      </G>;
    case 'sunhat':
      // Wide braided straw wraps both ends, each tied with a coral ribbon.
      return <G>
        {[-1, 1].map(side => <G key={side}>
          <Band x={side * 30} w={18} fill={d.trim} />
          <Path d={[12, 17, 22, 27].map(y => `M${MID.x + side * 30 - 7.5} ${y}q3.75 3.4 7.5 0q3.75 -3.4 7.5 0`).join('')} fill="none" stroke={d.trimDeep} strokeWidth={1.5} strokeLinecap="round" />
          <Band x={side * 30} w={4.6} fill={d.accent} />
        </G>)}
      </G>;
    case 'explorer':
      // Brass compass points ring the emblem, and sea-glass beads line the top.
      return <G>
        <Path d="M60 8.2L65 13.5H55ZM60 31.8L65 26.5H55ZM44.5 20L53 15.5V24.5ZM75.5 20L67 15.5V24.5Z" fill={d.trim} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
        {[-43, -32, -21, 21, 32, 43].map((x, i) => <G key={x}>
          <Circle cx={MID.x + x} cy={MID.y} r={4.4} fill={SEA_GLASS[i % SEA_GLASS.length]} stroke={d.trimDeep} strokeWidth={1.6} />
          <Circle cx={MID.x + x - 1.4} cy={MID.y - 1.5} r={1.2} fill={SHINE} />
        </G>)}
      </G>;
    case 'starlight':
      // Glowing star shells line the top, and a pale gold rim circles each end.
      return <G>
        {[-46, 46].map(x => <Path key={x} d={`M${MID.x + x} 9.6Q${MID.x + x + Math.sign(x) * 4.5} 20 ${MID.x + x} 30.4`} fill="none" stroke={d.trimDeep} strokeWidth={2.4} strokeLinecap="round" />)}
        {([[-35, 0.66, d.trim], [-19, 0.46, d.accent], [19, 0.46, d.accent], [35, 0.66, d.trim]] as const).map(([x, k, fill]) => <G key={x}>
          <Circle cx={MID.x + x} cy={MID.y} r={15 * k} fill={fill} opacity={0.32} />
          <Path d={STAR} transform={`translate(${MID.x + x} ${MID.y}) scale(${k})`} fill={fill} stroke={INK} strokeWidth={1.3 / k} strokeLinejoin="round" />
        </G>)}
      </G>;
  }
}

/**
 * The driftwood paddle lying flat, seen from its front: grain along its length, the design's trim, and the
 * child's teal circle in the middle, as on Seat 0's paddle in play. `width` is across the whole drawing.
 */
function PaddleShape({ design, width }: { design: OutfitId; width: number }) {
  const d = paddleDesignFor(design);
  const left = MID.x - HALF, right = MID.x + HALF, top = MID.y - ROUND;
  return <View testID={`beach-paddle-art-${d.id}`} accessible={false} pointerEvents="none">
    <Svg width={width} height={(width * BOX.height) / BOX.width} viewBox={`0 0 ${BOX.width} ${BOX.height}`} accessible={false}>
      <Rect x={left} y={top} width={HALF * 2} height={ROUND * 2} rx={ROUND} fill={d.wood} />
      <Path d={`M${left + 2.4} 25H${right - 2.4}Q${right - 5} 33 ${right - ROUND} 33H${left + ROUND}Q${left + 5} 33 ${left + 2.4} 25Z`} fill={d.woodDeep} />
      <Path d="M16 13.5Q34 10.5 52 13.5M70 12.5Q88 15.5 104 13M12 20.5Q28 23 44 20M78 21Q92 18.5 108 21" fill="none" stroke={d.grain} strokeWidth={2} strokeLinecap="round" />
      <DesignTrim d={d} />
      <Rect x={left} y={top} width={HALF * 2} height={ROUND * 2} rx={ROUND} fill="none" stroke={INK} strokeWidth={2.6} />
      <Circle cx={MID.x} cy={MID.y} r={9} fill={PADDLE_EMBLEM.ring} stroke={INK} strokeWidth={1.6} />
      <Circle cx={MID.x} cy={MID.y} r={6.2} fill={PADDLE_EMBLEM.teal} />
    </Svg>
  </View>;
}

/** A small cheering star beside the paddle, shown after a win. */
function Sparkle({ size, left, top }: { size: number; left: number; top: number }) {
  return <View style={{ position: 'absolute', left, top }}>
    <Svg width={size} height={size} viewBox="0 0 28 28" accessible={false}>
      <Path d={STAR} transform="translate(14 14)" fill="#FFD95A" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
    </Svg>
  </View>;
}

/** One paddle design by itself, tilted to fill a square picture: the closet's, and the result card's beside the Islander. */
export function PaddleArt({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const width = size * 0.98, height = (width * BOX.height) / BOX.width;
  return <View testID="beach-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: (size - width) / 2, top: (size - height) / 2, transform: [{ rotate: '-24deg' }] }}>
      <PaddleShape design={design} width={width} />
    </View>
    {happy ? <>
      <Sparkle size={size * 0.2} left={size * 0.2} top={size * 0.14} />
      <Sparkle size={size * 0.16} left={size * 0.64} top={size * 0.7} />
    </> : null}
  </View>;
}

/** The child's own Islander holding their chosen paddle in front of them, as they do in play. */
export function IslanderWithPaddle({ size = 100, design = 'island', happy = false }: { size?: number; design?: OutfitId; happy?: boolean }) {
  const look = useIslanderLook();
  // The paddle is in front of the Islander's hands, so their arms reach down behind its top edge.
  const tall = size * 0.88, width = size * 0.8;
  return <View testID="beach-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: 0, right: 0, top: size * 0.04, alignItems: 'center' }}>
      <Islander view="front" pose={happy ? 'cheer' : 'carry'} look={look} size={tall} />
    </View>
    <View style={{ position: 'absolute', left: (size - width) / 2, top: size * 0.62 }}><PaddleShape design={design} width={width} /></View>
  </View>;
}

/**
 * Beach Ball's pictures in the arcade medallion (Art.tsx's `companionArt`). With `alone` true it is the paddle
 * by itself; otherwise the Islander holds it. Everything stays inside the medallion's ring.
 */
export function BeachCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  return alone ? <PaddleArt size={size} design={outfit} happy={happy} /> : <IslanderWithPaddle size={size} design={outfit} happy={happy} />;
}
