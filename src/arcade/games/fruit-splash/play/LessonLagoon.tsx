/**
 * The 3D lagoon one "Show me" showing draws on (ShowMe.tsx): the round's own world (three/LagoonWorld.ts, through
 * choose.ts) with the child's Islander in their saved look holding the chosen basket, and Flip. It draws each frame
 * from the lesson round's own state through the round's own frame (frame.ts `splashFrame`), with Flip's clock the round's
 * own time and the lifted finger's trail fading as in a round (trail.ts). It has no frame meter: a lesson's frames never
 * count into a round's (tests/splash-lesson-save.test.tsx). Under Reduce Motion its GL surface draws one still and stops.
 * The world and every GPU resource it made are freed when it goes.
 */
import React, { useEffect, useState, type MutableRefObject } from 'react';
import type { WebGLRenderer } from 'three';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { OutfitId } from '../../../progress';
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import { createSplashWorld } from './choose';
import { splashFrame } from './frame';
import { TrailMemory } from './trail';
import type { SplashView } from './view';

export function LessonLagoon({ state, view, outfit, reduced }: { state: MutableRefObject<SplashState>; view: SplashView; outfit: OutfitId; reduced: boolean }) {
  const look = useActiveIslanderLook();
  const [world] = useState(() => createSplashWorld(look, 'lagoon', outfit));
  useEffect(() => () => world.dispose(), [world]);
  const [lifted] = useState(() => new TrailMemory());
  // The stage keeps the latest of these, so each frame draws with this render's view and settings. Flip's clock is the
  // round's own time.
  const frame = (renderer: WebGLRenderer) => {
    const s = state.current;
    world.update(splashFrame(s, view, s.tick / TICKS_PER_SECOND, reduced, lifted.see(s)));
    world.render(renderer);
  };
  return <GLStage onFrame={frame} active={!reduced} testID="splash-lesson-gl"/>;
}
