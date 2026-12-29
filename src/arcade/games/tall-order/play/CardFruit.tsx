/**
 * One fruit kind's picture on the order card (order p1.16), from its drawing in cardLook.ts: each group of parts drawn
 * in ink, `CARD_OUTLINE` larger all round (`inkOf`), then in its colour on top. Each part is a view with rounded
 * corners. Plain views only, as Rio's picture is, so it needs no SVG renderer and draws the same on every platform. The
 * picture is `size` points square and keeps that size at every text size.
 */
import React from 'react';
import { View } from 'react-native';
import type { FruitKind } from '../order/levels';
import { CARD_INK, CARD_OUTLINE, CARD_PICTURES, CARD_UNITS, inkOf, type PicturePart } from './cardLook';

export function CardFruit({ kind, size }: { kind: FruitKind; size: number }) {
  const k = size / CARD_UNITS;
  const draw = (p: PicturePart, key: string) => <View key={key} style={{
    position: 'absolute', left: (p.x - p.w / 2) * k, top: (p.y - p.h / 2) * k, width: p.w * k, height: p.h * k,
    borderRadius: p.r * k, backgroundColor: p.fill, transform: [{ rotate: `${p.turn}deg` }],
  }}/>;
  return <View testID={`order-card-fruit-${kind}`} style={{ width: size, height: size }}>
    {CARD_PICTURES[kind].map((group, g) => <React.Fragment key={g}>
      {group.flatMap((p, i) => inkOf(p, CARD_OUTLINE, CARD_INK).map((q, j) => draw(q, `ink-${i}-${j}`)))}
      {group.map((p, i) => draw(p, `fill-${i}`))}
    </React.Fragment>)}
  </View>;
}
