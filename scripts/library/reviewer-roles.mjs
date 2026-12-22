#!/usr/bin/env node
// One-off, idempotent: store the family reviewer's role, never a person's name, in the two
// reviewer fields that no recorded decision hashes. contentHash() (approval.mjs) deletes
// review.familyReviewer and review.familyDecision before hashing, so these fields are outside
// every contentSha256. Everything else is left as written here: review.scope, rights, sensitiveNotes
// and audio reviewers are hashed. The unhashed decision note is handled by decision-note-roles.mjs,
// which names a family member there by role when the note is the record's only naming text. Records
// that still name someone in hashed text are held back from the public export (export-held.mjs)
// until the family re-approves them.
// Output is counts and field paths only; values are never printed.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { contentHash, hasShippingApproval } from './approval.mjs';

export const FAMILY_REVIEWER = 'family reviewer';
export const ITEM_FILES = ['book-items', 'content-pass-items', 'exhibit-items', 'items', 'legacy-items', 'new-items']
  .map(name => `content/library/${name}.json`);
const serialize = value => JSON.stringify(value, null, 2) + '\n';

/** Sets the unhashed reviewer fields by structure. Returns the changed field paths. */
export function roleReviewers(items) {
  const paths = [];
  items.forEach((item, index) => {
    const review = item?.review;
    if (typeof review?.familyReviewer === 'string' && review.familyReviewer !== FAMILY_REVIEWER) {
      review.familyReviewer = FAMILY_REVIEWER;
      paths.push(`[${index}].review.familyReviewer`);
    }
    const decision = review?.familyDecision;
    if (typeof decision?.reviewer === 'string' && decision.reviewer !== FAMILY_REVIEWER) {
      decision.reviewer = FAMILY_REVIEWER;
      paths.push(`[${index}].review.familyDecision.reviewer`);
    }
  });
  return paths;
}

function run({ write, showPaths }) {
  let records = 0, fields = 0;
  for (const file of ITEM_FILES) {
    const source = readFileSync(file, 'utf8');
    const before = JSON.parse(source);
    if (serialize(before) !== source) throw new Error(`${file}: not in canonical JSON layout; refusing to rewrite`);
    const after = structuredClone(before);
    const paths = roleReviewers(after);
    // Hash safety, checked on the data rather than assumed: every record's content hash, every
    // recorded decision's match, and the shipping verdict are identical before and after.
    before.forEach((item, i) => {
      const next = after[i];
      const recorded = item.review?.familyDecision?.contentSha256;
      if (contentHash(item) !== contentHash(next) || (recorded !== undefined && (recorded === contentHash(item)) !== (recorded === contentHash(next))) ||
        hasShippingApproval(item) !== hasShippingApproval(next)) throw new Error(`${file}[${i}]: change would alter hashed content; nothing written`);
      const strip = value => { const copy = structuredClone(value); delete copy.review.familyReviewer; if (copy.review.familyDecision) delete copy.review.familyDecision.reviewer; return copy; };
      if (item.review && !isDeepStrictEqual(strip(item), strip(next))) throw new Error(`${file}[${i}]: unexpected change outside reviewer fields`);
    });
    const changed = new Set(paths.map(p => p.slice(0, p.indexOf(']') + 1))).size;
    records += changed; fields += paths.length;
    console.log(`${file}: ${changed} records, ${paths.length} fields${write && paths.length ? ' (written)' : ''}`);
    if (showPaths) for (const p of paths) console.log(`  ${p}`);
    if (write && paths.length) writeFileSync(file, serialize(after));
  }
  console.log(`Total: ${records} records, ${fields} fields ${write ? 'set' : 'would be set'} to the role. Content hashes unchanged.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ write: process.argv.includes('--write'), showPaths: process.argv.includes('--paths') });
}
