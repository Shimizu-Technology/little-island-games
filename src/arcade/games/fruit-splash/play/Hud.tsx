import React, { memo, useEffect, useRef } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { sendReaderTo } from '../../../../components/readerFocus';
import { Text } from '../../../../components/Text';
import { Button, PressableScale } from '../../../../components/ui';
import type { Rect, SplashView } from './view';
import { FINISH, PAUSE_LABEL, scoreWords } from './words';

/**
 * The score pill's and the Pause button's look: a deep teal fill at `fillOpacity`, a cream edge `edgeWidth` pt wide
 * drawn inside the box (so no place moves), and cream text.
 */
export const HUD_LOOK = { fill: '#11323E', fillOpacity: 0.92, edge: '#FFF8E8', edgeWidth: 2.5, text: '#FFF8E8' } as const;
const FILL = `rgba(17,50,62,${HUD_LOOK.fillOpacity})`;

const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });

/**
 * The score during play, Free Play's Finish and, when the shared header is hidden (sideways), the board's own Pause.
 * Each stands in exactly the place the view gives it, clear of the launch band, with its text capped at the size the
 * view kept room for. All are drawn above the touch surface as its siblings, never its children, so a touch that
 * starts on a control works the control and never slices.
 *
 * With no header to return to, a screen reader goes to this Pause when play comes back from a sheet.
 *
 * The score pill and the Pause button (splash p1.20) have a deep teal fill and a cream edge, `HUD_LOOK`, so each shape
 * shows on every sky and weather: the fill stands out on the light day and sunset lagoon, the edge on the dark night
 * one. tests/splash-trial-polish.test.ts measures both against every colour the lagoon can draw behind them.
 */
export const SplashHud = memo(function SplashHud({ view, score, freePlay, active, over, onPause, onFinish }: {
  view: SplashView; score: number; freePlay: boolean; active: boolean; over: boolean; onPause?: () => void; onFinish: () => void;
}) {
  const ownPause = view.pause;
  const pauseRef = useRef(null), wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && ownPause) sendReaderTo(pauseRef.current);
    wasActive.current = active;
  }, [active, ownPause]);
  const cap = view.textCap;
  return <View pointerEvents="box-none" style={styles.fill}>
    <View pointerEvents="none" testID="splash-score" style={[at(view.score), styles.score]} accessibilityLabel={scoreWords(score)}>
      <Text maxFontSizeMultiplier={cap} numberOfLines={1} style={styles.scoreText}>{score}</Text>
    </View>
    {freePlay && !over ? <View pointerEvents="box-none" testID="splash-finish" style={at(view.finish)}>
      <Button compact quiet label={FINISH} disabled={!active} onPress={onFinish} numberOfLines={1} maxFontSizeMultiplier={cap}
        style={{ width: view.finish.width, height: view.finish.height, paddingHorizontal: 4, paddingVertical: 4 }}>{FINISH}</Button>
    </View> : null}
    {ownPause ? <PressableScale testID="splash-pause" accessibilityRole="button" accessibilityLabel={PAUSE_LABEL} onPress={() => onPause?.()}
      style={[at(ownPause), styles.pause]} {...{ ref: pauseRef }}>
      <Text maxFontSizeMultiplier={1} style={styles.pauseText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">||</Text>
    </PressableScale> : null}
  </View>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  score: { borderRadius: 18, backgroundColor: FILL, borderWidth: HUD_LOOK.edgeWidth, borderColor: HUD_LOOK.edge, alignItems: 'center', justifyContent: 'center' },
  scoreText: { color: HUD_LOOK.text, fontSize: 24, fontWeight: '900' },
  pause: { borderRadius: 24, backgroundColor: FILL, borderWidth: HUD_LOOK.edgeWidth, borderColor: HUD_LOOK.edge, alignItems: 'center', justifyContent: 'center' },
  pauseText: { color: HUD_LOOK.text, fontSize: 20, fontWeight: '900' },
};
