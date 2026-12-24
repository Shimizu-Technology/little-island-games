/**
 * Tall Order's arcade entry (plays.tsx delegates here). World 1's eight levels and Free Play, on the 3D beach, with its
 * own goal, finish title and lesson words, and its frame meter on the Pause sheet of Little Island Dev. Later Phase 1 work changes only this entry, never plays.tsx.
 */
import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { LevelId } from '../../../types';
import { orderLevel, orderLevels, servedSeed } from '../order/levels';
import { orderRoundHeaderMode } from './framing';
import { resetOrderTally } from './meter';
import { lockOrderUpright } from './upright';

/**
 * The board loads the first time a round shows it, never with the arcade, so the play table loads no renderer.
 */
export const OrderBoard = React.lazy(() => import('./Board').then(m => ({ default: m.OrderBoard })));
/** The Pause sheet's frame meter loads the first time a Pause sheet shows it, as the board does. */
export const OrderPauseMeter = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.OrderPauseMeter })));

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
  // Phones play upright; the iPad plays both ways (play/upright.ts).
  lockUpright: lockOrderUpright,
  // The header is chosen from the window's size and text size (play/header.ts), and the round draws edge to edge, so
  // the sand reaches the screen's edges while the board keeps its own framing inside the safe areas (play/framing.ts).
  headerMode: (_level, view) => orderRoundHeaderMode(view),
  edgeToEdge: () => true,
  // Little Island Dev's frame meter, counted across a visit to the level map (play/meter.ts).
  PauseExtra: () => <Suspense fallback={null}><OrderPauseMeter/></Suspense>,
  onMap: resetOrderTally,
  Board: p => {
    const level = p.level === 'endless' ? p.level : orderLevel(p.level.id) ?? orderLevels[0];
    // A level plays only a seed the planning bot proved (order/proved.ts); Free Play gets its own proofs later.
    const seed = level === 'endless' ? p.seed : servedSeed(level, p.seed);
    return <Suspense fallback={null}><OrderBoard level={level} seed={seed} helper={p.helper} active={p.active} width={p.width} height={p.height} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} onResult={p.onResult} onEnd={p.onEnd} onPause={p.onPause} onTone={p.onTone}/></Suspense>;
  },
};
