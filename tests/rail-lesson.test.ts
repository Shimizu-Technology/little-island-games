/**
 * p1.08 (issue #217): Rail Parade's "Show me" lesson is a round of the real game: a seed World 1's
 * first level serves, the real engine and a scripted list of swipes, each on an exact engine tick.
 * These tests replay the script through the same class the sheet draws (ParadeLessonRound) and prove
 * what the child sees: the parade starts, gathers the mango straight ahead, turns up into the next
 * mango and grows from three to five, with no grace pause and no bump on any tick.
 */
import { describe, expect, it } from 'vitest';
import { paradeView, type ParadeCue, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { TEACHING_MANGO, paradeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { START_LENGTH } from '../src/arcade/games/rail-parade/parade/tuning';
import { ParadeLessonRound, RAIL_LEARN_LESSON, RAIL_LESSON, type ParadeLessonScript } from '../src/arcade/games/rail-parade/play/lesson';
import { LEARN_STEP_MS } from '../src/arcade/games/rail-parade/parade/tuning';

/** Plays a lesson frame by frame, as the sheet does, keeping every cue. */
function watch(lesson: ParadeLessonScript, frames: (i: number) => number = () => 1 / 60) {
  const round = new ParadeLessonRound(lesson),
    cues: ParadeCue[] = [];
  let event = round.state.event;
  for (let i = 0; !round.done && i < 10000; i++) {
    round.advance(frames(i));
    if (round.state.event !== event) cues.push(round.state.cue);
    event = round.state.event;
  }
  return { round, cues };
}
/** Every tick of a lesson, one at a time: no frame can hide a moment. */
function everyTick(lesson: ParadeLessonScript) {
  const round = new ParadeLessonRound(lesson),
    states: ParadeState[] = [round.state];
  while (!round.done) {
    const before = round.tick;
    round.seek(before + 1);
    // A script that ends the round early must fail its checks, not hang.
    if (round.tick === before) break;
    states.push(round.state);
  }
  return states;
}
/** The cues of a lesson, each with the tick it happened on. */
function moments(lesson: ParadeLessonScript) {
  const out: { tick: number; cue: ParadeCue; head: { col: number; row: number }; length: number }[] = [];
  let event = -1;
  for (const s of everyTick(lesson)) {
    if (s.event !== event) out.push({ tick: s.time, cue: s.cue, head: s.body[0], length: s.body.length });
    event = s.event;
  }
  return out;
}

describe('the Rail Parade lesson', () => {
  const level = paradeLevel(RAIL_LESSON.level)!;

  it('is W1-1, open lawn with no snake, played with a seed the level serves', () => {
    expect(level.world).toBe('w1');
    expect(level.index).toBe(1);
    expect(level.snake).toBeNull();
    expect(level.hedges).toEqual([]);
    expect(level.seeds).toContain(RAIL_LESSON.seed);
    const round = new ParadeLessonRound(RAIL_LESSON);
    // Islander, Rilla and one chick, waiting for the first swipe, with the teaching mango ahead.
    expect(round.state.phase).toBe('wait');
    expect(round.state.body).toHaveLength(START_LENGTH);
    expect(round.state.pickup).toMatchObject(TEACHING_MANGO);
    expect(round.state.helper).toBe(false);
  });

  it('turns into a mango and grows the line, with no grace pause and no bump on any tick', () => {
    const states = everyTick(RAIL_LESSON);
    for (const s of states) {
      expect(s.lives.hit, `tick ${s.time}`).toBe(0);
      expect(s.impact, `tick ${s.time}`).toBeNull();
      expect(s.grace, `tick ${s.time}`).toBeNull();
      expect(['wait', 'step'], `tick ${s.time}`).toContain(s.phase);
    }
    const seen = moments(RAIL_LESSON);
    // The swipe starts the parade; a chick joins at the teaching mango; the swipe up turns the
    // Islander into the next mango on the very next square, and a second chick joins there.
    expect(seen.map(m => m.cue)).toEqual(['ready', 'go', 'mango', 'turn', 'mango']);
    const [, go, first, turn, second] = seen;
    expect(go.tick).toBe(RAIL_LESSON.swipes[0][0]);
    expect(first.head).toEqual(TEACHING_MANGO);
    const target = everyTick(RAIL_LESSON).find(s => s.time === first.tick)!.pickup!;
    expect(turn.head).toEqual({ col: target.col, row: target.row + 1 });
    expect(second.head).toEqual({ col: target.col, row: target.row });
    expect(second.tick - turn.tick).toBe(level.stepMs);
    // The line grows from three to five, and the parade is walking when the lesson rests.
    const last = states.at(-1)!;
    expect(last.collected).toBe(2);
    expect(last.body).toHaveLength(START_LENGTH + 2);
    expect(last.phase).toBe('step');
    expect(last.time).toBe(RAIL_LESSON.end);
  });

  it('starts after a calm wait, and walks on for a while after the second chick before it rests', () => {
    const seen = moments(RAIL_LESSON), second = seen.at(-1)!;
    expect(RAIL_LESSON.swipes[0][0] / 1000).toBeGreaterThanOrEqual(1);
    expect((RAIL_LESSON.end - second.tick) / 1000).toBeGreaterThanOrEqual(0.9);
    expect(RAIL_LESSON.end / 1000).toBeLessThanOrEqual(4);
  });

  it('plays the same however the frames fall', () => {
    const even = watch(RAIL_LESSON);
    const ragged = watch(RAIL_LESSON, i => [0.004, 0.05, 1 / 60, 0.033, 0.0071][i % 5]);
    expect(ragged.round.state).toEqual(even.round.state);
    expect(ragged.cues).toEqual(even.cues);
    expect(even.cues).toEqual(['go', 'mango', 'turn', 'mango']);
  });

  it('holds still once played out, and its still is the Islander turning up into the mango', () => {
    const round = new ParadeLessonRound(RAIL_LESSON);
    round.seek(RAIL_LESSON.still);
    const s = round.state, v = paradeView(s);
    expect(s.time).toBe(RAIL_LESSON.still);
    expect(s.direction).toBe('up');
    expect(v.next).toEqual({ col: s.pickup!.col, row: s.pickup!.row });
    expect(v.progress).toBeGreaterThan(0.3);
    expect(v.progress).toBeLessThan(0.7);
    // The line bends round the corner: Rilla is still on the row the Islander turned from.
    expect(s.body[1].row).toBe(s.body[0].row);
    expect(s.body).toHaveLength(START_LENGTH + 1);
    round.seek(RAIL_LESSON.end + 500);
    const end = round.state;
    round.advance(1);
    expect(round.state).toBe(end);
    expect(round.tick).toBe(RAIL_LESSON.end);
  });

  it('seeks only to whole ticks: a fractional target leaves the engine no part of a tick and never overshoots', () => {
    const round = new ParadeLessonRound(RAIL_LESSON),
      exact = everyTick(RAIL_LESSON);
    // About a frame at a time, as a still laid out at 60 frames a second would ask for.
    for (let target = 1000 / 60; round.tick < RAIL_LESSON.still; target += 1000 / 60) {
      round.seek(Math.min(RAIL_LESSON.still, target));
      expect(round.state.carry, `seek ${target}`).toBe(0);
      expect(round.tick, `seek ${target}`).toBe(Math.floor(Math.min(RAIL_LESSON.still, target)));
      // Every swipe was still made on its own tick: the state matches the one-tick-at-a-time run.
      expect(round.state, `seek ${target}`).toEqual(exact[round.tick]);
    }
    round.seek(16.9);
    expect(round.tick).toBe(RAIL_LESSON.still);
    const fresh = new ParadeLessonRound(RAIL_LESSON);
    fresh.seek(16.9);
    expect(fresh.tick).toBe(16);
    expect(fresh.state.carry).toBe(0);
  });

  it('takes each swipe on its own tick: a turn one tick late comes a square too late and misses the mango', () => {
    // The swipe up is on the last tick of the step into the mango's column.
    const [start, up] = RAIL_LESSON.swipes,
      late: ParadeLessonScript = { ...RAIL_LESSON, swipes: [start, [up[0] + 1, up[1]]] };
    const seen = moments(late);
    expect(seen.map(m => m.cue)).toEqual(['ready', 'go', 'mango', 'turn']);
    expect(everyTick(late).at(-1)!.collected).toBe(1);
    // Without the swipe up, the parade walks on into the fence and bumps.
    const none = everyTick({ ...RAIL_LESSON, swipes: [start] });
    expect(none.some(s => s.lives.hit > 0)).toBe(true);
  });
});

/**
 * p1.10 (issue #219): Clever Chicks' "Show me" is one untimed swipe onto the next tile, on a seed
 * learn-1 serves, driven by the real engine: the garden waits, one swipe glides one square and the
 * garden waits again, then one more swipe steps onto the 1 and a chick joins, with no wrong tile.
 */
describe("Clever Chicks' lesson", () => {
  const level = paradeLevel(RAIL_LEARN_LESSON.level)!;

  it('is learn-1 in the 10 by 10 garden, played with a seed the level serves', () => {
    expect(level).toMatchObject({ id: 'learn-1', world: 'learn', cols: 10, rows: 10, snake: null });
    expect(level.seeds).toContain(RAIL_LEARN_LESSON.seed);
  });

  it('waits, glides one square, waits again, then one swipe steps onto the next tile', () => {
    const states = everyTick(RAIL_LEARN_LESSON),
      [first, second] = RAIL_LEARN_LESSON.swipes,
      start = states[0],
      target = start.learn!.target!;
    expect(target).toEqual({ col: start.body[0].col, row: start.body[0].row + 2 });
    expect(paradeView(start).tiles.find((t) => t.kind === 'target')?.label).toBe('1');
    // Nothing moves before the first swipe, nor between the glide's end and the second swipe.
    for (const s of states) {
      if (s.time < first[0]) expect(s.body).toEqual(start.body);
      if (s.time >= first[0] + LEARN_STEP_MS && s.time < second[0]) expect(s).toMatchObject({ phase: 'wait', collected: 0 });
    }
    const between = states.find((s) => s.time === second[0] - 1)!;
    expect(between.body[0]).toEqual({ col: start.body[0].col, row: start.body[0].row + 1 });
    const after = states.find((s) => s.time === second[0] + LEARN_STEP_MS)!;
    expect(after.body[0]).toEqual(target);
    expect(after).toMatchObject({ phase: 'wait', collected: 1, learn: { wrong: 0 } });
    expect(after.body).toHaveLength(START_LENGTH + 1);
    // No wrong tile and no soft stop on any tick.
    for (const s of states) expect(s.learn!.wrong).toBe(0);
    expect(moments(RAIL_LEARN_LESSON).map((m) => m.cue)).not.toContain('stop');
    // The still shows the tile gathered.
    const still = states.find((s) => s.time === RAIL_LEARN_LESSON.still)!;
    expect(still.collected).toBe(1);
  });

  it('plays the same with any frames', () => {
    const a = watch(RAIL_LEARN_LESSON), b = watch(RAIL_LEARN_LESSON, (i) => (i % 3 ? 1 / 30 : 1 / 7));
    expect(a.round.state.body).toEqual(b.round.state.body);
    expect(a.cues).toEqual(b.cues);
  });
});
