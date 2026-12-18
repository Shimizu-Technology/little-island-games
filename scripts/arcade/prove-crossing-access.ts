/**
 * Proves Check ahead by ear on every case of the full sweep (p1.11, #176): a child who goes only by
 * the words, judged at every moment they ask, on the review's seeds. It is too long for CI, so run it
 * whenever Crab Crossing's engine, levels, check ahead or the judge change; CI checks the stamp it
 * leaves and replays a fixed sample (tests/crossing-access.test.ts).
 *   npm run prove:crossing-access                  every case; on success writes the stamp
 *                                                  (tests/fixtures/crossing-access-stamp.json)
 *   npm run prove:crossing-access -- holds,loops   only the cases whose name starts with one of these (no stamp):
 *                                                  holds, stalling, loops, bell or lane, or a case's full name
 */
import { writeFileSync } from 'node:fs';
import { repoPath, sourceHashes, STAMP_FILE, SWEEP_CASES, sweepTotalsProblems, type AccessStamp } from '../../tests/crossing-access-sweeps';

const only = process.argv[2]?.split(',').filter(Boolean),
  chosen = SWEEP_CASES.filter((c) => !only || only.some((o) => c.name.startsWith(o))),
  started = process.cpuUsage(),
  cpu = (from = started) => {
    const u = process.cpuUsage(from);
    return (u.user + u.system) / 1e6;
  };

const result: AccessStamp['result'] = { cases: {}, cpuSeconds: 0 },
  problems: string[] = [];
for (const c of chosen) {
  const at = process.cpuUsage(),
    r = c.prove();
  problems.push(...r.problems);
  result.cases[c.name] = r.seen;
  console.log(`${c.name}  ${r.problems.length} problems  ${JSON.stringify(r.seen)}  cpu ${cpu(at).toFixed(1)} s`);
}
if (!only) problems.push(...sweepTotalsProblems(result.cases));
result.cpuSeconds = Math.round(cpu());
for (const p of problems) console.error(p);
console.log(`${chosen.length} cases, ${problems.length} problems, cpu ${result.cpuSeconds} s`);
if (problems.length) process.exit(1);
if (only) console.log('Only some cases were proved: the stamp is left as it is.');
else {
  const stamp: AccessStamp = { version: 1, sources: sourceHashes(), result };
  writeFileSync(repoPath(STAMP_FILE), `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(`wrote ${STAMP_FILE}`);
}
