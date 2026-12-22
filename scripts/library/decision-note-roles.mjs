#!/usr/bin/env node
// One-off, idempotent: where the family's decision note is the only text in a Library record that
// names a family member, replace each name in that note with a role marker. contentHash()
// (approval.mjs) deletes review.familyDecision before hashing, hasShippingApproval() and
// validate.mjs never read the note, and nothing in src/ shows it, so no recorded approval and
// nothing a child sees changes. Records that also name someone in hash-bound approved text are left
// exactly as written and stay held from the public export (export-held.mjs) until the family
// re-approves them.
// Dry run by default. --write needs --backup <new file outside the repo>; the original notes go
// there first, never into the repo. Output is paths, ids, field paths and counts only; values are
// never printed.
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { LIBRARY_ITEM_FILES, scanFile } from '../export-public.mjs';
import { contentHash, hasShippingApproval } from './approval.mjs';
import { familyNamePattern, namesFamilyMember } from './family-names.mjs';

export const MARKER = '[family member]';
export const NOTE_PATH = 'review.familyDecision.note';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const serialize = value => JSON.stringify(value, null, 2) + '\n';
const record = item => JSON.stringify(item, null, 2);
// The stricter letter-boundary form of the guard's \b match: every guard match is also a match here,
// so replacing these clears both.
const namedPattern = familyNamePattern, named = namesFamilyMember;
const fails = (path, text) => { try { scanFile(path, Buffer.from(text)); return false; } catch { return true; } };
const within = (parent, child) => {
  const path = relative(parent, child);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`));
};
const withoutNote = item => {
  const copy = structuredClone(item);
  if (copy?.review?.familyDecision && typeof copy.review.familyDecision === 'object') delete copy.review.familyDecision.note;
  return copy;
};
const hasNote = item => typeof item?.review?.familyDecision?.note === 'string';

/** Fails closed on a record this script does not expect: it needs an id, and a decision note, if any, must be text. */
function checkShape(file, item, index) {
  if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id) throw new Error(`${file}[${index}]: a record without a string id; nothing written`);
  const decision = item.review?.familyDecision;
  if (decision !== undefined && (!decision || typeof decision !== 'object' || Array.isArray(decision))) throw new Error(`${file}[${index}] (${item.id}): review.familyDecision is not an object; nothing written`);
  if (decision && 'note' in decision && typeof decision.note !== 'string') throw new Error(`${file}[${index}] (${item.id}): ${NOTE_PATH} is not text; nothing written`);
}

/** Reads the six item files under `root`, refusing any not in canonical layout. Missing files are skipped. */
export function readLibrary(root) {
  return LIBRARY_ITEM_FILES.filter(file => existsSync(join(root, file))).map(file => {
    const source = readFileSync(join(root, file), 'utf8');
    const items = JSON.parse(source);
    if (!Array.isArray(items)) throw new Error(`${file}: expected an array of records`);
    if (serialize(items) !== source) throw new Error(`${file}: not in canonical JSON layout; refusing to rewrite`);
    items.forEach((item, index) => checkShape(file, item, index));
    return { file, items };
  });
}

/** Ids whose record fails the guard outside the decision note, in any file. Aborts on a non-name failure. */
export function skippedIds(files) {
  const skip = new Set();
  for (const { file, items } of files) items.forEach((item, index) => {
    const text = record(item);
    if (!fails(file, text)) return;
    // Fail closed: with every name masked, the record must pass, or the guard caught something else.
    if (fails(file, text.replace(namedPattern(), MARKER))) throw new Error(`${file}[${index}] (${item?.id}): fails the export guard for a reason other than a name; nothing written`);
    if (fails(file, record(withoutNote(item)))) skip.add(item?.id);
  });
  return skip;
}

/** Rewrites eligible notes in place. Returns the changed records as { file, index, id, note } (the original note). */
export function roleNotes(files, skip) {
  const changes = [];
  for (const { file, items } of files) items.forEach((item, index) => {
    if (skip.has(item?.id) || !hasNote(item) || !fails(file, record(item))) return;
    const decision = item.review.familyDecision, note = decision.note;
    const next = note.replace(namedPattern(), MARKER);
    if (next === note) return;
    if (!next.trim()) throw new Error(`${file}[${index}] (${item.id}): ${NOTE_PATH} would be empty; nothing written`);
    decision.note = next;
    changes.push({ file, index, id: item.id, note });
  });
  return changes;
}

/** Every check that must hold, for every record in every file, before anything is written. */
export function verify(before, after, changes) {
  const changed = new Set(changes.map(change => `${change.file}[${change.index}]`));
  before.forEach(({ file, items }, f) => {
    const next = after[f].items;
    if (after[f].file !== file || next.length !== items.length) throw new Error(`${file}: record count changed; nothing written`);
    items.forEach((item, i) => {
      const where = `${file}[${i}] (${item?.id})`, now = next[i];
      const recorded = item.review?.familyDecision?.contentSha256;
      if (contentHash(item) !== contentHash(now)) throw new Error(`${where}: content hash would change; nothing written`);
      if (recorded !== now.review?.familyDecision?.contentSha256 || (recorded === contentHash(item)) !== (recorded === contentHash(now)))
        throw new Error(`${where}: recorded decision match would change; nothing written`);
      if (hasShippingApproval(item) !== hasShippingApproval(now)) throw new Error(`${where}: shipping approval would change; nothing written`);
      if (!isDeepStrictEqual(withoutNote(item), withoutNote(now))) throw new Error(`${where}: unexpected change outside ${NOTE_PATH}; nothing written`);
      if (!changed.has(`${file}[${i}]`)) {
        if (!isDeepStrictEqual(item, now)) throw new Error(`${where}: unexpected change; nothing written`);
        return;
      }
      if (!hasNote(now) || !now.review.familyDecision.note.trim()) throw new Error(`${where}: ${NOTE_PATH} would be empty; nothing written`);
      const text = record(now);
      if (fails(file, text) || named(text)) throw new Error(`${where}: still names a family member after the change; nothing written`);
    });
  });
  // Idempotent: the transform finds nothing more to change.
  const again = after.map(({ file, items }) => ({ file, items: structuredClone(items) }));
  if (roleNotes(again, skippedIds(again)).length) throw new Error('A second pass would change more notes; nothing written');
}

/** Refuses a backup inside `roots` or an ancestor of them, or one that already exists. */
export function checkBackup(backup, roots) {
  if (!backup) throw new Error('--write with changes needs --backup <new file outside the repo>');
  const destination = resolve(backup);
  const parent = dirname(destination);
  if (!existsSync(parent)) throw new Error('The backup folder does not exist; create it first.');
  const canonical = join(realpathSync(parent), basename(destination));
  for (const root of roots.map(r => resolve(r))) for (const path of [destination, canonical]) {
    const realRoot = existsSync(root) ? realpathSync(root) : root;
    for (const r of [root, realRoot]) if (within(r, path) || within(path, r)) throw new Error('Choose a backup outside the repo, not an ancestor of it.');
  }
  if (existsSync(destination)) throw new Error('The backup already exists; choose a new file.');
  return destination;
}

/**
 * The whole run. Returns counts and the changed { file, id, field } entries; values never leave memory except to the backup.
 * @param {{ root?: string, write?: boolean, backup?: string, log?: (line: string) => void }} [options]
 */
export function run({ root = repoRoot, write = false, backup, log = console.log } = {}) {
  const before = readLibrary(root);
  const after = before.map(({ file, items }) => ({ file, items: structuredClone(items) }));
  const skip = skippedIds(before);
  const changes = roleNotes(after, skip);
  verify(before, after, changes);
  const byFile = new Map(after.map(({ file }) => [file, changes.filter(change => change.file === file)]));
  const written = write && changes.length > 0;
  // The backup is checked before any file is touched, and the backup and every file are written
  // before anything is printed as written.
  const destination = written ? checkBackup(backup, [root, repoRoot]) : undefined;
  if (written) {
    writeFileSync(destination, JSON.stringify(changes.map(({ file, id, note }) => ({ file, id, note })), null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    // All or nothing: every candidate is written beside its file, then each is renamed into place.
    const pending = after.filter(({ file }) => byFile.get(file).length).map(({ file, items }) => ({ target: join(root, file), temp: join(root, `${file}.note-roles-${process.pid}.tmp`), items }));
    try {
      for (const { temp, items } of pending) writeFileSync(temp, serialize(items), { flag: 'wx' });
      for (const { temp, target } of pending) renameSync(temp, target);
    } finally { for (const { temp } of pending) try { unlinkSync(temp); } catch { /* Renamed. */ } }
  }
  for (const [file, list] of byFile) {
    log(`${file}: ${list.length} notes${written && list.length ? ' (written)' : ''}`);
    for (const change of list) log(`  ${change.id} ${NOTE_PATH}`);
  }
  log(`Skipped (named outside the note): ${skip.size} ids.`);
  if (written) log(`Backup written (${changes.length} notes).`);
  log(`Total: ${changes.length} notes ${written ? 'rewritten' : write ? 'to rewrite; nothing written' : 'would be rewritten'}. Content hashes unchanged.`);
  return { changed: changes.map(({ file, id }) => ({ file, id, field: NOTE_PATH })), skipped: skip.size, written };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--backup');
  try { run({ write: args.includes('--write'), backup: at >= 0 ? args[at + 1] : undefined }); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
