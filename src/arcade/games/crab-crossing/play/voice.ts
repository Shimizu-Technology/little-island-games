/**
 * What VoiceOver says during a crossing round (spec: Controls and access). Pure: the round's states
 * go in, a few short, kind words come out, and only when something happens: a landing, the tram's
 * bell, a hit, a heart, a goal. Never one on every frame.
 *
 * "Check ahead" never copies a rule. It plays every move the child can make through the engine
 * itself and looks at what happened. One function, `decide`, weighs them all the same way and picks
 * by one rule: "Clear." or "Wait." while they are safe and lead somewhere, else a way that is safe at
 * every tick of the half second a reply can take, else the way safe at most of them, with "Not safe
 * here." in front. A wait that only runs out is never offered while a safe way is open. Every answer
 * names one way, and one breath never names two.
 */
import type { Direction } from '../../grid/rules';
import { crossingIn, crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { crossingLevel } from '../crossing/levels';
import { COLS, HOP_TICKS, QUEUE_MAX, REACTION_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import { isSolid, stoneAt, tramBell, type BlockerKind, type Row, type World } from '../crossing/world';
import { describeCountingStep } from './learning';

/**
 * Go, wait, or hop back, forward or to one side because staying is not safe ("forward", never
 * "clear", when it is not safe at every reply), or step aside on a rest strip from what stands in the way.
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
export const WAIT_TICKS = REPLY_TICKS + HOP_TICKS + REACTION_TICKS;
/** On a lane, staying put this long is always worth a "wait". */
const LONG_TICKS = 3 * TICKS_PER_SECOND;
/**
 * A child who hears "wait" asks again 0.5 to 0.65 s later (by ear: 0.35 s to hear it, 0.3 s more).
 * A wait leads somewhere only if it does at the start, the middle and the end of that window.
 */
export const ASK_WINDOW: readonly number[] = [0.5, 0.575, 0.65].map((t) => Math.round(t * TICKS_PER_SECOND));
/** The same window, latest first: a wait that runs out fails at the far end without exploring the near one. Same answers, less work. */
const ASK_LATEST_FIRST: readonly number[] = [...ASK_WINDOW].reverse();
/** A rough look asks whether a wait ends with a way on every this many ticks. */
const WAIT_STEP = 60;
/** After landing and the proving bot's reaction time, a way on or back that is safe at any of these. */
const ESCAPE_TICKS = [0, 0.25, 0.5].map((t) => Math.round(t * TICKS_PER_SECOND));
/** Where a rough look asks whether a forward hop leads on: at once, mid-reply and at the end of the reply time. */
const LOOK_REPLIES = [0, REPLY_TICKS / 2, REPLY_TICKS].map(Math.round);
/** Where the deeper look from the sand (`goesOn`, deep) follows a forward hop: mid-reply and at the end of the reply time. */
const DEEP_REPLIES = [REPLY_TICKS / 2, REPLY_TICKS].map(Math.round);
/** How many rows the deeper look from the sand follows, at least and at most. */
const DEEP_ROWS = { min: 2, max: 4 } as const;
/** Standing still is followed this many ticks at a time, then tick by tick where something happened. */
const CHUNK = 12;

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
/**
 * A hop started from `at`, played by the engine until it lands and the Islander has stood a
 * moment. The moment it lands is kept only when asked for (`landing`).
 */
function tryHop(e: Rules, at: CrossingState, direction: Direction, landing = false): Try {
  // A hop asked for in the air waits its turn behind the ones queued; past QUEUE_MAX it is dropped.
  if (at.hop && at.queue.length >= QUEUE_MAX) return { result: 'blocked', after: at };
  const started = e.reduce(at, { type: 'hop', direction });
  if (started.event !== at.event && started.cue === 'blocked') return { result: 'blocked', after: at };
  const ticks = (at.hop ? HOP_TICKS - at.hop.t + at.queue.length * HOP_TICKS : 0) + HOP_TICKS,
    land = landing ? later(e, started, ticks) : undefined,
    after = land ? later(e, land, REACTION_TICKS) : later(e, started, ticks + REACTION_TICKS);
  if (hurt(at, after)) return { result: 'hit', after };
  if (after.phase === 'cleared' || !at.hop) return { result: 'safe', after, land };
  // From the air the hop starts when the ones before it land. It moved if, without it, standing
  // would have been hit, or if it made a start and a landing (two events) beyond what the round
  // does without it; never a bump at a rock or the edge.
  const alone = later(e, at, ticks + REACTION_TICKS);
  return { result: hurt(at, alone) || after.event - alone.event >= 2 ? 'safe' : 'blocked', after, land };
}

/**
 * Standing still from `base` on, as the engine plays it, until the first hit. Where the Islander
 * stands still the engine moves only the lanes, so what happens next depends on the square (or the
 * ride) and the time alone: every landing there in one question shares one look (Moments.stand),
 * and a hop from there at a given tick is worked out once.
 */
class Stand {
  /** The moment every CHUNK ticks from the base, as far as standing has been followed. */
  private readonly marks: CrossingState[];
  private readonly hops = new Map<string, boolean>();
  private readonly ons = new Map<string, boolean>();
  /** The tick of the first hit, once found. */
  private hit = Infinity;
  constructor(
    readonly e: Rules,
    readonly base: CrossingState,
  ) {
    this.marks = [base];
  }
  /** Standing is safe from the base through tick `t`. */
  safeTo(t: number): boolean {
    while (this.hit === Infinity && this.base.tick + (this.marks.length - 1) * CHUNK < t) {
      const last = this.marks[this.marks.length - 1];
      // The round has ended (the finish): nothing more happens.
      if (last.phase !== 'play') return true;
      const next = later(this.e, last, CHUNK);
      if (!hurt(this.base, next)) {
        this.marks.push(next);
        continue;
      }
      // Something happened within this chunk: find the tick.
      for (let k = 1; k <= CHUNK; k++)
        if (hurt(this.base, later(this.e, last, k))) {
          this.hit = last.tick + k;
          break;
        }
    }
    return t < this.hit;
  }
  /** Ticks standing stays safe from tick `t`, up to `limit`. */
  safeFor(t: number, limit: number): number {
    return this.safeTo(t + limit) ? limit : Math.max(0, this.hit - 1 - t);
  }
  /** The moment at tick `t`, standing safely until then. */
  at(t: number): CrossingState {
    const i = Math.min(Math.floor((t - this.base.tick) / CHUNK), this.marks.length - 1),
      mark = this.marks[i];
    return mark.phase === 'play' ? later(this.e, mark, t - mark.tick) : mark;
  }
  /** A hop `dir` made at tick `t`, after standing safely until then, lands safely and stands the reaction time. */
  hop(m: Moments, dir: Direction, t: number): boolean {
    if (!this.safeTo(t)) return false;
    const key = `${dir}|${t}`;
    let safe = this.hops.get(key);
    if (safe === undefined) {
      safe = hopFrom(m, this.at(t), dir).result === 'safe';
      this.hops.set(key, safe);
    }
    return safe;
  }
  /** As `hop`, and from where it lands the Islander can carry on (`carriesOn`): the one check a way gets. */
  on(m: Moments, dir: Direction, t: number): boolean {
    if (!this.safeTo(t)) return false;
    const key = `${dir}|${t}`;
    let safe = this.ons.get(key);
    if (safe === undefined) {
      const tried = hopFrom(m, this.at(t), dir);
      safe = tried.result === 'safe' && carriesOn(m, tried.after);
      this.ons.set(key, safe);
    }
    return safe;
  }
}
/** Nothing in the air, nothing queued, no protection counting down: the same square and tick is the same moment. */
const plain = (s: CrossingState) => !s.hop && !s.queue.length && s.lives.invulnerable === 0 && s.phase === 'play';
const squareKey = (s: CrossingState) => `${s.row}|${s.ride ? `${s.ride.item},${s.ride.offset}` : s.x}`;

/**
 * One question to check ahead: the round as it will be each tick from now, worked out once and
 * shared by every move it weighs. `at(n)` is the moment a reply `n` ticks from now meets the engine.
 */
class Moments {
  private readonly states: CrossingState[];
  private readonly stands = new Map<string, Stand[]>();
  private readonly replies = new Map<string, boolean>();
  /** The deeper look's answers (`goesOn`), by square, tick and rows still to follow. */
  readonly goes = new Map<string, boolean>();
  constructor(
    readonly e: Rules,
    readonly world: World,
    readonly now: CrossingState,
  ) {
    this.states = [now];
  }
  at(n: number): CrossingState {
    while (this.states.length <= n) this.states.push(later(this.e, this.states[this.states.length - 1], 1));
    return this.states[n];
  }
  /** Ticks from now the Islander stays safe standing where they are (or where the hop in the air lands), up to `limit`. */
  stay(limit: number): number {
    return this.stand(this.now).safeFor(this.now.tick, limit);
  }
  /** Standing still from `s`: shared with every other moment on the same square that stands safely until then. */
  stand(s: CrossingState): Stand {
    if (!plain(s)) return new Stand(this.e, s);
    const key = squareKey(s),
      list = this.stands.get(key) ?? [];
    let found = list.find((g) => g.base.tick <= s.tick && g.safeTo(s.tick));
    if (!found) {
      found = new Stand(this.e, s);
      list.push(found);
      this.stands.set(key, list);
    }
    return found;
  }
  /** A hop `dir` made `n` ticks from now lands safely and the Islander can carry on from there. */
  reply(dir: Direction, n: number): boolean {
    const key = `${dir}|${n}`;
    let safe = this.replies.get(key);
    if (safe === undefined) {
      const t = hopFrom(this, this.at(n), dir);
      safe = t.result === 'safe' && carriesOn(this, t.after);
      this.replies.set(key, safe);
    }
    return safe;
  }
}

/**
 * `tryHop` from standing, with the reaction time after the landing taken from the question's shared
 * look at standing on that square (Moments.stand): the same engine, worked out once for every hop
 * that lands there.
 */
function hopFrom(m: Moments, at: CrossingState, dir: Direction): Try {
  if (at.hop) return tryHop(m.e, at, dir, true);
  const started = m.e.reduce(at, { type: 'hop', direction: dir });
  if (started.event !== at.event && started.cue === 'blocked') return { result: 'blocked', after: at };
  const land = later(m.e, started, HOP_TICKS);
  if (hurt(at, land)) return { result: 'hit', after: land };
  if (land.phase !== 'play') return { result: 'safe', after: land, land };
  const g = m.stand(land),
    t = land.tick + REACTION_TICKS;
  return g.safeTo(t) ? { result: 'safe', after: g.at(t), land } : { result: 'hit', after: land };
}

/**
 * After a hop and the reaction time, the Islander still has a safe move: a rest strip, a place to
 * wait, or a hop on or back that is safe then or a moment later. A hop that lands in a trap is not safe.
 */
function carriesOn(m: Moments, s: CrossingState): boolean {
  if (s.phase !== 'play' || m.world.row(s.row).kind === 'rest') return true;
  const g = m.stand(s);
  if (g.safeTo(s.tick + WAIT_TICKS)) return true;
  return ESCAPE_TICKS.some((d) => g.hop(m, 'up', s.tick + d) || g.hop(m, 'down', s.tick + d));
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

/**
 * The one check every move gets. A hop made `n` ticks after `from` is safe only if the Islander
 * stands safely until then, the hop lands safely, and from there they can carry on.
 */
const replyAt = (m: Moments, from: number, n: number, dir: Direction) => !hurt(m.at(from), m.at(from + n)) && m.reply(dir, from + n);
/** A hop `dir` asked for `from` ticks from now is safe at every reply tick of the half second. */
const everyReply = (m: Moments, dir: Direction, from = 0) => REPLY_ORDER.every((n) => replyAt(m, from, n, dir));
/** How many reply ticks a hop `dir` is safe at, or fewer than `beat` once it can no longer reach it. */
function safeReplies(m: Moments, dir: Direction, beat: number): number {
  let missed = 0;
  for (const n of REPLY_ORDER) if (!replyAt(m, 0, n, dir) && REPLY_ORDER.length - ++missed < beat) break;
  return REPLY_ORDER.length - missed;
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
 * A forward hop is worth making only if check ahead, asked as it lands, lets the child on: forward
 * at once, a wait that ends with forward safe, or, past what stands in the way or along a ride, a
 * step to one side. An answer that sends them back would take them back and forth over the same
 * lane. A rough look (every fourth reply tick): this only chooses between "Clear." and "Wait." on a
 * rest strip, and never makes a hop sound safe that is not.
 *
 * At `deep` 0 it looks no further than the landing. From the sand the child has already been past
 * (`deep` rows), it looks deeper: the way on must also carry on where it lands (`Stand.on`), a wait
 * on a tram track ends as the bell rings, and a forward hop's own landings, mid-reply and at the end
 * of it (DEEP_REPLIES), must go on in turn: by this deeper look for `deep` rows, then by the first
 * visit's look one row more, or to the next rest strip. A child who has retreated is not sent back
 * into a stretch that never opens.
 */
function goesOn(m: Moments, land: CrossingState | undefined, deep = 0): boolean {
  if (!land) return false;
  if (land.phase !== 'play' || m.world.row(standRow(land)).kind === 'rest') return true;
  const key = deep && plain(land) ? `${squareKey(land)}|${land.tick}|${deep}` : null,
    known = key ? m.goes.get(key) : undefined;
  if (known !== undefined) return known;
  const g = m.stand(land),
    t = land.tick,
    row = m.world.row(standRow(land)),
    stay = g.safeFor(t, LONG_TICKS),
    inWay = tryHop(m.e, land, 'up').result === 'blocked',
    bell = stay >= WAIT_TICKS && tramBell(m.world.row(standRow(land) + 1), tau(land)),
    // A step aside leads on only past what stands in the way, or along a ride.
    ways: Direction[] = [...(inWay ? [] : (['up'] as const)), ...(inWay || land.ride ? (['left', 'right'] as const) : [])],
    safe = (dir: Direction, at: number) => (deep ? g.on(m, dir, at) : g.hop(m, dir, at)),
    // Deeper: wherever the forward hop lands, it goes on too.
    further = (dir: Direction, at: number) => !deep || dir !== 'up' || DEEP_REPLIES.every((n) => goesOn(m, hopFrom(m, g.at(at + n), 'up').land, deep - 1)),
    on = (from: number) => ways.some((dir) => SOME_REPLIES.every((n) => safe(dir, t + from + n)) && further(dir, t + from));
  let goes = !bell && on(0);
  // A wait leads on when staying is safe until the child could hop and a way on is safe from a later
  // question. Deeper, a wait on a track ends once its bell rings: the tram is coming.
  for (let from = WAIT_STEP; !goes && from <= stay - WAIT_TICKS; from += WAIT_STEP) {
    if (deep && row.kind === 'tram' && tramBell(row, tau(g.at(t + from)))) break;
    goes = on(from);
  }
  if (key) m.goes.set(key, goes);
  return goes;
}
/**
 * A forward hop from a rest strip, safe at every reply tick, also leads on wherever it lands: looked
 * at three reply times (LOOK_REPLIES), or, from sand the child has been past, `deep` rows deep at two.
 */
const leadsOn = (m: Moments, deep = 0) => (deep ? DEEP_REPLIES : LOOK_REPLIES).every((n) => goesOn(m, tryHop(m.e, m.at(n), 'up', true).land, deep));

const WAYS: readonly Direction[] = ['up', 'down', 'left', 'right'];
/** On a track whose bell rings, only forward or back gets off it: sideways stays on the track. */
const offTrack = (ringing: boolean, dir: Direction) => !ringing || dir === 'up' || dir === 'down';
/**
 * Asked `t` ticks on, standing still (safe for `stay` ticks from the start), the child has a way:
 * `wayAt(t)`, or staying is safe until they could hop and they have a way at every time they may
 * ask again after that (ASK_WINDOW), in turn. Each moment is worked out once.
 */
function askedAgain(stay: number, wayAt: (t: number) => boolean): (t: number) => boolean {
  const known = new Map<number, boolean>();
  const at = (t: number): boolean => {
    let ok = known.get(t);
    if (ok === undefined) {
      ok = t <= stay && (wayAt(t) || (stay - t >= WAIT_TICKS && ASK_LATEST_FIRST.every((d) => at(t + d))));
      known.set(t, ok);
    }
    return ok;
  };
  return at;
}

/**
 * A hop `dir` leads somewhere, by a rough look (three reply times, every fourth reply tick): the
 * child lands and asks again there, and is finished, on a rest strip, or staying is safe a long
 * while, or has a way (any of the four, sideways not on a ringing track) safe at every reply tick
 * looked at, at once or by a wait that leads somewhere (`askedAgain`). Among ways safe at every
 * reply tick, one that leads somewhere comes first: the others run into a question where nothing is safe.
 */
function landsOn(m: Moments, dir: Direction): boolean {
  return LOOK_REPLIES.every((n) => {
    const { result, land } = hopFrom(m, m.at(n), dir);
    if (result !== 'safe' || !land) return false;
    const row = m.world.row(standRow(land));
    if (land.phase !== 'play' || row.kind === 'rest') return true;
    const g = m.stand(land),
      t = land.tick,
      stay = g.safeFor(t, LONG_TICKS);
    if (stay >= LONG_TICKS) return true;
    const ringing = (d: number) => row.kind === 'tram' && tramBell(row, tau(g.at(t + d)));
    return askedAgain(stay, (d) => WAYS.some((way) => offTrack(ringing(d), way) && SOME_REPLIES.every((r) => g.on(m, way, t + d + r))))(0);
  });
}

/**
 * Check ahead's whole answer: the way; whether that way is safe at every reply tick; whether
 * something stands straight ahead; and on a rest strip, the side to step to then.
 */
type Answer = { ahead: Ahead; safe: boolean; inWay: boolean; side: 'left' | 'right' | null };
const toAhead = (dir: Direction): Ahead => (dir === 'down' ? 'back' : dir === 'up' ? 'forward' : dir);

/**
 * Check ahead's answer at `s`: every move the child can make (up, down, left and right where they
 * go somewhere, and waiting), each weighed by the same check (`everyReply`), and one rule to pick:
 *
 * 1. On a track whose bell rings, a way off (forward, then back) safe at every reply tick is taken:
 *    the tram is coming or passing, and sideways stays on the track. With something straight ahead
 *    on a lane, the step toward the open column is taken while it is safe and leads somewhere:
 *    waiting never moves a rock.
 * 2. Forward safe at every reply tick says "Clear." (from a rest strip, only if it leads on, looked
 *    at deeper from sand the child has been past). The tram's bell ahead says "Wait." while a wait
 *    leads somewhere, and otherwise a safe way back first, unless only forward leads somewhere.
 * 3. "Wait." only where it leads somewhere: on a rest strip, where staying is safe for a long while
 *    (LONG_TICKS), or where the child has a way at every time they may ask again (ASK_WINDOW): a
 *    way safe at every reply tick then (sideways never counts on a ringing track), or a wait that
 *    leads somewhere in turn. A wait that only runs out is a dead end.
 * 4. Otherwise a way safe at every reply tick, in this order: forward onto a rest strip, toward the
 *    open column, back, then the other side (off a ringing track: forward, then back).
 * 5. Otherwise, while staying is safe, "Wait.": no way is safe now, and none is later either.
 * 6. Otherwise the way safe at the most reply ticks, in the same order, never called safe.
 *
 * "Blocked" is only for a rest strip with something straight ahead.
 */
function decide(e: Rules, world: World, s: CrossingState): Answer {
  const answer = (ahead: Ahead, safe: boolean, inWay = false, side: 'left' | 'right' | null = null): Answer => ({ ahead, safe, inWay, side });
  if (crossingView(s).counting) {
    const started = e.reduce(s, UP);
    return started.event !== s.event && started.cue === 'blocked' ? answer('blocked', true, true, openSide(world, s)) : answer('clear', true);
  }
  const here = world.row(standRow(s)),
    next = world.row(standRow(s) + 1),
    // A hop asked with the queue full is dropped by the engine: that is no rock in the way.
    queueFull = s.hop !== null && s.queue.length >= QUEUE_MAX,
    inWay = !queueFull && tryHop(e, s, 'up').result === 'blocked';
  // On a rest strip nothing moves: step aside toward the open way.
  if (inWay && here.kind === 'rest') return answer('blocked', true, true, openSide(world, s));
  const m = new Moments(e, world, s),
    // A rest strip stands still: staying there is safe for as long as anyone asks.
    stay = here.kind === 'rest' && !s.hop ? LONG_TICKS : m.stay(LONG_TICKS),
    waits = stay >= WAIT_TICKS,
    bellAhead = tramBell(next, tau(s)),
    ringing = here.kind === 'tram' && tramBell(here, tau(s)),
    // The side to prefer: toward the open column past what stands in the way, or along a ride,
    // against its current, away from the edge it carries the Islander to.
    toward = inWay ? openSide(world, s) : s.ride && here.lane ? (here.lane.dir > 0 ? 'left' : 'right') : null,
    other = (['left', 'right'] as const).filter((d) => d !== toward),
    order: Direction[] = ringing
      ? ['up', 'down', ...(toward ? [toward] : []), ...other]
      : [...(next.kind === 'rest' ? (['up'] as const) : []), ...(toward ? [toward] : []), 'down', ...other, ...(next.kind === 'rest' ? [] : (['up'] as const))],
    // With the queue full nothing more can be asked for: no hop is a move.
    moves = queueFull ? [] : order.filter((dir) => (dir === 'up' ? !inWay : tryHop(e, s, dir).result !== 'blocked')),
    known = new Map<Direction, boolean>(),
    full = (dir: Direction) => {
      let safe = known.get(dir);
      if (safe === undefined) known.set(dir, (safe = moves.includes(dir) && everyReply(m, dir)));
      return safe;
    },
    // The first way in `dirs` safe at every reply tick that leads somewhere, else the first safe one.
    pick = (dirs: readonly Direction[]) => dirs.find((dir) => full(dir) && landsOn(m, dir)) ?? dirs.find(full),
    // Asked again `t` ticks from now, the child has a hop safe at every reply tick that gets them
    // somewhere (on a ringing track, forward or back), or a wait that leads somewhere in turn.
    askAt = askedAgain(stay, (t) => {
      const ringingThen = here.kind === 'tram' && tramBell(here, tau(m.at(t)));
      return moves.some((dir) => offTrack(ringingThen, dir) && everyReply(m, dir, t));
    }),
    // A wait leads somewhere: a rest strip, a long while, or a way at every time the child may ask again (ASK_WINDOW).
    leads = () => here.kind === 'rest' || stay >= LONG_TICKS || ASK_LATEST_FIRST.every(askAt);

  // 1. Off a ringing track, or around what stands in the way, while that way is safe.
  const off = ringing ? pick(['up', 'down']) : undefined;
  if (off) return answer(off === 'up' ? 'clear' : 'back', true);
  if (inWay && toward && full(toward) && landsOn(m, toward)) return answer(toward, true, true);
  // 2. Clear, or wait for the bell.
  if (full('up')) {
    if (bellAhead && waits && leads()) return answer('wait', true);
    // With the bell ringing ahead and no wait that leads, a safe way back beats the track.
    if (bellAhead && full('down') && (landsOn(m, 'down') || !landsOn(m, 'up'))) return answer('back', true);
    if (here.kind === 'rest') {
      // From sand the child has been past, look deeper: they came back from a stretch that may never open.
      const deep = s.furthest > standRow(s) ? Math.min(DEEP_ROWS.max, Math.max(DEEP_ROWS.min, s.furthest - standRow(s))) : 0;
      if (leadsOn(m, deep)) return answer('clear', true);
    } else {
      // Forward that runs into a question with nothing safe gives way to a wait that leads, or
      // another safe way that leads; where nothing leads, forward is still safe at every reply.
      if (landsOn(m, 'up')) return answer('clear', true);
      if (waits && leads()) return answer('wait', true, inWay);
      const way = moves.find((dir) => dir !== 'up' && full(dir) && landsOn(m, dir));
      return way ? answer(toAhead(way), true, inWay) : answer('clear', true);
    }
  }
  // 3. A wait that leads somewhere.
  if (waits && leads()) return answer('wait', true, inWay);
  // 4. A way safe at every reply tick, in the order above.
  const open = pick(moves);
  if (open) return answer(toAhead(open), true, inWay);
  // 5. Staying is safe, and no way is.
  if (waits) return answer('wait', true, inWay);
  // 6. Nothing is safe at every reply tick: the way safe at the most of them, in the same order.
  let best: Direction | null = null,
    most = -1;
  for (const dir of moves) {
    const n = safeReplies(m, dir, most + 1);
    if (n > most) [best, most] = [dir, n];
  }
  return best ? answer(toAhead(best), false, inWay) : answer('wait', false, inWay);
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

/**
 * The one way an answer names, in words built from the answer alone. A hop is "Not safe here."
 * unless it is safe at every reply tick and what stands in the way is why.
 */
function wayWords(a: Answer): string {
  switch (a.ahead) {
    case 'clear':
      return 'Clear.';
    case 'wait':
      // Nothing to hop to, and staying is not safe: never "Wait." into a hit.
      return a.safe ? 'Wait.' : 'Not safe here.';
    case 'blocked':
      return a.side ? `Hop ${a.side}.` : 'Hop left or right.';
    default:
      return `${a.safe && a.inWay ? '' : 'Not safe here. '}Hop ${a.ahead}.`;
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
    const words = `${blocker ? BLOCKERS[blocker.kind] : 'Something'} is in the way. ${wayWords(a)}`;
    return bell === 'here' ? `Tram bell! ${words}` : bell ? `Tram bell. ${words}` : words;
  }
  if (bell === 'here') return `Tram bell! ${a.ahead === 'clear' ? `${rowName(next)} ahead. ` : ''}${wayWords(a)}`;
  if (bell === 'ahead') return `Tram bell ahead. ${wayWords(a)}`;
  return `${bell === 'far' ? 'Tram bell. ' : ''}${rowName(next)} ahead. ${wayWords(a)}`;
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
  return wayWords(a);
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
