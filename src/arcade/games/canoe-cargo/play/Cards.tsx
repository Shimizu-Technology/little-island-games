import React from 'react';
import { Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import { bundleCells, bundles, type CargoPiece } from '../cargo/bundles';
import { COMMODITY_COLOURS } from '../three/look';
import type { Rect } from '../three/view';
import { cardLayout } from './layout';

/** A bundle drawn small and flat, unturned, in its commodity's colours. */
export function MiniBundle({ piece, cell }: { piece: CargoPiece; cell: number }) {
  const cells = bundleCells({ bundle: piece.bundle, turn: 0 });
  const rows = cells.map(([r]) => r), cols = cells.map(([, c]) => c);
  const top = Math.min(...rows), left = Math.min(...cols);
  const colour = COMMODITY_COLOURS[piece.kind];
  return <View testID={`cargo3d-mini-${bundles[piece.bundle].id}`} style={{ width: (Math.max(...cols) - left + 1) * cell, height: (Math.max(...rows) - top + 1) * cell }}>
    {cells.map(([r, c], i) => <View key={i} style={{ position: 'absolute', left: (c - left) * cell, top: (r - top) * cell, width: cell - 1, height: cell - 1, borderRadius: Math.max(2, cell * 0.18), backgroundColor: colour.body, borderWidth: 1, borderColor: colour.dark }}/>)}
  </View>;
}

const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });

/** Deck (Hold): one bundle tucked aside, swapped on the press itself. Used once per bundle until it lands. */
export function DeckCard({ rect, held, used, cell, disabled, onPress }: { rect: Rect; held: CargoPiece | null; used: boolean; cell: number; disabled: boolean; onPress: () => void }) {
  const label = held ? `Deck holds the ${bundles[held.bundle].name}${used ? ', used until this bundle lands' : ', tap to swap'}` : `Deck is empty${used ? '' : ', tap to tuck this bundle aside'}`;
  return <Pressable testID="cargo3d-deck" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || used }} disabled={disabled}
    onPressIn={onPress} style={[at(rect), styles.card, used && styles.used]}>
    <Text maxFontSizeMultiplier={1.2} style={styles.label}>DECK</Text>
    <View style={styles.slot}>{held ? <MiniBundle piece={held} cell={cardLayout(rect, [held], cell).cell}/> : null}</View>
  </Pressable>;
}

/** Next: the bundles coming, in order (2 in a level, 3 compact in Free Play). */
export function NextCard({ rect, next, cell }: { rect: Rect; next: readonly CargoPiece[]; cell: number }) {
  // Side by side or stacked, whichever fits the card with bigger cells (layout.ts).
  const fit = cardLayout(rect, next, next.length > 2 ? cell * 0.72 : cell);
  return <View testID="cargo3d-next" pointerEvents="none" accessible accessibilityLabel={`Next: ${next.map(p => bundles[p.bundle].name).join(', then ')}`} style={[at(rect), styles.card]}>
    <Text maxFontSizeMultiplier={1.2} style={styles.label}>NEXT</Text>
    <View testID="cargo3d-next-slot" style={[styles.slot, { flexDirection: fit.direction, gap: fit.gap }]}>
      {next.map((p, i) => <MiniBundle key={i} piece={p} cell={fit.cell}/>)}
    </View>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  card: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4, overflow: 'hidden', borderRadius: 14, backgroundColor: 'rgba(30,72,82,.78)', borderWidth: 1, borderColor: 'rgba(247,205,131,.8)' },
  used: { opacity: 0.6 },
  label: { color: '#FFF4C7', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
};
