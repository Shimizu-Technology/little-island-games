/**
 * What VoiceOver says during a crossing round (spec: Controls and access). Pure: the round's states
 * go in, a few short, kind words come out, and only when something happens: a landing, the tram's
 * bell, a hit, a heart, a goal. Never one on every frame.
 *
 * "Check ahead" never copies a rule. It plays the hop through the engine itself and looks at what
 * happened, so its "clear" or "wait" is the game's own answer. When waiting where the Islander
 * stands is not safe either (a car coming down this road), it says to hop back instead.
 */
import type { Direction } from '../../grid/rules';
import { crossingReduce, crossingStep, crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import { stoneAt, tramBell, type BlockerKind, type Row } from '../crossing/world';
import { describeCountingStep } from './learning';

/** Go, wait, hop back because staying is not safe, or something stands in the way. */
export type Ahead = 'clear' | 'wait' | 'back' | 'blocked';

const TICK = { type: 'tick' } as const;
const UP = { type: 'hop', direction: 'up' } as const;
/**
 * A child hears the answer, then double-taps. The way counts as clear only if a hop started now, or
 * at any of these seconds later, lands safely and stays safe for the proving bot's reaction time.
 */
export const REPLY_SECONDS = [0, 0.25, 0.5] as const;
/** Seconds a hop takes and the Islander then stands, as the proving bot does. */
const HOP_AND_STAND = (HOP_TICKS + REACTION_TICKS) / TICKS_PER_SECOND;
/** How long "wait" must keep the Islander safe where they stand: until they could ask again and hop. */
const WAIT_SECONDS = REPLY_SECONDS[REPLY_SECONDS.length - 1] + HOP_AND_STAND;

/** Something happened to the Islander between `a` and `b`: a hit, a splash, or the end of the hearts. */
const hurt = (a: CrossingState, b: CrossingState) => b.impact !== a.impact || b.lives.hit !== a.lives.hit || b.phase === 'ending' || b.phase === 'over';

type Try = { result: 'safe' | 'hit' | 'blocked'; after: CrossingState };
/** A hop started `delay` seconds from `s`, played by the engine until it lands and the Islander has stood a moment. */
function tryHop(s: CrossingState, direction: Direction, delay = 0): Try {
  const at = delay > 0 ? crossingStep(s, TICK, delay) : s;
  if (hurt(s, at)) return { result: 'hit', after: at };
  const started = crossingReduce(at, { type: 'hop', direction });
  if (started.event !== at.event && started.cue === 'blocked') return { result: 'blocked', after: at };
  // A hop already in the air lands first; this one waits its turn.
  const ticks = (at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS,
    after = crossingStep(started, TICK, ticks / TICKS_PER_SECOND);
  if (hurt(at, after)) return { result: 'hit', after };
  if (after.phase === 'cleared') return { result: 'safe', after };
  const moved = direction === 'up' ? after.row > at.row || after.furthest > at.furthest : direction === 'down' ? after.row < at.row : after.event > started.event;
  return { result: moved ? 'safe' : 'blocked', after };
}

/**
 * After a hop, the Islander still has a safe move as the child replies: a rest strip, a place to
 * wait, or a hop on or back that is safe a moment later. A hop that lands in a trap is not clear.
 */
function carriesOn(s: CrossingState): boolean {
  if (s.phase !== 'play' || crossingWorld(s).row(s.row).kind === 'rest') return true;
  if (!hurt(s, crossingStep(s, TICK, WAIT_SECONDS))) return true;
  return (['up', 'down'] as const).some((dir) => REPLY_SECONDS.slice(1).some((d) => tryHop(s, dir, d).result === 'safe'));
}
const forwardFrom = (s: CrossingState, delay: number) => {
  const t = tryHop(s, 'up', delay);
  return t.result === 'safe' && !carriesOn(t.after) ? 'hit' : t.result;
};

/**
 * The answer to "Check ahead" from the same rules the game uses. Number Lagoon has no traffic: a
 * stone straight ahead is clear and water is blocked, and the answer never tells a right stone from
 * a wrong one.
 */
export function checkAhead(s: CrossingState): Ahead | null {
  if (s.phase !== 'play') return null;
  if (crossingView(s).counting) {
    const started = crossingReduce(s, UP);
    return started.event !== s.event && started.cue === 'blocked' ? 'blocked' : 'clear';
  }
  const forward = REPLY_SECONDS.map((d) => forwardFrom(s, d));
  if (forward[0] === 'blocked') return 'blocked';
  if (forward.every((r) => r === 'safe')) return 'clear';
  if (!hurt(s, crossingStep(s, TICK, WAIT_SECONDS))) return 'wait';
  // Staying is not safe either (a car coming down this road, a log reaching the edge): the hop most
  // likely to be safe when the child makes it, forward first.
  const back = REPLY_SECONDS.map((d) => tryHop(s, 'down', d).result),
    late = (r: readonly string[]) => r.slice(1).filter((x) => x === 'safe').length;
  if (late(forward) > 0 && late(forward) >= late(back)) return 'clear';
  if (late(back) > 0) return 'back';
  return forward[0] === 'safe' ? 'clear' : back[0] === 'safe' ? 'back' : 'wait';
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

const ANSWER_WORDS = { clear: 'Clear.', wait: 'Wait.', back: 'Not safe here. Hop back.' } as const;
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
    else if (was.hop && !s.hop) {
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
    for (const r of [...this.ringing]) if (r < s.row || r > s.row + 2 || !tramBell(world.row(r), t)) this.ringing.delete(r);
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
      const next = crossingWorld(s).row(standRow(s) + 1);
      return [next.kind === 'stones' && lagoon.ahead === null ? 'No stone there.' : "Can't hop there."];
    }
    // The bounce back from a wrong stone already said "Try again".
    if (was.hop && !s.hop && !was.hop.bounce) {
      const forward = s.row > was.hop.fromRow;
      return [forward ? describeCountingStep(lagoon) : numberAhead(s)];
    }
    return [];
  }
}
