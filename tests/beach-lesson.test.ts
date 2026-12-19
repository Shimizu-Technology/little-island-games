/**
 * BB1.23 (issue #291) adds Counting Coast's four lessons: on learn-1 each splash counts 2 on the board's own HUD, and
 * on learn-5 each counts 5.
 *
 * BB1.17 (issue #285): Beach Ball's 3D "Show me" lessons are rounds of the real game (spec-beach-ball: "Real-engine
 * Show me lesson"). Each is a real World 1 match from a fixed seed, moved by `beachPlayStep` and played only by
 * scripted touches in the rules' own input shapes. These tests prove what each lesson shows: solo, the child's
 * paddle slides in front of the ball, a flicked return flies off at an angle past Bibi's paddle for a point, and
 * the ball comes back on its shrinking drop-in serve; with two players, both ends rally the ball back and forth.
 * They also prove the lesson is the engine's own match: a plain replay of the same inputs gives the same state on
 * every tick, however the frames cut the time.
 */
import { describe, expect, it } from 'vitest';
import { beachFraming } from '../src/arcade/games/beach-ball/play/framing';
import { drawnHud } from '../src/arcade/games/beach-ball/play/hudView';
import { courtFor } from '../src/arcade/games/beach-ball/play/court';
import { breathView } from '../src/arcade/games/beach-ball/play/breath';
import { MAX_SIN, PADDLE_W, PADDLE_Y, R, SERVE_WAIT_TICKS, SEAT_LINE, TICKS_PER_SECOND } from '../src/arcade/games/beach-ball/play/constants';
import {
  beachPlayStep,
  createBeachPlay,
  validBeachPlay,
  type BeachEvent,
  type BeachPlayState,
} from '../src/arcade/games/beach-ball/play/engine';
import {
  BeachLessonRound,
  COUNT_LESSON,
  COUNT_TOGETHER_LESSON,
  FIVES_LESSON,
  FIVES_TOGETHER_LESSON,
  LESSON_FINGER,
  lessonFor,
  SOLO_FLICK_FROM,
  SOLO_FLICK_TO,
  SOLO_LESSON,
  SOLO_PRESS,
  SOLO_WAIT_X,
  THUMB_Y,
  TOGETHER_LESSON,
  type BeachLessonScript,
} from '../src/arcade/games/beach-ball/play/lesson';

const FRAME = 1 / 60;
const seconds = (tick: number) => tick / TICKS_PER_SECOND;

/** Plays a whole lesson in frames of `dt`, keeping every state and every cue with the tick it was heard on. */
function playLesson(script: BeachLessonScript, dt: number | (() => number) = FRAME) {
  const round = new BeachLessonRound(script);
  const states: BeachPlayState[] = [round.state];
  const heard: (BeachEvent & { tick: number })[] = [];
  for (let i = 0; i < 100_000 && !round.done; i++) {
    round.advance(typeof dt === 'number' ? dt : dt());
    for (const e of round.heard) heard.push({ ...e, tick: round.tick });
    states.push(round.state);
  }
  return { round, states, heard };
}

/** The same match played by hand, a tick at a time, straight through the engine with the script's inputs. */
function replay(script: BeachLessonScript) {
  let s = createBeachPlay(script.level, script.seed, false, script.mode, 'gentle', 0), next = 0;
  const byTick = new Map<number, BeachPlayState>();
  const apply = () => {
    while (next < script.inputs.length && script.inputs[next][0] <= s.tick) s = beachPlayStep(s, script.inputs[next++][1], 0);
  };
  apply();
  byTick.set(s.tick, s);
  while (s.tick < script.end) {
    s = beachPlayStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    apply();
    byTick.set(s.tick, s);
  }
  return byTick;
}

const ALL_LESSONS = [SOLO_LESSON, TOGETHER_LESSON, COUNT_LESSON, COUNT_TOGETHER_LESSON, FIVES_LESSON, FIVES_TOGETHER_LESSON];
const named = (script: BeachLessonScript) => `${script.level} ${script.mode}`;

describe('the lessons are real matches', () => {
  it("are World 1's two, and Counting Coast's two by twos and two by fives, each the one its sheet shows", () => {
    expect(ALL_LESSONS.map(named)).toEqual(['w1-1 solo', 'w1-1 together', 'learn-1 solo', 'learn-1 together', 'learn-5 solo', 'learn-5 together']);
    expect(([1, 2, 5] as const).flatMap(countBy => [lessonFor(countBy, false), lessonFor(countBy, true)])).toEqual(ALL_LESSONS);
  });

  it('count each point as their own level does', () => {
    for (const countBy of [1, 2, 5] as const) for (const mode of ['solo', 'together'] as const) {
      const script = lessonFor(countBy, mode === 'together');
      expect(script.mode).toBe(mode);
      expect(courtFor(script.level, mode).countBy).toBe(countBy);
    }
  });

  for (const script of ALL_LESSONS) {
    it(`${named(script)}: a match at Gentle strength, played only by touches, never a scripted Bibi`, () => {
      const kinds = new Set(script.inputs.map(([, input]) => input.type));
      expect([...kinds].every(k => k === 'down' || k === 'move' || k === 'up')).toBe(true);
      // The inputs come in tick order, each from one of the lesson's own thumbs, on that thumb's own end.
      for (let i = 1; i < script.inputs.length; i++) expect(script.inputs[i][0]).toBeGreaterThanOrEqual(script.inputs[i - 1][0]);
      for (const [, input] of script.inputs) {
        if (input.type === 'down') expect(input.y).toBe(THUMB_Y[LESSON_FINGER.indexOf(input.id)]);
        expect(LESSON_FINGER).toContain((input as { id: number }).id);
      }
      const { states } = playLesson(script);
      expect(states[0]).toEqual(createBeachPlay(script.level, script.seed, false, script.mode, 'gentle', 0));
      // Every moment is a state the validator accepts as one a real match can reach, and Bibi always moves herself.
      for (const s of states) {
        expect(validBeachPlay(s)).toBe(true);
        expect(s.bibi.scripted).toBe(false);
        expect(s.phase).toBe('play');
        expect(s.hold).toBe('none');
      }
    });

    it(`${named(script)}: every frame's state is the engine's own, tick for tick, however the frames cut the time`, () => {
      const truth = replay(script);
      let seed = 7;
      const jittery = () => { seed = (seed * 48271) % 2147483647; return (4 + (seed % 40)) / 1000; };
      for (const dt of [FRAME, 1 / 30, 1 / 120, 0.05, jittery]) {
        const { states, round } = playLesson(script, dt);
        expect(round.tick).toBe(script.end);
        for (const s of states) expect(s, `tick ${s.tick}`).toEqual(truth.get(s.tick));
      }
    });
  }
});

describe('the solo lesson', () => {
  const { states, heard } = playLesson(SOLO_LESSON);
  const at = (tick: number) => states.find(s => s.tick >= tick)!;
  const before = (tick: number) => states.findLast(s => s.tick < tick)!;
  const hits = heard.filter(e => e.cue === 'paddle');
  const points = heard.filter(e => e.cue === 'point');

  it('opens on the drop-in ring, shrinking onto the serve spot, then serves the ball down to the child', () => {
    const rings = states.filter(s => s.tick < SERVE_WAIT_TICKS).map(s => breathView(s, 0).ring);
    expect(rings[0]).toBeCloseTo(3);
    for (let i = 1; i < rings.length; i++) expect(rings[i]!).toBeLessThanOrEqual(rings[i - 1]!);
    const served = at(SERVE_WAIT_TICKS + 1).balls[0];
    expect(served.wait).toBe(0);
    expect(served.vy).toBeGreaterThan(0);
  });

  it("slides the child's paddle across the sand in front of the ball before it arrives", () => {
    expect(at(SOLO_PRESS - 1).paddles[0].x).toBe(180);
    expect(at(SOLO_PRESS).paddles[0].finger).toEqual({ id: LESSON_FINGER[0], x: 180 });
    const waiting = at(SOLO_FLICK_FROM - 1).paddles[0];
    expect(waiting.x).toBeCloseTo(SOLO_WAIT_X, 5);
    // The paddle slid more than a paddle's width, toward where the ball comes down.
    expect(180 - waiting.x).toBeGreaterThan(PADDLE_W);
    expect(Math.abs(waiting.x - hits[0].x)).toBeLessThan(PADDLE_W);
  });

  it("flicks the return: the paddle is still sliding as it hits, so the ball flies off at an angle and faster", () => {
    expect(hits).toHaveLength(1);
    const hit = hits[0], was = before(hit.tick), after = at(hit.tick);
    expect(hit.seat).toBe(0);
    expect(hit.flick).toBe(true);
    expect(hit.tick).toBeGreaterThan(SOLO_FLICK_FROM);
    expect(hit.tick).toBeLessThan(SOLO_FLICK_TO);
    expect(was.paddles[0].pvx).toBeGreaterThan(300);
    const ball = after.balls[0], speed = Math.hypot(ball.vx, ball.vy), incoming = Math.hypot(was.balls[0].vx, was.balls[0].vy);
    expect(ball.vy).toBeLessThan(0);
    expect(ball.vx).toBeGreaterThan(90);
    // Well over a third of the ball's speed goes sideways, and it leaves faster than it came.
    expect(ball.vx / speed).toBeGreaterThan(MAX_SIN * 0.45);
    expect(speed).toBeGreaterThan(incoming * 1.1);
  });

  it('turns the ball more, and sends it faster, than the same paddle held still where the flick met the ball', () => {
    // The same lesson with the paddle slid to where the flick met the ball and held still there before it arrives.
    const met = at(hits[0].tick).paddles[0].x;
    const still: BeachLessonScript = {
      ...SOLO_LESSON,
      inputs: SOLO_LESSON.inputs.filter(([tick]) => tick < SOLO_FLICK_FROM - 100).concat([[SOLO_FLICK_FROM - 100, { type: 'move', id: LESSON_FINGER[0], x: met, y: THUMB_Y[0] }]]),
    };
    const block = playLesson(still);
    const blockHit = block.heard.find(e => e.cue === 'paddle')!;
    expect(blockHit.flick).toBe(false);
    const flicked = at(hits[0].tick).balls[0], held = block.states.find(s => s.tick >= blockHit.tick)!.balls[0];
    expect(Math.abs(flicked.vx)).toBeGreaterThan(Math.abs(held.vx) + 40);
    expect(Math.hypot(flicked.vx, flicked.vy)).toBeGreaterThan(Math.hypot(held.vx, held.vy) * 1.1);
  });

  it("gets past Bibi's paddle for the child's point: she never touches the ball", () => {
    expect(points).toHaveLength(1);
    const point = points[0], s = at(point.tick);
    expect(point.seat).toBe(0);
    expect(s.points).toEqual([1, 0]);
    expect(s.hits).toBe(1);
    expect(heard.some(e => e.cue === 'paddle' && e.seat === 1)).toBe(false);
    // The ball left her end well wide of her paddle, which was still on its way across.
    expect(Math.abs(point.x - at(point.tick - 1).paddles[1].x)).toBeGreaterThan(PADDLE_W / 2 + R + 40);
    expect(seconds(point.tick)).toBeCloseTo(3.72, 2);
  });

  it('brings the ball back on its shrinking drop-in ring, served toward Bibi, who conceded', () => {
    const point = points[0].tick;
    const rings = states.filter(s => s.tick > point).map(s => ({ tick: s.tick, ring: breathView(s, 0).ring }));
    const shown = rings.filter(r => r.ring !== null);
    expect(shown.length).toBeGreaterThan(40);
    expect(shown[0].ring!).toBeGreaterThan(2.9);
    for (let i = 1; i < shown.length; i++) expect(shown[i].ring!).toBeLessThan(shown[i - 1].ring!);
    expect(shown.at(-1)!.ring!).toBeLessThan(1.05);
    const last = states.at(-1)!;
    expect(last.balls[0].wait).toBe(0);
    expect(last.balls[0].vy).toBeLessThan(0);
    expect(last.balls[0].y).toBeLessThan(SEAT_LINE);
    expect(last.points).toEqual([1, 0]);
  });
});

describe('the two-player lesson', () => {
  const { states, heard } = playLesson(TOGETHER_LESSON);
  const hits = heard.filter(e => e.cue === 'paddle');

  it('rallies the ball back and forth between both ends, with no point scored', () => {
    expect(hits.map(h => h.seat)).toEqual([0, 1, 0]);
    expect(hits.map(h => Math.round(seconds(h.tick) * 100) / 100)).toEqual([1.72, 3.5, 5.3]);
    expect(heard.some(e => e.cue === 'point')).toBe(false);
    expect(states.at(-1)!.points).toEqual([0, 0]);
    expect(states.at(-1)!.balls[0].vy).toBeLessThan(0);
  });

  it("puts each player's thumb on their own end, and each slides that end's paddle in front of the ball", () => {
    const last = states.at(-1)!;
    expect(last.paddles[0].finger?.id).toBe(LESSON_FINGER[0]);
    expect(last.paddles[1].finger?.id).toBe(LESSON_FINGER[1]);
    expect(THUMB_Y[0]).toBeGreaterThan(PADDLE_Y[0]);
    expect(THUMB_Y[1]).toBeLessThan(PADDLE_Y[1]);
    for (const h of hits) {
      const s = states.find(x => x.tick >= h.tick)!;
      // Each end met the ball with its own paddle, moved there by its own thumb.
      expect(Math.abs(s.paddles[h.seat!].x - h.x)).toBeLessThan(PADDLE_W / 2 + R);
    }
    const startOf = (seat: 0 | 1) => states.find(s => s.paddles[seat].finger)!.paddles[seat].x;
    const at = (tick: number) => states.find(s => s.tick >= tick)!;
    expect(startOf(1) - at(hits[1].tick).paddles[1].x).toBeGreaterThan(PADDLE_W);
    expect(Math.abs(startOf(0) - at(hits[2].tick).paddles[0].x)).toBeGreaterThan(PADDLE_W);
  });
});

describe("Counting Coast's lessons", () => {
  // The HUD the board itself would draw for each moment, on a phone held upright.
  const hud = (s: BeachPlayState) => drawnHud(s, beachFraming(390, 763, { top: 0, bottom: 0 }, s.mode));

  // Each lesson is listed with what a splash counts and when its one splash comes, in seconds.
  const COUNTED = [
    [COUNT_LESSON, 2, 4.21],
    [COUNT_TOGETHER_LESSON, 2, 4.21],
    [FIVES_LESSON, 5, 3.96],
    [FIVES_TOGETHER_LESSON, 5, 3.96],
  ] as const;
  for (const [script, by, splash] of COUNTED) {
    const { states, heard } = playLesson(script);
    const hits = heard.filter(e => e.cue === 'paddle');
    const points = heard.filter(e => e.cue === 'point');
    const at = (tick: number) => states.find(s => s.tick >= tick)!;

    it(`${named(script)}: a flicked shot leaves at an angle and faster, and gets past the paddle at the far end`, () => {
      const hit = hits[0], was = states.findLast(s => s.tick < hit.tick)!.balls[0], ball = at(hit.tick).balls[0], speed = Math.hypot(ball.vx, ball.vy);
      expect([hit.seat, hit.flick]).toEqual([0, true]);
      expect(Math.abs(ball.vx) / speed).toBeGreaterThan(MAX_SIN * 0.4);
      expect(speed).toBeGreaterThan(Math.hypot(was.vx, was.vy) * 1.1);
      expect(points).toHaveLength(1);
      expect(points[0].seat).toBe(0);
      // Nobody touched the ball between the flick and the splash, and the far paddle was well short of it.
      expect(hits.filter(h => h.tick < points[0].tick)).toHaveLength(1);
      expect(Math.abs(points[0].x - at(points[0].tick).paddles[1].x)).toBeGreaterThan(PADDLE_W / 2 + R + 40);
      expect(seconds(points[0].tick)).toBeCloseTo(splash, 1);
    });

    it(`${named(script)}: that splash pops "+${by}" and takes the score from 0 to ${by}, counted by ${by} all along`, () => {
      const point = points[0].tick;
      for (const s of states) {
        const drawn = hud(s);
        expect(drawn.countBy).toBe(by);
        expect(drawn.points).toEqual(s.tick < point ? [0, 0] : [by, 0]);
      }
      const popped = states.filter(s => hud(s).pops.length > 0);
      expect(popped.length).toBeGreaterThan(40);
      expect(popped[0].tick - point).toBeLessThan(10);
      for (const s of popped) expect(hud(s).pops).toMatchObject([{ value: by, scorer: 0 }]);
    });

    it(`${named(script)}: the ball comes back on its shrinking drop-in ring, served toward the end that conceded`, () => {
      const shown = states.filter(s => s.tick > points[0].tick).map(s => breathView(s, 0).ring).filter(ring => ring !== null);
      expect(shown.length).toBeGreaterThan(40);
      for (let i = 1; i < shown.length; i++) expect(shown[i]).toBeLessThan(shown[i - 1]);
      const served = states.find(s => s.tick > points[0].tick && s.balls[0].wait === 0)!;
      expect(served.balls[0].vy).toBeLessThan(0);
    });

    it(`${named(script)}: the Reduce Motion still shows the "+${by}" in full, the score at ${by} and the thumbs down`, () => {
      const round = new BeachLessonRound(script);
      round.seek(script.still);
      const drawn = hud(round.state);
      expect(drawn.points).toEqual([by, 0]);
      expect(drawn.pops).toMatchObject([{ value: by, opacity: 1, scale: 1 }]);
      expect(round.thumb(0)).not.toBeNull();
      expect(round.thumb(1) !== null).toBe(script.mode === 'together');
    });
  }

  for (const [script, back] of [[COUNT_TOGETHER_LESSON, 7.03], [FIVES_TOGETHER_LESSON, 6.72]] as const) it(`${named(script)}: Player 2 reaches for the first shot, then sends the next ball back softly`, () => {
    const { states, heard } = playLesson(script);
    const hits = heard.filter(e => e.cue === 'paddle');
    expect(hits.map(h => [h.seat, h.flick])).toEqual([[0, true], [1, false]]);
    expect(seconds(hits[1].tick)).toBeCloseTo(back, 1);
    expect(states.at(-1)!.balls[0].vy).toBeGreaterThan(0);
    expect(states.at(-1)!.points).toEqual([1, 0]);
  });
});

describe('the Reduce Motion stills', () => {
  for (const script of ALL_LESSONS) {
    it(`${named(script)}: seeking the real round to its still gives the engine's own state at that tick`, () => {
      const truth = replay(script);
      const round = new BeachLessonRound(script);
      round.seek(script.still);
      expect(round.tick).toBe(script.still);
      expect(round.state).toEqual(truth.get(script.still));
      // Seeking never goes back, and never past the end.
      round.seek(0);
      expect(round.tick).toBe(script.still);
      round.seek(script.end + 500);
      expect(round.tick).toBe(script.end);
    });
  }

  it('solo: is the moment just after the flick, with the thumb down and the angled shot on its way up toward Bibi', () => {
    const round = new BeachLessonRound(SOLO_LESSON);
    round.seek(SOLO_LESSON.still);
    const s = round.state;
    expect(seconds(SOLO_LESSON.still)).toBeCloseTo(1.9, 5);
    expect(s.hits).toBe(1);
    expect(s.points).toEqual([0, 0]);
    expect(s.balls[0].vy).toBeLessThan(0);
    expect(s.balls[0].vx).toBeGreaterThan(90);
    expect(round.thumb(0)).not.toBeNull();
  });

  it("two players: is a mid-rally moment just after Player 2's return, with both thumbs down", () => {
    const round = new BeachLessonRound(TOGETHER_LESSON);
    round.seek(TOGETHER_LESSON.still);
    const s = round.state;
    expect(s.hits).toBe(2);
    expect(s.points).toEqual([0, 0]);
    expect(s.balls[0].vy).toBeGreaterThan(0);
    expect(s.balls[0].y).toBeLessThan(SEAT_LINE);
    expect(round.thumb(0)).not.toBeNull();
    expect(round.thumb(1)).not.toBeNull();
  });
});
