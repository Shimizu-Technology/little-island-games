/**
 * One fruit kind's picture on the order card (order p1.16), from its drawing in cardLook.ts: each group of rounded boxes
 * drawn in ink, `CARD_OUTLINE` larger all round, then in its colour on top. Plain views only, as Rio's picture is, so it
 * needs no SVG renderer and draws the same on every platform. The picture is `size` points square and keeps that size
 * at every text size.
 */
import React from 'react';
import { View } from 'react-native';
import type { FruitKind } from '../order/levels';
import { CARD_INK, CARD_OUTLINE, CARD_PICTURES, CARD_UNITS, type PictureBox } from './cardLook';

export function CardFruit({ kind, size }: { kind: FruitKind; size: number }) {
  const k = size / CARD_UNITS;
  const draw = (p: PictureBox, grow: number, fill: string, key: string) => <View key={key} style={{
    position: 'absolute', left: (p.x - p.w / 2 - grow) * k, top: (p.y - p.h / 2 - grow) * k, width: (p.w + 2 * grow) * k, height: (p.h + 2 * grow) * k,
    borderRadius: (p.r + grow) * k, backgroundColor: fill, transform: [{ rotate: `${p.turn}deg` }],
  }}/>;
  return <View testID={`order-card-fruit-${kind}`} style={{ width: size, height: size }}>
    {CARD_PICTURES[kind].map((group, g) => <React.Fragment key={g}>
      {group.map((p, i) => draw(p, CARD_OUTLINE, CARD_INK, `ink-${i}`))}
      {group.map((p, i) => draw(p, 0, p.fill, `fill-${i}`))}
    </React.Fragment>)}
  </View>;
}
