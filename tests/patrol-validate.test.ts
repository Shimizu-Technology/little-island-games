/**
 * Every reachable patrol state passes validation, and each validation rule refuses a state broken
 * in just its way (PP1.02 / issue #225).
 */
import { describe, expect, it } from "vitest";
import { kindOf, patrolEngine, type Beetle, type Ctx, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { diveX, entryAt, marchCap, swayBounds, telegraphAt } from "../src/arcade/games/palm-patrol/patrol/grove";
import { droppedIn, hpOf, patrolLevel } from "../src/arcade/games/palm-patrol/patrol/levels";
import { validState } from "../src/arcade/games/palm-patrol/patrol/validate";
import { courseFor, fixedCourse, type Course } from "../src/arcade/games/palm-patrol/patrol/levels";
import { BUBBLE_TOP, ENTRY_TICKS, FIRE_TICKS, START_BREEZE_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/palm-patrol/patrol/tuning";
import { clone, ended, FINGER, over, pilot, plainWave, real, start, tick, ticks, TICK, W1, type Engine } from "./helpers/patrol";

const endlessFrom = (w: number, seed = 3): Course => {
  const base = courseFor("endless", seed);
  return { ...base, wave: (k: number) => base.wave(k + w - 1) };
};
const gapped = over(fixedCourse([plainWave([5, 5], { sway: 30, dives: { every: 0.4, speed: 180, max: 2, aimed: false } })], { shieldGap: 1 }));
const later = over(endlessFrom(10));
/** Endless from Wave 4 and Wave 8 (power-ups), and a level that drops in its first wave and clears in a clear beat. */
const fromFour = over(endlessFrom(4));
const fromEight = over(endlessFrom(8));
const quickLevel = over(fixedCourse([plainWave([5], { drop: 3 }), plainWave([1])], { level: patrolLevel("w1-1")! }));
/** Bubbles, Twin Toss and both beats in a played round: what a caught power-up and an ended round leave. */
function powerUpRounds(keep: (name: string, e: Engine, s: PatrolState) => void) {
  let repairing: PatrolState | null = null;
  pilot(fromEight, fromEight.create(4), {
    pace: 0.9,
    catchFrom: 400,
    maxSeconds: 60,
    frame: TICK * 3,
    onState: (s) => {
      keep("endless 8 steady", fromEight, s);
      if (!repairing && s.phase === "play" && s.stage === "fight" && s.bubbles.some((b) => b.kind === "repair")) repairing = s;
    },
  });
  if (repairing) {
    // Leaf Repair caught with every shield whole (another repair got there first) raises its 3.0 s breeze.
    const r: PatrolState = repairing,
      x = r.bubbles.find((b) => b.kind === "repair")!.x;
    let s = fromEight.reduce(fromEight.reduce({ ...r, shields: [3, 3, 3] }, { type: "up", id: r.finger?.id ?? FINGER }), { type: "down", id: FINGER, x });
    for (let i = 0; i < 6000 && s.bubbles.some((b) => b.kind === "repair") && s.phase === "play"; i++) s = fromEight.step(s, tick, TICK * 3);
    for (let i = 0; i < 200 && s.phase === "play"; i++) {
      keep("repair breeze", fromEight, s);
      s = fromEight.step(s, tick, TICK * 3);
    }
  }
  {
    // Played into a later wave, then left alone until the hearts are gone.
    let s = pilot(fromFour, fromFour.create(7), { catchFrom: 1000, maxSeconds: 30, frame: TICK * 3 });
    while (!ended(s)) {
      s = fromFour.step(s, tick, TICK * 5);
      keep("endless 4 left", fromFour, s);
    }
  }
  {
    let done = false;
    pilot(fromFour, fromFour.create(4), {
      catchFrom: 380,
      maxSeconds: 90,
      frame: TICK * 3,
      onState: (s) => {
        keep("endless 4", fromFour, s);
        if (!done && s.phase === "play" && s.twin > 0 && s.bubbles.length > 0) {
          done = true;
          keep("finished with power-ups", fromFour, fromFour.reduce(s, { type: "finish" }));
        }
      },
    });
  }
  for (const seed of [1, 2]) {
    let beat: PatrolState | null = null;
    pilot(quickLevel, quickLevel.create(seed), {
      frame: TICK * 2,
      onState: (s) => {
        keep("quick level", quickLevel, s);
        if (!beat && s.phase === "clearing") beat = s;
      },
    });
    if (beat) {
      const paused = quickLevel.reduce(beat, { type: "pause" });
      keep("quick level paused beat", quickLevel, paused);
      keep("quick level back", quickLevel, quickLevel.reduce(paused, { type: "resume" }));
    }
  }
  {
    // The quick level played into its last wave, then left alone a while.
    let s = quickLevel.create(3);
    while (!(s.wave === 2 && s.stage === "fight") && !ended(s)) s = s.wave === 2 ? quickLevel.step(s.finger ? quickLevel.reduce(s, { type: "up", id: s.finger.id }) : s, tick, TICK) : pilot(quickLevel, s, { maxSeconds: 0.05, frame: TICK, waitEntry: true });
    if (s.finger) s = quickLevel.reduce(s, { type: "up", id: s.finger.id });
    for (let i = 0; i < 100; i++) {
      s = quickLevel.step(s, tick, TICK * 5);
      keep("quick level idle", quickLevel, s);
    }
  }
  for (const helper of [false, true]) {
    // Left alone from Wave 4 until the hearts are gone (Helper switched off after three, with Helper).
    let s = fromFour.create(6, helper);
    while (s.lives.hit < 3) {
      s = fromFour.step(s, tick, TICK * 5);
      keep("endless 4 idle", fromFour, s);
    }
    if (helper) {
      // Helper switched off in the Pause sheet queues the ending beat; closing the sheet plays it.
      const queued = fromFour.reduce(fromFour.reduce(s, { type: "pause" }), { type: "helper", value: false });
      keep("queued ending", fromFour, queued);
      keep("ending from the sheet", fromFour, fromFour.reduce(queued, { type: "resume" }));
      s = fromFour.reduce(s, { type: "helper", value: false });
    }
    keep("ending", fromFour, s);
    const paused = fromFour.reduce(fromFour.step(s, tick, 0.3), { type: "pause" });
    keep("paused ending", fromFour, paused);
    keep("over", fromFour, fromFour.reduce(paused, { type: "resume" }));
  }
}

describe("every reachable state", () => {
  it("passes validation, through random touches, pauses, Helper switches and Finish", () => {
    let r = 20261218;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    let states = 0;
    const ends = new Set<string>(),
      stages = new Set<string>(),
      modes = new Set<string>();
    const rounds: [Engine, () => PatrolState][] = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [real, () => start(W1(i), i, i % 3 === 0)] as [Engine, () => PatrolState]),
      [real, () => start("endless", 4)],
      [later, () => later.create(5)],
      [later, () => later.create(6, true)],
      [gapped, () => gapped.create(7)],
      [gapped, () => gapped.create(8, true)],
      [fromFour, () => fromFour.create(9)],
      [quickLevel, () => quickLevel.create(10)],
    ];
    for (const [e, make] of rounds)
      for (let k = 0; k < 3; k++) {
        let s = make();
        for (let i = 0; i < 4000 && !ended(s); i++) {
          const q = rnd(),
            id = Math.floor(rnd() * 3);
          if (q < 0.1) s = e.reduce(s, { type: "down", id, x: rnd() * 420 - 30 });
          else if (q < 0.3) s = e.reduce(s, { type: "move", id, x: rnd() * 420 - 30 });
          else if (q < 0.36) s = e.reduce(s, { type: "up", id });
          else if (q < 0.363) s = e.reduce(s, { type: "pause" });
          else if (q < 0.375) s = e.reduce(s, { type: "resume" });
          else if (q < 0.377) s = e.reduce(s, { type: "helper", value: rnd() < 0.5 });
          else if (q < 0.3772) s = e.reduce(s, { type: "finish" });
          expect(e.validate(s)).toBe(true);
          s = e.step(s, tick, rnd() * 0.06);
          expect(e.validate(s)).toBe(true);
          expect(e.validate(JSON.parse(JSON.stringify(s)))).toBe(true);
          states++;
          stages.add(s.stage);
          for (const b of s.beetles) modes.add(b.mode);
        }
        ends.add(`${s.phase}:${s.end}`);
      }
    expect(states).toBeGreaterThan(40000);
    expect([...stages].sort()).toEqual(["break", "breather", "entry", "fight"]);
    expect([...modes].sort()).toEqual(["dive", "enter", "net", "return", "slot", "tele"]);
    for (const end of ["cleared:cleared", "over:hearts", "stopped:finish"]) expect(ends.has(end), end).toBe(true);
  });

  it("passes validation through drops, catches, Twin Toss pairs, Leaf Repair, both beats and their pauses (with a JSON round trip)", () => {
    const seen = new Set<string>();
    let n = 0;
    powerUpRounds((name, e, s) => {
      expect(e.validate(s), name).toBe(true);
      expect(e.validate(JSON.parse(JSON.stringify(s))), name).toBe(true);
      n++;
      if (s.bubbles.length) seen.add("bubble");
      if (s.bubbles.length > 1) seen.add("bubbles");
      if (s.twin > 0) seen.add("twin");
      if (s.husks.some((h, i) => s.husks.findIndex((o) => o.volley === h.volley) !== i)) seen.add("pair");
      if (s.husks.some((h) => h.landed)) seen.add("landed partner");
      if (s.breeze?.kind === "repair") seen.add("repair breeze");
      if (s.cue === "repair") seen.add("repair");
      if (s.phase === "clearing" || s.phase === "ending") seen.add(s.phase);
      if (s.phase === "paused" && s.back !== "play") seen.add(`paused ${s.back}`);
      if (s.phase === "over" || s.phase === "cleared" || s.phase === "stopped") seen.add(s.phase);
    });
    expect(n).toBeGreaterThan(5000);
    expect([...seen].sort()).toEqual(
      ["bubble", "bubbles", "clearing", "cleared", "ending", "landed partner", "over", "pair", "paused clearing", "paused ending", "paused queued", "repair", "repair breeze", "stopped", "twin"].sort()
    );
  });

  it("passes validation when Helper is switched off out of hearts", () => {
    let s = later.create(2, true);
    while (s.lives.hit < 3) s = later.step(s, tick, TICK);
    s = later.reduce(s, { type: "helper", value: false });
    expect([s.phase, s.end]).toEqual(["ending", "helper"]);
    expect(later.validate(s)).toBe(true);
    s = later.step(s, tick, 1);
    expect([s.phase, s.end]).toEqual(["over", "helper"]);
    expect(later.validate(s)).toBe(true);
  });
});

describe("damaged states", () => {
  type Sample = { name: string; e: Engine; s: PatrolState };
  const samples: Sample[] = [];
  const keep = (name: string, e: Engine, s: PatrolState) => samples.push({ name, e, s: clone(s) });
  // A level played through, and Endless from Wave 10 left to its dives.
  pilot(real, start(W1(8), 2), { frame: TICK * 7, onState: (s) => keep("w1-8", real, s) });
  {
    let s = later.create(3);
    while (!ended(s)) {
      s = later.step(s, tick, TICK * 3);
      keep("endless 10", later, s);
    }
    s = later.create(4, true);
    s = later.reduce(later.reduce(ticks(later, s, ENTRY_TICKS + 20), { type: "down", id: FINGER, x: s.launcher }), { type: "move", id: FINGER, x: 300 });
    for (let i = 0; i < 400; i++) {
      s = later.step(s, tick, TICK);
      keep("endless 10 helper", later, s);
    }
    s = later.reduce(s, { type: "down", id: FINGER + 1, x: 20 });
    s = later.reduce(later.reduce(s, { type: "up", id: FINGER }), { type: "down", id: FINGER + 2, x: 30 });
    keep("sprinting", later, s);
    const paused = later.reduce(s, { type: "pause" });
    keep("paused", later, paused);
    keep("ready", later, later.reduce(paused, { type: "resume" }));
    keep("count", later, later.reduce(later.reduce(paused, { type: "resume" }), { type: "down", id: 1, x: 1 }));
    keep("stopped", later, later.reduce(s, { type: "finish" }));
  }
  {
    // Helper switched on after the entry, four hearts lost, then switched off: the round ends on Helper.
    let s = ticks(later, later.create(11), ENTRY_TICKS + 1);
    s = later.reduce(s, { type: "helper", value: true });
    while (s.lives.hit < 4) s = later.step(s, tick, TICK);
    keep("helper over", later, later.reduce(s, { type: "helper", value: false }));
  }
  // Endless played well enough to reach its breaks.
  pilot(later, later.create(12), { maxSeconds: 40, frame: TICK * 5, onState: (s) => keep("endless 10 played", later, s) });
  // A two-wave level whose last wave is a single beetle.
  const short = over(fixedCourse([plainWave([5]), plainWave([1])], { level: patrolLevel("w1-1")! }));
  pilot(short, short.create(1), { frame: TICK * 5, onState: (s) => keep("short level", short, s) });
  {
    // One row left alone rests in a breather with room to step down.
    const resting = over(fixedCourse([plainWave([5])]));
    let s = resting.create(1);
    for (let i = 0; i < 1300; i++) {
      s = resting.step(s, tick, TICK * 5);
      keep("one row", resting, s);
    }
  }
  {
    // Endless Wave 12 brings the Crown; left alone, it settles into its slot.
    const crowned = over(endlessFrom(12));
    let s = crowned.create(9);
    for (let i = 0; i < 200; i++) {
      s = crowned.step(s, tick, TICK * 5);
      keep("endless 12", crowned, s);
    }
  }
  {
    let s = gapped.create(1);
    for (let i = 0; i < 300; i++) {
      s = gapped.step(s, tick, TICK * 3);
      keep("gapped", gapped, s);
    }
  }
  powerUpRounds(keep);

  const find = (when: (s: PatrolState, e: Engine) => boolean) => samples.find((x) => when(x.s, x.e));
  const has = (mode: string) => (s: PatrolState) => s.beetles.some((b) => b.mode === mode);
  const playing = (s: PatrolState) => s.phase === "play";
  const each = <T,>(xs: T[], i: number) => xs.map((x, k) => (k === i ? { ...x } : x));
  /** Changes the first beetle in `mode`. */
  const beetle = (mode: string, f: (b: PatrolState["beetles"][number]) => void) => (s: PatrolState) => {
    const i = s.beetles.findIndex((b) => b.mode === mode);
    s.beetles = each(s.beetles, i);
    f(s.beetles[i]);
  };

  const ctxFor = (e: Engine, s: PatrolState): Ctx | undefined => (e === real ? undefined : { course: e.course(s), level: e.course(s).level });
  const waveOf = (e: Engine, s: PatrolState) => e.course(s).wave(s.wave);
  const living = (s: PatrolState) => s.beetles.filter((b) => b.mode !== "net");
  const allSettled = (s: PatrolState) => living(s).length > 0 && living(s).every((b) => b.mode === "slot");
  /** Changes beetle `i` and puts a telegraphing or diving beetle back on the path its new fields give. */
  const reshape = (s: PatrolState, i: number, patch: Partial<Beetle>) => {
    s.beetles = each(s.beetles, i);
    const b = Object.assign(s.beetles[i], patch);
    if (b.mode === "tele") Object.assign(b, telegraphAt(b.x0, b.y0, b.side, 1 - b.left / b.total));
    if (b.mode === "dive") b.x = diveX(b.x0, b.y0, b.slope, b.side, b.y);
  };
  const first = (mode: string) => (s: PatrolState) => s.beetles.findIndex((b) => b.mode === mode);
  /** Brings a netted beetle back with one net to go, and takes its net off the counts. */
  const unnet = (s: PatrolState, patch: Partial<Beetle>) => {
    reshape(s, first("net")(s), { hp: 1, left: 0, total: 0, ...patch });
    Object.assign(s, { caught: s.caught - 1, score: (s.caught - 1) * 40, landed: s.landed - 1 });
  };
  /** Moves the settled formation by (dx, dy) with its sway and step-down. */
  const shift = (s: PatrolState, dx: number, dy: number) => {
    Object.assign(s, { marchX: s.marchX + dx, marchY: s.marchY + dy });
    s.beetles = s.beetles.map((b) => (b.mode === "slot" ? { ...b, x: b.x + dx, y: b.y + dy } : b));
  };
  const idsOf = (s: PatrolState) => living(s).map((b) => b.id);
  const husk = (s: PatrolState, volley: number) => s.husks.findIndex((h) => h.volley === volley);
  const crown = (s: PatrolState, e: Engine) => s.beetles.findIndex((b) => kindOf(e.course(s).wave(s.wave), b) === "crown");
  /** Beetles netted in the wave on the board, whether it has dropped its bubble, and bubbles gone from the sky. */
  const netted = (s: PatrolState, e: Engine) => waveOf(e, s).slots.length - living(s).length;
  const dropped = (s: PatrolState, e: Engine) => droppedIn(e.course(s), s.wave, netted(s, e));
  const pair = (s: PatrolState) => s.husks.findIndex((h, i) => s.husks.findIndex((o) => o.volley === h.volley) !== i);
  const caughtOne = (s: PatrolState) => s.twin > 0 || s.breeze?.kind === "repair";
  const older = (s: PatrolState) => s.bubbles.findIndex((b) => b.wave < s.wave);
  const cases: [string, (s: PatrolState, e: Engine) => boolean, (s: PatrolState, e: Engine) => void][] = [
    // Shape.
    ["an unknown field", playing, (s) => Object.assign(s, { extra: 1 })],
    ["another version", playing, (s) => Object.assign(s, { version: 2 })],
    ["a level this engine doesn't serve", (s) => s.level === "w1-8", (s) => Object.assign(s, { level: "w2-1" })],
    ["a seed out of range", playing, (s) => Object.assign(s, { seed: -1 })],
    ["a level that isn't the course's", (s, e) => e === gapped, (s) => Object.assign(s, { level: "w1-1" })],
    ["an unknown cue", (s) => playing(s) && s.event > 0, (s) => Object.assign(s, { cue: "boom" })],
    ["a pause that comes back to the count", (s) => s.phase === "paused", (s) => Object.assign(s, { back: "count" })],
    ["a random state that isn't whole", playing, (s) => Object.assign(s, { rng: s.rng + 0.5 })],
    ["half a tick of breather", (s) => s.stage === "breather" && playing(s), (s) => Object.assign(s, { wait: s.wait - 0.5 })],
    ["a tap buffered as text", (s) => s.stage === "fight" && playing(s), (s) => Object.assign(s, { buffered: "yes" })],
    ["shields that aren't a list", playing, (s) => Object.assign(s, { shields: "333" })],
    ["Wave 0", (s) => s.stage === "fight" && playing(s), (s) => Object.assign(s, { wave: 0 })],
    // Phase, end, hearts and cue.
    ["Helper on but not helped", (s) => !s.helper, (s) => Object.assign(s, { helper: true, lives: { ...s.lives, maxHearts: 5, hearts: s.lives.hearts + 2 } })],
    ["an unknown phase", playing, (s) => Object.assign(s, { phase: "flying" })],
    ["a pause with nothing to come back to", (s) => s.phase === "paused", (s) => Object.assign(s, { back: null })],
    ["a reason to end while playing", playing, (s) => Object.assign(s, { end: "hearts" })],
    ["a level cleared for the wrong reason", (s) => s.phase === "cleared", (s) => Object.assign(s, { end: "finish" })],
    ["Finish in a level", (s) => s.level === "w1-8" && playing(s), (s) => Object.assign(s, { phase: "stopped", end: "finish", carry: 0, finger: null, target: null, buffered: false })],
    ["an Endless round cleared", (s) => s.level === "endless" && s.stage === "break" && living(s).length === 0 && playing(s), (s) =>
      Object.assign(s, { phase: "cleared", end: "cleared", carry: 0, finger: null, target: null, buffered: false })],
    ["playing on after the last heart", (s) => playing(s) && s.lives.hit === 2 && !s.helper, (s) => Object.assign(s, { end: "hearts", lives: { ...s.lives, hearts: 0, hit: 3 } })],
    ["Helper's hits with Helper never on", (s) => s.end === "helper", (s) => Object.assign(s, { helped: false })],
    ["Helper's ending with Helper never on", (s) => s.end === "hearts" && !s.helped && s.lives.hit === 3, (s) => Object.assign(s, { end: "helper" })],
    ["Helper's ending called hearts", (s) => s.end === "helper", (s) => Object.assign(s, { end: "hearts" })],
    ["Helper's ending after the fifth heart", (s) => s.end === "helper", (s) => Object.assign(s, { event: s.event + 1, lives: { ...s.lives, hit: 5 } })],
    ["over without running out of hearts", (s) => s.phase === "stopped", (s) => Object.assign(s, { phase: "over", end: "hearts" })],
    ["time kept after the round stopped", (s) => s.phase === "paused", (s) => Object.assign(s, { carry: 0.001 })],
    ["a whole tick unsimulated", playing, (s) => Object.assign(s, { carry: 1 / TICKS_PER_SECOND })],
    ["a count outside the count", playing, (s) => Object.assign(s, { count: 10 })],
    ["Tap to continue in a breather", (s) => s.stage === "breather" && playing(s), (s) => Object.assign(s, { phase: "ready" })],
    ["hearts that don't match the hits", playing, (s) => Object.assign(s, { lives: { ...s.lives, hearts: s.lives.hearts - 1 } })],
    ["Helper's hearts with Helper off", (s) => !s.helper && playing(s), (s) => Object.assign(s, { lives: { ...s.lives, maxHearts: 5, hearts: 5 - s.lives.hit } })],
    ["the shared hit protection", playing, (s) => Object.assign(s, { lives: { ...s.lives, invulnerable: 1 } })],
    ["more hits than hearts without Helper", (s) => s.phase === "over" && s.end === "hearts" && !s.helped, (s) => Object.assign(s, { lives: { ...s.lives, hit: 4 } })],
    ["playing on with no hearts", (s) => playing(s) && s.lives.hit === 2 && !s.helper, (s) => Object.assign(s, { lives: { ...s.lives, hearts: 0, hit: 3 } })],
    ["the start cue after events", (s) => s.event > 0 && playing(s), (s) => Object.assign(s, { cue: "ready" })],
    ["fewer events than tosses", (s) => s.shots > 2 && playing(s), (s) => Object.assign(s, { event: 1 })],
    // Clocks.
    // The short level's last wave netted at once, as a break instead of a clear.
    ["a break after the last wave", (s, e) => e === short && s.stage === "break" && s.beetles.length === 0 && s.husks.length === 0 && s.cooldown < FIRE_TICKS && s.shots < Math.floor((s.tick + FIRE_TICKS - 1) / FIRE_TICKS), (s) =>
      Object.assign(s, { wave: 2, caught: s.caught + 1, score: (s.caught + 1) * 40, shots: s.shots + 1, landed: s.landed + 1, event: s.event + 2 })],
    ["a wave past the level's last", (s) => s.level === "w1-8" && playing(s), (s) => Object.assign(s, { wave: 3 })],
    // The quick level's last wave relabelled Wave 3 (its course repeats the last wave), with every count made to agree.
    ["a wave past the level's last, counts and all", (s, e) => e === quickLevel && s.wave === 2 && s.stage === "fight" && living(s).length === 1 && s.husks.length === 0 && s.cooldown < FIRE_TICKS && s.shots < Math.floor((s.tick + FIRE_TICKS - 1) / FIRE_TICKS) && playing(s), (s) =>
      Object.assign(s, { wave: 3, caught: s.caught + 1, score: (s.caught + 1) * 40, shots: s.shots + 1, landed: s.landed + 1, event: s.event + 2 })],
    ["Helper's entry without Helper", (s) => !s.helped && s.stage === "entry", (s) => Object.assign(s, { entryTotal: 540 })],
    ["an entry that is over", (s) => s.stage === "entry" && s.entry > 0, (s) => Object.assign(s, { entry: s.entryTotal })],
    ["a fight before the entry ends", (s) => s.stage === "fight" && s.wave === 1, (s) => Object.assign(s, { entry: 10 })],
    ["a formation clock ahead of play", (s) => s.stage === "fight" && s.wave === 1 && s.form === s.tick && s.tick > 700 && s.shots * 66 < s.tick - 70, (s) => Object.assign(s, { tick: s.form - 1 })],
    ["a burst clock that missed the entry", (s) => s.stage === "entry" && s.entry > 5, (s) => Object.assign(s, { burst: s.entry - 1 })],
    ["15 s of play without a breather", (s) => s.stage === "fight" && playing(s), (s) => Object.assign(s, { burst: 4500, form: Math.max(s.form, 4500), tick: Math.max(s.tick, 4500) })],
    ["a breather with no time", (s) => s.stage === "breather", (s) => Object.assign(s, { wait: 0 })],
    ["a wait during a fight", (s) => s.stage === "fight" && playing(s), (s) => Object.assign(s, { wait: 5 })],
    ["a burst clock during a break", (s) => s.stage === "break", (s) => Object.assign(s, { burst: 3 })],
    ["sway during an entry", (s) => s.stage === "entry" && s.entry > 0, (s) => Object.assign(s, { marchX: 1 })],
    ["step-down in a breather", (s, e) => s.stage === "breather" && allSettled(s) && marchCap(waveOf(e, s), idsOf(s)) >= 4, (s) => shift(s, 0, 4)],
    ["a dive clock in an entry", (s) => s.stage === "entry" && s.level === "endless" && s.entry > 0, (s) => Object.assign(s, { diveClock: 3 })],
    ["a dive clock past Helper's interval", (s) => s.stage === "fight" && s.level === "endless" && playing(s), (s) => Object.assign(s, { diveClock: 5000 })],
    ["a sway past the margins", (s) => s.stage === "fight" && allSettled(s) && playing(s), (s, e) => shift(s, swayBounds(waveOf(e, s), idsOf(s))[1] + 1 - s.marchX, 0)],
    ["a step-down below the floor", (s) => s.stage === "fight" && allSettled(s) && playing(s), (s, e) => shift(s, 0, marchCap(waveOf(e, s), idsOf(s)) + 1 - s.marchY)],
    ["a sway direction of 0", playing, (s) => Object.assign(s, { marchDir: 0 })],
    // Touch.
    ["the Islander off the rail", playing, (s) => Object.assign(s, { launcher: 10 })],
    ["a finger off the rail", (s) => s.finger !== null, (s) => Object.assign(s, { finger: { ...s.finger!, x: 400 } })],
    ["a sprint already within 18 u", (s) => s.target !== null, (s) => Object.assign(s, { target: s.launcher + 10, finger: s.finger && { ...s.finger, x: s.launcher + 10 } })],
    ["a tracked finger away from the Islander", (s) => s.finger !== null && s.target === null && s.launcher < 300, (s) => Object.assign(s, { finger: { ...s.finger!, x: s.launcher + 1 } })],
    ["a finger by name", (s) => s.finger !== null, (s) => Object.assign(s, { finger: { ...s.finger!, id: "a" } })],
    ["a finger held through a pause", (s) => s.phase === "paused", (s) => Object.assign(s, { finger: { id: 1, x: s.launcher } })],
    ["a tap buffered in a break", (s) => s.stage === "break", (s) => Object.assign(s, { buffered: true })],
    ["a cooldown longer than a toss", (s) => s.shots > 0 && playing(s), (s) => Object.assign(s, { cooldown: FIRE_TICKS + 1 })],
    ["a cooldown with no toss", (s) => s.shots === 0 && s.tick > 0, (s) => Object.assign(s, { cooldown: 5 })],
    // Husks.
    ["more than 12 husks", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: Array.from({ length: 13 }, () => ({ ...s.husks[0] })) })],
    ["a husk off the rail", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [{ ...s.husks[0], x: 5 }] })],
    ["a husk below its start", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [{ ...s.husks[0], y: 500 }] })],
    ["a husk off the top", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [{ ...s.husks[0], y: 0 }] })],
    ["a husk from a volley not tossed", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [{ ...s.husks[0], volley: s.shots }] })],
    ["two husks in a one-husk volley", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [s.husks[0], { ...s.husks[0], x: s.husks[0].x === 100 ? 101 : 100 }] })],
    ["a husk whose volley already landed", (s) => s.husks.length > 0, (s) => Object.assign(s, { husks: [{ ...s.husks[0], landed: true }] })],
    ["an older husk tossed too late", (s) => s.husks.length === 2 && husk(s, s.shots - 1) >= 0, (s) => {
      const older = husk(s, s.shots - 2);
      s.husks = each(s.husks, older);
      s.husks[older].y = s.husks[husk(s, s.shots - 1)].y - 1;
    }],
    ["husks out of order", (s) => s.husks.length >= 3 && s.husks.every((h) => h.y > 10), (s) => {
      const [oldest, middle] = [...s.husks].sort((a, b) => a.volley - b.volley);
      const i = husk(s, middle.volley);
      s.husks = each(s.husks, i);
      s.husks[i].y = oldest.y - 1;
    }],
    ["a husk ahead of its time", (s) => s.husks.length > 0 && s.cooldown > 0, (s) => Object.assign(s, { husks: s.husks.map((h) => ({ ...h, y: h.y - 0 })).map((h, i, a) => (i === a.length - 1 ? { ...h, y: h.y - 3 } : h)) })],
    ["a toss with no husk", (s) => s.cooldown === FIRE_TICKS, (s) => Object.assign(s, { husks: [] })],
    ["more tosses than time allows", (s) => s.tick < 600 && s.tick > 0, (s) => Object.assign(s, { shots: 100 })],
    ["more landed than tossed", (s) => s.landed > 0 && s.husks.length === 0, (s) => Object.assign(s, { shots: s.landed - 1 })],
    // Beetles.
    ["more beetles than the wave", (s) => s.stage === "fight", (s) => Object.assign(s, { beetles: [...s.beetles, { ...s.beetles[0], id: 15 }] })],
    ["beetles out of order", (s) => s.beetles.length > 1, (s) => Object.assign(s, { beetles: [...s.beetles].reverse() })],
    ["an unknown mode", has("slot"), beetle("slot", (b) => Object.assign(b, { mode: "hover" }))],
    ["a netted beetle with nets to go", (s) => has("net")(s) && s.landed > 0, (s) => {
      reshape(s, first("net")(s), { hp: 1 });
      s.landed--;
    }],
    ["more nets to go than it had", (s) => has("slot")(s) && s.landed > 0, (s, e) => {
      const i = first("slot")(s);
      reshape(s, i, { hp: hpOf(kindOf(waveOf(e, s), s.beetles[i])) + 1 });
      s.landed--;
    }],
    ["a netted beetle off the map", has("net"), beetle("net", (b) => Object.assign(b, { x: 5000 }))],
    ["a live beetle in a break", (s) => s.stage === "break" && has("net")(s) && s.landed > 0, (s) => unnet(s, { mode: "return", x: 180, y: 300 })],
    ["a beetle home early from an entry", has("enter"), (s) => reshape(s, first("enter")(s), { mode: "return", x: 180, y: 300 })],
    ["a swoop during a fight", (s) => s.stage === "fight" && has("slot")(s), (s, e) => {
      const i = first("slot")(s);
      reshape(s, i, { mode: "enter", ...entryAt(waveOf(e, s), s.beetles[i].id, 1, s.form) });
    }],
    ["a telegraph in a breather", (s, e) => s.stage === "breather" && !!waveOf(e, s).dives && s.beetles.some((b) => b.mode === "slot" && kindOf(waveOf(e, s), b) !== "crown"), (s, e) => {
      const i = s.beetles.findIndex((b) => b.mode === "slot" && kindOf(waveOf(e, s), b) !== "crown");
      const b = s.beetles[i];
      reshape(s, i, { mode: "tele", left: 10, total: 180, x0: b.x, y0: b.y, side: b.x > 180 ? -1 : 1 });
    }],
    ["a beetle off its swoop", (s) => has("enter")(s), beetle("enter", (b) => Object.assign(b, { x: b.x + 1 }))],
    ["a beetle off its slot", has("slot"), beetle("slot", (b) => Object.assign(b, { y: b.y + 1 }))],
    ["a Crown that dives", (s, e) => s.stage === "fight" && crown(s, e) >= 0 && s.beetles[crown(s, e)].mode === "slot", (s, e) => {
      const i = crown(s, e);
      reshape(s, i, { mode: "tele", left: 10, total: 180, x0: s.beetles[i].x, y0: s.beetles[i].y, side: 1 });
    }],
    ["Helper's telegraph without Helper", (s) => !s.helped && has("tele")(s), beetle("tele", (b) => Object.assign(b, { total: 225 }))],
    ["a finished telegraph", has("tele"), beetle("tele", (b) => Object.assign(b, { left: 0 }))],
    ["a telegraph from below the floor", has("tele"), (s) => reshape(s, first("tele")(s), { y0: 230 })],
    ["a beetle off its telegraph", has("tele"), beetle("tele", (b) => Object.assign(b, { x: b.x + 2 }))],
    ["a dive past the palms", has("dive"), (s) => reshape(s, first("dive")(s), { y: 520 })],
    ["a dive going up", has("dive"), (s) => reshape(s, first("dive")(s), { y: s.beetles[first("dive")(s)].y0 - 5 })],
    ["a dive with a telegraph clock", has("dive"), beetle("dive", (b) => Object.assign(b, { left: 5 }))],
    ["a beetle off its dive line", has("dive"), beetle("dive", (b) => Object.assign(b, { x: b.x + 3 }))],
    ["an aimed dive that weaves", (s) => has("dive")(s) && s.level === "endless", beetle("dive", (b) => Object.assign(b, { side: 1 }))],
    ["a return off the beach", has("return"), beetle("return", (b) => Object.assign(b, { x: 400 }))],
    ["a net that never ends", has("net"), beetle("net", (b) => Object.assign(b, { left: 500 }))],
    ["too many divers", (s) => s.stage === "fight" && s.level === "endless" && s.beetles.filter((b) => b.mode === "slot").length >= 4, (s) => {
      let n = 0;
      s.beetles = s.beetles.map((b) => (b.mode === "slot" && n++ < 4 ? { ...b, mode: "tele" as const, left: 180, total: 180, x0: b.x, y0: b.y, side: b.x > 300 ? -1 : 1 } : b));
    }],
    // Counts.
    ["a net not counted", (s) => s.caught > 0, (s) => Object.assign(s, { caught: s.caught - 1, score: (s.caught - 1) * 40 })],
    ["a score that isn't 40 a beetle", (s) => s.caught > 0, (s) => Object.assign(s, { score: s.score + 10 })],
    ["a landed volley that hit nothing", (s) => s.landed > 0 && s.husks.length === 0 && s.shots > s.landed, (s) => Object.assign(s, { landed: s.landed + 1 })],
    ["cleared with beetles left", (s) => s.phase === "cleared" && has("net")(s) && s.landed > 0, (s, e) =>
      unnet(s, s.stage === "entry" ? { mode: "enter", ...entryAt(waveOf(e, s), s.beetles[first("net")(s)].id, s.entry / s.entryTotal, s.form) } : { mode: "return", x: 180, y: 300 })],
    // Defense.
    ["two leaf shields", playing, (s) => Object.assign(s, { shields: [3, 3] })],
    ["a leaf shield of 4", playing, (s) => Object.assign(s, { shields: [4, 3, 3] })],
    ["a leaf in a shield gap", (s, e) => e === gapped && s.shields[1] === 0 && playing(s), (s) => Object.assign(s, { shields: [3, 1, 3] })],
    ["the start breeze after a lost heart", (s) => s.lives.hit > 0 && playing(s), (s) => Object.assign(s, { breeze: { kind: "start", left: 0 } })],
    ["the start breeze out of time", (s) => s.breeze?.kind === "start" && s.breeze.left > 2, (s) => Object.assign(s, { breeze: { kind: "start", left: s.breeze!.left - 1 } })],
    ["no start breeze in the first 2 s", (s) => s.breeze?.kind === "start" && s.tick > 0, (s) => Object.assign(s, { breeze: null })],
    ["a heart breeze with no heart lost", (s) => s.lives.hit === 0 && s.tick > START_BREEZE_TICKS && playing(s), (s) => Object.assign(s, { breeze: { kind: "heart", left: 100 } })],
    ["a breeze with an extra field", (s) => s.breeze !== null, (s) => Object.assign(s, { breeze: { ...s.breeze!, by: 1 } })],
    ["a heart breeze longer than 1.8 s", (s) => s.breeze?.kind === "heart", (s) => Object.assign(s, { breeze: { kind: "heart", left: 541 } })],
    ["a spent breeze with the palms clear", (s) => s.breeze?.kind === "heart" && s.beetles.every((b) => b.y < 479), (s) => Object.assign(s, { breeze: { kind: "heart", left: 0 } })],
    ["a breeze of an unknown kind", (s) => s.breeze !== null, (s) => Object.assign(s, { breeze: { ...s.breeze!, kind: "gust" } })],
    ["Leaf Repair's breeze before any pickup", (s, e) => e === fromFour && s.lives.hit === 0 && s.tick > START_BREEZE_TICKS && s.wave === 1 && s.bubbles.length === 0 && playing(s), (s) =>
      Object.assign(s, { breeze: { kind: "repair", left: 100 } })],
    ["Leaf Repair's breeze longer than 3 s", (s) => s.breeze?.kind === "repair", (s) => Object.assign(s, { breeze: { kind: "repair", left: 901 } })],
    // Power-up bubbles.
    ["bubbles that aren't a list", playing, (s) => Object.assign(s, { bubbles: "none" })],
    ["a bubble with an extra field", (s) => s.bubbles.length > 0, (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], speed: 42 }, ...s.bubbles.slice(1)] })],
    ["a bubble of an unknown kind", (s) => s.bubbles.length > 0, (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], kind: "magnet" }, ...s.bubbles.slice(1)] })],
    ["a bubble off the rail", (s) => s.bubbles.length > 0, (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], x: 10 }, ...s.bubbles.slice(1)] })],
    ["a bubble below the catch band", (s) => s.bubbles.length > 0, (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], y: 541 }, ...s.bubbles.slice(1)] })],
    ["a bubble from a wave still to come", (s) => s.bubbles.length === 1, (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], wave: s.wave + 1 }] })],
    ["a bubble from a level's last wave", (s, e) => e === quickLevel && s.wave === 2 && s.bubbles.length === 1 && s.phase === "clearing", (s) => Object.assign(s, { bubbles: [{ ...s.bubbles[0], wave: 2 }] })],
    ["a bubble before its wave's third net", (s, e) => s.stage === "fight" && !dropped(s, e) && playing(s) && e === fromFour, (s) =>
      Object.assign(s, { bubbles: [...s.bubbles, { kind: "twin", wave: s.wave, x: 180, y: 200 }] })],
    ["two bubbles from one wave", (s) => s.bubbles.length === 1, (s) => Object.assign(s, { bubbles: [s.bubbles[0], { ...s.bubbles[0], y: s.bubbles[0].y + 1 }] })],
    ["bubbles out of order", (s) => s.bubbles.length >= 2, (s) => Object.assign(s, { bubbles: [s.bubbles[1], s.bubbles[0], ...s.bubbles.slice(2)] })],
    ["a bubble older than its fall allows", (s) => older(s) >= 0, (s) => {
      const i = older(s);
      s.bubbles = each(s.bubbles, i);
      s.bubbles[i].y = BUBBLE_TOP;
    }],
    // Twin Toss.
    ["Twin Toss longer than 8 s", (s) => s.twin > 0, (s) => Object.assign(s, { twin: 2401 })],
    ["Twin Toss for half a tick", (s) => s.twin > 0, (s) => Object.assign(s, { twin: s.twin - 0.5 })],
    ["Twin Toss before any pickup", (s, e) => e === fromFour && s.wave === 1 && s.bubbles.length === 0 && s.twin === 0 && s.breeze?.kind !== "repair" && playing(s), (s) => Object.assign(s, { twin: 100 })],
    ["Twin Toss after Finish", (s) => s.phase === "stopped" && s.end === "finish" && s.bubbles.length === 0 && s.wave > 1 && s.level === "endless", (s) => Object.assign(s, { twin: 100 })],
    ["Twin Toss in the clear beat", (s) => s.phase === "clearing", (s) => Object.assign(s, { twin: 100 })],
    // The ends of play: bubbles fade, glide or are gone.
    ["bubbles after Finish", (s, e) => e === fromFour && s.phase === "stopped" && s.wave > 1, (s) => Object.assign(s, { bubbles: [{ kind: "twin", wave: s.wave - 1, x: 180, y: 300 }] })],
    ["bubbles in the ending beat", (s, e) => e === fromFour && s.phase === "ending" && s.wave > 1, (s) => Object.assign(s, { bubbles: [{ kind: "twin", wave: s.wave - 1, x: 180, y: 300 }] })],
    ["a clear beat with nothing gliding", (s, e) => e === quickLevel && s.phase === "clearing", (s) => Object.assign(s, { bubbles: [] })],
    ["a clear beat in Endless", (s) => s.level === "endless" && s.stage === "break" && living(s).length === 0 && s.bubbles.length > 0 && playing(s), (s) =>
      Object.assign(s, { phase: "clearing", end: "cleared", beat: 10, carry: 0, finger: null, target: null, buffered: false, twin: 0 })],
    ["a beat with no end", (s) => s.phase === "clearing", (s) => Object.assign(s, { end: null })],
    ["a beat clock in play", playing, (s) => Object.assign(s, { beat: 5 })],
    ["a clear beat longer than 0.6 s", (s, e) => e === quickLevel && s.phase === "clearing", (s) => Object.assign(s, { beat: 181 })],
    ["a Crown's celebration longer than 1.2 s", (s) => s.phase === "clearing" && s.level === "w1-8", (s) => Object.assign(s, { beat: 361 })],
    ["a Crown's celebration for a Crown netted earlier", (s) => s.phase === "clearing" && s.level === "w1-8", (s) => Object.assign(s, { beat: 100, beetles: s.beetles.map((b) => ({ ...b, left: b.left - 1 })) })],
    ["an ending beat longer than 1.0 s", (s) => s.phase === "ending", (s) => Object.assign(s, { beat: 301 })],
    ["an ending beat with no time", (s) => s.phase === "ending", (s) => Object.assign(s, { beat: 0 })],
    ["a paused beat with no time", (s) => s.phase === "paused" && s.back === "ending", (s) => Object.assign(s, { beat: 0 })],
    ["a queued ending beat partly run", (s) => s.back === "queued", (s) => Object.assign(s, { beat: 299 })],
    ["a queued ending beat for the hearts", (s) => s.back === "queued" && s.lives.hit === 3, (s) => Object.assign(s, { end: "hearts" })],
    // A level clears only on its last wave: never in the break after Wave 1 of two.
    ["a clear beat before the last wave", (s, e) => e === quickLevel && s.wave === 1 && s.stage === "break" && s.bubbles.length > 0 && playing(s), (s) =>
      Object.assign(s, { phase: "clearing", end: "cleared", beat: 100, carry: 0, finger: null, target: null, buffered: false, twin: 0 })],
    ["cleared before the last wave", (s, e) => e === quickLevel && s.wave === 1 && s.stage === "break" && playing(s), (s) =>
      Object.assign(s, { phase: "cleared", end: "cleared", beat: 0, carry: 0, finger: null, target: null, buffered: false, twin: 0, bubbles: [] })],
    ["a pause back to nothing known", (s) => s.phase === "paused", (s) => Object.assign(s, { back: "beat" })],
    // Twin Toss husks.
    ["a husk pair before any pickup", (s) => s.husks.length === 1 && !caughtOne(s) && s.husks[0].x < 300 && s.level === "w1-8", (s) => Object.assign(s, { husks: [s.husks[0], { ...s.husks[0], x: s.husks[0].x + 28 }] })],
    ["a husk off the rail without Twin Toss", (s) => s.husks.length === 1 && s.level === "w1-8", (s) => Object.assign(s, { husks: [{ ...s.husks[0], x: 25 }] })],
    ["a pair past 336", (s) => pair(s) >= 0, (s) => {
      // Both husks of the pair moved right together, still 28 u apart.
      const v = s.husks[pair(s)].volley;
      s.husks = s.husks.map((h) => (h.volley === v ? { ...h, x: h.x - s.husks[pair(s)].x + 338 } : h));
    }],
    ["a pair whose husks don't share their y", (s) => pair(s) >= 0, (s) => {
      const i = pair(s);
      s.husks = each(s.husks, i);
      s.husks[i].y -= 1;
    }],
    ["a pair with one husk landed", (s) => pair(s) >= 0, (s) => {
      const i = pair(s);
      s.husks = each(s.husks, i);
      s.husks[i].landed = !s.husks[i].landed;
    }],
    ["a pair with both husks landed", (s) => pair(s) >= 0, (s) => {
      const v = s.husks[pair(s)].volley;
      s.husks = s.husks.map((h) => (h.volley === v ? { ...h, landed: true } : h));
    }],
    ["a pair not 28 u apart", (s) => pair(s) >= 0 && s.husks[pair(s)].x < 330, (s) => {
      const i = pair(s);
      s.husks = each(s.husks, i);
      s.husks[i].x += 1;
    }],
    ["three husks in a volley", (s) => pair(s) >= 0 && s.husks[pair(s)].x <= 300, (s) => {
      // A third husk 28 u on, in step with the pair.
      const i = pair(s);
      s.husks = [...s.husks.slice(0, i + 1), { ...s.husks[i], x: s.husks[i].x + 28 }, ...s.husks.slice(i + 1)];
    }],
    ["more hits than landed volleys without Twin Toss", (s) => s.level === "w1-8" && s.landed > 1 && s.husks.length === 0 && s.phase === "play", (s) => Object.assign(s, { landed: s.landed - 1 })],
  ];

  for (const [name, when, damage] of cases)
    it(`refuses ${name}`, () => {
      const sample = find(when);
      expect(sample, `no sample for: ${name}`).toBeDefined();
      const { e, s } = sample!;
      expect(e.validate(s), `${sample!.name} before`).toBe(true);
      const broken = clone(s);
      damage(broken, e);
      expect(e.validate(broken)).toBe(false);
      // Refused by a rule, not by an exception the engine's guard swallows.
      expect(validState(broken, ctxFor(e, s))).toBe(false);
    });

  it("refuses an Endless wave past what the clock allows, at once and without walking the waves", () => {
    // Past the cap, Endless waves six apart share their formation, so only the counts could tell them apart:
    // without a bound, checking them would walk every wave before.
    const capped = over(endlessFrom(20)),
      s = ticks(capped, capped.create(5), ENTRY_TICKS + 30),
      ctx = ctxFor(capped, s);
    expect([s.wave, s.stage, capped.validate(s)]).toEqual([1, "fight", true]);
    for (const wave of [1 + 6 * 2_000_000, 1 + 6 * 16_000_000]) {
      const broken = { ...clone(s), wave },
        t0 = performance.now();
      expect(capped.validate(broken)).toBe(false);
      expect(validState(broken, ctx)).toBe(false);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  });

  it("keeps no finger the validator would refuse", () => {
    const s = ticks(later, later.create(2), ENTRY_TICKS + 1);
    for (const id of [2e9, -2e9, Infinity, NaN]) {
      expect(later.reduce(s, { type: "down", id, x: 100 }).finger).toBeNull();
      expect(later.reduce(s, { type: "move", id, x: 100 }).finger).toBeNull();
    }
    const held = later.reduce(s, { type: "down", id: 1e9, x: 100 });
    expect(held.finger?.id).toBe(1e9);
    expect(later.validate(held)).toBe(true);
  });

  it("refuses non-states", () => {
    for (const v of [null, undefined, 3, "state", [], {}]) expect(patrolEngine.validate(v)).toBe(false);
  });
});
