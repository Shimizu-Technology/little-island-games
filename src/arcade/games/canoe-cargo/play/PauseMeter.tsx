import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import type { ArcadeLevel } from '../../../types';
import { CARGO_3D, playsCargo3D, type Cargo3DSwitch } from './choose';
import { cargoTally, describeTally, showFrameMeter } from './meter';

/**
 * Little Island Dev only: the frame meter on the Pause sheet of a 3D Canoe Cargo round, never during
 * play. It reads time measured and the share of frames slower than 33 ms, added up across restarts.
 */
export function CargoPauseMeter({ level, on = CARGO_3D }: { level: ArcadeLevel | 'endless'; on?: Cargo3DSwitch }) {
  if (!showFrameMeter(Constants.expoConfig) || !playsCargo3D(level, on)) return null;
  const t = describeTally(cargoTally());
  return <View testID="cargo-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{t.text}</Copy>
  </View>;
}
