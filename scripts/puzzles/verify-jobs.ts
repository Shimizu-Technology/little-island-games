import { execFile, type ChildProcess } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { families } from './families';
import { productionDirs, readCatalog, verifyFamily, type FamilyCheck } from './pipeline';

/** The longest checks, longest first: together about four fifths of the work. Started last, one would run on alone. */
const SLOWEST = ['solitaire', 'freecell', 'loop', 'sudoku'];
const rank = (id: string) => (SLOWEST.indexOf(id) + SLOWEST.length + 1) % (SLOWEST.length + 1);
/** At most four at once: what a GitHub runner has, and little enough to leave a laptop usable. */
export const JOBS = Math.min(4, availableParallelism());
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
/** A family's answer, or an error if any part is missing: a total with a hole in it would compare as under every limit. */
export function readFamilyCheck(id: string, text: string): FamilyCheck {
  let a: Partial<FamilyCheck> | null = null;
  try { a = JSON.parse(text); } catch { /* reported below */ }
  if (!a || !Array.isArray(a.errors) || !a.errors.every(e => typeof e === 'string') || ![a.manifestBytes, a.packs, a.entries, a.bytes, a.replayed, a.botRuns].every(count)
    || !a.certified || typeof a.certified !== 'object' || !Object.values(a.certified).every(count)) throw new Error(`Checking ${id} gave no complete answer.`);
  return a as FamilyCheck;
}

/** Runs each family's check in its own process, `jobs` at a time. One that fails or gives no complete answer stops the others and fails the whole check. */
export async function checkFamilies(ids: readonly string[], shipping: boolean, jobs = JOBS, script = process.argv[1]): Promise<Map<string, FamilyCheck>> {
  const waiting = [...ids].sort((a, b) => rank(a) - rank(b)), checked = new Map<string, FamilyCheck>(), running = new Set<ChildProcess>(), failures: unknown[] = [];
  const stop = () => { waiting.length = 0; for (const child of running) child.kill(); };
  // The answer comes on stdout; execFile calls back once the process has ended and all its output is in.
  const check = (id: string) => new Promise<void>((resolve, reject) => {
    const child = execFile(process.execPath, [...process.execArgv, script, 'verify-family', id, ...(shipping ? ['--shipping'] : [])], { maxBuffer: 1 << 28 }, (error, stdout, stderr) => {
      running.delete(child);
      if (error) reject(new Error(`Checking ${id} ended ${error.signal ? `by ${error.signal}` : `with code ${error.code}`}.\n${stderr}`.trim()));
      else try { checked.set(id, readFamilyCheck(id, stdout)); resolve(); } catch (e) { reject(e); }
    });
    running.add(child);
  });
  const worker = async () => {
    try { for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) await check(id); }
    catch (e) { failures.push(e); stop(); }
  };
  // Stopping the check stops its processes too; they would otherwise work on for minutes.
  const stopped = (signal: NodeJS.Signals) => { stop(); process.kill(process.pid, signal); };
  for (const signal of SIGNALS) process.once(signal, stopped);
  try { await Promise.all(Array.from({ length: jobs }, worker)); }
  finally { for (const signal of SIGNALS) process.off(signal, stopped); }
  if (failures.length) throw failures[0];
  return checked;
}

/** The other end: checks one family and prints the answer for the parent. */
export function printFamilyCheck(id: string, shipping: boolean) {
  const answer = verifyFamily(productionDirs, readCatalog(productionDirs), id, families.find(f => f.id === id), { shipping });
  process.stdout.write(JSON.stringify(answer), () => process.exit());
}
