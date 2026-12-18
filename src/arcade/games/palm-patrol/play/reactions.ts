/**
 * What each rules cue sounds like, from the app's shared tones (the same ones today's Palm Patrol plays),
 * and when the Islander cheers (spec: "Launchers (Coco) and outfits", "Haptics").
 */
import type { PatrolCue } from '../patrol/engine';
import type { CheerReason } from '../three/stance';

export type Tone = { tone: string; haptic: boolean };
const LIGHT: Tone = { tone: 'coral', haptic: false };
const POP: Tone = { tone: 'clear', haptic: true };
const THUD: Tone = { tone: 'shell-1', haptic: true };
const SOFT: Tone = { tone: 'shell-2', haptic: true };
const TONES: Partial<Record<PatrolCue, Tone>> = {
  toss: LIGHT,
  net: POP,
  bonk: SOFT,
  shield: THUD,
  blow: SOFT,
  heart: THUD,
  dive: { tone: 'shell-2', haptic: false },
  breather: { tone: 'shell-1', haptic: false },
  wave: POP,
  clear: POP,
  drop: { tone: 'coral', haptic: false },
  twin: POP,
  repair: POP,
  pop: POP,
};
/** The tone for a cue, or null for a cue that plays none. */
export const patrolTone = (cue: PatrolCue): Tone | null => TONES[cue] ?? null;

/** The cheer a cue starts, if any: a wave cleared, a power-up caught, or the level won. */
export function cheerFor(cue: PatrolCue, stage: string): CheerReason | null {
  if (cue === 'twin' || cue === 'repair') return 'power-up';
  if (cue === 'clear') return 'victory';
  // The "wave" cue plays both as a wave is netted (the break begins) and as the next one enters.
  if (cue === 'wave' && stage === 'break') return 'wave-clear';
  return null;
}
