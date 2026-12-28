/**
 * `SplashFrame`: what one drawn frame shows, in lagoon units (design note §3). The stand-in board (StandInWorld.ts)
 * and the 3D lagoon that replaces it (splash p1.14) share it, with the touch stream and the view's mapping, and
 * nothing else. Worlds only read it: they never change the engine's state.
 */
import type { Atmosphere } from '../../../../home/atmosphere';
import { objectAt } from '../splash/arc';
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import { weatherPieces, type SkyId, type WeatherId, type WeatherPiece } from '../three/sky';
import { dolphinAt, type Dolphin } from './dolphin';
import { END_BEAT_REDUCED_SECONDS, END_CLEAR_SECONDS, END_FADE_SECONDS, endFade } from './endBeat';
import { halfAt, type Half } from './halves';
import { TRAIL_SECONDS, TRAIL_SLOTS, trailPoints } from './trail';
import { screenToLagoon, type SplashView } from './view';

/**
 * Drawing order is depth, set once here and used by every world, in H. Whole fruit and puffer fish are centred on the
 * launch plane (z = 0). Each half's nearest point is at `halves` or behind it: behind the largest Helper fruit's rear
 * (its radius, 0.1474 H, ridges, stems and spikes included), so no half ever covers a whole fruit, on the flat stand-in
 * or in the 3D lagoon. Flip is behind the halves, out in the waves. The water surface and the shore, the Islander and
 * the basket are in front of the band; the Islander is never over it (view.ts), and a half falls behind the basket's
 * front rim into it. The trail is drawn last, with no depth test.
 */
export const DEPTH = { whole: 0, halves: -0.16, flip: -0.5, water: 0.1, shore: 0.2, trail: 0.3 } as const;
export { TRAIL_SLOTS, TRAIL_TICKS } from './trail';
/** How long a missed fruit's splash shows, in seconds. */
export const SPLASH_SECONDS = 0.5;
/** How long a big splash stays in the frame for Flip's cheer, in seconds. */
export const CHEER_SECONDS = 1;
/** How long a sliced puffer fish shows, with its −3, in seconds. */
export const PUFF_SECONDS = 0.8;
/** How long a sliced fruit's juice sprays from where it was cut, in seconds. */
export const JUICE_SECONDS = 0.35;

/**
 * A whole object as drawn. `toss` is the round-global index of the toss it came from: the frame lists whole objects
 * flat, oldest toss first, so a fruit rising from the next toss is drawn over one still falling from the one before
 * (spec change 1; design note §3, "Crossing fruit").
 */
export type FrameObject = {
  readonly id: number; readonly kind: 'fruit' | 'puffer'; readonly look: number; readonly toss: number; readonly x: number; readonly y: number; readonly r: number; readonly spin: number;
  /** How much of it shows, 1 to 0: below 1 only as it fades out in the round's end beat (endBeat.ts, `endFade`). Absent is 1. */
  readonly fade?: number;
};
export type FrameTrail = { readonly finger: number; readonly points: readonly { readonly x: number; readonly y: number; readonly age: number }[] };
export type SplashFrame = {
  readonly camera: SplashView['camera'];
  readonly objects: readonly FrameObject[];
  readonly halves: readonly Half[];
  readonly trails: readonly FrameTrail[];
  /** Flip the dolphin, out in the waves behind the band (play/dolphin.ts): drawing only, never cut. */
  readonly flip: Dolphin;
  readonly basket: { readonly x: number; readonly y: number };
  /** Where the Islander stands, in lagoon units: the feet's point and the place's size. Never over the band (view.ts). */
  readonly islander: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Missed fruit going back into the water, and those that land through the end beat. `size` is the ring's share of a full one (absent is 1): the small ring of an object fading out at the waterline. */
  readonly splashes: readonly { readonly x: number; readonly age: number; readonly size?: number }[];
  /** Big splashes in the last second: how many fruit, where the last one was cut, and how long ago. Flip cheers them (splash p1.15). */
  readonly bigSplashes: readonly { readonly fruit: number; readonly x: number; readonly y: number; readonly age: number }[];
  /** Puffer fish sliced in the last `PUFF_SECONDS`, where each was cut: they puff up and roll back into the sea (splash p1.15). */
  readonly puffs: readonly { readonly x: number; readonly y: number; readonly age: number }[];
  /** Each fruit sliced in the last `JUICE_SECONDS`: where it was cut, its look and the swipe's direction. None under Reduce Motion. */
  readonly juice: readonly { readonly id: number; readonly x: number; readonly y: number; readonly look: number; readonly dx: number; readonly dy: number; readonly age: number }[];
  /** Home's sky and weather (three/sky.ts), and the weather's pieces in the world on this frame. */
  readonly sky: SkyId;
  readonly weather: WeatherId;
  readonly weatherPieces: readonly WeatherPiece[];
  readonly reduced: boolean;
  /** How much of the halves shows, 1 to 0: 1 but in Reduce Motion's end beat, where they fade where they are (splash p1.21). */
  readonly halvesFade: number;
};

/**
 * The frame for the engine's state on this view. `lifted` are the trails of fingers that have just lifted, still
 * fading (trail.ts, `TrailMemory`); they draw after the fingers still down, up to `TRAIL_SLOTS` trails in all. `clock`
 * is the board's seconds of play, for Flip between tosses and the weather; `atmosphere` is Home's sky and weather.
 *
 * Reduce Motion keeps the arcs and slicing exactly as the engine has them, and drops the juice spray and the splashes,
 * the rain, snow and leaves (fireflies hold still), Flip's movement between tosses and the fruit's slow spin.
 *
 * `afterEnd` is the seconds of the round's end beat drawn so far (endBeat.ts, splash p1.21), drawing only: the engine's
 * state stays as the round ended. Through the beat the halves glide on into the basket, the juice, splashes and the last
 * swipe's trail play out,
 * anything still in the air (Free Play's Finish) falls on along its arc into the water with a missed fruit's ring, and
 * Flip leaps once. An object that would still be in the air near the beat's cap fades out where it is (endBeat.ts,
 * splash p1.24). Under Reduce Motion the halves and anything still in the air stay where they are and fade out (the
 * objects a little sooner, so they are gone before the card).
 */
export function splashFrame(s: SplashState, view: SplashView, clock: number, reduced: boolean, lifted: readonly FrameTrail[] = [], atmosphere?: Atmosphere, afterEnd?: number): SplashFrame {
  const after = s.phase === 'done' ? Math.max(0, afterEnd ?? 0) : 0, later = after * TICKS_PER_SECOND;
  // Oldest toss first; within a toss, in launch order (the state keeps both already, and the sort keeps them so).
  // Through the end beat, an object still in the air falls on along its arc and goes once it is down in the water.
  // Under Reduce Motion it holds where the round left it instead, and fades out there. Near the beat's cap, one that
  // would still be up fades out where it is (endBeat.ts, `endFade`).
  const ending = s.phase === 'done' && after > 0, moved = reduced ? 0 : later;
  const splashes: { x: number; age: number; size?: number }[] = [];
  const objects: FrameObject[] = [];
  for (const o of [...s.objects].sort((a, b) => a.toss - b.toss || a.id - b.id)) {
    const fade = ending ? endFade(o, s, after, reduced) : 1;
    if (ending && !reduced) {
      const down = (later - (o.land - s.tick)) / TICKS_PER_SECOND;
      // Down in the water through the beat, as a missed fruit goes: its ring where it went in. Not a miss: the engine never sees it.
      if (down >= 0 && fade > 0 && down < SPLASH_SECONDS) splashes.push({ x: objectAt(o, o.land).x, age: down });
      // Fading out near the cap with its body in the water: a small ring there as it goes.
      const from = END_CLEAR_SECONDS - END_FADE_SECONDS, gone = after - from, at = objectAt(o, s.tick + from * TICKS_PER_SECOND);
      if (fade < 1 && o.land - s.tick > from * TICKS_PER_SECOND && gone >= 0 && gone < SPLASH_SECONDS && at.y < o.r) splashes.push({ x: at.x, age: gone, size: 0.5 });
    }
    if (s.tick + moved >= o.land || fade <= 0) continue;
    const at = objectAt(o, s.tick + moved);
    // Spin is a picture only: each fruit turns slowly, its way set by its id, and keeps turning as it falls through the end beat.
    const spin = reduced ? 0 : ((o.id % 2 ? 1 : -1) * (s.tick + moved - o.launch)) / TICKS_PER_SECOND;
    objects.push(fade < 1 ? { id: o.id, kind: o.kind, look: o.look, toss: o.toss, x: at.x, y: at.y, r: o.r, spin, fade } : { id: o.id, kind: o.kind, look: o.look, toss: o.toss, x: at.x, y: at.y, r: o.r, spin });
  }
  const halves: Half[] = [], bigSplashes: SplashFrame['bigSplashes'][number][] = [], puffs: SplashFrame['puffs'][number][] = [];
  const juice: SplashFrame['juice'][number][] = [];
  for (const e of s.events) {
    // Under Reduce Motion the halves hold where the round left them through the end beat; everything else plays on.
    const t = (s.tick - e.tick) / TICKS_PER_SECOND + after, held = reduced ? t - after : t;
    if (e.kind === 'split') {
      halves.push(...halfAt(e, view.basket, held));
      if (!reduced && t < JUICE_SECONDS) juice.push({ id: e.id, x: e.x, y: e.y, look: e.look, dx: e.dx, dy: e.dy, age: t });
    } else if (e.kind === 'bigSplash') {
      if (t < CHEER_SECONDS) bigSplashes.push({ fruit: e.fruit, x: e.x, y: e.y, age: t });
    } else if (e.kind === 'puff') {
      if (t < PUFF_SECONDS) puffs.push({ x: e.x, y: e.y, age: t });
    } else if (!reduced && t < SPLASH_SECONDS) splashes.push({ x: e.x, age: t });
  }
  const live = s.hands.fingers.filter(f => !f.stale).map(f => ({ finger: f.id, points: trailPoints(f.trace, s.tick) })).filter(t => t.points.length > 1);
  // Through the end beat the engine's ticks stand still, so every trail ages by the beat's seconds and fades out as a
  // lifted finger's does, never frozen in the sky.
  const aged = after > 0 ? [...live, ...lifted].map(t => ({ ...t, points: t.points.map(p => ({ ...p, age: p.age + after })).filter(p => p.age <= TRAIL_SECONDS) })).filter(t => t.points.length > 1) : [...live, ...lifted];
  const trails = aged.slice(0, TRAIL_SLOTS);
  const r = view.islander, feet = screenToLagoon(view, r.x + r.width / 2, r.y + r.height);
  const islander = { x: feet.x, y: feet.y, width: r.width / view.H, height: r.height / view.H };
  // Flip cheers the newest big splash still in the frame.
  const cheer = bigSplashes.length ? Math.min(...bigSplashes.map(b => b.age)) : null;
  const flip = dolphinAt(s, clock, cheer, reduced, afterEnd === undefined ? undefined : after);
  const sky = atmosphere?.timeOfDay ?? 'day', weather = atmosphere?.weather ?? 'clear';
  return {
    camera: view.camera, objects, halves, trails, flip, basket: view.basket, islander, splashes, bigSplashes, puffs, juice,
    sky, weather, weatherPieces: weatherPieces(weather, clock, view.camera, reduced), reduced,
    halvesFade: reduced && after > 0 ? Math.max(0, 1 - after / END_BEAT_REDUCED_SECONDS) : 1,
  };
}
