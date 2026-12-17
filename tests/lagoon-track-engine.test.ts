import { describe, expect, it } from 'vitest';
import { createRun, placeSection, runFrame, runResult, runSpeed, runTransition, supportAt, type RunInput, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import { TEMPLATES, buildSection } from '../src/arcade/games/lagoon-run/track/course';
import { JUMP_APEX, JUMP_METRES, LANE_SECONDS, MARKER_METRES, TROLLEY_TOP, jumpSeconds, laneX } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel, runLevels } from '../src/arcade/games/scrolling/content';

const DT = 1 / 60;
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
function botRun(s: RunState, seconds: number) {
  let wait = 0;
  for (let t = 0; t < seconds && s.status === 'playing'; t += DT) {
    let inputs: RunInput[] = [];
    if (wait <= 0) { inputs = choose(s); wait = DT * 1.5; }
    wait -= DT;
    s = runFrame(s, inputs, DT);
  }
  return s;
}

describe('Lagoon Run track engine', () => {
  it('jumps a fixed distance: airtime shrinks as speed rises, apex stays', () => {
    let s = runTransition(createRun('endless', 9), { type: 'jump' });
    const start = s.distance, expected = jumpSeconds(runSpeed(s));
    let apex = 0, t = 0;
    while (!s.grounded || t === 0) { s = runFrame(s, [], 1 / 240); t += 1 / 240; apex = Math.max(apex, s.y); if (t > 2) break; }
    expect(t).toBeCloseTo(expected, 1);
    expect(apex).toBeCloseTo(JUMP_APEX, 1);
    expect(s.distance - start).toBeCloseTo(Math.min(JUMP_METRES, runSpeed(s) * .8), 0);
    expect(jumpSeconds(29)).toBeCloseTo(.47, 2);
  });
  it('changes lanes inside the tuned lane time', () => {
    let s = runTransition(createRun('endless', 9), { type: 'right' });
    for (let t = 0; t < LANE_SECONDS + .02; t += DT) s = runFrame(s, [], DT);
    expect(s.x).toBeCloseTo(laneX(2), 3);
  });
  it('stands on a trolley roof after climbing its ramp', () => {
    let s = createRun('endless', 1);
    const up = TEMPLATES.findIndex(t => t.id === 'up-the-ramp');
    s = { ...s, sections: [buildSection(up, false, 30, 0, 0)], sectionStart: 1e9 };
    while (s.distance < 30 + 8 + 14) s = runFrame(s, [], DT);
    expect(s.y).toBeCloseTo(TROLLEY_TOP, 1);
    expect(s.bumps).toBe(0);
    expect(supportAt(s, s.x, s.distance, s.y)).toBeCloseTo(TROLLEY_TOP, 1);
  });
  it('a sideways move into a trolley bounces back and wobbles; a second one costs a heart', () => {
    let s = createRun('endless', 1);
    const tram = TEMPLATES.findIndex(t => t.id === 'parked-tram');
    s = { ...s, sections: [buildSection(tram, false, 10, 0, 0)], sectionStart: 1e9 };
    while (s.distance < 24) s = runFrame(s, [], DT);
    s = runFrame(s, [{ type: 'right' }], DT);
    for (let i = 0; i < 20; i++) s = runFrame(s, [], DT);
    expect(s.lane).toBe(1);
    expect(s.stumbles).toBe(1);
    expect(s.bumps).toBe(0);
    s = runFrame(s, [{ type: 'right' }], DT);
    for (let i = 0; i < 20; i++) s = runFrame(s, [], DT);
    expect(s.bumps).toBe(1);
  });
  it('running straight into an obstacle is a crash that costs a heart and blinks through', () => {
    let s = createRun(runLevel('w2-1'), 1);
    const side = TEMPLATES.findIndex(t => t.id === 'side-step');
    s = { ...s, sections: [buildSection(side, false, 20, 0, 0)], sectionStart: 1e9 };
    while (s.distance < 50) s = runFrame(s, [], DT);
    expect(s.bumps).toBe(1);
    expect(s.lives.hearts).toBe(2);
  });
  it.each(TEMPLATES.map(t => [t.id]))('section %s is passable at slow and fast speeds', id => {
    const index = TEMPLATES.findIndex(t => t.id === id);
    // Slowest level where the section's tier can appear, and the fastest course of all.
    const slowest = runLevel(`w${Math.min(6, TEMPLATES[index].tier + 1)}-1` as 'w1-1');
    for (const level of [slowest, runLevel('w6-8')]) for (const mirror of [false, true]) {
      let s = createRun(level, 3);
      s = { ...s, distance: 0, sections: [buildSection(index, mirror, 40, 0, 0)], sectionStart: 1e9, learned: 7 };
      const fast = level.id === 'w6-8' ? { ...s, distance: courseEnd(s) } : s;
      let run = { ...fast, sections: [placeSection(fast, buildSection(index, mirror, fast.distance + 40, 0, 0))] };
      run = botRun(run, (40 + TEMPLATES[index].length + 10) / runSpeed(run));
      expect({ id, level: level.id, mirror, bumps: run.bumps, stumbles: run.stumbles }).toEqual({ id, level: level.id, mirror, bumps: 0, stumbles: 0 });
    }
  });
  it.each(['w1-1', 'w4-2'] as const)('a careful player clears %s with no hits', id => {
    const end = botRun(createRun(runLevel(id), 77), 400);
    expect(end.status).toBe('cleared');
    expect(end.bumps).toBe(0);
    expect(runResult(end)?.cleared).toBe(true);
  });
  it('endless stays fair through its first 1.5 km', () => {
    const end = botRun({ ...createRun('endless', 5), learned: 7 }, 110);
    expect(end.bumps).toBe(0);
    expect(end.distance).toBeGreaterThan(1500);
  }, 120000);
  it('learning arches repeat a missed question and never cost hearts', () => {
    const level = runLevels.find(l => l.world === 'learn')!;
    let s = createRun(level, 4);
    const gate = s.gates[0], wrong = gate.fact.choices.findIndex(c => c !== gate.fact.answer);
    s = runTransition(s, { type: 'lane', lane: wrong });
    while (s.distance < gate.at + 1) s = runFrame(s, [], DT);
    expect(s.helped).toBe(true);
    expect(s.lives.hearts).toBe(s.lives.maxHearts);
    // The question comes back on the next arch.
    const next = s.gates.filter(g => !g.done).sort((a, b) => a.at - b.at)[0];
    expect(next.at).toBeGreaterThan(gate.at);
    expect(next.fact).toEqual(gate.fact);
  });
  // Review of PR #161: a twice-missed arch moved past the next one, so the HUD showed the wrong sum.
  it('repeated misses keep arches in order, one question per arch', () => {
    const level = runLevels.find(l => l.world === 'learn')!;
    let s = createRun(level, 9);
    for (let miss = 0; miss < 5; miss++) {
      const ahead = s.gates.filter(g => !g.done && g.at > s.distance).sort((a, b) => a.at - b.at);
      const gate = ahead[0], wrong = gate.fact.choices.findIndex(c => c !== gate.fact.answer);
      s = runTransition(s, { type: 'lane', lane: wrong });
      while (s.distance < gate.at + 1) s = runFrame(s, [], DT);
      const open = s.gates.filter(g => !g.done).map(g => g.at);
      expect(new Set(open).size).toBe(open.length);
      expect(open.every((at, i) => i === 0 || at > open[i - 1])).toBe(true);
    }
    expect(s.lives.hearts).toBe(s.lives.maxHearts);
  });
});

const courseEnd = (s: RunState) => s.level === 'endless' ? 0 : s.level.target * MARKER_METRES - 200;
