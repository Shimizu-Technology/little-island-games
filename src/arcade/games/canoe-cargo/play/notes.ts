/**
 * The level map's note under each world (spec: "What makes each world different"). Worlds 2 to 6 show
 * their own idea, in the game's words. Picnic Harbor and Number Voyage keep the note in the arcade
 * registry, which is never changed here (the word games still read the registry's notes).
 */
import type { ArcadeLevel } from '../../../types';

/** Each later world's note, by world id. */
const NOTES: Partial<Record<ArcadeLevel['world'], string>> = {
  w2: 'A row of stuck crates waits in the hold. Pack through it!',
  w3: 'Moonlit tides rise from below, each with a wide gap.',
  w4: 'Narrow tide gaps, two columns wide. Planks slip right in.',
  w5: 'Monsoon tides. The gap moves two columns every rise.',
  w6: 'The tallest stack, with gaps on alternating edges.',
};

/** The game's own note for a world, or undefined to keep the registry's. */
export const cargoWorldNote = (world: ArcadeLevel['world']): string | undefined => NOTES[world];
