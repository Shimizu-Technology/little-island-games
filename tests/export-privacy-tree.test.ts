import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIBRARY_ITEM_FILES, LIBRARY_RECORD_FILES, heldLibrary, privateNames, publicBytes, publicPaths, publicReadme, scanFile } from '../scripts/export-public.mjs';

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
  // that text unchanged and the export holds them back (content/library/export-held.json). Where nothing
  // else names anyone, the unhashed decision note names family members by role instead
  // (scripts/library/decision-note-roles.mjs). Keep that exception honest: each record file may fail
  // only inside held records.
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

  // docs/ never reaches the export, but this repo is public too. The owner's name stays; the family's may not appear.
  it.skipIf(!existsSync('docs'))('names no family member in docs/ or README.md', () => {
    const owner = ['le', 'on'].join(''), family = (privateNames as string[]).filter(name => name !== owner);
    expect(family).toHaveLength(privateNames.length - 1);
    const named = new RegExp(`(?<![a-z])(?:${family.join('|')})(?![a-z])`, 'i');
    const paths = [...(readdirSync('docs', { recursive: true }) as string[]).map(path => `docs/${path}`), 'README.md'];
    expect(paths.length).toBeGreaterThan(150);
    const failures = paths.flatMap((path, i) => {
      if (named.test(path)) return [`a file or folder name in docs/ (entry ${i})`];
      const bytes = statSync(path).isFile() ? readFileSync(path) : Buffer.alloc(0);
      // Pictures and other binary files hold zero bytes; every text file is read, whatever its extension.
      return !bytes.includes(0) && named.test(bytes.toString('utf8')) ? [path] : [];
    });
    // A record of what the family decided about the Library, kept as it was written (see the held records above).
    expect(failures).toEqual(['docs/library/review/content-pass/decisions-reconciled.json']);
  });
});
