import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The guard is swapped for one that knows only invented placeholder names, kept split like the real list,
// so no family name is ever written here. Everything else in the export module is the real one.
vi.mock('../scripts/export-public.mjs', async original => {
  const real = await original<typeof import('../scripts/export-public.mjs')>();
  const names = [['zor', 'bie'], ['quil', 'tamo']].map(parts => parts.join(''));
  const named = new RegExp(`\\b(${names.join('|')})\\b`, 'i');
  return {
    ...real,
    privateNames: names,
    scanFile: (name: string, bytes: Buffer) => {
      const text = bytes.toString('utf8');
      if (named.test(name) || named.test(text) || real.hasEmail(text) || /\/Users\//.test(text)) throw new Error(`Privacy guard failed: ${name}`);
    },
  };
});

const { LIBRARY_ITEM_FILES, privateNames } = await import('../scripts/export-public.mjs');
const { contentHash, hasShippingApproval } = await import('../scripts/library/approval.mjs');
const { MARKER, run } = await import('../scripts/library/decision-note-roles.mjs');
const { familyNamePattern, namesFamilyMember } = await import('../scripts/library/family-names.mjs');

const [A, B] = privateNames as string[];
const ITEMS = 'content/library/items.json', NEW = 'content/library/new-items.json';
type Item = { id: string; title: string; review: { familyDecision: { note: string; contentSha256: string } } & Record<string, unknown> };

function topic(id: string, note: string, title = `Topic ${id}`): Item {
  const item = { id, type: 'topic', title, review: { status: 'approved', reviewer: 'writer', date: '2026-11-03', scope: 'Fixture scope.', factualReviewer: 'fact reviewer', familyReviewer: 'family reviewer' } } as unknown as Item;
  item.review.familyDecision = { decision: 'Yes', note, reviewer: 'family reviewer', date: '2026-11-03', contentSha256: contentHash(item), audioAccepted: true, pronunciationAccepted: true } as Item['review']['familyDecision'];
  return item;
}

const dirs: string[] = [];
const temp = (label: string) => { const dir = mkdtempSync(join(tmpdir(), `note-roles-${label}-`)); dirs.push(dir); return dir; };
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

function library(files: Record<string, unknown[]>) {
  const root = temp('root');
  for (const file of LIBRARY_ITEM_FILES as string[]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), JSON.stringify(files[file] ?? [], null, 2) + '\n');
  }
  return root;
}
const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8');
const snapshot = (root: string) => (LIBRARY_ITEM_FILES as string[]).map(file => read(root, file));
const lines: string[] = [];
const log = (line: string) => { lines.push(line); };
const noteless = (item: Item) => { const copy = structuredClone(item); delete (copy.review.familyDecision as Partial<Item['review']['familyDecision']>).note; return copy; };
const backupPath = () => join(temp('backup'), 'notes.private.json');
const leaks = (text: string) => (privateNames as string[]).some(name => text.toLowerCase().includes(name.toLowerCase()));

describe('decision notes name a family member by role', () => {
  it('changes only the decision note, keeping every hash and approval', () => {
    const before = [topic('alpha', `Asked ${A} about the picture.`), topic('beta', 'Plain note.')];
    const stale = topic('gamma', `${B} wants another look.`); stale.title = 'Edited after approval';
    const root = library({ [ITEMS]: [...before, stale] });
    const backup = backupPath();
    const result = run({ root, write: true, backup, log });
    expect(result.changed).toEqual([{ file: ITEMS, id: 'alpha', field: 'review.familyDecision.note' }, { file: ITEMS, id: 'gamma', field: 'review.familyDecision.note' }]);
    const after = JSON.parse(read(root, ITEMS)) as Item[];
    [...before, stale].forEach((item, i) => {
      expect(noteless(after[i])).toEqual(noteless(item));
      expect(contentHash(after[i])).toBe(contentHash(item));
      expect(hasShippingApproval(after[i])).toBe(hasShippingApproval(item));
    });
    expect(hasShippingApproval(after[0])).toBe(true);
    expect(hasShippingApproval(after[2])).toBe(false);
    expect(after[0].review.familyDecision.note).toBe(`Asked ${MARKER} about the picture.`);
    expect(after[1].review.familyDecision.note).toBe('Plain note.');
    expect(namesFamilyMember(read(root, ITEMS))).toBe(false);
    // The backup holds the original words, and only for the changed notes.
    expect(JSON.parse(readFileSync(backup, 'utf8'))).toEqual([
      { file: ITEMS, id: 'alpha', note: before[0].review.familyDecision.note },
      { file: ITEMS, id: 'gamma', note: stale.review.familyDecision.note },
    ]);
  });

  it('replaces a second name in the same note, whatever its case', () => {
    const root = library({ [NEW]: [topic('delta', `${A} and ${B} liked it; ${A.toUpperCase()} asked twice (${B}).`)] });
    run({ root, write: true, backup: backupPath(), log });
    const [item] = JSON.parse(read(root, NEW)) as Item[];
    expect(item.review.familyDecision.note).toBe(`${MARKER} and ${MARKER} liked it; ${MARKER} asked twice (${MARKER}).`);
  });

  it('skips a record named outside its note, in every file', () => {
    const shared = topic('shared', `Checked with ${A}.`);
    const root = library({ [ITEMS]: [shared, topic('kept', `Checked with ${B}.`)], [NEW]: [topic('shared', `Checked with ${A}.`, `${B} and the moon`)] });
    const before = snapshot(root);
    const result = run({ root, write: true, backup: backupPath(), log });
    expect(result.skipped).toBe(1);
    expect(result.changed.map(change => change.id)).toEqual(['kept']);
    expect((JSON.parse(read(root, ITEMS)) as Item[])[0]).toEqual(shared);
    expect(read(root, NEW)).toBe(before[(LIBRARY_ITEM_FILES as string[]).indexOf(NEW)]);
  });

  it('aborts when a record fails the guard for a reason other than a name', () => {
    const address = ['someone', '@', 'mail-host', '.com'].join('');
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)], [NEW]: [topic('mailed', `Asked ${B}.`, `Write to ${address}`)] });
    const before = snapshot(root), backup = backupPath();
    expect(() => run({ root, write: true, backup, log })).toThrow(/reason other than a name/);
    expect(snapshot(root)).toEqual(before);
    expect(existsSync(backup)).toBe(false);
  });

  it('refuses a backup inside the repo or an ancestor of it, and never overwrites one', () => {
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)] });
    const before = snapshot(root);
    for (const backup of [join(root, 'notes.json'), join(root, 'content', 'notes.json'), resolve('notes.private.json'), dirname(root), undefined])
      expect(() => run({ root, write: true, backup, log })).toThrow(/backup/);
    const existing = backupPath();
    writeFileSync(existing, 'keep');
    expect(() => run({ root, write: true, backup: existing, log })).toThrow(/already exists/);
    expect(readFileSync(existing, 'utf8')).toBe('keep');
    expect(snapshot(root)).toEqual(before);
    expect(existsSync(resolve('notes.private.json'))).toBe(false);
  });

  it('writes nothing in any file when any check fails', () => {
    // The guard's \b passes a name touched by a digit; the stricter letter-boundary check does not.
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)], [NEW]: [topic('digit', `Asked ${B}.`, `Topic ${A}2`)] });
    const before = snapshot(root), backup = backupPath();
    expect(() => run({ root, write: true, backup, log })).toThrow(/still names a family member/);
    expect(snapshot(root)).toEqual(before);
    expect(existsSync(backup)).toBe(false);
    // A file outside the canonical layout is refused before anything else.
    const loose = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)] });
    writeFileSync(join(loose, NEW), '[]');
    expect(() => run({ root: loose, write: true, backup, log })).toThrow(/canonical JSON layout/);
    expect(existsSync(backup)).toBe(false);
  });

  it('is a dry run by default, and a second run changes nothing and makes no backup', () => {
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)] });
    const before = snapshot(root);
    expect(run({ root, log }).changed).toHaveLength(1);
    expect(snapshot(root)).toEqual(before);
    run({ root, write: true, backup: backupPath(), log });
    const once = snapshot(root), again = backupPath();
    const second = run({ root, write: true, backup: again, log });
    expect(second).toEqual({ changed: [], skipped: 0, written: false });
    expect(snapshot(root)).toEqual(once);
    expect(existsSync(again)).toBe(false);
  });

  it('never prints a fixture name', () => {
    // Its own runs, so it holds on its own (vitest -t) as well as after the tests above.
    const own: string[] = [], keep = (line: string) => { own.push(line); };
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`), topic('beta', `${B}'s pick.`)], [NEW]: [topic('shared', `Asked ${A}.`, `${B} and the moon`)] });
    run({ root, log: keep });
    run({ root, write: true, backup: backupPath(), log: keep });
    expect(own.length).toBeGreaterThan(5);
    expect(own.filter(leaks)).toEqual([]);
    expect(lines.filter(leaks)).toEqual([]);
    const failing = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)], [NEW]: [topic('digit', `Asked ${B}.`, `Topic ${A}2`)] });
    let message = '';
    try { run({ root: failing, write: true, backup: backupPath(), log: keep }); } catch (error) { message = (error as Error).message; }
    expect(message).toMatch(/still names a family member/);
    expect(leaks(message)).toBe(false);
  });

  it('writes the backup before any library file, and prints nothing as written when the backup fails', () => {
    const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`)] });
    const before = snapshot(root), folder = temp('locked'), own: string[] = [];
    chmodSync(folder, 0o500);
    try {
      expect(() => run({ root, write: true, backup: join(folder, 'notes.private.json'), log: line => { own.push(line); } })).toThrow();
    } finally { chmodSync(folder, 0o700); }
    expect(snapshot(root)).toEqual(before);
    expect(own.some(line => line.includes('written'))).toBe(false);
  });

  it('fails closed on a record it does not expect, writing nothing', () => {
    const backup = backupPath();
    const odd = (change: (item: Item) => void) => { const item = topic('odd', `Asked ${B}.`); change(item); return item; };
    for (const bad of [
      odd(item => { (item.review.familyDecision as unknown as { note: unknown }).note = [`Asked ${B}.`]; }),
      odd(item => { (item.review.familyDecision as unknown as { note: unknown }).note = { text: `Asked ${B}.` }; }),
      odd(item => { delete (item as Partial<Item>).id; }),
      odd(item => { (item.review as Record<string, unknown>).familyDecision = `Asked ${B}.`; }),
    ]) {
      const root = library({ [ITEMS]: [topic('alpha', `Asked ${A}.`), bad] });
      const before = snapshot(root);
      expect(() => run({ root, write: true, backup, log })).toThrow(/nothing written/);
      expect(snapshot(root)).toEqual(before);
      expect(existsSync(backup)).toBe(false);
    }
  });
});

describe('the family-name check', () => {
  it.each([
    [`${A}`, true], [`${A}'s pick`, true], [`${A}\u2019s pick`, true], [`(${A})`, true], [`${A}, then`, true], [`Ask ${A}`, true],
    [`${A.toUpperCase()} asked`, true], [`${A[0].toUpperCase()}${A.slice(1)}.`, true], [`${A}2`, true], [`${A}_pass`, true], [`${B}-led`, true],
    [`x${A}`, false], [`${A}x`, false], [`the ${MARKER}`, false], ['', false],
  ])('%s → %s', (text, expected) => {
    expect(namesFamilyMember(text)).toBe(expected);
    expect(familyNamePattern().test(text)).toBe(expected);
  });

  it('answers false for anything that is not text', () => {
    for (const value of [undefined, null, 3, [A], { A }]) expect(namesFamilyMember(value)).toBe(false);
  });

  it('gives a fresh pattern each time, so a global lastIndex never carries over', () => {
    const one = familyNamePattern();
    expect(one.test(`${A} ${A}`)).toBe(true);
    expect(familyNamePattern().test(A)).toBe(true);
  });
});

describe('record-decisions refuses a note that names a family member', () => {
  // A subprocess sees the real guard list, so the name is taken from it at run time, never written here.
  it('fails closed before writing, reporting the id only', async () => {
    const real = await vi.importActual<typeof import('../scripts/export-public.mjs')>('../scripts/export-public.mjs');
    const name = (real.privateNames as string[])[0];
    const cwd = temp('decisions'), script = resolve('scripts/library/record-decisions.mjs');
    const item = topic('alpha', '');
    mkdirSync(join(cwd, 'content/library'), { recursive: true });
    const items = JSON.stringify([item], null, 2) + '\n';
    writeFileSync(join(cwd, ITEMS), items);
    const attempt = (note: string, scope?: string) => {
      writeFileSync(join(cwd, 'answered.json'), JSON.stringify({ reviewer: 'Fixture reviewer', date: '2026-11-03', ...(scope === undefined ? {} : { scope }), decisions: [{ id: 'alpha', decision: 'Change', note, contentSha256: contentHash(item), audioAccepted: false, pronunciationAccepted: false }] }));
      try { execFileSync(process.execPath, [script, '--file', 'answered.json'], { cwd, stdio: 'pipe' }); return ''; }
      catch (error) { const { stdout, stderr } = error as { stdout: Buffer; stderr: Buffer }; return `${stdout}${stderr}`; }
    };
    const refused = attempt(`Ask ${name} first.`);
    // The scope is copied into every decision, so it is refused the same way; a note must be text.
    const scoped = attempt('Ask the [family member] first.', `Read aloud with ${name}.`);
    expect(scoped).toMatch(/scope names a family member/);
    expect(scoped.toLowerCase().includes(name.toLowerCase())).toBe(false);
    expect(attempt('Fine.', 7 as unknown as string)).toMatch(/scope must be text/);
    expect(attempt([`Ask ${name}.`] as unknown as string)).toMatch(/note must be text: alpha/);
    expect(refused).toMatch(/names a family member/);
    expect(refused).toContain('alpha');
    expect(refused.toLowerCase().includes(name.toLowerCase())).toBe(false);
    expect(readFileSync(join(cwd, ITEMS), 'utf8')).toBe(items);
    // A note that names the role gets past this check (it stops later, at validation this fixture lacks).
    expect(attempt(`Ask the ${MARKER} first.`)).not.toMatch(/names a family member/);
  });
});
