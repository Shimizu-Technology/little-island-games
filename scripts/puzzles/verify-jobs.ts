import { fork, type ChildProcess } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { families } from './families';
import { productionDirs, readCatalog, verifyFamily, type FamilyCheck } from './pipeline';

/** The longest checks, longest first: together about four fifths of the work. Started last, one would run on alone. */
const SLOWEST = ['solitaire', 'freecell', 'loop', 'sudoku'];
const rank = (id: string) => (SLOWEST.indexOf(id) + SLOWEST.length + 1) % (SLOWEST.length + 1);
/** At most four at once: what a GitHub runner has, and little enough to leave a laptop usable. */
export const JOBS = Math.min(4, availableParallelism());

/** Runs each family's check in its own process, `jobs` at a time. A process that fails or ends without an answer stops the others and fails the whole check. */
export async function checkFamilies(ids: readonly string[], shipping: boolean, jobs = JOBS, script = process.argv[1]): Promise<Map<string, FamilyCheck>> {
  const waiting = [...ids].sort((a, b) => rank(a) - rank(b)), checked = new Map<string, FamilyCheck>(), running = new Set<ChildProcess>();
  const check = (id: string) => new Promise<void>((resolve, reject) => {
    const child = fork(script, ['verify-family', id, ...(shipping ? ['--shipping'] : [])]);
    running.add(child);
    child.on('message', answer => { checked.set(id, answer as FamilyCheck); });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      running.delete(child);
      if (code === 0 && checked.has(id)) resolve();
      else reject(new Error(`Checking ${id} ended ${signal ? `by ${signal}` : `with code ${code}`}${checked.has(id) ? '' : ' and no answer'}.`));
    });
  });
  const worker = async () => { for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) await check(id); };
  try { await Promise.all(Array.from({ length: jobs }, worker)); }
  catch (e) {
    waiting.length = 0;
    for (const child of running) child.kill();
    throw e;
  }
  return checked;
}

/** The other end: checks one family and sends the answer to the parent. */
export function sendFamilyCheck(id: string, shipping: boolean) {
  if (!process.send) throw new Error('verify-family only runs inside verify.');
  process.send(verifyFamily(productionDirs, readCatalog(productionDirs), id, families.find(f => f.id === id), { shipping }), () => process.disconnect?.());
}
