/**
 * The level map's note under each later world of the 3D grove (spec: "Everything around the game" and
 * "What makes each world different"). The arcade registry's notes for these worlds were written for the
 * old 2D game (hidden time limits, a "boss" in "fast" formations, and dives that only start in Breadfruit
 * Ridge), so each later world shows its own idea instead. The registry's notes are never changed here: the
 * word games still read them there.
 *
 * Coconut Cove and Number Grove keep the registry's note, which already fits the 3D grove.
 */
import type { ArcadeLevel } from '../../../types';

/** Each later world's note in 3D, by world id. */
const NOTES_3D: Partial<Record<ArcadeLevel['world'], string>> = {
  w2: 'Sea-breeze swoops, the first dives and power-up bubbles.',
  w3: 'Moonlight, V shapes and armored beetles that need two nets.',
  w4: 'Twin wings, and dives that aim straight at your Islander.',
  w5: 'Rain on the leaves. A missing leaf shield moves each level.',
  w6: 'Four mixed waves. The Crown Beetle flies in a diamond.',
};

/** A later world's own note, or undefined to keep the registry's (Coconut Cove and Number Grove). */
export function palmWorldNote(world: ArcadeLevel['world']): string | undefined {
  return NOTES_3D[world];
}
