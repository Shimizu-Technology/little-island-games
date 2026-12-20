import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { checkFamilies } from '../scripts/puzzles/verify-jobs';

// Stands in for `cli.ts verify-family <id>`: the id says how the process behaves, and each one leaves a file to show it ran.
const dir = mkdtempSync(join(tmpdir(), 'verify-jobs-')), script = join(dir, 'family.mjs');
writeFileSync(script, `
import { writeFileSync } from 'node:fs';
const [, id, shipping] = process.argv.slice(2);
writeFileSync(new URL('./ran-' + id, import.meta.url), '');
const answer = { errors: [id + (shipping ? ' shipping' : '')] };
if (id === 'silent') process.exit(0);
else if (id === 'crash') process.exit(1);
else if (id === 'killed') process.kill(process.pid, 'SIGKILL');
else if (id === 'late') process.send(answer, () => process.exit(3));
else if (id === 'slow') setTimeout(() => {}, 60_000);
else process.send(answer, () => process.disconnect());
`);
const ran = () => readdirSync(dir).filter(f => f.startsWith('ran-')).map(f => f.slice(4)).sort();
beforeEach(() => { for (const id of ran()) rmSync(join(dir, `ran-${id}`)); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('checking puzzle families side by side', () => {
  it('returns one answer for every family, with more families than processes', async () => {
    const ids = ['a', 'b', 'solitaire', 'c', 'd'];
    const checked = await checkFamilies(ids, false, 2, script);
    expect([...checked.keys()].sort()).toEqual([...ids].sort());
    for (const id of ids) expect(checked.get(id)?.errors).toEqual([id]);
  });
  it('passes --shipping on', async () => {
    expect((await checkFamilies(['a'], true, 1, script)).get('a')?.errors).toEqual(['a shipping']);
  });
  it.each([['silent', /silent ended with code 0 and no answer/], ['crash', /crash ended with code 1 and no answer/], ['killed', /killed ended by SIGKILL and no answer/], ['late', /late ended with code 3\./]])('fails when a process is %s', async (id, message) => {
    await expect(checkFamilies(['a', id], false, 1, script)).rejects.toThrow(message);
  });
  it('stops the others and starts no more once one fails', async () => {
    const start = Date.now();
    await expect(checkFamilies(['slow', 'crash', 'never'], false, 2, script)).rejects.toThrow(/crash ended/);
    expect(Date.now() - start).toBeLessThan(30_000);
    expect(ran()).not.toContain('never');
  });
});
