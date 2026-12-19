import React, { useState } from 'react';
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import { bundleCells, bundles, type CargoPiece } from '../cargo/bundles';
import { COMMODITY_COLOURS, HARBOR_ACTORS } from '../three/look';
import type { Rect } from '../three/view';
import { cardLayout } from './layout';
import { PressGuard } from './pressGuard';
import { cardBundle } from './words';

/** The numeral on a card's bundle in Number Voyage: never under 10 pt, whatever the card's cell. */
const MINI_DIGIT = { min: 10, max: 13, perCell: 0.75 } as const;

/**
 * A bundle drawn small and flat, unturned, in its commodity's colours. In Number Voyage it carries its
 * value, which every parcel in the bundle shares, once, on a cream badge with a dark rim and numeral like
 * the parcels in the hold. The badge sits on the bundle's middle parcel and stays readable on small cells.
 */
export function MiniBundle({ piece, cell, numbered = false }: { piece: CargoPiece; cell: number; numbered?: boolean }) {
  const cells = bundleCells({ bundle: piece.bundle, turn: 0 });
  const rows = cells.map(([r]) => r), cols = cells.map(([, c]) => c);
  const top = Math.min(...rows), left = Math.min(...cols);
  const width = (Math.max(...cols) - left + 1) * cell, height = (Math.max(...rows) - top + 1) * cell;
  const colour = COMMODITY_COLOURS[piece.kind];
  // The parcel nearest the bundle's middle, so the badge always sits on the bundle, whatever its shape.
  const offMiddle = ([r, c]: readonly [number, number]) => Math.hypot(c - left + 0.5 - width / cell / 2, r - top + 0.5 - height / cell / 2);
  const [br, bc] = cells.reduce((best, c) => (offMiddle(c) < offMiddle(best) ? c : best));
  const font = Math.min(MINI_DIGIT.max, Math.max(MINI_DIGIT.min, Math.round(cell * MINI_DIGIT.perCell)));
  const disc = font + 6;
  return <View testID={`cargo3d-mini-${bundles[piece.bundle].id}`} style={{ width, height }}>
    {cells.map(([r, c], i) => <View key={i} style={{ position: 'absolute', left: (c - left) * cell, top: (r - top) * cell, width: cell - 1, height: cell - 1, borderRadius: Math.max(2, cell * 0.18), backgroundColor: colour.body, borderWidth: 1, borderColor: colour.dark }}/>)}
    {numbered ? <View testID="cargo3d-mini-value" style={{ position: 'absolute', left: (bc - left + 0.5) * cell - disc / 2, top: (br - top + 0.5) * cell - disc / 2, width: disc, height: disc, borderRadius: disc / 2,
      backgroundColor: HARBOR_ACTORS.badge, borderWidth: 1, borderColor: HARBOR_ACTORS.badgeRim, alignItems: 'center', justifyContent: 'center' }}>
      <Text maxFontSizeMultiplier={1} style={{ color: HARBOR_ACTORS.badgeDigit, fontSize: font, lineHeight: font + 2, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{`${piece.value}`}</Text>
    </View> : null}
  </View>;
}

const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });

/** Touch-down timing as the buttons have it: no press delay. */
const TIMING = Platform.OS === 'web' ? { delayPressIn: 0 } : { unstable_pressDelay: 0 };

/**
 * Deck (Hold): one bundle tucked aside, swapped on the press itself. Used once per bundle until it lands.
 * A browser can report a quick press only as a click, and a screen reader reports only an activation, so
 * those swap too, and never twice for one press (pressGuard.ts).
 */
export function DeckCard({ rect, held, used, cell, disabled, onPress, numbered = false }: { rect: Rect; held: CargoPiece | null; used: boolean; cell: number; disabled: boolean; onPress: () => void; numbered?: boolean }) {
  const label = held ? `Deck holds the ${cardBundle(bundles[held.bundle].name, numbered ? held.value : null)}${used ? ', used until this bundle lands' : ', tap to swap'}` : `Deck is empty${used ? '' : ', tap to tuck this bundle aside'}`;
  const [guard] = useState(() => new PressGuard());
  return <Pressable testID="cargo3d-deck" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || used }} disabled={disabled} {...TIMING}
    onPressIn={() => { guard.begin(); onPress(); }}
    onPressOut={() => guard.lift()}
    onPress={(e) => { if (guard.activates(e)) onPress(); }}
    onBlur={() => guard.lift()}
    style={[at(rect), styles.card, used && styles.used]}>
    <Text maxFontSizeMultiplier={1.2} style={styles.label}>DECK</Text>
    <View style={styles.slot}>{held ? <MiniBundle piece={held} cell={cardLayout(rect, [held], cell).cell} numbered={numbered}/> : null}</View>
  </Pressable>;
}

/** Next: the bundles coming, in order (2 in a level, 3 in Free Play), each cell at most `cell` (layout.ts nextCell). */
export function NextCard({ rect, next, cell, numbered = false }: { rect: Rect; next: readonly CargoPiece[]; cell: number; numbered?: boolean }) {
  // Side by side or stacked, whichever fits the card with bigger cells (layout.ts).
  const fit = cardLayout(rect, next, cell);
  return <View testID="cargo3d-next" pointerEvents="none" accessible accessibilityLabel={`Next: ${next.map(p => cardBundle(bundles[p.bundle].name, numbered ? p.value : null)).join(', then ')}`} style={[at(rect), styles.card]}>
    <Text maxFontSizeMultiplier={1.2} style={styles.label}>NEXT</Text>
    <View testID="cargo3d-next-slot" style={[styles.slot, { flexDirection: fit.direction, gap: fit.gap }]}>
      {next.map((p, i) => <MiniBundle key={i} piece={p} cell={fit.cell} numbered={numbered}/>)}
    </View>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  card: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4, overflow: 'hidden', borderRadius: 14, backgroundColor: 'rgba(30,72,82,.78)', borderWidth: 1, borderColor: 'rgba(247,205,131,.8)' },
  used: { opacity: 0.6 },
  label: { color: '#FFF4C7', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
};
