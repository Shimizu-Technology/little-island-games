/**
 * Tall Order's 3D beach in a round (order p1.09): the shared kit's GL stage drawing the engine's state each frame
 * (three/StandWorld.ts). The round itself runs on the board's loop, exactly as on the stand-in board; this only draws
 * it. The child's own Islander is built from their saved look as the round starts and keeps it for the round. In Little
 * Island Dev, the frames it draws while the round plays count into the Pause sheet's frame meter.
 */
import React, { useEffect, useState, type MutableRefObject } from 'react';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OrderState } from '../order/engine';
import { StandWorld } from '../three/StandWorld';
import type { ViewFrame } from '../three/view';
import { FrameClock, orderTally, showFrameMeter } from './meter';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function OrderBeach({ state, framing, active }: { state: MutableRefObject<OrderState>; framing: ViewFrame; active: boolean }) {
  const reduced = useReducedMotion();
  const look = useActiveIslanderLook();
  // One beach per round: the board is keyed by round, and the Islander keeps the look the round started with.
  const [world] = useState(() => new StandWorld(look));
  useEffect(() => () => world.dispose(), [world]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const { width, height, H, middle, line } = framing;
  // The stage keeps the latest of these, so each frame draws with this render's screen and settings.
  const frame = (renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    const s = state.current;
    world.update({ state: s, framing: { width, height, H, middle, line }, reducedMotion: reduced, dt });
    world.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && s.phase === 'play' && s.hold === 'none', orderTally());
  };
  return <GLStage onFrame={frame} active={active} testID="order-gl"/>;
}
