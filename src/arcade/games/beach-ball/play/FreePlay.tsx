import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import { allLevelIds } from '../../../types';
import { BeachWorld } from '../three/BeachWorld';
import { BeachBoard3D, fixedOf, plainResult, type BeachBoard3DProps } from './Board';
import { FREE_TIERS, freeTierStep } from './court';
import { BeachEffects } from './effects';
import type { BeachFixed, BeachPlayResult, BeachPlayState } from './engine';
import { offerFixture } from './fixture';
import { beachFraming } from './framing';
import { BeachHud } from './Hud';
import { LADDER_START, LadderPlayer } from './ladder';
import { FrameClock, showFrameMeter } from './meter';
import { BeachRun, type BoardHud } from './run';
import { beachScene, boardInsets } from './scene';
import { beachClips, beachHaptics, beachTone } from './sounds';
import { spokenNames } from './voice';

/**
 * Solo Free Play in 3D. It is the board itself, and in a test build it also offers the watchable 20-point match
 * to the Pause sheet. Choosing that there puts the fixture's match in this round's place; Play Again starts an
 * ordinary round. A release build offers nothing, so it can only ever draw the board.
 */
export function BeachFreePlay(p: BeachBoard3DProps) {
  const [started, setStarted] = useState(false);
  const testBuild = showFrameMeter(Constants.expoConfig);
  useEffect(() => (testBuild ? offerFixture({ started, start: () => setStarted(true) }) : undefined), [testBuild, started]);
  return started ? <FixtureMatch {...p}/> : <BeachBoard3D {...p}/>;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The test label under play: the tier, the level it plays, and the score. */
export const fixtureLabel = (s: Pick<BeachPlayState, 'tier' | 'points'>) =>
  `Test match · tier ${s.tier + 1} of ${FREE_TIERS} · ${allLevelIds[freeTierStep(s.tier)]} · ${s.points[0]} : ${s.points[1]}`;

/**
 * The known 20-point match, drawn and heard through the same parts as the board: the match (run.ts), the beach
 * (three/BeachWorld.ts), its scene, effects, sounds and HUD. Its finger is the ladder player's, so there is no
 * touch surface; Pause, Finish and turning the device work as they do in any round.
 */
function FixtureMatch({ active, outfit, atmosphere, scenery, names, onResult, onEnd, onTone, onPause, overlayTop = 0, width, height }: BeachBoard3DProps) {
  const reduced = useReducedMotion();
  const islander = useActiveIslanderLook();
  const [seat0] = useState(islander);
  const [run] = useState(() => new BeachRun({ ...LADDER_START, names: spokenNames(LADDER_START.mode, names) }));
  const [player] = useState(() => new LadderPlayer());
  const [fx] = useState(() => new BeachEffects());
  const [meter] = useState(() => new FrameClock());
  const [scratch] = useState(() => ({ clips: [] as number[], haptics: [] as boolean[] }));
  const [hud, setHud] = useState<BoardHud>(() => run.currentHud);
  const [label, setLabel] = useState(() => fixtureLabel(run.state));
  // One beach for the match, as on the board: a new tier or sky is drawn on it in place.
  const world = useMemo(() => new BeachWorld(seat0, null, { atmosphere, world: scenery?.[0], designs: [outfit] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, seat0]);
  useEffect(() => () => world.dispose(), [world]);

  const latest = useRef({ onResult, onEnd, onTone });
  useLayoutEffect(() => { latest.current = { onResult, onEnd, onTone }; }, [onResult, onEnd, onTone]);
  const ended = useCallback((fixed: BeachFixed) => latest.current.onEnd?.(fixedOf(fixed)), []);
  const done = useCallback((r: BeachPlayResult) => latest.current.onResult(plainResult(r), r.helped, r.winner), []);
  const insets = useMemo(() => boardInsets(overlayTop), [overlayTop]);
  const framing = useMemo(() => beachFraming(width, height, insets, LADDER_START.mode), [width, height, insets]);
  useLayoutEffect(() => {
    run.configure({ active, helper: LADDER_START.helper, framing, onHud: setHud, onEnd: ended, onDone: done });
  }, [run, active, framing, ended, done]);
  useEffect(() => () => run.release(), [run]);
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const clock = useRef(0);
  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    const before = run.state;
    if (dt > 0) player.play(run);
    run.step(dt);
    const s = run.state, moving = dt > 0 && s.hold === 'none';
    if (moving) clock.current += dt;
    const t = clock.current;
    fx.step(s, run.heard, t);
    if (s !== before) {
      setLabel(fixtureLabel(s));
      const tone = latest.current.onTone;
      if (tone) {
        const clips = beachClips(before, s, run.heard, scratch.clips), haptics = beachHaptics(clips, scratch.haptics);
        for (let k = 0; k < clips.length; k++) tone(beachTone(clips[k]), haptics[k]);
      }
    }
    world.update(beachScene(s, { width, height, insets, clock: t, reducedMotion: reduced, atmosphere, scenery, design: outfit, celebrate: [null, null], fx: fx.frame(s, reduced) }));
    world.render(renderer);
    meter.frame(shown?.() ?? now(), moving && s.phase === 'play');
  }, [run, player, world, fx, scratch, reduced, meter, width, height, insets, atmosphere, scenery, outfit]);

  const finish = useCallback(() => run.finish(), [run]);
  return <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' }} testID="beach-fixture-match">
    <GLStage onFrame={frame} active={active} testID="beach-gl"/>
    <BeachHud framing={framing} drawn={hud.drawn} mode={LADDER_START.mode} names={run.names} freePlay ownPause={overlayTop === 0} active={active} over={hud.over}
      reduced={reduced} onPause={onPause} onFinish={finish}/>
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 2, alignItems: 'center' }}>
      <Text testID="beach-fixture-label" maxFontSizeMultiplier={1} style={{ color: '#173D4A', fontSize: 12, fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' }}>{label}</Text>
    </View>
  </View>;
}
