import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel } from '../../../types';
import { playsFlight3D } from './choose';
import { describeTally, flightTally, showFrameMeter } from './meter';

/** Little Island Dev only: the frame meter on the Pause sheet of the new flight, never during play. */
export function FlightPauseMeter({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsFlight3D(level)) return null;
  const t = describeTally(flightTally());
  return <View testID="flight-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
