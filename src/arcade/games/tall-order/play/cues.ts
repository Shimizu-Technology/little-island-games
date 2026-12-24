/**
 * The board's sounds and screen-reader words, heard from the engine's own cues (order p1.13). The arcade loop steps
 * the round with `step`, which collects every cue of every tick; `onFrame` runs once each drawn frame, straight after
 * those steps (and after a touch, a key or Finish), and plays that frame's cues and says its words, then empties the
 * list. So a catch is heard in the frame its tick ran in, never a frame later, and two cues in one frame both play.
 *
 * With a screen reader on, the first frame of the round says the start, and each frame after says what it finished.
 */
import { useCallback, useEffect, useRef } from 'react';
import { announce, useScreenReader } from '../../../../components/screenReader';
import { orderStep, type OrderCue, type OrderInput, type OrderState } from '../order/engine';
import { orderTones } from './sounds';
import { announcementBetween, startWords } from './voice';

export type OrderTone = (tone: string, haptic?: boolean) => void;
/** What the board remembers between frames: the round's phase at the last frame, and whether the start was said. */
export type FrameMemory = { phase: OrderState['phase']; started: boolean };

/**
 * One frame's cues: their sounds through `tone` (with no haptic of their own; the board's own feel vibrates), and,
 * when `say` is given, their words, the start first if it hasn't been said; a quiet frame says nothing. `heard` is emptied and `memory` moves on.
 * Pure of React, so a test can drive it frame by frame.
 */
export function playFrame(memory: FrameMemory, s: OrderState, heard: OrderCue[], tone: OrderTone | undefined, say: ((words: string) => void) | null, scratch: string[] = []) {
  if (tone) for (const key of orderTones(heard, scratch)) tone(key, false);
  if (say) {
    const start = !memory.started && memory.phase === 'play' ? startWords(s.card) : '';
    if (start) memory.started = true;
    const words = [start, announcementBetween(memory, s, heard)].filter(Boolean).join(' ');
    if (words) say(words);
  }
  memory.phase = s.phase;
  heard.length = 0;
}

export function useOrderCues(onTone: OrderTone | undefined) {
  const reader = useScreenReader();
  const heard = useRef<OrderCue[]>([]), scratch = useRef<string[]>([]), memory = useRef<FrameMemory>({ phase: 'play', started: false });
  const live = useRef({ onTone, reader });
  useEffect(() => { live.current = { onTone, reader }; }, [onTone, reader]);
  const step = useCallback((s: OrderState, input: OrderInput, dt: number) => orderStep(s, input, dt, heard.current), []);
  const onFrame = useCallback((s: OrderState) => {
    playFrame(memory.current, s, heard.current, live.current.onTone, live.current.reader ? announce : null, scratch.current);
  }, []);
  return { step, onFrame };
}
