/**
 * What VoiceOver says during a crossing round (spec: Controls and access). Pure: the round's states
 * go in, a few short, kind words come out, and only when something happens: a landing, the tram's
 * bell, a hit, a heart, a goal. Never one on every frame.
 *
 * "Check ahead" never copies a rule. It plays the hop through the engine itself and looks at what
 * happened, so its "clear" or "wait" is the game's own answer, true for a reply at any tick of the
 * half second after it. When waiting where the Islander stands is not safe for long (a car coming
 * down this road, the tram's bell), it says to hop back, or along a log, while that way is open.
 * Every answer names one way, and one breath never names two.
 */
import type { Direction } from '../../grid/rules';
import { crossingIn, crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { crossingLevel } from '../crossing/levels';
import { COLS, HOP_TICKS, QUEUE_MAX, REACTION_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import { isSolid, stoneAt, tramBell, type BlockerKind, type Row, type World } from '../crossing/world';
import { describeCountingStep } from './learning';

/**
 * Go, wait, hop back or to one side because staying is not safe, hop forward because that is the
 * least bad way when none is safe ("forward", never "clear"), or step aside from what stands in the way.
 */
export type Ahead = 'clear' | 'wait' | 'back' | 'left' | 'right' | 'forward' | 'blocked';

const TICK = { type: 'tick' } as const;
const UP = { type: 'hop', direction: 'up' } as const;
/**
 * A child hears the answer, then double-taps, at once or up to half a second later. Every reply
 * tick in that half second is tried: an answer holds for all of them, never for a few samples.
 */
export const REPLY_SECONDS = 0.5;
const REPLY_TICKS = Math.round(REPLY_SECONDS * TICKS_PER_SECOND);
/** How long "wait" must keep the Islander safe where they stand: until they could ask again and hop. */
const WAIT_TICKS = REPLY_TICKS + HOP_TICKS + REACTION_TICKS;
/** On a lane, staying put this long is always worth a "wait". */
const LONG_TICKS = 3 * TICKS_PER_SECOND;
/** A child who hears "wait" asks again within this long. */
const ASK_TICKS = REPLY_TICKS;
/** The later questions a long wait is made of, each with its whole reply time inside it. */
const WAIT_LATER = Array.from({ length: Math.floor((LONG_TICKS - REPLY_TICKS) / ASK_TICKS) }, (_, k) => (k + 1) * ASK_TICKS);
/** After landing and the proving bot's reaction time, a way on or back that is safe at any of these. */
const ESCAPE_SECONDS = [0, 0.25, 0.5] as const;
/** Where a hop lands changes slowly: whether the Islander can carry on from there is asked every this many reply ticks. */
const CARRY_TICKS = 12;
/** How far a rough look follows where hops land: the landing, and the one after it. */
const LOOK_ON = 2;
/** Where a rough look asks whether a forward hop leads on: at once, mid-reply and at the end of the reply time. */
const LOOK_REPLIES = [0, REPLY_TICKS / 2, REPLY_TICKS].map(Math.round);

/** The round's rules over its own world, built once for each question. */
type Rules = ReturnType<typeof crossingIn>;

/** `s` after exactly `n` ticks: the moment a reply that comes `n` ticks from now meets the engine. */
const later = (e: Rules, s: CrossingState, n: number): CrossingState => (n > 0 ? { ...e.step({ ...s, carry: 0 }, TICK, n / TICKS_PER_SECOND), carry: s.carry } : s);

/** Something happened to the Islander between `a` and `b`: a hit, a splash, or the end of the hearts. */
const hurt = (a: CrossingState, b: CrossingState) => b.impact !== a.impact || b.lives.hit !== a.lives.hit || b.phase === 'ending' || b.phase === 'over';

/** The row the Islander stands on, or the one the hop in the air lands on. */
const standRow = (s: CrossingState) => (s.hop ? s.hop.toRow : s.row);
const standCol = (s: CrossingState) => Math.max(0, Math.min(COLS - 1, Math.round(s.hop ? s.hop.toX : s.x)));

type Try = { result: 'safe' | 'hit' | 'blocked'; after: CrossingState; land?: CrossingState };
/** A hop started `delay` seconds from `s`, played by the engine until it lands and the Islander has stood a moment. */
function tryHop(e: Rules, s: CrossingState, direction: Direction, delay = 0): Try {
  const at = later(e, s, Math.round(delay * TICKS_PER_SECOND));
  if (hurt(s, at)) return { result: 'hit', after: at };
  // A hop asked for in the air waits its turn behind the ones queued; past QUEUE_MAX it is dropped.
  if (at.hop && at.queue.length >= QUEUE_MAX) return { result: 'blocked', after: at };
  const started = e.reduce(at, { type: 'hop', direction });
  if (started.event !== at.event && started.cue === 'blocked') return { result: 'blocked', after: at };
  const ticks = (at.hop ? HOP_TICKS - at.hop.t + at.queue.length * HOP_TICKS : 0) + HOP_TICKS,
    land = later(e, started, ticks),
    after = later(e, land, REACTION_TICKS);
  if (hurt(at, after)) return { result: 'hit', after };
  if (after.phase === 'cleared' || !at.hop) return { result: 'safe', after, land };
  // From the air the hop starts when the ones before it land: it moved if it made a start and a
  // landing (two events) beyond what the round does without it, never a bump at a rock or the edge.
  return { result: after.event - later(e, at, ticks + REACTION_TICKS).event >= 2 ? 'safe' : 'blocked', after, land };
}

/**
 * After a hop and the reaction time, the Islander still has a safe move: a rest strip, a place to
 * wait, or a hop on or back that is safe then or a moment later. A hop that lands in a trap is not safe.
 */
function carriesOn(e: Rules, world: World, s: CrossingState): boolean {
  if (s.phase !== 'play' || world.row(s.row).kind === 'rest') return true;
  if (!hurt(s, later(e, s, WAIT_TICKS))) return true;
  return (['up', 'down'] as const).some((dir) => ESCAPE_SECONDS.some((d) => tryHop(e, s, dir, d).result === 'safe'));
}

/**
 * A hop forward is worth making only if check ahead, asked as it lands, lets the child on at once:
 * forward, a step toward the open way, or a long safe wait that ends with a way on. An answer that
 * sends them back, or a short wait on a lane that ends in "Hop back.", would take them back and
 * forth over the same lane. Asked roughly (every fourth reply tick, and one landing further at
 * most, LOOK_ON): this only chooses between "Clear." and the other answers, and never makes a hop
 * that is not safe sound safe.
 */
function goesOn(e: Rules, world: World, land: CrossingState, depth = 1): boolean {
  if (land.phase !== 'play' || world.row(standRow(land)).kind === 'rest') return true;
  const a = decide(e, world, land, false, depth);
  switch (a.ahead) {
    case 'back':
      return false;
    case 'wait':
      // Only a long wait that ends with a way on.
      return a.long;
    case 'left':
    case 'right':
      return a.inWay || land.ride !== null;
    default:
      return true;
  }
}

/**
 * One question to check ahead: the round as it will be each tick from now, worked out once and
 * shared by every move it weighs. `at(n)` is the moment a reply `n` ticks from now meets the engine.
 */
class Moments {
  private readonly states: CrossingState[];
  constructor(
    readonly e: Rules,
    readonly world: World,
    readonly now: CrossingState,
    /** Every reply tick and the look further on, for an answer; or every fourth one and no further, for a rough look. */
    readonly fine = true,
  ) {
    this.states = [now];
  }
  at(n: number): CrossingState {
    while (this.states.length <= n) this.states.push(later(this.e, this.states[this.states.length - 1], 1));
    return this.states[n];
  }
  /** Ticks from now the Islander stays safe standing where they are (or where the hop in the air lands), up to `limit`. */
  stay(limit: number): number {
    for (let n = 1; n <= limit; n++) {
      const s = this.at(n);
      if (hurt(this.now, s)) return n - 1;
      if (s.phase !== 'play') return limit;
    }
    return limit;
  }
}

/** Every reply tick of the half second, the ends and middles first: a way that fails usually fails early in this order. */
const REPLY_ORDER: readonly number[] = (() => {
  const order = [0, REPLY_TICKS],
    seen = new Set(order);
  for (let step = REPLY_TICKS; step > 1; step = Math.ceil(step / 2))
    for (let n = Math.floor(step / 2); n < REPLY_TICKS; n += step)
      if (!seen.has(n)) {
        seen.add(n);
        order.push(n);
      }
  for (let n = 0; n <= REPLY_TICKS; n++) if (!seen.has(n)) order.push(n);
  return order;
})();
/** Every fourth reply tick of the half second, for a rough look. */
const SOME_REPLIES: readonly number[] = REPLY_ORDER.filter((n) => n % 4 === 0);

/** A hop made `n` ticks after `from`: safe only if the Islander stands safely until then, lands safely and can carry on. */
function replyAt(m: Moments, from: number, n: number, dir: Direction): Try['result'] {
  const at = m.at(from + n);
  if (hurt(m.at(from), at)) return 'hit';
  const t = tryHop(m.e, at, dir);
  // The hop itself is tried at every tick; whether the Islander can carry on is asked every CARRY_TICKS.
  if (t.result !== 'safe' || n % CARRY_TICKS !== 0 || !m.fine) return t.result;
  return carriesOn(m.e, m.world, t.after) ? 'safe' : 'hit';
}
/** A hop `dir` asked for `from` ticks from now is safe at every reply tick of the half second. */
const everyReply = (m: Moments, dir: Direction, from = 0) => (m.fine ? REPLY_ORDER : SOME_REPLIES).every((n) => replyAt(m, from, n, dir) === 'safe');
/** A forward hop already safe at every reply tick also leads on wherever it lands, looked at three reply times (LOOK_REPLIES). */
const leadsOn = (m: Moments, depth: number) => LOOK_REPLIES.every((n) => goesOn(m.e, m.world, tryHop(m.e, m.at(n), 'up').land!, depth + 1));
/** How many of the reply ticks, every fourth one counted, a hop `dir` is safe at: only to pick the least bad way when none is safe. */
function mostReplies(m: Moments, dir: Direction): number {
  let safe = 0;
  for (let n = 0; n <= REPLY_TICKS; n += 4) if (replyAt(m, 0, n, dir) === 'safe') safe++;
  return safe;
}
/**
 * The later questions worth waiting for, in ticks from now: the next time the child asks, and the
 * last time they can ask while staying is still safe until they could hop. Never more than these two.
 */
function laterAsks(stay: number): number[] {
  const last = stay - WAIT_TICKS;
  return last <= 0 ? [] : last <= ASK_TICKS ? [last] : [ASK_TICKS, last];
}

/**
 * The side to step to when something stands straight ahead: toward the nearest column with the
 * row ahead open, looking outward each way until the edge or something solid on this row.
 * Always the same side from the same square, so the steps lead somewhere and never back and forth.
 */
function openSide(world: World, s: CrossingState): 'left' | 'right' | null {
  const here = world.row(standRow(s)),
    next = world.row(standRow(s) + 1),
    col = standCol(s),
    shut = { left: false, right: false };
  for (let d = 1; d < COLS; d++)
    for (const [side, c] of [
      ['left', col - d],
      ['right', col + d],
    ] as const) {
      if (shut[side]) continue;
      if (c < 0 || c >= COLS || isSolid(here, c)) shut[side] = true;
      else if (!isSolid(next, c)) return side;
    }
  return null;
}

/**
 * Check ahead's whole answer: the way, whether something stands straight ahead, the side to step
 * to then, and whether staying is safe for a long while.
 */
type Answer = { ahead: Ahead; inWay: boolean; side: 'left' | 'right' | null; long: boolean };
const toAhead = (dir: Direction): Ahead => (dir === 'down' ? 'back' : dir === 'up' ? 'forward' : dir);

/**
 * Check ahead's answer at `s`. `fine` is the answer itself, tried at every reply tick; a rough
 * look (`fine` false, `depth` landings on) only tells whether a hop leads somewhere.
 */
function decide(e: Rules, world: World, s: CrossingState, fine = true, depth = 0): Answer {
  let long = true;
  const answer = (ahead: Ahead, inWay = false, side: 'left' | 'right' | null = null): Answer => ({ ahead, inWay, side, long });
  if (crossingView(s).counting) {
    const started = e.reduce(s, UP);
    return started.event !== s.event && started.cue === 'blocked' ? answer('blocked', true, openSide(world, s)) : answer('clear');
  }
  const here = world.row(standRow(s)),
    next = world.row(standRow(s) + 1),
    inWay = tryHop(e, s, 'up').result === 'blocked';
  // On a rest strip nothing moves: step aside toward the open way.
  if (inWay && here.kind === 'rest') return answer('blocked', true, openSide(world, s));
  const m = new Moments(e, world, s, fine),
    stay = m.stay(LONG_TICKS),
    // The tram's bell on the row ahead says wait; check ahead never says otherwise while waiting is safe.
    bell = stay >= WAIT_TICKS && tramBell(next, tau(s)),
    // On a track whose bell rings, the way off is taken while it is open, never waited for.
    ringing = here.kind === 'tram' && tramBell(here, tau(s)),
    // Safe at every reply tick; worth saying "Clear." for only if it also leads on (goesOn), unless nothing else is safe.
    clear = !inWay && !bell && everyReply(m, 'up');
  long = stay >= LONG_TICKS;
  // From a rest strip "Clear." also needs the hop to lead on (goesOn), or the child would go back
  // and forth over the lane ahead. On a lane a safe way on is taken. A rough look follows the
  // landing one hop further (LOOK_ON).
  if (clear && (fine ? here.kind !== 'rest' || leadsOn(m, depth) : depth >= LOOK_ON || leadsOn(m, depth))) return answer('clear');
  if (long && !inWay) {
    // A rough look also asks whether the long wait ends with a way on: a question every half second while staying is safe.
    if (!fine) long = WAIT_LATER.some((from) => everyReply(m, 'up', from) && (depth >= LOOK_ON || goesOn(e, world, tryHop(e, m.at(from), 'up').land!, depth + 1)));
    return answer('wait');
  }
  const back = tryHop(e, s, 'down').result !== 'blocked';
  let ways: Direction[];
  if (inWay) {
    // On a lane with something straight ahead: toward the open way, waiting for it while staying is safe; else the other side or back.
    const toward = openSide(world, s);
    if (toward) {
      if (everyReply(m, toward)) return answer(toward, true);
      if (stay >= WAIT_TICKS && !ringing && laterAsks(stay).some((from) => everyReply(m, toward, from))) return answer('wait', true);
    }
    ways = [...(['left', 'right'] as const).filter((d) => d !== toward), 'down'];
  } else {
    // Sideways only along a ride, away from its edge, or where the way back is shut.
    ways = s.ride || !back ? ['down', 'left', 'right'] : ['down'];
  }
  const open = ways.find((dir) => everyReply(m, dir));
  if (open) {
    // Wait only if a way on or off will still open at a later question while staying is still safe;
    // otherwise take this one now, before it closes.
    if (!inWay && !ringing) for (const from of laterAsks(stay)) if (everyReply(m, 'up', from) || ways.some((dir) => everyReply(m, dir, from))) return answer('wait');
    return answer(toAhead(open), inWay);
  }
  if (stay >= WAIT_TICKS) return answer('wait', inWay);
  if (clear) return answer('clear');
  // No way is safe at every reply tick and staying is not safe either: the way safe at most of
  // them. Never "clear", and never "wait" where waiting is hit. Forward onto a rest strip counts,
  // and wins a tie with back, so a child is never sent back and forth over the same lane.
  const tries: Direction[] = [...(!inWay && next.kind === 'rest' ? (['up'] as const) : []), ...ways.filter((dir) => dir !== 'down' || back)];
  let best: Direction | null = null,
    most = -1;
  for (const dir of tries) {
    if (dir !== 'down' && dir !== 'up' && tryHop(e, s, dir).result === 'blocked') continue;
    const n = mostReplies(m, dir);
    if (n > most) [best, most] = [dir, n];
  }
  return best ? answer(toAhead(best), inWay) : answer('wait', inWay);
}

/** One answer per moment: a landing's words and the "Check ahead" that follows share it. */
let last: { key: string; answer: Answer | null } | null = null;
const momentKey = (s: CrossingState) =>
  `${s.level}|${s.seed}|${s.helper}|${s.phase}|${s.tick}|${s.event}|${s.row}|${s.x}|${s.furthest}|${s.lastRest}|${s.lives.hit}|${s.lives.invulnerable}|${s.queue.join()}|${s.ride ? `${s.ride.item},${s.ride.offset}` : ''}|${s.hop ? `${s.hop.dir},${s.hop.t}` : ''}`;

/** The round's world and its rules, built once for each question rather than on every step. */
function rulesOf(s: CrossingState): { world: World; e: Rules } {
  const world = crossingWorld(s);
  return { world, e: crossingIn(world, s.level === 'endless' ? null : (crossingLevel(s.level) ?? null)) };
}

function answerAt(s: CrossingState): Answer | null {
  if (s.phase !== 'play') return null;
  const key = momentKey(s);
  if (last?.key === key) return last.answer;
  const { world, e } = rulesOf(s),
    answer = decide(e, world, s);
  last = { key, answer };
  return answer;
}

/** What a hop asked for now comes to, by the engine, as check ahead weighs it: safe, hit, or going nowhere. */
export const hopOutcome = (s: CrossingState, direction: Direction): Try['result'] => tryHop(rulesOf(s).e, s, direction).result;

/**
 * The answer to "Check ahead" from the same rules the game uses. "Clear" holds for a hop made at
 * any tick of the reply time; "wait" holds only where the Islander is safe until they can ask
 * again and hop. Number Lagoon has no traffic: a stone straight ahead is clear and water is
 * blocked, and the answer never tells a right stone from a wrong one.
 */
export const checkAhead = (s: CrossingState): Ahead | null => answerAt(s)?.ahead ?? null;

const BLOCKERS: Record<BlockerKind, string> = { palm: 'A palm', hibiscus: 'A hibiscus bush', boulder: 'A rock' };
function rowName(row: Row): string {
  switch (row.kind) {
    case 'rest':
      return row.ground === 'grass' ? 'Grass' : 'Sand';
    case 'road':
      return 'Road';
    case 'tram':
      return 'Tram line';
    case 'water':
      return 'Water';
    default:
      return 'Stones';
  }
}

/** The one way an answer names. "Not safe here." only where nothing else has said why to move. */
function wayWords(a: Answer, why: boolean): string {
  switch (a.ahead) {
    case 'clear':
      return 'Clear.';
    case 'wait':
      return 'Wait.';
    case 'blocked':
      return a.side ? `Hop ${a.side}.` : 'Hop left or right.';
    default:
      return `${why ? 'Not safe here. ' : ''}Hop ${a.ahead}.`;
  }
}

/** Where the tram's bell has just started, from the Islander: on their row, the row ahead, or two ahead. */
export type Bell = 'here' | 'ahead' | 'far';

/**
 * What is straight ahead and the one way to go, in a few words: "Road ahead. Wait." With a bell
 * that has just started, the bell leads and the way is still the one answer: "Tram bell ahead. Wait."
 */
export function aheadWords(s: CrossingState, bell: Bell | null = null): string {
  const a = answerAt(s);
  if (!a) return '';
  const next = crossingWorld(s).row(standRow(s) + 1);
  if (a.inWay) {
    const blocker = next.blockers.find((b) => b.col === standCol(s));
    const words = `${blocker ? BLOCKERS[blocker.kind] : 'Something'} is in the way. ${wayWords(a, false)}`;
    return bell === 'here' ? `Tram bell! ${words}` : bell ? `Tram bell. ${words}` : words;
  }
  if (bell === 'here') return `Tram bell! ${a.ahead === 'clear' ? `${rowName(next)} ahead. ` : ''}${wayWords(a, false)}`;
  if (bell === 'ahead') return `Tram bell ahead. ${wayWords(a, true)}`;
  return `${bell === 'far' ? 'Tram bell. ' : ''}${rowName(next)} ahead. ${wayWords(a, true)}`;
}

/** The number straight ahead in Number Lagoon, or what to do when there is only water. */
function numberAhead(s: CrossingState): string {
  const lagoon = crossingView(s).lagoon;
  if (!lagoon) return '';
  const next = crossingWorld(s).row(standRow(s) + 1);
  if (next.kind !== 'stones') return 'Hop forward.';
  if (lagoon.ahead === null) {
    // Which way the nearest stone is, so a child who cannot see the row knows where to walk.
    const col = standCol(s),
      gaps = (next.stones ?? []).map((st) => st.col - col),
      left = Math.max(-Infinity, ...gaps.filter((g) => g < 0)),
      right = Math.min(Infinity, ...gaps.filter((g) => g > 0));
    const way = -left === right ? 'Stones to your left and right.' : -left < right ? 'The nearest stone is to your left.' : 'The nearest stone is to your right.';
    return `Water straight ahead. ${way}`;
  }
  // Helper highlights the next stone on screen; VoiceOver hears the same help, and only with Helper.
  const helped = s.helper && stoneAt(next, standCol(s))?.correct;
  return `Straight ahead: ${lagoon.ahead}.${helped ? ' That is the next number.' : ''}`;
}

/** "Check ahead", as words: "Clear.", "Wait.", or what is in the way. */
export function checkAheadWords(s: CrossingState): string {
  const a = answerAt(s);
  if (!a) return '';
  if (crossingView(s).counting) return numberAhead(s);
  if (a.inWay) return aheadWords(s);
  return wayWords(a, true);
}

/**
 * A hop landed between two drawn frames: the one in the air came down, or, in one slow frame, a hop
 * started and landed (the round counted events and nothing is in the air now). A hit has already
 * been told by then.
 */
const landed = (was: CrossingState, s: CrossingState) => !s.hop && (was.hop ? true : s.event !== was.event && s.cue !== 'blocked');

const HIT_WORDS = { car: 'Bump! A car.', tram: 'Bump! The tram.', splash: 'Splash!' } as const;
const heartsLeft = (n: number) => (n === 0 ? 'Out of hearts.' : `${n} ${n === 1 ? 'heart' : 'hearts'} left.`);

export type AnnouncerGoals = { readonly distance: number; readonly shellGoal: number; readonly counting: boolean; readonly bestRow: number | null };

/**
 * Turns one drawn frame's change of state into words, or nothing. It remembers only which tram
 * bells it has already announced and whether the round's opening words were said.
 */
export class CrossingAnnouncer {
  private started = false;
  private readonly ringing = new Set<number>();
  constructor(private readonly goals: AnnouncerGoals) {}

  next(was: CrossingState, s: CrossingState): string | null {
    if (!this.started) {
      this.started = true;
      if (s.phase !== 'play') return null;
      if (this.goals.counting) return describeCountingStep(crossingView(s).lagoon!);
      return [this.goals.distance ? `Reach row ${this.goals.distance}.` : '', aheadWords(s)].filter(Boolean).join(' ');
    }
    const parts = this.goals.counting ? this.counting(was, s) : this.crossing(was, s);
    return parts.length ? parts.join(' ') : null;
  }

  private crossing(was: CrossingState, s: CrossingState): string[] {
    const parts: string[] = [];
    if (s.impact && s.impact !== was.impact) {
      // A splash while protected costs nothing and goes back to the sand.
      if (s.lives.hit === was.lives.hit) return ['Splash. Back to the sand.'];
      return [HIT_WORDS[s.impact.kind], heartsLeft(s.lives.hearts)];
    }
    if (s.lives.hearts !== was.lives.hearts || s.lives.maxHearts !== was.lives.maxHearts) parts.push(heartsLeft(s.lives.hearts));
    if (s.phase === 'over' && was.phase === 'play') return parts.length ? parts : ['Out of hearts.'];
    if (s.shells > was.shells) parts.push(this.goals.shellGoal ? `Shell! ${s.shells} of ${this.goals.shellGoal}.` : 'Shell!');
    if (s.clean > was.clean) parts.push('Ten clean rows!');
    const best = this.goals.bestRow;
    if (best && was.furthest <= best && s.furthest > best) parts.push('New best!');
    if (s.phase === 'cleared') {
      if (was.phase !== 'cleared') parts.push('You made it!');
      return parts;
    }
    if (s.phase !== 'play') return parts;
    const bell = this.bell(s);
    if (s.event !== was.event && s.cue === 'blocked') parts.push("Can't hop there.");
    else if (landed(was, s)) {
      if (s.furthest > was.furthest) parts.push(`Row ${s.furthest}.`);
      // A bell that starts as the Islander lands is part of the landing's one answer.
      parts.push(aheadWords(s, bell));
      return parts;
    }
    // On the track or the row ahead the bell comes with check ahead's way; two rows ahead it is only heard.
    if (bell) parts.push(bell === 'far' ? 'Tram bell.' : aheadWords(s, bell));
    return parts;
  }

  /** The tram's bell, once each time it starts ringing on the Islander's row or the two ahead: the nearest such row. */
  private bell(s: CrossingState): Bell | null {
    const world = crossingWorld(s),
      t = tau(s),
      row = standRow(s);
    let bell: Bell | null = null;
    // Deleting from a Set while iterating it is safe, and nothing is allocated on each frame.
    for (const r of this.ringing) if (r < row || r > row + 2 || !tramBell(world.row(r), t)) this.ringing.delete(r);
    for (let r = row; r <= row + 2; r++) {
      if (this.ringing.has(r) || !tramBell(world.row(r), t)) continue;
      this.ringing.add(r);
      bell ??= r === row ? 'here' : r === row + 1 ? 'ahead' : 'far';
    }
    return bell;
  }

  private counting(was: CrossingState, s: CrossingState): string[] {
    const lagoon = crossingView(s).lagoon!,
      solvedBefore = Math.min(lagoon.total, Math.floor((was.furthest + 1) / 2));
    if (s.wrong > was.wrong) return ['Not that one. Try again.'];
    if (s.phase === 'cleared' && was.phase !== 'cleared') return [`Pattern complete! ${lagoon.patternSoFar.join(', ')}.`];
    if (lagoon.solved > solvedBefore) return [`Yes! ${lagoon.patternSoFar[lagoon.patternSoFar.length - 1]}. Hop forward.`];
    if (s.phase !== 'play') return [];
    if (s.event !== was.event && s.cue === 'blocked') {
      // Only a forward hop asks for a stone; a sideways or backward bump at the walkway's edge is just a bump.
      const next = crossingWorld(s).row(standRow(s) + 1);
      return [s.facing === 'up' && next.kind === 'stones' && lagoon.ahead === null ? 'No stone there.' : "Can't hop there."];
    }
    // The bounce back from a wrong stone already said "Try again".
    if (landed(was, s) && !was.hop?.bounce) {
      const forward = s.row > (was.hop ? was.hop.fromRow : was.row);
      return [forward ? describeCountingStep(lagoon) : numberAhead(s)];
    }
    return [];
  }
}
