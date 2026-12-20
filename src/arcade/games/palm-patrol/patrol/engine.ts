/**
 * The Palm Patrol arcade game as pure rules (spec-palm-patrol: Movement, Weapons, Formations, Dives,
 * Shields, Hearts, Pausing and Helper, Goals). Seam: create, step, reduce, result, validate, the same
 * as Crab Crossing's and Fruit Bat Flight's. No clock and no Math.random: time comes in through
 * `step` and is simulated in whole ticks of 1/300 s, so how the caller cuts time into steps never
 * changes the round.
 *
 * Power-ups (Twin Toss, Leaf Repair), the clear beat (0.6 s, or 1.2 s after the Crown) and the 1.0 s ending beat follow
 * spec-palm-patrol "Power-ups", "Hit, capture" and "Pausing and Helper mid-round". Within a tick the
 * order settles every same-frame question: a heart is lost before a bubble is caught, so a pickup on
 * the tick of the last heart is ignored; a pickup on any other tick still counts.
 */
import { configureLives, createLives } from "../../../lives";
import { nextRandom, type ArcadeEngine } from "../../../types";
import { aimSlope, diveStep, diveTicks, diveX, entryAt, marchCap, rxOf, ryOf, slotAt, swayBounds, swayStep, telegraphAt, telegraphSide } from "./grove";
import { courseFor, droppedIn, hpOf, type Course, type PatrolLevel, type PatrolWave } from "./levels";
import {
  BUBBLE_STEP,
  crownLast,
  ctxOf,
  fingerId,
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
  beatOf,
  beatTicks,
  TERMINAL,
  volleysInFlight,
  type Beetle,
  type BeetleMode,
  type Ctx,
  type Husk,
  type PatrolBeat,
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
  CATCH_BOTTOM,
  CATCH_REACH,
  CATCH_TOP,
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
  REPAIR_BREEZE_TICKS,
  SHIELD_BUMPS,
  SHIELD_REACH,
  SHIELD_X,
  SHIELD_Y,
  START_BREEZE_TICKS,
  TICK_SLACK,
  TICKS_PER_SECOND,
  TWIN_GAP,
  TWIN_MAX,
  TWIN_MIN,
  TWIN_TICKS,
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
    bubbles: [],
    twin: 0,
    beat: 0,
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

/** Moves every beetle one tick. */
function moveBeetles(wave: PatrolWave, s: PatrolState) {
  const out: Beetle[] = [];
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
}

/**
 * The wave's power-up drops from the beetle just netted, if it is the wave's drop beetle (its third,
 * from Endless Wave 4): Leaf Repair while any active leaf shield is below 3, otherwise Twin Toss.
 */
function drop(ctx: Ctx, wave: PatrolWave, s: PatrolState, from: Beetle) {
  const netted = wave.slots.length - s.beetles.filter(living).length;
  if (wave.drop === null || netted !== wave.drop || !droppedIn(ctx.course, s.wave, netted)) return;
  const gap = ctx.course.shieldGap,
    worn = s.shields.some((n, i) => i !== gap && n < SHIELD_BUMPS);
  s.bubbles = [...s.bubbles, { kind: worn ? "repair" : "twin", wave: s.wave, x: clampRail(from.x), y: from.y }];
  emit(s, "drop");
}

/** Husks climb; each checks its swept path and hits the beetle nearest the Islander. */
function moveHusks(ctx: Ctx, wave: PatrolWave, s: PatrolState) {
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
        drop(ctx, wave, s, hit);
      } else emit(s, "bonk");
      continue;
    }
    if (h.y > HUSK_TOP) out.push(h);
  }
  s.husks = out;
}

/**
 * A diver touching a healthy leaf shield (its body over the shield line, within the shield's reach) spends a
 * frond bump and is sent back; a straight dive is caught the tick its bottom edge reaches the line. The palms
 * cost a heart unless a breeze shield guards them.
 */
function defend(wave: PatrolWave, s: PatrolState) {
  const crossing: number[] = [];
  s.beetles = s.beetles.map((b) => {
    if (b.mode !== "dive") return b;
    const ry = ryOf(kindOf(wave, b)),
      rx = rxOf(kindOf(wave, b));
    if (b.y + ry >= SHIELD_Y && b.y - ry <= SHIELD_Y) {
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
  if (s.lives.hearts === 0) beginBeat(s, "ending", "hearts", wave);
}

/** Bubbles fall straight down in every stage (breaks and breathers too); past the catch band they are gone. */
function moveBubbles(s: PatrolState) {
  if (!s.bubbles.length) return;
  s.bubbles = s.bubbles.map((b) => ({ ...b, y: b.y + BUBBLE_STEP })).filter((b) => b.y <= CATCH_BOTTOM);
}

/** The Islander catches any bubble in the band within 40 u of the launcher (0 points). */
function catchBubbles(ctx: Ctx, s: PatrolState) {
  for (const b of s.bubbles) {
    if (b.y < CATCH_TOP || Math.abs(b.x - s.launcher) > CATCH_REACH) continue;
    s.bubbles = s.bubbles.filter((o) => o !== b);
    if (b.kind === "twin") {
      // A second catch starts the 8 s again.
      s.twin = TWIN_TICKS;
      emit(s, "twin");
    } else {
      repair(ctx, s);
      emit(s, "repair");
    }
  }
}

/**
 * Leaf Repair: +1 bump to the most damaged active shield (an emptied one too, never a shield gap; the
 * nearest the Islander on a tie), or, with every active shield full, a 3.0 s breeze shield.
 */
function repair(ctx: Ctx, s: PatrolState) {
  const gap = ctx.course.shieldGap;
  let best = -1;
  for (let i = 0; i < s.shields.length; i++) {
    if (i === gap || s.shields[i] >= SHIELD_BUMPS) continue;
    if (best < 0 || s.shields[i] < s.shields[best] || (s.shields[i] === s.shields[best] && Math.abs(SHIELD_X[i] - s.launcher) < Math.abs(SHIELD_X[best] - s.launcher))) best = i;
  }
  if (best >= 0) s.shields = s.shields.map((n, i) => (i === best ? n + 1 : n));
  else s.breeze = { kind: "repair", left: REPAIR_BREEZE_TICKS };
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
  // Twin Toss: two parallel husks 28 u apart, both inside [24, 336] even at the beach edges.
  const pair = s.twin > 0,
    xs = pair ? [-TWIN_GAP, TWIN_GAP].map((d) => Math.max(TWIN_MIN, Math.min(TWIN_MAX, s.launcher)) + d) : [s.launcher];
  if (volleysInFlight(s.husks) >= MAX_VOLLEYS || s.husks.length + xs.length > MAX_HUSKS) return;
  s.husks = [...s.husks, ...xs.map((x) => ({ x, y: HUSK_START_Y, volley: s.shots, landed: false }))];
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
    if (ctx.course.waves !== null && s.wave >= ctx.course.waves) {
      // A bubble still falling glides to the Islander in a 0.6 s clear beat, and the Crown netted last celebrates for
      // 1.2 s; otherwise the level clears at once.
      const last = ctx.course.wave(s.wave);
      if (s.bubbles.length || crownLast(last, s)) return beginBeat(s, "clearing", "cleared", last);
      return finish(s, "cleared", "cleared", "clear");
    }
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
  // Twin Toss runs only in active play: it waits out breaks and breathers.
  if (s.twin > 0 && (s.stage === "entry" || s.stage === "fight")) s.twin--;
  moveIslander(s);
  if (s.cooldown > 0) s.cooldown--;
  if (s.stage === "fight") sway(wave, s);
  moveBeetles(wave, s);
  moveBubbles(s);
  moveHusks(ctx, wave, s);
  defend(wave, s);
  // The last heart ends play before any pickup on the same tick: nothing can revive the round.
  if (s.phase !== "play") return;
  catchBubbles(ctx, s);
  // Protection never runs out while a beetle still overlaps the palms.
  if (s.breeze && s.breeze.left === 0 && !s.beetles.some((b) => living(b) && b.y >= ZONE_Y)) s.breeze = null;
  if (s.stage === "fight") pickDive(wave, s);
  fire(s);
  advanceStage(ctx, s);
}

function tickOnce(ctx: Ctx, s: PatrolState) {
  if (s.phase === "clearing" || s.phase === "ending") {
    // A beat only runs its own clock: nothing moves, scores or is picked up.
    s.beat--;
    if (s.beat <= 0) endBeat(s);
  } else if (s.phase === "count") {
    s.count--;
    if (s.count <= 0) {
      s.count = 0;
      s.phase = "play";
    }
  } else if (s.phase === "play" && s.tick < MAX_TICKS) playTick(ctx, s);
}

/** Play stops: nothing held, and any Twin Toss ends with no effect. */
function stopPlay(s: PatrolState, end: PatrolEnd) {
  s.end = end;
  s.back = null;
  s.count = 0;
  s.finger = null;
  s.target = null;
  s.buffered = false;
  s.twin = 0;
}

function finish(s: PatrolState, phase: "cleared" | "over" | "stopped", end: PatrolEnd, cue: PatrolCue | null) {
  stopPlay(s, end);
  s.phase = phase;
  s.carry = 0;
  s.beat = 0;
  // Bubbles still falling fade (Finish) or have popped at the Islander (the clear beat): none is saved.
  s.bubbles = [];
  if (cue) emit(s, cue);
}

/**
 * A beat starts, and the round's result is fixed with it (`end`, `helped`, the counts): the beat ignores
 * play input and Helper. The ending beat fades falling bubbles at once; the clear beat lets them glide.
 * An ending beat begun while paused (Helper switched off in the Pause sheet) is queued: the round stays paused
 * and locked, and the beat plays in full once the sheet closes, with its cue then.
 */
function beginBeat(s: PatrolState, beat: PatrolBeat, end: PatrolEnd, wave: PatrolWave) {
  const queued = s.phase === "paused";
  stopPlay(s, end);
  s.phase = queued ? "paused" : beat;
  s.back = queued ? "queued" : null;
  s.beat = beatTicks(beat, wave, s);
  if (beat === "ending") s.bubbles = [];
  if (!queued) emit(s, beat === "clearing" ? "clear" : "over");
}
function endBeat(s: PatrolState) {
  const beat = s.phase === "paused" ? s.back : s.phase;
  // The clear beat ends as the gliding bubbles pop at the Islander (none in a celebration with no bubble falling);
  // the ending beat's cue played when it began.
  if (beat === "clearing") finish(s, "cleared", "cleared", s.bubbles.length ? "pop" : null);
  else finish(s, "over", s.end!, null);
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
  const beat = beatOf(s);
  if (beat) {
    // A beat ignores touches, Helper and Finish. Pause freezes it; coming back finishes it at once, with no count.
    if (input.type === "pause" && s.phase === beat) return { ...s, phase: "paused", back: beat, carry: 0 };
    // A beat queued behind the Pause sheet hasn't played yet, so closing the sheet starts the full 1.0 s beat.
    if (input.type === "resume" && s.back === "queued") {
      const next: PatrolState = { ...s, phase: "ending", back: null };
      emit(next, "over");
      return next;
    }
    if (input.type === "resume" && s.phase === "paused") {
      const next = { ...s, phase: beat };
      endBeat(next);
      return next;
    }
    return s;
  }
  switch (input.type) {
    case "down": {
      if (!Number.isFinite(input.x) || !fingerId(input.id)) return s;
      // Back from a pause, a tap starts the 3, 2, 1 count; it is not a toss or a slide.
      if (s.phase === "ready") return { ...s, phase: "count", count: COUNT_TICKS };
      // A second finger is ignored while the first is down.
      if (s.phase !== "play" || s.finger) return s;
      const next = { ...s };
      touchDown(next, input.id, input.x, true);
      return next;
    }
    case "move": {
      if (s.phase !== "play" || !Number.isFinite(input.x) || !fingerId(input.id)) return s;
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
      if (lives.hearts === 0) beginBeat(next, "ending", "helper", ctx.course.wave(s.wave));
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
  bubbles: s.bubbles.map((b) => ({ ...b })),
  lives: { ...s.lives },
});
/** Phases a step simulates: play, the count and the two beats. */
const running = (s: PatrolState) => s.phase === "play" || s.phase === "count" || s.phase === "clearing" || s.phase === "ending";

function stepIn(ctx: Ctx, s: PatrolState, input: PatrolInput, dt: number): PatrolState {
  if (!input || input.type !== "tick") return reduceIn(ctx, s, input);
  if (!running(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  // A beat runs even at the six-hour cap, so a round can always end.
  for (let i = 0; i < ticks && running(next) && (next.tick < MAX_TICKS || next.beat > 0); i++) tickOnce(ctx, next);
  // Time after the round stopped running is not kept.
  if (!running(next)) next.carry = 0;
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

/*
 * The current wave's runtime speeds, Helper as set: what the Arcade difficulty table reads (src/arcade/boundaries.ts).
 * They go through the same grove functions the rules move beetles with.
 */
const waveOf = (s: PatrolState) => ctxOf(s).course.wave(s.wave);
/** Steady sway, u/s: it never speeds up as beetles thin out. */
export const patrolSwaySpeed = (s: PatrolState) => swayStep(waveOf(s).sway, s.helper) * TICKS_PER_SECOND;
/** How fast divers fall, u/s, or 0 with no dives. */
export const patrolDiveSpeed = (s: PatrolState) => {
  const d = waveOf(s).dives;
  return d ? diveStep(d.speed, s.helper) * TICKS_PER_SECOND : 0;
};
/** Seconds between dives, or 0 with no dives. */
export const patrolDiveInterval = (s: PatrolState) => {
  const d = waveOf(s).dives;
  return d ? diveTicks(d.every, s.helper) / TICKS_PER_SECOND : 0;
};
/** The most beetles diving at once. */
export const patrolDivers = (s: PatrolState) => waveOf(s).dives?.max ?? 0;

/** Aim in whole percent, as the dares read it. */
export const patrolAim = (s: Pick<PatrolState, "shots" | "landed">) => (s.shots ? Math.floor((s.landed * 100) / s.shots) : 0);
/** 1 star: net every wave. 2: lose at most 1 heart. 3: lose none and meet the aim target (no time limit). */
export function patrolStars(s: PatrolState, level: PatrolLevel | null = levelOf(s)): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared" || !level) return 0;
  const hit = s.lives.hit;
  return hit === 0 && s.shots > 0 && s.landed * 100 >= level.aim * s.shots ? 3 : hit <= 1 ? 2 : 1;
}
export const patrolResult = (s: PatrolState) => resultIn(levelOf(s), s);
/** The result of a round whose play is over, as it was fixed when its beat began: the same one the beat's end gives. */
export function patrolFixed(s: PatrolState): PatrolResult | null {
  const beat = beatOf(s);
  return patrolResult(beat ? { ...s, phase: beat === "clearing" ? "cleared" : "over" } : s);
}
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
