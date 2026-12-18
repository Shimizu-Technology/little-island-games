/**
 * p1.11 Every way to play (#176). VoiceOver hears what is ahead, the bell, hits, hearts and goals,
 * and "Check ahead" answers from the engine's own rules; every world, Endless and Number Lagoon are
 * finished by touch, the arrows, the keyboard and VoiceOver's actions; with Reduce Motion on an
 * iPad turned mid-run the Islander stays on screen; and nothing in a round reaches for the network.
 *
 * Set CROSSING_ACCESS_OUT to a folder to write the words of a W1-1 run and a Number Lagoon level.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import type { Direction } from '../src/arcade/games/grid/rules';
import { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { ArrowPresses, keyHop } from '../src/arcade/games/crab-crossing/play/keys';
import { SURFACE_ACTIONS, surfaceAction } from '../src/arcade/games/crab-crossing/play/touchSurface';
import { SWIPE_PX } from '../src/arcade/games/crab-crossing/play/gesture';
import { checkAhead, CrossingAnnouncer } from '../src/arcade/games/crab-crossing/play/voice';
import { HOP_AND_REACT, nextGoal, planCrossing } from '../src/arcade/games/crab-crossing/crossing/bot';
import { createCrossing, crossingReduce, crossingStep, crossingView, crossingWorld, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { countingLevels, crossingLevel, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { projectGridPoint } from '../src/arcade/games/crab-crossing/three/camera';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const OUT = process.env.CROSSING_ACCESS_OUT;
const TICK = { type: 'tick' } as const;
const FRAME_TICKS = 4;

/** Something happened to the Islander between `s` and `x`: a hit, a splash, or the end of the hearts. */
const harmed = (s: CrossingState, x: CrossingState) => x.lives.hit > s.lives.hit || x.impact !== s.impact || x.phase === 'ending' || x.phase === 'over';
/**
 * Replies to check ahead, as a child makes them: every 1/480 s of real time from 0 to 0.5 s, twice
 * as fine as the engine's ticks and the ticks check ahead itself tries, from the round's own
 * leftover time.
 */
const REPLY_TIMES = Array.from({ length: 241 }, (_, i) => i / 480);
/** Where a forward hop made `reply` seconds from `s` goes wrong: while standing, during the hop and the reaction time, or not at all. */
function forwardAt(s: CrossingState, reply: number): 'standing' | 'hop' | null {
  const at = reply ? crossingStep(s, TICK, reply) : s;
  if (harmed(s, at)) return 'standing';
  const started = crossingReduce(at, { type: 'hop', direction: 'up' }),
    after = crossingStep(started, TICK, ((at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND);
  return harmed(at, after) ? 'hop' : null;
}
/** What is wrong with check ahead's answer at `s`, by the engine: "Clear." into a hop hit at any reply time, or "Wait." where standing is hit within a second. */
function untrue(s: CrossingState): string | null {
  const answer = checkAhead(s);
  if (answer === 'clear') {
    const bad = REPLY_TIMES.find((r) => forwardAt(s, r));
    return bad === undefined ? null : `"Clear." but a reply at ${bad.toFixed(4)} s is hit ${forwardAt(s, bad) === 'standing' ? 'standing' : 'in the hop'}`;
  }
  if (answer === 'wait' && harmed(s, crossingStep(s, TICK, 1))) return '"Wait." but standing is hit within a second';
  return null;
}

type Said = { at: number; words: string };
function round(level: CrossingLevel | 'endless', entropy = 0, helper = false, bestRow: number | null = null) {
  const run = new CrossingRun(level, crossingSeed(level, entropy), helper, bestRow);
  const said: Said[] = [];
  run.configure({ active: true, helper, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onSay: (words) => said.push({ at: run.state.tick / TICKS_PER_SECOND, words }) });
  return { run, said };
}
/** Frames of 1/60 s up to `tick` exactly, so a hop made then starts on the tick the plan chose. */
function stepTo(run: CrossingRun, tick: number, each?: () => void) {
  while (run.state.tick < tick && (run.state.phase === 'play' || run.state.phase === 'ending')) {
    run.step(Math.min(FRAME_TICKS, tick - run.state.tick) / TICKS_PER_SECOND);
    each?.();
  }
}
const wait = (run: CrossingRun, seconds: number, each?: () => void) => stepTo(run, run.state.tick + Math.round(seconds * TICKS_PER_SECOND), each);

/** A way of asking for one hop, as a child does it. `n` counts the hops, so keys and touches vary. */
type Send = (run: CrossingRun, dir: Direction, n: number) => void;
const NOTHING_FOCUSED = { closest: () => null };
const SWIPE: Record<Exclude<Direction, 'up'>, [number, number]> = { left: [-SWIPE_PX - 6, 2], right: [SWIPE_PX + 6, -2], down: [1, SWIPE_PX + 6] };
const KEY_CODES: Record<Direction, readonly string[]> = { up: ['ArrowUp', 'KeyW', 'Space', 'Enter'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], down: ['ArrowDown', 'KeyS'] };
const ACTION: Record<Direction, string> = { up: 'activate', left: 'left', right: 'right', down: 'back' };
const CHANNELS: Record<'touch' | 'arrows' | 'keyboard' | 'VoiceOver', Send> = {
  touch: (run, dir, n) => {
    run.touchDown(n, 200, 500, n * 1000);
    if (dir !== 'up') run.touchMove(n, 200 + SWIPE[dir][0], 500 + SWIPE[dir][1], n * 1000 + 40);
    run.touchUp(n);
  },
  // An arrow hops on press-in; the click that follows a finger's press never hops again.
  arrows: (run, dir, n) => {
    const presses = new ArrowPresses();
    if (presses.pressIn(n * 1000)) run.hop(dir);
    if (presses.press({ nativeEvent: { type: 'click', detail: 1 } }, n * 1000 + 60)) run.hop(dir);
  },
  keyboard: (run, dir, n) => {
    const codes = KEY_CODES[dir],
      d = keyHop(codes[n % codes.length], NOTHING_FOCUSED);
    if (d) run.hop(d);
  },
  VoiceOver: (run, dir) => surfaceAction(ACTION[dir], { hop: (d) => run.hop(d), check: () => {} }),
};

/** Plays a crossing level to its end, or Endless to `rows` and Finish, as the proving bot plans it, asking for each hop through `send`. */
function cross(run: CrossingRun, send: Send, rows = Infinity, each?: () => void) {
  const world = crossingWorld(run.state),
    target = Math.min(world.finish, rows);
  let n = 0;
  wait(run, REACTION_TICKS / TICKS_PER_SECOND, each);
  while (run.state.phase === 'play' && run.state.furthest < target) {
    const plan = planCrossing(world, run.state, nextGoal(world, run.state.row, target));
    if (!plan) throw new Error(`no way on from row ${run.state.row}`);
    const hits = run.state.lives.hit;
    for (const [tick, dir] of plan) {
      stepTo(run, tick, each);
      send(run, dir, n++);
      stepTo(run, tick + HOP_AND_REACT, each);
      if (run.state.phase !== 'play' || run.state.lives.hit > hits) break;
    }
  }
  if (run.state.phase === 'play' && rows < Infinity) {
    run.finish();
    wait(run, 1 / 60, each);
  }
}
/** Number Lagoon: along the walkway to the next number, onto it, and on to the next walkway. `wrongAt` picks a wrong stone first on that stone row. */
function count(run: CrossingRun, send: Send, wrongAt = -1, each?: () => void) {
  let n = 0;
  const go = (dir: Direction, seconds = 0.4) => {
    send(run, dir, n++);
    wait(run, seconds, each);
  };
  const to = (col: number) => {
    for (let i = 0; i < 9 && Math.round(run.state.x) !== col; i++) go(col > run.state.x ? 'right' : 'left');
  };
  wait(run, 0.3, each);
  for (let k = 0; run.state.phase === 'play' && k < 40; k++) {
    const stones = crossingWorld(run.state).row(run.state.furthest + 1).stones!;
    if (k === wrongAt) {
      to(stones.find((z) => !z.correct)!.col);
      go('up', 0.8);
    }
    to(stones.find((z) => z.correct)!.col);
    go('up');
    if (run.state.phase === 'play') go('up');
  }
}

/** The first level of each world with trams, the first of the others, Endless and a counting level. */
const WORLD_LEVELS = ['w1-5', 'w2-1', 'w3-1', 'w4-1', 'w5-1', 'w6-1'] as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Check ahead', () => {
  it('answers from the engine: a hop on "clear" lands safely at every reply time, and on "wait" staying is safe', () => {
    const level = crossingLevel('w1-5')!;
    let clear = 0,
      waits = 0;
    for (const seed of level.seeds.slice(0, 2)) {
      let s = createCrossing(level, seed, false);
      // Stand on each square the bot reaches, and ask every 0.1 s.
      const world = crossingWorld(s);
      for (let leg = 0; leg < 6 && s.phase === 'play'; leg++) {
        for (let q = 0; q < 30; q++) {
          const answer = checkAhead(s);
          if (answer === 'clear') {
            clear++;
            // Standing until the reply and the hop that follows are both safe, at every reply time.
            for (const reply of REPLY_TIMES) expect(forwardAt(s, reply), `row ${s.row} t ${s.tick} reply ${reply}`).toBeNull();
          } else if (answer === 'wait') {
            waits++;
            expect(harmed(s, crossingStep(s, TICK, 1)), `row ${s.row} t ${s.tick}: safe to wait`).toBe(false);
          }
          const next = crossingStep(s, TICK, 0.1);
          if (next.lives.hit > s.lives.hit || next.impact !== s.impact) break;
          s = next;
        }
        const plan = planCrossing(world, s, nextGoal(world, s.row, world.finish));
        if (!plan) break;
        for (const [tick, dir] of plan) {
          s = crossingStep(s, TICK, Math.max(0, tick - s.tick) / TICKS_PER_SECOND);
          s = crossingStep(crossingReduce(s, { type: 'hop', direction: dir }), TICK, HOP_AND_REACT / TICKS_PER_SECOND);
        }
      }
    }
    expect(clear).toBeGreaterThan(20);
    expect(waits).toBeGreaterThan(20);
  });

  it('says what is in the way when something stands straight ahead, and never moves the Islander', () => {
    for (const level of WORLD_LEVELS.map((id) => crossingLevel(id)!)) {
      const s0 = createCrossing(level, level.seeds[0], false);
      const world = crossingWorld(s0);
      for (let row = 0; row < 40; row++) {
        const r = world.row(row);
        const ahead = world.row(row + 1);
        if (r.kind !== 'rest' || ahead.kind !== 'rest' || !ahead.blockers.length) continue;
        const col = ahead.blockers[0].col;
        if (r.solid & (1 << col)) continue;
        const s: CrossingState = { ...s0, row, x: col, furthest: row, lastRest: row };
        const run = new CrossingRun(level, s0.seed, false);
        run.state = s;
        run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
        expect(checkAhead(s)).toBe('blocked');
        expect(run.checkAhead()).toMatch(/^(A palm|A hibiscus bush|A rock) is in the way\. Hop (left|right|left or right)\.$/);
        expect(run.state).toBe(s);
        return;
      }
    }
    throw new Error('no blocker straight ahead of a rest strip');
  });

  it('in Number Lagoon reads the number straight ahead and never tells a right stone from a wrong one without Helper', () => {
    for (const level of countingLevels) {
      const { run } = round(level, 3);
      const stones = crossingWorld(run.state).row(1).stones!;
      const words = new Map<string, boolean>();
      for (let col = 0; col < 9; col++) {
        run.state = { ...run.state, x: col };
        const stone = stones.find((z) => z.col === col);
        const said = run.checkAhead();
        if (stone) {
          expect(said, `${level.id} col ${col}`).toBe(`Straight ahead: ${stone.value}.`);
          words.set(said, stone.correct);
        } else {
          const nearest = [...stones].sort((p, q) => Math.abs(p.col - col) - Math.abs(q.col - col))[0];
          const tie = stones.some((z) => z !== nearest && Math.abs(z.col - col) === Math.abs(nearest.col - col));
          expect(said).toBe(`Water straight ahead. ${tie ? 'Stones to your left and right.' : `The nearest stone is to your ${nearest.col < col ? 'left' : 'right'}.`}`);
        }
      }
      expect([...words.values()].sort()).toEqual([false, false, true]);
      // Helper shows the next stone on screen, so VoiceOver hears it too.
      const helped = round(level, 3, true).run;
      helped.state = { ...helped.state, x: stones.find((z) => z.correct)!.col };
      expect(helped.checkAhead()).toMatch(/That is the next number\.$/);
    }
  });

  it('is a VoiceOver action beside the four hops, and says nothing while paused', () => {
    expect(SURFACE_ACTIONS.map((a) => a.label)).toEqual(['Hop forward', 'Hop left', 'Hop right', 'Hop back', 'Check ahead']);
    const checks: string[] = [];
    surfaceAction('check', { hop: () => checks.push('hop'), check: () => checks.push('check') });
    expect(checks).toEqual(['check']);
    const { run } = round(crossingLevel('w1-1')!);
    expect(run.checkAhead()).toMatch(/^(Clear|Wait)\.$|in the way|Hop back/);
    run.configure({ active: false, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    expect(run.checkAhead()).toBe('');
  });
});

describe('what VoiceOver hears', () => {
  it('a short W1-1 run: each landing says what is next and whether to wait, then shells, stretches and the finish', () => {
    const level = crossingLevel('w1-1')!;
    const { run, said } = round(level);
    cross(run, CHANNELS.VoiceOver);
    expect(run.state.phase).toBe('cleared');
    const words = said.map((s) => s.words);
    expect(words[0]).toMatch(new RegExp(`^Reach row ${level.distance}\\. \\w+( \\w+)? ahead\\. (Clear|Wait)\\.$`));
    expect(words.some((w) => /^Row 1\. (Sand|Grass|Road|Tram line|Water) ahead\. (Clear|Wait)\.$/.test(w))).toBe(true);
    expect(words.filter((w) => /Shell! \d+ of \d+\./.test(w))).toHaveLength(run.state.shells);
    expect(words.filter((w) => w.includes('Ten clean rows!'))).toHaveLength(run.state.clean);
    expect(words[words.length - 1]).toMatch(/You made it!$/);
    // Words come with what happens, never on every frame.
    const frames = Math.ceil(run.state.tick / FRAME_TICKS);
    expect(said.length).toBeLessThan(frames / 4);
    expect(new Set(said.map((s) => s.at)).size).toBe(said.length);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, 'voiceover-w1-1.txt'), `VoiceOver words for a W1-1 run (seed ${run.state.seed}), hops by VoiceOver's actions\n\n${said.map((s) => `${s.at.toFixed(2).padStart(6)} s  ${s.words}`).join('\n')}\n`);
    }
  });

  it('a hit says what hit and the hearts left; the last heart ends the round', () => {
    const level = crossingLevel('w1-5')!;
    const { run, said } = round(level);
    // Hop on without ever waiting, stepping aside now and then, until every heart is gone.
    const pattern: Direction[] = ['up', 'up', 'up', 'right', 'up', 'up', 'up', 'left'];
    for (let i = 0; i < 800 && run.state.phase === 'play'; i++) {
      run.hop(pattern[i % pattern.length]);
      wait(run, 0.2);
    }
    wait(run, 2);
    const hits = said.map((s) => s.words).filter((w) => /^(Bump! A car\.|Bump! The tram\.|Splash!) /.test(w));
    expect(hits.map((w) => w.match(/(\d+ hearts? left|Out of hearts)\.$/)?.[1])).toEqual(['2 hearts left', '1 heart left', 'Out of hearts']);
    expect(run.state.phase).toBe('over');
  });

  it('a splash while protected after a hit costs nothing and says so: back to the sand', () => {
    const level = crossingLevel('w2-1')!;
    const { run, said } = round(level);
    wait(run, 0.05);
    const world = crossingWorld(run.state);
    const row = Array.from({ length: 40 }, (_, r) => r).find((r) => world.row(r).kind === 'rest' && world.row(r + 1).kind === 'water')!;
    // A moment when a forward hop from this square lands in the water, with protection left from a hit.
    let s: CrossingState = { ...run.state, row, x: 4, furthest: row, lastRest: row, lives: { ...run.state.lives, hearts: 2, hit: 1, invulnerable: 1 } };
    for (let i = 0; i < 2000 && crossingStep(crossingReduce(s, { type: 'hop', direction: 'up' }), TICK, HOP_TICKS / TICKS_PER_SECOND).impact?.kind !== 'splash'; i++) s = { ...crossingStep(s, TICK, 1 / TICKS_PER_SECOND), lives: s.lives };
    run.state = s;
    said.length = 0;
    run.hop('up');
    wait(run, 0.3);
    expect(said.map((w) => w.words)).toContain('Splash. Back to the sand.');
    expect(run.state.lives.hearts).toBe(2);
    expect(run.state.row).toBe(row);
  });

  it('never says "Clear." and "Wait." in one breath as the tram\'s bell starts ahead', () => {
    // W3-1 seed 2334868848: landing on the sand before the track just as the bell starts said
    // "Tram line ahead. Clear. Tram bell ahead. Wait."
    const level = crossingLevel('w3-1')!,
      start = createCrossing(level, 2334868848, false),
      world = crossingWorld(start);
    const rows = Array.from({ length: 50 }, (_, r) => r).filter((r) => world.row(r).kind === 'rest' && world.row(r + 1).kind === 'tram');
    let bells = 0;
    for (const row of rows.slice(0, 3)) {
      const announcer = new CrossingAnnouncer({ distance: level.distance, shellGoal: level.shellGoal, counting: false, bestRow: null });
      let s: CrossingState = { ...start, row, x: 4, furthest: row, lastRest: row };
      announcer.next(s, s);
      for (let k = 0; k < 2400; k += 2) {
        const next = crossingStep(s, TICK, 2 / TICKS_PER_SECOND);
        // Land on the sand at this moment: the words a landing gets, with the bell if it starts now.
        const air = { ...s, hop: { dir: 'up' as const, fromRow: row - 1, fromX: 4, toRow: row, toX: 4, t: HOP_TICKS - 1, travel0: s.travel } };
        const words = announcer.next(air, next) ?? '';
        if (words.includes('Tram bell ahead.')) bells++;
        expect(words.includes('Clear.') && words.includes('Wait.'), `row ${row} tick ${next.tick}: ${words}`).toBe(false);
        s = next;
      }
    }
    expect(bells).toBeGreaterThan(0);
  });

  it('rings the tram bell once as it starts, on the row ahead, and says nothing while the child waits in safety', () => {
    let found = false;
    for (const seed of crossingLevel('w3-1')!.seeds) {
      const level = crossingLevel('w3-1')!;
      const world = crossingWorld(createCrossing(level, seed));
      const tram = Array.from({ length: 40 }, (_, r) => r).find((r) => world.row(r).kind === 'tram' && world.row(r - 1).kind === 'rest' && !(world.row(r - 1).solid & 16));
      if (!tram) continue;
      const { run, said } = round(level, level.seeds.indexOf(seed));
      run.state = { ...run.state, row: tram - 1, x: 4, furthest: tram - 1, lastRest: tram - 1 };
      wait(run, 0.1);
      said.length = 0;
      wait(run, 12);
      const bells = said.filter((s) => s.words === 'Tram bell ahead. Wait.');
      expect(bells.length).toBeGreaterThanOrEqual(1);
      expect(said.every((s) => s.words.startsWith('Tram bell')), said.map((s) => s.words).join(' | ')).toBe(true);
      for (let i = 1; i < bells.length; i++) expect(bells[i].at - bells[i - 1].at).toBeGreaterThan(2);
      found = true;
      break;
    }
    expect(found).toBe(true);
  });

  it('says hearts when Helper changes them, and a new best in Endless', () => {
    const { run, said } = round('endless', 1, false, 3);
    cross(run, CHANNELS.touch, 6);
    expect(said.some((s) => s.words.includes('New best!'))).toBe(true);
    expect(said.filter((s) => s.words.includes('New best!'))).toHaveLength(1);
    const { run: r2, said: s2 } = round(crossingLevel('w1-1')!);
    wait(r2, 0.1);
    r2.configure({ active: true, helper: true, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onSay: (w) => s2.push({ at: 0, words: w }) });
    wait(r2, 0.1);
    expect(s2[s2.length - 1].words).toBe('5 hearts left.');
  });

  it('Number Lagoon: the pattern so far, the three stones and their places, the number ahead; a wrong stone is kind; the end is said', () => {
    const level = crossingLevel('learn-3')!;
    const { run, said } = round(level, 5);
    count(run, CHANNELS.VoiceOver, 1);
    expect(run.state.phase).toBe('cleared');
    const words = said.map((s) => s.words);
    expect(words[0]).toMatch(/^Start at \d+\. Next stones: left \d+, middle \d+, right \d+\.( Straight ahead: \d+\.)?$/);
    expect(words).toContain('Not that one. Try again.');
    expect(words.filter((w) => w === 'Not that one. Try again.')).toHaveLength(1);
    expect(words.some((w) => /^Pattern so far: [\d, ]+\. Next stones: left \d+, middle \d+, right \d+\.( Straight ahead: \d+\.)?$/.test(w))).toBe(true);
    expect(words.some((w) => /^Yes! \d+\. Hop forward\.$/.test(w))).toBe(true);
    expect(words.some((w) => /^Straight ahead: \d+\.$|^Water straight ahead/.test(w))).toBe(true);
    expect(words[words.length - 1]).toBe(`Pattern complete! ${level.numbers!.join(', ')}.`);
    // After the wrong stone, nothing more until the child moves again: the bounce home is quiet.
    const wrong = words.indexOf('Not that one. Try again.');
    expect(said[wrong + 1].at - said[wrong].at).toBeGreaterThan(0.3);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, 'voiceover-number-lagoon.txt'), `VoiceOver words for Number Lagoon "${level.name}" (one wrong stone on purpose), hops by VoiceOver's actions\n\n${said.map((s) => `${s.at.toFixed(2).padStart(6)} s  ${s.words}`).join('\n')}\n`);
    }
  });

  it('says the landing of a hop that starts and lands within one slow frame', () => {
    const level = crossingLevel('w1-1')!,
      announcer = new CrossingAnnouncer({ distance: level.distance, shellGoal: level.shellGoal, counting: false, bestRow: null }),
      s = createCrossing(level, level.seeds[0], false);
    announcer.next(s, s);
    for (const dir of ['up', 'right'] as const) {
      // A moment the hop is safe: the frame is slow, not the hop unlucky.
      let was = crossingStep(s, TICK, 0.5);
      while (harmed(was, crossingStep(crossingReduce(was, { type: 'hop', direction: dir }), TICK, 0.2))) was = crossingStep(was, TICK, 0.05);
      const landed = crossingStep(crossingReduce(was, { type: 'hop', direction: dir }), TICK, 0.2);
      expect(landed.hop).toBeNull();
      expect(announcer.next(was, landed), dir).toMatch(/ ahead\. |in the way/);
    }
  });

  it('Number Lagoon: "No stone there." only for a forward hop into the water; a bump at the walkway edge is just a bump', () => {
    const level = crossingLevel('learn-3')!;
    const { run, said } = round(level, 5);
    wait(run, 0.1);
    const stones = crossingWorld(run.state).row(1).stones!,
      water = Array.from({ length: 9 }, (_, c) => c).find((c) => !stones.some((z) => z.col === c))!;
    for (const [x, dir, words] of [
      [0, 'left', "Can't hop there."],
      [8, 'right', "Can't hop there."],
      [0, 'down', "Can't hop there."],
      [water, 'up', 'No stone there.'],
    ] as const) {
      run.state = { ...run.state, x };
      said.length = 0;
      run.hop(dir);
      wait(run, 0.1);
      expect(said.map((w) => w.words), `${dir} from ${x}`).toEqual([words]);
    }
  });

  it('works nothing out while no screen reader listens', () => {
    const next = vi.spyOn(CrossingAnnouncer.prototype, 'next');
    const run = new CrossingRun(crossingLevel('w1-1')!, crossingSeed(crossingLevel('w1-1')!, 0), false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    cross(run, CHANNELS.touch, 4);
    expect(next).not.toHaveBeenCalled();
    next.mockRestore();
  });
});

describe('VoiceOver alone', () => {
  /** A child who hears only the words: hops on "Clear.", waits on "Wait.", and does what any other answer says. */
  function byEar(level: CrossingLevel, entropy: number) {
    const { run } = round(level, entropy);
    const act = (name: string) => surfaceAction(name, { hop: (d) => run.hop(d), check: () => {} });
    let side: 'left' | 'right' = 'right';
    for (let i = 0; i < 3000 && run.state.phase === 'play'; i++) {
      const answer = run.checkAhead();
      // The child hears the answer, then double-taps.
      wait(run, 0.35);
      if (answer === 'Clear.') act('activate');
      else if (answer.endsWith('Hop back.')) act('back');
      else if (answer.endsWith('Hop left.')) act('left');
      else if (answer.endsWith('Hop right.')) act('right');
      else if (answer.endsWith('Hop left or right.')) {
        const x = run.state.x;
        act(side);
        wait(run, 0.3);
        if (run.state.x === x) side = side === 'right' ? 'left' : 'right';
        continue;
      }
      wait(run, 0.3);
    }
    return run.state;
  }

  it('finishes every W1-1 seed, and a level with trams, hearing only the words', { timeout: 120_000 }, () => {
    for (const id of ['w1-1', 'w1-5'] as const) {
      const level = crossingLevel(id)!;
      for (let e = 0; e < level.seeds.length; e++) {
        const s = byEar(level, e);
        expect([s.phase, s.lives.hit <= 1], `${id} seed ${level.seeds[e]}: ${s.lives.hit} bumps`).toEqual(['cleared', true]);
      }
    }
  });

  /** The seeds the review found "Clear." into a hit, or "Wait." into the tram, by ear. */
  const REVIEWED: readonly [string, number][] = [
    ['w5-8', 2627043071],
    ['w6-8', 1208729971],
    ['w4-1', 2459894360],
    ['w5-8', 698905120],
    ['w2-8', 4271103357],
    ['w5-1', 2205075241],
    ['w3-1', 2334868848],
  ];

  it('never says "Clear." into a hop hit at any reply time, nor "Wait." where standing is hit, on every world\'s hardest level and Endless', { timeout: 600_000 }, () => {
    const bad: string[] = [];
    let clears = 0,
      waits = 0;
    const ask = (where: string, s: CrossingState) => {
      const answer = checkAhead(s);
      clears += Number(answer === 'clear');
      waits += Number(answer === 'wait');
      const wrong = untrue(s);
      if (wrong) bad.push(`${where} row ${s.row} x ${s.x.toFixed(2)} tick ${s.tick}: ${wrong}`);
    };
    const plays: [string, CrossingLevel | 'endless', number][] = [
      ...['w1-8', 'w2-8', 'w3-8', 'w4-8', 'w5-8', 'w6-8'].flatMap((id) => crossingLevel(id as never)!.seeds.slice(0, 2).map((seed) => [id, crossingLevel(id as never)!, seed] as [string, CrossingLevel, number])),
      ...REVIEWED.map(([id, seed]) => [id, crossingLevel(id as never)!, seed] as [string, CrossingLevel, number]),
      ['endless', 'endless', crossingSeed('endless', 7)],
    ];
    for (const [id, level, seed] of plays) {
      // A child who goes by the words, asking every 0.65 s: the states a child by ear reaches.
      const run = new CrossingRun(level, seed, false);
      run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
      for (let k = 0; k < 160 && run.state.phase === 'play'; k++) {
        ask(`${id} ${seed}`, run.state);
        const answer = checkAhead(run.state);
        wait(run, 0.35);
        if (answer === 'clear') run.hop('up');
        else if (answer === 'back') run.hop('down');
        else if (answer === 'left' || answer === 'right') run.hop(answer);
        else if (answer === 'blocked') run.hop(k % 2 ? 'left' : 'right');
        wait(run, 0.3);
      }
    }
    expect(bad, bad.slice(0, 5).join('\n')).toEqual([]);
    expect(clears).toBeGreaterThan(200);
    expect(waits).toBeGreaterThan(200);
  });

  it('on the lane the review found waiting forever, says "Clear." when a hop is safe at every reply time', () => {
    // W5-8, the sand at the start, column 4: the road ahead leaves safe half seconds. The old check
    // asked for about 1.25 s of gap and said "Wait." every time.
    const level = crossingLevel('w5-8')!;
    let s = createCrossing(level, 2627043071, false);
    const answers = new Map<string, number>();
    for (let q = 0; q < 3000; q++) {
      const a = checkAhead(s)!;
      answers.set(a, (answers.get(a) ?? 0) + 1);
      s = crossingStep(s, TICK, 6 / TICKS_PER_SECOND);
    }
    expect(answers.get('clear')).toBeGreaterThan(50);
  });

  it('never says "Wait." into the tram, and says to hop off the track while a way is open', () => {
    // W5-1 seed 2205075241: on the tram line, waiting a second at a time used to run out of ways off.
    const level = crossingLevel('w5-1')!,
      world = crossingWorld(createCrossing(level, 2205075241, false));
    const track = Array.from({ length: 60 }, (_, r) => r).filter((r) => world.row(r).kind === 'tram');
    expect(track.length).toBeGreaterThan(0);
    let backs = 0;
    for (const row of track.slice(0, 3)) {
      let s: CrossingState = { ...createCrossing(level, 2205075241, false), row, x: 4, furthest: row, lastRest: row - 1 };
      for (let q = 0; q < 400; q++) {
        const answer = checkAhead(s);
        if (answer === 'wait') expect(harmed(s, crossingStep(s, TICK, 1)), `row ${row} tick ${s.tick}`).toBe(false);
        backs += Number(answer === 'back');
        const next = crossingStep(s, TICK, 0.05);
        if (harmed(s, next)) break;
        s = next;
      }
    }
    expect(backs).toBeGreaterThan(0);
  });
});

describe('every way to play', () => {
  for (const [name, send] of Object.entries(CHANNELS))
    it(`finishes every world, Endless and Number Lagoon with ${name}`, { timeout: 120_000 }, () => {
      for (const id of WORLD_LEVELS) {
        const { run } = round(crossingLevel(id)!);
        cross(run, send);
        expect(run.state.phase, `${id} by ${name}`).toBe('cleared');
      }
      const endless = round('endless', 2).run;
      cross(endless, send, 30);
      expect([endless.state.phase, endless.state.furthest >= 30]).toEqual(['stopped', true]);
      for (const level of countingLevels) {
        const { run } = round(level, 1);
        count(run, send);
        expect(run.state.phase, `${level.id} by ${name}`).toBe('cleared');
      }
    });

  it('a touch hop is one hop, an arrow is one hop, a key is one hop', () => {
    for (const [name, send] of Object.entries(CHANNELS)) {
      const { run } = round(crossingLevel('w1-1')!);
      const before = run.state.event;
      send(run, 'left', 0);
      wait(run, 0.5);
      expect(run.state.event - before, name).toBe(2);
    }
  });

  it('keeps every key the game takes from the page, Enter and Space included, and leaves typing alone', () => {
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'NumpadEnter']) expect(keyHop(code, NOTHING_FOCUSED), code).not.toBeNull();
    expect(keyHop('Enter', NOTHING_FOCUSED)).toBe('up');
    const field = { closest: (sel: string) => (sel.includes('input') ? {} : null) };
    expect(keyHop('Enter', field)).toBeNull();
    const button = { closest: (sel: string) => (sel.includes('button') && !sel.includes('input') ? {} : null) };
    expect(keyHop('Enter', button)).toBeNull();
    expect(keyHop('ArrowUp', button)).toBe('up');
  });
});

describe('Reduce Motion on an iPad, turned in the middle of a run', () => {
  const IPAD = [[768, 1024], [1024, 768]] as const;
  const scenery = (level: CrossingLevel | 'endless') => (level === 'endless' ? 'endless' : level.world);
  for (const [w, h] of IPAD)
    it(`keeps the Islander on screen in every world, Endless and Number Lagoon, starting ${w}x${h}`, { timeout: 180_000 }, () => {
      const targets: (CrossingLevel | 'endless')[] = [...WORLD_LEVELS.map((id) => crossingLevel(id)!), 'endless', crossingLevel('learn-3')!];
      for (const level of targets) {
        const { run } = round(level, 1);
        const stage = new CrossingStage(run.state, scenery(level), defaultLook, null, 'island');
        let frames = 0,
          checked = 0;
        const each = () => {
          // Turn the device a third of the way in.
          const turned = frames++ > 500,
            width = turned ? h : w,
            height = turned ? w : h;
          stage.update(run, FRAME_TICKS / TICKS_PER_SECOND, width, height, true);
          if (run.state.hop || run.state.phase !== 'play') return;
          for (const y of [0, 1]) {
            const p = projectGridPoint(stage.world.cameraState, run.state.row, run.state.x, width, height, y, undefined, level !== 'endless' && level.counting);
            expect(p.screenX > 0 && p.screenX < 1 && p.screenY > 0 && p.screenY < 1, `${level === 'endless' ? level : level.id} frame ${frames}`).toBe(true);
          }
          checked++;
        };
        if (level !== 'endless' && level.counting) count(run, CHANNELS.touch, 2, each);
        else cross(run, CHANNELS.touch, level === 'endless' ? 40 : Infinity, each);
        expect(run.state.phase).toBe(level === 'endless' ? 'stopped' : 'cleared');
        expect(frames).toBeGreaterThan(500);
        expect(checked).toBeGreaterThan(100);
        stage.dispose();
      }
    });

  it('holds the "Hop!" bird still', () => {
    const level = crossingLevel('w1-1')!;
    const { run } = round(level);
    const stage = new CrossingStage(run.state, 'w1', defaultLook, null, 'island');
    const bird = (stage as unknown as { reactions: { bird: { root: { visible: boolean }; bird: { position: { x: number; y: number; z: number }; rotation: { x: number; y: number; z: number } } } } }).reactions.bird;
    const seen = new Set<string>();
    for (let f = 0; f < 60 * 14; f++) {
      run.step(1 / 60);
      stage.update(run, 1 / 60, 390, 844, true);
      if (bird.root.visible) seen.add([bird.bird.position.x, bird.bird.position.y, bird.bird.position.z, bird.bird.rotation.x, bird.bird.rotation.z].map((v) => v.toFixed(4)).join());
    }
    expect(seen.size).toBe(1);
    stage.dispose();
  });
});

describe('offline', () => {
  it('plays a level from start to finish with no network', () => {
    const blocked = vi.fn(() => {
      throw new Error('a round reached for the network');
    });
    vi.stubGlobal('fetch', blocked);
    vi.stubGlobal('XMLHttpRequest', blocked);
    vi.stubGlobal('WebSocket', blocked);
    const level = crossingLevel('w1-5')!;
    const { run, said } = round(level);
    const stage = new CrossingStage(run.state, 'w1', defaultLook, { kind: 'finish', row: level.distance }, 'island');
    cross(run, CHANNELS.touch, Infinity, () => stage.update(run, FRAME_TICKS / TICKS_PER_SECOND, 390, 844, false));
    expect(run.state.phase).toBe('cleared');
    expect(said.length).toBeGreaterThan(0);
    const learn = round(crossingLevel('learn-1')!, 0).run;
    count(learn, CHANNELS.touch);
    expect(learn.state.phase).toBe('cleared');
    expect(blocked).not.toHaveBeenCalled();
    stage.dispose();
  });
});

describe('the view of a counting round VoiceOver reads', () => {
  it('lists three stones with their places on every stone row', () => {
    for (const level of countingLevels) {
      const v = crossingView(createCrossing(level, 1)).lagoon!;
      expect(v.nextStones.map((s) => s.position)).toEqual(['left', 'middle', 'right']);
    }
  });
});
