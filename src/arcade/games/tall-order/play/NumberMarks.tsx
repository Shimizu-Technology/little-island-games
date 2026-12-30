/**
 * Number Stand's marks (order p2.07; play/numberLook.ts): a number as dots up to 5 or a numeral above, drawn in plain
 * views so it draws the same on every platform; and Rio's card for Number Stand, the target and the running total side
 * by side in the same marks, in the card's slots (framing.ts `cardSlots` with two places). The target stands in a ring,
 * Rio holding it out; the total beside it grows with each catch and stays put on a bounce. The marks keep their size at
 * every text size, as the card's pictures do. Under Rio, the score: the targets made so far.
 */
import React from 'react';
import { Text, View } from 'react-native';
import type { OrderCard as Card, OrderState } from '../order/engine';
import { numberLevel, numberOf } from '../order/number';
import { bottomAt } from '../order/plan';
import { FRUIT_SIZE } from '../order/tuning';
import { CARD, cardScoreSize, cardSlots, fruitShown, toScreen, type Box, type OrderFraming } from './framing';
import { CARD_INK } from './cardLook';
import { CARD_MARK_BACKGROUND, CARD_MARK_INK, DOT_SIZE, FRUIT_MARK, NUMBER_INK, NUMERAL_SIZE, numberMark } from './numberLook';
import { RioPicture, type RioPose } from './Rio';

/** One number's mark in a `size` square: its dots, or its numeral, in `ink`. */
export function NumberMark({ value, size, ink, testID }: { value: number; size: number; ink: string; testID?: string }) {
  const mark = numberMark(value), d = DOT_SIZE * size;
  return <View testID={testID ?? 'order-number-mark'} style={{ width: size, height: size }}>
    {'dots' in mark
      ? mark.dots.map((p, i) => <View key={i} testID="order-number-dot" style={{ position: 'absolute', left: p.x * size - d / 2, top: p.y * size - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: ink }}/>)
      : <Text testID="order-number-numeral" allowFontScaling={false} numberOfLines={1} style={{ width: size, height: size, lineHeight: size, textAlign: 'center', fontSize: NUMERAL_SIZE * size, fontWeight: '900', color: ink }}>{mark.numeral}</Text>}
  </View>;
}

/**
 * Each falling fruit's number over its middle, from levels 3 on (levels 1-2 drop plain fruit), through a window at the
 * playfield's top edge as the fruit come in by. It draws over the 3D beach and the stand-in alike: the fruit plane maps
 * exactly onto the view seam (three/view.ts), so a mark sits on its fruit at every size. `cam` is the camera's bottom.
 */
export function FallingNumbers({ state: s, frame, cam }: { state: OrderState; frame: OrderFraming; cam: number }) {
  const level = numberLevel(s.level), plan = s.number;
  if (!plan || !level || level.top === 1) return null;
  const size = frame.fruit * FRUIT_MARK;
  return <View testID="order-number-window" pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop, bottom: 0, overflow: 'hidden' }}>
    {s.fruit.map(f => {
      const bottom = bottomAt(f.from, f.at, s.tick, f.fall), p = toScreen(frame, f.x, bottom + FRUIT_SIZE / 2, cam);
      return fruitShown(frame, f.x, bottom, cam) ? <View key={f.n} testID="order-number-fruit" style={{ position: 'absolute', left: p.x - size / 2, top: p.y - frame.fieldTop - size / 2 }}>
        <NumberMark value={numberOf(plan, f.n)} size={size} ink={NUMBER_INK}/>
      </View> : null;
    })}
  </View>;
}

/** Rio's card in Number Stand: Rio, the target in its ring and the total beside it, and the score under Rio. */
export function NumberCard({ frame, card, score, rio }: { frame: OrderFraming; card: Card; score: number; rio: RioPose }) {
  const c = frame.card, slots = cardSlots(2, frame.cardText);
  const at = (b: Box) => ({ position: 'absolute' as const, left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 });
  const inner = CARD.picture - 8;
  return (
    // Hidden from screen readers, as the order card is: the board's own label carries the round (order p2.08 gives
    // Number Stand its own words and waiting row).
    <View testID="order-card" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: c.x0, top: c.y0, width: c.x1 - c.x0, height: c.y1 - c.y0, borderRadius: 14, backgroundColor: CARD_MARK_BACKGROUND }}>
      <View testID="order-card-rio" style={at(slots.rio)}>
        <RioPicture size={CARD.rio} pose={rio}/>
      </View>
      <View testID="order-number-target" style={{ ...at(slots.pictures[0]), alignItems: 'center', justifyContent: 'center', borderRadius: CARD.picture / 2, borderWidth: 2.5, borderColor: CARD_INK }}>
        <NumberMark value={card.need} size={inner} ink={CARD_MARK_INK} testID="order-number-target-mark"/>
      </View>
      <View testID="order-number-total" style={{ ...at(slots.pictures[1]), alignItems: 'center', justifyContent: 'center' }}>
        <NumberMark value={card.got} size={inner} ink={CARD_MARK_INK} testID="order-number-total-mark"/>
      </View>
      <Text testID="order-card-score" numberOfLines={1} maxFontSizeMultiplier={CARD.textMax} style={{ ...at(slots.score), fontSize: cardScoreSize(score, frame.cardText), lineHeight: CARD.scoreLine, color: CARD_MARK_INK }}>{`${score}`}</Text>
    </View>
  );
}
