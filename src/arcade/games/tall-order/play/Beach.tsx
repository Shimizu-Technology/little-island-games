/**
 * Tall Order's 3D beach in a round (order p1.09): the shared kit's GL stage drawing the engine's state each frame
 * (three/StandWorld.ts). The round itself runs on the board's loop, exactly as on the stand-in board; this only draws
 * it. The child's own Islander is built from their saved look as the round starts and keeps it for the round. In Little
 * Island Dev, the frames it draws while the round plays count into the Pause sheet's frame meter; the Show me lesson's
 * beach (`measure` false) never counts.
 *
 * When the round ends it plays the end view (order p1.10; three/endView.ts) on its own clock, so a pause holds it where
 * it is. That clock follows the wall clock between the frames it draws (each gap counted up to END_STEP_MOST), not the
 * stage's clamped frame time, so a slow GL view (the Simulator, a busy device) plays the end at its true pace and keeps
 * step with the board's words (order p1.19). It zooms out to `endZoom`, the board's fit for this screen. It tells the
 * board when the picnic's beat begins and when it is over.
 *
 * It draws Home's sky and weather (order p1.11), so the arcade's shared 2D weather layer is off over it (play/entry.tsx).
 */
import React, { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../home/atmosphere';
import Constants from 'expo-constants';
import { useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import { cameraBottom } from '../order/camera';
import type { OrderState } from '../order/engine';
import { STEP_HEIGHT } from '../order/tuning';
import { endSceneAt } from '../three/endView';
import { StandWorld, type OrderEndFrame } from '../three/StandWorld';
import type { TrayDesignId } from '../three/trayLook';
import type { ViewFrame } from '../three/view';
import { FrameClock, orderTally, showFrameMeter } from './meter';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The end's beats: the picnic's begins once the end view has shown the tower, and then the round moves on to its result. */
export type EndBeat = 'picnic' | 'done';
/** The end's own clock: seconds since the round ended, the tower's height in H, where the camera stood then, and the wall time of its last frame. */
type EndClock = { t: number; h: number; from: number; beat: 0 | 1 | 2; wall: number };
/** The most one gap between drawn frames moves the end's clock, in seconds: a long stall or a resume never jumps it far. */
export const END_STEP_MOST = 0.5;

export function OrderBeach({ state, framing, active, onBeat, atmosphere, design = 'island', measure = true, endZoom, endShift, endLower }: { state: MutableRefObject<OrderState>; framing: ViewFrame; active: boolean; onBeat?: (beat: EndBeat) => void; atmosphere?: Atmosphere; design?: TrayDesignId; measure?: boolean; endZoom?: number; endShift?: number; endLower?: number }) {
  const reduced = useReducedMotion();
  const look = useActiveIslanderLook();
  // One beach per round: the board is keyed by round, and the Islander keeps the look and the tray the round started with.
  const [world] = useState(() => new StandWorld(look, design));
  useEffect(() => () => world.dispose(), [world]);
  const [meter] = useState(() => (measure && showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const { width, height, H, middle, line } = framing;
  const end = useRef<EndClock | null>(null);
  // The stage draws no frame while the round is paused, so the first frame back steps the end's clock by its own frame
  // time, not by the whole pause.
  const resumed = useRef(false);
  useEffect(() => { if (!active) resumed.current = true; }, [active]);
  const beat = useRef(onBeat);
  useEffect(() => { beat.current = onBeat; }, [onBeat]);
  // The stage keeps the latest of these, so each frame draws with this render's screen and settings.
  const frame = (renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    const s = state.current;
    let endFrame: OrderEndFrame | undefined;
    if (s.phase !== 'play') {
      let e = end.current;
      const wall = now();
      // A pause during play is over by the end's first frame: only a pause in the end view holds its clock back.
      if (!e) { resumed.current = false; e = end.current = { t: 0, h: s.height * STEP_HEIGHT, from: cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks), beat: 0, wall }; }
      // Paused (dt 0), the clock stands still; playing, it moves by the wall time since the last frame drawn.
      else {
        if (dt > 0) { e.t += Math.min(END_STEP_MOST, Math.max(dt, resumed.current ? 0 : (wall - e.wall) / 1000)); resumed.current = false; }
        e.wall = wall;
      }
      const at = endSceneAt(e.h, e.t, reduced, e.from, endZoom, endShift, endLower);
      endFrame = at.scene;
      if (e.beat < 1 && at.beat >= 1) { e.beat = 1; beat.current?.('picnic'); }
      if (e.beat < 2 && at.beat >= 2) { e.beat = 2; beat.current?.('done'); }
    }
    world.update({ state: s, framing: { width, height, H, middle, line }, reducedMotion: reduced, dt, atmosphere, ...(endFrame ? { end: endFrame } : {}) });
    world.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && s.phase === 'play' && s.hold === 'none', orderTally());
  };
  return <GLStage onFrame={frame} active={active} testID="order-gl"/>;
}
