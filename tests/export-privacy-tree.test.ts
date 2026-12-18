import { describe, expect, it } from 'vitest';
import { publicBytes, publicPaths, publicReadme, scanFile } from '../scripts/export-public.mjs';

// Follow-up: these Library review records name the family reviewer, partly inside text bound to
// recorded family decisions (contentSha256). Editing or restamping them needs a family decision,
// so they stay as they are and must keep failing until that follow-up lands. Remove each file
// from this list as it is fixed; the test fails if a listed file starts passing.
const pendingLibraryRecords = [
  'content/library/book-items.json',
  'content/library/content-pass-items.json',
  'content/library/content-pass-language.json',
  'content/library/exhibit-items.json',
  'content/library/items.json',
  'content/library/legacy-items.json',
  'content/library/new-items.json',
];

describe('public export privacy guard over the source tree', () => {
  it('passes every file the public export would copy', () => {
    // Report file names only: the guard's matches must never be printed from a public repo.
    const failures: string[] = [];
    for (const path of publicPaths() as string[]) {
      try { scanFile(path, publicBytes(path)); } catch { failures.push(path); }
    }
    const [readmeSource, readme] = publicReadme() as [string, Buffer];
    try { scanFile('README.md', readme); } catch { failures.push(readmeSource); }
    expect(failures.filter(path => !pendingLibraryRecords.includes(path))).toEqual([]);
    expect(pendingLibraryRecords.filter(path => !failures.includes(path))).toEqual([]);
  });
});
