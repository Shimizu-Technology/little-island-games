/**
 * Tall Order's arcade entry (plays.tsx delegates here). World 1's eight levels and Free Play, on the stand-in board,
 * with its own goal, finish title and lesson words. Later Phase 1 work changes only this entry, never plays.tsx.
 */
import React from 'react';
import type { ArcadePlay } from '../../../plays';
import type { LevelId } from '../../../types';
import { orderLevel, orderLevels } from '../order/levels';
import { OrderBoard } from './Board';

export const ORDER_GOAL = 'Slide the tray. Catch the fruit on the card.';
export const ORDER_TEACHING = 'Drag to slide the tray under the falling fruit. Catch the fruit Rio’s card asks for. A miss just drops in the sand.';

export const orderPlay: ArcadePlay = {
  levels: orderLevels,
  level: (id: LevelId) => orderLevel(id) ?? orderLevels[0],
  // Tall Order's own recorded intros come later; until then the card has no spoken intro of its own.
  speech: () => 'arcade-order-intro',
  clearedTitle: 'Picnic time!',
  goal: () => ORDER_GOAL,
  teachingDetail: () => ORDER_TEACHING,
  learningSkill: () => null,
  Board: p => {
    const level = p.level === 'endless' ? p.level : orderLevel(p.level.id) ?? orderLevels[0];
    return <OrderBoard level={level} seed={p.seed} helper={p.helper} active={p.active} width={p.width} height={p.height} overlayTop={p.overlayTop} onResult={p.onResult} onEnd={p.onEnd}/>;
  },
};
