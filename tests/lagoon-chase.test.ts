import { describe, expect, it } from 'vitest';
import { createRun, cruiseSpeed, obstacleAt, runFrame, runResult, runTransition, validRun, type RunInput, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import type { Obstacle } from '../src/arcade/games/lagoon-run/track/course';
import { BUMP_PACE, CRASH_PACE, CRASH_SECONDS, PACE_RECOVERY, RECOVER_SECONDS, WOBBLE_SECONDS } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel, runLevels } from '../src/arcade/games/scrolling/content';

const DT = 1 / 60;
const thing = (kind: Obstacle['kind'], lane: number, at: number, length: number, speed = 0, id = lane * 1000 + at): Obstacle => ({ id, kind, lane, at, length, speed, cars: kind === 'trolley' ? Math.min(8, Math.max(1, Math.round(length / 11))) : 0, look: 0 });
/** A long wall of tram on the right to bump into, and whatever else the case needs. */
const WALL = thing('trolley', 2, 5, 600);
type Level = Parameters<typeof runLevel>[0];
function course(obstacles: Obstacle[], patch: Partial<RunState> = {}, level: Level = 'w2-2', helper = false): RunState {
  return { ...createRun(runLevel(level), 3, helper), learned: 7, sectionStart: 9e7, sections: [{ id: 7, template: 'test', start: 1, length: 900, obstacles, shells: [], pickups: [] }], ...patch };
}
const go = (s: RunState, seconds: number, dt = DT) => { for (let i = 0; i < Math.round(seconds / dt); i++) s = runFrame(s, [], dt); return s; };
const until = (s: RunState, done: (s: RunState) => boolean, cap = 30) => { for (let t = 0; t < cap && !done(s) && s.status === 'playing'; t += DT) s = runFrame(s, [], DT); expect(done(s)).toBe(true); return s; };
/** Swerve into the wall and stop at the moment of the bump. */
const bump = (s: RunState) => { const hits = s.stumbles + s.bumps; return until(runTransition(s, { type: 'right' }), x => x.stumbles + x.bumps > hits, 1); };
const started = (obstacles: Obstacle[] = [WALL], patch?: Partial<RunState>, level?: Level, helper?: boolean) => go(course(obstacles, patch, level, helper), .8);
const hearts = (s: RunState) => s.lives.hearts;
const pace = (s: RunState) => s.speed / cruiseSpeed(s);
const CRATES = (at: number) => thing('stack', 1, at, 1.4);

describe('Lagoon Run: a first hit slows the runner and brings the crab in', () => {
  it('a side bump slows at once, then eases back with no jump, for no heart', () => {
    let s = bump(started());
    expect(s).toMatchObject({ stumbles: 1, bumps: 0, caught: 0, wobble: expect.closeTo(WOBBLE_SECONDS, 1), cue: 'stumble', lane: 1 });
    expect(hearts(s)).toBe(3);
    s = runFrame(s, [], DT);
    expect(pace(s)).toBeLessThan(BUMP_PACE + .03);
    const back = (1 - BUMP_PACE) / PACE_RECOVERY;
    for (let t = DT; t < back + .1; t += DT) {
      const next = runFrame(s, [], DT), gain = pace(next) - pace(s);
      expect(gain).toBeGreaterThan(-1e-3);
      expect(gain).toBeLessThan(.02);
      s = next;
    }
    expect(pace(s)).toBeCloseTo(1, 3);
  });
  it('a head-on crash keeps its stop, costs one heart, then eases back and brings the crab too', () => {
    let s = until(started([CRATES(40)]), x => x.bumps > 0);
    expect(s).toMatchObject({ bumps: 1, stumbles: 0, caught: 0, cue: 'crash', wobble: expect.closeTo(WOBBLE_SECONDS, 1) });
    expect(hearts(s)).toBe(2);
    s = go(s, CRASH_SECONDS - .05);
    expect(pace(s)).toBeCloseTo(CRASH_PACE, 3);
    for (let i = 0; i < 150; i++) { const next = runFrame(s, [], DT); expect(pace(next) - pace(s)).toBeLessThan(.02); s = next; }
    expect(pace(s)).toBeCloseTo(1, 3);
    // Full speed is back before the blink ends.
    expect((1 - CRASH_PACE) / PACE_RECOVERY).toBeLessThan(RECOVER_SECONDS);
    expect(s.wobble).toBeGreaterThan(0);
  });
  it('is the lighter hit when it is a side bump', () => { expect(BUMP_PACE).toBeGreaterThan(CRASH_PACE + .2); });
  it('a bump in mid-air still clears the hurdle the jump was clearing', () => {
    for (const after of [.1, .2, .3, .4]) {
      let s = started([thing('hurdle', 1, 34, .5), WALL]);
      s = until(s, x => x.distance > 25.5);
      s = go(runTransition(s, { type: 'jump' }), after);
      s = go(bump(s), 1.5);
      expect({ after, bumps: s.bumps, stumbles: s.stumbles }).toEqual({ after, bumps: 0, stumbles: 1 });
    }
  });
  it('trams stand where they would have at every point of the course, hit or not', () => {
    const tram = thing('trolley', 0, 400, 22, 9), gapAt = (s: RunState) => obstacleAt(tram, s.traffic) - s.distance;
    const clean = until(started([WALL, tram]), x => x.distance > 110);
    let hit = bump(started([WALL, tram]));
    hit = until(hit, x => x.distance > 110);
    expect(hit.time).toBeGreaterThan(clean.time + .15);
    // Within one frame's travel of each other.
    expect(Math.abs(gapAt(hit) - gapAt(clean))).toBeLessThan(.8);
    expect(clean.traffic).toBeCloseTo(clean.time, 9);
  });
});

describe('Lagoon Run: a second hit while the crab is close is a catch', () => {
  const caughtOnce = (s: RunState, lost: number) => {
    expect(s).toMatchObject({ caught: 1, bumps: lost, wobble: 0, cue: 'caught', status: 'playing' });
    expect(hearts(s)).toBe(3 - lost);
    // The run goes on: full speed, no more hits.
    const on = go(s, 4);
    expect(on).toMatchObject({ caught: 1, bumps: lost, status: 'playing' });
    expect(pace(on)).toBeCloseTo(1, 3);
    expect(on.distance).toBeGreaterThan(s.distance + 40);
  };
  it('bump then bump: one heart', () => { caughtOnce(bump(go(bump(started()), .6)), 1); });
  it('bump then crash: one heart', () => { caughtOnce(until(bump(started([WALL, CRATES(45)])), x => x.bumps > 0), 1); });
  it('crash then bump: one heart for the crash, one for the catch', () => {
    const s = until(started([CRATES(30), WALL]), x => x.bumps > 0);
    caughtOnce(bump(go(s, 3.2)), 2);
  });
  it('crash then crash: one heart for the crash, one for the catch', () => {
    const s = until(started([CRATES(30), CRATES(80)]), x => x.bumps > 0);
    caughtOnce(until(s, x => x.bumps > 1), 2);
  });
  it('ends the run only on the last heart, on the catch', () => {
    const s = bump(bump(go(started([WALL], { lives: { hearts: 1, maxHearts: 3, invulnerable: 0, hit: 2 } }), .1)));
    expect(s).toMatchObject({ status: 'stumbled', caught: 1, cue: 'caught' });
    expect(hearts(s)).toBe(0);
    expect(validRun(s)).toBe(true);
    expect(runResult(s)).toMatchObject({ cleared: false, outcome: 'game-over' });
  });
  it('three crashes far apart still end a run, with no catch', () => {
    const s = go(started([CRATES(40), CRATES(240), CRATES(440)]), 40);
    expect(s).toMatchObject({ status: 'stumbled', bumps: 3, caught: 0 });
  });
  it('a hit after the 5 seconds is a first hit again', () => {
    const first = go(bump(started()), WOBBLE_SECONDS - .1);
    expect(first.wobble).toBeGreaterThan(0);
    expect(bump(first)).toMatchObject({ caught: 1, bumps: 1 });
    const late = bump(go(first, .2));
    expect(late).toMatchObject({ caught: 0, bumps: 0, stumbles: 2 });
    expect(hearts(late)).toBe(3);
  });
  it('a hit right after a catch is a first hit: the crab has dropped back', () => {
    const s = bump(go(bump(go(bump(started()), .3)), CRASH_SECONDS + RECOVER_SECONDS + .1));
    expect(s).toMatchObject({ caught: 1, bumps: 1, stumbles: 2 });
  });
});

describe('Lagoon Run: the rules a catch keeps', () => {
  it('the Turtle Shield is not spent on a first bump, and takes the second hit instead of a catch', () => {
    const first = bump(started([WALL], { shield: true }));
    expect(first).toMatchObject({ shield: true, stumbles: 1 });
    const second = until(runTransition(go(first, .3), { type: 'right' }), x => !x.shield, 1);
    expect(second).toMatchObject({ shield: false, caught: 0, bumps: 0, wobble: 0, cue: 'shield' });
    expect(hearts(second)).toBe(3);
  });
  it('a crash the shield takes neither slows the runner nor brings the crab', () => {
    const s = until(started([CRATES(40)], { shield: true }), x => !x.shield);
    expect(s).toMatchObject({ bumps: 0, caught: 0, wobble: 0, slow: 0 });
  });
  it('with Helper, a catch costs one of five hearts and the run goes on', () => {
    const s = bump(go(bump(started([WALL], {}, 'w2-2', true)), .3));
    expect(s).toMatchObject({ caught: 1, bumps: 1, status: 'playing' });
    expect(hearts(s)).toBe(4);
  });
  it('on W1-1, before its moves are learned, the crab tags the runner for no heart', () => {
    const lesson = (learned: number) => {
      // The swerve into the tram is the lane-change move (4); `learned` says which of the others are known.
      return until(bump(started([WALL, CRATES(45)], { learned }, 'w1-1')), x => x.caught > 0);
    };
    const learning = lesson(1);
    expect(learning).toMatchObject({ caught: 1, status: 'playing', helped: true });
    expect(hearts(learning)).toBe(3);
    const done = lesson(3);
    expect(done).toMatchObject({ caught: 1 });
    expect(hearts(done)).toBe(2);
  });
  it('Number Lagoon never slows, bumps or brings the crab', () => {
    const level = runLevels.find(l => l.world === 'learn')!;
    let s = createRun(level, 4);
    for (let f = 0; f < 60 * 60 && s.status === 'playing'; f++) {
      s = runFrame(s, f % 50 === 0 ? [{ type: f % 100 ? 'left' : 'right' }] : [], DT);
      expect(s.slow + s.wobble + s.caught + s.stumbles + s.crash).toBe(0);
    }
    expect(hearts(s)).toBe(s.lives.maxHearts);
  });
  it('one mistake never counts twice: the blink covers what follows the crash', () => {
    let s = until(started([CRATES(40), CRATES(46), CRATES(52), WALL]), x => x.bumps > 0);
    for (let t = 0; t < RECOVER_SECONDS; t += DT) { s = runFrame(s, Math.round(t / DT) % 20 ? [] : [{ type: 'right' }], DT); if (s.lane === 2) s = runFrame(s, [{ type: 'left' }], DT); }
    expect(s).toMatchObject({ bumps: 1, caught: 0 });
  });
  it('the blink never runs out inside the tram it is passing through', () => {
    // Four cars at a Helper's pace outlast the blink; standing still in the lane must not count again.
    let s = until(started([thing('trolley', 1, 40, 44)], {}, 'w1-2', true), x => x.bumps > 0);
    s = until(s, x => x.distance > 90);
    expect(s).toMatchObject({ bumps: 1, caught: 0, recover: 0 });
    expect(hearts(s)).toBe(4);
  });
});

describe('Lagoon Run: the chase is the same however it is played back', () => {
  const inputs: [number, RunInput][] = [[1, { type: 'right' }], [2, { type: 'right' }], [5.5, { type: 'jump' }], [6, { type: 'right' }]];
  const play = (fps: number, stopAt = Infinity) => {
    let s = course([WALL, CRATES(150)]);
    for (let f = 0; f < 9 * fps; f++) {
      const now = inputs.filter(([t]) => Math.round(t * fps) === f).map(([, i]) => i);
      s = runFrame(s, now, 1 / fps);
      // A pause: no frames for a while, and the state goes through a copy.
      if (f === Math.round(stopAt * fps)) { for (let i = 0; i < 30; i++) s = runFrame(s, [], 0); s = JSON.parse(JSON.stringify(s)); expect(validRun(s)).toBe(true); }
    }
    return s;
  };
  it('at 30, 60 and 120 frames a second', () => {
    const base = play(120);
    expect(base.caught).toBeGreaterThan(0);
    expect(base.stumbles).toBeGreaterThan(0);
    for (const fps of [30, 60]) {
      const s = play(fps);
      for (const k of ['bumps', 'stumbles', 'caught', 'status', 'lane'] as const) expect(s[k], `${k} at ${fps}`).toBe(base[k]);
      for (const k of ['distance', 'traffic', 'slow', 'wobble', 'recover', 'x', 'y'] as const) expect(s[k], `${k} at ${fps}`).toBeCloseTo(base[k], 5);
    }
  });
  it.each([1.3, 2.2, 3])('paused and resumed %s seconds in', at => { expect(play(60, at)).toEqual(play(60)); });
  it('checks its new fields before trusting a state', () => {
    const s = createRun(runLevel('w2-2'), 3);
    expect(validRun(s)).toBe(true);
    for (const bad of [{ slow: 1.2 }, { slow: undefined }, { traffic: -1 }, { traffic: undefined }, { caught: .5 }, { caught: undefined }, { through: undefined }, { through: [-1] }, { through: 'x' }, { struck: -2 }, { struck: undefined }]) expect(validRun({ ...s, ...bad })).toBe(false);
  });
});
