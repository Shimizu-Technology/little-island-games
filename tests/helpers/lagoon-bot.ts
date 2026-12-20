import { runFrame, type RunInput, type RunState } from '../../src/arcade/games/lagoon-run/track/engine';

/** The careful player the Lagoon Run fairness proofs drive. */
export const DT = 1 / 60;
const ACTIONS: RunInput[] = [{ type: 'jump' }, { type: 'duck' }, { type: 'left' }, { type: 'right' }];
const harmed = (a: RunState, b: RunState) => b.bumps > a.bumps || b.stumbles > a.stumbles || b.status === 'stumbled';

/** Seconds until Kai is first harmed following a plan (action at offsets in seconds); `cap` when never. */
function survives(s: RunState, plan: [number, RunInput][], cap: number) {
  let t = 0, i = 0, cur = s;
  while (t < cap) {
    const now: RunInput[] = [];
    while (i < plan.length && plan[i][0] <= t + 1e-9) now.push(plan[i++][1]);
    const next = runFrame(cur, now, DT);
    if (harmed(cur, next)) return t;
    if (next.status !== 'playing') return cap;
    cur = next; t += DT;
  }
  return cap;
}
/**
 * Receding-horizon planner: idle unless idling leads to harm. Then pick the action (alone, or
 * followed by one more) that survives longest; later threats get their own decisions.
 */
export function choose(s: RunState): RunInput[] {
  // A player sees the whole route ahead: weigh lane choices over a longer look than the alarm.
  const ALARM = 2.4, CAP = 5, idle = survives(s, [], ALARM);
  if (idle >= ALARM) return [];
  let best: RunInput[] = [], score = idle;
  for (const a of ACTIONS) {
    const alone = survives(s, [[0, a]], CAP);
    if (alone > score + DT) { best = [a]; score = alone; }
  }
  if (score >= ALARM) return best;
  for (const a of ACTIONS) for (const delay of [.1, .2, .3, .4, .5, .6, .7, .8, .9, 1]) for (const b of ACTIONS) {
    const pair = survives(s, [[0, a], [delay, b]], CAP);
    if (pair > score + DT) { best = [a]; score = pair; }
    if (pair >= CAP) return [a];
  }
  // Waiting is better than committing early when nothing yet helps.
  return score > idle ? best : [];
}
export function botRun(s: RunState, seconds: number) {
  let wait = 0;
  for (let t = 0; t < seconds && s.status === 'playing'; t += DT) {
    let inputs: RunInput[] = [];
    if (wait <= 0) { inputs = choose(s); wait = DT * 1.5; }
    wait -= DT;
    s = runFrame(s, inputs, DT);
  }
  return s;
}
