/**
 * The play beach painted flat (order p1.24): Home's sky, the sea, its foam and the sand to every corner, where the 3D
 * beach draws them before the camera climbs (three/view.ts, `beachLines`), with the shallows and the headland (order
 * p1.27b). It lies under the board's GL view, and it is
 * the board's Suspense fallback while its 3D code loads (play/entry.tsx). The GL view shows nothing until its first
 * picture reaches the screen, and the round's cover waits for that only so long (ArcadeScreen's limit): on a slow
 * device the round can show first. Then the child sees this beach, never an empty sky, and the 3D beach draws over it
 * in place. It imports no three, so the arcade table and the fallback load no 3D code.
 */
import React from 'react';
import { View } from 'react-native';
import type { Atmosphere } from '../../../../home/atmosphere';
import { SKY_LOOKS } from '../three/sky';
import { beachLines, HEADLAND_ACROSS, type ViewFrame } from '../three/view';

/** The beach's colours under each sky, as the 3D beach's light draws them (the day's measured from build 41's video; sunset and night tinted as the scenery is). */
export const BACKDROP_LOOKS = {
  day: { sea: '#4FA9B2', foam: '#E1DECE', sand: '#E6CC90', shallows: '#6CBDBF', headland: '#8DBE8F' },
  sunset: { sea: '#5AA0AE', foam: '#EED8CC', sand: '#EAC596', shallows: '#79B8BC', headland: '#97BC93' },
  night: { sea: '#1B3F64', foam: '#565D7D', sand: '#514E55', shallows: '#26506F', headland: '#344A5C' },
} as const;
/** The foam's depth on screen, in points: the 3D foam is a thin line where the sea meets the sand. */
const FOAM = 3;

export function OrderBackdrop({ frame, atmosphere }: { frame: ViewFrame; atmosphere?: Atmosphere }) {
  const sky = atmosphere?.timeOfDay ?? 'day', look = BACKDROP_LOOKS[sky];
  const { horizon, foam, shallows, headland } = beachLines(frame), top = Math.max(0, horizon), shore = Math.max(top, foam);
  // The shallows' band (three/scenery.ts, painted flat at its middle tone), and the headland on the horizon at its height.
  const shallowTop = Math.min(shore, Math.max(top, shallows)), head = Math.max(0, top - Math.max(0, headland));
  const headLeft = frame.width * (0.5 + HEADLAND_ACROSS[0]);
  return <View testID="order-backdrop" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: frame.width, height: frame.height, backgroundColor: SKY_LOOKS[sky].beach }}>
    <View testID="order-backdrop-sea" style={{ position: 'absolute', left: 0, right: 0, top, height: Math.max(0, shore - top), backgroundColor: look.sea }}/>
    <View testID="order-backdrop-shallows" style={{ position: 'absolute', left: 0, right: 0, top: shallowTop, height: Math.max(0, shore - shallowTop), backgroundColor: look.shallows }}/>
    <View testID="order-backdrop-headland" style={{ position: 'absolute', left: headLeft, right: 0, top: top - head, height: head, backgroundColor: look.headland, borderTopLeftRadius: head, borderTopRightRadius: head * 0.6 }}/>
    <View testID="order-backdrop-sand" style={{ position: 'absolute', left: 0, right: 0, top: shore, bottom: 0, backgroundColor: look.sand }}/>
    <View testID="order-backdrop-foam" style={{ position: 'absolute', left: 0, right: 0, top: shore - FOAM / 2, height: FOAM, backgroundColor: look.foam }}/>
  </View>;
}
