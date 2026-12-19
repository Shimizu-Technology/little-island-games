import React, { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { Button, Copy } from '../../../../components/ui';
import { fixtureOffer, onFixtureOffer } from './fixture';

/**
 * Little Island Dev only: the control on the Pause sheet of a solo 3D Free Play round that swaps the round for
 * the known 20-point match (FreePlay.tsx). The entry loads it only in a test build.
 */
export function BeachPauseFixture() {
  const offer = useSyncExternalStore(onFixtureOffer, fixtureOffer, fixtureOffer);
  if (!offer) return null;
  return <View testID="beach-fixture" style={{ padding: 10, borderRadius: 14, backgroundColor: '#F4EBDC', gap: 6 }}>
    <Copy style={{ fontWeight: '800', fontSize: 14 }}>20-point match (test build)</Copy>
    <Copy style={{ fontSize: 14 }}>{offer.stage === 'offered'
      ? 'This ends the round you are playing, and that round’s score is not saved. The new match plays itself through all six beaches, and nothing from it is saved.'
      : offer.stage === 'playing'
        ? 'Resume to watch the match play itself. It finishes on its own, and nothing from it is saved.'
        : 'The match is over, and nothing from it was saved. Go back to the level map when you are ready.'}</Copy>
    {offer.stage === 'offered' ? <Button quiet compact onPress={offer.start}>Watch the 20-point match</Button> : null}
  </View>;
}
