import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel } from '../../../types';
import { playsCrossing3D } from './choose';
import { crossingTally, describeTally, showFrameMeter } from './meter';

/** Little Island Dev only: the frame meter on the Pause sheet, never during play. */
export function CrossingPauseMeter({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsCrossing3D(level)) return null;
  const t = describeTally(crossingTally());
  return <View testID="crossing-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
