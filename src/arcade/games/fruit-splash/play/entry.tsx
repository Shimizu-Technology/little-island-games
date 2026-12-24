/**
 * Fruit Splash's arcade entry (splash p1.08, the tracer). plays.tsx delegates to it, so later Phase 1 tickets change
 * only this file and the game's own folder. The game stays switched off (`arcadeOffIds` in types.ts): the entry sits
 * in the play table while off, as a switched-off game's may, and nothing lists or routes to it until the switch
 * turns it on, which tests and a local dev setup may do.
 *
 * The shared header stays above the board, and the round keeps inside the safe areas; the sideways hold, the game's
 * own header mode and edge-to-edge drawing are splash p1.13's. Nothing here runs at load: the board loads lazily.
 */
import React from 'react';
import type { ArcadePlay } from '../../../plays';
import { servedSeed, splashLevel, splashLevels } from '../splash/levels';
import { LazySplashBoard } from './lazy';
import { SPLASH_CLEARED, SPLASH_HELPER, SPLASH_SPEECH, SPLASH_TEACHING, splashGoal } from './words';

export function splashPlay(): ArcadePlay {
  return {
    levels: splashLevels,
    level: splashLevel,
    speech: () => SPLASH_SPEECH,
    clearedTitle: SPLASH_CLEARED,
    teachingDetail: () => SPLASH_TEACHING,
    goal: level => splashGoal(level),
    helperDetail: SPLASH_HELPER,
    // Phase 1 has no learning world.
    learningSkill: () => null,
    // A level's round plays one of the seeds it serves; Free Play takes any.
    Board: p => <LazySplashBoard level={p.level === 'endless' ? p.level : splashLevel(p.level.id)} seed={p.level === 'endless' ? p.seed : servedSeed(splashLevel(p.level.id), p.seed)} helper={p.helper} active={p.active}
      onResult={p.onResult} onEnd={p.onEnd} overlayTop={p.overlayTop} width={p.width} height={p.height}/>,
  };
}
