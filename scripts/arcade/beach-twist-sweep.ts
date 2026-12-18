/**
 * The full sweep behind the new Beach Ball's twist stress test (BB1.03, issue #271). CI runs a
 * fixed sample in tests/beach-play-twists.test.ts and tests/beach-play-validate.test.ts; this runs
 * the same driver (tests/helpers/beach-stress.ts) for 10,000 ticks on every level and Free Play,
 * solo and together, Helper off and on, stepped at 500 Hz, 60 Hz, 120 Hz and 6,000 Hz.
 *
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/beach-twist-sweep.ts [level ...]
 *
 * With no levels named it sweeps all 57. It prints one line per level and exits with status 1 if any
 * run saw a weak wall bounce, a ball on the ring, a ball too slow along the court, a state the
 * validator refused, a ball held on a wall for 0.25 s, or a ball that went 6 s without turning.
 */
import { allLevelIds, type LevelId } from "../../src/arcade/types";
import { stressTwists, type StressReport } from "../../tests/helpers/beach-stress";

const FRAMES = [1 / 500, 1 / 60, 1 / 120, 1 / 6000];
const named = process.argv.slice(2) as (LevelId | "endless")[];
const levels = named.length ? named : [...allLevelIds, "endless" as const];

const faults = (r: StressReport) => {
  const out: string[] = [];
  if (r.ticks < 10_000) out.push(`only ${r.ticks} ticks`);
  if (r.weakWalls) out.push(`${r.weakWalls} weak wall bounces`);
  if (r.ringOverlaps) out.push(`${r.ringOverlaps} states on the ring`);
  if (r.slowAlong) out.push(`${r.slowAlong} slow states`);
  if (r.invalid) out.push(`${r.invalid} refused states`);
  if (r.longestOnWall >= 0.25) out.push(`held on a wall ${r.longestOnWall.toFixed(3)} s`);
  if (r.longestRun >= 6) out.push(`ran ${r.longestRun.toFixed(2)} s without turning`);
  return out;
};

let failed = 0;
const started = Date.now();
for (const level of levels) {
  let walls = 0,
    rings = 0,
    spin = 0,
    onWall = 0,
    run = 0;
  const problems: string[] = [];
  for (const mode of ["solo", "together"] as const)
    for (const helper of [false, true])
      for (const frame of FRAMES) {
        const r = stressTwists(level, helper, mode, 10_000, frame);
        walls += r.wallContacts;
        rings += r.ringBounces;
        spin = Math.max(spin, r.maxSpin);
        onWall = Math.max(onWall, r.longestOnWall);
        run = Math.max(run, r.longestRun);
        for (const f of faults(r)) problems.push(`${mode} Helper ${helper ? "on" : "off"} ${Math.round(1 / frame)} Hz: ${f}`);
      }
  failed += problems.length;
  console.log(`${level}: ${problems.length ? "FAIL" : "ok"}, ${walls} wall bounces, ${rings} ring bounces, spin up to ${spin.toFixed(1)}, longest on a wall ${onWall.toFixed(3)} s, longest run ${run.toFixed(2)} s`);
  for (const p of problems) console.log(`  ${p}`);
}
console.log(`${levels.length} levels, ${levels.length * 16} runs of 10,000 ticks, ${failed} problems, ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
