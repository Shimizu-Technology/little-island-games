// Original sounds for Tall Order: one catch per kind of fruit, the settle, the bounce-off, the ribbon tie, Rio's call
// and the picnic cheer. The clips are synthesized by the game's own sound bank
// (src/arcade/games/tall-order/play/soundBank.ts) from sine waves and seeded noise; nothing is sampled from anywhere.
//
// Run `node --experimental-strip-types scripts/art/order-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/order-sfx/ and then writes their sha256 hashes into scripts/public-audio-receipt.json. Only the
// `arcade/order-sfx/` entries of the receipt are set; every other entry is read and written back exactly as it was.
// Running it again writes the same bytes.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipWav, ORDER_CLIPS } from '../../src/arcade/games/tall-order/play/soundBank.ts';

const output = fileURLToPath(new URL('../../assets/arcade/order-sfx/', import.meta.url));
const receiptPath = fileURLToPath(new URL('../public-audio-receipt.json', import.meta.url));
mkdirSync(output, { recursive: true });
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
for (const clip of ORDER_CLIPS) {
  const bytes = clipWav(clip);
  writeFileSync(join(output, `${clip}.wav`), bytes);
  receipt.sha256[`arcade/order-sfx/${clip}.wav`] = createHash('sha256').update(bytes).digest('hex');
}
receipt.sha256 = Object.fromEntries(Object.keys(receipt.sha256).sort().map(key => [key, receipt.sha256[key]]));
writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote ${ORDER_CLIPS.length} clips to assets/arcade/order-sfx/.`);
