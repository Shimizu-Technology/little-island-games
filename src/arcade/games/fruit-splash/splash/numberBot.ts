/**
 * Number Splash's planning bot (spec-fruit-splash: "Fairness"). It plays the real engine with one finger, as the
 * slicing worlds' bot does: it reacts 0.35 s late, swipes no faster than 3 H/s, lifts its finger for at least 0.15 s
 * between swipes, and its finger samples 60 times a second.
 *
 * It sees only a `NumberSight`, 0.35 s old: the target and total on the shell, and each bubble in view (its number,
 * place, upward speed and size). It never reads the seed or the engine's state. It picks the biggest number that
 * fits what's left, as a child making a number does, and swipes straight down through that bubble's column. The
 * columns are 0.19 H apart, wider than any bubble's cut circle, so a swipe down one column reaches only its bubble.
 *
 * `chooser` swaps the pick for another child's (the proofs use a careless one that slices any bubble at all).
 */
import { leftOf, numberReduce, numberStep, createNumber, type NumberInput, type NumberState } from './number';
import type { NumberLevel } from './numberLevels';
import { bubbleAt, inView } from './numberRules';
import { TICKS_PER_SECOND } from './tuning';

export const NUMBER_REACTION_TICKS = Math.round(0.35 * TICKS_PER_SECOND);
export const NUMBER_LIFT_TICKS = Math.round(0.15 * TICKS_PER_SECOND);
export const NUMBER_SAMPLE_TICKS = TICKS_PER_SECOND / 60;
/** It swipes at 3 H/s, the fastest it may. */
export const NUMBER_SWIPE_SPEED = 3;
/** Its swipe runs this far above and below where it expects the bubble's centre. */
export const NUMBER_SWIPE_REACH = 0.35;

export type SeenBubble = { readonly id: number; readonly value: number; readonly x: number; readonly y: number; readonly vy: number; readonly r: number };
export type NumberSight = { readonly tick: number; readonly target: number; readonly total: number; readonly bubbles: readonly SeenBubble[] };

export function numberSightOf(s: NumberState): NumberSight {
  return {
    tick: s.tick,
    target: s.targets[s.made] ?? 0,
    total: s.total,
    bubbles: s.slots.flatMap(p => (p.bubble && inView(p.bubble, s.tick) ? [{ id: p.bubble.id, value: p.bubble.value, ...bubbleAt(p.bubble, s.tick) }] : [])),
  };
}

/** Which bubble to swipe, from what it saw, or null to wait. */
export type Chooser = (sight: NumberSight) => SeenBubble | null;

/** The bot's own pick: the biggest number that fits, not about to sink away; the lower id first. */
export const fitChooser: Chooser = sight => {
  const left = sight.target - sight.total;
  const fits = sight.bubbles.filter(b => b.value <= left && !(b.vy < 0 && b.y < 0.2));
  fits.sort((a, b) => b.value - a.value || a.id - b.id);
  return fits[0] ?? null;
};

/**
 * The heights its finger samples on a swipe straight down through `y`, on the 1/1024 H grid. Each sample moves a whole
 * number of grid steps, rounded down, so no segment is faster than 3 H/s.
 */
export function swipeSamples(y: number): number[] {
  const step = Math.floor((NUMBER_SWIPE_SPEED * NUMBER_SAMPLE_TICKS * 1024) / TICKS_PER_SECOND), top = Math.round((y + NUMBER_SWIPE_REACH) * 1024), ys: number[] = [];
  for (let at = top; at >= top - Math.round(2 * NUMBER_SWIPE_REACH * 1024); at -= step) ys.push(at / 1024);
  return ys;
}

export type NumberRunOptions = {
  helper: boolean;
  /** Helper switched at these ticks. */
  switches?: readonly { tick: number; on: boolean }[];
  chooser?: Chooser;
  /** Gives up after this many seconds of play. */
  limit?: number;
  /** Called after every frame. */
  onFrame?: (s: NumberState) => void;
};

export type NumberRun = { state: NumberState; frames: number; strokes: number };

const TICK: NumberInput = { type: 'tick' };

/** Plays one level to its end, or to the limit. */
export function playNumber(level: NumberLevel, seed: number, o: NumberRunOptions): NumberRun {
  let s = createNumber(level, seed, o.helper);
  const choose = o.chooser ?? fitChooser, limit = (o.limit ?? 600) * TICKS_PER_SECOND;
  const sights = new Map<number, NumberSight>();
  const switches = [...(o.switches ?? [])];
  let stroke: { x: number; ys: number[]; i: number } | null = null, lifted = -NUMBER_LIFT_TICKS, frames = 0, strokes = 0;
  const finger = 1;
  while (s.phase === 'play' && s.tick < limit) {
    sights.set(s.tick, numberSightOf(s));
    sights.delete(s.tick - NUMBER_REACTION_TICKS - NUMBER_SAMPLE_TICKS);
    while (switches.length && switches[0].tick <= s.tick) s = numberReduce(s, { type: 'helper', on: switches.shift()!.on });
    if (stroke) {
      stroke.i++;
      if (stroke.i < stroke.ys.length) s = numberReduce(s, { type: 'move', id: finger, x: stroke.x, y: stroke.ys[stroke.i] });
      else {
        s = numberReduce(s, { type: 'up', id: finger });
        stroke = null;
        lifted = s.tick;
      }
    } else if (s.tick - lifted >= NUMBER_LIFT_TICKS) {
      const seen = sights.get(s.tick - NUMBER_REACTION_TICKS);
      const pick = seen && choose(seen);
      if (pick) {
        // Where it expects the centre now, from what it saw: it rises or sinks at the speed it saw.
        const y = pick.y + (pick.vy * NUMBER_REACTION_TICKS) / TICKS_PER_SECOND;
        const ys = swipeSamples(y);
        stroke = { x: pick.x, ys, i: 0 };
        strokes++;
        s = numberReduce(s, { type: 'down', id: finger, x: pick.x, y: ys[0] });
      }
    }
    s = numberStep(s, TICK, NUMBER_SAMPLE_TICKS / TICKS_PER_SECOND);
    frames++;
    o.onFrame?.(s);
  }
  return { state: s, frames, strokes };
}

/** Whether any bubble in view fits what's left. */
export const somethingFits = (s: NumberState) => s.phase === 'done' || s.slots.some(p => !!p.bubble && inView(p.bubble, s.tick) && p.bubble.value <= leftOf(s));
