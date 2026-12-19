import React from 'react';
import { View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GUST_EDGE, GUST_INK } from '../three/pieces';
import { STILL_ARROW_BOX, STILL_ARROW_PT, STILL_CHEVRON_PT, STILL_CHEVRON_WIDTH, STILL_CUE_EDGE as EDGE, STILL_CUE_PILL, STILL_CUE_SLOTS, STILL_CUE_TAILWIND } from './stillCueLook';

/**
 * Reduce Motion's still gust arrow and tailwind chevron (p2.07, issue #191), always in Fruit Bat's own HUD:
 * in its own slot that the board lays out whenever Reduce Motion is on (first in the portrait row, last in the
 * landscape column), so it never wraps the HUD row or moves another pill. The arrow is the gust's own deep indigo with its white rim, at least
 * 24 pt tip to tail; the chevron a calm teal, at least 20 pt; both on a light pill, fixed, never animated.
 * Decorative: the gust and the tailwind are felt in the flight, so nothing here is read aloud.
 */

/** The arrow, its body 1 tail to tip and its head 0.7 wide: up for a gust that lifts, mirrored for one that pushes down. */
const ARROW_UP = 'M0.5 0 L0.85 0.48 L0.63 0.48 L0.63 1 L0.37 1 L0.37 0.48 L0.15 0.48 Z';
const ARROW_DOWN = 'M0.5 1 L0.85 0.52 L0.63 0.52 L0.63 0 L0.37 0 L0.37 0.52 L0.15 0.52 Z';

type Props = { gust: 1 | -1 | null; blowing: boolean; tailwind: 0 | 1 | 2 | null };

export function StillCue({ gust, blowing, tailwind }: Props) {
  const arrow = blowing ? STILL_ARROW_PT.blowing : STILL_ARROW_PT.coming;
  const chevron = tailwind === null ? 0 : STILL_CHEVRON_PT[tailwind];
  // With neither cue the pill keeps its place, unseen, so the HUD never shifts as a gust comes and goes.
  const empty = gust === null && tailwind === null;
  // Only a picture: touches go through it to the forest's surface.
  return <View pointerEvents="none" style={[styles.pill, empty && styles.empty]} testID="flight3d-still-cue" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <View style={styles.arrowSlot}>
      {gust !== null ? <View testID="flight3d-still-gust" style={{ width: arrow * STILL_ARROW_BOX.width, height: arrow * STILL_ARROW_BOX.height }}>
        <Svg width={arrow * STILL_ARROW_BOX.width} height={arrow * STILL_ARROW_BOX.height} viewBox={`${0.15 - EDGE} ${-EDGE} ${STILL_ARROW_BOX.width} ${STILL_ARROW_BOX.height}`}>
          <Path d={gust > 0 ? ARROW_UP : ARROW_DOWN} fill={GUST_INK} stroke={GUST_EDGE} strokeWidth={EDGE * 2} strokeLinejoin="round"/>
          <Path d={gust > 0 ? ARROW_UP : ARROW_DOWN} fill={GUST_INK}/>
        </Svg>
      </View> : null}
    </View>
    <View style={styles.chevronSlot}>
      {tailwind !== null ? <View testID="flight3d-still-tailwind" style={{ width: chevron * STILL_CHEVRON_WIDTH, height: chevron }}>
        <Svg width={chevron * STILL_CHEVRON_WIDTH} height={chevron} viewBox={`0.12 0 ${STILL_CHEVRON_WIDTH} 1`}>
          <Path d="M0.22 0.1 L0.78 0.5 L0.22 0.9" fill="none" stroke={STILL_CUE_TAILWIND} strokeWidth={0.2} strokeLinecap="round" strokeLinejoin="round"/>
        </Svg>
      </View> : null}
    </View>
  </View>;
}

const styles = {
  pill: {
    width: STILL_CUE_PILL.width, height: STILL_CUE_PILL.height, flexDirection: 'row', alignItems: 'center', paddingHorizontal: STILL_CUE_PILL.padX, gap: STILL_CUE_PILL.gap,
    borderRadius: 18, backgroundColor: STILL_CUE_PILL.background, borderWidth: STILL_CUE_PILL.borderWidth, borderColor: STILL_CUE_PILL.border,
  },
  empty: { backgroundColor: 'transparent', borderColor: 'transparent' },
  arrowSlot: { width: STILL_CUE_SLOTS.arrow.width, height: STILL_CUE_SLOTS.arrow.height, alignItems: 'center', justifyContent: 'center' },
  chevronSlot: { width: STILL_CUE_SLOTS.chevron.width, height: STILL_CUE_SLOTS.chevron.height, alignItems: 'center', justifyContent: 'center' },
} satisfies Record<string, ViewStyle>;
