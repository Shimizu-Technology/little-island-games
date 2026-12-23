/**
 * Tall Order's arcade entry (plays.tsx delegates here). World 1's eight levels and Free Play, on the stand-in board,
 * with its own goal, finish title and lesson words. Later Phase 1 work changes only this entry, never plays.tsx.
 */
import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { LevelId } from '../../../types';
import { orderLevel, orderLevels } from '../order/levels';

/**
 * The board loads the first time a round shows it, never with the arcade, so the play table loads no renderer.
 */
export const OrderBoard = React.lazy(() => import('./Board').then(m => ({ default: m.OrderBoard })));

export const ORDER_GOAL = 'Slide the tray. Catch the fruit on the card.';
export const ORDER_TEACHING = 'Drag to slide the tray under the falling fruit. Catch the fruit Rio’s card asks for. A miss just drops in the sand.';
/** On the start card and the Pause sheet, beside the Helper switch. */
export const ORDER_HELPER = 'Helper makes the fruit fall slower and the tray wider. Same fruit, same stars.';

export const orderPlay: ArcadePlay = {
  levels: orderLevels,
  level: (id: LevelId) => orderLevel(id) ?? orderLevels[0],
  // Tall Order's own recorded intros come later; until then the card has no spoken intro of its own.
  speech: () => 'arcade-order-intro',
  clearedTitle: 'Picnic time!',
  goal: () => ORDER_GOAL,
  teachingDetail: () => ORDER_TEACHING,
  helperDetail: ORDER_HELPER,
  learningSkill: () => null,
  Board: p => {
    const level = p.level === 'endless' ? p.level : orderLevel(p.level.id) ?? orderLevels[0];
    return <Suspense fallback={null}><OrderBoard level={level} seed={p.seed} helper={p.helper} active={p.active} width={p.width} height={p.height} overlayTop={p.overlayTop} onResult={p.onResult} onEnd={p.onEnd} onPause={p.onPause}/></Suspense>;
  },
};
