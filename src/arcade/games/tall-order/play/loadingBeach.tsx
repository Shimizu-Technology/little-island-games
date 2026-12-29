/**
 * The board's place while its 3D code loads (play/entry.tsx's Suspense fallback; order p1.24): the beach painted flat,
 * framed exactly as the board will frame it (play/Board.tsx, `orderFraming`, with Number Stand's two-slot card), so the board takes its place with no move.
 */
import React from 'react';
import { useWindowDimensions } from 'react-native';
import type { Atmosphere } from '../../../../home/atmosphere';
import type { OrderLevel } from '../order/levels';
import { numberLevel, type NumberLevel } from '../order/number';
import { OrderBackdrop } from './Backdrop';
import { orderFraming, type Insets } from './framing';

export function OrderLoadingBeach({ level, width, height, overlayTop, overlayInsets, atmosphere }: { level: OrderLevel | NumberLevel | 'endless'; width: number; height: number; overlayTop?: number; overlayInsets?: Partial<Insets>; atmosphere?: Atmosphere }) {
  const { fontScale } = useWindowDimensions();
  const { top = 0, bottom = 0, left = 0, right = 0 } = overlayInsets ?? {};
  const frame = orderFraming(width, height, { top, bottom, left, right }, fontScale ?? 1, level === 'endless', overlayTop, level !== 'endless' && numberLevel(level.id) ? 2 : undefined);
  return <OrderBackdrop frame={frame} atmosphere={atmosphere}/>;
}
