/**
 * Fruit Bat Flight's shelf and Home icon for the whole new game (p2.09, issue #193): the woven
 * pandanus glider and Tavi, drawn from the same shapes as the pictures in the game
 * (src/arcade/games/fruit-bat-flight/play/drawing.ts) and baked to WebP like the other shelf art.
 * The app shows it only once every mode plays the new game (play/whole.ts); until then the shelf keeps
 * today's picture, which stickers keep for good.
 *
 * Run: node --import ./scripts/puzzles/register.mjs scripts/art/flight-icon.ts
 * Needs rsvg-convert (librsvg) and cwebp. Writes assets/art/arcade-shelf/fruit-bat-flight-glider.webp and
 * scripts/art/flight-icon.json (the SVG source's and the WebP's sha256; tests/flight-gliders.test.tsx
 * checks the source still matches what was baked).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flightIconSvg } from '../../src/arcade/games/fruit-bat-flight/play/drawing';
import { FLIGHT_GLIDERS } from '../../src/arcade/games/fruit-bat-flight/three/gliders';

const sha256 = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const out = 'assets/art/arcade-shelf/fruit-bat-flight-glider.webp';
const svg = flightIconSvg(FLIGHT_GLIDERS.island);
const work = mkdtempSync(join(tmpdir(), 'flight-icon-'));
try {
  writeFileSync(join(work, 'icon.svg'), svg);
  execFileSync('rsvg-convert', ['-w', '512', '-h', '512', '-o', join(work, 'icon.png'), join(work, 'icon.svg')]);
  execFileSync('cwebp', ['-quiet', '-q', '90', '-alpha_q', '100', join(work, 'icon.png'), '-o', out]);
} finally {
  rmSync(work, { recursive: true, force: true });
}
writeFileSync('scripts/art/flight-icon.json', `${JSON.stringify({ source: 'scripts/art/flight-icon.ts', svgSha256: sha256(svg), webp: out, webpSha256: sha256(readFileSync(out)) }, null, 2)}\n`);
console.log(`wrote ${out}`);
