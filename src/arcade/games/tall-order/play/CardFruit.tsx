/**
 * One fruit kind's picture on the order card (order p1.16), from its drawing in cardLook.ts: each group of parts drawn
 * in ink, `CARD_OUTLINE` larger all round (`inkOf`), then in its colour on top. A rounded box is a view with rounded
 * corners; a triangle (the star's sharp points, order p1.23) is a view with no content whose bottom border is the
 * colour and whose side borders are clear (`triangleStyle`), each border a whole number of device pixels. Plain views
 * only, as Rio's picture is, so it needs no SVG renderer and draws the same on every platform. The picture is `size`
 * points square and keeps that size at every text size.
 */
import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { FruitKind } from '../order/levels';
import { CARD_INK, CARD_OUTLINE, CARD_PICTURES, CARD_UNITS, inkOf, isTriangle, triangleStyle, type PicturePart } from './cardLook';

export function CardFruit({ kind, size }: { kind: FruitKind; size: number }) {
  // The screen's pixels a point (PixelRatio.get()'s value), read with the window; toDevicePixels takes 1 where a host
  // gives none.
  const scale = useWindowDimensions().scale;
  const k = size / CARD_UNITS;
  const draw = (p: PicturePart, key: string) => {
    if (isTriangle(p)) {
      const t = triangleStyle(p, k, scale);
      return <View key={key} style={{
        position: 'absolute', left: t.left, top: t.top, width: 0, height: 0,
        borderStyle: 'solid', borderTopWidth: 0, borderBottomWidth: t.bottomWidth, borderLeftWidth: t.leftWidth, borderRightWidth: t.rightWidth,
        borderBottomColor: p.fill, borderLeftColor: 'transparent', borderRightColor: 'transparent', transform: [{ rotate: `${t.turn}deg` }],
      }}/>;
    }
    return <View key={key} style={{
      position: 'absolute', left: (p.x - p.w / 2) * k, top: (p.y - p.h / 2) * k, width: p.w * k, height: p.h * k,
      borderRadius: p.r * k, backgroundColor: p.fill, transform: [{ rotate: `${p.turn}deg` }],
    }}/>;
  };
  return <View testID={`order-card-fruit-${kind}`} style={{ width: size, height: size }}>
    {CARD_PICTURES[kind].map((group, g) => <React.Fragment key={g}>
      {group.flatMap((p, i) => inkOf(p, CARD_OUTLINE, CARD_INK).map((q, j) => draw(q, `ink-${i}-${j}`)))}
      {group.map((p, i) => draw(p, `fill-${i}`))}
    </React.Fragment>)}
  </View>;
}
