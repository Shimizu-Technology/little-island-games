/**
 * The board, loaded the first time a round needs it. The entry imports this file, which needs nothing but React and the
 * lagoon's sky colours (three/sky.ts, pure), so nothing of the round (three, the GL surface, the gesture worklets) loads
 * with the app's game list.
 *
 * splash p1.21: while the board loads, the round's place shows the lagoon's plain sky colour for Home's sky (`plainSky`),
 * never the arcade's shared 2D scene behind it.
 */
import React, { lazy, Suspense } from 'react';
import { View } from 'react-native';
import { plainSky } from '../three/sky';
import type { SplashBoardProps } from './Board';
import { FirstFrameWait } from '../../../kit3d/firstFrame';

const Board = lazy(() => import('./Board').then(m => ({ default: m.SplashBoard })));

/** The lagoon's plain sky over the round's whole place: the board's backdrop, and what shows while it loads. */
export function SplashBackdrop({ atmosphere, testID }: { atmosphere?: SplashBoardProps['atmosphere']; testID: string }) {
  return <View pointerEvents="none" testID={testID} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: plainSky(atmosphere?.timeOfDay) }}/>;
}

export function LazySplashBoard(p: SplashBoardProps) {
  return <Suspense fallback={<><SplashBackdrop atmosphere={p.atmosphere} testID="splash-loading"/><FirstFrameWait/></>}><Board {...p}/></Suspense>;
}
