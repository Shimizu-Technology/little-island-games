import { describe, expect, it } from 'vitest';
import { createRun, placeSection, runFrame, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import { TEMPLATES, buildSection } from '../src/arcade/games/lagoon-run/track/course';
import { MARKER_METRES } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel } from '../src/arcade/games/scrolling/content';
import { DT, botRun, choose } from './helpers/lagoon-bot';

const hits = (s: RunState) => s.bumps + s.stumbles;
/** The state at the moment of the first hit, if this one wrong move (or no move at all) leads to one within half a second. */
function firstHit(s: RunState, move: 'left' | 'right' | null) {
  for (let f = 0; f < 30; f++) {
    const next = runFrame(s, f === 0 && move ? [{ type: move }] : [], DT);
    if (hits(next) > hits(s)) return next;
    s = next;
  }
  return null;
}

/**
 * Along a careful player's way through every section, make each possible mistake every eighth frame: swerve left, swerve
 * right, or do nothing. From every first hit this causes, the slowed runner must have a way on with no second hit.
 */
describe('Lagoon Run: a first hit never traps the runner', () => {
  it.each(TEMPLATES.map(t => [t.id]))('section %s', id => {
    const index = TEMPLATES.findIndex(t => t.id === id), slowest = runLevel(`w${Math.min(6, TEMPLATES[index].tier + 1)}-1` as 'w1-1');
    let tried = 0;
    const trapped: object[] = [];
    for (const level of [slowest, runLevel('w6-8')]) for (const mirror of [false, true]) {
      let s: RunState = { ...createRun(level, 3), learned: 7, sectionStart: 1e9 };
      if (level.id === 'w6-8') s = { ...s, distance: level.target * MARKER_METRES - 200 };
      const start = s.distance + 40, end = start + TEMPLATES[index].length + 10;
      s = { ...s, sections: [placeSection(s, buildSection(index, mirror, start, 0, 0))] };
      for (let f = 0; s.distance < end && s.status === 'playing'; f++) {
        if (f % 8 === 0) for (const move of ['left', 'right', null] as const) {
          const hit = firstHit(s, move);
          if (!hit) continue;
          tried++;
          let on = hit;
          while (on.distance < end && on.status === 'playing' && hits(on) === hits(hit)) on = botRun(on, DT * 2);
          if (hits(on) > hits(hit)) trapped.push({ level: level.id, mirror, move, hitAt: hit.distance - start, again: on.distance - start, cue: on.cue });
        }
        s = runFrame(s, f % 2 === 0 ? choose(s) : [], DT);
      }
      expect({ id, level: level.id, mirror, hits: hits(s) }).toEqual({ id, level: level.id, mirror, hits: 0 });
    }
    expect(trapped).toEqual([]);
    // Every section but the empty one has something to run into.
    if (id !== 'breather') expect(tried).toBeGreaterThan(10);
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
