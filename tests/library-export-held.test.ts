import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELD_PATH, scanFile } from '../scripts/export-public.mjs';
import { FILE_REASON, ITEM_REASON, guardHeld } from '../scripts/library/export-held.mjs';

// The hold list is generated from the export privacy guard (npm run library:export-held -- --write).
// Failures print ids and paths only, never the matched text.
const list = JSON.parse(readFileSync(HELD_PATH, 'utf8')) as { schemaVersion: number; generatedBy: string; reason: string; items: string[]; files: { path: string; reason: string }[] };
const ids = new Set((JSON.parse(readFileSync('content/library/items.json', 'utf8')) as { id: string }[]).map(item => item.id));

describe('public export hold list', () => {
  it('lists exactly the Library records that still fail the export guard', () => {
    const now = guardHeld() as { items: string[]; files: string[] };
    const present = list.items.filter(id => ids.has(id));
    if (list.items.length && present.length === 0) {
      // The public export: every held record is absent, and nothing left fails.
      expect(now).toEqual({ items: [], files: [] });
      expect(list.files.filter(file => existsSync(file.path)).map(file => file.path)).toEqual([]);
      return;
    }
    // A listed id the app no longer has is stale; a failing record missing from the list would leak
    // into the export; a listed record that passes has been re-approved and should be released.
    expect(present).toEqual(list.items);
    expect(now.items).toEqual(list.items);
    expect(now.files).toEqual(list.files.map(file => file.path));
  });

  it('carries ids, paths and the reason only', () => {
    expect(Object.keys(list)).toEqual(['schemaVersion', 'generatedBy', 'reason', 'items', 'files']);
    expect(list.schemaVersion).toBe(1);
    expect(list.reason).toBe(ITEM_REASON);
    expect(list.items).toEqual([...new Set(list.items)].sort());
    expect(list.items.every(id => /^[a-z][a-z0-9-]*$/.test(id))).toBe(true);
    expect(list.files.every(file => Object.keys(file).join() === 'path,reason' && file.reason === FILE_REASON)).toBe(true);
    expect(() => scanFile(HELD_PATH, readFileSync(HELD_PATH))).not.toThrow();
  });
});
