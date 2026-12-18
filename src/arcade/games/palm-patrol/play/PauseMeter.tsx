import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel } from '../../../types';
import { PALM_3D, playsPalm3D, type PalmSwitch } from './choose';
import { describeTally, palmTally, showFrameMeter } from './meter';

/** Little Island Dev only: Palm Patrol's frame meter on the Pause sheet of a 3D round, never during play. */
export function PalmPauseMeter({ level, on = PALM_3D }: { level: ArcadeLevel | 'endless'; on?: PalmSwitch }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsPalm3D(level, on)) return null;
  const t = describeTally(palmTally());
  return <View testID="palm-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
