/**
 * Clever Chicks, the learning world, in the 3D garden (spec: Clever Chicks): what the garden and the
 * slim top bar show from a learning round. The rules are the engine's own (parade/learn.ts); this
 * file only reads them.
 */
import { paradeGarden, type ParadeState, type ParadeView } from '../parade/engine';
import type { RailTile } from '../three/frame';

const NONE: readonly RailTile[] = [];
/** The number or letter tiles drawn in the garden: the right one and the wrong one; none in the arcade worlds. */
export const learningTiles = (v?: Pick<ParadeView, 'tiles' | 'learning'>): readonly RailTile[] => (v?.learning ? v.tiles : NONE);

/** What the top bar shows on a learning level: the next tile, and on a spelling level the word's picture and its letter slots. */
export type LearningBar = {
  /** The next tile to find, or null once every tile is gathered. */
  next: string | null;
  /** The pictured word on a spelling level; null when counting. */
  word: string | null;
  /** One slot a letter: the letters found so far, then blanks. Empty when counting. */
  slots: readonly string[];
};

/** The bar for a learning round, or null in the arcade worlds. */
export function learningBar(s: ParadeState): LearningBar | null {
  if (!s.learn) return null;
  const learn = paradeGarden(s).learn!;
  return {
    next: s.collected < learn.sequence.length ? learn.sequence[s.collected] : null,
    word: learn.word,
    slots: learn.word ? learn.sequence.map((t, i) => (i < s.collected ? t : '_')) : [],
  };
}
