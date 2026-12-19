import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * True inside a tree written by `npm run export:public`, and in any clone of one. The export always leaves
 * out the private word tools (`scripts/words`), `docs/` and this repository's history, so a test that needs one
 * of them skips there. The family repository tracks `scripts/words`, so here nothing skips: a missing file fails.
 * Resolved from this file, not the working directory, so running from a subfolder changes nothing.
 */
export const exportedTree = !existsSync(fileURLToPath(new URL('../../scripts/words', import.meta.url)));
