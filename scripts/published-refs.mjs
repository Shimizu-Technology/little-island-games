// What has been published, decided by contents rather than commit ancestry. Shared by the puzzle
// catalog and save catalog history gates, the Latin and edge save-catalog writers and the unpublish tool.
// The published set is the union of each catalog file as it stands at the tip of every published
// ref (`git show <ref>:<path>`). An entry any tip holds is immutable however it got there (merge,
// squash or rebase). Anything else is a branch's own work and may still be replaced by it.
// Every configured ref must resolve and every file it has must read and parse; otherwise this throws,
// because nothing can then be shown to be unpublished. A tip whose tree has no such file publishes
// nothing through it (origin/main before the puzzle catalog existed).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const remotesAt = cwd => execFileSync('git', ['remote'], { cwd, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
/** This repository's published refs: the default wherever package.json names no others. */
export const publishedRefs = ['origin/program/4.0', 'origin/main'];
/**
 * The published refs of the checkout at `cwd`. package.json's `littleIsland.publishedRefs` replaces the
 * default; only scripts/export-public.mjs writes it, because the public repository has just `main`. Here it
 * would silently drop origin/program/4.0, so a checkout that has `scripts/words` (which no export contains)
 * refuses it. A checkout that sets it and has no remote at all (a new repository made from an export) is
 * compared with its own branch of the same name instead, and says so. With any remote, whatever its name, a
 * missing origin ref stops the check: the local branch would only be compared with itself.
 */
export function publishedRefsAt(cwd = process.cwd()) {
  const file = join(cwd, 'package.json');
  const own = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).littleIsland?.publishedRefs : undefined;
  if (own === undefined) return publishedRefs;
  if (existsSync(join(cwd, 'scripts/words'))) throw new Error(`package.json sets littleIsland.publishedRefs, which only the public export may do. Remove it: this repository is always checked against ${publishedRefs.join(' and ')}.`);
  if (!Array.isArray(own) || !own.length || !own.every(ref => typeof ref === 'string' && /^origin\/[\w][\w./-]*$/.test(ref))) throw new Error('package.json littleIsland.publishedRefs must list at least one origin/<branch> ref.');
  if (remotesAt(cwd).length) return own;
  const local = own.map(ref => ref.slice('origin/'.length));
  console.warn(`This repository has no remote, so its own ${local.join(' and ')} stands in for ${own.join(' and ')} as the published puzzles and saves.`);
  return local;
}
const fetchHint = (refs, cwd) => {
  const remote = refs.filter(ref => ref.startsWith('origin/')).map(ref => `+refs/heads/${ref.slice(7)}:refs/remotes/${ref}`);
  if (remote.length !== refs.length) return 'Fetch or create them first.';
  const names = remotesAt(cwd), add = names.length && !names.includes('origin') ? `No remote is named origin (found ${names.join(', ')}). Add it with: git remote add origin <published repository>. ` : '';
  return `${add}Fetch them first: git fetch origin ${remote.join(' ')}`;
};
/** Every published ref resolved to its tip commit. Throws, with the fetch to run, if any is missing. */
export function publishedHistory(cwd = process.cwd(), wanted = publishedRefsAt(cwd)) {
  if (!wanted.length) throw new Error('No published ref is configured, so nothing can be shown to be unpublished.');
  const missing = [], commits = wanted.map(ref => {
    try { return execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { missing.push(ref); return ''; }
  });
  if (missing.length) throw new Error(`Published ref${missing.length > 1 ? 's' : ''} ${missing.join(' and ')} cannot be resolved, so published puzzles and saves cannot be protected. ${fetchHint(wanted, cwd)}`);
  return { refs: [...wanted], commits };
}
/** The blob text at `commit:path`, or null when that tree has no such path. Paths are from the repository root. */
export function publishedFile(path, commit, cwd = process.cwd()) {
  const run = args => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
  let listing;
  try { listing = run(['ls-tree', '--full-tree', commit, '--', path]).trim(); } catch (e) { throw new Error(`Cannot list ${path} at published ${commit.slice(0, 8)}: ${e instanceof Error ? e.message : String(e)}`); }
  if (!listing) return null;
  if (!/^100(644|755) blob /.test(listing)) throw new Error(`${path} at published ${commit.slice(0, 8)} is not a regular file.`);
  try { return run(['cat-file', 'blob', `${commit}:${path}`]); } catch (e) { throw new Error(`Cannot read ${path} at published ${commit.slice(0, 8)}: ${e instanceof Error ? e.message : String(e)}`); }
}
/** `path` at the tip of each published ref: text is null where that tip has no such file. */
export function publishedSnapshots(path, cwd = process.cwd(), wanted = publishedRefsAt(cwd)) {
  const { refs, commits } = publishedHistory(cwd, wanted);
  return refs.map((ref, i) => ({ ref, commit: commits[i], text: publishedFile(path, commits[i], cwd) }));
}
/** Parsed JSON of `path` at each published tip that has it. Throws if any of them does not parse. */
export function publishedJson(path, cwd = process.cwd(), wanted = publishedRefsAt(cwd)) {
  return publishedSnapshots(path, cwd, wanted).flatMap(({ ref, commit, text }) => {
    if (text === null) return [];
    try { return [{ ref, commit, value: JSON.parse(text) }]; } catch (e) { throw new Error(`${path} at ${ref} (${commit.slice(0, 8)}) does not parse: ${e instanceof Error ? e.message : String(e)}`); }
  });
}
/** A file's text at each published tip that has it. */
export function publishedTexts(path, cwd = process.cwd(), wanted = publishedRefsAt(cwd)) {
  return publishedSnapshots(path, cwd, wanted).flatMap(s => s.text === null ? [] : [s.text]);
}
/**
 * Every published definition of each save-catalog bank, by slot: one `{ ref, commit, text }` per tip
 * that holds it, `text` being the bank's JSON. Shared by the save-catalog writers, so each compares a
 * generated bank with every published definition rather than the last one read. Two tips (or one tip
 * twice) defining a slot differently throw: no single bank could then keep both, so the writer must
 * stop before it changes anything and the published catalogs must be reconciled first.
 */
export function publishedBanks(path, cwd = process.cwd(), wanted = publishedRefsAt(cwd)) {
  const out = new Map();
  for (const { ref, commit, value } of publishedJson(path, cwd, wanted)) {
    const where = `${ref} (${commit.slice(0, 8)})`;
    if (!value || !Array.isArray(value.banks)) throw new Error(`${path} at ${where} has no bank list.`);
    for (const bank of value.banks) {
      if (!bank || !Number.isInteger(bank.slot)) throw new Error(`${path} at ${where} has a bank without a slot.`);
      const text = JSON.stringify(bank), seen = out.get(bank.slot) ?? [], other = seen.find(d => d.text !== text);
      if (other) throw new Error(`Slot ${bank.slot} is published differently at ${other.ref} (${other.commit.slice(0, 8)}) and ${where}, so no bank can match both. Reconcile the published catalogs first.`);
      seen.push({ ref, commit, text });
      out.set(bank.slot, seen);
    }
  }
  return out;
}
