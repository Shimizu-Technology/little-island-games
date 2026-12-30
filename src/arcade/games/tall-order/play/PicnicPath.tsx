/**
 * The picnic path on the order card (order p1.27c; play/progress.ts): a small Islander, tray held up with a fruit on
 * it, on a short sandy path of dots to a checked picnic blanket with a basket. The Islander stands `progress` of the
 * way along and is on the blanket at 1. The dots behind are trodden darker. Nothing moves on its own, blinks or
 * changes colour as time runs out: the picture only follows the round.
 *
 * Our own drawing, in plain views like Rio's (Rio.tsx), so it needs no SVG renderer and draws the same everywhere. The
 * Islander wears the Islander's default colours (islander/look.ts) and the blanket the 3D picnic's (three/pieces.ts).
 */
import React from 'react';
import { View } from 'react-native';
import { defaultLook, hairColors, outfitDefaults, skinTones } from '../../../../islander/look';
import { CARD_INK } from './cardLook';

const SKIN = skinTones[defaultLook.skinTone], HAIR = hairColors[defaultLook.hairColor], CLOTHES = outfitDefaults[defaultLook.outfit];
const SAND = '#F2E2BC', DOT = '#D9BE86', TRODDEN = '#A9814A', TRAY = '#9A6B3C', FRUIT = '#F29B30';
const RED = '#E25E4C', CREAM = '#FFF6E4', BASKET = '#B07A42';
/** The blanket's size, the Islander's width, and the gap between the path's dots, in points. */
export const BLANKET = { w: 24, h: 9 } as const;
export const WALKER_W = 14;
const STEP = 7;

/** Where the Islander's middle stands on a path `width` wide at `progress`: from the path's start to the blanket's middle. */
export function walkerX(width: number, progress: number) {
  const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0, start = WALKER_W / 2, end = width - 2 - BLANKET.w / 2;
  return start + p * Math.max(0, end - start);
}

export function PicnicPath({ width, height, progress }: { width: number; height: number; progress: number }) {
  const ground = height - 9, x = walkerX(width, progress), blanketX = width - 2 - BLANKET.w;
  const dots: number[] = [];
  for (let d = 4; d < blanketX - 2; d += STEP) dots.push(d);
  const abs = (left: number, top: number, w: number, h: number, color: string, extra: object = {}) =>
    ({ position: 'absolute' as const, left, top, width: w, height: h, backgroundColor: color, ...extra });
  // The Islander, drawn from the feet (on the ground) up to the fruit on the tray held over their head.
  const l = x - WALKER_W / 2;
  return (
    <View testID="order-path-picture" style={{ width, height }}>
      <View style={abs(0, ground - 3, width, 7, SAND, { borderRadius: 3.5 })}/>
      {dots.map(d => <View key={d} testID={d < x ? 'order-path-trodden' : 'order-path-dot'} style={abs(d, ground - 1, 3, 3, d < x ? TRODDEN : DOT, { borderRadius: 1.5 })}/>)}
      <View testID="order-path-blanket" style={abs(blanketX, ground - BLANKET.h / 2, BLANKET.w, BLANKET.h, CREAM, { borderRadius: 2, borderWidth: 1.2, borderColor: CARD_INK, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' })}>
        {Array.from({ length: 8 }, (_, i) => <View key={i} style={{ width: '25%', height: '50%', backgroundColor: (i + Math.floor(i / 4)) % 2 ? CREAM : RED }}/>)}
      </View>
      <View style={abs(blanketX + BLANKET.w - 9, ground - BLANKET.h / 2 - 4, 7, 5, BASKET, { borderRadius: 1.5, borderWidth: 1, borderColor: CARD_INK })}/>
      <View testID="order-path-islander" style={{ position: 'absolute', left: l, top: ground - 34, width: WALKER_W, height: 34 }}>
        {/* The fruit on the tray, the tray, and the arms holding it up. */}
        <View style={abs(4.5, 0, 5, 5, FRUIT, { borderRadius: 2.5, borderWidth: 1, borderColor: CARD_INK })}/>
        <View style={abs(0, 5, WALKER_W, 2.4, TRAY, { borderRadius: 1.2 })}/>
        <View style={abs(2.2, 6.5, 1.8, 9, SKIN, { borderRadius: 0.9 })}/>
        <View style={abs(10, 6.5, 1.8, 9, SKIN, { borderRadius: 0.9 })}/>
        {/* The head with its hair and ponytail. */}
        <View style={abs(3.5, 9, 7, 7, SKIN, { borderRadius: 3.5, borderWidth: 1, borderColor: CARD_INK })}/>
        <View style={abs(3.5, 8.6, 7, 3.2, HAIR, { borderTopLeftRadius: 3.5, borderTopRightRadius: 3.5 })}/>
        <View style={abs(10, 10, 2.6, 4.5, HAIR, { borderRadius: 1.3 })}/>
        {/* The shirt, the shorts, and the legs down to the path. */}
        <View style={abs(3, 16, 8, 8, CLOTHES.primary, { borderRadius: 2.5, borderWidth: 1, borderColor: CARD_INK })}/>
        <View style={abs(3.5, 23, 7, 3.5, CLOTHES.secondary, { borderRadius: 1 })}/>
        <View style={abs(4.3, 26, 2.2, 8, SKIN, { borderRadius: 1 })}/>
        <View style={abs(7.5, 26, 2.2, 8, SKIN, { borderRadius: 1 })}/>
      </View>
    </View>
  );
}
