/**
 * Number Splash's pure engine, on the arcade's usual seam (create, step, input, result, validate)
 * (spec-fruit-splash: "Number Splash (learning world, 8 levels)"). Engine and proofs only: the lagoon draws it in
 * splash p2.07, and still mode comes in splash p2.08.
 *
 * - A shell shows a target and the running total. Fruit float up in bubbles (numberRules.ts) and the bubble is what's
 *   cut, along the same swipe segments, with the same fingers and rest rule as the slicing worlds (fingers.ts, cut.ts).
 * - A sliced bubble adds its fruit's number to the total. A bubble whose number would take the total past the target
 *   bounces off unharmed and stays where it is; the same swipe never bounces it twice.
 * - **Several in one frame.** Every cut that arrives before time next moves (at least one whole tick) is one frame.
 *   They are taken together when the frame ends: when time next moves, or at a pause. Fingers go in the order they
 *   touched down, each touchdown ranked as it lands (a finger that lifts and touches down again in the frame ranks
 *   as a new touch), and each finger's cuts in the order its trail reached them. Each is judged against the total
 *   after the ones before. A bubble reached by two fingers in one frame goes to the one that touched down first. A
 *   cut after a target is made counts toward the next. A frame holding more than `MAX_STRUCK` cuts (only many
 *   touches landing and lifting inside one tick can do it) takes the ones it holds first, then goes on.
 * - **One way in.** Every input, time included, goes through `intake`: the only place a frame ends.
 * - When the total reaches the target, the target pops with a cheer (a `made` event), the total starts again at 0 and
 *   the next target shows. A level is a fixed number of targets (5 to 8); after the last, the level is done.
 * - There is no clock: nothing ends a level but its targets. Nothing is lost when a bubble sinks, and nothing ever
 *   takes a point away. Finishing earns all 3 stars, and the score is 1 for each target.
 * - No puffer fish, coconuts, wind or starfruit come here: bubbles are the only things on the lagoon.
 * - Pause lifts every finger and freezes the level; resume waits for a tap, then the 3, 2, 1 count, as in the other
 *   worlds. The level counts as helped from the first moment Helper was on.
 */
import type { ArcadeEngine, ArcadeResult, LevelId } from '../../../types';
import { validLevelId } from '../../../types';
import { segmentHits } from './cut';
import { validHands } from './engine';
import { cloneHands, emptyHands, releaseAll, restTick, touchDown, touchMove, touchUp, type Hands, type Stroke } from './fingers';
import { numberLevel, numberLevels, numberTargets, type NumberLevel } from './numberLevels';
import { bubbleAt, bubbleEnd, draw, inView, nextValue, type Bubble } from './numberRules';
import { MAX_IN_VIEW, RESURFACE_TICKS, STAGGER_TICKS } from './numberTuning';
import { COUNT_TICKS, CUT_MARGIN, EVENT_TICKS, MAX_FINGERS, MAX_STEP_SECONDS, TICK_SLACK, TICKS_PER_SECOND } from './tuning';

export type NumberHold = 'none' | 'paused' | 'tap' | 'count';
/** A place: its bubble, or the tick it rises next. */
export type NumberSlot = { bubble: Bubble | null; next: number };
/** A cut waiting for its frame to end: the bubble, the finger, its touch's rank in touchdown order, the swipe, the stroke's arrival in the frame and its place along the segment. */
export type Struck = { tick: number; id: number; finger: number; swipe: number; rank: number; seq: number; t: number };
/** A finger down, and the rank its touchdown took: the fingers' touchdown order, kept by identity. */
export type Touch = { id: number; rank: number };
export type NumberEvent =
  | { kind: 'slice'; tick: number; id: number; value: number; total: number; x: number; y: number }
  | { kind: 'bounce'; tick: number; id: number; value: number; x: number; y: number }
  /** A target made: it pops with a cheer. `made` counts the targets made so far. */
  | { kind: 'made'; tick: number; target: number; made: number };

export type NumberState = {
  v: 1;
  level: LevelId;
  seed: number;
  helper: boolean;
  helped: boolean;
  phase: 'play' | 'done';
  hold: NumberHold;
  count: number;
  tick: number;
  carry: number;
  /** The bubbles' draws. */
  rng: number;
  /** The level's targets, from its seed. */
  targets: number[];
  /** Targets made so far; also the score. */
  made: number;
  /** The running total toward the target showing. */
  total: number;
  score: number;
  slots: NumberSlot[];
  nextId: number;
  hands: Hands;
  /** Each finger down (in the same order as `hands.fingers`) with its touchdown's rank; the next rank. */
  touches: Touch[];
  nextTouch: number;
  /** This frame's cuts, taken together when it ends. */
  struck: Struck[];
  sliced: number;
  bounces: number;
  events: NumberEvent[];
};

export type NumberInput =
  | { type: 'tick' }
  | { type: 'down'; id: number; x: number; y: number }
  | { type: 'move'; id: number; x: number; y: number }
  | { type: 'up'; id: number }
  | { type: 'cancel'; id: number }
  | { type: 'releaseAll' }
  | { type: 'tap' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'helper'; on: boolean };

export type NumberResult = ArcadeResult & { helped: boolean; skill: NumberLevel['band']['skill'] };

export const MAX_NUMBER_EVENTS = 64;
/**
 * A frame holds at most one cut per bubble and touch: four fingers on four bubbles. More only comes from touches
 * landing and lifting again inside one tick; then the frame so far is taken first.
 */
export const MAX_STRUCK = MAX_IN_VIEW * MAX_FINGERS;

export function createNumber(level: NumberLevel | 'endless', seed: number, helper: boolean): NumberState {
  if (level === 'endless') throw new Error('Number Splash has no Free Play');
  return {
    v: 1,
    level: level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    phase: 'play',
    hold: 'none',
    count: 0,
    tick: 0,
    carry: 0,
    rng: seed >>> 0,
    targets: numberTargets(level, seed >>> 0),
    made: 0,
    total: 0,
    score: 0,
    slots: Array.from({ length: MAX_IN_VIEW }, (_, k) => ({ bubble: null, next: 1 + k * STAGGER_TICKS })),
    nextId: 0,
    hands: emptyHands(),
    touches: [],
    nextTouch: 0,
    struck: [],
    sliced: 0,
    bounces: 0,
    events: [],
  };
}

const clone = (s: NumberState): NumberState => ({
  ...s,
  targets: [...s.targets],
  slots: s.slots.map(p => ({ bubble: p.bubble && { ...p.bubble }, next: p.next })),
  hands: cloneHands(s.hands),
  touches: s.touches.map(t => ({ ...t })),
  struck: s.struck.map(c => ({ ...c })),
  events: s.events.map(e => ({ ...e })),
});

function pushEvent(s: NumberState, e: NumberEvent) {
  s.events.push(e);
  if (s.events.length > MAX_NUMBER_EVENTS) s.events.splice(0, s.events.length - MAX_NUMBER_EVENTS);
}

/** What's left of the target showing. */
export const leftOf = (s: Pick<NumberState, 'targets' | 'made' | 'total'>) => s.targets[s.made] - s.total;

/** Records every bubble in view the stroke reaches, for the frame's end. A full frame is taken first. */
function strike(s: NumberState, stroke: Stroke) {
  const touch = s.touches.find(t => t.id === stroke.finger);
  if (!touch) return;
  const hits: Struck[] = [];
  for (const p of s.slots) {
    const b = p.bubble;
    if (!b || !inView(b, s.tick)) continue;
    const at = bubbleAt(b, s.tick), t = segmentHits(stroke.from, stroke.to, at, at.r + CUT_MARGIN);
    if (t === null || s.struck.some(c => c.id === b.id && c.rank === touch.rank)) continue;
    hits.push({ tick: s.tick, id: b.id, finger: stroke.finger, swipe: stroke.swipe, rank: touch.rank, seq: 0, t });
  }
  if (!hits.length) return;
  if (s.struck.length + hits.length > MAX_STRUCK) {
    // A full frame is taken first; then this stroke is judged again against what is left on the lagoon.
    endFrame(s);
    if (s.phase === 'play') strike(s, stroke);
    return;
  }
  // Every hit of one stroke shares its arrival number; along the stroke they go in the order the trail reached them.
  const seq = s.struck.length ? s.struck[s.struck.length - 1].seq + 1 : 0;
  hits.sort((x, y) => x.t - y.t || x.id - y.id);
  for (const h of hits) s.struck.push({ ...h, seq });
}

/** The frame ends: its cuts are taken in finger touchdown order, then trail order, each against the total so far. */
function endFrame(s: NumberState) {
  if (!s.struck.length) return;
  const cuts = s.struck.sort((a, b) => a.rank - b.rank || a.seq - b.seq || a.t - b.t);
  s.struck = [];
  const level = numberLevel(s.level);
  for (const c of cuts) {
    if (s.phase === 'done') break;
    const p = s.slots.find(q => q.bubble?.id === c.id), b = p?.bubble;
    if (!p || !b) continue;
    const at = bubbleAt(b, s.tick);
    if (b.value > leftOf(s)) {
      // Past the target: it bounces off unharmed, once per swipe.
      if (b.bounced === c.swipe) continue;
      b.bounced = c.swipe;
      s.bounces++;
      pushEvent(s, { kind: 'bounce', tick: s.tick, id: b.id, value: b.value, x: at.x, y: at.y });
      continue;
    }
    p.bubble = null;
    p.next = s.tick + RESURFACE_TICKS;
    s.sliced++;
    s.total += b.value;
    pushEvent(s, { kind: 'slice', tick: s.tick, id: b.id, value: b.value, total: s.total, x: at.x, y: at.y });
    if (s.total === s.targets[s.made]) {
      const target = s.targets[s.made];
      s.made++;
      s.score = s.made;
      s.total = 0;
      pushEvent(s, { kind: 'made', tick: s.tick, target, made: s.made });
      if (s.made === level.count) {
        s.phase = 'done';
        s.carry = 0;
      }
    }
  }
}

/** Lets go of a finger's touch, or of every one. */
function letGo(s: NumberState, id: number | null) {
  s.touches = id === null ? [] : s.touches.filter(t => t.id !== id);
}

/**
 * Every input, time included, comes in here: the one place a frame ends (when at least one whole tick of time moves,
 * or at a pause). `dt` is read only for time.
 */
function intake(s: NumberState, input: NumberInput, dt: number): NumberState {
  if (s.phase === 'done') return s;
  switch (input.type) {
    case 'tick':
      return advance(s, dt);
    case 'down': {
      const next = clone(s);
      const slotted = touchDown(next.hands, input.id, input.x, input.y, s.tick, s.hold !== 'none');
      if (!slotted && !next.hands.ignored.includes(input.id)) return s;
      if (slotted) next.touches.push({ id: input.id, rank: next.nextTouch++ });
      if (s.hold === 'tap') {
        next.hold = 'count';
        next.count = COUNT_TICKS;
      }
      return next;
    }
    case 'move': {
      if (!s.hands.fingers.some(f => f.id === input.id)) return s;
      const next = clone(s);
      const stroke = touchMove(next.hands, input.id, input.x, input.y, s.tick);
      if (stroke && s.hold === 'none') strike(next, stroke);
      return next;
    }
    case 'up':
    case 'cancel': {
      if (!s.hands.fingers.some(f => f.id === input.id) && !s.hands.ignored.includes(input.id)) return s;
      const next = clone(s);
      touchUp(next.hands, input.id);
      letGo(next, input.id);
      return next;
    }
    case 'releaseAll': {
      if (!s.hands.fingers.length && !s.hands.ignored.length) return s;
      const next = clone(s);
      releaseAll(next.hands);
      letGo(next, null);
      return next;
    }
    case 'tap':
      return s.hold === 'tap' ? { ...clone(s), hold: 'count', count: COUNT_TICKS } : s;
    case 'pause': {
      if (s.hold === 'paused') return s;
      const next = clone(s);
      // The frame's cuts are taken before the level freezes, then every finger lifts.
      endFrame(next);
      if (next.phase === 'done') return next;
      releaseAll(next.hands);
      letGo(next, null);
      next.hold = 'paused';
      next.count = 0;
      next.carry = 0;
      return next;
    }
    case 'resume':
      return s.hold === 'paused' ? { ...clone(s), hold: 'tap' } : s;
    case 'helper':
      return input.on === s.helper ? s : { ...clone(s), helper: input.on, helped: s.helped || input.on };
  }
}

/**
 * `dt` seconds of play. Time that adds up to less than a tick only carries: the frame goes on. When at least one
 * tick moves, the frame's cuts are taken first. A frozen level, a finished one, and a step of no time take nothing.
 */
function advance(s: NumberState, dt: number): NumberState {
  if ((s.hold !== 'none' && s.hold !== 'count') || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt);
  const ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK));
  const left = total - ticks / TICKS_PER_SECOND;
  const next = clone(s);
  next.carry = left < TICK_SLACK / TICKS_PER_SECOND ? 0 : left;
  if (!ticks) return next;
  endFrame(next);
  if (next.phase !== 'play') {
    next.carry = 0;
    return next;
  }
  for (let i = 0; i < ticks; i++) {
    if (next.hold === 'count') {
      next.count--;
      if (next.count <= 0) {
        next.count = 0;
        next.hold = 'none';
      }
    } else tick(next);
  }
  return next;
}

/** One input; time moves only through `numberStep`. */
export const numberReduce = (s: NumberState, input: NumberInput): NumberState => intake(s, input, 0);
/** One input, or `dt` seconds of play for a tick. */
export const numberStep = (s: NumberState, input: NumberInput, dt: number): NumberState => intake(s, input, dt);

/** The bubble a place raises now: its number from what's left and what's on the lagoon, its fruit drawn. */
function rise(s: NumberState, slot: number) {
  const level = numberLevel(s.level);
  const shown = s.slots.flatMap(p => (p.bubble ? [p.bubble.value] : []));
  let value = 1;
  if (!level.band.plain) {
    const v = nextValue(level.band, leftOf(s), shown, s.rng);
    s.rng = v.rng;
    value = v.value;
  }
  const look = draw(s.rng, 0, 3);
  s.rng = look.rng;
  s.slots[slot] = { bubble: { id: s.nextId++, slot, value, look: look.value, start: s.tick, helper: s.helper, bounced: -1 }, next: -1 };
}

function tick(s: NumberState) {
  s.tick++;
  for (const p of s.slots) {
    if (p.bubble && s.tick >= bubbleEnd(p.bubble)) {
      // Sunk out of view: nothing is lost, and the place rises again after the pause.
      p.bubble = null;
      p.next = s.tick + RESURFACE_TICKS;
    }
  }
  for (let k = 0; k < s.slots.length; k++) if (!s.slots[k].bubble && s.tick >= s.slots[k].next) rise(s, k);
  restTick(s.hands, s.tick);
  while (s.events.length && s.tick - s.events[0].tick > EVENT_TICKS) s.events.shift();
}

export function numberResult(s: NumberState): NumberResult | null {
  if (s.phase !== 'done') return null;
  return { cleared: true, outcome: 'cleared', stars: 3, score: s.score, detail: `${s.score} number${s.score === 1 ? '' : 's'} made`, helped: s.helped, skill: numberLevel(s.level).band.skill };
}

/** The skill a finished level credits, and only that one; none before it is done. */
export const numberCredit = (s: NumberState) => numberResult(s)?.skill ?? null;

// ---- Validation: refuses any state a real level cannot reach. ----

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => record(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const MAX_TICK = 2 ** 31;

function validBubble(v: unknown, slot: number, tick: number, level: NumberLevel, nextId: number, helped: boolean): v is Bubble {
  if (!exact(v, ['id', 'slot', 'value', 'look', 'start', 'helper', 'bounced'])) return false;
  const [lo, hi] = level.band.fruit;
  if (!int(v.id, 0, nextId - 1) || v.slot !== slot || !int(v.value, lo, hi) || !int(v.look, 0, 3) || !int(v.start, 1, tick) || !bool(v.helper) || !int(v.bounced, -1, MAX_TICK)) return false;
  if (v.helper && !helped) return false;
  return tick < bubbleEnd(v as Bubble);
}

function validEvent(v: unknown, tick: number, level: NumberLevel): boolean {
  if (!record(v) || !int(v.tick, 0, tick) || tick - (v.tick as number) > EVENT_TICKS) return false;
  if (v.kind === 'made') return exact(v, ['kind', 'tick', 'target', 'made']) && int(v.target, level.range[0], level.range[1]) && int(v.made, 1, level.count);
  const keys = v.kind === 'slice' ? ['kind', 'tick', 'id', 'value', 'total', 'x', 'y'] : ['kind', 'tick', 'id', 'value', 'x', 'y'];
  if ((v.kind !== 'slice' && v.kind !== 'bounce') || !exact(v, keys)) return false;
  if (!int(v.id, 0, MAX_TICK) || !int(v.value, level.band.fruit[0], level.band.fruit[1]) || !num(v.x, -1, 1) || !num(v.y, -1, 1)) return false;
  return v.kind !== 'slice' || int(v.total, 1, level.range[1]);
}

export function validNumber(v: unknown): v is NumberState {
  if (!exact(v, ['v', 'level', 'seed', 'helper', 'helped', 'phase', 'hold', 'count', 'tick', 'carry', 'rng', 'targets', 'made', 'total', 'score', 'slots', 'nextId', 'hands', 'touches', 'nextTouch', 'struck', 'sliced', 'bounces', 'events'])) return false;
  if (v.v !== 1 || !validLevelId(v.level) || !numberLevels.some(l => l.id === v.level)) return false;
  const level = numberLevel(v.level);
  if (!int(v.seed, 0, 0xffffffff) || !int(v.rng, 0, 0xffffffff) || !bool(v.helper) || !bool(v.helped) || (v.helper && !v.helped)) return false;
  if (v.phase !== 'play' && v.phase !== 'done') return false;
  if (v.hold !== 'none' && v.hold !== 'paused' && v.hold !== 'tap' && v.hold !== 'count') return false;
  if (!int(v.count, 0, COUNT_TICKS) || (v.hold === 'count') !== (v.count > 0)) return false;
  if (!int(v.tick, 0, MAX_TICK) || !num(v.carry, 0, 1 / TICKS_PER_SECOND)) return false;
  const tick = v.tick as number;
  // The targets are the seed's; the score is the targets made, and the total is short of the one showing.
  const planned = numberTargets(level, v.seed as number);
  if (!Array.isArray(v.targets) || v.targets.length !== planned.length || v.targets.some((t, i) => t !== planned[i])) return false;
  if (!int(v.made, 0, level.count) || v.score !== v.made || (v.phase === 'done') !== (v.made === level.count)) return false;
  if (v.phase === 'done' ? v.total !== 0 : !int(v.total, 0, planned[v.made as number] - 1)) return false;
  if (!int(v.nextId, 0, MAX_TICK) || !int(v.sliced, 0, v.nextId as number) || !int(v.bounces, 0, MAX_TICK)) return false;
  // Every target made took at least two fruit, and a total above 0 at least one more. Plain fruit are worth 1 each,
  // so there the fruit sliced are exactly the targets made and the total.
  const made = v.made as number, total = v.total as number, sliced = v.sliced as number;
  if (sliced < 2 * made + (total > 0 ? 1 : 0)) return false;
  if (level.band.plain && sliced !== planned.slice(0, made).reduce((a, b) => a + b, 0) + total) return false;
  // Four places, each holding a bubble in view or rising again later; ids unique and below the next.
  if (!Array.isArray(v.slots) || v.slots.length !== MAX_IN_VIEW) return false;
  const ids = new Set<number>();
  for (let k = 0; k < MAX_IN_VIEW; k++) {
    const p = v.slots[k];
    if (!exact(p, ['bubble', 'next'])) return false;
    if (p.bubble === null) {
      if (!int(p.next, tick + 1, tick + Math.max(RESURFACE_TICKS, 1 + k * STAGGER_TICKS))) return false;
    } else {
      if (p.next !== -1 || !validBubble(p.bubble, k, tick, level, v.nextId as number, v.helped as boolean) || ids.has(p.bubble.id)) return false;
      ids.add(p.bubble.id);
    }
  }
  if (!validHands(v.hands, tick, v.hold !== 'none')) return false;
  // One touch per finger down, in the same order, ranked in that order, below the next rank.
  const fingers = (v.hands as Hands).fingers;
  if (!int(v.nextTouch, 0, MAX_TICK) || !Array.isArray(v.touches) || v.touches.length !== fingers.length) return false;
  let rank = -1;
  for (const [i, t] of (v.touches as unknown[]).entries()) {
    if (!exact(t, ['id', 'rank']) || t.id !== fingers[i].id || !int(t.rank, rank + 1, (v.nextTouch as number) - 1)) return false;
    rank = t.rank as number;
  }
  // This frame's cuts: on this tick, of bubbles in view, at most one per bubble and touch.
  if (!Array.isArray(v.struck) || v.struck.length > MAX_STRUCK || (v.struck.length && (v.hold !== 'none' || v.phase !== 'play'))) return false;
  const seen = new Set<string>();
  let last: { seq: number; t: number } = { seq: -1, t: 0 };
  for (const c of v.struck as unknown[]) {
    if (!exact(c, ['tick', 'id', 'finger', 'swipe', 'rank', 'seq', 't']) || c.tick !== tick || !num(c.t, 0, 1)) return false;
    // Strokes in arrival order, numbered from 0 with no gaps; one stroke's hits in trail order.
    if (!(c.seq === last.seq + 1 || (c.seq === last.seq && (c.t as number) >= last.t))) return false;
    last = { seq: c.seq as number, t: c.t as number };
    if (!ids.has(c.id as number) || !int(c.rank, 0, (v.nextTouch as number) - 1) || !int(c.swipe, 0, MAX_TICK) || !int(c.finger, -MAX_TICK, MAX_TICK)) return false;
    const key = `${c.id}:${c.rank}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  if (!Array.isArray(v.events) || v.events.length > MAX_NUMBER_EVENTS || !v.events.every(e => validEvent(e, tick, level))) return false;
  if ((v.phase === 'done' || v.hold === 'paused' || v.hold === 'tap') && v.carry !== 0) return false;
  return true;
}

export const numberEngine: ArcadeEngine<NumberState, NumberInput, NumberLevel> = {
  create: createNumber,
  step: numberStep,
  reduce: numberReduce,
  result: numberResult,
  validate: validNumber,
};
