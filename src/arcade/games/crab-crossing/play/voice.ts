/**
 * What VoiceOver says during a crossing round (spec: Controls and access). Pure: the round's states
 * go in, a few short, kind words come out, and only when something happens: a landing, the tram's
 * bell, a hit, a heart, a goal. Never one on every frame.
 *
 * "Check ahead" never copies a rule. It plays the forward hop through the engine itself and looks
 * at what happened, so its "clear" or "wait" is the game's own answer.
 */
import { crossingReduce, crossingStep, crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import { stoneAt, tramBell, type BlockerKind, type Row } from '../crossing/world';
import { describeCountingStep } from './learning';

export type Ahead = 'clear' | 'wait' | 'blocked';

const TICK = { type: 'tick' } as const;
const UP = { type: 'hop', direction: 'up' } as const;
/**
 * A child hears "clear", then double-taps. The way counts as clear only if a hop started now, or
 * any of these seconds later, lands safely and stays safe for the proving bot's reaction time.
 */
export const LATER_SECONDS = [0.25, 0.5] as const;

/** Something happened to the Islander between `a` and `b`: a hit, a splash, or the end of the hearts. */
const hurt = (a: CrossingState, b: CrossingState) => b.impact !== a.impact || b.lives.hit !== a.lives.hit || b.phase === 'ending' || b.phase === 'over';

type Try = 'safe' | 'hit' | 'blocked' | 'standing-hurts';
/** A forward hop started `delay` seconds from `s`, played by the engine until it lands and the Islander has stood a moment. */
function tryForward(s: CrossingState, delay: number): Try {
  let at = s;
  if (delay > 0) {
    at = crossingStep(s, TICK, delay);
    if (hurt(s, at)) return 'standing-hurts';
    if (at.phase !== 'play') return 'safe';
  }
  const started = crossingReduce(at, UP);
  if (started.event !== at.event && started.cue === 'blocked') return 'blocked';
  // A hop already in the air lands first; the forward hop waits its turn.
  const ticks = (at.hop ? HOP_TICKS - at.hop.t : 0) + HOP_TICKS + REACTION_TICKS,
    after = crossingStep(started, TICK, ticks / TICKS_PER_SECOND);
  if (hurt(at, after)) return 'hit';
  if (after.phase === 'cleared') return 'safe';
  return after.row > at.row || after.furthest > at.furthest ? 'safe' : 'blocked';
}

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
  const now = tryForward(s, 0);
  if (now === 'blocked') return 'blocked';
  if (now !== 'safe') return 'wait';
  for (const delay of LATER_SECONDS) {
    const later = tryForward(s, delay);
    // Staying put is the danger: go now.
    if (later === 'standing-hurts') return 'clear';
    if (later === 'hit') return 'wait';
  }
  return 'clear';
}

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
    const blocker = next.blockers.find((b) => b.col === standCol(s));
    return `${blocker ? BLOCKERS[blocker.kind] : 'Something'} is in the way. Hop left or right.`;
  }
  return `${rowName(next)} ahead. ${answer === 'clear' ? 'Clear.' : 'Wait.'}`;
}

/** The number straight ahead in Number Lagoon, or what to do when there is only water. */
function numberAhead(s: CrossingState): string {
  const lagoon = crossingView(s).lagoon;
  if (!lagoon) return '';
  const next = crossingWorld(s).row(standRow(s) + 1);
  if (next.kind !== 'stones') return 'Hop forward.';
  if (lagoon.ahead === null) return 'Water straight ahead. Hop left or right to a stone.';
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
  return answer === 'clear' ? 'Clear.' : 'Wait.';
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
