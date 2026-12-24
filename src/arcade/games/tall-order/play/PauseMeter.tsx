import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import { describeTally, orderTally, showFrameMeter } from './meter';

/** Little Island Dev only: Tall Order's frame meter on the Pause sheet of a round, never during play. */
export function OrderPauseMeter() {
  if (!showFrameMeter(Constants.expoConfig)) return null;
  const t = describeTally(orderTally());
  return <View testID="order-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
