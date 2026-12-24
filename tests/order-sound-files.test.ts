/**
 * order p1.13 (issue #509): Tall Order's sound files. Each of the eleven clips in assets/arcade/order-sfx/ is exactly
 * what the game's sound bank makes (scripts/art/order-sounds.mjs writes them), the public export's allowed-sounds list
 * and its audio receipt carry each one with its hash, and the game registers each by its key through the shared
 * game-sound registration (src/arcade/gameSounds.ts), keyed by its id, loading only the app's own files.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { clipWav, ORDER_CLIPS } from '../src/arcade/games/tall-order/play/soundBank';
import { ORDER_TONES } from '../src/arcade/games/tall-order/play/sounds';

// Each loader's require gives back the file's path, so a test can see what it loads without a bundler.
vi.mock('../src/arcade/games/tall-order/play/tones', async () => {
  const source = readFileSync('src/arcade/games/tall-order/play/tones.ts', 'utf8');
  const tones = Object.fromEntries([...source.matchAll(/'([a-z-]+)': \(\) => require\('([^']+)'\)/g)].map(m => [m[1], () => m[2]]));
  return { orderGameSounds: { tones } };
});

const DIR = 'assets/arcade/order-sfx';
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('Tall Order’s sound files', () => {
  it('the folder holds exactly the eleven clips, each the sound bank’s own bytes', () => {
    expect(ORDER_CLIPS).toHaveLength(11);
    expect(readdirSync(DIR).sort()).toEqual(ORDER_CLIPS.map(c => `${c}.wav`).sort());
    for (const clip of ORDER_CLIPS) expect(sha(readFileSync(`${DIR}/${clip}.wav`)), clip).toBe(sha(clipWav(clip)));
  });

  it('the receipt has each clip’s hash, and no other order-sfx entry', () => {
    const receipt = JSON.parse(readFileSync('scripts/public-audio-receipt.json', 'utf8')) as { sha256: Record<string, string> };
    const ours = Object.entries(receipt.sha256).filter(([path]) => path.startsWith('arcade/order-sfx/'));
    expect(Object.fromEntries(ours)).toEqual(Object.fromEntries(ORDER_CLIPS.map(c => [`arcade/order-sfx/${c}.wav`, sha(clipWav(c))])));
  });

  it('the export’s allowed-sounds list names each clip', () => {
    const source = readFileSync('scripts/export-public.mjs', 'utf8');
    const catches = /\.\.\.\[([^\]]+)\]\.map\(n => `arcade\/order-sfx\/catch-\$\{n\}\.wav`\)/.exec(source)?.[1];
    const others = /\.\.\.\[([^\]]+)\]\.map\(n => `arcade\/order-sfx\/\$\{n\}\.wav`\)/.exec(source)?.[1];
    const names = (list?: string) => (list ?? '').split(',').map(s => s.trim().replace(/'/g, ''));
    const listed = [...names(catches).map(n => `catch-${n}`), ...names(others)];
    expect(listed.sort()).toEqual([...ORDER_CLIPS].sort());
  });

  it('the game registers each clip by its key, by its id, loading its own file', async () => {
    const { gameSounds } = await import('../src/arcade/gameSounds');
    const own = gameSounds['tall-order']!;
    expect(Object.keys(own.tones).sort()).toEqual([...ORDER_TONES].sort());
    for (const clip of ORDER_CLIPS) expect(own.tones[`order-${clip}`]()).toBe(`../../../../../assets/arcade/order-sfx/${clip}.wav`);
    // One voice each: no fast or paired list.
    expect(own.fast).toBeUndefined();
    expect(own.paired).toBeUndefined();
  });
});
