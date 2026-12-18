/**
 * The "Show me" lesson (p1.12, issue #177) is a round of the real game: a seed the level serves, the
 * real engine and a scripted list of hops. These tests replay the scripts through the same class the
 * sheet draws (LessonRound) and prove what the child sees: the Islander waits for a car, crosses the
 * road, rides a log and reaches the far sand with no bump; in Number Lagoon, hops onto the right
 * stones with no traffic and no wrong stone.
 */
import { describe, expect, it } from 'vitest';
import { crossingView, crossingWorld, tau, type CrossingCue, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { HOP_TICKS, MID, TICKS_PER_SECOND } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { thingX } from '../src/arcade/games/crab-crossing/crossing/world';
import { COUNTING_LESSON, CROSSING_LESSON, CROUCH_TICKS, LessonRound, lessonFor, type Lesson } from '../src/arcade/games/crab-crossing/play/lesson';

type Seen = { tick: number; state: CrossingState; held: boolean };
/** Plays a lesson frame by frame, as the sheet does, keeping every frame and every cue. */
function watch(lesson: Lesson, frames: (i: number) => number = () => 1 / 60) {
  const round = new LessonRound(lesson),
    seen: Seen[] = [{ tick: round.tick, state: round.state, held: round.held }],
    cues: CrossingCue[] = [];
  let event = round.state.event;
  for (let i = 0; !round.done && i < 10000; i++) {
    round.advance(frames(i));
    if (round.state.event !== event) cues.push(round.state.cue);
    event = round.state.event;
    seen.push({ tick: round.tick, state: round.state, held: round.held });
  }
  return { round, seen, cues };
}
/** Every tick of a lesson, one at a time: no frame can hide a moment. */
function everyTick(lesson: Lesson) {
  const round = new LessonRound(lesson),
    states: CrossingState[] = [round.state];
  while (!round.done) {
    round.seek(round.tick + 1);
    states.push(round.state);
  }
  return states;
}

describe('the crossing lesson', () => {
  const level = crossingLevel(CROSSING_LESSON.level)!;
  const world = crossingWorld(new LessonRound(CROSSING_LESSON).state);

  it('is W1-1 with a seed the level serves, a road and then a log before the far sand', () => {
    expect(level.world).toBe('w1');
    expect(level.counting).toBe(false);
    expect(level.seeds).toContain(CROSSING_LESSON.seed);
    expect([0, 1, 2, 3, 4, 5].map(r => world.row(r).kind)).toEqual(['rest', 'road', 'rest', 'rest', 'water', 'rest']);
    expect(lessonFor(false)).toBe(CROSSING_LESSON);
  });

  it('crosses the road and rides a log to the far sand with no bump, every hop taken as it is made', () => {
    const { round, cues } = watch(CROSSING_LESSON);
    const states = everyTick(CROSSING_LESSON);
    for (const s of states) {
      expect(s.lives.hit, `tick ${s.tick}`).toBe(0);
      expect(s.impact, `tick ${s.tick}`).toBeNull();
      expect(s.phase).toBe('play');
      // A hop is made only when the last has landed: none waits in a queue, so each starts on its own tick.
      expect(s.queue).toEqual([]);
    }
    expect(cues.filter(c => c === 'hop')).toHaveLength(CROSSING_LESSON.hops.length);
    expect(cues).not.toContain('blocked');
    for (const kind of ['car', 'tram', 'splash', 'safe'] as const) expect(cues).not.toContain(kind);
    // It stood on the road, rode the log for a second or so, and ended on the far sand.
    expect(states.some(s => s.row === 1 && !s.hop)).toBe(true);
    const riding = states.filter(s => s.row === 4 && s.ride && !s.hop);
    expect(riding.length / TICKS_PER_SECOND).toBeGreaterThan(0.9);
    // The log carried the Islander: they left it at a different column from where they landed.
    expect(Math.abs(riding[0].x - riding.at(-1)!.x)).toBeGreaterThan(0.5);
    expect(round.state.row).toBe(5);
    expect(round.state.furthest).toBe(5);
    expect(world.row(round.state.row).kind).toBe('rest');
    expect(round.done).toBe(true);
  });

  it('waits on the sand while the car goes by, then hops: the car is close, then passes, before the first hop', () => {
    const road = world.row(1).lane!,
      first = CROSSING_LESSON.hops[0][0];
    const gapAt = (s: CrossingState) => Math.min(...road.things.map(t => Math.abs(thingX(road, t, tau(s)) - MID)));
    const before = everyTick(CROSSING_LESSON).filter(s => s.tick < first);
    // The car crosses the Islander's column while they wait, and is gone by the hop.
    expect(Math.min(...before.map(gapAt))).toBeLessThan(0.5);
    expect(gapAt(before.at(-1)!)).toBeGreaterThan(1);
    // The first hop comes after a calm wait, and the lesson rests before it starts again.
    expect(first / TICKS_PER_SECOND).toBeGreaterThanOrEqual(1);
    expect((CROSSING_LESSON.end - CROSSING_LESSON.hops.at(-1)![0] - HOP_TICKS) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(1.5);
  });

  it('plays the same however the frames fall, and crouches before each hop as under a finger', () => {
    const even = watch(CROSSING_LESSON).round.state;
    const ragged = watch(CROSSING_LESSON, i => [0.004, 0.05, 1 / 60, 0.033, 0.0071][i % 5]).round.state;
    expect(ragged).toEqual(even);
    const seen = watch(CROSSING_LESSON, () => 1 / TICKS_PER_SECOND).seen;
    for (const [tick] of CROSSING_LESSON.hops) {
      expect(seen.find(f => f.tick === tick - CROUCH_TICKS)?.held, `crouch before ${tick}`).toBe(true);
      expect(seen.find(f => f.tick === tick - CROUCH_TICKS - 1)?.held, `standing before ${tick}`).toBe(false);
      expect(seen.find(f => f.tick === tick)?.held, `released at ${tick}`).toBe(false);
    }
  });

  it('holds still once played out, and its still is the Islander riding the log with the road behind', () => {
    const round = new LessonRound(CROSSING_LESSON);
    round.seek(CROSSING_LESSON.still);
    const s = round.state, view = crossingView(s);
    expect(s.row).toBe(4);
    expect(s.ride).not.toBeNull();
    expect(view.hop).toBeNull();
    round.seek(CROSSING_LESSON.end + 500);
    const end = round.state;
    round.advance(1);
    expect(round.state).toBe(end);
    expect(round.tick).toBe(CROSSING_LESSON.end);
  });
});

describe('the Number Lagoon lesson', () => {
  const level = crossingLevel(COUNTING_LESSON.level)!;

  it('is Number Lagoon\'s first level, with no traffic anywhere', () => {
    expect(level.counting).toBe(true);
    expect(level.world).toBe('learn');
    expect(lessonFor(true)).toBe(COUNTING_LESSON);
    const world = crossingWorld(new LessonRound(COUNTING_LESSON).state);
    for (let r = 0; r < 6; r++) {
      expect(world.row(r).lane, `row ${r}`).toBeNull();
      expect(['rest', 'stones']).toContain(world.row(r).kind);
    }
  });

  it('walks to the right stone, hops onto 1, then onto 2: no wrong stone, no bump, no heart', () => {
    const { round, cues } = watch(COUNTING_LESSON);
    const states = everyTick(COUNTING_LESSON);
    for (const s of states) {
      expect(s.wrong).toBe(0);
      expect(s.lives.hit).toBe(0);
      expect(s.queue).toEqual([]);
    }
    expect(cues.filter(c => c === 'correct')).toHaveLength(2);
    for (const c of ['wrong', 'blocked', 'car', 'tram', 'splash'] as const) expect(cues).not.toContain(c);
    const view = crossingView(round.state);
    expect(view.lagoon!.patternSoFar).toEqual([1, 2]);
    expect(round.state.row).toBe(3);
    // Sideways hops along the sand, then forward onto the stone ahead.
    expect(COUNTING_LESSON.hops.map(h => h[1])).toEqual(['right', 'right', 'up', 'up', 'left', 'left', 'up']);
  });

  it('stills on the Islander standing on the stone with 2', () => {
    const round = new LessonRound(COUNTING_LESSON);
    round.seek(COUNTING_LESSON.still);
    const v = crossingView(round.state);
    expect(v.hop).toBeNull();
    expect(round.state.row).toBe(3);
    expect(v.lagoon!.stoneRows[1].stones.find(st => st.col === round.state.x)).toMatchObject({ value: 2, correct: true });
  });
});
