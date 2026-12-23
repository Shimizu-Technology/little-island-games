/**
 * BB1.21 (issue #289): Counting Coast on the 3D beach (spec-beach-ball: "Counting Coast (the learning world)",
 * user story 26 and Testing Decisions item 14). Every match here is the real engine run by the board's own match
 * (play/run.ts), with the scoreboard, pops, chimes and screen reader lines read from what it publishes. Covers
 * the eight calm levels, the running totals up to 10 and 25, the exact VoiceOver lines, the result line and
 * Helper. All names are made up.
 */
import { describe, expect, it } from 'vitest';
import { beachLevel } from '../src/arcade/games/beach-ball/play/levels';
import { bibiSpeed, reactionTicks } from '../src/arcade/games/beach-ball/play/bibi';
import { BREATH_TICKS, SERVE_WAIT_TICKS, TICK } from '../src/arcade/games/beach-ball/play/constants';
import type { Mode } from '../src/arcade/games/beach-ball/play/controls';
import { beachPlayStep, createBeachPlay, paddleWidth, type Ball, type BeachPlayResult, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { beachFraming, rectsOverlap } from '../src/arcade/games/beach-ball/play/framing';
import { countLabel, countWords, popWords, scoreLabel } from '../src/arcade/games/beach-ball/play/hudWords';
import { BeachRun, type BeachRunOptions } from '../src/arcade/games/beach-ball/play/run';
import { ballAt } from '../src/arcade/games/beach-ball/play/shape';
import { beachClips, RISING } from '../src/arcade/games/beach-ball/play/sounds';
import { MATCH_POINT, pointWords, spokenNames } from '../src/arcade/games/beach-ball/play/voice';
import type { LevelId } from '../src/arcade/types';

const FRAME = 1 / 60;
const NAMES = ['Wren Atoll', 'Juno Reef'] as const;
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8].map(k => ({ id: `learn-${k}` as LevelId, k, step: k <= 4 ? 2 : 5, by: k <= 4 ? 'twos' : 'fives' }));

function make(level: LevelId | 'endless', mode: Mode = 'solo', o: Partial<BeachRunOptions> = {}) {
  const run = new BeachRun({ level, seed: 7, helper: false, mode, strength: 'gentle', opening: 0, names: spokenNames(mode, mode === 'solo' ? [NAMES[0], 'Bibi'] : NAMES), ...o });
  const said: string[] = [], dones: BeachPlayResult[] = [];
  const framing = beachFraming(390, 763, { top: 0, bottom: 0 }, mode);
  run.configure({ active: true, helper: o.helper ?? false, framing, onHud: () => {}, onEnd: () => {}, onDone: r => dones.push(r), onSay: w => said.push(w) });
  run.step(FRAME);
  return { run, said, dones, framing };
}
/** A live ball one tick from the goal at the far end of `scorer`'s court. */
const goalBall = (scorer: 0 | 1): Ball => ballAt(180, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
/** Has `scorer` win the next point, and returns the clips that frame plays. */
function point({ run }: ReturnType<typeof make>, scorer: 0 | 1): number[] {
  run.state = { ...run.state, balls: [goalBall(scorer)] };
  const before = run.state;
  run.step(FRAME);
  return beachClips(before, run.state, run.heard);
}
const frames = (run: BeachRun, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(FRAME);
};

describe('the eight levels', () => {
  it('count every point by their own step to 10 or 25, with the pop, the rising chime and the line for each', () => {
    for (const { id, k, step, by } of LEVELS) for (const mode of ['solo', 'together'] as const) {
      const m = make(id, mode), tag = `${id} ${mode}`;
      expect(beachLevel(id).name, tag).toBe(k <= 4 ? 'Two by two' : 'High fives');
      expect(m.said, tag).toEqual([mode === 'solo'
        ? `Solo match. Wren Atoll against Bibi, Gentle. First to ${step * 5} points, counting by ${by}.`
        : `Two-player match. Wren Atoll against Juno Reef. First to ${step * 5} points, counting by ${by}.`]);
      expect(m.run.currentHud.drawn, tag).toMatchObject({ points: [0, 0], countBy: step });
      // The opening serve is the level's own exact speed, on one ball.
      expect(m.run.state.balls.map(b => b.serve), tag).toEqual([210 + (k - 1) * 3]);
      const totals: number[] = [];
      for (let n = 1; n <= 5; n++) {
        const clips = point(m, 0), drawn = m.run.currentHud.drawn;
        totals.push(drawn.points[0]);
        expect(drawn.points[1], tag).toBe(0);
        expect(clips[0], `${tag} point ${n}`).toBe(RISING + n - 1);
        const line = `Wren Atoll scores! ${step * n} to 0. Count by ${by}: ${step * n}.`;
        // Every point pops, the winning one included.
        expect(drawn.pops.map(p => [popWords(p.value), p.scorer]), `${tag} point ${n}`).toEqual([[`+${step}`, 0]]);
        if (n < 5) {
          expect(m.said.at(-1), tag).toBe(line);
          // One ball on an open, still beach, and a calm ramp that never passes 1.1 times the first serve.
          const s = m.run.state;
          expect([s.balls.length, s.balls[0].spin, s.tideClock], tag).toEqual([1, 0, 0]);
          expect(s.balls[0].serve, tag).toBeCloseTo((210 + (k - 1) * 3) * (1 + (0.1 * n) / 7), 9);
          frames(m.run, BREATH_TICKS * TICK + FRAME);
        } else expect(m.said.at(-1), tag).toBe(`${line} Wren Atoll wins the match, ${step * 5} to 0! ${mode === 'solo' ? 'What a splash!' : 'Great match!'}`);
      }
      expect(totals, tag).toEqual(step === 2 ? [2, 4, 6, 8, 10] : [5, 10, 15, 20, 25]);
      expect(m.said.filter(w => w === MATCH_POINT), tag).toHaveLength(1);
      frames(m.run, 2);
      expect(m.dones, tag).toEqual([expect.objectContaining({ cleared: true, stars: 3, detail: `${step * 5} : 0 · best rally 0` })]);
    }
  });

  it('say both sides as the scoreboard shows them, with the scorer\'s own total, and the result the same way', () => {
    const twos = make('learn-2'), fives = make('learn-7', 'together');
    const order = [0, 1, 0, 0, 1, 0, 0] as const;
    for (const m of [twos, fives]) for (const scorer of order) {
      point(m, scorer);
      if (m.run.state.phase === 'play') frames(m.run, BREATH_TICKS * TICK + FRAME);
    }
    expect(twos.said).toEqual([
      'Solo match. Wren Atoll against Bibi, Gentle. First to 10 points, counting by twos.',
      'Wren Atoll scores! 2 to 0. Count by twos: 2.',
      'Bibi scores! 2 to 2. Count by twos: 2.',
      'Wren Atoll scores! 4 to 2. Count by twos: 4.',
      'Wren Atoll scores! 6 to 2. Count by twos: 6.',
      'Bibi scores! 6 to 4. Count by twos: 4.',
      'Wren Atoll scores! 8 to 4. Count by twos: 8.',
      'Match point!',
      'Wren Atoll scores! 10 to 4. Count by twos: 10. Wren Atoll wins the match, 10 to 4! What a splash!',
    ]);
    expect(fives.said).toEqual([
      'Two-player match. Wren Atoll against Juno Reef. First to 25 points, counting by fives.',
      'Wren Atoll scores! 5 to 0. Count by fives: 5.',
      'Juno Reef scores! 5 to 5. Count by fives: 5.',
      'Wren Atoll scores! 10 to 5. Count by fives: 10.',
      'Wren Atoll scores! 15 to 5. Count by fives: 15.',
      'Juno Reef scores! 15 to 10. Count by fives: 10.',
      'Wren Atoll scores! 20 to 10. Count by fives: 20.',
      'Match point!',
      'Wren Atoll scores! 25 to 10. Count by fives: 25. Wren Atoll wins the match, 25 to 10! Great match!',
    ]);
    for (const m of [twos, fives]) frames(m.run, 2);
    expect([twos.dones[0].detail, fives.dones[0].detail]).toEqual(['10 : 4 · best rally 0', '25 : 10 · best rally 0']);
  });

  it('plays a real match with no fixture from the first serve to the result, counting every point it wins or loses', () => {
    const m = make('learn-5');
    m.run.touchDown(1, 180, 520);
    let hits = 0;
    for (let f = 0; f < 60 * 600 && !m.dones.length; f++) {
      // A finger follows the ball on its way down, held off centre so the return goes out at an angle.
      const b = m.run.state.balls[0];
      if (b.wait === 0 && b.vy > 0) m.run.touchMove(1, b.x + 26, 520);
      m.run.step(FRAME);
      hits = m.run.state.hits;
      const s = m.run.state, drawn = m.run.currentHud.drawn;
      if (drawn.points[0] !== s.points[0] * 5 || drawn.points[1] !== s.points[1] * 5) throw new Error(`frame ${f}: the scoreboard says ${drawn.points}`);
      for (const p of drawn.pops) if (p.value !== 5 || rectsOverlap(p.place, m.framing.hud.count)) throw new Error(`frame ${f}: a wrong pop`);
    }
    expect(m.dones).toHaveLength(1);
    expect(hits).toBeGreaterThan(5);
    const { points, ballRally } = m.run.state;
    expect(Math.max(...points)).toBe(5);
    expect(m.dones[0].detail).toBe(`${points[0] * 5} : ${points[1] * 5} · best rally ${ballRally}`);
    expect(m.said.filter(w => w.includes('scores!'))).toHaveLength(points[0] + points[1]);
  });

  it('shows the winning pop for its own 0.85 s at the end the ball left through, clear of the banners, and in no other world', () => {
    for (const mode of ['solo', 'together'] as const) for (const scorer of [0, 1] as const) {
      const m = make('learn-5', mode);
      m.run.state = { ...m.run.state, points: scorer === 0 ? [4, 2] : [2, 4] };
      point(m, scorer);
      expect(m.run.state.phase).toBe('celebrate');
      let shown = 0;
      for (; m.run.currentHud.drawn.pops.length && shown < 200; shown++) {
        const { pops: [pop], banner } = m.run.currentHud.drawn, middle = m.framing.court.y + m.framing.court.height / 2;
        expect([pop.value, pop.scorer, pop.place.y < middle]).toEqual([5, scorer, scorer === 0]);
        for (const b of banner!.places) expect(rectsOverlap(b, pop.place)).toBe(false);
        m.run.step(FRAME);
      }
      expect(Math.abs(shown * FRAME - 0.85)).toBeLessThan(2 * FRAME);
      expect(m.run.state.phase).toBe('celebrate');
    }
    const w1 = make('w1-1');
    w1.run.state = { ...w1.run.state, points: [4, 2] };
    point(w1, 0);
    expect(w1.run.currentHud.drawn.banner).not.toBeNull();
    expect(w1.run.currentHud.drawn.pops).toEqual([]);
  });

  it('leaves every other court counting by ones, with no subtitle and its lines as they were', () => {
    for (const level of ['w1-1', 'w6-8', 'endless'] as const) expect(make(level).run.currentHud.drawn.countBy, level).toBe(1);
    expect(pointWords(0, NAMES, [3, 4])).toBe('Wren Atoll scores! 3 to 4');
    expect([countWords(1), countWords(2), countWords(5)]).toEqual([null, 'Count +2', 'Count +5']);
    expect([countLabel(2), countLabel(5), scoreLabel('Wren Atoll', 25)]).toEqual(['Count by 2.', 'Count by 5.', 'Wren Atoll has 25 points.']);
  });
});

describe('Helper on Counting Coast', () => {
  it('widens Seat 0 to 116 u and leaves Bibi at 86 u, serves at 0.84 times the speed, and keeps the points and the stars', () => {
    for (const { id, k, step } of LEVELS) {
      const off = createBeachPlay(id, 7, false, 'solo', 'gentle', 0), on = createBeachPlay(id, 7, true, 'solo', 'gentle', 0);
      expect([paddleWidth(off, 0), paddleWidth(off, 1), paddleWidth(on, 0), paddleWidth(on, 1)], id).toEqual([86, 86, 116, 86]);
      expect(on.balls[0].serve, id).toBeCloseTo((210 + (k - 1) * 3) * 0.84, 9);
      const details = [false, true].map(helper => {
        const m = make(id, 'solo', { helper });
        for (const scorer of [1, 0, 0, 0, 0, 0] as const) {
          point(m, scorer);
          if (m.run.state.phase === 'play') frames(m.run, BREATH_TICKS * TICK + FRAME);
        }
        frames(m.run, 2);
        return m.dones[0];
      });
      expect(details.map(d => [d.stars, d.detail, d.helped]), id).toEqual([[2, `${step * 5} : ${step} · best rally 0`, false], [2, `${step * 5} : ${step} · best rally 0`, true]]);
    }
    // The card's own star goals count the same way the scoreboard and a screen reader do.
    expect([beachLevel('learn-1').goals![0], beachLevel('learn-5').goals![0]]).toEqual(['First to 10 points · count by 2s', 'First to 25 points · count by 5s']);
  });

  it('softens Bibi: she sees the same ball later and moves to it more slowly', () => {
    /** Bibi's wait in ticks before she first moves, and her fastest step in u/s, as a ball comes up to one side. */
    const watch = (helper: boolean) => {
      let s: BeachPlayState = { ...createBeachPlay('learn-1', 7, helper, 'solo', 'gentle', 0), balls: [ballAt(300, 320, 0, -150, 0, 210, 0, null)] };
      let first = 0, fastest = 0;
      for (let t = 1; t < SERVE_WAIT_TICKS * 2; t++) {
        const x = s.paddles[1].x, seen = s.bibi.tracked !== null;
        s = beachPlayStep(s, { type: 'tick' }, TICK);
        const moved = Math.abs(s.paddles[1].x - x);
        if (seen && moved === 0 && fastest === 0) first++;
        fastest = Math.max(fastest, moved / TICK);
      }
      return { first, fastest };
    };
    const off = watch(false), on = watch(true);
    expect(off.fastest).toBeCloseTo(bibiSpeed('gentle', false), 6);
    expect(on.fastest).toBeCloseTo(bibiSpeed('gentle', true), 6);
    expect(on.fastest).toBeLessThan(off.fastest);
    expect(on.first).toBeGreaterThan(off.first);
    for (const strength of ['gentle', 'steady', 'zippy'] as const) expect(reactionTicks(strength, true, false), strength).toBeGreaterThan(reactionTicks(strength, false, false));
  });
});
