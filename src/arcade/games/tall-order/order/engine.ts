/**
 * Tall Order's pure engine: create, step, reduce, result and validate, the seam every arcade game uses
 * (spec-tall-order: "Falling and catching", "Orders, points and stars"; design note order p1.01, sections 1 and 5).
 *
 * Tick order, every 1/240 s: the tray (finger or glide), the tower's spring, fruit moving, judging in order of each
 * crossing's moment, then the plan and new drops, then the camera. The tower bends as the tray moves (tower.ts) and
 * the camera eases up after each catch that raises its follow target (camera.ts).
 *
 * Helper (spec-tall-order: "Helper"; design note order p1.01, section 1): fruit dropped while it is on fall at 0.26 H/s,
 * and a catch judged while it is on uses the 0.22 H tray and the 0.10 H tower reach. Each fruit keeps the speed it
 * dropped with, so switching mid-round changes the next drop and the next catch, never the fruit in the air. World 1's
 * plan runs on the Helper-off fall whatever Helper does, and the round drops its drops in its order, each once the
 * plan has reached it and the level's pace has passed: the same fruit, in the same order, for the same catches and
 * misses. A round counts as helped from the first moment Helper was on.
 *
 * Free Play (spec-tall-order: "Free Play"; free.ts) keeps its own clock: no plan, a ramp of six steps, two-kind orders,
 * unneeded fruit that bounce off for -2, and pairs. It keeps no list of outcomes, so its state stays small however long
 * it runs, and it ends only when the child taps Finish.
 *
 * Pausing (spec-tall-order: "Pausing"): `pause` lets go of the tray and holds the round where it is; `resume` waits for a
 * tap, which starts a 3, 2, 1 count of 1.5 s, then the round carries on exactly. Nothing steers until a touch that
 * starts after the count. Held, the round takes no time; the count's ticks are its own.
 */
import type { ArcadeEngine, ArcadeResult, LevelId } from '../../../types';
import { validLevelId } from '../../../types';
import { CAMERA_EASE_TICKS, catchLine, createCamera, followCamera, spawnBottom, validCamera, type CameraEase } from './camera';
import { crossingsInTick, judge } from './catch';
import { FRUIT_KINDS, roundRules, ruleLevel, type FruitKind, type OrderLevel } from './levels';
import { afterBounce, bounceCost, createFree, freeDue, freeLanding, FREE_LONGEST, nextCard, validBounce, validFree, validFreeCard, type FreeBounce, type FreePlan, type FruitTag } from './free';
import { createLook, cutTick, lookDue, showNext, validLookCard, type LookPlan } from './look';
import { slotTimeline } from './slots';
import { isLookLevel, type LookLevel } from './world2';
import { cardDone, cardNeed, END_CAP_LENGTH, END_CAP_TICKS, landing, longestDropGap, orderNeed, tickCard, type Card } from './orders';
import { advancePlan, bottomAt, createPlan, earliestDrop, landingX, orderKind, takeDrop, type PlanRules, type PlanState } from './plan';
import { bendStep, catchPiece, createBend, SETTLE_TICKS, topOffset, validBend, type TowerBend } from './tower';
import { COUNT_TICKS, FALL_SPEED, FEEL_EASE_SECONDS, FEEL_FALL_SPEED, GLIDE_STEP, HELPER_FALL_SPEED, HELPER_TOWER_REACH, HELPER_TRAY_WIDTH, KEY_STEP, LANDING_RANGE, MAX_STEP_SECONDS, ROUND_TICKS, STEP_HEIGHT, TICK_SLACK, TICKS_PER_SECOND, TOWER_REACH, TRAY_RANGE, TRAY_REACH, TRAY_WIDTH, ticks as toTicks } from './tuning';
import { keys, real, record } from './valid';

/**
 * A falling fruit: its drop number, kind, order, place, the tick it dropped on, its spawn bottom, its own fall speed and
 * its tag, what it was dropped for (World 1 drops only needed fruit; Free Play also unneeded ones).
 */
export type OrderFruit = { n: number; kind: FruitKind; order: number; x: number; at: number; from: number; fall: number; tag: FruitTag };
export type OrderCard = Card;
/** A bounce off the tower top: the tick, where, the fruit's kind, the height it bounced off and what it cost. */
export type OrderBounce = FreeBounce;
export type OrderTray = { x: number; finger: { id: number; x: number } | null; glide: boolean };
/** The fruit missed most lately, lying in the sand where they fell. */
export const SAND_KEPT = 12;
/** The most fruit ever falling at once: a fall takes at most a few seconds and drops are at least 0.8 s apart. */
export const MOST_FALLING = 8;
/**
 * The most fruit the tower keeps by kind (spec L119: up to 2,000 fruit, then counts). Below the kept fruit the tower is
 * only its height, so a round's state stays small however long Free Play runs, and every state it reaches validates.
 */
export const MOST_TOWER = 2000;

/**
 * A round's tuning inside the Feel limits: the Helper-off fall speed (0.32 H/s, tuned up to 0.33) and the camera ease
 * in ticks (0.5 s, up to 0.6 s). Helper's 0.26 H/s is never tuned, and the Helper-off fall stays faster than it.
 */
export type OrderTune = { fall: number; easeTicks: number };
export const ORDER_TUNE: OrderTune = { fall: FALL_SPEED, easeTicks: CAMERA_EASE_TICKS };
const FEEL_EASE_TICKS = toTicks(FEEL_EASE_SECONDS);
export const validTune = (v: unknown): v is OrderTune =>
  record(v) && keys(v, ['fall', 'easeTicks']) && real(v.fall) && v.fall > HELPER_FALL_SPEED && v.fall <= FEEL_FALL_SPEED && Number.isInteger(v.easeTicks) && (v.easeTicks as number) >= 1 && (v.easeTicks as number) <= FEEL_EASE_TICKS;
/** Held by Pause: "paused", then waiting for the tap ("tap"), then counting 3, 2, 1 ("count"); "none" while playing. */
export type OrderHold = 'none' | 'paused' | 'tap' | 'count';
/** The keys steering the tray on the web: -1 left, 1 right, 0 none. */
export type OrderKey = -1 | 0 | 1;

export type OrderState = {
  version: 1;
  level: LevelId | 'endless';
  seed: number;
  helper: boolean;
  /** Helper was on at some moment of the round. */
  helped: boolean;
  tune: OrderTune;
  /** Pause's hold, the count's ticks left, and the count's own carried part of a tick (never the round's). */
  hold: OrderHold;
  count: number;
  countCarry: number;
  /** The arrow keys (or A and D) held, while no finger steers. */
  key: OrderKey;
  /** "play", then "end" when the last fruit has landed after the drop window, or "finished" when Free Play is finished. */
  phase: 'play' | 'end' | 'finished';
  tick: number;
  carry: number;
  tray: OrderTray;
  fruit: OrderFruit[];
  /** How many fruit the tower stands: every fruit caught. */
  height: number;
  /** The top MOST_TOWER fruit of the tower, bottom first, by kind; below them the tower is only its height. */
  tower: readonly FruitKind[];
  /** The top KEPT_PIECES fruit as bending pieces, and the top fruit's settle (tower.ts). */
  bend: TowerBend;
  /** The camera's ease up after a catch (camera.ts). */
  camera: CameraEase;
  /** The tower's height in fruit where each finished order was tied off with a leaf ribbon, among the kept fruit. */
  ribbons: number[];
  /** The order card on screen. */
  card: OrderCard;
  orders: number;
  score: number;
  /** Each dropped fruit's outcome once judged, by drop number: 1 caught, 0 missed. World 1's plan reads it; Free Play keeps none. */
  outcomes: readonly (0 | 1)[];
  /** The round's own drops so far and the tick of the last one (-1 before the first). */
  drops: number;
  last: number;
  /** World 1's plan (plan.ts), or null in Free Play. */
  plan: PlanState | null;
  /** Free Play's own schedule (free.ts), or null in a level. */
  free: FreePlan | null;
  /** World 2 on: the next slot and the two cards planned after the one on screen (look.ts), or null. */
  look: LookPlan | null;
  /** Unneeded fruit that bounced off the tower top, and the last of them, for drawing (Free Play and World 2 on). */
  bounced: number;
  bounce: OrderBounce | null;
  missed: number;
  sand: { kind: FruitKind; x: number }[];
  /** Counts every change the board shows: a drop, a catch, a miss, a new card and the end. */
  event: number;
};

/**
 * What a tick made happen, for the board's sounds and screen-reader words (order p1.13). Each cue carries the tick it
 * happened on: a catch on the tick its fruit is judged, with the fruit's kind; the settle on the tick the top fruit has
 * settled onto the one below; a bounce on the tick an unneeded fruit bounces off; a ribbon on the tick an order is tied
 * off, with the card shown next. A miss makes none. Listening changes nothing in the round.
 */
export type OrderCue =
  | { cue: 'catch'; tick: number; kind: FruitKind }
  | { cue: 'settle'; tick: number }
  | { cue: 'bounce'; tick: number }
  | { cue: 'ribbon'; tick: number; next: OrderCard };

export type OrderInput =
  | { type: 'tick' }
  | { type: 'down'; id: number; x: number }
  | { type: 'move'; id: number; x: number }
  | { type: 'up'; id: number }
  /** The system took the touch away: the steering finger lets go, wherever it is. */
  | { type: 'cancel' }
  | { type: 'helper'; on: boolean }
  /** Pause: let go of the tray and hold the round where it is. Resume: wait for the tap. */
  | { type: 'pause' }
  | { type: 'resume' }
  /** The tap that starts the 3, 2, 1 count, from the keyboard or a screen reader; a touch down does the same. */
  | { type: 'tap' }
  /** The web's arrow keys (and A and D): which way they move the tray, 0 when none is held. */
  | { type: 'keys'; dir: OrderKey }
  | { type: 'finish' };

export const clampTray = (x: number) => Math.max(-TRAY_RANGE, Math.min(TRAY_RANGE, x));
/** The plan always runs on the Helper-off fall: the reference the round's drops follow, Helper on or off. */
const planRules = (level: LevelId | 'endless', rules: OrderLevel, tune: OrderTune): PlanRules => ({ paceTicks: rules.paceTicks, orderLength: rules.orderLength, windowTicks: level === 'endless' ? null : ROUND_TICKS, fall: tune.fall });

export function createOrder(level: Pick<OrderLevel, 'id'> | 'endless', seed: number, helper: boolean, tuning: Partial<OrderTune> = {}): OrderState {
  const id = level === 'endless' ? 'endless' : level.id;
  const rules = id === 'endless' ? null : ruleLevel(id);
  if (id !== 'endless' && !rules) throw new Error(`Tall Order has no level ${id}`);
  const tune = { ...ORDER_TUNE, ...tuning };
  if (!validTune(tune)) throw new Error('Tall Order tuning is outside the Feel limits');
  const s = seed >>> 0, ahead = rules && isLookLevel(rules) ? createLook(rules, s) : null;
  const plan = rules && !ahead ? createPlan(s, rules.orderLength) : null, free = id === 'endless' ? createFree(s) : null;
  return {
    version: 1, level: id, seed: s, helper, helped: helper, tune, hold: 'none', count: 0, countCarry: 0, key: 0, phase: 'play', tick: 0, carry: 0,
    tray: { x: 0, finger: null, glide: false }, fruit: [], height: 0, tower: [], bend: createBend(0), camera: createCamera(), ribbons: [], card: free ? free.card : ahead ? ahead.card : { ...plan!.card, more: [] }, orders: 0, score: 0,
    outcomes: [], drops: 0, last: -1, plan, free: free && free.free, look: ahead && ahead.look, bounced: 0, bounce: null, missed: 0, sand: [], event: 0,
  };
}

/**
 * The tray's part of a tick: a gliding tray moves toward its finger at 3 H/s and then follows it 1:1. With no finger
 * down, a held arrow key moves it at 1 H/s, stopping at the edge of its range.
 */
function moveTray(tray: OrderTray, key: OrderKey): OrderTray {
  if (!tray.finger) return key ? { ...tray, x: clampTray(tray.x + key * KEY_STEP) } : tray;
  if (!tray.glide) return tray;
  const target = clampTray(tray.finger.x), gap = target - tray.x;
  if (Math.abs(gap) <= GLIDE_STEP) return { ...tray, x: target, glide: false };
  return { ...tray, x: tray.x + Math.sign(gap) * GLIDE_STEP };
}

function tick(s: OrderState, heard: OrderCue[] | null) {
  const t = s.tick + 1, rules = roundRules(s.level), endless = s.free !== null;
  // 1. The tray. 2. The tower's spring: the top fruit's bent place at the tick's start and end, for the catch.
  const tray0 = s.tray.x;
  s.tray = moveTray(s.tray, s.key);
  const tray1 = s.tray.x, before = s.height;
  let top0 = tray0 + topOffset(s.bend, s.tick, tray0);
  s.bend = bendStep(s.bend, tray1);
  // The top fruit has settled onto the one below on this tick (a later catch starts a new settle).
  if (heard && s.bend.settle && t - s.bend.settle.at === SETTLE_TICKS) heard.push({ cue: 'settle', tick: t });
  let top1 = tray1 + topOffset(s.bend, t, tray1);
  // 3. Fruit moving, and 4. judging, in order of each crossing's moment.
  // Each fruit falls at the speed it dropped with; the catch zone is Helper's while Helper is on as it is judged.
  const falling = s.fruit.map(f => ({ n: f.n, b0: bottomAt(f.from, f.at, t - 1, f.fall), b1: bottomAt(f.from, f.at, t, f.fall) }));
  const trayWidth = s.helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, reach = s.helper ? HELPER_TOWER_REACH : TOWER_REACH;
  const judged = new Set<number>();
  crossingsInTick(falling, catchLine(s.height), STEP_HEIGHT, (n, f) => {
    judged.add(n);
    const fruit = s.fruit.find(item => item.n === n)!;
    const caught = judge(fruit.x, tray0, tray1, top0, top1, f, s.height, trayWidth, reach);
    // World 1's step works on its own copy of the outcomes (copy() below), so writing into it changes no earlier state.
    if (s.plan) (s.outcomes as (0 | 1)[])[n] = caught ? 1 : 0;
    s.event++;
    if (!caught) {
      s.missed++;
      s.sand = [...s.sand, { kind: fruit.kind, x: fruit.x }].slice(-SAND_KEPT);
      return false;
    }
    // A kind the card needs now ticks it. Any other needed fruit stacks as a plain catch. In Free Play and from World 2 a
    // fruit dropped as unneeded bounces off the tower top instead, costing 2 unless Helper is on as it lands; the line
    // stays where it is.
    const verdict = s.plan ? (landing(s.card, fruit.kind).ticks ? 'tick' : 'stack') : freeLanding(s.card, fruit.kind, fruit.tag);
    if (verdict === 'bounce') {
      const cost = bounceCost(s.helper);
      s.score = afterBounce(s.score, cost);
      s.bounced++;
      s.bounce = { at: t, x: fruit.x, kind: fruit.kind, on: s.height, cost };
      heard?.push({ cue: 'bounce', tick: t });
      return false;
    }
    // The fruit lands where it fell, and settles onto the middle of the one below; a later crossing this tick meets it there.
    s.bend = catchPiece(s.bend, fruit.x, t);
    top0 = top1 = fruit.x;
    s.height++;
    // The tower's kinds are copied only when a fruit joins them, never on a step with no catch.
    const tower = [...s.tower, fruit.kind];
    if (tower.length > MOST_TOWER) {
      tower.shift();
      s.ribbons = s.ribbons.filter(r => r > s.height - MOST_TOWER);
    }
    s.tower = tower;
    s.score += 1;
    if (verdict === 'tick') s.card = tickCard(s.card, fruit.kind);
    heard?.push({ cue: 'catch', tick: t, kind: fruit.kind });
    return true;
  });
  if (judged.size) s.fruit = s.fruit.filter(f => !judged.has(f.n));
  // 5. The plan, then a new drop: drop i goes once the plan has reached it and the level's pace has passed. Free Play
  // has no plan: it finishes the card, then drops on its own clock (free.ts).
  if (endless) {
    if (cardDone(s.card)) {
      finishOrder(s);
      const shown = nextCard(s.free!, s.seed, t);
      s.card = shown.card;
      s.free = shown.free;
      heard?.push({ cue: 'ribbon', tick: t, next: s.card });
    }
    const due = freeDue(s.free!, s.card, s.fruit, s.seed, t, s.drops, s.last, s.helper, s.helper ? HELPER_FALL_SPEED : s.tune.fall);
    s.free = due.free;
    if (due.drop) dropFruit(s, { ...due.drop, at: t, from: spawnBottom(s.height) });
  } else if (s.look) {
    // World 2 on: the next card shows before this tick's drop, and the drop is the slot due on this tick (look.ts).
    const level = rules as LookLevel;
    if (cardDone(s.card)) {
      finishOrder(s);
      const shown = showNext(level, s.seed, s.look, t);
      s.card = shown.card;
      s.look = shown.look;
      heard?.push({ cue: 'ribbon', tick: t, next: s.card });
    }
    const drop = lookDue(level, s.seed, t, s.look, s.card, s.fruit, s.height, s.helper, s.helper ? HELPER_FALL_SPEED : s.tune.fall);
    if (drop) {
      dropFruit(s, { ...drop, at: t, from: spawnBottom(s.height) });
      s.look = { ...s.look, slot: s.look.slot + 1 };
    }
  } else {
    const plan = planRules(s.level, rules, s.tune);
    s.plan = advancePlan(s.plan!, plan, s.seed, s.outcomes, t);
    // A finished order is tied off with its ribbon and earns its length; the next card is the plan's, which has read the
    // same landing on its own clock and decided that order's length there.
    if (cardDone(s.card)) {
      finishOrder(s);
      const index = s.card.index + 1;
      s.card = s.plan.card.index === index
        ? { ...s.plan.card, got: 0, more: [] }
        : { index, kind: orderKind(s.seed, index, s.card.kind), need: orderNeed(rules.orderLength, s.plan.tick, plan.windowTicks, plan.paceTicks, plan.fall), got: 0, more: [] };
      heard?.push({ cue: 'ribbon', tick: t, next: s.card });
    }
    const pending = s.plan.pending;
    if (pending && t >= earliestDrop(s.drops, s.last, rules.paceTicks)) {
      dropFruit(s, { n: pending.n, kind: pending.kind, order: pending.order, x: pending.x, at: t, from: spawnBottom(s.height), fall: s.helper ? HELPER_FALL_SPEED : s.tune.fall, tag: 'needed' });
      s.plan = takeDrop(s.plan);
    }
  }
  // 6. The camera: a catch that raised its follow target starts an ease up.
  s.camera = followCamera(s.camera, before, s.height, t, s.tune.easeTicks);
  s.tick = t;
  if (!s.fruit.length && (s.plan ? s.plan.closed : s.look ? s.look.slot >= slotTimeline(rules as LookLevel, s.seed).length : false)) { s.phase = 'end'; s.event++; }
}

/** The card on screen is finished: tied off with its ribbon at this height, it earns its length. */
function finishOrder(s: OrderState) {
  s.score += cardNeed(s.card);
  s.orders++;
  s.ribbons.push(s.height);
}

function dropFruit(s: OrderState, fruit: OrderFruit) {
  s.fruit.push(fruit);
  s.drops++;
  s.last = fruit.at;
  s.event++;
}

/**
 * The state a step works on. The tower's kinds are shared until a catch copies them (tick), so a step with no catch never
 * copies up to 2,000 kinds; Free Play keeps no outcomes to copy.
 */
const copy = (s: OrderState): OrderState => ({ ...s, tune: { ...s.tune }, tray: { ...s.tray, finger: s.tray.finger && { ...s.tray.finger } }, fruit: [...s.fruit], ribbons: [...s.ribbons], card: { ...s.card, more: s.card.more.map(p => ({ ...p })) }, outcomes: s.free ? s.outcomes : [...s.outcomes], sand: [...s.sand] });

const LET_GO = (tray: OrderTray): OrderTray => ({ x: tray.x, finger: null, glide: false });

export function orderReduce(s: OrderState, input: OrderInput): OrderState {
  if (!input || s.phase !== 'play') return s;
  switch (input.type) {
    case 'helper':
      return typeof input.on === 'boolean' && input.on !== s.helper ? { ...s, helper: input.on, helped: s.helped || input.on } : s;
    case 'finish':
      return s.level === 'endless' ? { ...s, phase: 'finished', event: s.event + 1 } : s;
    case 'pause':
      // Pause lets go of the tray and the keys, and holds the round exactly where it is.
      return s.hold === 'paused' ? s : { ...s, hold: 'paused', count: 0, countCarry: 0, key: 0, tray: LET_GO(s.tray) };
    case 'resume':
      return s.hold === 'paused' ? { ...s, hold: 'tap' } : s;
    case 'tap':
      return s.hold === 'tap' ? { ...s, hold: 'count', count: COUNT_TICKS, countCarry: 0 } : s;
    case 'keys':
      // Keys steer only in play: a key held through the count waits for its next press.
      if (s.hold !== 'none' || (input.dir !== -1 && input.dir !== 0 && input.dir !== 1) || input.dir === s.key) return s;
      return { ...s, key: input.dir };
    case 'down': {
      // Held by Pause, a touch never steers: the tap that starts the count, and any touch during it, are stale.
      if (s.hold !== 'none') return s.hold === 'tap' ? { ...s, hold: 'count', count: COUNT_TICKS, countCarry: 0 } : s;
      // The first finger down steers; other fingers do nothing until it lifts. Only sideways position counts.
      if (s.tray.finger || !Number.isFinite(input.id) || !Number.isFinite(input.x)) return s;
      const finger = { id: input.id, x: input.x };
      if (Math.abs(input.x - s.tray.x) <= TRAY_REACH) return { ...s, tray: { x: clampTray(input.x), finger, glide: false } };
      return { ...s, tray: { x: s.tray.x, finger, glide: true } };
    }
    case 'move': {
      if (!s.tray.finger || s.tray.finger.id !== input.id || !Number.isFinite(input.x)) return s;
      const finger = { id: input.id, x: input.x };
      return { ...s, tray: s.tray.glide ? { ...s.tray, finger } : { x: clampTray(input.x), finger, glide: false } };
    }
    case 'up':
      return s.tray.finger && s.tray.finger.id === input.id ? { ...s, tray: LET_GO(s.tray) } : s;
    case 'cancel':
      return s.tray.finger ? { ...s, tray: LET_GO(s.tray) } : s;
    default:
      return s;
  }
}

/**
 * `dt` seconds of play, in whole ticks with the remainder carried. When `listen` is given, every cue those ticks make is
 * added to it in order, each with its own tick, so none is lost when one step covers several ticks (as Beach Ball's
 * `listen` does). Listening changes nothing in the round. Paused or waiting for the tap, the round takes no
 * time. During the 3, 2, 1 count each tick counts down, and the round's own clock and every fruit stand still, so a
 * round paused at any moment ends exactly like one never paused.
 */
export function orderStep(s: OrderState, input: OrderInput, dt: number, listen?: OrderCue[]): OrderState {
  if (!input || input.type !== 'tick') return orderReduce(s, input);
  if (s.phase !== 'play' || s.hold === 'paused' || s.hold === 'tap' || !Number.isFinite(dt) || dt <= 0) return s;
  if (s.hold === 'count') {
    // The count keeps its own carry and leaves the round's alone; the step that ends it gives its spare time to no one,
    // so the round carries on from exactly where it stood, its own carried part of a tick included.
    const total = s.countCarry + Math.min(MAX_STEP_SECONDS, dt),
      ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
      left = s.count - ticks;
    return left > 0 ? { ...s, count: left, countCarry: Math.max(0, total - ticks / TICKS_PER_SECOND) } : { ...s, hold: 'none', count: 0, countCarry: 0 };
  }
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    count = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - count / TICKS_PER_SECOND;
  for (let i = 0; i < count && next.phase === 'play'; i++) tick(next, listen ?? null);
  if (next.phase !== 'play') next.carry = 0;
  return next;
}

/** Stars: 1 for finishing, then the level's 2nd- and 3rd-star point targets. */
export function orderStars(s: Pick<OrderState, 'level' | 'score'>): 1 | 2 | 3 {
  if (s.level === 'endless') return 1;
  const [second, third] = roundRules(s.level).targets;
  return s.score >= third ? 3 : s.score >= second ? 2 : 1;
}

export function orderResult(s: OrderState): (ArcadeResult & { helped: boolean }) | null {
  if (s.phase === 'play') return null;
  const tall = `${s.height} fruit tall`, orders = `${s.orders} order${s.orders === 1 ? '' : 's'}`;
  if (s.phase === 'finished') return { cleared: false, outcome: 'stopped', stars: 0, score: s.score, detail: `${orders} · ${tall}`, helped: s.helped };
  return { cleared: true, outcome: 'cleared', stars: orderStars(s), score: s.score, detail: `${orders} · ${tall}`, helped: s.helped };
}

const KINDS: readonly string[] = FRUIT_KINDS;
const kind = (v: unknown): v is FruitKind => typeof v === 'string' && KINDS.includes(v);
const whole = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

function validFruit(v: unknown, tick: number, drops: number, height: number, tune: OrderTune, helped: boolean, unneeded: boolean): v is OrderFruit {
  // A fruit falls at the round's speed, or at Helper's when Helper was on at some moment of the round. Only Free Play
  // and World 2 on drop unneeded fruit.
  return record(v) && keys(v, ['n', 'kind', 'order', 'x', 'at', 'from', 'fall', 'tag']) && (v.tag === 'needed' || (unneeded && v.tag === 'unneeded')) && (v.fall === tune.fall || (helped && v.fall === HELPER_FALL_SPEED)) && whole(v.n) && v.n < drops && kind(v.kind) && whole(v.order) && real(v.x) && Math.abs(v.x) <= LANDING_RANGE && whole(v.at) && v.at <= tick && real(v.from) && v.from >= 1 && v.from <= spawnBottom(height) + 1e-9;
}

function validPlan(v: unknown, s: { tick: number; drops: number }): v is PlanState {
  if (!record(v) || !keys(v, ['tick', 'caught', 'card', 'air', 'drops', 'last', 'pending', 'closed'])) return false;
  const card = v.card;
  if (!whole(v.tick) || v.tick > s.tick || !whole(v.caught) || !whole(v.drops) || v.drops < s.drops || v.drops > s.drops + 1 || typeof v.closed !== 'boolean') return false;
  if (!record(card) || !keys(card, ['index', 'kind', 'need', 'got', 'more']) || !Array.isArray(card.more) || card.more.length || !whole(card.index) || !kind(card.kind) || !whole(card.need, 8) || card.need < 1 || !whole(card.got, card.need - 1)) return false;
  if (!(v.last === -1 || (whole(v.last) && v.last <= v.tick)) || !Array.isArray(v.air) || v.air.length > MOST_FALLING) return false;
  if (!v.air.every(f => record(f) && keys(f, ['n', 'order', 'at', 'from']) && whole(f.n) && f.n < (v.drops as number) && whole(f.order) && whole(f.at) && real(f.from))) return false;
  const pending = v.pending;
  if (pending === null) return v.drops === s.drops;
  return record(pending) && keys(pending, ['n', 'tick', 'order', 'kind', 'x']) && pending.n === s.drops && v.drops === s.drops + 1 && pending.tick === v.tick && whole(pending.order) && kind(pending.kind) && real(pending.x) && Math.abs(pending.x) <= LANDING_RANGE;
}

/** Refuses anything a real round can't reach. */
export function validateOrder(v: unknown): v is OrderState {
  if (!record(v) || v.version !== 1) return false;
  const level = v.level;
  if (!(level === 'endless' || (validLevelId(level) && ruleLevel(level)))) return false;
  if (!whole(v.seed, 0xffffffff) || typeof v.helper !== 'boolean' || typeof v.helped !== 'boolean' || (v.helper && !v.helped) || !validTune(v.tune)) return false;
  const tune = v.tune;
  // Held, nothing steers; only the count has ticks left, at most its 1.5 s.
  if (!(v.hold === 'none' || v.hold === 'paused' || v.hold === 'tap' || v.hold === 'count') || !whole(v.count, COUNT_TICKS) || (v.hold === 'count') !== (v.count > 0)) return false;
  if (!real(v.countCarry) || v.countCarry < 0 || v.countCarry >= 1 / TICKS_PER_SECOND || (v.hold !== 'count' && v.countCarry !== 0)) return false;
  if (!(v.key === -1 || v.key === 0 || v.key === 1) || (v.hold !== 'none' && v.key !== 0)) return false;
  if (v.phase !== 'play' && v.phase !== 'end' && !(v.phase === 'finished' && level === 'endless')) return false;
  if (!whole(v.tick) || !real(v.carry) || v.carry < -1e-6 || v.carry >= 1 / TICKS_PER_SECOND) return false;
  const tray = v.tray;
  if (!record(tray) || !keys(tray, ['x', 'finger', 'glide']) || !real(tray.x) || Math.abs(tray.x) > TRAY_RANGE || typeof tray.glide !== 'boolean') return false;
  if (!(tray.finger === null || (record(tray.finger) && keys(tray.finger, ['id', 'x']) && real(tray.finger.id) && real(tray.finger.x))) || (tray.glide && tray.finger === null)) return false;
  if (v.hold !== 'none' && tray.finger !== null) return false;
  if (!whole(v.drops) || !(v.last === -1 || (whole(v.last) && v.last <= v.tick)) || (v.drops === 0) !== (v.last === -1)) return false;
  if (!whole(v.height) || !Array.isArray(v.tower) || v.tower.length !== Math.min(v.height, MOST_TOWER) || !v.tower.every(kind)) return false;
  if (!validBend(v.bend, v.height, v.tick, TRAY_RANGE, LANDING_RANGE) || !validCamera(v.camera, v.height, v.tick)) return false;
  const endless = level === 'endless', unneeded = endless || isLookLevel(roundRules(level as LevelId));
  if (!Array.isArray(v.fruit) || v.fruit.length > MOST_FALLING || !v.fruit.every(f => validFruit(f, v.tick as number, v.drops as number, v.height as number, tune, v.helped as boolean, unneeded))) return false;
  const falling = new Set(v.fruit.map(f => f.n));
  if (falling.size !== v.fruit.length || !Array.isArray(v.outcomes) || !v.outcomes.every(o => o === 0 || o === 1)) return false;
  if (!validBounce(v.bounce, { bounced: v.bounced as number, tick: v.tick, height: v.height, helped: v.helped as boolean })) return false;
  if (endless) return v.look === null && validEndless(v as Record<string, unknown> & { fruit: OrderFruit[] });
  const rules0 = roundRules(level as LevelId);
  if (isLookLevel(rules0)) return validLookRound(v as Record<string, unknown> & { fruit: OrderFruit[] }, rules0);
  if (v.free !== null || v.look !== null || v.bounced !== 0 || v.outcomes.length > v.drops) return false;
  // Every dropped fruit is either falling or judged, never both.
  if (v.outcomes.length + v.fruit.length < v.drops) return false;
  for (let n = 0; n < v.drops; n++) if (falling.has(n) === (v.outcomes[n] !== undefined)) return false;
  const caught = v.outcomes.filter(o => o === 1).length, missed = v.outcomes.length - caught;
  if (caught !== v.height || v.missed !== missed) return false;
  if (!validRibbons(v, caught) || !whole(v.orders)) return false;
  const rules = roundRules(level as LevelId | 'endless'), card = v.card;
  const full = rules.orderLength, short = Math.min(full, END_CAP_LENGTH);
  if (!record(card) || !keys(card, ['index', 'kind', 'need', 'got', 'more']) || !Array.isArray(card.more) || card.more.length || card.index !== v.orders || !kind(card.kind) || (card.need !== full && card.need !== short) || !whole(card.got, (card.need as number) - 1)) return false;
  // Points: one per catch, and each finished order's length. Orders cut at the end are all after the full ones.
  if (!whole(v.score)) return false;
  const bonus = v.score - caught - v.orders * short;
  if (full === short ? bonus !== 0 : bonus < 0 || bonus % (full - short) !== 0 || bonus / (full - short) > v.orders) return false;
  if (card.need === full && full !== short && bonus / (full - short) !== v.orders) return false;
  // Every finished order's fruit and the open card's are among the catches (plain catches only add to them).
  const kFull = full === short ? v.orders : bonus / (full - short);
  if (caught < kFull * full + (v.orders - kFull) * short + (card.got as number)) return false;
  if (!validSand(v, missed) || !whole(v.event) || !validPlan(v.plan, { tick: v.tick, drops: v.drops })) return false;
  // A cut order shows only near the window's end on the plan clock.
  const cut = full !== short && (card.need === short || bonus / (full - short) !== v.orders);
  if (cut && v.plan.tick < ROUND_TICKS - END_CAP_TICKS - longestDropGap(rules.paceTicks, tune.fall)) return false;
  if (v.phase === 'end' && (v.fruit.length || !v.plan.closed)) return false;
  return keys(v, STATE_KEYS);
}

const STATE_KEYS = ['version', 'level', 'seed', 'helper', 'helped', 'tune', 'hold', 'count', 'countCarry', 'key', 'phase', 'tick', 'carry', 'tray', 'fruit', 'height', 'tower', 'bend', 'camera', 'ribbons', 'card', 'orders', 'score', 'outcomes', 'drops', 'last', 'plan', 'free', 'look', 'bounced', 'bounce', 'missed', 'sand', 'event'];

/** Ribbons are kept only among the kept fruit; while every fruit is kept, every finished order has its ribbon. */
function validRibbons(v: Record<string, unknown>, caught: number): boolean {
  const lowest = Math.max(1, caught - MOST_TOWER + 1);
  if (!Array.isArray(v.ribbons) || !v.ribbons.every((r, i, all) => whole(r) && r >= lowest && r <= caught && (i === 0 || r > (all[i - 1] as number)))) return false;
  return whole(v.orders) && v.ribbons.length <= v.orders && !(caught <= MOST_TOWER && v.orders !== v.ribbons.length);
}

const validSand = (v: Record<string, unknown>, missed: number) =>
  Array.isArray(v.sand) && v.sand.length <= Math.min(SAND_KEPT, missed) && v.sand.every(f => record(f) && keys(f, ['kind', 'x']) && kind(f.kind) && real(f.x));

/**
 * Free Play's own checks: no plan and no outcomes, so the height and the misses are checked directly against the drops
 * (free.ts, `validFree`). The card on screen is one Free Play plans and still needs fruit, and the score is at most a
 * point for each catch and each finished order's length.
 */
function validEndless(v: Record<string, unknown> & { fruit: OrderFruit[] }): boolean {
  const height = v.height as number, card = v.card;
  if (v.plan !== null || (v.outcomes as unknown[]).length !== 0 || !whole(v.missed) || !validRibbons(v, height) || !validSand(v, v.missed)) return false;
  if (!v.fruit.every(f => f.n < (v.drops as number)) || !validFreeCard(card, v.orders as number) || cardDone(card)) return false;
  if (!whole(v.score) || v.score > height + (v.orders as number) * FREE_LONGEST || !whole(v.event)) return false;
  const tune = v.tune as OrderTune;
  if (!validFree(v.free, { card, tick: v.tick as number, drops: v.drops as number, last: v.last as number, helped: v.helped as boolean, fall: tune.fall, height, missed: v.missed, falling: v.fruit.length, bounced: v.bounced as number })) return false;
  return v.phase !== 'end' && keys(v, STATE_KEYS);
}

/**
 * A World 2-6 round's own checks (look.ts, slots.ts): no plan, no Free Play and no outcomes. Every fruit dropped is one
 * slot of the timeline, on its tick, at its place, with its tag (needed, or unneeded unless Helper was on as it dropped).
 * The cards are the round's planned orders: the one on screen at full length or cut (only once slot *J* is due), and
 * the next two at full length, none sharing a kind with the card before it. Every fruit judged was caught, missed or
 * bounced, and the score is at most a point a catch and each finished order's length.
 */
function validLookRound(v: Record<string, unknown> & { fruit: OrderFruit[] }, level: LookLevel): boolean {
  const height = v.height as number, tick = v.tick as number, drops = v.drops as number, look = v.look, slots = slotTimeline(level, v.seed as number);
  if (v.plan !== null || v.free !== null || (v.outcomes as unknown[]).length !== 0 || !whole(v.missed) || !validRibbons(v, height) || !validSand(v, v.missed)) return false;
  if (!record(look) || !keys(look, ['slot', 'next', 'afterNext']) || !whole(look.slot, slots.length) || look.slot !== drops) return false;
  // Each slot drops on its own tick, so the round stands between the last slot dropped and the next.
  if (v.last !== (drops ? slots[drops - 1].ref : -1) || (drops < slots.length && tick >= slots[drops].ref)) return false;
  for (const f of v.fruit) {
    const slot = slots[f.n];
    if (!slot || f.at !== slot.ref || f.x !== landingX(v.seed as number, f.n) || !(f.tag === slot.tag || (f.tag === 'needed' && v.helped))) return false;
  }
  const seed = v.seed as number, card = v.card as OrderCard, orders = v.orders as number;
  if (!record(card) || !keys(card, ['index', 'kind', 'need', 'got', 'more']) || !Array.isArray(card.more) || !card.more.every(p => record(p) && keys(p, ['kind', 'need', 'got']))) return false;
  if (!validLookCard(card, seed, orders, level.orderLength, true)) return false;
  // A card cut to two shows only once slot J's drop is due.
  if (card.need === 1 && card.more[0].need === 1 && tick < cutTick(slots)) return false;
  const next = look.next as OrderCard, afterNext = look.afterNext as OrderCard;
  for (const [c, index] of [[next, orders + 1], [afterNext, orders + 2]] as const) {
    if (!record(c) || !keys(c, ['index', 'kind', 'need', 'got', 'more']) || !Array.isArray(c.more) || !validLookCard(c, seed, index, level.orderLength, false)) return false;
  }
  if (v.drops as number - v.fruit.length !== height + (v.missed as number) + (v.bounced as number)) return false;
  if (!whole(v.score) || v.score > height + orders * level.orderLength || !whole(v.event)) return false;
  if (v.phase === 'end' && (v.fruit.length || drops !== slots.length)) return false;
  return keys(v, STATE_KEYS);
}

export const orderEngine: ArcadeEngine<OrderState, OrderInput> = {
  create: (level, seed, helper) => createOrder(level, seed, helper),
  step: orderStep,
  reduce: orderReduce,
  result: orderResult,
  validate: validateOrder,
};
