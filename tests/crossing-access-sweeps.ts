/**
 * Check ahead's judge (p1.11, #176) and the full by-ear sweep, shared by tests/crossing-access.test.ts
 * and `npm run prove:crossing-access` (scripts/arcade/prove-crossing-access.ts).
 *
 * The full sweep, a child by ear on every review seed, is too long for CI (program CI-time rule), so
 * the script runs it whenever the crossing changes and leaves a stamp: a hash of every source the
 * sweep imports, and what each case saw. The test checks the hashes, so changing the engine, check
 * ahead or this judge without proving again fails, and replays a fixed sample of the cases.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Direction } from '../src/arcade/games/grid/rules';
import { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import { surfaceAction } from '../src/arcade/games/crab-crossing/play/touchSurface';
import { aheadWords, checkAhead, checkAheadWords, CrossingAnnouncer, WAIT_TICKS, type Ahead } from '../src/arcade/games/crab-crossing/play/voice';
import { crossingReduce, crossingStep, crossingWorld, tau, createCrossing, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { tramBell } from '../src/arcade/games/crab-crossing/crossing/world';
import { crossingLevel, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/crab-crossing/crossing/tuning';

export const TICK = { type: 'tick' } as const;
export const FRAME_TICKS = 4;

/** Something happened to the Islander between `s` and `x`: a hit, a splash, or the end of the hearts. */
export const harmed = (s: CrossingState, x: CrossingState) => x.lives.hit > s.lives.hit || x.impact !== s.impact || x.phase === 'ending' || x.phase === 'over';
/**
 * Replies to check ahead, as a child makes them: every 1/480 s of real time from 0 to 0.5 s, twice
 * as fine as the engine's ticks and the ticks check ahead itself tries, from the round's own
 * leftover time.
 */
export const REPLY_TIMES = Array.from({ length: 241 }, (_, i) => i / 480);
/** Where a hop `dir` made `reply` seconds from `s` goes wrong: while standing, during the hop and the reaction time, or not at all. */
export function moveAt(s: CrossingState, reply: number, dir: Direction): 'standing' | 'hop' | null {
  const at = reply ? crossingStep(s, TICK, reply) : s;
  if (harmed(s, at)) return 'standing';
  const started = crossingReduce(at, { type: 'hop', direction: dir }),
    after = crossingStep(started, TICK, ((at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND);
  return harmed(at, after) ? 'hop' : null;
}
export const forwardAt = (s: CrossingState, reply: number) => moveAt(s, reply, 'up');
/** The round at `tick` with the Islander standing on `row` at column `x`, as the review placed them. */
export function standingAt(id: string, seed: number, tick: number, row: number, x: number): CrossingState {
  let s = createCrossing(crossingLevel(id as never)!, seed, false);
  while (s.tick < tick) s = crossingStep(s, TICK, Math.min(TICKS_PER_SECOND, tick - s.tick) / TICKS_PER_SECOND);
  const world = crossingWorld(s);
  let rest = row;
  while (rest > 0 && world.row(rest).kind !== 'rest') rest--;
  return { ...s, row, x, furthest: row, lastRest: rest };
}
/** Every way an utterance can name: one breath names one at most. */
export const WAYS = /Hop left or right\.|Clear\.|Wait\.|Hop (?:left|right|back|forward)\.|Hop off the track\./g;
export const waysIn = (words: string) => new Set(words.match(WAYS) ?? []);
/** What is wrong with check ahead's answer at `s`, by the engine: "Clear." into a hop hit at any reply time, or "Wait." where standing is hit within a second. */
export function untrue(s: CrossingState): string | null {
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
export type Weighed = { moves: Map<Direction, { safe: number; of: number }>; waitSafe: boolean };
export const SAMPLES = Array.from({ length: 481 }, (_, i) => i / 960);
/** `s` after exactly `n` ticks, a second at a time (the engine takes at most a second in one step). */
export function ticksOn(s: CrossingState, n: number): CrossingState {
  let at = s;
  for (let left = n; left > 0; left -= TICKS_PER_SECOND) at = crossingStep({ ...at, carry: 0 }, TICK, Math.min(left, TICKS_PER_SECOND) / TICKS_PER_SECOND);
  return n > 0 ? { ...at, carry: s.carry } : s;
}
export function goesTo(s: CrossingState, dir: Direction): CrossingState | null {
  const started = crossingReduce(s, { type: 'hop', direction: dir });
  return started.event !== s.event && started.cue === 'blocked' ? null : started;
}
/** A hop from standing at `at` that lands and stands the reaction time unhurt: the moment after, or null. */
export function landsSafely(at: CrossingState, dir: Direction): CrossingState | null {
  const started = goesTo(at, dir);
  if (!started) return null;
  const after = ticksOn(started, HOP_TICKS + REACTION_TICKS);
  return harmed(at, after) ? null : after;
}
export function carriesOnFrom(after: CrossingState): boolean {
  if (after.phase !== 'play' || crossingWorld(after).row(after.row).kind === 'rest') return true;
  if (!harmed(after, ticksOn(after, WAIT_TICKS))) return true;
  return (['up', 'down'] as const).some((dir) =>
    [0, 0.25, 0.5].some((d) => {
      const at = ticksOn(after, d * TICKS_PER_SECOND);
      return !harmed(after, at) && landsSafely(at, dir) !== null;
    }),
  );
}
export function weigh(s: CrossingState): Weighed {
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
export const NAMED: Record<Ahead, Direction | 'wait' | null> = { clear: 'up', forward: 'up', back: 'down', left: 'left', right: 'right', wait: 'wait', blocked: null };
/**
 * What breaks the brief's rules in check ahead's answer at `s` (a standing moment):
 * (a) when any move is fully safe, it names a fully safe one, or "Wait." where waiting is safe;
 * (b) when none is, it names a move safe at the most reply ticks and says "Not safe here.";
 * (c) never "Clear." into a hit, never "Wait." while about to be hit, never two ways in one breath.
 */
export function judge(where: string, s: CrossingState, w = s.hop || s.phase !== 'play' ? null : weigh(s)): string[] {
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
export const HEAR_TICKS = Math.round(0.35 * TICKS_PER_SECOND),
  NEXT_TICKS = HEAR_TICKS + Math.round(0.3 * TICKS_PER_SECOND);
/** Staying this long is a wait worth taking whatever comes after (check ahead's LONG_TICKS, 3 s). */
export const LONG_STAY = 3 * TICKS_PER_SECOND;
/**
 * A child who hears "Wait." asks again 0.5 to 0.65 s later (by ear: 0.35 s to hear it, 0.3 s more),
 * looked at the start, the middle and the end of that window, as check ahead's ASK_WINDOW is.
 */
export const ASK_AGAIN = [0.5, 0.575, 0.65].map((t) => Math.round(t * TICKS_PER_SECOND));
export const HOPS: Record<Ahead, Direction | null> = { clear: 'up', forward: 'up', back: 'down', left: 'left', right: 'right', wait: null, blocked: null };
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
export const RETURNS = 10;
export const someHopSafe = (w: Weighed) => [...w.moves.values()].some((m) => m.safe === m.of);
/** A hop fully safe at `s` that gets the Islander somewhere: on a track whose bell rings, only forward or back, since sideways stays on it. */
export function wayOn(s: CrossingState, w: Weighed): boolean {
  const row = crossingWorld(s).row(s.row),
    ringing = row.kind === 'tram' && tramBell(row, tau(s));
  return [...w.moves].some(([dir, m]) => m.safe === m.of && (!ringing || dir === 'up' || dir === 'down'));
}
export const movesOf = (w: Weighed) => [...w.moves].map(([d, m]) => `${d} ${m.safe}/${m.of}`).join(', ');
/** Ticks standing at `s` stays safe, up to `limit`. */
export function stayOf(s: CrossingState, limit: number): number {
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
export function waitLeads(s: CrossingState, stay = stayOf(s, LONG_STAY), seen = new Map<number, boolean>()): boolean {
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
export const followed = (s: CrossingState, dir: Direction) => ticksOn(crossingReduce(ticksOn(s, HEAR_TICKS), { type: 'hop', direction: dir }), HOP_TICKS);
/**
 * Whether `option` from `s` leads somewhere. Waiting does where standing leads somewhere
 * (`waitLeads`). A hop does where, as the child lands and asks again, they are finished, on a rest
 * strip, have a fully safe hop, or can wait and that wait leads somewhere.
 */
export function leadsSomewhere(s: CrossingState, option: Direction | null): boolean {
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
export function deadEnd(where: string, s: CrossingState, w = s.hop || s.phase !== 'play' ? null : weigh(s)): string[] {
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


/** Frames of 1/60 s up to `tick` exactly, so a hop made then starts on the tick the plan chose. */
export function stepTo(run: CrossingRun, tick: number, each?: () => void) {
  while (run.state.tick < tick && (run.state.phase === 'play' || run.state.phase === 'ending')) {
    run.step(Math.min(FRAME_TICKS, tick - run.state.tick) / TICKS_PER_SECOND);
    each?.();
  }
}
export const wait = (run: CrossingRun, seconds: number, each?: () => void) => stepTo(run, run.state.tick + Math.round(seconds * TICKS_PER_SECOND), each);

/**
 * A child who goes only by the words, as by ear above, on the seeds the review found going back
 * and forth. Returns the most times one square was reached again without a new row, and every
 * utterance VoiceOver made.
 */
export function follow(id: string, seed: number, asks: number) {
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

/** A child who goes only by the words, as by ear: every moment they ask at is judged, and the most returns to one square without progress counted. */
export function byEarJudged(where: string, start: CrossingRun, asks: number) {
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
export const runOf = (level: CrossingLevel | 'endless', seed: number, helper = false) => {
  const run = new CrossingRun(level, seed, helper);
  run.configure({ active: true, helper, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  return run;
};
/**
 * One level of every world, the review's seeds, Helper on, and deep in Endless: runs that keep
 * moving (rows, lanes, tram tracks), never a run that waits on the first sand.
 */
export const PLAYS: readonly [string, CrossingLevel | 'endless', number, boolean][] = [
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

/**
 * The review's worst loops: sand, then lanes where forward rarely opens, then back to the sand,
 * once each tram or traffic cycle. Most returns to one square in 3,000 asks (about 33 minutes) at
 * 0a7eb79e. Now: 4, 1, 2 and 3, and W4-2 seed 2552346607 reaches 11. There the child waits on the
 * sand at row 14 and tries the tram track about once every two minutes; each try waits on the
 * track and hops back, safely, as the bell rings. The cap over 3,000 asks is set just above that.
 */
export const LOOP_RETURNS = 12;
export const LOOP_SEEDS: readonly [string, number, number][] = [
  ['w3-8', 60218306, 442],
  ['w3-8', 3934714950, 289],
  ['w4-8', 2528938150, 46],
  ['w6-8', 2447921019, 44],
  ['w4-2', 2552346607, 130],
];
/** What one case of the full sweep saw, recorded in the stamp; the sample in check must see it again. */
export type Seen = Readonly<Record<string, string | number>>;
const seenOf = (state: CrossingState, most: number): Seen => ({ phase: state.phase, row: state.row, furthest: state.furthest, tick: state.tick, hits: state.lives.hit, most });
export type SweepCase = { name: string; prove: () => { problems: string[]; seen: Seen } };

/**
 * (a), (b), (c) and (e) at every moment a child by ear asks, in every world, with Helper on and deep
 * in Endless, retreating only where it must, and no square reached more than RETURNS times.
 */
const HOLDS: SweepCase[] = [
  ...PLAYS.map(([where, level, seed, helper]): SweepCase => ({
    name: `holds ${where} ${seed}`,
    prove: () => {
      const r = byEarJudged(`${where} ${seed}`, runOf(level, seed, helper), 250);
      return { problems: [...r.bad, ...(r.most > RETURNS ? [`${where} ${seed}: a square reached ${r.most} times, at row ${r.state.row}`] : [])], seen: seenOf(r.state, r.most) };
    },
  })),
  {
    name: 'holds endless deep',
    prove: () => {
      // Deep in Endless: from row 150, where the lanes are fastest.
      const deep = runOf('endless', crossingSeed('endless', 3));
      const world = crossingWorld(deep.state);
      let rest = 150;
      while (world.row(rest).kind !== 'rest') rest++;
      deep.state = { ...deep.state, row: rest, x: 4, furthest: rest, lastRest: rest };
      const r = byEarJudged('endless deep', deep, 250);
      return { problems: [...r.bad, ...(r.most > RETURNS ? [`endless deep: a square reached ${r.most} times`] : [])], seen: seenOf(r.state, r.most) };
    },
  },
];

/**
 * The sand the review found stalling: W3-1 seed 3818823347 and W4-1 seed 2724222282 waited on the
 * sand at row 6 for good. Every W1-1 seed is cleared with no bump. W2-8 seed 4271103357 with Helper
 * on, row 13: from row 14 a forward hop is safe for at most 134 ticks in a row, but that stretch
 * always opens 90 to 100 ticks after the last moment a "Wait." on row 14 is true. A child sent onto
 * row 14 would be told "Hop back." in between. It waits on the sand, and every answer on the way
 * there is true (one honest retreat, at row 10, where waiting led nowhere and the way back was safe).
 */
const STALLING: SweepCase[] = [
  ...([
    ['w3-1', 3818823347],
    ['w4-1', 2724222282],
  ] as const).map(([id, seed]): SweepCase => ({
    name: `stalling ${id} ${seed}`,
    prove: () => {
      const r = byEarJudged(`${id} ${seed}`, runOf(crossingLevel(id)!, seed), 600);
      return { problems: [...r.bad, ...(r.state.furthest > 6 ? [] : [`${id} ${seed}: stalled at row ${r.state.furthest}`])], seen: seenOf(r.state, r.most) };
    },
  })),
  ...crossingLevel('w1-1')!.seeds.map((seed): SweepCase => ({
    name: `stalling w1-1 ${seed}`,
    prove: () => {
      const r = byEarJudged(`w1-1 ${seed}`, runOf(crossingLevel('w1-1')!, seed), 600);
      return { problems: r.state.phase === 'cleared' && r.state.lives.hit === 0 ? [] : [`w1-1 ${seed}: ${r.state.phase} with ${r.state.lives.hit} bumps`], seen: seenOf(r.state, r.most) };
    },
  })),
  {
    name: 'stalling w2-8 Helper 4271103357',
    prove: () => {
      const r = byEarJudged('w2-8 Helper', runOf(crossingLevel('w2-8')!, 4271103357, true), 200),
        got = [r.state.phase, r.state.furthest, r.state.lives.hit, r.most];
      return { problems: [...r.bad, ...(JSON.stringify(got) === JSON.stringify(['play', 13, 0, 2]) ? [] : [`w2-8 Helper: ended ${JSON.stringify(got)}, not ["play",13,0,2]`])], seen: seenOf(r.state, r.most) };
    },
  },
];

/** The review's worst loops over 3,000 asks, at most LOOP_RETURNS returns to one square, and never two ways in one breath. */
const LOOPS: SweepCase[] = LOOP_SEEDS.map(([id, seed, before]): SweepCase => ({
  name: `loops ${id} ${seed} (was ${before})`,
  prove: () => {
    const { most, said, state } = follow(id, seed, 3000);
    return {
      problems: [...(most > LOOP_RETURNS ? [`${id} ${seed}: a square reached ${most} times in 3,000 asks`] : []), ...said.filter((w) => waysIn(w).size > 1).map((w) => `${id} ${seed}: two ways: ${w}`)],
      seen: seenOf(state, most),
    };
  },
}));

/**
 * A landing that meets the tram's bell names one way in one breath: on the sand, on a road, and on
 * the track. The review's landings, each said two ways at once before:
 *   "Tram line ahead. Clear. Tram bell ahead. Wait." (sand or road before the track),
 *   "Water ahead. Wait. Tram bell! Hop off the track." (landing on the track as its bell starts),
 *   "Tram line ahead. Not safe here. Hop back. Tram bell ahead. Wait." (road before the track).
 * Across them all, the bell is heard more often than there are landings.
 */
export const LANDINGS: readonly [string, number, number, number][] = [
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
const BELLS: SweepCase[] = LANDINGS.map(([id, seed, row, tick]): SweepCase => ({
  name: `bell ${id} ${seed} row ${row} tick ${tick}`,
  prove: () => {
    const problems: string[] = [];
    let bells = 0;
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
        if (waysIn(words).size > 1) problems.push(`${id} ${seed} row ${row} x ${x} tick ${next.tick}: two ways: ${words}`);
        // A car on this road puts the Islander back where they stood: only the words are looked at.
        s = next.impact === s.impact ? next : { ...next, impact: s.impact, lives: s.lives, phase: 'play', ending: 0, row, x, hop: null, ride: null, queue: [] };
      }
    }
    return { problems, seen: { bells } };
  },
}));

/** Whether a hop `dir` from `s` is safe at every reply time, as the test sees it: twice as fine as check ahead looks. */
export const safeAtEveryReply = (s: CrossingState, dir: Direction) => REPLY_TIMES.every((r) => moveAt(s, r, dir) === null);
/**
 * On any lane with something straight ahead, never a way that is hit while another is safe: the
 * first two seeds of five levels, every road or tram track (below row 60) before a blocker, every
 * 30 ticks over 8 s. Every case must ask: one that asks nothing proves nothing, so it fails. Worlds
 * 4 and 6 have no such lane on any seed (an open row always comes before World 4's clumps, and
 * World 6's sandbars are bare), so they can't be used here. Both seeds of W3-5 and of W5-3 ask on
 * roads and on tram tracks.
 */
const LANES: SweepCase[] = (['w1-1', 'w1-4', 'w1-5', 'w3-5', 'w5-3'] as const).flatMap((id) =>
  crossingLevel(id)!.seeds.slice(0, 2).map((seed): SweepCase => ({
    name: `lane ${id} ${seed}`,
    prove: () => {
      const bad: string[] = [],
        level = crossingLevel(id)!;
      let asked = 0;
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
      if (!asked) bad.push(`lane ${id} ${seed}: asked 0 moments, so it proves nothing: choose a level and seed with a blocker straight ahead of a lane`);
      return { problems: bad, seen: { asked } };
    },
  })),
);

/** Every case of the full sweep, in the order the script proves them. */
export const SWEEP_CASES: readonly SweepCase[] = [...HOLDS, ...STALLING, ...LOOPS, ...BELLS, ...LANES];
/** What the full sweep must see across its cases, from what each saw: the bell heard more often than there are landings, and over 100 lane moments asked. */
export function sweepTotalsProblems(cases: Readonly<Record<string, Seen>>): string[] {
  const sum = (prefix: string, key: string) => Object.entries(cases).filter(([name]) => name.startsWith(prefix)).reduce((n, [, seen]) => n + Number(seen[key] ?? 0), 0),
    bells = sum('bell ', 'bells'),
    asked = sum('lane ', 'asked');
  return [...(bells > LANDINGS.length ? [] : [`the bell was heard ${bells} times over ${LANDINGS.length} landings`]), ...(asked > 100 ? [] : [`only ${asked} lane moments asked`])];
}

export const STAMP_FILE = 'tests/fixtures/crossing-access-stamp.json';
/** The script that proves the sweep; with every file it imports, it is what the stamp hashes. */
export const PROOF_ROOT = 'scripts/arcade/prove-crossing-access.ts';
export type AccessStamp = { version: 1; sources: Record<string, string>; result: { cases: Record<string, Seen>; cpuSeconds: number } };

export const repoPath = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/**
 * Every repo file the proof runs, by following relative imports from PROOF_ROOT (type-only imports
 * left out: they change nothing that runs). A new import is hashed as soon as it is added.
 */
export function proofSources(): string[] {
  const root = repoPath(''),
    seen = new Set<string>(),
    todo = [repoPath(PROOF_ROOT)];
  const IMPORT = /^\s*(?:import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/gm;
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const base = join(dirname(file), spec),
        found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((s) => base + s).find((p) => /\.tsx?$/.test(p) && existsSync(p));
      if (!found) throw new Error(`${relative(root, file)}: cannot find ${spec}`);
      todo.push(found);
    }
  }
  return [...seen].map((f) => relative(root, f).split('\\').join('/')).sort();
}

/** sha256 of each source, line endings made plain first. */
export function sourceHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const path of proofSources()) out[path] = createHash('sha256').update(readFileSync(repoPath(path), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
  return out;
}
