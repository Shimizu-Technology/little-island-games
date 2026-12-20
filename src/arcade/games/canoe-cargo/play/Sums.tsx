/**
 * Number Voyage's live row sums on the 3D board (spec: "Number Voyage sum bar"). They read the rules'
 * own `cargoRowPreview` through the round's HUD, and never add anything up themselves. Portrait puts
 * them in the fixed 44 pt band under the hold, landscape in the right dock's sum card (layout.ts
 * `sumLayout`). A row that makes the sum glows warm gold and also says "✓ match", and a row already past
 * it turns pale slate and also says "past", so each reads without its colour; VoiceOver hears every row in
 * one sentence when it reads the band, and voice.ts says the rows once the bundle stays put, so the band
 * has no live region of its own.
 */
import React from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import type { CargoRowPreview } from '../cargo/voyage';
import type { HarborFraming, Rect } from '../three/view';
import { SUM_LINE_HEIGHT, SUM_TEXT_PAD, SUM_TEXT_SCALE, sumLayout } from './layout';
import { rowPast, rowsLabel, rowWords, rowWordsShort, sumGoalLine } from './words';

const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });
/** The sum card's border. Its rows are placed inside that border, so they are moved back by it to sit where the layout put them. */
const CARD_BORDER = 1;

export function CargoSums({ framing, rows, sum }: { framing: HarborFraming; rows: readonly CargoRowPreview[]; sum: number }) {
  const layout = sumLayout(framing, rows.length);
  if (!layout) return null;
  const card = framing.orientation === 'landscape' ? framing.items.find((i) => i.id === 'sums')?.rect : null;
  const text = (style: TextStyle) => ({ ...style, fontSize: layout.font, lineHeight: Math.round(layout.font * SUM_LINE_HEIGHT) });
  return <View pointerEvents="none" testID="cargo3d-sums" accessible accessibilityLabel={rowsLabel(rows, sum)}
    style={card ? [at(card), styles.card] : at(layout.area)}>
    {(rows.length ? rows : [null]).slice(0, 4).map((r, i) => {
      const slot = layout.slots[i], place = card
        ? { ...slot.rect, x: slot.rect.x - card.x - CARD_BORDER, y: slot.rect.y - card.y - CARD_BORDER }
        : { ...slot.rect, x: slot.rect.x - layout.area.x, y: slot.rect.y - layout.area.y };
      const words = r ? (slot.short ? rowWordsShort(r, sum) : rowWords(r, sum)) : sumGoalLine(sum);
      const past = r !== null && rowPast(r, sum);
      return <View key={i} testID={r?.match ? 'cargo3d-sum-match' : past ? 'cargo3d-sum-past' : 'cargo3d-sum-row'} style={[at(place), styles.row, r?.match ? styles.match : r?.complete ? styles.miss : past ? styles.past : null]}>
        <Text maxFontSizeMultiplier={SUM_TEXT_SCALE} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
          style={text(r?.match ? styles.matchText : past ? styles.pastText : styles.rowText)}>{words}</Text>
      </View>;
    })}
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  card: { borderRadius: 12, backgroundColor: 'rgba(16,47,57,.72)', borderWidth: CARD_BORDER, borderColor: 'rgba(247,205,131,.8)' },
  row: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: SUM_TEXT_PAD, borderRadius: 10, backgroundColor: 'rgba(16,47,57,.82)', overflow: 'hidden' },
  // A full row that makes the sum: warm gold, dark words. A full row that misses: a muted rim.
  match: { backgroundColor: '#FFD15C', borderWidth: 1, borderColor: '#FFF4C7' },
  miss: { borderWidth: 1, borderColor: 'rgba(255,255,255,.45)' },
  // A row still filling whose total is past the sum: a quiet pale slate, no red and no alarm.
  past: { backgroundColor: '#C9D6DE', borderWidth: 1, borderColor: '#8FA5B2' },
  pastText: { color: '#173D4A', fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center' },
  rowText: { color: '#FFF8E8', fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center' },
  matchText: { color: '#173D4A', fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center' },
  target: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  targetText: { color: '#FFE08A', fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
};

/** Landscape Number Voyage: the level's sum in its pill at the top of the right dock. */
export function SumTarget({ framing, sum }: { framing: HarborFraming; sum: number }) {
  const item = framing.orientation === 'landscape' ? framing.items.find((i) => i.id === 'target') : null;
  if (!item) return null;
  return <View pointerEvents="none" testID="cargo3d-sum-target" accessible accessibilityLabel={`Make rows that add up to ${sum}`} style={[at(item.rect), styles.card, styles.target]}>
    <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={styles.targetText}>{`Make ${sum}`}</Text>
  </View>;
}
