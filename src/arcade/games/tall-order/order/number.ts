/**
 * Number Stand, Tall Order's learning world (spec-tall-order L166-L172, L179; design note order p2, section 6). The
 * card shows a number, the target, and the running total beside it. The child catches exactly that many plain fruit
 * (levels 1-2), or fruit whose numbers add up to it (levels 3-8). There is no clock and nothing to lose.
 *
 * - **Its own clock, no window.** One fruit drops every 2.0 s, from 1.5 s after the first card, until the level's last
 *   target is made. There are no slots, pairs, breeze, patterns or unneeded fruit: every fruit is dropped as needed.
 * - **Falling.** Fruit fall at 0.26 H/s, or 0.22 H/s when Helper is on as they drop. A catch judged while Helper is on
 *   uses the 0.22 H tray and the 0.10 H tower catch, as in every world (engine.ts).
 * - **The drawer** picks each fruit's number as it drops. "Fits" means at most what's left, the target less the total.
 *   When fruit are falling and none of them fits, the next one is exactly what's left; otherwise it is any number of the
 *   level that fits, seeded. Levels 1-2 always draw a plain fruit, worth 1. So every fruit fits as it drops, and the
 *   exact one comes whenever everything in the air is too big.
 * - **Judging.** A fruit is judged when it lands. One that would take the total past the target bounces off unharmed,
 *   at no cost, and the total stays where it is. Otherwise it stacks and adds its number. When the total meets the
 *   target, a ribbon ties it off, Rio cheers, and the next target shows.
 * - **Finishing.** A level is a fixed number of targets, 5 to 8. The level ends the moment its last target is made: any
 *   fruit still in the air then go away unjudged (`gone`). It earns all 3 stars, and the score is 1 for each target.
 *
 * The waiting row for VoiceOver and the keyboard (design note order p2, section 7) is order p2.08's, not this file's.
 * Pure: no React, no three.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import type { PracticeSettings } from '../../../../practice/types';
import { FRUIT_KINDS, type FruitKind } from './levels';
import type { FreeBounce } from './free';
import type { Card } from './orders';
import { seeded } from './plan';
import { FIRST_DROP_TICKS, LANDING_RANGE, ticks } from './tuning';
import { keys, real, record } from './valid';

/** One fruit drops every 2.0 s (spec L168). */
export const NUMBER_PACE_SECONDS = 2.0;
export const NUMBER_PACE_TICKS = ticks(NUMBER_PACE_SECONDS);
/** Fruit fall at 0.26 H/s, or 0.22 H/s with Helper (spec L168, L179). Never tuned. */
export const NUMBER_FALL = 0.26;
export const NUMBER_HELPER_FALL = 0.22;

/**
 * The fruit Number Stand drops: the three whose light numbers keep at least 4.5:1 against the fruit under every Home
 * sky (tests/order-number-look.test.ts). One kind for each target, never the same twice in a row.
 */
export const NUMBER_KINDS: readonly FruitKind[] = ['papaya', 'breadfruit', 'lime'];

export type NumberLevel = ArcadeLevel & {
  /** How many targets the level asks for. */
  targets: number;
  /** The smallest and largest target. */
  least: number;
  most: number;
  /** The biggest number a fruit carries: 1 for plain fruit (levels 1-2). */
  top: number;
};

/**
 * Levels 1-2: plain fruit, counting to 10. Levels 3-5: fruit carry 1-5, adding to 10. Levels 6-8: fruit carry 1-9,
 * adding to 20 (spec L167). Each level is 5 to 8 targets (L170).
 */
const TABLE: readonly Pick<NumberLevel, 'targets' | 'least' | 'most' | 'top'>[] = [
  { targets: 5, least: 2, most: 5, top: 1 },
  { targets: 6, least: 4, most: 10, top: 1 },
  { targets: 6, least: 3, most: 7, top: 5 },
  { targets: 6, least: 5, most: 9, top: 5 },
  { targets: 7, least: 6, most: 10, top: 5 },
  { targets: 6, least: 8, most: 14, top: 9 },
  { targets: 7, least: 11, most: 17, top: 9 },
  { targets: 8, least: 14, most: 20, top: 9 },
];

export const numberLevels: readonly NumberLevel[] = TABLE.map((row, i) => {
  const index = i + 1;
  return {
    id: `learn-${index}` as LevelId, world: 'learn', index, name: `Number Stand ${index}`,
    goals: ['Make every number', 'Make every number', 'Make every number'], ...row,
  };
});

/** Number Stand's level for an id, or undefined for any other. */
export const numberLevel = (id: unknown): NumberLevel | undefined => numberLevels.find(level => level.id === id);

/** The skill a finished level credits (spec L171): counting out in levels 1-2, adding within 10 in 3-5, within 20 in 6-8. */
export const numberSkill = (index: number): 'num.count-out' | 'num.add-within-10' | 'num.add-within-20' =>
  index <= 2 ? 'num.count-out' : index <= 5 ? 'num.add-within-10' : 'num.add-within-20';

/** The credit a finished Number Stand level gives the learning record, as the other learning worlds give theirs. */
export function numberCredit(level: Pick<ArcadeLevel, 'world' | 'index'>): { skill: string; config: PracticeSettings } | null {
  if (level.world !== 'learn' || level.index < 1 || level.index > numberLevels.length) return null;
  return { skill: numberSkill(level.index), config: { enabled: true, subject: 'math', limit: level.index <= 5 ? 10 : 20, operation: 'mixed' } };
}

const SALT = { target: 61, kind: 62, number: 63 } as const;

/** Target `index` of a level (0 first): seeded inside the level's range, never the same as the one before. */
export function numberTarget(level: NumberLevel, seed: number, index: number): number {
  const span = level.most - level.least + 1, pick = (i: number) => level.least + Math.floor(seeded(seed, i, SALT.target) * span);
  const at = pick(index);
  return index > 0 && at === numberTarget(level, seed, index - 1) ? level.least + ((at - level.least + 1) % span) : at;
}

/** The kind of fruit target `index` drops: one of NUMBER_KINDS, never the same as the one before. */
export function numberKind(seed: number, index: number): FruitKind {
  const pick = (i: number) => Math.floor(seeded(seed, i, SALT.kind) * NUMBER_KINDS.length);
  if (index === 0) return NUMBER_KINDS[pick(0)];
  const before = NUMBER_KINDS.indexOf(numberKind(seed, index - 1)), at = pick(index);
  return NUMBER_KINDS[at === before ? (at + 1) % NUMBER_KINDS.length : at];
}

/** The card for target `index`: the target as `need`, the running total as `got`, and the fruit it drops as `kind`. */
export const numberCard = (level: NumberLevel, seed: number, index: number): Card => ({ index, kind: numberKind(seed, index), need: numberTarget(level, seed, index), got: 0, more: [] });

/** What's left to make on the card: the target less the total. */
export const numberLeft = (card: Pick<Card, 'need' | 'got'>) => card.need - card.got;

/**
 * The next fruit's number (spec L169; design note order p2, section 6). `falling` is every number in the air. Levels 1-2
 * draw a plain fruit. When something is falling and none of it fits what's left, the next is exactly what's left;
 * otherwise it is any number of the level that fits, seeded by its drop number.
 */
export function drawNumber(level: Pick<NumberLevel, 'top'>, seed: number, n: number, left: number, falling: readonly number[]): number {
  if (level.top === 1) return 1;
  if (falling.length && falling.every(v => v > left)) return left;
  const most = Math.min(level.top, left);
  return 1 + Math.floor(seeded(seed, n, SALT.number) * most);
}

/** A fruit landing on the tower (spec L169): it stacks and adds its number, or, if it would go past the target, bounces off. */
export const numberLanding = (card: Pick<Card, 'need' | 'got'>, value: number): 'stack' | 'bounce' => (card.got + value <= card.need ? 'stack' : 'bounce');
/** What a bounce costs in Number Stand: nothing (spec L137, L168). */
export const NUMBER_BOUNCE_COST = 0;

/** The first tick the next drop may go on: 1.5 s after the first card, then every 2.0 s. */
export const numberEarliest = (drops: number, last: number) => (drops === 0 ? FIRST_DROP_TICKS : last + NUMBER_PACE_TICKS);

/**
 * Number Stand's own part of a round: each falling fruit's number by its drop number, the number the last catch added
 * (for the board's "+n"), the fruit that bounced and the last bounce (drawn as Free Play's is, at no cost), and the
 * fruit still in the air when the level was done.
 */
export type NumberPlan = { air: readonly { n: number; value: number }[]; added: number; bounced: number; bounce: FreeBounce | null; gone: number };
export const createNumber = (): NumberPlan => ({ air: [], added: 0, bounced: 0, bounce: null, gone: 0 });

/** A falling fruit's number. */
export const numberOf = (plan: NumberPlan, n: number) => plan.air.find(a => a.n === n)?.value ?? 0;

/** What one tick's landings leave of the plan: every judged fruit leaves the air. */
export const numberJudged = (plan: NumberPlan, judged: ReadonlySet<number>): NumberPlan => ({ ...plan, air: plan.air.filter(a => !judged.has(a.n)) });

/** The plan after a bounce. */
export const numberBounced = (plan: NumberPlan, bounce: FreeBounce): NumberPlan => ({ ...plan, bounced: plan.bounced + 1, bounce });

/** The stars a finished level earns: all three (spec L171). */
export const NUMBER_STARS = 3;

const whole = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
const KINDS: readonly string[] = FRUIT_KINDS;

/**
 * Refuses a Number Stand round no real round reaches, beside the engine's shared checks (the tray, the hold, the bend,
 * the camera, the ribbons and the sand). `s` is the round as validate reads it.
 */
export function validNumberRound(s: Record<string, unknown>): boolean {
  const level = numberLevel(s.level);
  if (!level || !whole(s.seed, 0xffffffff) || !whole(s.drops) || !whole(s.height) || !whole(s.missed) || !whole(s.orders, level.targets) || !whole(s.tick)) return false;
  const plan = s.number, card = s.card, seed = s.seed, ended = s.phase === 'end';
  if (s.phase !== 'play' && !ended) return false;
  if (!record(plan) || !keys(plan, ['air', 'added', 'bounced', 'bounce', 'gone']) || !Array.isArray(plan.air) || !whole(plan.bounced) || !whole(plan.gone) || !whole(plan.added, level.top)) return false;
  // The card on screen is the level's target for its index: the last one, made, once the level is done.
  if (!record(card) || !keys(card, ['index', 'kind', 'need', 'got', 'more']) || !Array.isArray(card.more) || card.more.length) return false;
  const expected = numberCard(level, seed, ended ? s.orders - 1 : s.orders);
  if (card.index !== expected.index || card.kind !== expected.kind || card.need !== expected.need || !whole(card.got, card.need as number)) return false;
  if (ended ? s.orders !== level.targets || card.got !== card.need : s.orders >= level.targets || card.got === card.need) return false;
  // A total needs catches, and every made target needs at least one.
  if (s.height < s.orders + (!ended && (card.got as number) > 0 ? 1 : 0)) return false;
  // The last catch's number is kept from the first catch on.
  if ((plan.added === 0) !== (s.height === 0)) return false;
  // One point for each target; nothing ever takes one away.
  if (s.score !== s.orders) return false;
  // Every falling fruit was dropped as needed, at Number Stand's fall, one of the level's numbers, and the air matches it.
  const fruit = s.fruit as unknown[];
  if (!Array.isArray(fruit) || fruit.length !== plan.air.length || (ended && fruit.length)) return false;
  for (let i = 0; i < fruit.length; i++) {
    const f = fruit[i], a = plan.air[i];
    if (!record(f) || !keys(f, ['n', 'kind', 'order', 'x', 'at', 'from', 'fall', 'tag']) || f.tag !== 'needed' || typeof f.kind !== 'string' || !KINDS.includes(f.kind)) return false;
    if (!(f.fall === NUMBER_FALL || (s.helped === true && f.fall === NUMBER_HELPER_FALL)) || !whole(f.n) || f.n >= s.drops || !whole(f.order) || f.order > (card.index as number) || !real(f.x) || Math.abs(f.x) > LANDING_RANGE || !whole(f.at, s.tick) || !real(f.from) || f.from < 1) return false;
    if (!record(a) || !keys(a, ['n', 'value']) || a.n !== f.n || !whole(a.value, level.top) || a.value < 1) return false;
    if (i > 0 && (f.n as number) <= ((fruit[i - 1] as Record<string, number>).n)) return false;
  }
  // Every fruit dropped is falling, caught, missed, bounced or gone at the end.
  if (s.drops !== s.height + s.missed + plan.bounced + plan.gone + fruit.length || (!ended && plan.gone !== 0)) return false;
  if (!(s.last === -1 ? s.drops === 0 : whole(s.last, s.tick) && (s.drops as number) > 0)) return false;
  const bounce = plan.bounce;
  if (bounce === null) return plan.bounced === 0;
  return (plan.bounced as number) > 0 && record(bounce) && keys(bounce, ['at', 'x', 'kind', 'on', 'cost']) && whole(bounce.at, s.tick) && real(bounce.x) && Math.abs(bounce.x) <= LANDING_RANGE && typeof bounce.kind === 'string' && KINDS.includes(bounce.kind) && whole(bounce.on, s.height) && bounce.cost === NUMBER_BOUNCE_COST;
}
