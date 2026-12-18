/**
 * p1.09 (#218): a save that has Rail Parade's arrows setting still loads in 4.0.0 (21), read by that
 * build's own `parseSave` from its source (`d6385dc2`, the build tests/fixtures/crossing-saves/
 * previous-rules.mjs was bundled from). Its settings check types only the keys it knows, so the
 * new key passes through it untouched, on or off.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const BUILD = 'd6385dc2';
// Inside node_modules, so the old source resolves this checkout's packages.
const dir = join('node_modules', '.cache', `rail-access-${BUILD}-${process.pid}`);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('4.0.0 (21) reading a save that has the setting', () => {
  it('loads it with its own parseSave, on or off, and the rest of the save reads as before', async () => {
    mkdirSync(dir, { recursive: true });
    execFileSync('sh', ['-c', `git archive ${BUILD} src content scripts | tar -x -C "${dir}"`]);
    const old = (await import(/* @vite-ignore */ join(process.cwd(), dir, 'src/state/validation.ts'))) as { parseSave: typeof parseSave };
    const save = parseSave(readFileSync('tests/fixtures/crossing-saves/test-4.0.0-21.json', 'utf8'));
    const plain = old.parseSave(encodeSave(save));
    for (const railArrows of [true, false]) {
      const loaded = old.parseSave(encodeSave({ ...save, settings: { ...save.settings, railArrows } }));
      expect((loaded.settings as Record<string, unknown>).railArrows).toBe(railArrows);
      expect({ ...loaded, settings: { ...loaded.settings, railArrows: undefined } }).toEqual({ ...plain, settings: { ...plain.settings, railArrows: undefined } });
    }
  });
});
