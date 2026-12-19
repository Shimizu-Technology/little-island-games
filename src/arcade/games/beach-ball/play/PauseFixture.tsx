import React, { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Button, Copy } from '../../../../components/ui';
import { fixtureOffer, onFixtureOffer } from './fixture';
import { showFrameMeter } from './meter';

/**
 * Little Island Dev only: the control on the Pause sheet of a solo 3D Free Play round that swaps the round for
 * the known 20-point match (FreePlay.tsx). It uses the frame meter's own test-build switch.
 */
export function BeachPauseFixture() {
  const offer = useSyncExternalStore(onFixtureOffer, fixtureOffer, fixtureOffer);
  if (!showFrameMeter(Constants.expoConfig) || !offer) return null;
  return <View testID="beach-fixture" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 6 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>20-point match (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{offer.started
      ? 'The match is ready. Resume to watch it play itself, and it finishes on its own.'
      : 'This ends the round you are playing. The new match plays itself through all six beaches, and its score is saved like any other.'}</Copy>
    {offer.started ? null : <Button quiet compact onPress={offer.start}>Watch the 20-point match</Button>}
  </View>;
}
