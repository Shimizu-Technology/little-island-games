import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel, WorldId } from '../../../types';
import { BEACH_3D, playsBeach3D } from './choose';
import { beachTally, describeTally, showFrameMeter } from './meter';

/** Little Island Dev only: Beach Ball's frame meter on the Pause sheet of a 3D round, never during play. */
export function BeachPauseMeter({ level, on = BEACH_3D }: { level: ArcadeLevel | 'endless'; on?: ReadonlySet<WorldId | 'endless'> }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsBeach3D(level, on)) return null;
  const t = describeTally(beachTally());
  return <View testID="beach-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
