/**
 * This module decides which of the beach's offline sound clips, and which haptics, each frame of play asks
 * for (spec-beach-ball: "Sound" and "Haptics"). Both are read from the engine's own cues and state, so a
 * sound or a tap never starts a rule of its own.
 *
 * The clips are made by scripts/art/beach-premium-sounds.mjs into play/effects.generated.ts, and the
 * arcade's player loads them by index under the keys `beachTone` gives. There are nine cues, and the
 * score cue has five more clips that rise in pitch, one for each point in Counting Coast.
 *
 * Every cue that happens is played, even when two land in the same frame. The six short cues that two balls
 * can make together (both paddle sounds, the wall knock, the float boing, the score chime and the drop-in
 * pop) each have two voices, so a pair in one frame starts at once; any further repeat waits in the
 * arcade's voice pool rather than being dropped.
 *
 * Haptics go through the same arcade player, so they follow the Sound and Game Sounds settings, a sheet
 * that is open and Reduce Motion exactly as every other game's do. The player feels each clip by its row
 * in `arcadeFeel` (src/components/feel.ts), which `beachFeel` mirrors. Each kind is felt at most once in a
 * frame, so two balls that land together give one tap rather than a buzz.
 */
import type { Feel } from '../../../../components/feel';
import { worldOf } from '../../../types';
import { BIBI_TIRED } from './constants';
import type { BeachEvent, BeachPlayState } from './engine';

/** Clip 0 is the soft paddle cushion, played for a still block and for every return of Bibi's. */
export const CUSHION = 0;
/** Clip 1 is the brighter flick thwack, played for an active flick return. */
export const FLICK = 1;
/** Clip 2 is the knock of the ball on the driftwood wall. */
export const KNOCK = 2;
/** Clip 3 is the boing of the ball off the tide pool's float ring. */
export const BOING = 3;
/** Clip 4 is the surf splash with its score chime. */
export const SCORE = 4;
/** Clip 5 is the drop-in pop, played as a served ball turns solid. */
export const POP = 5;
/** Clip 6 is the chime that marks match point. */
export const MATCH_POINT = 6;
/** Clip 7 is the puff Bibi gives when she tires. */
export const PUFF = 7;
/** Clip 8 is the fanfare that plays when a match is won. */
export const FANFARE = 8;
/** The nine distinct cues come first, in the order above. */
export const BEACH_CUES = 9;
/** Counting Coast's rising score chimes follow them, one for each of a side's first five points. */
export const RISING = BEACH_CUES;
/** There are five rising chimes, one for each of a side's first five points. */
export const RISING_STEPS = 5;
/** This is how many clips the sound script makes in all. */
export const BEACH_CLIPS = BEACH_CUES + RISING_STEPS;

/** This gives the arcade player's key for a clip. */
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
 * This is the haptic the arcade player gives a clip, as its row in `arcadeFeel` says: a light crisp tap on a
 * paddle hit, a subtle tick on a wall or float ring bounce, and a warm double pulse (the system's success
 * pattern) on a point scored and on a win. The drop-in pop, the match point chime and Bibi's puff are not felt.
 */
export function beachFeel(clip: number): Feel | null {
  if (clip === CUSHION || clip === FLICK) return 'tap';
  if (clip === KNOCK || clip === BOING) return 'select';
  if (clip === SCORE || clip === FANFARE || (clip >= RISING && clip < BEACH_CLIPS)) return 'success';
  return null;
}

/**
 * Whether the player should feel each clip of a frame, in the same order: only the first clip of each kind
 * of haptic is felt, so a frame gives each kind once at most, and a clip that has no haptic is never felt.
 * Bibi winning a solo match is felt once, through its winning point and the fanfare together.
 */
export function beachHaptics(clips: readonly number[], out: boolean[] = []): boolean[] {
  out.length = 0;
  let tap = false, tick = false, warm = false;
  for (const clip of clips) {
    const kind = beachFeel(clip);
    const first = kind === 'tap' ? !tap : kind === 'select' ? !tick : kind === 'success' ? !warm : false;
    if (kind === 'tap') tap = true;
    else if (kind === 'select') tick = true;
    else if (kind === 'success') warm = true;
    out.push(first);
  }
  return out;
}

/** This says whether a tone key is one of the six short clips that two balls can make together, which have two voices. */
export function beachPaired(key: string): boolean {
  const clip = /^beach-(\d+)$/.exec(key);
  return clip !== null && Number(clip[1]) >= CUSHION && Number(clip[1]) <= POP;
}
