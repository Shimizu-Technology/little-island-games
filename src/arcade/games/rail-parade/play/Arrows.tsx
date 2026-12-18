import React, { useState } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import { PressableScale } from '../../../../components/ui';
import type { Direction } from '../../grid/rules';
import { PAD_BAND_LANDSCAPE } from '../three/camera';
import { ArrowPresses } from './keys';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Each arrow is a 56-point square, a little larger than Crab Crossing's for small hands. */
const BUTTON = 56, GAP = 6;
export const PAD_WIDTH = BUTTON * 3 + GAP * 2;
export const PAD_HEIGHT = BUTTON * 2 + GAP;
/** The pad's gap from the bottom edge, and from the right edge in portrait. */
export const PAD_EDGE = { bottom: 12, right: 10 };
const glyphOf: Record<Direction, string> = { up: '↑', left: '←', down: '↓', right: '→' };
const labelOf = (d: Direction) => `Turn ${d}`;

/**
 * The optional arrow pad (spec: Optional arrow pad): up above, then left, down and right, in the
 * bottom band the garden's framing keeps clear in portrait, and down the right side in landscape.
 * Each arrow turns (or starts) the parade on press-in; a screen reader's activation turns once too.
 */
export function ParadeArrows({ active, landscape, onTurn }: { active: boolean; landscape: boolean; onTurn: (d: Direction) => void }) {
  const place = landscape ? { right: Math.max(PAD_EDGE.right, (PAD_BAND_LANDSCAPE - PAD_WIDTH) / 2) } : { right: PAD_EDGE.right };
  return <View pointerEvents="box-none" style={[styles.pad, place]} testID="parade-arrows">
    <Arrow dir="up" active={active} onTurn={onTurn}/>
    <View style={styles.row}>
      <Arrow dir="left" active={active} onTurn={onTurn}/>
      <Arrow dir="down" active={active} onTurn={onTurn}/>
      <Arrow dir="right" active={active} onTurn={onTurn}/>
    </View>
  </View>;
}

function Arrow({ dir, active, onTurn }: { dir: Direction; active: boolean; onTurn: (d: Direction) => void }) {
  const [presses] = useState(() => new ArrowPresses());
  return <PressableScale testID={`parade-arrow-${dir}`} accessibilityRole="button" accessibilityLabel={labelOf(dir)} disabled={!active}
    onPressIn={() => { if (presses.pressIn(now())) onTurn(dir); }} onPress={e => { if (presses.press(e, now())) onTurn(dir); }} style={styles.arrow}>
    <Text maxFontSizeMultiplier={1} style={styles.glyph}>{glyphOf[dir]}</Text>
  </PressableScale>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  pad: { position: 'absolute', bottom: PAD_EDGE.bottom, gap: GAP, alignItems: 'center' },
  row: { flexDirection: 'row', gap: GAP },
  arrow: { width: BUTTON, height: BUTTON, borderRadius: 16, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(16,47,57,.72)', borderWidth: 1, borderColor: 'rgba(221,243,210,.66)' },
  glyph: { color: '#FFF7D9', fontSize: 30, fontWeight: '900' },
};
