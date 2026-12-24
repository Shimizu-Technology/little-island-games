/**
 * Rio on the order card (order p1.10; spec-tall-order "Rio", L124, L189): a wild Pacific reef heron of our own design,
 * slate grey with a pale throat, a long yellow beak and long legs, standing in profile and facing the card's fruit. Rio
 * shows each order there, and cheers when an order is finished and at the end: wings up and beak raised in a call.
 * With motion Rio also hops once as the cheer begins; with Reduce Motion the cheer is that still change alone, never a
 * hop. Rio is drawn only inside the card, which never covers the play envelope, so Rio is never in the play envelope.
 *
 * Plain views only, so the picture needs no SVG renderer and draws the same on every platform.
 */
import React from 'react';
import { View } from 'react-native';
import { RIO_GREY } from '../three/pieces';
import { ticks } from '../order/tuning';

/** How long Rio cheers after an order is finished, and how long the one hop of that cheer takes. */
export const RIO_CHEER_SECONDS = 0.8, RIO_HOP_SECONDS = 0.4;
/** The hop's height, in points at the card's 36 pt picture. */
export const RIO_HOP = 3;
const DARK = '#4A555E', LEG = '#C2B35C', BEAK = '#D8B84A', THROAT = '#EDEDE6', EYE = '#1E2428';

export type RioPose = { readonly cheering: boolean; readonly lift: number };
/**
 * Rio's pose `since` ticks after the last order was finished (-1: none yet), or cheering throughout once the
 * round has ended. The hop is one rise and fall over RIO_HOP_SECONDS; none under Reduce Motion.
 */
export function rioPose(since: number, ended: boolean, reducedMotion: boolean): RioPose {
  const cheering = ended || (since >= 0 && since < ticks(RIO_CHEER_SECONDS));
  const hopping = !reducedMotion && !ended && since >= 0 && since < ticks(RIO_HOP_SECONDS);
  return { cheering, lift: hopping ? Math.sin((Math.PI * since) / ticks(RIO_HOP_SECONDS)) * RIO_HOP : 0 };
}

/** Rio's picture, `size` points square (designed at 36). */
export function RioPicture({ size, pose }: { size: number; pose: RioPose }) {
  const k = size / 36, p = (n: number) => n * k;
  const part = (left: number, top: number, width: number, height: number, color: string, extra: object = {}) =>
    ({ position: 'absolute' as const, left: p(left), top: p(top), width: p(width), height: p(height), backgroundColor: color, ...extra });
  const up = pose.cheering;
  return (
    <View testID={up ? 'order-card-rio-cheer' : 'order-card-rio-still'} style={{ width: size, height: size, transform: [{ translateY: -pose.lift * k }] }}>
      {/* Long legs, then the tail and the body, leaning forward a little. */}
      <View style={part(14, 24, 1.6, 11, LEG)}/>
      <View style={part(18, 24, 1.6, 11, LEG, { transform: [{ rotate: '8deg' }] })}/>
      <View style={part(2, 18, 9, 4, DARK, { borderRadius: p(2), transform: [{ rotate: '18deg' }] })}/>
      <View style={part(6, 15, 18, 11, RIO_GREY, { borderRadius: p(6), transform: [{ rotate: '-14deg' }] })}/>
      {/* The wing: folded along the body, or raised in the cheer. */}
      <View testID="order-card-rio-wing" style={part(8, up ? 9 : 16, 13, 6, DARK, { borderRadius: p(4), transform: [{ rotate: up ? '-38deg' : '-12deg' }] })}/>
      {/* The neck, the head with its pale throat and eye, and the beak, raised to call in the cheer. */}
      <View style={part(19, 6, 4, 13, RIO_GREY, { borderRadius: p(2), transform: [{ rotate: '16deg' }] })}/>
      <View style={part(19, 2, 8, 7, RIO_GREY, { borderRadius: p(4) })}/>
      <View style={part(21.5, 7, 4, 3, THROAT, { borderRadius: p(1.5) })}/>
      <View style={part(23.5, 3.6, 1.8, 1.8, EYE, { borderRadius: p(1) })}/>
      <View testID="order-card-rio-beak" style={part(25.5, up ? 3.6 : 5, 10, 2.2, BEAK, { borderRadius: p(1), transform: [{ rotate: up ? '-20deg' : '4deg' }] })}/>
    </View>
  );
}
