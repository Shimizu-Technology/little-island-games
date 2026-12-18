/**
 * What VoiceOver says during a crossing round (spec: Controls and access). Pure: the round's states
 * go in, a few short, kind words come out, and only when something happens: a landing, the tram's
 * bell, a hit, a heart, a goal. Never one on every frame.
 *
 * "Check ahead" never copies a rule. It plays the hop through the engine itself and looks at what
 * happened, so its "clear" or "wait" is the game's own answer, true for a reply at any tick of the
 * half second after it. When waiting where the Islander stands is not safe for long (a car coming
 * down this road, the tram's bell), it says to hop back, or along a log, while that way is open.
 */
import type { Direction } from '../../grid/rules';
import { crossingReduce, crossingStep, crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import { stoneAt, tramBell, type BlockerKind, type Row } from '../crossing/world';
import { describeCountingStep } from './learning';

/** Go, wait, hop back or to one side because staying is not safe, or something stands in the way. */
export type Ahead = 'clear' | 'wait' | 'back' | 'left' | 'right' | 'blocked';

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
/** After landing and the proving bot's reaction time, a way on or back that is safe at any of these. */
const ESCAPE_SECONDS = [0, 0.25, 0.5] as const;
/** Where a hop lands changes slowly: whether the Islander can carry on from there is asked every this many reply ticks. */
const CARRY_TICKS = 12;

/** `s` after exactly `n` ticks: the moment a reply that comes `n` ticks from now meets the engine. */
const later = (s: CrossingState, n: number): CrossingState => (n > 0 ? { ...crossingStep({ ...s, carry: 0 }, TICK, n / TICKS_PER_SECOND), carry: s.carry } : s);

/** Something happened to the Islander between `a` and `b`: a hit, a splash, or the end of the hearts. */
const hurt = (a: CrossingState, b: CrossingState) => b.impact !== a.impact || b.lives.hit !== a.lives.hit || b.phase === 'ending' || b.phase === 'over';

type Try = { result: 'safe' | 'hit' | 'blocked'; after: CrossingState };
/** A hop started `delay` seconds from `s`, played by the engine until it lands and the Islander has stood a moment. */
function tryHop(s: CrossingState, direction: Direction, delay = 0): Try {
  const at = later(s, Math.round(delay * TICKS_PER_SECOND));
  if (hurt(s, at)) return { result: 'hit', after: at };
  const started = crossingReduce(at, { type: 'hop', direction });
  if (started.event !== at.event && started.cue === 'blocked') return { result: 'blocked', after: at };
  // A hop already in the air lands first; this one waits its turn.
  const after = later(started, (at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS);
  if (hurt(at, after)) return { result: 'hit', after };
  if (after.phase === 'cleared') return { result: 'safe', after };
  const moved = direction === 'up' ? after.row > at.row || after.furthest > at.furthest : direction === 'down' ? after.row < at.row : after.event > started.event;
  return { result: moved ? 'safe' : 'blocked', after };
}

/**
 * After a hop and the reaction time, the Islander still has a safe move: a rest strip, a place to
 * wait, or a hop on or back that is safe then or a moment later. A hop that lands in a trap is not safe.
 */
function carriesOn(s: CrossingState): boolean {
  if (s.phase !== 'play' || crossingWorld(s).row(s.row).kind === 'rest') return true;
  if (!hurt(s, later(s, WAIT_TICKS))) return true;
  return (['up', 'down'] as const).some((dir) => ESCAPE_SECONDS.some((d) => tryHop(s, dir, d).result === 'safe'));
}

/**
 * One question to check ahead: the round as it will be each tick from now, worked out once and
 * shared by every move it weighs. `at(n)` is the moment a reply `n` ticks from now meets the engine.
 */
class Moments {
  private readonly states: CrossingState[];
  constructor(readonly now: CrossingState) {
    this.states = [now];
  }
  at(n: number): CrossingState {
    while (this.states.length <= n) this.states.push(later(this.states[this.states.length - 1], 1));
    return this.states[n];
  }
  /** Ticks from `from` the Islander stays safe standing where they are (or where the hop in the air lands), up to `limit`. */
  stay(limit: number, from = 0): number {
    const start = this.at(from);
    for (let n = 1; n <= limit; n++) {
      const s = this.at(from + n);
      if (hurt(start, s)) return n - 1;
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

/** A hop made `n` ticks after `from`: safe only if the Islander stands safely until then, lands safely and can carry on. */
function replyAt(m: Moments, from: number, n: number, dir: Direction): Try['result'] {
  const at = m.at(from + n);
  if (hurt(m.at(from), at)) return 'hit';
  const t = tryHop(at, dir);
  // The hop itself is tried at every tick; whether the Islander can carry on is asked every CARRY_TICKS.
  return t.result === 'safe' && n % CARRY_TICKS === 0 && !carriesOn(t.after) ? 'hit' : t.result;
}
/** A hop `dir` asked for `from` ticks from now is safe at every reply tick of the half second. */
const everyReply = (m: Moments, dir: Direction, from = 0) => REPLY_ORDER.every((n) => replyAt(m, from, n, dir) === 'safe');
/** How many of the reply ticks, every fourth one counted, a hop `dir` is safe at: only to pick the least bad way when none is safe. */
function mostReplies(m: Moments, dir: Direction): number {
  let safe = 0;
  for (let n = 0; n <= REPLY_TICKS; n += 4) if (replyAt(m, 0, n, dir) === 'safe') safe++;
  return safe;
}

/**
 * The answer to "Check ahead" from the same rules the game uses. "Clear" holds for a hop made at
 * any tick of the reply time; "wait" holds only where the Islander is safe until they can ask
 * again and hop. Number Lagoon has no traffic: a stone straight ahead is clear and water is
 * blocked, and the answer never tells a right stone from a wrong one.
 */
export function checkAhead(s: CrossingState): Ahead | null {
  if (s.phase !== 'play') return null;
  if (crossingView(s).counting) {
    const started = crossingReduce(s, UP);
    return started.event !== s.event && started.cue === 'blocked' ? 'blocked' : 'clear';
  }
  if (tryHop(s, 'up').result === 'blocked') return 'blocked';
  const m = new Moments(s),
    world = crossingWorld(s),
    stay = m.stay(LONG_TICKS),
    // The tram's bell on the row ahead says wait; check ahead never says otherwise while waiting is safe.
    bell = stay >= WAIT_TICKS && tramBell(world.row(standRow(s) + 1), tau(s));
  if (!bell && everyReply(m, 'up')) return 'clear';
  if (stay >= LONG_TICKS) return 'wait';
  // On a lane, and staying turns unsafe in a few seconds (a car coming down this road, a log
  // reaching the edge). Sideways only along a ride, away from its edge.
  const ways: Direction[] = s.ride ? ['down', 'left', 'right'] : ['down'],
    open = ways.find((dir) => everyReply(m, dir));
  if (open) {
    // Wait only if a way on or off will still open at a later question while staying is still safe;
    // otherwise take this one now, before it closes.
    for (let from = ASK_TICKS; from + WAIT_TICKS <= stay; from += ASK_TICKS) if (everyReply(m, 'up', from) || ways.some((dir) => everyReply(m, dir, from))) return 'wait';
    return open === 'down' ? 'back' : (open as 'left' | 'right');
  }
  if (stay >= WAIT_TICKS) return 'wait';
  // No way is safe at every reply tick and staying is not safe either: the way off safe at most of
  // them. Never "clear", and never "wait" where waiting is hit.
  let best: Direction = 'down',
    most = -1;
  for (const dir of ways) {
    const n = mostReplies(m, dir);
    if (n > most) [best, most] = [dir, n];
  }
  return best === 'down' ? 'back' : (best as 'left' | 'right');
}

/** The side to step to when something stands straight ahead: one that is safe and opens the way forward. */
export function sideStep(s: CrossingState): 'left' | 'right' | null {
  let fallback: 'left' | 'right' | null = null;
  for (const side of ['left', 'right'] as const) {
    const t = tryHop(s, side);
    if (t.result !== 'safe') continue;
    const forward = crossingReduce(t.after, UP);
    if (!(forward.event !== t.after.event && forward.cue === 'blocked')) return side;
    fallback ??= side;
  }
  return fallback;
}

const ANSWER_WORDS = { clear: 'Clear.', wait: 'Wait.', back: 'Not safe here. Hop back.', left: 'Not safe here. Hop left.', right: 'Not safe here. Hop right.' } as const;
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
/** The row the Islander would hop onto, from where they stand (or where the hop in the air lands). */
const standRow = (s: CrossingState) => (s.hop ? s.hop.toRow : s.row);
const standCol = (s: CrossingState) => Math.max(0, Math.min(8, Math.round(s.hop ? s.hop.toX : s.x)));

/** What is straight ahead and whether the way is clear, in a few words: "Road ahead. Wait." */
export function aheadWords(s: CrossingState): string {
  const answer = checkAhead(s);
  if (!answer) return '';
  const next = crossingWorld(s).row(standRow(s) + 1);
  if (answer === 'blocked') {
    const blocker = next.blockers.find((b) => b.col === standCol(s)),
      side = sideStep(s);
    return `${blocker ? BLOCKERS[blocker.kind] : 'Something'} is in the way. ${side ? `Hop ${side}.` : 'Hop left or right.'}`;
  }
  return `${rowName(next)} ahead. ${ANSWER_WORDS[answer]}`;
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
  const answer = checkAhead(s);
  if (!answer) return '';
  if (crossingView(s).counting) return numberAhead(s);
  if (answer === 'blocked') return aheadWords(s);
  return ANSWER_WORDS[answer];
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
    if (s.event !== was.event && s.cue === 'blocked') parts.push("Can't hop there.");
    else if (landed(was, s)) {
      if (s.furthest > was.furthest) parts.push(`Row ${s.furthest}.`);
      parts.push(aheadWords(s));
    }
    const bell = this.bell(s);
    if (bell) parts.push(bell);
    return parts;
  }

  /** The tram's bell, once each time it starts ringing on the Islander's row or the two ahead. */
  private bell(s: CrossingState): string | null {
    const world = crossingWorld(s),
      t = tau(s);
    let words: string | null = null;
    // Deleting from a Set while iterating it is safe, and nothing is allocated on each frame.
    for (const r of this.ringing) if (r < s.row || r > s.row + 2 || !tramBell(world.row(r), t)) this.ringing.delete(r);
    for (let r = s.row; r <= s.row + 2; r++) {
      if (this.ringing.has(r) || !tramBell(world.row(r), t)) continue;
      this.ringing.add(r);
      words ??= r === s.row ? 'Tram bell! Hop off the track.' : r === s.row + 1 ? 'Tram bell ahead. Wait.' : 'Tram bell.';
    }
    return words;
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
