/**
 * The planning bot (spec-palm-patrol: "Planning bot & certification"). It plays the real patrol engine
 * like a careful child: it reacts 0.35 s late to what it sees, and taps where it wants each coconut net
 * at a steady pace of at most 1.11 tosses a second (faster paces of 2.0, 3.0 and 4.55 are there for the
 * power-up drop timing checks).
 *
 * What it reads, and nothing else:
 * - the picture the board draws (`PatrolView`) as it was 0.35 s ago, one picture per tick: the beetles'
 *   places, what each is doing (swooping in, settled, telegraphing, diving, flying back), its armor pips,
 *   the husks, the falling bubbles, the shields, the hearts, the rest notices and Twin Toss;
 * - the wave's drawn shape and the speeds a child sees by watching it (`Shape`): its slots, entry arcs,
 *   sway, step-down and dive speed, and whether its dives fly straight at the Islander;
 * - its own hand, now: where its finger and its Islander are, and when its last toss went.
 * It never reads the seed, the dive picker's random state, the dive clock or interval, how many may dive at
 * once, which netted beetle drops a bubble, or any wave it has not seen yet.
 *
 * From those it plans each toss through the grove's own motion rules (grove.ts): where a beetle will be
 * when a net tossed now would reach it, how long the Islander takes to get under it, and which beetle to
 * take first (a diver before it reaches the shields, then the soonest net). Bot runs are deterministic, so a
 * saved run replays to the same end.
 */
import { aimSlope, bobAt, diveStep, diveX, entryAt, marchCap, pitchAt, rowsOf, rxOf, ryOf, slotAt, swayBounds, swayStep, telegraphAt } from "./grove";
import type { BeetleKind, Course, DivePlan, EntryPlan, PatrolWave, Slot } from "./levels";
import { entryTicksFor, playOver, telegraphTicksFor, TERMINAL, type PatrolInput, type PatrolStage, type PatrolState } from "./state";
import {
  BUBBLE_SPEED,
  CATCH_BOTTOM,
  CATCH_REACH,
  CATCH_TOP,
  HUSK_RADIUS,
  HUSK_SPEED,
  HUSK_START_Y,
  LOCK,
  MID_X,
  NEAR_TOUCH,
  PALM_Y,
  RAIL_MAX,
  RAIL_MIN,
  RETURN_SPEED,
  SHIELD_REACH,
  SHIELD_X,
  SHIELD_Y,
  SPRINT_SPEED,
  TICKS_PER_SECOND,
  TWIN_GAP,
  TWIN_MAX,
  TWIN_MIN,
  ticksOf,
} from "./tuning";
import { viewIn, type BeetleView, type PatrolView } from "./view";

/** The bot sees each picture this late: 0.35 s. */
export const REACTION_TICKS = ticksOf(0.35);
/** The careful child's steady pace, and the faster paces for the drop timing checks, in tosses a second. */
export const STEADY_PACE = 1.11;
export const PACES = [STEADY_PACE, 2.0, 3.0, 4.55] as const;
/** The fewest ticks between two tosses at a pace: never more tosses a second than the pace. */
export const paceTicks = (pace: number) => Math.ceil(TICKS_PER_SECOND / pace - 1e-9);
/** The bot's one finger. */
export const BOT_FINGER = 1;

const HUSK_STEP = HUSK_SPEED / TICKS_PER_SECOND;
const SPRINT_STEP = SPRINT_SPEED / TICKS_PER_SECOND;
const RETURN_STEP = RETURN_SPEED / TICKS_PER_SECOND;
const BUBBLE_STEP = BUBBLE_SPEED / TICKS_PER_SECOND;
/** How far ahead a plan looks: the bot's delay, a sprint across the beach and a husk's whole climb. */
const HORIZON = REACTION_TICKS + 100 + Math.ceil(HUSK_START_Y / HUSK_STEP) + 2;
/** A tap that hasn't tossed this many ticks after it should have is lifted and planned again. */
const GIVE_UP = 3;
/** The longest a tap can take to toss: a sprint across the whole rail. */
const MAX_TRAVEL = Math.ceil((RAIL_MAX - RAIL_MIN - LOCK) / (SPRINT_SPEED / TICKS_PER_SECOND)) + 1;

/** The wave as a child sees it: its shape and the speeds it moves at. No dive interval, diver limit or drop. */
export type Shape = {
  readonly formation: PatrolWave["formation"];
  readonly slots: readonly Slot[];
  readonly entry: EntryPlan;
  readonly sway: number;
  readonly stepDown: number;
  /** How fast its divers fall (u/s, Helper off), or null when it has no dives. */
  readonly diveSpeed: number | null;
  /** Its dives fly a straight line at where the Islander stood when the loop ended. */
  readonly aimed: boolean;
};
export const shapeOf = (wave: PatrolWave): Shape => ({
  formation: wave.formation,
  slots: wave.slots,
  entry: wave.entry,
  sway: wave.sway,
  stepDown: wave.stepDown,
  diveSpeed: wave.dives?.speed ?? null,
  aimed: wave.dives?.aimed ?? false,
});
/** The grove functions take a wave; these read only its shape and speeds. */
const asWave = (shape: Shape): PatrolWave => ({
  formation: shape.formation,
  slots: shape.slots,
  entry: shape.entry,
  sway: shape.sway,
  stepDown: shape.stepDown,
  dives: shape.diveSpeed === null ? null : ({ every: 0, max: 1, speed: shape.diveSpeed, aimed: shape.aimed } as DivePlan),
  drop: null,
});

/** One picture the bot sees: the play tick it was drawn on, the picture, and the wave's shape. */
export type Sight = { readonly tick: number; readonly view: PatrolView; readonly shape: Shape };
export const sightOf = (course: Course, s: PatrolState): Sight => ({ tick: s.tick, view: viewIn(course, s), shape: shapeOf(course.wave(s.wave)) });
/** The bot's own hand, now: where its finger and Islander are, and how many tosses it has made. */
export type Hand = { readonly tick: number; readonly launcher: number; readonly target: number | null; readonly finger: boolean; readonly shots: number };
const handOf = (s: PatrolState): Hand => ({ tick: s.tick, launcher: s.launcher, target: s.target, finger: s.finger !== null, shots: s.shots });

/** One recorded input and the play tick it was given on. */
export type BotInput = readonly [tick: number, input: PatrolInput];
export type BotEngine = {
  step: (s: PatrolState, input: PatrolInput, dt: number) => PatrolState;
  reduce: (s: PatrolState, input: PatrolInput) => PatrolState;
};

/** A telegraph or dive the bot has watched from its first picture. */
type Track = { wave: number; pick: number; x0: number; y0: number; side: number; total: number };
/** A toss the bot made: the beetle it was meant for and the tick it should land. */
type Volley = { id: number; wave: number; lands: number };
/** A tap on its way: where, for which beetle, and when it should toss. */
type Plan = { x: number; id: number; fires: number; lands: number; wave: number };

/** One predicted tick of the formation, from the bot's own model. */
type Frame = { form: number; entering: boolean; p: number; mx: number; my: number; stage: PatrolStage };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * The bot's memory of what it has seen: the formation's clock (counted from each wave's first picture),
 * where the formation sways to and which way, and the divers it has watched start.
 */
class Eyes {
  wave = 0;
  form = 0;
  entryTotal = 0;
  mx = 0;
  my = 0;
  dir: 1 | -1 = 1;
  hit = 0;
  tracks = new Map<number, Track>();
  last: Sight | null = null;

  see(sight: Sight) {
    const v = sight.view,
      wave = asWave(sight.shape);
    if (v.wave !== this.wave || !this.last) {
      // A new wave starts at its start height; its first sway goes one way on odd waves and the other on even ones, as every wave shows.
      this.wave = v.wave;
      this.form = 0;
      this.entryTotal = entryTicksFor(v.helper);
      this.mx = 0;
      this.my = 0;
      this.dir = v.wave % 2 ? 1 : -1;
      this.tracks.clear();
    } else {
      const was = this.last.view;
      if (v.stage !== "break") this.form++;
      // Fewer hearts, or a breather, sends every beetle home and the formation back to its start height.
      if (v.maxHearts - v.hearts > this.hit || (v.stage === "breather" && was.stage !== "breather")) this.my = 0;
      else if (v.stage === "fight" && was.stage === "fight") this.sway(wave, v);
    }
    this.sync(wave, v);
    this.watchDivers(v, sight.tick);
    this.hit = v.maxHearts - v.hearts;
    this.last = sight;
  }

  /** Dead reckoning for one tick of sway, used when no settled beetle shows where the formation is. */
  private sway(wave: PatrolWave, v: PatrolView) {
    const ids = v.beetles.filter((b) => b.mode !== "net").map((b) => b.id);
    if (!ids.length) return;
    const [lo, hi] = swayBounds(wave, ids);
    let x = this.mx + this.dir * swayStep(wave.sway, v.helper);
    if (x >= hi || x <= lo) {
      x = x >= hi ? hi : lo;
      this.dir = x >= hi ? -1 : 1;
      this.my = Math.max(this.my, Math.min(this.my + wave.stepDown, marchCap(wave, ids)));
    }
    this.mx = x;
  }

  /** A settled beetle shows exactly where the formation is: its place less its slot's offset. */
  private sync(wave: PatrolWave, v: PatrolView) {
    const b = v.beetles.find((x) => x.mode === "slot");
    if (!b) return;
    const slot = wave.slots[b.id],
      mx = b.x - MID_X - slot.col * pitchAt(wave, this.form),
      my = b.y - rowsOf(wave)[slot.row] - bobAt(slot, this.form);
    if (mx > this.mx + 1e-9) this.dir = 1;
    else if (mx < this.mx - 1e-9) this.dir = -1;
    const ids = v.beetles.filter((x) => x.mode !== "net").map((x) => x.id),
      [lo, hi] = swayBounds(wave, ids);
    if (mx >= hi - 1e-9) this.dir = -1;
    else if (mx <= lo + 1e-9) this.dir = 1;
    this.mx = mx;
    this.my = my;
  }

  /** A telegraph is watched from its first picture: where it began, which way it loops, and how long it lasts. */
  private watchDivers(v: PatrolView, tick: number) {
    for (const b of v.beetles) {
      if (b.mode !== "tele" && b.mode !== "dive") {
        this.tracks.delete(b.id);
        continue;
      }
      const t = this.tracks.get(b.id);
      if (b.mode === "tele" && (!t || t.wave !== v.wave)) {
        const q = b.telegraph ?? 0,
          total = telegraphTicksFor(v.helper);
        this.tracks.set(b.id, { wave: v.wave, pick: tick - Math.round(q * total), x0: b.x, y0: b.y, side: 0, total });
      } else if (b.mode === "tele" && t && t.side === 0 && b.telegraph) {
        // The loop shows its side as soon as it moves; from that the start of the telegraph is exact.
        const lift = Math.sin(Math.PI * b.telegraph);
        t.side = Math.sign(b.x - t.x0) || (b.x >= MID_X + this.mx ? 1 : -1);
        t.x0 = b.x - t.side * 24 * lift;
        t.y0 = b.y + 24 * lift;
      }
    }
  }

  /** The formation for the next `n` ticks after the picture, as the bot expects it. */
  forecast(sight: Sight, n: number): Frame[] {
    const v = sight.view,
      wave = asWave(sight.shape),
      ids = v.beetles.filter((b) => b.mode !== "net").map((b) => b.id),
      [lo, hi] = ids.length ? swayBounds(wave, ids) : [0, 0],
      cap = ids.length ? marchCap(wave, ids) : 0,
      step = swayStep(wave.sway, v.helper);
    let stage = v.stage,
      form = this.form,
      entry = stage === "entry" ? this.form : this.entryTotal,
      wait = Math.round(v.rest * TICKS_PER_SECOND),
      mx = this.mx,
      my = this.my,
      dir = this.dir;
    const out: Frame[] = [{ form, entering: stage === "entry", p: entry / this.entryTotal, mx, my, stage }];
    for (let k = 1; k <= n; k++) {
      if (stage !== "break") form++;
      let entering = false;
      if (stage === "entry") {
        entry++;
        entering = true;
      } else if (stage === "breather") wait--;
      if (stage === "fight" && ids.length) {
        let x = mx + dir * step;
        if (x >= hi || x <= lo) {
          x = x >= hi ? hi : lo;
          dir = x >= hi ? -1 : 1;
          my = Math.max(my, Math.min(my + wave.stepDown, cap));
        }
        mx = x;
      }
      out.push({ form, entering, p: Math.min(1, entry / this.entryTotal), mx, my, stage });
      if (stage === "entry" && entry >= this.entryTotal) stage = "fight";
      else if (stage === "breather" && wait <= 0) stage = "fight";
    }
    return out;
  }
}

/** Where a beetle will be, tick by tick after the picture; null where the bot can't foresee it (past a shield or the palms). */
function path(eyes: Eyes, sight: Sight, frames: Frame[], b: BeetleView, launcherAt: (tick: number) => number, shields: readonly number[]): ({ x: number; y: number } | null)[] {
  const wave = asWave(sight.shape),
    slot = wave.slots[b.id],
    out: ({ x: number; y: number } | null)[] = [{ x: b.x, y: b.y }],
    v = sight.view;
  if (b.mode === "tele" || b.mode === "dive") {
    const t = eyes.tracks.get(b.id);
    if (!t || !sight.shape.diveSpeed) return out;
    const side = t.side || 1,
      fall = diveStep(sight.shape.diveSpeed, v.helper),
      ends = t.pick + t.total,
      slope = sight.shape.aimed ? aimSlope(t.x0, t.y0, launcherAt(ends)) : 0,
      weave = sight.shape.aimed ? 0 : side,
      rx = rxOf(slot.kind),
      ry = ryOf(slot.kind);
    for (let k = 1; k < frames.length; k++) {
      const at = sight.tick + k;
      if (at < ends) {
        out.push(telegraphAt(t.x0, t.y0, side, (at - t.pick) / t.total));
        continue;
      }
      const y = t.y0 + fall * (at - ends),
        x = diveX(t.x0, t.y0, slope, weave, y);
      // A healthy leaf shield sends it home, and the palms send everyone home: the bot plans no further.
      const shielded = y + ry >= SHIELD_Y && shields.some((n, i) => n > 0 && Math.abs(x - SHIELD_X[i]) <= SHIELD_REACH + rx);
      if (shielded || y >= PALM_Y) break;
      out.push({ x, y });
    }
    return out;
  }
  let x = b.x,
    y = b.y,
    mode = b.mode;
  for (let k = 1; k < frames.length; k++) {
    const f = frames[k];
    if (mode === "enter") {
      if (f.entering) {
        const at = entryAt(wave, b.id, f.p, f.form);
        x = at.x;
        y = at.y;
        if (f.p >= 1) mode = "slot";
      } else {
        mode = "slot";
      }
    }
    if (mode === "slot") {
      const at = slotAt(wave, slot, f.form, f.mx, f.my);
      x = at.x;
      y = at.y;
    } else if (mode === "return") {
      const at = slotAt(wave, slot, f.form, f.mx, f.my),
        dx = at.x - x,
        dy = at.y - y,
        d = Math.hypot(dx, dy);
      if (d <= RETURN_STEP) {
        mode = "slot";
        x = at.x;
        y = at.y;
      } else {
        x += (dx / d) * RETURN_STEP;
        y += (dy / d) * RETURN_STEP;
      }
    } else if (mode !== "enter") break;
    out.push({ x, y });
  }
  return out;
}

/** Ticks from a tap until its toss: one tick near the Islander, otherwise the sprint until it locks 18 u away. */
export function travelTicks(from: number, to: number): number {
  const d = Math.abs(to - from);
  return d <= NEAR_TOUCH ? 1 : Math.max(1, Math.ceil((d - LOCK) / SPRINT_STEP - 1e-9));
}
/** Where a volley's husks start: one at the launcher, or a Twin Toss pair 14 u either side of clamp(launcher, 38, 322). */
const huskXs = (launcher: number, twin: boolean) => (twin ? [-TWIN_GAP, TWIN_GAP].map((d) => clamp(launcher, TWIN_MIN, TWIN_MAX) + d) : [launcher]);

/** The first tick a husk tossed `from` ticks after the picture is level with the beetle on its predicted path, or null. */
function reaches(route: ({ x: number; y: number } | null)[], kind: BeetleKind, from: number): number | null {
  const ry = ryOf(kind);
  for (let j = 1; from + j < route.length; j++) {
    const p = route[from + j],
      top = HUSK_START_Y - j * HUSK_STEP;
    if (!p || top <= 0) return null;
    if (p.y + ry >= top && p.y - ry <= top + HUSK_STEP) return from + j;
  }
  return null;
}
/**
 * When a volley tossed from `x` on tick `fires` first meets the beetle on its predicted path, or null.
 * Ticks are counted from the picture.
 */
function meets(route: ({ x: number; y: number } | null)[], kind: BeetleKind, from: number, x: number, twin: boolean): number | null {
  const rx = rxOf(kind) + HUSK_RADIUS,
    ry = ryOf(kind),
    xs = huskXs(x, twin);
  for (let j = 1; from + j < route.length; j++) {
    const p = route[from + j];
    if (!p) return null;
    const top = HUSK_START_Y - j * HUSK_STEP;
    if (top <= 0) return null;
    if (p.y + ry >= top && p.y - ry <= top + HUSK_STEP && xs.some((hx) => Math.abs(p.x - hx) <= rx)) return from + j;
  }
  return null;
}

export type BotOptions = {
  /** Tosses a second at most (default 1.11). */
  pace?: number;
  /** Slide under falling bubbles to catch them (default true). */
  catchBubbles?: boolean;
  /** While this says so, the bot leaves divers alone (to let one reach a shield or the palms on purpose). */
  spare?: (s: PatrolState) => boolean;
  /** While this says so, the bot makes no tap at all (a test holding its fire on purpose). */
  hold?: (s: PatrolState) => boolean;
  /** Stop once this holds (checked after every tick); default when the round ends. */
  until?: (s: PatrolState) => boolean;
  /** At most this many ticks of play, a safety net. */
  maxTicks?: number;
  /** Inputs from outside the bot (Pause, Helper, Finish) given on the tick before the bot's own. */
  extra?: (s: PatrolState) => PatrolInput[];
  /** Every state, after each input and each tick. */
  onState?: (s: PatrolState, prev: PatrolState) => void;
};
export type BotRun = { state: PatrolState; inputs: BotInput[]; shots: number[] };

/** The bot plays a round from `start` with the real engine over `course`, recording every input it gives. */
export function botPlay(engine: BotEngine, course: Course, start: PatrolState, opts: BotOptions = {}): BotRun {
  const pace = paceTicks(opts.pace ?? STEADY_PACE),
    catching = opts.catchBubbles ?? true,
    maxTicks = opts.maxTicks ?? TICKS_PER_SECOND * 60 * 20,
    eyes = new Eyes(),
    seen: Sight[] = [],
    inputs: BotInput[] = [],
    shotTicks: number[] = [],
    volleys: Volley[] = [],
    launchers = new Map<number, number>();
  let s = start,
    plan: Plan | null = null,
    lastToss = -Infinity;
  const give = (input: PatrolInput) => {
    inputs.push([s.tick, input]);
    const prev = s;
    s = engine.reduce(s, input);
    opts.onState?.(s, prev);
  };
  const look = () => {
    // The picture of this tick joins the queue; the bot sees the one drawn 0.35 s ago.
    if (seen.length && seen[seen.length - 1].tick === s.tick) seen[seen.length - 1] = sightOf(course, s);
    else seen.push(sightOf(course, s));
    while (seen.length && seen[0].tick < s.tick - REACTION_TICKS) seen.shift();
    launchers.set(s.tick, s.launcher);
    if (launchers.size > 4 * HORIZON) launchers.delete(s.tick - 4 * HORIZON);
    const sight = seen[0];
    if (sight.tick === s.tick - REACTION_TICKS && eyes.last?.tick !== sight.tick) eyes.see(sight);
    return sight.tick === s.tick - REACTION_TICKS ? sight : null;
  };
  const start0 = s.tick;
  look();
  while (!TERMINAL.includes(s.phase) && !(opts.until?.(s) ?? false) && s.tick - start0 < maxTicks) {
    for (const input of opts.extra?.(s) ?? []) give(input);
    if (s.phase === "play" && !playOver(s)) {
      const sight = eyes.last && eyes.last.tick === s.tick - REACTION_TICKS ? eyes.last : null,
        hand = handOf(s);
      // A plan is made only once a tap could toss on time: never sooner than the pace allows.
      if (!plan && !hand.finger && hand.target === null && sight && s.tick + MAX_TRAVEL >= lastToss + pace && !(opts.hold?.(s) ?? false)) {
        const next = choose(eyes, sight, hand, {
          volleys,
          earliest: lastToss + pace,
          pace,
          catching,
          spare: opts.spare?.(s) ?? false,
          launcherAt: (t) => (t <= s.tick ? launchers.get(t) : undefined) ?? s.target ?? s.launcher,
        });
        if (next) {
          plan = next;
          give({ type: "down", id: BOT_FINGER, x: next.x });
        }
      }
    }
    const before = s.shots,
      prev = s;
    s = engine.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
    opts.onState?.(s, prev);
    if (s.tick === prev.tick && !TERMINAL.includes(s.phase) && s.phase !== "play") {
      // A beat, a pause or a count: time passes without play; nothing for the bot to do.
      if (s.phase === "paused" || s.phase === "ready") break;
      continue;
    }
    look();
    if (s.shots > before) {
      lastToss = s.tick;
      shotTicks.push(s.tick);
      if (plan) volleys.push({ id: plan.id, wave: plan.wave, lands: plan.lands });
      plan = null;
      if (s.finger) give({ type: "up", id: BOT_FINGER });
    } else if (plan && s.tick > plan.fires + GIVE_UP) {
      // The toss didn't go (a rest began, or the wave ended): lift and plan again.
      plan = null;
      if (s.finger) give({ type: "up", id: BOT_FINGER });
    }
    while (volleys.length && volleys[0].lands < s.tick - 4 * HORIZON) volleys.shift();
  }
  return { state: s, inputs, shots: shotTicks };
}

type ChooseCtx = {
  volleys: readonly Volley[];
  /** Ticks between tosses at the bot's pace. */
  pace: number;
  earliest: number;
  catching: boolean;
  spare: boolean;
  launcherAt: (tick: number) => number;
};

/** The next tap: a diver first, then the soonest net, nudged under a falling bubble when one can be caught. */
function choose(eyes: Eyes, sight: Sight, hand: Hand, c: ChooseCtx): Plan | null {
  const v = sight.view,
    active = v.stage === "entry" || v.stage === "fight";
  if (!active && c.catching) return null;
  const frames = eyes.forecast(sight, HORIZON),
    wave = asWave(sight.shape),
    shields = v.shields.map((x) => x.bumps),
    twin = v.twin !== null,
    // Volleys whose landing the picture can't show yet still count against their beetle.
    pending = (id: number) => c.volleys.filter((x) => x.id === id && x.wave === v.wave && x.lands > sight.tick - 2).length,
    open = active ? v.beetles.filter((b) => b.mode !== "net" && b.hp - pending(b.id) > 0 && !(c.spare && (b.mode === "tele" || b.mode === "dive"))) : [];
  const now = hand.tick,
    from = hand.launcher;
  type Option = { id: number; x: number; fires: number; lands: number; diver: boolean; threat: number };
  const options: Option[] = [];
  for (const b of open) {
    const route = path(eyes, sight, frames, b, c.launcherAt, shields),
      kind = wave.slots[b.id].kind;
    // Plan the toss's x by fixed point: where it meets the beetle depends on when it can go, which depends on the x.
    let x = clamp(b.x, RAIL_MIN, RAIL_MAX),
      found: Option | null = null;
    for (let i = 0; i < 5 && !found; i++) {
      const k = reaches(route, kind, Math.max(now + travelTicks(from, x), c.earliest) - sight.tick);
      if (k === null) break;
      const nx = round2(clamp(route[k]!.x, RAIL_MIN, RAIL_MAX)),
        fires = Math.max(now + travelTicks(from, nx), c.earliest),
        lands = meets(route, kind, fires - sight.tick, nx, twin);
      if (lands !== null) {
        const diver = b.mode === "tele" || b.mode === "dive";
        found = { id: b.id, x: nx, fires, lands: sight.tick + lands, diver, threat: diver ? sight.tick + route.length : Infinity };
      }
      x = nx;
    }
    if (found) options.push(found);
  }
  const divers = options.filter((o) => o.diver).sort((a, b) => a.threat - b.threat || a.lands - b.lands || a.id - b.id),
    rest = options.filter((o) => !o.diver).sort((a, b) => a.lands - b.lands || a.id - b.id),
    go = (o: { x: number; id: number; fires: number; lands: number }): Plan | null =>
      now + travelTicks(from, o.x) < c.earliest ? null : { x: o.x, id: o.id, fires: o.fires, lands: o.lands, wave: v.wave };
  if (!c.catching) {
    // Stepping around bubbles: no tap that passes under one, or stands under one, while it is in the catch band.
    const falling = v.bubbles.map((b) => ({ x: b.x, y: b.y + (now - sight.tick) * BUBBLE_STEP })),
      inBand = (y: number, ticks: number) => y + ticks * BUBBLE_STEP >= CATCH_TOP && y <= CATCH_BOTTOM,
      stay = c.pace + MAX_TRAVEL,
      clear = (o: { x: number; fires: number }) =>
        falling.every((b) => {
          const lo = Math.min(from, o.x) - CATCH_REACH - 1,
            hi = Math.max(from, o.x) + CATCH_REACH + 1;
          if (inBand(b.y, o.fires - now) && b.x >= lo && b.x <= hi) return false;
          return !(inBand(b.y, o.fires - now + stay) && Math.abs(b.x - o.x) <= CATCH_REACH + 1);
        });
    const safe = divers.find(clear) ?? divers[0] ?? rest.find(clear);
    if (safe) return go(safe);
    // Standing where a bubble will land: step away, even if this toss nets nothing (in a break or a breather the tap tosses nothing).
    if (falling.some((b) => inBand(b.y, stay) && Math.abs(b.x - from) <= CATCH_REACH + 1)) {
      for (let d = 0; d <= RAIL_MAX - RAIL_MIN; d += 4)
        for (const x of [from - d, from + d]) {
          if (x < RAIL_MIN || x > RAIL_MAX) continue;
          const fires = now + travelTicks(from, x);
          if (fires >= c.earliest && clear({ x, fires })) return { x: round2(x), id: -1, fires, lands: fires, wave: v.wave };
        }
    }
    return null;
  }
  // A diver comes first, always.
  if (divers[0]) return go(divers[0]);
  // The lowest bubble still catchable, where it is now (it falls at a steady 42 u/s, so its place now is plain to see).
  const bubble = c.catching
    ? v.bubbles
        .map((b) => ({ x: b.x, y: b.y + (now - sight.tick) * BUBBLE_STEP }))
        .filter((b) => b.y <= CATCH_BOTTOM)
        .sort((a, b) => b.y - a.y)[0]
    : undefined;
  if (bubble) {
    const enters = (CATCH_TOP - bubble.y) / BUBBLE_STEP,
      leaves = (CATCH_BOTTOM - bubble.y) / BUBBLE_STEP,
      under = Math.abs(from - bubble.x) <= CATCH_REACH;
    if (enters <= 2 * c.pace) {
      // Soon in the catch band: net something near it, or wait under it, or (at the last chance) go under it.
      const near = rest.find((o) => Math.abs(o.x - bubble.x) <= CATCH_REACH - 2);
      if (near) return go(near);
      if (under) return null;
      if (leaves <= c.pace + MAX_TRAVEL) {
        const x = round2(clamp(bubble.x, RAIL_MIN, RAIL_MAX)),
          fires = now + travelTicks(from, x);
        return go({ x, id: -1, fires, lands: fires });
      }
    }
  }
  return rest[0] ? go(rest[0]) : null;
}

/** Plays recorded inputs back through the engine, tick by tick, as the bot gave them, until the round ends or `until` holds. */
export function replayInputs(
  engine: BotEngine,
  start: PatrolState,
  inputs: readonly BotInput[],
  opts: { until?: (s: PatrolState) => boolean; maxTicks?: number; onState?: (s: PatrolState, prev: PatrolState) => void } = {},
): PatrolState {
  let s = start,
    i = 0;
  const maxTicks = opts.maxTicks ?? TICKS_PER_SECOND * 60 * 20,
    from = s.tick;
  while (!TERMINAL.includes(s.phase) && !(opts.until?.(s) ?? false) && s.tick - from < maxTicks) {
    while (i < inputs.length && inputs[i][0] === s.tick) {
      const prev = s;
      s = engine.reduce(s, inputs[i++][1]);
      opts.onState?.(s, prev);
    }
    const prev = s;
    s = engine.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
    opts.onState?.(s, prev);
    if (s === prev) break;
  }
  return s;
}

/**
 * Inputs as text for the saved proofs: each is the ticks since the last input, then `d` and x·100 and a dot for a
 * tap, `u` for a lift, `p`/`r` for Pause and resume, `h`/`n` for Helper on and off, and `f` for Finish.
 */
export function encodeInputs(inputs: readonly BotInput[]): string {
  let at = 0,
    out = "";
  for (const [tick, input] of inputs) {
    const gap = tick - at;
    if (gap < 0) throw new Error(`inputs out of order at tick ${tick}`);
    at = tick;
    const head = gap ? String(gap) : "";
    switch (input.type) {
      case "down":
        out += `${head}d${Math.round(input.x * 100)}.`;
        break;
      case "up":
        out += `${head}u`;
        break;
      case "pause":
        out += `${head}p`;
        break;
      case "resume":
        out += `${head}r`;
        break;
      case "helper":
        out += `${head}${input.value ? "h" : "n"}`;
        break;
      case "finish":
        out += `${head}f`;
        break;
      default:
        throw new Error(`can't save a ${input.type} input`);
    }
  }
  return out;
}
export function decodeInputs(text: string): BotInput[] {
  const out: BotInput[] = [];
  let at = 0;
  for (const m of text.matchAll(/(\d*)([durpnhf])(?:(\d+)\.)?/g)) {
    at += m[1] ? Number(m[1]) : 0;
    const kind = m[2],
      input: PatrolInput =
        kind === "d"
          ? { type: "down", id: BOT_FINGER, x: Number(m[3]) / 100 }
          : kind === "u"
            ? { type: "up", id: BOT_FINGER }
            : kind === "p"
              ? { type: "pause" }
              : kind === "r"
                ? { type: "resume" }
                : kind === "f"
                  ? { type: "finish" }
                  : { type: "helper", value: kind === "h" };
    out.push([at, input]);
  }
  return out;
}
