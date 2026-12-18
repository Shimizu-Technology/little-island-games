/**
 * The level map's note under each world that plays the 3D hold (spec: "What makes each world
 * different"). Today's notes describe the 2D game's cargo channels and stacks. A world the off switch
 * plays in 3D shows its own idea instead, in the 3D game's words, and every other world keeps today's
 * note, which lives in the arcade registry and is never changed here (the word games still read
 * today's notes there).
 *
 * Picnic Harbor keeps today's note, which already fits the 3D hold.
 */
import type { ArcadeLevel } from '../../../types';
import { CARGO_3D, cargo3DLevel, type Cargo3DSwitch } from './choose';

/** Each later world's note in 3D, by world id. */
const NOTES_3D: Partial<Record<ArcadeLevel['world'], string>> = {
  w2: 'A row of stuck crates waits in the hold. Pack through it!',
  w3: 'Moonlit tides rise from below, each with a wide gap.',
  w4: 'Narrow tide gaps, two columns wide. Planks slip right in.',
  w5: 'Monsoon tides. The gap moves two columns every rise.',
  w6: 'The tallest stack, with gaps on alternating edges.',
};

/** The 3D note for a world the switch plays in 3D, or undefined to keep today's. */
export function cargoWorldNote(world: ArcadeLevel['world'], on: Cargo3DSwitch = CARGO_3D): string | undefined {
  const note = NOTES_3D[world];
  if (!note || world === 'learn') return undefined;
  return cargo3DLevel({ id: `${world}-1`, world, index: 0, name: '' }, on) ? note : undefined;
}
