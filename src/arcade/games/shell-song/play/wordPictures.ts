import { pictureWords } from '../../../../learn/reading/provenance';
import { songWords } from '../engine';
import { createSong3DWordEngine, type Song3DWordOptions } from '../song/soundWord';

export const song3DWordAt = (index: number) => songWords[index - 1];

/** Use the same illustrated pool for a round and its demonstration. */
export function song3DWordRound(index: number, seed: number, options?: Song3DWordOptions) {
  return createSong3DWordEngine(song3DWordAt(index), pictureWords('easy'), seed, options);
}
