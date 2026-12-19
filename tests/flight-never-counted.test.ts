/**
 * p2.06 (issue #190): what never counts (spec: Fruit, "Soft sky and soft ground", "Protection never runs
 * out inside a tree", "Writes that can't happen"). Trail fruit, touches of the soft sky and soft ground,
 * and trees touched while protected never add to a star, a dare's count or a hit. Each is shown on the
 * two dare levels' served seeds through the pure engine, then through the result the app saves: its
 * stars, its facts and the dare mark.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dareMet, daresFor } from '../src/arcade/dares';
import { decodeSteps, fly, replay } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor, type Course } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { engineOn, levelCourse } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { flightTerminal } from '../src/arcade/games/fruit-bat-flight/play/words';
import { arcadeLearner, gameProgress } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import type { ArcadeResult, LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { projectProfile } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

const proofs: FlightProofs = JSON.parse(readFileSync('tests/fixtures/flight-proofs.json', 'utf8'));
const LEVELS = ['w1-6', 'w4-4'] as const;
const HELPERS = [false, true] as const;
const old = parseSave(readFileSync('tests/fixtures/flight-saves/test-4.0.0-21.json', 'utf8'));
/** A learner with no Fruit Bat dare and no star on either dare level yet. */
const blank = projectProfile(old, selectLearner(old.learning!, 'family'));

/** Every tree's own marks, as the flight goes: golden fruit counted, hits, and trees touched under protection. */
function marks() {
  const golden = new Set<number>(), passed = new Set<number>(), hit = new Set<number>(), brushed = new Set<number>();
  let small = 0;
  const got = new Map<number, number>();
  return {
    golden,
    passed,
    hit,
    brushed,
    small: () => small,
    watch: (s: FlightState) =>
      s.trees.forEach((p, k) => {
        const i = s.first + k;
        if (p.mark === 'passed') passed.add(i);
        if (p.mark === 'passed' && p.golden === 'taken') golden.add(i);
        if (p.mark === 'hit') hit.add(i);
        if (p.mark === 'brushed') brushed.add(i);
        const bits = p.trail ? p.trail.got.toString(2).replace(/0/g, '').length : 0;
        if (bits > (got.get(i) ?? 0)) { small += bits - (got.get(i) ?? 0); got.set(i, bits); }
      }),
  };
}
/** The result saved the way the Arcade screen saves it, with the level's dare: its stars, best and mark. */
function saved(id: LevelId, r: ArcadeResult & { helped: boolean }) {
  const dare = daresFor('fruit-bat-flight', id)[0], t = flightTerminal(r as never);
  const save = applyArcadeAction(blank, { type: 'finish', game: 'fruit-bat-flight', level: id, stars: t.stars, score: t.score, round: 'r', name: 'Family', facts: t.facts, dare: dare.slot, helped: r.helped } as never, { epoch: 1, learner: 'family' }, 1);
  const g = gameProgress(arcadeLearner(save.arcade, 'family'), 'fruit-bat-flight');
  return { stars: g.stars[id] ?? 0, mark: dareMarked(save, 'family', dare.slot), met: dareMet(dare, t.cleared, t.facts), facts: t.facts };
}
const engine = (level: FlightLevel, course: Course) => engineOn(course, level);

describe('trail fruit', () => {
  it.each(LEVELS.flatMap((id) => HELPERS.map((h) => [id, h] as const)))('%s, Helper %s: on every served seed, the same taps with and without the trails give the same golden fruit, stars, hits and dare; trails add only to the score', (id, helper) => {
    const level = flightLevel(id)!;
    let small = 0;
    for (const seed of level.seeds) {
      const where = `${id}:${seed} Helper ${helper}`, pair = proofs.levels[id][seed].clear, steps = decodeSteps(helper ? pair.on : pair.off);
      const withTrails = engine(level, courseFor(level, seed)), bare = engine(level, levelCourse(level, seed, null));
      const a = marks(), b = marks();
      const s = replay(withTrails.engine, withTrails.create(seed, helper), steps, 3, a.watch), t = replay(bare.engine, bare.create(seed, helper), steps, 3, b.watch);
      const r = withTrails.result(s)!, q = bare.result(t)!;
      // The same flight: the trails are only fruit, so the Islander's path is the same.
      expect([s.x, s.y, s.time], where).toEqual([t.x, t.y, t.time]);
      expect(s.trails, where).toBeGreaterThan(0);
      expect(t.trails, where).toBe(0);
      small += a.small();
      // The engine's counts: golden fruit is the trees' own, the same as with no trail at all.
      expect([s.phase, s.lives.hit, s.passed, s.golden], where).toEqual([t.phase, t.lives.hit, t.passed, t.golden]);
      expect(s.golden, where).toBe(a.golden.size);
      expect(s.score - t.score, where).toBe(s.trails);
      // The result and what is saved from it: the same stars, facts and mark; only the score differs.
      expect({ ...r, score: 0 }, where).toEqual({ ...q, score: 0, detail: r.detail });
      expect(r.detail, where).toBe(q.detail);
      expect(saved(id, r), where).toEqual(saved(id, q));
      expect(saved(id, r).facts, where).toEqual({ fruit: a.golden.size });
    }
    // Plenty of small fruit was taken: had any counted, a count above would have moved.
    expect(small).toBeGreaterThan(level.seeds.length * 10);
  });
});

describe('soft sky and soft ground', () => {
  it.each(LEVELS.flatMap((id) => HELPERS.map((h) => [id, h] as const)))('%s, Helper %s: touching the clouds and then the leaves before the first tree costs nothing and counts nothing', (id, helper) => {
    const level = flightLevel(id)!, dare = daresFor('fruit-bat-flight', id)[0];
    for (const seed of level.seeds) {
      const where = `${id}:${seed} Helper ${helper}`, e = engine(level, courseFor(level, seed)), seen = marks();
      let cloud = 0, leaves = 0, touched: FlightState | null = null;
      // A run-up the bot does not fly: lift up to the clouds, then sink to the leaves; then the bot flies on.
      const { state } = fly(e.engine, e.create(seed, helper), {
        driver: { wants: () => !cloud, until: () => !!leaves },
        watch: (s) => {
          seen.watch(s);
          if (s.edge === 'cloud' && !cloud) cloud = s.time;
          if (s.edge === 'leaves' && cloud && !leaves) { leaves = s.time; touched = s; }
        },
      });
      expect(cloud, where).toBeGreaterThan(0);
      expect(leaves, where).toBeGreaterThan(cloud);
      // Both touched, and nothing counted: no heart, no hit, no tree, no golden fruit, no point.
      const at = touched as unknown as FlightState;
      expect(at.first, where).toBe(0);
      expect([at.lives.hit, at.lives.hearts, at.passed, at.golden, at.trails, at.score], where).toEqual([0, helper ? 5 : 3, 0, 0, 0, 0]);
      // Then the bot flies the level: every hit is a tree's, and every golden fruit a passed tree's.
      const r = e.result(state)!;
      expect(r.cleared, where).toBe(true);
      expect([state.lives.hit, r.facts], where).toEqual([seen.hit.size, { fruit: seen.golden.size }]);
      expect(r.stars, where).toBe(seen.hit.size === 0 && seen.golden.size >= level.fruitGoal ? 3 : seen.hit.size <= 1 ? 2 : 1);
      expect(saved(id, r), where).toMatchObject({ stars: r.stars, mark: dareMet(dare, true, r.facts) });
    }
  });
});

describe('trees touched while protected', () => {
  /**
   * W4-4's trees are close enough that, after a hit, a tap and a glide with no more taps touches the next
   * tree inside 1.2 s of protection. (W1-6's are further apart: the glide reaches the next tree unprotected.)
   */
  it('W4-4, Helper off: on every served seed, a tree touched under protection costs no heart, is not a hit, and adds no tree, golden fruit or point', () => {
    const id = 'w4-4', level = flightLevel(id)!, dare = daresFor('fruit-bat-flight', id)[0];
    level.seeds.forEach((seed, k) => {
      const crash = 2 + 3 * k, where = `${id}:${seed} hit on ${crash}`, e = engine(level, courseFor(level, seed)), seen = marks();
      let { state: s } = fly(e.engine, e.create(seed), { crash, stop: (x) => x.phase === 'hover', watch: seen.watch });
      expect([s.phase, s.lives.hit, s.hit], where).toEqual(['hover', 1, crash]);
      const before = { passed: s.passed, golden: s.golden, score: s.score, trails: s.trails };
      s = e.reduce(s, { type: 'tap' });
      // No more taps until the next tree has been touched: the glider sinks into its trunk, still protected.
      let brushedAt: FlightState | null = null;
      const { state } = fly(e.engine, s, {
        driver: { wants: () => false, until: (x) => x.trees.some((p, j) => x.first + j === crash + 1 && p.mark !== 'ahead') },
        watch: (x) => {
          seen.watch(x);
          if (!brushedAt && seen.brushed.has(crash + 1)) brushedAt = x;
        },
      });
      const at = brushedAt as unknown as FlightState;
      expect(at, where).not.toBeNull();
      // Touched while protected: no heart, no hit, and nothing added.
      expect([at.lives.hit, at.lives.hearts, at.hit], where).toEqual([1, 2, crash]);
      expect({ passed: at.passed, golden: at.golden, score: at.score, trails: at.trails }, where).toEqual(before);
      // The whole flight: the one hit is the tree flown into; the brushed tree is neither passed nor golden.
      const r = e.result(state)!;
      expect(r.cleared, where).toBe(true);
      expect([[...seen.hit], [...seen.brushed]], where).toEqual([[crash], [crash + 1]]);
      expect(seen.passed.has(crash + 1) || seen.golden.has(crash + 1), where).toBe(false);
      expect([state.passed, state.golden], where).toEqual([seen.passed.size, seen.golden.size]);
      expect(state.passed, where).toBe(level.target);
      // One hit is two stars; had the touch counted, two hits would be one.
      expect(r.stars, where).toBe(2);
      expect(saved(id, r), where).toEqual({ stars: 2, mark: dareMet(dare, true, r.facts), met: dareMet(dare, true, r.facts), facts: { fruit: seen.golden.size } });
    });
  });
});
