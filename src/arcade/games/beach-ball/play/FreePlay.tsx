import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { allLevelIds } from '../../../types';
import { BeachBoard3D, type BeachBoard3DProps } from './Board';
import { FREE_TIERS, freeTierStep } from './court';
import { offerFixture, type FixtureOffer } from './fixture';
import { beachFraming } from './framing';
import { emsOf, fitted } from './Hud';
import { LADDER_START, LadderPlayer } from './ladder';
import type { BeachDriverRun } from './run';
import { boardInsets } from './scene';

/**
 * Solo Free Play in a test build. It is the board itself, and it offers the watchable 20-point match to the Pause
 * sheet. Choosing that there puts the fixture's match in this round's place. A release build never loads this
 * file (entry.tsx): its Free Play is the board alone.
 */
export function BeachFreePlay(p: BeachBoard3DProps) {
  const [stage, setStage] = useState<FixtureOffer['stage']>('offered');
  useEffect(() => offerFixture({ stage, start: () => setStage('playing') }), [stage]);
  return stage === 'offered' ? <BeachBoard3D key="round" {...p}/> : <TestMatch key="test" {...p} onOver={() => setStage('over')}/>;
}

/** The fixture's player, with the run it plays and a word to the label when the tier moves on. */
class TestDriver {
  run: BeachDriverRun | null = null;
  private readonly player = new LadderPlayer();
  private tier = 0;
  constructor(private readonly onTier: (tier: number) => void) {}
  play(run: BeachDriverRun) {
    this.run = run;
    this.player.play(run);
    if (run.state.tier === this.tier) return;
    this.tier = run.state.tier;
    this.onTier(this.tier);
  }
}

/** Where the test match is: its tier, and the level that tier plays. The score is in the HUD already. */
export const tierLabel = (tier: number) => `Tier ${tier + 1} of ${FREE_TIERS} · ${allLevelIds[freeTierStep(tier)]}`;
/** What the test match ends on. */
export const testSummary = (points: readonly [number, number], tier: number) =>
  `Test match finished: ${points[0]} to ${points[1]}, ${tier === FREE_TIERS - 1 ? 'all six beaches' : `${tier + 1} of ${FREE_TIERS} beaches`}. Nothing was saved.`;

/**
 * The known 20-point match on the real board, from the fixture's own start, with its finger as the board's driver.
 * The shared screen is never told that the match ended, so nothing reaches the family's saved progress. The match
 * ends on its own summary here, and the Pause sheet is the way back to the map.
 */
function TestMatch({ onOver, ...p }: BeachBoard3DProps & { onOver: () => void }) {
  const [tier, setTier] = useState(0);
  const [driver] = useState(() => new TestDriver(setTier));
  const [summary, setSummary] = useState<string | null>(null);
  const over = useCallback(() => {
    const s = driver.run!.state;
    setSummary(testSummary(s.points, s.tier));
    onOver();
  }, [driver, onOver]);
  // Solo Free Play has no match point, so the place its banner would take is always free. It is inside the safe
  // area, outside the court, and clear of every other part of the HUD.
  const { width, height, overlayTop = 0 } = p;
  const place = useMemo(() => beachFraming(width, height, boardInsets(overlayTop), LADDER_START.mode).hud.matchPoint[0], [width, height, overlayTop]);
  const label = tierLabel(tier), fit = fitted(emsOf(label), place.width - 12, place.height, 14);
  return <>
    <BeachBoard3D {...p} {...LADDER_START} driver={driver} onEnd={undefined} onResult={over}/>
    <View pointerEvents="none" testID="beach-test-tier" style={[styles.label, { left: place.x, top: place.y, width: place.width, height: place.height }]}>
      <Text maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.labelText, fit.style]}>{label}</Text>
    </View>
    {summary ? <View testID="beach-test-summary" accessibilityLiveRegion="polite" style={styles.summary}>
      <Text maxFontSizeMultiplier={1.6} style={styles.summaryText}>{summary}</Text>
      <Button compact onPress={() => p.onPause?.()}>Open Pause to go back to the map</Button>
    </View> : null}
  </>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  label: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  labelText: { color: '#173D4A', fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden', includeFontPadding: false },
  summary: { position: 'absolute', left: 24, right: 24, top: '35%', padding: 18, gap: 14, borderRadius: 20, alignItems: 'center', backgroundColor: '#FFF8E8' },
  summaryText: { color: '#173D4A', fontSize: 18, fontWeight: '800', textAlign: 'center' },
};
