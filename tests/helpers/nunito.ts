/**
 * How wide the app's own rounded font draws text, read from the font file it ships (ui/theme.ts `fontWeight.body`).
 * A test that says how many lines some words take on a phone measures them with this, not with a guess.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** The weights the app ships that tests measure: SemiBold for body text, ExtraBold for headings. */
export type NunitoWeight = '600SemiBold' | '800ExtraBold';
const fileOf = (weight: NunitoWeight) => createRequire(import.meta.url).resolve(`@expo-google-fonts/nunito/${weight}/Nunito_${weight}.ttf`);

function readFont(weight: NunitoWeight) {
  const b = readFileSync(fileOf(weight)), tables: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) tables[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const unitsPerEm = b.readUInt16BE(tables.head + 18), metrics = b.readUInt16BE(tables.hhea + 34);
  // The character map's format 4 table: runs of characters, each with the glyphs they draw.
  const maps = Array.from({ length: b.readUInt16BE(tables.cmap + 2) }, (_, i) => tables.cmap + b.readUInt32BE(tables.cmap + 8 + i * 8));
  const map = maps.find((o) => b.readUInt16BE(o) === 4);
  if (map === undefined) throw new Error('Nunito has no character map this helper can read');
  const runs = b.readUInt16BE(map + 6) / 2;
  const glyph = (code: number) => {
    for (let i = 0; i < runs; i++) {
      if (code > b.readUInt16BE(map + 14 + i * 2)) continue;
      const start = b.readUInt16BE(map + 16 + runs * 2 + i * 2), delta = b.readUInt16BE(map + 16 + runs * 4 + i * 2);
      const at = map + 16 + runs * 6 + i * 2, offset = b.readUInt16BE(at);
      if (code < start) break;
      return ((offset ? b.readUInt16BE(at + offset + (code - start) * 2) : code) + delta) & 0xffff;
    }
    throw new Error(`Nunito has no glyph for character ${code}`);
  };
  return (code: number) => b.readUInt16BE(tables.hmtx + Math.min(glyph(code), metrics - 1) * 4) / unitsPerEm;
}

const advances = new Map<NunitoWeight, ReturnType<typeof readFont>>();

/** The width of `text` on one line at `size` points (SemiBold unless another weight is named). */
export function nunitoWidth(text: string, size: number, weight: NunitoWeight = '600SemiBold'): number {
  const read = advances.get(weight) ?? advances.set(weight, readFont(weight)).get(weight)!;
  return [...text].reduce((width, ch) => width + read(ch.codePointAt(0)!) * size, 0);
}

/** The lines `text` takes in a box `width` points wide at `size` points, broken between words. */
export function nunitoLines(text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && nunitoWidth(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}
