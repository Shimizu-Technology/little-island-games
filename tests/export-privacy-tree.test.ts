import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIBRARY_ITEM_FILES, LIBRARY_RECORD_FILES, heldLibrary, publicBytes, publicPaths, publicReadme, scanFile } from '../scripts/export-public.mjs';

// Report file names, ids and booleans only: the guard's matches must never be printed from a public repo.
const fails = (path: string, bytes: Buffer | string) => {
  try { scanFile(path, Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)); return false; } catch { return true; }
};

describe('public export privacy guard over the source tree', () => {
  it('passes every file the public export would copy', () => {
    const failures: string[] = [];
    for (const path of publicPaths() as string[]) if (fails(path, publicBytes(path))) failures.push(path);
    const [readmeSource, readme] = publicReadme() as [string, Buffer];
    if (fails('README.md', readme)) failures.push(readmeSource);
    expect(failures).toEqual([]);
  });

  // Some Library records name a family member inside text bound to recorded family decisions
  // (contentSha256). Only the family can clear that, by re-approving reworded text, so the source keeps
  // them unchanged and the export holds them back (content/library/export-held.json). Keep that
  // exception honest: each record file may fail only inside held records.
  it.each(LIBRARY_RECORD_FILES as string[])('%s fails the guard only inside held records', path => {
    const { ids, files } = heldLibrary() as { ids: Set<string>; files: Set<string> };
    if (files.has(path)) {
      // Held whole: present and failing in the source, never exported, absent from the public tree.
      expect(publicPaths()).not.toContain(path);
      if (existsSync(path)) expect(fails(path, readFileSync(path))).toBe(true);
      return;
    }
    expect(LIBRARY_ITEM_FILES).toContain(path);
    const bytes = readFileSync(path), items = JSON.parse(bytes.toString('utf8')) as { id: string }[];
    const kept = items.filter(item => !ids.has(item.id));
    expect(fails(path, JSON.stringify(kept, null, 2))).toBe(false);
    const failingHeld = items.filter(item => ids.has(item.id) && fails(path, JSON.stringify(item, null, 2))).map(item => item.id);
    expect(fails(path, bytes)).toBe(failingHeld.length > 0);
    expect(fails(path, publicBytes(path))).toBe(false);
  });
});
