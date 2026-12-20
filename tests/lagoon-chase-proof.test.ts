import { describe, expect, it } from 'vitest';
import { createRun, cruiseSpeed, placeSection, runFrame, type RunInput, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import { TEMPLATES, buildSection } from '../src/arcade/games/lagoon-run/track/course';
import { MARKER_METRES, WOBBLE_SECONDS, laneX } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel } from '../src/arcade/games/scrolling/content';
import { DT, botRun, choose } from './helpers/lagoon-bot';

const hits = (s: RunState) => s.bumps + s.stumbles;
type Move = Exclude<RunInput['type'], 'idle' | 'finish' | 'lane' | 'helper'> | null;
const MOVES: readonly Move[] = ['left', 'right', 'jump', 'duck', null];
/** The state at the moment of the first hit, if this one wrong move (or no move at all) leads to one within half a second. */
function firstHit(s: RunState, move: Move) {
  for (let f = 0; f < 30; f++) {
    const next = runFrame(s, f === 0 && move ? [{ type: move }] : [], DT);
    if (hits(next) > hits(s)) return next;
    if (next.status !== 'playing') return null;
    s = next;
  }
  return null;
}

/**
 * Collects first hits, bumps and crashes apart. Mistakes are tried on every frame; of the hits one kind of mistake
 * leads to in one lane, one is kept for each eighth of a second of track, so long trams don't crowd out short hurdles.
 */
function sampler() {
  const kept = new Set<string>(), count = { bumps: 0, crashes: 0 };
  return { count, mistakes(s: RunState) {
    const out: { move: Move; hit: RunState }[] = [];
    for (const move of MOVES) {
      const hit = firstHit(s, move);
      if (!hit) continue;
      const bump = hit.stumbles > s.stumbles, key = `${move}:${bump}:${hit.lane}:${Math.floor(hit.distance / (cruiseSpeed(hit) / 8))}`;
      if (kept.has(key)) continue;
      kept.add(key); count[bump ? 'bumps' : 'crashes']++;
      out.push({ move, hit });
    }
    return out;
  } };
}
/**
 * Play on from a first hit; the state of a second one, or null when there is a way on. Any way on proves the point, so
 * a player who looks up five times a second goes first, and the careful one, far slower to work out, only if that fails.
 */
function trap(hit: RunState, done: (s: RunState) => boolean) {
  const over = (s: RunState) => done(s) || s.status !== 'playing' || hits(s) > hits(hit);
  let on = hit;
  while (!over(on)) {
    const move = choose(on);
    on = runFrame(on, move, DT);
    for (let f = 0; f < (move.length ? 1 : 11) && !over(on); f++) on = runFrame(on, [], DT);
  }
  if (hits(on) === hits(hit)) return null;
  on = hit;
  while (!over(on)) on = botRun(on, DT * 2);
  return hits(on) > hits(hit) ? on : null;
}

type Play = { fast: boolean; mirror: boolean; helper?: boolean; sandals?: number; late?: 0 | 2 };
/**
 * How each section is played: the slowest level that has it or the fastest course, mirrored or not, with Helper, on
 * Spring Sandals, and by someone in a side lane who leaves every move late. A careful player takes the ramps early, so
 * only the late one runs beside their trams.
 */
const PLAYS: readonly Play[] = [
  { fast: false, mirror: false }, { fast: false, mirror: true }, { fast: true, mirror: false }, { fast: true, mirror: true },
  { fast: false, mirror: true, helper: true }, { fast: true, mirror: false, helper: true },
  { fast: false, mirror: false, sandals: 60 }, { fast: true, mirror: true, sandals: 60 },
  { fast: false, mirror: false, late: 0 }, { fast: false, mirror: false, late: 2 }, { fast: true, mirror: false, late: 0 }, { fast: true, mirror: false, late: 2 },
];

/**
 * Along a careful player's way through every section, make each possible mistake: swerve left, swerve right, jump, duck,
 * or do nothing. From every first hit this causes, the slowed runner must have a way on with no second hit.
 */
describe('Lagoon Run: a first hit never traps the runner', () => {
  it.each(TEMPLATES.map(t => [t.id]))('section %s', id => {
    const index = TEMPLATES.findIndex(t => t.id === id), slowest = runLevel(`w${Math.min(6, TEMPLATES[index].tier + 1)}-1` as 'w1-1');
    const trapped: object[] = [], total = { bumps: 0, crashes: 0, lost: 0 };
    for (const play of PLAYS) {
      const { fast, mirror } = play, level = fast ? runLevel('w6-8') : slowest;
      let s: RunState = { ...createRun(level, 3, play.helper), learned: 7, sectionStart: 1e9 };
      if (play.sandals) s.sandals = play.sandals;
      if (play.late !== undefined) s = { ...s, lane: play.late, laneFrom: play.late, x: laneX(play.late) };
      if (fast) s = { ...s, distance: level.target * MARKER_METRES - 200 };
      const start = s.distance + 40, end = start + TEMPLATES[index].length + 10, tried = sampler();
      s = { ...s, sections: [placeSection(s, buildSection(index, mirror, start, 0, 0))] };
      for (let f = 0; s.distance < end && s.status === 'playing'; f++) {
        for (const { move, hit } of tried.mistakes(s)) {
          const done = (x: RunState) => x.distance >= end, again = trap(hit, done);
          if (!again) total[hit.stumbles > 0 ? 'bumps' : 'crashes']++;
          // The late player can be in a dead end already; then it isn't the hit that traps them.
          else if (play.late !== undefined && trap(s, done)) total.lost++;
          else trapped.push({ ...play, move, bump: hit.stumbles > 0, hitAt: hit.distance - start, again: again.distance - start, cue: again.cue });
        }
        if (hits(s)) break;
        s = runFrame(s, f % 2 === 0 && (play.late === undefined || firstHit(s, null)) ? choose(s) : [], DT);
      }
      if (play.late === undefined) expect({ id, ...play, hits: hits(s) }).toEqual({ id, ...play, hits: 0 });
    }
    expect(trapped).toEqual([]);
    if (id === 'breather') return;
    // Bumps and crashes are counted apart: each section must have enough of both, every one with a way on.
    expect(total.crashes, 'crashes').toBeGreaterThanOrEqual(10);
    // The one exception: beside this ramp, with crates ahead and the tram alongside, the lane is a dead end before any bump.
    if (id === 'up-the-ramp') { expect(total.bumps).toBe(0); expect(total.lost).toBeGreaterThanOrEqual(12); }
    else expect(total.bumps, 'bumps').toBeGreaterThanOrEqual(12);
  });

  // A hit at the end of one section is still being paid for in the next, so these play on for the whole time the crab is close.
  it.each([['w1-3', [4, 5], {}], ['w4-5', [4], {}], ['w2-4', [4, 5], { helper: true }], ['w5-2', [4, 5, 9], { sandals: 60 }], ['endless', [4, 5, 9], {}]] as const)('mistakes around the joins of real %s courses (seeds %o, %o)', (id, seeds, how: { helper?: boolean; sandals?: number }) => {
    let joined = 0, bumps = 0, crashes = 0;
    for (const seed of seeds) {
      let s: RunState = { ...createRun(id === 'endless' ? id : runLevel(id), seed, how.helper), learned: 7 };
      const tried = sampler(), trapped: object[] = [], joins = new Set<number>();
      for (let f = 0; s.status === 'playing' && s.time < 30; f++) {
        if (how.sandals) s = { ...s, sandals: how.sandals };
        const join = s.sections.find((sec, i) => s.sections[i + 1] && s.distance > sec.start + sec.length - 22 && s.distance < s.sections[i + 1].start + 22);
        if (join) for (const { move, hit } of tried.mistakes(s)) {
          joins.add(join.id);
          const again = trap(hit, x => x.time > hit.time + WOBBLE_SECONDS + 1);
          if (again) trapped.push({ after: join.template, move, bump: hit.stumbles > 0, hitAt: hit.distance, again: again.distance, cue: again.cue });
        }
        s = runFrame(s, f % 2 === 0 ? choose(s) : [], DT);
      }
      expect({ seed, hits: hits(s) }).toEqual({ seed, hits: 0 });
      expect(trapped).toEqual([]);
      joined += joins.size; bumps += tried.count.bumps; crashes += tried.count.crashes;
    }
    expect(joined).toBeGreaterThanOrEqual(5);
    expect(crashes, 'crashes').toBeGreaterThanOrEqual(8);
    // Spring Sandals sail over most of what a runner would bump into.
    expect(bumps, 'bumps').toBeGreaterThanOrEqual(how.sandals ? 3 : 8);
  });

  it.each([['w1-2', 4], ['w4-2', 5], ['endless', 5]] as const)('a whole %s course with a fresh bump whenever the crab has gone', (id, least) => {
    let s: RunState = { ...createRun(id === 'endless' ? id : runLevel(id), 21), learned: 7 };
    for (let f = 0; s.status === 'playing' && s.time < 60; f++) {
      const bump = s.wobble <= 0 && f % 10 === 0 && (firstHit(s, 'left') ? 'left' : firstHit(s, 'right') ? 'right' : null);
      s = bump && firstHit(s, bump)!.stumbles > s.stumbles ? runFrame(s, [{ type: bump }], DT) : runFrame(s, f % 2 === 0 ? choose(s) : [], DT);
    }
    expect({ caught: s.caught, bumps: s.bumps }).toEqual({ caught: 0, bumps: 0 });
    expect(s.stumbles).toBeGreaterThanOrEqual(least);
  });
});
