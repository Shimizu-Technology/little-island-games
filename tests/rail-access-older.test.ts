/**
 * p1.09 (#218): a save that has Rail Parade's arrows setting still loads in 4.0.0 (21), read by that
 * build's own `parseSave` from its source (`d6385dc2`, the build tests/fixtures/crossing-saves/
 * previous-rules.mjs was bundled from). Its settings check types only the keys it knows, so the
 * new key passes through it untouched, on or off.
 *
 * The test first proves the module it ran is that build's: the file on disk is byte for byte the
 * build's own, the function is not this checkout's, and it lets through a value this checkout refuses.
 * Nothing falls back: if the old source cannot be unpacked or loaded, the test fails.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';
import { exportedTree } from './helpers/exported-tree';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const BUILD = 'd6385dc2';
const FILE = 'src/state/validation.ts';
// Inside node_modules, so the old source resolves this checkout's packages.
const dir = join('node_modules', '.cache', `rail-access-${BUILD}-${process.pid}`);
const tar = `${dir}.tar`;
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(tar, { force: true });
});

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

// The public export carries none of this repository's history, so that build's source is not there.
describe.skipIf(exportedTree)('4.0.0 (21) reading a save that has the setting', () => {
  it('loads it with its own parseSave, on or off, and the rest of the save reads as before', async () => {
    // Each step throws on failure: a missing commit or a broken archive fails the test.
    mkdirSync(dir, { recursive: true });
    git('archive', '--format=tar', `--output=${tar}`, BUILD, 'src', 'content', 'scripts');
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    const path = join(process.cwd(), dir, FILE);
    expect(existsSync(path), path).toBe(true);
    // The file loaded is the build's own, not this checkout's.
    expect(git('hash-object', path)).toBe(git('rev-parse', `${BUILD}:${FILE}`));
    expect(git('rev-parse', `${BUILD}:${FILE}`)).not.toBe(git('hash-object', FILE));
    expect(readFileSync(path, 'utf8')).not.toContain('railArrows');

    const old = (await import(/* @vite-ignore */ path)) as { parseSave: typeof parseSave };
    expect(typeof old.parseSave).toBe('function');
    expect(old.parseSave).not.toBe(parseSave);

    const save = parseSave(readFileSync('tests/fixtures/crossing-saves/test-4.0.0-21.json', 'utf8'));
    // A behaviour only the old rules have: they pass a key they do not know, whatever its value,
    // where this checkout refuses a setting that is not true or false.
    const future = encodeSave({ ...save, settings: { ...save.settings, railArrows: 'future' as never } });
    expect(() => parseSave(future)).toThrow();
    expect((old.parseSave(future).settings as Record<string, unknown>).railArrows).toBe('future');

    const plain = old.parseSave(encodeSave(save));
    for (const railArrows of [true, false]) {
      const loaded = old.parseSave(encodeSave({ ...save, settings: { ...save.settings, railArrows } }));
      expect((loaded.settings as Record<string, unknown>).railArrows).toBe(railArrows);
      expect({ ...loaded, settings: { ...loaded.settings, railArrows: undefined } }).toEqual({ ...plain, settings: { ...plain.settings, railArrows: undefined } });
    }
  });
});
