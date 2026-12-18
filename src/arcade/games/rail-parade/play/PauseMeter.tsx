import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel } from '../../../types';
import { playsRail3D } from './choose';
import { describeTally, railTally, showFrameMeter } from './meter';

/** Little Island Dev only: the frame meter on the Pause sheet of a 3D parade, never during play. */
export function RailPauseMeter({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsRail3D(level)) return null;
  const t = describeTally(railTally());
  return <View testID="rail-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
