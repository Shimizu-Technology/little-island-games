/**
 * What each moment of a round sounds and feels like (spec: "Sound", "Haptics"), and when the Islander cheers
 * (spec: "Launchers (Coco) and outfits").
 *
 * The 3D grove plays its own sounds (`palm-` tones, made by scripts/art/palm-premium-sounds.mjs and loaded by
 * the arcade only while a world plays the 3D grove). The wave clear and the level clear play the arcade's
 * shared clear tone. Haptics: the lightest tick on a toss, a crisp pop on a net, a warm pulse on a power-up
 * caught and on a wave or level clear, and a soft thud on a leaf shield and a lost heart. Nothing else
 * buzzes, and a wrong Number Grove answer never does.
 */
import type { CheerReason } from '../three/stance';
import type { PatrolMoment } from './moments';

/** A tone key the arcade's audio plays, and whether it carries the haptic `arcadeFeel` gives that key. */
export type Tone = { tone: string; haptic: boolean };

const TONES: Partial<Record<PatrolMoment, Tone>> = {
  toss: { tone: 'palm-toss', haptic: true },
  bonk: { tone: 'palm-bonk', haptic: false },
  net: { tone: 'palm-net', haptic: true },
  'crown-net': { tone: 'palm-confetti', haptic: false },
  shield: { tone: 'palm-shield', haptic: true },
  // A breeze shield blowing a diver home sounds like a leaf shield's bounce, with no thud: no heart is at stake.
  blow: { tone: 'palm-shield', haptic: false },
  heart: { tone: 'palm-heart', haptic: true },
  dive: { tone: 'palm-dive', haptic: false },
  drop: { tone: 'palm-drop', haptic: false },
  twin: { tone: 'palm-twin', haptic: true },
  repair: { tone: 'palm-repair', haptic: true },
  'crown-in': { tone: 'palm-crown', haptic: false },
  breather: { tone: 'palm-breather', haptic: false },
  'wave-clear': { tone: 'clear', haptic: true },
  clear: { tone: 'clear', haptic: true },
  // The clear beat's gliding bubbles pop at the Islander with the drop's chime.
  pop: { tone: 'palm-drop', haptic: false },
};
/** The tone for a moment, or null for a moment that plays none. */
export const patrolTone = (moment: PatrolMoment): Tone | null => TONES[moment] ?? null;

/** Number Grove's wrong answer: a soft boop and no haptic, for the 3D Number Grove when it is served. */
export const WRONG_ANSWER: Tone = { tone: 'palm-boop', haptic: false };

/** Every tone the 3D grove can play, for the audio and haptic checks. */
export const patrolTones = (): Tone[] => [...Object.values(TONES), WRONG_ANSWER];

/** The cheer a moment starts, if any: a wave cleared, a power-up caught, the Crown netted, or the level won. */
export function cheerFor(moment: PatrolMoment): CheerReason | null {
  if (moment === 'twin' || moment === 'repair') return 'power-up';
  if (moment === 'clear') return 'victory';
  if (moment === 'wave-clear' || moment === 'crown-net') return 'wave-clear';
  return null;
}
