/**
 * What a screen reader hears during a parade (spec: VoiceOver, arcade worlds): how to start, each
 * turn, the chick count, a warning as the Islander heads for the snake's row, bumps with the hearts
 * left, and the result. Pure: the round's controller hands it the state before and after each drawn
 * frame and speaks what it returns, only while a screen reader is on.
 */
import type { Direction } from '../../grid/rules';
import { paradeGarden, paradeView, type ParadeResult, type ParadeState } from '../parade/engine';
import { learningBar } from './learning';

export const START_WORDS = 'Swipe or use an arrow to start.';
export const SNAKE_WORDS = 'Careful! The snake row is next.';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const STEP: Record<Direction, number> = { up: -1, down: 1, left: 0, right: 0 };

export const turnWords = (d: Direction) => `Turning ${d}.`;
export const chickWords = (collected: number, target: number | null) =>
  target === null ? `${plural(collected, 'chick', 'chicks')}.` : `${collected} of ${target} chicks.`;
export const heartWords = (hearts: number) => (hearts > 0 ? `${plural(hearts, 'heart', 'hearts')} left.` : 'No hearts left.');
export const bumpWords = (hearts: number) => `Bump! ${heartWords(hearts)}`;
export const SOFT_WORDS = 'Soft bump. No heart lost.';

/** The result, said once as the round ends. */
export function resultWords(r: Pick<ParadeResult, 'end' | 'stars'>, collected: number, endless: boolean): string {
  const chicks = plural(collected, 'chick', 'chicks');
  if (r.end === 'nest') return `You reached the nest with ${chicks}. ${plural(r.stars, 'star', 'stars')}.`;
  if (r.end === 'finish') return `Parade finished with ${chicks}.`;
  return endless ? `Out of hearts. ${chicks} gathered.` : `Out of hearts. ${chicks} gathered. Try again!`;
}

/** True when the Islander waits for a swipe to start (the round's start, or after a regroup). */
const waiting = (s: ParadeState) => s.phase === 'wait' && !s.hold;

/**
 * True when a real step into the snake's row is under way from the row before it: the Islander has
 * just reached a square there and steps on toward the snake, or has just started or saved (out of a
 * grace pause) straight toward it. Never on a bump, a cleared nest, a regroup or while held.
 */
function nearSnake(before: ParadeState, after: ParadeState): boolean {
  if (after.phase !== 'step' || after.hold) return false;
  const row = after.snake?.cells[0]?.row;
  if (row === undefined) return false;
  const was = before.body[0], head = after.body[0];
  const moved = was.col !== head.col || was.row !== head.row;
  const started = after.event !== before.event && (after.cue === 'go' || after.cue === 'save');
  if (!moved && !started) return false;
  return head.row !== row && head.row + STEP[after.direction] === row;
}

export class ParadeAnnouncer {
  /** The event the start words were last said for, so each wait is announced once. */
  private startedAt = -1;
  constructor(private readonly target: number | null) {}

  /** The words for what changed from `before` to `after`; empty when there is nothing to say. */
  next(before: ParadeState, after: ParadeState): string {
    const words: string[] = [];
    if (after.event !== before.event && (after.cue === 'go' || after.cue === 'turn' || after.cue === 'save')) words.push(turnWords(after.direction));
    // The nest's chick is in the result.
    if (after.collected > before.collected && after.end !== 'nest') words.push(chickWords(after.collected, this.target));
    if (nearSnake(before, after)) words.push(SNAKE_WORDS);
    if (after.lives.hit > before.lives.hit) words.push(bumpWords(after.lives.hearts));
    else if (after.event !== before.event && after.cue === 'soft') words.push(SOFT_WORDS);
    words.push(this.start(after));
    return words.filter(Boolean).join(' ');
  }

  /** The start words, once for each wait: the round's opening, a regroup, or a screen reader turned on mid-wait. */
  start(s: ParadeState): string {
    if (!waiting(s) || this.startedAt === s.event) return '';
    this.startedAt = s.event;
    return START_WORDS;
  }
}

/**
 * What a screen reader hears in Clever Chicks (spec: VoiceOver, Clever Chicks): the right tile to
 * find, the Islander's square after every glide, where both tiles are, soft stops, wrong tiles,
 * unfolds with the Islander's new square and facing, each tile found, and the result. Columns and
 * rows are counted from 1, left to right and from the top.
 */
export const LEARN_START_WORDS = 'Swipe or use an arrow to step.';
export const MAKE_ROOM = "Let's make room!";
const at = (p: { col: number; row: number }) => `column ${p.col + 1}, row ${p.row + 1}`;
const tileName = (label: string) => (/^\d+$/.test(label) ? label : `the letter ${label}`);
/** The right tile to find: the word and its next letter when spelling. */
export function findWords(next: string, word: string | null): string {
  return word ? `Spell ${word}. Find ${tileName(next)}.` : `Find ${next}.`;
}
/** Where the Islander stands. */
export const squareWords = (s: Pick<ParadeState, 'body'>) => `You are at ${at(s.body[0])}.`;
/** Where both tiles are, the right one first. */
export function tileWords(s: ParadeState): string {
  const v = paradeView(s);
  return v.tiles.map((t) => `${t.kind === 'target' ? 'The right tile' : 'A wrong tile'}, ${tileName(t.label)}, is at ${at(t)}.`).join(' ');
}
export const unfoldWords = (s: Pick<ParadeState, 'body' | 'direction'>) => `${MAKE_ROOM} You are now at ${at(s.body[0])}, facing ${s.direction}.`;
export const stopWords = (kind: 'fence' | 'parade') => (kind === 'fence' ? 'The fence. Try another way.' : 'Your parade is there. Try another way.');
export const wrongWords = (label: string, next: string) => `That is ${tileName(label)}. Find ${tileName(next)} first.`;

/** The learning result, said once as the level ends. */
export function learnResultWords(r: Pick<ParadeResult, 'stars'>, wrong: number, word: string | null): string {
  const done = word ? `You spelled ${word}!` : 'You found every answer!';
  return `${done} ${plural(wrong, 'wrong tile', 'wrong tiles')}. ${plural(r.stars, 'star', 'stars')}.`;
}

export class LearnAnnouncer {
  private startedAt = -1;

  next(before: ParadeState, after: ParadeState): string {
    const words: string[] = [],
      bar = learningBar(after),
      changed = after.event !== before.event,
      nudge = after.learn?.nudge;
    if (!bar) return '';
    if (after.collected > before.collected) {
      const found = paradeGarden(after).learn!.sequence[after.collected - 1];
      words.push(`Found ${tileName(found)}!`);
      if (after.phase === 'cleared') return words.join(' ');
    }
    if (changed && after.cue === 'unfold') words.push(unfoldWords(after));
    else if (after.body[0] !== before.body[0] && (after.body[0].col !== before.body[0].col || after.body[0].row !== before.body[0].row)) words.push(squareWords(after));
    if (changed && after.cue === 'stop' && nudge && nudge.kind !== 'wrong') words.push(stopWords(nudge.kind));
    if (changed && after.cue === 'wrong' && bar.next) words.push(wrongWords(paradeView(after).tiles.find((t) => t.kind === 'decoy')?.label ?? '', bar.next));
    // New tiles, or the parade laid out afresh: what to find and where both tiles are.
    if (bar.next && (after.collected > before.collected || (changed && after.cue === 'unfold'))) words.push(findWords(bar.next, bar.word), tileWords(after));
    words.push(this.start(after));
    return words.filter(Boolean).join(' ');
  }

  /** Once at the start (or when a screen reader comes on before the first swipe): what to find, where everything is, and how to move. */
  start(s: ParadeState): string {
    const bar = learningBar(s);
    if (!bar?.next || s.phase !== 'wait' || s.event !== 0 || this.startedAt === s.event) return '';
    this.startedAt = s.event;
    return [findWords(bar.next, bar.word), squareWords(s), tileWords(s), LEARN_START_WORDS].join(' ');
  }
}
