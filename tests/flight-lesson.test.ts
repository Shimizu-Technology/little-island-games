/**
 * Issue #196: Fruit Bat Flight's "Show me" plays the real rules. The flying lesson is a served W1-1
 * round in which scripted taps take the Islander off, down to brush the soft leaves (no heart lost) and
 * up through two openings; Number Canopy's lesson answers two sums by a tap on the ring with the answer.
 * These tests replay the scripted taps through the bare rules (flight/engine.ts, flight/canopy.ts), so a
 * lesson that drew anything the rules didn't do, or told a different story, fails here.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerRing, canopyIn, canopyLevel } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { createFlight, flightReduce, flightStep, flightView, hearing, validFlight, type FlightCue, type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel, flightSeed } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { DT, TICKS_PER_SECOND } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import {
  CanopyLessonRound,
  FlightLessonRound,
  TAKE_OFF,
  TAP_GAP,
  canopyLesson,
  flightLesson,
  planFlightLesson,
  type FlightLessonScript,
} from '../src/arcade/games/fruit-bat-flight/play/lesson';
import { CANOPY_LESSON_LABEL, CANOPY_TEACHING, FLIGHT_LESSON_LABEL, FLIGHT_TEACHING } from '../src/arcade/games/fruit-bat-flight/play/lessonWords';

type Replay = { states: FlightState[]; cues: { tick: number; cue: FlightCue }[] };
/** The script's taps through the bare engine, one state per lesson tick (index = tick). */
function replay(script: FlightLessonScript): Replay {
  const level = flightLevel(script.level)!;
  let s = createFlight(level, flightSeed(level, script.entropy));
  const states = [s], cues: Replay['cues'] = [], heard: FlightCue[] = [];
  let next = 0;
  for (let tick = 0; tick < script.end; tick++) {
    heard.length = 0;
    s = hearing(heard, () => {
      let t = s;
      if (script.taps[next] === tick) {
        t = flightReduce(t, { type: 'tap' });
        next++;
      }
      return flightStep(t, { type: 'tick' }, DT);
    });
    for (const cue of heard) cues.push({ tick: tick + 1, cue });
    states.push(s);
  }
  expect(next, 'every scripted tap was made').toBe(script.taps.length);
  return { states, cues };
}

describe('the flying lesson', () => {
  const script = flightLesson();

  it('is a served W1-1 round: hover, take off, brush the leaves, lift through two openings, no heart lost', () => {
    expect(script.level).toBe('w1-1');
    const { states, cues } = replay(script);
    // Before the first tap the Islander hovers; the first tap takes off.
    expect(script.taps[0]).toBe(TAKE_OFF);
    expect(states[TAKE_OFF].phase).toBe('start');
    expect(states[TAKE_OFF + 1].phase).toBe('fly');
    expect(cues.find((c) => c.cue === 'lift')?.tick).toBe(TAKE_OFF + 1);
    // The leaves are soft: touched once on the way down, before the first opening, and nothing is lost.
    const leaves = cues.filter((c) => c.cue === 'leaves');
    expect(leaves.length).toBeGreaterThanOrEqual(1);
    expect(leaves[0].tick).toBe(script.leaves);
    expect(states[script.leaves].y).toBeLessThanOrEqual(0.031);
    const passes = cues.filter((c) => c.cue === 'pass');
    expect(passes.map((c) => c.tick)).toEqual(script.passes);
    expect(leaves[0].tick).toBeLessThan(passes[0].tick);
    // No tree touched, nothing hit or brushed, every heart kept, start to end.
    expect(cues.map((c) => c.cue)).not.toContain('bump');
    expect(cues.map((c) => c.cue)).not.toContain('brush');
    const last = states[states.length - 1];
    expect(last.lives.hit).toBe(0);
    expect(flightView(last).hearts).toBe(flightView(last).maxHearts);
    expect(last.passed).toBe(2);
    expect(last.trees.filter((t) => t.mark === 'hit' || t.mark === 'brushed')).toEqual([]);
    expect(last.phase).toBe('fly');
  });

  it('makes only moves a child could: taps at most four a second, and every state valid', () => {
    for (let i = 1; i < script.taps.length; i++) expect(script.taps[i] - script.taps[i - 1]).toBeGreaterThanOrEqual(TAP_GAP);
    const { states } = replay(script);
    for (const s of states) expect(validFlight(s)).toBe(true);
    // A few seconds, not a level: under ten.
    expect(script.end / TICKS_PER_SECOND).toBeLessThan(10);
  });

  it('draws exactly what the engine does with the taps, however the frames cut time', () => {
    const { states } = replay(script);
    for (const frame of [1 / 60, 1 / 30, 1 / 144]) {
      const round = new FlightLessonRound(script);
      let checked = 0;
      while (!round.done) {
        round.advance(frame);
        const want = flightView(states[round.tick]), got = round.view();
        expect([got.phase, got.x, got.y, got.vy, got.passed, got.hearts]).toEqual([want.phase, want.x, want.y, want.vy, want.passed, want.hearts]);
        checked++;
      }
      expect(checked).toBeGreaterThan(60);
      expect(round.tapped).toBe(script.taps.length);
      expect(round.tick).toBe(script.end);
    }
  });

  it('hands the scene its leaf touch, as a frame of the board would', () => {
    const round = new FlightLessonRound(script);
    const seen: string[] = [];
    while (!round.done) {
      round.advance(1 / 60);
      for (const m of round.take()) seen.push(m.cue);
    }
    expect(seen).toContain('lift');
    expect(seen).toContain('leaves');
    expect(seen.filter((c) => c === 'pass')).toHaveLength(2);
  });

  it('holds on every seed the level serves, so a new course still tells the story', () => {
    const level = flightLevel('w1-1')!;
    expect(level.seeds.length).toBeGreaterThan(0);
    for (let entropy = 0; entropy < level.seeds.length; entropy++) {
      const planned = planFlightLesson('w1-1', entropy);
      expect(planned, `seed ${level.seeds[entropy]}`).not.toBeNull();
      const { states } = replay(planned!);
      expect(states[states.length - 1].passed).toBe(2);
      expect(states[states.length - 1].lives.hit).toBe(0);
    }
  });

  it('the Reduce Motion still shows the glider in the first opening', () => {
    const { states } = replay(script);
    const at = flightView(states[script.still]), first = at.trees.find((t) => t.index === 0)!;
    expect(at.x).toBeGreaterThanOrEqual(first.x);
    expect(Math.abs(at.y - first.mid)).toBeLessThan(first.open / 2);
    expect(script.still).toBeLessThan(script.passes[0]);
  });
});

describe("Number Canopy's lesson", () => {
  const script = canopyLesson();

  it('answers two sums by a tap on the ring with the answer, through the real rules', () => {
    const level = canopyLevel(script.level)!;
    const rules = canopyIn(level, script.seed);
    let s = rules.create(false);
    const rights: number[] = [];
    let next = 0;
    for (let tick = 0; tick < script.end; tick++) {
      const tap = script.taps[next];
      if (tap && tap[0] === tick) {
        const v = rules.view(s);
        // Each tap is made while the glider waits in front of the rings, on the ring with the answer.
        expect(v.phase).toBe('hover');
        expect(tap[1]).toBe(answerRing(v.question));
        s = rules.reduce(s, { type: 'ring', ring: tap[1] });
        next++;
      }
      const score = s.score;
      s = rules.step(s, { type: 'tick' }, DT);
      if (s.score > score) rights.push(tick + 1);
    }
    expect(rights).toEqual(script.rights);
    expect(next).toBe(2);
    expect(script.taps).toHaveLength(2);
    expect(s.score).toBe(2);
    expect(s.wrong).toBe(0);
    expect(rules.validate(s)).toBe(true);
  });

  it('draws exactly what the rules do with the taps', () => {
    const level = canopyLevel(script.level)!;
    const rules = canopyIn(level, script.seed);
    const states = [rules.create(false)];
    let next = 0;
    for (let tick = 0; tick < script.end; tick++) {
      let s = states[tick];
      const tap = script.taps[next];
      if (tap && tap[0] === tick) {
        s = rules.reduce(s, { type: 'ring', ring: tap[1] });
        next++;
      }
      states.push(rules.step(s, { type: 'tick' }, DT));
    }
    const round = new CanopyLessonRound(script);
    while (!round.done) {
      round.advance(1 / 60);
      const want = rules.view(states[round.tick]), got = round.view();
      expect([got.phase, got.x, got.y, got.chosen, got.score, got.index]).toEqual([want.phase, want.x, want.y, want.chosen, want.score, want.index]);
    }
    expect(round.tapped).toBe(2);
  });

  it('the Reduce Motion still shows the glider waiting by its chosen ring', () => {
    const round = new CanopyLessonRound(script);
    round.seek(script.still);
    const v = round.view();
    expect(v.chosen).toBe(answerRing(v.question));
    expect(['move', 'wait']).toContain(v.phase);
  });
});

describe('the words under the lessons and the new intros', () => {
  const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
  const lines = [FLIGHT_TEACHING, CANOPY_TEACHING, FLIGHT_LESSON_LABEL, CANOPY_LESSON_LABEL, speech['arcade-flight3d-intro'], speech['arcade-flight3d-math']];

  it('never say flap, wings, the bat as the player, or one heart in free play', () => {
    for (const line of lines) {
      expect(line, 'present').toBeTruthy();
      expect(line).not.toMatch(/flap|\bwings?\b|\bbats?\b|one heart|free play/i);
    }
  });

  it('say what the lessons show, in short words', () => {
    // Flying: a tap lifts the glider, the leaves are soft, taps rise through the openings.
    expect(FLIGHT_TEACHING).toMatch(/tap/i);
    expect(FLIGHT_TEACHING).toMatch(/lift/i);
    expect(FLIGHT_TEACHING).toMatch(/leaves are soft/i);
    expect(FLIGHT_TEACHING).toMatch(/opening/i);
    expect(FLIGHT_LESSON_LABEL).toMatch(/Islander/);
    expect(FLIGHT_LESSON_LABEL).toMatch(/no heart is lost/);
    expect(FLIGHT_LESSON_LABEL).toMatch(/two|another/);
    // Number Canopy: the glider waits; a tap on the answer ring flies through.
    expect(CANOPY_TEACHING).toMatch(/ring with the answer/i);
    expect(CANOPY_TEACHING).toMatch(/fly through/i);
    expect(CANOPY_LESSON_LABEL).toMatch(/ring with the answer/i);
    // The intros: the glider, the soft sky, the rings.
    expect(speech['arcade-flight3d-intro']).toMatch(/glider/);
    expect(speech['arcade-flight3d-intro']).toMatch(/sky/);
    expect(speech['arcade-flight3d-intro']).toMatch(/soft/);
    expect(speech['arcade-flight3d-math']).toMatch(/rings?/);
    for (const key of ['arcade-flight3d-intro', 'arcade-flight3d-math']) {
      for (const sentence of speech[key].split(/(?<=[.!?])\s+/)) expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
    }
  });
});
