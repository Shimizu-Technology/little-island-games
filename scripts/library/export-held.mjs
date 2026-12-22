#!/usr/bin/env node
// The public export's hold list, derived from the export privacy guard itself (scanFile).
// A Library record is held when its own text still fails the guard after reviewer-roles.mjs and
// decision-note-roles.mjs: its hash-bound approved text names a family member. (decision-note-roles.mjs
// rewords the unhashed decision note by role only where nothing else in the record names anyone, so a
// held record may still carry a name in its note too.) Only the family can clear hash-bound text, by
// re-approving reworded text; nothing here rewrites it. The app keeps
// every held record; only the public source export leaves it out (scripts/export-public.mjs).
// Output and the committed list carry ids, paths and counts only, never the matched text.
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HELD_PATH, LIBRARY_ITEM_FILES, LIBRARY_RECORD_FILES, privateNames, scanFile } from '../export-public.mjs';

export const ITEM_REASON = 'awaiting family re-approval (approved text names a family member)';
export const FILE_REASON = 'awaiting family re-approval (record names a family member and holds a local path)';
const privateName = new RegExp(`\\b(${privateNames.join('|')})\\b`, 'i');
const fails = (name, text) => { try { scanFile(name, Buffer.from(text)); return false; } catch { return true; } };

/** What the guard holds back in the tree at `root`: item ids and whole record files, sorted. */
export function guardHeld(root = process.cwd()) {
  const items = new Set(), files = [];
  for (const path of LIBRARY_RECORD_FILES) {
    if (!existsSync(join(root, path))) continue;
    const text = readFileSync(join(root, path), 'utf8'), data = JSON.parse(text);
    if (!LIBRARY_ITEM_FILES.includes(path)) { if (fails(path, text)) files.push(path); continue; }
    for (const item of data) {
      const record = JSON.stringify(item, null, 2);
      if (!fails(path, record)) continue;
      // Fail closed: a record held for any other guard rule needs a person, not this list.
      if (!privateName.test(record)) throw new Error(`${path}: ${item.id} fails the export guard for a reason other than a name`);
      items.add(item.id);
    }
  }
  return { items: [...items].sort(), files: files.sort() };
}

export function heldDocument(held) {
  return {
    schemaVersion: 1,
    generatedBy: 'scripts/library/export-held.mjs (from the export privacy guard)',
    reason: ITEM_REASON,
    items: held.items,
    files: held.files.map(path => ({ path, reason: FILE_REASON })),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const held = guardHeld();
  const next = JSON.stringify(heldDocument(held), null, 2) + '\n';
  const current = existsSync(HELD_PATH) ? readFileSync(HELD_PATH, 'utf8') : '';
  if (process.argv.includes('--write')) {
    writeFileSync(HELD_PATH, next);
    console.log(`Wrote ${HELD_PATH}: ${held.items.length} items, ${held.files.length} files held.`);
  } else if (current && held.items.length === 0 && held.files.length === 0 && (() => {
    const listed = JSON.parse(current), present = new Set(JSON.parse(readFileSync('content/library/items.json', 'utf8')).map(item => item.id));
    return listed.items.length > 0 && listed.items.every(id => !present.has(id)) && listed.files.every(file => !existsSync(file.path));
  })()) {
    console.log(`Public export: the ${JSON.parse(current).items.length} held records are absent and nothing else fails the guard.`);
  } else if (current !== next) {
    const listed = current ? JSON.parse(current) : { items: [], files: [] }, listedFiles = listed.files.map(file => file.path);
    const drift = [['Missing items', held.items, listed.items], ['Items no longer failing', listed.items, held.items],
      ['Missing files', held.files, listedFiles], ['Files no longer failing', listedFiles, held.files]]
      .map(([label, now, then]) => [label, now.filter(entry => !then.includes(entry))]);
    const report = drift.map(([label, entries]) => `${label}: ${entries.join(', ') || 'none'}.`).join(' ');
    const formatOnly = drift.every(([, entries]) => entries.length === 0) ? ' Only its format or reasons differ.' : '';
    console.error(`${HELD_PATH} is out of date. ${report}${formatOnly} Regenerate it with --write.`);
    process.exitCode = 1;
  } else console.log(`${HELD_PATH} is current: ${held.items.length} items, ${held.files.length} files held.`);
}
