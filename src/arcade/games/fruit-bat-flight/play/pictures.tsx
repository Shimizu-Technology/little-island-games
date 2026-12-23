/**
 * Fruit Bat Flight's pictures for the modes that play the new game (spec: Everything around the game;
 * p2.09, issue #193). The level card, map and Pause sheet show the child's own Islander holding the
 * glider they fly, with Tavi a little behind and above. The result card already shows the Islander,
 * so beside them it shows only the glider and Tavi: one Islander on the result. The glider is the one
 * the saved outfit opens (three/gliders.ts); the Islander keeps the child's own look, and Tavi wears no
 * hat and no badge, whatever the outfit. The shelf and Home icon, at step 2, is the woven glider and
 * Tavi from the same shapes (play/drawing.ts).
 *
 * With the ride (amendment 2, #463; play/rideLook.ts `pictureRides`), the level card, map and Pause sheet show the
 * child's own Islander riding Tavi in the saddle the outfit maps to, and the result shows Tavi in that saddle beside
 * the Islander already there. The shelf and Home icon keep today's picture until step 2; at step 2 with the ride
 * (#466) it is the child's own Islander riding Tavi in the Pandanus Weave saddle, from the same drawing.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { flightGlider } from '../three/gliders';
import type { GliderDesign } from '../three/glider';
import { gliderShapes, RIDE_BOX, RIDE_SEAT, rideShapes, SHELF_PLACES, taviShapes, type Shape } from './drawing';
import { pictureRides, wholeGameRides } from './rideLook';

const paths = (shapes: readonly Shape[]) => shapes.map((s, i) => <Path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.stroke ? s.width ?? 1 : undefined}
  strokeLinecap={s.stroke ? 'round' : undefined} strokeLinejoin={s.stroke ? 'round' : undefined} opacity={s.opacity} />);

/** A glider from the side, nose to the right; `width` across. */
export function GliderArt({ design, width }: { design: GliderDesign; width: number }) {
  return <View testID={`flight-glider-art-${design.id}`} accessible={false} pointerEvents="none">
    <Svg width={width} height={(width * 48) / 120} viewBox="0 0 120 48" accessible={false}>{paths(gliderShapes(design))}</Svg>
  </View>;
}

/** Tavi flying, facing right, wings up; `width` across. `cheer` tips him up in a happy swoop. */
export function TaviArt({ width, cheer = false }: { width: number; cheer?: boolean }) {
  return <View testID="flight-tavi-art" accessible={false} pointerEvents="none">
    <Svg width={width} height={(width * 56) / 72} viewBox="0 0 72 56" accessible={false}>
      <G transform={cheer ? 'rotate(-10 36 28)' : undefined}>{paths(taviShapes())}</G>
    </Svg>
  </View>;
}

/** The Islander's seated pose and the point between their hips in it (src/islander/rig/poses.ts, 132 tall). */
const SEATED = { pose: 'sit-side', hipsX: 40, hipsY: 100, tall: 132 } as const;

/**
 * The ride, `width` across: Tavi carrying the saddle `design`, with the child's own Islander seated on it unless
 * `rider` is false (the result card, where the Islander already stands). The near wing is drawn over the rider.
 */
export function RideArt({ design, width, rider, cheer = false }: { design: GliderDesign; width: number; rider: boolean; cheer?: boolean }) {
  const look = useIslanderLook(),
    k = width / RIDE_BOX.width,
    height = RIDE_BOX.height * k,
    { behind, front } = rideShapes(design),
    box = `0 0 ${RIDE_BOX.width} ${RIDE_BOX.height}`,
    seat = (RIDE_SEAT.islander * k) / SEATED.tall;
  return <View testID={rider ? `flight-ride-art-${design.id}` : `flight-ride-tavi-${design.id}`} accessible={false} pointerEvents="none" style={{ width, height, transform: cheer ? [{ rotate: '-8deg' }] : undefined }}>
    <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={height} viewBox={box} accessible={false}>{paths(behind)}</Svg></View>
    {rider ? <View testID="flight-ride-islander" style={{ position: 'absolute', left: RIDE_SEAT.x * k - SEATED.hipsX * seat, top: RIDE_SEAT.y * k - SEATED.hipsY * seat }}>
      <Islander view="front" pose={SEATED.pose} look={look} size={RIDE_SEAT.islander * k} />
    </View> : null}
    <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={height} viewBox={box} accessible={false}>{paths(front)}</Svg></View>
  </View>;
}

/**
 * The pictures beside the child's Islander (Art.tsx's `companionArt`). With `alone` false: the
 * Islander holding the glider's bar, Tavi up behind them. With `alone` true (the result card, where
 * the Islander already stands): the glider and Tavi. Everything stays inside the medallion's ring.
 */
export function FlightCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook(),
    design = flightGlider(outfit);
  if (pictureRides()) {
    // The ride fills the medallion's middle; on the result, Tavi in the saddle stands a little smaller, beside the Islander.
    const width = size * (alone ? 0.86 : 0.96);
    return <View testID={alone ? 'flight-ride-alone' : 'flight-ride-pair'} accessible={false} pointerEvents="none" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <RideArt design={design} width={width} rider={!alone} cheer={happy} />
    </View>;
  }
  if (alone) {
    return <View testID="flight-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.12, top: size * 0.46 }}><GliderArt design={design} width={size * 0.8} /></View>
      <View style={{ position: 'absolute', left: size * 0.1, top: size * 0.08 }}><TaviArt width={size * 0.42} cheer={happy} /></View>
    </View>;
  }
  // The glider's grip bar sits at the Islander's raised hands.
  const tall = size * 0.62,
    gliderWidth = size * 0.62,
    k = gliderWidth / 120,
    hands = { x: size * 0.59, y: size * 0.4 };
  return <View testID="flight-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: hands.x - ((tall * 80) / 132) * 0.5, top: size * 0.36 }}>
      <Islander view="front" pose="cheer" look={look} size={tall} />
    </View>
    <View style={{ position: 'absolute', left: hands.x - 60 * k, top: hands.y - 44 * k }}><GliderArt design={design} width={gliderWidth} /></View>
    <View style={{ position: 'absolute', left: size * 0.08, top: size * 0.08 }}><TaviArt width={size * 0.3} cheer={happy} /></View>
  </View>;
}

/** Where the ride sits in the shelf and Home icon, as fractions of its size: a little tipped up, climbing. */
export const SHELF_RIDE = { left: 0.03, top: 0.11, width: 0.94, tilt: '-8deg' } as const;

/**
 * The shelf and Home icon once the whole game is on (src/arcade/shelfArt.tsx). With the ride (#466; every mode plays
 * the new flight and rides, play/rideLook.ts `wholeGameRides`, as the closet and the tagline read it): the child's
 * own Islander riding Tavi in the Pandanus Weave saddle every child starts with, climbing, from the ride's own drawing
 * (`RideArt`). Without it: the woven pandanus glider climbing, Tavi a little behind and above it, and no Islander.
 * Tavi wears no hat in either.
 */
export function FlightShelfArt({ size }: { size: number }) {
  if (wholeGameRides()) {
    return <View testID="flight-shelf-ride" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * SHELF_RIDE.left, top: size * SHELF_RIDE.top, transform: [{ rotate: SHELF_RIDE.tilt }] }}>
        <RideArt design={flightGlider('island')} width={size * SHELF_RIDE.width} rider />
      </View>
    </View>;
  }
  return <View testID="flight-shelf-art" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 512 512" accessible={false}>
      <G transform={SHELF_PLACES.glider}>{paths(gliderShapes(flightGlider('island')))}</G>
      <G transform={SHELF_PLACES.tavi}>{paths(taviShapes())}</G>
    </Svg>
  </View>;
}
