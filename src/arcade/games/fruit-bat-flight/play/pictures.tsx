/**
 * Fruit Bat Flight's pictures (spec: Everything around the game; p2.09, issue #193; amendment 2, #463). The level
 * card, map and Pause sheet show the child's own Islander riding Tavi in the saddle the saved outfit maps to
 * (three/gliders.ts), and the result shows Tavi in that saddle beside the Islander already there. The shelf and Home
 * icon (#466) is the child's own Islander riding Tavi in the Pandanus Weave saddle, from the same drawing
 * (play/drawing.ts). The Islander keeps the child's own look, and Tavi wears no hat and no badge, whatever the outfit.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';
import { flightGlider } from '../three/gliders';
import type { GliderDesign } from '../three/glider';
import { RIDE_BOX, RIDE_SEAT, rideShapes, type Shape } from './drawing';

const paths = (shapes: readonly Shape[]) => shapes.map((s, i) => <Path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.stroke ? s.width ?? 1 : undefined}
  strokeLinecap={s.stroke ? 'round' : undefined} strokeLinejoin={s.stroke ? 'round' : undefined} opacity={s.opacity} />);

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
 * The pictures beside the child's Islander (Art.tsx's `companionArt`): the ride fills the medallion's middle. With
 * `alone` true (the result card, where the Islander already stands), Tavi in the saddle, a little smaller.
 */
export function FlightCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const design = flightGlider(outfit),
    width = size * (alone ? 0.86 : 0.96);
  return <View testID={alone ? 'flight-ride-alone' : 'flight-ride-pair'} accessible={false} pointerEvents="none" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <RideArt design={design} width={width} rider={!alone} cheer={happy} />
  </View>;
}

/** Where the ride sits in the shelf and Home icon, as fractions of its size: a little tipped up, climbing. */
export const SHELF_RIDE = { left: 0.03, top: 0.11, width: 0.94, tilt: '-8deg' } as const;

/**
 * The shelf and Home icon (src/arcade/shelfArt.tsx; #466): the child's own Islander riding Tavi in the Pandanus Weave
 * saddle every child starts with, climbing, from the ride's own drawing (`RideArt`). Tavi wears no hat.
 */
export function FlightShelfArt({ size }: { size: number }) {
  return <View testID="flight-shelf-ride" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * SHELF_RIDE.left, top: size * SHELF_RIDE.top, transform: [{ rotate: SHELF_RIDE.tilt }] }}>
      <RideArt design={flightGlider('island')} width={size * SHELF_RIDE.width} rider />
    </View>
  </View>;
}
