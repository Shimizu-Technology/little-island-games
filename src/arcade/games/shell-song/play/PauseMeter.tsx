/**
 * Little Island Dev only: Shell Song's frame meter on the Pause sheet of a 3D round, never during play (SS1.16,
 * issue #615). It loads the first time a 3D round's Pause sheet draws it, never with the arcade.
 */
import React from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Copy } from '../../../../components/ui';
import { describeSong3DTally, showSong3DFrameMeter, song3DTally } from './meter';

const INK = '#24414A';

export function SongPauseMeter() {
  if (!showSong3DFrameMeter(Constants.expoConfig)) return null;
  const t = describeSong3DTally(song3DTally());
  return <View testID="song3d-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 2 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14, color: INK }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14, color: INK }}>{t.text}</Copy>
  </View>;
}
