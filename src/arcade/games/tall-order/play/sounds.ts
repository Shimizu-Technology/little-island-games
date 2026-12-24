/**
 * Which of Tall Order's own sounds (play/soundBank.ts) each frame plays, read from the engine's cues (order p1.13).
 * The engine hears every cue on the tick it happens (`orderStep`'s `listen`), and the board plays a frame's cues in that
 * same frame, so a catch is heard within CATCH_LATE_MS of its judged tick at any frame rate down to 20 a second.
 *
 * Each cue plays its own clip: a catch the pitch of its kind of fruit, the settle, a bounce-off, and a finished order's
 * ribbon tie with Rio's call. A miss plays nothing. The picnic's cheer plays at the end's picnic beat (play/Board.tsx).
 * The sounds go through the arcade's own player, so they follow the Sound and Game Sounds settings and a sheet that is
 * open as every arcade game's do; the board's own vibration (play/Round.tsx) keeps to Reduce Motion, so these cues ask
 * the player for no haptic of their own.
 */
import type { OrderCue } from '../order/engine';
import type { FruitKind } from '../order/levels';
import { ORDER_CLIPS, type OrderClip } from './soundBank';

/** A catch is heard within this many milliseconds of the tick it is judged on. */
export const CATCH_LATE_MS = 50;

/** The arcade player's key for one of the bank's clips. */
export const orderTone = (clip: OrderClip) => `order-${clip}` as const;
/** Every key the bank registers, one per clip. */
export const ORDER_TONES = ORDER_CLIPS.map(orderTone);
export const catchTone = (kind: FruitKind) => orderTone(`catch-${kind}`);
export const SETTLE_TONE = orderTone('settle');
export const BOUNCE_TONE = orderTone('bounce');
export const RIBBON_TONE = orderTone('ribbon');
export const RIO_TONE = orderTone('rio');
/** The picnic's cheer: Tall Order's own, in place of the arcade cheer it used before its sounds were made. */
export const PICNIC_TONE = orderTone('cheer');

/** The sounds a frame's cues play, in the order they happened. */
export function orderTones(cues: readonly OrderCue[], out: string[] = []): string[] {
  out.length = 0;
  for (const c of cues) {
    if (c.cue === 'catch') out.push(catchTone(c.kind));
    else if (c.cue === 'settle') out.push(SETTLE_TONE);
    else if (c.cue === 'bounce') out.push(BOUNCE_TONE);
    else if (c.cue === 'ribbon') out.push(RIBBON_TONE, RIO_TONE);
  }
  return out;
}
