/**
 * Refuses any state a real round cannot reach. Each rule names what it protects; the tests break
 * each one on its own (tests/patrol-validate.test.ts).
 */
import { validLives } from "../../../lives";
import { validLevelId } from "../../../types";
import { exact, integer } from "../../grid/rules";
import {
  BEATS,
  beatOf,
  beatTicks,
  BEETLE_KEYS,
  BUBBLE_STEP,
  crownLast,
  fingerId,
  playOver,
  ctxOf,
  HUSK_STEP,
  KEYS,
  living,
  patrolScore,
  TERMINAL,
  type Beetle,
  type BeetleMode,
  type Ctx,
  type PatrolCue,
  type PatrolEnd,
  type PatrolPhase,
  type PatrolStage,
  type PatrolState,
} from "./state";
import { diveTicks, diveX, entryAt, marchCap, slotAt, swayBounds, telegraphAt } from "./grove";
import { droppedIn, hpOf, patrolLevel, totalsBefore, type PatrolWave } from "./levels";
import {
  AIM_SLOPE_MAX,
  BREAK_TICKS,
  BREATHER_TICKS,
  BUBBLE_TOP,
  BURST_TICKS,
  CATCH_BOTTOM,
  COUNT_TICKS,
  CROWN_BEAT_TICKS,
  END_BEAT_TICKS,
  ENTRY_TICKS,
  FIRE_TICKS,
  FLOOR_TOP,
  HEART_BREEZE_TICKS,
  HELPER_ENTRY_TICKS,
  HELPER_TELEGRAPH_TICKS,
  HUSK_MAX,
  HUSK_MIN,
  HUSK_START_Y,
  HUSK_TOP,
  LOCK,
  LOOP,
  MAX_TICKS,
  NET_TICKS,
  PALM_Y,
  RAIL_MAX,
  RAIL_MIN,
  REPAIR_BREEZE_TICKS,
  SHIELD_BUMPS,
  START_BREEZE_TICKS,
  TELEGRAPH_TICKS,
  TICK_SLACK,
  TICKS_PER_SECOND,
  TWIN_GAP,
  TWIN_TICKS,
  VOLLEY_HUSKS,
  heartsFor,
  ZONE_Y,
} from "./tuning";

const PHASES: readonly PatrolPhase[] = ["play", "paused", "ready", "count", "clearing", "ending", "cleared", "over", "stopped"];
const STAGES: readonly PatrolStage[] = ["entry", "fight", "breather", "break"];
const ENDS: readonly PatrolEnd[] = ["cleared", "hearts", "helper", "finish"];
const MODES: readonly BeetleMode[] = ["enter", "slot", "tele", "dive", "return", "net"];
const CUES: readonly PatrolCue[] = [
  "ready", "toss", "net", "bonk", "shield", "blow", "heart", "dive", "breather", "resume", "wave", "clear", "over", "finish", "drop", "twin", "repair", "pop",
];
const EPS = 1e-6;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const near = (a: number, b: number) => Math.abs(a - b) <= EPS;
const onRail = (x: unknown): x is number => num(x, RAIL_MIN, RAIL_MAX);

export function validState(v: unknown, given?: Ctx): v is PatrolState {
  if (!exact(v, KEYS) || v.version !== 1) return false;
  // The level and seed rebuild the waves the state is checked against.
  if (!(v.level === "endless" || (validLevelId(v.level) && patrolLevel(v.level)))) return false;
  if (!integer(v.seed, 0xffffffff)) return false;
  if (given && v.level !== (given.level ? given.level.id : "endless")) return false;
  const ctx = given ?? ctxOf(v as Pick<PatrolState, "level" | "seed">);
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!PHASES.includes(v.phase as PatrolPhase) || !STAGES.includes(v.stage as PatrolStage) || !CUES.includes(v.cue as PatrolCue)) return false;
  if (!(v.back === null || v.back === "play" || v.back === "queued" || BEATS.includes(v.back as PatrolPhase)) || !(v.end === null || ENDS.includes(v.end as PatrolEnd))) return false;
  if (!integer(v.tick, MAX_TICKS) || !integer(v.count, COUNT_TICKS) || !integer(v.event) || !integer(v.rng, 0xffffffff)) return false;
  if (!integer(v.twin, TWIN_TICKS) || !integer(v.beat, CROWN_BEAT_TICKS) || !Array.isArray(v.bubbles)) return false;
  if (!num(v.carry, (-2 * TICK_SLACK) / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (![v.wave, v.entry, v.entryTotal, v.burst, v.wait, v.form, v.diveClock, v.cooldown, v.shots, v.landed, v.caught, v.score].every((n) => integer(n))) return false;
  if (!num(v.marchX, -400, 400) || !num(v.marchY, 0, 400) || !(v.marchDir === 1 || v.marchDir === -1)) return false;
  if (!onRail(v.launcher) || typeof v.buffered !== "boolean" || !validLives(v.lives)) return false;
  if (!Array.isArray(v.husks) || !Array.isArray(v.beetles) || !Array.isArray(v.shields)) return false;
  const s = v as PatrolState;
  if ((s.wave as number) < 1 || (ctx.course.waves !== null && s.wave > ctx.course.waves)) return false;
  // Every wave after the first follows a whole break, so the tick bounds the wave (Endless has no last wave).
  if ((s.wave - 1) * BREAK_TICKS > s.tick) return false;
  const wave = ctx.course.wave(s.wave);
  // Beetles first: the clocks measure the formation by the beetles' ids. Pickups so far bound the husks and breeze.
  if (!validBeetles(s, wave) || !validPhase(ctx, s, wave) || !validClocks(ctx, s, wave) || !validTouch(s)) return false;
  const ups = validPowerUps(ctx, s, wave);
  return ups !== null && validHusks(s, ups) && validCounts(ctx, s, wave, ups) && validDefense(ctx, s, ups);
}

/** The phase, why the round ended, the hearts and the cue tell one story. */
function validPhase(ctx: Ctx, s: PatrolState, wave: PatrolWave): boolean {
  const lives = s.lives;
  if ((s.phase === "paused") !== (s.back !== null)) return false;
  // A round's end is fixed when a beat starts, and stays through the beat to the result.
  if (playOver(s) !== (s.end !== null)) return false;
  const beat = beatOf(s);
  // A level clears only on its last wave.
  if (s.phase === "cleared" || beat === "clearing" ? s.end !== "cleared" || !ctx.level || s.wave !== ctx.course.waves : s.end === "cleared") return false;
  if (s.phase === "stopped" ? s.end !== "finish" || ctx.level !== null : s.end === "finish") return false;
  // With the rules above, "over" and the ending beat can only end on hearts or Helper.
  if (s.carry !== 0 && s.phase !== "play" && s.phase !== "count" && !BEATS.includes(s.phase)) return false;
  // A beat's clock runs only in that beat: 0.6 s to clear (1.2 s when the Crown went last), 1.0 s to end.
  if (beat ? s.beat < 1 || s.beat > beatTicks(beat, wave, s) : s.beat !== 0) return false;
  // Only Helper switched off in the Pause sheet queues an ending beat, and a queued beat hasn't run any of its time.
  if (s.back === "queued" && (s.end !== "helper" || s.beat !== END_BEAT_TICKS)) return false;
  if ((s.count > 0) !== (s.phase === "count")) return false;
  // "Tap to continue" and its count come back to the middle of a wave, never a break or breather.
  if ((s.phase === "ready" || s.phase === "count") && s.stage !== "entry" && s.stage !== "fight") return false;
  // Hearts: hits taken always count, whichever way Helper was switched.
  if (lives.maxHearts !== heartsFor(s.helper) || lives.invulnerable !== 0 || lives.hearts !== Math.max(0, lives.maxHearts - lives.hit)) return false;
  // No more hits than hearts (5 if Helper was ever on) follows from the three rules below: more would end on hearts
  // with hits past the hearts, or on Helper without it or past five.
  if ((lives.hearts === 0) !== (s.end === "hearts" || s.end === "helper")) return false;
  if (s.end === "hearts" && lives.hit !== lives.maxHearts) return false;
  if (s.end === "helper" && (s.helper || !s.helped || lives.hit >= heartsFor(true))) return false;
  if ((s.event === 0) !== (s.cue === "ready")) return false;
  if (s.event < s.shots + s.caught + lives.hit) return false;
  return true;
}

/** The wave's clocks: entry, AR-05 burst, breather and break, the formation's breath, sway and dives. */
function validClocks(ctx: Ctx, s: PatrolState, wave: PatrolWave): boolean {
  const { stage } = s;
  if (ctx.course.waves !== null && stage === "break" && s.wave >= ctx.course.waves) return false;
  if (!(s.entryTotal === ENTRY_TICKS || (s.helped && s.entryTotal === HELPER_ENTRY_TICKS))) return false;
  if (s.entry > s.entryTotal || (stage === "entry") !== (s.entry < s.entryTotal)) return false;
  if (s.form > s.tick || s.entry > s.form || s.burst > s.form) return false;
  // The burst clock starts the moment the entry begins.
  if (stage === "entry" && (s.form !== s.entry || s.burst !== s.entry)) return false;
  // A heart lost (or the level cleared) on the very tick the burst runs out ends play before the breather opens.
  if (stage === "fight" ? s.burst > BURST_TICKS || (s.burst === BURST_TICKS && !playOver(s)) : s.burst !== 0 && stage !== "entry") return false;
  const waits = stage === "breather" ? BREATHER_TICKS : stage === "break" ? BREAK_TICKS : 0;
  if (waits ? s.wait < 1 || s.wait > waits : s.wait !== 0) return false;
  // No sway or step-down during an entry; a breather keeps the start height.
  if (stage === "entry" && (s.marchX !== 0 || s.marchY !== 0)) return false;
  if (stage === "breather" && s.marchY !== 0) return false;
  if (stage !== "fight" || !wave.dives ? s.diveClock !== 0 : s.diveClock > diveTicks(wave.dives.every, true)) return false;
  const ids = s.beetles.filter(living).map((b) => b.id);
  if (ids.length) {
    const [lo, hi] = swayBounds(wave, ids);
    if (s.marchX < lo - EPS || s.marchX > hi + EPS || s.marchY > marchCap(wave, ids) + EPS) return false;
  }
  return true;
}

/** One finger, tracked 1:1 or sprinted to; nothing held once the round isn't running. */
function validTouch(s: PatrolState): boolean {
  const f = s.finger;
  if (f !== null && (!exact(f, ["id", "x"]) || !fingerId(f.id) || !onRail(f.x))) return false;
  if (s.target !== null && (!onRail(s.target) || Math.abs(s.target - s.launcher) <= LOCK)) return false;
  if (f && (s.target === null ? f.x !== s.launcher : f.x !== s.target)) return false;
  if (s.phase !== "play" && (f !== null || s.target !== null || s.buffered)) return false;
  if (s.buffered && s.stage !== "entry" && s.stage !== "fight") return false;
  return s.cooldown <= FIRE_TICKS && !(s.cooldown > 0 && s.shots === 0);
}

/**
 * Husks: at most 5 volleys and 12 husks, climbing in the order they were tossed. A Twin Toss volley is
 * two husks 28 u apart, around a centre in [38, 322], climbing side by side.
 */
function validHusks(s: PatrolState, ups: number): boolean {
  const { husks } = s;
  const volleys = new Map<number, { x: number; y: number; landed: boolean; n: number }>();
  for (const h of husks) {
    if (!exact(h, ["x", "y", "volley", "landed"]) || !num(h.x, HUSK_MIN, HUSK_MAX) || !num(h.y, HUSK_TOP, HUSK_START_Y) || h.y <= HUSK_TOP || typeof h.landed !== "boolean") return false;
    if (!integer(h.volley) || h.volley >= s.shots) return false;
    const seen = volleys.get(h.volley);
    volleys.set(h.volley, { x: h.x, y: h.y, landed: h.landed, n: (seen?.n ?? 0) + 1 });
    if ((seen?.n ?? 0) + 1 > VOLLEY_HUSKS) return false;
    // A volley's husks leave together and climb side by side at one y, 28 u apart, so inside [24, 336] the pair's
    // centre is in [38, 322]. A husk that hits leaves the sky, so while both husks of a pair still fly, neither has landed.
    if (seen && (!near(seen.y, h.y) || seen.landed || h.landed || !near(h.x - seen.x, 2 * TWIN_GAP))) return false;
    // Two husks, or a husk off the rail, or one whose partner already landed: only Twin Toss, after a pickup.
    if ((seen || h.landed || !onRail(h.x)) && ups < 1) return false;
    // Tossed at least this many ticks ago: a whole cooldown for each later volley, and the cooldown run so far.
    const age = (s.shots - 1 - h.volley) * FIRE_TICKS + (FIRE_TICKS - s.cooldown);
    if (h.y > HUSK_START_Y - age * HUSK_STEP + EPS) return false;
  }
  // Five volleys at most (and so MAX_HUSKS) follows from the age rule: a sixth would be past the top.
  const order = [...volleys.entries()].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < order.length; i++) if (order[i][1].y <= order[i - 1][1].y) return false;
  // The newest volley climbs in step with its cooldown, and is there the tick it was tossed.
  const newest = volleys.get(s.shots - 1);
  if (s.cooldown > 0 && newest && !near(newest.y, HUSK_START_Y - (FIRE_TICKS - s.cooldown) * HUSK_STEP)) return false;
  if (s.cooldown === FIRE_TICKS && !newest) return false;
  return s.shots <= Math.floor((s.tick + FIRE_TICKS - 1) / FIRE_TICKS) && s.landed <= s.shots;
}

/** Each beetle is where its mode puts it, and its mode fits the stage. */
function validBeetles(s: PatrolState, wave: PatrolWave): boolean {
  let last = -1,
    divers = 0;
  for (const b of s.beetles) {
    // Increasing ids below the wave's slot count also keep it to MAX_BEETLES.
    if (!exact(b, BEETLE_KEYS) || !integer(b.id, wave.slots.length - 1) || b.id <= last || !MODES.includes(b.mode as BeetleMode)) return false;
    if (![b.x, b.y, b.x0, b.y0, b.side, b.slope].every((n) => num(n, -1000, 1000)) || !integer(b.left) || !integer(b.total)) return false;
    last = b.id;
    if (!validBeetle(s, wave, b)) return false;
    if (b.mode === "tele" || b.mode === "dive") divers++;
  }
  return divers <= (wave.dives?.max ?? 0);
}

function validBeetle(s: PatrolState, wave: PatrolWave, b: Beetle): boolean {
  const slot = wave.slots[b.id],
    { stage } = s,
    zero = (...keys: ("left" | "total" | "x0" | "y0" | "side" | "slope")[]) => keys.every((k) => b[k] === 0);
  if (b.mode === "net" ? b.hp !== 0 : b.hp < 1 || b.hp > hpOf(slot.kind)) return false;
  // Which modes each stage allows.
  if (stage === "break" && b.mode !== "net") return false;
  if (stage === "entry" && b.mode !== "enter" && b.mode !== "net") return false;
  if (stage !== "entry" && b.mode === "enter") return false;
  if (stage !== "fight" && (b.mode === "tele" || b.mode === "dive")) return false;
  switch (b.mode) {
    case "enter": {
      const at = entryAt(wave, b.id, s.entry / s.entryTotal, s.form);
      return zero("left", "total", "x0", "y0", "side", "slope") && near(b.x, at.x) && near(b.y, at.y);
    }
    case "slot": {
      const at = slotAt(wave, slot, s.form, s.marchX, s.marchY);
      return zero("left", "total", "x0", "y0", "side", "slope") && near(b.x, at.x) && near(b.y, at.y);
    }
    case "tele": {
      // Picked only while settled in its own slot (y ≤ 208); a Crown never dives.
      if (slot.kind === "crown" || !wave.dives || b.slope !== 0) return false;
      if (!(b.total === TELEGRAPH_TICKS || (s.helped && b.total === HELPER_TELEGRAPH_TICKS)) || b.left < 1 || b.left > b.total) return false;
      if (!onRail(b.x0) || b.y0 > FLOOR_TOP || !(b.side === 1 || b.side === -1) || !onRail(b.x0 + b.side * LOOP)) return false;
      const at = telegraphAt(b.x0, b.y0, b.side, 1 - b.left / b.total);
      return near(b.x, at.x) && near(b.y, at.y);
    }
    case "dive": {
      if (slot.kind === "crown" || !wave.dives || b.left !== 0 || b.total !== 0) return false;
      if (!onRail(b.x0) || b.y0 > FLOOR_TOP || b.y < b.y0 || b.y >= PALM_Y) return false;
      if (wave.dives.aimed ? b.side !== 0 || Math.abs(b.slope) > AIM_SLOPE_MAX : b.slope !== 0 || !(b.side === 1 || b.side === -1)) return false;
      return near(b.x, diveX(b.x0, b.y0, b.slope, b.side, b.y));
    }
    case "return":
      return zero("left", "total", "x0", "y0", "side", "slope") && onRail(b.x) && b.y < PALM_Y + 1;
    case "net":
      return b.total === NET_TICKS && b.left >= 1 && b.left <= NET_TICKS && zero("x0", "y0", "side", "slope");
  }
}

/** What was netted, landed and scored adds up across the waves. */
function validCounts(ctx: Ctx, s: PatrolState, wave: PatrolWave, ups: number): boolean {
  const before = totalsBefore(ctx.course, s.wave),
    beetles = before.beetles;
  let hits = before.nets;
  const here = new Map(s.beetles.map((b) => [b.id, b]));
  let netted = 0;
  wave.slots.forEach((slot, id) => {
    const b = here.get(id);
    if (!b || b.mode === "net") netted++;
    hits += hpOf(slot.kind) - (b ? b.hp : 0);
  });
  if (s.caught !== beetles + netted || s.score !== patrolScore(s.caught)) return false;
  // Every hit came from a landed volley, and a volley lands once however many husks it holds (two only with Twin Toss).
  if (hits < s.landed || hits > s.landed * (ups > 0 ? VOLLEY_HUSKS : 1)) return false;
  if ((s.phase === "cleared" || beatOf(s) === "clearing") && s.beetles.some(living)) return false;
  return true;
}

/** Beetles netted in the wave on the board (all of them during a break). */
const nettedIn = (s: PatrolState, wave: PatrolWave) => wave.slots.length - s.beetles.filter(living).length;

/**
 * Power-up bubbles, Twin Toss and the beats' clean-up. Returns how many bubbles have left the sky
 * (caught, or fallen past the Islander), which bounds what a pickup can have done, or null if refused.
 */
function validPowerUps(ctx: Ctx, s: PatrolState, wave: PatrolWave): number | null {
  const dropped = totalsBefore(ctx.course, s.wave).drops + Number(droppedIn(ctx.course, s.wave, nettedIn(s, wave)));
  let last = 0;
  for (const b of s.bubbles) {
    if (!exact(b, ["kind", "wave", "x", "y"]) || (b.kind !== "twin" && b.kind !== "repair") || !onRail(b.x) || !num(b.y, BUBBLE_TOP, CATCH_BOTTOM)) return null;
    // One bubble a wave, oldest first, from a wave that has dropped: only a wave with another after it, on its drop beetle.
    if (!integer(b.wave, s.wave) || b.wave <= last) return null;
    last = b.wave;
    if (b.wave === s.wave ? !droppedIn(ctx.course, b.wave, nettedIn(s, wave)) : !droppedIn(ctx.course, b.wave, ctx.course.wave(b.wave).slots.length)) return null;
    // It has fallen through every whole break since its wave.
    if (b.y < BUBBLE_TOP + (s.wave - b.wave) * BREAK_TICKS * BUBBLE_STEP - EPS) return null;
  }
  // One bubble a wave from waves that dropped: never more bubbles than drops.
  const gone = dropped - s.bubbles.length;
  // Twin Toss needs a pickup, and ends with play.
  if (s.twin > 0 && (gone < 1 || playOver(s))) return null;
  const beat = beatOf(s);
  // Bubbles fade on Finish and the last heart; they glide in a clear beat, which only runs for them or for the Crown.
  if ((TERMINAL.includes(s.phase) || beat === "ending") && s.bubbles.length) return null;
  if (beat === "clearing" && !s.bubbles.length && !crownLast(wave, s)) return null;
  return gone;
}

/** Leaf shields, the breeze shield and the palms. */
function validDefense(ctx: Ctx, s: PatrolState, ups: number): boolean {
  const gap = ctx.course.shieldGap;
  if (s.shields.length !== 3 || !s.shields.every((n, i) => integer(n, SHIELD_BUMPS) && (i !== gap || n === 0))) return false;
  const b = s.breeze,
    hit = s.lives.hit;
  if (b !== null) {
    if (!exact(b, ["kind", "left"]) || !integer(b.left)) return false;
    if (b.kind === "start" ? hit !== 0 || b.left !== Math.max(0, START_BREEZE_TICKS - s.tick) : b.kind === "heart" ? hit === 0 || b.left > HEART_BREEZE_TICKS : b.kind !== "repair") return false;
    // Leaf Repair's 3.0 s shield needs a pickup.
    if (b.kind === "repair" && (ups < 1 || b.left > REPAIR_BREEZE_TICKS)) return false;
    // A spent breeze shield holds while any beetle still overlaps the palms.
    if (b.left === 0 && !s.beetles.some((x) => living(x) && x.y >= ZONE_Y)) return false;
  } else if (hit === 0 && s.tick < START_BREEZE_TICKS) return false;
  return true;
}

