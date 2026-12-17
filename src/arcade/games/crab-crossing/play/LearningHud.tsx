import React from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import type { CrossingLevel } from '../crossing/levels';
import type { CrossingHud } from './hud';
import { describeCountingStep } from './learning';

/** Number Lagoon's own piece of the HUD, under the progress pill (spec: Number Lagoon). */
export function LearningHud({ level, hud }: { level: CrossingLevel | 'endless'; hud: CrossingHud }) {
  if (level === 'endless' || !level.counting || !hud.lagoon) return null;
  const { lagoon } = hud;
  const done = lagoon.solved >= lagoon.total;
  // Show up to the last 5 solved numbers so the strip stays compact on 375px phones; VoiceOver reads the full pattern.
  const shown = lagoon.patternSoFar.length > 5 ? lagoon.patternSoFar.slice(-5) : lagoon.patternSoFar;
  const prefix = lagoon.patternSoFar.length > 5 ? '… ' : '';
  const patternLine = done
    ? `${prefix}${shown.join(' → ')} ✓`
    : shown.length > 0
      ? `${prefix}${shown.join(' → ')} → ?`
      : lagoon.numbers.length > 0
        ? `Start at ${lagoon.numbers[0]} → ?`
        : '?';

  const voiceOverLabel = `${level.name}. ${describeCountingStep(lagoon)}`;

  return (
    <View
      testID="crossing-learning-hud"
      accessible
      accessibilityRole="text"
      accessibilityLabel={voiceOverLabel}
      accessibilityLiveRegion="polite"
      style={styles.strip}
    >
      <Text maxFontSizeMultiplier={1.3} style={styles.title} numberOfLines={1}>
        {level.name}
      </Text>
      <Text maxFontSizeMultiplier={1.3} style={styles.pattern} numberOfLines={1} testID="crossing-learning-pattern">
        {patternLine}
      </Text>
    </View>
  );
}

const styles: Record<string, ViewStyle & TextStyle> = {
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(16,47,57,.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,244,199,.28)',
  },
  title: {
    color: '#FFF4C7',
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 0,
  },
  pattern: {
    color: '#FFFDF4',
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
};
