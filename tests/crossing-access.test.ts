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
import { aheadWords, ASK_WINDOW, checkAhead, checkAheadWords, CrossingAnnouncer, hopOutcome, WAIT_TICKS, type Ahead } from '../src/arcade/games/crab-crossing/play/voice';
import { HOP_AND_REACT, nextGoal, planCrossing } from '../src/arcade/games/crab-crossing/crossing/bot';
import { createCrossing, crossingReduce, crossingStep, crossingView, crossingWorld, tau, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { tramBell } from '../src/arcade/games/crab-crossing/crossing/world';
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
/** Where a hop `dir` made `reply` seconds from `s` goes wrong: while standing, during the hop and the reaction time, or not at all. */
function moveAt(s: CrossingState, reply: number, dir: Direction): 'standing' | 'hop' | null {
  const at = reply ? crossingStep(s, TICK, reply) : s;
  if (harmed(s, at)) return 'standing';
  const started = crossingReduce(at, { type: 'hop', direction: dir }),
    after = crossingStep(started, TICK, ((at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND);
  return harmed(at, after) ? 'hop' : null;
}
const forwardAt = (s: CrossingState, reply: number) => moveAt(s, reply, 'up');
/** The round at `tick` with the Islander standing on `row` at column `x`, as the review placed them. */
function standingAt(id: string, seed: number, tick: number, row: number, x: number): CrossingState {
  let s = createCrossing(crossingLevel(id as never)!, seed, false);
  while (s.tick < tick) s = crossingStep(s, TICK, Math.min(TICKS_PER_SECOND, tick - s.tick) / TICKS_PER_SECOND);
  const world = crossingWorld(s);
  let rest = row;
  while (rest > 0 && world.row(rest).kind !== 'rest') rest--;
  return { ...s, row, x, furthest: row, lastRest: rest };
}
/** Every way an utterance can name: one breath names one at most. */
const WAYS = /Hop left or right\.|Clear\.|Wait\.|Hop (?:left|right|back|forward)\.|Hop off the track\./g;
const waysIn = (words: string) => new Set(words.match(WAYS) ?? []);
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

/**
 * Every move from `s` weighed by the test's own look at the engine, the way the brief defines a
 * fully safe move: for a hop, at a reply every 1/960 s from 0 to 0.5 s the Islander stands safely
 * until then, the hop lands and stands the reaction time unhurt, and from there they carry on (a
 * rest strip, staying safe until they could ask again and hop, or a hop on or back safe 0, 0.25 or
 * 0.5 s later). Replies that meet the engine on the same tick share one result. For waiting:
 * staying is safe until the child could ask again and hop (WAIT_TICKS).
 */
type Weighed = { moves: Map<Direction, { safe: number; of: number }>; waitSafe: boolean };
const SAMPLES = Array.from({ length: 481 }, (_, i) => i / 960);
/** `s` after exactly `n` ticks, a second at a time (the engine takes at most a second in one step). */
function ticksOn(s: CrossingState, n: number): CrossingState {
  let at = s;
  for (let left = n; left > 0; left -= TICKS_PER_SECOND) at = crossingStep({ ...at, carry: 0 }, TICK, Math.min(left, TICKS_PER_SECOND) / TICKS_PER_SECOND);
  return n > 0 ? { ...at, carry: s.carry } : s;
}
function goesTo(s: CrossingState, dir: Direction): CrossingState | null {
  const started = crossingReduce(s, { type: 'hop', direction: dir });
  return started.event !== s.event && started.cue === 'blocked' ? null : started;
}
/** A hop from standing at `at` that lands and stands the reaction time unhurt: the moment after, or null. */
function landsSafely(at: CrossingState, dir: Direction): CrossingState | null {
  const started = goesTo(at, dir);
  if (!started) return null;
  const after = ticksOn(started, HOP_TICKS + REACTION_TICKS);
  return harmed(at, after) ? null : after;
}
function carriesOnFrom(after: CrossingState): boolean {
  if (after.phase !== 'play' || crossingWorld(after).row(after.row).kind === 'rest') return true;
  if (!harmed(after, ticksOn(after, WAIT_TICKS))) return true;
  return (['up', 'down'] as const).some((dir) =>
    [0, 0.25, 0.5].some((d) => {
      const at = ticksOn(after, d * TICKS_PER_SECOND);
      return !harmed(after, at) && landsSafely(at, dir) !== null;
    }),
  );
}
function weigh(s: CrossingState): Weighed {
  const replies = new Map<number, CrossingState>();
  for (const r of SAMPLES) {
    const at = r ? crossingStep(s, TICK, r) : s;
    if (!replies.has(at.tick)) replies.set(at.tick, at);
  }
  const moves = new Map<Direction, { safe: number; of: number }>();
  for (const dir of ['up', 'down', 'left', 'right'] as const) {
    if (!goesTo(s, dir)) continue;
    let safe = 0;
    for (const at of replies.values()) {
      if (harmed(s, at)) continue;
      const after = landsSafely({ ...at, carry: 0 }, dir);
      if (after && carriesOnFrom(after)) safe++;
    }
    moves.set(dir, { safe, of: replies.size });
  }
  return { moves, waitSafe: !harmed(s, ticksOn(s, WAIT_TICKS)) };
}
const NAMED: Record<Ahead, Direction | 'wait' | null> = { clear: 'up', forward: 'up', back: 'down', left: 'left', right: 'right', wait: 'wait', blocked: null };
/**
 * What breaks the brief's rules in check ahead's answer at `s` (a standing moment):
 * (a) when any move is fully safe, it names a fully safe one, or "Wait." where waiting is safe;
 * (b) when none is, it names a move safe at the most reply ticks and says "Not safe here.";
 * (c) never "Clear." into a hit, never "Wait." while about to be hit, never two ways in one breath.
 */
function judge(where: string, s: CrossingState, w = s.hop || s.phase !== 'play' ? null : weigh(s)): string[] {
  if (!w) return [];
  const answer = checkAhead(s)!,
    words = checkAheadWords(s),
    named = answer === 'blocked' ? ((words.match(/Hop (left|right)\.$/)?.[1] ?? null) as Direction | null) : NAMED[answer],
    full = [...w.moves].filter(([, m]) => m.safe === m.of).map(([d]) => d),
    most = Math.max(-1, ...[...w.moves.values()].map((m) => m.safe)),
    seen = `${where} row ${s.row} x ${s.x.toFixed(2)} tick ${s.tick}: "${words}" (wait ${w.waitSafe ? 'safe' : 'hit'}; ${movesOf(w)})`,
    bad: string[] = [];
  if (waysIn(words).size > 1) bad.push(`(c) two ways: ${seen}`);
  // With the tram's bell, the words lead with the bell and name the same one way: "Tram bell! Wait." is this answer too.
  for (const bell of ['here', 'ahead', 'far'] as const) {
    const said = aheadWords(s, bell);
    if ([...waysIn(said)].join() !== [...waysIn(words)].join()) bad.push(`(c) "${said}" names another way: ${seen}`);
  }
  if (answer === 'clear' && REPLY_TIMES.some((r) => forwardAt(s, r))) bad.push(`(c) "Clear." into a hit: ${seen}`);
  if (answer === 'wait' && !w.waitSafe) bad.push(`(c) "Wait." into a hit: ${seen}`);
  if (full.length || w.waitSafe) {
    if (named === 'wait' ? !w.waitSafe : !named || !full.includes(named)) bad.push(`(a) not a fully safe move: ${seen}`);
  } else if (named === 'wait' || !named || w.moves.get(named)?.safe !== most || !words.includes('Not safe here.')) bad.push(`(b) not the move safe at most reply ticks with "Not safe here.": ${seen}`);
  return bad;
}

/** A child by ear hears the answer, double-taps 0.35 s later, and asks again 0.3 s after that. */
const HEAR_TICKS = Math.round(0.35 * TICKS_PER_SECOND),
  NEXT_TICKS = HEAR_TICKS + Math.round(0.3 * TICKS_PER_SECOND);
/** Staying this long is a wait worth taking whatever comes after (check ahead's LONG_TICKS, 3 s). */
const LONG_STAY = 3 * TICKS_PER_SECOND;
/**
 * A child who hears "Wait." asks again 0.5 to 0.65 s later (by ear: 0.35 s to hear it, 0.3 s more),
 * looked at the start, the middle and the end of that window, as check ahead's ASK_WINDOW is.
 */
const ASK_AGAIN = [0.5, 0.575, 0.65].map((t) => Math.round(t * TICKS_PER_SECOND));
const HOPS: Record<Ahead, Direction | null> = { clear: 'up', forward: 'up', back: 'down', left: 'left', right: 'right', wait: null, blocked: null };
/**
 * (d) How many times one square may be reached again before a new row or a lost heart. Under (e)
 * a child whose wait leads nowhere hops back while that is safe, rather than wait into a hit, and
 * every such retreat is checked to be one the rule asks for (the PLAYS sweep below). Where forward
 * rarely opens, a child by ear who asks on a fixed beat used to retreat and try again each tram or
 * traffic cycle: 29 returns in 250 asks at W4-2 seed 2552346607, 442 in 3,000 at W3-8 seed
 * 60218306. From sand the child has been past, check ahead now looks deeper before "Clear." (the
 * fifth round), and the runs here stay at or under 10 (the review's loop seeds over 3,000 asks:
 * LOOP_SEEDS). It is a count of honest retries, not a promise that no level loops.
 */
const RETURNS = 10;
const someHopSafe = (w: Weighed) => [...w.moves.values()].some((m) => m.safe === m.of);
/** A hop fully safe at `s` that gets the Islander somewhere: on a track whose bell rings, only forward or back, since sideways stays on it. */
function wayOn(s: CrossingState, w: Weighed): boolean {
  const row = crossingWorld(s).row(s.row),
    ringing = row.kind === 'tram' && tramBell(row, tau(s));
  return [...w.moves].some(([dir, m]) => m.safe === m.of && (!ringing || dir === 'up' || dir === 'down'));
}
const movesOf = (w: Weighed) => [...w.moves].map(([d, m]) => `${d} ${m.safe}/${m.of}`).join(', ');
/** Ticks standing at `s` stays safe, up to `limit`. */
function stayOf(s: CrossingState, limit: number): number {
  let at = s,
    n = 0;
  while (n < limit) {
    const step = Math.min(12, limit - n),
      next = ticksOn(at, step);
    if (harmed(s, next)) {
      for (let k = 1; k <= step; k++) if (harmed(s, ticksOn(at, k))) return n + k - 1;
    }
    if (next.phase !== 'play') return limit;
    [at, n] = [next, n + step];
  }
  return limit;
}
/**
 * Standing at `s` leads somewhere, as the brief's rule puts it: staying is safe for a long wait
 * (3 s), or at every time the child may ask again (ASK_AGAIN) they have a way: a hop fully safe
 * that gets them somewhere (`wayOn`), or staying safe until they could hop again, and that wait
 * leading somewhere in turn. Each moment is weighed once (`seen`, by tick).
 */
function waitLeads(s: CrossingState, stay = stayOf(s, LONG_STAY), seen = new Map<number, boolean>()): boolean {
  if (stay >= LONG_STAY) return true;
  return ASK_AGAIN.every((d) => {
    const at = ticksOn(s, d),
      left = stay - d;
    let ok = seen.get(at.tick);
    if (ok === undefined) {
      ok = left >= 0 && (wayOn(at, weigh(at)) || (left >= WAIT_TICKS && waitLeads(at, left, seen)));
      seen.set(at.tick, ok);
    }
    return ok;
  });
}
/** Where a child stands at their next question after hopping `dir` from `s`: they tap 0.35 s after the answer and ask again as they land. */
const followed = (s: CrossingState, dir: Direction) => ticksOn(crossingReduce(ticksOn(s, HEAR_TICKS), { type: 'hop', direction: dir }), HOP_TICKS);
/**
 * Whether `option` from `s` leads somewhere. Waiting does where standing leads somewhere
 * (`waitLeads`). A hop does where, as the child lands and asks again, they are finished, on a rest
 * strip, have a fully safe hop, or can wait and that wait leads somewhere.
 */
function leadsSomewhere(s: CrossingState, option: Direction | null): boolean {
  if (!option) return crossingWorld(s).row(s.row).kind === 'rest' || waitLeads(s);
  const next = followed(s, option);
  if (harmed(s, next)) return false;
  if (next.phase !== 'play' || next.hop || crossingWorld(next).row(next.row).kind === 'rest') return true;
  return wayOn(next, weigh(next)) || waitLeads(next);
}
/**
 * (e) Never into a dead end: where some hop is fully safe, the answer leads somewhere whenever any
 * way does. The ways are waiting (where staying is safe until the child could hop) and every hop
 * safe at every reply. Where every one of them runs out, no answer can lead anywhere, and the
 * answer is held to (a)-(c) only.
 */
function deadEnd(where: string, s: CrossingState, w = s.hop || s.phase !== 'play' ? null : weigh(s)): string[] {
  if (!w || !someHopSafe(w)) return [];
  const answer = checkAhead(s)!,
    words = checkAheadWords(s),
    named = answer === 'blocked' ? ((words.match(/Hop (left|right)\.$/)?.[1] ?? null) as Direction | null) : HOPS[answer];
  if (leadsSomewhere(s, named)) return [];
  const ways = [...(w.waitSafe ? [null] : []), ...[...w.moves].filter(([, m]) => m.safe === m.of).map(([d]) => d)].filter((d) => d !== named),
    better = ways.find((d) => leadsSomewhere(s, d));
  if (better === undefined) return [];
  return [`(e) "${words}" runs into a dead end while ${better ?? 'waiting'} leads on: ${where} row ${s.row} x ${s.x.toFixed(2)} tick ${s.tick} (${movesOf(w)}; wait ${w.waitSafe ? 'safe' : 'hit'})`];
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

  it('names one way in one breath when a landing meets the tram\'s bell: on the sand, on a road, and on the track', () => {
    // The review's landings, each said two ways at once before:
    //   "Tram line ahead. Clear. Tram bell ahead. Wait." (sand or road before the track),
    //   "Water ahead. Wait. Tram bell! Hop off the track." (landing on the track as its bell starts),
    //   "Tram line ahead. Not safe here. Hop back. Tram bell ahead. Wait." (road before the track).
    const LANDINGS: readonly [string, number, number, number][] = [
      ['w3-1', 2334868848, 0, 1302],
      ['w3-5', 249897956, 37, 1094],
      ['w3-8', 2077729522, 28, 2],
      ['w4-1', 2459894360, 46, 74],
      ['w3-1', 2334868848, 1, 28],
      ['w3-1', 2334868848, 40, 334],
      ['w5-1', 2205075241, 11, 1054],
      ['w3-5', 249897956, 11, 408],
      ['w4-1', 2459894360, 10, 2],
    ];
    let bells = 0;
    for (const [id, seed, row, tick] of LANDINGS)
      for (const x of [3, 4, 5]) {
        const level = crossingLevel(id as never)!,
          announcer = new CrossingAnnouncer({ distance: level.distance, shellGoal: level.shellGoal, counting: false, bestRow: null });
        let s = standingAt(id, seed, Math.max(0, tick - 360), row, x);
        announcer.next(s, s);
        while (s.tick < tick + 360) {
          const next = crossingStep(s, TICK, 2 / TICKS_PER_SECOND);
          // Land on this row at this moment: the words a landing gets, with the bell if it starts now.
          const air = { ...s, hop: { dir: 'up' as const, fromRow: row - 1, fromX: x, toRow: row, toX: x, t: HOP_TICKS - 1, travel0: s.travel } };
          const words = announcer.next(air, next) ?? '';
          if (words.includes('Tram bell')) bells++;
          expect(waysIn(words).size, `${id} ${seed} row ${row} x ${x} tick ${next.tick}: ${words}`).toBeLessThanOrEqual(1);
          // A car on this road puts the Islander back where they stood: only the words are looked at.
          s = next.impact === s.impact ? next : { ...next, impact: s.impact, lives: s.lives, phase: 'play', ending: 0, row, x, hop: null, ride: null, queue: [] };
        }
      }
    expect(bells).toBeGreaterThan(LANDINGS.length);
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
      if (answer === 'Clear.' || answer.endsWith('Hop forward.')) act('activate');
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
        const answer = checkAhead(run.state),
          words = checkAheadWords(run.state);
        wait(run, 0.35);
        if (answer === 'clear' || answer === 'forward') run.hop('up');
        else if (answer === 'back') run.hop('down');
        else if (answer === 'left' || answer === 'right') run.hop(answer);
        else if (answer === 'blocked') run.hop(words.endsWith('Hop left.') ? 'left' : 'right');
        wait(run, 0.3);
      }
    }
    expect(bad, bad.slice(0, 5).join('\n')).toEqual([]);
    expect(clears).toBeGreaterThan(200);
    expect(waits).toBeGreaterThan(200);
  });

  it('on the lane the review found waiting forever, says "Clear." only when forward is safe at every reply and leads on, and waits safely otherwise', () => {
    // W5-8, the sand at the start, column 4. The first review found "Wait." every time; the second
    // round said "Clear." at 186 of 3,000 moments, checking whether the landing carries on only every
    // 12th reply tick. Checked at every reply tick, forward is safe at a few moments, and from each
    // landing on the fast road (row 1) a forward hop is never safe for a whole reply while back is:
    // "Clear." there would send the child onto the road and straight back. So it waits, and honestly.
    const level = crossingLevel('w5-8')!;
    let s = createCrossing(level, 2627043071, false),
      fullForward = 0;
    for (let q = 0; q < 400; q++) {
      const a = checkAhead(s)!,
        w = weigh(s),
        up = w.moves.get('up')!;
      fullForward += Number(up.safe === up.of);
      expect(['clear', 'wait'], `tick ${s.tick}`).toContain(a);
      if (a === 'clear') expect(up.safe, `tick ${s.tick}`).toBe(up.of);
      else expect(w.waitSafe, `tick ${s.tick}`).toBe(true);
      s = crossingStep(s, TICK, 45 / TICKS_PER_SECOND);
    }
    expect(fullForward).toBeGreaterThan(0);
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

/**
 * A child who goes only by the words, as by ear above, on the seeds the review found going back
 * and forth. Returns the most times one square was reached again without a new row, and every
 * utterance VoiceOver made.
 */
function follow(id: string, seed: number, asks: number) {
  const level = crossingLevel(id as never)!,
    run = new CrossingRun(level, seed, false),
    said: string[] = [];
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {}, onSay: (w) => said.push(w) });
  const act = (name: string) => surfaceAction(name, { hop: (d) => run.hop(d), check: () => {} });
  const visits = new Map<string, number>();
  let most = 0,
    furthest = 0,
    hits = 0,
    at = '';
  for (let i = 0; i < asks && run.state.phase === 'play'; i++) {
    const answer = run.checkAhead();
    said.push(answer);
    wait(run, 0.35);
    if (answer === 'Clear.' || answer.endsWith('Hop forward.')) act('activate');
    else if (answer.endsWith('Hop back.')) act('back');
    else if (answer.endsWith('Hop left.')) act('left');
    else if (answer.endsWith('Hop right.')) act('right');
    wait(run, 0.3);
    const s = run.state;
    if (s.furthest > furthest || s.lives.hit !== hits) {
      [furthest, hits] = [s.furthest, s.lives.hit];
      visits.clear();
    }
    const square = `${s.row},${Math.round(s.x)}`;
    if (square !== at) {
      const n = (visits.get(square) ?? 0) + 1;
      visits.set(square, n);
      most = Math.max(most, n);
      at = square;
    }
  }
  return { most, said, state: run.state };
}

describe('Check ahead keeps to one honest way (the review\'s recheck)', () => {
  /** Whether a hop `dir` from `s` is safe at every reply time, as the test sees it: twice as fine as check ahead looks. */
  const safeAtEveryReply = (s: CrossingState, dir: Direction) => REPLY_TIMES.every((r) => moveAt(s, r, dir) === null);

  it('on a road with a rock ahead, names a way that is safe at every reply time, or waits only where staying is safe', () => {
    // W1-1, the spec's gate level: a rock on the first row of sand after the road. Check ahead said
    // "A rock is in the way. Hop left." from the road, and left was hit at late replies.
    const CASES: readonly [string, number, number, number, number][] = [
      ['w1-1', 2084817824, 528, 13, 2],
      ['w1-1', 2084817824, 576, 25, 4],
      ['w1-1', 2084817824, 0, 25, 4],
      ['w1-4', 1273949546, 84, 16, 5],
    ];
    for (const [id, seed, tick, row, x] of CASES) {
      const s = standingAt(id, seed, tick, row, x),
        answer = checkAhead(s)!,
        where = `${id} ${seed} row ${row} x ${x} tick ${tick}: ${answer}`;
      expect(checkAheadWords(s), where).toMatch(/^A rock is in the way\. (Wait|(Not safe here\. )?Hop (left|right|back))\.$/);
      expect(answer, where).not.toBe('blocked');
      if (answer === 'wait') expect(harmed(s, crossingStep(s, TICK, 1)), where).toBe(false);
      else {
        const dir = answer === 'back' ? 'down' : (answer as Direction);
        // A way that is not safe at every reply is said only where nothing is: staying is hit within the wait.
        if (!safeAtEveryReply(s, dir)) expect(harmed(s, crossingStep(s, TICK, 1)), where).toBe(true);
      }
    }
    // The first case: staying is safe for 1.5 s and hopping back is safe at every reply time.
    expect(checkAhead(standingAt('w1-1', 2084817824, 528, 13, 2))).not.toBe('left');
  });

  it('on any lane with something straight ahead, never sends the Islander a way that is hit while another is safe', { timeout: 300_000 }, () => {
    const bad: string[] = [];
    let asked = 0;
    for (const id of ['w1-1', 'w1-4', 'w1-5', 'w4-1', 'w4-4'] as const) {
      const level = crossingLevel(id)!;
      for (const seed of level.seeds.slice(0, 2)) {
        const start = createCrossing(level, seed, false),
          world = crossingWorld(start);
        for (let row = 1; row < Math.min(world.finish, 60); row++) {
          const here = world.row(row),
            ahead = world.row(row + 1);
          if (here.kind === 'rest' || here.kind === 'water' || !ahead.blockers.length) continue;
          for (const b of ahead.blockers.slice(0, 2)) {
            for (let tick = 0; tick < 8 * TICKS_PER_SECOND; tick += 30) {
              const s = standingAt(id, seed, tick, row, b.col),
                answer = checkAhead(s)!;
              asked++;
              const where = `${id} ${seed} row ${row} x ${b.col} tick ${tick}: ${answer}`;
              if (answer === 'blocked' || answer === 'clear' || answer === 'forward') bad.push(`${where}: nothing on a lane goes through a rock`);
              else if (answer === 'wait') {
                if (harmed(s, crossingStep(s, TICK, 1))) bad.push(`${where}: standing is hit`);
              } else {
                const dir = answer === 'back' ? 'down' : (answer as Direction);
                if (!safeAtEveryReply(s, dir) && !harmed(s, crossingStep(s, TICK, 1))) bad.push(`${where}: hit at a reply time while staying was safe`);
              }
            }
          }
        }
      }
    }
    expect(bad, bad.slice(0, 5).join('\n')).toEqual([]);
    expect(asked).toBeGreaterThan(100);
  });

  it('steps aside toward the nearest open way and keeps going the same way, even through a clump of rocks', () => {
    // W4-1 seed 2459894360 row 26: row 27 has blockers at columns 0, 1, 2, 5 and 6. Looking one
    // column each way sent the child left, then right, then left again.
    let clumps = 0;
    for (const [id, seed] of [
      ['w4-1', 2459894360],
      ['w4-1', 1707020044],
      ['w4-2', 1539671170],
      ['w4-3', 1417408914],
      ['w1-1', 2084817824],
    ] as const) {
      const start = createCrossing(crossingLevel(id)!, seed, false),
        world = crossingWorld(start);
      for (let row = 0; row < Math.min(world.finish, 70); row++) {
        const here = world.row(row),
          ahead = world.row(row + 1);
        if (here.kind !== 'rest' || ahead.blockers.length < 2) continue;
        clumps++;
        for (let x = 0; x < 9; x++) {
          if (here.solid & (1 << x) || !(ahead.solid & (1 << x))) continue;
          // Follow the words from this square until the way ahead is open.
          let s: CrossingState = { ...start, row, x, furthest: row, lastRest: row },
            first: string | null = null;
          for (let step = 0; step < 9 && checkAhead(s) === 'blocked'; step++) {
            const side = checkAheadWords(s).match(/Hop (left|right)\.$/)?.[1];
            expect(side, `${id} ${seed} row ${row} x ${s.x}: ${checkAheadWords(s)}`).toBeDefined();
            first ??= side!;
            expect(side, `${id} ${seed} row ${row} from x ${x}`).toBe(first);
            s = crossingStep(crossingReduce(s, { type: 'hop', direction: side as Direction }), TICK, 0.3);
          }
          expect(checkAhead(s), `${id} ${seed} row ${row} from x ${x}`).not.toBe('blocked');
        }
      }
    }
    expect(clumps).toBeGreaterThan(3);
  });

  it('never says "Hop back." into something solid', () => {
    // W4-1 seed 2459894360 row 9 col 0 (a boulder behind at row 8), W4-4 seed 3043649839 row 7 col 0 (a palm behind at row 6).
    for (const [id, seed, tick, row, x] of [
      ['w4-1', 2459894360, 198, 9, 0],
      ['w4-4', 3043649839, 0, 7, 0],
    ] as const) {
      const s = standingAt(id, seed, tick, row, x);
      expect(hopOutcome(s, 'down'), `${id} row ${row}`).toBe('blocked');
      expect(checkAhead(s), `${id} row ${row}`).not.toBe('back');
    }
  });

  it('knows a hop asked in the air goes where the engine takes it, back included', () => {
    // W1-1 seed 2084817824 tick 173: a hop back asked mid-hop was called "blocked".
    const level = crossingLevel('w1-1')!,
      start = crossingStep(createCrossing(level, 2084817824, false), TICK, 173 / TICKS_PER_SECOND),
      world = crossingWorld(start),
      quiet = (r: number) => world.row(r).kind === 'rest' && !world.row(r).solid;
    // Sand behind, under and ahead, nothing solid: every hop lands, and only the engine says where.
    const row = Array.from({ length: world.finish - 3 }, (_, r) => r).find((r) => r > 0 && quiet(r - 1) && quiet(r) && quiet(r + 1))!;
    let s = crossingReduce({ ...start, row, x: 4, furthest: row, lastRest: row }, { type: 'hop', direction: 'up' }),
      checked = 0;
    for (let t = 0; t < HOP_TICKS && s.hop; t++) {
      for (const dir of ['down', 'left', 'right', 'up'] as const) {
        const engine = crossingStep(crossingReduce(s, { type: 'hop', direction: dir }), TICK, (2 * HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND),
          alone = crossingStep(s, TICK, (2 * HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND),
          moved = engine.row !== alone.row || Math.round(engine.x) !== Math.round(alone.x);
        if (harmed(s, engine)) continue;
        expect(hopOutcome(s, dir), `${dir} at hop tick ${s.hop.t}`).toBe(moved ? 'safe' : 'blocked');
        checked++;
      }
      // A third hop asked while two wait is dropped by the engine, and so it goes nowhere.
      const full = { ...s, queue: ['left', 'right'] as Direction[] };
      expect(hopOutcome(full, 'down')).toBe('blocked');
      s = crossingStep(s, TICK, 1 / TICKS_PER_SECOND);
    }
    expect(checked).toBeGreaterThan(HOP_TICKS);
  });

  /** The seeds the review found going back and forth: blocker clumps, and "Clear." then "Hop back." over one lane. */
  const BACK_AND_FORTH: readonly [string, number][] = [
    ['w4-1', 2459894360],
    ['w4-1', 1707020044],
    ['w4-2', 1539671170],
    ['w4-3', 1417408914],
    ['w5-8', 2627043071],
    ['w2-8', 4271103357],
    ['w6-8', 1277252713],
    ['w4-4', 3043649839],
  ];

  it('never sends a child back and forth: no square is reached again and again without a new row', { timeout: 600_000 }, () => {
    const loops: string[] = [];
    for (const [id, seed] of BACK_AND_FORTH) {
      const { most, state } = follow(id, seed, 800);
      if (most > RETURNS) loops.push(`${id} ${seed}: a square reached ${most} times, at row ${state.row}`);
    }
    expect(loops, loops.join('\n')).toEqual([]);
    // W5-8 seed 2627043071 went back from row 1 forever, then (5c858790) back and forth between the
    // road lanes at rows 10 and 11. It now waits on the first sand: see the test above.
    const w58 = follow('w5-8', 2627043071, 800);
    expect(w58.most).toBeLessThanOrEqual(RETURNS);
  });

  it('never names two ways in one breath, on any level a child plays by ear', { timeout: 600_000 }, () => {
    const twice: string[] = [];
    for (const [id, seed] of [...BACK_AND_FORTH, ['w3-1', 2334868848], ['w3-5', 249897956], ['w5-1', 2205075241], ['w3-8', 2077729522]] as const) {
      for (const words of follow(id, seed, 300).said) if (waysIn(words).size > 1) twice.push(`${id} ${seed}: ${words}`);
    }
    expect(twice, twice.slice(0, 5).join('\n')).toEqual([]);
  });
});

describe('Check ahead weighs every move by one check (the review\'s third round)', () => {
  /** The review's moments: a fully safe way left out, or the way safe at fewer reply ticks named, with no "Not safe here.". */
  const REVIEW: readonly [string, number, number, number, number, string][] = [
    ['w1-3', 2432023677, 0, 18, 8, 'left is safe at every reply; it said "Hop forward."'],
    ['w5-8', 2627043071, 0, 30, 4, 'left is safe at every reply'],
    ['w6-4', 152442007, 635, 48, 0, 'right is safe at every reply; it said "Hop back." at 0'],
    ['w6-4', 152442007, 762, 34, 0, 'it said "Hop back." at 0 replies'],
    ['w1-1', 2084817824, 576, 25, 4, 'back 98, left 115 of 121 reply ticks'],
    ['w1-1', 2242325798, 384, 20, 2, 'the way toward the open column was dropped'],
    ['w1-1', 2242325798, 1056, 5, 1, 'no "Not safe here."'],
  ];

  it('names a fully safe move whenever one exists, else the move safe at most reply ticks with "Not safe here.", at the review\'s moments', () => {
    const bad: string[] = [];
    for (const [id, seed, tick, row, x, why] of REVIEW) bad.push(...judge(`${id} ${seed} (${why})`, standingAt(id, seed, tick, row, x)));
    expect(bad, bad.join('\n')).toEqual([]);
    // W6-4 row 34: forward lands safely at every reply, but on row 35 nothing carries on at 119 of
    // 121 reply ticks; forward is still the move safe at most of them, and never "Clear.".
    expect(checkAheadWords(standingAt('w6-4', 152442007, 762, 34, 0))).toBe('Not safe here. Hop forward.');
    expect(checkAheadWords(standingAt('w1-1', 2084817824, 576, 25, 4))).toBe('A rock is in the way. Not safe here. Hop left.');
  });

  /** A child who goes only by the words, as by ear: every moment they ask at is judged, and the most returns to one square without progress counted. */
  function byEarJudged(where: string, start: CrossingRun, asks: number) {
    const run = start,
      act = (name: string) => surfaceAction(name, { hop: (d) => run.hop(d), check: () => {} }),
      visits = new Map<string, number>(),
      bad: string[] = [];
    let most = 0,
      furthest = run.state.furthest,
      hits = run.state.lives.hit,
      at = '';
    for (let i = 0; i < asks && run.state.phase === 'play'; i++) {
      const asked = run.state,
        w = asked.hop || asked.phase !== 'play' ? null : weigh(asked);
      bad.push(...judge(where, asked, w), ...deadEnd(where, asked, w));
      const answer = run.checkAhead();
      // (d) A retreat only where the rule asks for one: off a ringing track, or where staying leads nowhere.
      const row = crossingWorld(asked).row(asked.row);
      if (w && answer.endsWith('Hop back.') && row.kind !== 'rest' && !tramBell(row, tau(asked)) && w.waitSafe && waitLeads(asked))
        bad.push(`(d) "${answer}" where waiting leads on: ${where} row ${asked.row} x ${asked.x.toFixed(2)} tick ${asked.tick}`);
      wait(run, 0.35);
      if (answer === 'Clear.' || answer.endsWith('Hop forward.')) act('activate');
      else if (answer.endsWith('Hop back.')) act('back');
      else if (answer.endsWith('Hop left.')) act('left');
      else if (answer.endsWith('Hop right.')) act('right');
      wait(run, 0.3);
      const s = run.state;
      if (s.furthest > furthest || s.lives.hit !== hits) {
        [furthest, hits] = [s.furthest, s.lives.hit];
        visits.clear();
      }
      const square = `${s.row},${Math.round(s.x)}`;
      if (square !== at) {
        const n = (visits.get(square) ?? 0) + 1;
        visits.set(square, n);
        most = Math.max(most, n);
        at = square;
      }
    }
    return { bad, most, state: run.state };
  }
  const runOf = (level: CrossingLevel | 'endless', seed: number, helper = false) => {
    const run = new CrossingRun(level, seed, helper);
    run.configure({ active: true, helper, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    return run;
  };
  /**
   * One level of every world, the review's seeds, Helper on, and deep in Endless: runs that keep
   * moving (rows, lanes, tram tracks), never a run that waits on the first sand.
   */
  const PLAYS: readonly [string, CrossingLevel | 'endless', number, boolean][] = [
    ['w1-3', crossingLevel('w1-3')!, 2432023677, false],
    ['w3-1 Helper', crossingLevel('w3-1')!, 4099227682, true],
    ['w4-1 Helper', crossingLevel('w4-1')!, 2724222282, true],
    ['w3-5', crossingLevel('w3-5')!, 249897956, false],
    ['w4-4', crossingLevel('w4-4')!, 3043649839, false],
    ['w5-1', crossingLevel('w5-1')!, 260816167, false],
    ['w5-8', crossingLevel('w5-8')!, 698905120, false],
    ['w6-4', crossingLevel('w6-4')!, 152442007, false],
    ['w6-1', crossingLevel('w6-1')!, 3914744538, false],
    ['w6-8', crossingLevel('w6-8')!, 2447921019, false],
    ['w4-2', crossingLevel('w4-2')!, 2552346607, false],
  ];
  it('holds (a), (b), (c) and (e) at every moment a child by ear asks, in every world, with Helper on and deep in Endless, and retreats only where it must', { timeout: 900_000 }, () => {
    const bad: string[] = [],
      loops: string[] = [];
    for (const [where, level, seed, helper] of PLAYS) {
      const r = byEarJudged(`${where} ${seed}`, runOf(level, seed, helper), 250);
      bad.push(...r.bad);
      if (r.most > RETURNS) loops.push(`${where} ${seed}: a square reached ${r.most} times, at row ${r.state.row}`);
    }
    // Deep in Endless: from row 150, where the lanes are fastest.
    const deep = runOf('endless', crossingSeed('endless', 3));
    const world = crossingWorld(deep.state);
    let rest = 150;
    while (world.row(rest).kind !== 'rest') rest++;
    deep.state = { ...deep.state, row: rest, x: 4, furthest: rest, lastRest: rest };
    const r = byEarJudged('endless deep', deep, 250);
    bad.push(...r.bad);
    if (r.most > RETURNS) loops.push(`endless deep: a square reached ${r.most} times`);
    expect(bad, bad.slice(0, 5).join('\n')).toEqual([]);
    expect(loops, loops.join('\n')).toEqual([]);
  });

  it('a hop asked mid-hop that moves the Islander out of the way of a hit is a way, never "blocked"', () => {
    // W1-1 seed 2084817824, a hop from row 0 to row 1 started at tick 20: standing where it lands is
    // hit, and a hop queued behind it lands safely. The engine had it moving; check ahead called it blocked.
    let s = crossingReduce(crossingStep(createCrossing(crossingLevel('w1-1')!, 2084817824, false), TICK, 20 / TICKS_PER_SECOND), { type: 'hop', direction: 'up' }),
      found = 0;
    const span = (2 * HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND;
    for (let t = 0; t < HOP_TICKS && s.hop; t++) {
      for (const dir of ['up', 'down', 'left', 'right'] as const) {
        const engine = crossingStep(crossingReduce(s, { type: 'hop', direction: dir }), TICK, span),
          alone = crossingStep(s, TICK, span);
        if (!harmed(s, alone) || harmed(s, engine)) continue;
        expect(hopOutcome(s, dir), `${dir} at hop tick ${s.hop.t}`).toBe('safe');
        found++;
      }
      s = crossingStep(s, TICK, 1 / TICKS_PER_SECOND);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('with the tram\'s bell ringing ahead and no time to wait, takes a safe way back over the track', () => {
    // W6-1 seed 3914744538, row 6 (road) before the track, column 4: it said "Tram bell ahead. Clear.".
    const s = standingAt('w6-1', 3914744538, 2270, 6, 4);
    expect(judge('w6-1 bell', s)).toEqual([]);
    expect(checkAhead(s)).toBe('back');
  });

  it('lets the child on from the sand the review found stalling, keeps W1-1 clean, and waits honestly where no way on opens', { timeout: 600_000 }, () => {
    // W3-1 seed 3818823347 and W4-1 seed 2724222282 waited on the sand at row 6 for good.
    for (const [id, seed] of [
      ['w3-1', 3818823347],
      ['w4-1', 2724222282],
    ] as const) {
      const r = byEarJudged(`${id} ${seed}`, runOf(crossingLevel(id)!, seed), 600);
      expect(r.bad, r.bad.slice(0, 3).join('\n')).toEqual([]);
      expect(r.state.furthest, `${id} ${seed}`).toBeGreaterThan(6);
    }
    for (const seed of crossingLevel('w1-1')!.seeds) {
      const r = byEarJudged(`w1-1 ${seed}`, runOf(crossingLevel('w1-1')!, seed), 600);
      expect([r.state.phase, r.state.lives.hit], `w1-1 ${seed}`).toEqual(['cleared', 0]);
    }
    // W2-8 seed 4271103357 with Helper on, row 13: from row 14 a forward hop is safe for at most
    // 134 ticks in a row, but that stretch always opens 90 to 100 ticks after the last moment a
    // "Wait." on row 14 is true. A child sent onto row 14 would be told "Hop back." in between.
    // It waits on the sand, and every answer on the way there is true (one honest retreat, at row
    // 10, where waiting led nowhere and the way back was safe).
    const helped = byEarJudged('w2-8 Helper', runOf(crossingLevel('w2-8')!, 4271103357, true), 200);
    expect(helped.bad, helped.bad.slice(0, 3).join('\n')).toEqual([]);
    expect([helped.state.phase, helped.state.furthest, helped.state.lives.hit, helped.most]).toEqual(['play', 13, 0, 2]);
  });
});

describe('Check ahead never waits into a dead end (the review\'s fourth round)', () => {
  /** The review's moments: an honest "Wait." that only ran out, or a hit, while a fully safe way was open. */
  const DEAD_ENDS: readonly [string, number, number, number, number[], string][] = [
    ['w3-1', 4099227682, 16, 4, [14352, 14508, 14664], 'ringing tram: "Wait.", down 481/481 safe, hit at 14820'],
    ['w3-8', 3934714950, 21, 4, [7644, 7800, 7956], 'ringing tram: hit at 8112'],
    ['w3-8', 1084938699, 6, 4, [12636, 12792, 12948], 'ringing tram: hit at 13104'],
    ['w3-1', 2334868848, 1, 4, [48], 'ringing tram: "Tram bell! Wait." while down, left and right are safe'],
    ['w4-1', 2724222282, 24, 3, [8112], 'road, short stay: down and left safe, hit at 8268'],
    ['w3-8', 1084938699, 7, 4, [10608], 'road, short stay'],
    ['w4-8', 1496450760, 45, 4, [21372], 'road, short stay'],
    ['w6-1', 3914744538, 3, 4, [1092], 'road: down safe, nothing fully safe at 1248, hit at 1404'],
  ];

  it('never says "Wait." into a dead end while a fully safe way is open, and never "Tram bell! Wait." while a way off is', { timeout: 300_000 }, () => {
    const bad: string[] = [];
    for (const [id, seed, row, x, ticks, why] of DEAD_ENDS)
      for (const tick of ticks) {
        const s = standingAt(id, seed, tick, row, x),
          where = `${id} ${seed} (${why})`,
          w = weigh(s);
        bad.push(...judge(where, s, w), ...deadEnd(where, s, w));
        // On the track as its bell rings: "Tram bell! Wait." never, while forward or back is fully
        // safe and the tram is still to come (it rings until the tram has passed).
        const bell = crossingWorld(s).row(row).kind === 'tram' ? aheadWords(s, 'here') : '';
        const off = (['up', 'down'] as const).filter((d) => w.moves.get(d)?.safe === w.moves.get(d)?.of);
        if (bell.endsWith('Wait.') && off.length && harmed(s, ticksOn(s, 10 * TICKS_PER_SECOND))) bad.push(`${where} tick ${tick}: "${bell}" while ${off.join(' and ')} is fully safe`);
      }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('steps around a bush or rock on an empty road as soon as that way is safe, rather than waiting for it to move', () => {
    // W1-1 seed 2084817824, row 10, column 6: "A hibiscus bush is in the way. Wait." eight times
    // over 5.2 s on an empty road. Left, toward the open column, is safe at every reply from the
    // second question on (a car still passes it at the first).
    let waits = 0;
    for (let tick = 180; tick <= 1272; tick += NEXT_TICKS) {
      const s = standingAt('w1-1', 2084817824, tick, 10, 6),
        w = weigh(s),
        words = checkAheadWords(s);
      expect(judge(`w1-1 tick ${tick}`, s, w)).toEqual([]);
      if (w.moves.get('left')!.safe === w.moves.get('left')!.of) expect(words, `tick ${tick}`).toBe('A hibiscus bush is in the way. Hop left.');
      waits += Number(words.endsWith('Wait.'));
    }
    expect(waits).toBeLessThanOrEqual(1);
  });

  it('with the hop queue full in the air, never calls the way blocked and never says "Wait." where staying is not safe', () => {
    // Two hops queued behind the one in the air: a third is dropped, which is not a bush in the way.
    let checked = 0,
      hit = 0;
    for (const [id, seed] of [
      ['w1-1', 2084817824],
      ['w3-1', 2334868848],
      ['w4-1', 2724222282],
    ] as const) {
      const start = createCrossing(crossingLevel(id)!, seed, false),
        world = crossingWorld(start);
      for (let row = 1; row < 20; row++) {
        if (world.row(row).kind === 'rest' || world.row(row + 1).solid & (1 << 4)) continue;
        for (let tick = 0; tick < 1200; tick += 97) {
          let s = standingAt(id, seed, tick, row, 4);
          for (const dir of ['left', 'right', 'left'] as const) s = crossingReduce(s, { type: 'hop', direction: dir });
          if (!s.hop || s.queue.length < 2) continue;
          const words = checkAheadWords(s),
            where = `${id} row ${row} tick ${tick}: ${words}`;
          checked++;
          // Nothing more can be queued, so no hop is named: "Wait." where staying is safe until the
          // child could hop, and otherwise "Not safe here." alone, never "Wait." into a hit.
          const unsafe = harmed(s, ticksOn(s, WAIT_TICKS));
          hit += Number(unsafe);
          expect(words, where).toBe(unsafe ? 'Not safe here.' : 'Wait.');
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(hit).toBeGreaterThan(0);
  });
});

describe('Check ahead at every time a child asks again (the review\'s fifth round)', () => {
  it('looks at the same times to ask again as a child by ear does: 0.5 s, 0.575 s and 0.65 s on', () => {
    expect(ASK_WINDOW).toEqual(ASK_AGAIN);
  });

  /** The review's moments: "Wait." led somewhere 0.5 s on, and nowhere 0.65 s on, when a child by ear asks again. */
  const SHORT_WAITS: readonly [string, number, number, number, number, string][] = [
    ['w3-2', 2342310147, 13, 4, 4212, 'road'],
    ['w5-1', 2137679476, 40, 8, 29484, 'road'],
    ['w5-1', 452747075, 41, 6, 40092, 'tram track'],
    ['w5-8', 2931732644, 29, 5, 38376, 'tram track'],
  ];
  it('says "Wait." on a lane only where it leads somewhere at every time the child may ask again, 0.5 to 0.65 s on', { timeout: 300_000 }, () => {
    const bad: string[] = [];
    for (const [id, seed, row, x, tick, why] of SHORT_WAITS) {
      const s = standingAt(id, seed, tick, row, x),
        where = `${id} ${seed} row ${row} (${why}) tick ${tick}`,
        w = weigh(s),
        words = checkAheadWords(s);
      bad.push(...judge(where, s, w), ...deadEnd(where, s, w));
      // While some hop is fully safe now, a "Wait." must leave the child a way at 0.5, 0.575 and 0.65 s.
      if (checkAhead(s) === 'wait' && someHopSafe(w) && !waitLeads(s)) bad.push(`${where}: "${words}" leads nowhere at some time the child asks again (${movesOf(w)})`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  /**
   * The review's worst loops: sand, then lanes where forward rarely opens, then back to the sand,
   * once each tram or traffic cycle. Most returns to one square in 3,000 asks (about 33 minutes) at
   * 0a7eb79e. Now: 4, 1, 2 and 3, and W4-2 seed 2552346607 reaches 11. There the child waits on the
   * sand at row 14 and tries the tram track about once every two minutes; each try waits on the
   * track and hops back, safely, as the bell rings. The cap over 3,000 asks is set just above that.
   */
  const LOOP_RETURNS = 12;
  const LOOP_SEEDS: readonly [string, number, number][] = [
    ['w3-8', 60218306, 442],
    ['w3-8', 3934714950, 289],
    ['w4-8', 2528938150, 46],
    ['w6-8', 2447921019, 44],
    ['w4-2', 2552346607, 130],
  ];
  for (const [id, seed, before] of LOOP_SEEDS)
    it(`${id} seed ${seed}: from sand the child has been past, no loop back to one square more than ${LOOP_RETURNS} times in 3,000 asks (was ${before})`, { timeout: 600_000 }, () => {
      const { most, said } = follow(id, seed, 3000);
      expect(most).toBeLessThanOrEqual(LOOP_RETURNS);
      expect(said.filter((w) => waysIn(w).size > 1)).toEqual([]);
    });

  /**
   * A first visit to the sand is answered exactly as before the deeper look (0b9c1293): each row,
   * with the Islander on column `x`, asked every 97 ticks over the first 10 s. C is "Clear.", W "Wait.".
   * On every row here, the same moments from sand the child has been past are answered otherwise.
   */
  const FIRST_VISIT: readonly [string, number, number, number, string][] = [
    ['w4-2', 2552346607, 1, 4, 'CWWCCCWWWWWWWWWWWCCCCCCCC'],
    ['w4-2', 2552346607, 1, 14, 'CCCCCWWWWWWWWWWCCCCCCCCWW'],
    ['w4-2', 2552346607, 1, 20, 'WWWWWWWWWWWWWWWCCWWWWWWWW'],
    ['w4-8', 2528938150, 5, 5, 'CWWWWWWCCCCCCWWWWWWWCWWCW'],
    ['w4-8', 2528938150, 5, 10, 'CCCCCCCCWWWWWWWCCCCCCCCWW'],
    ['w3-1', 3818823347, 4, 6, 'WWWWWWWWWWWWWWWWWWWWWWWWC'],
    ['w5-1', 2205075241, 4, 9, 'WCCCCCCWWWWWWWWWWWWWWWWWW'],
    ['w6-8', 2447921019, 1, 4, 'WWWCCCWWWWCWWWCWWWWWWCCCC'],
    ['w6-8', 2447921019, 1, 7, 'CWWWWWWWWWCWWWWWWWWWWWWWW'],
  ];
  const CODE: Record<Ahead, string> = { clear: 'C', wait: 'W', back: 'B', left: 'L', right: 'R', forward: 'F', blocked: 'X' };
  it('answers a first visit to the sand exactly as before the deeper look', () => {
    let deeper = 0;
    for (const [id, seed, x, row, before] of FIRST_VISIT) {
      let s = createCrossing(crossingLevel(id as never)!, seed, false),
        first = '',
        again = '';
      for (let tick = 0; tick < 2400; tick += 97) {
        s = ticksOn(s, tick - s.tick);
        const at = { ...s, row, x, furthest: row, lastRest: row };
        first += CODE[checkAhead(at)!];
        again += CODE[checkAhead({ ...at, furthest: row + 3 })!];
      }
      expect(first, `${id} ${seed} row ${row}`).toBe(before);
      deeper += Number(again !== first);
    }
    expect(deeper).toBe(FIRST_VISIT.length);
  });

  it('with the hop queue full mid-hop before a bush or rock, names no hop: "Not safe here." where staying is not safe', () => {
    // W1-1 seed 2084817824: a hibiscus bush on row 11 ahead of column 6, a rock on row 14 ahead of
    // column 2. It said "Not safe here. Hop forward." into them, a hop the engine would drop.
    for (const [row, x] of [
      [10, 6],
      [13, 2],
    ] as const) {
      let s = standingAt('w1-1', 2084817824, 0, row, x);
      for (const dir of ['left', 'right', 'left'] as const) s = crossingReduce(s, { type: 'hop', direction: dir });
      expect([s.hop !== null, s.queue.length]).toEqual([true, 2]);
      expect(checkAheadWords(s), `row ${row} column ${x}`).toBe(harmed(s, ticksOn(s, WAIT_TICKS)) ? 'Not safe here.' : 'Wait.');
    }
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
