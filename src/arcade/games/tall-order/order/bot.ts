/**
 * Tall Order's planning bot (spec-tall-order: Fairness). It plays the real engine with one finger, like a careful
 * child:
 *
 * - It sees only what a child sees: the fruit in view (those whose bottom has come into the playfield, as the eased
 *   camera stands), the tower's top and the tray where they are drawn, and the card on screen. It never reads the seed,
 *   the plan, the drops to come or any other engine state: all it is given is `sightOf` of a moment 0.35 s old.
 * - It reacts 0.35 s late, and its finger moves the tray no faster than 1.0 H/s. Its finger goes down where the tray
 *   stands, so the tray never jumps or glides to it.
 * - It knows what a child learns of the rules: fruit fall straight down at a steady speed, and the card's kind is the
 *   kind to catch. From two sightings of a fruit it works out how fast it falls, and so which fruit lands next and
 *   which have already landed in the 0.35 s it hasn't seen yet.
 *
 * It goes under the next fruit to land of a kind the card still asks for, and stops there. From World 2 on, fruit the
 * card doesn't ask for fall too: when one of them will land before the next fruit it wants, it steps the tray far
 * enough aside that the fruit misses the tower, then goes on to the fruit it wants. Once it reckons the card is
 * finished, by the fruit it has seen land, it waits for the next card rather than guess. A shaky hand stops each time
 * up to 0.03 H to either side of where it meant to (`shake`), following one of ten fixed patterns per seed.
 */
import type { OrderState } from './engine';
import { cameraBottom, catchLine } from './camera';
import type { FruitKind } from './levels';
import type { CardPart } from './orders';
import { topOffset } from './tower';
import { TICKS_PER_SECOND, TRAY_RANGE } from './tuning';

/** What the bot reacts to is this old: 0.35 s. */
export const REACTION_SECONDS = 0.35;
export const REACTION_TICKS = Math.round(REACTION_SECONDS * TICKS_PER_SECOND);
/** Its finger moves the tray no faster than this, in H/s. */
export const BOT_SPEED = 1;
/** A shaky hand stops the tray up to this far to either side of where it meant to. */
export const SHAKE = 0.03;
/** Fixed shaky patterns per seed. */
export const SHAKY_PATTERNS = 10;
/** The bot looks and moves its finger 60 times a second. */
export const FRAME_TICKS = 4;
export const FRAME_SECONDS = FRAME_TICKS / TICKS_PER_SECOND;
/**
 * How far aside the tray steps from a fruit the card doesn't want: the tower's reach (0.08 H, 0.10 H with Helper) plus
 * room for its lean behind a moving tray. Near the middle the tray's range allows less, and it goes as far as it can.
 */
export const DODGE = 0.16;

/** A fruit in view, where it is drawn: its middle sideways, its bottom above the tray's line, and its kind. */
export type SeenFruit = { x: number; bottom: number; kind: FruitKind };
/** Everything a child can see of one moment. */
export type Sight = {
  tick: number;
  /** The round is still being played. */
  playing: boolean;
  /** The tray's middle, and the tower's top fruit's middle where it is drawn (the tray's, with no tower). */
  tray: number;
  top: number;
  /** The catch line: the top of the tower. */
  line: number;
  /** The card on screen: its first kind, how many it asks for and how many it has, and its other kinds (from World 2). */
  card: { kind: FruitKind; need: number; got: number; more: readonly CardPart[] };
  fruit: SeenFruit[];
};

/** The keys a sight carries, and nothing else. */
export const SIGHT_KEYS = ['tick', 'playing', 'tray', 'top', 'line', 'card', 'fruit'] as const;

/** What the round shows at this moment: the fruit in view, the tray, the tower's top and the card. */
export function sightOf(s: OrderState): Sight {
  const top = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks) + 1;
  const fruit: SeenFruit[] = [];
  for (const f of s.fruit) {
    const bottom = f.from - (f.fall * (s.tick - f.at)) / TICKS_PER_SECOND;
    if (bottom <= top) fruit.push({ x: f.x, bottom, kind: f.kind });
  }
  return {
    tick: s.tick,
    playing: s.phase === 'play',
    tray: s.tray.x,
    top: s.height ? s.tray.x + topOffset(s.bend, s.tick, s.tray.x) : s.tray.x,
    line: catchLine(s.height),
    card: { kind: s.card.kind, need: s.card.need, got: s.card.got, more: s.card.more.map(p => ({ ...p })) },
    fruit,
  };
}

/** Where a shaky hand stops the tray, from where it meant to: its `stop`th stop, counted from 0. */
export type Shake = (stop: number) => number;
export const steady: Shake = () => 0;

/**
 * The bot's own mind: what it saw the moment before, and where it is going. It decides from a sight alone; given the
 * same sights in the same order, it makes the same moves.
 */
export type OrderBot = { aim: (sight: Sight, finger: number) => number };

export function createBot(shake: Shake = steady): OrderBot {
  let before: Sight | null = null, target: SeenFruit | null = null, stops = 0, stop = 0;
  /** The place of the fruit the tray is stepping away from, while it is. */
  let dodge: number | null = null;
  /** How fast a fruit falls, from two sightings of it (fruit fall straight down, so it keeps its place sideways). */
  const speedOf = (f: SeenFruit, now: Sight) => {
    const was = before?.fruit.find(g => g.x === f.x);
    return was && now.tick > before!.tick ? (was.bottom - f.bottom) / ((now.tick - before!.tick) / TICKS_PER_SECOND) : null;
  };
  return {
    aim(sight, finger) {
      const late = REACTION_SECONDS + FRAME_SECONDS;
      const parts = [sight.card, ...sight.card.more], wants = (k: FruitKind) => parts.some(p => p.kind === k && p.got < p.need);
      // Each fruit's bottom now, worked out from its fall: those still over the catch line are coming, the rest landed
      // in the moment the bot hasn't seen yet.
      const seen = sight.fruit.map(f => { const v = speedOf(f, sight); return { f, gone: v !== null && f.bottom - v * late < sight.line - 1e-9 }; });
      const coming = seen.filter(c => !c.gone).sort((a, b) => a.f.bottom - b.f.bottom);
      const next = coming.find(c => wants(c.f.kind));
      // A fruit the card doesn't want, landing before the next it does. Once the fruit it has seen land fill the card,
      // the next card is about to show, so it doesn't guess which fruit that card wants.
      const done = parts.every(p => p.need - p.got - seen.filter(c => c.gone && c.f.kind === p.kind).length <= 0);
      const threat = done ? undefined : coming.find(c => !wants(c.f.kind) && (!next || c.f.bottom < next.f.bottom));
      before = sight;
      if (threat) {
        const meant = next ? next.f.x : target ? stop : finger, x = threat.f.x;
        const sides = [x - DODGE, x + DODGE].map(c => Math.max(-TRAY_RANGE, Math.min(TRAY_RANGE, c)));
        const clear = sides.filter(c => Math.abs(c - x) >= DODGE - 1e-9);
        const aside = clear.length ? clear.sort((a, b) => Math.abs(a - meant) - Math.abs(b - meant))[0] : sides.sort((a, b) => Math.abs(b - x) - Math.abs(a - x))[0];
        if (!target || dodge !== x) {
          target = threat.f;
          dodge = x;
          stop = Math.max(-TRAY_RANGE, Math.min(TRAY_RANGE, aside + shake(stops++)));
          // A shaky stop never shakes back toward the fruit it steps away from.
          if (Math.abs(stop - x) < Math.abs(aside - x)) stop = aside;
        }
        return stop;
      }
      if (!next) return target ? stop : finger;
      if (!target || dodge !== null || next.f.x !== target.x) {
        target = next.f;
        dodge = null;
        stop = Math.max(-TRAY_RANGE, Math.min(TRAY_RANGE, target.x + shake(stops++)));
      }
      return stop;
    },
  };
}

/** The finger's next place: toward `aim`, no farther than 1.0 H/s allows in one frame. */
export const reach = (finger: number, aim: number, seconds = FRAME_SECONDS, speed = BOT_SPEED) => {
  const most = speed * seconds, gap = aim - finger;
  return Math.abs(gap) <= most ? aim : finger + Math.sign(gap) * most;
};
