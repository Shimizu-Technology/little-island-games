/**
 * Tall Order's 3D beach in a round (order p1.09): the shared kit's GL stage drawing the engine's state each frame
 * (three/StandWorld.ts). The round itself runs on the board's loop, exactly as on the stand-in board; this only draws
 * it. The child's own Islander is built from their saved look as the round starts and keeps it for the round. In Little
 * Island Dev, the frames it draws while the round plays count into the Pause sheet's frame meter.
 *
 * When the round ends it plays the end view (order p1.10; three/endView.ts) on its own clock, the frames it draws, so a
 * pause holds it where it is. It tells the board when the picnic's beat begins and when it is over.
 */
import React, { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import { cameraBottom } from '../order/camera';
import type { OrderState } from '../order/engine';
import { STEP_HEIGHT } from '../order/tuning';
import { endSeconds, endView, PICNIC_SECONDS, picnicWalk } from '../three/endView';
import { StandWorld, type OrderEndFrame } from '../three/StandWorld';
import type { ViewFrame } from '../three/view';
import { FrameClock, orderTally, showFrameMeter } from './meter';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The end's beats: the picnic's begins once the end view has shown the tower, and then the round moves on to its result. */
export type EndBeat = 'picnic' | 'done';
/** The end's own clock: seconds since the round ended, the tower's height in H, and where the camera stood then. */
type EndClock = { t: number; h: number; from: number; beat: 0 | 1 | 2 };

/** The end view's frame `t` seconds after the round ended, and the beat reached by then. */
export function endFrameAt(clock: Pick<EndClock, 't' | 'h' | 'from'>, reduced: boolean): { frame: OrderEndFrame; beat: 0 | 1 | 2 } {
  const shown = endSeconds(clock.h, reduced), after = clock.t - shown;
  const frame = { ...endView(clock.h, Math.min(clock.t, shown), reduced, clock.from), walk: picnicWalk(after, reduced), cheer: after };
  return { frame, beat: after >= PICNIC_SECONDS ? 2 : after >= 0 ? 1 : 0 };
}

export function OrderBeach({ state, framing, active, onBeat }: { state: MutableRefObject<OrderState>; framing: ViewFrame; active: boolean; onBeat?: (beat: EndBeat) => void }) {
  const reduced = useReducedMotion();
  const look = useActiveIslanderLook();
  // One beach per round: the board is keyed by round, and the Islander keeps the look the round started with.
  const [world] = useState(() => new StandWorld(look));
  useEffect(() => () => world.dispose(), [world]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const { width, height, H, middle, line } = framing;
  const end = useRef<EndClock | null>(null);
  const beat = useRef(onBeat);
  useEffect(() => { beat.current = onBeat; }, [onBeat]);
  // The stage keeps the latest of these, so each frame draws with this render's screen and settings.
  const frame = (renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    const s = state.current;
    let endFrame: OrderEndFrame | undefined;
    if (s.phase !== 'play') {
      let e = end.current;
      if (!e) e = end.current = { t: 0, h: s.height * STEP_HEIGHT, from: cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks), beat: 0 };
      else e.t += dt;
      const at = endFrameAt(e, reduced);
      endFrame = at.frame;
      if (e.beat < 1 && at.beat >= 1) { e.beat = 1; beat.current?.('picnic'); }
      if (e.beat < 2 && at.beat >= 2) { e.beat = 2; beat.current?.('done'); }
    }
    world.update({ state: s, framing: { width, height, H, middle, line }, reducedMotion: reduced, dt, ...(endFrame ? { end: endFrame } : {}) });
    world.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && s.phase === 'play' && s.hold === 'none', orderTally());
  };
  return <GLStage onFrame={frame} active={active} testID="order-gl"/>;
}
