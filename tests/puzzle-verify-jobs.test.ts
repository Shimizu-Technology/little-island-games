import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { checkFamilies, readFamilyCheck } from '../scripts/puzzles/verify-jobs';

const answer = (errors: string[]) => ({ errors, manifestBytes: 1, packs: 1, entries: 1, bytes: 1, replayed: 1, botRuns: 0, certified: { open: 1 } });
// Stands in for `cli.ts verify-family <id>`: the id says how the process behaves, and each one leaves its process id to show it ran.
const dir = mkdtempSync(join(tmpdir(), 'verify-jobs-')), script = join(dir, 'family.mjs');
writeFileSync(script, `
import { existsSync, renameSync, writeFileSync } from 'node:fs';
const [command, id, ...flags] = process.argv.slice(2), file = name => new URL('./' + name, import.meta.url);
writeFileSync(file('part-' + id), String(process.pid));
renameSync(file('part-' + id), file('ran-' + id));
const text = JSON.stringify({ ...${JSON.stringify(answer([]))}, errors: [[command, id, ...flags].join(' ')] });
if (id === 'silent') process.exit(0);
else if (id === 'killed') process.kill(process.pid, 'SIGKILL');
else if (id === 'late') process.stdout.write(text, () => process.exit(3));
else if (id === 'cut') process.stdout.write(text.slice(0, -5));
else if (id === 'slow') setTimeout(() => {}, 60_000);
else if (id === 'crash-after-slow') setInterval(() => { if (existsSync(file('ran-slow'))) { console.error('the reason'); process.exit(1); } }, 10);
else if (id === 'long') process.stdout.write(JSON.stringify({ ...JSON.parse(text), errors: Array(40_000).fill('a long list of errors') }), () => process.exit());
else process.stdout.write(text, () => process.exit());
`);
const ran = () => readdirSync(dir).filter(f => f.startsWith('ran-'));
beforeEach(() => { for (const f of ran()) rmSync(join(dir, f)); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('checking puzzle families side by side', () => {
  it('returns one answer for every family, with more families than processes', async () => {
    const ids = ['a', 'b', 'solitaire', 'c', 'd'], checked = await checkFamilies(ids, false, 2, script);
    expect([...checked.keys()].sort()).toEqual([...ids].sort());
    for (const id of ids) expect(checked.get(id)).toEqual(answer([`verify-family ${id}`]));
  });
  it('passes --shipping on', async () => {
    expect((await checkFamilies(['a'], true, 1, script)).get('a')?.errors).toEqual(['verify-family a --shipping']);
  });
  it('reads a long answer to its end', async () => {
    expect((await checkFamilies(['long'], false, 1, script)).get('long')?.errors).toHaveLength(40_000);
  });
  it.each([['silent', /silent gave no complete answer/], ['cut', /cut gave no complete answer/], ['killed', /killed ended by SIGKILL/], ['late', /late ended with code 3/]])('fails when a process is %s', async (id, message) => {
    await expect(checkFamilies(['a', id], false, 1, script)).rejects.toThrow(message);
  });
  it('stops the others and starts no more once one fails', async () => {
    const start = Date.now();
    await expect(checkFamilies(['slow', 'crash-after-slow', 'never'], false, 2, script)).rejects.toThrow(/crash-after-slow ended with code 1\.\nthe reason/);
    // Left alone, slow runs for a minute.
    expect(Date.now() - start).toBeLessThan(45_000);
    const slow = Number(readFileSync(join(dir, 'ran-slow'), 'utf8'));
    expect(() => process.kill(slow, 0)).toThrow(/ESRCH/);
    expect(existsSync(join(dir, 'ran-never'))).toBe(false);
  });
  it('takes no answer with a part missing or wrong', () => {
    const good = answer(['x']);
    expect(readFamilyCheck('a', JSON.stringify(good))).toEqual(good);
    for (const key of Object.keys(good)) expect(() => readFamilyCheck('a', JSON.stringify({ ...good, [key]: undefined })), key).toThrow(/no complete answer/);
    for (const bad of [{ bytes: null }, { bytes: '1' }, { packs: -1 }, { errors: [1] }, { certified: { open: 'x' } }]) expect(() => readFamilyCheck('a', JSON.stringify({ ...good, ...bad })), JSON.stringify(bad)).toThrow(/no complete answer/);
    for (const text of ['null', '[]', '1', '']) expect(() => readFamilyCheck('a', text), text).toThrow(/no complete answer/);
  });
});
