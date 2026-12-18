/**
 * The level map's note under each world that plays the 3D grove (spec: "Everything around the game" and
 * "What makes each world different"). Today's notes describe the 2D game: hidden time limits, a "boss" in
 * "fast" formations, and dives that only start in Breadfruit Ridge. A world the off switch plays in 3D
 * shows its own idea instead, and every other world keeps today's note, which lives in the arcade registry
 * and is never changed here (the word games still read today's notes there).
 *
 * Coconut Cove keeps today's note, which already fits the 3D grove.
 */
import type { ArcadeLevel } from '../../../types';
import { palm3DLevel, PALM_3D, type PalmSwitch } from './choose';

/** Each later world's note in 3D, by world id. */
const NOTES_3D: Partial<Record<ArcadeLevel['world'], string>> = {
  w2: 'Sea-breeze swoops, the first dives and power-up bubbles.',
  w3: 'Moonlight, V shapes and armored beetles that need two nets.',
  w4: 'Twin wings, and dives that aim straight at your Islander.',
  w5: 'Rain on the leaves. A missing leaf shield moves each level.',
  w6: 'Four mixed waves. The Crown Beetle flies in a diamond.',
};

/** The 3D note for a world the switch plays in 3D, or undefined to keep today's. */
export function palmWorldNote(world: ArcadeLevel['world'], on: PalmSwitch = PALM_3D): string | undefined {
  const note = NOTES_3D[world];
  if (!note || world === 'learn') return undefined;
  return palm3DLevel({ id: `${world}-1`, world }, on) ? note : undefined;
}
