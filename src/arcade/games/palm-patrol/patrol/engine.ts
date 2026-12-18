/**
 * The Palm Patrol arcade game as pure rules (spec-palm-patrol: Movement, Weapons, Formations, Dives,
 * Shields, Hearts, Pausing and Helper, Goals). Seam: create, step, reduce, result, validate, the same
 * as Crab Crossing's and Fruit Bat Flight's. No clock and no Math.random: time comes in through
 * `step` and is simulated in whole ticks of 1/300 s, so how the caller cuts time into steps never
 * changes the round.
 *
 * Power-ups, the clear and ending beats and the same-frame rules around them come in PP1.03; the
 * state leaves room for them (`back`, `end`, a husk's volley, the breeze's kind).
 */
import { configureLives, createLives } from "../../../lives";
import { nextRandom, type ArcadeEngine } from "../../../types";
import { aimSlope, diveStep, diveTicks, diveX, entryAt, marchCap, rxOf, ryOf, slotAt, swayBounds, swayStep, telegraphAt, telegraphSide } from "./grove";
import { courseFor, hpOf, type Course, type PatrolLevel, type PatrolWave } from "./levels";
import {
  ctxOf,
  entryTicksFor,
  HUSK_STEP,
  kindOf,
  levelOf,
  living,
  livingIds,
  NET_STEP,
  patrolScore,
  RETURN_STEP,
  SPRINT_STEP,
  startShields,
  telegraphTicksFor,
  TERMINAL,
  volleysInFlight,
  type Beetle,
  type BeetleMode,
  type Ctx,
  type Husk,
  type PatrolCue,
  type PatrolEnd,
  type PatrolInput,
  type PatrolResult,
  type PatrolState,
} from "./state";
import {
  BREAK_TICKS,
  BREATHER_TICKS,
  BURST_TICKS,
  COUNT_TICKS,
  FIRE_TICKS,
  FLOOR_TOP,
  HEART_BREEZE_TICKS,
  HUSK_RADIUS,
  HUSK_START_Y,
  HUSK_TOP,
  LOCK,
  MAX_HUSKS,
  MAX_STEP_SECONDS,
  MAX_TICKS,
  MAX_VOLLEYS,
  MID_X,
  NEAR_TOUCH,
  NET_TICKS,
  PALM_Y,
  RAIL_MAX,
  RAIL_MIN,
  SHIELD_REACH,
  SHIELD_X,
  SHIELD_Y,
  START_BREEZE_TICKS,
  TICK_SLACK,
  TICKS_PER_SECOND,
  VOLLEY_HUSKS,
  ZONE_Y,
} from "./tuning";
import { validState } from "./validate";

export * from "./state";
const clampRail = (x: number) => Math.max(RAIL_MIN, Math.min(RAIL_MAX, x));


function emit(s: PatrolState, cue: PatrolCue) {
  s.cue = cue;
  s.event++;
}
const still = (b: Beetle, mode: BeetleMode): Beetle => ({ ...b, mode, left: 0, total: 0, x0: 0, y0: 0, side: 0, slope: 0 });

/** A wave's beetles at the start of their swoop. */
function spawn(wave: PatrolWave): Beetle[] {
  return wave.slots.map((slot, id) => {
    const at = entryAt(wave, id, 0, 0);
    return { id, hp: hpOf(slot.kind), mode: "enter", x: at.x, y: at.y, left: 0, total: 0, x0: 0, y0: 0, side: 0, slope: 0 };
  });
}

function beginWave(ctx: Ctx, s: PatrolState, w: number) {
  const wave = ctx.course.wave(w);
  s.stage = "entry";
  s.wave = w;
  s.entry = 0;
  s.entryTotal = entryTicksFor(s.helper);
  s.burst = 0;
  s.wait = 0;
  s.form = 0;
  s.marchX = 0;
  s.marchY = 0;
  s.marchDir = w % 2 ? 1 : -1;
  s.diveClock = 0;
  s.beetles = spawn(wave);
}

export function createPatrolIn(course: Course, level: PatrolLevel | "endless", seed: number, helper = false): PatrolState {
  const s: PatrolState = {
    version: 1,
    level: level === "endless" ? "endless" : level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    phase: "play",
    back: null,
    end: null,
    carry: 0,
    tick: 0,
    count: 0,
    stage: "entry",
    wave: 1,
    entry: 0,
    entryTotal: entryTicksFor(helper),
    burst: 0,
    wait: 0,
    form: 0,
    marchX: 0,
    marchY: 0,
    marchDir: 1,
    diveClock: 0,
    rng: seed >>> 0,
    launcher: MID_X,
    finger: null,
    target: null,
    cooldown: 0,
    buffered: false,
    husks: [],
    beetles: [],
    shields: startShields(course.shieldGap),
    breeze: { kind: "start", left: START_BREEZE_TICKS },
    lives: createLives(helper),
    shots: 0,
    landed: 0,
    caught: 0,
    score: 0,
    cue: "ready",
    event: 0,
  };
  beginWave({ course, level: level === "endless" ? null : level }, s, 1);
  return s;
}
export function createPatrol(level: PatrolLevel | "endless", seed: number, helper = false): PatrolState {
  return createPatrolIn(courseFor(level, seed), level, seed, helper);
}

/** A beetle flies straight back to its own slot, and can't be picked to dive until it settles there. */
const sendBack = (b: Beetle): Beetle => still(b, "return");

/** Every beetle still in play flies back to its slot, and the formation returns to its start height. */
function regroup(s: PatrolState) {
  s.marchY = 0;
  s.beetles = s.beetles.map((b) => (b.mode === "net" || b.mode === "enter" ? b : sendBack(b)));
}

function moveIslander(s: PatrolState) {
  if (s.target === null) return;
  const d = s.target - s.launcher;
  s.launcher = Math.abs(d) <= SPRINT_STEP ? s.target : s.launcher + Math.sign(d) * SPRINT_STEP;
  if (Math.abs(s.target - s.launcher) <= LOCK) {
    s.launcher = s.target;
    s.target = null;
  }
}

function sway(wave: PatrolWave, s: PatrolState) {
  const ids = livingIds(s);
  if (!ids.length) return;
  const [lo, hi] = swayBounds(wave, ids);
  let x = s.marchX + s.marchDir * swayStep(wave.sway, s.helper);
  if (x >= hi || x <= lo) {
    x = x >= hi ? hi : lo;
    s.marchDir = x >= hi ? -1 : 1;
    // Step down after each reversal, never past the floor: no living row's base below y = 205.
    s.marchY = Math.max(s.marchY, Math.min(s.marchY + wave.stepDown, marchCap(wave, ids)));
  }
  s.marchX = x;
}

/** Moves every beetle one tick; returns the divers' heights before the move. */
function moveBeetles(wave: PatrolWave, s: PatrolState): Map<number, number> {
  const before = new Map<number, number>(),
    out: Beetle[] = [];
  for (const b of s.beetles) {
    const slot = wave.slots[b.id];
    switch (b.mode) {
      case "enter": {
        const at = entryAt(wave, b.id, s.entry / s.entryTotal, s.form);
        b.x = at.x;
        b.y = at.y;
        break;
      }
      case "slot": {
        const at = slotAt(wave, slot, s.form, s.marchX, s.marchY);
        b.x = at.x;
        b.y = at.y;
        break;
      }
      case "tele": {
        b.left--;
        const at = telegraphAt(b.x0, b.y0, b.side, 1 - b.left / b.total);
        b.x = at.x;
        b.y = at.y;
        if (b.left === 0) {
          // The telegraph is over: an aimed dive fixes its drift now and never homes after.
          const aimed = wave.dives?.aimed ?? false;
          b.mode = "dive";
          b.total = 0;
          b.slope = aimed ? aimSlope(b.x0, b.y0, s.launcher) : 0;
          if (aimed) b.side = 0;
          b.x = b.x0;
          b.y = b.y0;
        }
        break;
      }
      case "dive": {
        before.set(b.id, b.y);
        b.y += diveStep(wave.dives!.speed, s.helper);
        b.x = diveX(b.x0, b.y0, b.slope, b.side, b.y);
        break;
      }
      case "return": {
        const at = slotAt(wave, slot, s.form, s.marchX, s.marchY),
          dx = at.x - b.x,
          dy = at.y - b.y,
          d = Math.hypot(dx, dy);
        if (d <= RETURN_STEP) {
          b.mode = "slot";
          b.x = at.x;
          b.y = at.y;
        } else {
          b.x += (dx / d) * RETURN_STEP;
          b.y += (dy / d) * RETURN_STEP;
        }
        break;
      }
      case "net":
        b.left--;
        b.y -= NET_STEP;
        if (b.left === 0) continue;
        break;
    }
    out.push(b);
  }
  s.beetles = out;
  return before;
}

/** Husks climb; each checks its swept path and hits the beetle nearest the Islander. */
function moveHusks(wave: PatrolWave, s: PatrolState) {
  const out: Husk[] = [];
  for (const h of s.husks) {
    const oldY = h.y;
    h.y -= HUSK_STEP;
    let hit: Beetle | null = null;
    for (const b of s.beetles) {
      if (b.mode === "net") continue;
      const kind = kindOf(wave, b),
        rx = rxOf(kind),
        ry = ryOf(kind);
      if (Math.abs(b.x - h.x) <= rx + HUSK_RADIUS && b.y + ry >= h.y && b.y - ry <= oldY && (!hit || b.y > hit.y)) hit = b;
    }
    if (hit) {
      if (!h.landed) {
        s.landed++;
        for (const o of s.husks) if (o.volley === h.volley) o.landed = true;
      }
      hit.hp--;
      if (hit.hp === 0) {
        const netted = still(hit, "net");
        netted.left = netted.total = NET_TICKS;
        s.beetles[s.beetles.indexOf(hit)] = netted;
        s.caught++;
        s.score = patrolScore(s.caught);
        emit(s, "net");
      } else emit(s, "bonk");
      continue;
    }
    if (h.y > HUSK_TOP) out.push(h);
  }
  s.husks = out;
}

/** Leaf shields catch divers on a bottom-edge touch; the palms cost a heart unless a breeze shield guards them. */
function defend(wave: PatrolWave, s: PatrolState, before: Map<number, number>) {
  const crossing: number[] = [];
  s.beetles = s.beetles.map((b) => {
    if (b.mode !== "dive") return b;
    const ry = ryOf(kindOf(wave, b)),
      rx = rxOf(kindOf(wave, b)),
      was = before.get(b.id) ?? b.y;
    if (was + ry < SHIELD_Y && b.y + ry >= SHIELD_Y) {
      let best = -1;
      for (let i = 0; i < SHIELD_X.length; i++)
        if (s.shields[i] > 0 && Math.abs(b.x - SHIELD_X[i]) <= SHIELD_REACH + rx && (best < 0 || Math.abs(b.x - SHIELD_X[i]) < Math.abs(b.x - SHIELD_X[best]))) best = i;
      if (best >= 0) {
        s.shields = s.shields.map((n, i) => (i === best ? n - 1 : n));
        emit(s, "shield");
        return sendBack(b);
      }
    }
    if (b.y >= PALM_Y) crossing.push(b.id);
    return b;
  });
  if (!crossing.length) return;
  if (s.breeze) {
    // A breeze shield blows them gently back to their slots: no heart.
    s.beetles = s.beetles.map((b) => (crossing.includes(b.id) ? sendBack(b) : b));
    emit(s, "blow");
    return;
  }
  // One heart however many cross together; then a clear sky and 1.8 s of breeze shield.
  s.lives = { ...s.lives, hearts: s.lives.hearts - 1, hit: s.lives.hit + 1 };
  s.breeze = { kind: "heart", left: HEART_BREEZE_TICKS };
  regroup(s);
  emit(s, "heart");
  if (s.lives.hearts === 0) finish(s, "over", "hearts", "over");
}

function pickDive(wave: PatrolWave, s: PatrolState) {
  const d = wave.dives;
  if (!d || s.diveClock < diveTicks(d.every, s.helper)) return;
  let active = 0;
  const eligible: Beetle[] = [];
  for (const b of s.beetles) {
    if (b.mode === "tele" || b.mode === "dive") active++;
    // One rule for every path: only a beetle settled in its own slot can be picked.
    else if (b.mode === "slot" && kindOf(wave, b) !== "crown" && b.y <= FLOOR_TOP) eligible.push(b);
  }
  if (active >= d.max || !eligible.length) return;
  const [rng, r] = nextRandom(s.rng),
    b = eligible[Math.floor(r * eligible.length)],
    total = telegraphTicksFor(s.helper);
  s.rng = rng;
  s.beetles[s.beetles.indexOf(b)] = { ...b, mode: "tele", left: total, total, x0: b.x, y0: b.y, side: telegraphSide(b.x, MID_X + s.marchX), slope: 0 };
  s.diveClock = 0;
  emit(s, "dive");
}

/** Tosses go in an entry or a fight, once the cooldown is over and the Islander isn't sprinting. */
function fire(s: PatrolState) {
  if (s.stage !== "entry" && s.stage !== "fight") return;
  if (s.cooldown > 0 || s.target !== null || (!s.finger && !s.buffered)) return;
  if (volleysInFlight(s.husks) >= MAX_VOLLEYS || s.husks.length + VOLLEY_HUSKS > MAX_HUSKS) return;
  s.husks = [...s.husks, { x: s.launcher, y: HUSK_START_Y, volley: s.shots, landed: false }];
  s.shots++;
  s.cooldown = FIRE_TICKS;
  s.buffered = false;
  emit(s, "toss");
}

function advanceStage(ctx: Ctx, s: PatrolState) {
  if (s.stage === "entry" && s.entry >= s.entryTotal) {
    s.stage = "fight";
    s.beetles = s.beetles.map((b) => (b.mode === "enter" ? still(b, "slot") : b));
  }
  if (s.stage !== "break" && !s.beetles.some(living)) {
    if (ctx.course.waves !== null && s.wave >= ctx.course.waves) return finish(s, "cleared", "cleared", "clear");
    s.stage = "break";
    s.wait = BREAK_TICKS;
    s.burst = 0;
    s.diveClock = 0;
    s.buffered = false;
    emit(s, "wave");
    return;
  }
  if (s.stage === "fight" && s.burst >= BURST_TICKS) {
    // AR-05: 15 s of play, then a calm 2 s rest. Divers regroup to their slots at the start height.
    s.stage = "breather";
    s.wait = BREATHER_TICKS;
    s.burst = 0;
    s.diveClock = 0;
    s.buffered = false;
    regroup(s);
    emit(s, "breather");
  } else if (s.stage === "breather" && s.wait === 0) {
    s.stage = "fight";
    emit(s, "resume");
  } else if (s.stage === "break" && s.wait === 0) {
    beginWave(ctx, s, s.wave + 1);
    emit(s, "wave");
  }
}

function playTick(ctx: Ctx, s: PatrolState) {
  s.tick++;
  const wave = ctx.course.wave(s.wave);
  if (s.breeze && s.breeze.left > 0) s.breeze = { ...s.breeze, left: s.breeze.left - 1 };
  if (s.stage !== "break") s.form++;
  if (s.stage === "entry") {
    s.entry++;
    s.burst++;
  } else if (s.stage === "fight") {
    s.burst++;
    if (wave.dives) s.diveClock = Math.min(s.diveClock + 1, diveTicks(wave.dives.every, true));
  } else s.wait--;
  moveIslander(s);
  if (s.cooldown > 0) s.cooldown--;
  if (s.stage === "fight") sway(wave, s);
  const before = moveBeetles(wave, s);
  moveHusks(wave, s);
  defend(wave, s, before);
  if (s.phase !== "play") return;
  // Protection never runs out while a beetle still overlaps the palms.
  if (s.breeze && s.breeze.left === 0 && !s.beetles.some((b) => living(b) && b.y >= ZONE_Y)) s.breeze = null;
  if (s.stage === "fight") pickDive(wave, s);
  fire(s);
  advanceStage(ctx, s);
}

function tickOnce(ctx: Ctx, s: PatrolState) {
  if (s.phase === "count") {
    s.count--;
    if (s.count <= 0) {
      s.count = 0;
      s.phase = "play";
    }
  } else if (s.phase === "play" && s.tick < MAX_TICKS) playTick(ctx, s);
}

function finish(s: PatrolState, phase: "cleared" | "over" | "stopped", end: PatrolEnd, cue: PatrolCue) {
  s.phase = phase;
  s.end = end;
  s.back = null;
  s.count = 0;
  s.carry = 0;
  s.finger = null;
  s.target = null;
  s.buffered = false;
  emit(s, cue);
}

/** Puts a finger down: near the Islander it tracks 1:1 at once; further away the Islander sprints there. */
function touchDown(s: PatrolState, id: number, x: number, tap: boolean) {
  const at = clampRail(x);
  s.finger = { id, x: at };
  if (Math.abs(at - s.launcher) <= NEAR_TOUCH) {
    s.launcher = at;
    s.target = null;
  } else s.target = at;
  // A tap asks for one volley; it waits out the cooldown, and never more than one waits.
  if (tap && (s.stage === "entry" || s.stage === "fight")) s.buffered = true;
}

function reduceIn(ctx: Ctx, s: PatrolState, input: PatrolInput): PatrolState {
  if (TERMINAL.includes(s.phase) || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "down": {
      if (!Number.isFinite(input.x) || !Number.isFinite(input.id)) return s;
      // Back from a pause, a tap starts the 3, 2, 1 count; it is not a toss or a slide.
      if (s.phase === "ready") return { ...s, phase: "count", count: COUNT_TICKS };
      // A second finger is ignored while the first is down.
      if (s.phase !== "play" || s.finger) return s;
      const next = { ...s };
      touchDown(next, input.id, input.x, true);
      return next;
    }
    case "move": {
      if (s.phase !== "play" || !Number.isFinite(input.x) || !Number.isFinite(input.id)) return s;
      const next = { ...s };
      // Once the first finger has lifted, a finger still on the beach takes over when it moves.
      if (!s.finger) {
        touchDown(next, input.id, input.x, false);
        return next;
      }
      if (s.finger.id !== input.id) return s;
      const at = clampRail(input.x);
      next.finger = { id: input.id, x: at };
      if (s.target === null) next.launcher = at;
      else if (Math.abs(at - s.launcher) <= LOCK) {
        next.launcher = at;
        next.target = null;
      } else next.target = at;
      return next;
    }
    case "up":
      // Lifting stops tossing at once; the cooldown runs on as usual.
      return s.finger && s.finger.id === input.id ? { ...s, finger: null } : s;
    case "pause":
      if (s.phase === "paused") return s;
      return { ...s, phase: "paused", back: "play", count: 0, carry: 0, finger: null, target: null, buffered: false };
    case "resume":
      if (s.phase !== "paused") return s;
      // Mid-wave, play waits for "Tap to continue" and a count; a break or a breather goes straight on.
      return { ...s, phase: s.stage === "entry" || s.stage === "fight" ? "ready" : "play", back: null };
    case "helper": {
      if (typeof input.value !== "boolean" || input.value === s.helper) return s;
      // Hits already taken still count: switching Helper off after three or more ends the round.
      const lives = configureLives(s.lives, input.value),
        next: PatrolState = { ...s, helper: input.value, helped: s.helped || input.value, lives };
      if (lives.hearts === 0) finish(next, "over", "helper", "over");
      return next;
    }
    case "finish": {
      if (ctx.level) return s;
      const next = { ...s };
      finish(next, "stopped", "finish", "finish");
      return next;
    }
    default:
      return s;
  }
}

const copy = (s: PatrolState): PatrolState => ({
  ...s,
  beetles: s.beetles.map((b) => ({ ...b })),
  husks: s.husks.map((h) => ({ ...h })),
  shields: [...s.shields],
  finger: s.finger && { ...s.finger },
  breeze: s.breeze && { ...s.breeze },
  lives: { ...s.lives },
});

function stepIn(ctx: Ctx, s: PatrolState, input: PatrolInput, dt: number): PatrolState {
  if (!input || input.type !== "tick") return reduceIn(ctx, s, input);
  if ((s.phase !== "play" && s.phase !== "count") || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  for (let i = 0; i < ticks && (next.phase === "play" || next.phase === "count") && next.tick < MAX_TICKS; i++) tickOnce(ctx, next);
  // Time after the round stopped running is not kept.
  if (next.phase !== "play" && next.phase !== "count") next.carry = 0;
  return next;
}

export const patrolReduce = (s: PatrolState, input: PatrolInput) => reduceIn(ctxOf(s), s, input);
export const patrolStep = (s: PatrolState, input: PatrolInput, dt: number) => stepIn(ctxOf(s), s, input, dt);
/** The same rules over a given course: a test's own waves, or a stretch of Endless. */
export function patrolIn(course: Course) {
  const ctx: Ctx = { course, level: course.level };
  return {
    create: (seed: number, helper = false) => createPatrolIn(course, course.level ?? "endless", seed, helper),
    step: (s: PatrolState, input: PatrolInput, dt: number) => stepIn(ctx, s, input, dt),
    reduce: (s: PatrolState, input: PatrolInput) => reduceIn(ctx, s, input),
    result: (s: PatrolState) => resultIn(course.level, s),
    validate: (v: unknown): v is PatrolState => guarded(() => validState(v, ctx)),
    course,
  };
}

/** Aim in whole percent, as the dares read it. */
export const patrolAim = (s: Pick<PatrolState, "shots" | "landed">) => (s.shots ? Math.floor((s.landed * 100) / s.shots) : 0);
/** 1 star: net every wave. 2: lose at most 1 heart. 3: lose none and meet the aim target (no time limit). */
export function patrolStars(s: PatrolState, level: PatrolLevel | null = levelOf(s)): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared" || !level) return 0;
  const hit = s.lives.hit;
  return hit === 0 && s.landed * 100 >= level.aim * s.shots ? 3 : hit <= 1 ? 2 : 1;
}
export const patrolResult = (s: PatrolState) => resultIn(levelOf(s), s);
function resultIn(level: PatrolLevel | null, s: PatrolState): PatrolResult | null {
  if (!TERMINAL.includes(s.phase) || !s.end) return null;
  const cleared = s.phase === "cleared",
    hit = s.lives.hit;
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: patrolStars(s, level),
    score: s.score,
    detail: `${s.caught} beetles netted · ${patrolAim(s)}% aim · ${hit} ${hit === 1 ? "heart" : "hearts"} lost`,
    facts: { aim: patrolAim(s) },
    helped: s.helped,
    end: s.end,
  };
}

const guarded = (check: () => boolean) => {
  try {
    return check();
  } catch {
    return false;
  }
};
/** Refuses anything a real round cannot reach; the waves are rebuilt from the level and seed to check it. */
export const validPatrol = (v: unknown): v is PatrolState => guarded(() => validState(v));

export const patrolEngine: ArcadeEngine<PatrolState, PatrolInput, PatrolLevel> = {
  create: createPatrol,
  step: patrolStep,
  reduce: patrolReduce,
  result: patrolResult,
  validate: validPatrol,
};
