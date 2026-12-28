import { pictureWords } from '../../../../learn/reading/provenance';
import { createSong3DWordEngine, type Song3DWordOptions } from '../song/soundWord';

/** Use the same illustrated pool for a round and its demonstration. */
export function song3DWordRound(word: string, seed: number, options?: Song3DWordOptions) {
  return createSong3DWordEngine(word, pictureWords('easy'), seed, options);
}
