import React from 'react';
import { View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GUST_EDGE, GUST_INK } from '../three/pieces';
import { STILL_ARROW_PT, STILL_CHEVRON_PT } from '../three/view';
import { STILL_CUE_EDGE as EDGE, STILL_CUE_PILL, STILL_CUE_SLOT, STILL_CUE_TAILWIND } from './stillCueLook';

/**
 * Reduce Motion's still gust arrow and tailwind chevron in the HUD (p2.07, issue #191). Where the leaf
 * band below the playfield is too slim for them (a phone or iPad on its side, three/view.ts
 * `stillCuesFit`), they stand in the HUD instead, after the hearts: in landscape that is the HUD's
 * column at the left, behind the Islander, where the flight has already passed. The same sizes as in
 * the leaves (the arrow at least 24 pt on its long side, the chevron at least 20 pt), the gust's own
 * indigo ink and outline, on a HUD pill; fixed in place, never animated.
 */

/** The arrow, its body 1 tail to tip: up for a gust that lifts, the same mirrored for one that pushes down. */
const ARROW_UP = 'M0.5 0 L0.95 0.48 L0.66 0.48 L0.66 1 L0.34 1 L0.34 0.48 L0.05 0.48 Z';
const ARROW_DOWN = 'M0.5 1 L0.95 0.52 L0.66 0.52 L0.66 0 L0.34 0 L0.34 0.52 L0.05 0.52 Z';

type Props = { gust: 1 | -1 | null; blowing: boolean; tailwind: 0 | 1 | 2 | null };

export function StillCue({ gust, blowing, tailwind }: Props) {
  const arrow = blowing ? STILL_ARROW_PT.blowing : STILL_ARROW_PT.coming;
  const chevron = tailwind === null ? 0 : STILL_CHEVRON_PT[tailwind];
  // With neither cue the pill keeps its place, unseen, so the HUD never shifts as a gust comes and goes.
  const empty = gust === null && tailwind === null;
  return <View style={[styles.pill, empty && styles.empty]} testID="flight3d-still-cue" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <View style={styles.slot}>
      {gust !== null ? <View testID="flight3d-still-gust" style={{ width: arrow, height: arrow }}>
        <Svg width={arrow * (1 + 2 * EDGE)} height={arrow * (1 + 2 * EDGE)} viewBox={`${-EDGE} ${-EDGE} ${1 + 2 * EDGE} ${1 + 2 * EDGE}`} style={{ margin: -arrow * EDGE }}>
          <Path d={gust > 0 ? ARROW_UP : ARROW_DOWN} fill={GUST_INK} stroke={GUST_EDGE} strokeWidth={EDGE * 2} strokeLinejoin="round"/>
        </Svg>
      </View> : null}
    </View>
    <View style={styles.slot}>
      {tailwind !== null ? <View testID="flight3d-still-tailwind" style={{ width: chevron, height: chevron }}>
        <Svg width={chevron} height={chevron} viewBox="0 0 1 1">
          <Path d="M0.22 0.1 L0.78 0.5 L0.22 0.9" fill="none" stroke={STILL_CUE_TAILWIND.colour} strokeOpacity={STILL_CUE_TAILWIND.opacity} strokeWidth={0.2} strokeLinecap="round" strokeLinejoin="round"/>
        </Svg>
      </View> : null}
    </View>
  </View>;
}

const styles = {
  pill: { width: STILL_CUE_PILL.width, height: STILL_CUE_PILL.height, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8, borderRadius: 18, backgroundColor: STILL_CUE_PILL.background },
  empty: { backgroundColor: 'transparent' },
  slot: { width: STILL_CUE_SLOT, height: STILL_CUE_SLOT, alignItems: 'center', justifyContent: 'center' },
} satisfies Record<string, ViewStyle>;
