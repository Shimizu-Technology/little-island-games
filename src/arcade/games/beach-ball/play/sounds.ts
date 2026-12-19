/**
 * Which of the beach's offline sound clips and which haptic each frame of play asks for (spec-beach-ball:
 * "Sound" and "Haptics"). Both are read from the engine's own cues and state, so a sound or a tap never
 * starts a rule of its own.
 *
 * The clips are made by scripts/art/beach-premium-sounds.mjs into play/effects.generated.ts, and the
 * arcade's player loads them by index under the keys `beachTone` gives. There are nine cues, and the
 * score cue has five more clips that rise in pitch, one for each point in Counting Coast.
 *
 * Every cue that happens is played, even when two land in the same frame: the arcade's voice pools
 * queue a repeat rather than dropping it. Haptics are felt at most once per kind in one frame, so two
 * balls that land together give one tap rather than a buzz.
 */
import type { Feel } from '../../../../components/feel';
import { worldOf } from '../../../types';
import { BIBI_TIRED } from './constants';
import type { BeachEvent, BeachPlayState } from './engine';

/** The soft paddle cushion, for a still block and for every return of Bibi's. */
export const CUSHION = 0;
/** The brighter flick thwack, for an active flick return. */
export const FLICK = 1;
/** The driftwood wall knock. */
export const KNOCK = 2;
/** The tide-pool float boing. */
export const BOING = 3;
/** The surf splash with its score chime. */
export const SCORE = 4;
/** The drop-in pop, as a served ball turns solid. */
export const POP = 5;
/** The match point chime. */
export const MATCH_POINT = 6;
/** Bibi's tired puff. */
export const PUFF = 7;
/** The victory fanfare. */
export const FANFARE = 8;
/** The nine distinct cues come first, in the order above. */
export const BEACH_CUES = 9;
/** Counting Coast's rising score chimes follow them, one for each of a side's first five points. */
export const RISING = BEACH_CUES;
export const RISING_STEPS = 5;
/** Every clip the sound script makes. */
export const BEACH_CLIPS = BEACH_CUES + RISING_STEPS;

/** The arcade player's key for a clip. */
export const beachTone = (clip: number) => `beach-${clip}`;

/** The score clip for a point: a rising chime by the scorer's count in Counting Coast, the plain one elsewhere. */
export function scoreClip(level: BeachPlayState['level'], points: number): number {
  if (level === 'endless' || worldOf(level) !== 'learn') return SCORE;
  return RISING + Math.max(0, Math.min(RISING_STEPS - 1, points - 1));
}

/**
 * The clips one frame plays, in the order they happened: every paddle, wall, ring, point, match point and
 * match end cue, then each ball that turned solid at the end of its drop-in, then Bibi's puff when she
 * has just tired. `before` is the state the frame started from.
 */
export function beachClips(before: BeachPlayState, after: BeachPlayState, heard: readonly BeachEvent[], out: number[] = []): number[] {
  out.length = 0;
  for (const e of heard) {
    if (e.cue === 'paddle') out.push(e.flick ? FLICK : CUSHION);
    else if (e.cue === 'wall') out.push(KNOCK);
    else if (e.cue === 'ring') out.push(BOING);
    else if (e.cue === 'point' && e.seat !== null) out.push(scoreClip(after.level, after.points[e.seat]));
    else if (e.cue === 'match') out.push(MATCH_POINT);
    else if (e.cue === 'clear' || e.cue === 'over') out.push(FANFARE);
  }
  if (after.phase === 'play') {
    for (let i = 0; i < after.balls.length; i++) {
      const was = before.balls[i];
      if (was && was.wait > 0 && after.balls[i].wait === 0) out.push(POP);
    }
  }
  if (after.mode === 'solo' && before.bibi.returns < BIBI_TIRED && after.bibi.returns >= BIBI_TIRED) out.push(PUFF);
  return out;
}

/**
 * The haptics one frame gives: a light crisp tap on a paddle hit, a subtle tick on a wall or float ring
 * bounce, and a warm double pulse (the system's success pattern) on a point scored and on a win. Bibi
 * winning a solo match is felt through its winning point. Each kind is felt once per frame at most.
 */
export function beachFeels(heard: readonly BeachEvent[], out: Feel[] = []): Feel[] {
  out.length = 0;
  let tap = false, tick = false, warm = false;
  for (const e of heard) {
    if (e.cue === 'paddle') tap = true;
    else if (e.cue === 'wall' || e.cue === 'ring') tick = true;
    else if (e.cue === 'point' || e.cue === 'clear') warm = true;
  }
  if (tap) out.push('tap');
  if (tick) out.push('select');
  if (warm) out.push('success');
  return out;
}
