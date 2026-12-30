/**
 * Tall Order's arcade entry (plays.tsx delegates here). World 1's eight levels and Free Play, on the 3D beach, with its
 * own goal, finish title, lesson words and "Show me" lesson (play/lesson.ts, a real round played by scripted drags), and its frame meter on the Pause sheet of Little Island Dev. It draws Home's
 * sky and weather on the beach itself (`ownWeather`), and gives the app's haptics setting to the board. Later Phase 1 work changes only this entry, never plays.tsx.
 */
import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { LevelId } from '../../../types';
import { orderLevel, orderLevels, servedSeed } from '../order/levels';
import { numberCredit, numberLevel, numberLevels } from '../order/number';
import { orderRoundHeaderMode } from './framing';
import { LazyOrderLesson } from './lessonEntry';
import { resetOrderTally } from './meter';
import { lockOrderUpright } from './upright';
import { NUMBER_STAND_SHOWN, ORDER_3D } from './switch';
import { FirstFrameWait } from '../../../kit3d/firstFrame';
import { OrderLoadingBeach } from './loadingBeach';

/**
 * The board loads the first time a round shows it, never with the arcade, so the play table loads no renderer, store
 * reader or haptics module (play/Round.tsx).
 */
export const OrderBoard = React.lazy(() => import('./Round').then(m => ({ default: m.OrderRound })));
/** The Pause sheet's frame meter loads the first time a Pause sheet shows it, as the board does. */
export const OrderPauseMeter = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.OrderPauseMeter })));

export const ORDER_GOAL = 'Slide the tray. Catch the fruit on the card.';
export const ORDER_TEACHING = 'Drag to slide the tray under the falling fruit. Catch the fruit Rio’s card asks for. A miss just drops in the sand.';
/** Free Play's lesson also shows a fruit the card doesn't want bouncing off, so its words say so. */
export const ORDER_FREE_TEACHING = `${ORDER_TEACHING} A fruit the card doesn’t want bounces off the top.`;
/**
 * The playing intro, spoken by "Hear how to play" in both voices (scripts/arcade-speech.json `arcade-order-intro`; the
 * build lead records it at turn-on, and until then src/arcade/unrecorded.ts keeps it quiet).
 */
export const ORDER_INTRO = 'Slide your tray under the falling fruit. Catch the fruit on Rio’s card, and stack them tall. A miss just drops in the sand.';
export const ORDER_INTRO_KEY = 'arcade-order-intro';
/** Number Stand's goal and lesson words (order p2.07). Its two intro lines wait on the build lead's recording. */
export const NUMBER_GOAL = 'Catch fruit to make the number on Rio’s card.';
export const NUMBER_TEACHING = 'Rio’s card shows a number. Catch fruit until you make it. A fruit that would go past it bounces off, and nothing is lost.';
/** The levels the play entry lists: World 1's, and Number Stand's once Phase 2 opens (switch.ts). */
export const orderPlayLevels = NUMBER_STAND_SHOWN ? [...orderLevels, ...numberLevels] : orderLevels;
/** A level by its id among those listed; any other id plays W1-1, as before. */
export const orderPlayLevel = (id: LevelId) => orderLevel(id) ?? (NUMBER_STAND_SHOWN ? numberLevel(id) : undefined) ?? orderLevels[0];
const learning = (level: { world: string } | 'endless' | undefined) => level !== undefined && level !== 'endless' && level.world === 'learn';

/** On the start card and the Pause sheet, beside the Helper switch. */
export const ORDER_HELPER = 'Helper makes the fruit fall slower and the tray wider. Same fruit, same stars.';

/** A round drawn on the 3D beach draws Home's sky and weather itself (order p1.11), so the shared 2D layer is off over it. */
export const orderOwnWeather = (level: { world: string } | 'endless') => ORDER_3D.has(level === 'endless' ? level : level.world);

export const orderPlay: ArcadePlay = {
  levels: orderPlayLevels,
  level: orderPlayLevel,
  // The playing intro's words are written (ORDER_INTRO); its two voices are recorded at turn-on.
  speech: () => ORDER_INTRO_KEY,
  clearedTitle: 'Picnic time!',
  goal: level => (learning(level) ? NUMBER_GOAL : ORDER_GOAL),
  teachingDetail: (_learning, _together, level) => (level === 'endless' ? ORDER_FREE_TEACHING : learning(level) ? NUMBER_TEACHING : ORDER_TEACHING),
  // "Show me" plays a real round on the 3D beach: World 1's lesson, or Free Play's with a bounce (play/lesson.ts).
  Teach: p => <LazyOrderLesson level={p.level} outfit={p.outfit} active={p.active}/>,
  helperDetail: ORDER_HELPER,
  // A finished Number Stand level credits counting out or adding (order/number.ts); World 1 credits none.
  learningSkill: numberCredit,
  // The level card, map and Pause sheet picture the child's Islander holding their chosen tray, and the result the tray
  // by itself beside them (play/pictures.tsx, drawn through the arcade medallion once the game is switched on).
  heroWithIslander: () => true,
  // Phones play upright; the iPad plays both ways (play/upright.ts).
  lockUpright: lockOrderUpright,
  // The header is chosen from the window's size and text size (play/header.ts), and the round draws edge to edge, so
  // the sand reaches the screen's edges while the board keeps its own framing inside the safe areas (play/framing.ts).
  headerMode: (_level, view) => orderRoundHeaderMode(view),
  edgeToEdge: () => true,
  // Little Island Dev's frame meter, counted across a visit to the level map (play/meter.ts).
  PauseExtra: () => <Suspense fallback={null}><OrderPauseMeter/></Suspense>,
  onMap: resetOrderTally,
  // Home's sky and weather are drawn in 3D by the board's beach, through this entry, never by the game's name.
  ownWeather: orderOwnWeather,
  Board: p => {
    const level = p.level === 'endless' ? p.level : orderPlayLevel(p.level.id);
    // While the board's 3D code loads, the beach painted flat holds its place (play/Backdrop.tsx), and the screen keeps
    // the start view up (FirstFrameWait). A World 1 level plays only a seed the planning bot proved (order/proved.ts);
    // Free Play gets its own proofs later. Number Stand plays any seed: its drawer always brings a way to finish
    // (tests/order-number.test.ts).
    const seed = level === 'endless' || level.world === 'learn' ? p.seed : servedSeed(level as (typeof orderLevels)[number], p.seed);
    return <Suspense fallback={<><OrderLoadingBeach level={level} width={p.width} height={p.height} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} atmosphere={p.atmosphere}/><FirstFrameWait/></>}><OrderBoard level={level} seed={seed} helper={p.helper} active={p.active} width={p.width} height={p.height} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} onResult={p.onResult} onEnd={p.onEnd} onPause={p.onPause} onTone={p.onTone} atmosphere={p.atmosphere} outfit={p.outfit}/></Suspense>;
  },
};
