import React, { memo } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { FINISH, scoreWords } from './words';

/**
 * The score during play, and Free Play's Finish. Both are drawn above the touch surface as its siblings, never its
 * children, so a touch that starts on Finish works Finish and never slices.
 */
export const SplashHud = memo(function SplashHud({ score, freePlay, active, over, onFinish }: { score: number; freePlay: boolean; active: boolean; over: boolean; onFinish: () => void }) {
  return <View pointerEvents="box-none" style={styles.fill}>
    <View pointerEvents="none" testID="splash-score" style={styles.score} accessibilityLabel={scoreWords(score)}>
      <Text maxFontSizeMultiplier={1.4} style={styles.scoreText}>{score}</Text>
    </View>
    {freePlay && !over ? <View pointerEvents="box-none" testID="splash-finish" style={styles.finish}>
      <Button compact quiet label={FINISH} disabled={!active} onPress={onFinish} numberOfLines={1} maxFontSizeMultiplier={1.3}>{FINISH}</Button>
    </View> : null}
  </View>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  score: { position: 'absolute', top: 8, left: 12, minWidth: 56, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: 'rgba(23,61,74,.72)', alignItems: 'center' },
  scoreText: { color: '#FFF8E8', fontSize: 24, fontWeight: '900' },
  finish: { position: 'absolute', top: 8, right: 12 },
};
