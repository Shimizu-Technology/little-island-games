// Original sounds for Tall Order: one catch per kind of fruit, the settle, the bounce-off, the ribbon tie, Rio's call
// and the picnic cheer. The clips are synthesized by the game's own sound bank
// (src/arcade/games/tall-order/play/soundBank.ts) from sine waves and seeded noise; nothing is sampled from anywhere.
//
// Run `node --experimental-strip-types scripts/art/order-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/order-sfx/ and then writes their sha256 hashes into scripts/public-audio-receipt.json. Only the
// `arcade/order-sfx/` entries of the receipt are set, and any of them no longer made are removed; every other entry is
// read and written back exactly as it was. Running it again writes the same bytes.
//
// A test may point it elsewhere with `--out <folder>` and `--receipt <file>`; with neither, it writes the app's own files.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipWav, ORDER_CLIPS } from '../../src/arcade/games/tall-order/play/soundBank.ts';

const option = name => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : null;
};
const output = option('--out') ?? fileURLToPath(new URL('../../assets/arcade/order-sfx/', import.meta.url));
const receiptPath = option('--receipt') ?? fileURLToPath(new URL('../public-audio-receipt.json', import.meta.url));

mkdirSync(output, { recursive: true });
const hashes = {};
for (const clip of ORDER_CLIPS) {
  const bytes = clipWav(clip);
  writeFileSync(join(output, `${clip}.wav`), bytes);
  hashes[`arcade/order-sfx/${clip}.wav`] = createHash('sha256').update(bytes).digest('hex');
}

// The receipt: set the order-sfx hashes, drop any order-sfx entry no longer made, keep every other entry as it was,
// and keep the keys in order.
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
const sha256 = { ...receipt.sha256 };
for (const key of Object.keys(sha256)) if (key.startsWith('arcade/order-sfx/') && !(key in hashes)) delete sha256[key];
Object.assign(sha256, hashes);
receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));
writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote ${ORDER_CLIPS.length} Tall Order sounds and their receipt hashes.`);
