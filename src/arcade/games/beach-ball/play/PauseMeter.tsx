import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import { beachTally, describeTally, showFrameMeter } from './meter';

/** Little Island Dev only: Beach Ball's frame meter on the Pause sheet of a round, never during play. */
export function BeachPauseMeter() {
  if (!showFrameMeter(Constants.expoConfig)) return null;
  const t = describeTally(beachTally());
  return <View testID="beach-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
